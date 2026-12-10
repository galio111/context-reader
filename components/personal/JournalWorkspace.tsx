"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { detachedEdits, journalFields, validDay, type JournalDay } from "@/lib/personalJournal";
import { useJournalAccess } from "./JournalGate";
import {experimentHits, type JournalSearchPage} from "@/lib/experimentSearch";
import s from "./Journal.module.css";

type JournalData = {dates: string[]; doc: JournalDay; media: Record<string, string>};

export function JournalWorkspace({today,experiment=false}: {today: string;experiment?:boolean}) {
  const {request, generation} = useJournalAccess(experiment);
  const dateParam = useSearchParams().get("day");
  const day = experiment?"experiment":validDay(dateParam)?dateParam:today;
  const endpoint=experiment?"/api/personal/journal?scope=experiment":"/api/personal/journal";
  const title=experiment?"实验日志":"日记专区";
  const [query,setQuery]=useState("");
  const term = query.trim();
  const [position,setPosition]=useState(0);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [results, setResults] = useState<JournalSearchPage | null>(null);
  const [before, setBefore] = useState<string | null>(null);
  const [searchStatus, setSearchStatus] = useState<"loading" | "failed" | "ready">("ready");
  const [searchRetry, setSearchRetry] = useState(0);
  const tools = useRef<HTMLElement>(null);
  const findInput=useRef<HTMLInputElement>(null);
  const editingHit=useRef<{key:string;start:number;end:number}|null>(null);
  const [data, setData] = useState<JournalData | null>(null);
  const [draft, setDraft] = useState<JournalDay | null>(null);
  const [failedDay, setFailedDay] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [archiveOpen, setArchiveOpen] = useState(false);
  const paper = useRef<HTMLFieldSetElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setFailedDay("");
      try {
        const response = await request(experiment?endpoint:endpoint+"?day="+day, {signal: controller.signal});
        if (!response.ok) throw new Error();
        const result: JournalData = await response.json();
        if (controller.signal.aborted) return;
        setData(result);
        // Unlocking again refreshes attachment links and keeps the draft's original revision.
        setDraft(previous => previous?.day === day ? previous : null);
        setArchiveOpen(false);
        setMessage("");
      } catch {
        if (!controller.signal.aborted) setFailedDay(day);
      }
    }
    void load();
    return () => controller.abort();
  }, [day, request, generation, attempt, endpoint, experiment]);

  const doc = draft ?? data?.doc;
  const searching = !!term;
  const hits = useMemo(() => doc && searching ? experimentHits(journalFields(doc), term) : [], [doc, searching, term]);
  const active=hits.length?Math.min(position,hits.length-1):0;
  const loaded = data !== null;
  useLayoutEffect(() => {
    const bar = tools.current;
    const workspace = bar?.parentElement;
    if (!loaded || !bar || !workspace) return;
    const measure = () => workspace.style.setProperty("--journal-tools-height", bar.getBoundingClientRect().height + "px");
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(bar);
    return () => observer.disconnect();
  }, [loaded]);

  useEffect(() => {
    if (experiment || !term) return;
    const controller = new AbortController();
    setSearchStatus("loading");
    const timer = window.setTimeout(async () => {
      try {
        const response = await request("/api/personal/journal/search", {
          method: "POST", signal: controller.signal, headers: {"Content-Type": "application/json"},
          body: JSON.stringify({query: term, before}),
        });
        if (!response.ok) throw new Error();
        const next: JournalSearchPage = await response.json();
        if (controller.signal.aborted) return;
        setResults(previous => {
          if (!before || !previous) return next;
          const days = new Set(previous.matches.map(result => result.day));
          return {...next, matches: [...previous.matches, ...next.matches.filter(result => !days.has(result.day))]};
        });
        setSearchStatus("ready");
      } catch {
        if (!controller.signal.aborted) setSearchStatus("failed");
      }
    }, before ? 0 : 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [before, experiment, generation, request, searchRetry, term]);

  function updateQuery(value: string) {
    setQuery(value);
    setPosition(0);
    if (experiment) return;
    const next = value.trim();
    setResultsOpen(!!next);
    if (next) setArchiveOpen(false);
    if (next === term) return;
    setBefore(null);
    setResults(null);
    setSearchStatus(next ? "loading" : "ready");
  }
  const byField=useMemo(()=>{
    const map=new Map<string,{start:number;end:number;index:number}[]>();
    hits.forEach((h,index)=>{const list=map.get(h.key)??[];list.push({...h,index});map.set(h.key,list);});
    return map;
  },[hits]);
  useLayoutEffect(()=>{
    if(searching){paper.current?.querySelector('[data-current="true"]')?.scrollIntoView({block:"center"});return;}
    const hit=editingHit.current;
    if(hit){const area=paper.current?.querySelector<HTMLTextAreaElement>('[data-field="'+hit.key+'"]');
      if(area){area.focus();area.setSelectionRange(hit.start,hit.end);}editingHit.current=null;}
  },[searching,active,hits]);
  function marked(key:string,text:string,style:string){
    const matches=byField.get(key)??[];
    let from=0;
    return <div key={key} className={style}>{matches.map(m=>{
      const fragment=text.slice(from,m.start);from=m.end;
      return <span key={m.index}>{fragment}<mark data-current={m.index===active} onClick={()=>{editingHit.current=hits[m.index];updateQuery("");}}>{text.slice(m.start,m.end)}</mark></span>;
    })}{text.slice(from)}</div>;
  }
  function move(delta:number){if(hits.length)setPosition((active+delta+hits.length)%hits.length);}
  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      const input=findInput.current;
      if (!input?.getClientRects().length || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase()!=="f") return;
      event.preventDefault();
      input.focus();
      input.select();
    }
    window.addEventListener("keydown",focusSearch);
    return () => window.removeEventListener("keydown",focusSearch);
  },[]);
  const switching = doc?.day !== day;
  const readOnly = busy || switching;
  const failed = failedDay === day;
  useLayoutEffect(() => {
    const fields = paper.current;
    if (!fields || CSS.supports("field-sizing", "content")) return;
    const fit = (area: HTMLTextAreaElement) => {
      area.style.height = "auto";
      area.style.height = area.scrollHeight + "px";
    };
    const resize = () => fields.querySelectorAll("textarea").forEach(fit);
    const input = (e: Event) => { if (e.target instanceof HTMLTextAreaElement) fit(e.target); };
    resize();
    window.addEventListener("resize", resize);
    fields.addEventListener("input", input);
    return () => {
      window.removeEventListener("resize", resize);
      fields.removeEventListener("input", input);
    };
  }, [data?.doc,searching]);

  const experimentLoaded = experiment && data !== null;
  useLayoutEffect(() => {
    const fields = paper.current;
    if (!experimentLoaded || !fields) return;
    const showEnd = () => window.scrollTo({top: document.documentElement.scrollHeight, behavior: "instant"});
    const observer = new ResizeObserver(showEnd);
    const stop = () => observer.disconnect();
    const openAtEnd = () => {
      showEnd();
      // Images and video can still grow after the document first renders.
      observer.observe(fields);
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) openAtEnd();
    };
    const interactions = ["pointerdown", "wheel", "keydown", "focusin"];
    for (const event of interactions) window.addEventListener(event, stop, {capture: true, passive: true});
    window.addEventListener("pageshow", restore);
    openAtEnd();
    return () => {
      stop();
      for (const event of interactions) window.removeEventListener(event, stop, true);
      window.removeEventListener("pageshow", restore);
    };
  }, [experimentLoaded]);

  const dirty = draft !== null;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function leave() {
    return !busy && (!dirty || window.confirm(experiment?"还有未保存的修改，离开实验日志？":"还有未保存的修改，离开这一天？"));
  }
  function selectDay(next: string) {
    if (!validDay(next) || (next !== doc?.day && !leave())) return false;
    setArchiveOpen(false);
    if (next === day) return true;
    window.history.pushState(null, "", "/journal?day=" + next);
    setPosition(0);
    return true;
  }
  function dayClick(event: MouseEvent<HTMLAnchorElement>, next: string) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    selectDay(next);
  }
  function edit(key: string, value: string) {
    if (!doc || readOnly) return;
    setDraft({...doc, edits: {...doc.edits, [key]: value}});
    setMessage("");
  }
  async function save() {
    if (readOnly || !draft) return;
    setBusy(true);
    try {
      const r = await request(endpoint, {method: "PUT", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({day: draft.day, revision: draft.revision, edits: draft.edits, note: draft.note})});
      if (r.status === 409) {
        setMessage("已有新版本。先用「导出 Word」保留当前草稿，再重新打开核对。");
        return;
      }
      if (!r.ok) throw new Error();
      const {revision} = await r.json();
      setData(previous => previous?.doc.day === draft.day ? {
        ...previous, doc: {...draft, revision},
        dates: previous.dates.includes(draft.day) ? previous.dates : [...previous.dates, draft.day].sort().reverse(),
      } : previous);
      setDraft(current => current === draft ? null : current);
      setMessage("已保存");
    } catch {
      setMessage("保存失败，草稿仍在这里。请重试。");
    } finally {
      setBusy(false);
    }
  }
  async function download() {
    if (!doc || switching) return;
    try {
      const {exportJournal} = await import("@/lib/journalWord");
      await exportJournal(doc, request, doc.original ? data?.media[doc.original] : undefined);
    }
    catch { setMessage("Word 导出失败，请重试。"); }
  }

  const retry = <button type="button" onClick={() => setAttempt(n => n + 1)}>重试</button>;
  if (!data || !doc) return <main className={s.gate}><div role="status">
    {failed ? <>无法读取{title}。 {retry}</> : "正在打开"+title+"…"}
  </div></main>;
  const archive = data.dates;
  const months = Array.from(new Set(archive.map(d => d.slice(0, 7)))).sort().reverse();
  return <main className={s.workspace} onKeyDown={e => {
    if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); void save(); }
  }}>
    <header className={s.tools} ref={tools}><div className={s.top}><Link href="/" prefetch onClick={e => { if (!leave()) e.preventDefault(); }}>← 返回首页</Link><h1>{title}</h1>
      {!experiment&&<button className={s.archiveButton} aria-expanded={archiveOpen} onClick={() => {
        setResultsOpen(false);
        setArchiveOpen(v => !v);
      }}>日期目录</button>}
      <div className={s.actions}><button disabled={switching} onClick={download}>导出 Word</button><button className={s.primary} disabled={!dirty || readOnly} onClick={save}>{busy ? "保存中…" : "保存"}</button></div></div>
      <div className={s.findBar} role="search"><input ref={findInput} type="search" aria-label={experiment ? "检索实验日志" : "检索日记"}
        placeholder={experiment ? "检索关键词" : "搜索所有日记"} value={query} maxLength={80}
        onChange={e => updateQuery(e.target.value)} onKeyDown={e=>{
          if(e.nativeEvent.isComposing)return;
          if(e.key==="Enter" && searching) {
            e.preventDefault();
            if (!experiment && resultsOpen && results?.matches[0]) {
              if (selectDay(results.matches[0].day)) setResultsOpen(false);
            } else if (!experiment && !hits.length) setResultsOpen(true);
            else move(e.shiftKey?-1:1);
          }
          if(e.key==="Escape") {
            if (resultsOpen) setResultsOpen(false);
            else updateQuery("");
          }
        }}/>
        {!experiment && searching && <button aria-expanded={resultsOpen} aria-controls="journal-search-results"
          onClick={() => {setArchiveOpen(false);setResultsOpen(open => !open);}}>匹配日期</button>}
        {searching && (experiment || hits.length > 0) && <><span role="status">{hits.length?(active+1)+" / "+hits.length:"无匹配"}</span>
          <button disabled={!hits.length} onClick={()=>{move(-1);setResultsOpen(false);}}>上一个</button>
          <button disabled={!hits.length} onClick={()=>{move(1);setResultsOpen(false);}}>下一个</button>
          {hits.length>0&&<button disabled={readOnly} onClick={()=>{editingHit.current=hits[active];updateQuery("");}}>编辑此处</button>}</>}
        {!experiment && searching && <div hidden={!resultsOpen} className={s.results} id="journal-search-results" aria-label="日记搜索结果">
          {results?.matches.map(result => <button key={result.day} type="button" onClick={() => {
            if (!selectDay(result.day)) return;
            setResultsOpen(false);
            setPosition(0);
            if (result.day === doc.day) paper.current?.querySelector("mark")?.scrollIntoView({block:"center"});
          }}><time dateTime={result.day}>{result.day}</time><span>{result.before}<mark>{result.match}</mark>{result.after}</span></button>)}
          {searchStatus === "loading" && <p role="status">正在检索日记…</p>}
          {searchStatus === "failed" && <p role="alert">检索失败。 <button onClick={() => setSearchRetry(n => n + 1)}>重试</button></p>}
          {searchStatus === "ready" && results && !results.matches.length && !results.next && <p role="status">没有匹配的日记。</p>}
          {searchStatus === "ready" && results?.next && <button onClick={() => setBefore(results.next)}>继续查找更早的日记</button>}
        </div>}
      </div>
    </header>
    <div className={experiment?s.single:s.layout}>{!experiment&&<aside className={archiveOpen ? s.open : ""} aria-label="日期目录"><div className={s.sideTitle}>日记目录</div>
      <a className={s.today} href={"/journal?day=" + today} onClick={e => dayClick(e, today)}>写今天的日记 <span>＋</span></a>
      <label className={s.date}>选择日期<input type="date" aria-label="选择日记日期" value={day} onChange={e => selectDay(e.target.value)}/></label>
      {months.map(month => <details key={month} open={month === day.slice(0, 7) || undefined}>
        <summary>{month.replace("-", " 年 ")} 月</summary>
        {archive.filter(d => d.startsWith(month)).map(d => <a href={"/journal?day=" + d} onClick={e => dayClick(e, d)} key={d} aria-current={d === day ? "page" : undefined}>{d.slice(8)} 日</a>)}</details>)}
    </aside>}<section className={s.desk}>
      {failed && <p className={s.status} role="alert">无法读取 {day} 的日记。 {retry}</p>}
      <div className={s.paper} aria-busy={switching && !failed}><header>{!experiment&&<time dateTime={doc.day}>{doc.day.replace("-", " 年 ").replace("-", " 月 ")} 日</time>}<h2>{experiment?"实验日志":"日记"}</h2></header>
      <fieldset ref={paper} disabled={readOnly}>
        {doc.blocks.map(b => b.kind === "image" ? <figure key={b.id}><img loading="lazy" alt={experiment?"实验照片":"日记照片"} src={b.file ? data.media[b.file] : undefined}/></figure> :
          b.kind === "video" ? <video key={b.id} controls preload="metadata" src={b.file ? data.media[b.file] : undefined}/> :
          searching?marked(b.id,doc.edits[b.id]??b.text??"",b.kind==="heading"?s.matchHeading:s.matchText):<textarea data-field={b.id} key={b.id} className={b.kind === "heading" ? s.heading : s.paragraph} aria-label={(experiment?"实验日志":"日记")+(b.kind==="heading"?"小标题":"段落")} rows={1} value={doc.edits[b.id] ?? b.text ?? ""} onChange={e => edit(b.id, e.target.value)}/>)}
        {detachedEdits(doc).map(([k, v]) => searching?marked(k,v,s.matchText):<textarea data-field={k} className={s.paragraph} key={k} aria-label="保留的网页修订" value={v} rows={1} onChange={e => edit(k, e.target.value)}/>)}
        {searching?marked("note",doc.note,s.matchText):<textarea data-field="note" className={s.note} aria-label={experiment?"实验日志正文":"日记正文"} placeholder={doc.blocks.length ? "继续写……" : experiment?"写下实验记录……":"写下今天的事……"} rows={5} value={doc.note} onChange={e => { setDraft({...doc, note: e.target.value}); setMessage(""); }}/>}
      </fieldset></div><p role="status" className={s.status}>{switching ? (failed ? "" : "正在读取 " + day + "…") : message || (dirty ? "有未保存的修改" : "")}</p></section></div>
  </main>;
}
