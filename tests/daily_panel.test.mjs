import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bindingPeriods, chartPath, chartStats, harvestEstimate, journalRows, normalizeState, recentDays,
  gaugeReading, gaugeSummary, growthAt, growthArt, milestones, bindingIssue, sensorProblem, dailyRound, careSummary, journalKind, recordedAmount, moistureChange,
} from "../custom_components/plantrun/www/plantrun-panel-domain.js";
import { PlantRunApi } from "../custom_components/plantrun/www/plantrun-panel-api.js";

test("the week crosses month boundaries and a shared entry counts only once", () => {
  const state = normalizeState({
    runs:[{id:"a"},{id:"b"}],
    journal_entries:[
      {id:"shared",run_ids:["a","b"],occurred_at:"2026-03-30T14:00"},
      {id:"tent",run_ids:[],occurred_at:"2026-04-01T10:00"},
      {id:"future",run_ids:["a"],occurred_at:"2026-04-01T15:00"},
    ],
  });
  const rows = journalRows(state);
  assert.equal(rows.length,3);
  assert.equal(rows.find(row => row.entry.id === "shared").runs.length,2);
  const days = recentDays(rows.map(row => row.entry),new Date("2026-04-01T12:00"));
  assert.equal(days[0].key,"2026-03-26");
  assert.deepEqual(days.map(day => day.entries.length),[0,0,0,0,1,0,1]);
});

test("binding periods stop at archive and exclude assignments after the run", () => {
  const at = day => new Date(Date.UTC(2026,1,day)).toISOString();
  const binding = (entity_id, start, end) => ({metric_type:"temperature",entity_id,
    started_at:at(start),ended_at:end && at(end)});
  const run = {planted_at:at(2),ended_at:at(8),status:"archived",
    bindings:[binding("old",1,4),binding("new",4,8)]};
  const tent = {bindings:[binding("tent",1),binding("later",10)]};
  const periods = bindingPeriods(run,tent,"temperature");
  assert.deepEqual(periods.map(p=>[p.entity_id,p.from,p.until]),[
    ["new",Date.parse(at(4)),Date.parse(at(8))],
    ["tent",Date.parse(at(2)),Date.parse(at(8))],
    ["old",Date.parse(at(2)),Date.parse(at(4))],
  ]);
});

test("statistics retain a brief spike and the plot uses elapsed time", async () => {
  const rows = Array.from({length:2000},(_,i) => ({
    state:i === 317 ? "99" : "10", last_changed:new Date((i+1)*1000).toISOString(),
  }));
  rows.push({state:"unknown",last_changed:new Date(1000).toISOString()});
  const api = new PlantRunApi({callApi: async () => [rows]});
  const points = await api.getRecorderHistory("sensor.soil",0,2000000);
  assert.equal(chartStats(points).maximum,99);
  assert.ok(chartPath(points).includes(" 5.0"));
  assert.ok(chartPath([points[0],points[200],points[1000]],100).includes("L20.0 "));
  assert.equal(chartStats(await api.getRecorderHistory("sensor.soil",400000,600000)).maximum,10);
});

test("a flowering duration alone never sets an end from planting", () => {
  const duration = {minimum_days:40,maximum_days:50,meaning:"flowering",start_event:"flowering"};
  assert.equal(harvestEstimate({planted_at:"2026-01-01",duration}),"Noch keine Schätzung");
});

test("rounds ignore future events, archived runs and entries from yesterday", () => {
  const now = new Date("2026-03-30T12:00");
  const entry = (time,kind="water") => ({occurred_at:time,entry_type:kind});
  const runs = [
    {id:"old",status:"archived",journal_entries:[]},
    {id:"a",journal_entries:[entry("2026-03-30T13:00"),entry("2026-03-29T23:59","Water")]},
    {id:"b",journal_entries:[entry("2026-03-30T00:01","inspect")]},
  ];
  const round = dailyRound(runs,now);
  assert.equal(round.done,1);
  assert.deepEqual(round.pending.map(r=>r.id),["a"]);
  assert.equal(careSummary(runs[1],now).water.occurred_at,"2026-03-29T23:59");
});

test("care reminders use the earliest outstanding due time", () => {
  const run = {journal_entries:[10,8,7,17].map(hour => ({
    occurred_at:"2026-03-28T15:00",
    details:{follow_up_at:new Date(2026,2,30,hour).toISOString(),
      follow_up_done_at:hour===7 ? "2026-03-30T07:15" : null},
  }))};
  assert.equal(careSummary(run,new Date(2026,2,30,12)).due,run.journal_entries[1]);
  assert.equal(careSummary(run,new Date(2026,2,30,6)).due,undefined);
});

test("amounts stay optional and photos keep their journal context", () => {
  const entry = {entry_type:"Water",details:{amount:45},attachments:[{}]};
  assert.equal(journalKind(entry)[0],"drop");
  assert.equal(recordedAmount(entry),"");
  entry.details.amount_ml=125;
  assert.equal(recordedAmount(entry),"125 ml");
  entry.entry_type="free_text";
  assert.equal(recordedAmount(entry),"");
  assert.equal(journalKind(entry)[0],"camera");
});

