"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { detachedEdits, type JournalDay } from "@/lib/personalJournal";
import { useJournalAccess } from "./JournalGate";
import s from "./Journal.module.css";

export function JournalWorkspace({dates,initial,today,media}:{dates:string[];initial:JournalDay;today:string;media:Record<string,string>}) {
  const {request} = useJournalAccess();
  const router=useRouter();
  const [doc,setDoc]=useState(initial),[dirty,setDirty]=useState(false),[busy,setBusy]=useState(false);
  const [message,setMessage]=useState(""),[archiveOpen,setArchiveOpen]=useState(false);
  const paper=useRef<HTMLFieldSetElement>(null);
  useEffect(()=>{
    const fields=paper.current;
    if(!fields || CSS.supports("field-sizing","content")) return;
    const fit=(area:HTMLTextAreaElement)=>{area.style.height="auto";area.style.height=area.scrollHeight+"px";};
    const resize=()=>fields.querySelectorAll("textarea").forEach(fit);
    const input=(e:Event)=>{if(e.target instanceof HTMLTextAreaElement)fit(e.target);};
    resize();window.addEventListener("resize",resize);fields.addEventListener("input",input);
    return ()=>{window.removeEventListener("resize",resize);fields.removeEventListener("input",input);};
  },[]);
  const archive=Array.from(new Set([...dates,...(doc.revision?[doc.day]:[])])).sort().reverse();
  const months=Array.from(new Set(archive.map(d=>d.slice(0,7))));
  useEffect(()=>{
    if(!dirty)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};
    window.addEventListener("beforeunload",warn);return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);
  function leave() {return !busy && (!dirty||window.confirm("还有未保存的修改，离开这一天？"));}
  function guard(e:MouseEvent) {if(!leave())e.preventDefault();}
  function edit(key:string,value:string) {
    setDoc(old=>({...old,edits:{...old.edits,[key]:value}}));setDirty(true);setMessage("");
  }
  async function save() {
    if(busy||!dirty)return;setBusy(true);
    try {
      const r=await request("/api/personal/journal",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({day:doc.day,revision:doc.revision,edits:doc.edits,note:doc.note})});
      if(r.status===409){setMessage("这一天已有新版本。先用「导出 Word」保留当前草稿，再重新打开这一天。");return;}
      if(!r.ok)throw Error();
      const {revision}=await r.json();setDoc(d=>({...d,revision}));setDirty(false);setMessage("已保存");router.refresh();
    }catch{setMessage("保存失败，草稿仍在这里。请重试。");}finally{setBusy(false);}
  }
  async function download() {
    try {const {exportJournal}=await import("@/lib/journalWord");await exportJournal(doc,request);}
    catch {setMessage("Word 导出失败，请重试。");}
  }
  return <main className={s.workspace} onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key==="s"){e.preventDefault();void save();}}}>
    <header className={s.top}><Link href="/" prefetch onClick={guard}>← 返回首页</Link><h1>日记专区</h1>
      <button className={s.archiveButton} aria-expanded={archiveOpen} onClick={()=>setArchiveOpen(v=>!v)}>日期目录</button>
      <div className={s.actions}><button onClick={download}>导出 Word</button><button className={s.primary} disabled={!dirty||busy} onClick={save}>{busy?"保存中…":"保存"}</button></div></header>
    <div className={s.layout}><aside className={archiveOpen?s.open:""} aria-label="日期目录"><div className={s.sideTitle}>日记目录</div>
      <Link className={s.today} href={"/journal?day="+today} onClick={guard}>写今天的日记 <span>＋</span></Link>
      <label className={s.date}>选择日期<input type="date" aria-label="选择日记日期" value={doc.day} onChange={e=>{if(e.target.value&&leave())router.push("/journal?day="+e.target.value);}}/></label>
      {months.map(month=><details key={month} open={month===doc.day.slice(0,7)||undefined}>
        <summary>{month.replace("-"," 年 ")} 月</summary>
        {archive.filter(day=>day.startsWith(month)).map(day=><Link href={"/journal?day="+day} prefetch={false} onClick={guard} key={day} aria-current={day===doc.day?"page":undefined}>{day.slice(8)} 日</Link>)}</details>)}
    </aside><section className={s.desk}><div className={s.paper}><header><time dateTime={doc.day}>{doc.day.replace("-"," 年 ").replace("-"," 月 ")} 日</time><h2>日记</h2></header>
      <fieldset ref={paper} disabled={busy}>
      {doc.blocks.map(b=> b.kind==="image"?<figure key={b.id}><img loading="lazy" alt="日记照片" src={b.file ? media[b.file] : undefined}/></figure>:
        b.kind==="video"?<video key={b.id} controls preload="metadata" src={b.file ? media[b.file] : undefined}/>:
        <textarea key={b.id} className={b.kind==="heading"?s.heading:s.paragraph} aria-label={b.kind==="heading"?"日记小标题":"日记段落"} rows={1} value={doc.edits[b.id]??b.text??""} onChange={e=>edit(b.id,e.target.value)}/>)}
      {detachedEdits(doc).map(([k,v])=><textarea className={s.paragraph} key={k} aria-label="保留的网页修订" value={v} rows={1} onChange={e=>edit(k,e.target.value)}/>)}
      <textarea className={s.note} aria-label="日记正文" placeholder={doc.blocks.length?"继续写……":"写下今天的事……"} rows={5} value={doc.note} onChange={e=>{setDoc({...doc,note:e.target.value});setDirty(true);setMessage("");}}/>
      </fieldset></div><p role="status" className={s.status}>{message||(dirty?"有未保存的修改":"")}</p></section></div>
  </main>;
}
