import { privateTodoAccess } from "@/lib/privateTodoAccess";
import { sleepConnectionStatus } from "@/lib/intervalsSleepServer";
import { recentSleep } from "@/lib/personalContext";
import { watchRecords,type ActivitySummary } from "@/lib/personalWatch";
import { watchDay,type DailyWatch } from "@/lib/watchMetrics";
import { SleepLog } from "@/components/personal/SleepLog";
import { WatchRecords } from "@/components/personal/WatchRecords";
import {accountFetch} from "@/lib/accountStore";
import type {WatchExport} from "@/lib/watchExport";
import {WatchExportBox} from "@/components/personal/WatchExportBox";
import { redirect } from "next/navigation";
export default async function Page({searchParams}:{searchParams:Promise<{date?:string;page?:string}>}){
  const a=await privateTodoAccess(false);
  if(a.kind!=="owner")redirect("/login?next=/health");
  const q=await searchParams,date=watchDay(q.date)?q.date:"",page=Math.min(100000,Math.max(0,Math.floor(Number(q.page)||0)));
  const opts={date,limit:15,offset:page*14};
  const [recent,connection,days,workouts,files,week]=await Promise.all([recentSleep(a.id,60),sleepConnectionStatus(a.id),watchRecords(a.id,"days",opts),watchRecords(a.id,"workouts",opts),accountFetch<WatchExport[]>("personal_watch_exports?select=digest,filename,size,created_at&owner_id=eq."+a.id+"&order=created_at.desc&limit=1000"),accountFetch<{steps:number|null;step_days:number;nights:number;workouts:number;distance:number|null}>("rpc/personal_watch_week",{method:"POST",body:JSON.stringify({p_owner:a.id,p_today:new Date(Date.now()+8*3600000).toISOString().slice(0,10)})})]);
  return <SleepLog recent={recent} connection={connection}><WatchRecords week={week} days={days as DailyWatch[]} workouts={workouts as ActivitySummary[]} page={page} date={date}/><WatchExportBox files={files}/></SleepLog>;
}
