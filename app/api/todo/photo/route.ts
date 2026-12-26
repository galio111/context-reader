import {createHash} from "node:crypto";
import sharp from "sharp";
import {privateTodoAccess,todoResponse,todoAccessFailure,todoPrivateHeaders} from "@/lib/privateTodoAccess";
import {accountFetch} from "@/lib/accountStore";
import {readRequestBytes,RequestBodyTooLargeError} from "@/lib/limitedBody";
import {protectApiRequest,requestExternalOrigin} from "@/lib/requestSecurity";

export async function POST(req:Request){
  const blocked=protectApiRequest(req);
  if(blocked)return blocked;
  if(req.headers.get("origin")!==requestExternalOrigin(req))return todoResponse({},403);
  const user=await privateTodoAccess();
  if(user.kind!=="owner")return todoAccessFailure(user.kind);
  let photo;
  try{
    const bytes=await readRequestBytes(req,32*1024*1024);
    const image=sharp(bytes,{limitInputPixels:80000000});
    if(!["jpeg","png","webp","gif","heif","tiff"].includes((await image.metadata()).format??""))return todoResponse({},415);
    photo=await image.rotate().resize(2560,2560,{fit:"inside",withoutEnlargement:true}).webp({quality:90}).toBuffer();
  }catch(e){return todoResponse({},e instanceof RequestBodyTooLargeError?413:415);}
  const digest=createHash("sha256").update(photo).digest("hex");
  await accountFetch("todo_note_images",{method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=minimal"},
    body:JSON.stringify({owner_id:user.id,digest,content:"\\x"+photo.toString("hex")})});
  return todoResponse({digest});
}
export async function GET(req:Request){
  const user=await privateTodoAccess();
  if(user.kind!=="owner")return todoAccessFailure(user.kind);
  const digest=new URL(req.url).searchParams.get("id")??"";
  if(!/^[a-f0-9]{64}$/.test(digest))return todoResponse({},404);
  const [row]=await accountFetch<{content:string}[]>("todo_note_images?select=content&owner_id=eq."+user.id+"&digest=eq."+digest);
  if(!row)return todoResponse({},404);
  return new Response(new Uint8Array(Buffer.from(row.content.slice(2),"hex")),{headers:{...todoPrivateHeaders,"Content-Type":"image/webp"}});
}
