export const METRICS = Object.freeze([
  { key: "soil_moisture", label: "Bodenfeuchte", icon: "mdi:water-percent", unit: "%" },
  { key: "temperature", label: "Temperatur", icon: "mdi:thermometer", unit: "°C" },
  { key: "humidity", label: "Luftfeuchte", icon: "mdi:water-outline", unit: "%" },
  { key: "light", label: "Licht", icon: "mdi:white-balance-sunny", unit: "lx" },
  { key: "conductivity", label: "Leitfähigkeit", icon: "mdi:flash-outline", unit: "mS/cm" },
  { key: "power", label: "Leistung", icon: "mdi:flash-outline", unit: "W" },
  { key: "energy", label: "Energie", icon: "mdi:lightning-bolt-outline", unit: "kWh" },
]);

export const DEFAULT_STAGES = Object.freeze([
  "Germination",
  "Seedling",
  "Vegetative",
  "Flowering",
  "Harvested",
]);

export const ENTRY_TYPES = Object.freeze([
  ["free_text", "Freitext", "mdi:text"],
  ["water", "Gießen", "mdi:watering-can-outline"],
  ["stage_change", "Phase ändern", "mdi:timeline-clock-outline"],
  ["inspect", "Prüfen", "mdi:magnify"],
  ["harvest", "Ernten", "mdi:basket-outline"],
]);

const array = (value) => (Array.isArray(value) ? value : []);
const id = (value) => String(value ?? "");

function normalizeBinding(binding) {
  const owner = binding?.owner_type || binding?.owner || "";
  return {
    ...binding,
    owner_type: owner === "run" ? "plant" : owner,
  };
}

function uniqueBindings(bindings) {
  return bindings.map(normalizeBinding).filter((binding, index, all) => {
    const key = id(binding?.id) || `${binding?.owner_type}:${binding?.metric_type}:${binding?.entity_id || binding?.sensor_id}`;
    return all.findIndex((candidate) => {
      const candidateKey = id(candidate?.id) || `${candidate?.owner_type}:${candidate?.metric_type}:${candidate?.entity_id || candidate?.sensor_id}`;
      return candidateKey === key;
    }) === index;
  });
}

export function normalizeState(payload) {
  const source = payload?.state && typeof payload.state === "object" ? payload.state : payload || {};
  const topLevelBindings = array(source.sensor_bindings);
  const tents = array(source.tents).map((tent) => ({
    ...tent,
    bindings: uniqueBindings([
      ...array(tent?.bindings),
      ...topLevelBindings.filter((binding) => {
        const owner = binding?.owner_type || binding?.owner;
        return owner === "tent" && id(binding?.owner_id) === id(tent?.id);
      }),
    ]),
  }));
  const plants = array(source.plants);
  const entries = array(source.journal_entries);
  const runs = array(source.runs).map((rawRun) => {
    const run = { ...rawRun };
    // A Run owns exactly one plant. Embedded records let early schema adapters
    // expose the same interface before all callers use top-level collections.
    const plant = plants.find((item) => id(item?.id) === id(run.plant_id)) || run?.plant || null;
    const journalEntries = entries
      .filter((entry) => array(entry?.run_ids).map(id).includes(id(run.id)) || id(entry?.run_id) === id(run.id))
      .concat(array(run?.journal_entries))
      .filter((entry, index, all) => all.findIndex((candidate) => id(candidate?.id) === id(entry?.id)) === index)
      .sort((a, b) => Date.parse(b?.occurred_at || b?.created_at || 0) - Date.parse(a?.occurred_at || a?.created_at || 0));
    const bindings = uniqueBindings([
      ...array(run?.bindings),
      ...array(plant?.bindings),
      ...topLevelBindings.filter((binding) => {
        const owner = binding?.owner_type || binding?.owner;
        return ["run", "plant"].includes(owner) && id(binding?.owner_id) === id(run?.id);
      }),
    ]);
    return { ...run, plant, bindings, journal_entries: journalEntries };
  });
  const activeTentId = id(source.active_tent_id || tents[0]?.id);
  return {
    ...source,
    tents,
    plants,
    runs,
    journal_entries: entries,
    active_tent_id: activeTentId,
  };
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function dateTimeLocal(value = new Date()) {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return "";
  const local = new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export function toIso(value) {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : new Date().toISOString();
}

export function formatDate(value, withTime = false) {
  if (!value) return "Noch nicht erfasst";
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return String(value);
  return parsed.toLocaleString("de-DE", withTime
    ? { dateStyle: "medium", timeStyle: "short" }
    : { day: "2-digit", month: "short", year: "numeric" });
}

export function daysSince(value, end = new Date()) {
  const startTime = Date.parse(value);
  const endTime = new Date(end).getTime();
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime)) return 0;
  return Math.max(0, Math.floor((endTime - startTime) / 86400000));
}

