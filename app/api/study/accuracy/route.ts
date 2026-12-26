import {fixedAnswer,type Example} from "@/lib/studyAccuracy";
import {studyOwner} from "@/lib/studyAuth";
import {accountFetch} from "@/lib/accountStore";
import {readJsonBody} from "@/lib/limitedBody";
import {todoResponse} from "@/lib/privateTodoAccess";
import {shanghaiDay} from "@/lib/studyScheduler";

async function report(owner:string){
 const [days,seen]=await Promise.all([
  accountFetch("rpc/study_accuracy",{method:"POST",body:JSON.stringify({p_owner:owner})}),
  accountFetch<{question:string}[]>("study_checks?select=question&kind=eq.fixed&owner_id=eq."+owner+"&question=like."+shanghaiDay(new Date())+"%3A*&limit=8")
 ]);
 return todoResponse({days,seen:seen.map(row=>row.question)});
}
export async function GET(req:Request){
 const owner=await studyOwner(req);
 if(!owner)return todoResponse({},401);
 if(new URL(req.url).searchParams.has("examples")){
  return todoResponse(await accountFetch("rpc/study_context_questions",{method:"POST",body:JSON.stringify({p_owner:owner})}));
 }
 return report(owner);
}
export async function POST(req:Request){
 const owner=await studyOwner(req);
 if(!owner)return todoResponse({},401);
 const data=await readJsonBody<{kind:string;question:string;choice:string}>(req,2048).catch(()=>null);
 if(!data || typeof data.choice!=="string" || typeof data.question!=="string" ||
   !(data.kind==="fixed" && data.question.startsWith(shanghaiDay(new Date())+":") && /^\d{4}-\d\d-\d\d:[0-7]$/.test(data.question)
   || data.kind==="context" && /^[a-f0-9]{64}$/.test(data.question)))return todoResponse({},400);
 const answer=data.kind==="fixed"?fixedAnswer(Number(data.question.slice(-1))):
  (await accountFetch<Example[]>("rpc/study_context_questions",{method:"POST",body:JSON.stringify({p_owner:owner})})).find(e=>e.question===data.question)?.answer;
 if(!answer)return todoResponse({},409);
 await accountFetch("study_checks",{method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=minimal"},
  body:JSON.stringify({owner_id:owner,kind:data.kind,question:data.question,correct:data.choice===answer})});
 return report(owner);
}
