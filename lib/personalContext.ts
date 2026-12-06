import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { accountFetch } from "@/lib/accountStore";
import { isSiteOwner } from "@/lib/siteOwner";
import type { SleepRow } from "./personalSleep";

export const dotCookie = "cr_dot_read";
const hash = (value:string)=>createHash("sha256").update(value).digest("hex");
export async function grantDots(owner:string,includeSleep:boolean,includeHealth=false,includeHealthSummary=false) {
  const token = "dot_" + randomBytes(32).toString("base64url");
  const expires = new Date(Date.now()+90*86400000).toISOString();
  await accountFetch("personal_dot_grants?on_conflict=owner_id",{method:"POST",headers:{Prefer:"resolution=merge-duplicates"},body:JSON.stringify({owner_id:owner,token_hash:hash(token),include_sleep:includeSleep,include_health:includeHealth,include_health_summary:includeHealthSummary,expires_at:expires})});
  return {token,expires};
}
export async function readGrant(token?:string) {
  if(!token || !/^dot_[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [grant] = await accountFetch<{owner_id:string;include_sleep:boolean;include_health:boolean;include_health_summary:boolean;expires_at:string}[]>("personal_dot_grants?select=owner_id,include_sleep,include_health,include_health_summary,expires_at&token_hash=eq."+hash(token)+"&expires_at=gt."+encodeURIComponent(new Date().toISOString())+"&limit=1");
  return grant && await isSiteOwner(grant.owner_id) ? grant : null;
}
export async function recentSleep(owner:string,limit=14,before?:string,from?:string) {
  const older = (before ? "&wake_day=lt."+encodeURIComponent(before) : "") + (from ? "&wake_day=gte."+encodeURIComponent(from) : "");
  const [manual, totals] = await Promise.all([accountFetch<SleepRow[]>("personal_sleep?select=wake_day,started_at,ended_at,asleep_minutes,source&owner_id=eq."+encodeURIComponent(owner)+older+"&order=wake_day.desc&limit="+limit),
    accountFetch<{wake_day:string;asleep_minutes:number}[]>("personal_sleep_totals?select=wake_day,asleep_minutes&owner_id=eq."+encodeURIComponent(owner)+older+"&order=wake_day.desc&limit="+limit)]);
  const byDay = new Map<string, SleepRow & {durationSource: SleepRow["source"]|null}>(totals.map(r=>[r.wake_day,{...r, started_at:null,ended_at:null,source:"intervals",durationSource:"intervals"}]));
  for (const row of manual) {
    const synced=byDay.get(row.wake_day);
    byDay.set(row.wake_day,{...row,asleep_minutes:row.asleep_minutes??synced?.asleep_minutes??null,
      durationSource:row.asleep_minutes!=null?row.source:synced?.durationSource??null});
  }
  return [...byDay.values()].sort((a,b)=>b.wake_day.localeCompare(a.wake_day)).slice(0,limit);
}
