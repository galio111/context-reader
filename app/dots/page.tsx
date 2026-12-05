import { cookies } from "next/headers";
import Link from "next/link";
import { dotCookie, getPersonalContext, readGrant } from "@/lib/personalContext";
import { journalDates,journalDay } from "@/lib/personalJournalServer";
import { dayText,validDay } from "@/lib/personalJournal";
import { personalSections } from "@/lib/personalSections";
import s from "@/components/personal/Personal.module.css";
export const dynamic="force-dynamic";
const labels={articles:"近期文章",words:"近期生词",reviews:"最近复习",papers:"论文题名",tasks:"待办规则",completions:"完成记录",events:"日程",sleep:"睡眠",diary:"近期日记"};
export default async function Page({searchParams}:{searchParams:Promise<{invalid?:string;day?:string;archive?:string}>}) {
  const [grant,params]=await Promise.all([cookies().then(c=>readGrant(c.get(dotCookie)?.value)),searchParams]);
  if (!grant) return <main className={s.page}><div className={s.login}><span className={s.wordmark}>Context Reader</span><h1>只读摘要</h1>
    <form className={s.form} method="post" action="/dots/session"><label>连接码<input type="password" name="code" autoComplete="current-password" required/></label><button>读取摘要</button>
    {params.invalid&&<p role="alert">连接码无效、已撤销或已过期。</p>}</form></div></main>;
  if(validDay(params.day)) {
    const doc=await journalDay(grant.owner_id,params.day);
    return <main className={s.page}><article className={s.sheet}><Link href="/dots?archive=journal">← 日记目录</Link><h1>{doc.day} 日记</h1>
      <div style={{whiteSpace:"pre-wrap"}}>{doc.revision?dayText(doc):"这一天还没有记录。"}</div></article></main>;
  }
  if(params.archive==="journal"){
    const dates=await journalDates(grant.owner_id);
    return <main className={s.page}><article className={s.sheet}><Link href="/dots">← 个人近况</Link><h1>日记目录</h1>{dates.map(d=><p key={d}><Link prefetch={false} href={"/dots?day="+d}>{d}</Link></p>)}</article></main>;
  }
  const data=await getPersonalContext(grant.owner_id,grant.include_sleep);
  return <main className={s.page}><article className={s.sheet}><span className={s.wordmark}>Context Reader</span><h1>个人近况</h1>
    <p>更新于 <time>{data.asOf}</time>。日期按上海时间。待办规则与完成记录需合并解读。</p>
    {personalSections.flatMap(section=>section.groups.map(key=>data[key]&&<section key={key}><h2>{labels[key]}</h2>
      {key==="diary"?<><Link href="/dots?archive=journal">查看全部日期</Link>{data.diary.map(d=><article key={d.day}><h3><Link prefetch={false} href={d.full}>{d.day} 全文</Link></h3><p style={{whiteSpace:"pre-wrap"}}>{d.text}</p></article>)}</>:
        <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontSize:14}}>{JSON.stringify(data[key],null,2)}</pre>}
    </section>))}</article></main>;
}
