import { climateStrip } from "./plantrun-panel-setup.js?v=0.10.0";
import { icon, buddy } from "./plantrun-panel-art.js?v=0.10.0";
import {
  imageSource, milestones, METRICS, growthArt, bindingPeriods, stageLabel, localDay, journalRows, journalKind, recordedAmount,
  breederName,
  chartPath,
  chartStats,
  cultivarName,
  currentStage,
  daysSince,
  entityIdFor,
  escapeHtml,
  formatDate,
  harvestEstimate,
  isArchived,
  metricDefinition,
  plantName,
  recordedStages,
  runEnd,
  runStart,
  stagePlan,
  rangeFor, assessSensor, bindingIssue,
} from "./plantrun-panel-domain.js?v=0.10.0";

const e = escapeHtml;
const decimal = value => value.toLocaleString("de-DE", {maximumFractionDigits: 2});

import { daily, looks, followUp, portrait, activityWeek, plantAvatar, album, companionIndex } from "./plantrun-panel-daily.js?v=0.10.0";

function imageMarkup(panel, run, className) {
  return `<span class="${className}">${portrait(run,panel)}</span>`;
}

function statusText(value, target) {
  if (!Number.isFinite(value)) return { key: "missing", label: "Kein aktueller Wert" };
  if (!target) return { key: "neutral", label: "" };
  return value >= target.minimum && value <= target.maximum
    ? { key: "good", label: "Im Zielbereich" }
    : { key: "warn", label: "Außerhalb des Zielbereichs" };
}

