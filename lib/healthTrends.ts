import type { SleepRow } from "./personalSleep";
import { shiftWatchDay, wellnessFields, type DailyWatch, type Metrics } from "./watchMetrics";

export const periods = [7, 14, 30] as const;
export type Period = typeof periods[number];
export type HealthScope = { sleep: boolean; health: boolean };
export type TrendWorkout = {day: string; kind: string; metrics: Metrics};
export type HealthSeries = {days: DailyWatch[]; workouts: TrendWorkout[]};
export const sportNames: Record<string, string> = {Run:"跑步", Ride:"骑行", Walk:"步行", Hike:"徒步", Swim:"游泳", Workout:"训练", WeightTraining:"力量训练", VirtualRide:"室内骑行", Yoga:"瑜伽"};
const gradeKeys = new Set(["sleepQuality", "stress", "fatigue", "soreness", "mood"]);
const minuteKeys: Record<string,string> = {sleepSecs:"sleepMinutes",LightSleep:"lightSleepMinutes",DeepSleep:"deepSleepMinutes",REMSleep:"remSleepMinutes"};
export const sleepStageKeys = ["deepSleepMinutes", "lightSleepMinutes", "remSleepMinutes"] as const;
export function hasSleepStages(metrics: Metrics) {
  return sleepStageKeys.some(key => Number.isFinite(metrics[key]));
}
export function sleepMeasurements(metrics: Metrics) {
  return ["sleepMinutes", "sleepScore", ...sleepStageKeys]
    .filter(key => Number.isFinite(metrics[key]))
    .map(key => ({...metricInfo(key), value: metrics[key]}));
}
const sourceFields = Object.fromEntries(Object.keys(wellnessFields).map(key => [minuteKeys[key] ?? key,key]));
export function metricInfo(key: string) {
  const [label, originalUnit] = wellnessFields[sourceFields[key]];
  return {key, label, unit: originalUnit === "秒" ? "分钟" : originalUnit, isGrade: gradeKeys.has(key)};
}
export const metricOrder = ["sleepSecs","steps","restingHR","sleepScore","sleepQuality", ...Object.keys(wellnessFields).filter(k => !["sleepSecs","steps","restingHR","sleepScore","sleepQuality","FloorsClimbed"].includes(k))].map(key => minuteKeys[key] ?? key);
export function shanghaiDay(now: Date) { return new Date(+now + 8 * 3600000).toISOString().slice(0,10); }

export function healthSeries(end: string, length: number, wellness: DailyWatch[], sleep: SleepRow[], workouts: TrendWorkout[], scope: HealthScope): HealthSeries {
  const days = Array.from({length}, (_, i) => ({day:shiftWatchDay(end, i + 1 - length), metrics:{} as Metrics}));
  const lookup = new Map(days.map(d => [d.day,d.metrics]));
  if (scope.health || scope.sleep) for (const row of wellness) {
    const metrics = lookup.get(row.day);
    if (!metrics) continue;
    for (const [raw, value] of Object.entries(row.metrics)) {
      const key = raw === "FloorsClimbed" ? "floorsClimbed" : raw;
      if (!Object.hasOwn(wellnessFields,key) || !Number.isFinite(value)) continue;
      if (/sleep/i.test(key) ? !scope.sleep || (key === "avgSleepingHR" && !scope.health) : !scope.health) continue;
      if (raw === "FloorsClimbed" && Object.hasOwn(row.metrics,"floorsClimbed")) continue;
      if (key === "sleepSecs" && (value < 30 || value > 86400)) continue;
      if (key !== "sleepSecs" && Object.hasOwn(minuteKeys,key) && (value < 0 || value > 86400)) continue;
      metrics[minuteKeys[key] ?? key] = wellnessFields[key][1] === "秒" ? value / 60 : value;
    }
  }
  // The sleep log already reconciles a manually reported night with its watch total.
  if (scope.sleep) for (const night of sleep) {
    const row = lookup.get(night.wake_day);
    if (row && night.asleep_minutes !== null && night.asleep_minutes > 0) row.sleepMinutes = night.asleep_minutes;
  }
  return {days, workouts: scope.health ? workouts.filter(w => lookup.has(w.day)) : []};
}

function metricStats(days: DailyWatch[], key: string) {
  const values = days.flatMap(d => Object.hasOwn(d.metrics,key) ? [d.metrics[key]] : []);
  const observedDays = values.length;
  const sum = values.reduce((a,b) => a+b,0);
  const mean = observedDays && !gradeKeys.has(key) ? sum / observedDays : null;
  const distribution: Record<string,number> = {};
  if (gradeKeys.has(key)) for (const value of values) distribution[value] = (distribution[value] || 0) + 1;
  return {observedDays, missingDays:days.length-observedDays, mean, ...(gradeKeys.has(key) ? {distribution} : {})};
}
export function workoutStats(workouts: TrendWorkout[]) {
  const byType: Record<string, number> = Object.create(null);
  for (const w of workouts) byType[w.kind] = (byType[w.kind] || 0) + 1;
  function total(key: string, divisor: number) {
    const measured = workouts.filter(w => Number.isFinite(w.metrics[key]));
    return {value: measured.length ? measured.reduce((sum,w) => sum + w.metrics[key],0)/divisor : null, measuredActivities:measured.length};
  }
  return {recordedActivities:workouts.length, byType, movingMinutes:total("moving_time",60), distanceKm:total("distance",1000)};
}
export function trendPeriod(series: HealthSeries, period: Period) {
  const days = series.days.slice(-period);
  const previous = series.days.slice(-2*period,-period);
  const metrics = metricOrder.map(key => {
    const current = metricStats(days,key), prior = metricStats(previous,key);
    return {...metricInfo(key),current,previous:prior,changeInMean:current.mean !== null && prior.mean !== null ? current.mean - prior.mean : null};
  }).filter(m => m.current.observedDays || m.previous.observedDays);
  const bounds = (rows:DailyWatch[]) => ({from:rows[0].day,through:rows[rows.length-1].day,calendarDays:rows.length});
  const sessions = (rows:DailyWatch[]) => workoutStats(series.workouts.filter(w => w.day >= rows[0].day && w.day <= rows[rows.length-1].day));
  return {period:bounds(days),previousPeriod:bounds(previous),metrics,workouts:{current:sessions(days),previous:sessions(previous)}};
}

export function displayValue(value:number, unit:string) {
  if (unit === "分钟") {
    const minutes = Math.round(value);
    return minutes >= 60 ? Math.floor(minutes/60) + " 小时 " + minutes%60 + " 分" : minutes+" 分钟";
  }
  return value.toLocaleString("zh-CN",{maximumFractionDigits:unit==="步" || unit==="层" ? 0 : 1}) + (unit === "%" ? "%" : " "+unit);
}
