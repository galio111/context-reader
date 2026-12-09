import { allowsExperimentFile, allowsJournalMedia, hasJournalVisit } from "@/lib/journalVisits";
import { privateTodoAccess,todoPrivateHeaders,todoResponse,todoAccessFailure } from "@/lib/privateTodoAccess";
import { accountFetch } from "@/lib/accountStore";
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
  const [file]=await accountFetch<{mime:string;content:string}[]>("personal_journal_files?select=mime,content&owner_id=eq."+a.id+"&digest=eq."+digest);
  if(!file) return todoResponse({},404);
  const bytes=Buffer.from(file.content.slice(2),"hex");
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
