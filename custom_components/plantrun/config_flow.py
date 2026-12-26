"""Config flow for PlantRun integration."""
import logging
from contextlib import nullcontext
from datetime import datetime, timezone
from typing import Any

import voluptuous as vol

from homeassistant import config_entries
from homeassistant.core import HomeAssistant, callback
from homeassistant.data_entry_flow import FlowResult
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers import selector

from .const import (
    ALLOWED_METRIC_TYPES,
    CONF_CURRENCY,
    CONF_ELECTRICITY_PRICE_PER_KWH,
    DEFAULT_CURRENCY,
    DEFAULT_ELECTRICITY_PRICE_PER_KWH,
    DOMAIN,
    INITIAL_PHASE_NAME,
    METRIC_TYPE_CAMERA,
)

_LOGGER = logging.getLogger(__name__)


class PlantRunConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Handle a config flow for PlantRun."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Handle the initial step. Only one instance of the integration is allowed."""
        if self._async_current_entries():
            return self.async_abort(reason="single_instance_allowed")

        if user_input is not None:
            return self.async_create_entry(title="PlantRun Tracking", data=user_input)

        return self.async_show_form(
            step_id="user",
            data_schema=vol.Schema({}),
        )

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: config_entries.ConfigEntry) -> config_entries.OptionsFlow:
        """Create the options flow."""
        return PlantRunOptionsFlowHandler(config_entry)


from .providers_seedfinder import async_fetch_cultivar_image_url, async_search_cultivar
from .models import CultivarSnapshot, Phase, RunData

