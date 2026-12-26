"""Targeted deterministic tests for PlantRunProxySensor ordering, cancellation, and unload."""
from __future__ import annotations

import asyncio
from collections import defaultdict
import importlib.util
from pathlib import Path
import sys
import types
import unittest
from typing import Any, Callable

ROOT = Path(__file__).resolve().parents[1]
PLANTRUN_DIR = ROOT / "custom_components" / "plantrun"


class _FakeHassRuntime:
    """Minimal stand-in for HA core HassJob dispatch, StateMachine, and Entity writes."""

    def __init__(self, *, worker_order: str = "lifo") -> None:
        assert worker_order in ("fifo", "lifo")
        self.worker_order = worker_order
        self.states_map: dict[str, Any] = {}
        self.written_history: list[tuple[str, str, dict[str, Any]]] = []
        self.listeners: dict[str, list[Callable[[Any], Any]]] = defaultdict(list)
        self.pending_executor_jobs: list[tuple[Callable[[Any], Any], Any, list[bool]]] = []
        self.pending_scheduled_writes: list[Callable[[], None]] = []
        self.off_loop_write_errors: list[str] = []
        self._in_worker_thread = False
        self.data: dict[str, Any] = {}
        self.states = self

    def get(self, entity_id: str) -> Any:
        return self.states_map.get(entity_id)

    def async_set(self, entity_id: str, state: str, attributes: dict[str, Any] | None = None) -> None:
        old_state = self.states_map.get(entity_id)
        new_state = types.SimpleNamespace(state=state, attributes=dict(attributes or {}))
        self.states_map[entity_id] = new_state
        event = types.SimpleNamespace(
            data={"entity_id": entity_id, "old_state": old_state, "new_state": new_state}
        )
        self._dispatch(entity_id, event)

    def _dispatch(self, entity_id: str, event: Any) -> None:
        for action in list(self.listeners.get(entity_id, ())):
            if getattr(action, "_hass_callback", False):
                action(event)
            else:
                self.pending_executor_jobs.append((action, event, [False]))

    def track(self, entity_ids: list[str], action: Callable[[Any], Any]) -> Callable[[], None]:
        keys = [e.lower() for e in entity_ids]
        for key in keys:
            self.listeners[key].append(action)

        def _remove() -> None:
            for key in keys:
                self.listeners[key].remove(action)
                if not self.listeners[key]:
                    del self.listeners[key]

        return _remove

    def cancel_executor_job(self, index: int) -> bool:
        if 0 <= index < len(self.pending_executor_jobs):
            self.pending_executor_jobs[index][2][0] = True
            return True
        return False

    def flush_executor_jobs(self) -> int:
        ran = 0
        batch = list(self.pending_executor_jobs)
        self.pending_executor_jobs.clear()
        if self.worker_order == "lifo":
            batch.reverse()
        for action, event, cancelled_flag in batch:
            if cancelled_flag[0]:
                continue
            self._in_worker_thread = True
            try:
                action(event)
                ran += 1
            finally:
                self._in_worker_thread = False
        return ran

    def flush_scheduled_writes(self) -> None:
        while self.pending_scheduled_writes:
            self.pending_scheduled_writes.pop(0)()

    def settle(self) -> int:
        ran = self.flush_executor_jobs()
        self.flush_scheduled_writes()
        return ran


