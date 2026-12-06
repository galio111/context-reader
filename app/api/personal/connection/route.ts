import { privateTodoAccess, todoResponse, todoAccessFailure } from "@/lib/privateTodoAccess";
import { grantDots } from "@/lib/personalContext";
import { accountFetch } from "@/lib/accountStore";
import { readJsonBody } from "@/lib/limitedBody";
import { requestExternalOrigin } from "@/lib/requestSecurity";
async function change(req:Request, revoke=false) {
  if(req.headers.get("origin")!==requestExternalOrigin(req)) return todoResponse({error:"请从本站操作。"},403);
  const a=await privateTodoAccess();
  if(a.kind!=="owner") return todoAccessFailure(a.kind);
  if(revoke) {
    await accountFetch("personal_dot_grants?owner_id=eq."+encodeURIComponent(a.id),{method:"DELETE"});
    return todoResponse({revoked:true});
  }
  const body=await readJsonBody<{includeSleep?:boolean;includeHealth?:boolean;includeHealthSummary?:boolean}>(req,1024).catch(()=>null);
  if(typeof body?.includeSleep!=="boolean") return todoResponse({error:"请选择数据范围。"},400);
  const includeHealth=body.includeHealth===true;
  const includeHealthSummary = body.includeHealthSummary;
  if(includeHealthSummary!==undefined && typeof includeHealthSummary!=="boolean") return todoResponse({error:"数据范围无效。"},400);
  if(req.method==="PATCH"){
    const [grant]=await accountFetch<{expires_at:string}[]>("personal_dot_grants?owner_id=eq."+a.id+"&expires_at=gt."+encodeURIComponent(new Date().toISOString())+"&select=expires_at",{
      method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({include_sleep:body.includeSleep,include_health:includeHealth,include_health_summary:includeHealthSummary})});
    return grant?todoResponse({expires:grant.expires_at}):todoResponse({error:"连接已到期。"},409);
  }
  return todoResponse(await grantDots(a.id,body.includeSleep,includeHealth,includeHealthSummary));
}
export const PATCH=(req:Request)=>change(req);
export const POST=(req:Request)=>change(req);
export const DELETE=(req:Request)=>change(req,true);
