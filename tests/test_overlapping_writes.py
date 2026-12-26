"""Two writers at the same time: nothing that PlantRun confirmed is lost, and nothing deleted comes back.

Every save replaces the whole file, so two writers must never start from the same old state. The
tests decide when a save, a load or a request to SeedFinder ends. So every order is exact, and
nothing depends on time.
"""

import asyncio
import importlib
import itertools
import sys
import types
import unittest

from tests import test_stability_lifecycle as doubles
from tests.test_restart_durability import LATER, PlantRunOnDisk, Store

MINE, SEEDFINDER = "https://example.invalid/mine.jpg", "https://example.invalid/seedfinder.jpg"
HAZE = {"cultivar_name": "Haze", "breeder": "Breeder"}
FOUND = {"strain": ("Haze", "Breeder"), "image": SEEDFINDER}
WITH_PANEL_ENTRY = {"entries": ["First", "Panel", "Second"]}
# What a person sees at the start of every case, see OverlappingWritesTests.shown.
START = {
    "runs": ["Diesel"], "active": "Diesel", "status": "active", "stage": "Germination",
    "strain": ("Old", "Breeder"), "flowering": None, "image": None, "entries": ["First", "Second"],
    "sensors": ["sensor.probe"], "summaries": 0,
}
FLOWERING = {
    "minimum_days": 63, "maximum_days": 70, "meaning": "Flowering", "start_event": "Flowering",
    "source": "Seed packet", "original_wording": "9-10 weeks",
}


class Gate:
    """A held gate keeps every caller waiting until the test lets it go on."""

    def __init__(self):
        self.held, self.waiting = False, []

    async def passed(self):
        if self.held:
            turn = asyncio.get_running_loop().create_future()
            self.waiting.append(turn)
            try:
                await turn
            finally:
                self.waiting.remove(turn)

    async def let_all_go(self, newest_first=False):
        """One after the other."""
        while self.waiting:
            self.waiting[-1 if newest_first else 0].set_result(None)
            await settle()


async def settle():
    """Run everything that does not wait at a gate. One save takes 20 turns, see Store."""
    for _ in range(50):
        await asyncio.sleep(0)