class PlantRunOptionsFlowHandler(config_entries.OptionsFlow):
    """Handle options flow for PlantRun wizard."""

    def __init__(self, config_entry: config_entries.ConfigEntry) -> None:
        """Initialize options flow."""
        self.plantrun_config_entry = config_entry
        self._action = None
        self._target_run_id = None
        
        # State carried between steps for run creation
        self._create_friendly_name: str | None = None
        self._create_planted_date: str | None = None
        self._create_target_days: int | None = None
        self._create_seedfinder_breeder: str | None = None
        self._create_seedfinder_strain: str | None = None
        self._create_seedfinder_results: list[CultivarSnapshot] | None = None

    @property
    def _storage(self):
        """Return the storage instance attached to this config entry."""
        return self._from_runtime("storage")

    def _from_runtime(self, key: str) -> Any:
        """Return one part of the runtime data attached to this config entry."""
        runtime_data = getattr(self.plantrun_config_entry, "runtime_data", None)
        if isinstance(runtime_data, dict) and runtime_data.get(key) is not None:
            return runtime_data[key]

        domain_data = getattr(getattr(self, "hass", None), "data", {}).get(DOMAIN, {})
        entry_data = domain_data.get(self.plantrun_config_entry.entry_id)
        if isinstance(entry_data, dict):
            return entry_data.get(key)
        return None

    def _get_runs_dict(self, *, include_ended: bool = True):
        """Get a dict of run_id -> human-friendly run label."""
        runs = {}
        if not hasattr(self, "hass") or DOMAIN not in self.hass.data:
            return runs
        storage = self._storage
        if not storage:
            return runs
        for run in storage.runs:
            if not include_ended and run.status != "active":
                continue
            status_label = "active" if run.status == "active" else "ended"
            runs[run.id] = f"{run.friendly_name} ({status_label}, {run.id[-6:]})"
        return runs

    @staticmethod
    def _normalize_target_days(value: Any) -> int | None:
        """Normalize configured target days from selector/form input."""
        if value in (None, ""):
            return None
        try:
            parsed = int(value)
        except (TypeError, ValueError):
            return None
        return parsed if parsed > 0 else None

    @staticmethod
    def _normalize_entity_selector_value(value: Any) -> str | None:
        """Normalize entity selector output to a single entity_id string."""
        if isinstance(value, dict):
            value = value.get("entity_id")
        if isinstance(value, list):
            value = value[0] if value else None
        if value in (None, "", "None", "None (No search matches)"):
            return None
        normalized = str(value).strip()
        if not normalized or "<run_id>" in normalized:
            return None
        return normalized

    def _finish(self) -> FlowResult:
        """Close the dialog while preserving existing config entry options."""
        options = getattr(self.plantrun_config_entry, "options", None) or {}
        return self.async_create_entry(title="", data=dict(options))

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Manage the options - Step 1: Base Menu."""
        if self._storage is None:
            return self.async_abort(reason="integration_not_ready")

        if user_input is not None:
            self._action = user_input["action"]
            if self._action == "summary_settings":
                return await self.async_step_summary_settings()
            if self._action == "create_run":
                return await self.async_step_create_run_start()
            elif self._action == "manage_run":
                return await self.async_step_manage_run()

        actions = {
            "summary_settings": "Summary Energy Settings",
            "create_run": "Start a New Grow Run",
            "manage_run": "Manage an Existing Run"
        }

        return self.async_show_form(
            step_id="init",
            data_schema=vol.Schema({
                vol.Required("action"): vol.In(actions)
            }),
        )

    async def async_step_summary_settings(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Manage summary pricing defaults stored as config entry options."""
        if user_input is not None:
            currency = str(user_input.get(CONF_CURRENCY, DEFAULT_CURRENCY)).strip().upper()
            if not currency:
                currency = DEFAULT_CURRENCY
            price = float(user_input.get(CONF_ELECTRICITY_PRICE_PER_KWH, DEFAULT_ELECTRICITY_PRICE_PER_KWH))
            return self.async_create_entry(
                title="",
                data={
                    **self.plantrun_config_entry.options,
                    CONF_ELECTRICITY_PRICE_PER_KWH: max(0.0, price),
                    CONF_CURRENCY: currency,
                },
            )

        current_options = self.plantrun_config_entry.options
        return self.async_show_form(
            step_id="summary_settings",
            data_schema=vol.Schema(
                {
                    vol.Required(
                        CONF_ELECTRICITY_PRICE_PER_KWH,
                        default=current_options.get(
                            CONF_ELECTRICITY_PRICE_PER_KWH,
                            DEFAULT_ELECTRICITY_PRICE_PER_KWH,
                        ),
                    ): vol.All(vol.Coerce(float), vol.Range(min=0)),
                    vol.Required(
                        CONF_CURRENCY,
                        default=current_options.get(CONF_CURRENCY, DEFAULT_CURRENCY),
                    ): str,
                }
            ),
        )

    # --- BRANCH A: STAR NEW RUN ---

    async def async_step_create_run_start(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        """Step 1 of Run Creation: Name and optional Cultivar search."""
        if user_input is not None:
            self._create_friendly_name = user_input["friendly_name"]
            
            # Handle Date or String depending on HA version
            p_date = user_input.get("planted_date")
            if p_date:
                self._create_planted_date = str(p_date)
            else:
                self._create_planted_date = None
                
            breeder = user_input.get("cultivar_breeder", "").strip()
            strain = user_input.get("cultivar_strain", "").strip()
            self._create_target_days = self._normalize_target_days(user_input.get("target_days"))

            self._create_seedfinder_breeder = breeder
            self._create_seedfinder_strain = strain
            self._create_seedfinder_results = []
            
            if breeder and strain:
                # Silently query SeedFinder using specific Breeder and Strain
                results = await async_search_cultivar(
                    breeder,
                    strain,
                    session=async_get_clientsession(self.hass),
                )
                if results:
                    self._create_seedfinder_results = results
            
            return await self.async_step_create_run_details()

        return self.async_show_form(
            step_id="create_run_start",
            data_schema=vol.Schema({
                vol.Required("friendly_name"): str,
                vol.Optional("planted_date"): selector.DateSelector(),
                vol.Optional("target_days", default=84): vol.All(vol.Coerce(int), vol.Range(min=1)),
                vol.Optional("cultivar_breeder"): str,
                vol.Optional("cultivar_strain"): str,
            }),
        )

    async def async_step_create_run_details(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        """Step 2 of Run Creation: Pick SeedFinder result and bind sensors."""
        storage = self._storage
        if storage is None:
            return self.async_abort(reason="integration_not_ready")
        application = self._from_runtime("application")

        if user_input is not None:
            # 1) Deterministically create and persist a specific run object.
            start_time = datetime.now(timezone.utc).isoformat()
            new_run = RunData(
                friendly_name=self._create_friendly_name or "Unnamed Run",
                start_time=start_time,
                planted_date=self._create_planted_date,
                phases=[Phase(name=INITIAL_PHASE_NAME, start_time=start_time)],
            )

            # 2) Resolve cultivar before persisting so there are no external awaits after storage writes.
            selected_cultivar_name = user_input.get("cultivar_result", "None")
            if selected_cultivar_name != "None" and self._create_seedfinder_results:
                for cv in self._create_seedfinder_results:
                    if cv.name == selected_cultivar_name:
                        new_run.cultivar = cv
                        if cv.detail_url and not cv.image_url:
                            cv.image_url = await async_fetch_cultivar_image_url(
                                cv.detail_url,
                                session=async_get_clientsession(self.hass),
                            )
                        if cv.image_url and not new_run.image_url:
                            new_run.image_url = cv.image_url
                            new_run.image_source = "seedfinder"
                        break

            target_days = self._create_target_days if self._create_target_days is not None else 84
            new_run.base_config = {"target_days": target_days}

            # Take turns with the panel, but not for the services called below. They do so themselves.
            async with application.writing() if application else nullcontext():
                await storage.async_add_run(new_run)
                await storage.async_set_active_run_id(new_run.id)

            # 3) Bind sensors explicitly to the created run id.
            metrics_map = {
                "temperature_sensor": "temperature",
                "humidity_sensor": "humidity",
                "soil_moisture_sensor": "soil_moisture",
                "conductivity_sensor": "conductivity",
                "light_sensor": "light",
                "energy_sensor": "energy",
                "power_sensor": "power",
            }

            for field, metric in metrics_map.items():
                sensor_id = self._normalize_entity_selector_value(user_input.get(field))
                if sensor_id:
                    bind_data = {
                        "run_id": new_run.id,
                        "metric_type": metric,
                        "sensor_id": sensor_id,
                    }
                    await self.hass.services.async_call(
                        DOMAIN,
                        "add_binding",
                        bind_data,
                        blocking=True,
                    )

            return self._finish()

        schema_dict = {}
        
        # Populate cultivar dropdown if we found matches
        if self._create_seedfinder_results:
            cv_options = {"None": "Do not set cultivar"}
            for cv in self._create_seedfinder_results:
                cv_options[cv.name] = f"{cv.name} by {cv.breeder}"
            schema_dict[vol.Optional("cultivar_result", default="None")] = vol.In(cv_options)
        else:
            schema_dict[vol.Optional("cultivar_result", default="None (No search matches)")] = vol.In({"None (No search matches)": "Skip"})

        # Add optional sensor selectors
        sensor_selector = selector.EntitySelector(selector.EntitySelectorConfig(domain=["sensor", "camera"]))
        schema_dict[vol.Optional("temperature_sensor")] = sensor_selector
        schema_dict[vol.Optional("humidity_sensor")] = sensor_selector
        schema_dict[vol.Optional("soil_moisture_sensor")] = sensor_selector
        schema_dict[vol.Optional("conductivity_sensor")] = sensor_selector
        schema_dict[vol.Optional("light_sensor")] = sensor_selector
        schema_dict[vol.Optional("energy_sensor")] = sensor_selector
        schema_dict[vol.Optional("power_sensor")] = sensor_selector

        return self.async_show_form(
            step_id="create_run_details",
            data_schema=vol.Schema(schema_dict)
        )

    # --- BRANCH B: MANAGE EXISTING RUN ---

    async def async_step_manage_run(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        """Step 1 of Management: Select the run."""
        runs = self._get_runs_dict(include_ended=True)
        if not runs:
            return self.async_abort(reason="no_runs")

        if user_input is not None:
            self._target_run_id = user_input["run_id"]
            return await self.async_step_manage_action()

        return self.async_show_form(
            step_id="manage_run",
            data_schema=vol.Schema({
                vol.Required("run_id"): vol.In(runs)
            })
        )

    async def async_step_manage_action(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        """Step 2 of Management: Select the action to perform."""
        if user_input is not None:
            sub_action = user_input["action"]
            if sub_action == "add_phase":
                return await self.async_step_add_phase()
            elif sub_action == "add_note":
                return await self.async_step_add_note()
            elif sub_action == "add_binding":
                return await self.async_step_add_binding()
            elif sub_action == "end_run":
                return await self.async_step_end_run()

        actions = {
            "add_phase": "Change Phase",
            "add_note": "Add Log Note",
            "add_binding": "Add Sensor/Camera Binding",
            "end_run": "End this Run"
        }

        return self.async_show_form(
            step_id="manage_action",
            data_schema=vol.Schema({
                vol.Required("action"): vol.In(actions)
            })
        )

    async def async_step_add_phase(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        if user_input is not None:
            run_data = {"run_id": self._target_run_id, "phase_name": user_input["phase_name"]}
            await self.hass.services.async_call(DOMAIN, "add_phase", run_data, blocking=True)
            return self._finish()

        phases = {
            "Seedling": "Seedling",
            "Vegetative": "Vegetative",
            "Flowering": "Flowering",
            "Harvested": "Harvested",
        }
        return self.async_show_form(
            step_id="add_phase",
            data_schema=vol.Schema({
                vol.Required("phase_name"): vol.In(phases)
            })
        )

    async def async_step_add_note(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        if user_input is not None:
            run_data = {"run_id": self._target_run_id, "text": user_input["text"]}
            await self.hass.services.async_call(DOMAIN, "add_note", run_data, blocking=True)
            return self._finish()

        return self.async_show_form(
            step_id="add_note",
            data_schema=vol.Schema({
                vol.Required("text"): str
            })
        )

    async def async_step_add_binding(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        errors: dict[str, str] = {}

        if user_input is not None:
            if user_input["metric_type"] == METRIC_TYPE_CAMERA:
                errors["metric_type"] = "camera_not_supported"
            else:
                run_data = {
                    "run_id": self._target_run_id,
                    "metric_type": user_input["metric_type"],
                    "sensor_id": user_input["sensor_id"],
                }
                await self.hass.services.async_call(
                    DOMAIN,
                    "add_binding",
                    run_data,
                    blocking=True,
                )
                return self._finish()

        metrics = {
            "temperature": "Temperature",
            "humidity": "Humidity",
            "soil_moisture": "Soil Moisture",
            "conductivity": "Conductivity",
            "light": "Light",
            "energy": "Energy",
            "power": "Power",
            "water": "Water",
            "camera": "Camera (currently unsupported in sensor-only model)",
        }
        return self.async_show_form(
            step_id="add_binding",
            data_schema=vol.Schema(
                {
                    vol.Required("metric_type"): vol.In({metric: metrics[metric] for metric in ALLOWED_METRIC_TYPES}),
                    vol.Required("sensor_id"): selector.EntitySelector(
                        selector.EntitySelectorConfig(domain=["sensor", "camera"])
                    ),
                }
            ),
            errors=errors,
        )

    async def async_step_end_run(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        if user_input is not None:
            if user_input.get("confirm"):
                run_data = {"run_id": self._target_run_id}
                await self.hass.services.async_call(DOMAIN, "end_run", run_data, blocking=True)
            return self._finish()

        return self.async_show_form(
            step_id="end_run",
            data_schema=vol.Schema({
                vol.Required("confirm", default=False): bool
            })
        )
