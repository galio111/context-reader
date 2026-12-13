"use client";
import {useState,type ReactNode} from "react";
import {type Entry,type Task,type TodoData,type View,occurrenceKey,plusDays,nextHabit} from "./planner-model";
import {habitStats,projectProgress,type Signals} from "./planning";
import {duration} from "./daily-plan";
import {weeklyReview} from "./weekly-review";
import {Materials,habitName,signals} from "./TaskDetails";
import type {Idea,Project,HabitRule} from "@/lib/privateTodoState";
import type {Change} from "./useTodoStore";

export type Tools={
 state:TodoData;today:string;row:(e:Entry,title:string)=>ReactNode;
 run:(c:Change,msg?:string)=>Promise<boolean>;go:(v:View)=>void;
};
function newTask(title:string,today:string):Task{
 return {id:crypto.randomUUID(),title,date:"",created:today,category:"",time:"",lead:0,daily:false,missed:"skip",priority:""};
}
function Add({label,save}:{label:string;save:(title:string)=>Promise<boolean>}){
 const [text,set]=useState(""),[busy,wait]=useState(false);
 return <form className="td-add-line" onSubmit={async e=>{
   e.preventDefault();if(busy||!text.trim())return;
   wait(true);if(await save(text.trim()))set("");wait(false);
 }}><input aria-label={label} placeholder={label} value={text} maxLength={4096} disabled={busy} onChange={e=>set(e.target.value)}/><button className="td-link" disabled={busy||!text.trim()}>添加</button></form>;
}
function check(a:unknown,b:unknown){
 if(JSON.stringify(a)!==JSON.stringify(b))throw Error("内容已在其他地方更新，请重新确认。");
}
function base(title:string,created:string):Idea{return {id:crypto.randomUUID(),title,created}}
export function Ideas({state:s,today,run}:Tools){
 return <>
 <Add label="记一个想法…" save={title=>run(v=>({...v,ideas:[base(title,today),...v.ideas||[]]}))}/>
 {(s.ideas||[]).map(i=><details className="td-collection" key={i.id}><summary>{i.title}</summary>
   <form className="td-inline" onSubmit={e=>{
     e.preventDefault();
     const data=new FormData(e.currentTarget),action=(e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
     const idea={...i,title:String(data.get("title")).trim(),notes:String(data.get("notes")),source:String(data.get("source"))};
     void run(v=>{
       check(v.ideas?.find(x=>x.id===i.id),i);
       const ideas=v.ideas!.filter(x=>x.id!==i.id);
       if(action==="task")return {...v,ideas,tasks:[...v.tasks,{...newTask(idea.title,today),notes:[idea.notes,idea.source].filter(Boolean).join("\n")}]};
       if(action==="project")return {...v,ideas,projects:[...v.projects||[],{...idea,created:today,status:"active"}]};
       return {...v,ideas:v.ideas!.map(x=>x.id===i.id?idea:x)};
     },action==="task"?"已转入收集箱":action==="project"?"已转为项目":"已保存");
   }}>
    <label>想法<input name="title" required defaultValue={i.title} maxLength={4096}/></label>
    <label>来源或链接<input name="source" defaultValue={i.source} maxLength={4096}/></label>
    <label>备注<textarea name="notes" defaultValue={i.notes} maxLength={26000}/></label>
    <div className="td-actions"><button>保存</button><button value="task">转为待办</button><button value="project">转为项目</button></div>
   </form><Materials text={i.source}/>
 </details>)}
 </>;
}
export function Projects({state:s,today,row,run}:Tools){
 const done=new Set(s.history.map(h=>h.key));
 function render(p:Project){
   const info=projectProgress(p,s,today,done);
   const tasks=s.tasks.filter(t=>t.projectId===p.id&&!t.daily&&t.disposition!=="cancelled"&&!done.has(t.id+"@once"));
   return <details className="td-collection" key={p.id}><summary>{p.title}<small>{info.completed} / {info.total}</small></summary>
    <p className="td-caption">{p.progressDay?"最近推进 "+p.progressDay:"创建于 "+p.created}{p.end&&" · 目标 "+p.end}</p>
    <Materials text={p.notes}/><Materials text={p.source}/>
    <details><summary>项目设置</summary><form className="td-inline" key={JSON.stringify(p)} onSubmit={e=>{
      e.preventDefault();const data=new FormData(e.currentTarget),val=(k:string)=>String(data.get(k)).trim();
      void run(v=>{
        check(v.projects?.find(x=>x.id===p.id),p);
        if(val("end")&&val("start")>val("end"))throw Error("结束日期不能早于开始日期。");
        const next={...p,title:val("title"),notes:val("notes"),source:val("source"),start:val("start")||undefined,end:val("end")||undefined,status:val("status") as Project["status"]};
        return {...v,projects:v.projects!.map(x=>x.id===p.id?next:x)};
      },"项目已更新");
    }}>
      <label>名称<input name="title" required defaultValue={p.title}/></label><label>描述<textarea name="notes" defaultValue={p.notes}/></label>
      <label>关联资料<textarea name="source" defaultValue={p.source}/></label>
      <div className="td-fields"><label>开始<input name="start" type="date" defaultValue={p.start}/></label><label>结束<input name="end" type="date" defaultValue={p.end}/></label></div>
      <label>状态<select name="status" defaultValue={p.status}><option value="active">进行中</option><option value="paused">暂停</option><option value="archived">归档</option></select></label>
      <button className="td-link">保存项目</button>
    </form></details>
    {info.next&&<p>下一步 · {info.next}</p>}
    {tasks.map(task=>row({task,occ:task.date},p.id))}
    <Add label="添加子任务" save={title=>run(v=>({...v,tasks:[...v.tasks,{...newTask(title,today),projectId:p.id}]}))}/>
   </details>;
 }
 return <><Add label="新项目名称" save={title=>run(v=>({...v,projects:[...v.projects||[],{...base(title,today),status:"active"}]}))}/>
 {(["active","paused","archived"] as const).map(status=>{
   const items=s.projects?.filter(p=>p.status===status);
   return items?.length?status==="active"?items.map(render):<details className="td-more" key={status}><summary>{status==="paused"?"暂停":"已归档"} · {items.length}</summary>{items.map(render)}</details>:null;
 })}</>;
}
export function Habits({state:s,today,run,row,data,complete,restore}:Tools&{data?:Signals;complete:(e:Entry,d:string)=>void;restore:(k:string)=>void}){
 const done=new Set(s.history.map(h=>h.key));
 const percent=(n:number|null)=>n===null?"—":n+"%";
 return <><Add label="新习惯名称" save={title=>run(v=>({...v,tasks:[...v.tasks,{...newTask(title,today),daily:true,date:today}]}))}/>
 {s.tasks.filter(t=>t.daily).map(t=>{
   const r=t.habit||{mode:"daily"},occ=nextHabit(t,today,done),stats=habitStats(t,today,done);
   const patch=(value:Partial<HabitRule>,extra:Partial<Task>={})=>run(v=>{
     check(v.tasks.find(x=>x.id===t.id),t);
     return {...v,tasks:v.tasks.map(x=>x.id===t.id?{...x,...extra,habit:{...r,...value}}:x)};
   });
   const receipt=s.history.find(h=>h.key===occurrenceKey(t,today));
   return <details className="td-collection" key={t.id}><summary>{t.title}<small>{receipt?(receipt.auto?"自动":"手动")+"完成":habitName(t)}</small></summary>
    {row({task:t,occ:occ||today},"习惯")}
    {r.signal&&<p className="td-caption">{signals[r.signal]} · {data?.[r.signal]??"未知"}{r.signal==="research"&&data?.entries!=null?" · "+data.entries+" 条科研记录":""}</p>}
    <p>连续 {stats.streak} 天　7 天 {percent(stats.week)}　30 天 {percent(stats.month)}</p>
    <div className="td-heat">{stats.cells.map(c=><button key={c.day} data-hit={c.hit} data-due={c.due} aria-label={c.day+(c.hit?"撤销打卡":"补打卡")} title={c.day} disabled={!c.hit&&!c.due} onClick={()=>c.hit?restore(occurrenceKey(t,c.day)):complete({task:t,occ:c.day},c.day)}>{+c.day.slice(-2)}</button>)}</div>
    <div className="td-actions">
      {r.mode==="condition"&&!r.triggered?.includes(today)&&<button onClick={()=>void patch({triggered:[...r.triggered||[],today]})}>今天触发</button>}
      {occ&&<button onClick={()=>void patch({},{skippedDates:[...t.skippedDates||[],occ]})}>跳过 {occ.slice(5)}</button>}
      {t.skippedDates?.includes(today)&&<button onClick={()=>void patch({},{skippedDates:t.skippedDates?.filter(d=>d!==today)})}>恢复今天</button>}
      <button onClick={()=>void patch(r.paused?{paused:undefined,leave:r.paused<today?[...r.leave||[],{from:r.paused,to:plusDays(today,-1)}]:r.leave}:{paused:today})}>{r.paused?"恢复习惯":"暂停"}</button>
      {r.leave?.some(l=>l.from<=today&&l.to>=today)?<button onClick={()=>void patch({leave:r.leave?.flatMap(l=>l.to<today||l.from>today?[l]:l.from<today?[{from:l.from,to:plusDays(today,-1)}]:[])})}>结束请假</button>:<label>请假至 <input type="date" min={today} onChange={e=>{if(e.target.validity.valid&&e.target.value)void patch({leave:[...r.leave||[],{from:today,to:e.target.value}]})}}/></label>}
    </div>
   </details>;
 })}</>;
}
export function Inbox({items,row,run,state,today}:Tools&{items:Task[]}){
 const [selected,select]=useState<string[]|null>(null);
 function apply(change:Partial<Task>){
   void run(s=>({...s,tasks:s.tasks.map(t=>{
     if(!selected?.includes(t.id))return t;
     check(items.find(x=>x.id===t.id),t);return {...t,...change,organized:true};
   })}),"已整理到全部待办").then(ok=>{if(ok)select(null)});
 }
 if(!items.length)return <p className="td-empty">收集箱已清空。</p>;
 return <><div className="td-plan-tools"><button onClick={()=>select(selected?null:[])}>{selected?"取消":"批量整理"}</button>
 {selected&&<><button onClick={()=>select(items.map(t=>t.id))}>全选</button>
 <select aria-label="批量分类" disabled={!selected.length} value="" onChange={e=>apply({category:e.target.value})}><option value="" disabled>移入分类</option>{state.categories.map(c=><option key={c}>{c}</option>)}</select>
 <button disabled={!selected.length} onClick={()=>apply({planDate:today})}>安排今天</button></>}</div>
 {items.map(t=>selected?<label key={t.id} className="td-select-row"><input type="checkbox" checked={selected.includes(t.id)} onChange={e=>select(e.target.checked?[...selected,t.id]:selected.filter(x=>x!==t.id))}/>{t.title}</label>:row({task:t,occ:t.date},"inbox"))}</>;
}
export function Review(props:Tools){
 const {state:s,today,go,row}=props;
 const [offset,shift]=useState(0);
 const w=weeklyReview(s,plusDays(today,offset));
 const ids=new Set(w.delayed.map(x=>x.id));
 const done=new Set(s.history.map(h=>h.key));
 const tasks=s.tasks.filter(t=>!t.daily&&!t.disposition&&!done.has(t.id+"@once")&&(ids.has(t.id)||w.upcoming.some(d=>d.day===t.planDate||d.day===t.date)));
 return <div className="td-review">
  <div className="td-plan-tools"><button onClick={()=>shift(offset-7)}>上一周</button>{w.start.slice(5)} — {w.end.slice(5)}<button disabled={!offset} onClick={()=>shift(offset+7)}>下一周</button></div>
  <h2>完成 {w.completed} 项{w.rate!==null&&" · 计划完成率 "+w.rate+"%"}</h2>
  {w.categories.map(c=><p key={c.category}>{c.category}　{c.count} 项　{c.minutes>0?duration(c.minutes):"未记录用时"}</p>)}
  <h2>习惯</h2>{w.habits.map(d=><p key={d.day}>{d.day.slice(5)}　{d.rate===null?"—":d.rate+"%"}　{d.hits} / {d.total}</p>)}
  {!!w.delayed.length&&<><h2>推迟过的任务</h2>{w.delayed.map(t=><p key={t.id}>{t.title} · {t.count} 次</p>)}</>}
  {!!w.stale.length&&<p>两周未推进 · {w.stale.join("、")}</p>}
  <h2>下周安排</h2>
  {w.upcoming.map(d=><p key={d.day}>{d.day.slice(5)}　{d.minutes?duration(d.minutes):""}{d.unknown?" "+d.unknown+" 项未估时":""}{d.minutes>d.available?" 超出可用时间":""}{d.due.length?" 截止 · "+d.due.map(t=>t.title).join("、"):""}</p>)}
  <div className="td-plan-tools"><button onClick={()=>go("inbox")}>收集箱 {w.inbox}</button><button onClick={()=>go("ideas")}>灵感池 {w.ideas}</button></div>
  <details><summary>调整安排</summary>{tasks.map(task=>row({task,occ:task.date},"review"))}</details>
 </div>;
}
