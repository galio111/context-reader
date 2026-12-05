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
  const body=await readJsonBody<{includeSleep?:boolean}>(req,1024).catch(()=>null);
  if(typeof body?.includeSleep!=="boolean") return todoResponse({error:"请选择数据范围。"},400);
  return todoResponse(await grantDots(a.id,body.includeSleep));
}
export const POST=(req:Request)=>change(req);
export const DELETE=(req:Request)=>change(req,true);
