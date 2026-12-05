import Link from "next/link";
import { activityFields,wellnessFields,readableMeasurement,watchValues,type DailyWatch } from "@/lib/watchMetrics";
import type { ActivitySummary } from "@/lib/personalWatch";
import s from "./Personal.module.css";
const sports:Record<string,string>={Run:"跑步",Ride:"骑行",Walk:"步行",Hike:"徒步",Swim:"游泳",Workout:"训练",WeightTraining:"力量训练",VirtualRide:"室内骑行",Yoga:"瑜伽"};
export function WatchRecords({days,workouts,page,date,week}:{week:{steps:number|null;step_days:number;nights:number;workouts:number;distance:number|null};days:DailyWatch[];workouts:ActivitySummary[];page:number;date:string}){
  const path=(p:number)=>"/health?"+new URLSearchParams({page:String(p),...(date?{date}:{})});
  return <section><h2>近七天</h2><dl className={s.measurements}><div><dt>步数 · {week.step_days} 天有数据</dt><dd>{week.steps===null?"暂无":week.steps.toLocaleString()+" 步"}</dd></div>
    <div><dt>收到睡眠</dt><dd>{week.nights} 晚</dd></div><div><dt>收到运动</dt><dd>{week.workouts} 次</dd></div>
    {week.distance!==null&&<div><dt>运动总距离</dt><dd>{readableMeasurement(week.distance,"米")}</dd></div>}</dl><form className={s.watchFilter} action="/health"><label>查看日期 <input type="date" name="date" defaultValue={date}/></label>
    <button className={s.action}>查看</button>{date&&<Link href="/health">全部日期</Link>}</form>
    <h2>每日指标</h2>{days.length?days.slice(0,14).map(row=><div key={row.day} className={s.watchRow}><time>{row.day}</time><dl className={s.measurements}>
      {watchValues(row.metrics,wellnessFields).map(m=><div key={m.key}><dt>{m.label}</dt><dd>{readableMeasurement(m.value,m.unit)}</dd></div>)}</dl><a href={"/api/personal/watch/file?day="+row.day}>每日源数据（JSON）</a></div>)
      :<p>{date?"当天没有收到每日指标。":"还没有收到每日指标。手机同步后，这里会显示有记录的步数、睡眠、心率等数据。"}</p>}
    <h2>运动记录</h2>{workouts.length?workouts.slice(0,14).map(row=><div key={row.activity_id} className={s.watchRow}><strong>{sports[row.kind]||row.kind}</strong>　<time>{row.start_local.replace("T"," ").slice(0,16)}</time>
      <dl className={s.measurements}>{watchValues(row.metrics,activityFields).map(m=><div key={m.key}><dt>{m.label}</dt><dd>{readableMeasurement(m.value,m.unit)}</dd></div>)}</dl>
      <a href={"/api/personal/watch/file?summary="+row.activity_id}>运动源数据（JSON）</a>　{row.file_format?<a href={"/api/personal/watch/file?id="+row.activity_id}>下载运动原始数据（{row.file_format}）</a>:<small>原始数据暂未归档</small>}</div>):<p>{date?"当天没有收到运动记录。":"还没有收到运动记录。"}</p>}
    <nav className={s.watchFilter}>{page>0&&<Link href={path(page-1)}>上一页</Link>}{(days.length>14||workouts.length>14)&&<Link href={path(page+1)}>下一页</Link>}</nav>
  </section>;
}
