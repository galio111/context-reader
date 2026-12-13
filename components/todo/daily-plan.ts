import {blocked,capacity,remaining as workLeft} from "./planning";
import {liveTask,dueTime, isoDay, occurrenceKey, plusDays, priorityChoice, taskGroups, type Task, type TodoData} from "./planner-model";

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
export function suggested(task:Task) {
  return task.date && task.lead ? plusDays(task.date,-task.lead) : "";
}
function lane(task:Task,today:string) {
  if(task.date && task.date<=today) return task.time?0:1;
  if(task.planDate && task.planDate<=today) return 2;
  return 3;
}
export function focusReason(t:Task,day:string,state?:TodoData) {
  const reasons:string[]=[];
  if(t.date)reasons.push(t.date<day?"已逾期":t.date===day?"今天截止":t.date.slice(5)+" 截止");
  if(t.priority==="high") reasons.push(priorityCode[priorityChoice(t)]+" 优先");
  if(t.planDate===day) reasons.push("安排在今天");
  else if(suggested(t) && suggested(t)<=day && t.date>day) reasons.push("已到建议开工日");
  if(state?.tasks.some(a=>a.dependsOn===t.id&&!a.disposition&&!state.history.some(h=>h.key===a.id+"@once")))reasons.push("有后续任务依赖");
  if(t.waitingFor)reasons.push("需要协作");
  if(state?.projects?.some(p=>p.id===t.projectId&&(p.progressDay||p.created)<=plusDays(day,-14)))reasons.push("项目已两周未推进");
  if(workLeft(t))reasons.push("还需 "+duration(workLeft(t)!));
  return reasons.filter(Boolean).join(" · ") || (t.date?"":"手动选入今日重点");
}
export function dailyPlan(state:TodoData,day:string,now:number) {
  const done=new Set(state.history.map(h=>h.key));
  const saved=state.focusPlan?.day===day?state.focusPlan:undefined;
  const pending=state.tasks.filter(t=>liveTask(state,t) && !t.daily && !t.disposition && !done.has(t.id+"@once"));
  const scheduled=(t:Task)=>Boolean((t.date && t.date<=day) || (t.planDate ? t.planDate<=day : suggested(t) && suggested(t)<=day));
  const candidates=pending.filter(scheduled);
  const overdue=(t:Task)=>!!t.date && dueTime(t.date,t.time)<now;
  const bucket=(t:Task)=>overdue(t)?0:t.date===day?1:2;
  const budget=capacity(state,day);
  const dependencies=new Set(pending.map(t=>t.dependsOn));
  const stale=new Set(state.projects?.filter(p=>(p.progressDay||p.created)<=plusDays(day,-14)).map(p=>p.id));
  const score=(t:Task)=>Number(dependencies.has(t.id))*5+Number(!!t.waitingFor)*3+Number(!!t.projectId&&stale.has(t.projectId))*2+
    Number(!!suggested(t)&&suggested(t)<=day)+Number((workLeft(t)??Infinity)<=budget);
  const ranked=candidates.filter(t=>!blocked(t,done)).sort((a,b)=>bucket(a)-bucket(b) || priorityCode[priorityChoice(a)].localeCompare(priorityCode[priorityChoice(b)]) ||
    (a.date||"9999").localeCompare(b.date||"9999") || (a.time||"24").localeCompare(b.time||"24") ||
    score(b)-score(a) || (workLeft(b)||0)-(workLeft(a)||0) || a.id.localeCompare(b.id));
  const ids=saved?.ids ?? ranked.slice(0,3).map(t=>t.id);
  const byId=new Map(state.tasks.filter(t=>liveTask(state,t) && !t.daily && !t.disposition).map(t=>[t.id,t]));
  const focus=ids.flatMap(id=>byId.get(id) || []);
  const focused=new Set(focus.map(t=>t.id));
  const other=candidates.filter(t=>!focused.has(t.id)).sort((a,b)=>lane(a,day)-lane(b,day) ||
    (a.date||"9999").localeCompare(b.date||"9999") || (a.time||"24").localeCompare(b.time||"24") || priorityCode[priorityChoice(a)].localeCompare(priorityCode[priorityChoice(b)]) || a.id.localeCompare(b.id));
  const remaining=pending.filter(t=>scheduled(t)||focused.has(t.id));
  const finished=state.history.filter(h=>!h.importedWithoutCompletionDate && (h.creditedDay || isoDay(h.finished))===day);
  const habits=taskGroups(state,"today",day,day,now).find(g=>g.title==="每日任务")?.rows || [];
  return {focus,locked:saved?.locked??false,pending,done,habits,finished,
    overdue:other.filter(overdue),other:other.filter(t=>!overdue(t)),overdueCount:remaining.filter(overdue).length,
    remaining,minutes:remaining.reduce((sum,t)=>sum+(workLeft(t)||0),0),
    unknown:remaining.filter(t=>workLeft(t)===undefined).length};
}

export function weekDay(state:TodoData,day:string,done:Set<string>) {
  const rows=state.tasks.filter(t=>liveTask(state,t) && !t.daily && !t.disposition).flatMap(task=>{
    const start=suggested(task);
    const labels=[task.planDate===day?"计划执行":"",start===day && !task.planDate?"建议开工":"",task.date===day?"截止":""].filter(Boolean);
    if(!labels.length)return [];
    const complete=done.has(occurrenceKey(task,day));
    return [{task,labels,complete,work:(task.planDate || start || task.date)===day}];
  }).sort((a,b)=>Number(a.complete)-Number(b.complete) || (a.task.time||"24").localeCompare(b.task.time||"24") || a.task.title.localeCompare(b.task.title,"zh-CN"));
  const work=rows.filter(r=>r.work && !r.complete);
  const minutes=work.reduce((sum,r)=>sum+(workLeft(r.task)||0),0);
  return {rows,minutes,unknown:work.filter(r=>workLeft(r.task)===undefined).length,completed:rows.filter(r=>r.complete).length};
}

export function movePlan(state:TodoData,id:string,from:string,day:string) {
  const task=state.tasks.find(t=>t.id===id);
  if(!task || task.daily || task.disposition || state.history.some(h=>h.key===id+"@once")) throw Error("这项任务已更新，请重新安排。");
  if(task.planDate===day)return state;
  if((task.planDate||"")!==from)throw Error("另一处已调整计划日期，请重试。");
  return {...state,tasks:state.tasks.map(t=>t.id===id?{...t,planDate:day}:t)};
}
