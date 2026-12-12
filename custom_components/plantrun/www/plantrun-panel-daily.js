import { gaugeBar } from "./plantrun-panel-setup.js?v=0.10.0";
import {
  imageSource, bindingForMetric, bindingIssue, assessSensor, currentStage, daysSince, escapeHtml as e, formatDate,
  harvestEstimate, journalRows, localDay, plantName, recentDays,
  runStart, runEnd, stageLabel, cultivarName, dailyRound, careSummary, journalKind, recordedAmount, moistureChange, breederName, growthAt, growthArt, milestones, stagePlan,
} from "./plantrun-panel-domain.js?v=0.10.0";

import { buddy, icon } from "./plantrun-panel-art.js?v=0.10.0";

export const looks = [
  ["pixel", "Blattliga", "Vier Begleiter im Pixeltal."],
  ["island", "Kleebucht", "Bunte Töpfe im Inselgarten."],
];

export function companionIndex(panel, run) {
  return run.plant?.companion ?? Math.max(0,panel._state.runs.indexOf(run)) % 4;
}

export function plantAvatar(panel, run, at) {
  return buddy(companionIndex(panel,run), growthAt(run,at));
}

export function portrait(run, panel) {
  const coverId = run.plant?.cover_attachment_id || run.base_config?.cover_attachment_id;
  const cover = coverId && run.journal_entries.flatMap(entry => entry.attachments || []).find(photo => photo.id === coverId);
  const src = cover?.url || run?.plant?.image || run.plant?.image_url || run.image_url || run.plant?.cultivar?.image_url || run.cultivar?.image_url;
  if (!src) return `<span class="portrait avatar" title="Noch kein Pflanzenfoto">${plantAvatar(panel,run)}</span>`;
  return `<span class="portrait"><img ${imageSource(src)} alt="" loading="lazy" referrerpolicy="no-referrer">
    ${cover?.url ? "" : "<small>Strain-Bild</small>"}</span>`;
}

export function relativeTime(value) {
  const minutes = Math.floor((Date.now() - Date.parse(value)) / 60000);
  if (minutes < 0 || minutes >= 7 * 1440) return formatDate(value);
  if (minutes < 1) return "gerade eben";
  if (minutes < 60) return `vor ${minutes} Min.`;
  if (minutes < 1440) return `vor ${Math.floor(minutes / 60)} Std.`;
  return minutes < 2880 ? "vor einem Tag" : `vor ${Math.floor(minutes / 1440)} Tagen`;
}

function actions(run) {
  return `<div class="stamps">
    ${[["water","drop","Gegossen"],["inspect","inspect","Geprüft"]].map(([type, glyph, label]) => {
      const latest = run.journal_entries.find(entry => entry.entry_type?.toLowerCase() === type);
      const today = latest && Date.parse(latest.occurred_at) <= Date.now() && localDay(latest.occurred_at) === localDay();
      return `<button type="button" class="stamp ${today ? "marked" : ""}" data-action="quick" data-entry-type="${type}" data-run-id="${e(run.id)}" aria-label="${e(plantName(run))} – ${label} eintragen" title="Jetzt eintragen">${icon(glyph)}<span>${label}</span>${today ? icon("check") : ""}</button>`;
    }).join("")}
    <button type="button" class="primary" data-action="open-journal-editor" data-run-id="${e(run.id)}" aria-label="Eintrag für ${e(plantName(run))}">${icon("pen")}Eintrag</button>
  </div>`;
}

function filmstrip(run) {
  const photos = run.journal_entries.flatMap(entry =>
    (entry.attachments || []).filter(photo => photo.url).map(photo => ({photo,entry})));
  if (!photos.length) return "";
  return `<div class="filmstrip">${photos.sort((a,b) => Date.parse(b.photo.captured_at) - Date.parse(a.photo.captured_at)).map(({photo,entry}) =>
    `<button type="button" data-action="show-event" data-entry-id="${e(entry.id)}" data-day="${localDay(entry.occurred_at)}" data-run-id="${e(run.id)}">
      <img loading="lazy" ${imageSource(photo.url)} alt="${e(photo.caption || "Journalfoto")}">
      <span>Tag ${daysSince(runStart(run), photo.captured_at)}</span>
    </button>`).join("")}</div>`;
}

