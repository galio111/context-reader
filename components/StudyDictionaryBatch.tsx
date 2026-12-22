"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DictionaryStatus } from "@/types/dictionaryBatch";
import { useAccount } from "./AccountProvider";
import styles from "./StudyPanel.module.css";

const phases = {
  running: "正在更新", pausing: "正在等当前请求完成", paused: "已暂停", done: "已全部更新",
  quota: "今日剩余用量不足", changed: "词表已变动，请重新开始", error: "未全部更新，可继续处理剩余词条",
};

export function StudyDictionaryBatch({owner}: {owner: string}) {
  const {syncNow, refreshAccount} = useAccount();
  const [state,setState] = useState<DictionaryStatus | null>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState(false);
  const serial = useRef(0);
  const job = state?.job;
  const active = job?.phase === "running" || job?.phase === "pausing";
  const preview = state?.preview;
  const load = useCallback(async (command?: object) => {
    const request = ++serial.current;
    if (command) setBusy(true);
    try {
      const response = await fetch("/api/study?dictionaryBatch=1", {
        method: command ? "POST" : "GET", cache: "no-store",
        headers: {"X-Context-Account": owner, "Content-Type": "application/json"},
        body: command ? JSON.stringify({op:"dictionaryBatch", ...command}) : undefined,
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (serial.current === request) { setState(data); setError(false); }
    } catch {
      if (serial.current === request) setError(true);
    } finally {
      if (serial.current === request) setBusy(false);
    }
  },[owner]);

  useEffect(() => {
    void load();

  },[load]);
  useEffect(() => {
    if (!active || busy) return;
    const timer = setTimeout(() => { if (!document.hidden) void load(); }, 4000);
    const visible = () => { if (!document.hidden) void load(); };
    document.addEventListener("visibilitychange",visible);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange",visible); };
  },[active,state,busy,load,error]);
  const synced = useRef("");
  useEffect(() => {
    if (!job?.updated || active || synced.current === job.id + job.updated) return;
    synced.current = job.id + job.updated;
    void syncNow({dirtyKinds:["vocabulary","preferences"]}).catch(()=>{});
    void refreshAccount().catch(()=>{});
  },[job,active,syncNow,refreshAccount]);

  if (state === null) return null;
  return <section className={styles.batch}>
    <h2>单独查词</h2>
    <p className={styles.caption}>按最新规则更新所有单独查词，保留背诵进度和文章语境词。每词按正常查词计用量，关闭页面后继续处理。</p>
    {error ? <button type="button" onClick={()=>void load()}>无法确认进度，重新读取</button> :
      active ? <button type="button" disabled={busy || job.phase === "pausing"} onClick={()=>void load({action:"pause",id:job.id})}>暂停更新</button> :
      preview ? <div>
        {state?.canResume && <button type="button" className={styles.primary} disabled={busy} onClick={()=>void load({action:"resume",id:job?.id})}>继续更新</button>}
        <button type="button" className={state?.canResume ? undefined : styles.primary} disabled={busy || !preview.queries}
          onClick={()=>void load({action:"start",id:job?.id ?? "",...preview})}>全部重新生成（{preview.queries} 个词）</button>
      </div> : <p className={styles.caption}>正在统计词条…</p>}
    {job && <>
      <progress aria-label="单独查词更新进度" value={job.updated + job.failed} max={job.total}/>
      <p role="status" className={styles.caption}>{phases[job.phase]} · 已更新 {job.updated} / {job.total} · 失败 {job.failed} · 剩余 {job.total-job.updated-job.failed}</p>
    </>}
  </section>;
}
