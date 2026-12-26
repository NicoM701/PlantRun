"""A write that fails or whose caller is cancelled must not cost anything that PlantRun confirmed.

Home Assistant writes in a thread that nothing can stop, and its ``Store`` only logs a failed write.
``ThreadStore`` does the same. The tests decide when a write ends, so nothing depends on time.
"""

import asyncio
import base64
import gc
import json
import math
import threading
import types
import unittest

from tests.test_restart_durability import LATER, LIMIT, PNG, PlantRunOnDisk, Store

PHOTO = {"attachments": [{"data": base64.b64encode(PNG).decode("ascii"), "file_name": "leaf.png"}]}


class WriteError(Exception):
    """Raised by Home Assistant's file helper."""


class ThreadStore(Store):
    """The save path of Home Assistant's Store. ``disk`` belongs to the running test."""

    disk = None

    def __init__(self, hass, *args, **kwargs):
        super().__init__(hass, *args, **kwargs)
        self.hass, self._write_lock = hass, asyncio.Lock()

    async def async_save(self, data):
        async with self._write_lock:
            try:
                await self._async_write_data(self.path, {"version": self.version, "data": data})
            except WriteError:
                pass  # Home Assistant logs it and goes on.

    async def _async_write_data(self, path, data):
        await self.hass.async_add_executor_job(self._write, path, json.dumps(data))

    def _write(self, path, text):
        self.disk.reached.set()
        self.disk.free.wait(LIMIT)
        if self.disk.failures:
            self.disk.failures -= 1
            raise WriteError("No space left on device")
        path.parent.mkdir(exist_ok=True)
        path.write_text(text, encoding="utf-8")