export function runName(run) {
  return String(run?.friendly_name || run?.name || run?.nickname || run?.plant?.nickname || run?.plant?.name || "Unbenannter Lauf");
}

export function plantName(run) {
  return String(run?.nickname || run?.plant?.nickname || run?.plant?.name || run?.friendly_name || run?.name || "Unbenannte Pflanze");
}

export function cultivarName(run) {
  const strain = run?.plant?.strain || run?.strain;
  return String(
    (typeof strain === "string" ? strain : strain?.name)
      || run?.plant?.cultivar?.name
      || run?.cultivar?.name
      || "Strain nicht erfasst",
  );
}

export function breederName(run) {
  const strain = run?.plant?.strain || run?.strain;
  return String(
    (typeof strain === "object" ? strain?.breeder : "")
      || run?.plant?.breeder
      || run?.plant?.cultivar?.breeder
      || run?.cultivar?.breeder
      || run?.breeder
      || "",
  );
}

export function currentStage(run) {
  return String(
    run?.current_stage
      || run?.stage
      || array(run?.stage_events).at(-1)?.stage
      || array(run?.phases).at(-1)?.name
      || "Germination",
  );
}

export function stagePlan(run) {
  const configured = array(run?.stage_plan || run?.phase_plan || run?.base_config?.phase_plan);
  const plan = configured.length ? configured.map((stage) => typeof stage === "string" ? stage : stage?.name).filter(Boolean) : [...DEFAULT_STAGES];
  const active = currentStage(run);
  if (!plan.some((stage) => stage.toLowerCase() === active.toLowerCase())) plan.unshift(active);
  return plan;
}

export function recordedStages(run) {
  return new Set([
    ...array(run?.stage_history).map((event) => event?.to_stage || event?.stage),
    ...array(run?.stage_events).map((event) => event?.stage || event?.to_stage),
  ].filter(Boolean).map((stage) => String(stage).toLowerCase()));
}

export function isArchived(run) {
  return Boolean(run?.archived_at || ["archived", "ended", "completed"].includes(String(run?.status || "").toLowerCase()));
}

export function runStart(run) {
  return run?.planted_at || run?.planted_date || run?.start_time || run?.created_at;
}

export function runEnd(run) {
  return run?.ended_at || run?.archived_at || run?.end_time || new Date().toISOString();
}

export function durationRange(run) {
  const duration = run?.duration || run?.plant?.duration || run?.plant?.strain?.duration || run?.cultivar?.duration || {};
  const minimum = Number(duration?.min_days ?? duration?.minimum_days ?? run?.harvest_estimate?.min_days);
  const maximum = Number(duration?.max_days ?? duration?.maximum_days ?? run?.harvest_estimate?.max_days);
  if (Number.isFinite(minimum) || Number.isFinite(maximum)) {
    const low = Number.isFinite(minimum) ? minimum : maximum;
    const high = Number.isFinite(maximum) ? maximum : minimum;
    return { minimum: low, maximum: high, label: `${low}–${high} Tage` };
  }
  const legacy = Number(run?.base_config?.target_days);
  return Number.isFinite(legacy) ? { minimum: legacy, maximum: legacy, label: `${legacy} Tage` } : null;
}

