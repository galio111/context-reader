import type {CalendarEvent,PrivateTodoSnapshot,PrivateTodoState,TodoCompletion,TodoTask} from "@/lib/privateTodoState";
export type Task=TodoTask;
export type Completed=TodoCompletion;
export type TodoData=PrivateTodoState;
export type Settings=TodoData["settings"];
export type Snapshot=PrivateTodoSnapshot;
export interface Entry {task: Task; occ: string}
export type View = "ideas"|"wishes"|"habits"|"tomorrow"|"today" | "upcoming" | "all" | "day" | "history" | "journal" | "calendar" | "waiting" | "cancelled";
import {lunarMonths,lunarDays,nextLunarOccurrence} from "./lunar-calendar";
const dayMs = 86400000;
export const isoDay = (now = Date.now()) => new Date(now + 8 * 3600000).toISOString().slice(0, 10);
export const plusDays = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * dayMs).toISOString().slice(0, 10);
export function relativeDayLabel(day:string,today:string) {
  const distance=(Date.parse(day+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))/dayMs;
  return ({1:"明天",2:"后天",3:"大后天"} as Record<number,string>)[distance] || "";
}
export function dateLabel(day:string,today=isoDay()) {
  const absolute=Number(day.slice(5,7))+"月"+Number(day.slice(-2))+"日",relative=relativeDayLabel(day,today);
  return relative ? relative+"（"+absolute+"）" : absolute;
}
export const occurrenceKey = (t: Task, day: string) => t.id + "@" + (t.daily ? day : "once");
export const dueTime = (d: string, t: string) => Date.parse(d + "T" + (t || "23:59") + (t ? ":00" : ":59.999") + "+08:00");
export const defaultUrgentColor = "#ca4e32";
export function urgencyLabel(task: Task, today: string, now: number) {
  if (!task.daily && task.date) {
    const due = dueTime(task.date,task.time);
    if (due < now) return "已过截止";
    if (task.date === today) return "今天到期";
    if (due <= now + dayMs) return "24 小时内到期";

  }
  return task.priority === "high" ? "高优先级" : "";
}
export const priorityLabels = {"": "未指定", low: "低", normal: "普通", important: "重要", high: "高"};
// P2 uses the legacy high flag so older writers, journals and rollback builds can still save the snapshot.
export function priorityChoice(task:Pick<Task,"priority"|"priorityLevel">) {
  return task.priority==="high" && task.priorityLevel===2 ? "important" : task.priority;
}
export function priorityFields(choice:keyof typeof priorityLabels):Pick<Task,"priority"|"priorityLevel"> {
  return choice==="important" ? {priority:"high",priorityLevel:2} : {priority:choice,priorityLevel:undefined};
}
export const dailyStart = (t: Task) => t.date || t.created;

export type CategoryRename = {from:string; to:string};
export function updateCategories(state: TodoData, added: string[], removed: string[], renamed:CategoryRename[]=[]): TodoData {
  const deleted = new Set(removed);
  const rename = new Map(renamed.map(({from,to}) => [from,to]));
  if (renamed.some(({from})=>!state.categories.includes(from))) throw Error("分类已在另一处修改，请重新打开设置。");
  const existing = state.categories.filter(name => !deleted.has(name)).map(name=>rename.get(name) ?? name);
  if (new Set(existing).size !== existing.length) throw Error("已存在同名分类，请换一个名字。");
  const categories = [...new Set([...existing,...added])];
  const fallback = categories.includes("未分类") ? "未分类" : "";
  const tasks = deleted.size || rename.size ? state.tasks.map(task => {
    const category = deleted.has(task.category) ? fallback : rename.get(task.category);
    return category === undefined ? task : {...task,category,...(deleted.has(task.category) && task.sortOrder!==undefined?{sortOrder:undefined}:{})};
  }) : state.tasks;
  const history = rename.size ? state.history.map(h=>rename.has(h.category) ? {...h,category:rename.get(h.category)!} : h) : state.history;
  return {...state, categories, tasks, history};
}

