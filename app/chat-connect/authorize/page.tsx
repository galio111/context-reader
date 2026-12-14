import { authRequest,categories } from "@/lib/chatOAuth";
import { privateTodoAccess } from "@/lib/privateTodoAccess";
import { redirect } from "next/navigation";
import s from "@/components/personal/Personal.module.css";
export const dynamic="force-dynamic";
export default async function Authorize({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const p=new URLSearchParams();
  for(const [k,v] of Object.entries(await searchParams))if(typeof v==="string")p.set(k,v);
  const a=await privateTodoAccess(false);
  if(a.kind!=="owner")redirect("/login?next="+encodeURIComponent("/chat-connect/authorize?"+p));
  const ok=authRequest(p);
  return <main className={s.page}><section className={s.sheet}><h1>连接普通 ChatGPT</h1>
    {ok?<form className={s.form} method="post" action="/chat-connect/approve">
      <p>选择允许 ChatGPT 在你提问时读取的个人记录。授权有效期为 90 天，可在本站的「数据连接」中随时撤销。</p>
      <input type="hidden" name="request" value={p.toString()}/>
      {Object.entries(categories).map(([key,label])=><label key={key} style={{display:"flex",alignItems:"center",minHeight:44}}>
        <input type="checkbox" name="category" value={key} defaultChecked={key!=="journal" && key!=="experiment"}/>{label}</label>)}
      <button type="submit">允许只读访问</button><a href="/connections">取消并返回</a>
    </form>:<p>连接请求无效。请从 ChatGPT 中重新连接。</p>}</section></main>;
}