export function harvestEstimate(run) {
  const explicit = run?.harvest_estimate || run?.plant?.harvest_estimate || {};
  if (explicit?.from || explicit?.to) return `${formatDate(explicit.from || explicit.to)} bis ${formatDate(explicit.to || explicit.from)}`;
  const duration = run?.plant?.strain?.duration || run?.duration || run?.plant?.duration || run?.cultivar?.duration;
  // Flowering-only and unknown start events do not describe the whole run.
  if (duration && (!/seed.to.harvest|samen bis ernte|total|gesamt|cycle/i.test(duration.meaning)
      || !/^(seed|planting|sowing|aussaat|samen|pflanzung)$/i.test(duration.start_event))) return "Noch keine Schätzung";
  const range = durationRange(run);
  const start = Date.parse(runStart(run));
  if (!range || !Number.isFinite(start)) return "Noch keine Schätzung";
  return `${formatDate(start + range.minimum * 86400000)} bis ${formatDate(start + range.maximum * 86400000)}`;
}

export function bindingsFor(run, tent) {
  return uniqueBindings([
    ...array(run?.bindings),
    ...array(run?.plant?.bindings).map((binding) => ({ ...binding, owner_type: binding?.owner_type || "plant" })),
    ...array(tent?.bindings).map((binding) => ({ ...binding, owner_type: binding?.owner_type || "tent" })),
  ]);
}

export function bindingForMetric(run, tent, metric) {
  const periods = bindingPeriods(run, tent, metric);
  return periods.find(period => isArchived(run) || !period.ended_at) || null;
}

export function entityIdFor(binding) {
  return String(binding?.entity_id || binding?.sensor_id || "");
}

export function metricDefinition(metric) {
  return METRICS.find((item) => item.key === metric) || METRICS[0];
}

export function targetFor(run, metric) {
  const stage = currentStage(run);
  const targets = run?.targets || run?.stage_targets || run?.plant?.targets || {};
  const value = targets?.[stage]?.[metric] || targets?.[stage.toLowerCase()]?.[metric] || targets?.[metric] || null;
  if (!value) return null;
  const minimum = Number(value.minimum ?? value.min);
  const maximum = Number(value.maximum ?? value.max);
  return Number.isFinite(minimum) && Number.isFinite(maximum) ? { minimum, maximum } : null;
}

export function chartStats(points) {
  let minimum = Infinity, maximum = -Infinity, sum = 0, count = 0, current;
  for (const point of array(points)) {
    if (!Number.isFinite(point.value)) continue;
    current = point.value;
    minimum = Math.min(minimum, current);
    maximum = Math.max(maximum, current);
    sum += current;
    count++;
  }
  return count ? { minimum, maximum, average: sum / count, current } : null;
}

