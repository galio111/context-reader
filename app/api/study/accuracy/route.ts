import {studyOwner} from "@/lib/studyAuth";
import {accountFetch} from "@/lib/accountStore";
import {readJsonBody} from "@/lib/limitedBody";
import {todoResponse} from "@/lib/privateTodoAccess";
import type {Report} from "@/lib/studyAccuracy";

function rpc<T>(name:string,owner:string,params:Record<string,string|number|boolean>={}){
 return accountFetch<T>("rpc/study_form_"+name,{method:"POST",body:JSON.stringify({p_owner:owner,...params})});
}

export async function GET(req:Request){
 const owner=await studyOwner(req);
 if(!owner)return todoResponse({},401);
 return todoResponse(await rpc<Report>("report",owner));
}

export async function POST(req:Request){
 const owner=await studyOwner(req);
 if(!owner)return todoResponse({},401);
 const data=await readJsonBody<{op?:unknown;kind?:unknown;question?:unknown;choice?:unknown;grade?:unknown;help?:unknown;forgot?:unknown;known?:unknown}>(req,2048).catch(()=>null);
 if(data?.op==="draw" && (data.kind==="fixed"||data.kind==="context")){
  if(data.kind==="context")return todoResponse(await rpc("read",owner,{p_action:"draw"}));
  return todoResponse(await rpc("draw",owner,{p_kind:data.kind}));
 }
 if(typeof data?.question!=="string" ||
  !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(data.question))return todoResponse({},400);
 if(data.op==="recheck"&&typeof data.known==="boolean"){
  const saved=await rpc("recheck",owner,{p_id:data.question,p_known:data.known});
  return todoResponse(await rpc<Report>("report",owner),saved?200:409);
 }
 if(data.op==="help"||data.op==="reveal"||data.op==="grade"){
  if(data.op==="grade"&&!(typeof data.grade==="number"&&[1,2,3,4].includes(data.grade)))return todoResponse({},400);
  const item=await rpc("read",owner,{p_action:data.op,p_id:data.question,p_help:data.help===true,
   p_forgot:data.forgot===true,...(typeof data.grade==="number"?{p_grade:data.grade}:{})});
  if(!item)return todoResponse({},409);
  return todoResponse({item,...(data.op==="grade"?{report:await rpc<Report>("report",owner)}:{})});
 }
 if(data.op!=="answer"||typeof data.choice!=="string")return todoResponse({},400);
 const answer=await rpc<string|null>("answer",owner,{p_id:data.question,p_choice:data.choice});
 if(!answer)return todoResponse({},409);
 return todoResponse({answer,report:await rpc<Report>("report",owner)});
}
