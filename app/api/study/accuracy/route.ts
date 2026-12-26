import {studyOwner} from "@/lib/studyAuth";
import {accountFetch} from "@/lib/accountStore";
import {readJsonBody} from "@/lib/limitedBody";
import {todoResponse} from "@/lib/privateTodoAccess";
import type {Report} from "@/lib/studyAccuracy";

function rpc<T>(name:string,owner:string,params:Record<string,string>={}){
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
 const data=await readJsonBody<{op?:unknown;kind?:unknown;question?:unknown;choice?:unknown}>(req,2048).catch(()=>null);
 if(data?.op==="draw" && (data.kind==="fixed"||data.kind==="context")){
  return todoResponse(await rpc("draw",owner,{p_kind:data.kind}));
 }
 if(data?.op!=="answer" || typeof data.choice!=="string" || typeof data.question!=="string" ||
  !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(data.question))return todoResponse({},400);
 const answer=await rpc<string|null>("answer",owner,{p_id:data.question,p_choice:data.choice});
 if(!answer)return todoResponse({},409);
 return todoResponse({answer,report:await rpc<Report>("report",owner)});
}
