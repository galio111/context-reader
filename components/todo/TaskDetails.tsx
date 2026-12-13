"use client";
import {useEffect,useState} from "react";
import {focusReason,duration} from "./daily-plan";
import {blocked,remaining} from "./planning";
import {isoDay,type Task,type TodoData} from "./planner-model";
import {EditorDialog} from "./TodoEditors";
import type {Change} from "./useTodoStore";
import type {HabitRule} from "@/lib/privateTodoState";

const scenes=["宿舍","图书馆","实验室","教室","电脑","手机","外出"],energies=["高精力","中精力","低精力"];
export const signals={study:"单词复习次数",journal:"当日日记",experiment:"当日实验记录",research:"有科研记录的论文数"};
const modes={daily:"每天",weekdays:"指定星期",weekly:"每周几次",monthly:"每月几次",interval:"每隔几天",condition:"手动触发"};
export function Materials({text}:{text?:string}){
  return text?<p className="td-material">{text.split(/(https?:\/\/[^\s，。]+)/g).map((s,i)=>i%2?<a key={i} target="_blank" rel="noreferrer" href={s}>{s}</a>:s)}</p>:null;
}
export function habitName(t:Task){
  const r=t.habit;
  if(!r)return "每天";
  if(r.paused)return "暂停中";
  if(r.mode==="weekly"||r.mode==="monthly")return (r.mode==="weekly"?"每周 ":"每月 ")+(r.n||1)+" 次";
  if(r.mode==="weekdays")return "周"+r.weekdays?.map(n=>"日一二三四五六"[n]).join("、");
  if(r.mode==="interval")return "每 "+(r.n||1)+" 天";
  return modes[r.mode];
}
export function HabitFields({task,set}:{task:Task;set:(next:Task)=>void}){
  const r=task.habit||{mode:"daily"};
  const change=(patch:Partial<HabitRule>)=>set({...task,habit:{...r,...patch}});
  return <>
    <div className="td-fields">
      <label>频率<select value={r.mode} onChange={e=>change({mode:e.target.value as HabitRule["mode"],weekdays:r.weekdays||[1,2,3,4,5],n:1})}>{Object.entries(modes).map(([v,name])=><option key={v} value={v}>{name}</option>)}</select></label>
      {["interval","monthly","weekly"].includes(r.mode)&&<label>{r.mode==="interval"?"间隔天数":"目标次数"}<input type="number" required min={1} max={r.mode==="weekly"?7:r.mode==="monthly"?31:3650} value={r.n||""} onChange={e=>change({n:+e.target.value})}/></label>}
    </div>
    {r.mode==="weekdays"&&<div className="td-plan-tools">{[1,2,3,4,5,6,0].map(n=><button key={n} type="button" aria-pressed={r.weekdays?.includes(n)} onClick={()=>change({weekdays:r.weekdays?.includes(n)?r.weekdays.filter(v=>v!==n):[...r.weekdays||[],n]})}>周{"日一二三四五六"[n]}</button>)}</div>}
    <details><summary>任选一项与自动打卡</summary>
      <label>任选一项（每行一个）<textarea defaultValue={r.choices?.join("\n")} onChange={e=>change({choices:lines(e.target.value),signal:undefined})}/></label>
      <label>自动打卡来源<select disabled={!!r.choices?.length} value={r.signal||""} onChange={e=>change({signal:e.target.value as HabitRule["signal"]||undefined})}><option value="">关闭</option>{Object.entries(signals).map(([v,name])=><option value={v} key={v}>{name}</option>)}</select></label>
      {(r.signal==="study"||r.signal==="research")&&<label>达标数量<input required type="number" min={1} max={100000} value={r.threshold??1} onChange={e=>change({threshold:+e.target.value})}/></label>}
    </details>
  </>;
}
function lines(value:string){return value.split("\n").map(v=>v.trim()).filter(Boolean)}
function options(list:string[]){return list.map(v=><option key={v}>{v}</option>)}
export function TaskFields({task:t,set,state:s}:{task:Task;set:(next:Task)=>void;state:TodoData}){
  const patch=(v:Partial<Task>)=>set({...t,...v});
  return <>
    <label>步骤（每行一步）<textarea defaultValue={t.steps?.map(a=>a.title).join("\n")} onChange={e=>patch({steps:lines(e.target.value).map(title=>({title,done:!!t.steps?.find(a=>a.title===title)?.done}))})}/></label>
    <label>备注、资料与链接<textarea maxLength={32000} value={t.notes||""} onChange={e=>patch({notes:e.target.value})}/></label>
    <div className="td-fields">
      <label>所属项目<select value={t.projectId||""} onChange={e=>patch({projectId:e.target.value||undefined,milestone:false})}><option value="">无</option>{s.projects?.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
      {t.projectId&&<label className="td-check-label"><input type="checkbox" checked={!!t.milestone} onChange={e=>patch({milestone:e.target.checked})}/>里程碑</label>}
      <label>依赖任务<select value={t.dependsOn||""} onChange={e=>patch({dependsOn:e.target.value||undefined})}><option value="">无</option>{s.tasks.filter(a=>!a.daily&&a.id!==t.id).map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</select></label>
      <label>等待或协作对象<input maxLength={4096} value={t.waitingFor||""} onChange={e=>patch({waitingFor:e.target.value})}/></label>
      <label>实际投入（分钟）<input type="number" min={0} max={5256000} value={t.actualMinutes??""} onChange={e=>patch({actualMinutes:e.target.value?+e.target.value:undefined})}/></label>
      <label>剩余（分钟）<input type="number" min={0} max={5256000} placeholder="自动计算" value={t.remainingMinutes??""} onChange={e=>patch({remainingMinutes:e.target.value?+e.target.value:undefined})}/></label>
      <label>场景<select value={t.scene||""} onChange={e=>patch({scene:e.target.value})}><option value="">不限</option>{options(scenes)}</select></label>
      <label>精力<select value={t.energy||""} onChange={e=>patch({energy:e.target.value})}><option value="">不限</option>{options(energies)}</select></label>
    </div>
    <p>创建于 {t.created}</p>
  </>;
}
export type Filters={minutes?:number;scene?:string;energy?:string};
export function matches(t:Task,f:Filters){
  const n=remaining(t);
  return (!f.scene||f.scene===t.scene)&&(!f.energy||f.energy===t.energy)&&(!f.minutes||n!==undefined&&(f.minutes===-1?n>60:n<=f.minutes));
}
export function FilterTools({filter:f,set}:{filter:Filters;set:(value:Filters)=>void}){
  return <div className="td-plan-tools">
    <select aria-label="可用时间" value={f.minutes||0} onChange={e=>set({...f,minutes:+e.target.value})}><option value="0">不限时间</option>{[5,15,30,60].map(n=><option value={n} key={n}>{n} 分钟内</option>)}<option value="-1">超过一小时</option></select>
    <select aria-label="按场景筛选" value={f.scene||""} onChange={e=>set({...f,scene:e.target.value})}><option value="">全部场景</option>{options(scenes)}</select>
    <select aria-label="按精力筛选" value={f.energy||""} onChange={e=>set({...f,energy:e.target.value})}><option value="">不限精力</option>{options(energies)}</select>
    <button onClick={()=>set({})}>清空筛选</button>
  </div>;
}
export function FocusSession({task:t,state,mutate,close,finish}:{task:Task;state:TodoData;mutate:(c:Change)=>Promise<void>;close:()=>void;finish:()=>void}){
  const [started,start]=useState(0),[elapsed,tick]=useState(0),[error,report]=useState(""),[busy,setBusy]=useState(false);
  useEffect(()=>{if(started){const id=setInterval(()=>tick(Date.now()-started),500);return ()=>clearInterval(id)}},[started]);
  const done=new Set(state.history.map(h=>h.key));
  async function save(update:(a:Task)=>Task){
    setBusy(true);report("");
    try{await mutate(s=>{
      const current=s.tasks.find(a=>a.id===t.id);
      if(!current||JSON.stringify(current.steps)!==JSON.stringify(t.steps))throw Error("步骤有变动，请重试。");
      return {...s,tasks:s.tasks.map(a=>a.id===t.id?update(a):a)};
    });return true}catch(e){report((e as Error).message);return false}finally{setBusy(false)}
  }
  async function stop(){
    if(!started)return true;
    const n=Math.round((Date.now()-started)/60000);
    if(n&&!await save(a=>({...a,actualMinutes:(a.actualMinutes||0)+n,remainingMinutes:a.remainingMinutes==null?undefined:Math.max(0,a.remainingMinutes-n)})))return false;
    start(0);tick(0);return true;
  }
  async function exit(complete=false){if(!busy&&await stop()){close();if(complete)finish()}}
  return <EditorDialog title="专注" close={()=>void exit()}><section className="td-session">
    <h2>{t.title}</h2><p>{focusReason(t,isoDay(),state)}</p>
    {blocked(t,done)&&<p>需要先完成「{state.tasks.find(a=>a.id===t.dependsOn)?.title}」</p>}
    <Materials text={t.notes}/><Materials text={state.projects?.find(p=>p.id===t.projectId)?.source}/>
    {t.steps?.map((a,i)=><label className="td-check-label" key={i}><input type="checkbox" disabled={busy} checked={a.done} onChange={()=>void save(task=>({...task,steps:task.steps?.map((x,j)=>i===j?{...x,done:!x.done}:x)}))}/>{a.title}</label>)}
    <time>{String(Math.floor(elapsed/60000)).padStart(2,"0")}:{String(Math.floor(elapsed/1000)%60).padStart(2,"0")}</time>
    {t.actualMinutes? <small>累计 {duration(t.actualMinutes)}</small>:null}
    <div className="td-actions"><button disabled={busy} className="td-primary" onClick={()=>started?void stop():start(Date.now())}>{started?"停止并记录":"开始计时"}</button>
    {!t.disposition&&!done.has(t.id+"@once")&&<button disabled={busy} onClick={()=>void exit(true)}>完成任务</button>}</div>
    {error&&<p role="alert">{error}</p>}
  </section></EditorDialog>;
}
