export type Idea = {id:string;title:string;created:string;notes?:string;images?:string[];source?:string};
export type Project = Idea & {start?:string;end?:string;status:"active"|"paused"|"archived";progressDay?:string};
export type Signal = "reviewGoal"|"study"|"journal"|"experiment"|"research";
export type HabitRule = {
  optional?:boolean; manual?:boolean;
  mode:"daily"|"weekdays"|"weekly"|"monthly"|"interval"|"condition";
  n?:number; weekdays?:number[]; triggered?:string[]; choices?:string[];
  paused?:string; leave?:{from:string;to:string}[];
  signal?:Signal; threshold?:number; muted?:string;
};
export type ChangeLog = {at:number;kind:string;from?:string;to?:string;minutes?:number};
export type TodoTask = {
  id: string;
  title: string;
  category: string;
  date: string;
  time: string;
  lead: number;
  daily: boolean;
  dailyUntil?: string;
  missed: "skip" | "carry";
  priority: "" | "high" | "normal" | "low";
  priorityLevel?: 2;
  color?: string;
  created: string;
  planDate?: string;
  estimateMinutes?: number;
  disposition?: "waiting" | "cancelled";
  deadlineHistory?: {from: string; to: string; fromTime: string; toTime: string; changed: number}[];
  sortOrder?: number;
  projectId?:string; milestone?:boolean; dependsOn?:string; waitingFor?:string;
  scene?:string; energy?:string; notes?:string;images?:string[];
  steps?:{title:string;done:boolean}[];
  actualMinutes?:number; remainingMinutes?:number;
  habit?:HabitRule; changes?:ChangeLog[]; organized?:boolean;
  skippedDates?: string[];
};

export type CalendarEvent = {
  id:string; title:string; frequency:"once"|"week"|"weekly"|"monthly"|"lunarYearly"; lunarMonth?:number; weekdays:number[]; monthDay:number;
  startDate:string; endDate:string; startTime:string; endTime:string; color:string;
};

export type TodoCompletion = {
  key: string;
  taskId: string;
  occ: string;
  daily: boolean;
  title: string;
  category: string;
  finished: number;
  collection?:{list:"ideas"|"wishes";item:Idea};
  activity?:boolean; auto?:Signal; choice?:string;
  creditedDay?: string;
  importedWithoutCompletionDate?: true;
  ruleAtCompletion?: Pick<TodoTask, "priority" | "priorityLevel" | "date" | "time">;
};

export type PrivateTodoState = {
  version: 1;
  wishes?:Idea[]; ideas?:Idea[]; projects?:Project[]; updatedAt?:number;
  categories: string[];
  tasks: TodoTask[];
  events?: CalendarEvent[];
  history: TodoCompletion[];
  eventChecks?: {eventId:string; day:string; title:string; finished:number}[];
  focusPlan?: {day: string; ids: string[]; locked: boolean};
  settings: {
    categoryColors?: Record<string, string>;
    calendarBudget?:boolean; sleepHint?:boolean;
    dailyMinutes?: number;
    learnDefaults: boolean;
    defaultMissed: "skip" | "carry";
    emailEnabled: boolean;
    emailAddress: string;
    remindMinutes: number;
    allDayTime: string;
    urgentColor?: string;
  };
};

export type PrivateTodoSnapshot = { revision: number; state: PrivateTodoState };

const object = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown, max: number, empty = false): value is string =>
  typeof value === "string" && value.length <= max && (empty || value.trim().length > 0);
const integer = (n: unknown, min: number, max: number): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= min && n <= max;
const time = (value: unknown) => typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const optionalColor = (value: unknown) => value === undefined || (typeof value === "string" && /^#[a-f0-9]{6}$/i.test(value));
const unique = (values: unknown[]) => new Set(values).size === values.length;
const missed = (value: unknown) => value === "skip" || value === "carry";
const date = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(value + "T00:00:00Z");
  return Number.isFinite(day.valueOf()) && day.toISOString().slice(0, 10) === value;
};

