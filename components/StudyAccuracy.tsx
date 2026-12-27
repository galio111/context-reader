"use client";
import {useEffect,useRef,useState} from "react";
import {ReadingCheck,Recheck} from "./StudyReadingCheck";
import {readingBreakdown,comparableScores,scoreTip,summarize,type Check,type Report,type Kind} from "@/lib/studyAccuracy";
import {studyHistoryDays} from "@/lib/studyPresentation";
import styles from "./StudyPanel.module.css";
const labels:Record<Kind,[string,string]>={
 daily:["每日复习正确率","每词每天首次复习，自评答对含犹豫后答对。排除首次学习和撤销。"],
 fixed:["固定难度测试正确率","每天 8 题，优先考新词。难度低、中、高各 2、3、3 题。完成整组才计入趋势。"],
 delay:["延迟回忆正确率","上次作答距今次至少 168 小时，按每日首次复习的自评计算。"],
 context:["陌生语境独立理解率","读长句，先想再翻答案。独立完成时，基本理解和完全理解都算达标。"]
};
const endpoint="/api/study/accuracy";

export function StudyAccuracy({today:snapshotDay,owner=""}:{today:string;owner?:string}){
 const [selected,select]=useState("");
 const [preview,show]=useState<{kind:Kind;day:string}>();
 const pending=useRef<AbortController|null>(null);
 const question=useRef<HTMLDivElement>(null);
 const [data,set]=useState<Report>(),[error,warn]=useState(""),[busy,wait]=useState(false);
 const today=data?.today??snapshotDay;
 const [correct,reveal]=useState("");
 const [test,ask]=useState<Check>(),[chosen,pick]=useState(""),[retry,reload]=useState(0);
 useEffect(()=>{
  const c=new AbortController();
  pending.current=c;
  fetch(endpoint,{signal:c.signal,cache:"no-store"}).then(async r=>{
   if(!r.ok)throw Error();const report=await r.json();
   if(!c.signal.aborted){set(report);warn(old=>old==="读取失败"?"":old);}
  }).catch(()=>{if(!c.signal.aborted)warn("读取失败");});
  return ()=>c.abort();
 },[retry,snapshotDay]);
 useEffect(()=>{
  if(!data?.nextDayAt)return;
  const remaining=Date.parse(data.nextDayAt)-Date.now();
  const refresh=()=>{if(!document.hidden)reload(n=>n+1);};
  const timer=window.setTimeout(refresh,remaining>0?remaining+300:60000);
  document.addEventListener("visibilitychange",refresh);
  return ()=>{window.clearTimeout(timer);document.removeEventListener("visibilitychange",refresh);};
 },[data?.nextDayAt,retry]);
 useEffect(()=>{select("");show(undefined);warn(old=>old==="今天 8 题已完成。"?"":old);},[today]);
 useEffect(()=>{
  if(test)question.current?.scrollIntoView({block:"center",behavior:"instant"});
 },[test]);
 const days=studyHistoryDays([],today,14).map(d=>d.day);
 const dayKey=days.includes(selected)?selected:today;
 const breakdown=readingBreakdown(data?.levels,dayKey);
 async function start(kind:Check["kind"]){
  if(!data)return;
  wait(true);warn("");select("");
  try{
   const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({op:"draw",kind})});
   if(!r.ok)throw Error();
   const next:Check|{done:true}|{empty:true}=await r.json();
   pick("");reveal("");
   if("question" in next){ask(next);if(kind==="context")reload(n=>n+1);return;}
   ask(undefined);
   if("done" in next)reload(n=>n+1);
   warn("done" in next?"今天 8 题已完成。":kind==="fixed"?"当前可用词不足以按原比例组卷，请继续学习或明天再试。":"暂时没有可用长句。后台会定时补题，请稍后再试。");
  }catch{warn("出题失败，请重试。");}finally{wait(false);}
 }
 async function answer(value:string){
  if(!test||busy||chosen)return;
  wait(true);warn("");
  try{
   const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({op:"answer",question:test.question,choice:value})});
   if(r.status===409){ask(undefined);warn("这道题已作答或已更新，请开始下一题。");reload(n=>n+1);return;}
   if(!r.ok)throw Error();
   const result=await r.json();pending.current?.abort();select("");set(result.report);reveal(result.answer);pick(value);
  }catch{warn("未确认保存，请重新提交。");}
  finally{wait(false);}
 }
 return <section className={styles.surface}>
  <div className={styles.sectionHead}><h2>记忆与应用</h2><select className={styles.scoreDate} value={dayKey} aria-label="查看每日正确率" onChange={e=>select(e.target.value)}>
   {days.slice().reverse().map(day=><option key={day} value={day}>{(day===today?"今天 · ":"")+day.slice(5).replace("-"," 月 ")+" 日"}</option>)}
  </select></div>
  <small className={styles.dayHint}>北京时间凌晨 1 点换日 · 悬停查看，点击柱形对照当天四项数据</small>
  <div className={styles.accuracy}>{(Object.keys(labels) as Kind[]).map(kind=>{
   const all=data?.days??[],rows=comparableScores(all),now=summarize(all,kind,dayKey,dayKey),period=summarize(rows,kind,days[0],today);
   const helpedDay=kind==="context"&&breakdown.assisted>0;
   const helpedPeriod=kind==="context"?(data?.levels??[]).filter(r=>r.assisted&&r.day>=days[0]&&r.day<=today).reduce((n,r)=>n+r.n,0):0;
   return <article key={kind}>
    <h3>{labels[kind][0]}</h3>
    <div><strong>{now.percent===null?"—":now.percent+"%"}</strong> {!data?(error?"数据不可用":"读取中…"):now.total?now.hits+" / "+now.total+(kind==="context"?" 达标":" 答对"):helpedDay?"已完成 "+breakdown.assisted+" 道辅助题":(dayKey===today?"今天":dayKey.slice(5))+"暂无记录"}</div>
    {kind==="fixed"&&now.total>0&&now.total<8&&<small>已答 {now.total} / 8，暂不计入趋势</small>}
    <div className={styles.accuracyBars} role="group" aria-label={labels[kind][0]+"历史"} onPointerLeave={()=>show(undefined)}>
     {days.map((day,index)=>{
      const d=summarize(all,kind,day,day);
      const stats=readingBreakdown(data?.levels,day);
      const helped=kind==="context"?stats.assisted:0;
      const baseTip=scoreTip(day,kind,d);
      const tip=helped?(d.total?baseTip:baseTip.replace(" · 暂无记录",""))+" · 辅助达标 "+stats.helpedHits+"/"+helped:baseTip;
      const active=preview?.kind===kind&&preview.day===day;
      const partial=kind==="fixed"&&d.total>0&&d.total<8;
      return <button type="button" key={day} aria-pressed={day===dayKey} aria-label={tip}
       onPointerEnter={()=>show({kind,day})} onFocus={()=>show({kind,day})}
       onBlur={()=>show(undefined)} onClick={()=>{select(day);show({kind,day});}}
       onKeyDown={e=>{if(e.key==="Escape")show(undefined);}}>
       <span data-active={active} data-partial={partial} data-helped={!!helped}><i style={{height:d.total?Math.max(3,d.percent!)+"%":0}}/></span>
       {active&&<span role="tooltip" className={styles.scoreTip} style={{left:"clamp(min(110px, 50%), "+((index+.5)/days.length*100)+"%, max(50%, 100% - 110px))"}}>{tip}</span>}
      </button>;
     })}
    </div>
    <small>近 14 天　{!data?"—":period.total?period.percent+"% · "+period.hits+" / "+period.total:helpedPeriod?"尚无独立自评":"暂无记录"}{helpedPeriod>0&&" · 辅助 "+helpedPeriod+" 题"}</small>
    <p>{labels[kind][1]}</p>
    {kind==="context"&&data&&<>
     <small>独立自评　完全 {breakdown.counts[3]} · 基本 {breakdown.counts[2]} · 局部 {breakdown.counts[1]} · 未懂 {breakdown.counts[0]}</small>
     <small>划词辅助　{breakdown.assisted?breakdown.helpedHits+" / "+breakdown.assisted+" 达标":"暂无记录"} · 另计</small>
     <small>已备好 {data.ready?.ai??0} 道开放题</small>
    </>}
    {(kind==="fixed"||kind==="context")&&<button disabled={!data||busy} onClick={()=>void start(kind)}>{kind==="fixed"?"固定难度小测":"新语境小测"}</button>}
   </article>;
  })}</div>
  {data?.recheck&&<Recheck key={data.recheck.id} item={data.recheck} update={set}/>}
  <details className={styles.checkInfo}>
   <summary>题目如何选取？成绩如何比较？</summary>
   <p>固定难度按首次入池时的 FSRS 难度分档，低于 6、6 到不足 9、9 及以上。每套 4 个名词、2 个动词、2 个形容词，抽题时距上次复习至少 24 小时。分档只控制题目构成，不能保证每套完全等难。</p>
   <p>固定卷同档新词不足时，至少隔 21 个学习日再考旧词，换掉上次的干扰项。固定卷错词和标记未记住的目标词，次日起满 12 小时可提前复核，跳过已复习和当天到期的词。语境题用预生成的 36–45 词长句，目标为 B2+ 至 C1，模型估计难度。语境抽题时避开近 30 个学习日考过的词，旧词换新句。只记首次提交，收起再打开继续未答题。固定卷四选一盲猜也有 25% 的机会答对，建议连看多套完整成绩。</p>
   {!!data?.legacy&&<p>旧版的 {data.legacy} 条作答已保留，不计入新版统计。</p>}
  </details>
  {error&&<p role="status">{error} {error==="读取失败"&&<button onClick={()=>reload(n=>n+1)}>重试</button>}</p>}
  {test&&<div ref={question} className={styles.check}>
    {test.kind==="context"?<ReadingCheck key={test.question} test={test} owner={owner} busy={busy} wait={wait}
     update={(item,report)=>{ask(item);if(report){pending.current?.abort();select("");set(report);}}}
     next={()=>void start("context")} refresh={()=>reload(n=>n+1)}/>:<>
    <small>第 {test.slot} / 8 题 · {({noun:"名词",verb:"动词",adjective:"形容词"}[test.pos??""]??"")}</small>
    <br/><b>{test.word}</b>　最接近哪个意思？
    <div>{test.choices.map(c=><button key={c} disabled={busy||!!chosen} onClick={()=>void answer(c)}>{c}</button>)}</div>
    {chosen&&<p role="status">{chosen===correct?"答对了":"你选了「"+chosen+"」，正确答案是「"+correct+"」"}　<button disabled={busy} onClick={()=>void start(test.kind)}>{test.kind==="fixed"&&test.slot===8?"完成本组":"下一题"}</button></p>}
    </>}
    <button disabled={busy} onClick={()=>ask(undefined)}>收起</button>
  </div>}
 </section>;
}
