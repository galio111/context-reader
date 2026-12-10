import "server-only";
import type { DotGrant } from "./dotArchive";
import { readHealthSeries } from "./healthTrendServer";
import { recentSleep } from "./personalContext";
import { hasSleepStages, shanghaiDay, sleepMeasurements, trendPeriod, type Period } from "./healthTrends";
import { shiftWatchDay } from "./watchMetrics";

export function healthScopeForDot(grant: DotGrant) {
  return {sleep:grant.include_sleep, health:grant.include_health===true || grant.include_health_summary===true};
}

export async function dotSleepDay(grant: DotGrant, day: string, now = new Date()) {
  if (!grant.include_sleep) return null;
  const nights = recentSleep(grant.owner_id,1,shiftWatchDay(day,1),day);
  const [series,[night]] = await Promise.all([
    readHealthSeries(grant.owner_id,day,1,{sleep:true,health:false},nights), nights,
  ]);
  const {metrics} = series.days[0];
  return {wakeDay:day,timeZone:"Asia/Shanghai",generatedAt:now.toISOString(),startedAt:night?.started_at??null,
    endedAt:night?.ended_at??null,stagesReceived:hasSleepStages(metrics),measurements:sleepMeasurements(metrics)};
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
    ...report,
    ...(scope.sleep ? {latestSleepStageDay:series.days.findLast(d=>hasSleepStages(d.metrics))?.day??null} : {}),
    ...(scope.health?{workouts,workoutCoverage:"Counts are received records. Missing duration or distance is excluded from the total; no received activity does not establish inactivity."}:{}),
  };
}
