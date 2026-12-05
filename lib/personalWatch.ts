import "server-only";
import { accountFetch } from "./accountStore";
import type { DailyWatch, WatchActivity } from "./watchMetrics";
export type ActivitySummary=Pick<WatchActivity,"day"|"activity_id"|"kind"|"start_local"|"metrics">&{file_format:string|null};
export async function watchRecords(owner:string,scope:"days"|"workouts",opts:{limit:number;offset?:number;date?:string}){
  const query="&owner_id=eq."+encodeURIComponent(owner)+(opts.date?"&day=eq."+encodeURIComponent(opts.date):"")+"&limit="+opts.limit+"&offset="+(opts.offset??0);
  if(scope==="days")return accountFetch<DailyWatch[]>("personal_watch_days?select=day,metrics&order=day.desc"+query);
  return accountFetch<ActivitySummary[]>("personal_watch_activities?select=day,start_local,activity_id,kind,metrics,file_format&order=start_local.desc,activity_id.asc"+query);
}
