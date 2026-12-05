import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { accountFetch } from "@/lib/accountStore";
import { isSiteOwner } from "@/lib/siteOwner";
import { dailySleepTotals } from "./intervalsSleep";

import { readWatchRows, shiftWatchDay } from "./watchMetrics";

export type SyncStatus = { last_checked: string | null; last_error: string | null };
type Connection = { owner_id: string; binding_id: string; sealed_key: string; history_before?:string|null };
export const syncMessages = {
  authorization: "Intervals.icu 拒绝了授权，请检查个人 API 密钥。",
  connection: "暂时连不上 Intervals.icu，下次同步会重试。",
  storage: "暂时无法保存同步结果，请稍后重试。",
} as const;
type Failure = keyof typeof syncMessages;
class RemoteError extends Error { constructor(public reason: Failure) { super(reason); } }

function encryptionKey() {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("Server key unavailable");
  return createHash("sha256").update("context-reader/sleep-key/v1\0").update(secret).digest();
}
function seal(key: string, owner: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(owner));
  const body = Buffer.concat([cipher.update(key, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map(b=>b.toString("base64url")).join(".");
}
function unseal(value: string, owner: string) {
  const [iv,tag,body] = value.split(".").map(s=>Buffer.from(s,"base64url"));
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAAD(Buffer.from(owner)); decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body),decipher.final()]).toString("utf8");
}
const upstream="https://intervals.icu/api/v1/";
async function request(key:string,path:string){
  const r=await fetch(upstream+path,{headers:{Authorization:"Basic "+Buffer.from("API_KEY:"+key).toString("base64")},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000)});
  if(r.status===401||r.status===403)throw new RemoteError("authorization");
  return r;
}
async function items(key:string,path:string){
  const r=await request(key,path);
  if(!r.ok)throw new RemoteError("connection");
  return r.json() as Promise<unknown>;
}
async function readWindow(key:string,oldest:string,newest:string){
  const params=new URLSearchParams({oldest,newest});
  const activity=new URLSearchParams({oldest,newest:newest+"T23:59:59"});
  const [raw,activities]=await Promise.all([items(key,"athlete/0/wellness?"+params),items(key,"athlete/0/activities?"+activity)]);
  return {...readWatchRows(raw,activities,oldest,newest),nights:dailySleepTotals(raw,oldest,newest)};
}
async function readWindows(key:string,started:Date,before?:string|null){
  const today=new Date(+started+8*3600000).toISOString().slice(0,10);
  const recentStart=shiftWatchDay(today,-13);
  // Rotate older windows so data uploaded later by the phone is picked up too.
  const end=before && before<recentStart && before>="2000-01-01"?before:shiftWatchDay(recentStart,-1);
  const oldest=shiftWatchDay(end,-89)<"2000-01-01"?"2000-01-01":shiftWatchDay(end,-89);
  const [recent,older]=await Promise.all([readWindow(key,recentStart,today),readWindow(key,oldest,end)]);
  return {days:[...recent.days,...older.days],workouts:[...recent.workouts,...older.workouts],nights:[...recent.nights,...older.nights],before:shiftWatchDay(oldest,-1)};
}
type Batch=Awaited<ReturnType<typeof readWindows>>;
function persist(c:Connection,started:Date,batch:Batch|null,error:Failure|null){
  return accountFetch<boolean>("rpc/apply_personal_watch_sync",{method:"POST",body:JSON.stringify({p_owner:c.owner_id,p_binding:c.binding_id,
    p_started:started.toISOString(),p_rows:batch?.nights??[],p_days:batch?.days??[],p_activities:batch?.workouts??[],p_before:batch?.before??null,p_error:error})});
}
export function sleepSyncError(e:unknown):Failure {return e instanceof RemoteError?e.reason:"connection";}
export async function sleepConnectionStatus(owner:string){
  const [row]=await accountFetch<SyncStatus[]>("personal_sleep_connections?select=last_checked,last_error&owner_id=eq."+owner);
  return row??null;
}
function outcome(applied:boolean,batch?:Batch){return {connected:applied,count:applied&&batch?batch.nights.length:0,days:applied&&batch?batch.days.length:0,workouts:applied&&batch?batch.workouts.length:0};}
export async function connectSleep(owner:string,key:string){
  const now=new Date(),batch=await readWindows(key,now);
  const c={owner_id:owner,binding_id:randomUUID(),sealed_key:seal(key,owner)};
  await accountFetch("personal_sleep_connections?on_conflict=owner_id",{method:"POST",headers:{Prefer:"resolution=merge-duplicates"},body:JSON.stringify({...c,last_checked:null,last_error:null,history_before:null})});
  return outcome(await persist(c,now,batch,null),batch);
}
export async function disconnectSleep(owner:string){
  await accountFetch("personal_sleep_connections?owner_id=eq."+owner,{method:"DELETE"});
}
async function fileBytes(response:Response){
  const limit=16*1024*1024,reader=response.body?.getReader();
  if(!reader)throw Error("Empty file");
  const chunks:Uint8Array[]=[];let size=0;
  try{for(;;){
    const {done,value}=await reader.read();if(done)break;
    size+=value.byteLength;if(size>limit){await reader.cancel();throw Error("File too large");}
    chunks.push(value);
  }}finally{reader.releaseLock();}
  if(size===0)throw Error("Empty file");
  return Buffer.concat(chunks);
}
async function archiveFile(c:Connection,key:string,file:{activity_id:string;source_revision:string}){
  let data:Buffer|null=null,format:string|null=null,delay=3600000;
  try{
    const path="activity/"+encodeURIComponent(file.activity_id);
    let r=await request(key,path+"/file");
    if(r.status===404||r.status===204){
      r=await request(key,path+"/streams.json");
      if(r.ok){const bytes=await fileBytes(r);const streams:unknown=JSON.parse(bytes.toString("utf8"));
        if(Array.isArray(streams)&&streams.length){data=bytes;format="json";}else delay=7*86400000;}
    }else if(r.ok){
      const name=r.headers.get("Content-Disposition")??"";
      const bytes=await fileBytes(r);
      if(!/text\/html|application\/json/i.test(r.headers.get("Content-Type")??"")){
        data=bytes;format=name.match(/\.(fit\.gz|tcx\.gz|gpx\.gz|fit|tcx|gpx|zip|gz)(?:["';\s]|$)/i)?.[1]?.toLowerCase()??(bytes.subarray(8,12).toString()===".FIT"?"fit":"bin");
      }
    }
  }catch{/* Keep the summary and retry this download independently. */}
  await accountFetch("rpc/finish_personal_watch_file",{method:"POST",body:JSON.stringify({p_owner:c.owner_id,p_binding:c.binding_id,p_activity:file.activity_id,p_revision:file.source_revision,
    p_format:format,p_file:data?.toString("base64")??null,p_retry:data?"infinity":new Date(Date.now()+delay).toISOString()})});
}
export async function runSleepSync(owner?:string){
  const [c]=await accountFetch<Connection[]>("personal_sleep_connections?select=owner_id,binding_id,sealed_key,history_before&limit=1"+(owner?"&owner_id=eq."+owner:""));
  if(!c||!await isSiteOwner(c.owner_id))return outcome(false);
  const now=new Date(),key=unseal(c.sealed_key,c.owner_id);
  let batch:Batch;
  try{batch=await readWindows(key,now,c.history_before);}
  catch(e){const reason=sleepSyncError(e);await persist(c,now,null,reason);throw new RemoteError(reason);}
  const applied=await persist(c,now,batch,null);
  if(applied){
    const pending=await accountFetch<{activity_id:string;source_revision:string}[]>("personal_watch_activities?select=activity_id,source_revision&owner_id=eq."+c.owner_id+"&next_file_check=lte."+encodeURIComponent(now.toISOString())+"&order=next_file_check.asc,activity_id.asc&limit=2");
    await Promise.all(pending.map(file=>archiveFile(c,key,file)));
  }
  return outcome(applied,batch);
}
