import { privateTodoAccess,todoResponse,todoAccessFailure } from "@/lib/privateTodoAccess";
import { requestExternalOrigin } from "@/lib/requestSecurity";
import { readJsonBody } from "@/lib/limitedBody";
import { validDay, validJournalEdit } from "@/lib/personalJournal";
import { accountFetch } from "@/lib/accountStore";
import { hasJournalVisit, journalMediaProof } from "@/lib/journalVisits";
import { journalDates, journalDay, experimentLog } from "@/lib/personalJournalServer";

export async function GET(req: Request) {
  const owner = await privateTodoAccess();
  if (owner.kind !== "owner") return todoAccessFailure(owner.kind);
  const key = req.headers.get("x-journal-visit") || "";
  if (!hasJournalVisit(owner.id, key)) return todoResponse({error: "请先输入日记密码。"}, 423);
  const day = new URL(req.url).searchParams.get("day");
  const experiment=new URL(req.url).searchParams.get("scope")==="experiment";
  if (!experiment && !validDay(day)) return todoResponse({error: "日期无效。"}, 400);
  const [dates, doc] = experiment ? [[], await experimentLog(owner.id)] as const : await Promise.all([journalDates(owner.id), journalDay(owner.id, day!)]);
  const media: Record<string, string> = {};
  for (const block of doc.blocks) {
    if (block.file && (block.kind === "image" || block.kind === "video")) {
      media[block.file] = "/api/personal/journal/file/" + block.file + "?media=" + journalMediaProof(key, block.file);
    }
  }
  return todoResponse({dates, doc, media});
}

export async function PUT(req:Request) {
  if(req.headers.get("origin")!==requestExternalOrigin(req)) return todoResponse({error:"请从本站操作。"},403);
  const a=await privateTodoAccess();
  if(a.kind!=="owner") return todoAccessFailure(a.kind);
  if (!hasJournalVisit(a.id, req.headers.get("x-journal-visit") || "")) return todoResponse({error: "请先输入日记密码。"}, 423);
  const data=await readJsonBody(req,2*1024*1024).catch(()=>null);
  const experiment=new URL(req.url).searchParams.get("scope")==="experiment";
  if(!validJournalEdit(data,experiment)) return todoResponse({error:"日期或正文不符合保存要求。"},400);
  const revision=await accountFetch<number|null>(experiment?"rpc/save_personal_experiment":"rpc/save_personal_journal",{method:"POST",body:JSON.stringify({
    p_owner:a.id,...(experiment?{}:{p_day:data.day}),p_revision:data.revision,p_edits:data.edits,p_note:data.note,
  })});
  return revision ? todoResponse({revision}) : todoResponse({error:"这一天已有新版本。请先导出当前草稿，再重新打开核对。"},409);
}
