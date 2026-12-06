import "server-only";
import type { DotGrant } from "./dotArchive";
import { readHealthSeries } from "./healthTrendServer";
import { shanghaiDay, trendPeriod, type Period } from "./healthTrends";

export function healthScopeForDot(grant: DotGrant) {
  return {sleep:grant.include_sleep, health:grant.include_health===true || grant.include_health_summary===true};
}

export async function dotHealthReport(grant: DotGrant, period: Period, now = new Date()) {
  const scope = healthScopeForDot(grant);
  if (!scope.sleep && !scope.health) return null;
  const series = await readHealthSeries(grant.owner_id,shanghaiDay(now),period*2,scope);
  const {workouts,...report} = trendPeriod(series,period);
  return {
    schema:"context-reader.health-summary.v1", generatedAt:now.toISOString(), timeZone:"Asia/Shanghai",
    aggregation:"Means use measured days only. Current period includes today, which may be incomplete. Change in mean = current mean minus previous mean. Ordinal grades use counts by source grade.",
    source: [...(scope.health?["Intervals.icu daily wellness and archived activities"]:[]), ...(scope.sleep?["Sleep log by wake date; manually entered duration takes precedence over imported duration"]:[])],
    ...report,...(scope.health?{workouts,workoutCoverage:"Counts are received records. Missing duration or distance is excluded from the total; no received activity does not establish inactivity."}:{}),
  };
}
