import {reviewGoalMet} from "../lib/todoJournalCheck";
import {test} from "node:test";
import assert from "node:assert/strict";
import {dailyPlan,weekDay} from "../components/todo/daily-plan";
import {habitDue,nextHabit,plusDays} from "../components/todo/planner-model";
import {completeCollection,applySignals,capacity,experimentOnDay,habitStats,track,undoRecord} from "../components/todo/planning";
import {weeklyReview} from "../components/todo/weekly-review";
import {isPrivateTodoState,type PrivateTodoState,type TodoTask} from "../lib/privateTodoState";
import {todoReport} from "../lib/todoReports";
import {archivePage} from "../lib/dotArchive";
import {chatContext} from "../lib/chatContext";
const day="2026-12-13",now=Date.parse(day+"T23:59:59+08:00");
const task=(patch:Partial<TodoTask>={}):TodoTask=>({id:"t",title:"写日志",daily:true,missed:"skip",date:"",created:"2026-12-01",time:"",priority:"",category:"",lead:0,...patch});
const state=(tasks:TodoTask[]):PrivateTodoState=>({version:1,categories:[],tasks,history:[],settings:{
  allDayTime:"08:00",learnDefaults:false,defaultMissed:"skip",emailAddress:"",emailEnabled:false,remindMinutes:30}});