function facts(panel, run) {
  const {water,latest,changed,due} = careSummary(run);
  const stage = currentStage(run);
  const binding = bindingForMetric(run, null, "soil_moisture");
  const issue = binding && bindingIssue(binding,panel._state,panel._hass.states);
  const live = binding && !issue && panel._entityDisplay(binding.entity_id || binding.sensor_id);
  const strain = cultivarName(run);
  const name = plantName(run);
  const phaseDays = changed && changed.to_stage === stage ? daysSince(changed.occurred_at) : null;
  const estimate = harvestEstimate(run);
  return {
    id:e(run.id), name:e(name), day:daysSince(runStart(run)), stage:e(stageLabel(stage)), phaseDays,
    strain:strain === name || strain === "Strain nicht erfasst" ? "" : e(strain),
    water:water ? e(relativeTime(water.occurred_at)) : "Kein Eintrag",
    sensorIssue:issue,
    gauge:live ? assessSensor(binding,panel._hass.states[binding.entity_id || binding.sensor_id],issue,run) : null,
    moisture:live ? e(live.value) : "",
    breeder:e(breederName(run)),
    change:moistureChange(binding, latest, live),
    latest, changed, due, estimate:estimate === "Noch keine Schätzung" ? "" : `Erntefenster · ${e(estimate)}`,
  };
}

function hud(panel, run, focus, pending) {
  const f = facts(panel, run);
  const logged = !pending.includes(run);
  const level = f.gauge ? gaugeBar(f.gauge) : "";
  const measured = f.gauge?.index !== undefined;
  const moistureLabel = measured ? `${f.gauge.index.toLocaleString("de-DE")}/100` : f.moisture;
  return `<button type="button" data-action="focus-plant" data-run-id="${f.id}" class="actor" data-part-key="actor-${f.id}" aria-pressed="${run === focus}">
    <span class="figure friend-${companionIndex(panel,run)}">${plantAvatar(panel,run)}
      <span class="sleep-sign" aria-hidden="true">z<span>z</span></span>
      ${panel._reaction?.id===run.id ? `<span class="cheer" aria-hidden="true" data-part-key="joy-${panel._reaction.key}">${icon(panel._reaction.badge ? "medal" : ["sprig","sun","moon","drop"][companionIndex(panel,run)])}</span>` : ""}
      ${logged ? `<span class="reward" aria-label="Heute eingetragen" title="Heute eingetragen">${icon("check")}</span>` : ""}
    </span>
    <span class="tag">
      <span class="tag-head"><b title="${f.name}">${f.name}</b><small>Tag ${f.day}</small></span>
      ${f.strain ? `<strong class="strain">${f.strain}</strong>` : ""}
      <span class="phase-now">${icon("sprig")}<span class="phase-title" title="${f.stage}">${f.stage}</span>
        ${f.phaseDays !== null ? `<small>${f.phaseDays ? `seit ${f.phaseDays} T.` : "seit heute"}</small>` : ""}</span>
      ${f.sensorIssue ? `<span class="attention">${icon("alert")} Boden prüfen</span>` : ""}
      ${f.moisture ? `<span class="stat range-${f.gauge.key}"><span>${measured ? "Bodenindex" : "Rohwert"}</span> ${level}<b>${moistureLabel}</b></span>${!["good","plain"].includes(f.gauge.key) ? `<small class="attention">${e(f.gauge.label)}</small>` : ""}` : ""}
      <span class="drink" title="Zuletzt gegossen">${icon("drop")}${f.water === "Kein Eintrag" ? "Noch kein Gießen" : `<span>Gegossen </span>${f.water}`}</span>
      ${f.due ? `<span class="attention">${icon("clock")} Termin fällig</span>` : ""}
    </span>
  </button>`;
}

