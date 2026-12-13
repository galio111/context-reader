"use client";
import {useMemo,useState,type ReactNode} from "react";
import {dateLabel,eventsOnDay,plusDays,type Entry,type Task,type TodoData} from "./planner-model";
import {dailyPlan,duration,weekDay} from "./daily-plan";
import {EditorDialog} from "./TodoEditors";
import {SortableTasks} from "./SortableTasks";
import type {CalendarEvent} from "@/lib/privateTodoState";

type Props={
  state:TodoData; today:string;
  row:(entry:Entry,group:string)=>ReactNode;
  event:(event:CalendarEvent,day:string)=>ReactNode;
};
type FocusSave=(ids:string[],locked:boolean)=>Promise<void>;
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
    }}>保存重点（{ids.length}）</button></div>
  </EditorDialog>;
}
export function TodayPlan({state,today,row,event,now,save,report,history}: Props & {
  now:number;save:FocusSave;report:(error:string)=>void;history:(records:TodoData["history"])=>ReactNode;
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
    <div className="td-metrics">
      <div><small>今日任务</small><b>{total}</b></div><div><small>已完成</small><b>{complete}</b></div>
      <div><small>预计剩余</small><b>{plan.minutes?duration(plan.minutes):plan.unknown?"待估时":"0 分钟"}</b>{plan.unknown>0 && <small>{plan.minutes?"另有 ":""}{plan.unknown} 项未估时</small>}</div>
      <div data-alert={!!plan.overdueCount}><small>逾期</small><b>{plan.overdueCount}</b></div>
    </div>
    <progress className="td-progress" aria-label="今日普通任务完成进度" max={total||1} value={complete}/>
    <section className="td-focus"><header><h2>今日重点 <small>{ids.length}</small></h2><div>
      <button disabled={plan.locked} onClick={()=>setPicking(true)}>调整重点</button>
      <button aria-pressed={plan.locked} onClick={()=>void save(ids,!plan.locked).catch(e=>report(e.message))}>{plan.locked?"解锁计划":"锁定计划"}</button></div></header>
      <SortableTasks onMove={({source,target,after})=>{
        if(plan.locked)return;
        const next=ids.filter(id=>id!==source);next.splice(next.indexOf(target)+Number(after),0,source);
        void save(next,false).catch(e=>report(e.message));
      }}>{plan.focus.map((t,i)=><div className="td-focus-line" data-order-id={plan.locked?undefined:t.id} tabIndex={plan.locked?undefined:0} key={t.id}>
        <span className="td-focus-index" aria-hidden>{i+1}</span><div>{render(t,"今日重点")}</div></div>)}</SortableTasks>
      {!ids.length && <p className="td-caption">今天还没有重点，可以从清单中选一件事。</p>}
    </section>
    {[{title:"逾期任务",tasks:plan.overdue},{title:"今日其他任务",tasks:plan.other}].map(({title,tasks})=>{
      return tasks.length>0 && <section className="td-group" key={title}><h2>{title} · {tasks.length}</h2>{tasks.map(t=>render(t,title))}</section>;
    })}
    {events.length>0 && <section className="td-group"><h2>今日日程</h2>{events.map(e=>event(e,today))}</section>}
    <details className="td-done"><summary>每日习惯 · 已完成 {doneHabits.length} 次，待打卡 {plan.habits.length} 项</summary>
      {plan.habits.map(e=>row(e,"每日习惯"))}{history(doneHabits)}
      {!doneHabits.length && !plan.habits.length && <p className="td-caption">今天没有习惯打卡。</p>}</details>
    <section className="td-group"><h2>未来三天</h2>{preview.filter(p=>p.tasks.length||p.events.length).map(p=>
      <div className="td-preview" key={p.day}><h3>{dateLabel(p.day,today)}</h3>{p.tasks.map(t=>render(t,p.day))}{p.events.map(e=>event(e,p.day))}</div>)}
      {!preview.some(p=>p.tasks.length||p.events.length) && <p className="td-caption">近期没有其他安排。</p>}</section>
    <details className="td-done"><summary>今日已完成 · {complete}</summary>{history(plan.finished.filter(h=>!h.daily && !focusSet.has(h.taskId)))}
      {plan.finished.some(h=>!h.daily && focusSet.has(h.taskId)) && <p className="td-caption">完成的重点保留在上方。</p>}</details>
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
      const budget=state.settings.dailyMinutes??240;
      return <section key={d.day} data-day={d.day} data-today={d.day===today} data-drop={target===d.day}
        onDragOver={e=>{if(e.dataTransfer.types.includes("application/x-todo-plan")){e.preventDefault();setTarget(d.day)}}}
        onDrop={e=>{e.preventDefault();setTarget("");const raw=e.dataTransfer.getData("application/x-todo-plan");if(!raw)return;
          const task=state.tasks.find(t=>t.id===raw);if(task)move(task.id,e.dataTransfer.getData("application/x-todo-from"),d.day)}}>
        <header><h2>{d.day===today?"今天":("周"+"日一二三四五六"[new Date(d.day+"T12:00Z").getUTCDay()])} <small>{d.day.slice(5).replace("-","/")}</small></h2>
          <p>{d.rows.length} 项 · 完成 {d.completed} · {duration(d.minutes)}{d.unknown>0 && " · "+d.unknown+" 项未估时"}</p>
          {d.minutes>=budget*.85 && <b className="td-load">{d.minutes>budget?"超过每日可用时间":"安排较满"}</b>}</header>
        {d.rows.map(r=><div key={r.task.id} className="td-week-entry" draggable={mode==="board" && !r.complete} onDragEnd={()=>setTarget("")}
          onDragStart={e=>{e.dataTransfer.setData("application/x-todo-plan",r.task.id);e.dataTransfer.setData("application/x-todo-from",r.task.planDate||"");e.dataTransfer.effectAllowed="move"}}>
          <small>{r.labels.join(" · ")}</small>{row({task:r.task,occ:d.day},d.day)}</div>)}
        {d.events.map(e=>event(e,d.day))}
      </section>;
    })}</div></>;
}
