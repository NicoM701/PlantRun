"""Optional tent session reminders. No inferred journal entries or device control."""
from __future__ import annotations

import asyncio
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
import logging
import re
from typing import Any
from zoneinfo import ZoneInfo

_LOGGER = logging.getLogger(__name__)
_CONTACTS = {"door", "opening", "window", "garage_door"}
_LINK = "/plantrun-dashboard?round=1"


@dataclass(frozen=True)
class DoorRule:
    enabled: bool = False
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
        if type(rule.enabled) is not bool:
            raise ValueError("Ungültiger Schalter.")
        if not rule.enabled:
            return cls()
        if not isinstance(rule.contact, str) or not re.fullmatch(r"binary_sensor\.[a-z0-9_]+", rule.contact):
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


def should_prompt(state: dict, opened: datetime, now: datetime) -> bool:
    """Only prompt for an unlogged visit when a plant still lacks a local-day entry."""
    tent = state["active_tent_id"]
    missing = {r["id"] for r in state["runs"] if r["status"] == "active" and r["tent_id"] == tent}
    for item in state["journal_entries"]:
        if item["tent_id"] != tent:
            continue
        occurred = datetime.fromisoformat(item["occurred_at"])
        created = datetime.fromisoformat(item["created_at"])
        if opened <= occurred <= now or opened <= created <= now:
            return False
        if occurred <= now and occurred.astimezone(now.tzinfo).date() == now.date():
            missing.difference_update(item["run_ids"])
    return bool(missing)


class DoorPrompt:
    """One listener and at most one delayed callback per PlantRun config entry."""

    def __init__(self, hass, application, store, track, later):
        self.hass = hass
        self.application = application
        self.store = store
        self.track = track
        self.later = later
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
            if not self.hass.services.has_service(*rule.target.split(".")):
                raise ValueError("Dieses Benachrichtigungsziel ist nicht verfügbar.")
        async with self._lock:
            if self._closed:
                raise ValueError("PlantRun wird neu geladen.")
            await self.store.async_save({"rule": asdict(rule), "last_sent": self.last_sent})
            if not self._closed:
                self._apply(rule)

    def _apply(self, rule):
        self._stop()
        self.rule = rule
        if rule.enabled:
            self._unsubscribe = self.track(self.hass, [rule.contact], self.contact_changed)

    def _cancel_timer(self):
        self._revision += 1
        if self._cancel:
            self._cancel()
            self._cancel = None

    def _stop(self):
        self._cancel_timer()
        self._opened = self._since = None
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
        pending = self._cancel is not None
        self._cancel_timer()
        if (old, new) == ("off", "on"):
            self._opened = event.time_fired
            if not pending:
                self._since = self._opened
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

    async def _notify(self, since, utc_now):
        rule = self.rule
        contact = self.hass.states.get(rule.contact)
        now = utc_now.astimezone(ZoneInfo(self.hass.config.time_zone))
        if (not rule.enabled or not contact or contact.state != "off"
                or contact.attributes.get("device_class") not in _CONTACTS
                or rule.silent(now.hour) or now.timestamp() - self.last_sent < rule.cooldown * 60
                or not should_prompt(self.application.state(), since, now)):
            return
        domain, service = rule.target.split(".")
        message = "Das Zelt war offen. Möchtest du etwas festhalten?"
        data: dict[str, Any] = {"title": "PlantRun", "message": message}
        if domain == "notify":
            data["data"] = {"url": _LINK, "clickAction": _LINK, "tag": "plantrun-visit"}
        else:
            data.update(message=f"{message} [Rundgang öffnen]({_LINK})", notification_id="plantrun_visit")
        try:
            await self.hass.services.async_call(domain, service, data, blocking=True)
            self.last_sent = utc_now.timestamp()
            await self.store.async_save({"rule": asdict(rule), "last_sent": self.last_sent})
        except Exception:
            _LOGGER.exception("PlantRun could not send or persist the visit reminder")


async def setup_prompt(hass, entry, application):
    from homeassistant.helpers.event import async_call_later, async_track_state_change_event
    from homeassistant.helpers.storage import Store

    store = Store(hass, 1, f"plantrun_prompt.{entry.entry_id}")
    prompt = DoorPrompt(hass, application, store, async_track_state_change_event, async_call_later)
    await prompt.load()
    entry.async_on_unload(prompt.close)
    return prompt
