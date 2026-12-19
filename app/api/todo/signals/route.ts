import {privateTodoAccess,todoResponse,todoAccessFailure} from "@/lib/privateTodoAccess";
import {readPrivateTodo} from "@/lib/privateTodoStore";
import {protectApiRequest} from "@/lib/requestSecurity";
import {journalDay,experimentLog} from "@/lib/personalJournalServer";
import {dayText} from "@/lib/personalJournal";
import {journalWritten,reviewGoal} from "@/lib/todoJournalCheck";
import {dotDayStats} from "@/lib/dotArchive";
import {accountFetch} from "@/lib/accountStore";
import {isoDay,plusDays} from "@/components/todo/planner-model";
import {experimentOnDay,habitSource,type Signals} from "@/components/todo/planning";

export const dynamic="force-dynamic";
export async function GET(request:Request){
  const blocked=protectApiRequest(request);
  if(blocked)return blocked;
  const access=await privateTodoAccess();
  if(access.kind!=="owner")return todoAccessFailure(access.kind);
  const owner=access.id,day=isoDay(),next=plusDays(day,1);
  const snapshot=await readPrivateTodo(owner).catch(()=>null);
  if(!snapshot)return todoAccessFailure("unavailable");
  const s=snapshot.state;
  const enabled=new Set(s.tasks.filter(t=>t.daily&&!t.habit?.paused).map(habitSource));
  const data:Signals={day};
  await Promise.allSettled([
    enabled.has("reviewGoal")&&reviewGoal(owner,day).then(value=>{data.reviewGoal=value}),
    enabled.has("study")&&dotDayStats(owner,day).then(r=>{data.study=r.validReviewAttempts}),
    enabled.has("journal")&&journalDay(owner,day).then(r=>{data.journal=journalWritten(r)?1:null}),
    enabled.has("experiment")&&experimentLog(owner).then(r=>{data.experiment=experimentOnDay(dayText(r),day)?1:null}),
    enabled.has("research")&&(async()=>{
      const papers=new Set<string>();
      let count=0;
      for(;;){
        const rows=await accountFetch<{paper:string}[]>("research_entries?select=paper&owner_id=eq."+encodeURIComponent(owner)+
          "&created_at=gte."+encodeURIComponent(day+"T00:00:00+08:00")+"&created_at=lt."+encodeURIComponent(next+"T00:00:00+08:00")+
          "&order=created_at,id&limit=500&offset="+count);
        rows.forEach(r=>papers.add(r.paper));count+=rows.length;
        if(rows.length<500)break;
      }
      data.research=papers.size;data.entries=count;
    })(),
  ]);
  return todoResponse(data);
}
