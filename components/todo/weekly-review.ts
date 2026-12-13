import {weekDay} from "./daily-plan";
import {capacity,days,inboxItem,projectProgress} from "./planning";
import {habitDue,isoDay,liveTask,monday,occurrenceKey,plusDays,type TodoData} from "./planner-model";
export function weeklyReview(s:TodoData,day:string){
  const start=monday(day),end=plusDays(start,6);
  const inWeek=(d:string)=>start<=d&&d<=end;
  const done=new Set(s.history.map(h=>h.key));
  const finished=s.history.filter(h=>!h.daily&&!h.importedWithoutCompletionDate&&inWeek(h.creditedDay||isoDay(h.finished)));
  const tasks=s.tasks.filter(t=>!t.daily&&liveTask(s,t)&&t.disposition!=="cancelled");
  const pending=tasks.filter(t=>!t.disposition&&!done.has(t.id+"@once"));
  const planned=tasks.filter(t=>inWeek(t.planDate||t.date)||t.changes?.some(c=>c.kind==="计划"&&inWeek(c.from||"")&&inWeek(isoDay(c.at))));
  const achieved=planned.filter(t=>finished.some(h=>h.taskId===t.id)).length;
  const categories=new Map<string,{category:string;count:number;minutes:number}>();
  function group(category:string){
    const name=category||"未分类";
    if(!categories.has(name))categories.set(name,{category:name,count:0,minutes:0});
    return categories.get(name)!;
  }
  for(const h of finished)group(h.category).count++;
  const delayed=tasks.flatMap(t=>{
    const count=(t.deadlineHistory||[]).filter(c=>inWeek(isoDay(c.changed))&&c.from&&c.to>c.from).length+
      (t.changes||[]).filter(c=>c.kind==="计划"&&c.from&&c.to&&c.to>c.from&&inWeek(isoDay(c.at))).length;
    for(const c of t.changes||[])if(c.minutes&&inWeek(isoDay(c.at)))group(t.category).minutes+=c.minutes;
    return count?[{id:t.id,title:t.title,count}]:[];
  }).sort((a,b)=>b.count-a.count);
  const habits=days(start,7).filter(d=>d<=day).map(d=>{
    const eligible=s.tasks.filter(t=>t.daily&&(habitDue(t,d,done)||done.has(occurrenceKey(t,d))));
    const hits=eligible.filter(t=>done.has(occurrenceKey(t,d))).length;
    return {day:d,hits,total:eligible.length,rate:eligible.length?Math.round(100*hits/eligible.length):null};
  });
  const upcoming=days(plusDays(end,1),7).map(d=>{
    const {minutes,unknown}=weekDay(s,d,done);
    return {day:d,minutes,unknown,available:capacity(s,d),due:pending.filter(t=>t.date===d).map(t=>({title:t.title,id:t.id}))};
  });
  return {start,end,completed:finished.length,planned:planned.length,achieved,rate:planned.length?Math.round(100*achieved/planned.length):null,
    categories:[...categories.values()],delayed,habits,upcoming,stale:s.projects?.filter(p=>projectProgress(p,s,day,done).stale).map(p=>p.title)??[],
    inbox:pending.filter(inboxItem).length,ideas:s.ideas?.length||0};
}