class FailedAndCancelledWritesTests(PlantRunOnDisk):
    store = ThreadStore

    def setUp(self):
        super().setUp()
        self.disk = ThreadStore.disk = types.SimpleNamespace(
            reached=threading.Event(), free=threading.Event(), failures=0
        )
        self.disk.free.set()
        self.addCleanup(self.disk.free.set)
        self.start()
        self.grow = self.create_run()

    def start(self):
        super().start()
        self.hass.is_running = True
        # Home Assistant tracks both. A shutdown cancels only what is in ``background``.
        self.tracked, self.background = set(), set()
        self.hass.async_create_task = self.create_task
        self.hass.async_add_executor_job = self.add_executor_job

    def create_task(self, coro, name=None, eager_start=True):
        """An eager task runs until its first pause before Home Assistant tracks it."""
        task = asyncio.Task(coro, loop=asyncio.get_running_loop(), name=name, eager_start=eager_start)
        return self.track(task, self.tracked)

    def add_executor_job(self, func, *args):
        job = asyncio.get_running_loop().run_in_executor(None, func, *args)
        return self.track(job, self.tracked if asyncio.current_task() in self.tracked else self.background)

    @staticmethod
    def track(task, group):
        group.add(task)
        task.add_done_callback(group.discard)
        return task

    def note(self, text):
        handler = self.hass.services.get_handler("plantrun", "add_note")
        return asyncio.ensure_future(handler(types.SimpleNamespace(data={"run_id": self.grow["id"], "text": text})))

    async def held(self, start):
        """Start a change and return as soon as its thread waits at the file."""
        self.disk.reached.clear()
        self.disk.free.clear()
        call = start()
        self.assertTrue(await asyncio.to_thread(self.disk.reached.wait, LIMIT))
        return call

    async def finish(self, *calls):
        self.disk.free.set()
        done, _ = await asyncio.wait(calls, timeout=LIMIT)
        self.assertEqual(len(done), len(calls))

    def shown_and_saved(self):
        shown = [entry["text"] for entry in self.journal()]
        self.start()
        self.assertEqual([entry["text"] for entry in self.journal()], shown, "after a restart")
        return shown

    def images(self):
        return {path.name: path.read_bytes() for path in self.folder.rglob("*.png")}

    def test_a_failed_write_is_reported_and_loses_nothing(self):
        saved = self.add_entry(self.grow, "Saved", **PHOTO)
        run_id = self.grow["id"]
        self.service("set_run_image", run_id=run_id, image_data=PHOTO["attachments"][0]["data"], file_name="a.png")
        images = self.images()
        other = base64.b64encode(PNG + b"other").decode("ascii")
        self.disk.failures = math.inf
        for name, change in {
            "new photo": lambda: self.add_entry(self.grow, "Lost", **PHOTO),
            "deleted photo": lambda: self.command("delete_journal_entry", entry_id=saved["id"]),
            "service": lambda: self.service("add_note", run_id=run_id, text="Lost"),
            "run image": lambda: self.service("set_run_image", run_id=run_id, image_data=other, file_name="a.png"),
        }.items():
            with self.subTest(name):
                with self.assertRaisesRegex((OSError, RuntimeError), "nicht speichern"):
                    change()
                self.assertEqual([entry["text"] for entry in self.journal()], ["Saved"])
                # Also a second run image of the same second must not replace the first one.
                self.assertEqual(self.images(), images)
        self.disk.failures = 0
        self.service("add_note", run_id=run_id, text="Next")
        self.assertEqual(self.shown_and_saved(), ["Saved", "Next"])

    def test_a_full_disk_does_not_keep_plantrun_from_starting(self):
        """Loading an old file writes the new format. That may fail, but the old data must stay usable."""
        old = json.dumps({"version": 2, "data": {"schema_version": 2, "runs": [{"id": "old", "start_time": LATER}]}})
        self.store_file.write_text(old, encoding="utf-8")
        self.disk.failures = math.inf
        self.start()
        self.assertEqual(self.store_file.read_text(encoding="utf-8"), old)
        self.disk.failures = 0
        self.create_run()
        saved = json.loads(self.store_file.read_text(encoding="utf-8"))["data"]
        self.assertEqual([run["id"] for run in saved["legacy_v2"]["runs"]], ["old"])

    def test_an_error_counts_only_for_its_own_write(self):
        store = self.hass.data["plantrun"][self.entry.entry_id]["storage"]._store

        async def story():
            self.disk.failures = 1
            first = await self.held(lambda: asyncio.ensure_future(store.async_save({"n": 1})))
            second = asyncio.ensure_future(store.async_save({"n": 2}))
            await asyncio.sleep(0.01)
            await self.finish(first, second)
            self.assertIsInstance(first.exception(), OSError)
            self.assertIsNone(second.exception())

        asyncio.run(story())

    def test_a_cancelled_change_that_cannot_be_saved_ends_quietly(self):
        """Nobody is left to report it to, and Home Assistant has already logged the failed write."""
        messages = []

        async def story():
            asyncio.get_running_loop().set_exception_handler(lambda _loop, context: messages.append(context["message"]))
            self.disk.failures = 1
            change = await self.held(lambda: self.note("Lost"))
            change.cancel()
            await self.finish(change)
            self.assertTrue(change.cancelled())

        asyncio.run(story())
        gc.collect()
        self.assertEqual(messages, [])
        self.assertEqual(self.shown_and_saved(), [])

    async def cancel(self, call):
        """Home Assistant cancels a call once, other code may do it more often."""
        for _ in range(3):
            call.cancel()
            await asyncio.sleep(0.01)

    def test_the_next_change_waits_for_the_write_of_a_cancelled_one(self):
        async def story():
            first = await self.held(lambda: self.note("First"))
            await self.cancel(first)
            second = self.note("Second")
            await asyncio.sleep(0.01)
            self.assertFalse(first.done() or second.done())
            await self.finish(first, second)
            self.assertTrue(first.cancelled())
            self.assertIsNone(second.exception())

        asyncio.run(story())
        self.assertEqual(self.shown_and_saved(), ["First", "Second"])

    def test_unloading_waits_for_the_write_of_a_cancelled_change(self):
        async def story():
            first = await self.held(lambda: self.note("First"))
            await self.cancel(first)
            unload = asyncio.ensure_future(self.plantrun.async_unload_entry(self.hass, self.entry))
            await asyncio.sleep(0.01)
            self.assertFalse(unload.done())
            await self.finish(first, unload)
            await self.plantrun.async_setup_entry(self.hass, self.entry)

        asyncio.run(story())
        self.assertEqual(self.shown_and_saved(), ["First"])

    def test_a_shutdown_first_waits_for_the_running_change(self):
        async def story():
            change = await self.held(lambda: self.note("Note"))
            # Home Assistant runs this before it cancels anything, for at most 20 seconds.
            job = asyncio.ensure_future(self.shutdown_jobs[0]())
            await asyncio.sleep(0.01)
            self.assertFalse(job.done())
            await self.finish(change, job)
            self.assertIsNone(change.exception())

        asyncio.run(story())
        self.assertEqual(self.shown_and_saved(), ["Note"])

    def test_a_shutdown_keeps_the_entry_with_its_photo_and_never_hangs(self):
        fields = {"tent_id": self.grow["tent_id"], "run_ids": [self.grow["id"]], "occurred_at": LATER}
        connection = types.SimpleNamespace(send_result=lambda *_args: None, send_error=lambda *_args: None)
        message = {"id": 1, "command": "create_journal_entry", "payload": {"text": "Photo", **fields, **PHOTO}}

        async def story():
            command = await self.held(
                lambda: asyncio.ensure_future(self.plantrun.websocket_command(self.hass, connection, message))
            )
            self.hass.is_running = False
            for task in (command, *self.background):
                task.cancel()
            await asyncio.sleep(0.01)
            self.assertFalse(command.done(), "It keeps its turn while the thread writes.")
            # Home Assistant cancels again and then gives it a tenth of a second, even if the disk hangs.
            command.cancel()
            await asyncio.wait([command], timeout=1)
            self.assertTrue(command.cancelled())
            await self.finish(*self.tracked)

        asyncio.run(story())
        self.assertEqual(self.shown_and_saved(), ["Photo"])
        self.assertEqual(len(self.images()), 1)


if __name__ == "__main__":
    unittest.main()
