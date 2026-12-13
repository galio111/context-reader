// Run against a local production build with a fixture owner and an in-memory todo store.
import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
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
const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
const dayAfter=n=>new Date(Date.parse(today+"T12:00:00Z")+86400000*n).toISOString().slice(0,10);
snapshot.state.categories=["课程学业","科研实验"];
snapshot.state.tasks.push(...["准备实验报告","整理文献","确认汇报进度","提交课堂练习"].map((title,i)=>({
  ...task,id:"focus-"+i,title,category:i%2?"科研实验":"课程学业",date:today,created:today,estimateMinutes:15*(i+1)
})),{...task,id:"weekly",title:"整理讨论提纲",date:dayAfter(2),estimateMinutes:60},{...task,id:"habit",title:"每日单词",daily:true,date:today});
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
  page.on("pageerror",error=>console.error("Browser error:",error.message));
  page.on("response",r=>{if(r.status()>=400 && r.url().includes("/_next/"))console.error("Asset status",r.status(),new URL(r.url()).pathname)});
  await page.route("**/api/auth/session",route=>route.fulfill({json:{account:{authenticated:false,usage:[]}}}));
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
  const nav=page.getByRole("navigation",{name:"清单范围"});
  const navigate=async name=>nav.getByRole("button",{name:new RegExp("^"+name)}).first().click();
  await navigate("今天");
  const focus=page.locator(".td-focus");
  const focusRows=focus.locator("[data-order-id]");
  assert.equal(await focusRows.count(),3);
  const ids=()=>focusRows.evaluateAll(rows=>rows.map(row=>row.dataset.orderId));
  const before=await ids();
  await focusRows.first().focus();await page.keyboard.press("Alt+ArrowDown");
  await page.waitForFunction(id=>document.querySelector(".td-focus [data-order-id]")?.dataset.orderId===id,before[1]);
  const ordered=await ids();
  const finishedTitle=snapshot.state.tasks.find(t=>t.id===ordered[0]).title;
  await focus.getByRole("checkbox").first().click();
  await focusRows.nth(2).waitFor({state:"detached"});
  assert.deepEqual(await ids(),ordered.slice(1));
  assert.equal(await page.locator(".td-agenda").getByText(finishedTitle,{exact:true}).count(),0);
  await page.getByRole("button",{name:"撤销",exact:true}).click();
  await focusRows.nth(2).waitFor();
  assert.deepEqual(await ids(),ordered);
  await focus.getByRole("button",{name:"锁定计划"}).click();
  await focus.getByRole("button",{name:"解锁计划"}).waitFor();
  await focus.getByRole("checkbox").first().click();
  await focus.getByRole("checkbox").nth(2).waitFor({state:"detached"});
  await page.goto(base+"/todo");await page.getByRole("button",{name:"解锁计划"}).waitFor();
  assert.equal(await focus.getByRole("checkbox").count(),2);
  assert.equal(await focus.getByRole("checkbox",{checked:true}).count(),0);
  assert.deepEqual(snapshot.state.focusPlan.ids,ordered);
  await nav.locator(".td-show-more").click();await navigate("已完成");
  await page.locator(".td-past").filter({hasText:finishedTitle}).waitFor();
  await navigate("今天");
  const output=process.env.TODO_SCREENSHOTS;
  if(output)await mkdir(output,{recursive:true});
  const device=await page.context().newCDPSession(page);
  for(const mobile of [false,true]){
    await device.send("Emulation.setTouchEmulationEnabled",{enabled:mobile});
    await page.setViewportSize(mobile?{width:390,height:844}:{width:1440,height:960});
    for(const theme of ["day","night"]){
      await page.evaluate(v=>document.documentElement.dataset.contextTheme=v,theme);
      await navigate("今天");
      assert.ok(await focus.isVisible());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(output)await page.screenshot({path:output+"/"+(mobile?"mobile":"desktop")+"-"+theme+"-today.png"});
      await navigate("未来30天");
      assert.equal(await page.locator(".td-board section").count(),30);
      assert.equal(await page.getByLabel("计划天数").count(),0);
      assert.equal(await page.locator(".td-board section").last().getAttribute("data-day"),dayAfter(29));
      assert.equal(await page.locator(".td-board").getByText(finishedTitle,{exact:true}).count(),0);
      await page.getByRole("button",{name:"时间轴",exact:true}).click();
      assert.equal(await page.locator(".td-timeline section").count(),30);
      assert.equal(await page.locator(".td-timeline").getByText(finishedTitle,{exact:true}).count(),0);
      await page.getByRole("button",{name:"看板",exact:true}).click();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(output)await page.screenshot({path:output+"/"+(mobile?"mobile":"desktop")+"-"+theme+"-week.png"});
    }
  }
  await device.send("Emulation.setTouchEmulationEnabled",{enabled:false});
  await page.setViewportSize({width:1440,height:960});
  const board=page.locator(".td-board"), weekly=board.locator(".td-week-entry",{hasText:"整理讨论提纲"});
  await weekly.dragTo(board.locator('[data-day="'+dayAfter(1)+'"]').first(),{sourcePosition:{x:8,y:8},targetPosition:{x:24,y:20}});
  await page.waitForFunction(day=>document.querySelector('[data-day="'+day+'"]')?.textContent.includes("整理讨论提纲"),dayAfter(1));
  assert.equal(snapshot.state.tasks.find(t=>t.id==="weekly").date,dayAfter(2));
  assert.equal(snapshot.state.tasks.find(t=>t.id==="weekly").planDate,dayAfter(1));
  assert.equal(await weekly.count(),2);
  await weekly.first().getByRole("checkbox").click();
  await weekly.first().waitFor({state:"detached"});
  assert.equal(snapshot.state.history.filter(h=>h.key==="weekly@once").length,1);
  await page.getByRole("button",{name:"时间轴",exact:true}).click();
  assert.equal(await page.locator(".td-timeline").getByText("整理讨论提纲",{exact:true}).count(),0);
  await page.getByRole("button",{name:"撤销",exact:true}).click();
  await page.locator(".td-timeline .td-week-entry").filter({hasText:"整理讨论提纲"}).nth(1).waitFor();
  await navigate("今天");await navigate("未来30天");await board.waitFor();
  assert.equal(await board.locator("section").count(),30);
  await page.getByRole("button",{name:"向后翻看"}).click();
  await page.waitForFunction(()=>document.querySelector(".td-board").scrollLeft>0);
  await page.getByRole("button",{name:"今天",exact:true}).last().click();
  await page.waitForFunction(()=>document.querySelector(".td-board").scrollLeft===0);
  await navigate("收集箱");await page.getByRole("button",{name:"编辑「测试勾选」"}).click();
  await page.getByLabel("计划执行日期").fill(today);await page.getByRole("button",{name:"1小时",exact:true}).click();
  await page.getByRole("button",{name:"保存修改"}).click();await navigate("今天");
  await page.getByRole("checkbox",{name:"完成「测试勾选」"}).waitFor();
  await page.getByRole("button",{name:"编辑「测试勾选」"}).click();
  await page.getByLabel("截止日期",{exact:true}).fill(dayAfter(-1));
  await page.getByRole("button",{name:"保存修改"}).click();
  await page.getByRole("button",{name:"编辑「测试勾选」"}).click();
  await page.getByRole("button",{name:"截止延到明天"}).click();
  await page.waitForFunction(()=>!document.querySelector(".td-inline"));
  const postponed=snapshot.state.tasks.find(t=>t.id==="checkbox");
  assert.equal(postponed.date,dayAfter(1));assert.equal(postponed.deadlineHistory.at(-1).from,dayAfter(-1));
  const more=()=>nav.locator(".td-show-more").click();
  await more();
  await page.getByRole("button",{name:"待办设置",exact:true}).click();
  await page.getByLabel("可用于待办的分钟数").fill("60");
  await page.getByRole("button",{name:"保存设置"}).click();
  await page.getByRole("dialog").waitFor({state:"hidden"});
  assert.equal(snapshot.state.settings.dailyMinutes,60);
  await navigate("灵感池");
  await page.getByLabel("记一个想法…").fill("探索材料");
  await page.getByRole("button",{name:"添加",exact:true}).click();
  await page.getByText("探索材料",{exact:true}).click();
  await page.getByLabel("来源或链接").fill("https://example.org");
  await page.getByRole("button",{name:"转为项目"}).click();
  await page.getByText("已转为项目",{exact:true}).waitFor();
  assert.equal(snapshot.state.ideas.length,0);
  await more();await navigate("项目");
  await page.locator("summary").filter({hasText:"探索材料"}).click();
  await page.getByLabel("添加子任务").fill("整理样品");
  await page.getByLabel("添加子任务").press("Enter");
  await page.getByRole("button",{name:"专注「整理样品」"}).click();
  await page.getByRole("button",{name:"开始计时"}).click();
  await page.getByRole("button",{name:"停止并记录"}).click();
  await page.getByRole("button",{name:"关闭专注"}).click();
  await more();await navigate("习惯");
  await page.locator("summary").filter({hasText:"每日单词"}).click();
  await page.getByRole("button",{name:"编辑「每日单词」"}).click();
  await page.getByLabel("频率").selectOption("weekly");
  await page.getByLabel("目标次数").fill("3");
  await page.getByRole("button",{name:"保存修改"}).click();
  await page.getByText("每周 3 次",{exact:true}).waitFor();
  await more();await navigate("周回顾");
  await page.getByRole("heading",{name:"下周安排"}).waitFor();
  console.log("Idea conversion, project task, focus, recurrence and weekly review passed.");
  console.log("Completed rows hidden across dates, focus undo and history, 30-day board, keyboard reordering, drag, estimates, inbox scheduling and day/night responsive layouts passed.");
  console.log("Single click saved once, including recovery after an unreadable body. Undo and access checks passed.");
} finally {
  await browser?.close();
  app.kill();
  backend.close();
}
