import { icon, buddy } from "./plantrun-panel-art.js?v=0.10.0";
import {
  bindingIssue, growthAt, assessSensor, probeScale, readingSummary, gaugeSummary, rangeFor, entityIdFor, escapeHtml as e, isArchived, METRICS, plantName, sensorProblem,
} from "./plantrun-panel-domain.js?v=0.10.0";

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
      const history = panel._recent?.[id] ?? (panel._historyPending ? undefined : null);
      let gauge = assessSensor(b,entity,issue,shared ? null : owner);
      if (!issue && b.metric_type === "soil_moisture" && history?.complete &&
          history.min === history.max && history.max === Number(entity?.state)) {
        gauge = {...gauge,key:"caution",label:"Seit 24 Std. unverändert",target:null};
      }
      return {id,label,issue,value:panel._entityDisplay(id).value,unit,gauge,binding:b,
        title:entity?.attributes?.friendly_name || id,owner:owner.name || plantName(owner),shared,
        raw:issue ? null : Number(entity.state), history};
    });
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

function context(reading) {
  const {binding,history,unit,gauge,issue} = reading;
  if (issue || gauge.key==="fault" || gauge.key==="caution") return e(gauge.label);
  switch (binding.metric_type) {
    case "energy": return "";
    case "power": return "";
    case "light": return history?.complete ? `24 Std. · ${numberLabel(history.min)} bis ${numberLabel(history.max)} ${e(unit)}` : "";
    case "soil_moisture": return gauge.index != null ? `Rohwert ${e(reading.value)}` :
      binding.calibration ? "Ein Referenzpunkt fehlt" : "Rohwert · noch nicht kalibriert";
    default: return "";
  }
}

function readout(reading) {
  const {gauge,label,value,title,binding,issue} = reading;
  const soil = binding.metric_type === "soil_moisture";
  const displayed = gauge.index != null ? `${numberLabel(gauge.index)} / 100` : value;
  const name = binding.metric_type === "energy" ? (reading.history?.delta!=null && !issue ? "Verbrauch · 24 Std." : "Energie gesamt") :
    binding.metric_type==="power" ? "Leistung jetzt" : binding.metric_type==="light" ? "Licht jetzt" :
    soil && gauge.index != null ? "Bodenindex" : label;
  const consumption = binding.metric_type==="energy" && !issue && reading.history?.delta!=null;
  const extra = consumption ? `Gesamt ${e(value)}` : context(reading);
  return `<article title="${e(title)}" class="reading range-${gauge.key}" data-part-key="reading-${e(binding.id)}">
    <div class="read-title"><span>${icon(METRICS.find(m=>m.key===binding.metric_type)?.icon || "inspect")}${e(name)}</span><strong>${consumption ? `${numberLabel(reading.history.delta)} ${e(reading.unit)}` : e(displayed)}</strong></div>
    ${gaugeBar(gauge)}
    ${gauge.target ? `<div class="scale-meta"><span>${bounds(gauge.target)}</span><b>${e(gauge.label)}</b></div>` : ""}
    ${extra || ["light","energy"].includes(binding.metric_type) ? `<small class="info">${extra}</small>` : ""}
    ${soil ? `<button type="button" class="quiet" data-action="probe-action" data-op="open" data-binding-id="${e(binding.id)}">${binding.calibration ? "Kalibrierung öffnen" : "Kalibrieren"} ${icon("arrow")}</button>` : ""}

  </article>`;
}

function zoneChoice(panel, groups) {
  const selected = groups.find(group=>group.runId===panel._zoneId) || groups[0];
  const options = groups.map(group=>{
    const warnings = group.readings.filter(r=>["fault","out","caution"].includes(r.gauge.key));
    return `<option value="${e(group.runId)}" ${selected===group?"selected":""}>${e(group.name)}${warnings.length ? " · prüfen" : ""}</option>`;
  }).join("");
  return `<label class="zone-picker">Bereich<select data-check-zone>${options}</select></label>`;
}

