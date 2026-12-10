import "server-only";
import { accountFetch } from "./accountStore";
import type { SleepRow } from "./personalSleep";
import { recentSleep } from "./personalContext";
import { healthSeries, type HealthScope, type TrendWorkout } from "./healthTrends";
import { shiftWatchDay, type DailyWatch } from "./watchMetrics";

export async function readHealthSeries(owner: string, end: string, length: number, scope: HealthScope, sleepRows?: Promise<SleepRow[]>) {
  const from = shiftWatchDay(end,1-length);
  const query = "&owner_id=eq."+encodeURIComponent(owner)+"&day=gte."+from+"&day=lte."+end;
  async function activities() {
    const rows: TrendWorkout[] = [];
    for (let offset=0;;offset+=250) {
      const batch = await accountFetch<TrendWorkout[]>("personal_watch_activities?select=day,kind,metrics&order=day.asc,activity_id.asc"+query+"&limit=250&offset="+offset);
      rows.push(...batch);
      if (batch.length < 250) return rows;
    }
  }
  const [days,sleep,workouts] = await Promise.all([
    scope.health || scope.sleep ? accountFetch<DailyWatch[]>("personal_watch_days?select=day,metrics&order=day.asc"+query+"&limit="+length) : [],
    scope.sleep ? sleepRows ?? recentSleep(owner,length,shiftWatchDay(end,1),from) : [],
    scope.health ? activities() : [],
  ]);
  return healthSeries(end,length,days,sleep,workouts,scope);
}
