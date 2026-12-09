// Run after npm run build. Only the local fixture service receives these test records.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { scryptSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";

const require = createRequire(process.env.PLAYWRIGHT_PACKAGE || import.meta.url);
const { chromium } = require("playwright");
const JSZip = createRequire(import.meta.url)("jszip");
const first = "2026-11-21", second = "2026-11-20", third = "2026-11-19";
const userId = "bfe3f945-e2b6-4104-9d47-20413df49a30";
const photograph = "a".repeat(64), original = "b".repeat(64);
const image = readFileSync(new URL("../public/lanyard/lanyard.png", import.meta.url));
const word = new JSZip();
word.file("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p/><w:sectPr/></w:body></w:document>');
const wordBytes = await word.generateAsync({type: "nodebuffer"});
const experimentDoc = {revision: 1, original, edits: {}, note: "样品 C", blocks: [
  {id: "fixture", kind: "text", text: "样品 A 和样品 B", p: 0},
  ...Array.from({length: 65}, (_, p) => ({id: "line-" + p, kind: "text", text: "已有实验观察 " + p, p: p + 1})),
  {id: "photo", kind: "image", file: photograph, p: 66},
]};
let experimentWrite;
const fixtures = createServer((req, res) => {
  const {pathname: path, searchParams} = new URL(req.url, "http://localhost");
  res.setHeader("content-type", "application/json");
  if (path === "/auth/v1/user") return res.end(JSON.stringify({id: userId, aud: "authenticated"}));
  if (path === "/rest/v1/rpc/personal_todo_owner_active") return res.end("true");
  if (path === "/rest/v1/personal_experiment_log") return res.end(JSON.stringify([experimentDoc]));
  if (path === "/rest/v1/rpc/save_personal_experiment") {
    let body = "";
    req.setEncoding("utf8").on("data", chunk => { body += chunk; }).on("end", () => {
      experimentWrite = JSON.parse(body);
      res.end("2");
    });
    return;
  }
  if (path === "/rest/v1/personal_journal_files") {
    const digest = searchParams.get("digest");
    const file = digest === "eq." + photograph ? {mime: "image/png", content: "\\x" + image.toString("hex")}
      : digest === "eq." + original ? {mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", content: "\\x" + wordBytes.toString("hex")}
      : null;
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
  browser = await chromium.launch({executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
  for (const width of [1280, 390]) {
    const context = await browser.newContext({viewport: {width, height: 850}, serviceWorkers: "block"});
    await context.addCookies([{name: "context_reader_access", value: "local-test", url: base}]);
    const page = await context.newPage();
    await page.route("**/api/auth/session",route=>route.fulfill({json:{account:{authenticated:false},savedAccounts:[]}}));
    const notes = new Map([first, second, third].map(day => [day, day + " 原文"]));
    let holdDay, release, failDay, write;
    const reads = [];
    await page.route("**/api/personal/journal?day=*", async route => {
      const day = new URL(route.request().url()).searchParams.get("day");
      assert.ok(route.request().headers()["x-journal-visit"]);
      reads.push(day);
      if (day === holdDay) await new Promise(resolve => { release = resolve; });
      if (day === failDay) return route.fulfill({status: 503, body: "{}"});
      await route.fulfill({json: {dates: [...notes.keys()], doc: {day, revision: notes.has(day) ? 1 : 0,
        original: null, blocks: [], edits: {}, note: notes.get(day) || ""}, media: {}}});
    });
    await page.route("**/api/personal/journal", async route => {
      assert.equal(route.request().method(), "PUT");
      write = route.request().postDataJSON();
      notes.set(write.day, write.note);
      await route.fulfill({json: {revision: write.revision + 1}});
    });
    const note = page.getByRole("textbox", {name: "日记正文"});
    const date = page.getByLabel("选择日记日期");
    async function choose(day) {
      if (width === 390 && !await date.isVisible()) await page.getByRole("button", {name: "日期目录"}).click();
      await page.locator('aside a[href="/journal?day=' + day + '"]').click();
    }
    async function expectDay(day) {
      await page.waitForFunction(d => document.querySelector("time")?.dateTime === d, day, {timeout: 8000}).catch(async error => {
        console.error({width, day, reads, url: page.url(), visible: await page.locator("main").innerText()}); throw error;
      });
      assert.equal(await note.inputValue(), notes.get(day) || "");
    }
    await page.goto(base + "/journal?day=" + first);
    for (const label of ["1", "2", "打开"]) await page.getByRole("button", {name: label, exact: true}).click();
    await expectDay(first);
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
    page.once("dialog", dialog => dialog.dismiss());
    await choose(first);
    assert.equal(await note.inputValue(), "待保存的草稿");
    assert.equal(new URL(page.url()).searchParams.get("day"), third);
    await note.press("Control+s");
    await page.getByText("已保存", {exact: true}).waitFor();
    assert.equal(write.day, third);
    assert.equal(write.note, "待保存的草稿");
    failDay = first;
    await choose(first);
    await page.getByRole("alert").filter({hasText: "无法读取"}).waitFor();
    await expectDay(third);
    failDay = null;
    await page.getByRole("alert").filter({hasText: "无法读取"}).getByRole("button", {name: "重试"}).click();
    await expectDay(first);
    if (width === 390) await page.getByRole("button", {name: "日期目录"}).click();
    await date.fill("2026-11-01");
    await expectDay("2026-11-01");
    await note.fill("补写");
    await page.getByRole("button", {name: "保存", exact: true}).click();
    await page.getByText("已保存", {exact: true}).waitFor();
    assert.equal(write.day, "2026-11-01");
    assert.equal(write.revision, 0);
    assert.equal(await page.evaluate(() => window.lostJournal), false);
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
      assert.equal(await page.getByText("请输入日记密码").count(), 0);
      await page.waitForFunction(() => document.querySelector('img[alt="实验照片"]')?.naturalHeight > 0);
      await atEnd();
      await page.mouse.wheel(0, -1000);
      await page.waitForFunction(() => document.documentElement.scrollHeight - innerHeight - scrollY > 200);
      await page.reload();
      await page.getByLabel("实验日志正文").waitFor();
      await atEnd();
      const search=page.getByRole("searchbox");
      await search.fill("样品");
      await page.getByText("1 / 3",{exact:true}).waitFor();
      assert.equal(await page.locator("mark").count(),3);
      await search.press("Enter");
      await page.getByText("2 / 3",{exact:true}).waitFor();
      await page.getByRole("button",{name:"编辑此处"}).click();
      const selection=await page.evaluate(()=>[document.activeElement.selectionStart,document.activeElement.selectionEnd]);
      assert.deepEqual(selection,[6,8]);
      await page.getByLabel("实验日志正文").fill("网页修改");
      await page.getByRole("button",{name:"保存",exact:true}).click();
      await page.getByText("已保存",{exact:true}).waitFor();
      assert.equal(experimentWrite.p_note, "网页修改");
      const download = page.waitForEvent("download");
      await page.getByRole("button", {name: "导出 Word"}).click();
      assert.equal((await download).suggestedFilename(), "实验日志.docx");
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
