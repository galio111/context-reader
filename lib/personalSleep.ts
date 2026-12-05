export interface SleepRow {wake_day:string; started_at:string|null; ended_at:string|null; asleep_minutes:number|null; source:"manual"|"huawei-manual"|"intervals"}
function localTimestamp(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return null;
  const date = new Date(value + "+08:00");
  if (!Number.isFinite(date.valueOf()) || new Date(date.valueOf()+8*3600000).toISOString().slice(0,16)!==value) return null;
  return date;
}
export function parseSleep(input: Record<string,unknown>): SleepRow | null {
  const start=localTimestamp(input.start), end=localTimestamp(input.end);
  if(!start || !end || end <= start || +end - +start > 86400000) return null;
  const minutes=input.minutes === "" || input.minutes == null ? null : Number(input.minutes);
  if(minutes!==null && (!Number.isInteger(minutes)||minutes<1||minutes>(+end-+start)/60000)) return null;
  if(input.source!=="manual" && input.source!=="huawei-manual") return null;
  return {wake_day:String(input.end).slice(0,10),started_at:start.toISOString(),ended_at:end.toISOString(),asleep_minutes:minutes,source:input.source};
}
export function sleepTime(value:string) {
  return new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(value));
}