export function calendarDays(month: string) {
  const first = month.slice(0, 7) + "-01";
  const weekday = (new Date(first + "T12:00:00Z").getUTCDay() + 6) % 7;
  const start = plusDays(first, -weekday);
  const end = new Date(Date.parse(first + "T12:00:00Z"));
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return Array.from({length: Math.ceil((end.getUTCDate() + weekday) / 7) * 7}, (_, i) => plusDays(start, i));
}
export function nextMonth(month: string, step: number) {
  const start = new Date(month.slice(0, 7) + "-01T12:00:00Z");
  start.setUTCMonth(start.getUTCMonth() + step);
  return start.toISOString().slice(0, 7);
}
export function shortDailyOn(t:Task,day:string) {
  return !!t.dailyUntil && t.date<=day && day<=t.dailyUntil;
}
export function nextShortDaily(t:Task,today:string,done:ReadonlySet<string>){
  if(!t.dailyUntil)return;
  let d=t.date>today?t.date:today;
  while(d<=t.dailyUntil && done.has(occurrenceKey(t,d)))d=plusDays(d,1);
  return d<=t.dailyUntil?d:undefined;
}
export function dayEntries(tasks: Task[], day: string): Entry[] {
  return tasks.filter(t => !t.disposition && (t.daily ? shortDailyOn(t,day) : (t.date === day || t.planDate === day))).map(task => ({task, occ: day}));
}
export function weekStart(day:string) {
  return plusDays(day,-((new Date(day+"T12:00:00Z").getUTCDay()+6)%7));
}
export function eventRepeatLabel(event:CalendarEvent) {
  if(event.frequency==="once")return "单次事件";
  if(event.frequency==="week")return dateLabel(event.startDate)+"至"+dateLabel(plusDays(event.startDate,6));
  if(event.frequency==="lunarYearly")return "每年农历"+lunarMonths[event.lunarMonth!-1]+lunarDays[event.monthDay-1];
  if(event.frequency==="monthly")return "每月 "+event.monthDay+" 日";
  return "每周"+[1,2,3,4,5,6,0].filter(n=>event.weekdays.includes(n)).map(n=>"日一二三四五六"[n]).join("、");
}
function occursOn(event:CalendarEvent, day:string, weekday:number) {
  if(event.frequency==="once")return day===event.startDate;
  if(event.frequency==="week")return day>=event.startDate && day<=plusDays(event.startDate,6);
  if(event.frequency==="lunarYearly")return day>=event.startDate && (!event.endDate || day<=event.endDate) && nextLunarOccurrence(day,day,event.lunarMonth!,event.monthDay)===day;
  return event.startDate<=day && (!event.endDate || day<=event.endDate) &&
    (event.frequency==="weekly" ? event.weekdays.includes(weekday) : event.monthDay===Number(day.slice(-2)));
}
export function firstEventDate(event:CalendarEvent) {
  if(event.frequency==="lunarYearly")return nextLunarOccurrence(event.startDate,event.endDate,event.lunarMonth!,event.monthDay);
  // Adjacent occurrences of a monthly date are at most 61 days apart.
  for(let offset=0;offset<=62;offset++){
    const day=plusDays(event.startDate,offset);
    if(event.endDate && day>event.endDate)break;
    if(occursOn(event,day,new Date(day+"T12:00:00Z").getUTCDay()))return day;
  }
  return "";
}
export function eventsOnDay(events: CalendarEvent[], day: string) {
  const weekday = new Date(day+"T12:00:00Z").getUTCDay();
  return events.filter(event=>occursOn(event,day,weekday))
    .sort((a,b)=>a.startTime.localeCompare(b.startTime) || a.title.localeCompare(b.title,"zh-CN"));
}
type UpcomingItem = {at:number; entry:Entry} | {at:number; event:CalendarEvent};

