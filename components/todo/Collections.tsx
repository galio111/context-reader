"use client";
import {useState,type ReactNode} from "react";
import {type Entry,type Task,type TodoData,type View,occurrenceKey,plusDays,nextHabit} from "./planner-model";
import {completeCollection,undoRecord,habitStats,habitSource,type Signals} from "./planning";
import {NotePhotos,Gallery} from "./NotePhotos";
import {newTask} from "./PlanViews";

import {Materials,habitName,signals} from "./TaskDetails";
import type {HabitRule} from "@/lib/privateTodoState";
import type {Change} from "./useTodoStore";

export type Tools={
 state:TodoData;today:string;row:(e:Entry,title:string)=>ReactNode;
 run:(c:Change,msg?:string)=>Promise<boolean>;go:(v:View)=>void;
};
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
export function Ideas({state:s,today,run,wishes}:Tools&{wishes:boolean}){
 const field=wishes?"wishes":"ideas";
 const items=s[field]||[];
 const label=wishes?"心愿":"灵感";
 const finished=s.history.filter(h=>h.collection?.list===field);
 return <>
 <Add label={wishes?"想做的事…":"记一个灵感…"} save={title=>run(v=>({...v,[field]:[{id:crypto.randomUUID(),title,created:today},...v[field]||[]]}))}/>
 {items.map(i=><div className="td-idea-row" key={i.id}>
   <button type="button" className="td-tick" role="checkbox" aria-checked={false} aria-label={"完成「"+i.title+"」"} onClick={()=>{
     const at=Date.now(),id=crypto.randomUUID();
     void run(v=>completeCollection(v,field,i,at,id),"已完成「"+i.title+"」");
   }}/>
   <details className="td-collection"><summary>{i.title}<small>{i.created.slice(5)}</small></summary>
   <form className="td-inline" key={JSON.stringify(i)} onSubmit={e=>{
     e.preventDefault();
     if(e.currentTarget.querySelector("button:disabled"))return;
     const data=new FormData(e.currentTarget),action=(e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
     if(action==="remove"&&!confirm("删除这条"+label+"？"))return;
     const item={...i,images:data.getAll("images").map(String),title:String(data.get("title")).trim(),notes:String(data.get("notes")),source:String(data.get("source"))};
     void run(v=>{
       check(v[field]?.find(x=>x.id===i.id),i);
       const rest=v[field]!.filter(x=>x.id!==i.id);
       if(action==="remove")return {...v,[field]:rest};
       if(action==="plan")return {...v,[field]:rest,tasks:[...v.tasks,{...newTask(item.title,today),planDate:plusDays(today,1),images:item.images,notes:[item.notes,item.source].filter(Boolean).join("\n")}]};
       if(action==="wish")return {...v,[field]:rest,wishes:[item,...v.wishes||[]]};
       return {...v,[field]:v[field]!.map(x=>x.id===i.id?item:x)};
     },action==="plan"?"已加入明天的计划":action==="wish"?"已移到心愿清单":action==="remove"?"已删除":"已保存");
   }}>
     <label>{label}<input name="title" required defaultValue={i.title} maxLength={4096}/></label>
     <NotePhotos notes={i.notes} initial={i.images}/>
     <label>来源或链接<input name="source" defaultValue={i.source} maxLength={4096}/></label>
     <div className="td-actions"><button>保存</button><button value="plan">安排到明天</button>{!wishes&&<button value="wish">移到心愿清单</button>}<button value="remove">删除</button></div>
   </form><Materials text={i.source}/>
 </details></div>)}
 {!!finished.length&&<details className="td-done"><summary>已完成 · {finished.length}</summary>
  {finished.map(h=><div key={h.key} className="td-idea-row td-checked">
    <button type="button" className="td-tick" role="checkbox" aria-checked={true} aria-label={"恢复「"+h.title+"」"}
      onClick={()=>void run(v=>undoRecord(v,h.key),"已恢复到"+(wishes?"心愿清单":"灵感池"))}><svg viewBox="0 0 20 20" aria-hidden><path d="M4 10l4 4 8-9" pathLength="1"/></svg></button>
    <div className="td-idea-past"><strong>{h.title}</strong><Gallery images={h.collection?.item.images??[]}/><small>{h.occ.slice(5)}</small></div>
  </div>)}
 </details>}
 </>;
}
export function Habits({state:s,today,run,row,data,complete,restore}:Tools&{data?:Signals;complete:(e:Entry,d:string)=>void;restore:(k:string)=>void}){
 const done=new Set(s.history.map(h=>h.key));
 const percent=(n:number|null)=>n===null?"—":n+"%";
 const [optional,select]=useState(false);
 return <><div className="td-habit-add"><select aria-label="新习惯类型" value={optional?"optional":"required"} onChange={e=>select(e.target.value==="optional")}><option value="required">必做</option><option value="optional">选做</option></select><Add label="新习惯名称" save={title=>run(v=>({...v,tasks:[...v.tasks,{...newTask(title,today),daily:true,date:today,habit:{mode:"daily",optional}}]}))}/></div>
 {s.tasks.filter(t=>t.daily&&!t.dailyUntil).map(t=>{
   const r=t.habit||{mode:"daily"},occ=nextHabit(t,today,done),stats=habitStats(t,today,done);
   const patch=(value:Partial<HabitRule>,extra:Partial<Task>={})=>run(v=>{
     check(v.tasks.find(x=>x.id===t.id),t);
     return {...v,tasks:v.tasks.map(x=>x.id===t.id?{...x,...extra,habit:{...r,...value}}:x)};
   });
   const source=habitSource(t);
   const receipt=s.history.find(h=>h.key===occurrenceKey(t,today));
   return <div key={t.id} className="td-habit-row">
    <button className="td-kind" data-optional={!!r.optional} aria-label={t.title+"，改为"+(r.optional?"必做":"选做")} onClick={()=>void patch({optional:!r.optional})}>{r.optional?"选做":"必做"}</button>
    <button type="button" className="td-delete-habit" aria-label={"删除习惯「"+t.title+"」"} onClick={()=>{
      if(!confirm("删除习惯「"+t.title+"」？以前的打卡记录会保留。"))return;
      void run(v=>{
        check(v.tasks.find(x=>x.id===t.id),t);
        return {...v,tasks:v.tasks.filter(x=>x.id!==t.id)};
      },"已删除习惯「"+t.title+"」");
    }}>删除</button>
    <details className="td-collection"><summary>{t.title}<small>{source&&!receipt?"自动打卡":receipt?(receipt.auto?"自动":"手动")+"完成":habitName(t)}</small></summary>
    {row({task:t,occ:occ||today},"习惯")}
    {source&&<p className="td-caption">{signals[source]} · {source==="reviewGoal"&&data?.reviewGoal!=null?(data.reviewGoal?"已达标":"未达标"):data?.[source]??"未知"}{source==="research"&&data?.entries!=null?" · "+data.entries+" 条科研记录":""}</p>}
    <p>连续 {stats.streak} 天　7 天 {percent(stats.week)}　30 天 {percent(stats.month)}</p>
    <div className="td-heat">{stats.cells.map(c=><button key={c.day} data-hit={c.hit} data-due={c.due} aria-label={c.day+(c.hit?"撤销打卡":"补打卡")} title={c.day} disabled={!c.hit&&!c.due} onClick={()=>c.hit?restore(occurrenceKey(t,c.day)):complete({task:t,occ:c.day},c.day)}>{+c.day.slice(-2)}</button>)}</div>
    <div className="td-actions">
      {r.mode==="condition"&&!r.triggered?.includes(today)&&<button onClick={()=>void patch({triggered:[...r.triggered||[],today]})}>今天触发</button>}
      {occ&&<button onClick={()=>void patch({},{skippedDates:[...t.skippedDates||[],occ]})}>跳过 {occ.slice(5)}</button>}
      {t.skippedDates?.includes(today)&&<button onClick={()=>void patch({},{skippedDates:t.skippedDates?.filter(d=>d!==today)})}>恢复今天</button>}
      <button onClick={()=>void patch(r.paused?{paused:undefined,leave:r.paused<today?[...r.leave||[],{from:r.paused,to:plusDays(today,-1)}]:r.leave}:{paused:today})}>{r.paused?"恢复习惯":"暂停"}</button>
      {r.leave?.some(l=>l.from<=today&&l.to>=today)?<button onClick={()=>void patch({leave:r.leave?.flatMap(l=>l.to<today||l.from>today?[l]:l.from<today?[{from:l.from,to:plusDays(today,-1)}]:[])})}>结束请假</button>:<label>请假至 <input type="date" min={today} onChange={e=>{if(e.target.validity.valid&&e.target.value)void patch({leave:[...r.leave||[],{from:today,to:e.target.value}]})}}/></label>}
    </div>
   </details></div>;
 })}</>;
}
