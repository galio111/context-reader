import assert from "node:assert/strict";
import test from "node:test";
import { archivePage, dotDayStats, identifyDOI, visibleGroup } from "../lib/dotArchive";
import { JSDOM } from "jsdom";
import { IDBFactory } from "fake-indexeddb";
import { LearningStorage, getLearningStorage, initializeLearningStorage } from "../lib/learningStorage";
import { localReaderLookups, recordReaderLookup, READER_LOOKUPS_KEY } from "../lib/readerLookupEvents";
import { dotTodo } from "../lib/dotTodo";
import type { PrivateTodoState, TodoTask } from "../lib/privateTodoState";

const grant={owner_id:"test-owner",include_sleep:false};
test("task status uses Shanghai deadlines, daily backlog and immutable completion evidence",()=>{
  const daily:TodoTask={id:"daily",title:"练习",category:"学习",date:"2026-12-01",created:"2026-11-29",time:"08:00",priority:"high",daily:true,missed:"carry",lead:0,skippedDates:["2026-12-02"]};
  const one={...daily,daily:false,id:"one",date:"2026-12-04",priority:"low" as const};
  const finished={taskId:daily.id,key:"daily@2026-12-01",occ:"2026-12-01",daily:true,title:daily.title,category:"原分类",finished:Date.parse("2026-12-03T01:00:00Z"),creditedDay:"2026-12-01"};
  const state:PrivateTodoState={version:1,categories:[],tasks:[daily,one,{...one,id:"late"},{...one,id:"none",date:"",time:""}],
    history:[finished,{...finished,taskId:"one",key:"one@once",daily:false,occ:"2026-12-04",ruleAtCompletion:{priority:"high",date:"2026-12-04",time:"18:00"}},
      {...finished,taskId:"gone",key:"gone@once",daily:false,importedWithoutCompletionDate:true}],
    settings:{learnDefaults:false,defaultMissed:"skip",emailEnabled:false,emailAddress:"private@example.org",remindMinutes:30,allDayTime:"09:00"}};
  const view=dotTodo(state,Date.parse("2026-12-04T16:01:00Z"));
  assert.deepEqual(view.tasks.map(t=>t.status),["今日未完成","已完成","逾期未完成","待办（未设日期）"]);
  assert.equal(view.tasks[0].oldestPendingOccurrence,"2026-12-03");
  assert.equal(view.completions.find(r=>r.taskId==="one")?.priority,"高");
  assert.equal(view.completions.find(r=>r.taskId==="gone")?.completedAt,null);
  assert.equal(view.completions.find(r=>r.taskId==="daily")?.creditedDay,"2026-12-01");
  assert.ok(!JSON.stringify(view).includes("private@example.org"));
});
test("DOI requires an explicit, unambiguous source",()=>{
  assert.equal(identifyDOI(null,null,"Example\nDOI: 10.1234/test(abc).").doi,"10.1234/test(abc)");
  assert.equal(identifyDOI(null,null,"References\n1. DOI: 10.1234/ref").doi,null);
  assert.equal(identifyDOI(null,null,"DOI: 10.1234/one and DOI: 10.1234/two").doi,null);
  assert.equal(identifyDOI(null,"https://doi.org/10.1234/paper","").doi,"10.1234/paper");
});
test("reviews hydrate only this owner's terms and calculate actual attempts at the Shanghai day boundary",async t=>{
  process.env.SUPABASE_URL="http://127.0.0.1";process.env.SUPABASE_SERVICE_ROLE_KEY="fixture";
  const calls:URL[]=[];
  t.mock.method(globalThis,"fetch",async(input:RequestInfo|URL)=>{
    const url=new URL(String(input)); calls.push(url); const p=url.searchParams;
    assert.equal(p.get("user_id"),"eq.test-owner");
    const previous={state:1,due:"2026-12-05T04:00:00Z"};
    const review={card_id:"c",answer:"unsure_right",rating:2,active_ms:800,reviewed_at:"2026-12-04T16:01:00Z",previous,next:{...previous,state:2}};
    let result;
    if(url.pathname.endsWith("study_reviews")){
      assert.equal(p.get("undone"),"eq.false");
      assert.deepEqual(p.getAll("reviewed_at"),["gte.2026-12-05T00:00:00+08:00","lt.2026-12-06T00:00:00+08:00"]);
      result=[{...review,id:"r1"},{...review,id:"r2"}];
    }else if(url.pathname.endsWith("study_cards")) result=[{id:"c",entry_id:"e",mode:"cloze"}];
    else {assert.equal(p.get("deleted_at"),"is.null"); result=[{object_key:"e",word:"sample",sourceSentence:"A sample arrives."}];}
    return Response.json(result);
  });
  const page=await archivePage(grant,"reviews",{date:"2026-12-05",limit:1});
  assert.ok(page.next?.includes("offset=1")); assert.ok(page.next?.includes("date=2026-12-05"));
  assert.deepEqual((page.records[0] as {sourceSentence:string}).sourceSentence,"A sample arrives.");
  assert.equal((page.records[0] as {ratingMeaning:string}).ratingMeaning,"Hard · 困难");
  const stats=await dotDayStats(grant.owner_id,"2026-12-05");assert.deepEqual(stats.reviewedItems,[{cardId:"c",entryId:"e",word:"sample",kind:"word",attemptCount:2}]);
  assert.equal(stats.activeMs,1600);assert.equal(stats.distinctCards,1);
  const n=calls.length;
  await assert.rejects(archivePage({...grant,include_sleep:true},"wellness"));
  await assert.rejects(archivePage(grant,"workouts"));
  await assert.rejects(archivePage(grant,"sleep"));assert.equal(calls.length,n);assert.ok(!visibleGroup("__proto__",grant));
});
test("a deleted standalone query is not exposed through older events, even on a page with no visible rows",async t=>{
  process.env.SUPABASE_URL="http://127.0.0.1";process.env.SUPABASE_SERVICE_ROLE_KEY="fixture";
  t.mock.method(globalThis,"fetch",async(input:RequestInfo|URL)=>{
    const p=new URL(String(input)).searchParams;
    assert.equal(p.get("user_id"),"eq.test-owner");
    if(p.get("payload->>kind")==="eq.delete")return Response.json([{id:"d",normalizedQuery:"forget"}]);
    return Response.json(["a","b"].map(id=>({payload:{id,query:"forget",normalizedQuery:"forget",at:"2026-12-01",observedDeletes:[]}})));
  });
  const page=await archivePage(grant,"dictionaryEvents",{limit:1});
  assert.deepEqual(page.records,[]);assert.ok(page.next);
});

