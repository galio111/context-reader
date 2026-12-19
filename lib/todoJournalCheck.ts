import "server-only";
import {accountFetch} from "./accountStore";
import {experimentLog,journalDay} from "./personalJournalServer";
import {dayText,type JournalDay} from "./personalJournal";
import {readPrivateTodo,updatePrivateTodo} from "./privateTodoStore";
import {applySignals,experimentOnDay,habitSource,track,type Signals} from "@/components/todo/planning";
import {isoDay} from "@/components/todo/planner-model";

export function journalWritten(doc:JournalDay){
  const written=dayText(doc).split(/\r?\n/).some(line=>{
    const text=line.trim();
    return !!text&&text!==doc.day&&text!==doc.day+" 日记"&&text!=="日记";
  });
  return written || doc.blocks.some(b=>(b.kind==="image"||b.kind==="video")&&b.file);
}

type ReviewDay={review_checkin:boolean;workload:{rewardTarget:number}|null};
export function reviewGoalMet(plan?:ReviewDay){
  // A zero-workload day can earn a streak just by opening the study page.
  return plan?.review_checkin===true&&(plan.workload?.rewardTarget??0)>0;
}
export async function reviewGoal(owner:string,day:string){
  const [plan]=await accountFetch<ReviewDay[]>("study_days?user_id=eq."+encodeURIComponent(owner)+"&day=eq."+day+"&select=review_checkin,workload&limit=1");
  return reviewGoalMet(plan)?1:0;
}

// Also runs from the existing timer so Word sync works with the planner closed.
export async function checkWrittenHabits(owner?:string,only?:"journal"|"experiment"){
  if(!owner){
    const [row]=await accountFetch<{owner_id:string}[]>("personal_todo_workspace?singleton=eq.true&select=owner_id&limit=1");
    if(!row)return;
    owner=row.owner_id;
  }
  const day=isoDay();
  for(let attempt=0;attempt<3;attempt++){
    const snap=await readPrivateTodo(owner);
    if(!snap)return;
    const s=snap.state,done=new Set(s.history.map(h=>h.key));
    const needed=new Set(s.tasks.filter(t=>!t.disposition&&!t.habit?.paused&&t.habit?.muted!==day&&!done.has(t.id+"@"+day)).map(habitSource));
    const data:Signals={day};
    if(only!=="experiment"&&needed.has("journal")&&journalWritten(await journalDay(owner,day)))data.journal=1;
    if(only!=="journal"&&needed.has("experiment")&&experimentOnDay(dayText(await experimentLog(owner)),day))data.experiment=1;
    if(!only&&needed.has("reviewGoal"))data.reviewGoal=await reviewGoal(owner,day).catch(()=>null);
    const now=Date.now(),next=applySignals(s,data,now);
    if(next===s||await updatePrivateTodo(owner,snap.revision,track(s,next,now)))return;
  }
}