test("weekday, interval, trigger, leave and quota resets follow the Shanghai calendar",()=>{
  const done=new Set(["t@2026-12-10","t@2026-12-11"]);
  assert.equal(nextHabit(task({habit:{mode:"weekdays",weekdays:[1]}}),day,done),undefined);
  assert.equal(nextHabit(task({habit:{mode:"weekdays",weekdays:[0]}}),day,done),day);
  assert.equal(nextHabit(task({habit:{mode:"interval",n:3}}),day,done),day);
  assert.equal(nextHabit(task({habit:{mode:"condition"}}),day,done),undefined);
  assert.equal(nextHabit(task({habit:{mode:"condition",triggered:[day]}}),day,done),day);
  assert.equal(nextHabit(task({habit:{mode:"daily",leave:[{from:day,to:day}]}}),day,done),undefined);
  const weekly=task({habit:{mode:"weekly",n:2}});
  assert.equal(nextHabit(weekly,day,done),undefined);
  assert.equal(nextHabit(weekly,plusDays(day,1),done),plusDays(day,1));
  assert.equal(habitDue(task({habit:{mode:"monthly",n:2}}),day,done),false);
  assert.equal(habitDue(task({habit:{mode:"monthly",n:2}}),"2027-01-01",done),true);
  assert.equal(habitStats(weekly,day,done).week,100);
  assert.equal(nextHabit(task({missed:"carry",created:"2026-12-10",skippedDates:["2026-12-12"]}),day,done),day);
});
test("automatic check-ins are optional, idempotent and stay undone, even when the page refreshes",()=>{
  const s=state([task({habit:{mode:"daily",signal:"study",threshold:8}}),task({id:"manual"})]);
  const signals={day,study:8};
  assert.equal(applySignals(s,{day,study:null},now),s);
  assert.equal(applySignals(s,{day,study:7},now),s);
  assert.equal(applySignals(s,signals,now+1000),s);
  const next=applySignals(s,signals,now);
  assert.equal(next.history.length,1);
  assert.equal(next.history[0].auto,"study");
  assert.ok(isPrivateTodoState(next));
  assert.equal(applySignals(next,signals,now),next);
  const undone=undoRecord(next,"t@"+day);
  assert.equal(applySignals(undone,signals,now),undone);
  assert.equal(undone.history.length,0);
  assert.equal(experimentOnDay("2026年12月13日 周日\n2026-12-14\n记录",day),false);
  assert.equal(experimentOnDay("## 2026.12.13\n整理记录",day),true);
});
test("dependencies remain visible and paused projects stay out of today",()=>{
  const s=state([task({id:"a",daily:false,date:day,dependsOn:"b"}),task({id:"b",daily:false,date:day}),task({id:"c",daily:false,projectId:"p",date:day})]);
  s.projects=[{id:"p",title:"暂停",status:"paused",created:day}];
  s.ideas=[{id:"i",title:"灵感",created:day}];
  assert.ok(isPrivateTodoState(s));
  assert.deepEqual(dailyPlan(s,day,now).remaining.map(t=>t.id),["a","b"]);
  assert.deepEqual(weekDay(s,day,new Set()).rows.map(r=>r.task.id),["a","b"]);
  assert.equal(todoReport(s,"ideas",now).length,1);
  assert.equal(isPrivateTodoState({...s,tasks:[s.tasks[0],{...s.tasks[1],dependsOn:"a"}]}),false);
});
test("overlapping fixed events, remaining work, rescheduling and category time count once",()=>{
  const t=task({daily:false,planDate:day,estimateMinutes:60});
  const s=state([t]);
  s.settings.calendarBudget=true;
  s.events=["08:00","08:30"].map((startTime,i)=>({id:String(i),title:"上课",startDate:day,endDate:"",frequency:"once",weekdays:[],monthDay:1,color:"#abcdef",startTime,endTime:"09:00"}));
  assert.equal(capacity(s,day),180);
  const next=track(s,{...s,tasks:[{...t,actualMinutes:10,planDate:plusDays(day,1)}]},now);
  assert.ok(isPrivateTodoState(next));
  const w=weeklyReview(next,day);
  assert.equal(w.categories[0].minutes,10);
  assert.equal(w.delayed[0].count,1);
  assert.equal(w.planned,1);
  assert.equal(w.upcoming[0].minutes,50);
  assert.equal(todoReport(next,"task_history",now).length,2);
});
test("new planner reports paginate in Dot, require todo permission in MCP and omit private settings",async t=>{
  process.env.SUPABASE_URL="http://127.0.0.1";process.env.SUPABASE_SERVICE_ROLE_KEY="fixture";
  const s=state([]);
  s.ideas=[{id:"a",title:"第一条",created:day},{id:"b",title:"第二条",created:day}];
  s.settings.emailAddress="private@example.org";
  let reads=0;
  t.mock.method(globalThis,"fetch",async (url:string)=>{
    assert.match(String(url),/owner_id=eq.owner/);reads++;
    return Response.json([{state:s,revision:5}]);
  });
  await assert.rejects(chatContext("owner",["study"],{section:"ideas"}));
  assert.equal(reads,0);
  const page=await archivePage({owner_id:"owner",include_sleep:false},"ideas",{now,limit:1});
  assert.match(page.next!,/offset=1/);
  assert.equal(page.records.length,1);
  const result=await chatContext("owner",["todo"],{section:"workload_forecast",days:14},new Date(now));
  assert.ok("records" in result&&result.records.length===14);
  assert.ok(!JSON.stringify(result).includes("private@example.org"));
});
test("named habits auto-check without setup, respect manual opt-out and stay undone",()=>{
  const input=state([task({title:"日记"}),task({id:"exp",title:"实验日志"}),task({id:"manual",title:"写日记",habit:{mode:"daily",manual:true}})]);
  const next=applySignals(input,{day,journal:1,experiment:1},now);
  assert.deepEqual(next.history.map(h=>h.auto),["journal","experiment"]);
  assert.ok(isPrivateTodoState(next));
  const undone=undoRecord(next,"t@"+day);
  assert.equal(applySignals(undone,{day,journal:1},now),undone);
  assert.equal(undone.history.length,1);
  assert.ok(isPrivateTodoState(undone));
});
test("server records the two writing habits while todo is closed, retrying a revision conflict",async t=>{
  const {checkWrittenHabits,journalWritten}=await import("../lib/todoJournalCheck");
  const {isoDay}=await import("../components/todo/planner-model");
  const {emptyDay}=await import("../lib/personalJournal");
  const today=isoDay();
  const blank={...emptyDay(today),note:today+" 日记"};
  assert.equal(journalWritten(blank),false);
  assert.equal(journalWritten({...blank,blocks:[{id:"photo",p:1,kind:"image",file:"example"}]}),true);
  const oldUrl=process.env.SUPABASE_URL,oldKey=process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_URL="http://127.0.0.1";process.env.SUPABASE_SERVICE_ROLE_KEY="fixture";
  t.after(()=>{
    if(oldUrl)process.env.SUPABASE_URL=oldUrl;else delete process.env.SUPABASE_URL;
    if(oldKey)process.env.SUPABASE_SERVICE_ROLE_KEY=oldKey;else delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });
  let s=state([task({title:"日记",created:today}),task({id:"exp",title:"实验日志",created:today})]);
  let revision=3,writes=0;
  t.mock.method(globalThis,"fetch",async (input:string,init:RequestInit)=>{
    const url=new URL(input);
    if(url.searchParams.get("select")==="owner_id")return Response.json([{owner_id:"owner"}]);
    assert.equal(url.searchParams.get("owner_id"),"eq.owner");
    if(url.pathname.endsWith("personal_experiment_log"))return Response.json([{...blank,note:today+"\n完成测试"}]);
    if(url.pathname.endsWith("personal_journal_days"))return Response.json([{...blank,note:"写好了"}]);
    if(init.method==="PATCH"){
      assert.equal(url.searchParams.get("revision"),"eq."+revision++);
      if(++writes===1){s={...s,categories:["另一设备"]};return Response.json([])}
      s=JSON.parse(String(init.body)).state;
    }
    return Response.json([{state:s,revision}]);
  });
  await checkWrittenHabits();
  await checkWrittenHabits("owner","experiment");
  assert.equal(writes,2);assert.ok(isPrivateTodoState(s));
  assert.deepEqual(s.categories,["另一设备"]);assert.deepEqual(s.history.map(h=>h.auto),["journal","experiment"]);
});
test("wish pagination uses existing todo scope and keeps ideas separate",async t=>{
  const s=state([]);
  s.wishes=["一","二"].map(id=>({id,title:id,created:day,notes:"备注"+id}));
  assert.ok(isPrivateTodoState(s));
  assert.equal(todoReport(s,"ideas",now).length,0);
  assert.equal(isPrivateTodoState({...s,wishes:[...s.wishes,s.wishes[0]]}),false);
  t.mock.method(globalThis,"fetch",async()=>Response.json([{state:s,revision:4}]));
  await assert.rejects(chatContext("owner",["study"],{section:"wishes"}));
  const page=await archivePage({owner_id:"owner",include_sleep:false},"wishes",{now,limit:1});
  assert.match(page.next!,/offset=1/);
  assert.match(JSON.stringify(page.records),/备注一/);
  assert.doesNotMatch(JSON.stringify(page.records),/备注二/);
});

