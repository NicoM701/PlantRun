import { icon } from "./plantrun-panel-art.js?v=0.10.0";
import { plantAvatar } from "./plantrun-panel-daily.js?v=0.10.0";
import { preference, remember } from "./plantrun-panel-actions.js?v=0.10.0";
import {
  bindingPeriods, comeback, daysSince, entityIdFor, escapeHtml as e, formatDate,
  imageSource, isArchived, journalKind, localDay, METRICS, milestones,
  plantName, runEnd, runStart, stageLabel, weekReadings, weekReview,
} from "./plantrun-panel-domain.js?v=0.10.0";

const shortDate = date => new Date(date).toLocaleDateString("de-DE",{day:"numeric",month:"short"});
const number = value => value.toLocaleString("de-DE",{maximumFractionDigits:2});
const atNoon = day => new Date(day+"T12:00");
const photoButton = (item,run,label) => `<button type="button" class="memory-shot" data-action="show-event"
  data-entry-id="${e(item.entry.id)}" data-run-id="${e(run.id)}" data-day="${localDay(item.entry.occurred_at)}">
  <img loading="lazy" ${imageSource(item.photo.url)} alt="${e(item.photo.caption || "Journalfoto")}">
  <span>${label} · ${shortDate(item.stamp)}</span></button>`;

function comparison(panel,run,report) {
  const first = report.lastPhoto || (report.photos.length>1 ? report.photos.at(-1) : null);
  const last = report.photos[0];
  const illustration = (time,label) => {
    const exists = time >= Date.parse(runStart(run));
    const stamp = new Date(time).toISOString();
    const stage = run.stage_history?.filter(event=>Date.parse(event.occurred_at)<=time).at(-1)?.to_stage;
    return `<div class="memory-shot panorama">${exists ? plantAvatar(panel,run,stamp) : icon("sprig")}
      <span>${exists ? `${label}<b>${e(stageLabel(stage || "Phase offen"))} · Tag ${daysSince(runStart(run),stamp)}</b>` : "Vor dem Start"}</span></div>`;
  };
  return `<div class="comparison">
    ${first ? photoButton(first,run,report.lastPhoto ? "Vorwoche" : "Erstes Foto") : illustration(+report.monday-1,"Vorwoche")}
    ${last ? photoButton(last,run,"Diese Woche") : illustration(report.end,"Diese Woche")}
  </div>`;
}

function highlights(run,report) {
  const items = report.history.map(event=>({time:event.occurred_at, glyph:"sprig", title:stageLabel(event.to_stage)}));
  for (const entry of report.entries) {
    const [glyph,label]=journalKind(entry);
    items.push({time:entry.occurred_at, glyph, title:entry.text || label, entry});
  }
  const lines = items.sort((a,b)=>Date.parse(b.time)-Date.parse(a.time));
  return lines.map(({entry,time,glyph,title})=>{
    const tag = entry ? "button" : "div";
    return `<${tag} class="memory-line" ${entry ? `type="button" data-action="show-event" data-entry-id="${e(entry.id)}" data-run-id="${e(run.id)}" data-day="${localDay(time)}"` : ""}>
      <time>${shortDate(time)}</time>${icon(glyph)}<span>${e(title)}</span>${entry ? icon("arrow") : ""}</${tag}>`;
  }).join("") || "<p>Diese Woche gibt es noch keine Einträge.</p>";
}

function readings(panel) {
  if (panel._weekData === null) return "<p>Messwerte werden geladen …</p>";
  if (!panel._weekData?.length) return "<p>Für diesen Zeitraum fehlen vergleichbare Messpunkte.</p>";
  return panel._weekData.map(({metric,first,last,unit})=>`<div class="reading-pair">
    ${icon(metric.icon)}<b>${e(metric.label)}</b>
    <span>${number(first.value)} ${e(unit)}<small>${formatDate(first.time,true)}</small></span>
    ${icon("arrow")}<span>${number(last.value)} ${e(unit)}<small>${formatDate(last.time,true)}</small></span>
  </div>`).join("");
}

