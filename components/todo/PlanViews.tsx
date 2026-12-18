"use client";
import {useState,type ReactNode} from "react";
import {taskGroups,dateLabel,isoDay,plusDays,type Task,type Completed,type Entry} from "./planner-model";
import {dailyPlan,movePlan} from "./daily-plan";
import type {Tools} from "./Collections";
import {EditorDialog} from "./TodoEditors";

export function newTask(title:string,created:string):Task{
  return {id:crypto.randomUUID(),title,created,category:"",date:"",time:"",lead:0,daily:false,priority:"",missed:"skip"};
}

function Picker({state,planned,today,day,close,run}:{state:Tools["state"];planned:Task[];today:string;day:string;close:()=>void;run:Tools["run"]}){
  const [query,search]=useState(""),[ids,select]=useState<string[]>([]),[busy,wait]=useState(false);
  const included=new Set(planned.map(t=>t.id));
  const groups=taskGroups(state,"all",today,day,Date.now()).map(g=>({
    ...g,items:g.rows.map(r=>r.task).filter(t=>!t.dailyUntil||included.has(t.id))
  }));
  const available=groups.flatMap(g=>g.items);
  const visible=groups.map(g=>({...g,items:g.items.filter(t=>(t.title+g.title).toLowerCase().includes(query.trim().toLowerCase()))}))
    .filter(g=>g.items.length);
  return <EditorDialog title="从待办中选" close={close}>
    <input type="search" autoFocus className="td-search" placeholder="搜标题或分类" aria-label="搜标题或分类" value={query} onChange={e=>search(e.target.value)}/>
    <div className="td-options">{visible.map(g=><section key={g.category}>
      <h3>{g.title}</h3>{g.items.map(t=><label key={t.id}>
      <input type="checkbox" disabled={included.has(t.id)||busy} checked={included.has(t.id)||ids.includes(t.id)} onChange={e=>select(e.target.checked?[...ids,t.id]:ids.filter(id=>id!==t.id))}/>
      <span>{t.title}<small>{[t.dailyUntil?"每天至 "+t.dailyUntil.slice(5):t.date&&(t.date<today?"已逾期 · ":"")+dateLabel(t.date)+"截止",included.has(t.id)?"已在"+(day===today?"今天":"明天"):t.planDate&&"原计划 "+t.planDate.slice(5)].filter(Boolean).join(" · ")}</small></span>
    </label>)}</section>)}
    {!visible.length&&<p className="td-empty">{available.length?"没找到这项待办。":"没有其他待办了。"}</p>}</div>
    <div className="td-actions"><button disabled={busy||!ids.length} className="td-primary" onClick={async()=>{
      wait(true);
      const ok=await run(s=>ids.reduce((v,id)=>movePlan(v,id,available.find(t=>t.id===id)?.planDate||"",day),s),"已安排 "+ids.length+" 项");
      wait(false);if(ok)close();
    }}>安排到{day===isoDay()?"今天":"明天"}{ids.length?" · "+ids.length:""}</button><button onClick={close}>取消</button></div>
  </EditorDialog>;
}

