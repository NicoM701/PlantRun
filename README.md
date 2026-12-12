# PlantRun

[![hacs_badge](https://img.shields.io/badge/HACS-Custom-41BDF5.svg?style=for-the-badge)](https://github.com/hacs/integration)

PlantRun is a Home Assistant plant journal. Follow individual plants, save photos and compare observations with your existing sensor history.

Version 0.10.0 is the current release. The sidebar is in German. The integration setup is in English.

[![Add PlantRun to HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=NicoM701&repository=PlantRun&category=integration)

## Installation and updates

1. Use Home Assistant 2024.7 or newer and HACS or the community Marketplace.
2. Add `https://github.com/NicoM701/PlantRun` as a custom repository of type **Integration**.
3. Download PlantRun and restart Home Assistant.
4. For a first installation, go to **Settings → Devices & services → Add integration** and search for **PlantRun**. Open PlantRun in the sidebar.
5. Choose **Neue Pflanze** to start a run. Sensors and reminders are optional.

For upgrades, back up your Home Assistant configuration first. Update the existing integration and restart Home Assistant. Leave its configuration entry in place. If the panel still shows an older version, reload the page. Right-click the PlantRun logo to check the loaded version.

## Two views of the same journal

| Blattliga | Kleebucht |
| --- | --- |
| ![PlantRun with two plants and quick journal controls](docs/images/blattliga-0.10.0.png) | ![PlantRun with the same example plants in the island garden](docs/images/kleebucht-0.10.0.png) |

Both screenshots use simulated data.

## Data and privacy

PlantRun stores its journal, assignments and uploaded photos on your Home Assistant system. Sensor history stays in the Home Assistant Recorder. Access to the panel and journal is shared within the instance. Use a trusted household instance. The optional SeedFinder search sends the search terms to the provider. Remote cultivar images can cause browser requests to their host. Reminders use only the destination configured by a Home Assistant administrator. PlantRun does not control any devices.

### Daily panel

In **Heute**, choose **Gegossen** or
**Geprüft** on one plant to log an event with the available current sensor
values. **Ergänzen** opens that entry to add details, a photo or a follow-up.
**Rückgängig** removes the unchanged quick entry. A follow-up appears on the
overview until completed and can be reopened in the Journal. It does not
schedule a Home Assistant automation or send a notification.

Choose **Blattliga** or **Kleebucht** beside the light control. Both scenes
show the Strain (when known), stage, day and last watering for each plant.
An optional **Rundgang** walks through active plants missing an entry today.
Skipping never creates an entry. Manual selection outside a round stays put.
The two illustrated worlds share one Journal, with a seven-day filter,
event icons, expandable details and optional watering amounts in millilitres.
A comparison requires a snapshot from the same soil sensor during its current
assignment, captured within five minutes of the event. The figures are
illustrations and do not assess plant health.

### Companions and reminders

**Album** shows five illustrated stages per companion. A recorded stage change
updates the plant and earlier journal rows retain their historical illustration.
Custom stages keep the last recognized appearance. The optional v3 plant field
`companion` defaults to the plant's original position modulo four. Badges are
derived from journal days, photos and recorded stages, with no streak penalty.

Select the meter strip to open **Zeltcheck**. Change the look in place,
inspect sensor assignments and select **Ziele** to customize a sensor's
range. The initial display ranges for temperature and air humidity are 18–28 °C and 40–70%. They are editable visual defaults. Clear both limits to
disable an assessment. Other readings start neutral. Cumulative energy
remains a counter. The green segment shows the selected interval, and the
marker shows the current value. The summary distinguishes out-of-range,
missing or ambiguous readings and values without targets. A new sensor
assignment starts with fresh limits. Power and energy have separate bindings.

The bell opens the reminder tab of **Zeltcheck**. The door reminder is off by default. An HA administrator can select a contact,
a persistent notification or a Companion App target, and timing rules. Defaults
are 30 seconds open, 5 minutes after closing, a 3-hour cooldown and quiet hours
from 22:00 to 08:00 in the HA time zone. A new opening resets the delay.
Unknown states, reloads and restarts cancel pending visits. Last notification
time and settings persist in a separate HA Store per config entry.
Opening the tent alone creates no entry. PlantRun skips the notification if a
new entry was made during the visit or all active plants have an entry today.
The message opens the round at `/plantrun-dashboard?round=1`. A Companion App
notification also offers three actions.

- **Geprüft** records one shared inspection for the indicated outstanding plants.
  It captures available numeric values from their current sensors and the tent
  at confirmation time. If only some plants were checked, open the round instead.
  The action expires after two hours or at local midnight, whichever comes first.
  A new visit, a changed set of pending plants, a restart or a rule change
  invalidates it. The notification contains no plant names or photos.
- **Foto hinzufügen** opens the photo editor for the first outstanding plant.
  Choose the plant and file before saving. PlantRun cannot take a photo on its own.
- **In 30 Min.** schedules one repeat, respecting quiet hours and new entries.

An administrator can enable the Sunday digest separately, without a contact.
At 19:00 local HA time on Sunday it sends a link for that week if there is an
active run and quiet hours permit it. The panel also offers the weekly card in
**Heute** and the Journal. Weeks run Monday through Sunday in the browser's
local calendar. The card compares journal photos or shows the recorded phase
when a photo is missing. It reads first and last available Recorder measurements
within the selected assignment and week. It saves no additional sensor history.

The night scene follows the device clock from 22:00 to 06:00. Weather effects
use the first available HA weather entity. Both are decorative. Archived runs
form the **Blattlexikon** or **Erinnerungsgarten** with shared collection goals.
After seven days without an entry or a new active plant, the panel offers to
continue today or backfill an entry without attaching today's measurements.
Dismissing this invitation is local to the browser. No missing days are filled
automatically.

New Journal photos are written under the HA config directory in
`plantrun_uploads/journal` and retrieved through the authenticated PlantRun
WebSocket. Existing images keep their URLs. Older files served from
`/local/` remain accessible to anyone who can reach HA and knows the exact
URL, as described in the [HA file hosting documentation](https://www.home-assistant.io/integrations/http/#hosting-files).

**Als Vorlage verwenden** in a plant's details starts a fresh three-step run
with the prior plant data and phase plan. It leaves the old journal, photos,
result and plant sensor assignments in their original run.

### Sensor calibration and history

**Zeltcheck** opens from the main navigation. **Übersicht** separates the
tent from each plant. For a cumulative energy meter, a 24-hour difference
is shown only with a starting reading, a compatible unit and no observed
interruptions or counter resets. The light curve samples the latest known
reading at 15-minute intervals. Raw history stays in HA.

**Boden** accepts dry and wet reference readings on separate days. A known
midpoint can optionally be mapped to 50. Decreasing scales work too. Each
calibration is attached to one binding, including its original unit. With only
one point, PlantRun continues showing raw values. Complete calibrations
produce a relative 0–100 index. A change of sensor or unit requires a new
calibration. Existing raw percentage limits are not applied to the new index.
The Recorder chart and Journal continue to show raw readings. PlantRun cannot
restore variation lost when a sensor is saturated. No sensor settings in HA
are changed by calibration.

### Local development

The panel loads UI SDK controls and morphdom locally from the checked-in
vendor module. To regenerate it, run `npm ci` and `node build.mjs` inside
`scripts/panel-ui`. Use `node build.mjs --test` for the optional test-only
agent bridge, then run `python scripts/check_daily_panel.py --agent` at the
repository root. The bridge is never included in the shipped module.

Run the optional browser smoke test with `python scripts/check_daily_panel.py`
using Playwright and its bundled Chromium headless shell. It exercises the real application command
layer in memory, with fixture sensors and a simulated Home Assistant transport.
The separate domain checks use `node --test tests/daily_panel.test.mjs`.
Installation, live Recorder and photo handling, and Marketplace upgrades are separate checks.

## Features

### Run management
- Create and manage multiple runs
- Keep exactly one plant in each run while any number of runs overlap in one tent
- Track phases, notes, planted date, target days, status, and harvest yield
- Keep one active run for compatibility with older service flows

### Frontend
PlantRun has two UI entry points:
- **Sidebar dashboard** at `/plantrun-dashboard`
- **Lovelace card** via `custom:plantrun-card`

The rebuilt sidebar currently provides:
- a Tent-first opening view with one prominent card per active Plant
- a focused Run workspace with lifecycle, Recorder chart, permanent facts, and latest Journal context
- responsive dark and light layouts with a phone-width bottom navigation
- a three-step flow that creates exactly one Plant and one Run
- manual Strain entry plus authenticated SeedFinder suggestions when a Breeder is supplied
- direct, timestamped Stage changes without forced transition rules
- chronological Journal capture, filtering, editing, deletion, and attached sensor context
- journal photos with captions, source information and cover selection
- version and frontend build on the PlantRun logo
- dated Tent or Plant sensor assignment with reassignment history
- completion into a durable Archive
- separate Permanent Deletion with an exact-name warning gate

Sensor tiles are recorder-first: PlantRun stores the entity link and run time window,
then opens Home Assistant's native History panel for the actual chart. It does not
duplicate Home Assistant time-series data for the redesigned UI.

The sidebar ships as local ES modules. API transport,
cultivation-domain calculations, views, dialogs, styles, and the custom-element
controller are separate modules, so the integration remains easy to extend without
a frontend build toolchain.

### Sensor and summary layer
- per-run status, phase, cultivar, energy, and energy cost sensors
- proxy sensors for bound Home Assistant entities
- run-window energy and energy cost summaries
- light unit compatibility for `lx` / `lux`
- metric-aware binding UI that tries to show only compatible Home Assistant sensors

### Persistence
- local store-backed run history
- an atomic v3 domain store with the former v2 records retained in a hidden backup bucket
- additive Journal Attachment metadata; older v3 records load without changes
- an idempotent acceptance-ledger import command

---

## Current architecture notes (important)

### Run window is the source of truth
PlantRun is moving toward a recorder-first model for time-scoped history.

Important rules:
- treat a run as a **window**: `start -> now` for active runs, `start -> end` for ended runs
- prefer `planted_date` over raw `start_time` when presenting user-facing run history windows
- do **not** deepen reliance on copied `run.sensor_history` for UX/history flows when Home Assistant recorder/history can be used instead

Relevant pieces:
- `custom_components/plantrun/run_window.py`
- `custom_components/plantrun/history_context.py`
- websocket: `plantrun/get_run_binding_history_context`

### SeedFinder live preview uses Home Assistant websocket on purpose
The cultivar preview search is intentionally implemented through Home Assistant websocket, **not** raw browser `fetch()` against a custom HTTP view.

Why this matters:
- earlier browser calls to `/api/plantrun/search_cultivar` triggered invalid-auth / ban behavior in real Home Assistant use
- the fixed implementation uses `this._hass.callWS(...)`
- preview results are debounced and cached client-side to avoid spam

Guardrail:
- do **not** replace the current preview flow with unauthenticated or ad-hoc browser fetch calls unless auth behavior is explicitly re-verified inside Home Assistant

Relevant pieces:
- websocket command: `plantrun/search_cultivar`
- frontend: `custom_components/plantrun/www/plantrun-panel.js`
- provider: `custom_components/plantrun/providers_seedfinder.py`

### SeedFinder matching and flower-window extraction are custom
The SeedFinder flow is not a stock autocomplete from the upstream site.

PlantRun currently does its own:
- breeder + query lookup
- tolerant cultivar scoring / matching
- flower-window extraction from SeedFinder result text
- UI preview suggestions inside the PlantRun wizard/edit flow

Guardrail:
- do not remove the tolerant matcher or flower-window parsing just because the upstream SeedFinder website does not expose the same UX directly

### Home Assistant history deeplink is a deliberate custom solution
Bound sensor taps use a PlantRun-specific history flow:
- short tap tries to open HA native `/history` with `entity_id`, `start_date`, and `end_date`
- long press opens normal HA entity details / more-info
- modal fallback still exists when the deeplink cannot be formed

This is intentionally a custom solution because HA more-info does not expose a clean documented public API for forcing arbitrary run start/end ranges from this panel.

Guardrail:
- do not regress this back to a fake history modal or remove the explicit run-window start/end behavior without re-checking the user requirement
- if replacing it, replace it with an equally-good or better recorder-backed history experience

### UI behavior guardrails
- phase changes should use an in-panel confirmation modal, **not** browser `alert()` / `confirm()`
- note deletion should use the same in-panel confirmation pattern
- explicit breeder field is required in create/edit cultivar flows
- binding pickers should not silently fall back to showing all sensors when metric filtering fails; misleading lists are worse than honest empty states

---

## Main services

- `plantrun.create_run`
- `plantrun.add_phase`
- `plantrun.add_note`
- `plantrun.update_note`
- `plantrun.delete_note`
- `plantrun.update_run`
- `plantrun.set_cultivar`
- `plantrun.set_run_image`
- `plantrun.add_binding`
- `plantrun.update_binding`
- `plantrun.remove_binding`
- `plantrun.end_run`

---

## Development gate

Primary local validation:

```bash
python3 -m unittest discover -s tests -p 'test_*.py'
node --check custom_components/plantrun/www/plantrun-panel.js
node --check custom_components/plantrun/www/plantrun-card.js
node --check custom_components/plantrun/www/plantrun-card-editor.js
```

Useful focused suite:

```bash
python3 -m unittest tests.test_dashboard_panel_interactions -q
```

Related docs:
- `CONTEXT.md`
- `docs/PRODUCT_DISCOVERY.md`
- `docs/adr/0002-one-plant-per-run.md`
- `docs/RELEASE_QA_SIGNOFF.md`
- `docs/PERFORMANCE_NOTES.md`
- `docs/RELEASE_CHECKLIST.md`
- `PROJECT_CONTEXT.md`

## License

PlantRun code is available under the [MIT License](LICENSE). Bundled dependencies and fonts retain their own licenses. See the [vendor notices](custom_components/plantrun/www/plantrun-vendor-LICENSE.txt), [Nunito license](custom_components/plantrun/www/worlds/island-LICENSE.txt) and [Pixelify Sans license](custom_components/plantrun/www/worlds/pixel-LICENSE.txt).
