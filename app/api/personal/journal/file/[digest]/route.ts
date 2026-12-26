import { allowsExperimentFile, allowsJournalMedia, hasJournalVisit } from "@/lib/journalVisits";
import { privateTodoAccess,todoPrivateHeaders,todoResponse,todoAccessFailure } from "@/lib/privateTodoAccess";
import { accountFetch } from "@/lib/accountStore";
import sharp from "sharp";
const previews=new Map<string,Buffer>();
let size=0;
function previewResponse(data:Buffer){
  return new Response(new Uint8Array(data),{headers:{...todoPrivateHeaders,"Content-Type":"image/webp"}});
}
export async function GET(req:Request,{params}:{params:Promise<{digest:string}>}) {
  const a=await privateTodoAccess();
  if(a.kind!=="owner") return todoAccessFailure(a.kind);
  const {digest}=await params;
  if(!/^[0-9a-f]{64}$/.test(digest)) return todoResponse({},404);
  const {searchParams} = new URL(req.url);
  const dest = req.headers.get("sec-fetch-dest");
  const embedded = (dest === "image" || dest === "video") &&
    allowsJournalMedia(a.id, digest, searchParams.get("media") || "");
  const experiment = allowsExperimentFile(a.id, digest, searchParams.get("experiment") || "");
  if (!experiment && !embedded && !hasJournalVisit(a.id, req.headers.get("x-journal-visit") || "")) return todoResponse({}, 423);
  const preview=searchParams.has("preview"), key=a.id+":"+digest;
  const cached=preview && previews.get(key);
  if(cached) return previewResponse(cached);
  const [file]=await accountFetch<{mime:string;content:string}[]>("personal_journal_files?select=mime,content&owner_id=eq."+a.id+"&digest=eq."+digest);
  if(!file) return todoResponse({},404);
  const bytes=Buffer.from(file.content.slice(2),"hex");
  if(preview && file.mime.startsWith("image/")){
    try {
      const small=await sharp(bytes).rotate().resize(1080,1080,{fit:"inside",withoutEnlargement:true}).webp({quality:80,effort:2}).toBuffer();
      if(!previews.has(key)){
        previews.set(key,small); size+=small.length;
        while(size>48*1024*1024 || previews.size>512){
          const oldest=previews.keys().next().value!;
          size-=previews.get(oldest)!.length; previews.delete(oldest);
        }
      }
      return previewResponse(small);
    } catch { /* Serve the original when conversion is unsupported. */ }
  }
  const headers=new Headers({...todoPrivateHeaders,"Content-Type":file.mime,"X-Content-Type-Options":"nosniff","Accept-Ranges":"bytes"});
  const range=req.headers.get("range");
  if(range) {
    const span=/^bytes=(\d+)-(\d*)$/.exec(range);
    const start=Number(span?.[1]),end=Math.min(span?.[2]?Number(span[2]):bytes.length-1,bytes.length-1);
    if(!span || start>end || start>=bytes.length) { headers.set("Content-Range","bytes */"+bytes.length);return new Response(null,{status:416,headers}); }
    headers.set("Content-Range","bytes "+start+"-"+end+"/"+bytes.length);headers.set("Content-Length",String(end-start+1));
    return new Response(new Uint8Array(bytes.subarray(start,end+1)),{status:206,headers});
  }
  headers.set("Content-Length",String(bytes.length));return new Response(new Uint8Array(bytes),{headers});
}
