import {createHash} from "node:crypto";
import {accountFetch} from "@/lib/accountStore";
import {readJsonBody,readRequestBytes,RequestBodyTooLargeError} from "@/lib/limitedBody";
import {privateTodoAccess,todoPrivateHeaders,todoAccessFailure,todoResponse} from "@/lib/privateTodoAccess";
import {requestExternalOrigin} from "@/lib/requestSecurity";
import {validWatchExport,watchChunkSize,watchHash,type WatchExport} from "@/lib/watchExport";
export async function POST(req:Request){
  if(req.headers.get("origin")!==requestExternalOrigin(req))return todoResponse({error:"请从健康页操作。"},403);
  const a=await privateTodoAccess();if(a.kind!=="owner")return todoAccessFailure(a.kind);
  try{
    if(req.headers.get("content-type")==="application/octet-stream"){
      const bytes=await readRequestBytes(req,watchChunkSize);
      if(!bytes.length)return todoResponse({error:"分块为空。"},400);
      const digest=createHash("sha256").update(bytes).digest("hex");
      await accountFetch("personal_watch_chunks?on_conflict=owner_id,digest",{method:"POST",headers:{Prefer:"resolution=ignore-duplicates"},
        body:JSON.stringify({owner_id:a.id,digest,bytes:"\\x"+Buffer.from(bytes).toString("hex")})});
      return todoResponse({digest});
    }
    const manifest=await readJsonBody<{filename?:unknown;chunks?:unknown;size?:unknown}>(req,80000);
    if(!manifest||!validWatchExport(manifest))return todoResponse({error:"请选择支持的源文件（最大 2 GiB）。"},400);
    const digest=createHash("sha256").update(manifest.chunks.join("")).digest("hex");
    const saved=await accountFetch<boolean>("rpc/commit_personal_watch_export",{method:"POST",body:JSON.stringify({
      p_owner:a.id,p_digest:digest,p_name:manifest.filename,p_size:manifest.size,p_chunks:manifest.chunks})});
    return saved?todoResponse({digest}):todoResponse({error:"文件不完整，请重新上传。"},409);
  }catch(e){return todoResponse({error:"归档未完成，请重试。"},e instanceof RequestBodyTooLargeError?413:e instanceof SyntaxError?400:503);}
}
export async function GET(req:Request){
  const a=await privateTodoAccess();if(a.kind!=="owner")return todoAccessFailure(a.kind);
  const digest=new URL(req.url).searchParams.get("id");
  if(!digest||!watchHash.test(digest))return todoResponse({error:"文件不存在。"},404);
  const [file]=await accountFetch<(WatchExport&{chunks:string[]})[]>("personal_watch_exports?select=filename,size,chunks&owner_id=eq."+a.id+"&digest=eq."+digest);
  if(!file)return todoResponse({error:"文件不存在。"},404);
  let index=0;
  const stream=new ReadableStream<Uint8Array>({async pull(controller){
    if(index===file.chunks.length){controller.close();return;}
    const [chunk]=await accountFetch<{bytes:string}[]>("personal_watch_chunks?select=bytes&owner_id=eq."+a.id+"&digest=eq."+file.chunks[index++]);
    if(!chunk){controller.error(Error("Missing chunk"));return;}
    controller.enqueue(Buffer.from(chunk.bytes.slice(2),"hex"));
  }});
  return new Response(stream,{headers:{...todoPrivateHeaders,"Content-Type":"application/octet-stream","X-Content-Type-Options":"nosniff",
    "Content-Length":String(file.size),"Content-Disposition":"attachment; filename*=UTF-8''"+encodeURIComponent(file.filename).replace(/'/g,"%27")}});
}