function lightProfile(row) {
  if (!row || row.issue) return "";
  const history = row.history;
  const time = stamp => new Date(stamp).toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"});
  if (!history?.complete || !history.profile.length) {
    return `<div class="history-note">${history === undefined ? "HA-Verlauf wird geprüft …" : "Für die Lichtkurve fehlen durchgehende Messwerte über 24 Stunden."}</div>`;
  }
  const span = Math.max(history.max,1);
  const path = history.profile.map((value,i) =>
    `${i===0?"M":"H"}${i*6}${i===0?" ":"V"}${(42-40*value/span).toFixed(2)}`).join(" ");
  return `<figure class="daylight">
    <div class="ticks"><b>Lichtverlauf · 24 Stunden</b><span>15-Minuten-Schritte</span></div>
    <div class="trace"><svg viewBox="0 0 576 44" preserveAspectRatio="none" role="img" aria-label="Lichtverlauf der letzten 24 Stunden"><path d="${path}"/></svg></div>
    <div class="ticks">${[0,6,12,18,24].map(h=>`<span>${time(history.start+h*3600000)}</span>`).join("")}</div>
  </figure>`;
}

function plantsOverview(panel,groups) {
  const plants = groups.filter(group=>!group.shared);
  if (!plants.length) return "";
  return `<h4>Pflanzen im Zelt</h4><div class="check-plants">${plants.map(group=>{
    const run = panel._state.runs.find(r=>r.id===group.runId);
    const soil = group.readings.find(r=>r.binding.metric_type==="soil_moisture");
    const detail = soil?.issue || (soil?.gauge.index != null ? `Bodenindex ${numberLabel(soil.gauge.index)} / 100` :
      soil ? `Rohwert ${soil.value}` : "Kein eigener Fühler");
    return `<button type="button" data-action="show-zone" data-run-id="${e(run.id)}">
      ${buddy(run.plant?.companion ?? panel._state.runs.indexOf(run)%4,growthAt(run))}
      <span><b>${e(group.name)}</b><small>${e(detail)}</small></span>${icon("arrow")}</button>`;
  }).join("")}</div>`;
}

function sensorList(panel,groups) {
  if (!groups.length) return "<p>Lege zuerst eine Pflanze an. Danach kannst du hier die Sensoren verbinden.</p>";
  const group = groups.find(item=>item.runId===panel._zoneId) || groups[0];
  const {readings,runId,shared} = group;
  const summary = gaugeSummary(readings.map(r=>r.gauge));
  const room = readings.filter(r=>!["light","power","energy","soil_moisture"].includes(r.binding.metric_type));
  const light = readings.filter(r=>["light","power","energy"].includes(r.binding.metric_type));
  const probes = readings.filter(r=>r.binding.metric_type==="soil_moisture");
  const other = groups.find(item=>item!==group && item.readings.some(r=>["fault","out","caution"].includes(r.gauge.key)));
  const alert = other?.readings.find(r=>["fault","out","caution"].includes(r.gauge.key));
  return `<section class="source-group">
    <header>${zoneChoice(panel,groups)}
      <span class="status-banner range-${summary.key}">${icon(summary.key === "good" ? "check" : summary.key === "plain" ? "inspect" : "alert")}
        <b>${summary.label}</b></span>
      <button type="button" class="quiet" data-action="manage-sources" data-entry-type="${shared ? "tent" : "plant"}" data-run-id="${e(runId)}">Sensoren ${icon("arrow")}</button>
    </header>
    ${panel._setupNotice ? `<p class="saved-note">${e(panel._setupNotice)}</p>` : ""}
    ${!readings.length ? "<p>Verbinde über „Sensoren“ einen Messwert aus Home Assistant.</p>" : ""}
    ${room.length ? `<div class="meter-list">${room.map(readout).join("")}</div>` : ""}
    ${light.length ? `<h4>Licht und Strom</h4><div class="meter-list energy-list">${light.map(readout).join("")}</div>` : ""}
    ${lightProfile(light.find(r=>r.binding.metric_type==="light"))}
    ${probes.length ? `<h4>${shared ? "Bodenfühler im Zelt" : "Boden"}</h4>
      ${shared ? "<p>Dieser Fühler misst an einer Stelle im Zelt. Er ist keiner einzelnen Pflanze zugeordnet.</p>" : ""}
      <div class="meter-list probes-list">${probes.map(readout).join("")}</div>` : ""}
    ${shared ? plantsOverview(panel,groups) : ""}
    ${alert ? `<button type="button" class="quiet other-alert" data-action="show-zone" data-run-id="${e(other.runId)}">${icon("alert")} ${e(other.name)} · ${e(alert.gauge.label)} ${icon("arrow")}</button>` : ""}
  </section>`;
}

