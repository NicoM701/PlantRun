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
            bus=SimpleNamespace(async_listen=Mock(return_value=Mock()), async_fire=Mock()),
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
        self.app = SimpleNamespace(state=lambda: self.state, execute_with_previous=AsyncMock())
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

    async def test_mobile_check_only_pending_once_with_current_values(self):
        self.state["sensor_bindings"] = [
            dict(owner=owner, owner_id=key, entity_id="sensor."+key)
            for owner,key in [("tent","t"),("plant","a"),("plant","b"),("tent","other")]
        ]
        self.hass.states.get = lambda key: self.contact if key == RULE["contact"] else SimpleNamespace(
            state="19.8", attributes={"unit_of_measurement":"°C"})
        await (await self.visit())(None)
        actions = self.hass.services.async_call.await_args.args[2]["data"]["actions"]
        self.assertEqual(actions[0]["title"], "Beide geprüft")
        self.assertEqual(actions[1]["uri"], "/plantrun-dashboard?photo=1")
        await self.prompt.notification_action(SimpleNamespace(data={"action":"PR_CHECK_invalid"}))
        self.app.execute_with_previous.assert_not_called()
        for _ in range(2):
            await self.prompt.notification_action(SimpleNamespace(data=actions[0]))
        self.app.execute_with_previous.assert_awaited_once()
        cmd, payload = self.app.execute_with_previous.await_args.args
        self.assertEqual(cmd, "create_journal_entry")
        self.assertEqual(payload["run_ids"], ["a","b"])
        self.assertEqual(payload["entry_type"], "inspect")
        self.assertEqual(set(payload["sensor_snapshot"]), {"sensor.t","sensor.a","sensor.b","captured_at"})
        self.assertEqual(payload["sensor_snapshot"]["sensor.b"], "19.8 °C")
        guard = self.app.execute_with_previous.await_args.kwargs["guard"]
        self.assertTrue(guard(self.state))
        self.state["runs"][0]["status"] = "archived"
        self.assertFalse(guard(self.state))
        self.hass.bus.async_fire.assert_called_once_with("plantrun_journal_updated")

    async def test_snooze_once_and_recheck(self):
        await (await self.visit())(None)
        actions = self.hass.services.async_call.await_args.args[2]["data"]["actions"]
        await self.prompt.notification_action(SimpleNamespace(data=actions[2]))
        self.assertEqual(self.later.call_args.args[1], 1800)
        await self.later.call_args.args[2](None)
        again = self.hass.services.async_call.await_args.args[2]["data"]["actions"]
        self.assertEqual(len(again),2)
        await self.prompt.notification_action(SimpleNamespace(data=actions[0]))
        self.state["runs"][0]["status"]="archived"
        await self.prompt.notification_action(SimpleNamespace(data=again[0]))
        self.app.execute_with_previous.assert_not_called()

    async def test_weekly_without_door_sunday_only_and_once(self):
        self.prompt.daily = Mock(return_value=Mock())
        await self.prompt.configure({"weekly":True})
        self.assertEqual(self.prompt.daily.call_args.kwargs["hour"],19)
        sunday = datetime.fromisoformat("2026-12-13T19:00:00+00:00")
        await self.prompt.weekly(sunday-timedelta(days=1))
        self.hass.services.async_call.assert_not_called()
        await self.prompt.weekly(sunday)
        await self.prompt.weekly(sunday)
        self.hass.services.async_call.assert_awaited_once()
        self.assertIn("?week=2026-12-13", self.hass.services.async_call.await_args.args[2]["message"])
        self.assertEqual(self.store.async_save.await_args.args[0]["last_week"],"2026-12-13")
        await self.prompt.configure({"weekly":True,"quiet_start":19})
        await self.prompt.weekly(sunday+timedelta(days=7))
        self.hass.services.async_call.assert_awaited_once()
        self.prompt.close()
        self.prompt.daily.return_value.assert_called()

    async def test_real_mobile_command_is_one_shared_entry_and_guarded_against_manual_write(self):
        from tests.test_application_v3 import PlantRunApplication, RecordingStorage, CommandError
        storage = RecordingStorage()
        self.prompt.application = app = PlantRunApplication(storage)
        for name in ("Minze", "Rosmarin"):
            await app.execute("create_run", {"run_name":name, "plant_name":name,
                "planted_at":(self.opened-timedelta(days=1)).isoformat()})
        await (await self.visit())(None)
        action = self.hass.services.async_call.await_args.args[2]["data"]["actions"][0]
        await self.prompt.notification_action(SimpleNamespace(data=action))
        entry, = app.state()["journal_entries"]
        self.assertEqual(len(entry["run_ids"]), 2)
        self.assertEqual(entry["details"]["source"], "mobile_visit")
        self.assertEqual(entry["details"]["visit_seconds"],30)
        with self.assertRaises(CommandError):
            await app.execute_with_previous("create_journal_entry",entry,guard=lambda state: not state["journal_entries"])
        self.assertEqual(len(storage.commits),3)
