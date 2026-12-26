"""Offline durability tests for idempotent import_bundle retries and options preservation.

Covers:
- import_bundle retry after save failure, shared tent light_schedule set on one run,
  medium/substrate alias, omitted initial_stage with custom stage_plan, case-insensitive
  tent matching, retry after a run progressed stages, and genuine collision rejection.
- Options flow non-pricing terminal steps preserving saved electricity_price_per_kwh and currency.
"""

from __future__ import annotations

import asyncio
import importlib
import sys
import unittest
from unittest import mock

from tests.test_restart_durability import LATER, PLANTED, PlantRunOnDisk, Store


class ImportBundleAndOptionsPreservationTests(PlantRunOnDisk):
    def test_import_bundle_retry_accepts_valid_repeats_and_rejects_collisions(self):
        self.start()
        ledger = {
            "tent_name": "Growzelt",
            "runs": [
                {
                    "run_name": "One",
                    "plant_name": "One",
                    "planted_at": PLANTED,
                    "light_schedule": "18/6",
                    "medium": "All-Mix",
                    "stage_plan": ["Soaking", "Germination", "Seedling"],
                },
                {"run_name": "Two", "plant_name": "Two", "planted_at": PLANTED},
            ],
            "journal_entries": [{"run_name": "One", "text": "Planted", "occurred_at": PLANTED}],
        }

        # First attempt fails on disk write -> retry succeeds cleanly.
        with mock.patch.object(Store, "async_save", side_effect=OSError("disk full")):
            with self.assertLogs("custom_components.plantrun", "ERROR"), self.assertRaisesRegex(
                RuntimeError, "persistence_failed"
            ):
                self.command("import_bundle", **ledger)
        first = self.command("import_bundle", **ledger)

        # Exact retry, case-insensitive tent name, and retry after stage progression all succeed.
        self.assertEqual(self.command("import_bundle", **ledger), first)
        self.assertEqual(self.command("import_bundle", **{**ledger, "tent_name": "growzelt"}), first)

        one_id = next(r["id"] for r in first["runs"] if r["name"] == "One")
        progressed = self.command(
            "change_stage", run_id=one_id, target_stage="Seedling", occurred_at=LATER
        )
        self.assertEqual(self.command("import_bundle", **ledger), progressed)

        # Genuine collision on permanent fact is still rejected.
        conflicting = {
            **ledger,
            "runs": [{**ledger["runs"][0], "container": "11 L"}, ledger["runs"][1]],
        }
        with self.assertRaisesRegex(RuntimeError, "invalid_command: import collision"):
            self.command("import_bundle", **conflicting)

    def test_options_flow_non_pricing_actions_preserve_saved_options(self):
        saved_options = {"electricity_price_per_kwh": 0.31, "currency": "CHF"}
        self.start()
        self.entry.options = dict(saved_options)
        run = self.create_run()
        sys.modules["custom_components.plantrun.providers_seedfinder"].async_fetch_cultivar_image_url = None
        cf = importlib.import_module("custom_components.plantrun.config_flow")

        def new_flow():
            flow = cf.PlantRunOptionsFlowHandler(self.entry)
            flow.hass = self.hass
            flow._target_run_id = run["id"]
            return flow

        create_flow = new_flow()
        create_flow._create_friendly_name = "From Wizard"
        create_flow._create_seedfinder_results = []
        results = [
            asyncio.run(create_flow.async_step_create_run_details({"cultivar_result": "None"})),
            asyncio.run(new_flow().async_step_add_phase({"phase_name": "Flowering"})),
            asyncio.run(new_flow().async_step_add_note({"text": "From dialog"})),
            asyncio.run(
                new_flow().async_step_add_binding({"metric_type": "light", "sensor_id": "sensor.lux"})
            ),
            asyncio.run(new_flow().async_step_end_run({"confirm": False})),
        ]
        for res in results:
            self.assertEqual(res["type"], "create_entry")
            self.assertEqual(res["data"], saved_options)


if __name__ == "__main__":
    unittest.main()
