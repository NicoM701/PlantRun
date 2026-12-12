"""Optional tent session reminders. No inferred journal entries or device control."""
from __future__ import annotations

import asyncio
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
import logging
import math
import secrets
import re
from typing import Any
from zoneinfo import ZoneInfo

_LOGGER = logging.getLogger(__name__)
_CONTACTS = {"door", "opening", "window", "garage_door"}
_LINK = "/plantrun-dashboard?round=1"


@dataclass(frozen=True)
class DoorRule:
    enabled: bool = False
    weekly: bool = False
    contact: str = ""
    target: str = "persistent_notification.create"
    minimum: int = 30
    delay: int = 5
    cooldown: int = 180
    quiet_start: int = 22
    quiet_end: int = 8

    @classmethod
    def parse(cls, raw: dict) -> DoorRule:
        if not isinstance(raw, dict) or set(raw) - set(cls.__annotations__):
            raise ValueError("Unbekannte Einstellung.")
        rule = cls(**raw)
        if type(rule.enabled) is not bool or type(rule.weekly) is not bool:
            raise ValueError("Ungültiger Schalter.")
        if not (rule.enabled or rule.weekly):
            return cls()
        if not isinstance(rule.contact, str) or (rule.enabled and not re.fullmatch(r"binary_sensor\.[a-z0-9_]+", rule.contact)):
            raise ValueError("Bitte einen Türkontakt wählen.")
        if not isinstance(rule.target, str) or not re.fullmatch(
            r"persistent_notification\.create|notify\.mobile_app_[a-z0-9_]+", rule.target
        ):
            raise ValueError("Bitte ein gültiges Benachrichtigungsziel wählen.")
        for value, low, high in (
            (rule.minimum, 1, 3600), (rule.delay, 1, 120), (rule.cooldown, 1, 1440),
            (rule.quiet_start, 0, 23), (rule.quiet_end, 0, 23),
        ):
            if type(value) is not int or not low <= value <= high:
                raise ValueError(f"Wert außerhalb des Bereichs {low}–{high}.")
        return rule

    def silent(self, hour: int) -> bool:
        start, end = self.quiet_start, self.quiet_end
        if start > end:
            return hour >= start or hour < end
        return start <= hour < end


def pending_visit(state: dict, opened: datetime, now: datetime) -> tuple[str, ...]:
    """Only prompt for an unlogged visit when a plant still lacks a local-day entry."""
    tent = state["active_tent_id"]
    missing = {r["id"] for r in state["runs"] if r["status"] == "active" and r["tent_id"] == tent}
    for item in state["journal_entries"]:
        if item["tent_id"] != tent:
            continue
        occurred = datetime.fromisoformat(item["occurred_at"])
        created = datetime.fromisoformat(item["created_at"])
        if opened <= occurred <= now or opened <= created <= now:
            return ()
        if occurred <= now and occurred.astimezone(now.tzinfo).date() == now.date():
            missing.difference_update(item["run_ids"])
    return tuple(sorted(missing))


def should_prompt(state: dict, opened: datetime, now: datetime) -> bool:
    return bool(pending_visit(state, opened, now))


@dataclass(frozen=True)
class Visit:
    key: str
    since: datetime
    sent: datetime
    seconds: int
    runs: tuple[str, ...]
    tent: str
    snoozed: bool


def visit_snapshot(hass, state, runs, now):
    snapshot = {}
    for binding in state.get("sensor_bindings", ()):
        owner = binding["owner"]
        expected = (state["active_tent_id"],) if owner == "tent" else runs
        if binding["owner_id"] not in expected or binding.get("ended_at"):
            continue
        if binding.get("started_at") and datetime.fromisoformat(binding["started_at"]) > now:
            continue
        entity = binding["entity_id"]
        sensor = hass.states.get(entity)
        if not entity.startswith("sensor.") or not sensor or sensor.attributes.get("binding_id"):
            continue
        try:
            if not math.isfinite(float(sensor.state)):
                continue
        except (ValueError, TypeError):
            continue
        unit = sensor.attributes.get("unit_of_measurement") or ""
        snapshot[entity] = f"{sensor.state} {unit}".strip()
    if snapshot:
        snapshot["captured_at"] = now.isoformat()
    return snapshot


