import asyncio
import base64
import hashlib
import importlib.util
import json
import shutil
import sys
import tempfile
import types
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLANTRUN_DIR = ROOT / "custom_components" / "plantrun"


def _load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


def _install_homeassistant_stubs() -> None:
    vol = types.ModuleType("voluptuous")

    class Schema:
        def __init__(self, schema):
            self.schema = schema

    def Required(key, default=None):
        return key

    def Optional(key, default=None):
        return key

    def In(values):
        return values

    def All(*args, **kwargs):
        return args[0] if args else None

    def Length(min=0):
        return min

    def Coerce(_type):
        return _type

    def Any(*args):
        return args[0] if args else None

    vol.Schema = Schema
    vol.Required = Required
    vol.Optional = Optional
    vol.In = In
    vol.All = All
    vol.Length = Length
    vol.Coerce = Coerce
    vol.Any = Any
    sys.modules["voluptuous"] = vol

    ha = types.ModuleType("homeassistant")
    sys.modules.setdefault("homeassistant", ha)

    components = types.ModuleType("homeassistant.components")
    frontend = types.ModuleType("homeassistant.components.frontend")
    websocket_api = types.ModuleType("homeassistant.components.websocket_api")

    frontend._registered = []

    def async_register_built_in_panel(_hass, *_args, **_kwargs):
        frontend._registered.append((_args, _kwargs))

    def async_remove_panel(_hass, _path):
        return None

    frontend.async_register_built_in_panel = async_register_built_in_panel
    frontend.async_remove_panel = async_remove_panel

    websocket_api._registered = []

    def websocket_command(_schema):
        def decorator(func):
            return func

        return decorator

    def async_response(func):
        return func

    def async_register_command(_hass, command):
        websocket_api._registered.append(command)

    websocket_api.websocket_command = websocket_command
    websocket_api.async_response = async_response
    websocket_api.async_register_command = async_register_command

    sys.modules["homeassistant.components"] = components
    sys.modules["homeassistant.components.frontend"] = frontend
    sys.modules["homeassistant.components.websocket_api"] = websocket_api

    http_mod = types.ModuleType("homeassistant.components.http")

    class StaticPathConfig:
        def __init__(self, url_path, path, cache_headers=False):
            self.url_path = url_path
            self.path = path
            self.cache_headers = cache_headers

    http_mod.StaticPathConfig = StaticPathConfig
    sys.modules["homeassistant.components.http"] = http_mod

    config_entries = types.ModuleType("homeassistant.config_entries")

    class ConfigFlow:
        def __init_subclass__(cls, **_kwargs):
            return None

    class OptionsFlow:
        def async_abort(self, reason):
            return {"type": "abort", "reason": reason}

        def async_show_form(self, step_id, data_schema=None, errors=None):
            return {"type": "form", "step_id": step_id, "errors": errors or {}}

        def async_create_entry(self, title, data):
            return {"type": "create_entry", "title": title, "data": data}

    class ConfigEntry:
        def __init__(self, entry_id="entry-1"):
            self.entry_id = entry_id
            self.runtime_data = None

        def add_update_listener(self, _listener):
            return lambda: None

        def async_on_unload(self, _cb):
            return None

    config_entries.ConfigFlow = ConfigFlow
    config_entries.OptionsFlow = OptionsFlow
    config_entries.ConfigEntry = ConfigEntry
    sys.modules["homeassistant.config_entries"] = config_entries

    core = types.ModuleType("homeassistant.core")

    class HomeAssistant:
        pass

    class ServiceCall:
        def __init__(self, data=None):
            self.data = data or {}

    def callback(func):
        return func

    core.HomeAssistant = HomeAssistant
    core.ServiceCall = ServiceCall
    core.HassJob = lambda target: target
    core.callback = callback
    sys.modules["homeassistant.core"] = core
    event = types.ModuleType("homeassistant.helpers.event")
    event.async_track_time_change = lambda *args, **kwargs: lambda: None
    event.async_call_later = lambda *args: lambda: None
    event.async_track_state_change_event = lambda *args: lambda: None
    sys.modules["homeassistant.helpers.event"] = event
    storage = types.ModuleType("homeassistant.helpers.storage")

    class Store:
        def __init__(self, *_args):
            self.data = None

        async def async_load(self):
            return self.data

        async def async_save(self, data):
            self.data = data

    storage.Store = Store
    sys.modules["homeassistant.helpers.storage"] = storage

    data_flow = types.ModuleType("homeassistant.data_entry_flow")
    data_flow.FlowResult = dict
    sys.modules["homeassistant.data_entry_flow"] = data_flow

    helpers_mod = types.ModuleType("homeassistant.helpers")
    selector_mod = types.ModuleType("homeassistant.helpers.selector")
    entity_registry_mod = types.ModuleType("homeassistant.helpers.entity_registry")

    class DateSelector:
        pass

    class EntitySelectorConfig:
        def __init__(self, domain):
            self.domain = domain

    class EntitySelector:
        def __init__(self, config):
            self.config = config

    selector_mod.DateSelector = DateSelector
    selector_mod.EntitySelectorConfig = EntitySelectorConfig
    selector_mod.EntitySelector = EntitySelector
    def async_get(hass):
        return hass.entity_registry

    def async_entries_for_config_entry(registry, entry_id):
        return [entry for entry in registry.entries.values() if entry.config_entry_id == entry_id]

    device_registry_mod = types.ModuleType("homeassistant.helpers.device_registry")

    def async_get_devices(hass):
        return hass.device_registry

    def async_device_entries_for_config_entry(registry, entry_id):
        return [
            device
            for device in registry.devices.values()
            if entry_id in device.config_entries
        ]

    helpers_mod.__path__ = []
    helpers_mod.entity_registry = entity_registry_mod
    helpers_mod.device_registry = device_registry_mod
    sys.modules["homeassistant.helpers"] = helpers_mod
    sys.modules["homeassistant.helpers.selector"] = selector_mod
    entity_registry_mod.async_get = async_get
    entity_registry_mod.async_entries_for_config_entry = async_entries_for_config_entry
    sys.modules["homeassistant.helpers.entity_registry"] = entity_registry_mod
    device_registry_mod.async_get = async_get_devices
    device_registry_mod.async_entries_for_config_entry = async_device_entries_for_config_entry
    sys.modules["homeassistant.helpers.device_registry"] = device_registry_mod

    aiohttp_client = types.ModuleType("homeassistant.helpers.aiohttp_client")
    aiohttp_client._session = object()

    def async_get_clientsession(_hass):
        return aiohttp_client._session

    aiohttp_client.async_get_clientsession = async_get_clientsession
    sys.modules["homeassistant.helpers.aiohttp_client"] = aiohttp_client

    exceptions_mod = types.ModuleType("homeassistant.exceptions")

    class ServiceValidationError(Exception):
        pass

    exceptions_mod.ServiceValidationError = ServiceValidationError
    sys.modules["homeassistant.exceptions"] = exceptions_mod


