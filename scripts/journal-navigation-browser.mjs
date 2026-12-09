// Run after npm run build. Only the local fixture service receives these test records.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { scryptSync } from "node:crypto";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";

const require = createRequire(process.env.PLAYWRIGHT_PACKAGE || import.meta.url);
const { chromium } = require("playwright");
const first = "2026-11-21", second = "2026-11-20", third = "2026-11-19";
const userId = "bfe3f945-e2b6-4104-9d47-20413df49a30";
const fixtures = createServer((req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  res.setHeader("content-type", "application/json");
  if (path === "/auth/v1/user") return res.end(JSON.stringify({id: userId, aud: "authenticated"}));
  if (path === "/rest/v1/rpc/personal_todo_owner_active") return res.end("true");
  res.end("[]");
});
await new Promise(resolve => fixtures.listen(0, "127.0.0.1", resolve));
const port = Number(process.env.JOURNAL_BROWSER_TEST_PORT || 3487);
const base = "http://127.0.0.1:" + port;
const salt = Buffer.alloc(16, 1);
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
  env: {...process.env, PORT: String(port), SUPABASE_URL: "http://127.0.0.1:" + fixtures.address().port,
    SUPABASE_SERVICE_ROLE_KEY: "fixture".repeat(8), JOURNAL_PASSWORD_VERIFIER: salt.toString("hex") + ":" + scryptSync("12", salt, 32).toString("hex")},
  stdio: ["ignore", "ignore", "inherit"],
});
let browser;
try {
  for (let n = 0; ; n++) {
    if (app.exitCode !== null || n > 150) throw Error("Local journal test server failed to start");
    if ((await fetch(base + "/api/personal/access").catch(() => null))?.status === 401) break;
    await delay(100);
  }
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
    await page.route("**/api/personal/journal?scope=experiment",async route=>{
      assert.ok(route.request().headers()["x-journal-visit"]);
      if(route.request().method()==="PUT"){
        assert.equal(route.request().postDataJSON().day,"experiment");
        return route.fulfill({json:{revision:2}});
      }
      return route.fulfill({json:{dates:[],media:{},doc:{day:"experiment",revision:1,original:null,
        blocks:[{id:"fixture",kind:"text",text:"样品 A 和样品 B",p:0}],edits:{},note:"样品 C"}}});
    });
    for(const theme of ["light","dark"]){
      await page.emulateMedia({colorScheme:theme});
      await page.goto(base + "/");
      await page.getByRole("link",{name:/实验日志/}).waitFor();
      await page.evaluate(night=>{
        document.documentElement.dataset.contextTheme=night?"night":"day";
        localStorage.setItem("context-reader-home-ui-v1",JSON.stringify({theme:night?"night":"day"}));
      },theme==="dark");
      await page.getByRole("link",{name:/实验日志/}).click();
      for (const label of ["1","2","打开"]) await page.getByRole("button",{name:label,exact:true}).click();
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
