import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { GET } from "../app/dots/experiment/route";

test("experiment JSON requires a grant and keeps pagination scoped to its owner", async t => {
  process.env.SUPABASE_URL="http://127.0.0.1";
  process.env.SUPABASE_SERVICE_ROLE_KEY="fixture";
  let token = "";
  const headers = createRequire(import.meta.url)("next/headers");
  t.mock.method(headers,"cookies",async()=>({get:()=>({value:token})}));
  const get = (query="")=>GET(new Request("https://example.org/dots/experiment"+query));
  assert.equal((await get()).status,401);
  token="dot_"+"a".repeat(43);
  const note="🧪".repeat(24000)+"末段";
  t.mock.method(globalThis,"fetch",async(input:RequestInfo|URL)=>{
    const url=new URL(String(input));
    if(url.pathname.endsWith("/personal_dot_grants")) return Response.json([{owner_id:"owner"}]);
    if(url.pathname.endsWith("/personal_todo_owner_active")) return Response.json(true);
    assert.ok(url.pathname.endsWith("/personal_experiment_log"));
    assert.equal(url.searchParams.get("owner_id"),"eq.owner");
    return Response.json([{revision:7,blocks:[],edits:{},note}]);
  });
  assert.equal((await get("?offset=-1")).status,400);
  const first=await get("?owner_id=another");
  assert.match(first.headers.get("cache-control")!,/no-store/);
  const page=await first.json();
  assert.equal(page.next,"/dots/experiment?offset=3");
  const last=await (await get("?offset=3")).json();
  assert.equal(last.next,null);
  assert.deepEqual(last.records,[{part:4,parts:4,revision:7,text:"末段"}]);
  assert.equal([...page.records,...last.records].map(row=>row.text).join(""),note);
});
