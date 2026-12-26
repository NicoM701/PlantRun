"""The PlantRun integration."""
import base64
import binascii
import copy
from dataclasses import asdict
import inspect
import logging
import re
from datetime import datetime, timezone
from functools import partial
from pathlib import Path
from typing import Any
from uuid import uuid4

import voluptuous as vol

from homeassistant.components import websocket_api

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HassJob, HomeAssistant, ServiceCall
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers import entity_registry as er

from .application import CommandError, PlantRunApplication
from .const import (
    ACTIVE_RUN_STRATEGIES,
    ACTIVE_RUN_STRATEGY_LEGACY,
    ATTR_ACTIVE_RUN_STRATEGY,
    ATTR_RUN_ID,
    ATTR_RUN_NAME,
    ATTR_STRICT_ACTIVE_RESOLUTION,
    ATTR_USE_ACTIVE_RUN,
    ALLOWED_METRIC_TYPES,
    DOMAIN,
    INITIAL_PHASE_NAME,
    PLATFORMS,
    UNSUPPORTED_BINDING_METRIC_TYPES,
)
from .coordinator import PlantRunCoordinator
from .device_cleanup import (
    async_prune_orphan_devices,
    device_may_be_removed,
    live_run_ids,
)
from .door_prompt import setup_prompt
from .domain import DomainError
from .history_context import build_binding_history_context
from .models import Binding, CultivarSnapshot, Note, Phase, RunData
from .panel import (
    PANEL_JS_URL,
    PANEL_MODULE_URL,
    async_register_panel,
    async_unregister_panel,
)
from . import providers_seedfinder as _providers_seedfinder
from .retention import async_capture_daily_rollup, get_summary_with_rollup_fallback
from .run_resolution import resolve_run_or_raise
from .store import PlantRunStorage, SaveFailed
from .summary import summary_energy_preferences_from_options

async_fetch_cultivar_image = _providers_seedfinder.async_fetch_cultivar_image
async_search_cultivar = _providers_seedfinder.async_search_cultivar
async_search_cultivar_by_query = getattr(
    _providers_seedfinder,
    "async_search_cultivar_by_query",
    _providers_seedfinder.async_search_cultivar,
)

_LOGGER = logging.getLogger(__name__)

CANONICAL_PHASES = {
    "seedling": "Seedling",
    "vegetative": "Vegetative",
    "flowering": "Flowering",
    "harvest": "Harvested",
    "harvested": "Harvested",
}
UPLOADS_SUBDIR = "plantrun_uploads"
PRIVATE_PHOTO_PREFIX = "/media/plantrun/journal/"
_OBSOLETE_LEGACY_ENTITY_IDS = {
    "sensor.plantrun_active_cultivar",
    "sensor.plantrun_active_phase",
    "sensor.plantrun_active_run",
    "sensor.plantrun_active_run_count",
    "sensor.plantrun_last_event",
    "sensor.plantrun_active_cultivar_breeder",
    "sensor.plantrun_active_cultivar_flower_window",
}
_OBSOLETE_LEGACY_UNIQUE_IDS = {
    "plantrun_active_cultivar_name",
    "plantrun_active_phase",
    "plantrun_active_run",
    "plantrun_active_run_count",
    "plantrun_last_event",
    "plantrun_active_cultivar_breeder",
    "plantrun_active_cultivar_flower_window",
}


def _write_uploaded_image(output_dir: Path, output_name: str, raw: bytes) -> None:
    """Persist uploaded image data outside the event loop."""
    output_dir.mkdir(parents=True, exist_ok=True)
    target = output_dir / output_name
    temp = output_dir / f".{output_name}.{uuid4().hex}.tmp"
    try:
        temp.write_bytes(raw)
        temp.replace(target)
    except OSError:
        try:
            temp.unlink(missing_ok=True)
        except OSError:
            pass
        raise


# Keep the raw file below Home Assistant's default ~4 MiB websocket frame
# limit after Base64 and command JSON overhead are added.
JOURNAL_ATTACHMENT_MAX_BYTES = 2_500_000
JOURNAL_ATTACHMENT_MAX_TOTAL_BYTES = 2_500_000
_JOURNAL_IMAGE_SIGNATURES: tuple[tuple[bytes, str, str], ...] = (
    (b"\xff\xd8\xff", "image/jpeg", ".jpg"),
    (b"\x89PNG\r\n\x1a\n", "image/png", ".png"),
)


