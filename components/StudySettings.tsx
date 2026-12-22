"use client";
import { useRef, useState } from "react";
import type { StudySettings as Settings, StudySnapshot } from "@/types/study";
import {shanghaiDay} from "@/lib/studyScheduler";
import "./cet/cet.css";
import { CetSelect } from "./cet/CetSelect";
import styles from "./StudyPanel.module.css";

export function StudySettings({batch, value, save, onSaved, order, motion, paused, onPause, onProfile}: {
  batch?: React.ReactNode;
  value:Settings;save:(settings:Partial<Settings>)=>Promise<StudySnapshot>;onSaved:(snapshot:StudySnapshot)=>void;
  order:"ordered"|"random";motion:boolean;
  paused:boolean;onPause:()=>void;onProfile:()=>void;
}) {
  const [edits,setEdits]=useState<Partial<Settings>>({}),[status,setStatus]=useState("");
  const draft={...value,...edits};
  const pending=useRef<Partial<Settings>|null>(null),saving=useRef(false);
  const callbacks=useRef({save,onSaved});callbacks.current={save,onSaved};
  const flush=useRef<()=>Promise<void>>(async()=>{});
  flush.current=async()=>{
    if(saving.current||!pending.current)return;
    saving.current=true;setStatus("保存中");
    while(pending.current){
      const next=pending.current;pending.current=null;
      try { const snapshot=await callbacks.current.save(next);callbacks.current.onSaved(snapshot); }
      catch { pending.current={...next,...(pending.current as Partial<Settings>|null)};setStatus("未保存");saving.current=false;return; }
    }
    saving.current=false;setEdits({});setStatus("");
  };
  function change(patch:Partial<Settings>){
    setEdits(current=>({...current,...patch}));pending.current={...pending.current,...patch};
    void flush.current();
  }
  type Quantity = "reviewsPerDay"|"newPerDay"|"naturalBelow"|"blockNewAt"|"oldestPercent"|"forgotMinutes"|"unsureMinutes"|"reviewsPerNew";
  function number(key:Quantity,label:string,max:number,unit:string,min=1){
    return <div className={styles.settingRow}><label htmlFor={"study-"+key}>{label}</label><div className={styles.fieldUnit}>
      <input key={key+"-"+draft[key]} id={"study-"+key} aria-label={label} type="number" min={min} max={max} defaultValue={draft[key]}
        onBlur={e=>{
          const raw=e.target.valueAsNumber;
          const n=Number.isFinite(raw)?Math.max(min,Math.min(max,Math.round(raw))):(draft[key]??min);
          e.target.value=String(n);if(n!==draft[key])change({[key]:n});
        }} onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur();}}/><span>{unit}</span>
    </div></div>;
  }
  return <section className={styles.surface}>
    {batch}
    <h2>复习安排</h2>
    {number("reviewsPerDay","清积压时每日复习",300,"个旧词",30)}
    <div className={styles.settingRow}><label htmlFor="study-extra">今天额外复习</label><div className={styles.fieldUnit}><input id="study-extra" key={String(draft.reviewExtraDay)+":"+String(draft.reviewExtraCount)} type="number" min="0" max="300" defaultValue={draft.reviewExtraDay===shanghaiDay(new Date())?draft.reviewExtraCount??0:0}
      onBlur={e=>{const n=Math.max(0,Math.min(300,Math.round(e.target.valueAsNumber||0)));e.target.value=String(n);change({reviewExtraDay:shanghaiDay(new Date()),reviewExtraCount:n});}} onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur();}}/><span>个旧词</span></div></div>
    {number("oldestPercent","优先给最早到期词的名额",100,"%",0)}
    <p className={styles.caption}>其余名额优先给遗忘风险最高的旧词。清积压期间，完成设定的复习量才能打卡。</p>
    {number("naturalBelow","转为正常复习的到期词数门槛",Math.min(300,draft.blockNewAt??60),"个")}
    <p className={styles.caption}>无逾期且当天到期少于这个数时，转为每天复习全部到期旧词。学习日于北京时间凌晨 1 点切换。</p>
    <h2>新词安排</h2>
    {number("blockNewAt","当天到期达到多少就暂停新词",1000,"个",Math.max(50,draft.naturalBelow??50))}
    <p className={styles.caption}>清积压期间暂停新词。正常复习日达到门槛时，当天做完旧词后也暂停新词。</p>
    {number("newPerDay","每天最多学几个新词",1000,"个",0)}
    <div className={styles.settingRow}><span>学习顺序</span><CetSelect label="学习顺序" value={draft.learningOrder??"mixed"} options={[{key:"review_first",text:"先复习，再学新词"},{key:"mixed",text:"复习时穿插新词"}]} onChange={v=>change({learningOrder:v as Settings["learningOrder"]})}/></div>
    {draft.learningOrder==="mixed"&&number("reviewsPerNew","每复习多少词，学 1 个新词",100,"词")}
    <div className={styles.settingRow}><div><span>目标记住率</span><p>越高，复习越频繁</p></div><CetSelect label="目标记住率" value={String(draft.retention)} options={[.85,.9,.95].map(n=>({key:String(n),text:Math.round(n*100)+"%"}))} onChange={n=>change({retention:Number(n)})}/></div>
    {number("forgotMinutes","不记得后，再次出现",120,"分钟")}
    {number("unsureMinutes","模糊但正确，再次出现",120,"分钟")}
    <div className={styles.settingRow}><span>出词顺序</span><div className={styles.segmented}><button aria-pressed={(draft.displayOrder??order)==="ordered"} data-ui-target="study.order" onClick={()=>change({displayOrder:"ordered"})}>顺序</button><button aria-pressed={(draft.displayOrder??order)==="random"} data-ui-target="study.order" onClick={()=>change({displayOrder:"random"})}>乱序</button></div></div>
    <div className={styles.settingRow}><span>切词动效</span><div className={styles.segmented}><button aria-pressed={draft.motion??motion} onClick={()=>change({motion:true})}>轻柔</button><button aria-pressed={!(draft.motion??motion)} onClick={()=>change({motion:false})}>关闭</button></div></div>
    <div className={styles.settingRow}><label htmlFor="study-remind">打开网站时提醒</label><input id="study-remind" className={styles.switch} type="checkbox" checked={draft.reminders} onChange={e=>change({reminders:e.target.checked})}/></div>
    <div className={styles.settingRow}><span>阅读画像</span><button onClick={onProfile}>查看</button></div>
    <div className={styles.settingRow}><span>{paused?"学习已暂停":"暂停学习"}</span><button data-ui-target="study.pause" onClick={onPause}>{paused?"恢复":"暂停"}</button></div>
    {status&&<div className={styles.saveStatus} role="status">{status}{status==="未保存"&&<button onClick={()=>void flush.current()}>重试</button>}</div>}
  </section>;
}