export function createPanelViewMethods() {
  return {
    _renderShell() {
      const label = looks.find(([key]) => key === this._look)[1];
      return `<div class="app theme-${this._theme} look-${this._look} screen-${this._screen}">
        <div class="page-frame" data-part-key="page">
        <header class="topbar"><div class="mast">
          <button class="rail-brand ${this._versionPeek ? "version-peek" : ""}" data-action="navigate" data-screen="overview" type="button" aria-label="${e(this._versionPeek ? `PlantRun ${this._versionLabel()}` : "PlantRun Startseite")}">
            <span class="brand-flip">
              <span class="brand-face brand-front" aria-hidden="${this._versionPeek ? "true" : "false"}"><span class="brand-leaf">${icon("sprig")}</span></span>
              <span class="brand-face brand-back" aria-hidden="${this._versionPeek ? "false" : "true"}"><span class="brand-version"><b>${e(this._versionLabel())}</b><small>${e(this._versionBuildLabel())}</small></span></span>
            </span><span class="brand-name">PlantRun</span>
          </button>
          <nav class="desktop-nav" aria-label="PlantRun Navigation">
            ${this._navButton("overview", "mdi:greenhouse", "Heute")}
            <button type="button" class="nav-button check-nav" data-action="open-setup">${icon("inspect")}<span>Zeltcheck</span></button>
          ${this._navButton("journal", "mdi:notebook-outline", "Journal")}
            ${this._navButton("archive", "mdi:archive-outline", "Archiv")}
          </nav>
          <div class="topbar-actions">
            <button type="button" class="icon-button setup-button" data-action="open-reminders" title="Zeltcheck und Erinnerungen" aria-label="Zeltcheck und Erinnerungen">${icon("bell")}${this._hasSourceIssue() ? "<b>!</b>" : ""}</button>
            <button type="button" class="look-button" data-action="looks" aria-label="Ansicht wählen – ${label}">${icon("looks")}<span>${label}</span></button>
            <button class="icon-button theme-toggle" data-action="toggle-theme" type="button" aria-label="Licht ${this._theme === "dark" ? "einschalten" : "ausschalten"}">${icon(this._theme === "dark" ? "sun" : "moon")}</button>
            <button class="primary" data-action="open-create" type="button" aria-label="Neue Pflanze">${icon("mdi:plus")}<span class="create-label">Neue Pflanze</span></button>
          </div>
        </div></header>
          <main id="main-content">
            ${this._loading ? this._renderLoading() : this._error ? this._renderError() : this._renderScreen()}
          </main>
        </div>
        <nav data-part-key="mobile-nav" class="mobile-nav" aria-label="PlantRun Navigation">
          ${this._navButton("overview", "mdi:greenhouse", "Heute")}
          <button type="button" class="nav-button check-nav" data-action="open-setup">${icon("inspect")}<span>Zeltcheck</span></button>
          ${this._navButton("journal", "mdi:notebook-outline", "Journal")}
          ${this._navButton("archive", "mdi:archive-outline", "Archiv")}
        </nav>
        ${this._busy ? `<div class="busy-line" data-part-key="status-busy" role="status"><span></span>PlantRun speichert</div>` : ""}
        ${this._toast ? `<div class="toast" data-part-key="status-toast" role="status">${this._reaction?.badge ? `<span class="badge-pop">${icon("medal")}</span>` : ""}<span class="receipt">${e(this._toast)}</span>${this._undo ? `<button type="button" data-action="undo">Rückgängig</button><button type="button" data-action="edit-journal-entry" data-run-id="${e(this._undo.run_id)}" data-entry-id="${e(this._undo.entry_id)}">Ergänzen</button>` : ""}</div>` : ""}
        ${this._looksOpen ? `<div class="dialog-layer"><button class="modal-backdrop" data-action="close-dialog" aria-label="Schließen"></button><section class="modal world-picker" role="dialog" aria-modal="true" aria-label="Ansicht wählen">
          <header><h2>Deine Ansicht</h2>${this._dialogClose()}</header>
          <div class="looks">${looks.map(([key,title,copy]) => `<button type="button" data-action="look" data-look="${key}" aria-pressed="${this._look === key}">
            <span class="sample look-${key} ${key}" aria-hidden="true">${buddy(0,"young")}${buddy(2,"leaves")}</span>
            <span><b>${title}</b><small>${copy}</small></span>${this._look === key ? icon("check") : ""}</button>`).join("")}</div>
          <footer><button type="button" data-action="sound" class="secondary" aria-pressed="${this._sound}">${icon(this._sound ? "sound":"mute")} Bestätigungston ${this._sound ? "an" : "aus"}</button><button type="button" class="primary" data-action="close-dialog">Fertig</button></footer>
        </section></div>` : ""}
        ${this._albumOpen ? album(this,this._selectedRun()) : ""}
        ${this._renderSetup()}
        ${this._renderDialogs()}
      </div>`;
    },

    _navButton(screen, symbol, label) {
      const selected = this._screen === "run" ? screen === (isArchived(this._selectedRun()) ? "archive" : "overview") : this._screen === screen;
      return `<button class="nav-button ${selected ? "selected" : ""}" data-action="navigate" data-screen="${screen}" type="button" ${selected ? 'aria-current="page"' : ""}>${icon(symbol)}<span>${e(label)}</span></button>`;
    },

    _renderLoading() {
      return `<section class="system-state" aria-live="polite">${icon("mdi:sprout")}<h1>PlantRun wird geladen</h1><p>Home Assistant liest Zelt, Pflanzen und Journal.</p></section>`;
    },

    _renderError() {
      return `<section class="system-state error" role="alert">${icon("mdi:cloud-alert-outline")}<h1>PlantRun ist gerade nicht erreichbar</h1><p>${e(this._error)}</p><button class="secondary" data-action="reload" type="button">Erneut versuchen</button></section>`;
    },

    _renderScreen() {
      if (this._screen === "week") return this._renderWeek();
      if (this._screen === "run") return this._renderRunWorkspace();
      if (this._screen === "journal") return this._renderJournal();
      if (this._screen === "archive") return this._renderArchive();
      return this._renderOverview();
    },

    _renderOverview() {
      return daily(this);
    },

    _renderTentStrip() {
      return climateStrip(this);
    },

    _renderEmptyGarden() {
      return `<section class="empty-garden">${icon("mdi:sprout-outline")}<h2>Noch keine Pflanze</h2><p>Ein Name genügt. Fotos, Sensoren und Phasen kannst du später ergänzen.</p><button class="primary" data-action="open-create" type="button">Erste Pflanze anlegen</button></section>`;
    },

    _renderRunWorkspace() {
      const run = this._selectedRun();
      if (!run) return this._renderEmptyGarden();
      const stage = currentStage(run);
      const latest = run.journal_entries?.[0];
      const archive = isArchived(run);
      const data = milestones(run);
      const age = daysSince(runStart(run), runEnd(run));
      return `<section class="run-workspace">
        <div class="trail">
          <button class="back-button" data-action="navigate" data-screen="${archive ? "archive" : "overview"}" type="button">${icon("back")} <span>${archive ? "Archiv" : e(this._activeTent()?.name || "Growzelt")}</span></button>
          <button class="quiet" data-action="week" data-run-id="${e(run.id)}">${icon("book")} Rückblick</button>
          <button class="quiet" data-action="album" data-run-id="${e(run.id)}">${icon("medal")} Album · ${data.earned}/${data.goals.length}</button>
        </div>
        <section class="plant-book">
          <header class="workspace-identity">
            ${imageMarkup(this, run, "workspace-photo")}
            <div><span class="stage-label">${archive ? "Archiv · "+age+" Tage" : e(stageLabel(stage))+" · Tag "+age}</span>
              <h1>${e(plantName(run))}</h1><p>${e([cultivarName(run) !== plantName(run) && cultivarName(run),breederName(run)].filter(Boolean).join(" · "))}</p></div>
            <button class="primary workspace-cta" aria-label="Neuer Eintrag" data-action="open-journal-editor" data-run-id="${e(run.id)}" type="button">${icon("pen")}<span class="create-label">Eintrag</span></button>
          </header>
          ${archive ? `<section class="outcome"><h2>Abgeschlossen am ${e(formatDate(runEnd(run)))}</h2>${run.harvest_details?.dry_yield_g != null ? `<strong>${e(decimal(run.harvest_details.dry_yield_g))} g trocken</strong>` : ""}<p>${e(run.harvest_details?.summary)}</p></section>` : ""}
          ${this._renderLifecycle(run)}
        </section>
        ${this._renderRecorderWorkspace(run)}
        ${this._renderFacts(run)}
        ${this._renderPhotos(run)}
        <section class="latest-entry">
          <header><div><span class="overline">Journal</span><h2>Letzter Journaleintrag</h2></div><button class="quiet" data-action="all-entries" data-run-id="${e(run.id)}" type="button">Alle Einträge</button></header>
          ${latest ? this._renderJournalEntry(latest, run, true) : `<p class="empty-copy">Noch kein Eintrag für diese Pflanze.</p>`}
        </section>
        <footer class="run-footer">
          ${isArchived(run) ? `<button type="button" class="secondary" data-action="request-archive" data-run-id="${e(run.id)}">Ergebnis bearbeiten</button>` : `<button class="secondary" data-action="request-archive" data-run-id="${e(run.id)}" type="button">Lauf abschließen und archivieren</button>`}
          <button class="danger-link" data-action="request-delete-run" data-run-id="${e(run.id)}" type="button">Dauerhaft löschen</button>
        </footer>
      </section>`;
    },

    _renderLifecycle(run) {
      const active = currentStage(run);
      const plan = stagePlan(run);
      const recorded = recordedStages(run);
      const history = (run.stage_history || []).map(event => `<p>${e(formatDate(event.occurred_at,true))} · ${e(stageLabel(event.to_stage))}</p>`).join("");
      const estimate = harvestEstimate(run);
      return `<section class="lifecycle-panel" aria-label="Lebenszyklus">
        <div class="lifecycle-rail panorama">${plan.map(stage => {
          const now = stage.toLowerCase() === active.toLowerCase();
          const seen = recorded.has(stage.toLowerCase());
          return `<button class="stage-target ${now ? "current" : seen ? "past" : "future"}" data-action="select-stage" data-stage="${e(stage)}" type="button" ${now ? 'disabled aria-current="step"' : ""}>
            ${buddy(companionIndex(this,run),growthArt(stage) || "neutral")}
            <span title="${e(stageLabel(stage))}">${seen && !now ? icon("check") : ""}<span class="stage-name">${e(stageLabel(stage))}</span></span></button>`;
        }).join("")}</div>
        <div class="phase-tools">
          ${history ? `<details class="extras"><summary>Phasenverlauf</summary>${history}</details>` : ""}
          <button class="quiet" data-action="edit-plan">${icon("pen")} Phasen bearbeiten</button>
          ${!isArchived(run) && estimate && estimate !== "Noch keine Schätzung" ? `<span>${e(estimate)}</span>` : ""}
        </div></section>`;
    },

    _renderRecorderWorkspace(run) {
      const tent = this._activeTent();
      const metric = metricDefinition(this._selectedMetric);
      const periods = bindingPeriods(run, tent, metric.key);
      const binding = periods[this._period || 0];
      const entityId = entityIdFor(binding);
      const unit = this._hass?.states?.[entityId]?.attributes?.unit_of_measurement || "";
      const metricLabel = (definition, id) => definition.key === "energy" && ["W","kW"].includes(this._hass?.states?.[id]?.attributes?.unit_of_measurement) ? "Leistung" : definition.label;
      const stats = chartStats(this._historyPoints);
      const historical = isArchived(run) || binding?.ended_at;
      const live = historical ? {value: stats ? `${decimal(stats.current)} ${unit}` : "–"} : this._entityDisplay(entityId);
      const target = historical ? null : rangeFor(binding,unit,run);
      const assessed = binding && !historical ? assessSensor(binding,this._hass.states[entityId],
        bindingIssue(binding,this._state,this._hass.states),run) : null;
      const status = historical ? {key:"neutral", label:stats ? "Letzter Messwert" : "Historische Zuordnung"} : assessed ? {key:assessed.key,label:assessed.label || ""} : statusText(Number(live.raw), target);
      const soil = metric.key === "soil_moisture";
      const index = assessed?.index;
      const params = binding && new URLSearchParams({
        entity_id: entityId, start_date: new Date(binding.from).toISOString(),
        end_date: new Date(binding.until).toISOString(), back: "1",
      });
      const latest = run.journal_entries.find(entry => Date.parse(entry.occurred_at) <= binding?.until && Date.parse(entry.occurred_at) >= binding?.from);
      return `<section class="recorder-workspace">
        <nav class="environment-list" aria-label="Messwert wählen">${METRICS.map((item) => {
          const itemBinding = item.key === metric.key ? binding : bindingPeriods(run, tent, item.key)[0];
          const itemLive = this._entityDisplay(entityIdFor(itemBinding));
          return `<button class="environment-row ${item.key === metric.key ? "selected" : ""}" aria-pressed="${item.key === metric.key}" data-action="select-metric" data-metric="${item.key}" type="button">${icon(item.icon)}<span><strong>${e(metricLabel(item, entityIdFor(itemBinding)))}</strong><small>${itemBinding ? (itemBinding.owner_type === "tent" ? "Zelt" : "Pflanze") : "Nicht zugeordnet"}</small></span><b>${isArchived(run) || itemBinding?.ended_at ? "" : e(itemLive.value)}</b></button>`;
        }).join("")}</nav>
        <div class="chart-panel">
          <header class="chart-heading"><div><span class="overline">Recorder-Verlauf${soil ? " · Rohwerte" : ""}</span><h2>${e(metricLabel(metric,entityId))}</h2></div><div class="current-reading"><strong>${e(live.value)}</strong><span class="assessment ${status.key}">${index != null ? `Bodenindex ${index.toLocaleString("de-DE")}/100 ` : ""}${e(status.label)}</span>${isArchived(run) ? "" : `<button class="quiet" data-action="open-binding-editor" data-run-id="${e(run.id)}" type="button">Sensoren verwalten</button>`}</div></header>
          ${periods.length > 1 ? `<select data-period aria-label="Sensor und Zeitraum">${periods.map((b,i) => `<option value="${i}" ${binding === b ? "selected" : ""}>${b.owner_type === "tent" ? "Zelt" : "Pflanze"} · ${e(entityIdFor(b))} · ${formatDate(b.from, true)} – ${formatDate(b.until, true)}</option>`).join("")}</select>` : ""}
          ${this._renderChart(entityId, target)}
          ${binding ? `<a class="quiet history-link" href="/history?${e(params)}">HA-Verlauf · ${e(formatDate(binding.from,true))} – ${e(formatDate(binding.until,true))} ↗</a>` : ""}
          <div class="chart-context">
            ${target ? `<span><b>Zielbereich</b>${e(decimal(target.minimum))}–${e(decimal(target.maximum))} ${e(unit)}</span>` : ""}
            <span><b>Letztes Ereignis</b>${latest ? e(formatDate(latest.occurred_at,true)) : "–"}</span>
            <span><b>Minimum</b>${stats ? `${decimal(stats.minimum)} ${e(unit)}` : "–"}</span>
            <span><b>Durchschnitt</b>${stats ? `${decimal(stats.average)} ${e(unit)}` : "–"}</span>
            <span><b>Maximum</b>${stats ? `${decimal(stats.maximum)} ${e(unit)}` : "–"}</span>
          </div>
        </div>
      </section>`;
    },

    _renderChart(entityId, target) {
      if (this._historyLoading) return `<div class="chart-state">${icon("mdi:loading")}Recorder-Daten werden geladen</div>`;
      const path = chartPath(this._historyPoints);
      if (!entityId) return `<div class="chart-state"><span>Kein Sensor zugeordnet.</span><small>Ordne diesen Messwert später der Pflanze oder dem Zelt zu.</small></div>`;
      if (!path) return `<div class="chart-state"><span>Noch kein Recorder-Verlauf.</span><small>Für diese Zuordnung liegen noch keine zwei Messpunkte vor.</small></div>`;
      const points = this._historyPoints;
      const {minimum,maximum} = chartStats(points);
      const position = value => Math.max(0,Math.min(220,5+210*(maximum-value)/(maximum-minimum)));
      const band = target && maximum > minimum && maximum >= target.minimum && minimum <= target.maximum;
      const first = points[0].timestamp, last = points.at(-1).timestamp;
      const date = stamp => new Date(stamp).toLocaleString("de-DE", {day:"2-digit",month:"2-digit", hour:"2-digit",minute:"2-digit"});
      return `<div class="chart-wrap" role="img" aria-label="Recorder-Verlauf mit ${points.length} Messpunkten von ${date(first)} bis ${date(last)}">
        <div class="plot-axis">${maximum === minimum ? `<span>${decimal(minimum)}</span>` : [maximum,(maximum+minimum)/2,minimum].map(v=>`<span>${decimal(v)}</span>`).join("")}</div>
        <svg viewBox="0 0 720 220" preserveAspectRatio="none" aria-hidden="true">
          ${band ? `<rect class="target-zone" width="720" y="${position(target.maximum)}" height="${position(target.minimum)-position(target.maximum)}"/>` : ""}
          ${[5,110,215].map(y=>`<line x1="0" y1="${y}" x2="720" y2="${y}"/>`).join("")}
          <path d="${path}"></path></svg>
        <div class="plot-times"><span>${date(first)}</span><span>${date(last)}</span></div></div>`;
    },

    _renderFacts(run) {
      const duration = run?.duration || run?.plant?.duration || run?.plant?.strain?.duration || {};
      const light = run?.light_schedule || run?.tent?.light_schedule || this._activeTent()?.light_schedule;
      const container = typeof run?.plant?.container === "string" ? run.plant.container : run?.plant?.container?.label || run?.container;
      return `<section class="facts-strip"><header><span class="overline">Feste Daten</span><h2>Steckbrief</h2><div class="fact-actions"><button class="quiet" data-action="edit-plant">${icon("pen")} Pflanze bearbeiten</button><button class="quiet" data-action="reuse-run">${icon("sprig")} Als Vorlage verwenden</button></div></header><dl>
        <div><dt>Gepflanzt</dt><dd>${e(formatDate(runStart(run)))}</dd></div>
        <div><dt>Behälter</dt><dd>${e(container || "Nicht erfasst")}</dd></div>
        <div><dt>Substrat</dt><dd>${e(run?.plant?.substrate || run?.substrate || "Nicht erfasst")}</dd></div>
        <div><dt>Lichtzyklus</dt><dd>${e(typeof light === "string" ? light : light?.label || "Nicht erfasst")}</dd></div>
        <div><dt>Breeder-Angabe</dt><dd>${e(duration?.original_text || duration?.original_wording || harvestEstimate(run))}</dd></div>
      </dl></section>`;
    },

    _renderPhotos(run) {
      const photos = run.journal_entries.flatMap(entry => (entry.attachments || [])
        .filter(photo => photo.url).map(photo=>({entry,photo})))
        .sort((a,b) => Date.parse(b.photo.captured_at) - Date.parse(a.photo.captured_at));
      if (!photos.length) return "";
      return `<section class="photos"><h2>Fototagebuch</h2><div>${photos.map(({entry,photo}) =>
        `<button class="photo-page" type="button" data-action="show-event" data-entry-id="${e(entry.id)}" data-run-id="${e(run.id)}" data-day="${localDay(entry.occurred_at)}">
          <img ${imageSource(photo.url)} loading="lazy" alt="${e(photo.caption || "Journalfoto")}"><span>${e(formatDate(photo.captured_at))} · Tag ${daysSince(runStart(run), photo.captured_at)} ${icon("arrow")}</span></button>`
      ).join("")}</div></section>`;
    },

    _renderJournal() {
      const runs = this._state.runs;
      const all = journalRows(this._state);
      const filter = this._journalTypeFilter;
      const matching = all.filter(({entry, runs}) => {
        if (this._journalPlantFilter && !runs.some(run => run.id === this._journalPlantFilter)) return false;
        if (filter === "photos") return !!entry.attachments?.length;
        if (filter === "planned") return !!entry.details?.follow_up_at && !entry.details.follow_up_done_at;
        return !filter || (entry.entry_type || "free_text").toLowerCase() === filter;
      });
      const filtered = matching.filter(({entry}) => !this._journalDay || localDay(entry.occurred_at) === this._journalDay);
      const first = runs.find(r => !isArchived(r) && r.id === this._selectedRunId) || runs.find(r => !isArchived(r)) || runs[0];
      const buttons = [["","Alle","book"],["water","Gießen","drop"],["inspect","Prüfen","inspect"],["photos","Fotos","camera"],["planned","Offen","clock"]];
      const other = [...new Set(["free_text","stage_change","harvest",...all.map(row => row.entry.entry_type?.toLowerCase())])]
        .filter(type => type && !buttons.some(([value]) => value === type));
      const today = localDay();
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate()-1);
      let day = "";
      const dayName = key => key === today ? "Heute" : key === localDay(yesterday) ? "Gestern"
        : new Date(key + "T12:00").toLocaleDateString("de-DE",{weekday:"long"});
      const cast = this._journalPlantFilter ? runs.filter(r=>r.id===this._journalPlantFilter) : runs.filter(r=>!isArchived(r));
      return `<section class="journal-screen"><header class="book-cover panorama">
        <div><h1>Journal</h1>${this._journalDay ? `<button class="reset-day" data-action="day" data-run-id="${e(this._journalPlantFilter)}" aria-label="Alle Tage anzeigen">${formatDate(this._journalDay+"T12:00")} ${icon("close")}</button>` : `<span>${filtered.length === 1 ? "1 Eintrag" : filtered.length+" Einträge"}</span>`}</div>
        <div class="cast">${cast.slice(0,3).map(r=>plantAvatar(this,r)).join("")}</div>
        ${first ? `<button class="primary" data-action="open-journal-editor" data-run-id="${e(this._journalPlantFilter || first.id)}" type="button">${icon("plus")}Neuer Eintrag</button>` : ""}</header>
        ${first ? `<button type="button" class="quiet journal-week" data-action="week" data-run-id="${e(this._journalPlantFilter || first.id)}" data-day="${e(this._journalDay)}">${icon("book")} Wochenrückblick ${icon("arrow")}</button>` : ""}
        <div class="journal-filters">
          <select aria-label="Pflanze" data-journal-filter="plant"><option value="">Alle Pflanzen</option>${runs.map(run => `<option value="${e(run.id)}" ${this._journalPlantFilter === run.id ? "selected" : ""}>${e(plantName(run))}${isArchived(run) ? " (Archiv)" : ""}</option>`).join("")}</select>
          <div class="type-tabs">${buttons.map(([key,label,glyph]) => `<button type="button" aria-pressed="${filter === key}" data-action="journal-type" data-entry-type="${key}">${icon(glyph)}${label}</button>`).join("")}
          <select aria-label="Weitere Arten" data-journal-filter="type"><option value="">Weitere</option>${other.map(value => `<option value="${e(value)}" ${filter === value ? "selected" : ""}>${e(this._entryTypeLabel(value))}</option>`).join("")}</select></div>
        </div>
        ${activityWeek(matching.map(row => row.entry),this._journalPlantFilter,this._journalDay)}

        <div class="journal-history">${filtered.map(({entry,runs}) => {
          const key = localDay(entry.occurred_at);
          const title = day !== key ? `<h2>${e(dayName(key))} <small>${e(formatDate(entry.occurred_at))}</small></h2>` : "";
          day = key;
          return title + this._renderJournalEntry(entry, runs[0], false, runs.map(plantName).join(", "));
        }).join("") || `<section class="empty-journal">${icon("book")}<h2>${!all.length ? "Noch kein Eintrag" : this._journalDay ? `Keine Einträge am ${formatDate(this._journalDay+"T12:00")}` : "Keine Einträge in dieser Auswahl"}</h2>${all.length ? `<button class="quiet" data-action="all-entries">Alle anzeigen</button>` : !first ? `<button class="primary" data-action="open-create">Erste Pflanze anlegen</button>` : `<p>Speichere eine Notiz oder ein Foto über „Neuer Eintrag“.</p>`}</section>`}</div>
      </section>`;
    },

    _renderJournalEntry(entry, run, compact = false, names = "") {
      const context = entry?.sensor_snapshot || entry?.sensor_context || entry?.context || {};
      const contextRows = Object.entries(context).filter(([key, value]) => key !== "captured_at" && value !== null && typeof value !== "object");
      const target = names || (run ? plantName(run) : this._activeTent()?.name || "Growzelt");
      const attachments = Array.isArray(entry?.attachments) ? entry.attachments : [];
      const coverId = run?.plant?.cover_attachment_id || run?.base_config?.cover_attachment_id || "";
      const media = attachments.length ? `<div class="journal-attachments" aria-label="Fotos im Journaleintrag">${attachments.map((attachment) => {
        const src = attachment?.url;
        if (!src) return "";
        const isCover = attachment.id && attachment.id === coverId;
        return `<figure class="journal-attachment"><img ${imageSource(src)} alt="${e(attachment.caption || attachment.file_name || "Journalfoto")}" loading="lazy" /><figcaption><span>${e(attachment.caption || attachment.file_name || "Foto")}</span><small class="attachment-meta">${e(formatDate(attachment.captured_at))} · ${e(attachment.source === "upload" ? "Upload" : attachment.source || "Quelle unbekannt")}</small>${isCover ? `<small class="cover-badge">Pflanzenbild</small>` : ""}${run && attachment.id ? (isCover ? `<button class="quiet" data-action="clear-plant-cover" data-run-id="${e(run.id)}" type="button">Pflanzenbild entfernen</button>` : `<button class="quiet" data-action="set-plant-cover" data-run-id="${e(run.id)}" data-attachment-id="${e(attachment.id)}" type="button">Als Pflanzenbild verwenden</button>`) : ""}</figcaption></figure>`;
      }).join("")}</div>` : "";
      const [glyph,label] = journalKind(entry);
      const note = (entry.text || entry.description || "").trim();
      const content = note.toLowerCase() !== label.toLowerCase() ? note : "";
      const amount = recordedAmount(entry);
      const time = entry.occurred_at || entry.created_at;
      const expanded = compact || this._openEntry === entry.id;
      const thumb = attachments.find(a => a.url);
      const planned = entry.details?.follow_up_at && !entry.details.follow_up_done_at;
      const actions = compact ? "" : `<div class="entry-actions">
        ${run ? `<button type="button" class="quiet" data-action="edit-journal-entry" data-run-id="${e(run.id)}" data-entry-id="${e(entry.id)}">${icon("pen")} Bearbeiten</button>` : ""}
        <button class="icon-button danger" data-action="request-delete-journal-entry" data-run-id="${e(run?.id || "")}" data-entry-id="${e(entry.id)}" type="button" aria-label="Eintrag löschen">${icon("trash")}</button>
      </div>`;
      const summary = `<time>${compact ? e(formatDate(time,true)) : e(new Date(time).toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"}))}</time>
        <span class="event-icon kind-${glyph}">${icon(glyph)}</span>
        <span class="event-who">${run ? plantAvatar(this,run,time) : icon("home")}<b>${e(target)}</b></span>
        <span class="event-what"><b>${e(label)}${amount ? " · " + e(amount) : ""}</b>${content && !expanded ? `<span>${e(content)}</span>` : ""}</span>
        <span class="event-extra">${planned ? icon("clock") : ""}${thumb && !expanded ? `<img loading="lazy" ${imageSource(thumb.url)} alt="Foto">` : ""}${compact ? "" : icon("arrow")}</span>`;
      return `<article data-part-key="entry-${e(entry.id)}" class="journal-entry ${compact ? "compact" : ""}">
        ${compact ? `<div class="event-line">${summary}</div>` : `<button class="event-line" type="button" aria-expanded="${expanded}" data-action="toggle-event" data-entry-id="${e(entry.id)}">${summary}</button>`}
        ${expanded ? `<div class="entry-copy">
          ${content ? `<p>${e(content)}</p>` : ""}
          ${media}${followUp(entry)}
          ${contextRows.length ? `<details><summary>${contextRows.length} Sensorwerte ${context.captured_at ? `· ${e(formatDate(context.captured_at,true))}` : ""}</summary><dl>${contextRows.map(([key, value]) => `<div><dt>${e(this._hass?.states?.[key]?.attributes?.friendly_name || key)}</dt><dd>${e(value)}</dd></div>`).join("")}</dl></details>` : ""}
          ${actions}
        </div>` : ""}
      </article>`;
    },

    _renderArchive() {
      const runs = this._state.runs.filter(isArchived).sort((a, b) => Date.parse(runEnd(b) || 0) - Date.parse(runEnd(a) || 0));
      return `<section class="archive-screen">
        ${runs.length ? this._renderGarden(runs) : `<header class="book-cover panorama"><div><h1>Archiv</h1><span>${runs.length === 1 ? "1 Lauf" : runs.length+" Läufe"}</span></div>
          <div class="cast">${buddy(0,"seed")}</div></header>`}
        ${runs.length ? `<div class="archive-list">${runs.map((run,i) => {
          const result = run.harvest_details;
          const entries = run.journal_entries || [];
          const photos = entries.reduce((n,entry)=>n+(entry.attachments?.length || 0),0);
          return `<article data-card="${e(run.id)}">
            <button class="keepsake" data-action="open-run" data-run-id="${e(run.id)}" type="button">
              ${imageMarkup(this, run, "archive-photo panorama")}
              <span class="archive-label"><small>${e(formatDate(runStart(run)))} – ${e(formatDate(runEnd(run)))}</small>
                <strong>${e(plantName(run))}</strong>${cultivarName(run) !== plantName(run) ? `<span>${e(cultivarName(run))}</span>` : ""}
                <span class="totals">
                  <span>${icon("clock")} ${daysSince(runStart(run),runEnd(run))} Tage</span>
                  <span>${icon("book")} ${entries.length} ${entries.length===1?"Eintrag":"Einträge"}</span>
                  ${photos ? `<span>${icon("camera")} ${photos}</span>` : ""}
                  ${result?.dry_yield_g != null ? `<b>${e(decimal(result.dry_yield_g))} g trocken</b>` : ""}
                </span></span>${icon("arrow")}
            </button>
            ${this._renderMemento(run,runs.length-i)}
            <footer>${result?.summary ? `<p>${e(result.summary)}</p>` : ""}
              <button type="button" class="quiet" data-action="reuse-run" data-run-id="${e(run.id)}">${icon("sprig")} Als Vorlage verwenden</button>
            </footer></article>`;
        }).join("")}</div>` : `<section class="empty-journal">${icon("archive")}<h2>Das Archiv ist noch leer</h2><p>Schließe einen Lauf in der Pflanzenansicht ab. Fotos, Ergebnis und Journal bleiben dann hier.</p><button class="quiet" data-action="navigate" data-screen="overview">Zum Zelt ${icon("arrow")}</button></section>`}</section>`;
    },

    _entryTypeLabel(value) {
      const normalized = String(value || "").toLowerCase();
      return normalized === "water" ? "Gießen" : normalized === "stage_change" ? "Phase geändert" : normalized === "inspect" ? "Prüfung" : normalized === "harvest" ? "Ernte" : normalized === "planting" ? "Einpflanzen" : normalized === "lighting" ? "Licht" : normalized === "free_text" ? "Freitext" : value || "Freitext";
    },
  };
}
