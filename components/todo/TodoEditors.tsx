"use client";
import {useEffect, useRef, useState, type FormEvent, type ReactNode} from "react";
import {Gallery} from "./NotePhotos";
import {HabitFields} from "./TaskDetails";
import {categoryColor,categoryPalette,priorityCode} from "./daily-plan";
import {dueTime,isoDay,plusDays,defaultUrgentColor,priorityLabels,priorityChoice,priorityFields, type Task, type Settings, type CategoryRename} from "./planner-model";

export function EditorDialog({title, close, children}: {title:string;close:()=>void;children:ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {const el = ref.current; if (!el?.open) el?.showModal(); return () => el?.close()}, []);
  return <dialog ref={ref} className="td-dialog" aria-label={title} onCancel={e=>{e.preventDefault();close()}}>
    <div className="td-heading"><h2>{title}</h2><button type="button" aria-label={title==="待办设置"?"关闭设置":"关闭"+title} onClick={close}>关闭</button></div>{children}
  </dialog>;
}
export function InlineEditor({task,categories, save, cancel}: {state:import("./planner-model").TodoData;task:Task;categories:string[];save:(task:Task)=>Promise<void>;cancel:()=>void}) {
  const [draft, set] = useState(task);
  const [error, setError] = useState(""), [saving, setSaving] = useState(false);
  const update = <K extends keyof Task>(key:K, value:Task[K]) => set(old=>({...old,[key]:value}));
  async function persist(value:Task) {
    if (saving || !value.title.trim()) return;
    if(value.dailyUntil!==undefined&&(!value.date||!value.dailyUntil||value.dailyUntil<value.date)){setError("请检查起止日期。");return}
    if(value.daily&&value.habit?.mode==="weekdays"&&!value.habit.weekdays?.length){setError("请选择星期。");return}
    setSaving(true);setError("");
    try {await save({...value,title:value.title.trim(),lead:0,time:value.date ? value.time : "",
      ...(value.daily ? {planDate:undefined,disposition:undefined,projectId:undefined,dependsOn:undefined,date:value.date||value.created} : {})})}
    catch(e){setError((e as Error).message);setSaving(false)}
  }
  function submit(event:FormEvent) {event.preventDefault();void persist(draft)}
  return <form className="td-inline" onSubmit={submit} onKeyDown={e=>{if(e.key==="Escape"&&!saving){e.preventDefault();cancel()}}}>
    <label>待办内容<input autoFocus required maxLength={4096} value={draft.title} onChange={e=>update("title",e.target.value)}/></label>
    {!draft.daily && !draft.disposition && draft.date && dueTime(draft.date,draft.time)<Date.now() && <div className="td-estimate td-overdue-tools">
      <strong>逾期处理</strong><div>
        <button type="button" disabled={saving} onClick={()=>void persist({...draft,planDate:plusDays(isoDay(),1)})}>安排明天做</button>
        <button type="button" disabled={saving} onClick={()=>void persist({...draft,date:plusDays(isoDay(),1)})}>截止延到明天</button>
        <button type="button" disabled={saving} onClick={()=>void persist({...draft,disposition:"waiting"})}>转为等待中</button>
        <button type="button" disabled={saving} onClick={()=>void persist({...draft,disposition:"cancelled"})}>取消任务</button>
      </div></div>}
    <div className="td-fields">
      <label>重复<select value={draft.dailyUntil!==undefined?"short":draft.daily?"daily":"once"} onChange={e=>{
        const mode=e.target.value,from=draft.planDate||draft.date||isoDay();
        set(old=>({...old,daily:mode!=="once",dailyUntil:mode==="short"?plusDays(from,6):undefined,
          date:mode==="short"?from:old.date,habit:mode==="short"?undefined:old.habit,
          missed:mode==="short"?"skip":old.missed}));
      }}><option value="once">一次性</option><option value="short">短期每天</option><option value="daily">习惯</option></select></label>
      <label>{draft.daily ? "从哪天起" : "截止日期"}<input type="date" required={draft.dailyUntil!==undefined} value={draft.date} onChange={e=>update("date",e.target.value)}/></label>
      {draft.dailyUntil!==undefined&&<label>重复至（含当天）<input type="date" required min={draft.date} value={draft.dailyUntil} onChange={e=>update("dailyUntil",e.target.value)}/></label>}
      {!draft.daily && <label>计划执行日期<input type="date" value={draft.planDate||""} onChange={e=>update("planDate",e.target.value||undefined)}/></label>}
      <label>具体时间<input type="time" value={draft.time} disabled={!draft.date && !draft.daily} onChange={e=>update("time",e.target.value)}/></label>
      <label>分类<select value={draft.category} onChange={e=>update("category",e.target.value)}><option value="">未分类</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>

    </div>
    {draft.daily&&draft.dailyUntil===undefined&&<HabitFields task={draft} set={set}/>}
    <details><summary>{draft.dailyUntil!==undefined?"标色":draft.daily?"漏做与标色":"优先级与标色"}</summary>
    <div className="td-fields">
      {!draft.daily&&<label>优先级<select value={priorityChoice(draft)} onChange={e=>set(old=>({...old,...priorityFields(e.target.value as keyof typeof priorityLabels)}))}>{Object.entries(priorityLabels).map(([value,label])=><option key={value} value={value}>{value ? priorityCode[value as keyof typeof priorityLabels]+" "+label : label}</option>)}</select></label>}
      <div><label>事项标色<input type="color" value={draft.color || defaultUrgentColor} onChange={e=>update("color",e.target.value)}/></label>
        {draft.color && <button type="button" className="td-link" onClick={()=>update("color",undefined)}>恢复自动标色</button>}</div>
      {draft.daily && draft.dailyUntil===undefined && <label>当天漏做<select value={draft.missed} onChange={e=>update("missed",e.target.value as Task["missed"])}><option value="skip">次日跳过</option><option value="carry">保留待补</option></select></label>}
    </div>
    </details>
    {!draft.daily && <>
      <Gallery images={draft.images??[]}/>
      <label>备注<textarea maxLength={32000} rows={2} value={draft.notes||""} onChange={e=>update("notes",e.target.value)}/></label>
      <label>任务状态<select value={draft.disposition||""} onChange={e=>update("disposition",(e.target.value||undefined) as Task["disposition"])}><option value="">待执行</option><option value="waiting">等待中</option><option value="cancelled">已取消</option></select></label>
    </>}
    <div className="td-actions"><button className="td-primary" disabled={saving}>{saving?"保存中…":"保存修改"}</button><button type="button" onClick={cancel} disabled={saving}>取消</button></div>
    {error && <p role="alert">{error}</p>}
  </form>;
}
export function SettingsEditor({settings,categories,onSave,close}: {settings:Settings;categories:string[];onSave:(next:Settings,added:string[],removed:string[],renamed:CategoryRename[])=>Promise<void>;close:()=>void}) {
  const [draft,set] = useState(settings), [category,setCategory] = useState("");
  const [rows,setRows] = useState(()=>categories.map(name=>({id:name, original:name, name, color:categoryColor(name,settings.categoryColors), deleted:false})));
  const [editing,setEditing] = useState<{id:string; previous:string}|null>(null);
  const updateRow = (id:string, patch:{name?:string;color?:string;deleted?:boolean}) => setRows(list=>list.map(row=>row.id===id?{...row,...patch}:row));
  const [error,setError] = useState(""), [saving,setSaving] = useState(false);
  const change = <K extends keyof Settings>(key:K,value:Settings[K])=>set(old=>({...old,[key]:value}));
  const add = () => {
    const name=category.trim();
    if(!name)return;
    if(rows.some(row=>!row.deleted && row.name.trim()===name)){setError("已存在同名分类。");return}
    setRows(list=>[...list,{id:"new:"+crypto.randomUUID(),original:"",name,color:categoryColor(name),deleted:false}]);setCategory("");setError("");
  };
  async function submit(e:FormEvent) {
    e.preventDefault(); if(saving)return;setSaving(true);setError("");
    const visible=rows.filter(row=>!row.deleted).map(row=>({...row,name:row.name.trim()}));
    if(category.trim())visible.push({id:"",original:"",name:category.trim(),color:categoryColor(category.trim()),deleted:false});
    const names=visible.map(row=>row.name);
    if(names.includes("") || new Set(names).size!==names.length){setError("分类名称不能为空或重复。");setSaving(false);return}
    const added=visible.filter(row=>!row.original).map(row=>row.name);
    const removed=rows.filter(row=>row.original && row.deleted).map(row=>row.original);
    const renamed=visible.filter(row=>row.original && row.original!==row.name).map(row=>({from:row.original,to:row.name}));
    try {await onSave({...draft,categoryColors:Object.fromEntries(visible.map(row=>[row.name,row.color])),emailAddress:draft.emailAddress.trim()},added,removed,renamed);close()}
    catch(e){setError((e as Error).message);setSaving(false)}
  }
  return <EditorDialog close={()=>{if(!saving)close()}} title="待办设置"><form onSubmit={submit}>
    <fieldset><legend>邮件提醒</legend>
      <label className="td-check-label"><input type="checkbox" checked={draft.emailEnabled} onChange={e=>change("emailEnabled",e.target.checked)}/>临近截止且还没勾选时发邮件</label>
      <p>仅一次性待办发送提醒，邮件包含标题和时间。时间按上海时区计算。</p>
      <label>收件邮箱<input type="email" autoComplete="email" required={draft.emailEnabled} value={draft.emailAddress} onChange={e=>change("emailAddress",e.target.value)}/></label>
      <div className="td-fields"><label>有时刻的事项提前几分钟<input type="number" min={0} max={10080} required value={draft.remindMinutes} onChange={e=>change("remindMinutes",Number(e.target.value))}/></label>
      <label>全天事项当天几点发信<input type="time" required value={draft.allDayTime} onChange={e=>change("allDayTime",e.target.value)}/></label></div>
    </fieldset>
    <fieldset><legend>显示颜色</legend>
      <label>紧急事项颜色<input type="color" value={draft.urgentColor || defaultUrgentColor} onChange={e=>change("urgentColor",e.target.value)}/></label>
      <p>用于提示今天截止或已经逾期的事项。</p>
    </fieldset>
    <fieldset><legend>录入习惯</legend>
      <label className="td-check-label"><input type="checkbox" checked={draft.learnDefaults} onChange={e=>change("learnDefaults",e.target.checked)}/>参考我的历史待办，建议分类和常用默认值</label>
      <label>新建每日任务时默认<select value={draft.defaultMissed} onChange={e=>change("defaultMissed",e.target.value as Settings["defaultMissed"])}><option value="skip">漏做自动跳过</option><option value="carry">漏做留到次日补办</option></select></label>
    </fieldset>
    <fieldset><legend>我的分类</legend><div className="td-category-list">{rows.filter(row=>!row.deleted).map(row=>
      <div key={row.id} className="td-category-row">
        <input aria-label={row.name+"的分类颜色"} type="color" value={row.color} onChange={e=>updateRow(row.id,{color:e.target.value})}/>
        {editing?.id===row.id ? <input autoFocus aria-label="修改分类名称" value={row.name} maxLength={64}
          onChange={e=>updateRow(row.id,{name:e.target.value})} onKeyDown={e=>{
            if(e.nativeEvent.isComposing || e.nativeEvent.keyCode===229)return;
            if(e.key==="Enter"){e.preventDefault();setEditing(null)}
            if(e.key==="Escape"){e.preventDefault();e.stopPropagation();updateRow(row.id,{name:editing.previous});setEditing(null)}
          }}/> : <span>{row.name}</span>}
        <button type="button" aria-label={(editing?.id===row.id?"完成改名":"改名")+"「"+row.name+"」"} disabled={saving}
          onClick={()=>setEditing(editing?.id===row.id ? null : {id:row.id,previous:row.name})}>{editing?.id===row.id?"完成":"改名"}</button>
        <button type="button" aria-label={"删除分类「"+row.name+"」"} disabled={saving} onClick={()=>{updateRow(row.id,{deleted:true});setEditing(null)}}>删除</button>
      </div>)}</div>
      <button className="td-link" type="button" onClick={()=>setRows(list=>[...list,...Object.keys(categoryPalette).filter(name=>!list.some(row=>row.name===name && !row.deleted)).map(name=>({id:crypto.randomUUID(),original:"",name,color:categoryPalette[name],deleted:false}))])}>添加建议分类</button>
      {rows.some(row=>row.deleted && row.original) && <div className="td-removed-categories">
        <p>保存后，这些分类下的待办将移到「未分类」。</p>
        {rows.filter(row=>row.deleted && row.original).map(row=><button type="button" key={row.id} disabled={saving} onClick={()=>updateRow(row.id,{deleted:false})}>撤销删除「{row.name}」</button>)}
      </div>}
      <div className="td-actions"><input aria-label="新分类名称" placeholder="新分类名称" maxLength={32} value={category} onChange={e=>setCategory(e.target.value)} onKeyDown={e=>{if(e.key==="Enter" && !e.nativeEvent.isComposing){e.preventDefault();add()}}}/><button type="button" onClick={add} disabled={!category.trim()}>添加</button></div>
    </fieldset>
    {error && <p role="alert">{error}</p>}
    <div className="td-actions"><button className="td-primary" disabled={saving}>{saving?"保存中…":"保存设置"}</button><button type="button" onClick={close} disabled={saving}>取消</button></div>
  </form></EditorDialog>;
}
