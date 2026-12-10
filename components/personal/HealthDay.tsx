import Link from "next/link";
import { displayValue, hasSleepStages, metricInfo, metricOrder, sportNames, type TrendWorkout } from "@/lib/healthTrends";
import { sleepTime, type SleepRow } from "@/lib/personalSleep";
import { shiftWatchDay, type Metrics } from "@/lib/watchMetrics";
import s from "./HealthDay.module.css";

const stages = [
  {key:"deepSleepMinutes", label:"深睡", color:"deep"},
  {key:"lightSleepMinutes", label:"浅睡", color:"light"},
  {key:"remSleepMinutes", label:"快速眼动（REM）", color:"rem"},
];
const sleepKeys = new Set(["sleepMinutes","sleepScore","sleepQuality",...stages.map(stage=>stage.key)]);
const week = ["一","二","三","四","五","六","日"];
const href = (day:string) => "/health?day="+day+"#daily";
const dateLabel = (day:string) => Number(day.slice(5,7))+"月"+Number(day.slice(8))+"日";

interface Props {
  day:string; today:string; metrics:Metrics; sleep?:SleepRow; workouts:TrendWorkout[]; latestStageDay?:string;
}

export function HealthDay({day,today,metrics,sleep,workouts,latestStageDay}:Props) {
  const weekday = (new Date(day+"T12:00:00Z").getUTCDay()+6)%7;
  const monday = shiftWatchDay(day,-weekday);
  const allStages = stages.every(({key})=>metrics[key]!=null);
  const stageTotal = stages.reduce((sum,{key})=>sum+(metrics[key]??0),0);
  const value = (key:string) => metrics[key]==null ? "未记录" : displayValue(metrics[key],metricInfo(key).unit);
  const other = metricOrder.filter(k=>!sleepKeys.has(k) && k!=="steps" && k!=="restingHR" && metrics[k]!=null);
  return <section id="daily" className={s.daily} aria-label="每日健康">
    <header className={s.header}><h2>每日健康</h2>
      <form action="/health#daily" className={s.picker}><input aria-label="选择健康日期" type="date" name="day" defaultValue={day} key={day} max={today} required/><button>查看</button></form>
    </header>
    <nav className={s.week} aria-label="按日期查看健康记录">
      <Link className={s.arrow} href={href(shiftWatchDay(day,-7))} aria-label="上一周">‹</Link>
      {week.map((label,i)=>{
        const date=shiftWatchDay(monday,i);
        const contents=<><small>周{label}</small><b>{Number(date.slice(8))}</b></>;
        return date>today ? <span key={date} className={s.future}>{contents}</span> :
          <Link key={date} href={href(date)} aria-label={date} aria-current={date===day ? "date":undefined}>{contents}</Link>;
      })}
      {shiftWatchDay(monday,7)<=today ? <Link className={s.arrow} href={href(shiftWatchDay(day,7)>today?today:shiftWatchDay(day,7))} aria-label="下一周">›</Link> : <span aria-hidden className={s.future}>›</span>}
    </nav>
    <h3>{dateLabel(day)} · 周{week[weekday]}</h3>
    <div className={s.panels}><section className={s.night} aria-label="当晚睡眠">
      <h4>当晚睡眠 <small>按醒来日期</small></h4>
      <dl className={s.lead}><div><dt>实睡时长</dt><dd>{value("sleepMinutes")}</dd></div><div><dt>睡眠评分</dt><dd>{value("sleepScore")}</dd></div></dl>
      {sleep?.started_at && sleep.ended_at && <p>入睡 {sleepTime(sleep.started_at)} · 醒来 {sleepTime(sleep.ended_at)}</p>}
      <h5>睡眠阶段</h5>
      {allStages && stageTotal>0 && <div className={s.bar} aria-hidden>{stages.map(({key,color})=><i key={key} data-stage={color} style={{flexGrow:metrics[key]}}/>)}</div>}
      <dl className={s.stageList}>{stages.map(({key,label,color})=><div key={key}><dt><i data-stage={color}/>{label}</dt><dd>{value(key)}</dd></div>)}</dl>
      {!hasSleepStages(metrics) && <p>Intervals.icu 暂未收到这晚的分期时长。
        {latestStageDay && <> <Link href={href(latestStageDay)}>查看最近有分期的记录（{dateLabel(latestStageDay)}）</Link></>}
      </p>}
      {metrics.sleepQuality!=null && <p>睡眠质量 · 来源等级 {metrics.sleepQuality}</p>}
    </section><section className={s.vitals} aria-label="当日身体数据"><h4>当日身体数据</h4>
      <dl className={s.readings}>{["restingHR","steps",...other].map(key=><div key={key}><dt>{metricInfo(key).label}</dt><dd>{value(key)}</dd></div>)}</dl>
      {workouts.length>0 && <><h5>当日运动</h5><ul>{workouts.map((w,i)=><li key={i}>{sportNames[w.kind]||w.kind}{w.metrics.moving_time!=null && " · "+displayValue(w.metrics.moving_time/60,"分钟")}{w.metrics.distance!=null && " · "+displayValue(w.metrics.distance/1000,"公里")}</li>)}</ul></>}
    </section></div>
  </section>;
}