function guide(panel, round, focus) {
  const badges = milestones(focus);
  const {active,pending,done} = round;
  const inRound = panel._roundDay === round.today && pending.length;
  const count = `${done}/${active.length}`;
  const more = pending.length && inRound && pending.length>1;
  return `<div class="guide" aria-label="Heutige Einträge">
    <strong>${icon(pending.length ? "book" : "check")}${pending.length ? `${inRound ? "Rundgang" : "Heute"} ${count}` : `Runde komplett · ${count}`}
      <progress class="round-progress" max="${active.length}" value="${done}" aria-label="Heute dokumentiert"></progress></strong>
    <button class="album-link" data-action="album" data-run-id="${e(focus.id)}" aria-label="Album für ${e(plantName(focus))} öffnen">${icon("medal")} Album ${badges.earned}/${badges.goals.length}</button>
    ${more ? `<button data-action="skip-round">Weiter ${icon("arrow")}</button>` : ""}
    ${pending.length ? `<button data-action="${inRound ? "stop-round" : "start-round"}" title="${inRound ? "Rundgang beenden" : "Nacheinander die Pflanzen ohne heutigen Eintrag aufrufen"}">${inRound ? "Beenden" : "Rundgang starten"}${inRound ? "" : icon("arrow")}</button>` : ""}
  </div>`;
}

function lastEvent(f) {
  if (f.due) return `<button type="button" class="last-link due-now" data-action="show-event" data-entry-id="${e(f.due.id)}" data-run-id="${f.id}" data-day="${localDay(f.due.occurred_at)}">${icon("clock")} Fällig · ${e(f.due.text)}</button>`;
  if (f.changed && (!f.latest || Date.parse(f.changed.occurred_at) > Date.parse(f.latest.occurred_at)))
    return `${icon("sprig")} ${e(stageLabel(f.changed.to_stage))} · ${relativeTime(f.changed.occurred_at)}`;
  if (!f.latest) return "Noch kein Eintrag";
  const [glyph,label] = journalKind(f.latest);
  const note = f.latest.text?.trim();
  return `<button type="button" class="last-link" data-action="show-event" data-entry-id="${e(f.latest.id)}" data-run-id="${f.id}" data-day="${localDay(f.latest.occurred_at)}">
    ${icon(glyph)} ${e(note || label)} ${recordedAmount(f.latest)} · ${relativeTime(f.latest.occurred_at)}
  </button>`;
}

function atmosphere(panel) {
  const hour = new Date().getHours();
  const night = hour >= 22 || hour < 6;
  const weather = Object.keys(panel._hass.states || {}).find(id=>id.startsWith("weather.") &&
    !["unknown","unavailable"].includes(panel._hass.states[id]?.state));
  const condition = panel._hass.states[weather]?.state;
  const sky = ["rainy","pouring","lightning-rainy"].includes(condition) ? "rain" :
    ["snowy","snowy-rainy"].includes(condition) ? "snow" : ["cloudy","fog","partlycloudy"].includes(condition) ? "clouds" : "clear";
  return `<div class="scenery ${night ? "sleeping" : ""} sky-${sky}">
    <span class="atmosphere" aria-hidden="true">${night ? icon("moon") : ""}</span>`;
}

function landscape(panel, round, focus) {
  const runs = round.active;
  const f = facts(panel,focus);
  const start = Math.floor(runs.indexOf(focus)/2)*2;
  const party = runs.slice(start,start+2);
  const tent = panel._activeTent();
  const date = new Date().toLocaleDateString("de-DE",{weekday:"short",day:"numeric",month:"long"});
  return `<div class="landscape">
    ${atmosphere(panel)}
      <header class="sky"><div><h1 title="${e(tent?.name || "Mein Zelt")}">${e(tent?.name || "Mein Zelt")}</h1><time>${date}</time></div>${panel._renderTentStrip(tent)}</header>
      <div class="party" data-count="${party.length}">${party.map(run => hud(panel,run,focus,round.pending)).join("")}</div>
    </div>
    ${runs.length > 2 ? `<nav class="selector" aria-label="Pflanze auswählen">${runs.map(run =>
      `<button type="button" data-action="focus-plant" data-run-id="${e(run.id)}" aria-pressed="${run === focus}">${e(plantName(run))} ${round.pending.includes(run) ? "" : icon("check")}</button>`).join("")}</nav>` : ""}
    <article class="console specimen">
      <div class="dialogue">
        <div><h2>${f.name}${f.breeder ? ` <small>· ${f.breeder}</small>` : ""}</h2>
          <div class="latest-line">${lastEvent(f)}</div>
          ${f.change && !f.due && f.change.previous !== f.change.current ? `<small class="change">Rohwert seit Eintrag · ${f.change.previous.toLocaleString("de-DE")} → ${f.change.current.toLocaleString("de-DE")} %</small>` : ""}
          ${f.estimate ? `<small>${f.estimate}</small>` : ""}
        </div>
        <button type="button" class="open-details" data-action="open-run" data-run-id="${f.id}" aria-label="${f.name} öffnen">Details ${icon("arrow")}</button>
      </div>
      ${actions(focus)}
    </article>
    ${guide(panel,round,focus)}
    ${filmstrip(focus)}
  </div>`;
}

