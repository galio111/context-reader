import type { PrivateTodoState, TodoTask } from "./privateTodoState";
import { liveTask,dailyStart, dueTime, eventRepeatLabel, eventsOnDay, isoDay, occurrenceKey, priorityChoice, priorityLabels, taskGroups } from "@/components/todo/planner-model";

export function dotTodo(state:PrivateTodoState, now:number) {
  const today = isoDay(now);
  const current = new Map(state.tasks.map(t=>[t.id,t]));
  const done = new Map(state.history.map(h=>[h.key,h]));
  const pendingDaily = new Map(taskGroups(state,"today",today,today,now).flatMap(g=>g.rows)
    .filter(r=>r.task.daily&&r.occ<=today).map(r=>[r.task.id,r.occ]));
  function status(t:TodoTask) {
    if(!liveTask(state,t))return "项目已暂停或归档";
    if(t.disposition) return t.disposition==="waiting" ? "等待中" : "已取消";
    if (t.daily) {
      if(t.dailyUntil&&t.dailyUntil<today)return "已结束";
      if (dailyStart(t)>today) return "尚未开始";
      if (done.has(occurrenceKey(t,today))) return "今日已完成";
      if (t.skippedDates?.includes(today)) return "今日已跳过";
      return pendingDaily.has(t.id)?"今日未完成":"今日无需打卡";
    }
    if (done.has(occurrenceKey(t,t.date))) return "已完成";
    if (!t.date) return t.planDate ? (t.planDate<=today?"计划未完成":"已安排"):"待办（未设日期）";
    if (dueTime(t.date,t.time)<now) return "逾期未完成";
    return t.date===today ? "今日到期未完成" : "待办";
  }
  const tasks=state.tasks.map(t=>({id:t.id,title:t.title,category:t.category,notes:t.notes,steps:t.steps,habit:t.habit,projectId:t.projectId,waitingFor:t.waitingFor,dependsOn:t.dependsOn,scene:t.scene,energy:t.energy,actualMinutes:t.actualMinutes,remainingMinutes:t.remainingMinutes,createdDay:t.created,
    status:status(t),priority:t.priority,priorityLabel:priorityLabels[priorityChoice(t)],time:t.time||null,
    planDay:t.planDate??null,estimateMinutes:t.estimateMinutes??null,deadlineHistory:t.deadlineHistory??[],
    dueDay:t.daily?null:t.date||null,
    dailyUntil:t.dailyUntil,recurrence:t.dailyUntil?"短期每天":t.daily?(t.habit?.mode||"每日"):"一次",dailyStart:t.daily?dailyStart(t):null,
    missedPolicy:t.daily?(t.missed==="carry"?"保留待补":"次日跳过"):null,oldestPendingOccurrence:pendingDaily.get(t.id)??null,
    skippedDates:t.skippedDates??[],color:t.color??null,sortOrder:t.sortOrder??null}));
  const completions=[...state.history].sort((a,b)=>b.finished-a.finished||a.key.localeCompare(b.key)).map(h=>{
    const rule=h.ruleAtCompletion ?? current.get(h.taskId);
    return {id:h.key,activity:h.activity,auto:h.auto,choice:h.choice,taskId:h.taskId,title:h.title,category:h.category,recurrence:h.daily?"每日":"一次",
      occurrenceDay:h.occ,completedAt:h.importedWithoutCompletionDate?null:new Date(h.finished).toISOString(),
      creditedDay:h.importedWithoutCompletionDate?null:h.creditedDay||isoDay(h.finished),unknownCompletionDate:!!h.importedWithoutCompletionDate,
      priority:rule?priorityLabels[priorityChoice(rule)]:null,dueDay:rule?(h.daily?h.occ:rule.date||null):null,time:rule?.time||null,
      ruleSource:h.ruleAtCompletion?"完成时快照":rule?"目前的任务设置":"历史记录未保留设置"};
  });
  const todaysEvents=new Set(eventsOnDay(state.events??[],today).map(e=>e.id));
  const events=(state.events??[]).map(e=>({...e,occursToday:todaysEvents.has(e.id),recurrence:eventRepeatLabel(e),checkable:false}));
  return {tasks,completions,events};
}
