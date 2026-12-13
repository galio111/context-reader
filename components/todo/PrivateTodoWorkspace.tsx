"use client";
import {useCallback,useEffect,useMemo,useRef,useState,type CSSProperties} from "react";
import Link from "next/link";
import {calendarDays,defaultUrgentColor,updateCategories,dateLabel,relativeDayLabel,upcomingAgenda,calendarItems,firstEventDate,eventsOnDay,eventTime,eventRepeatLabel,plusDays,isoDay,learnedCategory,nextMonth,occurrenceKey,taskGroups,priorityChoice,priorityFields,type priorityLabels,type Completed,type Entry,type Settings,type Task,type View} from "./planner-model";
import {TodayPlan,WeekPlan} from "./PlanViews";
import {categoryColor,dailyPlan,deadlineLabel,duration,focusReason,movePlan,priorityCode,weekDay} from "./daily-plan";
import {SortableTasks} from "./SortableTasks";
import {reorderCategory,type TaskMove} from "./planner-model";
import {traditionalFestival} from "./lunar-calendar";
import {TodayHeading} from "./TodayReview";
import {DailyJournal,JournalExport} from "./DailyJournal";
import {CalendarEventEditor} from "./CalendarEventEditor";
import type {CalendarEvent} from "@/lib/privateTodoState";
import {InlineEditor,SettingsEditor} from "./TodoEditors";
import {useTodoStore} from "./useTodoStore";
import {Habits,Ideas,Inbox,Projects,Review} from "./Collections";
import {FilterTools,FocusSession,matches,type Filters} from "./TaskDetails";
import {blocked,inboxItem,remaining,undoRecord} from "./planning";
import {liveTask,nextHabit} from "./planner-model";
import {EditorDialog} from "./TodoEditors";
import {useSignals} from "./useSignals";
import "./workspace.css";
import "./quiet.css";
import "../../public/todo-ui/capture-v2.css";

