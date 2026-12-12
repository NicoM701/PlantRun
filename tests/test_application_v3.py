import asyncio
import importlib.util
import json
import sys
import types
import unittest
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PLANTRUN_DIR = ROOT / "custom_components" / "plantrun"

custom_components = types.ModuleType("custom_components")
custom_components.__path__ = [str(ROOT / "custom_components")]
sys.modules.setdefault("custom_components", custom_components)
plantrun_pkg = types.ModuleType("custom_components.plantrun")
plantrun_pkg.__path__ = [str(PLANTRUN_DIR)]
sys.modules["custom_components.plantrun"] = plantrun_pkg


def _load(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


domain_module = _load("custom_components.plantrun.domain", PLANTRUN_DIR / "domain.py")
application_module = _load(
    "custom_components.plantrun.application", PLANTRUN_DIR / "application.py"
)
CommandError = application_module.CommandError
PlantRunApplication = application_module.PlantRunApplication
PlantRunDomain = domain_module.PlantRunDomain


class RecordingStorage:
    def __init__(self) -> None:
        self.domain = PlantRunDomain()
        self.commits: list[dict] = []
        self.fail_next_commit = False

    async def async_commit_domain(self, candidate: PlantRunDomain) -> None:
        if self.fail_next_commit:
            self.fail_next_commit = False
            raise OSError("disk full")
        self.commits.append(candidate.export_state())
        self.domain = candidate


class YieldingStorage(RecordingStorage):
    async def async_commit_domain(self, candidate: PlantRunDomain) -> None:
        await asyncio.sleep(0)
        await super().async_commit_domain(candidate)


class TestPlantRunApplication(unittest.TestCase):
    def test_probe_calibration_roundtrip_and_reassignment(self):
        storage = RecordingStorage()
        app = PlantRunApplication(storage)
        start = "2026-02-01T10:00:00Z"
        initial = asyncio.run(app.execute("create_run", dict(
            run_name="Minze", plant_name="Minze", planted_at=start, companion=3,
            bindings=[dict(owner="tent",metric_type="soil_moisture",entity_id="sensor.probe"),
                      dict(owner="tent",metric_type="humidity",entity_id="sensor.air")],
        )))
        self.assertEqual(initial["plants"][0]["companion"],3)
        binding, humidity = initial["sensor_bindings"]
        def save(points, item=binding):
            return asyncio.run(app.execute("calibrate_probe",dict(binding_id=item["id"],points=points)))
        save(dict(dry=0,unit="%"))
        storage.domain = PlantRunDomain.from_state(storage.commits[-1])
        self.assertEqual(app.state()["sensor_bindings"][0]["calibration"]["dry"],0)
        points = dict(dry=0,middle=8,wet=23,unit="%")
        save(points)
        for invalid in [dict(points,wet=0),dict(points,middle=25),dict(points,dry=False),
                        dict(points,wet=float("inf")),dict(points,dry=-2),{},dict(middle=2,unit="%")]:
            with self.assertRaises(domain_module.ValidationError):
                save(invalid)
        with self.assertRaises(domain_module.ValidationError):
            save(points,humidity)
        self.assertEqual(app.state()["sensor_bindings"][0]["calibration"],points)
        save(None)
        self.assertNotIn("calibration",app.state()["sensor_bindings"][0])
        save(dict(dry=3200,wet=1400,unit="mV"))
        state = asyncio.run(app.execute("set_binding", dict(
            owner="tent",owner_id=binding["owner_id"],metric_type="soil_moisture",
            entity_id="sensor.new", occurred_at="2026-02-04T10:00:00Z")))
        self.assertNotIn("calibration",state["sensor_bindings"][-1])
        self.assertEqual(state["sensor_bindings"][0]["calibration"]["wet"],1400)
        with self.assertRaises(domain_module.ValidationError):
            save(points)

    def test_sensor_target_survives_restart_and_archiving_is_lossless(self):
        storage = RecordingStorage()
        app = PlantRunApplication(storage)
        start = "2026-02-01T10:00:00Z"
        state = asyncio.run(app.execute("create_run", dict(
            run_name="Basil", plant_name="Basil", planted_at=start,
            bindings=[dict(owner="tent", metric_type="humidity", entity_id="sensor.air")],
        )))
        run = state["runs"][0]
        binding = state["sensor_bindings"][0]["id"]
        target = dict(minimum=30, maximum=63, unit="%")
        asyncio.run(app.execute("set_binding_targets", {"targets": {binding: target}}))
        for bad in (dict(target,minimum=80),dict(target,maximum=101),dict(target,minimum=True)):
            with self.assertRaises(domain_module.ValidationError):
                asyncio.run(app.execute("set_binding_targets", {"targets":{binding:bad}}))
        self.assertEqual(app.state()["sensor_bindings"][0]["target"],target)
        state = asyncio.run(app.execute("quick_journal_entry", dict(
            run_id=run["id"], quick_id="test", entry_type="inspect", occurred_at=start,
        )))
        asyncio.run(app.execute("archive_run", dict(run_id=run["id"],occurred_at="2026-04-04T11:00:00Z")))
        storage.domain = PlantRunDomain.from_state(storage.commits[-1])
        self.assertEqual(app.state()["journal_entries"],state["journal_entries"])
        self.assertEqual(app.state()["sensor_bindings"],state["sensor_bindings"])
        self.assertEqual(app.state()["runs"][0]["stage_history"],run["stage_history"])
        self.assertEqual(app.state()["runs"][0]["status"],"archived")
        self.assertEqual(app.state()["plants"],state["plants"])

    def test_companion_survives_reload_and_old_plants_have_distinct_defaults(self):
        storage = RecordingStorage()
        app = PlantRunApplication(storage)
        for name in ("Mint", "Dill"):
            state = asyncio.run(app.execute("create_run", dict(
                run_name=name, plant_name=name, planted_at="2026-09-10T10:00:00Z",
            )))
        old = storage.domain.export_state()
        for plant in old["plants"]:
            plant.pop("companion")
        storage.domain = PlantRunDomain.from_state(old)
        self.assertEqual([p["companion"] for p in app.state()["plants"]], [0,1])
        run_id = state["runs"][1]["id"]
        asyncio.run(app.execute("update_run", dict(run_id=run_id, companion=3)))
        with self.assertRaises(domain_module.ValidationError):
            asyncio.run(app.execute("update_run", dict(run_id=run_id, companion=4)))
        saved = PlantRunDomain.from_state(storage.commits[-1]).export_state()
        self.assertEqual(saved["plants"][1]["companion"],3)

    def test_quick_actions_retry_undo_and_concurrent_edit(self):
        storage = RecordingStorage()
        app = PlantRunApplication(storage)
        now = "2026-09-10T12:00:00+02:00"
        state = asyncio.run(app.execute("create_run", dict(
            run_name="Minze", plant_name="Minze", planted_at=now,
        )))
        run = state["runs"][0]
        payload = dict(run_id=run["id"], quick_id="key", entry_type="water",
                       sensor_snapshot={"sensor.test": "22 °C"}, occurred_at=now)
        for _ in range(2):
            state = asyncio.run(app.execute("quick_journal_entry", payload))
        self.assertEqual(len(state["journal_entries"]), 1)
        entry = state["journal_entries"][0]
        self.assertEqual(entry["run_ids"], [run["id"]])
        self.assertEqual(entry["sensor_snapshot"], payload["sensor_snapshot"])
        with self.assertRaises(CommandError):
            asyncio.run(app.execute("quick_journal_entry", dict(payload, quick_id="second")))
        undo = dict(entry_id=entry["id"], quick_id="key")
        state = asyncio.run(app.execute("delete_journal_entry", undo))
        self.assertFalse(state["journal_entries"])
        state = asyncio.run(app.execute("quick_journal_entry", dict(payload, entry_type="inspect")))
        entry = state["journal_entries"][0]
        follow = "2026-09-12T12:00:00+02:00"
        data = dict(entry, entry_id=entry["id"], text="Später prüfen",
                    details=dict(entry["details"], follow_up_at=follow))
        asyncio.run(app.execute("update_journal_entry", data))
        with self.assertRaises(CommandError):
            asyncio.run(app.execute("delete_journal_entry", dict(undo, entry_id=entry["id"])))
        with self.assertRaises(domain_module.ValidationError):
            asyncio.run(app.execute("set_follow_up_done", dict(
                entry_id=entry["id"], follow_up_at=now, done=True,
            )))
        for done in (True, False):
            state = asyncio.run(app.execute("set_follow_up_done", dict(
                entry_id=entry["id"], follow_up_at=follow, done=done,
            )))
            restored = PlantRunDomain.from_state(storage.domain.export_state()).snapshot()
            saved = restored.journal_entries[0]
            self.assertEqual("follow_up_done_at" in saved.details, done)
            self.assertEqual(saved.text, "Später prüfen")
            self.assertEqual(saved.sensor_snapshot, payload["sensor_snapshot"])

    def test_archived_yield_correction_preserves_other_facts_and_window(self):
        app = PlantRunApplication(RecordingStorage())
        now = "2026-09-10T12:00:00+02:00"
        state = asyncio.run(app.execute("create_run", dict(
            run_name="Salbei", plant_name="Salbei", planted_at=now,
        )))
        run_id = state["runs"][0]["id"]
        payload = dict(run_id=run_id, harvest_details={"dry_yield_g": 0})
        with self.assertRaises(CommandError):
            asyncio.run(app.execute("update_harvest_details", payload))
        state = asyncio.run(app.execute("archive_run", dict(
            run_id=run_id, occurred_at=now, harvest_details={"other": "keep"},
        )))
        corrected = asyncio.run(app.execute("update_harvest_details", payload))["runs"][0]
        self.assertEqual(corrected["harvest_details"], {"dry_yield_g": 0, "other": "keep"})
        self.assertEqual(corrected["ended_at"], state["runs"][0]["ended_at"])
        with self.assertRaises(CommandError):
            asyncio.run(app.execute("quick_journal_entry", dict(
                run_id=run_id, quick_id="key", entry_type="inspect", occurred_at=now,
            )))

    def test_create_run_is_one_atomic_command_and_returns_complete_state(self) -> None:
        storage = RecordingStorage()
        app = PlantRunApplication(storage)

        state = asyncio.run(
            app.execute(
                "create_run",
                {
                    "run_name": "Diesel Auto RQS",
                    "tent_name": "Growzelt",
                    "plant_name": "Diesel Auto",
                    "strain": "Diesel Auto",
                    "breeder": "Royal Queen Seeds",
                    "container": "7 L final container",
                    "substrate": "All-Mix soil",
                    "light_schedule": "20:00 to 14:00, 18/6",
                    "planted_at": "2026-08-25T16:00:00+02:00",
                    "initial_stage": "Germination",
                    "stage_plan": [
                        "Germination",
                        "Seedling",
                        "Vegetative",
                        "Flowering",
                        "Harvested",
                    ],
                },
            )
        )

        self.assertEqual(len(storage.commits), 1)
        self.assertEqual(state["schema_version"], 3)
        manifest_version = json.loads(
            (PLANTRUN_DIR / "manifest.json").read_text(encoding="utf-8")
        )["version"]
        self.assertEqual(state["version"], manifest_version)
        self.assertEqual(state["tents"][0]["name"], "Growzelt")
        self.assertEqual(state["plants"][0]["name"], "Diesel Auto")
        self.assertEqual(state["plants"][0]["container"], "7 L final container")
        self.assertEqual(state["plants"][0]["substrate"], "All-Mix soil")
        self.assertEqual(state["tents"][0]["light_schedule"], "20:00 to 14:00, 18/6")
        self.assertEqual(state["runs"][0]["name"], "Diesel Auto RQS")
        self.assertEqual(state["runs"][0]["current_stage"], "Germination")
        self.assertEqual(state["active_tent_id"], state["tents"][0]["id"])

    def test_failed_persistence_does_not_replace_the_live_domain(self) -> None:
        storage = RecordingStorage()
        app = PlantRunApplication(storage)
        original_state = storage.domain.export_state()
        storage.fail_next_commit = True

        with self.assertRaisesRegex(OSError, "disk full"):
            asyncio.run(
                app.execute(
                    "create_run",
                    {
                        "run_name": "Tangerine Dream Auto Zamnesia",
                        "tent_name": "Growzelt",
                        "plant_name": "Tangerine Dream Auto",
                        "strain": "Tangerine Dream Auto",
                        "breeder": "Zamnesia",
                        "planted_at": "2026-08-25T16:00:00+02:00",
                        "initial_stage": "Germination",
                        "stage_plan": ["Germination", "Seedling", "Harvested"],
                    },
                )
            )

        self.assertEqual(storage.domain.export_state(), original_state)
        self.assertEqual(storage.commits, [])

    def test_journal_command_preserves_unmeasured_watering_as_optional_detail(self) -> None:
        storage = RecordingStorage()
        app = PlantRunApplication(storage)
        created = asyncio.run(
            app.execute(
                "create_run",
                {
                    "run_name": "Diesel Auto RQS",
                    "tent_name": "Growzelt",
                    "plant_name": "Diesel Auto",
                    "planted_at": "2026-08-25T16:00:00+02:00",
                    "initial_stage": "Germination",
                    "stage_plan": ["Germination", "Harvested"],
                },
            )
        )
        run_id = created["runs"][0]["id"]
        tent_id = created["tents"][0]["id"]

        state = asyncio.run(
            app.execute(
                "create_journal_entry",
                {
                    "tent_id": tent_id,
                    "run_ids": [run_id],
                    "entry_type": "Water",
                    "text": "Wetted the fresh soil, then sprinkled a little water over the seed. Amount not measured.",
                    "occurred_at": "2026-08-25T16:00:00+02:00",
                    "details": {"amount": None, "measured": False},
                },
            )
        )

        entry = state["journal_entries"][0]
        self.assertEqual(entry["entry_type"], "Water")
        self.assertEqual(entry["details"], {"amount": None, "measured": False})
        self.assertEqual(entry["run_ids"], [run_id])

    def test_journal_photo_can_be_selected_as_cover_and_update_preserves_it_when_omitted(self) -> None:
        storage = RecordingStorage()
        app = PlantRunApplication(storage)
        created = asyncio.run(
            app.execute(
                "create_run",
                {
                    "run_name": "Diesel Auto RQS",
                    "tent_name": "Growzelt",
                    "plant_name": "Diesel Auto",
                    "planted_at": "2026-08-25T16:00:00+02:00",
                    "initial_stage": "Germination",
                    "stage_plan": ["Germination", "Harvested"],
                    "image": "https://example.test/seedfinder.jpg",
                },
            )
        )
        run_id = created["runs"][0]["id"]
        tent_id = created["tents"][0]["id"]
        state = asyncio.run(
            app.execute(
                "create_journal_entry",
                {
                    "tent_id": tent_id,
                    "run_ids": [run_id],
                    "entry_type": "Inspect",
                    "text": "Seedling photographed.",
                    "occurred_at": "2026-08-25T16:10:00+02:00",
                    "attachments": [
                        {
                            "id": "photo-1",
                            "url": "/local/plantrun_uploads/photo.jpg",
                            "captured_at": "2026-08-25T16:10:00+02:00",
                            "caption": "First look",
                            "owned_by_plantrun": True,
                        }
                    ],
                },
            )
        )
        entry_id = state["journal_entries"][0]["id"]
        state = asyncio.run(
            app.execute(
                "set_plant_cover",
                {"run_id": run_id, "attachment_id": "photo-1"},
            )
        )
        self.assertEqual(state["plants"][0]["cover_attachment_id"], "photo-1")

        edited = asyncio.run(
            app.execute(
                "update_journal_entry",
                {
                    "entry_id": entry_id,
                    "tent_id": tent_id,
                    "run_ids": [run_id],
                    "entry_type": "Inspect",
                    "text": "Seedling photographed and checked.",
                    "occurred_at": "2026-08-25T16:10:00+02:00",
                },
            )
        )
        self.assertEqual(edited["journal_entries"][0]["attachments"][0]["id"], "photo-1")
        self.assertEqual(edited["plants"][0]["cover_attachment_id"], "photo-1")

        cleared = asyncio.run(
            app.execute(
                "update_journal_entry",
                {
                    "entry_id": entry_id,
                    "tent_id": tent_id,
                    "run_ids": [run_id],
                    "entry_type": "Inspect",
                    "text": "No photo remains.",
                    "occurred_at": "2026-08-25T16:10:00+02:00",
                    "attachments": [],
                },
            )
        )
        self.assertEqual(cleared["journal_entries"][0]["attachments"], [])
        self.assertIsNone(cleared["plants"][0]["cover_attachment_id"])

    def test_unknown_command_is_rejected_without_persistence(self) -> None:
        storage = RecordingStorage()
        app = PlantRunApplication(storage)

        with self.assertRaisesRegex(CommandError, "Unsupported command"):
            asyncio.run(app.execute("invent_data", {}))

        self.assertEqual(storage.commits, [])

    def test_concurrent_commands_are_serialized_without_losing_an_entry(self) -> None:
        storage = YieldingStorage()
        app = PlantRunApplication(storage)

        async def scenario() -> dict:
            created = await app.execute(
                "create_run",
                {
                    "run_name": "Diesel Auto RQS",
                    "tent_name": "Growzelt",
                    "plant_name": "Diesel Auto",
                    "planted_at": "2026-08-25T16:00:00+02:00",
                },
            )
            run_id = created["runs"][0]["id"]
            tent_id = created["tents"][0]["id"]
            payload = {
                "tent_id": tent_id,
                "run_ids": [run_id],
                "entry_type": "Inspect",
                "occurred_at": "2026-08-26T10:00:00+02:00",
            }
            await asyncio.gather(
                app.execute("create_journal_entry", {**payload, "text": "First check"}),
                app.execute("create_journal_entry", {**payload, "text": "Second check"}),
            )
            return app.state()

        state = asyncio.run(scenario())

        self.assertEqual(
            {entry["text"] for entry in state["journal_entries"]},
            {"First check", "Second check"},
        )

    def test_frontend_plant_binding_maps_to_run_ownership(self) -> None:
        storage = RecordingStorage()
        app = PlantRunApplication(storage)

        state = asyncio.run(
            app.execute(
                "create_run",
                {
                    "run_name": "Bound plant",
                    "tent_name": "Growzelt",
                    "plant_name": "Bound plant",
                    "planted_at": "2026-08-25T16:00:00+02:00",
                    "bindings": [
                        {
                            "owner_type": "plant",
                            "metric_type": "soil_moisture",
                            "entity_id": "sensor.bound_soil",
                        }
                    ],
                },
            )
        )

        binding = state["sensor_bindings"][0]
        self.assertEqual(binding["owner"], "run")
        self.assertEqual(binding["owner_id"], state["runs"][0]["id"])

    def test_frontend_can_clear_a_binding_without_deleting_its_history(self) -> None:
        storage = RecordingStorage()
        app = PlantRunApplication(storage)
        created = asyncio.run(
            app.execute(
                "create_run",
                {
                    "run_name": "Bound plant",
                    "tent_name": "Growzelt",
                    "plant_name": "Bound plant",
                    "planted_at": "2026-08-25T16:00:00+02:00",
                    "bindings": [
                        {
                            "owner_type": "plant",
                            "metric_type": "soil_moisture",
                            "entity_id": "sensor.bound_soil",
                        }
                    ],
                },
            )
        )

        state = asyncio.run(
            app.execute(
                "clear_binding",
                {
                    "owner_type": "plant",
                    "owner_id": created["runs"][0]["id"],
                    "metric_type": "soil_moisture",
                    "occurred_at": "2026-08-26T12:00:00+02:00",
                },
            )
        )

        self.assertEqual(
            state["sensor_bindings"][0]["ended_at"],
            "2026-08-26T12:00:00+02:00",
        )

    def test_import_bundle_is_atomic_and_idempotent(self) -> None:
        storage = RecordingStorage()
        app = PlantRunApplication(storage)
        payload = {
            "tent_name": "Growzelt",
            "runs": [
                {
                    "run_name": "Diesel Auto RQS",
                    "plant_name": "Diesel Auto",
                    "strain": "Diesel Auto",
                    "breeder": "Royal Queen Seeds",
                    "container": "7 L final container",
                    "substrate": "All-Mix soil",
                    "light_schedule": "20:00 to 14:00, 18/6",
                    "planted_at": "2026-08-25T16:00:00+02:00",
                    "initial_stage": "Germination",
                    "stage_plan": ["Germination", "Seedling", "Vegetative", "Flowering", "Harvested"],
                },
                {
                    "run_name": "Tangerine Dream Auto Zamnesia",
                    "plant_name": "Tangerine Dream Auto",
                    "strain": "Tangerine Dream Auto",
                    "breeder": "Zamnesia",
                    "container": "7 L final container",
                    "substrate": "All-Mix soil",
                    "light_schedule": "20:00 to 14:00, 18/6",
                    "planted_at": "2026-08-25T16:00:00+02:00",
                    "initial_stage": "Germination",
                    "stage_plan": ["Germination", "Seedling", "Vegetative", "Flowering", "Harvested"],
                },
            ],
            "journal_entries": [
                {
                    "run_name": "Diesel Auto RQS",
                    "entry_type": "Planting",
                    "occurred_at": "2026-08-25T16:00:00+02:00",
                    "text": "Dry seed placed directly into All-Mix soil.",
                },
                {
                    "run_name": "Diesel Auto RQS",
                    "entry_type": "Water",
                    "occurred_at": "2026-08-25T16:00:00+02:00",
                    "text": "Fresh soil wetted. Amount not measured.",
                    "details": {"amount": None, "measured": False},
                },
                {
                    "run_name": "Tangerine Dream Auto Zamnesia",
                    "entry_type": "Planting",
                    "occurred_at": "2026-08-25T16:00:00+02:00",
                    "text": "Dry seed placed directly into All-Mix soil.",
                },
                {
                    "run_name": "Tangerine Dream Auto Zamnesia",
                    "entry_type": "Water",
                    "occurred_at": "2026-08-25T16:00:00+02:00",
                    "text": "Fresh soil wetted. Amount not measured.",
                    "details": {"amount": None, "measured": False},
                },
                {
                    "run_name": None,
                    "entry_type": "Lighting",
                    "occurred_at": "2026-08-25T20:00:00+02:00",
                    "text": "First scheduled lights-on. Light schedule is 20:00 to 14:00, 18/6.",
                },
            ],
        }

        first = asyncio.run(app.execute("import_bundle", payload))
        second = asyncio.run(app.execute("import_bundle", payload))

        self.assertEqual(len(first["tents"]), 1)
        self.assertEqual(len(second["runs"]), 2)
        self.assertEqual(len(second["plants"]), 2)
        self.assertEqual(len(second["journal_entries"]), 5)
        self.assertEqual({run["current_stage"] for run in second["runs"]}, {"Germination"})
        self.assertEqual({plant["container"] for plant in second["plants"]}, {"7 L final container"})
        self.assertEqual(second["tents"][0]["light_schedule"], "20:00 to 14:00, 18/6")

    def test_invalid_duration_number_is_reported_as_a_command_error(self) -> None:
        storage = RecordingStorage()
        app = PlantRunApplication(storage)

        with self.assertRaisesRegex(CommandError, "duration.minimum_days must be an integer"):
            asyncio.run(
                app.execute(
                    "create_run",
                    {
                        "run_name": "Broken duration",
                        "tent_name": "Growzelt",
                        "plant_name": "Test plant",
                        "planted_at": "2026-08-25T16:00:00+02:00",
                        "duration": {
                            "minimum_days": "unknown",
                            "maximum_days": 80,
                            "meaning": "breeder estimate",
                            "start_event": "seed",
                            "source": "example.invalid",
                            "original_wording": "70 to 80 days",
                        },
                    },
                )
            )

        self.assertEqual(storage.commits, [])

    def test_import_retry_rejects_conflicting_permanent_facts(self) -> None:
        storage = RecordingStorage()
        app = PlantRunApplication(storage)
        base = {
            "tent_name": "Growzelt",
            "runs": [
                {
                    "run_name": "Diesel Auto RQS",
                    "plant_name": "Diesel Auto",
                    "strain": "Diesel Auto",
                    "breeder": "Royal Queen Seeds",
                    "container": "7 L final container",
                    "substrate": "All-Mix soil",
                    "light_schedule": "20:00 to 14:00, 18/6",
                    "planted_at": "2026-08-25T16:00:00+02:00",
                    "initial_stage": "Germination",
                }
            ],
            "journal_entries": [],
        }
        asyncio.run(app.execute("import_bundle", base))
        conflicting = {
            **base,
            "runs": [{**base["runs"][0], "container": "11 L final container"}],
        }

        with self.assertRaisesRegex(CommandError, "import collision"):
            asyncio.run(app.execute("import_bundle", conflicting))

        self.assertEqual(storage.domain.snapshot().plants[0].container, "7 L final container")


if __name__ == "__main__":
    unittest.main()
