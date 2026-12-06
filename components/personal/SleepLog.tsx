"use client";
import Link from "next/link";
import { type FormEvent,useState } from "react";
import { useRouter } from "next/navigation";
import { type SleepRow,sleepTime } from "@/lib/personalSleep";
import s from "./Personal.module.css";
import { SleepSync } from "./SleepSync";
import type { SyncStatus } from "@/lib/intervalsSleepServer";
export function SleepLog({recent,connection,overview,children}:{overview:React.ReactNode;recent:SleepRow[];connection:SyncStatus|null;children:React.ReactNode}) {
  const [message,setMessage]=useState(""),[busy,setBusy]=useState(false);const router=useRouter();
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();const form=e.currentTarget;setBusy(true);
    try {
      const r=await fetch("/api/personal/sleep",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...Object.fromEntries(new FormData(form)),source:"huawei-manual"})});
      if(!r.ok) {setMessage((await r.json()).error || "保存失败，请重试。");return;}
      form.reset();setMessage("睡眠记录已保存。");router.refresh();
    }catch{setMessage("连接失败，请重试。");}finally{setBusy(false);}
  }
  return <main className={s.page}><section className={s.sheet+" "+s.healthSheet}><Link href="/" prefetch={true}>← 返回首页</Link><h1>健康数据</h1>
    {overview}<details className={s.tools}><summary>自动同步与连接设置</summary><SleepSync connection={connection}/></details>{children}<h2>睡眠日志</h2>
    <details><summary>录入一晚睡眠</summary><form className={s.form} onSubmit={submit}><label>入睡时间<input type="datetime-local" name="start" required/></label>
    <label>醒来时间<input type="datetime-local" name="end" required/></label><label>实际睡眠（分钟，可留空）<input type="number" min="1" max="1440" name="minutes"/></label>
    <button disabled={busy}>{busy?"正在保存…":"保存记录"}</button></form></details><p role="status">{message}</p>
    {recent.length?<ul>{recent.map(r=><li key={r.wake_day}><Link href={"/health?day="+r.wake_day+"#daily"} aria-label={"查看 "+r.wake_day+" 的睡眠和健康记录"}><time>{r.wake_day}</time></Link>　{r.started_at && r.ended_at ? sleepTime(r.started_at)+" 至 "+sleepTime(r.ended_at) : "自动同步"}{r.asleep_minutes?" · 实睡 "+r.asleep_minutes+" 分钟":""}</li>)}</ul>:<p>还没有睡眠记录。</p>}</section></main>;
}
