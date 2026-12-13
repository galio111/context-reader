"use client";
import {useMemo,useState,type ReactNode} from "react";
import {dateLabel,eventsOnDay,plusDays,type Entry,type Task,type TodoData} from "./planner-model";
import {dailyPlan,duration,weekDay} from "./daily-plan";
import {capacity} from "./planning";
import {EditorDialog} from "./TodoEditors";
import {SortableTasks} from "./SortableTasks";
import type {CalendarEvent} from "@/lib/privateTodoState";

type Props={
  state:TodoData; today:string;
  row:(entry:Entry,group:string)=>ReactNode;
  event:(event:CalendarEvent,day:string)=>ReactNode;
};
type FocusSave=(ids:string[],locked:boolean,automatic?:boolean)=>Promise<void>;
function FocusPicker({focus,choices,save,close}:{focus:Task[];choices:Task[];save:FocusSave;close:()=>void}) {
  const [initialSave]=useState(()=>save);
  const [ids,setIds]=useState(focus.map(t=>t.id)),[query,setQuery]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  return <EditorDialog title="调整今日重点" close={()=>{if(!busy)close()}}>
    <input className="td-search" aria-label="查找待办" placeholder="查找待办" value={query} onChange={e=>setQuery(e.target.value)}/>
    <div className="td-focus-options">{choices.filter(t=>t.title.includes(query)).map(t=><label key={t.id}>
      <input type="checkbox" checked={ids.includes(t.id)} onChange={e=>setIds(e.target.checked?[...ids,t.id]:ids.filter(id=>id!==t.id))}/>{t.title}</label>)}</div>
    {error && <p role="alert">{error}</p>}
    <div className="td-actions"><button className="td-primary" disabled={busy} onClick={async()=>{
      setBusy(true);try{await initialSave(ids,false);close()}catch(e){setError((e as Error).message);setBusy(false)}
    }}>保存重点（{ids.length}）</button>
    <button disabled={busy} onClick={async()=>{
      setBusy(true);try{await initialSave([],false,true);close()}catch(e){setError((e as Error).message);setBusy(false)}
    }}>恢复自动推荐</button></div>
  </EditorDialog>;
}
export function TodayPlan({state,today,row,event,now,save,report,history,light}: Props & {
  light?:boolean|null;now:number;save:FocusSave;report:(error:string)=>void;history:(records:TodoData["history"])=>ReactNode;
}) {
  const plan=useMemo(()=>dailyPlan(state,today,now),[state,today,now]);
  const [picking,setPicking]=useState(false);
  const ids=plan.focus.map(t=>t.id),focusSet=new Set(ids);
  const complete=plan.finished.filter(h=>!h.daily).length,total=plan.remaining.length+complete;
  const doneHabits=plan.finished.filter(h=>h.daily);
  const events=eventsOnDay(state.events||[],today);
  const render=(task:Task,group:string)=>row({task,occ:task.date},group);
  const displayed=new Set([...ids,...plan.other.map(t=>t.id),...plan.overdue.map(t=>t.id)]);
  const preview=Array.from({length:3},(_,i)=>{
    const day=plusDays(today,i+1);
    const tasks=plan.pending.filter(t=>!displayed.has(t.id) && (t.date===day || t.planDate===day || (t.lead && t.date && plusDays(t.date,-t.lead)===day)));
    tasks.forEach(t=>displayed.add(t.id));
    return {day,tasks,events:eventsOnDay(state.events||[],day).filter(e=>e.frequency!=="week" || e.startDate===day)};
  });
  return <>
    <div className="td-brief">
      <span>已完成 {complete} / {total}</span>
      {!!plan.minutes&&<span title={plan.unknown+" 项未估时"}>还需{plan.unknown?"至少":""} {duration(plan.minutes)}</span>}
      {plan.minutes>capacity(state,today)&&<span className="td-load">超出 {duration(plan.minutes-capacity(state,today))}</span>}
      {light&&<span>昨晚睡得少，今天可以少排一些</span>}
      <progress className="td-progress" aria-label="今日普通任务完成进度" max={total||1} value={complete}/>
    </div>
    <section className="td-focus"><header><h2>优先处理</h2><div>
      {!plan.locked&&<button aria-label="调整重点" onClick={()=>setPicking(true)}>调整</button>}
      {!!ids.length&&<button aria-label={plan.locked?"解锁计划":"锁定计划"} title={plan.locked?"解锁计划":"锁定计划"} aria-pressed={plan.locked} onClick={()=>void save(ids,!plan.locked).catch(e=>report(e.message))}>
        <svg width="15" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="4" y="9" width="12" height="9" rx="2"/><path d={plan.locked?"M6 9V6a4 4 0 018 0v3":"M6 9V6a4 4 0 018 0"}/></svg>
      </button>}</div></header>
      <SortableTasks onMove={({source,target,after})=>{
        if(plan.locked)return;
        const next=ids.filter(id=>id!==source);next.splice(next.indexOf(target)+Number(after),0,source);
        void save(next,false).catch(e=>report(e.message));
      }}>{plan.focus.map(t=><div className="td-focus-line" data-order-id={plan.locked?undefined:t.id} tabIndex={plan.locked?undefined:0} key={t.id}>
        <div>{render(t,"今日重点")}</div></div>)}</SortableTasks>
      {!ids.length && <p className="td-caption">今天没有需要优先处理的事。</p>}
    </section>
    {[{title:"已逾期",tasks:plan.overdue},{title:"接下来",tasks:plan.other}].map(({title,tasks})=>
      tasks.length>0&&<section className="td-group" key={title}><h2>{title}</h2>
        {tasks.slice(0,3).map(t=>render(t,title))}
        {tasks.length>3&&<details className="td-more"><summary>其余 {tasks.length-3} 项</summary>{tasks.slice(3).map(t=>render(t,title))}</details>}
      </section>)}
    {events.length>0 && <section className="td-group"><h2>日程</h2>{events.map(e=>event(e,today))}</section>}
    {(!!plan.habits.length||!!doneHabits.length)&&<details className="td-done"><summary>习惯　{doneHabits.length} / {doneHabits.length+plan.habits.length}</summary>
      {plan.habits.map(e=>row(e,"每日习惯"))}{history(doneHabits)}</details>}
    {preview.some(p=>p.tasks.length||p.events.length)&&<section className="td-group"><h2>未来三天</h2>{preview.filter(p=>p.tasks.length||p.events.length).map(p=>
      <details className="td-peek" key={p.day}><summary><span>{dateLabel(p.day,today).split("（")[0]}</span><span>{[...p.tasks.slice().sort((a,b)=>Number(b.date===p.day)-Number(a.date===p.day)).map(t=>t.title),...p.events.map(e=>e.title)].join("、")}</span><span>{p.tasks.length+p.events.length} ›</span></summary>
        {p.tasks.map(t=>render(t,p.day))}{p.events.map(e=>event(e,p.day))}</details>)}</section>}
    {plan.finished.some(h=>!h.daily&&!focusSet.has(h.taskId))&&<details className="td-done"><summary>已完成的其他任务</summary>{history(plan.finished.filter(h=>!h.daily&&!focusSet.has(h.taskId)))}</details>}
    {picking && <FocusPicker focus={plan.focus} choices={[...plan.focus,...plan.pending.filter(t=>!focusSet.has(t.id))]} save={save} close={()=>setPicking(false)}/>}
  </>;
}
export function WeekPlan({state,today,row,event,move}:Props & {move:(id:string,from:string,day:string)=>void}) {
  const [mode,setMode]=useState(()=>{try{return localStorage.getItem("todo.week.view")==="board"?"board":"timeline"}catch{return "timeline"}}),[span,setSpan]=useState(7),[offset,setOffset]=useState(0),[target,setTarget]=useState("");
  const done=useMemo(()=>new Set(state.history.map(h=>h.key)),[state.history]);
  const start=plusDays(today,offset);
  const days=useMemo(()=>Array.from({length:span},(_,i)=>{
    const day=plusDays(start,i);return {day,...weekDay(state,day,done),events:eventsOnDay(state.events||[],day)};
  }),[state,start,span,done]);
  return <><div className="td-plan-tools"><div role="group" aria-label="周计划视图">{[["timeline","时间轴"],["board","看板"]].map(([value,label])=>
    <button key={value} aria-pressed={mode===value} onClick={()=>{setMode(value);try{localStorage.setItem("todo.week.view",value)}catch{}}}>{label}</button>)}</div>
    <select aria-label="计划天数" value={span} onChange={e=>setSpan(Number(e.target.value))}>{[7,14,30].map(n=><option value={n} key={n}>{n} 天</option>)}</select>
    <div><button aria-label="上一周" onClick={()=>setOffset(offset-7)}>‹</button><button onClick={()=>setOffset(0)}>本周</button><button aria-label="下一周" onClick={()=>setOffset(offset+7)}>›</button></div>
    <span>{start.slice(5)} — {plusDays(start,span-1).slice(5)} · 每日可用 {duration(state.settings.dailyMinutes??240)}</span></div>
    <div className={"td-week-plan "+(mode==="board"?"td-board":"td-timeline")}>{days.map(d=>{
      const budget=capacity(state,d.day);
      return <section key={d.day} data-day={d.day} data-today={d.day===today} data-drop={target===d.day}
        onDragOver={e=>{if(e.dataTransfer.types.includes("application/x-todo-plan")){e.preventDefault();setTarget(d.day)}}}
        onDrop={e=>{e.preventDefault();setTarget("");const raw=e.dataTransfer.getData("application/x-todo-plan");if(!raw)return;
          const task=state.tasks.find(t=>t.id===raw);if(task)move(task.id,e.dataTransfer.getData("application/x-todo-from"),d.day)}}>
        <header><h2>{d.day===today?"今天":("周"+"日一二三四五六"[new Date(d.day+"T12:00Z").getUTCDay()])} <small>{d.day.slice(5).replace("-","/")}</small></h2>
          <p>{d.rows.length+d.events.length} 项{d.completed>0&&" · 完成 "+d.completed}{d.minutes>0&&" · "+duration(d.minutes)}{d.unknown>0 && " · "+d.unknown+" 项未估时"}</p>
          {state.settings.calendarBudget&&<small>可用 {duration(budget)}</small>}
          {d.minutes>0&&d.minutes>=budget*.85 && <b className="td-load">{d.minutes>budget?"超过每日可用时间":"安排较满"}</b>}</header>
        {d.rows.map(r=><div key={r.task.id} className="td-week-entry" draggable={mode==="board" && !r.complete} onDragEnd={()=>setTarget("")}
          onDragStart={e=>{e.dataTransfer.setData("application/x-todo-plan",r.task.id);e.dataTransfer.setData("application/x-todo-from",r.task.planDate||"");e.dataTransfer.effectAllowed="move"}}>
          <small>{r.labels.join(" · ")}</small>{row({task:r.task,occ:d.day},d.day)}</div>)}
        {d.events.map(e=>event(e,d.day))}
      </section>;
    })}</div></>;
}
