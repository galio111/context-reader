"use client";
import {useEffect,useRef,useState} from "react";
import type {Example} from "@/lib/studyAccuracy";
import {nextCheck,summarize,type Check,type Score,type Kind} from "@/lib/studyAccuracy";
import {studyHistoryDays} from "@/lib/studyPresentation";
import styles from "./StudyPanel.module.css";
const labels:Record<Kind,[string,string]>={
 daily:["每日复习正确率","每词每天首次复习，自评答对含犹豫后答对。排除首次学习和撤销。"],
 fixed:["固定难度测试正确率","每日同一组 8 词，四选一，每词只记首次作答。重复练习可能提升分数。"],
 delay:["延迟回忆正确率","上次作答距今次至少 168 小时，按每日首次复习的自评计算。"],
 context:["陌生语境理解正确率","已学词的补充例句，排除原句和主例句。每句只测一次，可能在词典中见过。"]
};
const endpoint="/api/study/accuracy";
type Report={days:Score[];seen:string[]};
export function StudyAccuracy({today}:{today:string}){
 const [selected,select]=useState("");
 const dayKey=selected||today;
 const question=useRef<HTMLDivElement>(null);
 const [data,set]=useState<Report>(),[error,warn]=useState(""),[busy,wait]=useState(false);
 const [test,ask]=useState<Check>(),[chosen,pick]=useState(""),[retry,reload]=useState(0);
 useEffect(()=>{
  const c=new AbortController();
  fetch(endpoint,{signal:c.signal,cache:"no-store"}).then(async r=>{
   if(!r.ok)throw Error();const report=await r.json();
   if(!c.signal.aborted){set(report);warn("");}
  }).catch(()=>{if(!c.signal.aborted)warn("读取失败");});
  return ()=>c.abort();
 },[retry,today]);
 useEffect(()=>{
  if(test)question.current?.scrollIntoView({block:"center",behavior:"instant"});
 },[test]);
 const days=studyHistoryDays([],today,14).map(d=>d.day);
 async function start(kind:Check["kind"]){
  if(!data)return;
  wait(true);warn("");pick("");select("");
  try{
   let examples:Example[]=[];
   if(kind==="context"){
    const res=await fetch(endpoint+"?examples=1",{cache:"no-store"});
    if(!res.ok)throw Error();
    examples=await res.json();
   }
   const next=nextCheck(kind,examples,new Set(data.seen),today);
   ask(next??undefined);
   if(!next)warn(kind==="fixed"?"今日 8 题已完成":"暂无未测的补充例句，需要已学词的词典例句和足够的备选释义。");
  }catch{warn("读取例句失败，请重试。");}finally{wait(false);}
 }
 async function answer(value:string){
  if(!test||busy||chosen)return;
  wait(true);warn("");
  try{
   const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:test.kind,question:test.question,choice:value})});
   if(r.status===409){ask(undefined);warn("这道题已作答或已更新，请开始下一题。");reload(n=>n+1);return;}
   if(!r.ok)throw Error();
   set(await r.json());pick(value);
  }catch{warn("未确认保存，请重新提交。");}
  finally{wait(false);}
 }
 return <section className={styles.surface}>
  <div className={styles.sectionHead}><h2>记忆与应用</h2><select className={styles.scoreDate} value={dayKey} aria-label="查看每日正确率" onChange={e=>select(e.target.value)}>
   {days.slice().reverse().map(day=><option key={day} value={day}>{day===today?"今天":day.slice(5).replace("-"," 月 ")+" 日"}</option>)}
  </select></div>
  <div className={styles.accuracy}>{(Object.keys(labels) as Kind[]).map(kind=>{
   const rows=data?.days??[],now=summarize(rows,kind,dayKey,dayKey),period=summarize(rows,kind,days[0],today);
   return <article key={kind}>
    <h3>{labels[kind][0]}</h3>
    <div><strong>{now.percent===null?"—":now.percent+"%"}</strong> {!data?(error?"数据不可用":"读取中…"):now.total?now.hits+" / "+now.total+" 答对":(dayKey===today?"今天":dayKey.slice(5))+"暂无记录"}</div>
    <div className={styles.accuracyBars}>{days.map(day=>{
     const d=summarize(rows,kind,day,day);
     const tip=day.slice(5)+" · "+(d.total?d.hits+"/"+d.total+" 正确，"+d.percent+"%":"无记录");
     return <span key={day} data-selected={day===dayKey} title={tip} role="img" aria-label={tip}><i style={{height:d.total?Math.max(3,d.percent!)+"%":0}}/></span>;
    })}</div>
    <small>近 14 天　{!data?"—":period.total?period.percent+"% · "+period.hits+" / "+period.total:"暂无记录"}</small>
    <p>{labels[kind][1]}</p>
    {(kind==="fixed"||kind==="context")&&<button disabled={!data||busy} onClick={()=>void start(kind)}>{kind==="fixed"?"固定难度小测":"新语境小测"}</button>}
   </article>;
  })}</div>
  {error&&<p role="status">{error} {error==="读取失败"&&<button onClick={()=>reload(n=>n+1)}>重试</button>}</p>}
  {test&&<div ref={question} className={styles.check}>
    <b>{test.word}</b>　{test.sentence?"在下句中是什么意思？":"最接近哪个意思？"}
    {test.sentence&&<p lang="en">{test.sentence}</p>}
    <div>{test.choices.map(c=><button key={c} disabled={busy||!!chosen} onClick={()=>void answer(c)}>{c}</button>)}</div>
    {chosen&&<p role="status">{chosen===test.answer?"答对了":"你选了「"+chosen+"」，正确答案是「"+test.answer+"」"}　<button disabled={busy} onClick={()=>void start(test.kind)}>下一题</button></p>}
    <button disabled={busy} onClick={()=>ask(undefined)}>收起</button>
  </div>}
 </section>;
}
