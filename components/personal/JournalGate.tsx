"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import s from "./Journal.module.css";

type JournalRequest = (url: string, init?: RequestInit) => Promise<Response>;
const Access = createContext<{request: JournalRequest; generation: number} | null>(null);
const ownerAccess = {
  request: (url: string, init?: RequestInit) => fetch(url, {...init, cache: "no-store"}),
  generation: 0,
};
export function useJournalAccess(experiment: boolean) {
  const access = useContext(Access);
  if (experiment) return ownerAccess;
  if (!access) throw new Error("Journal gate required");
  return access;
}

const endpoint = "/api/personal/journal/visit";
function release(visit: string) {
  void fetch(endpoint, {method: "DELETE", headers: {"x-journal-visit": visit}, cache: "no-store", keepalive: true}).catch(() => {});
}

function JournalKeypad({unlock,title}: {title:string;unlock: (password: string) => Promise<void>}) {
  const [digits, setDigits] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pad = useRef<HTMLElement>(null);
  const submitting = useRef(false);
  useEffect(() => { pad.current?.focus({preventScroll: true}); }, []);
  function add(value: string) {
    setDigits(previous => (previous + value).slice(0, 64));
    setError("");
  }
  async function submit() {
    if (!digits || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setDigits("");
    try { await unlock(digits); }
    catch (e) { setError(e instanceof Error ? e.message : "暂时无法验证，请重试。"); }
    finally { submitting.current = false; setBusy(false); }
  }

  return <main className={s.gate} aria-labelledby="journal-title">
    <section className={s.keypad} ref={pad} tabIndex={-1} onKeyDown={e => {
      if (busy || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) { e.preventDefault(); add(e.key); }
      if (e.key === "Backspace") { e.preventDefault(); setDigits(previous => previous.slice(0, -1)); }
      if (e.key === "Enter" && e.target === pad.current) { e.preventDefault(); void submit(); }
    }}>
      <Link href="/">← 返回首页</Link>
      <h1 id="journal-title">{title}</h1>
      <p>请输入日记密码</p>
      <div className={s.mask} role="status" aria-label={`已输入 ${digits.length} 位`}><span aria-hidden="true">{"●".repeat(digits.length)}</span></div>
      <div className={s.padKeys}>
        {["1","2","3","4","5","6","7","8","9","退格","0","打开"].map(label =>
          <button key={label} type="button" disabled={busy || (label === "打开" && !digits)}
            onMouseDown={e => e.preventDefault()} onClick={() => {
              if (label === "打开") void submit();
              else if (label === "退格") setDigits(previous => previous.slice(0,-1));
              else add(label);
            }}>{label}</button>)}
      </div>
      <p className={s.gateStatus} role="status">{busy ? "正在验证…" : error}</p>
    </section>
  </main>;
}

export function JournalGate({children,title="日记专区"}: {children: ReactNode;title?:string}) {
  const visit = useRef("");
  const lifecycle = useRef(0);
  const waiting = useRef<((key: string) => void)[]>([]);
  const [opened, setOpened] = useState(false);
  const [locked, setLocked] = useState(true);
  const [generation, setGeneration] = useState(0);
  const [reset, setReset] = useState(0);

  useEffect(() => {
    const storage = "journal.return";
    let pending = false;
    let active=true;
    function remember() {
      if (!visit.current) return;
      void fetch(endpoint,{method:"PUT",keepalive:true,headers:{"x-journal-visit":visit.current}}).catch(()=>{});
      try { sessionStorage.setItem(storage,JSON.stringify([visit.current,Date.now()])); } catch {}
    }
    function conceal() {
      lifecycle.current++;
      remember();
      flushSync(() => setLocked(true));
    }
    async function restore() {
      if (!active || document.hidden || pending) return;
      let key="", left=0;
      try { [key,left]=JSON.parse(sessionStorage.getItem(storage) || "[]"); } catch {}
      if (!key || Date.now()-left>=300000) {
        if (key) release(key);
        visit.current="";
        setReset(n=>n+1);
        return;
      }
      const before=lifecycle.current;
      pending=true;
      const res=await fetch(endpoint,{method:"PUT",headers:{"x-journal-visit":key},cache:"no-store"}).catch(()=>null);
      pending=false;
      if (before!==lifecycle.current) { if(document.hidden)return; if(!visit.current)void restore(); return; }
      if (!res?.ok) { visit.current=""; return; }
      visit.current=key;
      setOpened(true); setLocked(false);
      waiting.current.splice(0).forEach(resolve=>resolve(key));
    }
    function visibility() { if(document.hidden) conceal(); else void restore(); }
    function show(e:PageTransitionEvent){if(e.persisted) void restore();}
    void restore();
    const pulse = window.setInterval(()=>{
      if (!document.hidden && visit.current) {
        void fetch(endpoint,{method:"PUT",headers:{"x-journal-visit":visit.current}}).then(r=>{
          if(r.status===423) setLocked(true);
        }).catch(()=>{});
      }
    },60000);
    document.addEventListener("visibilitychange",visibility);
    window.addEventListener("pagehide",conceal);
    window.addEventListener("pageshow",show);
    return () => {
      active=false;
      window.clearInterval(pulse);
      document.removeEventListener("visibilitychange",visibility);
      window.removeEventListener("pagehide",conceal);
      window.removeEventListener("pageshow",show);
      if(!document.hidden) remember();
      lifecycle.current++;
      waiting.current.splice(0).forEach(resolve=>resolve(""));
    };
  }, []);

  async function unlock(password: string) {
    const before = lifecycle.current;
    const response = await fetch(endpoint, {method: "POST", cache: "no-store",
      headers: {"Content-Type": "application/json"}, body: JSON.stringify({password})}).catch(() => null);
    if (!response) throw new Error("连接失败，请重试。");
    if (!response.ok) throw new Error(response.status === 403 ? "密码不正确，请重新输入。" :
      response.status === 429 ? "尝试次数过多，请稍后再试。" : "暂时无法验证，请重试。");
    const {visit: key} = await response.json();
    if (before !== lifecycle.current) { release(key); return; }
    lifecycle.current++;
    visit.current = key;
    setOpened(true); setLocked(false); setGeneration(n => n + 1);
    waiting.current.splice(0).forEach(resolve => resolve(key));
  }

  const request: JournalRequest = useCallback(async (url, init = {}) => {
    const send = (key: string) => {
      const headers = new Headers(init.headers);
      headers.set("x-journal-visit", key);
      return fetch(url, {...init, headers, cache: "no-store"});
    };
    const original = visit.current;
    if (!original) throw new Error("日记已锁定");
    const response = await send(original);
    if (response.status !== 423 || !visit.current || init.signal?.aborted) return response;
    let key = visit.current;
    if (key === original) {
      setLocked(true);
      key = await new Promise<string>(resolve => waiting.current.push(resolve));
    }
    return key && !init.signal?.aborted ? send(key) : response;
  }, []);

  return <Access.Provider value={{request, generation}}>
    {locked && <JournalKeypad key={reset} title={title} unlock={unlock}/>}
    {opened && <div hidden={locked}>{children}</div>}
  </Access.Provider>;
}
