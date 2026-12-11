"""Exercise the HA adapter with fake events, services and scheduler. No push I/O."""
import importlib.util
import sys
import unittest
from dataclasses import asdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

path = Path(__file__).resolve().parents[1] / "custom_components/plantrun/door_prompt.py"
spec = importlib.util.spec_from_file_location("door_prompt", path)
door = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = door
spec.loader.exec_module(door)
RULE = dict(enabled=True, contact="binary_sensor.tent", target="notify.mobile_app_test",
            quiet_start=0, quiet_end=0)


class DoorPromptTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.contact = SimpleNamespace(state="off", attributes={"device_class": "door"})
        self.hass = SimpleNamespace(
            states=SimpleNamespace(get=lambda _: self.contact),
            config=SimpleNamespace(time_zone="UTC"),
            services=SimpleNamespace(async_call=AsyncMock(), has_service=Mock(return_value=True)),
        )
        self.state = {"active_tent_id": "t", "runs": [
            {"id": "a", "tent_id": "t", "status": "active"},
            {"id": "b", "tent_id": "t", "status": "active"},
        ], "journal_entries": []}
        self.store = SimpleNamespace(async_save=AsyncMock(), async_load=AsyncMock())
        self.track = Mock(return_value=Mock())
        self.later = Mock(return_value=Mock())
        self.app = SimpleNamespace(state=lambda: self.state)
        self.prompt = door.DoorPrompt(self.hass, self.app, self.store, self.track, self.later)
        await self.prompt.configure(RULE)
        self.opened = datetime.now(timezone.utc) - timedelta(minutes=10)

    async def event(self, old, new, seconds):
        self.contact.state = new
        await self.prompt.contact_changed(SimpleNamespace(
            time_fired=self.opened + timedelta(seconds=seconds),
            data={"entity_id": RULE["contact"], "old_state": SimpleNamespace(state=old),
                  "new_state": self.contact},
        ))

    async def visit(self):
        await self.event("off", "on", 0)
        await self.event("on", "on", 20)
        await self.event("on", "off", 30)
        self.assertEqual(self.later.call_args.args[1], 300)
        return self.later.call_args.args[2]

    async def test_short_opening_disconnect_and_startup_are_ignored(self):
        await self.event("unknown", "on", 0)
        await self.event("on", "off", 40)
        await self.event("off", "on", 50)
        await self.event("on", "off", 79)
        await self.event("off", "on", 100)
        await self.event("on", "unavailable", 200)
        await self.event("unavailable", "off", 250)
        self.later.assert_not_called()

    async def test_reopening_restarts_wait_and_cooldown_survives_reload(self):
        stale = await self.visit()
        await self.event("off", "on", 45)
        await self.event("on", "off", 47)
        await stale(None)
        self.hass.services.async_call.assert_not_called()
        await self.later.call_args.args[2](None)
        self.hass.services.async_call.assert_awaited_once()
        domain, service, payload = self.hass.services.async_call.await_args.args
        self.assertEqual((domain,service), ("notify","mobile_app_test"))
        self.assertEqual(payload["data"]["clickAction"], "/plantrun-dashboard?round=1")
        self.store.async_load.return_value = self.store.async_save.await_args.args[0]
        self.prompt.close()
        self.prompt = door.DoorPrompt(self.hass, self.app, self.store, self.track, self.later)
        await self.prompt.load()
        callback = await self.visit()
        await callback(None)
        self.hass.services.async_call.assert_awaited_once()

    async def test_visit_already_logged_or_day_complete(self):
        callback = await self.visit()
        self.state["journal_entries"] = [dict(tent_id="t", run_ids=["a"],
            occurred_at=(self.opened - timedelta(days=2)).isoformat(),
            created_at=(self.opened + timedelta(seconds=90)).isoformat())]
        await callback(None)
        self.hass.services.async_call.assert_not_called()
        now = datetime.fromisoformat("2026-12-11T15:00:00+01:00")
        self.state["journal_entries"] = [dict(tent_id="t",run_ids=["a","b"],
            occurred_at="2026-12-10T23:15:00+00:00", created_at="2026-12-10T23:15:00+00:00")]
        self.assertFalse(door.should_prompt(self.state, now-timedelta(hours=1), now))
        self.state["runs"] = []
        self.assertFalse(door.should_prompt(self.state, now-timedelta(hours=1), now))

    async def test_cancel_on_disable_or_unload(self):
        callback = await self.visit()
        await self.prompt.configure({"enabled": False})
        self.track.return_value.assert_called_once()
        self.later.return_value.assert_called_once()
        await callback(None)
        await self.prompt.configure(RULE)
        callback = await self.visit()
        self.prompt.close()
        await callback(None)
        self.hass.services.async_call.assert_not_called()

    async def test_silent_hours_and_destination_validation(self):
        rule = door.DoorRule()
        self.assertEqual([rule.silent(h) for h in (21,22,0,7,8)], [False,True,True,True,False])
        for bad in [{"delay":0},{"minimum":True},{"target":"switch.turn_on"},
                    {"contact":"switch.tent"},{"target":"notify.notify"},{"other":1}]:
            with self.assertRaises(ValueError):
                await self.prompt.configure({**RULE,**bad})
        self.assertEqual(self.prompt.rule,door.DoorRule.parse(RULE))
        self.store.async_save.side_effect = OSError("disk full")
        with self.assertRaises(OSError):
            await self.prompt.configure(asdict(rule))
        self.assertTrue(self.prompt.rule.enabled)

    async def test_persistent_target_and_contact_state_rechecked(self):
        await self.prompt.configure({**RULE, "target":"persistent_notification.create"})
        callback = await self.visit()
        self.contact.state = "on"
        await callback(None)
        self.hass.services.async_call.assert_not_called()
        callback = await self.visit()
        await callback(None)
        self.assertEqual(self.hass.services.async_call.await_args.args[:2],
                         ("persistent_notification","create"))
