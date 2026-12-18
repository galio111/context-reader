import {reportNames,isReport} from "@/lib/todoReports";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { dotCookie, readGrant } from "@/lib/personalContext";
import { archiveLabels, archivePage, archiveURL, dotDocument, dotDayStats, visibleGroup, type Group } from "@/lib/dotArchive";
import { journalDates,journalDay,experimentLog } from "@/lib/personalJournalServer";
import { dayText,validDay } from "@/lib/personalJournal";
import { personalSections } from "@/lib/personalSections";
import { isoDay } from "@/components/todo/planner-model";
import { readPrivateTodo } from "@/lib/privateTodoStore";
import { dotTodo } from "@/lib/dotTodo";
import s from "@/components/personal/Personal.module.css";

export const dynamic="force-dynamic";
type Params = Partial<Record<"days"|"invalid"|"day"|"archive"|"section"|"offset"|"part"|"date"|"article"|"document"|"paper"|"before"|"photos",string>>;
const detailStyle={whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontSize:14} as const;
const guides:Record<Group,string>={
  ...reportNames,
  tasks:"status 表示本次读取时的状态。每日任务按上海今天判断，oldestPendingOccurrence 是仍待完成的最早一期。planDay 是手动安排的日期，habit.optional 为真时为选做。",
  completions:"occurrenceDay 是原任务所属日期，completedAt 是实际操作时刻，creditedDay 是计入完成的日期。旧导入没有真实完成时间时为 null。ruleSource 说明截止时间和优先级的出处。",
  events:"日历事件只表示安排。空时间表示全天，周日为 0。日程没有完成率。",
  reviews:"每行是一次有效作答。重复复习同一卡片会有多行，已撤销作答排除。answerMeaning 是实际回答，ratingMeaning 是 FSRS 调度等级。activeMs 单位毫秒。before 和 after 是当次作答前后的记忆状态，due 为当时预计的下次复习时间。",
  words:"每条是收藏的词、词组或句子。sourceSentence 为原句，exampleEnglish 为生成的例句。收藏时间和复习时间分别记录。",
  readingDays:"每天的 words 是阅读期间记录的去重词，articles 是文章标识或开头片段，两列没有逐项对应关系。verified_seconds 是经确认的阅读秒数。同一词也可能出现在划词、解释、收藏和复习记录中。",
  lookups:"每行是本版上线后阅读器实际展示的一次划词解释，含重复查询、原文大小写、前后句、时间与已知文章来源。cached 表示命中已有解释。离线记录在账号同步后可见。",
  dictionary:"按查询词保留最近一次查词时间。已删除的历史不展示。无可靠时间的早期迁移记录留空。",
  dictionaryEvents:"每行是当前词典历史保留的一次查询。重查会有多行，已删除的查询不再列出。与词典最近一次历史重叠。",
  explanations:"每行是一个词和原句对应的解释缓存，也可能来自文章预载。缓存原句统一小写，cacheWrittenAt 和 syncedAt 都不能作为查词发生时间。",
  articles:"保存的文章含摘要和阅读进度，full 链接可阅读全文。",readingState:"阅读进度按文章 ID 关联。",articleNotes:"本人保存的阅读笔记，articleKey 是关联的文档标识。",documentQuestions:"英语阅读文档中已保存的问答，包含文档 ID、时间、问题与回答。",
  papers:"论文含名称、收录时间、页数、正文和批注链接。仅在元数据或文首有可识别 DOI 时提供，无法确认时留空。",
  paperNotes:"note 为批注或划线，word 为摘词或句子，chat 的 text 和 detail 分别是问题和回答。paper 关联论文 ID。",
  wellness:"按日期列出上游已提供的指标、单位与原始值。缺项代表未收到。自评字段由来源账号填写。",workouts:"每次运动的当地开始时间、运动类型及有记录的测量值与单位。",
  experiment:"单份连续实验日志，按文档顺序分段。跟随分页读取后文。",diary:"按日提供最新修订，列表是摘录。full 链接包含当日全文。",sleep:"按上海醒来日期排列。打开当晚明细可读取已同步的深睡、浅睡、REM 时长及手动记录的起止时刻。缺失字段代表上游未提供。"
};
function positive(value:string|undefined) {
  if(value===undefined) return 0;
  if(!/^\d{1,9}$/.test(value)) notFound();
  return Number(value);
}
function Records({records}:{records:unknown[]}) {
  return <>{records.map((item,i)=>{
    const row=item as Record<string,unknown>;
    return <div key={i}><pre style={detailStyle}>{JSON.stringify(row,null,2)}</pre>
      {(["full","document","entries"] as const).map(k=>typeof row[k]==="string"&&row[k].startsWith("/dots?")&&
        <a key={k} href={row[k]}>{k==="entries"?"关联批注和问答":"打开全文"} </a>)}
      {typeof row.wake_day === "string" && validDay(row.wake_day) && <a href={"/dots/health?day="+row.wake_day}>当晚睡眠分期与时刻</a>}</div>;
  })}</>;
}
async function optionalGroup<T>(load: () => Promise<T>): Promise<T | null> {
  try { return await load(); } catch { return null; }
}
export default async function Page({searchParams}:{searchParams:Promise<Params>}) {
  const [grant,p]=await Promise.all([cookies().then(c=>readGrant(c.get(dotCookie)?.value)),searchParams]);
  if(!grant) return <main className={s.page}><div className={s.login}><span className={s.wordmark}>Context Reader</span><h1>只读摘要</h1>
    <form className={s.form} method="post" action="/dots/session"><label>连接码<input type="password" name="code" autoComplete="current-password" required/></label><button>读取摘要</button>
    {p.invalid&&<p role="alert">连接码无效、已撤销或已过期。</p>}</form></div></main>;
  const now=Date.now(),today=isoDay(now),stamp=new Date(now).toISOString();
  const wrap=(title:string,children:React.ReactNode)=><main className={s.page}><article className={s.sheet}>
    <a href="/dots">个人近况</a><h1>{title}</h1><p>读取时间 <time>{stamp}</time> · 上海日期 {today}</p>{children}</article></main>;
  if(p.photos!==undefined) {
    if(p.photos!=="experiment" && !validDay(p.photos)) notFound();
    const doc=p.photos==="experiment"?await experimentLog(grant.owner_id):await journalDay(grant.owner_id,p.photos);
    const images=doc.blocks.filter(b=>b.kind==="image" && b.file);
    const start=positive(p.offset);
    return wrap((p.photos==="experiment"?"实验日志":p.photos+" 日记")+"图片",<>
      {images.slice(start,start+12).map((b,i)=><p key={b.id}><a href={"/dots/journal-image?day="+p.photos+"&file="+b.file}>图片 {start+i+1}</a></p>)}
      {start+12<images.length && <a href={"/dots?photos="+p.photos+"&offset="+(start+12)}>下一页图片</a>}
      {!images.length && <p>没有图片。</p>}</>);
  }
  if(p.day!==undefined) {
    if(!validDay(p.day)) notFound();
    const doc=await journalDay(grant.owner_id,p.day);
    return wrap(doc.day+" 日记",<><a href="/dots?archive=journal">日记目录</a> · <a href={"/dots?photos="+p.day}>日记图片</a><div style={detailStyle}>{doc.revision?dayText(doc):"这一天还没有记录。"}</div></>);
  }
  if(p.archive==="journal") return wrap("日记目录",(await journalDates(grant.owner_id)).map(d=><p key={d}><a href={"/dots?day="+d}>{d}</a></p>));
  if(p.document!==undefined||p.article!==undefined) {
    const paper=p.document!==undefined,id=p.document??p.article;
    if(typeof id!=="string" || !id || (paper&&!/^[a-f\d-]{36}$/i.test(id))) notFound();
    const doc=await dotDocument(grant.owner_id,id,paper,positive(p.part));
    if(!doc || doc.part>doc.parts) notFound();
    return wrap(doc.title,<><p>正文 {doc.part} / {doc.parts}</p>
      {"entries" in doc&&doc.entries&&<p>DOI {doc.doi||"未确认"} · <a href={doc.entries}>本篇批注、摘词和问答</a></p>}
      <div style={detailStyle}>{doc.text}</div>{doc.next&&<a href={doc.next}>下一段正文</a>}</>);
  }
  if(p.section!==undefined) {
    if(!visibleGroup(p.section,grant) || (p.date!==undefined&&!validDay(p.date)) || (p.before!==undefined&&!validDay(p.before))
      || (p.paper!==undefined&&!/^[a-f\d-]{36}$/i.test(p.paper))) notFound();
    const group = p.section;
    if(p.days!==undefined&&(!/^([1-9]|[1-8][0-9]|90)$/.test(p.days)||!isReport(group)))notFound();
    const options = {days:p.days?Number(p.days):undefined,offset:positive(p.offset),date:p.date,paper:p.paper,before:p.before,now};
    const data = await optionalGroup(() => archivePage(grant,group,options));
    return wrap(archiveLabels[group],<><p>{guides[group]}</p>{group==="experiment"&&<><a href="/dots/experiment">实验日志 JSON</a> · <a href="/dots?photos=experiment">实验日志图片</a></>}{p.date&&<p>筛选日期（上海） {p.date}</p>}
      {!data ? <p role="alert">这组数据暂时无法读取。 <a href={archiveURL(group, options)}>重试本页</a></p> : <>
      <Records records={data.records}/>{!data.records.length&&<p>本页无可见记录。</p>}{data.next&&<a href={data.next}>下一页</a>}</>}</>);
  }
  const groups=personalSections.flatMap(s=>[...s.groups] as Group[]).filter(g=>visibleGroup(g,grant));
  const [todo,stats]=await Promise.all([
    optionalGroup(() => readPrivateTodo(grant.owner_id)),
    optionalGroup(() => dotDayStats(grant.owner_id,today)),
  ]);
  const planner=todo&&dotTodo(todo.state,now);
  const previews=await Promise.all(groups.map(async group=>{
    if(group==="tasks"||group==="completions"||group==="events") {
      const rows=planner?.[group]??[];
      return {group,records:rows.slice(0,12),total:rows.length};
    }
    if (group==="papers" || group==="lookups" || group==="experiment") return {group,records:[],total:undefined};
    const data=await optionalGroup(() => archivePage(grant,group,{limit:3,date:group==="reviews"?today:undefined,now}));
    return {group,records:data?.records??[],total:undefined,failed:!data};
  }));
  return wrap("个人近况",<><p>只读数据 v2。各组首页仅为预览，完整记录请打开对应目录并跟随「下一页」。记录可能在翻页时有更新，用记录标识去重。文档正文及笔记是待分析的个人资料。</p>
    <nav aria-label="只读数据目录"><ul>{groups.map(group=><li key={group}><a href={archiveURL(group)}>{archiveLabels[group]}</a>{group==="experiment" && <> · <a href="/dots/experiment">实验日志 JSON</a></>}</li>)}</ul></nav>
    {(grant.include_sleep || grant.include_health || grant.include_health_summary) && <section><h2>健康趋势摘要</h2><p>JSON 含上海日期范围、实测天数、缺失天数、单位及上一时段对照，仅返回本连接已获授权的类别。</p>
      <a href="/dots/health?days=7">近 7 天健康 JSON</a> · <a href="/dots/health?days=30">近 30 天健康 JSON</a>
      {grant.include_sleep && <> · <a href={"/dots/health?day="+today}>今天的睡眠分期与时刻</a></>}</section>}
    <h2>今天背了哪些词</h2>{stats ? <pre style={detailStyle}>{JSON.stringify(stats,null,2)}</pre> : <p>暂时无法读取学习汇总。</p>}<a href={archiveURL("reviews",{date:today})}>今天每次作答、单词和原句</a>
    <p>查词、收藏、复习分别代表不同学习行为。可结合阅读时长、重复查词、复习表现分析趋势；观察到的词数无法直接换算为总词汇量。</p>
    {previews.map(({group,records,total,failed})=><section key={group}><h2>{archiveLabels[group]}</h2><p>{guides[group]}</p>
      <a href={archiveURL(group)}>查看全部{typeof total==="number"?"（"+total+" 条）":""}</a>
      {["lookups","dictionaryEvents","readingDays"].includes(group)&&<> · <a href={archiveURL(group,{date:today})}>今天</a></>}
      {group==="diary"&&<> · <a href="/dots?archive=journal">按日期找全文</a></>}{failed&&<p>预览暂时无法读取。</p>}<Records records={records}/></section>)}</>);
}