export function upcomingAgenda(events:CalendarEvent[],taskGroups:{rows:Entry[]}[],now:number) {
  const today=isoDay(now), tomorrow=plusDays(today,1), limit=now+dayMs;
  const entries=taskGroups.flatMap(group=>group.rows);
  return [today,tomorrow].map(day=>{
    const items:UpcomingItem[]=entries.filter(entry=>entry.occ===day)
      .map(entry=>({at:dueTime(day,entry.task.time),entry}));
    for(const event of eventsOnDay(events,day)) {
      // A week with no fixed date is one continuous event.
      if(event.frequency==="week" && day===tomorrow && event.startDate<day)continue;
      const start=dueTime(day,event.startTime || "00:00");
      if(start>limit)continue;
      if(event.endTime && dueTime(day,event.endTime)<=now)continue;
      if(event.startTime && !event.endTime && start<now)continue;
      items.push({at:start,event});
    }
    items.sort((a,b)=>a.at-b.at);
    return {day,items};
  }).filter(group=>group.items.length);
}

export function eventTime(event:CalendarEvent) {
  if(event.frequency==="week")return "周内日期待定";
  return event.startTime ? [event.startTime,event.endTime].filter(Boolean).join("–") : "全天";
}
type CalendarItem = {key:string;title:string;time:string;timeLabel:string;high:boolean;task?:Task;event?:CalendarEvent};
export function calendarEvents(events:CalendarEvent[],day:string,now:number) {
  if(day<isoDay(now))return [];
  return eventsOnDay(events,day).filter(e=>e.endTime ? dueTime(day,e.endTime)>now :
    !e.startTime || dueTime(day,e.startTime)+60000>now);
}
export function calendarItems(tasks:Task[],events:CalendarEvent[],day:string,completed:ReadonlySet<string>,now:number):CalendarItem[] {
  const items:CalendarItem[]=dayEntries(tasks,day).filter(e=>!completed.has(occurrenceKey(e.task,day))).map(({task})=>({
    key:"task:"+task.id,title:task.title,time:task.dailyUntil||task.date===day?task.time:"",timeLabel:task.dailyUntil?task.time||"每天":task.date===day?task.time || "全天":"计划",high:task.priority==="high",task
  }));
  for(const event of calendarEvents(events,day,now))items.push({key:"event:"+event.id,title:event.title,time:event.startTime,timeLabel:eventTime(event),high:false,event});
  return items.sort((a,b)=>Number(b.high)-Number(a.high) || a.time.localeCompare(b.time));
}
function byDeadline(a: Entry, b: Entry) {
  return (a.occ || "9999").localeCompare(b.occ || "9999") || (a.task.time || "24:00").localeCompare(b.task.time || "24:00") || a.task.title.localeCompare(b.task.title, "zh-CN");
}
function categoryOrder(a:Entry,b:Entry) {
  return (a.task.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.task.sortOrder ?? Number.MAX_SAFE_INTEGER)
    || Number(!a.occ)-Number(!b.occ) || byDeadline(a,b);
}
export type TaskMove = {source:string; target:string; after:boolean};
export function reorderCategory(state:TodoData,category:string,move:TaskMove|null):TodoData {
  if(!move)return {...state,tasks:state.tasks.map(t=>t.category===category && t.sortOrder!==undefined ? {...t,sortOrder:undefined} : t)};
  const entries=state.tasks.filter(t=>(!t.daily||t.dailyUntil) && t.category===category).map(task=>({task,occ:task.date})).sort(categoryOrder);
  const ids=entries.map(e=>e.task.id);
  if(!ids.includes(move.source) || !ids.includes(move.target) ||
    state.history.some(h=>h.key===move.source+"@once" || h.key===move.target+"@once"))throw Error("清单已变动，请按当前顺序重试。");
  if(move.source===move.target)return state;
  const next=ids.filter(id=>id!==move.source);
  next.splice(next.indexOf(move.target)+Number(move.after),0,move.source);
  if(next.every((id,i)=>id===ids[i]))return state;
  const order=new Map(next.map((id,i)=>[id,i]));
  return {...state,tasks:state.tasks.map(t=>order.has(t.id)?{...t,sortOrder:order.get(t.id)}:t)};
}
export const monday=weekStart;
export const liveTask=(state:TodoData,t:Task)=>!t.projectId || !state.projects?.some(p=>p.id===t.projectId && p.status!=="active");
export function habitDue(t:Task,day:string,done:Set<string>){
  const r=t.habit, start=dailyStart(t);
  if(t.dailyUntil)return shortDailyOn(t,day);
  if(day<start||t.skippedDates?.includes(day)||(r?.paused&&day>=r.paused)||r?.leave?.some(l=>day>=l.from&&day<=l.to))return false;
  switch(r?.mode){
    case "weekdays":return !!r.weekdays?.includes(new Date(day).getUTCDay());
    case "condition":return !!r.triggered?.includes(day);
    case "interval":return (Date.parse(day)-Date.parse(start))/dayMs%(r.n||1)===0;
    case "weekly":case "monthly":{
      let count=0;
      for(let d=r.mode==="weekly"?monday(day):day.slice(0,8)+"01";d<day;d=plusDays(d,1)){
        if(done.has(occurrenceKey(t,d)))count++;
      }
      return count<(r.n||1);
    }
    default:return true;
  }
}
export function nextHabit(t:Task,today:string,done:Set<string>){
  if(t.habit?.paused && t.habit.paused<=today)return;
  const start=dailyStart(t);
  if(start>today)return;
  const quota=t.habit?.mode==="weekly"||t.habit?.mode==="monthly";
  if(t.missed!=="carry")return habitDue(t,today,done)&&!done.has(occurrenceKey(t,today))?today:undefined;
  if(t.habit?.mode==="condition")return t.habit.triggered?.filter(d=>d<=today&&habitDue(t,d,done)&&!done.has(occurrenceKey(t,d))).sort()[0];
  for(let d=start;d<=today;d=plusDays(d,1)){
    if(!habitDue(t,d,done)||done.has(occurrenceKey(t,d)))continue;
    if(quota){
      const until=t.habit?.mode==="weekly"?plusDays(monday(d),6):new Date(Date.UTC(+d.slice(0,4),+d.slice(5,7),0)).toISOString().slice(0,10);
      let count=0;
      for(let v=t.habit?.mode==="weekly"?monday(d):d.slice(0,8)+"01";v<=until&&v<=today;v=plusDays(v,1))if(done.has(occurrenceKey(t,v)))count++;
      if(count>=(t.habit?.n||1)){d=until;continue}
      if(until>=today)return !done.has(occurrenceKey(t,today))&&habitDue(t,today,done)?today:undefined;
    }
    return d;
  }
}
const rank = {high: 0, important: 1, normal: 2, "": 2, low: 3};
export function taskGroups(state: TodoData, view: View | "undated", today: string, selected: string, now: number) {
  if(state.projects?.length) state={...state,tasks:state.tasks.filter(t=>liveTask(state,t))};
  const completed = new Set(state.history.map(h => h.key));
  const pending = (e: Entry) => !completed.has(occurrenceKey(e.task, e.occ));
  const groups: {title: string; category?: string; rows: Entry[]}[] = [];
  function add(title: string, entries: Entry[], prioritySort = false) {
    const rows = entries.filter(pending).sort((a, b) => (prioritySort ? rank[priorityChoice(a.task)] - rank[priorityChoice(b.task)] : 0) || byDeadline(a, b));
    if (rows.length) groups.push({title, rows});
  }
  if (view === "all" || view === "undated") {
    const byCategory = new Map<string, Entry[]>(state.categories.map(category => [category, []]));
    for (const task of state.tasks) {
      const occ=task.daily?nextShortDaily(task,today,completed):task.date;
      if (task.disposition || occ===undefined || (view === "undated" && task.date))continue;
      const entry = {task,occ};
      if(!pending(entry))continue;
      if (!byCategory.has(task.category)) byCategory.set(task.category, []);
      byCategory.get(task.category)!.push(entry);
    }
    for (const [category, entries] of byCategory) {
      if (view === "undated" && !entries.length) continue;
      groups.push({title: category || "未分类", category, rows: entries.sort(categoryOrder)});
    }
    return groups;
  }
  if (view === "day") {
    const entries = dayEntries(state.tasks, selected);
    add("全天", entries.filter(e => !e.task.time || (!e.task.dailyUntil && e.task.date!==selected))); add("具体时间", entries.filter(e => !!e.task.time && (!!e.task.dailyUntil || e.task.date===selected)));
    return groups;
  }
  if (view === "upcoming") {
    for (const date of [today, plusDays(today, 1)]) {
      add(date === today ? "今天" : "明天", dayEntries(state.tasks, date).filter(e => {
        const due = dueTime(date, e.task.time);
        return (e.task.dailyUntil || e.task.date===date) && due >= now && due <= now + dayMs;
      }));
    }
    return groups;
  }
  const overdue: Entry[] = [], attention: Entry[] = [], daily: Entry[] = [];
  for (const task of state.tasks) {
    if (task.disposition) continue;
    if (task.daily) {
      const occ=nextHabit(task,today,completed);
      if(occ)(task.dailyUntil?attention:daily).push({task,occ});
      continue;
    }
    const row = {task, occ: task.date};
    if (task.date && dueTime(task.date, task.time) < now) overdue.push(row);
    else if (task.date===today || (task.planDate && task.planDate<=today))
      attention.push({...row,occ:task.planDate || task.date});
  }
  add("已过截止", overdue, true); add("该动手了", attention, true); add("每日任务", daily, true);
  add("明日待办",dayEntries(state.tasks,plusDays(today,1)),true);

  return groups;
}
export function dayReview(state:TodoData,day:string) {
  const dayStart=dueTime(day,"00:00");
  const history=state.history.filter(h=>h.importedWithoutCompletionDate || (h.creditedDay || isoDay(h.finished))<=day);
  const tasks=state.tasks.filter(task=>task.created<=day);
  const groups=taskGroups({...state,tasks,history},"today",day,day,dayStart)
    .filter(group=>group.title!=="明日待办");
  const completed=history.filter(h=>!h.importedWithoutCompletionDate && (h.creditedDay || isoDay(h.finished))===day)
    .sort((a,b)=>b.finished-a.finished);
  return {groups,completed,events:eventsOnDay(state.events||[],day)};
}

