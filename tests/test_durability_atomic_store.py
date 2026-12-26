"""Offline durability tests for atomic PlantRunStorage saves and live-state isolation.

Verifies:
- Services never mutate live storage.runs before persistence succeeds (including pre-save
  validation errors in handle_update_run and Harvested phase transitions in handle_add_phase).
- PlantRunStorage.async_set_active_run_id, async_set_daily_rollup, async_load migration, and
  compatibility-run updates do not mutate in-memory state on save failure.
- Compatibility runs are preserved across normal domain commits.
- Blank-note rejections across all selectors raise ValueError (reconciled with base-six
  06-4-refused-changes-tests) and leave subsequent retries exact.
"""

from __future__ import annotations

import asyncio
import json
import types
import unittest
from unittest import mock

from tests.test_restart_durability import LATER, PLANTED, PlantRunOnDisk, Store


class AtomicStoreAndLiveStateTests(PlantRunOnDisk):
    def create_named_run(self, name: str) -> dict:
        state = self.command(
            "create_run", run_name=name, plant_name=name, planted_at=PLANTED
        )
        return next(run for run in state["runs"] if run["name"] == name)

    def storage(self):
        return self.entry.runtime_data["storage"]

    def test_pre_save_validation_error_never_poisons_live_run(self):
        self.start()
        run = self.create_named_run("Diesel")
        ServiceValidationError = self.plantrun.ServiceValidationError

        # handle_update_run sets friendly_name before validating base_config; without private
        # copies from storage.get_run / run_resolution, this poisons live storage.runs in place.
        for selector in (
            {"run_id": run["id"]},
            {"run_name": "Diesel"},
            {"use_active_run": True},
        ):
            with self.subTest(selector=selector):
                with self.assertRaises(ServiceValidationError):
                    self.service(
                        "update_run",
                        **selector,
                        friendly_name="POISONED",
                        base_config="not-a-dict",
                    )
                self.assertEqual(
                    self.panel("get_run", run_id=run["id"])["run"]["friendly_name"],
                    "Diesel",
                )

        # A subsequent valid write must not persist the rejected rename.
        self.service("add_note", run_id=run["id"], text="After rejected update")
        self.start()
        state = self.panel("get_state")
        self.assertEqual(state["runs"][0]["name"], "Diesel")
        self.assertEqual([e["text"] for e in state["journal_entries"]], ["After rejected update"])

    def test_harvested_phase_save_failure_leaves_active_run_and_live_state_intact(self):
        self.start()
        first = self.create_named_run("Diesel")
        second = self.create_named_run("Other")
        asyncio.run(self.storage().async_set_active_run_id(first["id"]))

        # First save fails (disk full): live state must stay active and active_run_id unchanged.
        with mock.patch.object(Store, "async_save", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                self.service("add_phase", run_id=first["id"], phase_name="Harvested")
        self.assertEqual(self.storage().active_run_id, first["id"])
        live_first = self.panel("get_run", run_id=first["id"])["run"]
        self.assertEqual(live_first["status"], "active")
        self.assertEqual(live_first["phases"][-1]["name"], "Germination")

        # Retrying Harvested succeeds and switches active_run_id to the remaining active run.
        self.service("add_phase", run_id=first["id"], phase_name="Harvested")
        self.assertEqual(self.storage().active_run_id, second["id"])

        self.start()
        state = self.panel("get_state")
        saved_first = next(r for r in state["runs"] if r["id"] == first["id"])
        self.assertEqual(saved_first["status"], "archived")
        self.assertEqual(saved_first["current_stage"], "Harvested")
        self.assertEqual(self.storage().active_run_id, second["id"])

    def test_storage_metadata_load_and_compat_run_are_atomic_on_save_failure(self):
        self.start()
        r1 = self.create_named_run("One")
        r2 = self.create_named_run("Two")
        asyncio.run(self.storage().async_set_active_run_id(r1["id"]))

        with mock.patch.object(Store, "async_save", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                asyncio.run(self.storage().async_set_active_run_id(r2["id"]))
        self.assertEqual(self.storage().active_run_id, r1["id"])

        with mock.patch.object(Store, "async_save", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                asyncio.run(
                    self.storage().async_set_daily_rollup(
                        r1["id"], "2026-04-20", {"energy_kwh": 9.9}
                    )
                )
        self.assertEqual(self.storage().daily_rollups, {})

        # Unrelated later write must not silently persist the failed active_run_id or rollup.
        self.service("add_note", run_id=r1["id"], text="Clean save")
        self.start()
        stored = json.loads(self.store_file.read_text(encoding="utf-8"))["data"]
        self.assertEqual(stored["active_run_id"], r1["id"])
        self.assertEqual(stored["daily_rollups"], {})

        # Migration save failure during async_load must leave storage uncommitted.
        fresh_storage = self.plantrun.PlantRunStorage(self.hass)
        self.store_file.write_text(
            json.dumps(
                {
                    "version": 2,
                    "minor_version": 1,
                    "key": "plantrun_store",
                    "data": {
                        "schema_version": 2,
                        "runs": [{"id": "old", "friendly_name": "Old", "start_time": PLANTED}],
                    },
                }
            ),
            encoding="utf-8",
        )
        with mock.patch.object(Store, "async_save", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                asyncio.run(fresh_storage.async_load())
        self.assertEqual(fresh_storage._data["legacy_v2"]["runs"], [])

        # Compatibility-run update failure must not mutate storage.runs in place,
        # and compatibility runs must survive unrelated domain commits.
        compat_run = self.plantrun.RunData(
            id="compat_1", friendly_name="Compat Before", start_time=PLANTED
        )
        self.storage().runs.append(compat_run)
        edited_compat = self.plantrun.RunData(
            id="compat_1", friendly_name="Compat Failed", start_time=PLANTED
        )
        with mock.patch.object(Store, "async_save", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                asyncio.run(self.storage().async_update_run(edited_compat))
        self.assertEqual(self.storage().get_run("compat_1").friendly_name, "Compat Before")

        self.service("add_note", run_id=r1["id"], text="Domain write keeps compat")
        self.assertEqual(self.storage().get_run("compat_1").friendly_name, "Compat Before")

    def test_blank_note_and_service_retries_stay_exact_across_all_selectors(self):
        self.start()
        run = self.create_named_run("Diesel")

        # Reconciled with base-six (06-4-refused-changes-tests): domain validation raises
        # ValidationError (a ValueError subclass), not ServiceValidationError.
        for selector in (
            {"run_id": run["id"]},
            {"run_name": "Diesel"},
            {"use_active_run": True},
        ):
            with self.subTest(selector=selector):
                with self.assertRaises(ValueError):
                    self.service("add_note", **selector, text="   ")
                self.service("add_note", **selector, text=f"After {next(iter(selector))}")

        first_note_id = self.journal()[0]["id"]
        with self.assertRaises(ValueError):
            self.service("update_note", run_id=run["id"], note_id=first_note_id, text="   ")

        # Failed add_note / add_phase / binding / delete_note retries stay exact. A cancelled one still saves.
        with mock.patch.object(Store, "async_save", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                self.service("add_note", run_id=run["id"], text="Watered")

        async def cancel_mid_save():
            handler = self.hass.services.get_handler("plantrun", "add_note")
            task = asyncio.create_task(
                handler(types.SimpleNamespace(data={"run_id": run["id"], "text": "Cancelled"}))
            )
            await asyncio.sleep(0)
            task.cancel()
            with self.assertRaises(asyncio.CancelledError):
                await task

        asyncio.run(cancel_mid_save())
        self.service("add_note", run_id=run["id"], text="Watered")

        with mock.patch.object(Store, "async_save", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                self.service("add_phase", run_id=run["id"], phase_name="Flowering")
        self.service("add_phase", run_id=run["id"], phase_name="Flowering")

        with mock.patch.object(Store, "async_save", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                self.service(
                    "add_binding", run_id=run["id"], metric_type="temperature", sensor_id="sensor.t1"
                )
        self.service("add_binding", run_id=run["id"], metric_type="temperature", sensor_id="sensor.t1")

        binding_id = self.panel("get_state")["sensor_bindings"][0]["id"]
        with mock.patch.object(Store, "async_save", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                self.service("remove_binding", run_id=run["id"], binding_id=binding_id)
        self.service("remove_binding", run_id=run["id"], binding_id=binding_id)

        watered_id = next(e["id"] for e in self.journal() if e["text"] == "Watered")
        with mock.patch.object(Store, "async_save", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                self.service("delete_note", run_id=run["id"], note_id=watered_id)
        self.service("delete_note", run_id=run["id"], note_id=watered_id)

        self.start()
        state = self.panel("get_state")
        self.assertEqual(
            [e["text"] for e in state["journal_entries"]],
            ["After run_id", "After run_name", "After use_active_run", "Cancelled"],
        )
        self.assertEqual(state["runs"][0]["current_stage"], "Flowering")
        self.assertIsNotNone(state["sensor_bindings"][0]["ended_at"])


if __name__ == "__main__":
    unittest.main()
