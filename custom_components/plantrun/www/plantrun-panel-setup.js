import { icon } from "./plantrun-panel-art.js?v=0.9.0";
import {
  bindingIssue, gaugeReading, gaugeSummary, rangeFor, entityIdFor, escapeHtml as e, isArchived, METRICS, plantName, sensorProblem,
} from "./plantrun-panel-domain.js?v=0.9.0";

function sources(panel) {
  const entities = panel._hass?.states || {};
  const active = panel._state.runs.filter(run => !isArchived(run));
  const tent = panel._activeTent();
  const owners = [tent,...active].filter(Boolean);
  return owners.map(owner => {
    const shared = owner === tent;
    const readings = owner.bindings.filter(b => !b.ended_at && (!b.started_at || Date.parse(b.started_at) <= Date.now())).map(b => {
      const id = entityIdFor(b);
      const label = METRICS.find(metric => metric.key === b.metric_type)?.label || b.metric_type;
      const issue = bindingIssue(b,panel._state,entities);
      const entity = entities[id];
      const unit = entity?.attributes?.unit_of_measurement || "";
      const gauge = gaugeReading(b,entity,issue,shared ? null : owner);
      return {id,label,issue,value:panel._entityDisplay(id).value,unit,gauge,binding:b};
    });
    if (!shared && !owner.bindings.some(b => b.metric_type === "soil_moisture" && !b.ended_at)) {
      readings.push({label:"Bodenfeuchte",issue:"Kein eigener Sensor",gauge:{key:"fault",label:"Kein eigener Sensor"}});
    }
    return {name:shared ? tent.name : plantName(owner),readings,runId:shared ? "" : owner.id,shared};
  });
}

const numberLabel = n => n.toLocaleString("de-DE",{maximumFractionDigits:4});
function bounds(target) {
  return `${numberLabel(target.minimum)}–${numberLabel(target.maximum)} ${e(target.unit)}`;
}

export function gaugeBar(gauge) {
  if (!gauge.target) return "";
  return `<span class="meter" aria-hidden="true">
    <i style="left:${gauge.left}%;right:${100-gauge.right}%"></i>
    <b style="left:${gauge.point}%"></b>
  </span>`;
}

function readout(reading) {
  const {gauge,label,value,id} = reading;
  return `<div class="readout range-${gauge.key}">
    <div><span>${e(label)}</span><strong>${e(value || "–")}</strong></div>
    ${gaugeBar(gauge)}
    <div><small>${gauge.target ? bounds(gauge.target) : ""}</small><b>${e(gauge.label)}</b></div>
    ${id ? `<small class="source-id">${e(id)}</small>` : ""}
  </div>`;
}

function sensorList(panel,groups) {
  const summary = gaugeSummary(groups.flatMap(group=>group.readings.map(r=>r.gauge)));
  return `<div class="status-banner range-${summary.key}">${icon(summary.key === "good" ? "check" : summary.key === "out" ? "alert" : "inspect")}
    <b>${summary.label}</b></div>
    ${groups.some(group => group.readings.some(r=>r.gauge.target?.initial)) ? "<p>Startbereiche aktiv. Passe sie an deine Pflanzen an.</p>" : ""}
    ${groups.map(({name,readings,runId,shared}) =>
      `<section class="source-group"><header><b>${e(name)}</b>
      ${shared || runId ? `<button type="button" class="quiet" data-action="manage-sources" data-entry-type="${shared ? "tent" : "plant"}" data-run-id="${e(runId)}">Zuordnen ${icon("arrow")}</button>` : ""}</header>
      <div class="meter-list">${readings.map(readout).join("") || "<p>Keine Zuordnung</p>"}</div></section>`
    ).join("")}`;
}

export function climateStrip(panel) {
  const groups = sources(panel);
  const gauges = groups.flatMap(group => group.readings.map(r=>r.gauge));
  const summary = gaugeSummary(gauges);
  const tent = groups.find(group=>group.shared);
  const readings = tent?.readings || [];
  const count = gauges.filter(g=>g.key === "plain").length;
  return `<button type="button" class="climate" data-action="open-setup" aria-label="Zeltcheck öffnen · ${summary.label}">
    <span class="climate-title range-${summary.key}">${icon(summary.key === "good" ? "check" : summary.key === "out" ? "alert" : "inspect")}<b>${summary.label}</b>
      <small>${count ? `${count} ohne Ziel` : ""}</small><strong>Zeltcheck ${icon("arrow")}</strong>
    </span>
    ${readings.length ? `<span class="climate-values">${readings.map(r=>
      `<span class="range-${r.gauge.key}"><small>${e(r.label)}</small><b>${e(r.value)}</b>${gaugeBar(r.gauge)}
      <small class="reading-state">${r.gauge.key === "fault" ? "Prüfen" : e(r.gauge.label)}</small></span>`).join("")}</span>` : ""}
  </button>`;
}