test("moisture changes use only matching snapshots with a current binding and matching units", () => {
  const stamp = "2026-03-30T11:00:00Z";
  const time = Date.parse(stamp);
  const binding = {entity_id:"sensor.x",from:time-20000,until:time+80000};
  const latest = {occurred_at:stamp,sensor_snapshot:{captured_at:stamp,"sensor.x":"54.5 %"}};
  const live = {raw:"43",value:"43 %"};
  const compare = () => moistureChange(binding,latest,live,time+80000);
  assert.deepEqual(compare(),{previous:54.5,current:43});
  binding.from = time + 1;
  assert.equal(compare(),null);
  binding.from = time;
  latest.sensor_snapshot["sensor.x"]="25 °C";
  assert.equal(compare(),null);
  latest.sensor_snapshot["sensor.x"]="54 %";
  latest.occurred_at = "2026-03-28T11:00:00Z";
  assert.equal(compare(),null);
});

test("growth follows actual stage history, including custom and backward switches", () => {
  const run = {current_stage:"Sonderphase",stage_history:[
    {to_stage:"Germination",occurred_at:"2026-07-01"},
    {to_stage:"Sämling",occurred_at:"2026-07-03"},
    {to_stage:"Flowering",occurred_at:"2026-08-03"},
    {to_stage:"Vegetative",occurred_at:"2026-08-04"},
    {to_stage:"Sonderphase",occurred_at:"2026-08-05"},
  ]};
  assert.equal(growthAt(run),"leaves");
  assert.equal(growthAt(run,"2026-06-30"),"neutral");
  assert.equal(growthAt(run,"2026-07-01"),"seed");
  assert.equal(growthAt(run,"2026-07-18"),"young");
  assert.equal(growthAt(run,"2026-08-03"),"bloom");
  assert.equal(growthArt("Harvested"),"jar");
  assert.equal(growthArt("Blüte"),"bloom");
});

test("badges count distinct days without streaks and ignore future events", () => {
  const run={journal_entries:["2026-01-05","2026-01-05","2026-06-06","2027-01-01"].map(day=>({
    occurred_at:day+"T13:00",attachments:[{id:"a"},{id:"b"}],
  }))};
  const album=milestones(run,new Date("2026-10-10"));
  assert.equal(album.days,2);
  assert.equal(album.photos,3);
  assert.equal(album.earned,2);
});

test("sensor checks separate tent readings, proxy loops and incompatible units", () => {
  const entity=(unit,device_class)=>({state:"0",attributes:{unit_of_measurement:unit,device_class}});
  const id="sensor.soil";
  const soil=entity("%","moisture");
  assert.equal(sensorProblem("soil_moisture",id,soil),"");
  assert.ok(sensorProblem("humidity",id,soil));
  assert.ok(sensorProblem("energy",id,entity("W","power")));
  assert.equal(sensorProblem("power",id,entity("W","power")),"");
  assert.ok(sensorProblem("power",id,entity("kWh","energy")));
  assert.ok(sensorProblem("soil_moisture","sensor.battery",entity("%","battery")));
  assert.equal(sensorProblem("conductivity",id,entity("µS/cm","conductivity")),"");
  const b={metric_type:"soil_moisture",entity_id:id,owner_type:"tent"};
  assert.equal(bindingIssue(b,{runs:[]},{[id]:soil}),"Gemeinsamer Zeltwert");
  b.owner_type="plant";
  const state={runs:[{bindings:[b]},{bindings:[b]}]};
  assert.match(bindingIssue(b,state,{[id]:soil}),/Mehreren/);
  state.runs[1].status="archived";
  assert.equal(bindingIssue(b,state,{[id]:soil}),"");
  soil.attributes.binding_id="abc";
  soil.attributes.run_id="xyz";
  assert.ok(sensorProblem("soil_moisture",id,soil));
});

test("a green status requires valid assigned readings, matching units and limits", () => {
  const b={metric_type:"humidity"};
  const live=state=>({state,attributes:{unit_of_measurement:"%"}});
  const read=value=>gaugeReading(b,live(value),"");
  assert.equal(read("40").key,"good");
  assert.equal(read("70").key,"good");
  assert.equal(read("71").label,"Zu hoch");
  assert.equal(read("0").label,"Zu niedrig");
  assert.equal(read("unavailable").key,"fault");
  assert.equal(read("65").point,65);
  b.target = {minimum:10,maximum:30,unit:"%"};
  assert.equal(read("25").key,"good");
  assert.equal(gaugeSummary([read("25"),read("50")]).key,"out");
  assert.equal(gaugeSummary([read("25"),read("unknown")]).key,"out");
  b.target.unit="°C";
  assert.equal(read("25").key,"fault");
  b.target={};
  assert.equal(read("25").key,"plain");
  assert.equal(gaugeSummary([read("25")]).key,"plain");
});
