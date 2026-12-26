"use client";
import {useState} from "react";
import {comprehensionGrades,type Check,type Report} from "@/lib/studyAccuracy";
import LearningLookup from "./LearningLookup";
import styles from "./StudyPanel.module.css";

function submit(body:object){
 return fetch("/api/study/accuracy",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),keepalive:true});
}

export function ReadingCheck({test,owner,busy,wait,update,next,refresh}:{test:Check;owner:string;busy:boolean;
 wait:(v:boolean)=>void;update:(q:Check,report?:Report)=>void;next:()=>void;refresh:()=>void}){
 const [help,mark]=useState(!!test.assisted);
 const [forgot,flag]=useState(false);
 const [error,warn]=useState("");
 const reference=test.reference;
 function lookup(){
  if(help||reference)return;
  mark(true);
  void submit({op:"help",question:test.question}).catch(()=>{ /* Also sent on reveal and rating. */ });
 }
 async function record(grade?:number){
  if(busy)return;
  wait(true);warn("");
  try{
   const r=await submit({op:grade?"grade":"reveal",question:test.question,help,forgot,grade});
   if(r.status===409){refresh();warn("这道题已更新，请重新打开小测。");return;}
   if(!r.ok)throw Error();
   const {item,report}=await r.json();
   mark(!!item.assisted);update(item,report);
  }catch{warn("未确认保存，请重试。");}
  finally{wait(false);}
 }
 return <section className={styles.reading}>
  <small>语境理解 · 中等偏难至难 · {test.sentence?.trim().split(/\s+/).length} 词 · {help?"划词辅助":"独立阅读"}</small>
  <div data-learning-lookup="" data-native-selection="blue">
   <LearningLookup owner={owner} title="语境理解" onLookup={lookup}/>
   <p lang="en">{test.sentence?.split(/(\b[A-Za-z]+\b)/).map((part,i)=>part.toLowerCase()===test.word?<strong key={i}>{part}</strong>:part)}</p>
  </div>
  <b>{test.prompt}</b>
  {!reference?<><p>先在心里回答，想想哪些原文支持你的判断。划选英文可查词或翻译，翻开前使用会单独统计。</p>
   <button className={styles.primary} disabled={busy} onClick={()=>void record()}>翻开参考答案</button></>:<>
   <div className={styles.reference}>
    <b>参考答案与依据</b><p>{reference.reasoning}</p>
    <b>整句翻译</b><p>{reference.translation}</p>
    <b>{test.word}</b>　{reference.meaning}
   </div>
   {test.grade?<p role="status">已记为{help?"辅助":"独立"} · {comprehensionGrades[test.grade-1][0]}　<button disabled={busy} onClick={next}>下一题</button></p>:<>
    <p>对照翻开前的理解自评。此时查词不会改变本题分组。</p>
    <label><input type="checkbox" checked={forgot} onChange={e=>flag(e.target.checked)}/> 目标词没记住，安排提前复核</label>
    <div className={styles.ratings}>{comprehensionGrades.map(([label,detail],index)=>
     <button key={label} disabled={busy} onClick={()=>void record(index+1)}>{label}<small>{detail}</small></button>)}</div>
   </>}
  </>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}

export function Recheck({item,update}:{item:NonNullable<Report["recheck"]>;update:(r:Report)=>void}){
 const [open,flip]=useState(false),[busy,wait]=useState(false),[error,warn]=useState(false);
 async function answer(known:boolean){
  wait(true);warn(false);
  try{
   const r=await submit({op:"recheck",question:item.id,known});
   if(!r.ok&&r.status!==409)throw Error();
   update(await r.json());
  }catch{warn(true);}finally{wait(false);}
 }
 return <section className={styles.check}><small>错词提前复核 · 每天最多 3 个，不影响正式复习</small>
  <h3>{item.word}</h3>
  {open?<><p>{item.meaning}</p><div>{[false,true].map(known=><button key={String(known)} disabled={busy} onClick={()=>void answer(known)}>{known?"记得":"没记住"}</button>)}</div></>:
   <button onClick={()=>flip(true)}>查看词义</button>}
  {error&&<p role="alert">保存失败，请重试。</p>}
 </section>;
}
