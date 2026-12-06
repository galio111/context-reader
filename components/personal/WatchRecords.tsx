import { sportNames } from "@/lib/healthTrends";
import Link from "next/link";
import { activityFields,wellnessFields,readableMeasurement,watchValues,type DailyWatch } from "@/lib/watchMetrics";
import type { ActivitySummary } from "@/lib/personalWatch";
import s from "./Personal.module.css";
export function WatchRecords({days,workouts,page,date}:{days:DailyWatch[];workouts:ActivitySummary[];page:number;date:string}){
  const path=(p:number)=>"/health?"+new URLSearchParams({page:String(p),...(date?{date}:{})});
  return <details id="records" className={s.tools} open={date || page ? true : undefined}><summary>按日期查看健康与运动明细</summary><form className={s.watchFilter} action="/health"><label>查看日期 <input type="date" name="date" defaultValue={date}/></label>
    <button className={s.action}>查看</button>{date&&<Link href="/health#records">全部日期</Link>}</form>
    <h2>每日指标</h2>{days.length?days.slice(0,14).map(row=><div key={row.day} className={s.watchRow}><Link href={"/health?day="+row.day+"#daily"}><time>{row.day}</time></Link><dl className={s.measurements}>
      {watchValues(row.metrics,wellnessFields).map(m=><div key={m.key}><dt>{m.label}</dt><dd>{readableMeasurement(m.value,m.unit)}</dd></div>)}</dl><a href={"/api/personal/watch/file?day="+row.day}>每日源数据（JSON）</a></div>)
      :<p>{date?"当天没有收到每日指标。":"还没有收到每日指标。手机同步后，这里会显示有记录的步数、睡眠、心率等数据。"}</p>}
    <h2>运动记录</h2>{workouts.length?workouts.slice(0,14).map(row=><div key={row.activity_id} className={s.watchRow}><strong>{sportNames[row.kind]||row.kind}</strong>　<time>{row.start_local.replace("T"," ").slice(0,16)}</time>
      <dl className={s.measurements}>{watchValues(row.metrics,activityFields).map(m=><div key={m.key}><dt>{m.label}</dt><dd>{readableMeasurement(m.value,m.unit)}</dd></div>)}</dl>
      <a href={"/api/personal/watch/file?summary="+row.activity_id}>运动源数据（JSON）</a>　{row.file_format?<a href={"/api/personal/watch/file?id="+row.activity_id}>下载运动原始数据（{row.file_format}）</a>:<small>原始数据暂未归档</small>}</div>):<p>{date?"当天没有收到运动记录。":"还没有收到运动记录。"}</p>}
    <nav className={s.watchFilter}>{page>0&&<Link href={path(page-1)}>上一页</Link>}{(days.length>14||workouts.length>14)&&<Link href={path(page+1)}>下一页</Link>}</nav>
  </details>;
}