class OverlappingWritesTests(PlantRunOnDisk):
    def setUp(self):
        super().setUp()
        self.saves, self.loads, self.requests = Gate(), Gate(), Gate()
        test = self

        class HeldStore(Store):
            async def async_load(self):
                data = await super().async_load()
                await test.loads.passed()
                return data

            async def async_save(self, data):
                await test.saves.passed()
                await super().async_save(data)

        self.store = HeldStore
        self.start()

        async def search(_breeder, strain, session=None):
            await self.requests.passed()
            page = "https://example.invalid/strain"
            return [self.plantrun.CultivarSnapshot(name=strain, breeder="Breeder", detail_url=page)]

        async def picture(_page, _strain=None, session=None):
            await self.requests.passed()
            return types.SimpleNamespace(url=SEEDFINDER)

        self.plantrun.async_search_cultivar = search
        self.plantrun.async_fetch_cultivar_image = picture
        probe = {"metric_type": "soil_moisture", "entity_id": "sensor.probe"}
        run = self.create_run(strain="Old", breeder="Breeder", bindings=[probe])
        self.run_id, self.tent_id = run["id"], run["tent_id"]
        self.first, self.second = (self.add_entry(run, text)["id"] for text in ("First", "Second"))
        self.probe = self.panel("get_state")["sensor_bindings"][0]["id"]
        self.file_at_start = self.store_file.read_bytes()
        self.assertEqual(self.shown(), START)

    def restart(self):
        """Set PlantRun up from the file. Only its modules stay, test_restart_durability reloads those too."""
        self.saves.held = self.loads.held = self.requests.held = False
        self.hass.data, self.hass.services = {}, doubles.FakeServices()
        self.entry = self.plantrun.ConfigEntry()
        self.entry.options = {}
        self.hass.config_entries.async_entries = lambda _domain: [self.entry]
        asyncio.run(self.plantrun.async_setup_entry(self.hass, self.entry))

    def begin(self):
        """Go back to the start. From here on, saves and requests wait for the test."""
        self.store_file.write_bytes(self.file_at_start)
        self.restart()
        self.saves.held = self.requests.held = True

    def shown(self):
        """What a person sees. The details are those of the first run."""
        state = self.panel("get_state")
        run, plant = (state["runs"] or [{}])[0], (state["plants"] or [{}])[0]
        strain = plant.get("strain")
        flowering = strain and strain["duration"]
        storage = self.hass.data["plantrun"][self.entry.entry_id]["storage"]
        return {
            "runs": [run["name"] for run in state["runs"]],
            "active": next((run["name"] for run in state["runs"] if run["id"] == storage.active_run_id), None),
            "status": run.get("status"),
            "stage": run.get("current_stage"),
            "strain": strain and (strain["name"], strain["breeder"]),
            "flowering": flowering and (flowering["minimum_days"], flowering["maximum_days"]),
            "image": plant.get("image"),
            "entries": sorted(entry["text"] for entry in state["journal_entries"]),
            "sensors": sorted(item["entity_id"] for item in state["sensor_bindings"] if not item["ended_at"]),
            "summaries": len(storage.daily_rollups),
        }

    def assert_kept(self, changed):
        """PlantRun shows exactly these changes, and still does after a restart."""
        expected = {**START, **changed}
        self.assertEqual(self.shown(), expected)
        self.restart()
        self.assertEqual(self.shown(), expected, "after a restart")

    def assert_refused(self, errors, refused, reason):
        """This one call reports the reason, the others worked."""
        self.assertRegex(str(errors[refused]), reason)
        self.assertEqual([error for index, error in enumerate(errors) if index != refused], [None])

    # Coroutines of the writers.

    def service_call(self, name, **data):
        handler = self.hass.services.get_handler("plantrun", name)
        return handler(types.SimpleNamespace(data={"run_id": self.run_id, **data}))

    def panel_command(self, name, **payload):
        application = self.hass.data["plantrun"][self.entry.entry_id]["application"]
        return application.execute(name, payload)

    def panel_entry(self):
        return self.panel_command("create_journal_entry", **self.entry_fields("Panel"))

    def panel_strain(self, strain, breeder, **more):
        return self.panel_command("update_run", run_id=self.run_id, strain=strain, breeder=breeder, **more)

    def search(self):
        return self.service_call("set_cultivar", **HAZE)

    def entry_fields(self, text):
        return {"text": text, "tent_id": self.tent_id, "run_ids": [self.run_id], "occurred_at": LATER}

    async def reload(self):
        await self.plantrun.async_unload_entry(self.hass, self.entry)
        await self.plantrun.async_setup_entry(self.hass, self.entry)

    def settings_dialog(self, strain):
        """The last step of a new run with one sensor. A strain from SeedFinder needs a request for its picture."""
        provider = sys.modules["custom_components.plantrun.providers_seedfinder"]
        provider.async_fetch_cultivar_image_url = None
        dialogs = importlib.import_module("custom_components.plantrun.config_flow")

        async def picture(_page, session=None):
            await self.requests.passed()
            return SEEDFINDER

        async def call(_domain, name, data, blocking):
            await self.service_call(name, **data)

        dialogs.async_fetch_cultivar_image_url = picture
        self.hass.services.async_call = call
        dialog = dialogs.PlantRunOptionsFlowHandler(self.entry)
        dialog.hass = self.hass
        dialog._create_friendly_name = "Dialog"
        dialog._create_seedfinder_results = [
            self.plantrun.CultivarSnapshot(name="Haze", breeder="Breeder", detail_url="https://example.invalid/strain")
        ]
        return dialog.async_step_create_run_details(
            {"cultivar_result": strain, "temperature_sensor": "sensor.dialog"}
        )

    # Every writer: what it gets, and what a person sees afterwards.

    def services(self):
        return {
            "create_run": ({"friendly_name": "Second"}, {"runs": ["Diesel", "Second"], "active": "Second"}),
            "create_daily_rollup": ({}, {"summaries": 1}),
            "add_phase": ({"phase_name": "Flowering"}, {"stage": "Flowering"}),
            "add_note": ({"text": "Automation"}, {"entries": ["Automation", "First", "Second"]}),
            "update_note": ({"note_id": self.first, "text": "Corrected"}, {"entries": ["Corrected", "Second"]}),
            "delete_note": ({"note_id": self.second}, {"entries": ["First"]}),
            "end_run": ({}, {"status": "archived", "active": None, "sensors": []}),
            "set_cultivar": ({"cultivar_name": "By hand"}, {"strain": ("By hand", "Unknown (Manual Entry)")}),
            "add_binding": (
                {"metric_type": "humidity", "sensor_id": "sensor.new"},
                {"sensors": ["sensor.new", "sensor.probe"]},
            ),
            "remove_binding": ({"binding_id": self.probe}, {"sensors": []}),
            "update_binding": (
                {"binding_id": self.probe, "metric_type": "soil_moisture", "sensor_id": "sensor.new"},
                {"sensors": ["sensor.new"]},
            ),
            "update_run": ({"friendly_name": "Renamed"}, {"runs": ["Renamed"], "active": "Renamed"}),
            "set_run_image": ({"image_url": MINE}, {"image": MINE}),
        }

    def commands(self):
        run, at = {"run_id": self.run_id}, {"occurred_at": LATER}
        sensor = {"owner": "run", "owner_id": self.run_id, "metric_type": "humidity", "entity_id": "sensor.new"}
        return {
            "create_journal_entry": (self.entry_fields("Panel"), WITH_PANEL_ENTRY),
            "update_journal_entry": (
                {**self.entry_fields("Edited"), "entry_id": self.first}, {"entries": ["Edited", "Second"]}
            ),
            "delete_journal_entry": ({"entry_id": self.second}, {"entries": ["First"]}),
            "update_run": (
                {**run, "run_name": "Renamed", "image": MINE}, {"runs": ["Renamed"], "active": "Renamed", "image": MINE}
            ),
            "change_stage": ({**run, **at, "target_stage": "Vegetative"}, {"stage": "Vegetative"}),
            "set_binding": ({**sensor, **at}, {"sensors": ["sensor.new", "sensor.probe"]}),
            "archive_run": ({**run, **at}, {"status": "archived", "active": None, "sensors": []}),
        }

    # How they overlap.

    def in_use(self):
        """The gates at which a call waits, saves first."""
        return [gate for gate in (self.saves, self.requests, self.loads) if gate.waiting]

    async def finish(self, *tasks, saved_first=True, newest_first=False):
        """Let everything end, in this order. Return the error of each call, or None."""
        while gates := self.in_use():
            await gates[0 if saved_first else -1].let_all_go(newest_first)
        self.assertTrue(all(task.done() for task in tasks), "a call waits forever")
        results = await asyncio.gather(*tasks, return_exceptions=True)
        return [result if isinstance(result, BaseException) else None for result in results]

    def overlap(self, *calls, **order):
        """Start each call while the one before still waits."""
        async def story():
            tasks = []
            for call in calls:
                tasks.append(asyncio.ensure_future(call))
                await settle()
                self.assertTrue(self.in_use(), "nothing waits, so nothing overlaps")
            return await self.finish(*tasks, **order)

        return asyncio.run(story())

    def during_a_request(self, call, change, *, answers=0, saved_first=True):
        """Make a change after some answers of SeedFinder, while ``call`` waits for the next one.

        The change is saved first, or the last answer arrives while it still waits for the disk.
        """
        async def story():
            tasks = [asyncio.ensure_future(call)]
            await settle()
            for _ in range(answers):
                self.requests.waiting[0].set_result(None)
                await settle()
            self.assertTrue(self.requests.waiting, "there is no request to wait for")
            tasks.append(asyncio.ensure_future(change))
            await settle()
            if saved_first:
                await self.saves.let_all_go()
                self.assertTrue(tasks[1].done(), "the change has to wait for SeedFinder")
            await self.requests.let_all_go()
            return await self.finish(*tasks)

        return asyncio.run(story())

    def test_a_service_and_a_panel_entry_are_both_kept(self):
        services = self.services()
        registered = {name for _domain, name in self.hass.services._services}
        self.assertEqual(set(services), registered, "every service writes, so every service belongs in here")
        for name, (data, changed) in services.items():
            for first in ("service", "panel"):
                with self.subTest(name, first=first):
                    self.begin()
                    calls = [self.service_call(name, **data), self.panel_entry()]
                    errors = self.overlap(*(calls if first == "service" else reversed(calls)))
                    self.assertEqual(errors, [None, None])
                    entries = sorted([*changed.get("entries", START["entries"]), "Panel"])
                    self.assert_kept({**changed, "entries": entries})

    def test_a_deleted_run_does_not_come_back(self):
        """A service waits while the panel deletes its run."""
        gone = {
            "runs": [], "active": None, "status": None, "stage": None, "strain": None, "entries": [], "sensors": []
        }
        for name, (data, _changed) in self.services().items():
            if name == "create_run":
                continue
            with self.subTest(name):
                self.begin()
                delete = self.panel_command("delete_run", run_id=self.run_id, confirmation_name="Diesel")
                errors = self.overlap(delete, self.service_call(name, **data))
                self.assert_kept(gone)
                self.assert_refused(errors, 1, "was not found")
        for saved_first in (True, False):
            with self.subTest("search", saved_first=saved_first):
                self.begin()
                delete = self.panel_command("delete_run", run_id=self.run_id, confirmation_name="Diesel")
                errors = self.during_a_request(self.search(), delete, saved_first=saved_first)
                self.assert_kept(gone)
                self.assert_refused(errors, 0, "was not found")

    def test_changes_made_during_a_search_are_kept(self):
        """Nobody has to wait for SeedFinder, and its result does not undo what others saved."""
        changes = [(self.service_call, *item) for item in self.services().items() if item[0] != "set_cultivar"]
        changes += [(self.panel_command, *item) for item in self.commands().items()]
        for make, name, (data, changed) in changes:
            # During the search, during the request for the picture, and when that ends before the save.
            for answers, saved_first in ((0, True), (1, True), (1, False)):
                with self.subTest(f"{make.__name__} {name}", answers=answers, saved_first=saved_first):
                    self.begin()
                    errors = self.during_a_request(
                        self.search(), make(name, **data), answers=answers, saved_first=saved_first
                    )
                    self.assertEqual(errors, [None, None])
                    self.assert_kept({**FOUND, **changed})

    def test_the_newest_call_decides_the_strain(self):
        """It does not matter which one ends first. An older search gives way and reports it."""
        by_hand = {"cultivar_name": "By hand"}
        other = {"cultivar_name": "Kush", "breeder": "Breeder"}
        calls = {
            "search": (self.search, FOUND),
            "other search": (
                lambda: self.service_call("set_cultivar", **other), {"strain": ("Kush", "Breeder"), "image": SEEDFINDER}
            ),
            "by hand": (
                lambda: self.service_call("set_cultivar", **by_hand), {"strain": ("By hand", "Unknown (Manual Entry)")}
            ),
            "panel": (lambda: self.panel_strain("Mine", "Me"), {"strain": ("Mine", "Me")}),
            "panel, breeder": (lambda: self.panel_strain("Old", "Me"), {"strain": ("Old", "Me")}),
            "panel, flowering": (
                lambda: self.panel_strain("Old", "Breeder", duration=FLOWERING), {"flowering": (63, 70)}
            ),
        }
        for names in (
            ["search", "other search"],
            ["search", "by hand"],
            ["search", "panel"],
            ["search", "panel, breeder"],
            ["search", "panel, flowering"],
            ["by hand", "search"],
            ["panel", "search"],
            ["search", "other search", "panel"],
            ["search", "panel", "other search"],
        ):
            for saved_first, newest_first in itertools.product((True, False), repeat=2):
                with self.subTest(names, saved_first=saved_first, newest_first=newest_first):
                    self.begin()
                    errors = self.overlap(
                        *(calls[name][0]() for name in names), saved_first=saved_first, newest_first=newest_first
                    )
                    self.assert_kept(calls[names[-1]][1])
                    for name, error in zip(names, errors):
                        if "search" in name and name != names[-1]:
                            self.assertRegex(str(error), "Another strain was chosen")
                        else:
                            self.assertIsNone(error)

    def test_a_search_is_saved_to_the_run_it_was_started_for(self):
        """Meanwhile a new run gets its name and becomes the active one."""
        async def take_over():
            await self.panel_command("update_run", run_id=self.run_id, run_name="Old Diesel")
            await self.service_call("create_run", friendly_name="Diesel")

        for selector in ({"use_active_run": True}, {"run_name": "Diesel"}):
            with self.subTest(selector):
                self.begin()
                search = self.service_call("set_cultivar", run_id=None, **selector, **HAZE)
                self.assertEqual(self.during_a_request(search, take_over()), [None, None])
                self.assert_kept({**FOUND, "runs": ["Old Diesel", "Diesel"], "active": "Diesel"})

    def test_a_reload_waits_for_a_save(self):
        """Otherwise the next setup reads the file too early."""
        for writer in ("service", "panel"):
            with self.subTest(writer):
                self.begin()
                save = self.panel_entry() if writer == "panel" else self.service_call("add_note", text="Panel")
                self.assertEqual(self.overlap(save, self.reload()), [None, None])
                self.assert_kept(WITH_PANEL_ENTRY)

    def test_a_request_that_outlives_a_reload_is_refused(self):
        """The call still has the state from before the reload."""
        async def reload_and_save():
            await self.reload()
            await self.panel_entry()

        for name, call in (("search", self.search), ("dialog", lambda: self.settings_dialog("Haze"))):
            with self.subTest(name):
                self.begin()
                errors = self.during_a_request(call(), reload_and_save())
                self.assert_kept(WITH_PANEL_ENTRY)
                self.assert_refused(errors, 0, "nicht geladen")

    def test_nobody_writes_while_the_next_setup_reads_the_file(self):
        """The old services stay registered until it is done, and a panel command may still upload a photo."""
        for writer in ("service", "panel"):
            with self.subTest(writer):
                self.begin()
                self.loads.held = True
                save = self.panel_entry() if writer == "panel" else self.service_call("add_note", text="Automation")
                errors = self.overlap(self.reload(), save)
                self.assert_kept({})
                self.assert_refused(errors, 1, "nicht geladen")

    def test_a_run_from_the_settings_dialog_and_a_panel_entry_are_both_kept(self):
        """The dialog adds its sensor with a service, so it must not wait for itself."""
        sensors = ["sensor.dialog", "sensor.probe"]
        both = {"runs": ["Diesel", "Dialog"], "active": "Dialog", "sensors": sensors, **WITH_PANEL_ENTRY}
        with self.subTest("the dialog saves first"):
            self.begin()
            self.assertEqual(self.overlap(self.settings_dialog("None"), self.panel_entry()), [None, None])
            self.assert_kept(both)
        for saved_first in (True, False):
            with self.subTest("the dialog waits for a picture", saved_first=saved_first):
                self.begin()
                errors = self.during_a_request(
                    self.settings_dialog("Haze"), self.panel_entry(), saved_first=saved_first
                )
                self.assertEqual(errors, [None, None])
                self.assert_kept(both)

    def test_a_call_that_fails_lets_the_next_one_go_on(self):
        def cancelled(note):
            note.cancel()

        def disk_full(_note):
            self.saves.waiting[0].set_exception(OSError("disk full"))

        # Home Assistant cannot stop the thread that writes, so a cancelled call still saves its note.
        everything = {"entries": ["Automation", *WITH_PANEL_ENTRY["entries"]]}
        for fail, kept in ((cancelled, everything), (disk_full, WITH_PANEL_ENTRY)):
            with self.subTest(fail.__name__):
                self.begin()

                async def story():
                    note = asyncio.ensure_future(self.service_call("add_note", text="Automation"))
                    await settle()
                    entry = asyncio.ensure_future(self.panel_entry())
                    await settle()
                    fail(note)
                    await settle()
                    return await self.finish(note, entry)

                failed, saved = asyncio.run(story())
                self.assert_kept(kept)
                self.assertIsInstance(failed, (asyncio.CancelledError, OSError))
                self.assertIsNone(saved)


if __name__ == "__main__":
    unittest.main()
