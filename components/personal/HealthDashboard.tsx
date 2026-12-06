"use client";
import { useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { displayValue, metricInfo, metricOrder, periods, sportNames, trendPeriod, type HealthSeries, type Period } from "@/lib/healthTrends";
import type { DailyWatch } from "@/lib/watchMetrics";
import s from "./HealthDashboard.module.css";

const primary = ["sleepMinutes","steps","restingHR"];
const shortDate = (day:string) => Number(day.slice(5,7))+"月"+Number(day.slice(8))+"日";
function compact(value:number) {return value.toLocaleString("zh-CN",{maximumFractionDigits:1});}
function palette(key:string) {return key.toLowerCase().includes("sleep") ? "sleep" : key==="steps" ? "steps" : "pulse";}

function DailyChart({days, metric}:{days:DailyWatch[];metric:string}) {
  const {label,unit} = metricInfo(metric);
  const [hover,setHover] = useState<number|null>(null);
  const values = days.map(d => d.metrics[metric] ?? null);
  const measured = values.filter((v):v is number => v!==null);
  if (!measured.length) return <p className={s.empty}>这段时间还没有{label}记录。</p>;
  const selected = hover ?? values.findLastIndex(v => v!==null);
  const bars = ["steps","sleepMinutes","deepSleepMinutes","lightSleepMinutes","remSleepMinutes","ActiveEnergy","RestingEnergy","floorsClimbed"].includes(metric);
  const asHours = unit === "分钟";
  const display = (n:number) => asHours ? n/60 : n;
  const low = display(Math.min(...measured)), high = display(Math.max(...measured));
  const step = (high - (bars?Math.min(0,low):low) || Math.abs(high)*.1 || 2)/3;
  const magnitude = Math.pow(10,Math.floor(Math.log10(step)));
  const tick = ([1,2,2.5,5,10].find(x => x*magnitude>=step) ?? 10)*magnitude;
  let floor = bars ? Math.min(0,Math.floor(low/tick)*tick) : Math.floor(low/tick)*tick;
  let ceiling = Math.ceil(high/tick)*tick;
  if (ceiling===floor) { ceiling+=tick; if (!bars) floor-=tick; }
  const ticks = Array.from({length:Math.round((ceiling-floor)/tick)+1},(_,i) => ceiling-i*tick);
  const W=640,H=148,top=6,bottom=H-5;
  const x=(i:number)=>(i+.5)*W/days.length;
  const y=(v:number)=>bottom-(display(v)-floor)/(ceiling-floor)*(bottom-top);
  const width=Math.min(40,W/days.length*.61);
  const value=values[selected];
  function point(e:PointerEvent<HTMLDivElement>) {
    const box=e.currentTarget.getBoundingClientRect();
    setHover(Math.max(0,Math.min(days.length-1,Math.floor((e.clientX-box.left)/box.width*days.length))));
  }
  function keys(e:KeyboardEvent<HTMLDivElement>) {
    const next = {ArrowLeft:selected-1,ArrowRight:selected+1,Home:0,End:days.length-1}[e.key];
    if (next!==undefined) {e.preventDefault();setHover(Math.max(0,Math.min(days.length-1,next)));}
  }
  const line=values.map((v,i)=>v===null?"":((i===0 || values[i-1]===null)?"M":"L")+x(i)+" "+y(v)).join(" ");
  const selectedText=shortDate(days[selected].day)+" · "+(value===null?"未记录":displayValue(value,unit));
  return <div className={s.chartWrap}>
    <div className={s.chartMeta}><span>{asHours?"小时":unit}</span><output>{selectedText}</output></div>
    <div className={s.plotRow}><div className={s.axisY} aria-hidden>{ticks.map((v,i)=><span key={i} style={{top:(top+(bottom-top)*i/(ticks.length-1))/H*100+"%"}}>{compact(v)}</span>)}</div>
      <div className={s.plot} role="slider" aria-label={label+"，左右方向键查看日期"} aria-valuemin={1} aria-valuemax={days.length} aria-valuenow={selected+1} aria-valuetext={selectedText} tabIndex={0}
        onKeyDown={keys} onPointerDown={point} onPointerMove={e=>{if(e.pointerType==="mouse"||e.buttons)point(e);}}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {ticks.map((_,i)=><line className={s.gridLine} key={i} x1={0} x2={W} y1={top+(bottom-top)*i/(ticks.length-1)} y2={top+(bottom-top)*i/(ticks.length-1)}/>)}
          <line className={s.cursor} x1={x(selected)} x2={x(selected)} y1={0} y2={H}/>
          {!bars && <path d={line} className={s.line}/>}
          {values.map((v,i)=>v===null?<line key={i} className={s.missing} x1={x(i)-3} x2={x(i)+3} y1={bottom} y2={bottom}/>:
            bars?<rect className={s.bar} data-selected={i===selected} key={i} x={x(i)-width/2} width={width} rx={3} y={Math.min(y(0),y(v))-Number(v===0)} height={Math.max(2,Math.abs(y(0)-y(v)))}/>:
            <circle key={i} cx={x(i)} cy={y(v)} r={i===selected?4.7:3.4} className={s.dot}/>)}
        </svg>
      </div></div>
    <div className={s.axisX} aria-hidden>{[0,Math.floor((days.length-1)/2),days.length-1].map(i=><span key={i}>{shortDate(days[i].day)}</span>)}</div>
  </div>;
}

export function HealthDashboard({series}:{series:HealthSeries}) {
  const [period,setPeriod]=useState<Period>(7);
  const [metric,setMetric]=useState(() => metricOrder.find(key => series.days.slice(-7).some(d => Object.hasOwn(d.metrics,key))) ?? "sleepMinutes");
  const report=trendPeriod(series,period), days=series.days.slice(-period);
  const extra=metricOrder.filter(k=>!primary.includes(k) && series.days.some(d=>Object.hasOwn(d.metrics,k)));
  const info=metricInfo(metric), stats=report.metrics.find(m=>m.key===metric);
  const observed=days.filter(d=>Object.hasOwn(d.metrics,metric));
  const latest=observed.at(-1), current=stats?.current, previous=stats?.previous;
  const representative=info.isGrade ? latest?.metrics[metric] : current?.mean;
  const change=stats?.changeInMean;
  const sessions=report.workouts.current;
  const kinds=Object.entries(sessions.byType).sort((a,b)=>b[1]-a[1]);
  return <section className={s.dashboard} aria-label="健康趋势">
    <header className={s.periodHeader}><div><h2>健康趋势</h2><p>{report.period.from} 至 {report.period.through} · 上海时间</p></div>
      <div className={s.segment} role="group" aria-label="统计时间范围">{periods.map(n=><button type="button" key={n} aria-pressed={period===n} onClick={()=>setPeriod(n)}>近 {n} 天</button>)}</div></header>
    <div className={s.metrics} role="group" aria-label="选择趋势指标">{primary.map(k=>{
      const m=report.metrics.find(item=>item.key===k),def=metricInfo(k);
      return <button type="button" key={k} data-palette={palette(k)} className={s.metric} aria-pressed={metric===k} onClick={()=>setMetric(k)}>
        <span className={s.metricLabel}><i aria-hidden/>{def.label==="步数"?"每日步数":def.label}</span>
        <strong>{m?.current.mean!=null?displayValue(m.current.mean,def.unit):"暂无记录"}</strong><small>日均 · {m?.current.observedDays??0}/{period} 天有数据</small>
      </button>;})}</div>
    <section className={s.trend} data-palette={palette(metric)} aria-label={info.label+"趋势"}>
      <div className={s.trendHeader}><h3>{info.label}趋势</h3>{extra.length>0&&<label>更多指标 <select aria-label="选择图表指标" value={metric} onChange={e=>setMetric(e.target.value)}>
        {[...primary,...extra].map(k=><option key={k} value={k}>{metricInfo(k).label}</option>)}</select></label>}</div>
      <div className={s.trendBody}><div><DailyChart key={metric+period} days={days} metric={metric}/></div>
        <aside className={s.summary}><span>{info.isGrade?"最近一次记录":"本期日均"}</span><strong>{representative!=null?displayValue(representative,info.unit):"暂无记录"}</strong>
          {info.isGrade?<p>{latest?shortDate(latest.day)+"的来源等级。":"本期暂无等级记录。"}</p>:<p>{change!=null?change===0?"与上期日均持平。":"比上期日均"+(change>0?"多 ":"少 ")+displayValue(Math.abs(change),info.unit)+"。":"本期或上期缺少读数，暂无可比均值。"}</p>}
          {!info.isGrade && previous?.mean!=null && <p className={s.prior}>上期日均 {displayValue(previous.mean,info.unit)}</p>}
          <small>本期 {observed.length}/{period} 天 · 上期 {previous?.observedDays??0}/{period} 天有数据</small>
        </aside></div>
      <details className={s.values}><summary>逐日数值</summary><table><caption>{info.label} · {report.period.from} 至 {report.period.through}</caption><thead><tr><th>日期</th><th>{info.label}</th></tr></thead><tbody>
        {days.slice().reverse().map(d=><tr key={d.day}><td>{d.day}</td><td>{d.metrics[metric]===undefined?"未记录":displayValue(d.metrics[metric],info.unit)}</td></tr>)}
      </tbody></table></details><p className={s.foot}>短横线表示当天缺少读数。均值只计算有记录的日期，今天的数据仍可能更新。</p>
    </section>
    <section className={s.sports}><div><h3>运动概览</h3><p>{sessions.recordedActivities? "本期收到 "+sessions.recordedActivities+" 次运动记录":"本期还没有同步到运动记录"}</p></div>
      {sessions.recordedActivities>0&&<div className={s.sportContent}>{kinds.map(([kind,count])=><div className={s.sportRow} key={kind}><span>{sportNames[kind]||kind}</span><i style={{"--share":count/kinds[0][1]*100+"%"} as CSSProperties}/><b>{count} 次</b></div>)}
        <p>{sessions.movingMinutes.value!=null && <>累计 {displayValue(sessions.movingMinutes.value,"分钟")}（{sessions.movingMinutes.measuredActivities} 次有时长） </>}{sessions.distanceKm.value!=null&&<> · {displayValue(sessions.distanceKm.value,"公里")}（{sessions.distanceKm.measuredActivities} 次有距离）</>}</p>
      </div>}</section>
  </section>;
}
