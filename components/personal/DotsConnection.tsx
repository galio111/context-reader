"use client";
import Link from "next/link";
import { useState } from "react";
import s from "./Personal.module.css";
type Grant={expires_at:string; include_sleep:boolean;include_health:boolean;include_health_summary:boolean};
export function DotsConnection({current,chatConnected}:{current:Grant|null;chatConnected?:boolean}) {
  const [grant,setGrant]=useState(current),[sleep,setSleep]=useState(current?.include_sleep || false);
  const [healthScope,setHealthScope]=useState(current?.include_health ? "details" : current?.include_health_summary ? "summary" : "off");
  const [token,setToken]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  async function change(revoke=false,update=false) {
    setBusy(true);setMessage("");
    try {
      const r=await fetch("/api/personal/connection",{method:revoke?"DELETE":update?"PATCH":"POST",headers:{"Content-Type":"application/json"},body:revoke?undefined:JSON.stringify({includeSleep:sleep,includeHealth:healthScope==="details",includeHealthSummary:healthScope!=="off"})});
      if(!r.ok) throw Error();
      const data=await r.json();if(!update)setToken(data.token||"");setGrant(revoke?null:{expires_at:data.expires,include_sleep:sleep,include_health:healthScope==="details",include_health_summary:healthScope!=="off"});
      setMessage(revoke?"已撤销，原连接已失效。":update?"分享范围已保存，原连接码继续使用。":"请在 Dot 的私密登录窗口输入连接码。");
    }catch{setMessage("操作未完成，请重试。");}finally{setBusy(false);}
  }
  return <main className={s.page}><section className={s.sheet}><Link href="/" prefetch={true}>← 返回首页</Link><h1>Dots 数据连接</h1>
    <p>让你的 Dot 读取保存的文章、查词原句、生词、每次复习的表现、论文与批注、待办完成历史、日程、日记和实验日志正文。连接有效期为 90 天。</p>
    <p>{grant?"当前授权至 "+new Date(grant.expires_at).toLocaleDateString("zh-CN",{timeZone:"Asia/Shanghai"})+ "。睡眠记录"+(grant.include_sleep?"已分享":"未分享")+"，其他健康数据"+(grant.include_health?"已分享趋势和逐日明细。":grant.include_health_summary?"仅分享趋势摘要。":"未分享。"):"尚未授权。"}</p>
    <div className={s.form}><label style={{display:"block"}}><input type="checkbox" checked={sleep} onChange={e=>setSleep(e.target.checked)}/> 同时分享睡眠记录</label>
    <label>其他健康数据<select value={healthScope} onChange={e=>setHealthScope(e.target.value)}>
      <option value="off">不分享</option><option value="summary">仅近 7 / 30 天趋势摘要</option><option value="details">趋势、逐日指标和每次运动摘要</option>
    </select></label><p>Dot 读取带单位和记录天数的结构化数据。运动路线和原始文件仅本人可见。</p>
    {grant&&<button disabled={busy} onClick={()=>change(false,true)}>保存分享范围</button>}
    <button disabled={busy} onClick={()=>change()}>{grant?"替换连接码并使旧码失效":"生成只读连接码"}</button>
    {grant&&<button disabled={busy} onClick={()=>change(true)}>撤销连接</button>}
    {token&&<label>一次显示的连接码<output>{token}</output><button onClick={()=>navigator.clipboard.writeText(token).then(()=>setMessage("连接码已复制。")).catch(()=>setMessage("请选中连接码复制。"))}>复制连接码</button></label>}
    <p role="status">{message}</p></div><h2>交给你的 Dot</h2><p>请在回答与我个人记录有关的问题前，重新打开 https://context-reader.com/dots，按问题查看对应专区、日期和后续页，并注明读取时间。第一次访问时向我请求私密登录。需要固定巡检时，请按我指定的上海时间建任务，并确认已保存。</p><h2>普通 ChatGPT 的只读连接</h2><p>服务器地址 https://context-reader.com/mcp。使用 OAuth 在本站选择分享范围。</p>
    {chatConnected?<form method="post" action="/chat-connect/revoke"><button className={s.action}>撤销普通 ChatGPT 的访问</button></form>:<p>暂无有效的 ChatGPT 授权。</p>}</section></main>;
}
