import { memoryActions } from "./plantrun-panel-memories.js?v=0.10.0";
import { morph } from "./plantrun-vendor.js?v=0.10.0";
import { setupActions, weeklyBlocked } from "./plantrun-panel-setup.js?v=0.10.0";
import { panelActions, preference, remember, themeFor } from "./plantrun-panel-actions.js?v=0.10.0";
import { looks } from "./plantrun-panel-daily.js?v=0.10.0";
import { PlantRunApi } from "./plantrun-panel-api.js?v=0.10.0";
import { createPanelDialogMethods } from "./plantrun-panel-dialogs.js?v=0.10.0";
import {
  bindingPeriods, dailyRound, escapeHtml, localDay, stageLabel, METRICS, sensorProblem, milestones,
  bindingsFor,
  dateTimeLocal,
  entityIdFor,
  isArchived,
  normalizeState,
  runName,
  toIso,
} from "./plantrun-panel-domain.js?v=0.10.0";
import { panelStyles } from "./plantrun-panel-styles.js?v=0.10.0";
import { createPanelViewMethods } from "./plantrun-panel-views.js?v=0.10.0";

(() => {
  const TAG = "plantrun-dashboard-panel";
  const THEME_KEY = "theme.v3";
  const MODULE_CACHE_KEY = new URL(import.meta.url).searchParams.get("v") || "";
  customElements.get("ha-panel-lovelace");
  if (customElements.get(TAG)) return;

  class PlantRunDashboardPanel extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      const styles = document.createElement("style");
      styles.textContent = panelStyles;
      this.shadowRoot.append(styles);
      this._hass = null;
      this._api = new PlantRunApi();
      this._photoCache = new Map();
      this._photoObserver = new IntersectionObserver(items => {
        for (const {target, isIntersecting} of items) {
          if (!isIntersecting) continue;
          this._photoObserver.unobserve(target);
          this._showPhoto(target);
        }
      });
      this._state = normalizeState({});
      this._loading = true;
      this._busy = false;
      this._loaded = false;
      this._error = "";
      this._toast = "";
      this._sound = preference("sound") === "true";
      this._look = looks.find(([key]) => key === preference("look"))?.[0] || "pixel";
      this._journalDay = "";
      this._roundDay = "";
      this._openEntry = "";
      this._theme = themeFor(this._look);
      this._screen = "overview";
      this._selectedRunId = "";
      this._selectedMetric = "soil_moisture";
      this._historyPoints = [];
      this._historyLoading = false;
      this._historyNonce = 0;
      this._createOpen = false;
      this._createStep = 1;
      this._createDraft = this._blankCreateDraft();
      this._dialogError = "";
      this._cultivarResults = [];
      this._cultivarPreview = null;
      this._cultivarSearching = false;
      this._searchNonce = 0;
      this._searchTimer = 0;
      this._journalEditorOpen = false;
      this._journalDraft = this._blankJournalDraft();
      this._journalFileBusy = false;
      this._versionPeek = false;
      this._journalPlantFilter = "";
      this._journalTypeFilter = "";
      this._stageDraft = null;
      this._bindingEditorOpen = false;
      this._bindingDraft = this._blankBindingDraft();
      this._archiveRunId = "";
      this._deleteRunId = "";
      this._deleteConfirmation = "";
      this._deleteJournalDraft = null;
      this._boundResume = () => {
        if (!document.hidden && this._loaded && !this._loading) this._syncJournal();
      };
      this._boundLink = () => {
        if (this._loaded && !this._loading && /[?&](week|photo|round)=/.test(location.search)) this._syncJournal();
      };
      this._boundClick = (event) => this._handleClick(event);
      this._boundInput = (event) => this._handleInput(event);
      this._boundChange = (event) => this._handleChange(event);
      this._boundKeydown = (event) => this._handleKeydown(event);
      this._boundContextMenu = (event) => this._handleContextMenu(event);
      this._boundPointerOut = (event) => this._handlePointerOut(event);
    }

    set hass(value) {
      const previous = this._hass;
      this._hass = value;
      this._api.setHass(value);
      if (this.isConnected && previous?.connection !== value?.connection) this._listenJournal();
      if (!this._loaded) {
        this._loaded = true;
        this._loadState();
      } else if (this.isConnected && (!this.shadowRoot.querySelector('[role="dialog"]') || (this._setupOpen && ["meters","probes"].includes(this._setupTab)))) {
        const bindings = [...this._state.tents, ...this._state.runs].flatMap(owner => owner.bindings);
        if (bindings.some(b => previous?.states?.[entityIdFor(b)] !== value?.states?.[entityIdFor(b)])) this.render();
      }
    }

    _listenJournal() {
      this._stopJournal?.();
      this._stopJournal = null;
      const connection = this._hass?.connection;
      if (!connection?.subscribeEvents) return;
      const subscription = this._journalSubscription = {};
      connection.subscribeEvents(()=>this._syncJournal(),"plantrun_journal_updated").then(stop=>{
        if (!this.isConnected || subscription !== this._journalSubscription) stop();
        else this._stopJournal=stop;
      }).catch(()=>{ /* Refresh on resume if HA does not grant event access. */ });
    }

    async _syncJournal() {
      if (!this.isConnected || this._busy || this._loading) return;
      if (this.shadowRoot.querySelector('[role="dialog"]')) {
        this._deferredSync = true;
        return;
      }
      const request = this._syncRequest = {};
      try {
        const response = await this._api.getState();
        if (!this.isConnected || this._busy || request!==this._syncRequest) return;
        this._applyState(response);
        if (!this.shadowRoot.querySelector('[role="dialog"]')) this._consumeLink();
        this.render();
      } catch { /* Keep the last known state when reconnecting. */ }
    }

    connectedCallback() {
      this._listenJournal();
      document.addEventListener("visibilitychange",this._boundResume);
      window.addEventListener("location-changed",this._boundLink);
      window.addEventListener("popstate",this._boundLink);
      this._minute = window.setInterval(() => {
        if (this.isConnected && !this.shadowRoot.querySelector('[role="dialog"]') && this._screen === "overview") this.render();
      }, 60000);
      this.shadowRoot.addEventListener("click", this._boundClick);
      this.shadowRoot.addEventListener("input", this._boundInput);
      this.shadowRoot.addEventListener("change", this._boundChange);
      this.shadowRoot.addEventListener("keydown", this._boundKeydown);
      this.shadowRoot.addEventListener("contextmenu", this._boundContextMenu);
      this.shadowRoot.addEventListener("pointerout", this._boundPointerOut);
      this.render();
    }

    disconnectedCallback() {
      this._stopJournal?.();
      this._stopJournal = this._journalSubscription = this._syncRequest = this._weekRequest = null;
      document.removeEventListener("visibilitychange",this._boundResume);
      window.removeEventListener("location-changed",this._boundLink);
      window.removeEventListener("popstate",this._boundLink);
      this._photoObserver.disconnect();
      this._checkRequest = null;
      this._photoCache.clear();
      window.clearInterval(this._minute);
      window.clearTimeout(this._toastTimer);
      this._toast = "";
      this._undo = null;
      this._audio?.close().catch(() => {});
      this._audio = null;
      this.shadowRoot.removeEventListener("click", this._boundClick);
      this.shadowRoot.removeEventListener("input", this._boundInput);
      this.shadowRoot.removeEventListener("change", this._boundChange);
      this.shadowRoot.removeEventListener("keydown", this._boundKeydown);
      this.shadowRoot.removeEventListener("contextmenu", this._boundContextMenu);
      this.shadowRoot.removeEventListener("pointerout", this._boundPointerOut);
      window.clearTimeout(this._searchTimer);
    }

    _blankCreateDraft() {
      return {
        plant_name: "",
        companion: this._state.plants.length % 4,
        nickname: "",
        strain: "",
        breeder: "",
        container: "",
        substrate: "",
        light_schedule: "",
        planted_at: dateTimeLocal(),
        initial_stage: "Germination",
        stage_plan: ["Germination", "Seedling", "Vegetative", "Flowering", "Harvested"],
        selected_cultivar: null,
        duration: { min_days: "", max_days: "", meaning: "", start_event: "", source: "", original_text: "" },
        bindings: [],
      };
    }

    _blankJournalDraft(runId = "") {
      return { entry_id: "", run_id: runId, entry_type: "free_text", text: "", occurred_at: dateTimeLocal(), follow_up: "", details: {}, sensor_snapshot: {}, attachments: [] };
    }

    _blankBindingDraft(runId = "") {
      return { run_id: runId, owner_type: "plant", metric_type: "soil_moisture", entity_id: "" };
    }

    _activeTent() {
      return this._state.tents.find((tent) => String(tent.id) === String(this._state.active_tent_id)) || this._state.tents[0] || null;
    }

    _selectedRun() {
      return this._state.runs.find((run) => String(run.id) === String(this._selectedRunId)) || null;
    }

    _brandFromEvent(event) {
      return event.composedPath?.().find((node) => node?.classList?.contains("rail-brand")) || null;
    }

    _versionInfo() {
      const [moduleVersion, ...buildParts] = MODULE_CACHE_KEY.split("-");
      return {
        version: String(this._state?.version || moduleVersion || "dev"),
        build: buildParts.join("-"),
      };
    }

    _versionLabel() {
      return `v${this._versionInfo().version}`;
    }

    _versionBuildLabel() {
      const build = this._versionInfo().build;
      return build ? `Build ${build.slice(0, 8)}` : "Entwicklungsstand";
    }

    _setVersionPeek(brand, enabled) {
      this._versionPeek = enabled;
      if (enabled) {
        brand.classList.add("version-peek");
      } else {
        brand.classList.remove("version-peek");
      }
      brand.setAttribute("aria-label", `PlantRun ${enabled ? this._versionLabel() : "Startseite"}`);
      brand.querySelector(".brand-front")?.setAttribute("aria-hidden", String(enabled));
      brand.querySelector(".brand-back")?.setAttribute("aria-hidden", String(!enabled));
    }

    _handleContextMenu(event) {
      const brand = this._brandFromEvent(event);
      if (!brand) return;
      event.preventDefault();
      this._setVersionPeek(brand, !this._versionPeek);
    }

    _handlePointerOut(event) {
      if (!this._versionPeek) return;
      const brand = this._brandFromEvent(event);
      if (!brand) return;
      const relatedTarget = event.relatedTarget;
      if (relatedTarget && brand.contains?.(relatedTarget)) return;
      this._setVersionPeek(brand, false);
    }

    _runName(run) {
      return runName(run);
    }

    async _loadState() {
      if (!this._hass) return;
      this._loading = true;
      this._error = "";
      this.render();
      try {
        this._applyState(await this._api.getState());
        this._loading=false;
        this._consumeLink();
      } catch (error) {
        this._error = error?.message || "Home Assistant hat keinen PlantRun-Zustand geliefert.";
      } finally {
        this._loading = false;
        this.render();
      }
    }

    _consumeLink() {
      const url = new URL(window.location.href);
      const query = url.searchParams;
      const week = query.get("week"), photo = query.get("photo")==="1";
      if (!week && !photo && query.get("round")!=="1") return;
      for (const key of ["week","photo","round"]) query.delete(key);
      window.history.replaceState(window.history.state,"",url);
      this._screen="overview";
      const active = this._state.runs.filter(run=>!isArchived(run));
      if (week) return this._openWeek(active[0]?.id,week);
      if (!active.length) return;
      if (!photo) return this._handleDailyAction({action:"start-round"});
      this._roundDay = "";
      const run = dailyRound(active).pending[0] || active[0];
      this._selectedRunId = run.id;
      this._openJournalEditor(run.id,null,"photo");
    }

    _applyState(response) {
      this._syncRequest = null;
      this._state = normalizeState(response);
      if (!this._state.runs.some((run) => run.id === this._selectedRunId)) {
        this._selectedRunId = this._state.runs.find((run) => !isArchived(run))?.id || this._state.runs[0]?.id || "";
      }
    }

    async _command(command, payload, successMessage = "Gespeichert") {
      if (this._busy) return null;
      this._syncRequest = null;
      this._prepareSound();
      clearTimeout(this._toastTimer);
      this._undo = null;
      this._reaction = null;
      this._toast = "";
      this._busy = true;
      this._dialogError = "";
      this.render();
      try {
        const runId = payload.run_id || payload.run_ids?.[0];
        const before = this._state.runs.find(r => r.id === runId);
        const response = await this._api.command(command, payload);
        this._applyState(response);
        const after = this._state.runs.find(r => r.id === runId);
        const previousGoals = before && milestones(before).goals;
        const earned = previousGoals && after ? milestones(after).goals.find((goal,i) =>
          goal.earned && !previousGoals[i].earned) : null;
        if (after && ["create_journal_entry","quick_journal_entry","change_stage"].includes(command)) {
          this._reaction = {id:runId, badge:earned, key:performance.now()};
        }
        this._toast = earned ? `${successMessage} · Abzeichen „${earned.title}“` : successMessage;
        try { this._chime(); } catch { /* Saving already succeeded. */ }
        return response;
      } catch (error) {
        const message = error?.message || "PlantRun konnte die Änderung nicht speichern.";
        this._dialogError = message;
        this._toast = message;
        return null;
      } finally {
        this._busy = false;
        this._toastTimer = window.setTimeout(() => {
          this._toast = "";
          this._undo = null;
          this._reaction = null;
          this.shadowRoot.querySelector(".toast")?.remove();
        }, command === "quick_journal_entry" ? 8500 : 3600);
        this.render();
      }
    }

    _entityDisplay(entityId) {
      if (!entityId) return { value: "–", raw: NaN, status: "Nicht zugeordnet" };
      const state = this._hass?.states?.[entityId];
      if (!state || ["unknown", "unavailable"].includes(state.state)) return { value: "Nicht verfügbar", raw: NaN, status: "Sensor nicht verfügbar" };
      const unit = state.attributes?.unit_of_measurement || "";
      const number = Number(state.state);
      const display = Number.isFinite(number) ? number.toLocaleString("de-DE", {maximumFractionDigits: 3}) : state.state;
      return { value: `${display}${unit ? ` ${unit}` : ""}`, raw: state.state, status: "Aktuell" };
    }

    _sensorOptions(metric, selected = "") {
      const preferred = [], other = [];
      for (const [id,state] of Object.entries(this._hass?.states || {})) {
        if (id !== selected && sensorProblem(metric,id,state)) continue;
        const attrs = state.attributes || {};
        const label = attrs.friendly_name || id;
        const live = this._entityDisplay(id).value;
        const raw = metric === "soil_moisture" && attrs.device_class !== "moisture" &&
          !/moisture|boden|soil|substrat|feucht|vwc|tensio|probe/i.test(id+" "+label);
        (raw ? other : preferred).push(`<option value="${this._escape(id)}" ${id === selected ? "selected" : ""}>${this._escape(label)} · ${this._escape(live)}</option>`);
      }
      return preferred.sort().join("") + (other.length
        ? `<optgroup label="Weitere Rohsignale · Zuordnung prüfen">${other.sort().join("")}</optgroup>` : "");
    }

    _escape(value) {
      return escapeHtml(value);
    }

    async _loadMetricHistory() {
      const run = this._selectedRun();
      if (!run) return;
      const periods = bindingPeriods(run, this._activeTent(), this._selectedMetric);
      const binding = periods[this._period || 0];
      const entityId = entityIdFor(binding);
      const nonce = ++this._historyNonce;
      this._historyPoints = [];
      if (!entityId) {
        this._historyLoading = false;
        this.render();
        return;
      }
      this._historyLoading = true;
      this.render();
      try {
        const points = await this._api.getRecorderHistory(entityId, binding.from, binding.until);
        if (nonce !== this._historyNonce) return;
        this._historyPoints = points;
      } catch (error) {
        if (nonce !== this._historyNonce) return;
        this._historyPoints = [];
        this._toast = error?.message || "Recorder-Verlauf konnte nicht geladen werden.";
      } finally {
        if (nonce === this._historyNonce) {
          this._historyLoading = false;
          this.render();
        }
      }
    }

    _openCreate(draft = this._blankCreateDraft()) {
      this._roundDay = "";
      this._createOpen = true;
      this._createStep = 1;
      this._createDraft = draft;
      this._cultivarResults = [];
      this._cultivarPreview = null;
      this._dialogError = "";
      this.render();
      window.requestAnimationFrame(() => this.shadowRoot.querySelector('[data-create-field="plant_name"]')?.focus({preventScroll:true}));
    }

    _openJournalEditor(runId, entry = null, mode = "") {
      const fallbackRunId = runId || this._selectedRunId || this._state.runs.find((run) => !isArchived(run))?.id || this._state.runs[0]?.id || "";
      this._toast = "";
      this._undo = null;
      this._dialogError = "";
      this._journalDraft = entry ? {
        follow_up: entry.details?.follow_up_at ? dateTimeLocal(entry.details.follow_up_at) : "",
        linkedIds: entry.run_ids || [],
        originalTime: entry.occurred_at,
        entry_id: entry.id,
        run_id: fallbackRunId,
        entry_type: entry.entry_type?.toLowerCase() || "free_text",
        text: entry.text || "",
        occurred_at: dateTimeLocal(entry.occurred_at || entry.created_at),
        details: entry.details || {},
        amount_ml: entry.details?.amount_ml ?? "",
        sensor_snapshot: entry.sensor_snapshot || {},
        attachments: Array.isArray(entry.attachments) ? entry.attachments.map((attachment) => ({ ...attachment })) : [],
      } : this._blankJournalDraft(fallbackRunId);
      if (!entry && this._screen === "journal" && this._journalDay && this._journalDay !== localDay()) {
        this._journalDraft.occurred_at = this._journalDay + dateTimeLocal().slice(10);
      }
      if (!entry && this._screen === "journal" && ["inspect","water"].includes(this._journalTypeFilter)) {
        this._journalDraft.entry_type = this._journalTypeFilter;
      }
      let focus = '[data-journal-field="text"]';
      if (mode === "photo") {
        this._journalDraft.photoFirst = true;
        focus = "[data-journal-files]";
      } else if (mode === "backfill") {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate()-1);
        this._journalDraft.occurred_at = dateTimeLocal(yesterday);
        this._journalDraft.backfill = true;
        focus = "[data-journal-occurred-at]";
      }
      this._journalEditorOpen = true;
      this.render();
      this.shadowRoot.querySelector(focus)?.focus({preventScroll:true});
    }

    _openBindingEditor(runId = this._selectedRunId) {
      this._bindingDraft = this._blankBindingDraft(runId);
      const run = this._state.runs.find(r => r.id === runId);
      const metric = this._selectedMetric || "soil_moisture";
      const current = bindingPeriods(run,this._activeTent(),metric).find(b=>!b.ended_at);
      this._bindingDraft.metric_type = metric;
      this._bindingDraft.owner_type = current?.owner_type || (run ? "plant" : "tent");
      this._bindingEditorOpen = true;
      this._dialogError = "";
      this.render();
    }

    _closeDialogs() {
      if (this._busy || this._journalFileBusy) return;
      this._setupOpen = false;
      this._doorRequest = null;
      this._checkRequest = null;
      this._recent = null;
      this._albumOpen = false;
      this._looksOpen = false;
      this._plan = null;
      this._plantDraft = null;
      this._searchNonce++;
      this._cultivarSearching = false;
      clearTimeout(this._searchTimer);
      this._createOpen = false;
      this._journalEditorOpen = false;
      this._stageDraft = null;
      this._bindingEditorOpen = false;
      this._archiveRunId = "";
      this._deleteRunId = "";
      this._deleteConfirmation = "";
      this._deleteJournalDraft = null;
      this._dialogError = "";
      this.render();
      if (this._deferredSync) {
        this._deferredSync = false;
        this._syncJournal();
      }
    }

    _handleClick(event) {
      const action = event.target.closest("[data-action]");
      if (!action || !this.shadowRoot.contains(action)) return;
      event.preventDefault();
      if (this._busy) return;
      const name = action.dataset.action;
      if (name === "souvenir") {
        const card = this.shadowRoot.querySelector(`[data-card="${CSS.escape(action.dataset.runId)}"] .keepsake`);
        card?.focus({preventScroll:true});
        card?.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
      } else if (name === "week") {
        this._openWeek(action.dataset.runId,action.dataset.day);
      } else if (name === "week-back") {
        this._weekRequest = null;
        this._screen = this._weekFrom || "overview";
        if (this._screen==="run") {
          this._period=0;
          this._loadMetricHistory();
        } else this.render();
      } else if (name === "continue-today") {
        this._continueToday();
      } else if (name === "catch-up") {
        this._catchUp();
      } else if (name === "open-setup" || name === "open-reminders") {
        this._openSetup();
        if (name === "open-reminders") this._setupPage("door");
      } else if (name === "show-zone") {
        this._zoneId = action.dataset.runId;
        this._setupNotice = "";
        this._probeId = "";
        this._setupPage("meters");
      } else if (name === "probe-action") {
        this._probeAction(action.dataset);
      } else if (name === "setup-tab") {
        this._setupPage(action.dataset.tab);
      } else if (name === "reset-limit") {
        this._resetLimit(action.dataset.bindingId);
      } else if (name === "save-limits") {
        this._saveLimits();
      } else if (name === "save-rule") {
        this._saveRule();
      } else if (name === "manage-sources") {
        this._setupOpen = false;
        this._doorRequest = null;
        this._checkRequest = null;
        this._recent = null;
        this._bindingDraft = this._blankBindingDraft(action.dataset.runId);
        this._bindingDraft.owner_type = action.dataset.entryType;
        if (action.dataset.entryType === "tent") this._bindingDraft.metric_type = "temperature";
        this._bindingEditorOpen = true;
        this._dialogError = "";
        this.render();
      } else if (name === "navigate") {
        this._screen = action.dataset.screen || "overview";
        this._roundDay = "";
        this._openEntry = "";
        if (this._screen === "journal") {
          this._journalDay = this._journalTypeFilter = this._journalPlantFilter = "";
        }
        this.render();
      } else if (name === "open-run") {
        this._albumOpen = false;
        this._roundDay = "";
        this._selectedRunId = action.dataset.runId;
        this._screen = "run";
        this._period = 0;
        this._selectedMetric = METRICS.find(metric => bindingPeriods(this._selectedRun(), this._activeTent(), metric.key).length)?.key || "soil_moisture";
        this.render();
        this._loadMetricHistory();
      } else if (name === "reload") {
        this._loadState();
      } else if (name === "toggle-theme") {
        this._theme = this._theme === "dark" ? "light" : "dark";
        remember(THEME_KEY + "." + this._look, this._theme);
        this.render();
      } else if (name === "open-create") {
        this._openCreate();
      } else if (name === "close-dialog" || name === "close-journal-editor") {
        this._closeDialogs();
      } else if (name === "create-buddy") {
        this._createDraft.companion = Number(action.dataset.index);
        this.render();
      } else if (name === "choose-start") {
        if (!this._createDraft.stage_plan.includes(action.dataset.stage)) return;
        this._createDraft.initial_stage = action.dataset.stage;
        this.render();
      } else if (name === "edit-step") {
        this._createStep = Number(action.dataset.step);
        this._dialogError = "";
        this.render();
      } else if (name === "create-next") {
        this._advanceCreate();
      } else if (name === "create-back") {
        this._createStep = Math.max(1, this._createStep - 1);
        this._dialogError = "";
        this.render();
      } else if (name === "submit-create") {
        this._submitCreate();
      } else if (name === "preview-cultivar") {
        this._previewCultivar(Number(action.dataset.index));
      } else if (name === "apply-cultivar") {
        this._applyCultivarPreview();
      } else if (name === "manual-cultivar") {
        this._createDraft.selected_cultivar = null;
        this._cultivarPreview = null;
        this._cultivarResults = [];
        this.render();
      } else if (name === "add-create-binding") {
        this._createDraft.bindings.push({ metric_type: "soil_moisture", entity_id: "", owner_type: "plant" });
        this.render();
      } else if (name === "remove-create-binding") {
        this._createDraft.bindings.splice(Number(action.dataset.index), 1);
        this.render();
      } else if (name === "open-journal-editor") {
        this._openJournalEditor(action.dataset.runId);
      } else if (name === "set-journal-type") {
        this._journalDraft.entry_type = action.dataset.entryType;
        this.render();
      } else if (name === "remove-journal-attachment") {
        const index = Number(action.dataset.index);
        if (Number.isInteger(index) && index >= 0) {
          this._journalDraft.attachments.splice(index, 1);
          this.render();
        }
      } else if (name === "set-plant-cover") {
        this._setPlantCover(action.dataset.runId, action.dataset.attachmentId);
      } else if (name === "clear-plant-cover") {
        this._setPlantCover(action.dataset.runId, null);
      } else if (name === "save-journal-entry") {
        this._saveJournalEntry();
      } else if (name === "edit-journal-entry") {
        const run = this._state.runs.find((item) => item.id === action.dataset.runId);
        const entry = run?.journal_entries?.find((item) => item.id === action.dataset.entryId);
        if (entry) this._openJournalEditor(run.id, entry);
      } else if (name === "request-delete-journal-entry") {
        this._deleteJournalDraft = { run_id: action.dataset.runId, entry_id: action.dataset.entryId };
        this.render();
      } else if (name === "confirm-delete-journal-entry") {
        this._deleteJournalEntry();
      } else if (name === "select-metric") {
        this._period = 0;
        this._selectedMetric = action.dataset.metric;
        this._loadMetricHistory();
      } else if (name === "select-stage") {
        this._albumOpen = false;
        this._dialogError = "";
        this._stageDraft = { run_id: this._selectedRunId, stage: action.dataset.stage, occurred_at: dateTimeLocal(this._selectedRun().ended_at || new Date()) };
        this.render();
      } else if (name === "confirm-stage-change") {
        this._changeStage();
      } else if (name === "open-binding-editor") {
        this._openBindingEditor(action.dataset.runId);
      } else if (name === "save-binding") {
        this._saveBinding();
      } else if (name === "clear-binding") {
        this._clearBinding(action);
      } else if (name === "request-archive") {
        this._openOutcome(action.dataset.runId);
      } else if (name === "confirm-archive") {
        this._saveOutcome();
      } else if (name === "request-delete-run") {
        this._deleteRunId = action.dataset.runId;
        this._deleteConfirmation = "";
        this.render();
      } else if (name === "confirm-delete-run") {
        this._deleteRun();
      } else this._handleDailyAction(action.dataset);
    }

    _handleInput(event) {
      const target = event.target;
      if (target.dataset.bound) {
        const draft = this._limits[target.dataset.bindingId];
        draft[target.dataset.bound] = target.value;
        draft.dirty = true;
        draft.reset = false;
      } else if (target.dataset.rule && this._doorDraft) {
        this._doorDraft[target.dataset.rule] = target.type === "checkbox" ? target.checked :
          target.type === "number" ? (target.value === "" ? null : Number(target.value)) : target.value;
        const warning = this.shadowRoot.querySelector("[data-quiet-warning]");
        if (warning) warning.hidden = !weeklyBlocked(this._doorDraft);
      } else if (target.dataset.plantField) {
        this._plantDraft[target.dataset.plantField] = target.value;
      } else if (target.dataset.outcome) {
        this._outcome[target.dataset.outcome] = target.value;
      } else if (target.hasAttribute("data-new-stage")) {
        this._newStage = target.value;
      } else if (target.dataset.createField) {
        this._createDraft[target.dataset.createField] = target.value;

        if (["strain", "breeder"].includes(target.dataset.createField)) {
          if (this._createDraft.selected_cultivar || this._createDraft.copiedDuration) {
            this._createDraft.duration = this._blankCreateDraft().duration;
          }
          this._createDraft.selected_cultivar = null;
          this._cultivarPreview = null;
          this._scheduleCultivarSearch();
        }
      } else if (target.dataset.createDuration) {
        this._createDraft.duration[target.dataset.createDuration] = target.value;
      } else if (target.dataset.journalField) {
        this._journalDraft[target.dataset.journalField] = target.value;
      } else if (target.dataset.journalAttachmentCaption !== undefined) {
        const index = Number(target.dataset.journalAttachmentCaption);
        if (this._journalDraft.attachments[index]) this._journalDraft.attachments[index].caption = target.value;
      } else if (target.matches("[data-stage-occurred-at]")) {
        this._stageDraft.occurred_at = target.value;
      } else if (target.matches("[data-delete-confirmation]")) {
        this._deleteConfirmation = target.value;
        const run = this._state.runs.find((item) => item.id === this._deleteRunId);
        const confirmation = this._deleteConfirmation;
        const button = this.shadowRoot.querySelector('[data-action="confirm-delete-run"]');
        if (button) button.disabled = confirmation !== this._runName(run);
      }
    }

    _handleChange(event) {
      const target = event.target;
      if (target.hasAttribute("data-week-run")) {
        this._openWeek(target.value,localDay(this._weekAnchor));
      } else if (target.hasAttribute("data-check-zone")) {
        this._zoneId = target.value;
        this._setupNotice = "";
        this._probeId = "";
        this._setupPage(this._setupTab);
      } else if (target.hasAttribute("data-probe-choice")) {
        this._probeId = target.value;
        this._dialogError = "";
        this.render();
      } else if (["enabled","weekly","target"].includes(target.dataset.rule)) {
        this.render();
      } else if (target.hasAttribute("data-period")) {
        this._period = Number(target.value);
        this._loadMetricHistory();
      } else if (["run_id","entry_type"].includes(target.dataset.journalField)) {
        this._journalDraft[target.dataset.journalField] = target.value;
        if (target.dataset.journalField === "run_id") this._journalDraft.amount_ml = "";
        this.render();
      } else if (target.dataset.createStage) {
        const stage = target.dataset.createStage;
        if (stage === this._createDraft.initial_stage && !target.checked) {
          target.checked = true;
          return;
        }
        this._createDraft.stage_plan = target.checked
          ? [...new Set([...this._createDraft.stage_plan, stage])]
          : this._createDraft.stage_plan.filter((item) => item !== stage);
        this.render();
      } else if (target.dataset.createBindingMetric !== undefined) {
        const binding = this._createDraft.bindings[Number(target.dataset.createBindingMetric)];
        binding.metric_type = target.value;
        binding.entity_id = "";
        this.render();
      } else if (target.dataset.createBindingEntity !== undefined) {
        this._createDraft.bindings[Number(target.dataset.createBindingEntity)].entity_id = target.value;
      } else if (target.dataset.createBindingOwner !== undefined) {
        this._createDraft.bindings[Number(target.dataset.createBindingOwner)].owner_type = target.value;
      } else if (target.dataset.bindingField) {
        this._bindingDraft[target.dataset.bindingField] = target.value;
        if (target.dataset.bindingField !== "entity_id") this._bindingDraft.entity_id = "";
        this._dialogError = "";
        this.render();
      } else if (target.dataset.journalFilter === "plant") {
        this._journalPlantFilter = target.value;
        this.render();
      } else if (target.dataset.journalFilter === "type") {
        this._journalTypeFilter = target.value;
        this.render();
      } else if (target.matches("[data-journal-files]")) {
        const files = Array.from(target.files || []);
        target.value = "";
        this._handleJournalFiles(files);
      }
    }

    _handleKeydown(event) {
      const dialog = this.shadowRoot.querySelector('[role="dialog"]');
      if (event.key === "Tab" && dialog) {
        const items = [...dialog.querySelectorAll("button,input,textarea,select,summary")].filter(el => !el.disabled && el.getClientRects().length);
        if (event.target === (event.shiftKey ? items[0] : items.at(-1))) {
          event.preventDefault();
          (event.shiftKey ? items.at(-1) : items[0])?.focus();
        }
      }
      if (event.key === "Escape" && dialog) {
        event.preventDefault();
        this._closeDialogs();
      }
      if (event.key === "Enter" && !event.isComposing && event.target.dataset.createField === "plant_name") {
        event.preventDefault();
        this._advanceCreate();
      }
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && this._journalEditorOpen) {
        event.preventDefault();
        this._saveJournalEntry();
      }
    }

    _advanceCreate() {
      if (this._createStep === 1) {
        const draft = this._createDraft;
        draft.plant_name = draft.plant_name.trim() || draft.strain.trim() || draft.nickname.trim();

      }
      if (this._createStep === 1 && !this._createDraft.plant_name.trim()) {
        this._dialogError = "Gib der Pflanze einen Namen.";
        this.render();
        return;
      }
      if (this._createStep === 2) {
        if (!this._createDraft.planted_at) {
          this._dialogError = "Wähle einen Pflanzzeitpunkt.";
          this.render();
          return;
        }
        const { duration, strain } = this._createDraft;
        const problem = this._createDraft.bindings.map(binding => this._sourceError(binding)).find(Boolean);
        if (problem) {
          this._dialogError = problem;
          this.render();
          return;
        }
        if (Object.values(duration).some(Boolean) && (!Object.values(duration).every(value => String(value).trim())
            || !strain.trim() || Number(duration.min_days) <= 0 || Number(duration.min_days) > Number(duration.max_days))) {
          this._dialogError = "Ergänze Strain und Zeitangaben vollständig oder entferne die Zeitangaben.";
          this.render();
          return;
        }
      }
      if (this._createStep === 2 && !this._createDraft.stage_plan.length) {
        this._dialogError = "Wähle mindestens eine Phase.";
        this.render();
        return;
      }
      this._dialogError = "";
      this._createStep = Math.min(3, this._createStep + 1);
      if (this._createStep === 3) {
        const draft = this._createDraft;
        const name = draft.nickname.trim() || draft.plant_name.trim();
        const names = new Set(this._state.runs.map(run => run.name.toLowerCase()));
        if (names.has(name.toLowerCase())) {
          let n = 2;
          while (names.has(`${name} (${n})`.toLowerCase())) n++;
          draft.nickname = `${name} (${n})`;
        }
      }
      this.render();
    }

    _scheduleCultivarSearch() {
      window.clearTimeout(this._searchTimer);
      this._searchNonce++;
      this._cultivarSearching = false;
      this._cultivarResults = [];
      const query = this._createDraft.strain.trim();
      const breeder = this._createDraft.breeder.trim();
      if (query.length < 2 || breeder.length < 2) {
        this._cultivarResults = [];
        if (this.shadowRoot.querySelector(".cultivar-search-results,.cultivar-preview,.search-state")) this.render();
        return;
      }
      this._searchTimer = window.setTimeout(() => this._searchCultivar(), 320);
    }

    async _searchCultivar() {
      const nonce = ++this._searchNonce;
      this._cultivarSearching = true;
      this.render();
      try {
        const result = await this._api.searchCultivar(this._createDraft.breeder, this._createDraft.strain);
        if (nonce !== this._searchNonce) return;
        this._cultivarResults = Array.isArray(result?.results) ? result.results : Array.isArray(result) ? result : [];
        this._cultivarPreview = null;
      } catch (_error) {
        if (nonce !== this._searchNonce) return;
        this._cultivarResults = [];
      } finally {
        if (nonce === this._searchNonce) {
          this._cultivarSearching = false;
          this.render();
        }
      }
    }

    _previewCultivar(index) {
      const item = this._cultivarResults[index];
      if (!item) return;
      this._cultivarPreview = item;
      this.render();
    }

    _applyCultivarPreview() {
      const item = this._cultivarPreview;
      if (!item) return;
      this._createDraft.selected_cultivar = item;
      this._createDraft.strain = item.name || item.strain || this._createDraft.strain;
      this._createDraft.breeder = item.breeder || this._createDraft.breeder;
      const duration = item.duration || {};
      this._createDraft.duration = {
        min_days: duration.min_days ?? duration.minimum_days ?? item.min_days ?? "",
        max_days: duration.max_days ?? duration.maximum_days ?? item.max_days ?? "",
        meaning: duration.meaning || item.meaning || "",
        start_event: duration.start_event || item.start_event || "",
        source: duration.source || item.detail_url || item.source || "SeedFinder",
        original_text: duration.original_text || duration.original_wording || item.original_text || item.original_wording || "",
      };
      if (!Object.values(this._createDraft.duration).every(Boolean)) {
        this._createDraft.duration = this._blankCreateDraft().duration;
      }
      this.render();
    }

    async _submitCreate() {
      const draft = this._createDraft;
      const tent = this._activeTent();
      const name = draft.nickname.trim() || draft.plant_name.trim();

      const response = await this._command("create_run", {
        tent_id: tent?.id || null,
        tent_name: tent?.name || "Growzelt",
        run_name: name,
        friendly_name: draft.nickname || draft.plant_name,
        plant_name: draft.plant_name.trim(),
        companion: draft.companion,
        nickname: draft.nickname.trim() || null,
        strain: draft.strain.trim() || null,
        breeder: draft.breeder.trim() || null,
        container: draft.container.trim() || null,
        substrate: draft.substrate.trim() || null,
        light_schedule: draft.light_schedule.trim() || null,
        planted_at: toIso(draft.planted_at),
        initial_stage: draft.initial_stage,
        stage_plan: draft.stage_plan,
        bindings: draft.bindings.filter((binding) => binding.entity_id).map((binding) => ({ ...binding, started_at: toIso(draft.planted_at) })),
        duration: {
          min_days: draft.duration.min_days ? Number(draft.duration.min_days) : null,
          max_days: draft.duration.max_days ? Number(draft.duration.max_days) : null,
          meaning: draft.duration.meaning || null,
          start_event: draft.duration.start_event || null,
          source: draft.duration.source || null,
          original_text: draft.duration.original_text || null,
        },
        cultivar: draft.selected_cultivar,
      }, "Pflanze und Lauf wurden angelegt");
      if (!response) return;
      const created = this._state.runs.find((run) => run.name === name);
      if (created) {
        this._selectedRunId = created.id;
        this._period = 0;
        this._selectedMetric = METRICS.find(metric => bindingPeriods(created, this._activeTent(), metric.key).length)?.key || "soil_moisture";
      }
      this._createOpen = false;
      this._screen = created ? "run" : "overview";
      this.render();
      if (created) this._loadMetricHistory();
    }

    async _saveJournalEntry() {
      if (this._journalFileBusy || this._busy) return;
      const draft = this._journalDraft;
      const text = draft.text.trim() || ({water:"Gegossen",inspect:"Geprüft"})[draft.entry_type] || (draft.attachments.length ? "Foto" : "");
      if (!draft.occurred_at) {
        this._dialogError = "Wähle den Zeitpunkt des Eintrags.";
        this.render();
        return;
      }
      if (!draft.run_id || !text) {
        this._dialogError = "Wähle eine Pflanze und beschreibe kurz, was passiert ist.";
        this.render();
        return;
      }
      const run = this._state.runs.find((item) => item.id === draft.run_id);
      const details = {...draft.details};
      if (draft.entry_type === "water" && draft.amount_ml) {
        const amount = Number(draft.amount_ml);
        if (!Number.isFinite(amount) || amount <= 0) {
          this._dialogError = "Gib eine positive Menge ein oder lass sie offen.";
          this.render();
          return;
        }
        details.amount_ml = amount;
      } else if (draft.entry_type === "water" || draft.amount_ml !== "") {
        delete details.amount_ml;
      }
      if (draft.follow_up !== (details.follow_up_at ? dateTimeLocal(details.follow_up_at) : "")) {
        delete details.follow_up_done_at;
        if (draft.follow_up) details.follow_up_at = toIso(draft.follow_up);
        else delete details.follow_up_at;
      }
      const command = draft.entry_id ? "update_journal_entry" : "create_journal_entry";
      const response = await this._command(command, {
        ...(draft.entry_id ? { entry_id: draft.entry_id } : {}),
        run_ids: draft.linkedIds?.length > 1 ? draft.linkedIds : [draft.run_id],
        tent_id: run?.tent_id || this._activeTent()?.id || null,
        entry_type: draft.entry_type,
        text,
        occurred_at: draft.originalTime && dateTimeLocal(draft.originalTime) === draft.occurred_at ? draft.originalTime : toIso(draft.occurred_at),
        details,
        sensor_snapshot: draft.entry_id ? draft.sensor_snapshot : draft.backfill ? {} : this._sensorSnapshot(run),
        attachments: (draft.attachments || []).map(({ preview, data, ...attachment }) => ({
          ...attachment,
          ...(data ? { data } : {}),
        })),
      }, draft.entry_id ? "Eintrag aktualisiert" : "Eintrag gespeichert");
      if (!response) return;
      this._journalEditorOpen = false;
      if (draft.photoFirst || draft.backfill) this._selectedRunId = draft.run_id;
      if (draft.backfill) this._continueToday();
      if (!draft.entry_id && this._screen === "overview") this._advanceRound(draft.run_id);
      if (this._screen === "journal") {
        this._openEntry = draft.entry_id || "";
        this._journalDay = "";
        if (this._journalPlantFilter) this._journalPlantFilter = draft.run_id;
        if (this._journalTypeFilter && !(this._journalTypeFilter === "photos" && draft.attachments.length)
            && !(this._journalTypeFilter === "planned" && details.follow_up_at)) this._journalTypeFilter = draft.entry_type;
      }
      this.render();
    }

    async _handleJournalFiles(files) {
      if (!files.length || this._journalFileBusy) return;
      this._journalFileBusy = true;
      this._dialogError = "";
      this.render();
      try {
        for (const file of files) {
          if (!String(file.type || "").startsWith("image/")) {
            throw new Error("Bitte nur Bilddateien auswählen.");
          }
          const image = await this._readJournalFile(file);
          const total = this._journalDraft.attachments.reduce((sum,item) => sum + (item.data?.length || 0), image.data.length);
          if (total > 3200000 || this._journalDraft.attachments.length >= 20) {
            throw new Error("Weitere Fotos passen nicht in diesen Eintrag. Speichere zuerst die vorbereiteten Fotos.");
          }
          this._journalDraft.attachments.push({
            ...image,
            captured_at: toIso(this._journalDraft.occurred_at),
            kind: "photo",
            source: "upload",
            caption: "",
          });
        }
      } catch (error) {
        this._dialogError = error?.message || "Das Foto konnte nicht vorbereitet werden.";
      } finally {
        this._journalFileBusy = false;
        this.render();
      }
    }

    async _readJournalFile(file) {
      const source = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Das Foto konnte nicht gelesen werden."));
        reader.readAsDataURL(file);
      });
      const image = await new Promise((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error("Das Foto ist kein lesbares Bild."));
        element.src = source;
      });
      const maxEdge = 1800;
      const scale = Math.min(1, maxEdge / image.naturalWidth, maxEdge / image.naturalHeight);
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Das Foto kann im Browser nicht verarbeitet werden.");
      let currentWidth = width;
      let currentHeight = height;
      let quality = 0.84;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        canvas.width = currentWidth;
        canvas.height = currentHeight;
        context.drawImage(image, 0, 0, currentWidth, currentHeight);
        const blob = await new Promise((resolve, reject) => {
          canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Das Foto konnte nicht komprimiert werden.")), "image/jpeg", quality);
        });
        if (blob.size <= 2_400_000 || attempt === 3) {
          if (blob.size > 2_400_000) throw new Error("Das Foto ist zu groß. Bitte ein kleineres Bild wählen.");
          const compressed = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = () => reject(new Error("Das Foto konnte nicht vorbereitet werden."));
            reader.readAsDataURL(blob);
          });
          const originalName = String(file.name || "photo").replace(/\.[^.]+$/, "").replace(/[^a-z0-9._-]+/gi, "_");
          return { data: compressed, preview: compressed, file_name: `${originalName || "photo"}.jpg` };
        }
        currentWidth = Math.max(640, Math.round(currentWidth * 0.8));
        currentHeight = Math.max(640, Math.round(currentHeight * 0.8));
        quality = Math.max(0.58, quality - 0.08);
      }
      throw new Error("Das Foto konnte nicht vorbereitet werden.");
    }

    async _setPlantCover(runId, attachmentId = null) {
      await this._command("set_plant_cover", {
        run_id: runId,
        attachment_id: attachmentId,
      }, "Pflanzenbild aktualisiert");
    }

    _sensorSnapshot(run) {
      if (!run || isArchived(run)) return {};
      const capturedAt = new Date().toISOString();
      return bindingsFor(run, this._activeTent())
        .filter(binding => !binding.ended_at && (!binding.started_at || Date.parse(binding.started_at) <= Date.now()))
        .reduce((snapshot, binding) => {
          const entityId = entityIdFor(binding);
          const state = this._hass?.states?.[entityId];
          if (!entityId || !state || ["unknown", "unavailable"].includes(state.state)) return snapshot;
          if (METRICS.some(m=>m.key===binding.metric_type) && sensorProblem(binding.metric_type,entityId,state)) return snapshot;
          const unit = state.attributes?.unit_of_measurement || "";
          snapshot[entityId] = `${state.state}${unit ? ` ${unit}` : ""}`;
          snapshot.captured_at = capturedAt;
          return snapshot;
        }, {});
    }

    async _saveBinding() {
      const draft = this._bindingDraft;
      const run = this._state.runs.find((item) => item.id === draft.run_id);
      const tent = this._activeTent();
      if (!(draft.owner_type === "tent" ? tent : run) || !draft.entity_id) {
        this._dialogError = "Wähle einen Home-Assistant-Sensor.";
        this.render();
        return;
      }
      const problem = this._sourceError(draft);
      if (problem) {
        this._dialogError = problem;
        this.render();
        return;
      }
      const ownerId = draft.owner_type === "tent" ? tent?.id : run.id;
      this._period = 0;
      const response = await this._command("set_binding", {
        owner_type: draft.owner_type,
        owner_id: ownerId,
        metric_type: draft.metric_type,
        entity_id: draft.entity_id,
        occurred_at: new Date().toISOString(),
      }, "Sensorzuordnung gespeichert");
      if (!response) return;
      this._bindingEditorOpen = false;
      this.render();
      if (this._screen === "run") this._loadMetricHistory();
    }

    async _clearBinding(action) {
      const run = this._state.runs.find((item) => item.id === this._bindingDraft.run_id);
      const tent = this._activeTent();
      const ownerType = action.dataset.ownerType;
      const ownerId = ownerType === "tent" ? tent?.id : run?.id;
      this._period = 0;
      const response = await this._command("clear_binding", {
        owner_type: ownerType,
        owner_id: ownerId,
        metric_type: action.dataset.metric,
        occurred_at: new Date().toISOString(),
      }, "Sensorzuordnung beendet");
      if (!response) return;
      this._bindingEditorOpen = false;
      this.render();
      if (this._screen === "run") this._loadMetricHistory();
    }

    async _deleteJournalEntry() {
      const draft = this._deleteJournalDraft;
      if (!draft) return;
      const response = await this._command("delete_journal_entry", { entry_id: draft.entry_id, run_id: draft.run_id }, "Eintrag gelöscht");
      if (!response) return;
      this._deleteJournalDraft = null;
      this.render();
    }

    async _changeStage() {
      const draft = this._stageDraft;
      if (!draft) return;
      if (!draft.occurred_at) {
        this._dialogError = "Wähle einen Wechselzeitpunkt.";
        this.render();
        return;
      }
      const response = await this._command("change_stage", {
        run_id: draft.run_id,
        target_stage: draft.stage,
        occurred_at: toIso(draft.occurred_at),
      }, `Phase zu ${stageLabel(draft.stage)} geändert`);
      if (!response) return;
      this._stageDraft = null;
      this.render();
      const sprite = this.shadowRoot.querySelector('.actor[aria-pressed=true] .buddy, .stage-target.current .buddy');
      if (sprite && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        sprite.animate([{opacity:.25,translate:"0 6px"},{opacity:1,translate:"0 -6px"},{translate:"0 0"}],{duration:420});
      }
    }

    async _deleteRun() {
      const run = this._state.runs.find((item) => item.id === this._deleteRunId);
      const confirmation = this._deleteConfirmation;
      if (!run || confirmation !== this._runName(run)) return;
      const response = await this._command("delete_run", {
        run_id: run.id,
        confirmation_name: confirmation,
      }, "Lauf dauerhaft gelöscht");
      if (!response) return;
      this._deleteRunId = "";
      this._deleteConfirmation = "";
      this._screen = "archive";
      this.render();
    }

    async _showPhoto(img) {
      const url = img.dataset.photoUrl;
      if (!this._photoCache.has(url)) {
        if (this._photoCache.size >= 8) this._photoCache.delete(this._photoCache.keys().next().value);
        this._photoCache.set(url,this._api.photo(url));
      }
      try {
        const {data} = await this._photoCache.get(url);
        if (img.isConnected) img.src = data;
      } catch {
        this._photoCache.delete(url);
        img.alt = "Foto nicht verfügbar";
      }
    }

    render() {
      const root = this.shadowRoot;
      const scrollables = "main,.modal,.drawer-body,.photos>div,.selector,.filmstrip";
      const positions = [...root.querySelectorAll(scrollables)].map(el => [el.scrollTop, el.scrollLeft]);

      const dialogName = el => el?.getAttribute("aria-label") || el?.getAttribute("aria-labelledby");
      const oldDialog = root.querySelector('[role="dialog"]');
      const oldName = dialogName(oldDialog);
      const oldBox = oldDialog?.getBoundingClientRect();
      const entry = this._screen === "journal" && root.activeElement?.closest(".journal-entry");
      const oldEntryHeight = entry?.offsetHeight;
      if (this._resizeMotion?.playState === "running") this._resizeMotion.cancel();
      const lastTab = this._renderedTab;
      this._renderedTab = this._setupTab;
      const active = root.activeElement;
      const attrs = active && [...active.attributes].filter(attr => attr.name.startsWith("data-"));
      const selector = attrs?.map(attr => `[${attr.name}="${CSS.escape(attr.value)}"]`).join("");
      const start = active?.selectionStart;
      const end = active?.selectionEnd;
      const sameScreen = this._renderedScreen === this._screen;
      const sameStep = this._renderedStep === this._createStep;
      this._renderedStep = this._createStep;
      this._renderedScreen = this._screen;
      const template = document.createElement("template");
      template.innerHTML = this._renderShell();
      const next = template.content.firstElementChild;
      const app = root.querySelector(".app");
      if (app) {
        morph(app,next,{
          getNodeKey: el => el.dataset?.partKey || el.id || undefined,
          onBeforeElUpdated(from,to) {
            // Preserve focus, SDK bookkeeping, open disclosures and decoded photos.
            if (from.localName === "pr-tab-list") return false;
            if (from.localName === "pr-tab-panel" || from.localName === "pr-tabs") {
              for (const attr of from.attributes) {
                if (!to.hasAttribute(attr.name)) to.setAttribute(attr.name,attr.value);
              }
            }
            if (from.localName === "ui-field" && from.dataset.point && from.dataset.point === to.dataset.point) return false;
            if (from.localName === "ui-button") return false;
            if (from.localName === "details" && from.open) to.open = true;
            if (from.localName === "img" && from.dataset.photoUrl && from.dataset.photoUrl === to.dataset.photoUrl && from.src) to.src = from.src;
            if (from.localName === "input" && from.type === "file") return false;
            if (from.isEqualNode(to) && !["input","select","textarea","option"].includes(from.localName)) return false;
            return true;
          },
        });
      } else root.append(next);
      this._photoObserver.disconnect();
      root.querySelectorAll("img[data-photo-url]:not([src])").forEach(img=>this._photoObserver.observe(img));
      const dialog = root.querySelector('[role="dialog"]');
      const sameDialog = oldName === dialogName(dialog);
      if (this._setupOpen) this._wireSetup();
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (oldBox && dialog && !reduce && !dialog.classList.contains("setup-modal")) {
        const height = dialog.getBoundingClientRect().height;
        if (Math.abs(oldBox.height - height) > 2) {
          this._resizeMotion?.cancel();
          this._resizeMotion = dialog.animate([{height:oldBox.height+"px"},{height:height+"px"}],
            {duration:180,easing:"ease-out"});
        }
      }
      if (entry?.isConnected && !reduce && Math.abs(entry.offsetHeight-oldEntryHeight)>2) {
        entry.animate([{height:oldEntryHeight+"px",overflow:"clip"},{height:entry.offsetHeight+"px",overflow:"clip"}],
          {duration:170,easing:"ease-out"});
      }
      if (this._setupOpen && lastTab !== this._setupTab && !reduce) {
        dialog.querySelector(".setup-form")?.animate([{opacity:0.5},{opacity:1}],{duration:130});
      }
      if (dialog) {
        for (const el of root.querySelectorAll(".page-frame,.mobile-nav,.toast")) el.inert = true;
        if (this._busy) dialog.inert = true;
      }
      if (sameScreen) {

        root.querySelectorAll(scrollables).forEach((el,i) => {
          if (positions[i] && ((sameStep && sameDialog) || i === 0)) [el.scrollTop, el.scrollLeft] = positions[i];
        });
      }
      if (!sameScreen) root.querySelector("main").scrollTop = 0;
      if (!sameStep) root.querySelector(".create-body")?.scrollTo(0,0);
      if (this._screen === "overview") {
        const selected = root.querySelector(".selector [aria-pressed=true]");
        if (selected) {
          const strip = selected.parentElement;
          const offset = selected.getBoundingClientRect().left - strip.getBoundingClientRect().left;
          if (offset < 0 || offset + selected.offsetWidth > strip.clientWidth) {
            strip.scrollLeft += offset + (selected.offsetWidth - strip.clientWidth) / 2;
          }
        }
        const toast = root.querySelector(".toast");
        const controls = root.querySelector(".stamps");
        if (toast && controls) {
          const box = controls.getBoundingClientRect();
          const notice = toast.getBoundingClientRect();
          if (notice.top < box.bottom && notice.bottom > box.top && notice.right > box.left && notice.left < box.right) {
            toast.classList.add("over-controls");
          }
        }
      }
      if (dialog && !oldDialog) this._returnFocus = selector;
      const match = sameScreen && (oldDialog && !dialog ? this._returnFocus : selector);
      let target = active?.isConnected && sameScreen && sameDialog ? active :
        match ? (dialog || root).querySelector(match) : null;
      if (dialog && (!sameDialog || !target || target.disabled)) {
        target = dialog.querySelector("button:not(:disabled)");
      }
      if (target && !target.disabled) {
        if (target !== root.activeElement) target.focus({preventScroll:true});
        if (target !== active && start != null && target.tagName === active.tagName && target.selectionStart != null) {
          target.setSelectionRange(start, end);
        }
      }
    }
  }

  Object.assign(
    PlantRunDashboardPanel.prototype,
    setupActions,
    memoryActions,
    panelActions,
    createPanelViewMethods(),
    createPanelDialogMethods(),
  );
  customElements.define(TAG, PlantRunDashboardPanel);
})();
