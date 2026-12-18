import {remaining as workLeft} from "./planning";
import {nextShortDaily,shortDailyOn,plusDays,liveTask,dueTime, isoDay, occurrenceKey, taskGroups, type Task, type TodoData} from "./planner-model";

export const categoryPalette: Record<string,string> = {
  "课程学业":"#3B82F6", "科研实验":"#8B5CF6", "英语学习":"#10B981", "编程与AI":"#06B6D4",
  "升学规划":"#F59E0B", "班级事务":"#A16207", "个人生活":"#EC4899", "兴趣探索":"#64748B"
};
export const priorityCode = {high:"P1",important:"P2",normal:"P3","":"P3",low:"P4"};
export function categoryColor(name:string, colors?:Record<string,string>) {
  if(colors && Object.hasOwn(colors,name)) return colors[name];
  if(Object.hasOwn(categoryPalette,name)) return categoryPalette[name];
  const hash=Array.from(name).reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0);
  return Object.values(categoryPalette)[hash%8];
}
export function duration(minutes:number) {
  if(minutes<60) return minutes+" 分钟";
  return Math.floor(minutes/60)+" 小时"+(minutes%60?" "+minutes%60+" 分钟":"");
}
export function deadlineLabel(task:Task, today:string, now:number) {
  if(task.daily || !task.date) return "";
  const days=(Date.parse(task.date)-Date.parse(today))/86400000;
  const label=days<0 ? "已逾期 "+Math.abs(days)+" 天" : days===0 ?
    (dueTime(task.date,task.time)<now?"今日已过截止":"今天截止") : days===1?"明天截止":days<=3?"剩余 "+days+" 天":task.date.slice(5).replace("-","/")+" 截止";
  return label+(task.time?" "+task.time:"");
}
export function dailyPlan(state:TodoData,day:string,now:number) {
  const done=new Set(state.history.map(h=>h.key));
  const pending=state.tasks.filter(t=>liveTask(state,t) && !t.disposition && (t.daily ? !!nextShortDaily(t,day,done) : !done.has(t.id+"@once")));
  const next=plusDays(day,1);
  const tomorrow=pending.filter(t=>t.daily ? shortDailyOn(t,next)&&!done.has(occurrenceKey(t,next)) : t.planDate===next||t.date===next);
  const remaining=pending.filter(t=>t.daily ? shortDailyOn(t,day)&&!done.has(occurrenceKey(t,day)) : (t.date && t.date<=day)||(t.planDate && t.planDate<=day))
    .sort((a,b)=>(a.dailyUntil?day:a.date||"9999").localeCompare(b.dailyUntil?day:b.date||"9999") || (a.time||"24").localeCompare(b.time||"24"));
  const overdue=remaining.filter(t=>!t.daily && t.date && dueTime(t.date,t.time)<now);
  const finished=state.history.filter(h=>!h.importedWithoutCompletionDate && (h.creditedDay || isoDay(h.finished))===day);
  const habits=taskGroups(state,"today",day,day,now).find(g=>g.title==="每日任务")?.rows || [];
  const required=habits.filter(e=>!e.task.habit?.optional);
  const optional=habits.filter(e=>e.task.habit?.optional);
  return {pending,tomorrow,done,habits,required,optional,finished,overdue,overdueCount:overdue.length,
    remaining,minutes:remaining.reduce((sum,t)=>sum+(workLeft(t)||0),0),
    unknown:remaining.filter(t=>workLeft(t)===undefined).length};
}

export function weekDay(state:TodoData,day:string,done:Set<string>) {
  const rows=state.tasks.filter(t=>liveTask(state,t) && (!t.daily||shortDailyOn(t,day)) && !t.disposition).flatMap(task=>{
    const labels=task.dailyUntil?["短期每天"]:[task.planDate===day?"计划执行":"",task.date===day?"截止":""].filter(Boolean);
    if(!labels.length || done.has(occurrenceKey(task,day)))return [];
    return [{task,labels,work:!!task.dailyUntil||(task.planDate || task.date)===day}];
  }).sort((a,b)=>(a.task.time||"24").localeCompare(b.task.time||"24") || a.task.title.localeCompare(b.task.title,"zh-CN"));
  const work=rows.filter(r=>r.work);
  const minutes=work.reduce((sum,r)=>sum+(workLeft(r.task)||0),0);
  return {rows,minutes,unknown:work.filter(r=>workLeft(r.task)===undefined).length};
}

export function movePlan(state:TodoData,id:string,from:string,day:string) {
  const task=state.tasks.find(t=>t.id===id);
  if(!task || task.daily || task.disposition || state.history.some(h=>h.key===id+"@once")) throw Error("这项任务已更新，请重新安排。");
  if(task.planDate===day)return state;
  if((task.planDate||"")!==from)throw Error("另一处已调整计划日期，请重试。");
  return {...state,tasks:state.tasks.map(t=>t.id===id?{...t,planDate:day}:t)};
}
