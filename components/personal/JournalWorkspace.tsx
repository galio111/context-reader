"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { journalCounts, detachedEdits, journalFields, validDay, type JournalDay } from "@/lib/personalJournal";
import { useJournalAccess } from "./JournalGate";
import {experimentHits, type JournalSearchPage} from "@/lib/experimentSearch";
import s from "./Journal.module.css";

type JournalData = {dates: string[]; doc: JournalDay; media: Record<string, string>};

// Reduce large camera uploads before crossing the network. Keep small clipboard
// screenshots lossless, and fall back to the server decoder on unsupported inputs.
async function uploadBody(file:File){
  if(file.type!=="image/jpeg" || file.size<900000 || file.size>32*1024*1024)return file;
  try{
    const bitmap=await createImageBitmap(file);
    try{
      const factor=Math.min(1,2560/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.round(bitmap.width*factor));
      canvas.height=Math.max(1,Math.round(bitmap.height*factor));
      canvas.getContext("2d")!.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",0.91));
      if(blob && blob.size<file.size)return blob;
    }finally{bitmap.close();}
  }catch{}
  return file;
}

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
  const router = useRouter();
  const currentDraft = useRef<JournalDay | null>(null);
  const writing = useRef<Promise<boolean> | null>(null);
  const savedDoc = useRef<JournalDay | null>(null);
  const upload = useRef<Promise<void> | null>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const insertion = useRef({field:"note",offset:0});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const index=useRef(new Map<string,JournalDay>());
  const [indexed,setIndexed]=useState(0);
  const [pending,setPending]=useState<string[]>([]);
  const [removing,setRemoving]=useState("");
  const thumbs=useRef<Record<string,string>>({});
  const photos=useRef(new Map<string,string>());
  const fetching=useRef(new Set<string>());
  const [,paint]=useState(0);
  const warm=useCallback((entry?:JournalDay,limit=8)=>{
    if(experiment || !entry) return;
    for(const b of entry.blocks.filter(b=>b.kind==="image").slice(0,limit)){
      const hash=b.file;
      if(!hash || photos.current.has(hash)||fetching.current.has(hash)) continue;
      fetching.current.add(hash);
      void request("/api/personal/journal/file/"+hash+"?preview=1").then(async r=>{
        if(!r.ok)return;
        const blob=await r.blob();
        if(!fetching.current.has(hash)) return;
        const url=URL.createObjectURL(blob);
        photos.current.set(hash,url);
        const img=new Image();img.src=url;
        while(photos.current.size>96){
          const first=photos.current.keys().next().value!;
          URL.revokeObjectURL(photos.current.get(first)!); photos.current.delete(first);
        }
        paint(n=>n+1);
      }).catch(()=>{}).finally(()=>{fetching.current.delete(hash);if(!photos.current.has(hash))paint(n=>n+1);});
    }
  },[request,experiment]);
  useEffect(()=>{
    const urls=photos.current,queue=fetching.current;
    return ()=>{queue.clear();urls.forEach(url=>URL.revokeObjectURL(url));urls.clear();};
  },[]);
  useEffect(()=>{
    if(experiment)return;
    const controller=new AbortController();
    void request(endpoint+"?index=1",{signal:controller.signal}).then(async r=>{
      if(!r.ok)return;
      const {docs,thumbs:small}:{docs:JournalDay[];thumbs:Record<string,string>}=await r.json();
      if(controller.signal.aborted)return;
      thumbs.current=small;
      for(const url of Object.values(small).slice(0,96)){
        const img=new Image();img.src=url;
      }
      for(const d of docs) if((index.current.get(d.day)?.revision??-1)<=d.revision) index.current.set(d.day,d);
      setIndexed(n=>n+1);
      for(const d of docs.filter(d=>d.blocks.some(b=>b.kind==="image")).slice(0,4))warm(d,2);
    }).catch(()=>{});
    return ()=>controller.abort();
  },[experiment,endpoint,generation,request,warm]);
  function changeDraft(value: JournalDay | null) {
    currentDraft.current = value;
    setDraft(value);
  }
  const save = useCallback((): Promise<boolean> => {
    if (writing.current) return writing.current;
    if (!currentDraft.current) return Promise.resolve(true);
    setSaving(true);
    setSaveError(false);
    async function drain() {
      while (currentDraft.current) {
        const snapshot = currentDraft.current;
        const r = await request(endpoint, {method:"PUT", headers:{"Content-Type":"application/json"},
          body: JSON.stringify({day:snapshot.day,revision:snapshot.revision,edits:snapshot.edits,note:snapshot.note})});
        if (r.status === 409) throw Error("已有新版本。请导出 Word 保留草稿，再重新打开核对。");
        if (!r.ok) throw Error();
        const {revision} = await r.json();
        const stored = {...snapshot,revision};
        index.current.set(stored.day,stored);
        savedDoc.current = stored;
        setData(previous => previous?.doc.day === stored.day ? {...previous,doc:stored,
          dates:previous.dates.includes(stored.day) ? previous.dates : [...previous.dates,stored.day].sort().reverse()} : previous);
        const latest = currentDraft.current;
        changeDraft(latest === snapshot ? null : {...latest,revision});
      }
      setMessage("已保存");
      return true;
    }
    writing.current = drain().catch(error => {
      setSaveError(true);
      setMessage(error.message?.startsWith("已有新版本") ? error.message : "保存失败，草稿仍在这里。");
      return false;
    }).finally(() => {writing.current = null;setSaving(false);});
    return writing.current;
  }, [request,endpoint]);
  const [message, setMessage] = useState("");
  const [archiveOpen, setArchiveOpen] = useState(false);
  const paper = useRef<HTMLFieldSetElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setFailedDay("");
      // Back/forward can change the URL without using the directory.
      if (savedDoc.current && savedDoc.current.day !== day) {
        if (upload.current) await upload.current;
        if (controller.signal.aborted) return;
        if (!await save()) {
          if (!controller.signal.aborted) window.history.replaceState(null,"","/journal?day="+savedDoc.current.day);
          return;
        }
      }
      try {
        const cached=!experiment && index.current.get(day);
        if(cached && savedDoc.current && savedDoc.current.day!==day){
          savedDoc.current=cached;
          setData(old=>old && {...old,doc:cached,media:{}});
          insertion.current={field:"note",offset:cached.note.length};
          warm(cached);
        }
        const response = await request(experiment?endpoint:endpoint+"?day="+day, {signal: controller.signal});
        if (!response.ok) throw new Error();
        const result: JournalData = await response.json();
        if (controller.signal.aborted) return;
        if (savedDoc.current?.day === day && savedDoc.current.revision > result.doc.revision) return;
        index.current.set(day,result.doc);
        warm(result.doc);
        savedDoc.current = result.doc;
        setData(result);
        // Unlocking again refreshes attachment links and keeps the draft's original revision.
        if (currentDraft.current?.day !== day) changeDraft(null);
        setArchiveOpen(false);
        insertion.current={field:"note",offset:result.doc.note.length};
        if (!currentDraft.current) setMessage("");
        else if (currentDraft.current.revision === result.doc.revision) setSaveError(false);
      } catch {
        if (!controller.signal.aborted) setFailedDay(day);
      }
    }
    void load();
    return () => controller.abort();
  }, [day, request, generation, attempt, endpoint, experiment, save,warm]);

  useEffect(() => {
    if (!experiment) return;
    const controller = new AbortController();
    let checking = false;
    const editing = () => currentDraft.current || writing.current || upload.current;
    async function refresh() {
      const before = savedDoc.current;
      if (checking || !before || editing() || document.hidden) return;
      checking = true;
      try {
        const response = await request(endpoint+"&since="+before.revision,{signal:controller.signal});
        if (!response.ok) return;
        const next: JournalData | {unchanged:true} = await response.json();
        if ("unchanged" in next || next.doc.revision <= before.revision || controller.signal.aborted ||
          savedDoc.current !== before || editing()) return;
        savedDoc.current = next.doc;
        setData(next);
        insertion.current = {field:"note",offset:next.doc.note.length};
      } catch { /* A later foreground check retries reading the server copy. */ }
      finally { checking = false; }
    }
    const timer = window.setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus",refresh);
      document.removeEventListener("visibilitychange",refresh);
    };
  },[endpoint,experiment,request]);

  const doc = draft ?? data?.doc;
  const otherCounts=useMemo(()=>{
    if(!indexed)return null;
    const result={images:0,words:0};
    for(const d of index.current.values()) if(d.day!==day){
      const count=journalCounts(d);
      result.images+=count.images;result.words+=count.words;
    }
    return result;
  },[indexed,day]);
  const totals=useMemo(()=>{
    if(!otherCounts || !doc || doc.day!==day)return null;
    const count=journalCounts(doc);
    return {words:otherCounts.words+count.words,images:otherCounts.images+count.images};
  },[otherCounts,doc,day]);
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
  const readOnly = uploading || switching;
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
    if (!draft || saveError) return;
    const timer = window.setTimeout(() => void save(), 750);
    return () => window.clearTimeout(timer);
  }, [draft, save, saveError]);
  useEffect(() => {
    if (!dirty && !uploading) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    const retry = () => { if (currentDraft.current) void save(); };
    const hide = () => { if (document.visibilityState === "hidden") retry(); };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("online",retry);
    document.addEventListener("visibilitychange",hide,true);
    return () => {
      window.removeEventListener("beforeunload",warn);
      window.removeEventListener("online",retry);
      document.removeEventListener("visibilitychange",hide,true);
    };
  }, [dirty, uploading, save]);

  async function leave(action: () => void) {
    if (upload.current) await upload.current;
    if (await save()) action();
  }
  function selectDay(next: string) {
    if (!validDay(next)) return false;
    setArchiveOpen(false);
    if (next === day) return true;
    void leave(() => window.history.pushState(null, "", "/journal?day=" + next));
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
    const latest=currentDraft.current ?? savedDoc.current ?? doc;
    changeDraft({...latest, edits: {...latest.edits, [key]: value}});
    setSaveError(false);
    setMessage("");
  }
  function removeImage(id:string){
    if(readOnly || upload.current || !confirm("从日记和 Word 中删除这张图片？"))return;
    setRemoving(id);setUploading(true);
    upload.current=(async()=>{
      if(!await save())return;
      const base=savedDoc.current!;
      const q=new URLSearchParams({day:base.day,revision:String(base.revision),remove:id});
      const r=await request("/api/personal/journal/image?"+q,{method:"POST"});
      if(!r.ok)throw Error();
      const next=await r.json();
      savedDoc.current=next.doc;index.current.set(base.day,next.doc);
      setData(old=>old && {...old,doc:next.doc});
      setMessage("图片已删除");
    })().catch(()=>setMessage("未确认删除，请刷新核对。")).finally(()=>{
      upload.current=null;setRemoving("");setUploading(false);
    });
  }
  function addImages(files: File[], field: string, offset: number) {
    if (!doc || readOnly || upload.current || !files.length) return;
    const targetDay = doc.day;
    const previews=files.map(file=>URL.createObjectURL(file));
    setPending(previews);
    setUploading(true);
    upload.current = (async () => {
      if (!await save()) return;
      let position = offset;
      let anchor = field;
      for (const file of files) {
        const base = savedDoc.current;
        if (!base || base.day !== targetDay) return;
        const q = new URLSearchParams({day:targetDay,revision:String(base.revision),field:anchor,offset:String(position)});
        const response = await request("/api/personal/journal/image?"+q,{method:"POST",body:await uploadBody(file)});
        if (!response.ok) {
          setMessage(response.status === 409 ? "已有新版本，重新打开后再粘贴图片。" : response.status === 413
            ? "这张图片超过 32 MB，请缩小后重试。" : response.status === 415 ? "无法读取这张图片，请使用 PNG 或 JPEG。" : "图片未确认保存，请刷新核对。");
          return;
        }
        const next: Pick<JournalData,"doc"|"media"> = await response.json();
        const added=next.doc.blocks.find(b=>b.kind==="image"&&!base.blocks.some(old=>old.id===b.id));
        if(!experiment && added?.file && !photos.current.has(added.file) && photos.current.size<96 && file.size<4000000 && /^(image\/(png|jpeg|webp|gif))$/.test(file.type)){
          photos.current.set(added.file,URL.createObjectURL(file));
        }
        warm(next.doc);
        index.current.set(targetDay,next.doc);
        setPending(list=>list.slice(1));
        savedDoc.current = next.doc;
        setData(previous => previous && {...previous,doc:next.doc,media:{...previous.media,...next.media},
          dates:previous.dates.includes(targetDay) ? previous.dates : [...previous.dates,targetDay].sort().reverse()});
        anchor = added?.id ?? "note";
        insertion.current={field:anchor,offset:0};
        position = 0;
      }
      setMessage("图片已保存");
    })().catch(() => setMessage("图片未确认保存，请刷新核对。")).finally(() => {previews.forEach(url=>URL.revokeObjectURL(url));setPending([]);upload.current = null;setUploading(false);});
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
    <header className={s.tools} ref={tools} aria-label={title}>
      <div className={s.findBar} role="search">
        {!experiment&&<small className={s.count}>共 {totals?totals.words.toLocaleString():"…"} 字 · {totals?totals.images+pending.length-Number(!!removing):"…"} 张图片</small>}
        <details className={s.menu} ref={menu} onBlur={e=>{
          if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open=false;
        }} onKeyDown={e=>{if(e.key==="Escape"){e.currentTarget.open=false;e.currentTarget.querySelector("summary")?.focus();}}}>
          <summary aria-label="更多操作">更多</summary>
          <div className={s.menuItems}>
            <Link href="/" prefetch onClick={e=>{if ((dirty || uploading) && !e.metaKey && !e.ctrlKey) {e.preventDefault();void leave(()=>router.push("/"));}}}>返回首页</Link>
            {!experiment&&<button className={s.archiveButton} aria-expanded={archiveOpen} onClick={()=>{
              menu.current!.open=false;setResultsOpen(false);setArchiveOpen(v=>!v);
            }}>日期目录</button>}
            <button disabled={readOnly} onClick={()=>{menu.current!.open=false;picker.current?.click();}}>插入图片</button>
            <button disabled={switching} onClick={()=>{menu.current!.open=false;void download();}}>导出 Word</button>
          </div>
        </details>
        <input type="file" ref={picker} hidden multiple accept="image/*" onChange={e=>{
          addImages(Array.from(e.target.files ?? []),insertion.current.field,insertion.current.offset);
          e.target.value="";
        }}/>
        <input ref={findInput} type="search" aria-label={experiment ? "检索实验日志" : "检索日记"}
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
        {archive.filter(d => d.startsWith(month)).map(d => <a onPointerEnter={()=>warm(index.current.get(d))} onFocus={()=>warm(index.current.get(d))} href={"/journal?day=" + d} onClick={e => dayClick(e, d)} key={d} aria-current={d === day ? "page" : undefined}>{d.slice(8)} 日</a>)}</details>)}
    </aside>}<section className={s.desk}>
      {failed && <p className={s.status} role="alert">无法读取 {day} 的日记。 {retry}</p>}
      <div className={s.paper} aria-busy={switching && !failed}><header>{!experiment&&<time dateTime={doc.day}>{doc.day.replace("-", " 年 ").replace("-", " 月 ")} 日</time>}<h1>{experiment?"实验日志":"日记"}</h1></header>
      <fieldset ref={paper} disabled={readOnly} onSelect={e=>{
        const area=e.target;
        if (area instanceof HTMLTextAreaElement) insertion.current={field:area.dataset.field ?? "note",offset:area.selectionStart};
      }} onPaste={e=>{
        const clipboard=e.clipboardData;
        const isImage=(file:File)=>file.type.startsWith("image/") || (!file.type && /\.(png|jpe?g|gif|webp|tiff?|heic|avif)$/i.test(file.name));
        const files=Array.from(clipboard.files).filter(isImage);
        if (!files.length) for (const item of Array.from(clipboard.items)) {
          const file=item.kind==="file" && item.getAsFile();
          if (file && isImage(file)) files.push(file);
        }
        if (!files.length) return;
        e.preventDefault();
        const area=e.target;
        addImages(files,area instanceof HTMLTextAreaElement ? area.dataset.field ?? "note" : "note",
          area instanceof HTMLTextAreaElement ? area.selectionStart : doc.note.length);
      }}>
        {doc.blocks.map(b => b.kind === "image" ? b.id===removing?null:<figure className={s.photo} key={b.id}>
          <img loading={experiment?"lazy":"eager"} alt={experiment?"实验照片":"日记照片"} src={b.file ? photos.current.get(b.file) ?? (fetching.current.has(b.file)?thumbs.current[b.file]:experiment?data.media[b.file]:data.media[b.file] && data.media[b.file]+"&preview=1") : undefined}/>
          {!experiment&&<button type="button" onClick={()=>removeImage(b.id)}>删除图片</button>}</figure> :
          b.kind === "video" ? <video key={b.id} controls preload="metadata" src={b.file ? data.media[b.file] : undefined}/> :
          searching?marked(b.id,doc.edits[b.id]??b.text??"",b.kind==="heading"?s.matchHeading:s.matchText):<textarea data-field={b.id} key={b.id} className={b.kind === "heading" ? s.heading : s.paragraph} aria-label={(experiment?"实验日志":"日记")+(b.kind==="heading"?"小标题":"段落")} rows={1} value={doc.edits[b.id] ?? b.text ?? ""} onChange={e => edit(b.id, e.target.value)}/>)}
        {detachedEdits(doc).map(([k, v]) => searching?marked(k,v,s.matchText):<textarea data-field={k} className={s.paragraph} key={k} aria-label="保留的网页修订" value={v} rows={1} onChange={e => edit(k, e.target.value)}/>)}
        {pending.map(url=><figure key={url}><img alt="正在插入" src={url}/></figure>)}
        {searching?marked("note",doc.note,s.matchText):<textarea data-field="note" className={s.note} aria-label={experiment?"实验日志正文":"日记正文"} placeholder={doc.blocks.length ? "继续写……" : experiment?"写下实验记录……":"写下今天的事……"} rows={5} value={doc.note} onChange={e => { changeDraft({...currentDraft.current ?? savedDoc.current ?? doc, note: e.target.value}); setSaveError(false); setMessage(""); }}/>}
      </fieldset></div><p role="status" className={s.status}>{switching ? (failed ? "" : "正在读取 " + day + "…") : uploading ? "正在保存图片…" : saving ? "正在自动保存…" : message || (dirty ? "等待自动保存…" : "")}{saveError && <button type="button" onClick={()=>void save()}>重试</button>}</p></section></div>
  </main>;
}