export const memoryActions = {
  _openWeek(runId, day) {
    const run = this._state.runs.find(r=>r.id===runId) || this._selectedRun();
    if (!run) return;
    this._weekFrom = this._screen === "week" ? this._weekFrom : this._screen;
    this._selectedRunId = run.id;
    const anchor = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? +atNoon(day) : NaN;
    const start = Date.parse(runStart(run)), end = Math.min(Date.now(),Date.parse(runEnd(run)));
    this._weekAnchor = Math.max(start || 0,Math.min(end || Date.now(),Number.isFinite(anchor) ? anchor : end || Date.now()));
    this._screen = "week";
    this._roundDay = "";
    this._weekData = null;
    this.render();
    this._weekHistory(run,weekReview(run,this._weekAnchor));
  },

  async _weekHistory(run,report) {
    const request = this._weekRequest = {};
    const sources = METRICS.filter(m=>["temperature","humidity","light","soil_moisture"].includes(m.key)).flatMap(metric=>{
      const period = bindingPeriods(run,this._activeTent(),metric.key)
        .find(b=>b.from < report.end && b.until > report.start);
      if (!period) return [];
      const id = entityIdFor(period);
      const entity = this._hass.states[id];
      if (!entity) return [];
      return [{metric,id,unit:entity.attributes?.unit_of_measurement || "",
        start:Math.max(report.start,period.from),end:Math.min(report.end,period.until)}];
    });
    const rows = await Promise.all(sources.map(async ({metric,id,unit,start,end})=>{
      try {
        const values = await this._api.getHistoryWithUnits(id,start,end);
        const summary = weekReadings(values,start,end,unit);
        return summary && {metric,...summary};
      } catch { return null; }
    }));
    if (request === this._weekRequest && this._screen==="week" && this.isConnected) {
      this._weekData = rows.filter(Boolean);
      this.render();
    }
  },

  _renderWeek() {
    const run = this._selectedRun();
    if (!run) return this._renderEmptyGarden();
    const report = weekReview(run,this._weekAnchor);
    const {monday,sunday,previous,next,days,entries,photos,water} = report;
    const id = e(run.id);
    const back = {overview:"Heute",journal:"Journal",run:"Zur Pflanze",archive:"Archiv"}[this._weekFrom] || "Heute";
    const turn = (to,label,glyph,disabled)=>`<button type="button" class="icon-button" data-action="week" data-run-id="${id}" data-day="${localDay(to)}" aria-label="${label}" ${disabled ? "disabled" : ""}>${icon(glyph)}</button>`;
    return `<section class="week-page">
      <div class="trail"><button type="button" class="back-button" data-action="week-back">${icon("back")} ${back}</button>
        <select data-week-run aria-label="Pflanze für den Rückblick">${this._state.runs.map(r=>`<option value="${e(r.id)}" ${r===run?"selected":""}>${e(plantName(r))}${isArchived(r)?" · Archiv":""}</option>`).join("")}</select></div>
      <article class="week-letter">
        <header class="panorama"><div><span>Wochenrückblick</span><h1>${e(plantName(run))}</h1>
          <div class="week-turn">${turn(previous,"Vorherige Woche","back",+monday<=Date.parse(runStart(run)))}
          <b><span>${shortDate(monday)}</span> bis <span>${shortDate(sunday)}</span> <small>${sunday.getFullYear()}</small></b>
          ${turn(next,"Nächste Woche","arrow",+next>Math.min(Date.now(),Date.parse(runEnd(run))))}</div>
        </div>${plantAvatar(this,run,new Date(report.end).toISOString())}</header>
        <div class="week-counts">${[[days.size,days.size===1?"Journaltag":"Journaltage","book"],[entries.length,entries.length===1?"Eintrag":"Einträge","pen"],[photos.length,photos.length===1?"Foto":"Fotos","camera"],[water+"×","Gegossen","drop"]].map(([n,label,key])=>`<div>${icon(key)}<strong>${n}</strong><span>${label}</span></div>`).join("")}</div>
        <div class="week-spread"><section><h2>Im Vergleich</h2>${comparison(this,run,report)}
          <h2>Messwerte</h2><p>Erster und letzter Messpunkt je Sensor · Home Assistant</p>
          <div class="week-readings" aria-live="polite">${readings(this)}</div>
        </section><section><h2>Diese Woche</h2>${highlights(run,report)}</section></div>
      </article>
    </section>`;
  },

  _renderGarden(runs) {
    const days = new Set(runs.flatMap(r=>r.journal_entries.map(j=>localDay(j.occurred_at))));
    const photos = new Set(runs.flatMap(r=>r.journal_entries.flatMap(j=>(j.attachments || []).map(p=>p.id || p.url))));
    const collection = [
      ["sprig","Wiedersehen",runs.length,2,"Läufe abgeschlossen"],
      ["camera","Bilderbuch",photos.size,10,"Fotos gesammelt"],
      ["book","Chronist",days.size,50,"Journaltage"],
    ];
    const title = this._look==="pixel" ? "Blattlexikon" : "Erinnerungsgarten";
    return `<header class="memory-garden panorama">
      <div class="garden-label"><h1>${title}</h1><div><span>${runs.length} ${runs.length===1?"Lauf":"Läufe"}</span>
        <span>${days.size} ${days.size===1?"Journaltag":"Journaltage"}</span><span>${photos.size} ${photos.size===1?"Foto":"Fotos"}</span></div></div>
      <div class="garden-shelf" aria-label="Gesammelte Begleiter">${runs.map((run,i)=>`<button type="button" data-action="souvenir" data-run-id="${e(run.id)}" aria-label="Karte ${runs.length-i} von ${e(plantName(run))} anzeigen" title="${e(plantName(run))}">
        ${plantAvatar(this,run)}<b><span>${e(plantName(run))}</span></b></button>`).join("")}</div></header>
      <div class="collection-goals">${collection.map(([symbol,name,n,goal,unit])=>
        `<div class="${n>=goal?"unlocked":""}">${icon(symbol)}<span><b>${name}</b>
          <small>${n>=goal ? "Gesammelt" : `${n}/${goal} ${unit}`}</small></span>${n>=goal?icon("check"):""}</div>`).join("")}</div>`;
  },

  _renderMemento(run,position) {
    const score = milestones(run);
    const photos = run.journal_entries.flatMap(entry=>(entry.attachments || [])
      .filter(photo=>photo.url).map(photo=>({photo,entry,stamp:photo.captured_at || entry.occurred_at})))
      .sort((a,b)=>Date.parse(a.stamp)-Date.parse(b.stamp));
    const picks = photos.length<=3 ? photos : [photos[0],photos[Math.floor(photos.length/2)],photos.at(-1)];
    const award = photos.length >= 5 ? ["camera","Fotobuch"] : score.days>=7 ? ["book","Tagebuch"] :
      run.stage_history?.length>1 ? ["sprig","Blattabdruck"] : ["sun","Sonnenmarke"];
    return `<div class="souvenir-line">
      <b>${icon(award[0])} #${String(position).padStart(2,"0")} · ${award[1]}</b>
      <button type="button" class="quiet" data-action="album" data-run-id="${e(run.id)}">${icon("medal")} ${score.earned}/${score.goals.length} Abzeichen</button></div>
      ${picks.length ? `<div class="souvenir-film">${picks.map(item=>photoButton(item,run,"Tag "+daysSince(runStart(run),item.stamp))).join("")}</div>` : ""}
      <div class="souvenir-history">${(run.stage_history || []).map(item=>`<span>${plantAvatar(this,run,item.occurred_at)}<span>${e(stageLabel(item.to_stage))}<small>${shortDate(item.occurred_at)}</small></span></span>`).join("")}</div>`;
  },

  _renderSunday(run) {
    const now = new Date();
    if ((now.getDay()!==0 || now.getHours()<19) && now.getDay()!==1) return "";
    const sunday = new Date(now);
    if (now.getDay()===1) sunday.setDate(sunday.getDate()-1);
    sunday.setHours(23,59,59,999);
    if (Date.parse(runStart(run))>+sunday) return "";
    const report = weekReview(run,sunday);
    return `<button type="button" class="sunday-note" data-action="week" data-day="${localDay(sunday)}" data-run-id="${e(run.id)}">
      ${icon("book")}<span><b>Dein Wochenrückblick</b><small>${e(plantName(run))} · ${shortDate(report.monday)} bis ${shortDate(sunday)}</small></span>
      ${icon("arrow")}</button>`;
  },

  _renderReturn() {
    const info = comeback(this._state.runs);
    if (!info || preference("return")===info.key || this._returnSeen===info.key) return "";
    const name = this._hass.user?.name?.split(" ")[0];
    return `<aside class="return-note">${icon("sprig")}<div><h2>Willkommen zurück${name ? ", "+e(name) : ""}!</h2>
      <p>Du kannst direkt weitermachen. Die vergangenen Tage dürfen leer bleiben.</p></div>
      <ui-button><button type="button" class="primary" data-action="continue-today">Heute weitermachen</button></ui-button>
      <button type="button" class="quiet" data-action="catch-up">Nachtragen</button></aside>`;
  },

  _continueToday() {
    const info = comeback(this._state.runs);
    if (info) {
      this._returnSeen=info.key;
      remember("return",info.key);
    }
    this.render();
  },

  _catchUp() {
    const run = this._state.runs.find(r=>!isArchived(r) && r.id===this._selectedRunId) || this._state.runs.find(r=>!isArchived(r));
    if (!run) return;
    this._openJournalEditor(run.id,null,"backfill");
  },
};
