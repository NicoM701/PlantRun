"""Regression tests for update_note on shared multi-plant journal entries.

Covers multi-plant shared journal entries (including mobile visit entries and
cover attachments), single-plant compatibility, persistence across reload and
hard restart, refused updates, and overlapping writes without losing edits.
"""

import asyncio
import base64
import types
import unittest
from datetime import datetime, timedelta, timezone

from tests.test_overlapping_writes import Gate, settle
from tests.test_restart_durability import LATER, LIMIT, PLANTED, PNG, PlantRunOnDisk, Store

PLANTED_TWO = "2020-04-02T08:00:00+00:00"
FOLLOW_UP = "2020-04-25T10:00:00+00:00"


class SharedJournalNoteUpdateTests(PlantRunOnDisk):
    def create_named_run(self, name: str, *, planted_at: str = PLANTED, **fields):
        state = self.command(
            "create_run",
            run_name=name,
            plant_name=name,
            planted_at=planted_at,
            **fields,
        )
        return next(run for run in state["runs"] if run["name"] == name)

    def reload_entry(self):
        asyncio.run(self.plantrun.async_unload_entry(self.hass, self.entry))
        asyncio.run(self.plantrun.async_setup_entry(self.hass, self.entry))

    def photo_upload(self, tag: bytes):
        return {
            "data": base64.b64encode(PNG + tag).decode("ascii"),
            "file_name": f"{tag.decode('ascii')}.png",
            "caption": f"Caption {tag.decode('ascii')}",
        }

    def add_shared_entry(self, runs, text: str, **fields):
        payload = {
            "tent_id": runs[0]["tent_id"],
            "run_ids": [run["id"] for run in runs],
            "occurred_at": LATER,
            "text": text,
            **fields,
        }
        return self.command("create_journal_entry", **payload)["journal_entries"][-1]

    def test_update_note_on_shared_entry_preserves_second_plant_cover_and_metadata_across_reload_and_restart(self):
        self.start()
        run_a = self.create_named_run("Plant Alpha")
        run_b = self.create_named_run("Plant Beta", planted_at=PLANTED_TWO)

        details = {
            "source": "mobile_visit",
            "visit_seconds": 45,
            "follow_up_at": FOLLOW_UP,
        }
        snapshot = {"sensor.tent_temp": "23.4 °C", "captured_at": LATER}
        shared = self.add_shared_entry(
            [run_a, run_b],
            "Both inspected",
            entry_type="inspect",
            details=details,
            sensor_snapshot=snapshot,
            attachments=[self.photo_upload(b"shared")],
        )
        attachment_id = shared["attachments"][0]["id"]
        self.command("set_plant_cover", run_id=run_b["id"], attachment_id=attachment_id)

        only_a = self.add_entry(run_a, "Only Alpha")
        only_b = self.add_entry(run_b, "Only Beta")
        tent_only = self.command(
            "create_journal_entry",
            tent_id=run_a["tent_id"],
            run_ids=[],
            entry_type="lighting",
            text="Tent light adjusted",
            occurred_at=LATER,
        )["journal_entries"][-1]

        self.service("update_note", run_id=run_a["id"], note_id=shared["id"], text="Both inspected and watered")

        def assert_expected(stage: str):
            state = self.panel("get_state")
            entries_by_id = {entry["id"]: entry for entry in state["journal_entries"]}
            self.assertEqual(len(state["journal_entries"]), 4, stage)
            updated = entries_by_id[shared["id"]]
            self.assertEqual(updated["text"], "Both inspected and watered", stage)
            self.assertEqual(updated["run_ids"], [run_a["id"], run_b["id"]], stage)
            self.assertEqual(updated["created_at"], shared["created_at"], stage)
            self.assertEqual(updated["entry_type"], "inspect", stage)
            self.assertEqual(updated["details"], details, stage)
            self.assertEqual(updated["sensor_snapshot"], snapshot, stage)
            self.assertEqual(updated["attachments"], shared["attachments"], stage)

            self.assertEqual(entries_by_id[only_a["id"]], only_a, stage)
            self.assertEqual(entries_by_id[only_b["id"]], only_b, stage)
            self.assertEqual(entries_by_id[tent_only["id"]], tent_only, stage)

            plant_b = next(plant for plant in state["plants"] if plant["id"] == run_b["plant_id"])
            self.assertEqual(plant_b["cover_attachment_id"], attachment_id, stage)

            projected_a = self.panel("get_run", run_id=run_a["id"])["run"]
            projected_b = self.panel("get_run", run_id=run_b["id"])["run"]
            self.assertEqual(
                {note["id"]: note["text"] for note in projected_a["notes"]},
                {shared["id"]: "Both inspected and watered", only_a["id"]: "Only Alpha"},
                stage,
            )
            self.assertEqual(
                {note["id"]: note["text"] for note in projected_b["notes"]},
                {shared["id"]: "Both inspected and watered", only_b["id"]: "Only Beta"},
                stage,
            )
            self.assertEqual(projected_b["image_url"], shared["attachments"][0]["url"], stage)
            self.assertEqual(projected_b["image_source"], "journal", stage)

        assert_expected("immediately after update_note")
        self.reload_entry()
        assert_expected("after config entry reload")
        self.start()
        assert_expected("after hard restart from disk")

    def test_update_note_from_second_and_third_plant_preserves_order_and_allows_chained_edits(self):
        self.start()
        run_a = self.create_named_run("Plant A")
        run_b = self.create_named_run("Plant B")
        run_c = self.create_named_run("Plant C")
        shared = self.add_shared_entry([run_a, run_b, run_c], "Initial shared check")

        # Edit through middle plant by run_name, then through third plant by run_id.
        self.service("update_note", run_name="Plant B", note_id=shared["id"], text="Edited via B")
        self.service("update_note", run_id=run_c["id"], note_id=shared["id"], text="Edited via C")

        # Follow up with a panel edit preserving all three run_ids, then another service edit via A.
        current = self.journal()[0]
        self.command(
            "update_journal_entry",
            entry_id=current["id"],
            tent_id=current["tent_id"],
            run_ids=current["run_ids"],
            entry_type="inspect",
            text="Panel edit",
            occurred_at=LATER,
        )
        self.service("update_note", run_id=run_a["id"], note_id=shared["id"], text="Edited via A")

        self.start()
        entries = self.journal()
        self.assertEqual(len(entries), 1)
        self.assertEqual(entries[0]["id"], shared["id"])
        self.assertEqual(entries[0]["text"], "Edited via A")
        self.assertEqual(entries[0]["run_ids"], [run_a["id"], run_b["id"], run_c["id"]])
        self.assertEqual(entries[0]["entry_type"], "inspect")
        for run in (run_a, run_b, run_c):
            projected = self.panel("get_run", run_id=run["id"])["run"]
            self.assertEqual([(n["id"], n["text"]) for n in projected["notes"]], [(shared["id"], "Edited via A")])

    def test_update_note_on_shared_entry_keeps_archived_second_run_linked(self):
        self.start()
        run_a = self.create_named_run("Active Plant")
        run_b = self.create_named_run("Harvested Plant")
        shared = self.add_shared_entry([run_a, run_b], "Shared care")

        self.command(
            "archive_run",
            run_id=run_b["id"],
            occurred_at="2020-05-01T12:00:00+00:00",
            harvest_details={"dry_yield_g": 55.0, "summary": "Good harvest"},
        )
        self.service("update_note", run_id=run_a["id"], note_id=shared["id"], text="Shared care clarified")

        self.start()
        state = self.panel("get_state")
        entry = state["journal_entries"][0]
        archived = next(run for run in state["runs"] if run["id"] == run_b["id"])
        self.assertEqual(entry["text"], "Shared care clarified")
        self.assertEqual(entry["run_ids"], [run_a["id"], run_b["id"]])
        self.assertEqual(archived["status"], "archived")
        self.assertEqual(archived["harvest_details"], {"dry_yield_g": 55.0, "summary": "Good harvest"})
        projected_b = self.panel("get_run", run_id=run_b["id"])["run"]
        self.assertEqual([n["text"] for n in projected_b["notes"]], ["Shared care clarified"])

    def test_update_note_with_unchanged_text_still_keeps_second_plant(self):
        self.start()
        run_a = self.create_named_run("Plant A")
        run_b = self.create_named_run("Plant B")
        shared = self.add_shared_entry([run_a, run_b], "Geprüft")

        self.service("update_note", run_id=run_a["id"], note_id=shared["id"], text="Geprüft")

        self.start()
        entries = self.journal()
        self.assertEqual(len(entries), 1)
        self.assertEqual(entries[0]["run_ids"], [run_a["id"], run_b["id"]])

    def test_refused_blank_update_note_on_shared_entry_preserves_state_and_allows_retry(self):
        self.start()
        run_a = self.create_named_run("Plant A")
        run_b = self.create_named_run("Plant B")
        shared = self.add_shared_entry(
            [run_a, run_b],
            "Original shared text",
            attachments=[self.photo_upload(b"keep")],
        )
        self.command("set_plant_cover", run_id=run_b["id"], attachment_id=shared["attachments"][0]["id"])
        before_state = self.panel("get_state")
        before_runs = self.panel("get_runs")

        with self.assertRaises(ValueError):
            self.service("update_note", run_id=run_a["id"], note_id=shared["id"], text="   ")

        self.assertEqual(self.panel("get_state"), before_state)
        self.assertEqual(self.panel("get_runs"), before_runs)

        self.service("update_note", run_id=run_a["id"], note_id=shared["id"], text="Valid retry")
        self.start()
        state = self.panel("get_state")
        self.assertEqual(len(state["journal_entries"]), 1)
        self.assertEqual(state["journal_entries"][0]["text"], "Valid retry")
        self.assertEqual(state["journal_entries"][0]["run_ids"], [run_a["id"], run_b["id"]])
        plant_b = next(plant for plant in state["plants"] if plant["id"] == run_b["plant_id"])
        self.assertEqual(plant_b["cover_attachment_id"], shared["attachments"][0]["id"])

    def test_storage_projection_attachment_edit_on_shared_entry_preserves_all_run_ids(self):
        self.start()
        run_a = self.create_named_run("Plant A")
        run_b = self.create_named_run("Plant B")
        shared = self.add_shared_entry(
            [run_a, run_b],
            "Shared photo entry",
            attachments=[self.photo_upload(b"cap")],
        )
        attachment_id = shared["attachments"][0]["id"]
        self.command("set_plant_cover", run_id=run_b["id"], attachment_id=attachment_id)

        storage = self.hass.data["plantrun"][self.entry.entry_id]["storage"]
        projected_a = storage.get_run(run_a["id"])
        projected_a.notes[0].attachments[0]["caption"] = "Updated caption"
        asyncio.run(storage.async_update_run(projected_a))

        self.start()
        state = self.panel("get_state")
        entry = state["journal_entries"][0]
        self.assertEqual(entry["run_ids"], [run_a["id"], run_b["id"]])
        self.assertEqual(entry["attachments"][0]["caption"], "Updated caption")
        plant_b = next(plant for plant in state["plants"] if plant["id"] == run_b["plant_id"])
        self.assertEqual(plant_b["cover_attachment_id"], attachment_id)

    def test_single_plant_compatibility_for_add_update_and_delete_note(self):
        self.start()
        run = self.create_named_run("Solo Plant")
        self.service("add_note", run_id=run["id"], text="First note")
        entry = self.journal()[0]
        self.assertEqual(entry["run_ids"], [run["id"]])
        self.assertIsNone(entry["entry_type"])

        with_photo = self.add_entry(
            run,
            "Photo note",
            entry_type="inspect",
            details={"checked": True},
            attachments=[self.photo_upload(b"solo")],
        )
        self.command("set_plant_cover", run_id=run["id"], attachment_id=with_photo["attachments"][0]["id"])

        self.service("update_note", run_id=run["id"], note_id=with_photo["id"], text="Photo note edited")
        with self.assertRaises(self.plantrun.ServiceValidationError):
            self.service("update_note", run_id=run["id"], note_id="missing-id", text="No-op")

        self.reload_entry()
        self.start()
        state = self.panel("get_state")
        entries_by_id = {item["id"]: item for item in state["journal_entries"]}
        self.assertEqual(len(state["journal_entries"]), 2)
        updated = entries_by_id[with_photo["id"]]
        self.assertEqual(updated["text"], "Photo note edited")
        self.assertEqual(updated["run_ids"], [run["id"]])
        self.assertEqual(updated["created_at"], with_photo["created_at"])
        self.assertEqual(updated["entry_type"], "inspect")
        self.assertEqual(updated["details"], {"checked": True})
        self.assertEqual(updated["attachments"], with_photo["attachments"])
        self.assertEqual(state["plants"][0]["cover_attachment_id"], with_photo["attachments"][0]["id"])

        self.service("delete_note", run_id=run["id"], note_id=entry["id"])
        self.start()
        self.assertEqual([item["id"] for item in self.journal()], [with_photo["id"]])

    def test_permanent_deletion_of_one_run_and_delete_note_semantics_on_shared_entry(self):
        self.start()
        run_a = self.create_named_run("Plant A")
        run_b = self.create_named_run("Plant B")
        shared_keep = self.add_shared_entry([run_a, run_b], "Keep after B deleted")
        shared_delete = self.add_shared_entry([run_a, run_b], "Delete via service")

        # delete_note removes the shared entry from both runs, matching delete_journal_entry.
        self.service("delete_note", run_id=run_a["id"], note_id=shared_delete["id"])
        self.assertEqual([item["id"] for item in self.journal()], [shared_keep["id"]])
        self.assertEqual([n["id"] for n in self.panel("get_run", run_id=run_b["id"])["run"]["notes"]], [shared_keep["id"]])

        # Permanent deletion of Plant B keeps the remaining shared entry on Plant A; update_note still works.
        self.command("delete_run", run_id=run_b["id"], confirmation_name="Plant B")
        self.service("update_note", run_id=run_a["id"], note_id=shared_keep["id"], text="Still editable on A")

        self.start()
        entries = self.journal()
        self.assertEqual(len(entries), 1)
        self.assertEqual(entries[0]["id"], shared_keep["id"])
        self.assertEqual(entries[0]["text"], "Still editable on A")
        self.assertEqual(entries[0]["run_ids"], [run_a["id"]])

    def test_update_note_on_shared_entry_preserves_second_plants_cover_photo(self):
        self.start()
        run_a = self.create_named_run("Plant Alpha")
        run_b = self.create_named_run("Plant Beta", planted_at=PLANTED_TWO)
        shared = self.add_shared_entry(
            [run_a, run_b],
            "Shared cover photo",
            attachments=[self.photo_upload(b"cover")],
        )
        attachment_id = shared["attachments"][0]["id"]
        self.command("set_plant_cover", run_id=run_b["id"], attachment_id=attachment_id)

        self.service("update_note", run_id=run_a["id"], note_id=shared["id"], text="Caption clarified")
        self.start()

        state = self.panel("get_state")
        plant_b = next(plant for plant in state["plants"] if plant["id"] == run_b["plant_id"])
        self.assertEqual(plant_b["cover_attachment_id"], attachment_id)
        projected_b = self.panel("get_run", run_id=run_b["id"])["run"]
        self.assertEqual(projected_b["image_url"], shared["attachments"][0]["url"])
        self.assertEqual(projected_b["image_source"], "journal")

    def test_mobile_visit_shared_entry_keeps_both_plants_logged_after_update_note(self):
        self.start()
        from custom_components.plantrun import door_prompt

        run_a = self.create_named_run("Minze")
        run_b = self.create_named_run("Rosmarin")
        now = datetime.now(timezone.utc)
        shared = self.add_shared_entry(
            [run_a, run_b],
            "Geprüft",
            occurred_at=now.isoformat(),
            entry_type="inspect",
            details={"source": "mobile_visit", "visit_seconds": 30},
        )

        self.service("update_note", run_id=run_a["id"], note_id=shared["id"], text="Geprüft + nachgegossen")
        self.reload_entry()
        self.start()

        state = self.panel("get_state")
        entry = state["journal_entries"][0]
        latest_stamp = max(
            datetime.fromisoformat(entry["occurred_at"]),
            datetime.fromisoformat(entry["created_at"]),
        )
        # Pick a timezone far from midnight so a later visit stays on the same local day.
        tz = timezone(timedelta(hours=12)) if latest_stamp.astimezone(timezone.utc).hour == 23 else timezone.utc
        opened = latest_stamp.astimezone(tz) + timedelta(seconds=1)
        later_same_day = opened + timedelta(seconds=1)
        # Neither plant should appear unlogged for today after updating the shared visit entry.
        self.assertEqual(door_prompt.pending_visit(state, opened, later_same_day), ())
        self.assertEqual(entry["run_ids"], [run_a["id"], run_b["id"]])
        self.assertEqual(entry["details"], {"source": "mobile_visit", "visit_seconds": 30})


