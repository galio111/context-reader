import { redirect } from "next/navigation";
import { privateTodoAccess } from "@/lib/privateTodoAccess";
import { sleepConnectionStatus } from "@/lib/intervalsSleepServer";
import { recentSleep } from "@/lib/personalContext";
import { watchRecords, type ActivitySummary } from "@/lib/personalWatch";
import { shiftWatchDay, watchDay, type DailyWatch } from "@/lib/watchMetrics";
import { readHealthSeries } from "@/lib/healthTrendServer";
import { shanghaiDay } from "@/lib/healthTrends";
import { accountFetch } from "@/lib/accountStore";
import type { WatchExport } from "@/lib/watchExport";
import { HealthDashboard } from "@/components/personal/HealthDashboard";
import { SleepLog } from "@/components/personal/SleepLog";
import { WatchRecords } from "@/components/personal/WatchRecords";
import { WatchExportBox } from "@/components/personal/WatchExportBox";

export default async function Page({searchParams}: {searchParams: Promise<{date?:string;page?:string}>}) {
  const owner = await privateTodoAccess(false);
  if (owner.kind !== "owner") redirect("/login?next=/health");
  const query = await searchParams;
  const date = watchDay(query.date) ? query.date : "";
  const page = Math.min(100000, Math.max(0, Math.floor(Number(query.page) || 0)));
  const opts = {date, limit:15, offset:page*14};
  const today = shanghaiDay(new Date());
  const sleep = recentSleep(owner.id,60,shiftWatchDay(today,1));
  const [recent,connection,days,workouts,files,series] = await Promise.all([
    sleep, sleepConnectionStatus(owner.id), watchRecords(owner.id,"days",opts), watchRecords(owner.id,"workouts",opts),
    accountFetch<WatchExport[]>("personal_watch_exports?select=digest,filename,size,created_at&owner_id=eq."+owner.id+"&order=created_at.desc&limit=1000"),
    readHealthSeries(owner.id,today,60,{sleep:true,health:true},sleep),
  ]);
  return <SleepLog recent={recent} connection={connection} overview={<HealthDashboard series={series}/>}>
    <WatchRecords days={days as DailyWatch[]} workouts={workouts as ActivitySummary[]} page={page} date={date}/>
    <WatchExportBox files={files}/>
  </SleepLog>;
}
