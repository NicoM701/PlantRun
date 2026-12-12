import { dailyRound, dateTimeLocal, isArchived, plantName, stagePlan, toIso } from "./plantrun-panel-domain.js?v=0.10.0";
import { looks, companionIndex } from "./plantrun-panel-daily.js?v=0.10.0";

export function preference(key, fallback) {
  try { return localStorage.getItem("plantrun." + key) || fallback; }
  catch { return fallback; }
}

export function remember(key, value) {
  try { localStorage.setItem("plantrun." + key, value); }
  catch { /* Private webviews can still change this session's settings. */ }
}

export function themeFor(look) {
  const saved = preference("theme.v3." + look);
  if (saved === "light" || saved === "dark") return saved;
  return look === "island" ? "light" : "dark";
}

export const panelActions = {
  _handleDailyAction({ action, look, runId, entryId, entryType, day, index, step }) {
    switch (action) {
      case "album":
        this._selectedRunId = runId;
        this._albumOpen = true;
        break;
      case "choose-companion":
        this._plantDraft.companion = Number(index);
        break;
      case "looks":
        this._looksOpen = true;
        break;
      case "look":
        if (!looks.some(([key]) => key === look)) return;
        this._look = look;
        this._theme = themeFor(look);

        remember("look", look);
        this._looksOpen = false;

        break;
      case "sound":
        this._sound = !this._sound;
        remember("sound", String(this._sound));
        this._prepareSound();
        this._chime();
        break;
      case "start-round": {
        const {pending,today} = dailyRound(this._state.runs);
        if (!pending.length) return;
        this._roundDay = today;
        this._selectedRunId = pending[0].id;
        break;
      }
      case "skip-round":
        this._advanceRound(this._selectedRunId, true);
        break;
      case "stop-round":
        this._roundDay = "";
        break;
      case "journal-type":
        this._journalTypeFilter = entryType || "";
        break;
      case "toggle-event":
        this._openEntry = this._openEntry === entryId ? "" : entryId;
        break;
      case "repeat-amount":
        this._journalDraft.amount_ml = String(this._previousAmount());
        break;
      case "focus-plant":
        if (this._roundDay && !dailyRound(this._state.runs).pending.some(run => run.id === runId)) {
          this._roundDay = "";
        }
        this._selectedRunId = runId;
        break;
      case "quick":
        this._quick(runId, entryType);
        return;
      case "undo":
        this._undoQuick();
        return;
      case "follow-up": {
        const entry = this._state.journal_entries.find(item => item.id === entryId);
        if (!entry) return;
        const done = !entry.details.follow_up_done_at;
        this._command("set_follow_up_done", { entry_id: entryId, follow_up_at: entry.details.follow_up_at, done },
          done ? "Als erledigt markiert" : "Termin wieder geöffnet");
        return;
      }
      case "show-event":
      case "day":
      case "all-entries":
        this._journalDay = this._screen === "journal" && this._journalDay === day ? "" : day || "";
        this._journalPlantFilter = runId || "";
        if (this._screen !== "journal" || !day) this._journalTypeFilter = "";
        this._roundDay = "";
        this._openEntry = entryId || "";
        this._screen = "journal";
        break;
      case "reuse-run": {
        const run = runId ? this._state.runs.find(r => r.id === runId) : this._selectedRun();
        if (!run) return;
        const draft = this._blankCreateDraft();
        const plant = run.plant;
        draft.plant_name = plant.name;
        draft.strain = plant.strain?.name || "";
        draft.breeder = plant.strain?.breeder || "";
        draft.container = plant.container || "";
        draft.substrate = plant.substrate || "";
        draft.stage_plan = stagePlan(run);
        draft.initial_stage = draft.stage_plan[0];
        const duration = plant.strain?.duration;
        if (duration?.minimum_days) draft.duration = {
          min_days: duration.minimum_days, max_days: duration.maximum_days,
          meaning: duration.meaning, start_event: duration.start_event,
          source: duration.source, original_text: duration.original_wording,
        };
        draft.copiedDuration = !!duration;
        draft.previousSummary = run.harvest_details?.summary;
        this._openCreate(draft);
        return;
      }
      case "edit-plant": {
        this._albumOpen = false;
        const run = this._selectedRun();
        this._plantDraft = {
          companion: companionIndex(this,run),
          plant_name: run.plant.name,
          nickname: run.nickname || "",
          container: run.plant.container || "",
          substrate: run.plant.substrate || "",
          planted_at: dateTimeLocal(run.planted_at),
        };
        this._dialogError = "";
        break;
      }
      case "save-plant":
        this._savePlant();
        return;
      case "edit-plan":
        this._plan = stagePlan(this._selectedRun());
        this._newStage = "";
        this._dialogError = "";
        break;
      case "move-stage": {
        const from = Number(index);
        const to = from + Number(step);
        if (to >= 0 && to < this._plan.length) this._plan.splice(to, 0, ...this._plan.splice(from,1));
        break;
      }
      case "remove-stage":
        this._plan.splice(Number(index), 1);
        break;
      case "add-stage": {
        const name = this._newStage.trim();
        if (!name || this._plan.some(item => item.toLowerCase() === name.toLowerCase())) {
          this._dialogError = "Wähle einen neuen Phasennamen.";
        } else {
          this._plan.push(name);
          this._newStage = "";
          this._dialogError = "";
        }
        break;
      }
      case "save-plan":
        this._savePlan();
        return;
      default: return;
    }
    this.render();
  },

  async _savePlant() {
    const run = this._selectedRun();
    const draft = this._plantDraft;
    if (!draft.plant_name.trim() || !draft.planted_at) {
      this._dialogError = "Name und Pflanzzeitpunkt fehlen.";
      this.render();
      return;
    }
    const changes = {
      ...draft, run_id:run.id, nickname:draft.nickname.trim() || null,
      container:draft.container.trim() || null, substrate:draft.substrate.trim() || null,
    };
    if (draft.planted_at === dateTimeLocal(run.planted_at)) delete changes.planted_at;
    else changes.planted_at = toIso(draft.planted_at);
    if (await this._command("update_run", changes, "Pflanze aktualisiert")) {
      this._closeDialogs();
      this._period = 0;
      this._loadMetricHistory();
    }
  },

  _advanceRound(runId, skip = false) {
    const {pending,active,today} = dailyRound(this._state.runs);
    if (this._roundDay !== today || !pending.length) {
      this._roundDay = "";
      return;
    }
    const current = active.findIndex(run => run.id === runId);
    if (current < 0 || (!skip && pending.includes(active[current]))) return;
    const next = active.slice(current + 1).find(run => pending.includes(run)) || pending[0];
    this._selectedRunId = next.id;
    // A rapid second tap must never log the same gesture for a different plant.
    this._roundGuard = performance.now() + 600;
  },

  async _undoQuick() {
    const undo = this._undo;
    if (!undo) return;
    if (await this._command("delete_journal_entry", undo, "Eintrag zurückgenommen")) {
      if (this._screen === "overview") this._selectedRunId = undo.run_id;
      this._roundGuard = 0;
      this.render();
    }
  },

  _previousAmount() {
    const draft = this._journalDraft;
    const run = this._state.runs.find(r => r.id === draft.run_id);
    return run?.journal_entries.find(entry => entry.id !== draft.entry_id &&
      entry.entry_type?.toLowerCase() === "water" && Date.parse(entry.occurred_at) <= Date.now() &&
      Number.isFinite(entry.details?.amount_ml) && entry.details.amount_ml > 0)?.details.amount_ml;
  },

  async _quick(runId, type) {
    if (performance.now() < this._roundGuard) return;
    const run = this._state.runs.find(item => item.id === runId);
    if (!run || isArchived(run)) return;
    const key = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
    const response = await this._command("quick_journal_entry", {
      run_id: runId, entry_type: type, occurred_at: new Date().toISOString(),
      quick_id: key, sensor_snapshot: this._sensorSnapshot(run),
    }, `${plantName(run)} · ${type === "water" ? "Gegossen" : "Geprüft"}`);
    if (!response) return;
    const entry = this._state.journal_entries.find(item => item.details?.quick_id === key);
    if (entry && entry.updated_at === entry.created_at) {
      this._undo = { entry_id: entry.id, quick_id: key, run_id:run.id };
      this._advanceRound(runId);
      this.render();
    }
  },

  async _savePlan() {
    if (this._newStage.trim()) this._handleDailyAction({action:"add-stage"});
    if (this._newStage.trim()) return;
    if (await this._command("set_stage_plan", {run_id: this._selectedRunId, stage_plan:this._plan}, "Phasen gespeichert")) {
      this._closeDialogs();
    }
  },

  _prepareSound() {
    if (!this._sound || !window.AudioContext) return;
    try {
      this._audio ||= new AudioContext();
      if (this._audio.state === "suspended") this._audio.resume().catch(() => {});
    } catch { /* Audio is optional. */ }
  },

  _chime() {
    const ctx = this._audio;
    if (!this._sound || !ctx || ctx.state === "closed") return;
    const tone = ctx.createOscillator();
    const gain = ctx.createGain();
    tone.frequency.setValueAtTime(660, ctx.currentTime);
    tone.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.035, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.21);
    tone.connect(gain).connect(ctx.destination);
    tone.start();
    tone.stop(ctx.currentTime + 0.22);
  },

  _openOutcome(id) {
    const run = this._state.runs.find(item => item.id === id);
    this._archiveRunId = id;
    this._outcome = {
      ended_at: dateTimeLocal(run.ended_at || new Date()),
      dry_yield_g: run.harvest_details?.dry_yield_g ?? "",
      summary: run.harvest_details?.summary || "",
    };
    this._dialogError = "";
    this.render();
  },

  async _saveOutcome() {
    const run = this._state.runs.find(item => item.id === this._archiveRunId);
    const draft = this._outcome;
    const grams = draft.dry_yield_g === "" ? null : Number(draft.dry_yield_g);
    if (!draft.ended_at || (grams !== null && (!Number.isFinite(grams) || grams < 0))) {
      this._dialogError = "Prüfe Zeitpunkt und Gewicht.";
      this.render();
      return;
    }
    const harvest_details = { dry_yield_g: grams, summary: draft.summary.trim() };
    const response = isArchived(run)
      ? await this._command("update_harvest_details", { run_id: run.id, harvest_details }, "Ergebnis aktualisiert")
      : await this._command("archive_run", { run_id: run.id, occurred_at: toIso(draft.ended_at), harvest_details }, "Lauf archiviert");
    if (response) {
      this._archiveRunId = "";
      if (!isArchived(run)) this._screen = "archive";
      this.render();
    }
  },
};