export function activityWeek(entries, runId, selected = "") {
  const days = recentDays(entries);
  return `<div class="activity-week">${days.map(({key,date,entries},index) => {
    const kinds = [...new Set(entries.map(entry => journalKind(entry)[0]))];
    return `<button type="button" data-action="day" data-run-id="${e(runId)}" data-day="${key}" class="${index === 6 ? "today" : ""}" aria-pressed="${key === selected}" aria-label="${formatDate(date)}, ${entries.length} Einträge">
      <span>${index === 6 ? "Heute" : date.toLocaleDateString("de-DE",{weekday:"short"}).replace(".","")}</span>
      <b>${date.getDate()}</b><span class="marks">${kinds.slice(0,2).map(icon).join("") || "·"}</span></button>`;
  }).join("")}</div>`;
}

export function followUp(entry) {
  const details = entry.details;
  if (!Number.isFinite(Date.parse(details?.follow_up_at))) return "";
  const done = details.follow_up_done_at;
  return `<button type="button" class="quiet due" data-action="follow-up" data-entry-id="${e(entry.id)}">${icon(done ? "check" : "clock")}${done ? `Erledigt am ${e(formatDate(done))} · Wieder öffnen` : `${e(formatDate(details.follow_up_at,true))} · Erledigen`}</button>`;
}

export function daily(panel) {
  const rows = journalRows(panel._state);
  const round = dailyRound(panel._state.runs);
  const focus = round.active.find(r => r.id === panel._selectedRunId) || round.active[0];
  const previous = !focus && panel._state.runs.slice().sort((a,b)=>Date.parse(runEnd(b))-Date.parse(runEnd(a)))[0];
  const upcoming = rows.filter(({entry}) => !entry.details?.follow_up_done_at && Number.isFinite(Date.parse(entry.details?.follow_up_at)))
    .sort((a,b) => Date.parse(a.entry.details.follow_up_at) - Date.parse(b.entry.details.follow_up_at));
  return `<section class="tent-overview">
    ${focus ? panel._renderReturn() || panel._renderSunday(focus) : ""}
    ${focus ? `<div class="plant-gallery">${landscape(panel,round,focus)}</div>` :
      `<div class="landscape empty-scene">${atmosphere(panel)}<header class="sky"><div><h1>${e(panel._activeTent()?.name || "Mein Zelt")}</h1></div>${panel._renderTentStrip()}</header>
      <article class="welcome">${buddy(0,"young")}<div><h2>${previous ? "Was wächst als Nächstes?" : "Deine erste Pflanze"}</h2>
      <p>${previous ? "Starte neu oder übernimm die Angaben aus deinem letzten Lauf." : "Ein Name und ein Begleiter reichen zum Start."}</p>
      <div class="welcome-actions"><button class="primary" data-action="open-create">${icon("plus")} Pflanze anlegen</button>
      ${previous ? `<button class="secondary" data-action="reuse-run" data-run-id="${e(previous.id)}">${icon("sprig")} ${e(plantName(previous))} als Vorlage</button>` :
      `<button class="secondary" data-action="open-setup">${icon("inspect")} Sensoren einrichten</button>`}</div>
      ${previous ? `<button class="quiet" data-action="navigate" data-screen="archive">Archiv (${panel._state.runs.length}) ${icon("arrow")}</button>` : ""}</div></article></div></div>`}
    ${upcoming.length ? `<section class="upcoming"><h2>Wiedervorlage</h2>${upcoming.map(({entry,runs}) => `<div>
      <button class="revisit-entry" data-action="show-event" data-entry-id="${e(entry.id)}" data-run-id="${e(runs[0]?.id || "")}" data-day="${localDay(entry.occurred_at)}">
        ${runs[0] ? plantAvatar(panel,runs[0]) : icon("home")}
        <span><b>${e(runs.map(plantName).join(", ") || panel._activeTent()?.name)}</b><small>${e(entry.text)}</small></span>
      </button>${followUp(entry)}</div>`).join("")}</section>` : ""}
    ${focus ? `<section class="week"><header><h2>${e(plantName(focus))} · 7 Tage</h2>
      <ui-button data-part-key="report-${e(focus.id)}"><button type="button" class="quiet week-button" data-action="week" data-run-id="${e(focus.id)}">${icon("book")} Wochenrückblick</button></ui-button><button class="quiet" data-action="all-entries" data-run-id="${e(focus.id)}">Journal ${icon("arrow")}</button></header>
      ${activityWeek(focus.journal_entries,focus.id)}</section>` : ""}
  </section>`;
}

