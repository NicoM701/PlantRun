"""Offline durability tests for atomic image writes and safe photo retention on ambiguous saves.

Covers:
- _write_uploaded_image writes via a sibling temp file + atomic replace, leaving neither
  a partial file nor a corrupted/deleted pre-existing target on mid-write OSError.
- _prepare_journal_attachments cleans up pre-save uploads on CancelledError (strictly
  before any Store save is attempted).
- websocket_command NEVER deletes newly uploaded journal photos on ambiguous save failures
  (OSError after write, unexpected post-save Exception, or CancelledError mid-save where an
  executor thread may still commit the store), while still cleaning up on definite pre-save
  validation rejections (CommandError / DomainError).
"""

from __future__ import annotations

import asyncio
import base64
import types
import unittest
from pathlib import Path
from unittest import mock

from tests.test_restart_durability import LATER, PLANTED, PNG, PlantRunOnDisk, Store


class UploadAtomicityAndAmbiguousSaveSafetyTests(PlantRunOnDisk):
    def photo(self, tag: bytes) -> dict:
        return {
            "data": base64.b64encode(PNG + tag).decode("ascii"),
            "file_name": f"{tag.decode('ascii')}.png",
        }

    def journal_files(self) -> list[Path]:
        return sorted(self.folder.rglob("journal_*"))

    def test_write_uploaded_image_is_atomic_and_preserves_existing_target_on_error(self):
        self.start()
        out_dir = self.folder / "plantrun_uploads" / "journal"
        out_dir.mkdir(parents=True, exist_ok=True)
        existing = out_dir / "existing.png"
        existing.write_bytes(PNG + b"committed")

        orig_write_bytes = Path.write_bytes

        def fail_mid_write(path_self: Path, data: bytes):
            orig_write_bytes(path_self, b"partial")
            raise OSError("ENOSPC")

        with mock.patch.object(Path, "write_bytes", fail_mid_write):
            with self.assertRaises(OSError):
                self.plantrun._write_uploaded_image(out_dir, "fresh.png", PNG + b"fresh")
            with self.assertRaises(OSError):
                self.plantrun._write_uploaded_image(out_dir, "existing.png", PNG + b"overwrite")

        # Fresh target must not leave partial/temp files, and existing target must stay intact.
        self.assertEqual([p.name for p in sorted(out_dir.iterdir())], ["existing.png"])
        self.assertEqual(existing.read_bytes(), PNG + b"committed")

    def test_prepare_journal_attachments_cleans_up_pre_save_uploads_on_cancellation(self):
        self.start()
        orig_executor = self.hass.async_add_executor_job
        calls = 0

        async def cancel_on_second_write(func, *args):
            nonlocal calls
            calls += 1
            if calls == 2:
                raise asyncio.CancelledError()
            return await orig_executor(func, *args)

        self.hass.async_add_executor_job = cancel_on_second_write
        payload = {"attachments": [self.photo(b"first"), self.photo(b"second")]}
        with self.assertRaises(asyncio.CancelledError):
            asyncio.run(self.plantrun._prepare_journal_attachments(self.hass, payload))

        # No store save started yet, so the first pre-save file must be removed.
        self.assertEqual(self.journal_files(), [])

    def test_websocket_command_ambiguous_save_errors_do_not_delete_possibly_committed_photo(self):
        for mode in ("oserror_after_disk_write", "exception_after_disk_write"):
            with self.subTest(mode=mode):
                self.store_file.unlink(missing_ok=True)
                for path in self.journal_files():
                    path.unlink()
                self.start()
                run = self.create_run()
                orig_save = Store.async_save

                async def save_then_raise(store_self, data):
                    await orig_save(store_self, data)
                    if mode == "oserror_after_disk_write":
                        raise OSError("ambiguous post-write error")
                    raise RuntimeError("unexpected post-save failure")

                expected_code = "persistence_failed" if mode == "oserror_after_disk_write" else "command_failed"
                with mock.patch.object(Store, "async_save", save_then_raise):
                    with self.assertLogs("custom_components.plantrun", "ERROR"), self.assertRaisesRegex(
                        RuntimeError, expected_code
                    ):
                        self.add_entry(run, "Ambiguous", attachments=[self.photo(b"keepme")])

                # Restart from disk: the committed entry's photo MUST still exist and be readable.
                self.start()
                entries = self.journal()
                self.assertEqual(len(entries), 1)
                photo_url = entries[0]["attachments"][0]["url"]
                shown = self.panel("journal_photo", url=photo_url)["data"]
                self.assertEqual(base64.b64decode(shown.partition(",")[2]), PNG + b"keepme")

    def test_websocket_command_cancelled_mid_save_preserves_committed_photo_while_validation_cleans_up(self):
        self.start()
        run = self.create_run()

        # Definite pre-save validation failure still cleans up unreferenced upload.
        with self.assertRaisesRegex(RuntimeError, "invalid_command: run not found"):
            self.add_entry({**run, "id": "missing"}, "Rejected", attachments=[self.photo(b"reject")])
        self.assertEqual(self.journal_files(), [])

        # Cancelled mid-save while disk write still completes (as in an HA executor thread)
        # MUST NOT delete the possibly committed photo.
        orig_save = Store.async_save
        bg_writes = []

        async def save_that_completes_even_if_cancelled(store_self, data):
            write_task = asyncio.create_task(orig_save(store_self, data))
            bg_writes.append(write_task)
            await asyncio.shield(write_task)

        async def cancel_mid_save():
            conn = types.SimpleNamespace(send_result=lambda *_a: None, send_error=lambda *_a: None)
            msg = {
                "id": 1,
                "command": "create_journal_entry",
                "payload": {
                    "tent_id": run["tent_id"],
                    "run_ids": [run["id"]],
                    "text": "Cancelled but committed",
                    "occurred_at": LATER,
                    "attachments": [self.photo(b"inflight")],
                },
            }
            with mock.patch.object(Store, "async_save", save_that_completes_even_if_cancelled):
                task = asyncio.create_task(self.plantrun.websocket_command(self.hass, conn, msg))
                while not bg_writes:
                    await asyncio.sleep(0)
                task.cancel()
                with self.assertRaises(asyncio.CancelledError):
                    await task
                # The uncancellable background write finishes committing the store file.
                await asyncio.gather(*bg_writes)

        asyncio.run(cancel_mid_save())

        self.start()
        entries = self.journal()
        self.assertEqual([e["text"] for e in entries], ["Cancelled but committed"])
        shown = self.panel("journal_photo", url=entries[0]["attachments"][0]["url"])["data"]
        self.assertEqual(base64.b64decode(shown.partition(",")[2]), PNG + b"inflight")


if __name__ == "__main__":
    unittest.main()
