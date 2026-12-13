import {test} from "node:test";
import assert from "node:assert/strict";
import {dailyPlan,deadlineLabel,movePlan,weekDay} from "../components/todo/daily-plan";
import {isoDay,plusDays} from "../components/todo/planner-model";
import {isPrivateTodoState,type PrivateTodoState,type TodoTask} from "../lib/privateTodoState";
import {dueTodoReminders} from "../lib/privateTodoReminderSchedule";

const day="2026-12-31",tomorrow="2027-01-01",now=Date.parse(day+"T20:00:00+08:00");
const base:TodoTask={id:"",title:"任务",category:"课程",date:day,time:"",lead:0,daily:false,missed:"skip",priority:"normal",created:day};
const make=(id:string,patch:Partial<TodoTask>={}):TodoTask=>({...base,id,...patch});
const state=(tasks:TodoTask[]):PrivateTodoState=>({version:1,tasks,history:[],categories:["课程"],settings:{
  allDayTime:"12:00",learnDefaults:false,defaultMissed:"skip",emailAddress:"",emailEnabled:false,remindMinutes:60}});
test("Beijing midnight resets the focus selection, independently of the host timezone",()=>{
  const midnight=Date.parse("2026-12-31T16:00:00Z");
  assert.equal(isoDay(midnight-1),day);assert.equal(isoDay(midnight),tomorrow);
  const s=state([make("a"),make("b",{date:tomorrow,planDate:tomorrow})]);
  s.focusPlan={day,ids:["a"],locked:true};
  assert.equal(dailyPlan(s,day,midnight-1).locked,true);
  const next=dailyPlan(s,tomorrow,midnight);assert.equal(next.locked,false);assert.ok(next.focus.some(t=>t.id==="b"));
});
test("focus, overdue, other tasks and habits are disjoint and estimates exclude unknowns",()=>{
  const s=state([make("a",{estimateMinutes:60}),make("b",{date:"",planDate:day}),make("late",{date:plusDays(day,-2)}),
    make("habit",{daily:true}),make("inbox",{date:""}),make("later",{date:tomorrow}),make("wait",{disposition:"waiting"})]);
  s.focusPlan={day,ids:["a"],locked:true};
  const plan=dailyPlan(s,day,now);
  assert.deepEqual(plan.focus.map(t=>t.id),["a"]);assert.deepEqual(plan.other.map(t=>t.id),["b"]);
  assert.deepEqual(plan.overdue.map(t=>t.id),["late"]);assert.equal(plan.habits.length,1);
  assert.equal(plan.minutes,60);assert.equal(plan.unknown,2);
  s.history.push({key:"a@once",taskId:"a",occ:day,title:"任务",category:"课程",daily:false,finished:now});
  const finished=dailyPlan(s,day,now);assert.deepEqual(finished.focus,[]);
  assert.equal(finished.locked,true);
  assert.equal(finished.finished.length,1);
  assert.deepEqual(s.focusPlan.ids,["a"]);
  assert.deepEqual(dailyPlan({...s,history:[]},day,now).focus.map(t=>t.id),["a"]);
  assert.ok(finished.done.has("a@once"));assert.equal(finished.remaining.length,2);
});
test("moving planned work retains deadline, reminders, time, starts and completion identity",()=>{
  const future=plusDays(day,3);
  const s=state([make("work",{lead:1,date:future,estimateMinutes:90,priority:"high",priorityLevel:2})]);
  const changed=movePlan(s,"work","",tomorrow);
  assert.equal(isPrivateTodoState(changed),true);
  assert.deepEqual(changed.tasks[0],{...s.tasks[0],planDate:tomorrow});
  assert.equal(movePlan(changed,"work","",tomorrow),changed);
  assert.throws(()=>movePlan(changed,"work","",day));
  const due=weekDay(changed,future,new Set()),planned=weekDay(changed,tomorrow,new Set());
  assert.deepEqual(due.rows[0].labels,["截止"]);assert.equal(due.minutes,0);assert.equal(planned.minutes,90);
  for(const d of [tomorrow,future]){
    const hidden=weekDay(changed,d,new Set(["work@once"]));
    assert.deepEqual(hidden.rows,[]);
    assert.equal(hidden.minutes,0);assert.equal(hidden.unknown,0);
  }
  assert.equal(deadlineLabel(changed.tasks[0],day,now),"剩余 3 天");
  assert.equal(isPrivateTodoState({...changed,focusPlan:{day,locked:false,ids:["work","work"]}}),false);
});
test("inactive tasks keep their records without generating due reminders",()=>{
  const s=state([make("wait",{time:"20:10",disposition:"waiting"}),make("cancelled",{time:"20:05",disposition:"cancelled"}),make("ok",{time:"20:30"})]);
  s.settings.emailEnabled=true;s.settings.emailAddress="owner@example.com";
  assert.deepEqual(dueTodoReminders(s,now).map(r=>r.taskId),["ok"]);
});
