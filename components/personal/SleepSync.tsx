"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { SyncStatus } from "@/lib/intervalsSleepServer";
import s from "./Personal.module.css";

export function SleepSync({ connection }: { connection: SyncStatus | null }) {
  const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const router=useRouter();
  async function change(action:"connect"|"refresh"|"disconnect", form?:HTMLFormElement) {
    setBusy(true);setMessage("");
    try {
      const response=await fetch("/api/personal/sleep/connection", {
        method:action==="disconnect"?"DELETE":"POST", headers:{"Content-Type":"application/json"},
        body:action==="disconnect"?undefined:JSON.stringify(action==="refresh"?{refresh:true}:{key:new FormData(form!).get("key")}),
      });
      const result=await response.json();
      if(!response.ok) {setMessage(result.error || "操作失败，请重试。");return;}
      form?.reset();router.refresh();
      setMessage(action==="disconnect"?"已断开。已有记录已保留。":result.count?"已核对近 14 天，读取到 "+result.count+" 晚睡眠。":"已核对，Intervals.icu 近 14 天暂无可导入的时长。");
    } catch {setMessage("网络暂时不可用，请重试。");}
    finally {setBusy(false);}
  }
  function connect(e:FormEvent<HTMLFormElement>) {e.preventDefault();void change("connect",e.currentTarget);}
  return <section>
    <h2>自动同步</h2>
    {connection ? <>
      <p>已连接 Intervals.icu，每小时核对近 14 天的实睡时长。
        {connection.last_checked && <>最近检查于 {new Date(connection.last_checked).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false})}。</>}
        {connection.last_error && (connection.last_error==="authorization"?"授权已失效，请重新连接。":"上次读取失败，将自动重试。")}</p>
      <button className={s.action} disabled={busy} onClick={()=>void change("refresh")}>立即同步</button>{" "}
      <button disabled={busy} onClick={()=>void change("disconnect")}>断开连接</button>
    </> : <p>手机同步到 Intervals.icu 后，网站每小时自动读取睡眠时长。</p>}
    <details><summary>{connection?"更换密钥":"连接华为睡眠"}</summary>
      <ol><li>在华为运动健康开启健康数据云同步。</li>
      <li>安装 <a href="https://healthsync.app/home-cn/" target="_blank" rel="noreferrer">Health Sync 中国大陆版</a>，来源选华为运动健康，目标选 Intervals.icu，授权睡眠。</li>
      <li>在 <a href="https://intervals.icu/settings" target="_blank" rel="noreferrer">Intervals.icu 设置</a>生成个人 API 密钥，在下方连接。</li></ol>
      <form className={s.form} onSubmit={connect}><label>Intervals.icu 个人 API 密钥<input type="password" name="key" required autoComplete="off" maxLength={256}/></label>
      <button disabled={busy}>{busy?"正在核对…":"验证并连接"}</button></form>
    </details><p role="status">{message}</p>
  </section>;
}