export function climateStrip(panel) {
  const groups = sources(panel);
  const gauges = groups.flatMap(group => group.readings.map(r=>r.gauge));
  const readings = groups.find(group=>group.shared)?.readings || [];
  const all = gaugeSummary(gauges);
  const summary = ["out","caution"].includes(all.key) ? all : gaugeSummary(readings.map(row=>row.gauge));
  const visible = readings.filter(r=>r.binding.metric_type !== "energy" || r.issue || readings.length===1);
  return `<button type="button" class="climate" data-action="open-setup" aria-label="Zeltcheck öffnen · ${summary.label}">
    <span class="climate-title range-${summary.key}">${icon(summary.key === "good" ? "check" : summary.key === "plain" ? "inspect" : "alert")}<b>${summary.label}</b>
      <strong>Zeltcheck ${icon("arrow")}</strong>
    </span>
    ${visible.length ? `<span class="climate-values">${visible.map(r=>
      `<span class="range-${r.gauge.key}"><small>${r.binding.metric_type==="soil_moisture" ? "Boden im Zelt" : e(r.label)}</small>
        <b>${r.gauge.index == null ? e(r.value) : numberLabel(r.gauge.index)+"/100"}</b>${gaugeBar(r.gauge)}
        <small class="reading-state">${r.gauge.key==="plain" ? "" : e(r.gauge.label)}</small></span>`).join("")}</span>` : ""}
  </button>`;
}

function probeRows(groups) {
  return groups.flatMap(group=>group.readings.filter(r=>r.binding.metric_type==="soil_moisture"));
}

function parsePoints(draft) {
  const points = {unit:draft.unit};
  for (const key of ["dry","middle","wet"]) {
    const text = String(draft[key] ?? "").trim();
    if (!text) continue;
    const value = Number(text.replace(",","."));
    if (!Number.isFinite(value) || Math.abs(value)>1e12 || (draft.unit === "%" && (value<0 || value>100))) {
      return {error:"Prüfe die eingegebenen Rohwerte."};
    }
    points[key]=value;
  }
  if (points.middle != null && (points.dry == null || points.wet == null)) return {error:"Für die Mitte brauchst du beide Endpunkte."};
  if (points.dry == null && points.wet == null) return {error:"Gib mindestens einen Referenzwert ein."};
  return {points};
}

function probeEditor(panel,groups) {
  const probes = probeRows(groups);
  const probe = probes.find(r=>r.binding.id===panel._probeId) || groups.find(g=>g.runId===panel._zoneId)?.readings.find(r=>r.binding.metric_type==="soil_moisture") || probes[0];
  if (!probe) return `<p>Kein Bodenfühler verbunden. Wähle unter „Übersicht“ bei Zelt oder Pflanze „Sensoren“ und dann Bodenfeuchte.</p>`;
  const {binding,raw,unit,issue,history} = probe;
  const id = binding.id;
  panel._probeId = id;
  const draft = panel._probes[id] ||= {...(binding.calibration?.unit===unit ? binding.calibration : {}),unit};
  const {points,error} = parsePoints(draft);
  const scale = points ? probeScale(points,unit,raw) : {};
  const message = issue || (draft.unit!==unit ? "Einheit geändert. Öffne den Zeltcheck neu." : "") || scale.error ||
    (draft.clear ? "Mit Speichern entfernst du die Kalibrierung." : draft.dirty && error) || (binding.calibration && binding.calibration.unit!==unit && !draft.dirty ? "Einheit geändert. Bitte neu kalibrieren." : "");
  const flat = history?.complete && history.min===history.max && history.max===raw;
  const fields = [["dry","Trocken"],["middle","Mitte · optional"],["wet","Nass"]];
  return `<div class="calibration" data-part-key="probe-${e(id)}">
    <div class="probe-head">
      <label class="field">Bodenfühler<select data-probe-choice>${probes.map(row=>
        `<option value="${e(row.binding.id)}" ${id===row.binding.id?"selected":""}>${e(row.owner)} · ${e(row.title)}</option>`).join("")}</select></label>
      <div><small>Live · Rohwert</small><strong>${e(probe.value)}</strong></div>
    </div>
    <p>Übernimm die Anzeige bei trockener und nasser Erde im selben Substrat. Du kannst die Punkte einzeln speichern.</p>
    <div class="anchors">${fields.map(([key,label])=>`<div>
      <ui-field data-point="${key}" data-part-key="point-${e(id)}-${key}">
        <ui-field-label>${label}</ui-field-label>
        <ui-input><input data-point-input="${key}" aria-label="${label}" inputmode="decimal" autocomplete="off" placeholder="–" value="${e(draft[key])}"></ui-input>
      </ui-field>
      <button type="button" data-action="probe-action" data-op="read" data-binding-id="${e(id)}" data-point="${key}" aria-label="Live-Wert für ${label} übernehmen" ${issue?"disabled":""}>Übernehmen</button>
    </div>`).join("")}</div>
    <div class="index-preview">
      <div><b>Bodenindex</b><strong>${!message && scale.index!=null ? numberLabel(scale.index)+" / 100" : "–"}</strong></div>
      <div class="index-track">${!message && scale.index!=null ? `<i style="left:${scale.index}%"></i>` : ""}</div>
      <div><small>0 · trocken</small><small>100 · nass</small></div>
      <p aria-live="polite">${e(message || scale.warning || (flat ? "Seit 24 Stunden unverändert. Prüfe, ob der Fühler auf Unterschiede reagiert." : "") || (scale.index!=null ? "Relative Skala dieses Fühlers. Keine absolute Wasserangabe." : "Die Vorschau erscheint nach dem zweiten Messpunkt."))}</p>
      ${history?.complete ? `<small>Letzte 24 Std. · ${numberLabel(history.min)} bis ${numberLabel(history.max)} ${e(unit)}</small>` : ""}
    </div>
    <div class="cal-actions">
      <button type="button" class="quiet" data-action="probe-action" data-op="clear" data-binding-id="${e(id)}">Zurücksetzen</button>
      <ui-button pending-announcement="Speichere Kalibrierung" data-save-probe="${e(id)}" data-part-key="save-probe-${e(id)}"><button type="button" class="primary">Speichern</button></ui-button>
    </div>
    <small>Die optionale Mitte entspricht 50. Rohwerte in HA bleiben erhalten.</small>
  </div>`;
}

