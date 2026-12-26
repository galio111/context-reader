// Run after npm run build. Only the local fixture service receives these test records.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes, scryptSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";

const require = createRequire(process.env.PLAYWRIGHT_PACKAGE || import.meta.url);
const { chromium } = require("playwright");
const JSZip = createRequire(import.meta.url)("jszip");
const first = "2026-11-21", second = "2026-11-20", third = "2026-11-19";
const olderNote = "找到跨日线索的日记段落";
const dotHeaders = {cookie: "cr_dot_read=dot_" + "A".repeat(43)};
const userId = "bfe3f945-e2b6-4104-9d47-20413df49a30";
const photograph = "a".repeat(64), original = "b".repeat(64);
const image = readFileSync(new URL("../public/lanyard/lanyard.png", import.meta.url));
const sharp = createRequire(import.meta.url)("sharp");
const sample = readFileSync(new URL("../public/lanyard/card-atlas.webp", import.meta.url));
const jpeg = await sharp(sample).jpeg({quality:96}).toBuffer();
// Camera-sized input also exercises large streaming bodies and PNG downsizing.
const camera = await sharp(randomBytes(4000*3000*3),{raw:{width:4000,height:3000,channels:3}})
  .jpeg({quality:92}).toBuffer();
assert.ok(camera.length > 10*1024*1024);
const clipboardImage = await sharp(sample).resize({width:950}).png().toBuffer();
assert.ok(jpeg.length > 473895 && clipboardImage.length > 473895);
const word = await JSZip.loadAsync(readFileSync(new URL("../ops/mainland/journal-word-template.docx",import.meta.url)));
word.file("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + "<w:p/>".repeat(67) + '<w:sectPr/></w:body></w:document>');
const wordBytes = await word.generateAsync({type: "nodebuffer"});
const experimentDoc = {revision: 1, original, edits: {}, note: "样品 C", blocks: [
  {id: "fixture", kind: "text", text: "样品 A 和样品 B", p: 0},
  ...Array.from({length: 65}, (_, p) => ({id: "line-" + p, kind: "text", text: "已有实验观察 " + p, p: p + 1})),
  {id: "photo", kind: "image", file: photograph, p: 66},
]};
let experimentWrite;
const pastedFiles=new Map(), pictureDays=new Map();
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const fixtures = createServer((req, res) => {
  const {pathname: path, searchParams} = new URL(req.url, "http://localhost");
  res.setHeader("content-type", "application/json");
  if (path === "/auth/v1/user") return res.end(JSON.stringify({id: userId, aud: "authenticated"}));
  if (path === "/rest/v1/rpc/personal_todo_owner_active") return res.end("true");
  if (path === "/rest/v1/personal_dot_grants") return res.end(JSON.stringify([{owner_id:userId, include_sleep:true, expires_at:"2099-01-01T00:00:00Z"}]));
  if (path === "/rest/v1/personal_watch_days") return res.end(JSON.stringify([{day:second, metrics:{DeepSleep:5400,LightSleep:0,REMSleep:3600,steps:1234}}]));
  if (path === "/rest/v1/research_nodes") return res.end(JSON.stringify([{id:userId,kind:"paper",name:"测试论文",text:"DOI: 10.1234/test"}]));
  if (path === "/rest/v1/user_data_objects" && searchParams.get("object_key") === "like.reader-lookup:v1:*") {
    return res.end(JSON.stringify([{id:"lookup",word:"fixture-word",sentence:"Fixture sentence."}]));
  }
  if (path === "/rest/v1/personal_journal_days" && searchParams.has("day")) {
    const day=searchParams.get("day").slice(3);
    return res.end(JSON.stringify(pictureDays.has(day)?[pictureDays.get(day)]:[]));
  }
  if (path === "/rest/v1/personal_journal_days") return res.end(JSON.stringify([
    {day:first,blocks:[{id:"b1",kind:"text",text:"被覆盖的旧跨日线索"}],edits:{b1:"修订后的日记正文"},note:""},
    {day:second,blocks:[],edits:{},note:olderNote},
  ]));
  if (path === "/rest/v1/personal_experiment_log") return res.end(JSON.stringify([experimentDoc]));
  if (path === "/rest/v1/rpc/save_personal_experiment") {
    let body = "";
    req.setEncoding("utf8").on("data", chunk => { body += chunk; }).on("end", () => {
      experimentWrite = JSON.parse(body);
      experimentDoc.revision++; experimentDoc.note=experimentWrite.p_note;
      res.end(String(experimentDoc.revision));
    });
    return;
  }
  if (path === "/rest/v1/rpc/insert_journal_picture") {
    let raw="";
    req.setEncoding("utf8").on("data",chunk=>raw+=chunk).on("end",()=>{
      const v=JSON.parse(raw), day=v.p_day;
      for (const [value,mime] of [[v.p_picture,"image/png"],[v.p_word,"application/vnd.openxmlformats-officedocument.wordprocessingml.document"]]) {
        if(!value)continue; const bytes=Buffer.from(value,"base64");pastedFiles.set(hash(bytes),{mime,content:"\\x"+bytes.toString("hex")});
      }
      const doc={day,note:v.p_note,edits:{},original:hash(Buffer.from(v.p_word,"base64")),blocks:v.p_blocks,revision:v.p_revision+1};
      if(day==="experiment") Object.assign(experimentDoc,doc);
      else pictureDays.set(day,doc);
      res.end(String(doc.revision));
    });
    return;
  }
  if (path === "/rest/v1/personal_journal_files") {
    const digest = searchParams.get("digest");
    const file = pastedFiles.get(digest?.slice(3)) ?? (digest === "eq." + photograph ? {mime: "image/png", content: "\\x" + image.toString("hex")}
      : digest === "eq." + original ? {mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", content: "\\x" + wordBytes.toString("hex")}
      : null);
    return res.end(JSON.stringify(file ? [file] : []));
  }
  res.end("[]");
});
await new Promise(resolve => fixtures.listen(0, "127.0.0.1", resolve));
const port = Number(process.env.JOURNAL_BROWSER_TEST_PORT || 3487);
const base = "http://127.0.0.1:" + port;
const salt = Buffer.alloc(16, 1);
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
  env: {...process.env, PORT: String(port), SUPABASE_URL: "http://127.0.0.1:" + fixtures.address().port,
    SUPABASE_SERVICE_ROLE_KEY: "fixture".repeat(8), ADMIN_SESSION_SECRET: "experiment-fixture".repeat(3),
    JOURNAL_PASSWORD_VERIFIER: salt.toString("hex") + ":" + scryptSync("12", salt, 32).toString("hex")},
  stdio: ["ignore", "ignore", "inherit"],
});
let browser;
try {
  for (let n = 0; ; n++) {
    if (app.exitCode !== null || n > 150) throw Error("Local journal test server failed to start");
    if ((await fetch(base + "/api/personal/access").catch(() => null))?.status === 401) break;
    await delay(100);
  }
  const experimentEndpoint = "/api/personal/journal?scope=experiment";
  const ownerHeaders = {cookie: "context_reader_access=local-test"};
  assert.equal((await fetch(base + experimentEndpoint)).status, 401);
  assert.equal((await fetch(base + "/api/personal/journal?day=" + first, {headers: ownerHeaders})).status, 423);
  const experimentData = await fetch(base + experimentEndpoint, {headers: ownerHeaders});
  assert.equal(experimentData.status, 200);
  const {media} = await experimentData.json();
  assert.equal((await fetch(base + media[original])).status, 401);
  const forged = media[original].replace(original, "c".repeat(64));
  assert.equal((await fetch(base + forged, {headers: ownerHeaders})).status, 423);
  const ranged = await fetch(base + media[photograph], {headers: {...ownerHeaders, range: "bytes=0-7"}});
  assert.equal(ranged.status, 206);
  assert.deepEqual(Buffer.from(await ranged.arrayBuffer()), image.subarray(0, 8));
  const foreignSave = await fetch(base + experimentEndpoint, {method: "PUT", headers: {...ownerHeaders, origin: "https://example.com"}});
  assert.equal(foreignSave.status, 403);
  const lockedSearch = {method:"POST", headers:{origin:base,"Content-Type":"application/json"}, body:JSON.stringify({query:"跨日线索"})};
  assert.equal((await fetch(base + "/api/personal/journal/search",lockedSearch)).status,401);
  assert.equal((await fetch(base + "/api/personal/journal/search",{...lockedSearch,headers:{...lockedSearch.headers,...ownerHeaders}})).status,423);
  for (const [section, expected] of [["papers","测试论文"], ["lookups","fixture-word"], ["experiment","样品 C"]]) {
    const url = base + "/dots?section=" + section;
    assert.ok(!(await (await fetch(url)).text()).includes(expected));
    const response = await fetch(url,{headers:dotHeaders});
    assert.equal(response.status,200);
    assert.ok((await response.text()).includes(expected));
  }
  const stageResponse = await fetch(base + "/dots/health?day=" + second,{headers:dotHeaders});
  const stageDay = await stageResponse.json();
  assert.equal(stageResponse.status,200);
  assert.equal(stageDay.stagesReceived,true);
  assert.deepEqual(stageDay.measurements.map(m=>[m.key,m.value]),[["deepSleepMinutes",90],["lightSleepMinutes",0],["remSleepMinutes",60]]);
  browser = await chromium.launch({executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
  for (const width of [1280, 390]) {
    const context = await browser.newContext({viewport: {width, height: 850}, serviceWorkers: "block"});
    await context.addCookies([{name: "context_reader_access", value: "local-test", url: base}]);
    const page = await context.newPage();
    await page.route("**/api/auth/session",route=>route.fulfill({json:{account:{authenticated:false},savedAccounts:[]}}));
    async function menuAction(name) {
      await page.getByLabel("更多操作").click();
      await page.getByRole("button",{name,exact:true}).click();
    }
    async function checkCompactHeader() {
      const header=page.locator("main > header");
      const height=await header.evaluate(h=>h.getBoundingClientRect().height);
      assert.ok(height<=64,"Normal search toolbar height "+height);
      assert.equal(await header.getByRole("button",{name:"保存",exact:true}).count(),0);
    }
    async function pasteImage(target) {
      await context.grantPermissions(["clipboard-read","clipboard-write"]);
      await target.focus();
      await page.evaluate(async png => {
        const blob=new Blob([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],{type:"image/png"});
        await navigator.clipboard.write([new ClipboardItem({"image/png":blob})]);
      },clipboardImage.toString("base64"));
      const response=page.waitForResponse(r=>r.url().includes("/journal/image?"));
      await target.press(process.platform==="darwin"?"Meta+v":"Control+v");
      const result=await response;
      assert.equal(result.status(),200,await result.text());
      await page.getByText("图片已保存",{exact:true}).waitFor();
      return (await result.json()).doc;
    }
    pictureDays.clear();
    const notes = new Map([first, second, third].map(day => [day, day + " 原文"]));
    notes.set(second, olderNote);
    let holdDay, release, failDay, write, holdWrite, failWrite=false;
    const reads = [];
    await page.route("**/api/personal/journal?day=*", async route => {
      const day = new URL(route.request().url()).searchParams.get("day");
      assert.ok(route.request().headers()["x-journal-visit"]);
      reads.push(day);
      if (day === holdDay) await new Promise(resolve => { release = resolve; });
      if (day === failDay) return route.fulfill({status: 503, body: "{}"});
      const blocks = day === first ? experimentDoc.blocks.filter(block=>block.kind==="text") : [];
      await route.fulfill({json: {dates: [...notes.keys()], doc: pictureDays.get(day) ?? {day, revision: notes.has(day) ? 1 : 0,
        original: null, blocks, edits: {}, note: notes.get(day) || ""}, media: {}}});
    });
    await page.route("**/api/personal/journal", async route => {
      assert.equal(route.request().method(), "PUT");
      write = route.request().postDataJSON();
      if (failWrite) {failWrite=false;return route.fulfill({status:503,body:"{}"});}
      if (holdWrite) await holdWrite;
      notes.set(write.day, write.note);
      pictureDays.set(write.day,{day:write.day,revision:write.revision+1,note:write.note,blocks:[],edits:write.edits,original:null});
      await route.fulfill({json: {revision: write.revision + 1}});
    });
    const note = page.getByRole("textbox", {name: "日记正文"});
    const date = page.getByLabel("选择日记日期");
    async function choose(day) {
      if (width === 390 && !await date.isVisible()) await menuAction("日期目录");
      await page.locator('aside a[href="/journal?day=' + day + '"]').click();
    }
    async function expectDay(day) {
      await page.waitForFunction(d => document.querySelector("time")?.dateTime === d, day, {timeout: 8000}).catch(async error => {
        console.error({width, day, reads, url: page.url(), visible: await page.locator("main").innerText()}); throw error;
      });
      assert.equal(await note.inputValue(), notes.get(day) || "");
    }
    page.on("pageerror",error=>console.error("browser error",error.message));
    await page.goto(base + "/journal?day=" + first);
    await page.waitForFunction(() => document.activeElement?.matches('section[tabindex="-1"]:has(#journal-title)')).catch(async e=>{
      console.error("Keypad mount",page.url(),(await page.locator("main").innerText()).slice(0,300));throw e;
    });
    for (const label of ["1", "2", "打开"]) await page.getByRole("button", {name: label, exact: true}).click();
    await expectDay(first);
    await checkCompactHeader();
    await page.evaluate(() => {
      const paper = document.querySelector("fieldset"), sidebar = document.querySelector("aside");
      window.lostJournal = false;
      new MutationObserver(() => {
        if (!paper.isConnected || !sidebar.isConnected || document.body.innerText.includes("正在打开日记"))
          window.lostJournal = true;
      }).observe(document.body, {childList: true, subtree: true});
    });
    holdDay = second;
    const waiting = page.waitForRequest(r => r.url().endsWith("?day=" + second) && r.url().includes("/api/"));
    await choose(second);
    await waiting;
    await expectDay(first);
    assert.equal(await note.isDisabled(), true);
    await choose(third);
    await expectDay(third);
    holdDay = null;
    release();
    await page.goBack();
    await expectDay(second);
    await page.goForward();
    await expectDay(third);
    await note.fill("待保存的草稿");
    await choose(first);
    await expectDay(first);
    assert.equal(write.day, third);
    assert.equal(write.note,"待保存的草稿");
    await choose(third);
    await expectDay(third);
    failDay = first;
    await choose(first);
    await page.getByRole("alert").filter({hasText: "无法读取"}).waitFor();
    await expectDay(first); // The last confirmed local copy remains visible.
    failDay = null;
    await page.getByRole("alert").filter({hasText: "无法读取"}).getByRole("button", {name: "重试"}).click();
    await expectDay(first);
    if (width === 390) await menuAction("日期目录");
    await date.fill("2026-11-01");
    await expectDay("2026-11-01");
    await note.fill("补写");
    assert.equal(await page.getByRole("button",{name:"保存",exact:true}).count(),0);
    await page.getByText("已保存", {exact: true}).waitFor();
    assert.equal(write.day, "2026-11-01");
    assert.equal(write.revision, 0);
    let finishWrite;
    holdWrite = new Promise(resolve=>{finishWrite=resolve;});
    const firstSave=page.waitForRequest(r=>r.method()==="PUT"&&r.url().endsWith("/journal"));
    await note.fill("第一次输入");
    await firstSave;
    assert.equal(await note.isEnabled(),true);
    await note.fill("连续输入保留");
    holdWrite=null;finishWrite();
    await page.getByText("已保存",{exact:true}).waitFor();
    assert.equal(write.note,"连续输入保留");
    assert.equal(write.revision,2);
    failWrite=true;
    await note.fill("保留草稿");
    await page.getByText("保存失败，草稿仍在这里。",{exact:false}).waitFor();
    assert.equal(await note.inputValue(),"保留草稿");
    await page.getByRole("button",{name:"重试",exact:true}).click();
    await page.getByText("已保存",{exact:true}).waitFor();
    const pasted=await pasteImage(note);
    const pic=pasted.blocks.find(b=>b.kind==="image");
    const dotURL=base+"/dots/journal-image?day="+pasted.day+"&file="+pic.file;
    assert.equal((await fetch(dotURL)).status,401);
    assert.equal((await fetch(dotURL,{headers:dotHeaders})).status,200);
    assert.ok((await (await fetch(base+"/dots?photos="+pasted.day,{headers:dotHeaders})).text()).includes(pic.file));
    const selected=page.waitForResponse(r=>r.url().includes("/journal/image?"));
    const chooser=page.waitForEvent("filechooser");
    await menuAction("插入图片");
    await (await chooser).setFiles({name:"选择的照片.jpg",mimeType:"image/jpeg",buffer:width===1280 ? camera : jpeg});
    const selectedResponse=await selected;
    assert.equal(selectedResponse.status(),200);
    assert.equal((await selectedResponse.json()).doc.blocks.filter(b=>b.kind==="image").length,2);
    await page.waitForFunction(()=>Array.from(document.querySelectorAll("figure img")).filter(img=>img.naturalWidth>0).length===2);
    page.once("dialog",d=>d.accept());
    const removed=page.waitForResponse(r=>r.url().includes("remove="));
    await page.getByRole("button",{name:"删除图片"}).first().click();
    const afterDelete=await (await removed).json();
    assert.equal(afterDelete.doc.blocks.filter(b=>b.kind==="image").length,1);
    assert.ok(!afterDelete.doc.blocks.some(b=>b.id===pic.id));
    await page.getByText("图片已删除").waitFor();
    assert.equal(await page.evaluate(() => window.lostJournal), false);
    await choose(first);
    await expectDay(first);
    await page.evaluate(() => window.scrollTo(0, 900));
    const sticky = () => page.waitForFunction(() => {
      const bar = document.querySelector("main > header");
      const search = bar?.querySelector("input[type=search]");
      const field = search?.getBoundingClientRect();
      return scrollY > 100 && Math.abs(bar.getBoundingClientRect().top) <= 1 && field?.top >= 0 &&
        document.elementFromPoint(field.left + field.width/2,field.top + field.height/2) === search;
    });
    await sticky();
    if (width === 390) {

      await menuAction("日期目录");
      const dateField = await date.boundingBox();
      assert.ok(dateField && dateField.y >= 0 && dateField.y + dateField.height <= 844);
      assert.ok(await page.evaluate(() => scrollY > 100));
      await menuAction("日期目录");
    }
    const diarySearch = page.getByRole("searchbox",{name:"检索日记"});
    await diarySearch.fill("跨日线索");
    await page.getByRole("button",{name:new RegExp(second)}).click();
    await page.locator("fieldset mark[data-current=true]").getByText("跨日线索",{exact:true}).waitFor();
    await page.getByRole("button",{name:"编辑此处"}).click();
    await expectDay(second);
    assert.deepEqual(await note.evaluate(el=>[el.selectionStart,el.selectionEnd]),[2,6]);
    await page.reload();
    await expectDay(second);
    await page.evaluate(()=>sessionStorage.removeItem("journal.return"));
    await page.route("**/api/personal/journal/visit",route=>route.request().method()==="PUT"?route.fulfill({status:423,json:{}}):route.continue());
    await page.reload();
    await page.getByText("请输入日记密码").waitFor();
    assert.equal(await note.count(), 0);
    await page.route("**/api/personal/journal/file/" + photograph + "?*", async route => {
      await delay(250);
      await route.continue();
    });
    const atEnd = () => page.waitForFunction(() =>
      scrollY > 0 && document.documentElement.scrollHeight - innerHeight - scrollY <= 2);
    for(const theme of ["light","dark"]){
      experimentDoc.note="样品 C"; experimentDoc.original=original; experimentDoc.blocks=experimentDoc.blocks.filter(b=>!b.id.startsWith("cr") && b.text!=="网页修改");
      await page.emulateMedia({colorScheme:theme});
      await page.goto(base + "/");
      await page.getByRole("link",{name:/实验日志/}).waitFor();
      await page.evaluate(night=>{
        document.documentElement.dataset.contextTheme=night?"night":"day";
        localStorage.setItem("context-reader-home-ui-v1",JSON.stringify({theme:night?"night":"day"}));
      },theme==="dark");
      await page.getByRole("link",{name:/实验日志/}).click();
      await page.getByLabel("实验日志正文").waitFor();
      await atEnd();
      await checkCompactHeader();
      assert.equal(await page.getByText("请输入日记密码").count(), 0);
      await page.waitForFunction(() => document.querySelector('img[alt="实验照片"]')?.naturalHeight > 0);
      await atEnd();
      await page.mouse.wheel(0, -1000);
      await page.waitForFunction(() => document.documentElement.scrollHeight - innerHeight - scrollY > 200);
      await page.reload();
      await page.getByLabel("实验日志正文").waitFor();
      await atEnd();
      const search=page.getByRole("searchbox");
      await sticky();
      await search.fill("样品");
      await page.getByText("1 / 3",{exact:true}).waitFor();
      assert.equal(await page.locator("mark").count(),3);
      await search.press("Enter");
      await page.getByText("2 / 3",{exact:true}).waitFor();
      await page.getByRole("button",{name:"编辑此处"}).click();
      const selection=await page.evaluate(()=>[document.activeElement.selectionStart,document.activeElement.selectionEnd]);
      assert.deepEqual(selection,[6,8]);
      experimentDoc.revision++;
      experimentDoc.note="来自 Windows 的更新";
      await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
      await page.waitForFunction(()=>document.querySelector('textarea[data-field="note"]').value==="来自 Windows 的更新");
      await page.getByLabel("实验日志正文").fill("网页修改");

      await page.getByText("已保存",{exact:true}).waitFor();
      assert.equal(experimentWrite.p_note, "网页修改");
      const added=await pasteImage(page.getByLabel("实验日志正文"));
      await page.reload();
      await page.getByLabel("实验日志正文").waitFor();
      const latest=added.blocks.findLast(b=>b.kind==="image"&&b.file!==photograph);
      await page.locator('fieldset img[src*="'+latest.file+'"]').last().scrollIntoViewIfNeeded();
      await page.waitForFunction(hash=>Array.from(document.images).some(im=>im.src.includes(hash)&&im.naturalWidth>0),latest.file);
      assert.equal((await fetch(base+"/dots/journal-image?day=experiment&file="+latest.file,{headers:dotHeaders})).status,200);
      const download = page.waitForEvent("download");
      await menuAction("导出 Word");
      const exported=await download;
      assert.equal(exported.suggestedFilename(), "实验日志.docx");
      const zip=await JSZip.loadAsync(readFileSync(await exported.path()));
      assert.ok(zip.file("word/media/cr-"+latest.file+".png"));
      assert.match(await zip.file("word/document.xml").async("string"),/drawing/);
    }
    await context.close();
    console.log(width + "px passed: continuous paper and sidebar, latest date, history, draft, save, retry, date picker, relock.");
  }
} finally {
  await browser?.close();
  app.kill();
  fixtures.closeAllConnections();
  fixtures.close();
}
