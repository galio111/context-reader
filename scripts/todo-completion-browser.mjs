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
snapshot.state.tasks.push({...task,id:"late",date:dayAfter(-2),title:"取回打印的资料"});
snapshot.state.events=[{id:"ended",frequency:"once",title:"已过的日程",startDate:dayAfter(-2),endDate:"",startTime:"",endTime:"",weekdays:[],monthDay:1,color:"#345678"}];
snapshot.state.tasks.find(t=>t.id==="focus-2").sortOrder=1;
const pictures=new Map();
const backend = createServer(async (req,res) => {
  const url = new URL(req.url,"http://localhost");
  res.setHeader("content-type","application/json");
  if (url.pathname === "/auth/v1/user") return res.end(JSON.stringify({id:"bfe3f945-e2b6-4104-9d47-20413df49a30",aud:"authenticated"}));
  if (url.pathname === "/rest/v1/rpc/personal_todo_owner_active") return res.end("true");
  if(url.pathname==="/rest/v1/todo_note_images"){
    if(req.method==="POST"){
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      const row=JSON.parse(Buffer.concat(chunks).toString());pictures.set(row.digest,row);
      res.statusCode=201;return res.end();
    }
    return res.end(JSON.stringify([pictures.get(url.searchParams.get("digest").slice(3))]));
  }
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
  const page = await browser.newPage({reducedMotion:"reduce",hasTouch:true});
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
  page.setDefaultTimeout(4500);
  const click=name=>page.getByRole("button",{name,exact:true}).click();
  const note=page.locator("#plan-input");
  const body=async()=>page.locator(".td-agenda").innerText();
  const assertHidden=async()=>assert.doesNotMatch(await page.locator("body").innerText(),/收集箱|优先处理|提前开工|专注|工作量|周回顾/);
  const output=process.env.TODO_SCREENSHOTS;
  if(output)await mkdir(output,{recursive:true});
  const shot=async name=>{
    await assertHidden();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name);
    if(output)await page.screenshot({path:output+"/"+name+".png"});
  };
  const globalInput=page.locator(".td-top #task-input");
  await globalInput.fill("保留草稿");
  await navigate("明天");
  assert.equal(await globalInput.inputValue(),"保留草稿");
  await globalInput.fill("");
  await note.fill("草稿");
  await navigate("今天");await navigate("明天");
  assert.equal(await note.inputValue(),"草稿");
  await note.fill("1. 整理实验记录\n2. 洗衣服\n3. 还书");
  await click("加入明天");
  await page.locator(".td-agenda").getByText("还书",{exact:true}).waitFor();
  await click("从待办中选");
  await page.getByRole("searchbox").fill("讨论");
  await page.getByRole("dialog").getByRole("checkbox").check();
  await click("安排到明天 · 1");
  await page.locator(".td-agenda").getByText("整理讨论提纲",{exact:true}).waitFor();
  assert.equal(snapshot.state.tasks.find(t=>t.id==="weekly").date,dayAfter(2));
  assert.equal(snapshot.state.tasks.find(t=>t.id==="weekly").planDate,dayAfter(1));
  await navigate("今天");
  assert.doesNotMatch(await body(),/还书|洗衣服|整理实验记录|讨论提纲/);
  await note.fill("整理桌面");
  await note.press("Enter");
  await page.locator(".td-agenda").getByText("整理桌面",{exact:true}).waitFor();
  await click("从待办中选");
  const picker=page.locator(".td-options");
  assert.deepEqual(await picker.locator("h3").allTextContents(),["课程学业","科研实验","未分类"]);
  assert.match(await picker.locator("label").first().innerText(),/确认汇报进度/);
  for(const name of ["取回打印的资料","准备实验报告","整理桌面"]){
    const input=picker.getByRole("checkbox",{name:new RegExp(name)});
    assert.ok(await input.isChecked());assert.ok(await input.isDisabled());
  }
  await shot("today-picker");
  await click("取消");
  await click("✓ 记已做");
  await note.fill("洗澡");
  await click("记为完成");
  await click("洗澡 · 1 次");
  await page.getByText("洗澡 · 2 次",{exact:true}).waitFor();
  assert.equal(snapshot.state.history.filter(h=>h.activity).length,2);
  assert.equal(snapshot.state.tasks.filter(t=>t.title==="洗澡").length,0);
  await page.locator(".td-notice button").click();
  await page.getByText("洗澡 · 1 次",{exact:true}).waitFor();
  await navigate("习惯");
  await page.getByLabel("新习惯类型").selectOption("optional");
  await page.getByLabel("新习惯名称").fill("散步");
  await click("添加");
  await click("散步，改为必做");
  await click("散步，改为选做");
  await page.getByRole("button",{name:"散步，改为必做"}).waitFor();
  await navigate("今天");
  assert.match(await body(),/还剩 7 项/);
  await page.getByRole("checkbox",{name:"完成「散步」"}).click();
  await page.getByText("已完成「散步」",{exact:true}).waitFor();
  assert.match(await body(),/还剩 7 项/);
  await page.locator(".td-notice button").click();
  await page.getByRole("checkbox",{name:"完成「散步」"}).waitFor();
  await navigate("灵感池");
  await page.getByLabel("记一个灵感…").fill("用照片记录季节变化");
  await click("添加");
  const toggleCollection=async title=>{
    await page.getByRole("checkbox",{name:"完成「"+title+"」"}).click();
    await page.locator(".td-done summary").click();
    const undo=page.getByRole("checkbox",{name:"恢复「"+title+"」"});
    assert.ok(await undo.isChecked());
    await undo.click();
    await page.getByRole("checkbox",{name:"完成「"+title+"」"}).waitFor();
    assert.ok(!snapshot.state.history.some(h=>h.title===title));
  };
  await toggleCollection("用照片记录季节变化");
  await page.locator(".td-collection summary").first().click();
  await page.locator('.td-collection input[type="file"]').setInputFiles("public/lanyard/lanyard.png");
  await page.waitForFunction(()=>document.querySelector('img[alt="备注图片"]')?.naturalWidth>0);
  await click("放大查看备注图片");
  await page.getByRole("dialog",{name:"图片预览"}).waitFor();
  await page.getByRole("dialog",{name:"图片预览"}).getByText("关闭").click();
  await click("移到心愿清单");
  await page.getByText("已移到心愿清单",{exact:true}).waitFor();
  await navigate("心愿清单");
  await page.locator(".td-collection summary").first().click();
  await page.waitForFunction(()=>document.querySelector('img[alt="备注图片"]')?.naturalWidth>0);
  await page.locator(".td-collection textarea").evaluate(async el=>{
    const blob=await (await fetch("/lanyard/card-atlas.webp")).blob();
    const data=new DataTransfer();data.items.add(new File([blob],"paste.webp",{type:"image/webp"}));
    el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}));
  });
  await page.waitForFunction(()=>document.querySelectorAll('img[alt="备注图片"]').length===2);
  await page.locator(".td-collection").getByText("保存",{exact:true}).click();
  await page.getByText("已保存",{exact:true}).waitFor();
  assert.equal(snapshot.state.wishes[0].images.length,2);
  await page.getByLabel("想做的事…").fill("沿海骑行");
  await click("添加");
  await page.getByText(/沿海骑行/).first().waitFor();
  await toggleCollection("沿海骑行");
  assert.equal(await nav.getByRole("button",{name:"日历"}).count(),0);
  assert.equal(await page.locator(".td-calendar").getByText("已过的日程").count(),0);
  await page.locator(".td-cell").filter({hasText:"取回打印的资料"}).click();
  assert.doesNotMatch(await body(),/已过的日程/);
  await page.locator(".td-cell[aria-label^=明天]").click();
  await page.locator(".td-agenda").getByText("还书",{exact:true}).waitFor();
  await page.reload();
  await navigate("今天");
  await note.waitFor();
  for(const mobile of [false,true]){
    await page.setViewportSize(mobile?{width:390,height:844}:{width:1280,height:900});
    for(const theme of ["day","night"]){
      const prefix=(mobile?"mobile":"desktop")+"-"+theme+"-";
      await page.evaluate(v=>document.documentElement.dataset.contextTheme=v,theme);
      for(const [name,key] of [["今天","today"],["明天","tomorrow"],["日历","calendar"],["灵感池","ideas"],["心愿清单","wishes"],["习惯","habits"],["全部待办","all"],["已完成","history"]]){
        if(!mobile&&key==="calendar")continue;
        if(mobile&&["习惯","已完成"].includes(name))await navigate("更多");
        await navigate(mobile&&name==="全部待办"?"全部":mobile&&name==="心愿清单"?"心愿":name);await shot(prefix+key);
        assert.ok(await globalInput.isVisible());
        if(key==="all")assert.equal(await page.locator(".td-agenda h1").count(),0);
        if(!mobile){
          const box=await page.locator(".td-calendar").boundingBox(),list=await page.locator(".td-agenda").boundingBox();
          assert.ok(box.x>=list.x+list.width && Math.abs(box.y-list.y)<3,key);
          if(key==="history"){
            await page.mouse.move(410,380);
            await page.mouse.wheel(0,1000);
            await page.waitForFunction(()=>scrollY>500);
            assert.ok((await globalInput.boundingBox()).y>=0);
            assert.ok((await page.locator(".td-calendar").boundingBox()).y>=60);
            await page.evaluate(()=>window.scrollTo(0,0));
          }
        }else assert.equal(await page.locator(".td-calendar").isVisible(),key==="calendar");
        if(key==="tomorrow"){
          await click("从待办中选");await shot(prefix+"picker");await click("取消");
        }
        if(key==="today"){
          await click("编辑「每日单词」");await shot(prefix+"edit");await page.keyboard.press("Escape");
          await click("✓ 记已做");await shot(prefix+"activity");
        }
      }
    }
  }
  await navigate("心愿");
  await toggleCollection("沿海骑行");
  await navigate("今天");
  await page.getByRole("checkbox",{name:"完成「散步」"}).click();
  await page.getByText("已完成「散步」",{exact:true}).waitFor();
  await navigate("更多");await navigate("习惯");
  page.once("dialog",d=>d.dismiss());
  await click("删除习惯「散步」");
  assert.ok(snapshot.state.tasks.some(t=>t.title==="散步"));
  page.once("dialog",d=>d.accept());
  await click("删除习惯「散步」");
  await page.getByText("已删除习惯「散步」",{exact:true}).waitFor();
  await page.reload();await navigate("今天");
  assert.ok(!snapshot.state.tasks.some(t=>t.title==="散步"));
  assert.ok(snapshot.state.history.some(h=>h.title==="散步"));
  await click("短期每天");
  await note.fill("复习高数\n背考纲");
  await page.getByLabel("短期结束日期").fill(dayAfter(2));
  await shot("mobile-short-daily");
  await click("添加每天的任务");
  const math=page.getByRole("checkbox",{name:"完成「复习高数」"});
  await math.click();
  await page.getByText("已完成「复习高数」",{exact:true}).waitFor();
  assert.equal(snapshot.state.history.find(h=>h.title==="复习高数").occ,today);
  await navigate("明天");
  await math.waitFor();
  assert.ok(!await math.isChecked());
  await click("编辑「复习高数」");
  await page.getByLabel("重复至（含当天）").fill(dayAfter(1));
  await click("保存修改");await page.getByText("已保存修改").waitFor();
  assert.equal(snapshot.state.tasks.find(t=>t.title==="复习高数").dailyUntil,dayAfter(1));
  await navigate("更多");await navigate("习惯");
  assert.doesNotMatch(await body(),/复习高数|背考纲/);
  await navigate("全部");
  await page.locator("#task-input").fill("今天复习力学");
  await page.locator("#task-input").press("Enter");
  const capture=page.locator("#capture-dialog");
  await capture.getByRole("combobox",{name:"重复",exact:true}).selectOption("short");
  await capture.getByLabel("重复至（含当天）").fill(dayAfter(4));
  await capture.locator(".tc-save").click();
  await capture.waitFor({state:"hidden"});
  assert.equal(snapshot.state.tasks.find(t=>t.title.includes("复习力学")).dailyUntil,dayAfter(4));
  await page.reload();await navigate("今天");await note.waitFor();
  assert.doesNotMatch(await body(),/复习高数/);
  assert.match(await body(),/背考纲/);
  const rollover=async offset=>{
    await page.clock.setFixedTime(new Date(dayAfter(offset)+"T00:05:00+08:00"));
    await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await navigate("今天");
  };
  await rollover(1);
  await math.click();
  await math.waitFor({state:"detached"});
  assert.deepEqual(snapshot.state.history.filter(h=>h.title==="复习高数").map(h=>h.occ).sort(),[today,dayAfter(1)]);
  await rollover(2);
  assert.doesNotMatch(await body(),/复习高数/);
  assert.match(await body(),/背考纲/);
  await rollover(3);
  assert.doesNotMatch(await body(),/复习高数|背考纲/);
  console.log("Saved once on retry, undo, multiline plan, existing deadlines, optional habits, repeat history, ideas, wishes, calendar, mobile and desktop both themes passed.");
} finally {
  await browser?.close();
  app.kill();
  backend.close();
}