const optional = (v:unknown,max=4096) => v===undefined || text(v,max,true);
const signal = (v:unknown)=>v===undefined || (typeof v==="string" && ["reviewGoal","study","journal","research","experiment"].includes(v));
const stamp = (v:unknown)=>integer(v,0,8640000000000000);
function habit(v:unknown){
  if(!object(v)||typeof v.mode!=="string"||!["daily","weekdays","weekly","monthly","interval","condition"].includes(v.mode))return false;
  return [v.optional,v.manual].every(x=>x===undefined||typeof x==="boolean") && (v.n===undefined||integer(v.n,1,v.mode==="weekly"?7:v.mode==="monthly"?31:3650))
    && (v.threshold===undefined || integer(v.threshold,1,100000))
    && (v.weekdays===undefined||Array.isArray(v.weekdays)&&v.weekdays.every(d=>integer(d,0,6)))
    && (v.mode!=="weekdays"||Array.isArray(v.weekdays)&&v.weekdays.length>0)
    && (v.choices===undefined||Array.isArray(v.choices)&&v.choices.every(c=>text(c,4096)))
    && (v.triggered===undefined||Array.isArray(v.triggered)&&v.triggered.every(date))
    && (v.leave===undefined||Array.isArray(v.leave)&&v.leave.every(r=>object(r)&&date(r.from)&&date(r.to)&&r.from<=r.to))
    && signal(v.signal)&&(v.paused===undefined||date(v.paused))&&(v.muted===undefined||date(v.muted));
}
function validImages(v:unknown){
  return v===undefined || Array.isArray(v)&&v.length<=30&&v.every(id=>typeof id==="string"&&/^[0-9a-f]{64}$/.test(id))&&new Set(v).size===v.length;
}
function collection(v:unknown,project=false){
  return v===undefined || Array.isArray(v) && v.every(i=>object(i)&&text(i.id,160)&&text(i.title,4096)&&date(i.created)
    && validImages(i.images)&&optional(i.notes,32000)&&optional(i.source)
    && (!project || ((i.status==="active"||i.status==="paused"||i.status==="archived")
      && (i.start===undefined||date(i.start))&&(i.end===undefined||date(i.end))
      && (!i.start||!i.end||i.start<=i.end)&&(i.progressDay===undefined||date(i.progressDay)))))&&unique(v.map(i=>i.id));
}

function task(value: unknown): value is TodoTask {
  if (!object(value)) return false;
  return text(value.id, 160) && !value.id.includes("@") && text(value.title, 4096) && text(value.category, 64, true)
    && (value.date === "" || date(value.date)) && (value.time === "" || (time(value.time) && date(value.date)))
    && integer(value.lead, 0, 3650) && typeof value.daily === "boolean" && missed(value.missed)
    && ["", "high", "normal", "low"].includes(String(value.priority)) && typeof value.priority === "string"
    && [value.projectId,value.dependsOn,value.energy,value.scene].every(v=>optional(v,160))
    && validImages(value.images)&&optional(value.notes,32000)&&optional(value.waitingFor)
    && [value.milestone,value.organized].every(v=>v===undefined||typeof v==="boolean")
    && [value.actualMinutes,value.remainingMinutes].every(v=>v===undefined||integer(v,0,5256000))
    && (value.steps===undefined||Array.isArray(value.steps)&&value.steps.every(i=>object(i)&&text(i.title,4096)&&typeof i.done==="boolean"))
    && (value.habit===undefined||habit(value.habit))
    && (value.changes===undefined||Array.isArray(value.changes)&&value.changes.every(i=>object(i)&&stamp(i.at)&&text(i.kind,64)&&optional(i.from)&&optional(i.to)&&(i.minutes===undefined||integer(i.minutes,-5256000,5256000))))
    && (value.priorityLevel === undefined || value.priorityLevel === 2)
    && (value.dailyUntil===undefined || (value.daily && date(value.date) && date(value.dailyUntil)
      && value.date<=value.dailyUntil && value.missed==="skip" && !value.habit && !value.planDate))
    && (value.planDate === undefined || date(value.planDate))
    && (value.estimateMinutes === undefined || integer(value.estimateMinutes,1,525600))
    && (value.disposition === undefined || ["waiting","cancelled"].includes(String(value.disposition)))
    && (value.deadlineHistory === undefined || (Array.isArray(value.deadlineHistory) && value.deadlineHistory.every(h =>
      object(h) && (h.from === "" || date(h.from)) && (h.to === "" || date(h.to)) &&
      (h.fromTime === "" || time(h.fromTime)) && (h.toTime === "" || time(h.toTime)) && integer(h.changed,0,8640000000000000))))
    && (value.sortOrder === undefined || integer(value.sortOrder,0,Number.MAX_SAFE_INTEGER)) && optionalColor(value.color) && date(value.created) && (value.skippedDates === undefined || (Array.isArray(value.skippedDates)
      && value.skippedDates.every(date) && unique(value.skippedDates)));
}

export function isCalendarEvent(value:unknown): value is CalendarEvent {
  if (!object(value) || !text(value.id,160) || !text(value.title,300) || !date(value.startDate)
    || !(value.endDate === "" || (date(value.endDate) && value.endDate >= value.startDate))
    || !(value.startTime === "" || time(value.startTime))
    || !(value.endTime === "" || (time(value.endTime) && typeof value.endTime === "string" && typeof value.startTime === "string" && value.startTime && value.endTime > value.startTime))
    || typeof value.color !== "string" || !optionalColor(value.color)) return false;
  if ((value.frequency==="once" || value.frequency==="week") && value.endDate!=="")return false;
  if (value.frequency==="week" && (value.startTime!=="" || value.endTime!=="" || new Date(value.startDate+"T12:00:00Z").getUTCDay()!==1))return false;
  if (value.frequency==="lunarYearly" && (!integer(value.lunarMonth,1,12) || !integer(value.monthDay,1,30)))return false;
  return ["once","week","weekly","monthly","lunarYearly"].includes(String(value.frequency)) && integer(value.monthDay,1,31)
    && Array.isArray(value.weekdays) && value.weekdays.every(n=>integer(n,0,6)) && unique(value.weekdays)
    && (value.frequency !== "weekly" || value.weekdays.length > 0);
}

