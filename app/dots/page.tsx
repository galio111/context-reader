import { cookies } from "next/headers";
import { dotCookie, getPersonalContext, readGrant } from "@/lib/personalContext";
import s from "@/components/personal/Personal.module.css";
export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{invalid?:string}>}) {
  const grant=await readGrant((await cookies()).get(dotCookie)?.value);
  if (!grant) return <main className={s.page}><div className={s.login}><span className={s.wordmark}>Context Reader</span><h1>只读摘要</h1>
    <form className={s.form} method="post" action="/dots/session"><label>连接码<input type="password" name="code" autoComplete="current-password" required/></label><button>读取摘要</button>
    {(await searchParams).invalid&&<p role="alert">连接码无效、已撤销或已过期。</p>}</form></div></main>;
  const data=await getPersonalContext(grant.owner_id,grant.include_sleep);
  return <main className={s.page}><article className={s.sheet}><span className={s.wordmark}>Context Reader</span><h1>个人近况</h1>
    <p>更新于 <time>{data.asOf}</time>。日期按上海时间。以下各组都是有上限的近期记录，待办规则和完成记录需合并解读。</p>
    {Object.entries({近期文章:data.articles,近期生词:data.words,最近复习:data.reviews,论文题名:data.papers,待办规则:data.tasks,完成记录:data.completions,日程:data.events,...(data.sleep?{睡眠:data.sleep}:{})}).map(([title,records])=>
    <section key={title}><h2>{title}</h2><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontSize:14}}>{JSON.stringify(records,null,2)}</pre></section>)}</article></main>;
}