export function album(panel, run) {
  const {days,goals,earned} = milestones(run);
  const index = companionIndex(panel,run);
  const seen = new Set((run.stage_history || []).map(event => growthArt(event.to_stage)));
  const current = growthArt(currentStage(run));
  const plan = stagePlan(run);
  return `<div class="dialog-layer"><button class="modal-backdrop" data-action="close-dialog" aria-label="Schließen"></button>
    <section class="modal collection" role="dialog" aria-modal="true" aria-label="Pflanzenalbum">
      <header><div><span class="overline">Album · ${days} Journaltage</span><h2 title="${e(plantName(run))}">${e(plantName(run))}</h2></div>${panel._dialogClose()}</header>
      <div class="album-body">
      ${!current ? `<p class="custom-stage">Eigene Phase · ${e(currentStage(run))}</p>` : ""}
      <div class="evolution panorama">${[["seed","Keimung"],["young","Sämling"],["leaves","Wachstum"],["bloom","Blüte"],["jar","Ernte"]].map(([key,title]) => {
        const target = plan.find(stage => growthArt(stage) === key);
        const change = target && current !== key;
        const tag = change ? "button" : "div";
        return `<${tag} ${change ? `type="button" data-action="select-stage" data-stage="${e(target)}" title="Zu ${e(stageLabel(target))} wechseln"` : ""}
          class="${current === key ? "now" : seen.has(key) ? "seen" : "later"}">${buddy(index,key)}<b>${title}</b><small>${current === key ? "Aktuell" : seen.has(key) ? "Erlebt" : "Vorschau"}</small></${tag}>`;
      }).join("")}</div>
      <p class="album-tip">Tippe auf eine Phase aus deinem Plan, um den Wechsel zu prüfen.</p>
      <div class="achievements"><h3>${icon("medal")} Abzeichen · ${earned} von ${goals.length}</h3>
      <p>Jeder Journaltag zählt einmal. Pausen kosten dich nichts.</p>
      <div>${goals.map(goal=>`<div class="achievement ${goal.earned ? "earned" : ""}">
        ${icon(goal.glyph)}<div><b>${goal.title}</b><small>${goal.label}</small>
          <progress max="${goal.goal}" value="${Math.min(goal.count,goal.goal)}" aria-label="${goal.title}"></progress></div>
        <strong>${goal.earned ? icon("check") : `${goal.count}/${goal.goal}`}</strong>
      </div>`).join("")}</div></div>
      </div>
      <footer><button class="secondary" data-action="edit-plant">Begleiter wählen</button><button class="primary" data-action="open-run" data-run-id="${e(run.id)}">Zum Lauf ${icon("arrow")}</button></footer>
    </section></div>`;
}
