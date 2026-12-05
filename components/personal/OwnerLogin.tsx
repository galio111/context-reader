"use client";
import { useState, type FormEvent } from "react";
import s from "./Personal.module.css";
export function OwnerLogin({destination}: {destination:string}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setMessage("");
    const data = new FormData(event.currentTarget);
    try {
      const res = await fetch("/api/auth/phone-login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(Object.fromEntries(data))});
      if (res.ok) { location.replace(destination); return; }
      setMessage(res.status === 429 ? "尝试过于频繁，请稍后再试。" : "未能登录，请检查站主手机号和密码。");
    } catch { setMessage("网络暂时不可用，请重试。"); }
    setBusy(false);
  }
  return <main className={s.page}><div className={s.login}><span className={s.wordmark}>Context Reader</span>
    <h1>私人空间</h1><form className={s.form} onSubmit={submit}>
    <label>手机号<input name="phone" type="tel" autoComplete="username" required /></label>
    <label>密码<input name="pin" type="password" autoComplete="current-password" required /></label>
    <button disabled={busy}>{busy?"正在打开…":"打开我的空间"}</button>{message && <p role="alert">{message}</p>}
    </form></div></main>;
}