function targetEditor(panel,groups) {
  if (!groups.length) return "<p>Verbinde zuerst einen Sensor.</p>";
  const current = groups.find(group=>group.runId===panel._zoneId) || groups[0];
  return `${zoneChoice(panel,groups)}
    <p>Grün zeigt deinen Zielbereich. Leere beide Felder, um die Bewertung auszuschalten. Für den Bodenindex kalibrierst du zuerst den Fühler.</p>
    ${[current].map(group=>{
      const fields = group.readings.filter(r => r.binding?.id && (r.binding.metric_type === "soil_moisture" ? r.gauge.index!=null : r.unit) && r.binding.metric_type !== "energy" && !sensorProblem(r.binding.metric_type,r.id,panel._hass.states[r.id]));
      if (!fields.length) return "<p>Hier gibt es noch keine passenden Messwerte.</p>";
      return `<section class="limits">
        ${fields.map(({binding,unit,label})=>{
          const draft = panel._limits[binding.id];
          if (!draft) return "";
          return `<div class="limit" data-part-key="limit-${e(binding.id)}"><strong>${e(label)} <small>${e(draft.unit)}</small></strong>
            ${["minimum","maximum"].map(key=>`<label class="field">${key==="minimum" ? "Von" : "Bis"}
              <input type="number" step="any" inputmode="decimal" aria-label="${e(group.name)} ${e(label)} ${key==="minimum"?"Untergrenze":"Obergrenze"}" data-bound="${key}" data-binding-id="${e(binding.id)}" value="${e(draft[key])}"></label>`).join("")}
            <button type="button" class="quiet" data-action="reset-limit" data-binding-id="${e(binding.id)}">Standard</button>
          </div>`;
        }).join("")}</section>`;
    }).join("")}
    <button type="button" class="primary" data-action="save-limits">Ziele speichern</button>`;
}