def _load_sensor_isolated(tree_root: Path) -> tuple[Any, Any, dict[str, Any]]:
    saved = {
        k: sys.modules[k]
        for k in list(sys.modules)
        if k == "custom_components"
        or k.startswith("custom_components.")
        or k == "homeassistant"
        or k.startswith("homeassistant.")
    }
    for k in list(saved):
        del sys.modules[k]

    ha = types.ModuleType("homeassistant")
    sys.modules["homeassistant"] = ha

    components = types.ModuleType("homeassistant.components")
    sensor_mod = types.ModuleType("homeassistant.components.sensor")

    class SensorEntity:
        _attr_has_entity_name = False
        _attr_should_poll = True
        _attr_native_value = None
        _attr_native_unit_of_measurement = None
        _attr_device_class = None
        _attr_state_class = None
        entity_id = "sensor.plantrun_proxy_test"

        async def async_added_to_hass(self) -> None:
            return None

        def async_on_remove(self, cb: Callable[[], None]) -> None:
            if not hasattr(self, "_on_remove"):
                self._on_remove = []
            self._on_remove.append(cb)

        def _call_on_remove_callbacks(self) -> None:
            callbacks = getattr(self, "_on_remove", [])
            while callbacks:
                callbacks.pop()()

        def async_remove_sync(self) -> None:
            self._platform_removed = True
            self._call_on_remove_callbacks()
            if getattr(self, "hass", None) is not None:
                self.hass.states_map[self.entity_id] = types.SimpleNamespace(
                    state="unavailable", attributes={"restored": True}
                )

        def add_to_platform_abort(self) -> None:
            self._platform_removed = True
            self._call_on_remove_callbacks()
            self.hass = None

        def _write_state_impl(self) -> None:
            if getattr(self, "hass", None) is None:
                raise RuntimeError(f"Attribute hass is None for {self}")
            if getattr(self, "_platform_removed", False):
                return
            if not self.available:
                rendered = "unavailable"
            elif self._attr_native_value is None:
                rendered = "unknown"
            else:
                rendered = str(self._attr_native_value)
            attrs = {"unit_of_measurement": self._attr_native_unit_of_measurement}
            self.hass.states_map[self.entity_id] = types.SimpleNamespace(state=rendered, attributes=attrs)
            self.hass.written_history.append((self.entity_id, rendered, attrs))

        def async_write_ha_state(self) -> None:
            if getattr(self, "hass", None) is None:
                raise RuntimeError(f"Attribute hass is None for {self}")
            if self.hass._in_worker_thread:
                self.hass.off_loop_write_errors.append("async_write_ha_state called from worker thread")
                raise RuntimeError("Detected non-thread-safe async_write_ha_state from worker thread")
            self._write_state_impl()

        def schedule_update_ha_state(self, _force_refresh: bool = False) -> None:
            self.hass.pending_scheduled_writes.append(self._write_state_impl)

    sensor_mod.SensorEntity = SensorEntity
    sys.modules["homeassistant.components"] = components
    sys.modules["homeassistant.components.sensor"] = sensor_mod

    config_entries = types.ModuleType("homeassistant.config_entries")
    config_entries.ConfigEntry = type("ConfigEntry", (), {})
    sys.modules["homeassistant.config_entries"] = config_entries

    core = types.ModuleType("homeassistant.core")
    core.HomeAssistant = _FakeHassRuntime
    core.Event = types.SimpleNamespace

    def callback(func):
        func._hass_callback = True
        return func

    core.callback = callback
    sys.modules["homeassistant.core"] = core

    entity_platform = types.ModuleType("homeassistant.helpers.entity_platform")
    entity_platform.AddEntitiesCallback = object
    sys.modules["homeassistant.helpers.entity_platform"] = entity_platform

    update_coordinator = types.ModuleType("homeassistant.helpers.update_coordinator")

    class CoordinatorEntity:
        @classmethod
        def __class_getitem__(cls, _item):
            return cls

        def __init__(self, coordinator) -> None:
            self.coordinator = coordinator
            self._on_remove = []
            self._platform_removed = False

        async def async_added_to_hass(self) -> None:
            return None

    update_coordinator.CoordinatorEntity = CoordinatorEntity
    sys.modules["homeassistant.helpers.update_coordinator"] = update_coordinator

    event_mod = types.ModuleType("homeassistant.helpers.event")
    event_mod.async_track_state_change_event = lambda hass, entity_ids, action: hass.track(entity_ids, action)
    sys.modules["homeassistant.helpers.event"] = event_mod

    plantrun_dir = tree_root / "custom_components" / "plantrun"
    custom_components = types.ModuleType("custom_components")
    custom_components.__path__ = [str(tree_root / "custom_components")]
    sys.modules["custom_components"] = custom_components

    plantrun_pkg = types.ModuleType("custom_components.plantrun")
    plantrun_pkg.__path__ = [str(plantrun_dir)]
    sys.modules["custom_components.plantrun"] = plantrun_pkg

    def _exec(mod_name: str, path: Path):
        spec = importlib.util.spec_from_file_location(mod_name, path)
        assert spec and spec.loader
        mod = importlib.util.module_from_spec(spec)
        sys.modules[mod_name] = mod
        spec.loader.exec_module(mod)
        return mod

    _exec("custom_components.plantrun.const", plantrun_dir / "const.py")
    models = _exec("custom_components.plantrun.models", plantrun_dir / "models.py")
    coord_mod = types.ModuleType("custom_components.plantrun.coordinator")
    coord_mod.PlantRunCoordinator = type("PlantRunCoordinator", (), {})
    sys.modules["custom_components.plantrun.coordinator"] = coord_mod
    sensor = _exec("custom_components.plantrun.sensor", plantrun_dir / "sensor.py")
    return sensor, models, saved