class FakeStorage:
    instances = []
    seed_runs = []

    def __init__(self, _hass=None):
        self.runs = list(FakeStorage.seed_runs)
        self.active_run_id = None
        self.saved_runs = []
        self.calls = []
        FakeStorage.instances.append(self)

    async def async_load(self):
        return None

    async def async_add_run(self, run):
        self.calls.append(("add_run", run.id))
        self.runs.append(run)

    async def async_set_active_run_id(self, run_id):
        self.calls.append(("set_active_run_id", run_id))
        self.active_run_id = run_id

    async def async_update_run(self, run):
        self.calls.append(("update_run", run.id))
        self.saved_runs.append(run.id)
        for index, existing in enumerate(self.runs):
            if existing.id == run.id:
                self.runs[index] = run
                return
        self.runs.append(run)

    def get_run(self, run_id):
        for run in self.runs:
            if run.id == run_id:
                return run
        return None


class FakeCoordinator:
    def __init__(self, _hass, storage):
        self.storage = storage
        self.refresh_calls = 0

    async def async_refresh(self):
        self.refresh_calls += 1

    async def async_request_refresh(self):
        return None


class FakeServices:
    def __init__(self):
        self._services = {}
        self.calls = []

    def has_service(self, domain, name):
        return (domain, name) in self._services

    def async_remove(self, domain, name):
        self._services.pop((domain, name), None)

    def async_register(self, domain, name, handler, schema=None):
        self._services[(domain, name)] = handler

    async def async_call(self, domain, name, data=None, blocking=False):
        self.calls.append((domain, name, data or {}, blocking))
        return None

    def get_handler(self, domain, name):
        return self._services[(domain, name)]


class FakeConfigEntries:
    async def async_forward_entry_setups(self, _entry, _platforms):
        return True

    async def async_unload_platforms(self, _entry, _platforms):
        return True


class FakeHTTP:
    def __init__(self):
        self.calls = 0

    async def async_register_static_paths(self, _paths):
        self.calls += 1


class FakeConfig:
    def __init__(self, root: Path):
        self._root = root

    def path(self, *parts):
        return str(self._root.joinpath(*parts))


class FakeEntityRegistryEntry:
    def __init__(self, entity_id: str, unique_id: str, config_entry_id: str):
        self.entity_id = entity_id
        self.unique_id = unique_id
        self.config_entry_id = config_entry_id


class FakeEntityRegistry:
    def __init__(self, entries=None):
        self.entries = {entry.entity_id: entry for entry in (entries or [])}
        self.removed = []

    def async_remove(self, entity_id: str) -> None:
        if entity_id in self.entries:
            self.removed.append(entity_id)
            self.entries.pop(entity_id, None)


