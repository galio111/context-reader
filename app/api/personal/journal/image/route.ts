import {after} from "next/server";
import sharp from "sharp";
import {MAX_JOURNAL_IMAGE_BYTES} from "@/lib/journalImageLimits";
import {accountFetch} from "@/lib/accountStore";
import {insertJournalPicture,removeJournalPicture,digestOf} from "@/lib/journalPicture";
import {hasJournalVisit, experimentFileProof, journalMediaProof} from "@/lib/journalVisits";
import {readRequestBytes, RequestBodyTooLargeError} from "@/lib/limitedBody";
import {validDay} from "@/lib/personalJournal";
import {journalDay,experimentLog} from "@/lib/personalJournalServer";
import {privateTodoAccess,todoResponse,todoAccessFailure} from "@/lib/privateTodoAccess";
import {protectApiRequest,requestExternalOrigin} from "@/lib/requestSecurity";

// Adjacent insertions share a Word package. Only reuse an immutable digest
// after verifying the owner, visit and current revision below.
let latest:{owner:string;digest:string;bytes:Buffer}|undefined;
export async function POST(req: Request) {
  const blocked = protectApiRequest(req);
  if (blocked) return blocked;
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
  const remove = !experiment && params.get("remove");
  let photo;
  if (!remove) try {
    const bytes = await readRequestBytes(req,MAX_JOURNAL_IMAGE_BYTES);
    const decoder = sharp(bytes,{limitInputPixels:128000000});
    const meta = await decoder.metadata();
    if (!["png","jpeg","webp","gif","heif","tiff","avif"].includes(meta.format ?? "")) return todoResponse({},415);
    const oriented = decoder.rotate().resize({width:4096,height:4096,fit:"inside",withoutEnlargement:true});
    photo = await (meta.hasAlpha || (meta.format==="png" && meta.width*meta.height<4000000)
      ? oriented.png({compressionLevel:2}) : oriented.jpeg({quality:91})).toBuffer({resolveWithObject:true});
    if(photo.data.length>16*1024*1024) photo=await sharp(photo.data).resize(1900,1900,{fit:"inside"}).png().toBuffer({resolveWithObject:true});
  } catch (e) { return todoResponse({}, e instanceof RequestBodyTooLargeError ? 413 : 415); }
  let original: Buffer | null = null;
  if(doc.original && latest?.owner===owner.id && latest.digest===doc.original) original=latest.bytes;
  else if (doc.original) {
    const [file] = await accountFetch<{content:string}[]>("personal_journal_files?select=content&owner_id=eq."+owner.id+"&digest=eq."+doc.original);
    if (!file) throw Error("Missing original journal");
    original = Buffer.from(file.content.slice(2),"hex");
  }
  const {word,blocks,note,digest} = photo ? await insertJournalPicture(doc,original,photo.data,photo.info.width,photo.info.height,field,offset)
    : await removeJournalPicture(doc,original,String(remove));
  const saved = await accountFetch<number|null>("rpc/insert_journal_picture",{method:"POST",body:JSON.stringify({
    p_owner:owner.id,p_day:day,p_revision:revision,p_picture:photo?.data.toString("base64") ?? null,p_word:word.toString("base64"),p_blocks:blocks,p_note:note,
  })});
  if (!saved) return todoResponse({},409);
  if(photo && !experiment){
    const image=photo.data;
    after(async()=>{
      try{
        const preview=await sharp(image).resize(240,240,{fit:"inside",withoutEnlargement:true}).webp({quality:52}).toBuffer();
        await accountFetch("journal_thumbnails",{method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=minimal"},
          body:JSON.stringify({owner_id:owner.id,digest,preview:preview.toString("base64")})});
      }catch{console.warn("Journal thumbnail unavailable");}
    });
  }
  const originalDigest = digestOf(word);
  latest=word.length<=32*1024*1024?{owner:owner.id,digest:originalDigest,bytes:word}:undefined;
  const media:Record<string,string> = {};
  for (const hash of [digest,originalDigest]) media[hash] = "/api/personal/journal/file/"+hash+(experiment
    ? "?experiment="+experimentFileProof(owner.id,hash) : "?media="+journalMediaProof(visit,hash));
  return todoResponse({doc:{...doc,revision:saved,original:originalDigest,blocks,note},media});
}