function targetEditor(panel,groups) {
  return `<p>Der grüne Abschnitt ist dein Ziel. Leere beide Felder, um die Bewertung für diesen Sensor auszuschalten. Zählerstände bleiben neutral.</p>
    ${groups.map(group=>{
      const fields = group.readings.filter(r => r.binding?.id && r.unit && r.binding.metric_type !== "energy" && !sensorProblem(r.binding.metric_type,r.id,panel._hass.states[r.id]));
      if (!fields.length) return "";
      return `<section class="limits"><h3>${e(group.name)}</h3>
        ${fields.map(({binding,unit,label})=>{
          const draft = panel._limits[binding.id];
          if (!draft) return "";
          return `<div class="limit"><strong>${e(label)} <small>${e(unit)}</small></strong>
            ${["minimum","maximum"].map(key=>`<label class="field">${key==="minimum" ? "Von" : "Bis"}
              <input type="number" step="any" inputmode="decimal" data-bound="${key}" data-binding-id="${e(binding.id)}" value="${e(draft[key])}"></label>`).join("")}
            <button type="button" class="quiet" data-action="reset-limit" data-binding-id="${e(binding.id)}">Standard</button>
          </div>`;
        }).join("")}</section>`;
    }).join("")}
    <button type="button" class="primary" data-action="save-limits">Ziele speichern</button>`;
}

function notificationFields(panel) {
  if (!panel._hass?.user?.is_admin) return "<p>Die Erinnerung kann ein HA-Administrator einrichten.</p>";
  const draft = panel._doorDraft;
  if (!draft) return panel._dialogError ? "" : "<p>Regel wird geladen …</p>";
  const contacts = Object.entries(panel._hass.states || {}).filter(([id,state]) =>
    id.startsWith("binary_sensor.") && ["opening","door","garage_door","window"].includes(state.attributes?.device_class));
  const mobiles = Object.keys(panel._hass.services?.notify || {}).filter(key => key.startsWith("mobile_app_"));
  const contactOptions = contacts.map(([id,state]) => [id, state.attributes.friendly_name || id]);
  const targets = [["persistent_notification.create","In Home Assistant"],
    ...mobiles.map(key => ["notify."+key,key.slice(11).replaceAll("_"," ")])];
  const options = (items,key) => {
    if (draft[key] && !items.some(([id]) => id === draft[key])) items.unshift([draft[key],draft[key]+" · fehlt"]);
    return items.map(([id,name]) => `<option value="${e(id)}" ${id === draft[key] ? "selected" : ""}>${e(name)}</option>`).join("");
  };
  return `<label class="enable-door"><input data-rule="enabled" type="checkbox" ${draft.enabled ? "checked" : ""}> Nach dem Zeltbesuch erinnern</label>
    <p>Nur wenn für heute noch Pflanzen offen sind und du seit dem Öffnen nichts eingetragen hast. Die Nachricht öffnet den Rundgang.</p>
    ${draft.enabled ? `<label class="field">Türkontakt<select data-rule="contact"><option value="">Kontakt wählen</option>${options(contactOptions,"contact")}</select></label>
    <label class="field">Benachrichtigung<select data-rule="target">${options(targets,"target")}</select></label>
    <div class="rule-numbers">${[["minimum","Mindestens offen (Sek.)",1,3600],["delay","Nach Schließen (Min.)",1,120],
      ["cooldown","Pause danach (Min.)",1,1440],["quiet_start","Ruhe ab (Uhr)",0,23],["quiet_end","Ruhe bis (Uhr)",0,23]]
      .map(([key,label,min,max]) => `<label class="field">${label}<input type="number" min="${min}" max="${max}" data-rule="${key}" value="${e(draft[key])}"></label>`).join("")}</div>
    <p>Gleiche Uhrzeiten schalten die Ruhezeit aus. Erneutes Öffnen verschiebt die Erinnerung.</p>` : ""}`;
}

