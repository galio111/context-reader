import {dailyPlan,weekDay} from "@/components/todo/daily-plan";
import {days,capacity,projectProgress,habitStats,remaining} from "@/components/todo/planning";
import {isoDay,dueTime,type TodoData} from "@/components/todo/planner-model";
import {weeklyReview} from "@/components/todo/weekly-review";

export const reportNames={
  today_overview:"今日概览",upcoming_tasks:"接下来要做的事",overdue_tasks:"逾期事项",project_progress:"项目进度",
  habit_summary:"习惯统计",weekly_review:"周回顾",workload_forecast:"工作量预测",wishes:"心愿清单",ideas:"灵感池",task_history:"任务变更"
};
export type Report=keyof typeof reportNames;
export const isReport=(section:string):section is Report=>Object.hasOwn(reportNames,section);
export function todoReport(s:TodoData,section:Report,now:number,span=7){
  if(!Number.isInteger(span)||span<1||span>90)throw new RangeError("请选择 1 至 90 天。");
  const day=isoDay(now),plan=dailyPlan(s,day,now),done=plan.done;
  const meta={retrievedAt:new Date(now).toISOString(),updatedAt:s.updatedAt?new Date(s.updatedAt).toISOString():null,
    day,timeZone:"Asia/Shanghai",url:"https://context-reader.com/todo"};
  const schedule=()=>days(day,span).map(date=>({date,...weekDay(s,date,done)}));
  function records():Record<string,unknown>[]{
    switch(section){
      case "today_overview":return [{status:"今日",minutes:plan.minutes,unknown:plan.unknown,remaining:plan.remaining.length,
        completed:plan.finished.filter(h=>!h.daily||s.tasks.some(t=>t.id===h.taskId&&t.dailyUntil)).length,habits:plan.habits.map(e=>e.task.title),overdue:plan.overdueCount,
        required:plan.required.map(e=>e.task.title),optional:plan.optional.map(e=>e.task.title),tasks:plan.remaining.map(t=>({id:t.id,title:t.title}))}];
      case "upcoming_tasks":return schedule().flatMap(d=>d.rows.map(r=>({date:d.date,id:r.task.id,title:r.task.title,status:r.labels,remainingMinutes:remaining(r.task),due:r.task.dailyUntil||r.task.date,plan:r.task.planDate})));
      case "overdue_tasks":return plan.pending.filter(t=>!t.daily&&t.date&&dueTime(t.date,t.time)<now).map(t=>({...t,status:"逾期"}));
      case "project_progress":return (s.projects||[]).map(p=>({...projectProgress(p,s,day,done),children:s.tasks.filter(t=>t.projectId===p.id).map(t=>({id:t.id,title:t.title,milestone:t.milestone,status:done.has(t.id+"@once")?"已完成":t.disposition||"待办"}))}));
      case "habit_summary":return s.tasks.filter(t=>t.daily&&!t.dailyUntil).map(t=>({title:t.title,id:t.id,rule:t.habit,status:t.habit?.paused?"暂停":done.has(t.id+"@"+day)?"已完成":plan.habits.some(e=>e.task.id===t.id)?"待完成":"无需打卡",...habitStats(t,day,done)}));
      case "weekly_review":return [{status:"本周",...weeklyReview(s,day)}];
      case "workload_forecast":return schedule().map(d=>({date:d.date,status:d.minutes>capacity(s,d.date)?"超出":"预计",minutes:d.minutes,unknown:d.unknown,available:capacity(s,d.date)}));
      case "wishes":return (s.wishes||[]).map(i=>({...i,status:"心愿"}));
      case "ideas":return (s.ideas||[]).map(i=>({...i,status:"灵感"}));
      case "task_history":return s.tasks.flatMap(t=>[...(t.changes||[]),...(t.deadlineHistory||[]).map(h=>({kind:"截止调整",at:h.changed,from:h.from+" "+h.fromTime,to:h.to+" "+h.toTime}))]
        .filter(c=>c.kind!=="截止").map(c=>({...c,id:t.id,title:t.title,status:c.kind}))).sort((a,b)=>b.at-a.at);
    }
  }
  return records().map(r=>({...r,...meta}));
}
