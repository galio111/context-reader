import { privateTodoAccess,todoResponse,todoAccessFailure } from "@/lib/privateTodoAccess";
import { requestExternalOrigin } from "@/lib/requestSecurity";
import { readJsonBody } from "@/lib/limitedBody";
import { parseSleep } from "@/lib/personalSleep";
import { accountFetch } from "@/lib/accountStore";
export async function POST(req:Request) {
  if(req.headers.get("origin")!==requestExternalOrigin(req)) return todoResponse({error:"请从本站操作。"},403);
  const a=await privateTodoAccess();
  if(a.kind!=="owner") return todoAccessFailure(a.kind);
  const input=await readJsonBody<Record<string,unknown>>(req,2048).catch(()=>null);
  const row=input && parseSleep(input);
  if(!row) return todoResponse({error:"请核对起止时间与实际睡眠分钟数。"},400);
  try {
    await accountFetch("personal_sleep",{method:"POST",body:JSON.stringify({...row,owner_id:a.id})});
  }catch(err) {
    if(err instanceof Error && err.message.includes("duplicate key")) return todoResponse({error:"此起床日已有记录。"},409);
    throw err;
  }
  return todoResponse({saved:true},201);
}
