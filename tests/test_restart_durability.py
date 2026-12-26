"""What PlantRun confirmed must still be there after Home Assistant dies.

Each test runs the shipped setup, services, panel commands, store and domain on a real
config folder. ``start`` never unloads the previous process. It imports everything again,
so memory cannot hide a loss, and a write that was only queued never happens.

Home Assistant comes from the doubles in test_stability_lifecycle. Only ``Store`` is
modelled here, because it decides what survives.
"""

import asyncio
import base64
import importlib
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock

from tests import test_stability_lifecycle as doubles

PLANTED = "2020-04-01T08:00:00+00:00"
LATER = "2020-04-20T18:30:00+02:00"
PNG = b"\x89PNG\r\n\x1a\n"
LIMIT = 10  # Seconds. A deadlock must fail and not hang.


class Store:
    """One JSON file per key, written some event-loop turns after the call like in HA."""

    def __init__(self, hass, version, key, *_args, **_kwargs):
        self.path, self.version = Path(hass.config.path(".storage", key)), version

    async def async_load(self):
        if not self.path.exists():
            return None
        stored = json.loads(self.path.read_text(encoding="utf-8"))
        if stored["version"] != self.version:
            raise NotImplementedError("Home Assistant needs a migration for this version")
        return stored["data"]

    async def async_save(self, data):
        for _ in range(20):
            await asyncio.sleep(0)
        self.path.parent.mkdir(exist_ok=True)
        self.path.write_text(json.dumps({"version": self.version, "data": data}), encoding="utf-8")


def take_modules():
    """Remove PlantRun and the Home Assistant stubs from sys.modules and return them."""
    ours = ("custom_components", "homeassistant", "voluptuous")
    return {name: sys.modules.pop(name) for name in list(sys.modules) if name.split(".")[0] in ours}


class PlantRunOnDisk(unittest.TestCase):
    """Runs PlantRun on a real config folder. Shared with test_overlapping_writes."""

    maxDiff = None
    store = Store

    def setUp(self):
        others = take_modules()
        self.addCleanup(lambda: (take_modules(), sys.modules.update(others)))
        folder = tempfile.TemporaryDirectory(prefix="plantrun-test-")
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.store_file = self.folder / ".storage" / "plantrun_store"

    def start(self):
        """Start Home Assistant from the files on disk. The previous process just vanishes."""
        take_modules()
        doubles._install_homeassistant_stubs()
        sys.modules["homeassistant.helpers.storage"].Store = self.store
        package = types.ModuleType("custom_components")
        package.__path__ = [str(doubles.ROOT / "custom_components")]
        # The network and the sensors play no part in what is stored.
        provider = types.ModuleType("custom_components.plantrun.providers_seedfinder")
        provider.async_search_cultivar = provider.async_fetch_cultivar_image = None
        coordinator = types.ModuleType("custom_components.plantrun.coordinator")
        coordinator.PlantRunCoordinator = mock.Mock(
            return_value=mock.Mock(
                async_refresh=mock.AsyncMock(), async_request_refresh=mock.AsyncMock()
            )
        )
        sys.modules.update({module.__name__: module for module in (package, provider, coordinator)})

        async def run_job(func, *args):
            return func(*args)

        self.shutdown_jobs = []
        self.hass = types.SimpleNamespace(
            data={},
            config=doubles.FakeConfig(self.folder),
            http=doubles.FakeHTTP(),
            services=doubles.FakeServices(),
            config_entries=doubles.FakeConfigEntries(),
            entity_registry=doubles.FakeEntityRegistry(),
            device_registry=doubles.FakeDeviceRegistry(),
            async_add_executor_job=run_job,
            async_add_shutdown_job=self.shutdown_jobs.append,
            async_create_task=lambda coro, *_args, **_kwargs: asyncio.ensure_future(coro),
        )
        self.plantrun = importlib.import_module("custom_components.plantrun")
        self.entry = self.plantrun.ConfigEntry()
        asyncio.run(self.plantrun.async_setup_entry(self.hass, self.entry))

    # asyncio.run cancels whatever is still queued when a call returns, like a power cut.

    def service(self, name, **data):
        handler = self.hass.services.get_handler("plantrun", name)
        asyncio.run(asyncio.wait_for(handler(types.SimpleNamespace(data=data)), LIMIT))

    def panel(self, message, **fields):
        """Send one websocket message and return its result. A rejection raises."""
        results = []

        def send_error(_id, code, text):
            raise RuntimeError(f"{code}: {text}")

        connection = types.SimpleNamespace(
            send_result=lambda _id, result: results.append(result), send_error=send_error
        )
        handler = getattr(self.plantrun, f"websocket_{message}")
        asyncio.run(asyncio.wait_for(handler(self.hass, connection, {"id": 1, **fields}), LIMIT))
        return results[0]

    def command(self, name, **payload):
        return self.panel("command", command=name, payload=payload)

    def journal(self):
        return self.panel("get_state")["journal_entries"]

    def create_run(self, **fields):
        state = self.command(
            "create_run", run_name="Diesel", plant_name="Diesel", planted_at=PLANTED, **fields
        )
        return state["runs"][0]

    def add_entry(self, run, text, **fields):
        payload = {"tent_id": run["tent_id"], "run_ids": [run["id"]], "occurred_at": LATER, **fields}
        return self.command("create_journal_entry", text=text, **payload)["journal_entries"][-1]


