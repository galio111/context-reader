// Run against a local production build with a fixture owner and an in-memory todo store.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createServer} from "node:http";
import {createRequire} from "node:module";
import {setTimeout as delay} from "node:timers/promises";

const {chromium} = createRequire(process.env.PLAYWRIGHT_PACKAGE || import.meta.url)("playwright");
const task = {id:"checkbox", title:"测试勾选", category:"", date:"", time:"", created:"2026-12-12",
  daily:false, lead:0, missed:"skip", priority:""};
let snapshot = {revision:7, state:{version:1, categories:[], tasks:[task], history:[],
  settings:{emailEnabled:false,emailAddress:"",learnDefaults:true,defaultMissed:"skip",remindMinutes:60,allDayTime:"18:00"}}};
snapshot.state.history = Array.from({length:240}, (_, i) => ({
  key:i+"@once",taskId:String(i),title:"已有完成记录".repeat(6),category:"",daily:false,occ:task.created,finished:1
}));
const backend = createServer(async (req,res) => {
  const url = new URL(req.url,"http://localhost");
  res.setHeader("content-type","application/json");
  if (url.pathname === "/auth/v1/user") return res.end(JSON.stringify({id:"bfe3f945-e2b6-4104-9d47-20413df49a30",aud:"authenticated"}));
  if (url.pathname === "/rest/v1/rpc/personal_todo_owner_active") return res.end("true");
  if (url.pathname === "/rest/v1/personal_todo_workspace") {
    if (req.method === "PATCH") {
      assert.equal(url.searchParams.get("revision"), "eq."+snapshot.revision);
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      assert.ok(bytes.length > 50_000);
      snapshot = JSON.parse(bytes.toString());
    }
    return res.end(JSON.stringify([snapshot]));
  }
  res.end("[]");
});
await new Promise(resolve => backend.listen(0,"127.0.0.1",resolve));
const base = "http://127.0.0.1:3587";
const app = spawn(process.execPath,["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","3587"],{
  env:{...process.env, PORT:"3587", SUPABASE_URL:"http://127.0.0.1:"+backend.address().port,
    SUPABASE_SERVICE_ROLE_KEY:"fixture".repeat(8)},stdio:"ignore"
});
let browser;
try {
  for (let i=0; ; i++) {
    if (app.exitCode !== null || i>150) throw Error("Local app failed to start");
    if ((await fetch(base+"/api/todo").catch(()=>null))?.status === 401) break;
    await delay(100);
  }
  const headers = {cookie:"context_reader_access=local-test",origin:base,"content-type":"application/json"};
  const refused = await fetch(base+"/api/todo",{method:"PUT",headers:{...headers,origin:"https://example.org"},body:"{}"});
  assert.equal(refused.status,403);
  const broken = await fetch(base+"/api/todo",{method:"PUT",headers,body:'{"revision":'});
  assert.equal(broken.status,400);
  assert.equal((await broken.json()).code,"invalid_todo_body");
  browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
  const page = await browser.newPage();
  await page.context().addCookies([{name:"context_reader_access",value:"local-test",url:base}]);
  await page.goto(base+"/todo?view=all");
  const checkbox = page.getByRole("checkbox",{name:"完成「测试勾选」"});
  for (const retry of [false,true]) {
    let writes = 0;
    await page.route("**/api/todo", route => {
      if (route.request().method()==="PUT" && ++writes===1 && retry)
        return route.fulfill({status:400,contentType:"application/json",body:JSON.stringify({code:"invalid_todo_body"})});
      return route.continue();
    });
    await checkbox.click();
    await page.getByText("已完成「测试勾选」",{exact:true}).waitFor();
    assert.equal(snapshot.state.history.filter(h=>h.key==="checkbox@once").length,1);
    assert.equal(writes,retry?2:1);
    await page.unroute("**/api/todo");
    await page.getByRole("button",{name:"撤销",exact:true}).click();
    await checkbox.waitFor();
    assert.equal(snapshot.state.history.filter(h=>h.key==="checkbox@once").length,0);
  }
  console.log("Single click saved once, including recovery after an unreadable body. Undo and access checks passed.");
} finally {
  await browser?.close();
  app.kill();
  backend.close();
}