class FakeDevice:
    def __init__(self, device_id: str, identifiers, config_entries):
        self.id = device_id
        self.identifiers = set(identifiers)
        self.config_entries = set(config_entries)


class FakeDeviceRegistry:
    def __init__(self, devices=None):
        self.devices = {device.id: device for device in (devices or [])}
        self.removed = []

    def async_remove_device(self, device_id: str) -> None:
        if device_id in self.devices:
            self.removed.append(device_id)
            self.devices.pop(device_id, None)


class StabilityLifecycleTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        _install_homeassistant_stubs()

        custom_components = types.ModuleType("custom_components")
        custom_components.__path__ = [str(ROOT / "custom_components")]
        sys.modules.setdefault("custom_components", custom_components)

        plantrun_pkg = types.ModuleType("custom_components.plantrun")
        plantrun_pkg.__path__ = [str(PLANTRUN_DIR)]
        sys.modules["custom_components.plantrun"] = plantrun_pkg

        _load_module("custom_components.plantrun.const", PLANTRUN_DIR / "const.py")
        models = _load_module("custom_components.plantrun.models", PLANTRUN_DIR / "models.py")
        _load_module("custom_components.plantrun.run_resolution", PLANTRUN_DIR / "run_resolution.py")
        _load_module("custom_components.plantrun.retention", PLANTRUN_DIR / "retention.py")
        _load_module("custom_components.plantrun.summary", PLANTRUN_DIR / "summary.py")

        providers_mod = types.ModuleType("custom_components.plantrun.providers_seedfinder")
        providers_mod.calls = []

        async def async_search_cultivar(_breeder, _strain, session=None):
            providers_mod.calls.append(("search", session))
            if _breeder == "Barney's Farm":
                return [
                    models.CultivarSnapshot(
                        name="Runtz Layer Cake",
                        breeder=_breeder,
                        detail_url="https://example.invalid/detail",
                    )
                ]
            return []

        async def async_fetch_cultivar_image_url(_detail_url, session=None):
            providers_mod.calls.append(("image", session))
            return "https://example.invalid/image.jpg"

        async def async_fetch_cultivar_image(_detail_url, _strain_name=None, session=None):
            return types.SimpleNamespace(
                url=await async_fetch_cultivar_image_url(_detail_url, session=session),
                confidence="high",
                is_generic=False,
                source_kind="strain_specific",
            )

        providers_mod.async_search_cultivar = async_search_cultivar
        providers_mod.async_fetch_cultivar_image_url = async_fetch_cultivar_image_url
        providers_mod.async_fetch_cultivar_image = async_fetch_cultivar_image
        sys.modules["custom_components.plantrun.providers_seedfinder"] = providers_mod
        cls.providers = providers_mod
        cls.models = models

        coordinator_mod = types.ModuleType("custom_components.plantrun.coordinator")
        coordinator_mod.PlantRunCoordinator = FakeCoordinator
        sys.modules["custom_components.plantrun.coordinator"] = coordinator_mod

        store_mod = types.ModuleType("custom_components.plantrun.store")
        store_mod.PlantRunStorage = FakeStorage
        store_mod.SaveFailed = type("SaveFailed", (OSError,), {})
        sys.modules["custom_components.plantrun.store"] = store_mod

        cls.config_flow = _load_module("custom_components.plantrun.config_flow", PLANTRUN_DIR / "config_flow.py")
        cls.integration = _load_module("custom_components.plantrun.__init__", PLANTRUN_DIR / "__init__.py")

    def setUp(self):
        self.providers.calls.clear()
        FakeStorage.instances.clear()
        FakeStorage.seed_runs = []
        self.tmpdir = Path(tempfile.mkdtemp(prefix="plantrun-test-"))

    def tearDown(self):
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def _build_hass(self):
        services = FakeServices()
        executor_calls = []

        async def async_add_executor_job(func):
            executor_calls.append(func)
            return func()

        hass = types.SimpleNamespace(
            data={},
            http=FakeHTTP(),
            config=FakeConfig(self.tmpdir),
            services=services,
            config_entries=FakeConfigEntries(),
            async_add_shutdown_job=lambda _job: None,
            async_add_executor_job=async_add_executor_job,
            entity_registry=FakeEntityRegistry(),
            device_registry=FakeDeviceRegistry(),
        )
        hass._executor_calls = executor_calls
        return hass

    def test_options_flow_aborts_cleanly_when_storage_not_ready(self):
        ConfigEntry = sys.modules["homeassistant.config_entries"].ConfigEntry
        entry = ConfigEntry("entry-missing")
        flow = self.config_flow.PlantRunOptionsFlowHandler(entry)
        flow.hass = types.SimpleNamespace(data={self.config_flow.DOMAIN: {}})

        result = asyncio.run(flow.async_step_init())
        self.assertEqual(result["type"], "abort")
        self.assertEqual(result["reason"], "integration_not_ready")

    def test_door_settings_are_private_and_opt_in(self):
        hass = self._build_hass()
        entry = sys.modules["homeassistant.config_entries"].ConfigEntry("door-prompt")
        asyncio.run(self.integration.async_setup_entry(hass, entry))
        result = []
        errors = []
        connection = types.SimpleNamespace(
            user=types.SimpleNamespace(is_admin=False),
            send_result=lambda _, value: result.append(value),
            send_error=lambda _, code, text: errors.append(code),
        )
        ws = self.integration.websocket_door_prompt
        asyncio.run(ws(hass, connection, {"id": 1}))
        self.assertEqual(errors, ["unauthorized"])
        self.assertEqual(result, [])
        connection.user.is_admin = True
        asyncio.run(ws(hass, connection, {"id": 2}))
        self.assertFalse(result[0]["rule"]["enabled"])
        hass.states = types.SimpleNamespace(get=lambda _: types.SimpleNamespace(
            attributes={"device_class": "door"}))
        listeners = {}
        def listen(name, callback):
            listeners[name] = callback
            return lambda: listeners.pop(name)
        hass.bus = types.SimpleNamespace(async_listen=listen)
        hass.services.async_register("notify", "mobile_app_test", None)
        rule = {"enabled": True, "contact": "binary_sensor.door", "target": "notify.mobile_app_test"}
        asyncio.run(ws(hass, connection, {"id": 3, "rule": rule}))
        self.assertTrue(result[-1]["rule"]["enabled"])
        self.assertIn("mobile_app_notification_action", listeners)
        self.assertFalse(hass.services.calls)
        prompt = entry.runtime_data["prompt"]
        asyncio.run(self.integration.async_unload_entry(hass, entry))
        self.assertTrue(prompt._closed)
        self.assertFalse(listeners)

    def test_failed_platform_unload_keeps_entry_usable_until_retry(self):
        hass = self._build_hass()
        entry = sys.modules["homeassistant.config_entries"].ConfigEntry("entry-retry")
        asyncio.run(self.integration.async_setup_entry(hass, entry))
        original = entry.runtime_data
        real_unload = hass.config_entries.async_unload_platforms

        async def refuse(*_args):
            return False

        async def interrupt(*_args):
            raise asyncio.CancelledError()

        for attempt in (refuse, interrupt):
            hass.config_entries.async_unload_platforms = attempt
            if attempt is refuse:
                self.assertFalse(asyncio.run(self.integration.async_unload_entry(hass, entry)))
            else:
                with self.assertRaises(asyncio.CancelledError):
                    asyncio.run(self.integration.async_unload_entry(hass, entry))
            self.assertIs(entry.runtime_data, original)
            self.assertIs(hass.data[self.integration.DOMAIN][entry.entry_id], original)
            self.assertFalse(original["unloading"])
            self.assertFalse(original["prompt"]._closed)

        hass.config_entries.async_unload_platforms = real_unload
        self.assertTrue(asyncio.run(self.integration.async_unload_entry(hass, entry)))
        self.assertIsNone(entry.runtime_data)
        self.assertTrue(original["prompt"]._closed)

    def test_setup_entry_sets_runtime_data_and_registers_module_panel_once(self):
        frontend = sys.modules["homeassistant.components.frontend"]
        frontend._registered.clear()
        hass = self._build_hass()
        entry = sys.modules["homeassistant.config_entries"].ConfigEntry("entry-1")

        asyncio.run(self.integration.async_setup_entry(hass, entry))
        asyncio.run(self.integration.async_setup_entry(hass, entry))

        self.assertEqual(hass.http.calls, 1)
        self.assertEqual(len(frontend._registered), 1)
        _, panel_kwargs = frontend._registered[0]
        self.assertEqual(
            panel_kwargs["config"]["_panel_custom"]["module_url"],
            self.integration.PANEL_MODULE_URL,
        )
        self.assertEqual(
            panel_kwargs["config"]["_panel_custom"]["js_url"],
            self.integration.PANEL_JS_URL,
        )
        self.assertIn("storage", entry.runtime_data)
        self.assertIn("coordinator", entry.runtime_data)

    def test_setup_entry_removes_only_known_legacy_singleton_entities(self):
        hass = self._build_hass()
        entry = sys.modules["homeassistant.config_entries"].ConfigEntry("entry-cleanup")
        hass.entity_registry = FakeEntityRegistry(
            [
                FakeEntityRegistryEntry(
                    "sensor.plantrun_active_cultivar",
                    "plantrun_active_cultivar_name",
                    entry.entry_id,
                ),
                FakeEntityRegistryEntry(
                    "sensor.plantrun_active_phase",
                    "plantrun_active_phase",
                    entry.entry_id,
                ),
                FakeEntityRegistryEntry(
                    "sensor.plantrun_total_plant_runs",
                    "plantrun_total_runs",
                    entry.entry_id,
                ),
                FakeEntityRegistryEntry(
                    "sensor.plantrun_active_phase_other_entry",
                    "plantrun_active_phase",
                    "other-entry",
                ),
                FakeEntityRegistryEntry(
                    "sensor.plantrun_active_phase_run123",
                    "plantrun_active_phase_run123",
                    entry.entry_id,
                ),
            ]
        )

        asyncio.run(self.integration.async_setup_entry(hass, entry))

        self.assertEqual(
            hass.entity_registry.removed,
            [
                "sensor.plantrun_active_cultivar",
                "sensor.plantrun_active_phase",
            ],
        )
        self.assertIn("sensor.plantrun_total_plant_runs", hass.entity_registry.entries)
        self.assertIn("sensor.plantrun_active_phase_other_entry", hass.entity_registry.entries)
        self.assertIn("sensor.plantrun_active_phase_run123", hass.entity_registry.entries)

    def test_remove_config_entry_device_allows_orphan_and_refuses_live(self):
        hass = self._build_hass()
        entry = sys.modules["homeassistant.config_entries"].ConfigEntry("entry-devices")
        live_run_id = "run_2df887ffb2a4456389d1c05a3c66125c"
        FakeStorage.seed_runs = [
            self.models.RunData(
                friendly_name="Diesel Auto RQS",
                start_time="2026-08-25T00:00:00+00:00",
                id=live_run_id,
            )
        ]
        asyncio.run(self.integration.async_setup_entry(hass, entry))

        orphan = FakeDevice(
            "0ba35f45b515117a8d3145580e6e6aeb",
            {("plantrun", "0b46f385bb4541c0a862f1fdf70570be")},
            {entry.entry_id},
        )
        live = FakeDevice("live-device", {("plantrun", live_run_id)}, {entry.entry_id})
        foreign = FakeDevice("foreign-device", {("hue", "abc123")}, {entry.entry_id})

        allowed = asyncio.run(
            self.integration.async_remove_config_entry_device(hass, entry, orphan)
        )
        refused_live = asyncio.run(
            self.integration.async_remove_config_entry_device(hass, entry, live)
        )
        refused_foreign = asyncio.run(
            self.integration.async_remove_config_entry_device(hass, entry, foreign)
        )

        self.assertTrue(allowed)
        self.assertFalse(refused_live)
        self.assertFalse(refused_foreign)

    def test_setup_entry_prunes_orphan_device_shells(self):
        hass = self._build_hass()
        entry = sys.modules["homeassistant.config_entries"].ConfigEntry("entry-devices")
        live_run_id = "run_2df887ffb2a4456389d1c05a3c66125c"
        FakeStorage.seed_runs = [
            self.models.RunData(
                friendly_name="Diesel Auto RQS",
                start_time="2026-08-25T00:00:00+00:00",
                id=live_run_id,
            )
        ]
        hass.device_registry = FakeDeviceRegistry(
            [
                FakeDevice(
                    "0ba35f45b515117a8d3145580e6e6aeb",
                    {("plantrun", "0b46f385bb4541c0a862f1fdf70570be")},
                    {entry.entry_id},
                ),
                FakeDevice(
                    "2add613e0385d5f9695f1501312d94fc",
                    {("plantrun", "68b5f27b118a48e2a2cf302d0f3c5e72")},
                    {entry.entry_id},
                ),
                FakeDevice("live-device", {("plantrun", live_run_id)}, {entry.entry_id}),
                FakeDevice("foreign-device", {("hue", "abc123")}, {entry.entry_id}),
            ]
        )

        asyncio.run(self.integration.async_setup_entry(hass, entry))

        self.assertEqual(
            hass.device_registry.removed,
            [
                "0ba35f45b515117a8d3145580e6e6aeb",
                "2add613e0385d5f9695f1501312d94fc",
            ],
        )
        self.assertIn("live-device", hass.device_registry.devices)
        self.assertIn("foreign-device", hass.device_registry.devices)

    def test_setup_entry_cleanup_is_idempotent(self):
        hass = self._build_hass()
        entry = sys.modules["homeassistant.config_entries"].ConfigEntry("entry-cleanup")
        hass.entity_registry = FakeEntityRegistry(
            [
                FakeEntityRegistryEntry(
                    "sensor.plantrun_last_event",
                    "plantrun_last_event",
                    entry.entry_id,
                ),
                FakeEntityRegistryEntry(
                    "sensor.plantrun_total_plant_runs",
                    "plantrun_total_runs",
                    entry.entry_id,
                ),
            ]
        )

        asyncio.run(self.integration.async_setup_entry(hass, entry))
        asyncio.run(self.integration.async_setup_entry(hass, entry))

        self.assertEqual(hass.entity_registry.removed, ["sensor.plantrun_last_event"])
        self.assertIn("sensor.plantrun_total_plant_runs", hass.entity_registry.entries)

    def test_panel_script_is_loaded_as_a_versioned_module(self):
        panel_script = (PLANTRUN_DIR / "www" / "plantrun-panel.js").read_text(encoding="utf-8")
        manifest_version = json.loads((PLANTRUN_DIR / "manifest.json").read_text(encoding="utf-8"))[
            "version"
        ]
        module_paths = tuple(
            sorted(
                path
                for path in (PLANTRUN_DIR / "www").glob("plantrun-*.js")
                if path.name.startswith("plantrun-panel") or path.name == "plantrun-design-tokens.js"
            )
        )
        expected_fingerprint = hashlib.sha256(
            "|".join(
                f"{path.name}:{path.stat().st_mtime_ns}:{path.stat().st_size}"
                for path in module_paths
            ).encode()
        ).hexdigest()[:12]
        expected_url = f"/plantrun_frontend/plantrun-panel.js?v={manifest_version}-{expected_fingerprint}"

        self.assertIn('import { PlantRunApi }', panel_script)
        self.assertIn('import { panelStyles }', panel_script)
        self.assertIn('customElements.get("ha-panel-lovelace")', panel_script)
        self.assertEqual(self.integration.PANEL_MODULE_URL, expected_url)
        self.assertEqual(self.integration.PANEL_JS_URL, expected_url)

    def test_options_flow_uses_shared_session_for_seedfinder_lookup(self):
        ConfigEntry = sys.modules["homeassistant.config_entries"].ConfigEntry
        entry = ConfigEntry("entry-seedfinder")
        storage = FakeStorage()
        entry.runtime_data = {"storage": storage}
        flow = self.config_flow.PlantRunOptionsFlowHandler(entry)
        flow.hass = self._build_hass()

        result = asyncio.run(
            flow.async_step_create_run_start(
                {
                    "friendly_name": "Tent A",
                    "planted_date": "2026-03-10",
                    "cultivar_breeder": "Barney's Farm",
                    "cultivar_strain": "Runtz Layer Cake",
                }
            )
        )

        self.assertEqual(result["step_id"], "create_run_details")
        self.assertEqual(self.providers.calls[0][0], "search")
        self.assertIs(
            self.providers.calls[0][1],
            sys.modules["homeassistant.helpers.aiohttp_client"]._session,
        )

    def test_options_flow_service_calls_wait_for_completion(self):
        ConfigEntry = sys.modules["homeassistant.config_entries"].ConfigEntry
        entry = ConfigEntry("entry-options")
        storage = FakeStorage()
        entry.runtime_data = {"storage": storage}
        flow = self.config_flow.PlantRunOptionsFlowHandler(entry)
        flow.hass = self._build_hass()
        flow._create_friendly_name = "Tent B"
        flow._create_planted_date = "2026-03-10"
        flow._create_seedfinder_results = []

        result = asyncio.run(
            flow.async_step_create_run_details(
                {
                    "cultivar_result": "None",
                    "temperature_sensor": "sensor.tent_temp",
                }
            )
        )

        self.assertEqual(result["type"], "create_entry")
        self.assertEqual(storage.runs[0].phases[0].name, "Seedling")
        self.assertEqual(storage.runs[0].base_config["target_days"], 84)
        self.assertEqual(len(flow.hass.services.calls), 1)
        domain, name, data, blocking = flow.hass.services.calls[0]
        self.assertEqual((domain, name), (self.config_flow.DOMAIN, "add_binding"))
        self.assertEqual(data["sensor_id"], "sensor.tent_temp")
        self.assertTrue(blocking)

    def test_options_flow_applies_explicit_target_days_from_start_step(self):
        ConfigEntry = sys.modules["homeassistant.config_entries"].ConfigEntry
        entry = ConfigEntry("entry-target-days")
        storage = FakeStorage()
        entry.runtime_data = {"storage": storage}
        flow = self.config_flow.PlantRunOptionsFlowHandler(entry)
        flow.hass = self._build_hass()

        asyncio.run(
            flow.async_step_create_run_start(
                {
                    "friendly_name": "Tent Duration",
                    "planted_date": "2026-03-10",
                    "target_days": 70,
                    "cultivar_breeder": "",
                    "cultivar_strain": "",
                }
            )
        )
        asyncio.run(flow.async_step_create_run_details({"cultivar_result": "None"}))

        self.assertEqual(storage.runs[0].base_config["target_days"], 70)

    def test_options_flow_normalizes_entity_selector_value_and_ignores_placeholder(self):
        ConfigEntry = sys.modules["homeassistant.config_entries"].ConfigEntry
        entry = ConfigEntry("entry-selector")
        storage = FakeStorage()
        entry.runtime_data = {"storage": storage}
        flow = self.config_flow.PlantRunOptionsFlowHandler(entry)
        flow.hass = self._build_hass()
        flow._create_friendly_name = "Tent Selector"
        flow._create_planted_date = "2026-03-10"
        flow._create_seedfinder_results = []

        asyncio.run(
            flow.async_step_create_run_details(
                {
                    "cultivar_result": "None",
                    "temperature_sensor": {"entity_id": "sensor.tent_temp"},
                    "humidity_sensor": "sensor.plantrun_status_<run_id>",
                }
            )
        )

        self.assertEqual(len(flow.hass.services.calls), 1)
        _domain, _name, data, _blocking = flow.hass.services.calls[0]
        self.assertEqual(data["sensor_id"], "sensor.tent_temp")

    def test_options_flow_backfills_cultivar_image_before_persisting_run(self):
        ConfigEntry = sys.modules["homeassistant.config_entries"].ConfigEntry
        entry = ConfigEntry("entry-options-image")
        events = []

        class RecordingStorage(FakeStorage):
            async def async_add_run(self, run):
                events.append(("add_run", run.id))
                await super().async_add_run(run)

            async def async_set_active_run_id(self, run_id):
                events.append(("set_active_run_id", run_id))
                await super().async_set_active_run_id(run_id)

        storage = RecordingStorage()
        entry.runtime_data = {"storage": storage}
        flow = self.config_flow.PlantRunOptionsFlowHandler(entry)
        flow.hass = self._build_hass()
        flow._create_friendly_name = "Tent Image"
        flow._create_planted_date = "2026-03-10"
        flow._create_seedfinder_results = [
            self.models.CultivarSnapshot(
                name="Runtz Layer Cake",
                breeder="Barney's Farm",
                detail_url="https://example.invalid/detail",
            )
        ]

        original_fetch = self.config_flow.async_fetch_cultivar_image_url

        async def record_fetch(detail_url, session=None):
            events.append(("fetch_image", detail_url, session))
            return await original_fetch(detail_url, session=session)

        self.config_flow.async_fetch_cultivar_image_url = record_fetch
        try:
            result = asyncio.run(
                flow.async_step_create_run_details(
                    {
                        "cultivar_result": "Runtz Layer Cake",
                    }
                )
            )
        finally:
            self.config_flow.async_fetch_cultivar_image_url = original_fetch

        self.assertEqual(result["type"], "create_entry")
        self.assertEqual([event[0] for event in events[:3]], ["fetch_image", "add_run", "set_active_run_id"])
        self.assertEqual(storage.calls, [("add_run", storage.runs[0].id), ("set_active_run_id", storage.runs[0].id)])
        self.assertFalse(storage.saved_runs)
        self.assertEqual(storage.runs[0].cultivar.image_url, "https://example.invalid/image.jpg")
        self.assertEqual(storage.runs[0].image_url, "https://example.invalid/image.jpg")
        self.assertEqual(storage.runs[0].image_source, "seedfinder")
        self.assertEqual(self.providers.calls, [("image", sys.modules["homeassistant.helpers.aiohttp_client"]._session)])

    def test_create_run_service_initializes_default_phase(self):
        hass = self._build_hass()
        entry = sys.modules["homeassistant.config_entries"].ConfigEntry("entry-create-run")
        asyncio.run(self.integration.async_setup_entry(hass, entry))

        storage = FakeStorage.instances[-1]
        handler = hass.services.get_handler(self.integration.DOMAIN, "create_run")
        call = sys.modules["homeassistant.core"].ServiceCall(
            {
                "friendly_name": "Tent Fresh",
                "start_time": "2026-03-10T00:00:00+00:00",
            }
        )

        asyncio.run(handler(call))

        self.assertEqual(len(storage.runs), 1)
        self.assertEqual(storage.runs[0].phases[0].name, "Seedling")

    def test_add_phase_service_accepts_a_custom_phase(self):
        hass = self._build_hass()
        entry = sys.modules["homeassistant.config_entries"].ConfigEntry("entry-custom-phase")
        asyncio.run(self.integration.async_setup_entry(hass, entry))

        storage = FakeStorage.instances[-1]
        run = self.models.RunData(
            id="run-custom-phase",
            friendly_name="Tent Custom",
            start_time="2026-03-10T00:00:00+00:00",
            phases=[self.models.Phase(name="Vegetative", start_time="2026-03-10T00:00:00+00:00")],
        )
        storage.runs.append(run)
        storage.active_run_id = run.id
        handler = hass.services.get_handler(self.integration.DOMAIN, "add_phase")

        asyncio.run(handler(sys.modules["homeassistant.core"].ServiceCall({"run_id": run.id, "phase_name": "Drying"})))

        self.assertEqual(run.phases[-1].name, "Drying")
        self.assertEqual(run.status, "active")

    def test_set_cultivar_service_uses_shared_session(self):
        hass = self._build_hass()
        entry = sys.modules["homeassistant.config_entries"].ConfigEntry("entry-service")
        asyncio.run(self.integration.async_setup_entry(hass, entry))

        storage = FakeStorage.instances[-1]
        run = self.models.RunData(id="run-1", friendly_name="Tent C", start_time="2026-03-10T00:00:00")
        storage.runs.append(run)
        storage.active_run_id = run.id

        handler = hass.services.get_handler(self.integration.DOMAIN, "set_cultivar")
        call = sys.modules["homeassistant.core"].ServiceCall(
            {
                "run_id": run.id,
                "cultivar_name": "Runtz Layer Cake",
                "breeder": "Barney's Farm",
            }
        )

        asyncio.run(handler(call))

        self.assertEqual([name for name, _session in self.providers.calls], ["search", "image"])
        for _name, session in self.providers.calls:
            self.assertIs(session, sys.modules["homeassistant.helpers.aiohttp_client"]._session)
        self.assertEqual(run.image_source, "seedfinder")

    def test_update_binding_preserves_metric_history_when_sensor_changes(self):
        hass = self._build_hass()
        entry = sys.modules["homeassistant.config_entries"].ConfigEntry("entry-binding-update")
        asyncio.run(self.integration.async_setup_entry(hass, entry))

        storage = FakeStorage.instances[-1]
        run = self.models.RunData(
            id="run-binding",
            friendly_name="Tent Sensors",
            start_time="2026-03-10T00:00:00",
            bindings=[self.models.Binding(id="binding-temp", metric_type="temperature", sensor_id="sensor.old_temp")],
            sensor_history={"temperature": [{"value": 24.1, "timestamp": "2026-03-10T00:00:00+00:00"}]},
        )
        storage.runs.append(run)
        storage.active_run_id = run.id

        handler = hass.services.get_handler(self.integration.DOMAIN, "update_binding")
        call = sys.modules["homeassistant.core"].ServiceCall(
            {
                "run_id": run.id,
                "binding_id": "binding-temp",
                "metric_type": "temperature",
                "sensor_id": "sensor.new_temp",
            }
        )

        asyncio.run(handler(call))

        self.assertEqual(run.bindings[0].sensor_id, "sensor.new_temp")
        self.assertIn("temperature", run.sensor_history)
        self.assertEqual(run.sensor_history["temperature"][0]["value"], 24.1)

    def test_set_run_image_uses_executor_for_filesystem_writes(self):
        hass = self._build_hass()
        entry = sys.modules["homeassistant.config_entries"].ConfigEntry("entry-image")
        asyncio.run(self.integration.async_setup_entry(hass, entry))

        storage = FakeStorage.instances[-1]
        run = self.models.RunData(id="run-image", friendly_name="Tent D", start_time="2026-03-10T00:00:00")
        storage.runs.append(run)
        storage.active_run_id = run.id

        handler = hass.services.get_handler(self.integration.DOMAIN, "set_run_image")
        call = sys.modules["homeassistant.core"].ServiceCall(
            {
                "run_id": run.id,
                "image_data": base64.b64encode(b"image-bytes").decode("ascii"),
                "file_name": "photo.png",
            }
        )

        asyncio.run(handler(call))

        self.assertEqual(len(hass._executor_calls), 1)
        self.assertEqual(run.image_source, "uploaded")
        self.assertTrue((self.tmpdir / "www" / self.integration.UPLOADS_SUBDIR).exists())

    def test_journal_upload_is_sniffed_and_written_as_owned_local_media(self):
        hass = self._build_hass()
        png = b"\x89PNG\r\n\x1a\nplant-run-test"
        payload, created = asyncio.run(
            self.integration._prepare_journal_attachments(
                hass,
                {
                    "attachments": [
                        {
                            "data": base64.b64encode(png).decode("ascii"),
                            "file_name": "seedling.png",
                        }
                    ]
                },
            )
        )

        attachment = payload["attachments"][0]
        self.assertTrue(attachment["url"].startswith("/media/plantrun/journal/journal_"))
        self.assertEqual(created[0].parent, self.tmpdir / "plantrun_uploads" / "journal")
        self.assertEqual(self.integration._media_path_for_url(hass,attachment["url"]),created[0])
        self.assertIsNone(self.integration._media_path_for_url(hass,"/media/plantrun/journal/../other.png"))
        self.assertEqual(self.integration._read_private_photo(created[0]),
                         "data:image/png;base64," + base64.b64encode(png).decode("ascii"))
        self.assertTrue(attachment["url"].endswith(".png"))
        self.assertTrue(attachment["owned_by_plantrun"])
        self.assertEqual(len(created), 1)
        self.assertEqual(created[0].read_bytes(), png)

    def test_journal_upload_rejects_non_images_without_leaving_files(self):
        hass = self._build_hass()
        with self.assertRaisesRegex(ValueError, "Journalfoto"):
            asyncio.run(
                self.integration._prepare_journal_attachments(
                    hass,
                    {
                        "attachments": [
                            {"data": base64.b64encode(b"not-an-image").decode("ascii")}
                        ]
                    },
                )
            )
        upload_dir = self.tmpdir / "www" / self.integration.UPLOADS_SUBDIR
        self.assertFalse(upload_dir.exists())


if __name__ == "__main__":
    unittest.main()