class RestartDurabilityTests(PlantRunOnDisk):
    def test_note_is_on_disk_when_the_service_call_returns(self):
        self.start()
        run = self.create_run()
        self.service("add_note", run_id=run["id"], text="Topped")
        confirmed = self.journal()
        self.assertEqual([(e["text"], e["run_ids"]) for e in confirmed], [("Topped", [run["id"]])])
        self.start()
        self.assertEqual(self.journal(), confirmed)

    def test_older_entries_and_probe_settings_survive_later_writes(self):
        self.start()
        run = self.create_run(bindings=[{"metric_type": "soil_moisture", "entity_id": "sensor.probe"}])
        facts = {"entry_type": "water", "details": {"ml": 250}, "sensor_snapshot": {"sensor.probe": "31 %"}}
        for text in ("First", "Second"):
            self.add_entry(run, text, **facts)
        binding = self.panel("get_state")["sensor_bindings"][0]["id"]
        points = {"unit": "%", "dry": 10, "wet": 60}
        target = {"minimum": 40, "maximum": 70, "unit": "Index"}
        self.command("calibrate_probe", binding_id=binding, points=points)
        self.command("set_binding_targets", targets={binding: target})
        self.start()
        # Compare with what was entered. The answers of PlantRun may have lost the same data.
        facts |= {"run_ids": [run["id"]], "occurred_at": LATER}
        self.assertEqual(
            [{key: entry.get(key) for key in ("text", *facts)} for entry in self.journal()],
            [{"text": text, **facts} for text in ("First", "Second")],
        )
        stored = self.panel("get_state")["sensor_bindings"][0]
        self.assertEqual((stored.get("calibration"), stored.get("target")), (points, target))

    def test_changes_made_by_services_survive(self):
        self.start()
        run = self.create_run(bindings=[{"metric_type": "soil_moisture", "entity_id": "sensor.old"}])
        this = {"run_id": run["id"]}
        self.service("add_note", **this, text="Wrong plant")
        self.service("add_note", **this, text="Toped")
        wrong, typo = (entry["id"] for entry in self.journal())
        self.service("delete_note", **this, note_id=wrong)
        self.service("update_note", **this, note_id=typo, text="Topped")
        binding = self.panel("get_state")["sensor_bindings"][0]["id"]
        self.service("update_binding", **this, binding_id=binding, metric_type="soil_moisture", sensor_id="sensor.new")
        self.service("add_phase", **this, phase_name="Flowering")
        self.service("end_run", **this)
        self.service("update_run", **this, dry_yield_grams=42)
        self.start()
        state = self.panel("get_state")
        run = state["runs"][0]
        self.assertEqual([entry["text"] for entry in state["journal_entries"]], ["Topped"])
        self.assertEqual([item["entity_id"] for item in state["sensor_bindings"]], ["sensor.old", "sensor.new"])
        self.assertEqual((run["current_stage"], run["status"]), ("Flowering", "archived"))
        self.assertEqual(run["harvest_details"], {"dry_yield_g": 42})

    def test_first_write_after_an_upgrade_keeps_the_old_runs(self):
        note = {"id": "n1", "text": "First flower", "timestamp": "2026-03-20T09:00:00"}
        phase = {"name": "Flowering", "start_time": "2026-03-01T00:00:00"}
        old = {"id": "old", "friendly_name": "Spring", "start_time": "2026-03-01T00:00:00",
               "phases": [phase], "notes": [note], "bindings": []}
        self.store_file.parent.mkdir()
        self.store_file.write_text(json.dumps({
            "version": 2, "minor_version": 1, "key": "plantrun_store",
            "data": {"schema_version": 2, "active_run_id": "old", "daily_rollups": {}, "runs": [old]},
        }), encoding="utf-8")
        self.start()
        self.create_run()
        self.start()
        self.assertEqual([run["name"] for run in self.panel("get_state")["runs"]], ["Diesel"])
        stored = json.loads(self.store_file.read_text(encoding="utf-8"))["data"]
        self.assertEqual(stored.get("legacy_v2", {}).get("runs"), [old])

    def test_a_file_that_cannot_be_read_is_not_overwritten(self):
        self.start()
        self.create_run()
        stored = json.loads(self.store_file.read_text(encoding="utf-8"))
        stored["data"]["domain"]["runs"][0]["plant_id"] = "missing"
        damaged = json.dumps(stored)
        self.store_file.write_text(damaged, encoding="utf-8")
        with self.assertRaises(ValueError):
            self.start()
        self.assertEqual(self.store_file.read_text(encoding="utf-8"), damaged)

    def test_services_write_to_the_current_store_after_a_reload(self):
        self.start()
        run = self.create_run()
        asyncio.run(self.plantrun.async_unload_entry(self.hass, self.entry))
        asyncio.run(self.plantrun.async_setup_entry(self.hass, self.entry))
        self.add_entry(run, "Panel")
        self.service("add_note", run_id=run["id"], text="Automation")
        self.start()
        self.assertEqual([entry["text"] for entry in self.journal()], ["Panel", "Automation"])

    def test_photo_files_follow_their_journal_entry(self):
        def photo(name):
            return {"data": base64.b64encode(PNG + name).decode(), "file_name": "photo.png"}

        def contents():
            return sorted(path.read_bytes()[len(PNG):] for path in self.folder.rglob("journal_*"))

        self.start()
        run = self.create_run()
        entry = self.add_entry(run, "Two photos", attachments=[photo(b"keep"), photo(b"remove")])
        with self.assertRaisesRegex(RuntimeError, "invalid_command: run not found"):
            self.add_entry({**run, "id": "unknown"}, "Rejected", attachments=[photo(b"orphan")])
        self.add_entry(run, "An unrelated entry")
        self.assertEqual(contents(), [b"keep", b"remove"])

        kept = entry["attachments"][:1]
        self.command("update_journal_entry", **{**entry, "entry_id": entry["id"], "attachments": kept})
        self.assertEqual(contents(), [b"keep"])
        self.start()
        shown = self.panel("journal_photo", url=self.journal()[0]["attachments"][0]["url"])["data"]
        self.assertEqual(base64.b64decode(shown.partition(",")[2]), PNG + b"keep")

    # PlantRun used to drop an entry that it had confirmed. More orders are in test_overlapping_writes.

    def panel_entry_during(self, service, **data):
        """Let the panel save an entry while a service runs. Return the state after a restart."""
        self.start()
        run = self.create_run()
        entry = {"text": "Panel", "tent_id": run["tent_id"], "run_ids": [run["id"]], "occurred_at": LATER}
        handler = self.hass.services.get_handler("plantrun", service)
        application = self.hass.data["plantrun"][self.entry.entry_id]["application"]

        async def slow_search(*_args, **_kwargs):
            for _ in range(200):
                await asyncio.sleep(0)
            return [self.plantrun.CultivarSnapshot(name="Haze", breeder="Breeder")]

        async def both():
            calls = asyncio.gather(
                handler(types.SimpleNamespace(data={"run_id": run["id"], **data})),
                application.execute("create_journal_entry", entry),
            )
            await asyncio.wait_for(calls, LIMIT)

        self.plantrun.async_search_cultivar = slow_search
        asyncio.run(both())
        self.start()
        return self.panel("get_state")

    def test_note_and_panel_entry_at_the_same_time_are_both_kept(self):
        state = self.panel_entry_during("add_note", text="Automation")
        self.assertEqual(sorted(e["text"] for e in state["journal_entries"]), ["Automation", "Panel"])

    def test_panel_entry_is_kept_while_seedfinder_is_searched(self):
        state = self.panel_entry_during("set_cultivar", cultivar_name="Haze", breeder="Breeder")
        self.assertEqual(state["plants"][0]["strain"]["name"], "Haze")
        self.assertEqual([e["text"] for e in state["journal_entries"]], ["Panel"])

    # Services edit the live run. PlantRun used to keep an edit there although it had refused it.

    def test_a_refused_change_does_not_block_later_ones(self):
        self.start()
        this = {"run_id": self.create_run()["id"]}
        self.service("add_note", **this, text="First")
        before = self.panel("get_runs")
        refused = {
            "add_note": {"text": " "},
            "update_note": {"note_id": self.journal()[0]["id"], "text": " "},
            "end_run": {"end_time": "1999-01-01T00:00:00+00:00"},
        }
        for name, data in refused.items():
            with self.subTest(name), self.assertRaises(ValueError):
                self.service(name, **this, **data)
        self.assertEqual(self.panel("get_runs"), before)
        self.service("add_note", **this, text="Second")
        self.start()
        self.assertEqual([entry["text"] for entry in self.journal()], ["First", "Second"])

    def test_a_note_that_could_not_be_saved_does_not_turn_up_later(self):
        self.start()
        run = self.create_run()
        with mock.patch.object(Store, "async_save", side_effect=OSError("disk full")), self.assertRaises(OSError):
            self.service("add_note", run_id=run["id"], text="Topped")
        self.service("add_note", run_id=run["id"], text="Topped, second try")
        self.start()
        self.assertEqual([entry["text"] for entry in self.journal()], ["Topped, second try"])

    def test_only_a_phase_that_was_saved_changes_the_active_run(self):
        self.start()
        runs = {}
        for name in ("Ended", "Other", "Active"):
            self.service("create_run", friendly_name=name)
            runs[name] = self.panel("get_state")["runs"][-1]["id"]
        self.service("end_run", run_id=runs["Ended"])
        with self.assertRaises(ValueError):
            self.service("add_phase", run_id=runs["Ended"], phase_name="Flowering")
        self.service("add_note", run_id=runs["Other"], text="Any other change")
        self.service("add_note", use_active_run=True, text="After the refused phase")
        self.service("add_phase", run_id=runs["Other"], phase_name="Flowering")
        self.service("add_note", use_active_run=True, text="After the saved phase")
        self.start()
        self.assertEqual({entry["text"]: entry["run_ids"] for entry in self.journal()}, {
            "Any other change": [runs["Other"]],
            "After the refused phase": [runs["Active"]],
            "After the saved phase": [runs["Other"]],
        })

    def test_a_refused_change_keeps_a_run_that_is_not_part_of_the_domain(self):
        self.start()
        run = self.create_run()
        stored = json.loads(self.store_file.read_text(encoding="utf-8"))
        stored["data"]["compatibility_runs"] = [{"id": "old", "friendly_name": "Old", "start_time": PLANTED}]
        self.store_file.write_text(json.dumps(stored), encoding="utf-8")
        self.start()
        with self.assertRaises(ValueError):
            self.service("add_note", run_id=run["id"], text=" ")
        self.assertEqual([shown["friendly_name"] for shown in self.panel("get_runs")["runs"]], ["Diesel", "Old"])


if __name__ == "__main__":
    unittest.main()
