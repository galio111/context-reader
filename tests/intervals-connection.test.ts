import test from "node:test";
import assert from "node:assert/strict";
import { connectSleep, disconnectSleep, runSleepSync, sleepConnectionStatus } from "../lib/intervalsSleepServer";

test("verify before replacing a key, pull wellness and activities, and stop after disconnect",async()=>{
  const previous=global.fetch, url=process.env.SUPABASE_URL, service=process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_URL="http://localhost:39999";process.env.SUPABASE_SERVICE_ROLE_KEY="isolated-fixture-value";
  const owner="11111111-1111-4111-8111-111111111111", key="fixture-only-intervals-key";
  const day=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  let binding:Record<string,unknown>|null=null,imports=0,calls=0,denied=false;
  global.fetch=async(input, init)=>{
    const u=new URL(String(input));const json=(d:unknown)=>Response.json(d);
    if(u.hostname==="intervals.icu") {
      calls++;assert.match(u.pathname,/^\/api\/v1\/athlete\/0\/(wellness|activities)$/);
      assert.equal(new Headers(init?.headers).get("authorization"),"Basic "+Buffer.from("API_KEY:"+key).toString("base64"));
      return denied?new Response(null,{status:401}):json(u.pathname.endsWith("/activities")?[]:[{id:day,sleepSecs:25200,steps:0}]);
    }
    if(u.pathname.endsWith("/personal_todo_owner_active"))return json(true);
    if(u.pathname.endsWith("/personal_watch_activities"))return json([]);
    if(u.pathname.endsWith("/apply_personal_watch_sync")){
      const d=JSON.parse(String(init?.body));assert.equal(d.p_binding,binding?.binding_id);
      if(!d.p_error){assert.deepEqual(d.p_rows,[{day,minutes:420}]);assert.deepEqual(d.p_days,[{day,metrics:{steps:0,sleepSecs:25200},raw:{id:day,sleepSecs:25200,steps:0}}]);imports++;}
      return json(true);
    }
    assert.equal(u.pathname,"/rest/v1/personal_sleep_connections");
    if(init?.method==="POST"){binding=JSON.parse(String(init.body));assert.ok(!JSON.stringify(binding).includes(key));return new Response(null,{status:201});}
    if(init?.method==="DELETE"){binding=null;return new Response(null,{status:204});}
    if(u.searchParams.get("select")==="last_checked,last_error")return json(binding?[{last_checked:null,last_error:null}]:[]);
    return json(binding?[binding]:[]);
  };
  try{
    assert.deepEqual(await connectSleep(owner,key),{connected:true,count:1,days:1,workouts:0});
    assert.deepEqual(await runSleepSync(owner),{connected:true,count:1,days:1,workouts:0});
    denied=true;await assert.rejects(connectSleep(owner,key));assert.equal(imports,2);
    await assert.rejects(runSleepSync(owner));assert.ok(await sleepConnectionStatus(owner));
    await disconnectSleep(owner);assert.equal(await sleepConnectionStatus(owner),null);
    const before=calls;assert.equal((await runSleepSync()).connected,false);assert.equal(calls,before);
  }finally{
    global.fetch=previous;
    if(url===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=url;
    if(service===undefined)delete process.env.SUPABASE_SERVICE_ROLE_KEY;else process.env.SUPABASE_SERVICE_ROLE_KEY=service;
  }
});
