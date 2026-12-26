import {after} from "next/server";
import {checkWrittenHabits} from "@/lib/todoJournalCheck";
import { privateTodoAccess,todoResponse,todoAccessFailure } from "@/lib/privateTodoAccess";
import { requestExternalOrigin } from "@/lib/requestSecurity";
import { readJsonBody } from "@/lib/limitedBody";
import { validDay, validJournalEdit } from "@/lib/personalJournal";
import { accountFetch } from "@/lib/accountStore";
import { experimentFileProof, hasJournalVisit, journalMediaProof } from "@/lib/journalVisits";
import { journalIndex, journalDates, journalDay, experimentLog } from "@/lib/personalJournalServer";

export async function GET(req: Request) {
  const owner = await privateTodoAccess();
  if (owner.kind !== "owner") return todoAccessFailure(owner.kind);
  const {searchParams} = new URL(req.url);
  const experiment = searchParams.get("scope") === "experiment";
  const key = req.headers.get("x-journal-visit") || "";
  if (!experiment && !hasJournalVisit(owner.id, key)) return todoResponse({error: "请先输入日记密码。"}, 423);
  if (!experiment && searchParams.has("index")) {
    const docs=await journalIndex(owner.id);
    const hashes=new Set(docs.flatMap(d=>d.blocks.flatMap(b=>b.kind==="image"&&b.file?[b.file]:[])));
    const small=await accountFetch<{digest:string;preview:string}[]>("journal_thumbnails?select=digest,preview&owner_id=eq."+owner.id+"&limit=500").catch(()=>[]);
    return todoResponse({docs,thumbs:Object.fromEntries(small.filter(t=>hashes.has(t.digest)).map(t=>[t.digest,"data:image/webp;base64,"+t.preview]))});
  }
  const day = searchParams.get("day");
  if (!experiment && !validDay(day)) return todoResponse({error: "日期无效。"}, 400);
  if (experiment && searchParams.has("since")) {
    const [row] = await accountFetch<{revision:number}[]>("personal_experiment_log?select=revision&owner_id=eq."+owner.id);
    if (String(row?.revision ?? 0) === searchParams.get("since")) return todoResponse({unchanged:true});
  }
  const [dates, doc] = experiment ? [[], await experimentLog(owner.id)] as const : await Promise.all([journalDates(owner.id), journalDay(owner.id, day!)]);
  const fileUrl = (digest: string) => "/api/personal/journal/file/" + digest + (experiment
    ? "?experiment=" + experimentFileProof(owner.id, digest)
    : "?media=" + journalMediaProof(key, digest));
  const media: Record<string, string> = {};
  if (experiment && doc.original) media[doc.original] = fileUrl(doc.original);
  for (const block of doc.blocks) {
    if (block.file && (block.kind === "image" || block.kind === "video")) {
      media[block.file] = fileUrl(block.file);
    }
  }
  return todoResponse({dates, doc, media});
}

export async function PUT(req:Request) {
  if(req.headers.get("origin")!==requestExternalOrigin(req)) return todoResponse({error:"请从本站操作。"},403);
  const a=await privateTodoAccess();
  if(a.kind!=="owner") return todoAccessFailure(a.kind);
  const experiment = new URL(req.url).searchParams.get("scope") === "experiment";
  if (!experiment && !hasJournalVisit(a.id, req.headers.get("x-journal-visit") || "")) return todoResponse({error: "请先输入日记密码。"}, 423);
  const data=await readJsonBody(req,2*1024*1024).catch(()=>null);
  if(!validJournalEdit(data,experiment)) return todoResponse({error:"日期或正文不符合保存要求。"},400);
  const revision=await accountFetch<number|null>(experiment?"rpc/save_personal_experiment":"rpc/save_personal_journal",{method:"POST",body:JSON.stringify({
    p_owner:a.id,...(experiment?{}:{p_day:data.day}),p_revision:data.revision,p_edits:data.edits,p_note:data.note,
  })});
  if(revision)after(async()=>{
    try{await checkWrittenHabits(a.id,experiment?"experiment":"journal")}
    catch{console.warn("Todo check-in deferred to next sync")}
  });
  return revision ? todoResponse({revision}) : todoResponse({error:"这一天已有新版本。请先导出当前草稿，再重新打开核对。"},409);
}
