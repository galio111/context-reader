import sharp from "sharp";
import {accountFetch} from "@/lib/accountStore";
import {insertJournalPicture,digestOf} from "@/lib/journalPicture";
import {hasJournalVisit, experimentFileProof, journalMediaProof} from "@/lib/journalVisits";
import {readRequestBytes, RequestBodyTooLargeError} from "@/lib/limitedBody";
import {validDay} from "@/lib/personalJournal";
import {journalDay,experimentLog} from "@/lib/personalJournalServer";
import {privateTodoAccess,todoResponse,todoAccessFailure} from "@/lib/privateTodoAccess";
import {requestExternalOrigin} from "@/lib/requestSecurity";

export async function POST(req: Request) {
  if (req.headers.get("origin") !== requestExternalOrigin(req)) return todoResponse({},403);
  const owner = await privateTodoAccess();
  if (owner.kind !== "owner") return todoAccessFailure(owner.kind);
  const params = new URL(req.url).searchParams;
  const day = params.get("day"), experiment = day === "experiment";
  const visit = req.headers.get("x-journal-visit") ?? "";
  if (!experiment && !hasJournalVisit(owner.id,visit)) return todoResponse({},423);
  if (!experiment && !validDay(day)) return todoResponse({},400);
  const revision = Number(params.get("revision")), field = params.get("field") ?? "note", offset = Number(params.get("offset"));
  if (!params.has("revision") || !Number.isSafeInteger(revision) || revision < 0 || !Number.isSafeInteger(offset) || offset < 0) return todoResponse({},400);
  const doc = experiment ? await experimentLog(owner.id) : await journalDay(owner.id,day!);
  if (doc.revision !== revision) return todoResponse({},409);
  let photo;
  try {
    const bytes = await readRequestBytes(req,12*1024*1024);
    const decoder = sharp(bytes,{limitInputPixels:32000000});
    const meta = await decoder.metadata();
    if (!["png","jpeg","webp","gif","heif","tiff","avif"].includes(meta.format ?? "")) return todoResponse({},415);
    photo = await decoder.rotate().png().toBuffer({resolveWithObject:true});
    if (photo.data.length > 16*1024*1024) return todoResponse({},413);
  } catch (e) { return todoResponse({}, e instanceof RequestBodyTooLargeError ? 413 : 415); }
  let original: Buffer | null = null;
  if (doc.original) {
    const [file] = await accountFetch<{content:string}[]>("personal_journal_files?select=content&owner_id=eq."+owner.id+"&digest=eq."+doc.original);
    if (!file) throw Error("Missing original journal");
    original = Buffer.from(file.content.slice(2),"hex");
  }
  const {word,blocks,note,digest} = await insertJournalPicture(doc,original,photo.data,photo.info.width,photo.info.height,field,offset);
  const saved = await accountFetch<number|null>("rpc/insert_journal_picture",{method:"POST",body:JSON.stringify({
    p_owner:owner.id,p_day:day,p_revision:revision,p_picture:photo.data.toString("base64"),p_word:word.toString("base64"),p_blocks:blocks,p_note:note,
  })});
  if (!saved) return todoResponse({},409);
  const originalDigest = digestOf(word);
  const media:Record<string,string> = {};
  for (const hash of [digest,originalDigest]) media[hash] = "/api/personal/journal/file/"+hash+(experiment
    ? "?experiment="+experimentFileProof(owner.id,hash) : "?media="+journalMediaProof(visit,hash));
  return todoResponse({doc:{...doc,revision:saved,original:originalDigest,blocks,note},media});
}