test("displayed lookups preserve original case and repeated cache hits across durable writes without crossing owners",async t=>{
  const dom=new JSDOM("",{url:"https://example.test"});
  const factory=new IDBFactory();
  const browser=Object.assign(new EventTarget(),{localStorage:dom.window.localStorage,indexedDB:factory});
  const previous=Object.getOwnPropertyDescriptor(globalThis,"window");
  Object.defineProperty(globalThis,"window",{configurable:true,value:browser});
  t.after(()=>{dom.window.close();if(previous)Object.defineProperty(globalThis,"window",previous);else Reflect.deleteProperty(globalThis,"window");});
  await initializeLearningStorage();
  const storage=getLearningStorage() as LearningStorage;
  storage.setItem("context-reader:local-account-owner:v1","a");
  const context={word:"Word",sentence:"Word by word.",previousSentence:"Before.",nextSentence:"After.",paragraphIndex:0,tokenIndex:0};
  for(const source of ["generated","cached"] as const)recordReaderLookup("a",context,"sample","Synthetic",source);
  recordReaderLookup("former-owner",context,null,null,"cached");
  recordReaderLookup("guest",context,null,null,"cached");
  await storage.flush();storage.close();
  const reopened=new LearningStorage(dom.window.localStorage,factory,()=>{});
  try {
    await reopened.initialize();
    const events=localReaderLookups(reopened);
    assert.equal(reopened.getRecords(READER_LOOKUPS_KEY).length,2);
    assert.equal(new Set(events.map(e=>e.id)).size,2);
    assert.deepEqual(events.map(e=>e.source).sort(),["cached","generated"]);
    assert.ok(events.every(e=>e.sentence==="Word by word." && e.word==="Word" && e.articleTitle==="Synthetic"));
  }finally{reopened.close();}
});