export function PlanView({state,today,row,run,go,plan,tomorrow,history,events,complete,record,drafts,setDraft}:Tools & {
  plan:ReturnType<typeof dailyPlan>;tomorrow:boolean;history:ReactNode;events:ReactNode;
  drafts:Record<string,string>;setDraft:(key:string,text:string)=>void;
  complete:(e:Entry)=>Promise<boolean>;record:(h:Completed)=>Promise<boolean>;
}){
  const day=tomorrow?plusDays(today,1):today;
  const [activity,log]=useState(false),[picker,pick]=useState(false),[busy,wait]=useState(false);
  const [repeat,setRepeat]=useState(false);
  const [start,setStart]=useState(day),[end,setEnd]=useState(plusDays(day,6));
  const invalidRange=repeat&&(!start||!end||start>end);
  const draftKey=activity?"activity":day;
  const draft=drafts[draftKey]||"",set=(text:string)=>setDraft(draftKey,text);
  const planned=tomorrow?plan.tomorrow:plan.remaining;
  const count=planned.length+(tomorrow?0:plan.required.length);
  const lines=draft.split(/\r?\n/).map(t=>t.trim().replace(/^(?:[-*•]\s+|\d+[、.．]\s*(?!\d))/,"").trim()).filter(Boolean);
  const recent=new Map<string,number>();
  for(const h of state.history){
    if(h.activity&&isoDay(h.finished)>=plusDays(today,-29))recent.set(h.title,(recent.get(h.title)||0)+1);
  }
  async function save(titles:string[]){
    if(busy||invalidRange||!titles.length)return;
    wait(true);
    let ok=false;
    if(activity){
      const title=titles[0],task=newTask(title,today);
      const matches=[...plan.habits,...plan.remaining.map(task=>({task,occ:task.dailyUntil?today:task.planDate||task.date}))].filter(e=>e.task.title===title);
      if(matches.length===1)ok=await complete(matches[0]);
      else ok=await record({key:task.id+"@once",taskId:task.id,title,category:"",activity:true,daily:false,occ:today,finished:Date.now()});
    }else if(repeat){
      const added=titles.map(title=>({...newTask(title,today),daily:true,date:start,dailyUntil:end}));
      ok=await run(s=>({...s,tasks:[...s.tasks,...added]}),"已安排 "+added.length+" 项 · "+start.slice(5)+" 至 "+end.slice(5)+" 每天");
      if(ok)setRepeat(false);
    }else{
      const added=titles.map(title=>{
        const date=/^明天.+/.test(title)?plusDays(today,1):/^今天.+/.test(title)?today:day;
        return {...newTask(title.replace(/^(今天|明天)\s*(?=\S)/,""),today),planDate:date};
      });
      ok=await run(s=>({...s,tasks:[...s.tasks,...added]}),added.some(t=>t.planDate!==day)?"已按日期加入计划":undefined);
    }
    if(ok)set("");
    wait(false);
  }
  function section(label:string,entries:Entry[],habit=false){
    if(!entries.length)return null;
    return <section className="td-group"><h2>{label}<span>{entries.length}</span>
      {habit&&<button className="td-link" onClick={()=>go("habits")}>管理习惯</button>}</h2>
      {entries.map(e=>row(e,label))}</section>;
  }
  const done=plan.finished.filter(h=>!h.importedWithoutCompletionDate);
  return <>
    <div className="td-balance">{tomorrow?"已安排 "+count+" 项":count?"还剩 "+count+" 项":"今天的必做都完成了"}
      {!tomorrow&&!!plan.overdueCount&&<span className="td-late">{plan.overdueCount} 项逾期</span>}
      {!tomorrow&&!!plan.optional.length&&<span>另有 {plan.optional.length} 项选做</span>}
      {!tomorrow&&<button className="td-link" onClick={()=>go("all")}>全部待办 {plan.pending.length} ›</button>}
    </div>
    <form className="td-note" data-compact={!tomorrow&&!draft&&!activity&&!repeat} onSubmit={e=>{e.preventDefault();void save(activity?[draft.trim()].filter(Boolean):lines)}}>
      <textarea id="plan-input" aria-label={activity?"记录已做的事":tomorrow?"明天的计划":"今天的待办"} rows={tomorrow?4:1} maxLength={4096} disabled={busy}
        placeholder={repeat?"每天要做什么？每行一件事":activity?"刚做完什么？例如洗澡、洗衣服":tomorrow?"明天想完成什么？每行写一件事":"今天要做…"}
        value={draft} onChange={e=>set(e.target.value)} onKeyDown={e=>{
          if(e.key==="Enter"&&!e.nativeEvent.isComposing&&e.nativeEvent.keyCode!==229&&!e.shiftKey&&(activity||(!tomorrow&&!repeat)||e.metaKey||e.ctrlKey)){
            e.preventDefault();e.currentTarget.form?.requestSubmit();
          }
        }}/>
      {repeat&&<div className="td-range">
        <label>从<input aria-label="短期开始日期" type="date" required value={start} onChange={e=>{
          const d=e.target.value;setStart(d);if(d&&d>end)setEnd(plusDays(d,6));
        }}/></label>
        <label>至<input aria-label="短期结束日期" type="date" required min={start} value={end} onChange={e=>setEnd(e.target.value)}/></label>
        <small>{invalidRange?"请选择有效的起止日期":"共 "+(Math.round((Date.parse(end)-Date.parse(start))/86400000)+1)+" 天"}</small>
      </div>}
      <div>
        {!activity&&<button type="button" className="td-link td-short-daily" aria-pressed={repeat} disabled={busy} onClick={()=>setRepeat(!repeat)}>{repeat?"✓ 短期每天":"短期每天"}</button>}
        {!repeat&&!tomorrow&&<button type="button" className="td-link" disabled={busy} aria-pressed={activity} onClick={()=>{log(!activity);requestAnimationFrame(()=>document.getElementById("plan-input")?.focus())}}>{activity?"＋ 加待办":"✓ 记已做"}</button>}
        {!activity&&!repeat&&<button type="button" className="td-link" onClick={()=>pick(true)}>从待办中选</button>}
        <button className="td-primary" disabled={busy||!lines.length||invalidRange}>{busy?"保存中…":activity?"记为完成":repeat?"添加每天的任务":tomorrow?"加入明天":"添加"}</button>
      </div>
    </form>
    {activity&&recent.size>0&&<div className="td-repeat"><small>近 30 天</small>{[...recent].slice(0,8).map(([title,n])=>
      <button key={title} disabled={busy||!!draft} onClick={()=>void save([title])}>{title} · {n} 次</button>)}</div>}
    {section(tomorrow?"明天要做":"待办",planned.map(task=>({task,occ:task.dailyUntil?day:task.planDate||task.date||day})))}
    {!tomorrow&&section("必做习惯",plan.required,true)}
    {!tomorrow&&section("选做习惯",plan.optional,!plan.required.length)}
    {events}
    {!tomorrow&&!!done.length&&<details className="td-done"><summary>今天已完成 · {done.length}</summary>{history}</details>}
    {picker&&<Picker state={state} planned={planned} today={today} run={run} day={day} close={()=>pick(false)}/>}
  </>;
}