def _decode_journal_image(data: str) -> tuple[bytes, str, str]:
    """Decode one data URL and identify its image type from the file bytes."""
    payload = data
    declared_type = ""
    if payload.startswith("data:"):
        header, separator, payload = payload.partition(",")
        if not separator or ";base64" not in header:
            raise CommandError("Journalfoto muss als Base64-Daten vorliegen.")
        declared_type = header[5:].split(";", 1)[0].lower()
    if not payload or len(payload) > (JOURNAL_ATTACHMENT_MAX_BYTES * 4 // 3 + 4096):
        raise CommandError("Journalfoto ist zu groß. Das Limit beträgt 2,5 MB.")
    try:
        raw = base64.b64decode(payload, validate=True)
    except (binascii.Error, ValueError) as err:
        raise CommandError("Journalfoto enthält keine gültigen Bilddaten.") from err
    if len(raw) > JOURNAL_ATTACHMENT_MAX_BYTES:
        raise CommandError("Journalfoto ist zu groß. Das Limit beträgt 2,5 MB.")

    for signature, media_type, suffix in _JOURNAL_IMAGE_SIGNATURES:
        if raw.startswith(signature):
            if declared_type and declared_type not in (media_type, "image/jpg"):
                raise CommandError("Der deklarierte Bildtyp passt nicht zur Datei.")
            return raw, media_type, suffix
    if raw.startswith(b"RIFF") and raw[8:12] == b"WEBP":
        if declared_type and declared_type != "image/webp":
            raise CommandError("Der deklarierte Bildtyp passt nicht zur Datei.")
        return raw, "image/webp", ".webp"
    raise CommandError("Journalfoto muss JPEG, PNG oder WebP sein.")


async def _prepare_journal_attachments(
    hass: HomeAssistant,
    payload: dict[str, Any],
) -> tuple[dict[str, Any], list[Path]]:
    """Write new journal images and replace their inline data with local URLs."""
    raw_attachments = payload.get("attachments")
    if not isinstance(raw_attachments, list):
        return payload, []

    prepared = copy.deepcopy(payload)
    output_dir = Path(hass.config.path(UPLOADS_SUBDIR, "journal"))
    created_paths: list[Path] = []
    normalized: list[dict[str, Any]] = []
    total_bytes = 0
    try:
        for raw_attachment in raw_attachments:
            if not isinstance(raw_attachment, dict):
                raise CommandError("attachment must be an object")
            attachment = dict(raw_attachment)
            data = attachment.pop("data", None)
            if data is None:
                normalized.append(attachment)
                continue
            if not isinstance(data, str):
                raise CommandError("attachment.data must be a Base64 string")
            if attachment.get("id"):
                raise CommandError("a new journal upload cannot reuse an attachment id")
            raw, media_type, suffix = _decode_journal_image(data)
            total_bytes += len(raw)
            if total_bytes > JOURNAL_ATTACHMENT_MAX_TOTAL_BYTES:
                raise CommandError("Die Fotos sind zusammen zu groß. Bitte weniger oder kleinere Bilder wählen.")
            token = uuid4().hex
            output_path = output_dir / f"journal_{token}{suffix}"
            await hass.async_add_executor_job(
                partial(_write_uploaded_image, output_dir, output_path.name, raw)
            )
            created_paths.append(output_path)
            attachment.update(
                {
                    "url": f"{PRIVATE_PHOTO_PREFIX}{output_path.name}",
                    "captured_at": attachment.get("captured_at")
                    or datetime.now(timezone.utc).isoformat(),
                    "kind": "photo",
                    "media_type": media_type,
                    "source": "upload",
                    "owned_by_plantrun": True,
                }
            )
            file_name = attachment.get("file_name")
            if not isinstance(file_name, str) or not file_name.strip():
                attachment["file_name"] = Path(str(raw_attachment.get("file_name") or "photo")).name
            else:
                attachment["file_name"] = Path(file_name).name
            normalized.append(attachment)
        prepared["attachments"] = normalized
        return prepared, created_paths
    except BaseException:
        await _remove_paths(hass, created_paths)
        raise


def _media_path_for_url(hass: HomeAssistant, url: str) -> Path | None:
    """Resolve only PlantRun-owned local media URLs inside the upload directory."""
    legacy = f"/local/{UPLOADS_SUBDIR}/"
    if url.startswith(PRIVATE_PHOTO_PREFIX):
        root = Path(hass.config.path(UPLOADS_SUBDIR, "journal"))
        name = url[len(PRIVATE_PHOTO_PREFIX):]
    elif url.startswith(legacy):
        root = Path(hass.config.path("www", UPLOADS_SUBDIR))
        name = url[len(legacy):]
    else:
        return None
    if not re.fullmatch(r"journal_[a-f0-9]{32}\.(?:jpg|jpeg|webp|png)", name):
        return None
    return root / name


def _read_private_photo(path: Path) -> str:
    if path.is_symlink() or path.stat().st_size > JOURNAL_ATTACHMENT_MAX_BYTES:
        raise ValueError("Invalid photo")
    raw, mime, _suffix = _decode_journal_image(base64.b64encode(path.read_bytes()).decode("ascii"))
    return f"data:{mime};base64," + base64.b64encode(raw).decode("ascii")


@websocket_api.websocket_command({"type": "plantrun/journal_photo", "url": str})
@websocket_api.async_response
async def websocket_journal_photo(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    """Only serve photos referenced by the authenticated journal."""
    app = _application_for_hass(hass)
    url = msg["url"]
    path = _media_path_for_url(hass, url)
    if (not app or not path or not url.startswith(PRIVATE_PHOTO_PREFIX)
            or url not in _journal_media_urls(app.state())):
        connection.send_error(msg["id"], "not_found", "Foto nicht gefunden.")
        return
    try:
        data = await hass.async_add_executor_job(partial(_read_private_photo, path))
    except (OSError, ValueError):
        connection.send_error(msg["id"], "not_found", "Foto nicht verfügbar.")
        return
    connection.send_result(msg["id"], {"data": data})


def _journal_media_urls(state: dict[str, Any]) -> set[str]:
    urls: set[str] = set()
    for entry in state.get("journal_entries", []):
        if not isinstance(entry, dict):
            continue
        for attachment in entry.get("attachments", []):
            if not isinstance(attachment, dict):
                continue
            if attachment.get("owned_by_plantrun") and isinstance(attachment.get("url"), str):
                urls.add(attachment["url"])
    return urls


async def _remove_paths(hass: HomeAssistant, paths: list[Path]) -> None:
    """Remove newly written files after a failed command."""
    if not paths:
        return

    def remove() -> None:
        for path in paths:
            try:
                path.unlink(missing_ok=True)
            except OSError:
                _LOGGER.warning("Unable to remove abandoned PlantRun media %s", path)

    await hass.async_add_executor_job(remove)


async def _cleanup_removed_journal_media(
    hass: HomeAssistant,
    before: dict[str, Any],
    after: dict[str, Any],
) -> None:
    """Delete only PlantRun-owned files no longer referenced by committed state."""
    removed_urls = _journal_media_urls(before) - _journal_media_urls(after)
    paths = [path for url in removed_urls if (path := _media_path_for_url(hass, url)) is not None]
    await _remove_paths(hass, paths)


def _storage_for_hass(hass: HomeAssistant) -> PlantRunStorage | None:
    """Return the first configured PlantRun storage instance."""
    domain_data = hass.data.get(DOMAIN, {})
    for entry_data in domain_data.values():
        if isinstance(entry_data, dict) and "storage" in entry_data:
            storage = entry_data["storage"]
            if isinstance(storage, PlantRunStorage):
                return storage
    return None


def _application_for_hass(hass: HomeAssistant) -> PlantRunApplication | None:
    """Return the configured atomic PlantRun command module."""
    domain_data = hass.data.get(DOMAIN, {})
    for entry_data in domain_data.values():
        if isinstance(entry_data, dict):
            application = entry_data.get("application")
            if isinstance(application, PlantRunApplication):
                return application
    return None


@websocket_api.websocket_command({
    "type": "plantrun/door_prompt",
    vol.Optional("rule"): dict,
})
@websocket_api.async_response
async def websocket_door_prompt(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    """Keep the contact, recipient and rule private to HA administrators."""
    if not connection.user.is_admin:
        connection.send_error(msg["id"], "unauthorized", "Nur für Administratoren.")
        return
    prompt = next((data["prompt"] for data in hass.data.get(DOMAIN, {}).values()
                   if isinstance(data, dict) and "prompt" in data), None)
    if not prompt:
        connection.send_error(msg["id"], "not_loaded", "PlantRun ist nicht geladen.")
        return
    try:
        if "rule" in msg:
            await prompt.configure(msg["rule"])
        connection.send_result(msg["id"], {"rule": asdict(prompt.rule)})
    except ValueError as err:
        connection.send_error(msg["id"], "invalid_rule", str(err))
    except Exception:
        _LOGGER.exception("PlantRun could not update reminder settings")
        connection.send_error(msg["id"], "save_failed", "Regel konnte nicht gespeichert werden.")


@websocket_api.websocket_command({"type": "plantrun/get_state"})
@websocket_api.async_response
async def websocket_get_state(
    hass: HomeAssistant,
    connection: Any,
    msg: dict[str, Any],
) -> None:
    """Return the complete v3 state used by the production frontend."""
    application = _application_for_hass(hass)
    if application is None:
        connection.send_error(msg["id"], "not_loaded", "PlantRun is not loaded")
        return
    connection.send_result(msg["id"], application.state())


@websocket_api.websocket_command(
    {
        "type": "plantrun/command",
        "command": str,
        vol.Optional("payload", default={}): dict,
    }
)
@websocket_api.async_response
async def websocket_command(
    hass: HomeAssistant,
    connection: Any,
    msg: dict[str, Any],
) -> None:
    """Execute one authenticated, atomic PlantRun command."""
    application = _application_for_hass(hass)
    if application is None:
        connection.send_error(msg["id"], "not_loaded", "PlantRun is not loaded")
        return
    created_paths: list[Path] = []
    try:
        payload = msg.get("payload", {})
        if not isinstance(payload, dict):
            raise CommandError("payload must be an object")
        prepared_payload = payload
        if msg["command"] in {"create_journal_entry", "update_journal_entry"}:
            prepared_payload, created_paths = await _prepare_journal_attachments(hass, payload)
        before_state, state = await application.execute_with_previous(
            msg["command"], prepared_payload
        )
    except (CommandError, DomainError) as err:
        await _remove_paths(hass, created_paths)
        connection.send_error(msg["id"], "invalid_command", str(err))
        return
    except SaveFailed as err:
        # The file on disk does not know the new photos.
        await _remove_paths(hass, created_paths)
        connection.send_error(msg["id"], "persistence_failed", str(err))
        return
    except OSError as err:
        # Persistence outcome may be ambiguous; keep uploaded files rather than risk deleting committed media.
        _LOGGER.exception("Unable to persist PlantRun command %s", msg["command"])
        connection.send_error(msg["id"], "persistence_failed", str(err))
        return
    except Exception:
        # Unexpected failure may have occurred after disk commit; never delete possibly committed media.
        _LOGGER.exception("Unexpected PlantRun command failure: %s", msg["command"])
        connection.send_error(msg["id"], "command_failed", "PlantRun konnte den Befehl nicht ausführen")
        return

    # The v3 store publishes committed projections via storage.set_on_commit().
    # Keep a fallback for test doubles that replace PlantRunStorage without that hook.
    for runtime in hass.data.get(DOMAIN, {}).values():
        if isinstance(runtime, dict) and runtime.get("application") is application:
            if not hasattr(runtime.get("storage"), "set_on_commit") and not runtime.get("unloading"):
                try:
                    runtime["coordinator"].async_set_updated_data(runtime["storage"].runs)
                except Exception:
                    # The command is committed. Never report a failed write or retry it.
                    _LOGGER.exception("PlantRun could not refresh the sensor projections")
            break
    await _cleanup_removed_journal_media(hass, before_state, state)
    connection.send_result(msg["id"], state)


def _summary_energy_preferences_for_hass(hass: HomeAssistant) -> dict[str, Any]:
    """Return normalized pricing preferences for the single configured entry."""
    entries = hass.config_entries.async_entries(DOMAIN)
    if not entries:
        return summary_energy_preferences_from_options(None)
    return summary_energy_preferences_from_options(entries[0].options)


def _source_entity_exists(hass: HomeAssistant, entity_id: str) -> bool:
    """Return True when the bound HA source entity exists in the state machine."""
    states = getattr(hass, "states", None)
    if states is None or not hasattr(states, "get"):
        return False
    return states.get(entity_id) is not None


def _is_obsolete_legacy_entity(entity_entry: Any) -> bool:
    """Return True when an entity registry entry matches a known retired singleton."""
    return (
        getattr(entity_entry, "entity_id", None) in _OBSOLETE_LEGACY_ENTITY_IDS
        or getattr(entity_entry, "unique_id", None) in _OBSOLETE_LEGACY_UNIQUE_IDS
    )


def _async_remove_obsolete_legacy_entities(hass: HomeAssistant, entry: ConfigEntry) -> int:
    """Remove retired singleton sensor registry entries for this config entry."""
    registry = er.async_get(hass)
    removed = 0
    for entity_entry in er.async_entries_for_config_entry(registry, entry.entry_id):
        if not _is_obsolete_legacy_entity(entity_entry):
            continue
        registry.async_remove(entity_entry.entity_id)
        removed += 1
    return removed


@websocket_api.websocket_command({"type": "plantrun/get_runs"})
@websocket_api.async_response
async def websocket_get_runs(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    """Return full PlantRun runtime state for the sidebar dashboard."""
    storage = _storage_for_hass(hass)
    if storage is None:
        connection.send_error(msg["id"], "not_loaded", "PlantRun is not loaded")
        return

    connection.send_result(
        msg["id"],
        {
            "runs": [run.to_dict() for run in storage.runs],
            "active_run_id": storage.active_run_id,
        },
    )


@websocket_api.websocket_command({"type": "plantrun/get_run", "run_id": str})
@websocket_api.async_response
async def websocket_get_run(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    """Return one PlantRun run for lightweight frontend consumers."""
    storage = _storage_for_hass(hass)
    if storage is None:
        connection.send_error(msg["id"], "not_loaded", "PlantRun is not loaded")
        return

    run = storage.get_run(msg["run_id"])
    if run is None:
        connection.send_error(msg["id"], "not_found", f"Run '{msg['run_id']}' not found")
        return

    connection.send_result(msg["id"], {"run": run.to_dict()})


@websocket_api.websocket_command({"type": "plantrun/get_run_summary", "run_id": str})
@websocket_api.async_response
async def websocket_get_run_summary(
    hass: HomeAssistant, connection: Any, msg: dict[str, Any]
) -> None:
    """Return run KPI summary for panel cards."""
    storage = _storage_for_hass(hass)
    if storage is None:
        connection.send_error(msg["id"], "not_loaded", "PlantRun is not loaded")
        return

    run = storage.get_run(msg["run_id"])
    if run is None:
        connection.send_error(msg["id"], "not_found", f"Run '{msg['run_id']}' not found")
        return

    connection.send_result(
        msg["id"],
        get_summary_with_rollup_fallback(
            storage,
            run,
            **_summary_energy_preferences_for_hass(hass),
        ),
    )


@websocket_api.websocket_command(
    {"type": "plantrun/get_run_binding_history_context", "run_id": str, "binding_id": str}
)
@websocket_api.async_response
async def websocket_get_run_binding_history_context(
    hass: HomeAssistant, connection: Any, msg: dict[str, Any]
) -> None:
    """Return recorder query context for one run binding."""
    storage = _storage_for_hass(hass)
    if storage is None:
        connection.send_error(msg["id"], "not_loaded", "PlantRun is not loaded")
        return

    run = storage.get_run(msg["run_id"])
    if run is None:
        connection.send_error(msg["id"], "not_found", f"Run '{msg['run_id']}' not found")
        return

    binding = run.get_binding(msg["binding_id"])
    if binding is None:
        connection.send_error(
            msg["id"],
            "not_found",
            f"Binding '{msg['binding_id']}' not found on run '{run.id}'",
        )
        return

    connection.send_result(
        msg["id"],
        {
            "context": build_binding_history_context(
                run,
                binding,
                source_exists=_source_entity_exists(hass, binding.sensor_id),
            )
        },
    )


@websocket_api.websocket_command(
    {
        "type": "plantrun/search_cultivar",
        vol.Optional("breeder", default=""): str,
        vol.Optional("query", default=""): str,
        vol.Optional("cultivar", default=""): str,
        vol.Optional("cultivar_name", default=""): str,
        vol.Optional("strain", default=""): str,
    }
)
@websocket_api.async_response
async def websocket_search_cultivar(
    hass: HomeAssistant, connection: Any, msg: dict[str, Any]
) -> None:
    """Return scored cultivar suggestions through the authenticated HA websocket."""
    breeder = str(msg.get("breeder", "")).strip()
    query = str(
        msg.get("query")
        or msg.get("cultivar")
        or msg.get("cultivar_name")
        or msg.get("strain")
        or ""
    ).strip()

    if not breeder or not query:
        connection.send_result(msg["id"], {"results": []})
        return

    session = async_get_clientsession(hass)
    results = await async_search_cultivar_by_query(breeder, query, session=session)
    connection.send_result(msg["id"], {"results": [result.to_dict() for result in results[:5]]})


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up PlantRun from a config entry."""
    hass.data.setdefault(DOMAIN, {})

    await async_register_panel(hass)

    if not hass.data[DOMAIN].get("_ws_registered"):
        websocket_api.async_register_command(hass, websocket_get_state)
        websocket_api.async_register_command(hass, websocket_door_prompt)
        websocket_api.async_register_command(hass, websocket_journal_photo)
        websocket_api.async_register_command(hass, websocket_command)
        websocket_api.async_register_command(hass, websocket_get_runs)
        websocket_api.async_register_command(hass, websocket_get_run)
        websocket_api.async_register_command(hass, websocket_get_run_summary)
        websocket_api.async_register_command(hass, websocket_get_run_binding_history_context)
        websocket_api.async_register_command(hass, websocket_search_cultivar)
        hass.data[DOMAIN]["_ws_registered"] = True

    storage = PlantRunStorage(hass)
    await storage.async_load()
    application = PlantRunApplication(storage)

    coordinator = PlantRunCoordinator(hass, storage)
    await coordinator.async_refresh()

    runtime_data = {
        "storage": storage,
        "coordinator": coordinator,
        "application": application,
        "unloading": False,
    }
    hass.data[DOMAIN][entry.entry_id] = runtime_data
    entry.runtime_data = runtime_data

    def _publish_committed_projections() -> None:
        if runtime_data.get("unloading") or not getattr(hass, "is_running", True):
            return
        if hasattr(coordinator, "async_set_updated_data"):
            coordinator.async_set_updated_data(storage.runs)

    if hasattr(storage, "set_on_commit"):
        storage.set_on_commit(_publish_committed_projections)

    removed_legacy_entities = _async_remove_obsolete_legacy_entities(hass, entry)
    if removed_legacy_entities:
        _LOGGER.info(
            "Removed %s obsolete legacy PlantRun sensor registry entr%s during setup.",
            removed_legacy_entities,
            "y" if removed_legacy_entities == 1 else "ies",
        )

    removed_orphan_devices = async_prune_orphan_devices(
        hass, entry, live_run_ids(storage)
    )
    if removed_orphan_devices:
        _LOGGER.info(
            "Removed %s leftover PlantRun device-registry shell%s during setup.",
            removed_orphan_devices,
            "" if removed_orphan_devices == 1 else "s",
        )

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(entry.add_update_listener(async_reload_entry))
    # A stop waits for the running change first. Home Assistant limits this to 20 seconds.
    entry.async_on_unload(hass.async_add_shutdown_job(HassJob(application.async_finish)))
    runtime_data["prompt"] = await setup_prompt(hass, entry, application)

    def resolve_target_run(call: ServiceCall, run_id: str | None = None) -> RunData:
        """Resolve target run from explicit id/name or active run compatibility args."""
        try:
            return resolve_run_or_raise(
                storage,
                run_id=run_id or call.data.get(ATTR_RUN_ID),
                run_name=call.data.get(ATTR_RUN_NAME),
                use_active_run=call.data.get(ATTR_USE_ACTIVE_RUN, False),
                strict_active_resolution=call.data.get(ATTR_STRICT_ACTIVE_RESOLUTION, False),
                active_run_strategy=call.data.get(
                    ATTR_ACTIVE_RUN_STRATEGY, ACTIVE_RUN_STRATEGY_LEGACY
                ),
            )
        except ValueError as err:
            raise ServiceValidationError(f"Run resolution failed: {err}") from err

    async def refresh_after_update() -> None:
        if runtime_data.get("unloading") or not getattr(hass, "is_running", True):
            return
        if not hasattr(storage, "set_on_commit"):
            await coordinator.async_request_refresh()

    async def handle_create_daily_rollup(call: ServiceCall) -> None:
        """Capture one daily summary snapshot for a target run."""
        run = resolve_target_run(call)
        await async_capture_daily_rollup(
            storage,
            run,
            **_summary_energy_preferences_for_hass(hass),
        )
        await refresh_after_update()

    async def handle_create_run(call: ServiceCall) -> None:
        """Handle the create_run service."""
        friendly_name = call.data.get("friendly_name", "Unnamed Run")
        start_time = call.data.get("start_time", datetime.now(timezone.utc).isoformat())
        planted_date = call.data.get("planted_date")

        new_run = RunData(
            friendly_name=friendly_name,
            start_time=start_time,
            planted_date=planted_date,
            phases=[Phase(name=INITIAL_PHASE_NAME, start_time=start_time)],
        )
        await storage.async_add_run(new_run)
        await storage.async_set_active_run_id(new_run.id)
        await refresh_after_update()
        _LOGGER.info("Created new run: %s", new_run.id)

    async def handle_add_phase(call: ServiceCall) -> None:
        """Handle the add_phase service."""
        run = resolve_target_run(call)
        phase_name = str(call.data["phase_name"]).strip()
        if not phase_name:
            raise ServiceValidationError("phase_name must not be empty.")
        if len(phase_name) > 64:
            raise ServiceValidationError("phase_name must be 64 characters or fewer.")
        canonical_phase = CANONICAL_PHASES.get(phase_name.lower(), phase_name)
        now = datetime.now(timezone.utc).isoformat()

        current_phase = run.phases[-1].name if run.phases else None
        if current_phase == canonical_phase:
            _LOGGER.info("Skipped duplicate phase %s on run %s", canonical_phase, run.id)
            return

        if run.phases:
            run.phases[-1].end_time = now

        run.phases.append(Phase(name=canonical_phase, start_time=now))

        harvested = canonical_phase == "Harvested"
        run.end_time = now if harvested else None
        run.status = "ended" if harvested else "active"

        await storage.async_update_run(run)
        # Not before, because an ended run refuses the change and Harvested must save first.
        if not harvested:
            await storage.async_set_active_run_id(run.id)
        elif storage.active_run_id == run.id:
            replacement = next((r.id for r in storage.runs if r.status == "active"), None)
            await storage.async_set_active_run_id(replacement)
        await refresh_after_update()
        _LOGGER.info("Added phase %s to run %s", canonical_phase, run.id)

    async def handle_add_note(call: ServiceCall) -> None:
        """Handle the add_note service."""
        run = resolve_target_run(call)
        text = call.data["text"]
        now = datetime.now(timezone.utc).isoformat()
        run.notes.append(Note(text=text, timestamp=now))
        await storage.async_update_run(run)
        await refresh_after_update()
        _LOGGER.info("Added note to run %s", run.id)

    async def handle_update_note(call: ServiceCall) -> None:
        """Handle the update_note service."""
        run = resolve_target_run(call)
        note_id = call.data["note_id"]
        new_text = call.data["text"]

        note = next((n for n in run.notes if n.id == note_id), None)
        if note is None:
            raise ServiceValidationError(f"Note '{note_id}' not found on run '{run.id}'.")

        note.text = new_text
        note.timestamp = datetime.now(timezone.utc).isoformat()
        await storage.async_update_run(run)
        await refresh_after_update()
        _LOGGER.info("Updated note %s on run %s", note_id, run.id)

    async def handle_delete_note(call: ServiceCall) -> None:
        """Handle the delete_note service."""
        run = resolve_target_run(call)
        note_id = call.data["note_id"]

        initial_count = len(run.notes)
        run.notes = [n for n in run.notes if n.id != note_id]
        if len(run.notes) == initial_count:
            raise ServiceValidationError(f"Note '{note_id}' not found on run '{run.id}'.")

        await storage.async_update_run(run)
        await refresh_after_update()
        _LOGGER.info("Deleted note %s from run %s", note_id, run.id)

    async def handle_end_run(call: ServiceCall) -> None:
        """Handle the end_run service."""
        run = resolve_target_run(call)
        end_time = call.data.get("end_time", datetime.now(timezone.utc).isoformat())

        run.end_time = end_time
        run.status = "ended"
        if run.phases:
            run.phases[-1].end_time = end_time

        await storage.async_update_run(run)
        if storage.active_run_id == run.id:
            replacement = next((r.id for r in storage.runs if r.status == "active"), None)
            await storage.async_set_active_run_id(replacement)
        await refresh_after_update()
        _LOGGER.info("Ended run %s", run.id)

    # The newest set_cultivar call for each run. An older one that is still searching gives way.
    newest_strain_call: dict[str, ServiceCall] = {}

    async def handle_set_cultivar(call: ServiceCall) -> None:
        """Handle the set_cultivar service using SeedFinder provider."""

        def strain_of(run: RunData) -> tuple[Any, ...] | None:
            """Without the picture. That is the one of the plant, and it may change."""
            strain = run.cultivar
            return strain and (strain.name, strain.breeder, strain.flower_window_days, strain.detail_url)

        cultivar_name = call.data["cultivar_name"].strip()
        if not cultivar_name:
            raise ServiceValidationError("cultivar_name must not be empty after trimming whitespace.")
        breeder = str(call.data.get("breeder", "")).strip()
        strain = str(call.data.get("strain", "")).strip()

        async with application.writing():
            run = resolve_target_run(call)
            run_id, strain_before = run.id, strain_of(run)
            newest_strain_call[run_id] = call

        if breeder:
            lookup_strain = strain or cultivar_name
            session = async_get_clientsession(hass)
            results = await async_search_cultivar(breeder, lookup_strain, session=session)
            if not results:
                raise ServiceValidationError(
                    "Cultivar lookup failed: no SeedFinder result for "
                    f"breeder='{breeder}', strain='{lookup_strain}'."
                )
            selected = results[0]
            if selected.detail_url and not selected.image_url:
                image_selection = await async_fetch_cultivar_image(
                    selected.detail_url,
                    selected.name or lookup_strain,
                    session=session,
                )
                selected.image_url = image_selection.url
            else:
                image_selection = None
        else:
            selected = CultivarSnapshot(name=cultivar_name, breeder="Unknown (Manual Entry)")

        # The search ran without the lock. Read the same run again and keep what changed meanwhile.
        async with application.writing():
            run = resolve_target_run(call, run_id)
            if newest_strain_call[run_id] is not call or strain_of(run) != strain_before:
                raise ServiceValidationError(
                    f"Another strain was chosen for run '{run_id}' in the meantime. Nothing was saved."
                )
            run.cultivar = selected
            if selected.image_url and not run.image_url:
                run.image_url = selected.image_url
                run.image_source = "seedfinder"
            await storage.async_update_run(run)
        await refresh_after_update()
        _LOGGER.info("Attached Cultivar %s (%s) to run %s", selected.name, selected.breeder, run_id)

    async def handle_add_binding(call: ServiceCall) -> None:
        """Handle the add_binding service."""
        run = resolve_target_run(call)
        metric_type = str(call.data["metric_type"]).strip()
        sensor_id = str(call.data["sensor_id"]).strip()

        if metric_type not in ALLOWED_METRIC_TYPES:
            raise ServiceValidationError(
                f"Unsupported metric_type '{metric_type}'. Allowed values: {', '.join(ALLOWED_METRIC_TYPES)}."
            )

        if metric_type in UNSUPPORTED_BINDING_METRIC_TYPES:
            raise ServiceValidationError(
                "camera bindings are not yet supported by the current sensor-only PlantRun model. "
                "Please bind camera entities outside PlantRun for now."
            )

        if not sensor_id:
            raise ServiceValidationError("sensor_id must not be empty.")

        if run.has_binding(metric_type, sensor_id):
            raise ServiceValidationError(
                f"Binding already exists for metric_type='{metric_type}' and sensor_id='{sensor_id}'."
            )

        binding = Binding(metric_type=metric_type, sensor_id=sensor_id)
        run.bindings.append(binding)

        await storage.async_update_run(run)
        await refresh_after_update()
        _LOGGER.info(
            "Bound %s to %s for run %s (binding_id=%s)",
            sensor_id,
            metric_type,
            run.id,
            binding.id,
        )

    def resolve_binding_from_call(call: ServiceCall, run: RunData) -> Binding:
        """Resolve a binding from explicit binding id or exact metric/sensor match."""
        binding_id = str(call.data.get("binding_id", "")).strip()
        if binding_id:
            binding = next((item for item in run.bindings if item.id == binding_id), None)
            if binding is None:
                raise ServiceValidationError(
                    f"Binding '{binding_id}' not found on run '{run.id}'."
                )
            return binding

        metric_type = str(call.data.get("metric_type", "")).strip()
        sensor_id = str(call.data.get("sensor_id", "")).strip()
        binding = next(
            (
                item
                for item in run.bindings
                if item.metric_type == metric_type and item.sensor_id == sensor_id
            ),
            None,
        )
        if binding is None:
            raise ServiceValidationError(
                "Binding lookup failed. Provide binding_id or the exact metric_type + sensor_id pair."
            )
        return binding

    async def handle_remove_binding(call: ServiceCall) -> None:
        """Handle the remove_binding service without deleting sensor history."""
        run = resolve_target_run(call)
        binding = resolve_binding_from_call(call, run)

        run.bindings = [item for item in run.bindings if item.id != binding.id]
        await storage.async_update_run(run)
        await refresh_after_update()
        _LOGGER.info(
            "Removed binding %s from run %s (metric_type=%s, sensor_id=%s)",
            binding.id,
            run.id,
            binding.metric_type,
            binding.sensor_id,
        )

    async def handle_update_binding(call: ServiceCall) -> None:
        """Handle the update_binding service for existing run bindings."""
        run = resolve_target_run(call)
        binding = resolve_binding_from_call(call, run)

        new_metric_type = str(call.data["metric_type"]).strip()
        new_sensor_id = str(call.data["sensor_id"]).strip()

        if new_metric_type not in ALLOWED_METRIC_TYPES:
            raise ServiceValidationError(
                f"Unsupported metric_type '{new_metric_type}'. Allowed values: {', '.join(ALLOWED_METRIC_TYPES)}."
            )

        if new_metric_type in UNSUPPORTED_BINDING_METRIC_TYPES:
            raise ServiceValidationError(
                "camera bindings are not yet supported by the current sensor-only PlantRun model. "
                "Please bind camera entities outside PlantRun for now."
            )

        if not new_sensor_id:
            raise ServiceValidationError("sensor_id must not be empty.")

        duplicate = next(
            (
                item
                for item in run.bindings
                if item.id != binding.id
                and item.metric_type == new_metric_type
                and item.sensor_id == new_sensor_id
            ),
            None,
        )
        if duplicate is not None:
            raise ServiceValidationError(
                f"Binding already exists for metric_type='{new_metric_type}' and sensor_id='{new_sensor_id}'."
            )

        binding.metric_type = new_metric_type
        binding.sensor_id = new_sensor_id
        await storage.async_update_run(run)
        await refresh_after_update()
        _LOGGER.info(
            "Updated binding %s on run %s to metric_type=%s sensor_id=%s",
            binding.id,
            run.id,
            binding.metric_type,
            binding.sensor_id,
        )

    async def handle_update_run(call: ServiceCall) -> None:
        """Handle partial run updates for sidebar CRUD flows."""
        run = resolve_target_run(call)

        for field in ("friendly_name", "status"):
            if field in call.data:
                setattr(run, field, call.data[field])

        if "planted_date" in call.data:
            run.planted_date = call.data["planted_date"] or None

        if "notes_summary" in call.data:
            run.notes_summary = call.data["notes_summary"] or None

        if "dry_yield_grams" in call.data:
            value = call.data["dry_yield_grams"]
            run.dry_yield_grams = None if value is None else float(value)

        if "base_config" in call.data:
            base_config = call.data["base_config"]
            if not isinstance(base_config, dict):
                raise ServiceValidationError("base_config must be an object/map.")
            run.base_config = base_config

        if "image_url" in call.data:
            run.image_url = call.data["image_url"]
        if "image_source" in call.data:
            run.image_source = call.data["image_source"]

        await storage.async_update_run(run)
        await refresh_after_update()

    async def handle_set_run_image(call: ServiceCall) -> None:
        """Handle image upload URL assignment for a run."""
        run = resolve_target_run(call)

        image_url = call.data.get("image_url")
        image_source = call.data.get("image_source", "manual")
        image_data = call.data.get("image_data")
        file_name = call.data.get("file_name", "upload.jpg")

        if image_data:
            payload = image_data
            if payload.startswith("data:"):
                _, _, payload = payload.partition(",")
            try:
                raw = base64.b64decode(payload, validate=True)
            except (binascii.Error, ValueError) as err:
                raise ServiceValidationError("image_data is not valid base64 data.") from err

            if len(raw) > 8 * 1024 * 1024:
                raise ServiceValidationError("Uploaded image exceeds 8MB limit.")

            suffix = Path(file_name).suffix.lower()
            if suffix not in {".jpg", ".jpeg", ".png", ".webp"}:
                suffix = ".jpg"

            sanitized = re.sub(r"[^a-zA-Z0-9_-]+", "_", run.id)
            ts = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
            output_name = f"{sanitized}_{ts}_{uuid4().hex[:12]}{suffix}"

            output_dir = Path(hass.config.path("www", UPLOADS_SUBDIR))
            await hass.async_add_executor_job(
                partial(_write_uploaded_image, output_dir, output_name, raw)
            )

            run.image_url = f"/local/{UPLOADS_SUBDIR}/{output_name}"
            run.image_source = "uploaded"
        elif image_url:
            run.image_url = image_url
            run.image_source = image_source
        else:
            raise ServiceValidationError("Provide either image_data or image_url.")

        try:
            await storage.async_update_run(run)
        except SaveFailed:
            if image_data:
                await _remove_paths(hass, [output_dir / output_name])
            raise
        await refresh_after_update()

    run_resolution_schema = {
        vol.Optional(ATTR_RUN_ID): str,
        vol.Optional(ATTR_RUN_NAME): str,
        vol.Optional(ATTR_USE_ACTIVE_RUN, default=False): bool,
        vol.Optional(ATTR_STRICT_ACTIVE_RESOLUTION, default=False): bool,
        vol.Optional(ATTR_ACTIVE_RUN_STRATEGY, default=ACTIVE_RUN_STRATEGY_LEGACY): vol.In(
            ACTIVE_RUN_STRATEGIES
        ),
    }

    def register_service(
        name: str, handler: Any, schema: vol.Schema, *, waits_for_network: bool = False
    ) -> None:
        """Register a service that runs while nobody else writes.

        One that waits for the network has to call ``application.writing`` itself, around each
        part that reads and saves.
        """

        async def in_turn(call: ServiceCall) -> None:
            async with application.writing():
                await handler(call)

        if hass.services.has_service(DOMAIN, name):
            hass.services.async_remove(DOMAIN, name)
        hass.services.async_register(
            DOMAIN, name, handler if waits_for_network else in_turn, schema=schema
        )

    register_service(
        "create_run",
        handle_create_run,
        vol.Schema(
            {
                vol.Required("friendly_name"): str,
                vol.Optional("start_time"): str,
                vol.Optional("planted_date"): str,
            }
        ),
    )

    register_service(
        "create_daily_rollup",
        handle_create_daily_rollup,
        vol.Schema({**run_resolution_schema}),
    )

    register_service(
        "add_phase",
        handle_add_phase,
        vol.Schema(
            {
                **run_resolution_schema,
                vol.Required("phase_name"): str,
            }
        ),
    )

    register_service(
        "add_note",
        handle_add_note,
        vol.Schema(
            {
                **run_resolution_schema,
                vol.Required("text"): str,
            }
        ),
    )

    register_service(
        "update_note",
        handle_update_note,
        vol.Schema(
            {
                **run_resolution_schema,
                vol.Required("note_id"): str,
                vol.Required("text"): str,
            }
        ),
    )

    register_service(
        "delete_note",
        handle_delete_note,
        vol.Schema(
            {
                **run_resolution_schema,
                vol.Required("note_id"): str,
            }
        ),
    )

    register_service(
        "end_run",
        handle_end_run,
        vol.Schema(
            {
                **run_resolution_schema,
                vol.Optional("end_time"): str,
            }
        ),
    )

    register_service(
        "set_cultivar",
        handle_set_cultivar,
        vol.Schema(
            {
                **run_resolution_schema,
                vol.Required("cultivar_name"): str,
                vol.Optional("breeder"): str,
                vol.Optional("strain"): str,
            }
        ),
        waits_for_network=True,
    )

    register_service(
        "add_binding",
        handle_add_binding,
        vol.Schema(
            {
                **run_resolution_schema,
                vol.Required("metric_type"): vol.In(ALLOWED_METRIC_TYPES),
                vol.Required("sensor_id"): vol.All(str, vol.Length(min=1)),
            }
        ),
    )

    register_service(
        "remove_binding",
        handle_remove_binding,
        vol.Schema(
            {
                **run_resolution_schema,
                vol.Optional("binding_id"): str,
                vol.Optional("metric_type"): vol.In(ALLOWED_METRIC_TYPES),
                vol.Optional("sensor_id"): str,
            }
        ),
    )

    register_service(
        "update_binding",
        handle_update_binding,
        vol.Schema(
            {
                **run_resolution_schema,
                vol.Required("binding_id"): str,
                vol.Required("metric_type"): vol.In(ALLOWED_METRIC_TYPES),
                vol.Required("sensor_id"): vol.All(str, vol.Length(min=1)),
            }
        ),
    )

    register_service(
        "update_run",
        handle_update_run,
        vol.Schema(
            {
                **run_resolution_schema,
                vol.Optional("friendly_name"): str,
                vol.Optional("planted_date"): vol.Any(None, str),
                vol.Optional("notes_summary"): vol.Any(None, str),
                vol.Optional("status"): str,
                vol.Optional("dry_yield_grams"): vol.Any(None, vol.Coerce(float)),
                vol.Optional("base_config"): dict,
                vol.Optional("image_url"): str,
                vol.Optional("image_source"): str,
            }
        ),
    )

    register_service(
        "set_run_image",
        handle_set_run_image,
        vol.Schema(
            {
                **run_resolution_schema,
                vol.Optional("image_data"): str,
                vol.Optional("file_name"): str,
                vol.Optional("image_url"): str,
                vol.Optional("image_source"): str,
            }
        ),
    )

    return True


async def async_remove_config_entry_device(
    hass: HomeAssistant,
    config_entry: ConfigEntry,
    device_entry: Any,
) -> bool:
    """Allow deleting leftover run devices without unloading the config entry."""
    runtime = hass.data.get(DOMAIN, {}).get(config_entry.entry_id)
    if not isinstance(runtime, dict):
        return False
    storage = runtime.get("storage")
    if storage is None:
        return False
    return device_may_be_removed(device_entry, live_run_ids(storage))


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload a config entry."""
    # A refused or interrupted platform unload leaves the entry loaded.
    # Do not detach callbacks or close its storage until HA confirms success.
    if not await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        return False

    domain_data = hass.data.get(DOMAIN, {})
    runtime = domain_data.pop(entry.entry_id, None)
    if isinstance(runtime, dict):
        runtime["unloading"] = True
        if prompt := runtime.get("prompt"):
            prompt.close()
        if (storage := runtime.get("storage")) is not None and hasattr(storage, "set_on_commit"):
            storage.set_on_commit(None)
        if (application := runtime.get("application")) is not None:
            await application.async_close()
        if (coordinator := runtime.get("coordinator")) is not None and inspect.iscoroutinefunction(
            getattr(coordinator, "async_shutdown", None)
        ):
            await coordinator.async_shutdown()

    entry.runtime_data = None
    has_other_entries = any(
        isinstance(value, dict) and "storage" in value
        for value in hass.data.get(DOMAIN, {}).values()
    )
    if not has_other_entries:
        async_unregister_panel(hass)

    return True


async def async_reload_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Reload config entry when options change."""
    await hass.config_entries.async_reload(entry.entry_id)
