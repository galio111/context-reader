"use client";
import type {Task} from "./planner-model";
import {habitSource} from "./planning";
import type {HabitRule} from "@/lib/privateTodoState";
export const signals={reviewGoal:"每日单词复习目标",study:"单词复习次数",journal:"当日日记",experiment:"当日实验记录",research:"有科研记录的论文数"};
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
      <label>习惯类型<select value={r.optional?"optional":"required"} onChange={e=>change({optional:e.target.value==="optional"})}><option value="required">必做</option><option value="optional">选做</option></select></label>
      <label>频率<select value={r.mode} onChange={e=>change({mode:e.target.value as HabitRule["mode"],weekdays:r.weekdays||[1,2,3,4,5],n:1})}>{Object.entries(modes).map(([v,name])=><option key={v} value={v}>{name}</option>)}</select></label>
      {["interval","monthly","weekly"].includes(r.mode)&&<label>{r.mode==="interval"?"间隔天数":"目标次数"}<input type="number" required min={1} max={r.mode==="weekly"?7:r.mode==="monthly"?31:3650} value={r.n||""} onChange={e=>change({n:+e.target.value})}/></label>}
    </div>
    {r.mode==="weekdays"&&<div className="td-plan-tools">{[1,2,3,4,5,6,0].map(n=><button key={n} type="button" aria-pressed={r.weekdays?.includes(n)} onClick={()=>change({weekdays:r.weekdays?.includes(n)?r.weekdays.filter(v=>v!==n):[...r.weekdays||[],n]})}>周{"日一二三四五六"[n]}</button>)}</div>}

      <details><summary>任选一项</summary><label>每行一个选项<textarea defaultValue={r.choices?.join("\n")} onChange={e=>change({choices:lines(e.target.value),signal:undefined})}/></label></details>
      <label>自动打卡来源<select disabled={!!r.choices?.length} value={habitSource(task)||""} onChange={e=>change({manual:!e.target.value,signal:e.target.value as HabitRule["signal"]||undefined})}><option value="">关闭</option>{Object.entries(signals).map(([v,name])=><option value={v} key={v}>{name}</option>)}</select></label>
      {(r.signal==="study"||r.signal==="research")&&<label>达标数量<input required type="number" min={1} max={100000} value={r.threshold??1} onChange={e=>change({threshold:+e.target.value})}/></label>}

  </>;
}
function lines(value:string){return value.split("\n").map(v=>v.trim()).filter(Boolean)}
