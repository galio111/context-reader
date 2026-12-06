"use client";
import {shanghaiDay} from "@/lib/studyScheduler";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { isRefreshNavigation, readRefreshState, writeRefreshState } from "@/lib/refreshContinuity";
import { useAccount } from "./AccountProvider";
import { OPEN_STUDY_EVENT, STUDY_SOURCE_RESULT_EVENT, STUDY_VIEW_EVENT } from "@/lib/studyNavigation";
import { getVocabularyEntries } from "@/lib/vocabulary";
import styles from "./StudyPanel.module.css";
import { StudyIcon } from "./StudyIcon";
const StudyPanel = dynamic(() => import("./StudyPanel").then(m => m.StudyPanel), { ssr:false });
export function StudyHost() {
  const path = usePathname();
  const router = useRouter();
  const inStudy = path === "/study" || path === "/study/offline-shell";
  const { account, loading, isOffline, localAccount, requireLocalAccount } = useAccount();
  const [open,setOpen] = useState(false), [source,setSource] = useState(false), [remind,setRemind] = useState(false);
  const [notice,setNotice] = useState("");
  const [requestedTab,setRequestedTab]=useState<"today"|"profile">("today");
  const [requestKey,setRequestKey]=useState(0);
  const owner = account.profile?.userId ?? (isOffline?localAccount?.userId:undefined) ?? "";
  const restoredOwner = useRef("");
  const previousPath = useRef(path);
  useEffect(() => {
    if (previousPath.current !== path) {
      previousPath.current = path;
      setSource(false); setOpen(false); setRemind(false); setRequestedTab("today"); setNotice("");
    }
  }, [path]);
  const visible = (inStudy || open) && !source;
  const launch = useCallback(() => {
    if (!requireLocalAccount("登录后即可保存复习进度。")) return;
    setRemind(false); setSource(false); setNotice(""); setOpen(true);
  },[requireLocalAccount]);
  useEffect(() => {
    const fn=(event:Event)=>{setRequestedTab((event as CustomEvent).detail==="profile"?"profile":"today");setRequestKey(n=>n+1);launch();}; window.addEventListener(OPEN_STUDY_EVENT,fn);
    const leave=()=>{setOpen(false);setSource(false);};
    window.addEventListener("context-reader-leave-study",leave);
    return ()=>{window.removeEventListener(OPEN_STUDY_EVENT,fn);window.removeEventListener("context-reader-leave-study",leave);};
  },[launch]);
  useEffect(() => {
    setOpen(false); setSource(false); setRemind(false);
  },[owner]);
  useEffect(() => {
    if (loading || !owner || restoredOwner.current === owner) return;
    restoredOwner.current = owner;
    if (path !== "/english" || !isRefreshNavigation()) return;
    const saved = readRefreshState<{ open: boolean; tab: "today" | "profile" }>("study", owner, true);
    if (saved?.open) { setRequestedTab(saved.tab === "profile" ? "profile" : "today"); setOpen(true); }
  }, [loading, owner, path]);
  useEffect(() => {
    const save = () => { if (owner && !loading) writeRefreshState("study", owner, { open: open && !source, tab: requestedTab }); };
    const hidden = () => { if (document.hidden) save(); };
    window.addEventListener("pagehide", save); document.addEventListener("visibilitychange", hidden);
    return () => { window.removeEventListener("pagehide", save); document.removeEventListener("visibilitychange", hidden); };
  }, [loading, open, owner, requestedTab, source]);
  useEffect(() => {
    if (loading || !owner) return;
    const q=new URLSearchParams(location.search);
    if (q.get("study")==="1") { launch(); q.delete("study"); history.replaceState(history.state,"",location.pathname+(q.size?"?"+q.toString():"")); }
  },[loading,launch,owner]);
  useEffect(() => {
    const fn=(e:Event)=> {
      const ok=(e as CustomEvent<boolean>).detail;
      if (!ok) { setSource(false); setOpen(true); setNotice("没有找到原文，可以继续复习。"); }
    };
    window.addEventListener(STUDY_SOURCE_RESULT_EVENT,fn);
    return ()=>window.removeEventListener(STUDY_SOURCE_RESULT_EVENT,fn);
  },[]);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(STUDY_VIEW_EVENT,{detail:visible}));
  },[visible]);
  useEffect(() => {
    if (!owner || isOffline || location.pathname!=="/") return;
    let cancelled=false;
    const timer=setTimeout(async()=>{
      const key="context-reader-study-reminder:"+owner+":"+shanghaiDay(new Date());
      try {
        if (sessionStorage.getItem(key)) return;
        if (!getVocabularyEntries().length) return;
        const r=await fetch("/api/study?summary=1",{headers:{"X-Context-Account":owner}});
        if (!r.ok) return;
        const data=await r.json();
        if (cancelled || !data.settings.reminders || (data.settings.pausedUntil && Date.parse(data.settings.pausedUntil)>Date.now()) || data.today?.completed_at) return;
        sessionStorage.setItem(key,"1"); setRemind(true);
      } catch { /* A reminder never interrupts reading on network failure. */ }
    },4500);
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[owner,isOffline]);
  return <>
    {inStudy && (loading || !owner) && <div className={styles.entryCover}><Link href="/">← 返回首页</Link><h1>背单词</h1>{!loading && !owner && <a href="/login?next=/study">重新登录</a>}</div>}
    {remind&&!visible&&<aside className={styles.notice} aria-label="今日复习提醒"><div><strong>生词，今天也记一点</strong><p>完成复习，再继续阅读。</p></div><button onClick={launch}>去背词</button><button aria-label="稍后复习" onClick={()=>setRemind(false)}><StudyIcon name="close"/></button></aside>}
    {owner&&!loading&&<StudyPanel key={owner} requestedTab={requestedTab} requestKey={requestKey} visible={visible} homeLink={<Link className={styles.spaceLink} href="/" prefetch={true} onClick={()=>{setOpen(false);setSource(false);}}>← 返回首页</Link>} notice={notice} onClose={()=>{setOpen(false);setSource(false);if(inStudy)router.push("/english");}} onSource={()=>{setNotice("");setSource(true);}} />}
    {source&&<button type="button" className={styles.returnToStudy} onClick={()=>setSource(false)}><StudyIcon name="back"/>继续背词</button>}
  </>;
}
