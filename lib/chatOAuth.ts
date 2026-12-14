import "server-only";
import { createHash,createHmac,randomBytes,timingSafeEqual } from "node:crypto";
import { accountFetch } from "./accountStore";
import { isSiteOwner } from "./siteOwner";

export const issuer="https://context-reader.com";
export const resource=issuer+"/mcp";
export const protectedMetadata=issuer+"/.well-known/oauth-protected-resource/mcp";
export const privateHeaders={"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer"};
export const categories={health:"健康与睡眠",todo:"待办和日程",study:"学习记录",journal:"日记正文",experiment:"实验日志正文"};
export type Category=keyof typeof categories;
const table="personal_chat_mcp_grants";
const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
const fresh=()=>randomBytes(32).toString("base64url");
const future=(seconds:number)=>new Date(Date.now()+seconds*1000).toISOString();
const afterNow=()=>encodeURIComponent(new Date().toISOString());
function sign(s:string){
  const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!secret)throw Error("OAuth configuration unavailable");
  return createHmac("sha256",secret).update("chatgpt-client-v1\0"+s).digest("base64url");
}
function equal(a:string,b:string){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length && timingSafeEqual(x,y);}
function callback(s:string){
  return s==="https://chatgpt.com/connector_platform_oauth_redirect" || /^https:\/\/chatgpt\.com\/connector\/oauth\/[a-zA-Z0-9_-]{1,128}$/.test(s);
}
export function registerClient(uris:unknown,method:unknown){
  if(!Array.isArray(uris)||!uris.length||uris.length>3||!uris.every(u=>typeof u==="string"&&callback(u)))return null;
  if(method!=="none"&&method!=="client_secret_post"&&method!=="client_secret_basic")return null;
  // A signed, self-contained registration binds this client to the exact callbacks.
  const payload=Buffer.from(JSON.stringify({uris,method,nonce:fresh()})).toString("base64url");
  const client_id=payload+"."+sign(payload);
  return {client_id,redirect_uris:uris,token_endpoint_auth_method:method,...(method==="none"?{}:{client_secret:sign("secret:"+client_id),client_secret_expires_at:0})};
}
function client(id:string){
  if(id.length>1800)return null;
  const parts=id.split(".");
  if(parts.length!==2||!equal(sign(parts[0]),parts[1]))return null;
  return JSON.parse(Buffer.from(parts[0],"base64url").toString()) as {uris:string[];method:string};
}
export function authRequest(p:URLSearchParams){
  const id=p.get("client_id")||"", c=client(id), uri=p.get("redirect_uri")||"", challenge=p.get("code_challenge")||"";
  const scope=(p.get("scope")??"context.read").trim().split(/\s+/);
  if(!c?.uris.includes(uri)||!callback(uri)||p.get("response_type")!=="code"||p.get("code_challenge_method")!=="S256"||
      !/^[\w-]{43}$/.test(challenge)||!scope.includes("context.read")||scope.some(s=>!["context.read","offline_access"].includes(s))||
      p.getAll("resource").some(r=>r!==resource)||(p.get("state")||"").length>2048)return null;
  return {id,uri,challenge,offline:scope.includes("offline_access"),state:p.get("state")};
}
export async function issueCode(owner:string,request:NonNullable<ReturnType<typeof authRequest>>,allowed:Category[]){
  const code=fresh();
  await accountFetch(table,{method:"POST",body:JSON.stringify({owner_id:owner,client_id:request.id,categories:allowed,offline:request.offline,
    code_hash:digest(code),challenge:request.challenge,redirect_uri:request.uri,code_expires:future(180),expires_at:future(90*86400)})});
  const url=new URL(request.uri);url.searchParams.set("code",code);url.searchParams.set("iss",issuer);
  if(request.state!==null)url.searchParams.set("state",request.state);
  return url;
}
export function authenticateClient(p:URLSearchParams,header:string|null){
  let id=p.get("client_id")||"",secret=p.get("client_secret")||"";
  if(header){
    if(!header.startsWith("Basic ")||secret)return null;
    const decoded=Buffer.from(header.slice(6),"base64").toString(), split=decoded.indexOf(":");
    if(split<1)return null;
    const basicId=decodeURIComponent(decoded.slice(0,split));
    if(id&&id!==basicId)return null;
    id=basicId;secret=decodeURIComponent(decoded.slice(split+1));
  }
  const c=client(id);
  if(!c)return null;
  if(c.method==="none")return !header&&!secret?id:null;
  if((c.method==="client_secret_basic")!==Boolean(header))return null;
  return equal(sign("secret:"+id),secret)?id:null;
}
export async function exchange(p:URLSearchParams,id:string){
  const kind=p.get("grant_type"), nextAccess=fresh(),nextRefresh=fresh();
  if(p.getAll("resource").some(r=>r!==resource))return null;
  const conditions=["client_id=eq."+encodeURIComponent(id),"expires_at=gt."+afterNow()];
  if(kind==="authorization_code"){
    const code=p.get("code")||"",verifier=p.get("code_verifier")||"",uri=p.get("redirect_uri")||"";
    if(!/^[\w-]{43}$/.test(code)||!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)||!callback(uri))return null;
    conditions.push("code_hash=eq."+digest(code),"code_expires=gt."+afterNow(),"redirect_uri=eq."+encodeURIComponent(uri),
      "challenge=eq."+createHash("sha256").update(verifier).digest("base64url"));
  }else if(kind==="refresh_token"){
    const refresh=p.get("refresh_token")||"";
    if(!/^[\w-]{43}$/.test(refresh))return null;
    conditions.push("refresh_hash=eq."+digest(refresh),"offline=eq.true");
  }else return null;
  // Consume the previous credential and rotate tokens in the same database statement.
  const [row]=await accountFetch<{owner_id:string;offline:boolean}[]>(table+"?select=owner_id,offline&"+conditions.join("&"),{
    method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({code_hash:null,access_hash:digest(nextAccess),access_expires:future(3600),refresh_hash:digest(nextRefresh)})});
  if(!row||!await isSiteOwner(row.owner_id))return null;
  return {access_token:nextAccess,token_type:"Bearer",expires_in:3600,scope:row.offline?"context.read offline_access":"context.read",...(row.offline?{refresh_token:nextRefresh}:{})};
}
export async function readChatGrant(auth:string|null){
  const token=/^Bearer ([\w-]{43})$/i.exec(auth||"")?.[1];
  if(!token)return null;
  const [row]=await accountFetch<{owner_id:string;categories:Category[]}[]>(table+"?select=owner_id,categories&access_hash=eq."+digest(token)+"&access_expires=gt."+afterNow()+"&expires_at=gt."+afterNow()+"&limit=1");
  return row&&await isSiteOwner(row.owner_id)?row:null;
}
export async function revokeChat(owner:string){await accountFetch(table+"?owner_id=eq."+encodeURIComponent(owner),{method:"DELETE"});}