export const setupActions = {
  _hasSourceIssue() {
    return sources(this).some(group => group.readings.some(item => item.issue));
  },

  _openSetup() {
    this._setupOpen = true;
    this._setupTab = "meters";
    this._doorDraft = null;
    this._limits = Object.create(null);
    this._dialogError = "";
    this.render();
  },

  async _setupPage(tab) {
    this._setupTab = tab;
    this._dialogError = "";
    if (tab === "targets") {
      for (const group of sources(this)) for (const r of group.readings) {
        if (!r.binding?.id || this._limits[r.binding.id]) continue;
        const range = r.gauge.target || rangeFor(r.binding,r.unit);
        this._limits[r.binding.id] = {minimum:range?.minimum ?? "", maximum:range?.maximum ?? "", unit:r.unit};
      }
    }
    this.render();
    this.shadowRoot.querySelector(".setup-modal").scrollTop = 0;
    if (tab !== "door" || !this._hass.user?.is_admin || this._doorDraft) return;
    const request = this._doorRequest = {};
    try {
      const result = await this._api.doorPrompt();
      if (request === this._doorRequest) this._doorDraft = {...result.rule};
    } catch {
      if (request === this._doorRequest && this._setupTab === "door") this._dialogError = "Erinnerung nicht verfügbar. Prüfe die installierte PlantRun-Version.";
    }
    if (request === this._doorRequest && this._setupTab === "door") this.render();
  },

  _resetLimit(id) {
    const row = sources(this).flatMap(group => group.readings).find(r=>r.binding?.id===id);
    if (!row) return;
    const range = rangeFor({...row.binding,target:null},row.unit);
    this._limits[id] = {minimum:range?.minimum ?? "",maximum:range?.maximum ?? "",unit:row.unit,dirty:true,reset:true};
    this.render();
  },

  async _saveLimits() {
    const targets = {};
    for (const [id,draft] of Object.entries(this._limits)) {
      if (!draft.dirty) continue;
      const {minimum,maximum,unit} = draft;
      if (draft.reset) targets[id] = null;
      else if (minimum === "" && maximum === "") targets[id] = {};
      else if (minimum === "" || maximum === "" || !(Number(minimum)<Number(maximum))) {
        this._dialogError = "Gib beide Grenzen in aufsteigender Reihenfolge ein.";
        this.render();
        return;
      } else targets[id] = {minimum:Number(minimum),maximum:Number(maximum),unit};
    }
    if (Object.keys(targets).length && !await this._command("set_binding_targets",{targets},"Ziele gespeichert")) return;
    this._limits = Object.create(null);
    this._setupPage("meters");
  },

  async _saveRule() {
    if (!this._doorDraft || this._busy) return;
    this._busy = true;
    this._dialogError = "";
    this.render();
    try {
      await this._api.doorPrompt(this._doorDraft);
      this._setupOpen = false;
    } catch (error) {
      this._dialogError = error.message || "Regel konnte nicht gespeichert werden.";
    } finally {
      this._busy = false;
      this.render();
    }
  },

  _renderSetup() {
    if (!this._setupOpen) return "";
    const tab = this._setupTab;
    const groups = sources(this);
    return `<div class="dialog-layer"><button class="modal-backdrop" data-action="close-dialog" aria-label="Schließen"></button><section class="modal setup-modal" role="dialog" aria-modal="true" aria-label="Zeltcheck">
      <header><h2>Zeltcheck</h2>${this._dialogClose()}</header>
      <div class="setup-heading">
        <div class="style-switch" aria-label="Darstellung">${[["pixel","Blattliga"],["island","Kleebucht"]].map(([key,title]) =>
          `<button data-action="look" data-look="${key}" aria-pressed="${this._look===key}">${title}</button>`).join("")}</div>
      </div>
      <nav class="check-tabs" aria-label="Zeltcheck">${[["meters","Werte"],["targets","Ziele"],["door","Erinnerung"]].map(([key,title])=>
        `<button data-action="setup-tab" data-tab="${key}" aria-pressed="${tab===key}">${title}</button>`).join("")}</nav>
      <div class="confirm-body setup-form">
        ${this._dialogError ? `<p class="dialog-error" role="alert">${e(this._dialogError)}</p>` : ""}
        ${tab === "meters" ? sensorList(this,groups) : tab === "targets" ? targetEditor(this,groups) :
          `${notificationFields(this)}${this._doorDraft ? `<button type="button" class="primary" data-action="save-rule">Regel speichern</button>` : ""}`}
      </div></section></div>`;
  },

  _sourceError(draft) {
    const {metric_type:metric,entity_id:id,owner_type:owner,run_id:runId} = draft;
    if (!id) return "";
    const problem = sensorProblem(metric,id,this._hass.states[id]);
    if (problem) return problem + " · " + id;
    if (owner === "plant" && ["soil_moisture","conductivity"].includes(metric)) {
      const other = this._state.runs.find(run => run.id !== runId && !isArchived(run) &&
        run.bindings.some(b => !b.ended_at && entityIdFor(b) === id));
      if (other) return `Dieser Sensor gehört schon zu ${plantName(other)}.`;
    }
    return "";
  },
};