function completion(value: unknown): value is TodoCompletion {
  if (!object(value) || !text(value.taskId, 160) || !date(value.occ)) return false;
  const origin=value.collection;
  if(origin!==undefined && (!object(origin) || (origin.list!=="ideas"&&origin.list!=="wishes")
    || !collection([origin.item]) || !object(origin.item) || origin.item.title!==value.title || value.daily || value.activity))return false;
  const rule = value.ruleAtCompletion;
  if (rule !== undefined && (!object(rule) || !["", "low", "normal", "high"].includes(String(rule.priority)) ||
    (rule.priorityLevel !== undefined && rule.priorityLevel !== 2) || !(rule.date === "" || date(rule.date)) || !(rule.time === "" || time(rule.time)))) return false;
  return (value.activity===undefined||value.activity===true&&!value.daily)&&signal(value.auto)&&optional(value.choice)&&typeof value.daily === "boolean"
    && value.key === value.taskId + "@" + (value.daily ? value.occ : "once")
    && text(value.title, 4096) && text(value.category, 64, true)
    && (value.creditedDay===undefined || date(value.creditedDay))
    && (value.importedWithoutCompletionDate === undefined || value.importedWithoutCompletionDate === true)
    && integer(value.finished, 0, 8640000000000000);
}

export function isPrivateTodoState(value: unknown): value is PrivateTodoState {
  if (!object(value) || value.version !== 1 || !Array.isArray(value.categories)
    || !value.categories.every(c => text(c, 64)) || !unique(value.categories)
    || !Array.isArray(value.tasks) || !value.tasks.every(task) || !unique(value.tasks.map(t => t.id))
    || (value.events !== undefined && (!Array.isArray(value.events) || !value.events.every(isCalendarEvent) || !unique(value.events.map(event=>event.id))))
    || !Array.isArray(value.history) || !value.history.every(completion) || !unique(value.history.map(h => h.key))) return false;
  if (!collection(value.wishes)||!collection(value.ideas)||!collection(value.projects,true)||(value.updatedAt!==undefined&&!stamp(value.updatedAt)))return false;
  const tasks=new Map(value.tasks.map(t=>[t.id,t]));
  const checked=new Set<string>();
  for(const task of value.tasks){
    const path=new Set<string>();
    let node:TodoTask|undefined=task;
    while(node?.dependsOn&&!checked.has(node.id)){
      if(path.has(node.id))return false;
      path.add(node.id);node=tasks.get(node.dependsOn);
      if(!node||node.daily)return false;
    }
    path.forEach(id=>checked.add(id));
  }
  const plan=value.focusPlan;
  if (plan !== undefined && (!object(plan) || !date(plan.day) || typeof plan.locked !== "boolean" ||
    !Array.isArray(plan.ids) || !plan.ids.every(id=>text(id,160)) || !unique(plan.ids))) return false;
  const checks=value.eventChecks;
  if(checks!==undefined && (!Array.isArray(checks) || !checks.every(c=>object(c) && text(c.eventId,160) &&
    date(c.day) && text(c.title,300) && integer(c.finished,0,8640000000000000)) ||
    !unique(checks.map(c=>JSON.stringify([c.eventId,c.day])))))return false;
  const s = value.settings;
  if (!object(s) || typeof s.learnDefaults !== "boolean" || !missed(s.defaultMissed) || typeof s.emailEnabled !== "boolean"
    || !text(s.emailAddress, 254, true) || !integer(s.remindMinutes, 0, 525600) || !optionalColor(s.urgentColor) || !time(s.allDayTime)) return false;
  if([s.calendarBudget,s.sleepHint].some(v=>v!==undefined&&typeof v!=="boolean"))return false;
  if (s.dailyMinutes !== undefined && !integer(s.dailyMinutes,1,1440)) return false;
  if (s.categoryColors !== undefined && (!object(s.categoryColors) || !Object.entries(s.categoryColors).every(([name,color])=>text(name,64) && optionalColor(color)))) return false;
  if (!s.emailAddress) return !s.emailEnabled;
  // A single mailbox only. SMTP may otherwise interpret commas or angle brackets as a list.
  return /^[^\s@,;<>:"()\\\[\]]+@(?:[a-z\d-]+\.)+[a-z\d-]+$/i.test(s.emailAddress)
    && !/[\x00-\x1F\x7F]/.test(s.emailAddress);
}