export function weeklyBlocked({weekly,quiet_start:start,quiet_end:end}) {
  return weekly && (start>end ? 19>=start || 19<end : 19>=start && 19<end);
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
  const settings = [
    ...(draft.enabled ? [["minimum","Mindestens offen (Sek.)",1,3600],["delay","Nach Schließen (Min.)",1,120],
      ["cooldown","Pause danach (Min.)",1,1440]] : []),
    ["quiet_start","Ruhe ab (Uhr)",0,23],["quiet_end","Ruhe bis (Uhr)",0,23],
  ];
  return `<div class="reminder-choices">
    <div><label class="enable-door"><input data-rule="enabled" type="checkbox" ${draft.enabled ? "checked" : ""}> Nach dem Zeltbesuch</label>
      <p>Nur wenn heute noch Einträge fehlen und du beim Besuch nichts eingetragen hast.</p></div>
    <div><label class="enable-door"><input data-rule="weekly" type="checkbox" ${draft.weekly ? "checked" : ""}> Wochenrückblick</label>
      <p>Sonntags um 19 Uhr bei einem aktiven Lauf. Der Rückblick ist auch ohne Nachricht verfügbar.</p></div>
    </div>
    ${draft.enabled || draft.weekly ? `<div class="form-grid">
      ${draft.enabled ? `<label class="field">Türkontakt<select data-rule="contact"><option value="">Kontakt wählen</option>${options(contactOptions,"contact")}</select></label>` : ""}
      <label class="field">Benachrichtigung<select data-rule="target">${options(targets,"target")}</select></label>
    </div>
    ${draft.enabled ? `<p>${draft.target.startsWith("notify.") ? "Auf dem Handy kannst du alle offenen Pflanzen als geprüft markieren, ein Foto ergänzen oder die Erinnerung einmal um 30 Minuten verschieben." : "Die Nachricht öffnet den Rundgang. Wähle ein Handy für Schnellaktionen."}</p>` : ""}
    <details class="extras reminder-settings" data-part-key="reminder-settings"><summary>Zeiten und Pausen</summary>
    <div class="rule-numbers">${settings.map(([key,label,min,max]) => `<label class="field">${label}<input type="number" min="${min}" max="${max}" data-rule="${key}" value="${e(draft[key])}"></label>`).join("")}</div>
    <p>Gleiche Uhrzeiten schalten die Ruhezeit aus.</p></details>
    <p class="caution" data-quiet-warning ${weeklyBlocked(draft) ? "" : "hidden"}>Die Ruhezeit blockiert den Rückblick um 19 Uhr.</p>` : ""}`;
}

