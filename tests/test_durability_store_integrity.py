"""Offline durability tests for PlantRunStorage data-integrity fixes.

Covers (without touching shared-note run_ids, which is handled independently by
07-shared-note-preserve-run-ids.patch):
- Clearing dry_yield_grams=None removes dry_yield_g while preserving other harvest details.
- update_run(status="ended") without end_time records current time rather than planted_at.
- Unreadable non-ISO dates are rejected with ValidationError instead of silent fallback.
- Switching cultivar clears the previous strain's SourcedDuration, while unrelated edits
  on the same strain preserve it.
- Permanently deleting a run prunes its daily_rollups while keeping surviving/compat rollups.
"""

from __future__ import annotations

import asyncio
import json
import unittest

from tests.test_restart_durability import LATER, PLANTED, PlantRunOnDisk


class StoreDataIntegrityTests(PlantRunOnDisk):
    def create_named_run(self, name: str, **fields) -> dict:
        state = self.command(
            "create_run", run_name=name, plant_name=name, planted_at=PLANTED, **fields
        )
        return next(run for run in state["runs"] if run["name"] == name)

    def storage(self):
        return self.entry.runtime_data["storage"]

    def test_clear_dry_yield_preserves_other_harvest_details_across_restart(self):
        self.start()
        run = self.create_named_run("Alpha")
        self.command(
            "archive_run",
            run_id=run["id"],
            occurred_at=LATER,
            harvest_details={"dry_yield_g": 42, "notes": "sticky"},
        )
        self.service("update_run", run_id=run["id"], dry_yield_grams=None)

        self.start()
        saved = self.panel("get_state")["runs"][0]
        self.assertEqual(saved["harvest_details"], {"notes": "sticky"})

    def test_update_run_status_ended_without_end_time_uses_current_time(self):
        self.start()
        run = self.create_named_run("Alpha")
        self.service("update_run", run_id=run["id"], status="ended")

        self.start()
        saved = self.panel("get_state")["runs"][0]
        self.assertEqual(saved["status"], "archived")
        self.assertGreater(saved["ended_at"], PLANTED)

    def test_unreadable_date_is_rejected_instead_of_silently_replaced(self):
        self.start()
        run = self.create_named_run("Beta")
        with self.assertRaisesRegex(ValueError, "not an ISO date"):
            self.service("update_run", run_id=run["id"], planted_date="1.5.2026")

        self.start()
        saved = self.panel("get_state")["runs"][0]
        self.assertEqual(saved["planted_at"], PLANTED)

    def test_switching_cultivar_clears_prior_sourced_duration_but_same_strain_keeps_it(self):
        self.start()
        duration = {
            "minimum_days": 56,
            "maximum_days": 63,
            "meaning": "flowering",
            "start_event": "12/12",
            "source": "https://example.invalid/blue",
            "original_wording": "8-9 weeks",
        }
        run = self.create_named_run("Alpha", strain="Blue Dream", breeder="HSO", duration=duration)

        # Unrelated update on the same run must keep the sourced duration.
        self.service("update_run", run_id=run["id"], friendly_name="Alpha Renamed")
        self.assertEqual(self.panel("get_state")["plants"][0]["strain"]["duration"], duration)

        # Switching to a different strain must clear the previous strain's sourced duration.
        self.service("set_cultivar", run_id=run["id"], cultivar_name="White Widow")

        self.start()
        plant = self.panel("get_state")["plants"][0]
        self.assertEqual(plant["strain"]["name"], "White Widow")
        self.assertIsNone(plant["strain"]["duration"])

    def test_permanent_deletion_prunes_daily_rollups_but_keeps_surviving_and_compat_rollups(self):
        self.start()
        keep = self.create_named_run("Keep")
        drop = self.create_named_run("Drop")
        compat = self.plantrun.RunData(id="compat_1", friendly_name="Compat", start_time=PLANTED)
        self.storage().runs.append(compat)
        asyncio.run(self.storage().async_set_daily_rollup(keep["id"], "2026-04-20", {"energy_kwh": 1.1}))
        asyncio.run(self.storage().async_set_daily_rollup(drop["id"], "2026-04-20", {"energy_kwh": 3.2}))
        asyncio.run(self.storage().async_set_daily_rollup("compat_1", "2026-04-20", {"energy_kwh": 2.2}))

        self.command("delete_run", run_id=drop["id"], confirmation_name="Drop")

        self.start()
        stored = json.loads(self.store_file.read_text(encoding="utf-8"))["data"]
        self.assertNotIn(drop["id"], stored["daily_rollups"])
        self.assertIn(keep["id"], stored["daily_rollups"])
        self.assertIn("compat_1", stored["daily_rollups"])


if __name__ == "__main__":
    unittest.main()
