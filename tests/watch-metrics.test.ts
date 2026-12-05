import test from "node:test";
import assert from "node:assert/strict";
import {readWatchRows,shiftWatchDay,watchDay} from "../lib/watchMetrics";
import {validWatchExport,watchChunkSize} from "../lib/watchExport";
import {visibleGroup} from "../lib/dotArchive";
test("preserve zero readings and original data, skip model-only rows and unavailable activities",()=>{
  const day="2026-12-05",sleep={id:day,LightSleep:0,sleepSecs:18000,extraSensor:[1,2]},activity={id:"i25",type:"Walk",start_date_local:day+"T14:00:00",distance:0,location_city:"private"};
  const r=readWatchRows([{id:"2026-12-04",ctl:0,atl:0,steps:null},sleep],[activity,activity,{...activity,id:"i26",source:"STRAVA"}],"2026-12-01",day);
  assert.equal(r.days.length,1);assert.equal(r.days[0].metrics.LightSleep,0);assert.deepEqual(r.days[0].raw.extraSensor,[1,2]);
  assert.equal(r.workouts.length,1);assert.deepEqual(r.workouts[0].metrics,{distance:0});assert.equal(r.workouts[0].raw.location_city,"private");
  assert.equal(shiftWatchDay("2024-03-01",-1),"2024-02-29");assert.equal(watchDay("2026-02-30"),false);
});
test("health and sleep grants remain independent",()=>{
  const grant={owner_id:"fixture",include_sleep:true,include_health:false};
  assert.ok(visibleGroup("sleep",grant));assert.equal(visibleGroup("wellness",grant),false);assert.equal(visibleGroup("workouts",grant),false);
  assert.ok(visibleGroup("workouts",{...grant,include_sleep:false,include_health:true}));
});
test("validate complete export manifests with small final chunks and safe filenames",()=>{
  const x={filename:"health.zip",chunks:["0".repeat(64),"1".repeat(64)],size:watchChunkSize+1};
  assert.ok(validWatchExport(x));assert.equal(validWatchExport({...x,size:watchChunkSize}),false);
  assert.equal(validWatchExport({...x,filename:"../health.zip"}),false);
  assert.equal(validWatchExport({...x,chunks:["bad","bad"]}),false);
});
