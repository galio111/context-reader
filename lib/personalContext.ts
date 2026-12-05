import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { accountFetch } from "@/lib/accountStore";
import { readPrivateTodo } from "@/lib/privateTodoStore";
import { isSiteOwner } from "@/lib/siteOwner";
import { recentJournals } from "./personalJournalServer";
import { dayText } from "./personalJournal";
import type { SleepRow } from "./personalSleep";

export const dotCookie = "cr_dot_read";
const hash = (value:string)=>createHash("sha256").update(value).digest("hex");
export async function grantDots(owner:string,includeSleep:boolean) {
  const token = "dot_" + randomBytes(32).toString("base64url");
  const expires = new Date(Date.now()+90*86400000).toISOString();
  await accountFetch("personal_dot_grants?on_conflict=owner_id",{method:"POST",headers:{Prefer:"resolution=merge-duplicates"},body:JSON.stringify({owner_id:owner,token_hash:hash(token),include_sleep:includeSleep,expires_at:expires})});
  return {token,expires};
}
export async function readGrant(token?:string) {
  if(!token || !/^dot_[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [grant] = await accountFetch<{owner_id:string;include_sleep:boolean;expires_at:string}[]>("personal_dot_grants?select=owner_id,include_sleep,expires_at&token_hash=eq."+hash(token)+"&expires_at=gt."+encodeURIComponent(new Date().toISOString())+"&limit=1");
  return grant && await isSiteOwner(grant.owner_id) ? grant : null;
}
export async function recentSleep(owner:string,limit=14) {
  const [manual, totals] = await Promise.all([accountFetch<SleepRow[]>("personal_sleep?select=wake_day,started_at,ended_at,asleep_minutes,source&owner_id=eq."+encodeURIComponent(owner)+"&order=wake_day.desc&limit="+limit),
    accountFetch<{wake_day:string;asleep_minutes:number}[]>("personal_sleep_totals?select=wake_day,asleep_minutes&owner_id=eq."+encodeURIComponent(owner)+"&order=wake_day.desc&limit="+limit)]);
  const byDay = new Map<string, SleepRow>(totals.map(r=>[r.wake_day,{...r, started_at:null,ended_at:null,source:"intervals"}]));
  for (const row of manual) byDay.set(row.wake_day, {...row,asleep_minutes:row.asleep_minutes ?? byDay.get(row.wake_day)?.asleep_minutes ?? null});
  return [...byDay.values()].sort((a,b)=>b.wake_day.localeCompare(a.wake_day)).slice(0,limit);
}
export async function getPersonalContext(owner:string,includeSleep:boolean) {
  const id=encodeURIComponent(owner);
  const recentObjects=(kind:string,field:string)=>accountFetch<{label:string|null;updated_at:string}[]>("user_data_objects?select=label:payload->>"+field+",updated_at&user_id=eq."+id+"&deleted_at=is.null&kind=eq."+kind+"&order=updated_at.desc&limit=12");
  const [todo,papers,articles,words,reviews,sleep,diary]=await Promise.all([
    readPrivateTodo(owner),
    accountFetch<{name:string;created_at:string}[]>("research_nodes?select=name,created_at&owner_id=eq."+id+"&kind=neq.folder&order=created_at.desc&limit=12"),
    recentObjects("article","title"),recentObjects("vocabulary","word"),
    accountFetch<{reviewed_at:string;rating:number}[]>("study_reviews?select=reviewed_at,rating&user_id=eq."+id+"&undone=eq.false&order=reviewed_at.desc&limit=20"),
    includeSleep?recentSleep(owner):Promise.resolve(undefined), recentJournals(owner),
  ]);
  const state=todo?.state;
  return {asOf:new Date().toISOString(),timeZone:"Asia/Shanghai",articles,words,reviews,papers,diary:diary.map(d=>({day:d.day,text:dayText(d).slice(0,3000),full:"/dots?day="+d.day})),
    tasks:(state?.tasks||[]).slice(0,80).map(({title,date,time,category,daily,skippedDates})=>({title,date,time,category,daily,skippedDates})),
    completions:[...(state?.history||[])].sort((a,b)=>b.finished-a.finished).slice(0,30).map(({title,occ,finished,creditedDay})=>({title,occ,finished,creditedDay})),
    events:(state?.events||[]).slice(0,40).map(({title,startDate,endDate,startTime,endTime,frequency,weekdays,monthDay,lunarMonth})=>({title,startDate,endDate,startTime,endTime,frequency,weekdays,monthDay,lunarMonth})),
    ...(sleep?{sleep}:{}),limits:{articles:12,words:12,papers:12,reviews:20,tasks:80,completions:30,events:40,sleep:14}};
}