test("ideas and wishes check once, appear in history and undo with their notes and source",()=>{
  for(const list of ["ideas","wishes"] as const){
    const item={id:"test",created:day,title:"骑行",notes:"清晨",source:"海边"};
    const s={...state([]),[list]:[item]};
    const done=completeCollection(s,list,item,now,"record");
    assert.ok(isPrivateTodoState(done));
    assert.equal(done[list]?.length,0);
    assert.equal(dailyPlan(done,day,now).finished[0].title,item.title);
    assert.equal(completeCollection(done,list,item,now,"repeat"),done);
    assert.throws(()=>completeCollection(s,list,{...item,notes:"旧内容"},now,"record"));
    assert.deepEqual(undoRecord(done,"record@once"),s);
    assert.ok(!isPrivateTodoState({...done,history:[{...done.history[0],collection:{list:"tasks",item}}]}));
  }
});

test("a short daily series uses inclusive dates, one slot per day and no permanent habit",()=>{
  const t=task({title:"复习高数",date:day,dailyUntil:plusDays(day,2)});
  const s=state([t]);
  const plan=(offset:number)=>dailyPlan(s,plusDays(day,offset),now+86400000*offset);
  assert.ok(isPrivateTodoState(s));
  assert.ok(!isPrivateTodoState(state([{...t,dailyUntil:plusDays(day,-1)}])));
  assert.ok(!isPrivateTodoState(state([{...t,daily:false}])));
  assert.ok(!isPrivateTodoState(state([{...t,missed:"carry"}])));
  assert.equal(plan(-1).remaining.length,0);
  assert.deepEqual(plan(-1).tomorrow,[t]);
  assert.deepEqual(plan(0).remaining,[t]);
  assert.equal(plan(0).required.length,0);
  assert.equal(plan(2).overdueCount,0);
  assert.equal(plan(2).tomorrow.length,0);
  assert.equal(plan(3).pending.length,0);
  assert.equal(plan(3).remaining.length,0);
  s.history.push({taskId:t.id,key:"t@"+day,daily:true,finished:now,occ:day,title:t.title,category:""});
  assert.equal(plan(0).remaining.length,0);
  assert.deepEqual(plan(0).tomorrow,[t]);
  assert.deepEqual(plan(1).remaining,[t]);
  assert.deepEqual(plan(2).remaining,[t]);
  assert.equal(weekDay(s,day,plan(0).done).rows.length,0);
  assert.equal(weekDay(s,plusDays(day,1),plan(0).done).rows.length,1);
  assert.equal(todoReport(s,"upcoming_tasks",now,7).length,2);
  assert.equal(todoReport(s,"habit_summary",now).length,0);
});
test("daily vocabulary goal ignores attempts and empty days, respects undo and manual mode",()=>{
  assert.equal(reviewGoalMet(),false);
  assert.equal(reviewGoalMet({review_checkin:true,workload:{rewardTarget:0}}),false);
  assert.equal(reviewGoalMet({review_checkin:false,workload:{rewardTarget:50}}),false);
  assert.equal(reviewGoalMet({review_checkin:true,workload:{rewardTarget:50}}),true);
  const s=state([task({title:"单词"}),task({id:"other",title:"背单词",habit:{mode:"daily",manual:true}})]);
  assert.equal(applySignals(s,{day,study:100,reviewGoal:0},now),s);
  const signals={day,reviewGoal:1},next=applySignals(s,signals,now);
  assert.deepEqual(next.history.map(h=>h.auto),["reviewGoal"]);
  assert.ok(isPrivateTodoState(next));
  assert.equal(applySignals(next,signals,now),next);
  const undone=undoRecord(next,"t@"+day);
  assert.equal(applySignals(undone,signals,now),undone);
});