interface CaptureAPI {
  today:()=>string; dateLabel:(day:string)=>string; categories:()=>string[]; getSettings:()=>Settings|undefined;
  addCategory:(name:string)=>Promise<void>; saveTasks:(items:(Omit<Partial<Task>,"priority"> & {priority?:keyof typeof priorityLabels})[])=>Promise<void>;
  suggestCategory:(text:string)=>{category:string;reason:string}|null;
  parseCapture:(text:string)=>Promise<unknown>;
}
declare global {interface Window {todoApp?:CaptureAPI; PrivateTodoCapture?:{mount:()=>void;destroy:()=>void}}}
const scripts = new Map<string, Promise<void>>();
function captureScript(src:string) {
  let result=scripts.get(src);
  if(!result) {
    result=new Promise<void>((resolve,reject)=>{
      const tag=document.createElement("script");tag.src=src;tag.onload=()=>resolve();
      tag.onerror=()=>{scripts.delete(src);tag.remove();reject(Error("录入工具暂时未能加载。"))};
      document.head.append(tag);
    });scripts.set(src,result);
  }
  return result;
}
const nav: [View,string][]=[["today","今天"],["week","未来七天"],["calendar","日历"],["inbox","收集箱"],["all","全部待办"],["habits","习惯"],["projects","项目"],["ideas","灵感池"],["stats","周回顾"],["waiting","等待中"],["history","已完成"],["journal","每日日志"],["upcoming","未来 24 小时"],["cancelled","已取消"]];
const labels = Object.fromEntries(nav);
const clock = new Intl.DateTimeFormat("zh-CN",{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"Asia/Shanghai"});
type Notice={text:string; undo?:string};
type OpenEvent = (title:string,day?:string,onSaved?:()=>void)=>void;
function ScopedAdd({category,date,ready,openEvent}:{category?:string;date?:string;ready:boolean;openEvent:OpenEvent}) {
  const [open,setOpen]=useState(false),[draft,setDraft]=useState("");
  const addButton=useRef<HTMLButtonElement>(null);
  const name=date ? dateLabel(date) : category || "未分类";
  return <><button type="button" ref={addButton} className="td-group-add" aria-label={"在"+name+"添加待办"} aria-expanded={open} onClick={()=>setOpen(!open)} disabled={!ready}>＋</button>
    {open && <form className="td-category-input" onSubmit={e=>{
      e.preventDefault();
      if (!draft.trim()) return;
      document.getElementById("quick-form")?.dispatchEvent(new CustomEvent("todo-scoped-add",{detail:{text:draft,category,date,returnFocus:()=>addButton.current,onSaved:()=>{setDraft("");setOpen(false)}}}));
    }}><input autoFocus aria-label={name+"的新待办"} placeholder="输入事项名称…" maxLength={4000} value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==="Enter" && (e.nativeEvent.isComposing || e.nativeEvent.keyCode===229))e.preventDefault();if(e.key==="Escape"){setOpen(false);addButton.current?.focus()}}}/><button type="submit" disabled={!draft.trim()}>记待办</button><button type="button" onClick={()=>openEvent(draft.trim(),date,()=>{setDraft("");setOpen(false)})}>记事件</button></form>}
  </>;
}
export default function PrivateTodoWorkspace() {
  const {snapshot,current,mutate,error,refresh} = useTodoStore();
  const state=snapshot?.state, ready=!!state;
  const [now,setNow]=useState(Date.now);
  const today=isoDay(now);
  const [view,setView]=useState<View>("today"),[selected,setSelected]=useState(today),[month,setMonth]=useState(today.slice(0,7));
  const signals=useSignals(state,today,mutate);
  const [more,showMore]=useState(false),[session,focus]=useState(""),[filter,setFilter]=useState<Filters>({});
  const [choice,choose]=useState<{entry:Entry;day:string}>();
  const activeTask=state?.tasks.find(t=>t.id===session);
  const [journalDate,setJournalDate]=useState("");
  const [reviewDate,setReviewDate]=useState("");
  const reviewing=view==="today" && !!reviewDate && reviewDate<today;
  const [chosenCategory,setCategoryFilter]=useState("");
  const categoryFilter=state?.categories.includes(chosenCategory) ? chosenCategory : "";
  useEffect(()=>{if(new URLSearchParams(location.search).get("view")==="all") setView("all")},[]);
  const [hoverDay,setHoverDay]=useState(""),[editing,setEditing]=useState<{key:string;original:Task}|null>(null);
  const [eventEditor,setEventEditor]=useState<{day:string;original:CalendarEvent|null;title?:string;onSaved?:()=>void}|null>(null);
  const [settingsBase,setSettingsBase]=useState<Settings|null>(null),[notice,setNotice]=useState<Notice|null>(null);
  const [settling,setSettling]=useState<string[]>([]),[captureReady,setCaptureReady]=useState(false),[captureIssue,setCaptureIssue]=useState("");
  const agenda=useRef<HTMLElement>(null), input=useRef<HTMLTextAreaElement>(null);
  const busy=useRef(new Set<string>());
  useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),15000);const tick=()=>setNow(Date.now());window.addEventListener("focus",tick);return ()=>{clearInterval(id);window.removeEventListener("focus",tick)}},[]);
  useEffect(()=>{if(!notice)return;const id=setTimeout(()=>setNotice(null),notice.undo?8000:6000);return()=>clearTimeout(id)},[notice]);
  useEffect(()=>{
    if(!ready)return;
    let active=true;
    const api:CaptureAPI={
      today:()=>isoDay(),dateLabel:day=>dateLabel(day), categories:()=>current.current?.state.categories||[], getSettings:()=>current.current?.state.settings,
      suggestCategory:text=>current.current?learnedCategory(text,current.current.state):null,
      addCategory:async(name)=>{const c=name.trim();if(!c)return;await mutate(s=>s.categories.includes(c)?s:{...s,categories:[...s.categories,c]})},
      saveTasks:async(items)=>{
        const added:Task[]=items.map(item=>({id:item.id || crypto.randomUUID(),title:(item.title||"").trim(),category:item.category||"",date:item.date||"",time:item.time||"",lead:item.lead||0,daily:!!item.daily,missed:item.missed||current.current?.state.settings.defaultMissed||"skip",...priorityFields(item.priority||""),color:item.color,created:isoDay()}));
        await mutate(s=>{
          const fresh=added.filter(t=>!s.tasks.some(old=>old.id===t.id));
          return fresh.length?{...s,tasks:[...s.tasks,...fresh.map(t=>t.category && !s.categories.includes(t.category) ? {...t,category:""} : t)]}:s;
        });
        setNotice({text:"已记下 "+added.length+" 项待办"});
      },
      parseCapture:async(text)=>{
        const r=await fetch("/api/todo/parse",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({text})});
        if(!r.ok)throw Error("AI 暂时不可用，仍可手动确认。");
        return await r.json();
      }
    };
    window.todoApp=api;
    void (async()=>{
      try {
        await captureScript("/todo-ui/capture-parser.js?v=1207a");await captureScript("/todo-ui/capture-v2.js?v=1213b");
        if(active){if(!window.PrivateTodoCapture)throw Error();window.PrivateTodoCapture.mount();setCaptureReady(true)}
      }catch{if(active)setCaptureIssue("录入工具加载失败，请刷新后重试。")}
    })();
    return ()=>{active=false;if(window.todoApp===api){window.PrivateTodoCapture?.destroy();delete window.todoApp}};
  },[ready,current,mutate]);
  const displayState=useMemo(()=>state && (settling.length?{...state,history:state.history.filter(h=>!settling.includes(h.key))}:state),[state,settling]);
  const groups=useMemo(()=>{
    if(!displayState || !["all","day","upcoming"].includes(view))return [];
    const filtering=view==="all"&&Object.values(filter).some(Boolean);
    const grouped=taskGroups(displayState,view,today,selected,now).map(g=>filtering?{...g,rows:g.rows.filter(e=>matches(e.task,filter))}:g).filter(g=>!filtering||g.rows.length);
    return view==="all" && categoryFilter ? grouped.filter(group=>group.category===categoryFilter) : grouped;
  },[displayState,view,today,selected,now,categoryFilter,filter]);
  const history=useMemo(()=>[...(displayState?.history||[])].sort((a,b)=>b.finished-a.finished),[displayState]);
  const historyDates=useMemo(()=>{const days=new Map<string,Completed[]>();for(const h of history){const d=h.importedWithoutCompletionDate?"完成日期未记录":h.creditedDay || isoDay(h.finished);if(!days.has(d))days.set(d,[]);days.get(d)!.push(h)}return days},[history]);
  const doneKeys=useMemo(()=>new Set(history.map(h=>h.key)),[history]);
  const [railClosed,setRailClosed]=useState(false),[ordering,setOrdering]=useState(false),[navOrder,setNavOrder]=useState<View[]>(nav.map(([v])=>v));
  useEffect(()=>{
    try{
      setRailClosed(localStorage.getItem("todo.nav.collapsed")==="true");
      const order:unknown=JSON.parse(localStorage.getItem("todo.nav.order")||"[]");
      if(Array.isArray(order))setNavOrder([...new Set([...order.filter(v=>nav.some(([key])=>key===v)),...nav.map(([v])=>v)])]);
    }catch{}
  },[]);
  useEffect(()=>{
    const capture=(e:KeyboardEvent)=>{
      if((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==="k" && !document.querySelector("dialog[open]")){
        e.preventDefault();setRailClosed(false);requestAnimationFrame(()=>input.current?.focus());
      }
    };
    window.addEventListener("keydown",capture);
    return ()=>window.removeEventListener("keydown",capture);
  },[]);
  function changeNav(index:number,delta:number){
    const order=[...navOrder],other=index+delta;if(other<0||other>=order.length)return;
    [order[index],order[other]]=[order[other],order[index]];setNavOrder(order);
    try{localStorage.setItem("todo.nav.order",JSON.stringify(order))}catch{}
  }
  const overview=useMemo(()=>state?dailyPlan(state,today,now):null,[state,today,now]);
  const pending=overview?.pending||[];
  const inbox=pending.filter(inboxItem);
  const weekCount=useMemo(()=>state?new Set(Array.from({length:7},(_,i)=>weekDay(state,plusDays(today,i),doneKeys).rows.filter(r=>!r.complete).map(r=>r.task.id)).flat()).size:0,[state,today,doneKeys]);
  const cells=useMemo(()=>view==="day" || view==="calendar"?calendarDays(month):[],[month,view]);
  const contents=useMemo(()=>new Map(cells.map(day=>[day,calendarItems(state?.tasks.filter(t=>liveTask(state,t))||[],state?.events||[],day,doneKeys)])),[state,cells,doneKeys]);
  const previewDay=contents.has(hoverDay) ? hoverDay : selected.startsWith(month) ? selected : "";
  const monthHasHigh=[...contents.values()].some(rows=>rows.some(item=>item.high));
  const upcoming=view==="upcoming" ? upcomingAgenda(state?.events||[],groups,now) : [];
  const shownDay=view==="day" ? selected : today;
  const shownEvents=view==="day" || view==="today" ? eventsOnDay(state?.events||[],shownDay) : [];
  const counts:Partial<Record<View,number>>={today:overview?.remaining.length,week:weekCount,inbox:inbox.length,all:pending.length,history:history.length,
    ideas:state?.ideas?.length,projects:state?.projects?.filter(p=>p.status==="active").length,habits:overview?.habits.length,waiting:state?.tasks.filter(t=>t.disposition==="waiting").length,cancelled:state?.tasks.filter(t=>t.disposition==="cancelled").length};
  async function saveFocus(ids:string[],locked:boolean,automatic=false){
    const expected=JSON.stringify(state?.focusPlan);
    await mutate(s=>{
      if(isoDay()!==today || JSON.stringify(s.focusPlan)!==expected)throw Error("当天的重点计划已更新，请重新确认。");
      if(s.focusPlan?.day===today && s.focusPlan.locked && JSON.stringify(ids)!==JSON.stringify(s.focusPlan.ids))throw Error("当天计划已锁定，请先解锁。");
      if(ids.some(id=>!s.tasks.some(t=>t.id===id && !t.daily && !t.disposition)))throw Error("部分任务已变动，请重新选择。");
      return {...s,focusPlan:automatic?undefined:{day:today,ids,locked}};
    });
  }
  function reschedule(id:string,from:string,day:string){
    void mutate(s=>movePlan(s,id,from,day)).then(()=>setNotice({text:"计划日期已调整到 "+day})).catch(e=>setNotice({text:e.message}));
  }
  const openEvent:OpenEvent=(title,day,onSaved)=>setEventEditor({original:null,day:day || today,title,onSaved});
  async function changeEvent(next:CalendarEvent|null) {
    if(!eventEditor)return;
    const original=eventEditor.original;
    await mutate(s=>{
      const events=s.events||[],id=original?.id || next?.id;
      const existing=events.find(event=>event.id===id);
      const equal=(a:CalendarEvent,b:CalendarEvent)=>Object.keys(a).every(key=>JSON.stringify(a[key as keyof CalendarEvent])===JSON.stringify(b[key as keyof CalendarEvent]));
      if(existing && next && equal(existing,next))return s;
      if(!existing && !next)return s;
      if(original ? !existing || !equal(existing,original) : !!existing)throw Error("这组事件已在另一处修改，请重新打开。");
      return {...s,events:next ? (original ? events.map(event=>event.id===id?next:event) : [...events,next]) : events.filter(event=>event.id!==id)};
    });
    if(next && !original){eventEditor.onSaved?.();const first=firstEventDate(next);if(first)jump(first)}
    setNotice({text:next?"日历事件已保存":"日历事件已删除"});
  }
  function selectReviewDay(day:string) {
    setReviewDate(day===today?"":day);setMonth(day.slice(0,7));setSelected(day);
    setHoverDay("");setEditing(null);setView("today");
  }
  function jump(day:string) {setSelected(day);setHoverDay(day);setMonth(day.slice(0,7));setView("day");setEditing(null);if(window.innerWidth<950)agenda.current?.scrollIntoView({block:"start"})}
  const restore=useCallback(async(key:string)=>{
    try{await mutate(s=>undoRecord(s,key));setNotice({text:"已恢复到待办清单"})}
    catch(e){setNotice({text:(e as Error).message})}
  },[mutate]);
  async function complete(entry:Entry,forDay=isoDay(),selectedChoice?:string) {
    if(entry.task.daily&&entry.task.habit?.choices?.length&&!selectedChoice){choose({entry,day:forDay});return}
    const {task,occ}=entry, key=occurrenceKey(task,occ);
    if(busy.current.has(key))return;
    busy.current.add(key);setSettling(old=>[...old,key]);
    const finished=Date.now();
    const backdated=forDay<isoDay(finished);
    let reassigned=false;
    const record:Completed={choice:selectedChoice,...(backdated?{creditedDay:forDay}:{}),key,taskId:task.id,occ:occ||isoDay(finished),title:task.title,category:task.category,daily:task.daily,finished,ruleAtCompletion:{priority:task.priority,priorityLevel:task.priorityLevel,date:task.date,time:task.time}};
    try {
      await Promise.all([mutate(s=>{
        const prior=s.history.find(h=>h.key===key);
        if(prior){
          if(!backdated || prior.importedWithoutCompletionDate || (prior.creditedDay||isoDay(prior.finished))<=forDay)return s;
          reassigned=true;
          return {...s,history:s.history.map(h=>h.key===key?{...h,creditedDay:forDay}:h)};
        }
        const authoritative=s.tasks.find(t=>t.id===task.id);
        if((!backdated && (!authoritative || authoritative.disposition)) || (authoritative && authoritative.daily!==task.daily))throw Error("这项待办已在其他设备更新，请重新确认。");
        let focusPlan=s.focusPlan;
        if(!task.daily && !backdated && focusPlan?.day!==forDay) {
          const ids=dailyPlan(s,forDay,finished).focus.map(t=>t.id);
          if(ids.includes(task.id))focusPlan={day:forDay,ids,locked:false};
        }
        return {...s,focusPlan,history:[{...record,title:backdated?task.title:authoritative!.title,category:backdated?task.category:authoritative!.category},...s.history]};
      }),new Promise(resolve=>setTimeout(resolve,matchMedia("(prefers-reduced-motion: reduce)").matches?0:420))]);
      setNotice({text:backdated?"已记入 "+forDay+" 的完成记录":"已完成「"+task.title+"」",undo:reassigned?undefined:key});
    }catch(e){setNotice({text:(e as Error).message})}
    finally{busy.current.delete(key);setSettling(old=>old.filter(k=>k!==key))}
  }
  const renderHistory=(records:Completed[])=>records.map(h=><div className="td-row td-past" key={h.key}>
    <span className="td-history-check" aria-hidden>✓</span><div><strong>{h.title}</strong><small>{[h.category,h.importedWithoutCompletionDate?"从备忘录导入":(h.creditedDay && h.creditedDay!==isoDay(h.finished)?isoDay(h.finished)+" 补勾 ":"")+clock.format(h.finished)+" 勾选",h.daily?dateLabel(h.occ)+" "+(h.auto?"自动完成":"手动完成"):"",h.choice].filter(Boolean).join(" · ")}</small></div>
    <button className="td-link" onClick={()=>void restore(h.key)}>恢复</button></div>);
  async function saveOrder(category:string,move:TaskMove|null) {
    try{await mutate(s=>reorderCategory(s,category,move));setNotice({text:move?"顺序已保存":"已恢复按截止时间排序"})}
    catch(e){setNotice({text:(e as Error).message})}
  }
  function renderRow(entry:Entry,groupTitle:string) {
    const {task,occ}=entry,key=occurrenceKey(task,occ);
    const editKey=JSON.stringify([groupTitle,key]);
    if(editing?.key===editKey) return <EditorDialog key={key} title="编辑事项" close={()=>setEditing(null)}><InlineEditor state={state!} key={key} task={editing.original} categories={state!.categories} cancel={()=>setEditing(null)} save={async(next)=>{
      await mutate(s=>{
        const original=s.tasks.find(t=>t.id===task.id);
        if(!original||[...new Set([...Object.keys(editing.original),...Object.keys(original)])].some(k=>JSON.stringify(original[k as keyof Task])!==JSON.stringify(editing.original[k as keyof Task])))throw Error("这项待办在其他设备已修改，取消编辑后可查看最新内容。");
        const deadlineHistory=!next.daily && !original.daily && (next.date!==original.date || next.time!==original.time)
          ? [...(original.deadlineHistory||[]),{from:original.date,to:next.date,fromTime:original.time,toTime:next.time,changed:Date.now()}] : original.deadlineHistory;
        return {...s,tasks:s.tasks.map(t=>t.id===task.id?{...next,organized:next.organized||(view==="inbox"&&!!next.category)||undefined,deadlineHistory,sortOrder:next.category===original.category && next.daily===original.daily?original.sortOrder:undefined,category:s.categories.includes(next.category)?next.category:""}:t)};
      });setEditing(null);setNotice({text:"已保存修改"});
    }}/></EditorDialog>;
    const recorded=doneKeys.has(key),done=settling.includes(key)||recorded;
    const urgent=task.disposition?"":deadlineLabel(task,today,now);
    const color=task.color || (task.category?categoryColor(task.category,state?.settings.categoryColors):undefined);
    const priority=task.priority ? priorityCode[priorityChoice(task)] : "";
    const compact=view==="today";
    const deadline=view==="week"||done?"":compact?urgent.replace("今天截止 ","今天 ").replace("已逾期 ","逾期 "):urgent;
    const minutes=remaining(task);
    const dependency=blocked(task,doneKeys)?state?.tasks.find(t=>t.id===task.dependsOn):undefined;
    const meta=done?"":task.daily?(occ<today?"待补 "+occ.slice(5):task.time):
      dependency?"先做 · "+dependency.title:task.disposition==="waiting"?task.waitingFor:
      [view==="week"&&task.date===occ?task.time:"",!compact?priority:"",minutes?duration(minutes):""].filter(Boolean).join(" · ");
    const canFocus=!task.daily&&!done;
    const canCheck=!task.daily||recorded||occ===nextHabit(task,today,doneKeys);
    return <div key={key} data-recorded={recorded} data-order-id={view==="all" && !done ? task.id : undefined} tabIndex={view==="all" && !done ? 0 : undefined} aria-keyshortcuts={view==="all"?"Alt+ArrowUp Alt+ArrowDown":undefined} style={color ? {"--td-mark":color} as CSSProperties : undefined} className={"td-row"+(task.color&&!compact?" td-explicit-color":"")+(color?" td-marked":"")+(done?" td-checked":"")}>
      <button type="button" className="td-tick" role="checkbox" aria-label={(recorded?"恢复「":"完成「")+task.title+"」"} aria-checked={done} disabled={!canCheck||settling.includes(key)||!!task.disposition||(task.daily&&occ>today)} onClick={()=>recorded?void restore(key):void complete(entry)}><svg viewBox="0 0 20 20" aria-hidden><path d="M4 10l4 4 8-9" pathLength="1"/></svg></button>
      <div className="td-task-body"><strong>{canFocus?<button className="td-open-task" title={focusReason(task,today,state)||"进入专注"} aria-label={"专注「"+task.title+"」"} onClick={()=>focus(task.id)}>{task.milestone?"◇ ":""}{task.title}</button>:task.title}</strong>
        <small>{!compact&&task.category&&view!=="all"&&<span className="td-category-label"><i style={{backgroundColor:categoryColor(task.category,state?.settings.categoryColors)}}/>{task.category}</span>}
        {deadline&&<span className="td-meta" data-urgent={!done&&task.date<=today}>{deadline}</span>}
        {meta&&<span className="td-meta">{meta}</span>}
        {task.planDate&&!compact&&view!=="week"&&<span className="td-plan-date">计划 {task.planDate.slice(5)}</span>}</small></div>
      {(!done||task.daily)&&<button className="td-link td-edit" aria-label={"编辑「"+task.title+"」"} title="编辑" onClick={()=>setEditing({key:editKey,original:task})}>···</button>}</div>;
  }
  function go(v:View){
    if(v==="today")selectReviewDay(today);
    else{if(v==="journal")setJournalDate("");setView(v);setEditing(null)}
    showMore(false);setOrdering(false);
    window.scrollTo(0,0);
  }
  const tools={state:state!,today,row:renderRow,go,run:async(change:Parameters<typeof mutate>[0],msg?:string)=>{
    try{await mutate(change);if(msg)setNotice({text:msg});return true}
    catch(e){setNotice({text:(e as Error).message});return false}
  }};
  function renderEvent(event:CalendarEvent,day:string){
    return <div key={"event:"+event.id} className="td-row td-event-row" style={{"--td-mark":event.color} as CSSProperties}>
      <div><strong>{event.title}</strong><small>{eventTime(event)} · {eventRepeatLabel(event)}</small></div>
      <button className="td-link" aria-label={"编辑日历事件「"+event.title+"」"} onClick={()=>setEventEditor({day,original:event})}>编辑</button></div>;
  }
  function renderEvents(events:CalendarEvent[],day:string,heading:string){
    if(!events.length)return null;
    return <section className="td-group"><h2>{heading}</h2>{events.map(event=>renderEvent(event,day))}</section>;
  }
  return <main className="td-app" style={{"--td-urgent":state?.settings.urgentColor || defaultUrgentColor} as CSSProperties}>
    <header className="td-top"><div><span className="td-brand">Context Reader</span><span className="td-separator">/</span><b>私人待办</b></div><Link href="/" prefetch={true}>← 返回首页</Link></header>
    {error && <p role="alert" className="td-error">{error} <button onClick={()=>snapshot?void refresh():location.reload()}>重新连接</button></p>}
    {!ready ? <p className="td-loading" role="status">{error?"暂时无法打开清单。":"正在打开你的清单…"}</p> : <div className="td-grid" data-view={view} data-collapsed={railClosed}>
      <aside className="td-rail">
        <button className="td-fold" aria-label={railClosed?"展开侧栏":"折叠侧栏"} aria-expanded={!railClosed} onClick={()=>{setRailClosed(!railClosed);try{localStorage.setItem("todo.nav.collapsed",String(!railClosed))}catch{}}}>{railClosed?"☰":"‹"}</button>
        <form id="quick-form" className="td-capture" onSubmit={e=>e.preventDefault()}>
          <label htmlFor="task-input">随手记</label><textarea ref={input} id="task-input" rows={1} maxLength={4000} placeholder="随手记…" disabled={!captureReady}/>
          <div className="td-capture-foot"><button type="submit" disabled={!captureReady} aria-label="整理待办">记下 ↵</button></div>
          <button className="td-quick-event" type="button" onClick={()=>{
            const original=input.current?.value || "";
            openEvent(original.trim(),undefined,()=>{if(input.current?.value===original)input.current.value=""});
          }}>记事件</button>
          <div id="record-status" role="status"/>{captureIssue && <p role="alert">{captureIssue}</p>}
        </form>
        <nav aria-label="清单范围" data-expanded={more}>{navOrder.map((value,i)=><div key={value} data-main={ordering||["today","week","inbox","all","calendar"].includes(value)} data-phone={["today","week","inbox"].includes(value)}><button aria-current={view===value || (view==="day" && value==="calendar")?"page":undefined} onClick={()=>go(value)}>
          {labels[value]}{!!counts[value]&&value!=="history"&&value!=="today" && <small>{counts[value]}</small>}</button>
          {ordering && <><button aria-label={"上移"+labels[value]} disabled={!i} onClick={()=>changeNav(i,-1)}>↑</button><button aria-label={"下移"+labels[value]} disabled={i===navOrder.length-1} onClick={()=>changeNav(i,1)}>↓</button></>}</div>)}
          <button className="td-show-more" aria-expanded={more} onClick={()=>{showMore(!more);setOrdering(false)}}>{more?"收起":"更多"}<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d={more?"M3 10l5-5 5 5":"M3 6l5 5 5-5"}/></svg></button>
        </nav>
        {more&&<button className="td-nav-order" aria-pressed={ordering} onClick={()=>setOrdering(!ordering)}>{ordering?"完成排序":"调整导航顺序"}</button>}
        {more&&<button className="td-settings" onClick={()=>setSettingsBase(state!.settings)}>待办设置</button>}
      </aside>
      <section className="td-agenda" ref={agenda}>
        {view==="today" ? <TodayHeading day={reviewing?reviewDate:today} today={today} select={selectReviewDay}/> :
          <div className="td-heading"><h1>{view==="day"?dateLabel(selected)+"的待办":labels[view]}</h1>{view==="day" && <ScopedAdd openEvent={openEvent} key={selected} date={selected} ready={captureReady}/>}</div>}
        {(reviewing || view==="journal") ? <>
          {view==="journal" && <div className="td-journal-tools"><label>日志日期 <input type="date" max={today} value={journalDate||today} onChange={e=>{if(e.target.value && e.target.validity.valid)setJournalDate(e.target.value)}}/></label><JournalExport state={state!} today={today}/></div>}
          <DailyJournal day={reviewing?reviewDate:journalDate||today} today={today} state={state!} complete={complete} restore={restore}/>
        </> : <>
        {view==="today" ? <TodayPlan light={state!.settings.sleepHint&&signals?.light} key={today} state={displayState!} today={today} now={now} row={renderRow} event={renderEvent} save={saveFocus} report={text=>setNotice({text})} history={renderHistory}/> :
        view==="week"?<WeekPlan state={displayState!} today={today} row={renderRow} event={renderEvent} move={reschedule}/> :
        view==="calendar"?null :
        view==="ideas"?<Ideas {...tools}/>:
        view==="projects"?<Projects {...tools}/>:
        view==="inbox"?<Inbox {...tools} items={inbox}/>:
        view==="stats"?<Review {...tools}/>:
        view==="habits"?<Habits {...tools} data={signals} complete={complete} restore={restore}/>:
        ["waiting","cancelled"].includes(view)?(()=>{
          const tasks=state!.tasks.filter(t=>t.disposition===view);
          return tasks.length?tasks.map(task=>renderRow({task,occ:task.date},view)):<p className="td-empty">{labels[view]}暂无事项。</p>;
        })():<>
        {view==="all" && <><FilterTools filter={filter} set={setFilter}/><label className="td-filter">分类<select value={categoryFilter} onChange={e=>{setCategoryFilter(e.target.value);setEditing(null)}}><option value="">所有分类</option>{state!.categories.map(c=><option key={c}>{c}</option>)}</select></label></>}
        {view==="upcoming" && <p className="td-caption">显示这段时间的日程和到期待办，全天待办按当天结束计算。</p>}
        {view==="day" && traditionalFestival(shownDay) && <p className="td-caption">{traditionalFestival(shownDay)}</p>}
        {renderEvents(shownEvents,shownDay,"当日日程")}
        {view==="upcoming" ? upcoming.length ? upcoming.map(({day,items})=>
          <section key={day} className="td-group"><h2>{day===today?"今天":"明天"}</h2>{items.map(item=>
            "entry" in item ? renderRow(item.entry,day) : renderEvent(item.event,day))}</section>)
          : <p className="td-empty">未来 24 小时没有日程或到期的待办。</p>
          : view==="history"?historyDates.size?[...historyDates].map(([day,records])=><section key={day} className="td-group"><h2>{day}</h2>{renderHistory(records)}</section>):<p className="td-empty">勾选完成的待办会按日期留在这里。</p>:
          groups.length?groups.map(group=><section key={group.category===undefined ? group.title : "category:"+group.category} className="td-group"><div className="td-group-head"><h2>{group.title}</h2>{group.category!==undefined && <ScopedAdd openEvent={openEvent} key={group.category} category={group.category} ready={captureReady}/>}{group.category!==undefined && group.rows.some(e=>e.task.sortOrder!==undefined) && <button className="td-link td-reset-order" onClick={()=>void saveOrder(group.category!,null)}>按截止时间排序</button>}</div>
            {group.category!==undefined ? <SortableTasks onMove={move=>void saveOrder(group.category!,move)}>{group.rows.map(entry=>renderRow(entry,group.title))}</SortableTasks> : group.rows.map(entry=>renderRow(entry,group.title))}</section>):
          shownEvents.length?null:<p className="td-empty">{view==="day"?"这一天没有待完成的事项。":"这个范围内没有待完成的事项。"}</p>}
        {view==="day" && <button className="td-link" onClick={()=>selectReviewDay(today)}>返回今天</button>}
        </>}</>}
      </section>
      {(view==="calendar" || view==="day") && <section className="td-calendar" aria-label="月历"><div className="td-calendar-head"><h2>{month.slice(0,4)} 年 {Number(month.slice(5))} 月</h2>
        <div><button className="td-event-add" aria-label="添加日历事件" onClick={()=>setEventEditor({original:null,day:view==="day"?selected:month===today.slice(0,7)?today:month+"-01"})}>＋ 事件</button><button aria-label="上个月" onClick={()=>{setMonth(nextMonth(month,-1));setHoverDay("")}}>‹</button><button onClick={()=>selectReviewDay(today)}>今</button><button aria-label="下个月" onClick={()=>{setMonth(nextMonth(month,1));setHoverDay("")}}>›</button></div></div>
        <div className="td-month">{[..."一二三四五六日"].map(d=><span className="td-week" key={d}>{d}</span>)}{cells.map(d=>{
          const rows=contents.get(d)||[];
          const festival=traditionalFestival(d);
          const highCount=rows.filter(item=>item.high).length;
          return <button key={d} className={"td-cell "+(d===today?"td-cell-today ":"")+(d===selected&&(view==="day" || reviewing)?"td-selected ":"")+(d.slice(0,7)!==month?"td-other ":"")} onClick={()=>jump(d)} onFocus={()=>setHoverDay(d)} onMouseEnter={()=>setHoverDay(d)} aria-label={dateLabel(d,today)+(festival?"，"+festival:"")+"，"+rows.length+"项安排"+(highCount?"，其中"+highCount+"项高优先级":"")}>
            <span className="td-cell-date"><b>{Number(d.slice(-2))}</b>{(festival || relativeDayLabel(d,today)) && <span className="td-date-labels">{festival && <small className="td-holiday">{festival}</small>}{relativeDayLabel(d,today) && <small className="td-relative-day">{relativeDayLabel(d,today)}</small>}</span>}</span>
            {rows.map(item=>{
              const mark=item.event?.color || item.task?.color || (item.task?.category ? categoryColor(item.task.category,state!.settings.categoryColors) : undefined);
              return <span key={item.key} style={mark ? {"--td-mark":mark} as CSSProperties : undefined} data-marked={mark ? true : undefined} className={"td-cell-item"+(item.high?" td-priority-high":"")} title={item.timeLabel+" · "+item.title}>
                <span className="td-item-title">{item.event?.frequency==="week" && "周内·"}{item.title}</span>
                {item.time && <time>{item.time}</time>}
              </span>
            })}</button>;
        })}</div>
        {monthHasHigh && <p className="td-legend"><span className="td-priority-high">高优先级</span></p>}
        {previewDay && <div className="td-day-preview"><b>{dateLabel(previewDay,today)}{traditionalFestival(previewDay) && " · "+traditionalFestival(previewDay)}</b>{(contents.get(previewDay)||[]).map(item=>
          <p key={item.key}>{item.high&&<span className="td-priority-high">高优先级</span>}{item.timeLabel}　{item.title}</p>)}{!contents.get(previewDay)?.length&&<p>这天暂时空着。</p>}</div>}
      </section>}
      {activeTask&&<FocusSession task={activeTask} state={state!} mutate={mutate} close={()=>focus("")} finish={()=>void complete({task:activeTask,occ:activeTask.date})}/>}
      {choice&&<EditorDialog title="完成了哪一项" close={()=>choose(undefined)}>{choice.entry.task.habit?.choices?.map((item,i)=><button key={i} className="td-select-row" onClick={()=>{choose(undefined);void complete(choice.entry,choice.day,item)}}>{item}</button>)}</EditorDialog>}
      <dialog id="capture-dialog" aria-label="确认待办"/>
      {eventEditor && <CalendarEventEditor initialTitle={eventEditor.title} day={eventEditor.day} original={eventEditor.original} close={()=>setEventEditor(null)} save={changeEvent} remove={()=>changeEvent(null)}/>}
      {settingsBase && <SettingsEditor settings={settingsBase} categories={state!.categories} close={()=>setSettingsBase(null)} onSave={async(next,added,removed,renamed)=>{
        await mutate(s=>{
          if([...new Set([...Object.keys(settingsBase),...Object.keys(s.settings)])].some(k=>JSON.stringify(s.settings[k as keyof Settings])!==JSON.stringify(settingsBase[k as keyof Settings])))throw Error("设置已在另一处更新，请重新打开设置确认。");
          return {...updateCategories(s,added,removed,renamed),settings:next};});
        const activeRename=renamed.find(item=>item.from===chosenCategory);
        if(activeRename)setCategoryFilter(activeRename.to);
        else if(removed.includes(chosenCategory))setCategoryFilter("");
        setNotice({text:"设置已保存"});
      }}/>}
    </div>}
    {notice && <div className="td-notice" role="status"><span>{notice.text}</span>{notice.undo&&<button onClick={()=>void restore(notice.undo!)}>撤销</button>}</div>}
  </main>;
}
