import test from "node:test";
import assert from "node:assert/strict";
import { healthSeries, shanghaiDay, trendPeriod } from "../lib/healthTrends";
import { dotHealthReport, dotSleepDay } from "../lib/dotHealth";
import { visibleGroup } from "../lib/dotArchive";
import { personalRoute } from "../lib/personalRoutes";

const end="2026-12-06", asOf=new Date("2026-12-05T16:15:00Z");
test("calendar windows do not zero-fill missing days, duplicate sleep or average ordinal grades",()=>{
  assert.equal(shanghaiDay(asOf),end);
  const series=healthSeries(end,14,[
    {day:"2026-11-29",metrics:{steps:1000,sleepSecs:14400}},
    {day:"2026-12-05",metrics:{steps:0,sleepSecs:25200,sleepQuality:2,floorsClimbed:4,FloorsClimbed:4}},
    {day:end,metrics:{steps:400,sleepQuality:3,sleepSecs:0}},
  ],[{wake_day:"2026-12-05",asleep_minutes:410,started_at:null,ended_at:null,source:"huawei-manual"}],
  [{day:end,kind:"Walk",metrics:{distance:1250,moving_time:1200}},{day:end,kind:"Walk",metrics:{}}],{sleep:true,health:true});
  const r=trendPeriod(series,7), find=(key:string)=>r.metrics.find(m=>m.key===key)!;
  assert.deepEqual(r.period,{from:"2026-11-30",through:end,calendarDays:7});
  assert.equal(find("steps").current.mean,200);assert.equal(find("steps").changeInMean,-800);
  assert.equal(find("steps").current.observedDays,2);assert.equal(find("steps").current.missingDays,5);
  assert.equal(find("sleepMinutes").current.mean,410);assert.equal(find("sleepMinutes").previous.mean,240);
  assert.equal(find("sleepMinutes").unit,"分钟");assert.deepEqual(find("sleepQuality").current.distribution,{"2":1,"3":1});
  assert.equal(find("sleepQuality").current.mean,null);assert.equal(find("floorsClimbed").current.mean,4);
  assert.deepEqual(r.workouts.current.distanceKm,{value:1.25,measuredActivities:1});assert.equal(r.workouts.current.recordedActivities,2);
});
test("Dot summaries read only permitted sources, aggregate dates and retain separate legacy detail permissions",async t=>{
  const previous=[process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY];
  process.env.SUPABASE_URL="http://127.0.0.1";process.env.SUPABASE_SERVICE_ROLE_KEY="fixture";
  t.after(()=>{for(const [i,k] of ["SUPABASE_URL","SUPABASE_SERVICE_ROLE_KEY"].entries()){
    if(previous[i]===undefined) delete process.env[k];else process.env[k]=previous[i];
  }});
  const seen:string[]=[];
  t.mock.method(globalThis,"fetch",async(input:RequestInfo|URL)=>{
    const url=new URL(String(input)),name=url.pathname.split("/").pop()!;seen.push(name);
    assert.equal(url.searchParams.get("owner_id"),"eq.fixture");
    assert.doesNotMatch(url.searchParams.get("select") || "",/raw|file_data|token|route/);
    if(name==="personal_watch_days") return Response.json([{day:end,metrics:{steps:120,sleepSecs:3600,avgSleepingHR:55,DeepSleep:900,LightSleep:0,REMSleep:900,sleepScore:80,restingHR:60,unknown:123}}]);
    if(name==="personal_sleep_totals")return Response.json([{wake_day:end,asleep_minutes:60}]);
    return Response.json([]);
  });
  const off={owner_id:"fixture",include_sleep:false,include_health:false};
  assert.equal(await dotHealthReport(off,7,asOf),null);assert.deepEqual(seen,[]);
  const summary={...off,include_health_summary:true};
  assert.equal(visibleGroup("wellness",summary),false);assert.equal(visibleGroup("workouts",summary),false);
  const health=await dotHealthReport(summary,7,asOf);assert.deepEqual(health?.metrics.map(m=>m.key),["steps","restingHR"]);
  assert.equal(seen.some(n=>n.startsWith("personal_sleep")),false);
  assert.ok(health && !("days" in health));assert.ok(!JSON.stringify(health).includes("unknown"));
  seen.length=0;
  const sleep=await dotHealthReport({...off,include_sleep:true},7,asOf);
  assert.deepEqual(new Set(sleep?.metrics.map(m=>m.key)),new Set(["sleepMinutes","sleepScore","deepSleepMinutes","lightSleepMinutes","remSleepMinutes"]));
  assert.equal(sleep?.latestSleepStageDay,end);assert.ok(sleep && !("workouts" in sleep));
  assert.equal(seen.includes("personal_watch_activities"),false);
  const daily = await dotSleepDay({...off,include_sleep:true},end,asOf);
  assert.equal(daily?.startedAt,null);
  assert.deepEqual(daily?.measurements.map(m=>[m.key,m.value]),[
    ["sleepMinutes",60],["sleepScore",80],["deepSleepMinutes",15],["lightSleepMinutes",0],["remSleepMinutes",15],
  ]);
  assert.equal(await dotSleepDay(summary,end,asOf),null);
  assert.equal(personalRoute("/dots/health","GET"),"self");
});