export function timing({task: t, occ}: Entry, today: string) {
  if (t.daily) return (occ < today ? dateLabel(occ) + " 待补" : "每天") + (t.time ? " " + t.time : "") + (t.missed === "carry" ? " · 漏做保留" : "");
  if (!t.date) return "未定日期";
  return (t.date === today ? "今天" : dateLabel(t.date,today)) + (t.time ? " " + t.time : " 全天") + "截止";
}
export function learnedCategory(text: string, state: TodoData) {
  if (!state.settings.learnDefaults) return null;
  const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}]/gu, "");
  const input = clean(text);
  const score = new Map<string,number>();
  for (const t of state.tasks) {
    if (!t.category || !state.categories.includes(t.category)) continue;
    const title = clean(t.title);
    if (title.length < 2) continue;
    let matches = 0;
    for (let i = 0; i < title.length - 1; i++) if (input.includes(title.slice(i, i + 2))) matches++;
    if (matches >= Math.min(3, title.length - 1) && matches / (title.length - 1) >= .55)
      score.set(t.category, (score.get(t.category) || 0) + matches);
  }
  const sorted = [...score].sort((a, b) => b[1] - a[1]);
  return sorted.length && sorted[0][1] !== sorted[1]?.[1] ? {category: sorted[0][0], reason: "参考你之前保存的相似待办"} : null;
}