class SharedJournalOverlappingWritesTests(PlantRunOnDisk):
    def setUp(self):
        super().setUp()
        self.saves, self.requests = Gate(), Gate()
        test = self

        class HeldStore(Store):
            async def async_save(self, data):
                await test.saves.passed()
                await super().async_save(data)

        self.store = HeldStore
        self.start()

        async def search(_breeder, strain, session=None):
            await self.requests.passed()
            return [
                self.plantrun.CultivarSnapshot(
                    name=strain,
                    breeder="Breeder",
                    detail_url="https://example.invalid/strain",
                )
            ]

        async def picture(_page, _strain=None, session=None):
            await self.requests.passed()
            return types.SimpleNamespace(url="https://example.invalid/seedfinder.jpg")

        self.plantrun.async_search_cultivar = search
        self.plantrun.async_fetch_cultivar_image = picture

        run_a = self.command(
            "create_run", run_name="Plant A", plant_name="Plant A", planted_at=PLANTED
        )["runs"][-1]
        run_b = self.command(
            "create_run", run_name="Plant B", plant_name="Plant B", planted_at=PLANTED_TWO
        )["runs"][-1]
        self.run_a, self.run_b, self.tent_id = run_a["id"], run_b["id"], run_a["tent_id"]
        self.shared_id = self.command(
            "create_journal_entry",
            tent_id=self.tent_id,
            run_ids=[self.run_a, self.run_b],
            entry_type="inspect",
            text="Shared original",
            occurred_at=LATER,
            details={"source": "mobile_visit"},
        )["journal_entries"][-1]["id"]
        self.private_b_id = self.command(
            "create_journal_entry",
            tent_id=self.tent_id,
            run_ids=[self.run_b],
            text="Private B",
            occurred_at=LATER,
        )["journal_entries"][-1]["id"]
        self.file_at_start = self.store_file.read_bytes()

    def begin(self):
        self.saves.held = self.requests.held = False
        self.store_file.write_bytes(self.file_at_start)
        self.start()

        async def search(_breeder, strain, session=None):
            await self.requests.passed()
            return [
                self.plantrun.CultivarSnapshot(
                    name=strain,
                    breeder="Breeder",
                    detail_url="https://example.invalid/strain",
                )
            ]

        async def picture(_page, _strain=None, session=None):
            await self.requests.passed()
            return types.SimpleNamespace(url="https://example.invalid/seedfinder.jpg")

        self.plantrun.async_search_cultivar = search
        self.plantrun.async_fetch_cultivar_image = picture
        self.saves.held = self.requests.held = True

    def service_call(self, name, **data):
        handler = self.hass.services.get_handler("plantrun", name)
        return handler(types.SimpleNamespace(data=data))

    def panel_command(self, name, **payload):
        application = self.hass.data["plantrun"][self.entry.entry_id]["application"]
        return application.execute(name, payload)

    async def run_overlapping(self, first_call, second_call):
        tasks = []
        for call in (first_call, second_call):
            tasks.append(asyncio.ensure_future(call))
            await settle()
            self.assertTrue(self.saves.waiting or self.requests.waiting)
        while self.saves.waiting or self.requests.waiting:
            if self.saves.waiting:
                await self.saves.let_all_go()
            if self.requests.waiting:
                await self.requests.let_all_go()
        results = await asyncio.wait_for(asyncio.gather(*tasks, return_exceptions=True), LIMIT)
        return [item if isinstance(item, BaseException) else None for item in results]

    def test_overlapping_update_note_on_shared_entry_and_other_plant_edits_preserve_all_data(self):
        scenarios = [
            (
                "panel entry on B",
                lambda: self.panel_command(
                    "create_journal_entry",
                    tent_id=self.tent_id,
                    run_ids=[self.run_b],
                    text="Panel on B",
                    occurred_at=LATER,
                ),
                lambda state: self.assertIn(
                    ("Panel on B", [self.run_b]),
                    [(e["text"], e["run_ids"]) for e in state["journal_entries"]],
                ),
            ),
            (
                "phase change on B",
                lambda: self.service_call("add_phase", run_id=self.run_b, phase_name="Flowering"),
                lambda state: self.assertEqual(
                    next(r for r in state["runs"] if r["id"] == self.run_b)["current_stage"],
                    "Flowering",
                ),
            ),
            (
                "cultivar search on B",
                lambda: self.service_call(
                    "set_cultivar", run_id=self.run_b, cultivar_name="Haze", breeder="Breeder"
                ),
                lambda state: self.assertEqual(
                    next(
                        p
                        for p in state["plants"]
                        if p["id"] == next(r for r in state["runs"] if r["id"] == self.run_b)["plant_id"]
                    )["strain"]["name"],
                    "Haze",
                ),
            ),
        ]

        for label, other_factory, check_other in scenarios:
            for order in ("update_first", "other_first"):
                with self.subTest(label, order=order):
                    self.begin()
                    update = lambda: self.service_call(
                        "update_note",
                        run_id=self.run_a,
                        note_id=self.shared_id,
                        text="Shared edited",
                    )
                    first, second = (update(), other_factory()) if order == "update_first" else (other_factory(), update())
                    errors = asyncio.run(self.run_overlapping(first, second))
                    self.assertEqual(errors, [None, None])

                    self.saves.held = self.requests.held = False
                    self.start()
                    state = self.panel("get_state")
                    entries_by_id = {e["id"]: e for e in state["journal_entries"]}
                    self.assertEqual(entries_by_id[self.shared_id]["text"], "Shared edited")
                    self.assertEqual(entries_by_id[self.shared_id]["run_ids"], [self.run_a, self.run_b])
                    self.assertEqual(entries_by_id[self.shared_id]["details"], {"source": "mobile_visit"})
                    self.assertEqual(entries_by_id[self.private_b_id]["text"], "Private B")
                    self.assertEqual(entries_by_id[self.private_b_id]["run_ids"], [self.run_b])
                    check_other(state)


if __name__ == "__main__":
    unittest.main()
