import {dailyStart,eventsOnDay,habitDue,isoDay,liveTask,monday,occurrenceKey,plusDays,type Task,type TodoData} from "./planner-model";
import type {Idea,ChangeLog,Project,Signal,TodoCompletion} from "@/lib/privateTodoState";

export const remaining=(t:Task)=>t.remainingMinutes??(t.estimateMinutes?Math.max(0,t.estimateMinutes-(t.actualMinutes||0)):undefined);

export const blocked=(t:Task,done:Set<string>)=>!!t.dependsOn&&!done.has(t.dependsOn+"@once");
export const days=(first:string,n:number)=>Array.from({length:n},(_,i)=>plusDays(first,i));
export function capacity(state:TodoData,day:string){
  const budget=state.settings.dailyMinutes??240;
  if(!state.settings.calendarBudget)return budget;
  const busy=new Set<number>();
  const minute=(time:string)=>+time.slice(0,2)*60+ +time.slice(3);
  for(const e of eventsOnDay(state.events||[],day)){
    if(e.startTime&&e.endTime)for(let m=minute(e.startTime);m<minute(e.endTime);m++)busy.add(m);
  }
  return Math.max(0,budget-busy.size);
}
export function track(before:TodoData,next:TodoData,at=Date.now()):TodoData{
  if(before===next)return next;
  const prior=new Map(before.tasks.map(t=>[t.id,t]));
  const prevDone=new Set(before.history.map(h=>h.key)),done=new Set(next.history.map(h=>h.key));
  const progressed=new Set<string>();
  const tasks=next.tasks.map(t=>{
    const old=prior.get(t.id),log:ChangeLog[]=[];
    const key=t.id+"@once";
    if(!old)log.push({kind:"创建",at});
    else if(old!==t){
      for(const [field,kind] of [["planDate","计划"],["date","截止"],["disposition","状态"],["title","标题"],["category","分类"],["projectId","项目"],["dependsOn","依赖"]] as const){
        if(old[field]!==t[field])log.push({kind,from:old[field]||"",to:t[field]||"",at});
      }
      const minutes=(t.actualMinutes||0)-(old.actualMinutes||0);
      if(minutes)log.push({kind:"投入",minutes,at});
      if(t.projectId&&(minutes>0||(t.steps||[]).filter(x=>x.done).length>(old.steps||[]).filter(x=>x.done).length))progressed.add(t.projectId);
      if(!log.length&&JSON.stringify(old)!==JSON.stringify(t))log.push({kind:"编辑",at});
    }
    if(prevDone.has(key)!==done.has(key)){
      log.push({kind:done.has(key)?"完成":"恢复",at});
      if(t.projectId&&done.has(key))progressed.add(t.projectId);
    }
    return log.length?{...t,changes:[...(t.changes||[]),...log]}:t;
  });
  return {...next,updatedAt:at,tasks,projects:next.projects?.map(p=>progressed.has(p.id)?{...p,progressDay:isoDay(at)}:p)};
}
export function projectProgress(p:Project,s:TodoData,day:string,done:Set<string>){
  const tasks=s.tasks.filter(t=>t.projectId===p.id&&!t.daily&&t.disposition!=="cancelled");
  const completed=tasks.filter(t=>done.has(t.id+"@once")).length;
  const next=tasks.filter(t=>!t.disposition&&!done.has(t.id+"@once")&&!blocked(t,done))
    .sort((a,b)=>(a.planDate||a.date||"9999").localeCompare(b.planDate||b.date||"9999"))[0];
  const last=p.progressDay||p.created;
  return {...p,total:tasks.length,completed,next:next?.title,stale:p.status==="active"&&completed<tasks.length&&last<=plusDays(day,-14),last};
}
export function habitStats(t:Task,day:string,done:Set<string>){
  const hit=(d:string)=>done.has(occurrenceKey(t,d));
  const cells=days(plusDays(day,-29),30).map(d=>({day:d,hit:hit(d),due:habitDue(t,d,done)}));
  function rate(n:number){
    const periods=new Map<string,number>();
    let count=0;
    for(const c of cells.slice(-n)){
      if(c.hit)count++;
      if(!c.hit&&!c.due)continue;
      const key=t.habit?.mode==="weekly"?monday(c.day):t.habit?.mode==="monthly"?c.day.slice(0,7):c.day;
      periods.set(key,Math.min(t.habit?.n||1,(periods.get(key)||0)+1));
    }
    const expected=[...periods.values()].reduce((a,b)=>a+b,0);
    return expected?Math.min(100,Math.round(count*100/expected)):null;
  }
  let streak=0;
  for(let d=hit(day)?day:plusDays(day,-1);d>=dailyStart(t)&&hit(d);d=plusDays(d,-1))streak++;
  return {cells,streak,week:rate(7),month:rate(30)};
}
export type Signals=Partial<Record<Signal,number|null>> & {day:string;light?:boolean|null;entries?:number};
export function habitSource(t:Task):Signal|undefined {
  if(!t.daily||t.dailyUntil||t.habit?.manual||t.habit?.choices?.length)return;
  if(t.habit?.signal)return t.habit.signal;
  const title=t.title.trim();
  if(/^(?:单词|背单词|复习单词|单词复习)$/.test(title))return "reviewGoal";
  if(/^(?:写|记)?日记$/.test(title))return "journal";
  if(/^(?:写|记)?实验日志$/.test(title))return "experiment";
}
export function applySignals(s:TodoData,signals:Signals,now:number){
  const day=isoDay(now);
  if(day!==signals.day)return s;
  const done=new Set(s.history.map(h=>h.key)),added:TodoCompletion[]=[];
  for(const t of s.tasks){
    const r=t.habit,source=habitSource(t),key=occurrenceKey(t,day);
    if(!source||!t.daily||t.disposition||!liveTask(s,t)||r?.muted===day||done.has(key)||!habitDue(t,day,done))continue;
    if((signals[source]??0)<(source==="study"||source==="research"?r?.threshold||1:1))continue;
    added.push({key,taskId:t.id,occ:day,title:t.title,category:t.category,daily:true,finished:now,auto:source});
  }
  return added.length?{...s,history:[...added,...s.history]}:s;
}
export function completeCollection(s:TodoData,list:"ideas"|"wishes",item:Idea,finished:number,taskId:string):TodoData{
  const items=s[list]||[],current=items.find(i=>i.id===item.id);
  if(!current)return s;
  if(JSON.stringify(current)!==JSON.stringify(item))throw Error("内容已更新，请重新确认。");
  const record:TodoCompletion={key:taskId+"@once",taskId,occ:isoDay(finished),daily:false,title:item.title,
    category:list==="ideas"?"灵感":"心愿",finished,collection:{list,item}};
  return {...s,[list]:items.filter(i=>i.id!==item.id),history:[record,...s.history]};
}
export function undoRecord(s:TodoData,key:string):TodoData{
  const item=s.history.find(h=>h.key===key);
  if(!item)return s;
  if(item.collection){
    const {list,item:original}=item.collection,items=s[list]||[];
    if(items.some(i=>i.id===original.id))throw Error("清单中已有这一项，请刷新后重试。");
    return {...s,[list]:[original,...items],history:s.history.filter(h=>h.key!==key)};
  }
  return {...s,history:s.history.filter(h=>h.key!==key),tasks:s.tasks.map(t=>t.id===item.taskId&&habitSource(t)?{...t,habit:{mode:"daily",...t.habit,muted:item.occ}}:t)};
}
export function experimentOnDay(text:string,day:string){
  let active=false;
  for(const line of text.split(/\r?\n/)){
    const m=line.match(/^\s*#*\s*(\d{4})[-./年](\d{1,2})[-./月](\d{1,2})日?(?!\d)(.*)$/);
    if(m){
      active=[m[1],m[2].padStart(2,"0"),m[3].padStart(2,"0")].join("-")===day;
      if(active&&/\p{L}/u.test(m[4].replace(/星期[一二三四五六日]|周[一二三四五六日]/g,"")))return true;
    }else if(active&&/\p{L}/u.test(line))return true;
  }
  return false;
}