class TestProxySensorOrderingAndLifecycle(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.sensor_mod, cls.models_mod, cls._saved_modules = _load_sensor_isolated(ROOT)

    @classmethod
    def tearDownClass(cls) -> None:
        for k in list(sys.modules):
            if (
                k == "custom_components"
                or k.startswith("custom_components.")
                or k == "homeassistant"
                or k.startswith("homeassistant.")
            ):
                del sys.modules[k]
        sys.modules.update(cls._saved_modules)

    def _make_proxy(
        self,
        hass: _FakeHassRuntime,
        source_entity_id: str = "sensor.tent",
        metric_type: str = "temperature",
    ):
        run = self.models_mod.RunData.from_dict(
            {
                "id": "run_order",
                "friendly_name": "Tent Order",
                "start_time": "2026-05-01T00:00:00+00:00",
                "bindings": [{"id": "bind_1", "metric_type": metric_type, "sensor_id": source_entity_id}],
            }
        )
        coordinator = types.SimpleNamespace(data=[run])
        proxy = self.sensor_mod.PlantRunProxySensor(
            coordinator=coordinator,
            run_id=run.id,
            run_name=run.friendly_name,
            binding=run.bindings[0],
        )
        proxy.hass = hass
        asyncio.run(proxy.async_added_to_hass())
        return proxy, run

    def test_coordinator_clears_value_when_source_or_binding_disappears(self):
        for removed in ("source", "binding"):
            with self.subTest(removed=removed):
                hass = _FakeHassRuntime(worker_order="fifo")
                proxy, run = self._make_proxy(hass)
                hass.async_set("sensor.tent", "22", {"unit_of_measurement": "°C"})
                hass.settle()
                self.assertEqual(proxy._attr_native_value, 22)
                if removed == "source":
                    hass.states_map.pop("sensor.tent")
                else:
                    run.bindings.clear()
                proxy._handle_coordinator_update()
                self.assertIsNone(proxy._attr_native_value)
                self.assertFalse(proxy.available)
                if removed == "binding":
                    self.assertNotIn("sensor.tent", hass.listeners)

    def test_listener_is_marked_hass_callback_and_thread_safe(self) -> None:
        hass = _FakeHassRuntime(worker_order="lifo")
        proxy, _ = self._make_proxy(hass)
        listeners = hass.listeners["sensor.tent"]
        self.assertEqual(len(listeners), 1)
        self.assertTrue(getattr(listeners[0], "_hass_callback", False))
        hass.async_set("sensor.tent", "22", {"unit_of_measurement": "°C"})
        hass.settle()
        self.assertEqual(hass.off_loop_write_errors, [])
        self.assertEqual(hass.get(proxy.entity_id).state, "22")

    def test_both_orderings_under_fifo_and_lifo_worker_completion(self) -> None:
        for worker_order in ("fifo", "lifo"):
            with self.subTest(worker_order=worker_order, direction="unavailable_to_value"):
                hass = _FakeHassRuntime(worker_order=worker_order)
                hass.async_set("sensor.tent", "20", {"unit_of_measurement": "°C"})
                proxy, _ = self._make_proxy(hass)
                hass.written_history.clear()

                hass.async_set("sensor.tent", "unavailable", {})
                hass.async_set("sensor.tent", "22", {"unit_of_measurement": "°C"})
                worker_runs = hass.settle()

                self.assertEqual(hass.get(proxy.entity_id).state, "22")
                self.assertEqual(proxy._attr_native_value, 22)
                self.assertEqual(proxy._attr_native_unit_of_measurement, "°C")
                self.assertEqual([h[1] for h in hass.written_history], ["unavailable", "22"])
                self.assertEqual(worker_runs, 0)

            with self.subTest(worker_order=worker_order, direction="value_to_unavailable"):
                hass = _FakeHassRuntime(worker_order=worker_order)
                hass.async_set("sensor.tent", "20", {"unit_of_measurement": "°C"})
                proxy, _ = self._make_proxy(hass)
                hass.written_history.clear()

                hass.async_set("sensor.tent", "22", {"unit_of_measurement": "°F"})
                hass.async_set("sensor.tent", "unavailable", {})
                worker_runs = hass.settle()

                self.assertEqual(hass.get(proxy.entity_id).state, "unavailable")
                self.assertIsNone(proxy._attr_native_value)
                self.assertEqual(proxy._attr_native_unit_of_measurement, "°C")
                self.assertEqual([h[1] for h in hass.written_history], ["22", "unavailable"])
                self.assertEqual(worker_runs, 0)

            with self.subTest(worker_order=worker_order, direction="22_to_18_and_18_to_22"):
                hass = _FakeHassRuntime(worker_order=worker_order)
                hass.async_set("sensor.tent", "20", {"unit_of_measurement": "°C"})
                proxy, _ = self._make_proxy(hass)
                hass.written_history.clear()

                hass.async_set("sensor.tent", "22", {"unit_of_measurement": "°C"})
                hass.async_set("sensor.tent", "18", {"unit_of_measurement": "°C"})
                hass.settle()
                self.assertEqual(hass.get(proxy.entity_id).state, "18")
                self.assertEqual(proxy._attr_native_value, 18)
                self.assertEqual([h[1] for h in hass.written_history], ["22", "18"])

                hass.written_history.clear()
                hass.async_set("sensor.tent", "18.5", {"unit_of_measurement": "°C"})
                hass.async_set("sensor.tent", "22.5", {"unit_of_measurement": "°C"})
                hass.settle()
                self.assertEqual(hass.get(proxy.entity_id).state, "22.5")
                self.assertEqual(proxy._attr_native_value, 22.5)
                self.assertEqual([h[1] for h in hass.written_history], ["18.5", "22.5"])

    def test_cancelled_second_executor_update_cannot_strand_stale_value(self) -> None:
        hass = _FakeHassRuntime(worker_order="fifo")
        hass.async_set("sensor.tent", "20", {"unit_of_measurement": "°C"})
        proxy, _ = self._make_proxy(hass)

        hass.async_set("sensor.tent", "unavailable", {})
        hass.async_set("sensor.tent", "25", {"unit_of_measurement": "°C"})
        cancelled = hass.cancel_executor_job(1)
        hass.settle()

        self.assertEqual(hass.get(proxy.entity_id).state, "25")
        self.assertEqual(proxy._attr_native_value, 25)
        self.assertFalse(cancelled)

    def test_aborted_entity_after_state_change_leaves_no_dangling_write(self) -> None:
        hass = _FakeHassRuntime(worker_order="fifo")
        hass.async_set("sensor.tent", "20", {"unit_of_measurement": "°C"})
        proxy, _ = self._make_proxy(hass)

        hass.async_set("sensor.tent", "24", {"unit_of_measurement": "°C"})
        hass.flush_executor_jobs()
        proxy.add_to_platform_abort()

        self.assertEqual(hass.pending_scheduled_writes, [])
        hass.flush_scheduled_writes()
        self.assertEqual(hass.listeners, {})

    def test_unload_with_pending_readings_leaves_no_post_unload_mutation(self) -> None:
        hass = _FakeHassRuntime(worker_order="lifo")
        hass.async_set("sensor.tent", "20", {"unit_of_measurement": "°C"})
        proxy, _ = self._make_proxy(hass)

        hass.async_set("sensor.tent", "29", {"unit_of_measurement": "°C"})
        proxy.async_remove_sync()
        ran_after_unload = hass.settle()

        self.assertEqual(ran_after_unload, 0)
        self.assertEqual(hass.get(proxy.entity_id).state, "unavailable")
        self.assertEqual(hass.listeners, {})

        hass.async_set("sensor.tent", "99", {"unit_of_measurement": "°C"})
        hass.settle()
        self.assertEqual(hass.get(proxy.entity_id).state, "unavailable")

        stale_event = types.SimpleNamespace(
            data={"entity_id": "sensor.tent", "new_state": types.SimpleNamespace(state="77", attributes={})}
        )
        proxy._handle_source_state_change(stale_event)
        self.assertEqual(proxy._attr_native_value, 29)
        self.assertEqual(hass.get(proxy.entity_id).state, "unavailable")

    def test_rebind_ignores_stale_old_source_event(self) -> None:
        hass = _FakeHassRuntime(worker_order="fifo")
        hass.async_set("sensor.old", "21", {"unit_of_measurement": "°C"})
        hass.async_set("sensor.new", "26", {"unit_of_measurement": "°C"})
        proxy, run = self._make_proxy(hass, source_entity_id="sensor.old")

        run.bindings[0].sensor_id = "sensor.new"
        proxy._handle_coordinator_update()
        self.assertEqual(proxy.source_entity_id, "sensor.new")
        self.assertEqual(hass.get(proxy.entity_id).state, "26")

        stale_old = types.SimpleNamespace(
            data={"entity_id": "sensor.old", "new_state": types.SimpleNamespace(state="99", attributes={})}
        )
        proxy._handle_source_state_change(stale_old)
        hass.settle()
        self.assertEqual(proxy._attr_native_value, 26)
        self.assertEqual(hass.get(proxy.entity_id).state, "26")

    def test_rebind_source_then_unload_does_not_double_remove_listener(self) -> None:
        hass = _FakeHassRuntime(worker_order="fifo")
        hass.async_set("sensor.old", "21", {"unit_of_measurement": "°C"})
        hass.async_set("sensor.new", "26", {"unit_of_measurement": "°C"})
        proxy, run = self._make_proxy(hass, source_entity_id="sensor.old")

        run.bindings[0].sensor_id = "sensor.new"
        proxy._handle_coordinator_update()
        self.assertEqual(proxy.source_entity_id, "sensor.new")
        self.assertEqual(hass.get(proxy.entity_id).state, "26")
        self.assertNotIn("sensor.old", hass.listeners)
        self.assertIn("sensor.new", hass.listeners)

        proxy.async_remove_sync()
        self.assertEqual(hass.listeners, {})
        self.assertEqual(hass.get(proxy.entity_id).state, "unavailable")


if __name__ == "__main__":
    unittest.main()
