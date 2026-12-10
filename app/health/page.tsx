import { redirect } from "next/navigation";
import { privateTodoAccess } from "@/lib/privateTodoAccess";
import { sleepConnectionStatus } from "@/lib/intervalsSleepServer";
import { recentSleep } from "@/lib/personalContext";
import { watchRecords, type ActivitySummary } from "@/lib/personalWatch";
import { shiftWatchDay, watchDay, type DailyWatch } from "@/lib/watchMetrics";
import { readHealthSeries } from "@/lib/healthTrendServer";
import { hasSleepStages, shanghaiDay } from "@/lib/healthTrends";
import { accountFetch } from "@/lib/accountStore";
import type { WatchExport } from "@/lib/watchExport";
import { HealthDay } from "@/components/personal/HealthDay";
import s from "@/components/personal/Personal.module.css";
import { HealthDashboard } from "@/components/personal/HealthDashboard";
import { SleepLog } from "@/components/personal/SleepLog";
import { WatchRecords } from "@/components/personal/WatchRecords";
import { WatchExportBox } from "@/components/personal/WatchExportBox";

export default async function Page({searchParams}: {searchParams: Promise<{day?:string;date?:string;page?:string}>}) {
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
  const requested = watchDay(query.day) && query.day <= today ? query.day : date && date <= today ? date : "";
  const latest = series.days.findLast(row => Object.keys(row.metrics).length > 0 || series.workouts.some(w => w.day === row.day) || recent.some(n => n.wake_day === row.day));
  const selected = requested || latest?.day || today;
  const historical = selected < series.days[0].day;
  const nights = historical ? await recentSleep(owner.id,1,shiftWatchDay(selected,1),selected) : recent;
  const daily = historical ? await readHealthSeries(owner.id,selected,1,{sleep:true,health:true},Promise.resolve(nights)) : series;
  const metrics = daily.days.find(row => row.day === selected)?.metrics ?? {};
  return <SleepLog recent={recent} connection={connection} overview={<>
    <HealthDay day={selected} today={today} metrics={metrics} sleep={nights.find(n => n.wake_day === selected)}
      latestStageDay={series.days.findLast(row => hasSleepStages(row.metrics))?.day} workouts={daily.workouts.filter(w => w.day === selected)}/>
    <details className={s.tools}><summary>查看跨日健康趋势</summary><HealthDashboard series={series}/></details>
  </>}>
    <WatchRecords days={days as DailyWatch[]} workouts={workouts as ActivitySummary[]} page={page} date={date}/>
    <WatchExportBox files={files}/>
  </SleepLog>;
}