export function chartPath(points, width = 720, height = 220) {
  if (points.length < 2) return "";
  const {minimum, maximum} = chartStats(points);
  const start = Date.parse(points[0].timestamp);
  const span = Date.parse(points.at(-1).timestamp) - start;
  if (span <= 0) return "";
  // Only reduce the drawn path. Keep both extrema of each pixel column.
  const columns = new Map();
  points.forEach((point,index) => {
    const x = Math.floor(width * (Date.parse(point.timestamp) - start) / span);
    const column = columns.get(x) || [index,index];
    if (point.value < points[column[0]].value) column[0] = index;
    if (point.value > points[column[1]].value) column[1] = index;
    columns.set(x,column);
  });
  const indices = new Set([0,...Array.from(columns.values()).flat(),points.length - 1]);
  return [...indices].sort((a,b) => a-b).map(i => {
    const x = width * (Date.parse(points[i].timestamp) - start) / span;
    const y = maximum === minimum ? height / 2 : 5 + (height - 10) * (maximum - points[i].value) / (maximum - minimum);
    return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(" ");
}

export function bindingPeriods(run, tent, metric) {
  const start = Date.parse(runStart(run));
  const end = Date.parse(runEnd(run));
  return bindingsFor(run, tent)
    .filter(b => b.metric_type === metric)
    .map(b => ({
      ...b,
      from: Math.max(start, b.started_at ? Date.parse(b.started_at) : start),
      until: Math.min(end, b.ended_at ? Date.parse(b.ended_at) : end),
    }))
    .filter(b => b.from <= b.until)
    .sort((a, b) => b.until - a.until || Number(a.owner_type === "tent") - Number(b.owner_type === "tent"));
}

export const localDay = value => dateTimeLocal(value).slice(0, 10);

export function stageLabel(stage) {
  return new Map([
    ["Germination", "Keimung"], ["Seedling", "Sämling"], ["Vegetative", "Wachstum"],
    ["Flowering", "Blüte"], ["Harvested", "Geerntet"],
  ]).get(stage) || stage;
}

export function recentDays(entries, now = new Date()) {
  const days = new Map();
  for (let offset = 6; offset >= 0; offset--) {
    const date = new Date(now);
    date.setDate(now.getDate() - offset);
    const key = localDay(date);
    days.set(key, { key, date, entries: [] });
  }
  for (const entry of entries) {
    if (Date.parse(entry.occurred_at) <= now.getTime()) days.get(localDay(entry.occurred_at))?.entries.push(entry);
  }
  return [...days.values()];
}

export function journalRows(state) {
  const byId = new Map(state.journal_entries.map(entry => [entry.id, { entry, runs: [] }]));
  for (const run of state.runs) {
    for (const entry of run.journal_entries) {
      if (!byId.has(entry.id)) byId.set(entry.id, { entry, runs: [] });
      byId.get(entry.id).runs.push(run);
    }
  }
  return [...byId.values()].sort((a, b) => Date.parse(b.entry.occurred_at) - Date.parse(a.entry.occurred_at));
}

// A round is derived from dated journal facts. No daily flags or streaks are stored.
export function dailyRound(runs, now = new Date()) {
  const active = runs.filter(run => !isArchived(run));
  const today = localDay(now);
  const pending = active.filter(run => !run.journal_entries.some(entry =>
    Date.parse(entry.occurred_at) <= now.getTime() && localDay(entry.occurred_at) === today));
  return {active, pending, done:active.length - pending.length, today};
}

export function careSummary(run, now = new Date()) {
  const entries = run.journal_entries.filter(entry => Date.parse(entry.occurred_at) <= now.getTime());
  const water = entries.find(entry => entry.entry_type?.toLowerCase() === "water");
  const latest = entries[0];
  const changed = array(run.stage_history).filter(event => Date.parse(event.occurred_at) <= now.getTime()).at(-1);
  const due = run.journal_entries.filter(entry => !entry.details?.follow_up_done_at &&
    Date.parse(entry.details?.follow_up_at) <= now.getTime())
    .sort((a,b) => Date.parse(a.details.follow_up_at) - Date.parse(b.details.follow_up_at))[0];
  return {water, latest, changed, due};
}

export function journalKind(entry) {
  const type = entry.entry_type?.toLowerCase() || "free_text";
  const picture = entry.attachments?.length > 0;
  if (type === "free_text" && picture) return ["camera", "Foto"];
  const kinds = new Map([
    ["water", ["drop","Gegossen"]], ["inspect", ["inspect","Geprüft"]],
    ["stage_change", ["sprig","Phasenwechsel"]], ["planting", ["sprig","Gepflanzt"]],
    ["harvest", ["archive","Ernte"]], ["lighting", ["sun","Licht"]],
  ]);
  return kinds.get(type) || ["pen", type === "free_text" ? "Notiz" : entry.entry_type];
}

export function recordedAmount(entry) {
  const ml = entry?.details?.amount_ml;
  return entry?.entry_type?.toLowerCase() === "water" && Number.isFinite(ml) && ml > 0
    ? `${ml.toLocaleString("de-DE")} ml` : "";
}

// Compare just the last recorded snapshot with a current reading of the same
// plant sensor. A reassignment, missing unit or backdated capture breaks the link.
export function moistureChange(binding, latest, live, now = Date.now()) {
  const snapshot = latest?.sensor_snapshot;
  const time = Date.parse(snapshot?.captured_at);
  const eventTime = Date.parse(latest?.occurred_at);
  if (!binding || !Number.isFinite(time) || time > now || !Number.isFinite(eventTime)
      || Math.abs(time - eventTime) > 5 * 60000 || time < binding.from || time > binding.until) return null;
  const old = String(snapshot[entityIdFor(binding)] || "").trim();
  if (!/^\d+(?:[.,]\d+)?\s*%$/.test(old) || !live?.value?.endsWith("%")) return null;
  const previous = parseFloat(old.replace(",","."));
  const current = Number(live.raw);
  if (!Number.isFinite(current) || previous > 100 || current < 0 || current > 100) return null;
  return {previous, current};
}

// The illustration follows recorded phase changes, never an age estimate.
const stageArt = new Map([
  ["germination","seed"],["keimung","seed"],["samen","seed"],["seed","seed"],
  ["seedling","young"],["sämling","young"],["saemling","young"],["keimling","young"],
  ["vegetative","leaves"],["vegetativ","leaves"],["wachstum","leaves"],["veg","leaves"],
  ["flowering","bloom"],["blüte","bloom"],["bluete","bloom"],["blütephase","bloom"],["flower","bloom"],
  ["harvested","jar"],["geerntet","jar"],["ernte","jar"],["harvest","jar"],
  ["drying","jar"],["trocknung","jar"],["curing","jar"],
]);

export function growthArt(stage) {
  return stageArt.get(String(stage || "").trim().toLowerCase());
}

export function growthAt(run, at) {
  if (!at && growthArt(currentStage(run))) return growthArt(currentStage(run));
  const until = at ? Date.parse(at) : Infinity;
  for (const event of array(run.stage_history).slice().reverse()) {
    const art = growthArt(event.to_stage);
    if (art && Date.parse(event.occurred_at) <= until) return art;
  }
  return "neutral";
}

export function milestones(run, now = new Date()) {
  const logged = run.journal_entries.filter(entry => Date.parse(entry.occurred_at) <= now.getTime());
  const days = new Set(logged.map(entry => localDay(entry.occurred_at))).size;
  const photos = logged.filter(entry => entry.attachments?.length).length;
  const stages = new Set(array(run.stage_history).filter(event => Date.parse(event.occurred_at) <= now.getTime()).map(event => event.to_stage)).size;
  const goals = [
    ["book","Tagebuchstart","Erster Journaltag",days,1],
    ["camera","Schnappschuss","Ein Eintrag mit Foto",photos,1],
    ["sprig","Wandel","Zwei Phasen erlebt",stages,2],
    ["sun","Wochenblatt","7 Tage dokumentiert",days,7],
    ["camera","Zeitreise","5 Einträge mit Foto",photos,5],
    ["archive","Chronik","30 Tage dokumentiert",days,30],
  ].map(([glyph,title,label,count,goal]) => ({glyph,title,label,count,goal,earned:count>=goal}));
  return {days,photos,goals,earned:goals.filter(goal=>goal.earned).length};
}

const sensorUnits = {
  temperature:["°c","°f","k"], soil_moisture:["%"], humidity:["%"],
  light:["lx","lux","klx"], power:["w","kw"], energy:["kwh","wh","mwh"], conductivity:["μs/cm","ms/cm","s/m"],
};
const deviceClasses = {
  temperature:"temperature", humidity:"humidity", soil_moisture:"moisture",
  power:"power", energy:"energy", light:"illuminance", conductivity:"conductivity",
};

export function sensorProblem(metric, id, entity) {
  if (!entity) return "Quelle fehlt";
  const attrs = entity.attributes || {};
  if (!id.startsWith("sensor.") || (attrs.binding_id && attrs.run_id)) return "Originalsensor wählen";
  const unit = String(attrs.unit_of_measurement || "").toLowerCase().replace("µ","μ");
  if (entity.state == null || ["unavailable","unknown",""].includes(String(entity.state).trim())) return "Nicht verfügbar";
  if (!Number.isFinite(Number(entity.state))) return "Kein Messwert";
  const device = attrs.device_class;
  const name = (id + " " + (attrs.friendly_name || "")).toLowerCase();
  if (metric === "soil_moisture") {
    if (/battery|batterie|akku/.test(name)) return "Sensortyp prüfen";
    if (device && !["moisture","voltage"].includes(device)) return "Sensortyp prüfen";
    if (!["%","mv","v","adc","raw","count","counts","","ratio","cb","kpa","m³/m³","m3/m3","vwc","% vwc","%vwc"].includes(unit)) return "Einheit prüfen";
    if (unit === "%" && (Number(entity.state) < 0 || Number(entity.state) > 100)) return "Außerhalb 0–100 %";
    if (device === "voltage" && !["v","mv"].includes(unit)) return "Einheit prüfen";
    if (unit !== "%") return "";
  } else if (!sensorUnits[metric]?.includes(unit)) return "Einheit prüfen";
  if (device && device !== deviceClasses[metric]) return "Sensortyp prüfen";
  if (!device && unit === "%") {
    if (/battery|batterie|akku/.test(name)) return "Sensortyp prüfen";
    const soil = /moisture|boden|soil|substrat/.test(name);
    if ((metric === "humidity" && soil) || (metric === "soil_moisture" && !soil && /humidity|luftfeucht/.test(name))) return "Sensortyp prüfen";
  }
  return "";
}

export function bindingIssue(binding, state, entities) {
  const id = entityIdFor(binding);
  const issue = sensorProblem(binding.metric_type, id, entities[id]);
  if (issue) return issue;
  if (!["soil_moisture","conductivity"].includes(binding.metric_type)) return "";
  if (binding.owner_type === "tent") return "";
  if (state.runs.filter(run => !isArchived(run) && run.bindings.some(b => !b.ended_at && entityIdFor(b) === id)).length > 1)
    return "Mehreren Pflanzen zugeordnet";
  return "";
}

// A starting profile, not a plant-health prediction. User ranges remain tied to
// this exact sensor assignment and unit, so replacing a sensor starts fresh.
export function rangeFor(binding, unit, run = null) {
  if (!binding || binding.metric_type === "energy") return null;
  if (binding.metric_type === "soil_moisture") {
    if (unit !== "Index" || binding.target?.unit !== "Index") return null;
    return binding.target;
  }
  if (binding.target != null) return binding.target.unit === unit ? binding.target : null;
  const phase = run && metricDefinition(binding.metric_type).unit === unit && targetFor(run,binding.metric_type);
  if (phase) return {...phase, unit, phase:true};
  const initial = {
    temperature:unit === "°C" ? [18,28] : unit === "°F" ? [64.4,82.4] : null,
    humidity:unit === "%" ? [40,70] : null,

  }[binding.metric_type];
  return initial ? {minimum:initial[0],maximum:initial[1],unit,initial:true} : null;
}

export function gaugeReading(binding, entity, issue, run = null) {
  const unit = entity?.attributes?.unit_of_measurement || "";
  const value = Number(entity?.state);
  const target = rangeFor(binding,unit,run);
  if (issue || !Number.isFinite(value) || !String(entity?.state ?? "").trim()) {
    return {key:"fault",label:issue || "Kein Wert",target:null};
  }
  if (!target) {
    if (binding?.metric_type === "soil_moisture") return {key:"plain",label:"",target:null};
    return binding?.target?.unit && binding.target.unit !== unit
      ? {key:"fault",label:"Einheit geändert",target:null}
      : {key:"plain",label:"",target:null};
  }
  const {minimum,maximum} = target;
  const span = maximum-minimum;
  const start = ["%","Index"].includes(unit) ? 0 : Math.min(value,minimum-span*.65);
  const end = ["%","Index"].includes(unit) ? 100 : Math.max(value,maximum+span*.65);
  const pct = x => Math.min(100,Math.max(0,100*(x-start)/(end-start)));
  const low = value < minimum;
  const high = value > maximum;
  return {key:low || high ? "out" : "good", label:low ? "Zu niedrig" : high ? "Zu hoch" : "Im Ziel",
    target, left:pct(minimum), right:pct(maximum), point:pct(value)};
}

export function gaugeSummary(gauges) {
  const issues = gauges.filter(g => g.key === "fault").length;
  const outside = gauges.filter(g => g.key === "out").length;
  const caution = gauges.some(g=>g.key === "caution");
  const good = gauges.filter(g => g.key === "good").length;
  if (issues || outside) return {key:"out",label:[
    outside ? `${outside} außerhalb` : "",issues ? `${issues} prüfen` : "",
  ].filter(Boolean).join(" · ")};
  if (caution) return {key:"caution",label:"Messspanne prüfen"};
  return good ? {key:"good",label:`${good} ${good === 1 ? "Wert" : "Werte"} im Ziel`} : {key:"plain",label:"Messwerte"};
}

export function imageSource(src) {
  const name = String(src).startsWith("/media/plantrun/journal/") ? "data-photo-url" : "src";
  return `${name}="${escapeHtml(src)}"`;
}

export function probeScale(points, unit, value) {
  if (points && points.unit !== unit) return {error:"Einheit geändert. Neu kalibrieren."};
  if (!points || !Number.isFinite(points.dry) || !Number.isFinite(points.wet)) return {partial:!!points};
  const {dry,wet,middle} = points;
  const span = wet-dry;
  if (!span) return {error:"Trocken und nass liefern denselben Wert."};
  const mid = (middle-dry)/span;
  if (middle != null && !(mid>0 && mid<1)) return {error:"Der Mittelwert muss zwischen trocken und nass liegen."};
  if (!Number.isFinite(value)) return {};
  const f = (value-dry)/span;
  const scaled = middle == null ? f*100 : f <= mid ? 50*f/mid : 50 + 50*(f-mid)/(1-mid);
  const clipped = f < 0 || f > 1;
  const narrow = unit === "%" && Math.abs(span) < 5;
  const limit = unit === "%" && (value === 0 || value === 100);
  return {
    index: Math.round(Math.max(0,Math.min(100,scaled))*10)/10,
    warning:clipped ? "Außerhalb der Referenzen" : narrow ? "Sehr kleine Messspanne" : limit ? "Sensor am Messanschlag" : "",
  };
}

export function assessSensor(binding, entity, issue, run = null) {
  const unit = entity?.attributes?.unit_of_measurement || "";
  if (binding.metric_type !== "soil_moisture" || issue) return gaugeReading(binding,entity,issue,run);
  const scale = probeScale(binding.calibration,unit,Number(entity.state));
  if (scale.error) return {...scale,key:"fault",label:scale.error,target:null};
  if (scale.index === undefined) {
    if (unit === "%" && Number(entity.state) === 100) return {key:"caution",label:"Am Messanschlag · Rohwert",target:null};
    return {key:"plain",label:scale.partial ? "Ein Messpunkt fehlt" : "Rohwert",target:null};
  }
  const reading = gaugeReading(binding,{state:String(scale.index),attributes:{unit_of_measurement:"Index"}},"");
  if (scale.warning) return {...scale,key:"caution",label:scale.warning,target:null};
  return {...reading,...scale};
}

export function readingSummary(rows, start, end, unit) {
  const values = [];
  let interrupted = false;
  for (const row of rows || []) {
    const stamp = Date.parse(row.last_changed || row.last_updated);
    if (!Number.isFinite(stamp) || stamp > end) continue;
    const sourceUnit = row.attributes?.unit_of_measurement;
    if (sourceUnit != null && sourceUnit !== unit) return null;
    const value = Number(row.state);
    if (!Number.isFinite(value) || !String(row.state ?? "").trim()) {
      interrupted = true;
      continue;
    }
    values.push({stamp,value});
  }
  if (!values.length) return null;
  let min = Infinity, max = -Infinity, monotone = true;
  for (const [i,row] of values.entries()) {
    min = Math.min(row.value,min);
    max = Math.max(row.value,max);
    if (i && row.value < values[i-1].value) monotone = false;
  }
  const complete = !interrupted && values[0].stamp <= start && values.every((v,i)=>!i || v.stamp >= values[i-1].stamp);
  const profile = [];
  if (complete && end > start) {
    let cursor = 0;
    for (let i=0; i<=96; i++) {
      const t=start+(end-start)*i/96;
      while (values[cursor+1]?.stamp <= t) cursor++;
      profile.push(values[cursor].value);
    }
  }
  return {min,max,complete,profile,start,end,delta:complete && monotone && values.length>1 ? max-min : null};
}

export function weekReview(run, anchor, now = new Date()) {
  const monday = new Date(anchor);
  monday.setHours(0,0,0,0);
  monday.setDate(monday.getDate() - (monday.getDay()+6)%7);
  const day = offset => {
    const value = new Date(monday);
    value.setDate(value.getDate()+offset);
    return value;
  };
  const inRange = (stamp, start, end) => Date.parse(stamp)>=start && Date.parse(stamp)<end && Date.parse(stamp)<=now;
  const entries = run.journal_entries.filter(row=>inRange(row.occurred_at,monday,day(7)));
  const photos = run.journal_entries.flatMap(entry=>(entry.attachments || [])
    .filter(photo=>photo.url).map(photo=>({photo,entry,stamp:photo.captured_at || entry.occurred_at})))
    .sort((a,b)=>Date.parse(b.stamp)-Date.parse(a.stamp));
  const history = (run.stage_history || []).filter(event=>inRange(event.occurred_at,monday,day(7)));
  const days = new Set(entries.map(row=>localDay(row.occurred_at)));
  return {
    monday, sunday:day(6), previous:day(-7), next:day(7), days, entries, history,
    lastPhoto:photos.find(item=>inRange(item.stamp,day(-7),monday)),
    photos:photos.filter(item=>inRange(item.stamp,monday,day(7))),
    water:entries.filter(row=>row.entry_type?.toLowerCase()==="water").length,
    start:Math.max(+monday, Date.parse(runStart(run)) || +monday),
    end:Math.min(+now, +day(7)-1, isArchived(run) ? Date.parse(runEnd(run)) || +now : +now),
  };
}

export function weekReadings(rows, start, end, unit) {
  let first, last, count=0;
  for (const row of rows || []) {
    const time = Date.parse(row.last_changed || row.last_updated);
    if (!Number.isFinite(time) || time < start || time > end) continue;
    if (row.attributes?.unit_of_measurement != null && row.attributes.unit_of_measurement !== unit) return null;
    const value = Number(row.state);
    if (!String(row.state ?? "").trim() || !Number.isFinite(value)) continue;
    if (last && time < last.time) return null;
    last = {value,time};
    first ??= last;
    count++;
  }
  return count >= 2 && last.time > first.time ? {first,last,unit} : null;
}

export function comeback(runs, now = new Date()) {
  const active = runs.filter(r=>!isArchived(r));
  if (!active.length) return null;
  let latest = 0;
  for (const run of active) {
    for (const row of [runStart(run), ...run.journal_entries.map(j=>j.occurred_at)]) {
      const t = Date.parse(row);
      if (t <= now && t > latest) latest=t;
    }
  }
  if (!latest || +now-latest < 7*86400000) return null;
  return {last:localDay(latest), key:active.map(r=>r.id).sort().join(".")+"-"+latest};
}
