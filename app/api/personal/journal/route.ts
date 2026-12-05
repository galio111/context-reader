import { privateTodoAccess,todoResponse,todoAccessFailure } from "@/lib/privateTodoAccess";
import { requestExternalOrigin } from "@/lib/requestSecurity";
import { readJsonBody } from "@/lib/limitedBody";
import { validJournalEdit } from "@/lib/personalJournal";
import { accountFetch } from "@/lib/accountStore";
export async function PUT(req:Request) {
  if(req.headers.get("origin")!==requestExternalOrigin(req)) return todoResponse({error:"请从本站操作。"},403);
  const a=await privateTodoAccess();
  if(a.kind!=="owner") return todoAccessFailure(a.kind);
  const data=await readJsonBody(req,2*1024*1024).catch(()=>null);
  if(!validJournalEdit(data)) return todoResponse({error:"日期或正文不符合保存要求。"},400);
  const revision=await accountFetch<number|null>("rpc/save_personal_journal",{method:"POST",body:JSON.stringify({
    p_owner:a.id,p_day:data.day,p_revision:data.revision,p_edits:data.edits,p_note:data.note,
  })});
  return revision ? todoResponse({revision}) : todoResponse({error:"这一天已有新版本。请先导出当前草稿，再重新打开核对。"},409);
}