export const setupActions = {
  _hasSourceIssue() {
    return sources(this).some(group => group.readings.some(item => item.gauge.key === "fault"));
  },

  _openSetup() {
    this._setupOpen = true;
    this._setupNotice = "";
    this._setupTab = "meters";
    this._doorDraft = null;
    this._limits = Object.create(null);
    this._probes = Object.create(null);
    this._probeId = "";
    this._zoneId = "";
    this._recent = Object.create(null);
    this._loadContext();
    this._dialogError = "";
    this.render();
  },

  async _loadContext() {
    const request = this._checkRequest = {};
    const end = Date.now(), start = end - 86400000;
    const records = sources(this).flatMap(g => g.readings).filter(r =>
      !r.issue && ["energy","light","soil_moisture"].includes(r.binding.metric_type)
      && !(Date.parse(r.binding.started_at) > start));
    this._historyPending = !!records.length;
    if (!records.length) return;
    try {
      const series = await this._api.recentReadings([...new Set(records.map(r=>r.id))],start,end);
      if (request !== this._checkRequest || !this._setupOpen) return;
      for (const {id,unit} of records) this._recent[id] = readingSummary(series[id],start,end,unit);
    } catch { /* Live readings work without Recorder. */ }
    finally {
      if (request === this._checkRequest && this._setupOpen) {
        this._historyPending = false;
        if (["meters","probes"].includes(this._setupTab)) this.render();
      }
    }
  },

  _wireSetup() {
    const root = this.shadowRoot;
    const tabs = root.querySelector("pr-tabs");
    if (tabs && !tabs.wired) {
      tabs.wired = true;
      tabs.addEventListener("valuechange",event=>{
        if (!this._busy && tabs.isConnected) this._setupPage(event.detail.value);
      });
    }
    const form = root.querySelector(".calibration");
    if (!form) return;
    const id = form.querySelector("[data-probe-choice]").value;
    for (const input of form.querySelectorAll("ui-input")) {
      const key=input.querySelector("input").dataset.pointInput;
      if (!input.wired) {
        input.wired = true;
        input.addEventListener("valuechange",event=>{
          if (!input.isConnected || input.syncing) return;
          const draft=this._probes[id];
          draft[key]=event.detail.value;
          draft.dirty=true;
          draft.clear=false;
          this._dialogError="";
          queueMicrotask(()=>{if(input.isConnected) this.render();});
        });
      }
      const value = String(this._probes[id][key] ?? "");
      if (input.querySelector("input").value !== value) {
        input.syncing=true;
        input.value=value;
        input.syncing=false;
      }
    }
    const save = form.querySelector("ui-button");
    if (!save.wired) {
      save.wired=true;
      save.addEventListener("action",event=>event.detail.waitUntil(this._saveProbe(id)));
    }
  },

  _probeAction({op,bindingId,point}) {
    const probe = probeRows(sources(this)).find(r=>r.binding.id===bindingId);
    if (!probe) return;
    this._probeId = bindingId;
    if (op === "open") return this._setupPage("probes");
    const draft=this._probes[bindingId];
    if (op === "clear") this._probes[bindingId]={unit:probe.unit,clear:true,dirty:true};
    else if (op === "read" && !probe.issue && draft.unit===probe.unit) {
      draft[point]=String(probe.raw);
      draft.clear=false;
      draft.dirty=true;
    }
    this._dialogError="";
    this.render();
  },

  async _saveProbe(id) {
    if (this._busy) return;
    const draft=this._probes[id];
    const all = sources(this);
    const probe=probeRows(all).find(r=>r.binding.id===id);
    const {points,error}=parsePoints(draft);
    const problem=!probe ? "Fühler nicht mehr verfügbar." : probe.issue ||
      (probe.unit!==draft.unit ? "Einheit geändert. Öffne den Zeltcheck neu." : "") ||
      error || probeScale(points,probe.unit,probe.raw).error;
    if (!draft.clear && problem) {
      this._dialogError=problem;
      this.render();
      return;
    }
    if (await this._command("calibrate_probe",{binding_id:id,points:draft.clear?null:points},
      draft.clear ? "Kalibrierung entfernt" : "Referenzen gespeichert")) {
      this._zoneId = all.find(g=>g.readings.includes(probe))?.runId || "";
      this._setupNotice=draft.clear ? "Kalibrierung entfernt" : "Messpunkte gespeichert";
      delete this._limits[id];
      delete this._probes[id];
      this._setupPage("meters");
    }
  },

  async _setupPage(tab) {
    this._setupTab = tab;
    if (tab!=="meters") this._setupNotice = "";
    this._dialogError = "";
    if (tab === "targets") {
      for (const group of sources(this)) for (const r of group.readings) {
        if (!r.binding?.id || this._limits[r.binding.id]) continue;
        const unit = r.binding.metric_type === "soil_moisture" ? "Index" : r.unit;
        const range = r.gauge.target || rangeFor(r.binding,unit);
        this._limits[r.binding.id] = {minimum:range?.minimum ?? "", maximum:range?.maximum ?? "", unit};
      }
    }
    this.render();
    this.shadowRoot.querySelector(".setup-form")?.scrollTo(0,0);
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
    const unit=this._limits[id].unit;
    const range = rangeFor({...row.binding,target:null},unit);
    this._limits[id] = {minimum:range?.minimum ?? "",maximum:range?.maximum ?? "",unit,dirty:true,reset:true};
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
    this._setupNotice = "Ziele gespeichert";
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
      <pr-tabs value="${tab}" keep-mounted>
        <pr-tab-list class="check-tabs" aria-label="Zeltcheck">
          ${[["meters","Übersicht"],["probes","Boden"],["targets","Ziele"],["door","Erinnerung"]].map(([key,title])=>
            `<pr-tab value="${key}"><button type="button" data-tab="${key}">${title}</button></pr-tab>`).join("")}
        </pr-tab-list>
        ${["meters","probes","targets","door"].map(key=>`<pr-tab-panel value="${key}" data-part-key="setup-${key}">
          ${tab===key ? `<div class="confirm-body setup-form">
            ${this._dialogError ? `<p class="dialog-error" role="alert">${e(this._dialogError)}</p>` : ""}
            ${tab==="meters" ? sensorList(this,groups) : tab==="probes" ? probeEditor(this,groups) :
              tab==="targets" ? targetEditor(this,groups) :
              `${notificationFields(this)}${this._doorDraft ? `<button type="button" class="primary" data-action="save-rule">Regel speichern</button>` : ""}`}
          </div>` : ""}
        </pr-tab-panel>`).join("")}
      </pr-tabs></section></div>`;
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
