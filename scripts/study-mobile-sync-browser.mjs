// Exercise the production /study route in two isolated Chrome profiles.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createServer} from "node:http";
import {createRequire} from "node:module";
import {setTimeout as delay} from "node:timers/promises";
import {DEFAULT_STUDY_SETTINGS,newMemory,shanghaiDay} from "../lib/studyScheduler.ts";
import {applyLocalStudyEvent,localStudyDay} from "../lib/studyOffline.ts";

const {chromium}=createRequire(process.env.PLAYWRIGHT_PACKAGE||import.meta.url)("playwright");
const owner="bfe3f945-e2b6-4104-9d47-20413df49a30", base="http://127.0.0.1:3593";
const backend=createServer((req,res)=>{
  res.setHeader("Content-Type","application/json");
  if(req.url.startsWith("/auth/v1/user"))return res.end(JSON.stringify({id:owner,aud:"authenticated"}));
  res.end(req.url.startsWith("/rest/v1/rpc/personal_todo_owner_active")?"true":"[]");
});
await new Promise(resolve=>backend.listen(0,"127.0.0.1",resolve));
const app=spawn(process.execPath,["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","3593"],{
  env:{...process.env,PORT:"3593",SUPABASE_URL:"http://127.0.0.1:"+backend.address().port,SUPABASE_SERVICE_ROLE_KEY:"fixture".repeat(8)},stdio:"ignore"
});
const now=new Date(),yesterday=new Date(now.getTime()-86400000);
const entries=Array.from({length:2000},(_,i)=>({id:"word-"+i,word:"word"+i,lemma:"word"+i,basicMeaning:"释义",contextMeaning:"语境释义",sourceSentence:"This is word"+i+".",sentenceTranslation:"这是一个词。",createdAt:yesterday.toISOString(),updatedAt:yesterday.toISOString(),phonetic:"",partOfSpeech:"noun",usageNote:"",collocation:"",exampleEnglish:"",exampleChinese:"",previousSentence:"",nextSentence:"",anki:{cardMode:"basic_en_to_cn",basicCue:"释义"}}));
let state=localStudyDay({offlinePermit:"fixture",serverNow:yesterday.toISOString(),settings:{...DEFAULT_STUDY_SETTINGS,learningOrder:"review_first"},cards:entries.map((entry,i)=>({id:i.toString(16).padStart(40,"0"),entry_id:entry.id,mode:"basic_en_to_cn",memory:{...newMemory(yesterday),state:2,stability:4,difficulty:5,reps:3,last_review:yesterday.toISOString()},suspended:false,anki_pending:false,version:0,created_at:yesterday.toISOString()})),entries,today:null,reviews:[],daily:[],claims:[],rewards:[],streak:{current:0,best:0,last_day:null},policy:{}},yesterday);
let revision=1,holdRefresh=false,releaseRefresh,requestedAt=0,remoteAnswer=false, reusedWords=false;
const account={configured:true,authenticated:true,profile:{userId:owner,nickname:"验收",status:"active",readingInterests:[]},plan:{id:"free",limits:[]},usage:[]};
const browser=await chromium.launch({channel:"chrome"});
async function device(mobile){
  const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,serviceWorkers:"block"});
  await ctx.addCookies([{name:"context_reader_access",value:"fixture",url:base}]);
  await ctx.route("**/api/**",async route=>{
    const path=new URL(route.request().url()).pathname;
    const json=data=>route.fulfill({json:data});
    if(path==="/api/auth/session")return json({account});
    if(path==="/api/account/sync")return json({objects:[],nextCursor:"",hasMore:false});
    if(path!=="/api/study")return json({});
    const body=route.request().postDataJSON()??{};
    if(body.op==="local_refresh"&&mobile&&holdRefresh){
      requestedAt=Date.now();
      await new Promise(resolve=>{releaseRefresh=resolve;});
    }
    if(body.op==="local_event"){
      const e=body.event;
      if(mobile&&e.kind==="review"){await delay(1300);remoteAnswer=true;}
      state=applyLocalStudyEvent(state,e);revision++;
      const review=state.reviews.find(r=>r.id===e.id);
      return json({ack:{id:e.id,settings:state.settings,review,card:state.cards.find(c=>c.id===review?.card_id),today:state.today,outcome:{saved:true},serverNow:new Date().toISOString()}});
    }
    if(body.knownRevision===String(revision))return json({unchanged:true,revision:String(revision)});
    const reuse=body.knownEntryRevision==="words-v1";
    if(mobile&&reuse)reusedWords=true;
    return json({...state,entries:reuse?null:state.entries,entryRevision:"words-v1",revision:String(revision),serverNow:new Date().toISOString()});
  });
  const page=await ctx.newPage();
  page.on("pageerror",error=>console.error(error.message));
  return page;
}
async function until(fn){for(let i=0;i<160;i++){if(await fn())return;await delay(50);}throw Error("condition timeout");}
const dialog=p=>p.getByRole("dialog",{name:"背单词",exact:true});
try{
  await until(async()=>(await fetch(base+"/api/connectivity").catch(()=>null))?.ok);
  const phone=await device(true),pc=await device(false);
  await phone.goto(base+"/study");await dialog(phone).getByRole("button",{name:/熟悉/}).waitFor();
  await phone.goto("about:blank");
  await pc.goto(base+"/study");
  await dialog(pc).getByRole("button",{name:"设置",exact:true}).click();
  const limit=dialog(pc).getByLabel("每天最多学几个新词");
  await limit.fill("17");await limit.press("Enter");
  await dialog(pc).getByRole("button",{name:"乱序",exact:true}).click();
  await dialog(pc).getByRole("button",{name:"关闭",exact:true}).click();
  await until(()=>state.settings.motion===false&&state.settings.displayOrder==="random"&&state.settings.newPerDay===17);
  const oldCard=state.cards[0];
  state=applyLocalStudyEvent(state,{id:crypto.randomUUID(),kind:"review",permit:"fixture",at:yesterday.toISOString(),answer:"familiar",activeMs:1000,cardId:oldCard.id});
  state=localStudyDay(state,now);revision++;holdRefresh=true;
  const opened=Date.now();
  await phone.goto(base+"/study",{waitUntil:"domcontentloaded"});
  await until(()=>releaseRefresh);
  assert.ok(requestedAt-opened<5000,"startup must not wait for the 10-second poll");
  await dialog(phone).getByRole("button",{name:"设置",exact:true}).tap();
  await dialog(phone).getByLabel("每天最多学几个新词").waitFor();
  assert.equal(await dialog(phone).getByLabel("每天最多学几个新词").inputValue(),"10");
  holdRefresh=false;releaseRefresh();
  await until(async()=>await dialog(phone).getByLabel("每天最多学几个新词").inputValue()==="17");
  assert.ok(reusedWords,"resume reuses the existing on-device vocabulary");
  assert.equal(await dialog(phone).getByRole("button",{name:"乱序",exact:true}).getAttribute("aria-pressed"),"true");
  assert.equal(await dialog(phone).getByRole("button",{name:"关闭",exact:true}).getAttribute("aria-pressed"),"true");
  await dialog(phone).getByRole("button",{name:"继续背词"}).tap();
  const card=phone.locator("[data-card-key]"), before=await card.getAttribute("data-card-key");
  assert.ok(!before.startsWith(oldCard.id),"yesterday's desktop answer supersedes the cached prompt");
  await phone.evaluate(()=>{
    document.addEventListener("click",()=>{window.tapTime=performance.now();},true);
  });
  await dialog(phone).getByRole("button",{name:/熟悉/}).tap();
  await dialog(phone).getByRole("button",{name:"答对了"}).waitFor();
  const revealMs=await phone.evaluate(()=>performance.now()-window.tapTime);
  await dialog(phone).getByRole("button",{name:"答对了"}).tap();
  await phone.waitForFunction(k=>document.querySelector("[data-card-key]")?.getAttribute("data-card-key")!==k,before);
  const advanceMs=await phone.evaluate(()=>performance.now()-window.tapTime);
  assert.equal(remoteAnswer,false,"next prompt must precede the remote acknowledgement");
  await until(()=>remoteAnswer);
  console.log(JSON.stringify({cards:entries.length,studyDay:shanghaiDay(now),openToSyncRequestMs:requestedAt-opened,revealMs,advanceMs}));
}finally{releaseRefresh?.();await browser.close();app.kill();backend.close();}
