// The template is public, immutable, and contains no user records. The host
// supplies the result of the already-authorized call to its sandboxed frame.
export const cardUri = "ui://widget/context-reader-result-v1.html";
export const cardResource = {
  uri: cardUri,
  name: "context-reader-result",
  title: "个人站查询结果",
  mimeType: "text/html;profile=mcp-app",
};
export const cardMetadata = {
  ui: { prefersBorder: true, csp: { connectDomains: [], resourceDomains: [] } },
};
export const cardHtml = `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{color-scheme:light dark;font:15px/1.5 system-ui,sans-serif;color:CanvasText;background:Canvas}
body{margin:0;padding:16px}h2{font-size:18px;margin:0 0 8px}p{margin:5px 0;white-space:pre-wrap;overflow-wrap:anywhere}
small{display:block;margin-top:12px;color:GrayText}li{overflow-wrap:anywhere}summary{cursor:pointer;padding:6px 0}ul{margin:4px 0;padding-left:1.3em}
</style><main aria-live="polite"><h2>个人站查询结果</h2><div id="result">等待读取结果…</div><small></small></main>
<script>
const labels = {
  health_day: "每日健康与睡眠", health_7_days: "近 7 天健康记录", health_30_days: "近 30 天健康记录",
  today_overview:"今日概览", upcoming_tasks:"近期任务", overdue_tasks:"逾期任务", project_progress:"项目进度", habit_summary:"习惯统计",
  weekly_review:"周回顾", workload_forecast:"工作量预测", wishes:"心愿清单", ideas:"灵感池", task_history:"任务变更",
  tasks: "待办事项", completions: "完成记录", events: "日程", study_day: "每日学习", journal_day: "每日日记", experiment_log: "实验日志",
};
const root = document.querySelector("#result");
function append(tag, text, parent = root) {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
  return element;
}
function disclosure(label) {
  const details = append("details", "");
  append("summary", label, details);
  return details;
}
function render(data) {
  if (!data || !Object.hasOwn(labels, data.section)) return;
  document.querySelector("h2").textContent = labels[data.section];
  root.replaceChildren();
  const day = data.day || data.shanghaiDay;
  if (day) append("p", day);
  if (data.section === "study_day") {
    append("p", "复习 "+data.distinctCards+" 张，共 "+data.validReviewAttempts+" 次");
  } else if (data.section === "health_day") {
    const metrics = data.measurements || [];
    append("p", "已同步 "+metrics.length+" 项健康指标");
    if (metrics.some(item => item.key === "deepSleepMinutes")) append("p", "有深睡记录");
    if (metrics.length || data.sleep?.asleep_minutes != null) {
      const list = append("ul", "", disclosure("查看当晚明细"));
      for (const item of metrics) append("li", item.label+"　"+item.value+" "+(item.unit||""), list);
      if (data.sleep?.asleep_minutes != null && !metrics.some(item => item.key === "sleepMinutes")) {
        append("li", "睡眠　"+data.sleep.asleep_minutes+" 分钟", list);
      }
    }
  } else if (data.section === "experiment_log") {
    append("p", data.recorded ? "第 "+data.part+" / "+data.parts+" 段" : "本页没有实验记录。");
    if (data.text) append("p", data.text, disclosure("查看本次读取的正文"));
  } else if (data.section === "journal_day") {
    append("p", data.recorded ? "当天有日记记录。" : "当天没有日记记录。");
    if (data.text) append("p", data.text, disclosure("查看本次读取的正文"));
  } else if (Array.isArray(data.records)) {
    append("p", "本次读取 "+data.records.length+" 条记录");
    const titles = data.records.map(item => item.title || item.taskTitle || item.name).filter(title => typeof title === "string");
    if (titles.length) {
      const list = append("ul", "", disclosure("查看记录"));
      for (const title of titles) append("li", title, list);
    }
  } else if (data.summary) {
    const period = data.summary.period;
    if (period) append("p", period.from+" 至 "+period.through);
    const metrics = (data.summary.metrics || []).filter(item => item.current.mean != null);
    append("p", "有 "+metrics.length+" 项指标可计算平均值");
    if (metrics.length) {
      const list = append("ul", "", disclosure("查看各项平均值"));
      for (const item of metrics) {
        append("li", item.label+"　"+Number(item.current.mean.toFixed(1))+" "+(item.unit||"")+"（"+item.current.observedDays+" 天有记录）", list);
      }
    }
  }
  const read = new Date(data.retrievedAt);
  document.querySelector("small").textContent = Number.isFinite(+read)
    ? "个人站读取时间　"+read.toLocaleString("zh-CN", {timeZone:"Asia/Shanghai",hour12:false})+"（北京时间）" : "";
}
function receive(result){
  if(result?.isError){root.textContent=result.content?.[0]?.text||"读取未完成。";return;}
  render(result?.structuredContent||result);
}
window.addEventListener("message",event=>{
  if(event.source!==window.parent||event.data?.jsonrpc!=="2.0")return;
  const msg=event.data;
  if(msg.id===1&&msg.result)window.parent.postMessage({jsonrpc:"2.0",method:"ui/notifications/initialized",params:{}},"*");
  if(msg.method==="ui/notifications/tool-result")receive(msg.params);
});
window.addEventListener("openai:set_globals",event=>receive(event.detail?.globals?.toolOutput));
if(window.openai?.toolOutput)receive(window.openai.toolOutput);
window.parent.postMessage({jsonrpc:"2.0",id:1,method:"ui/initialize",params:{
  appInfo:{name:"context-reader-result",version:"1.0.0"},appCapabilities:{},protocolVersion:"2026-01-26"}},"*");
</script></html>`;
