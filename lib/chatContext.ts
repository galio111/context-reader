import {isReport} from "./todoReports";
import "server-only";
import { archivePage,dotDayStats } from "./dotArchive";
import { dotHealthReport } from "./dotHealth";
import { recentSleep } from "./personalContext";
import { sleepConnectionStatus } from "./intervalsSleepServer";
import { readHealthSeries } from "./healthTrendServer";
import { metricInfo,shanghaiDay } from "./healthTrends";
import { dayText,validDay } from "./personalJournal";
import { journalDay } from "./personalJournalServer";
import { shiftWatchDay } from "./watchMetrics";
import type { Category } from "./chatOAuth";

export const sections={today_overview:"todo",upcoming_tasks:"todo",overdue_tasks:"todo",project_progress:"todo",habit_summary:"todo",weekly_review:"todo",workload_forecast:"todo",wishes:"todo",ideas:"todo",task_history:"todo",health_day:"health",health_7_days:"health",health_30_days:"health",tasks:"todo",completions:"todo",events:"todo",study_day:"study",journal_day:"journal",experiment_log:"experiment"} as const;
export async function chatContext(owner:string,allowed:Category[],args:Record<string,unknown>,now=new Date()){
  const section=args.section;
  if(typeof section!=="string"||!Object.hasOwn(sections,section))throw new RangeError("请选择支持的资料类型。");
  if(!allowed.includes(sections[section as keyof typeof sections]))throw new RangeError("本站授权未包含此类资料。");
  const day=args.day??shanghaiDay(now),offset=args.offset??0;
  if(!validDay(day)||typeof offset!=="number"||!Number.isInteger(offset)||offset<0||offset>1000000)throw new RangeError("日期或分页参数无效。");
  const meta={retrievedAt:now.toISOString(),timeZone:"Asia/Shanghai",section};
  const grant={owner_id:owner,include_sleep:true,include_health:true};
  if(section==="experiment_log"){
    if(args.day!==undefined)throw new RangeError("实验日志为连续文档，请省略日期，按 offset 翻页。");
    const page=await archivePage(grant,"experiment",{offset,limit:1});
    const record=page.records[0] as {text:string;revision:number;part:number;parts:number}|undefined;
    return {...meta,recorded:!!record,text:record?.text??"",revision:record?.revision,part:record?.part,parts:record?.parts,
      nextOffset:page.next?offset+1:null,url:"https://context-reader.com/experiment"};
  }
  if(section==="health_day"){
    const nights=recentSleep(owner,1,shiftWatchDay(day,1),day);
    const [series,sleep,status]=await Promise.all([readHealthSeries(owner,day,1,{sleep:true,health:true},nights),nights,sleepConnectionStatus(owner)]);
    const measurements=Object.entries(series.days[0].metrics).map(([key,value])=>({...metricInfo(key),value}));
    const measurementSummary = measurements.length
      ? measurements.map(({label, value, unit}) => `${label} ${value} ${unit}`.trim()).join("；")
      : "当天暂无已同步的测量值。";
    return {...meta,day,measurementSummary,measurements,sleep:sleep[0]??null,recordedWorkouts:series.workouts,lastSourceCheck:status,source:"Intervals.icu / 本人睡眠记录；缺测值省略",url:"https://context-reader.com/health?day="+day};
  }
  if(section==="health_7_days"||section==="health_30_days"){
    const end=args.day?new Date(day+"T12:00:00+08:00"):now;
    const [summary,status]=await Promise.all([dotHealthReport(grant,section==="health_7_days"?7:30,end),sleepConnectionStatus(owner)]);
    return {...meta,summary,lastSourceCheck:status,url:"https://context-reader.com/health"};
  }
  if(isReport(section)||section==="tasks"||section==="completions"||section==="events"){
    const days=args.days??7;
    if(typeof days!=="number"||!Number.isInteger(days)||days<1||days>90)throw new RangeError("天数无效。");
    const list=await archivePage(grant,section,{days,offset,limit:40,now:+now});
    return {...meta,records:list.records,nextOffset:list.next?offset+40:null,url:"https://context-reader.com/todo"};
  }
  if(section==="study_day"){
    const stats=await dotDayStats(owner,day);
    return {...meta,...stats,reviewedItems:stats.reviewedItems.slice(offset,offset+60),nextOffset:stats.reviewedItems.length>offset+60?offset+60:null,url:"https://context-reader.com/study"};
  }
  const doc=await journalDay(owner,day),text=dayText(doc);
  return {...meta,day,recorded:doc.revision>0,text:text.slice(offset,offset+6000),nextOffset:text.length>offset+6000?offset+6000:null,url:"https://context-reader.com/journal?day="+day};
}