class DoorPrompt:
    """Keep the contact, action listener, timer and weekly schedule scoped to one entry."""

    def __init__(self, hass, application, store, track, later, daily=None):
        self.hass = hass
        self.application = application
        self.store = store
        self.track = track
        self.later = later
        self.daily = daily
        self._stop_daily = None
        self._stop_actions = None
        self._visit = None
        self._seconds = 0
        self.last_week = ""
        self.rule = DoorRule()
        self.last_sent = 0.0
        self._lock = asyncio.Lock()
        self._unsubscribe = None
        self._cancel = None
        self._opened = None
        self._since = None
        self._revision = 0
        self._closed = False

    async def load(self):
        data = await self.store.async_load() or {}
        try:
            self.last_week = data.get("last_week", "")
            self.last_sent = float(data.get("last_sent", 0))
            self._apply(DoorRule.parse(data.get("rule", {})))
        except (ValueError, TypeError, AttributeError):
            _LOGGER.warning("Invalid PlantRun reminder settings. Reminders remain off.")

    async def configure(self, raw):
        rule = DoorRule.parse(raw)
        if rule.enabled:
            contact = self.hass.states.get(rule.contact)
            if contact is None or contact.attributes.get("device_class") not in _CONTACTS:
                raise ValueError("Dieser Türkontakt ist nicht vorhanden oder ungeeignet.")
        if (rule.enabled or rule.weekly) and not self.hass.services.has_service(*rule.target.split(".")):
            raise ValueError("Dieses Benachrichtigungsziel ist nicht verfügbar.")
        async with self._lock:
            if self._closed:
                raise ValueError("PlantRun wird neu geladen.")
            await self._persist(rule)
            if not self._closed:
                self._apply(rule)

    async def _persist(self, rule):
        await self.store.async_save({"rule": asdict(rule), "last_sent": self.last_sent,
                                     "last_week": self.last_week})

    def _apply(self, rule):
        self._stop()
        self.rule = rule
        if rule.enabled:
            self._unsubscribe = self.track(self.hass, [rule.contact], self.contact_changed)
            if rule.target.startswith("notify."):
                self._stop_actions = self.hass.bus.async_listen(
                    "mobile_app_notification_action", self.notification_action
                )
        if rule.weekly and self.daily:
            self._stop_daily = self.daily(self.hass, self.weekly, hour=19, minute=0, second=0)

    def _cancel_timer(self):
        self._revision += 1
        if self._cancel:
            self._cancel()
            self._cancel = None

    def _stop(self):
        self._cancel_timer()
        self._opened = self._since = None
        self._visit = None
        if self._stop_actions:
            self._stop_actions()
            self._stop_actions = None
        if self._stop_daily:
            self._stop_daily()
            self._stop_daily = None
        if self._unsubscribe:
            self._unsubscribe()
            self._unsubscribe = None

    def close(self):
        self._closed = True
        self._stop()

    async def contact_changed(self, event):
        if self._closed or event.data["entity_id"] != self.rule.contact:
            return
        old = getattr(event.data.get("old_state"), "state", None)
        new = getattr(event.data.get("new_state"), "state", None)
        if old == new:
            return
        self._visit = None
        pending = self._cancel is not None
        self._cancel_timer()
        if (old, new) == ("off", "on"):
            self._opened = event.time_fired
            if not pending:
                self._since = self._opened
                self._seconds = 0
            return
        if (old, new) != ("on", "off") or not self._opened:
            self._opened = self._since = None
            return
        opened = self._opened
        seconds = (event.time_fired - opened).total_seconds()
        self._opened = None
        # A brief re-opening extends an already qualified visit.
        if seconds < self.rule.minimum and self._since == opened:
            self._since = None
            return
        self._seconds += int(seconds)
        revision = self._revision
        since = self._since

        async def after_close(_time):
            if revision != self._revision:
                return
            self._cancel = None
            self._since = None
            async with self._lock:
                if revision != self._revision or self._closed or not since:
                    return
                await self._notify(since, datetime.now(timezone.utc))

        self._cancel = self.later(self.hass, self.rule.delay * 60, after_close)

    async def _notify(self, since, utc_now, snooze=None):
        rule = self.rule
        contact = self.hass.states.get(rule.contact)
        now = utc_now.astimezone(ZoneInfo(self.hass.config.time_zone))
        if (not rule.enabled or not contact or contact.state != "off"
                or contact.attributes.get("device_class") not in _CONTACTS or rule.silent(now.hour)
                or (not snooze and now.timestamp() - self.last_sent < rule.cooldown * 60)):
            return
        state = self.application.state()
        runs = pending_visit(state, since, now)
        tent = state["active_tent_id"]
        if not runs or (snooze and (snooze.runs != runs or snooze.tent != tent or snooze.sent.date() != now.date())):
            return
        visit = Visit(secrets.token_hex(16), since, now, self._seconds, runs, tent, bool(snooze))
        duration = f"{visit.seconds} Sek." if visit.seconds < 60 else f"{visit.seconds // 60} Min."
        count = len(runs)
        subject = "Eine Pflanze ist" if count == 1 else f"{count} Pflanzen sind"
        message = f"Zeltbesuch · {duration} · {subject} heute noch ohne Eintrag."
        label = "Geprüft" if count == 1 else "Beide geprüft" if count == 2 else f"Alle {count} geprüft"
        actions = [
            {"action": f"PR_CHECK_{visit.key}", "title": label},
            {"action": "URI", "title": "Foto hinzufügen", "uri": "/plantrun-dashboard?photo=1"},
        ]
        if not snooze:
            actions.append({"action": f"PR_LATER_{visit.key}", "title": "In 30 Min."})
        revision = self._revision
        if await self._send(message, _LINK, "visit", "Rundgang öffnen", actions):
            self.last_sent = now.timestamp()
            if revision == self._revision and not self._closed and rule.target.startswith("notify."):
                self._visit = visit
            await self._save_delivery()

    async def _send(self, message, link, tag, title, actions=None):
        domain, service = self.rule.target.split(".")
        data: dict[str, Any] = {"title": "PlantRun", "message": message}
        if domain == "notify":
            data["data"] = {"url": link, "clickAction": link, "tag": "plantrun-" + tag}
            if actions:
                data["data"]["actions"] = actions
        else:
            data.update(message=f"{message} [{title}]({link})", notification_id="plantrun_" + tag)
        try:
            await self.hass.services.async_call(domain, service, data, blocking=True)
        except Exception:
            _LOGGER.exception("PlantRun could not send the reminder")
            return False
        return True

    async def _save_delivery(self):
        try:
            await self._persist(self.rule)
        except Exception:
            _LOGGER.exception("PlantRun could not persist reminder time")

    async def weekly(self, at):
        async with self._lock:
            now = at.astimezone(ZoneInfo(self.hass.config.time_zone))
            day = now.date().isoformat()
            if (self._closed or not self.rule.weekly or now.weekday() != 6
                    or self.rule.silent(now.hour) or self.last_week == day):
                return
            state = self.application.state()
            if not any(r["status"] == "active" and r["tent_id"] == state["active_tent_id"] for r in state["runs"]):
                return
            if await self._send("Dein Wochenrückblick ist da.", "/plantrun-dashboard?week=" + day,
                                "week", "Wochenrückblick öffnen"):
                self.last_week = day
                await self._save_delivery()

    async def notification_action(self, event):
        action = event.data.get("action")
        async with self._lock:
            visit = self._visit
            if not visit or self._closed or action not in (f"PR_CHECK_{visit.key}", f"PR_LATER_{visit.key}"):
                return
            now = datetime.now(timezone.utc).astimezone(ZoneInfo(self.hass.config.time_zone))
            self._visit = None
            if now.date() != visit.sent.date() or not 0 <= now.timestamp() - visit.sent.timestamp() <= 7200:
                return
            if action.startswith("PR_LATER_"):
                if visit.snoozed:
                    return
                revision = self._revision

                async def repeat(_time):
                    async with self._lock:
                        if revision != self._revision or self._closed:
                            return
                        self._cancel = None
                        await self._notify(visit.since, datetime.now(timezone.utc), visit)

                self._cancel = self.later(self.hass, 1800, repeat)
                return

            revision = self._revision

            def unchanged(state):
                checked_at = datetime.now(timezone.utc).astimezone(now.tzinfo)
                return (not self._closed and self._revision == revision
                        and checked_at.date() == visit.sent.date()
                        and state["active_tent_id"] == visit.tent
                        and pending_visit(state, visit.since, checked_at) == visit.runs)

            state = self.application.state()
            if not unchanged(state):
                return
            payload = {
                "run_ids": list(visit.runs), "tent_id": visit.tent, "entry_type": "inspect",
                "text": "Geprüft", "occurred_at": now.isoformat(),
                "details": {"source": "mobile_visit", "visit_seconds": visit.seconds},
                "sensor_snapshot": visit_snapshot(self.hass, state, visit.runs, now),
            }
            try:
                await self.application.execute_with_previous("create_journal_entry", payload, guard=unchanged)
            except Exception:
                _LOGGER.exception("PlantRun could not save the mobile journal entry")
                await self._send("Der Eintrag konnte nicht gespeichert werden.", _LINK, "visit", "Rundgang öffnen")
                return
            self.hass.bus.async_fire("plantrun_journal_updated")


async def setup_prompt(hass, entry, application):
    from homeassistant.helpers.event import async_call_later, async_track_state_change_event, async_track_time_change
    from homeassistant.helpers.storage import Store

    store = Store(hass, 1, f"plantrun_prompt.{entry.entry_id}")
    prompt = DoorPrompt(hass, application, store, async_track_state_change_event, async_call_later, async_track_time_change)
    await prompt.load()
    entry.async_on_unload(prompt.close)
    return prompt
