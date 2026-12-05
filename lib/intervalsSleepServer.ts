import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { accountFetch } from "@/lib/accountStore";
import { isSiteOwner } from "@/lib/siteOwner";
import { dailySleepTotals, type SleepTotal } from "./intervalsSleep";

export type SyncStatus = { last_checked: string | null; last_error: string | null };
type Connection = { owner_id: string; binding_id: string; sealed_key: string };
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
async function fetchSleep(key: string, now: Date) {
  const day = (time: number) => new Date(time + 8*3600000).toISOString().slice(0,10);
  const oldest = day(+now - 13*86400000), newest = day(+now);
  const url = new URL("https://intervals.icu/api/v1/athlete/0/wellness");
  url.search = new URLSearchParams({ oldest, newest, fields: "id,sleepSecs" }).toString();
  const r = await fetch(url, {headers: {Authorization: "Basic " + Buffer.from("API_KEY:"+key).toString("base64")}, cache:"no-store", redirect:"error", signal:AbortSignal.timeout(16000)});
  if (r.status===401 || r.status===403) throw new RemoteError("authorization");
  if (!r.ok) throw new RemoteError("connection");
  return dailySleepTotals(await r.json(), oldest, newest);
}
function persist(c: Connection, started: Date, rows: SleepTotal[], error: Failure | null) {
  return accountFetch<boolean>("rpc/apply_personal_sleep_sync", {method:"POST",body:JSON.stringify({
    p_owner:c.owner_id, p_binding:c.binding_id, p_started:started.toISOString(), p_rows:rows, p_error:error,
  })});
}
export function sleepSyncError(e:unknown):Failure { return e instanceof RemoteError ? e.reason : "connection"; }
export async function sleepConnectionStatus(owner: string) {
  const [row] = await accountFetch<SyncStatus[]>("personal_sleep_connections?select=last_checked,last_error&owner_id=eq."+owner);
  return row ?? null;
}
export async function connectSleep(owner:string, key:string) {
  const now = new Date(), rows = await fetchSleep(key, now);
  const c={owner_id:owner,binding_id:randomUUID(),sealed_key:seal(key,owner)};
  await accountFetch("personal_sleep_connections?on_conflict=owner_id", {method:"POST",headers:{Prefer:"resolution=merge-duplicates"},body:JSON.stringify({...c,last_checked:null,last_error:null})});
  return await persist(c,now,rows,null) ? rows.length : 0;
}
export async function disconnectSleep(owner:string) {
  await accountFetch("personal_sleep_connections?owner_id=eq."+owner, {method:"DELETE"});
}
export async function runSleepSync(owner?:string) {
  const [c]=await accountFetch<Connection[]>("personal_sleep_connections?select=owner_id,binding_id,sealed_key&limit=1"+(owner?"&owner_id=eq."+owner:""));
  if(!c || !await isSiteOwner(c.owner_id)) return {connected:false,count:0};
  const now=new Date();
  let rows:SleepTotal[];
  try { rows=await fetchSleep(unseal(c.sealed_key,c.owner_id),now); }
  catch(e) { const reason=sleepSyncError(e); await persist(c,now,[],reason); throw new RemoteError(reason); }
  const applied=await persist(c,now,rows,null);
  return {connected:applied,count:applied?rows.length:0};
}
