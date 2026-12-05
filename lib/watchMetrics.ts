/** Units and original keys follow Intervals.icu Wellness, Activity and Health Sync custom fields. */
export const wellnessFields: Record<string,[string,string]> = {
  steps:["步数","步"], sleepSecs:["实睡时长","秒"], LightSleep:["浅睡","秒"], DeepSleep:["深睡","秒"], REMSleep:["快速眼动睡眠","秒"],
  restingHR:["静息心率","次/分"], avgSleepingHR:["平均睡眠心率","次/分"], hrv:["心率变异性 RMSSD","毫秒"], hrvSDNN:["心率变异性 SDNN","毫秒"],
  spO2:["血氧饱和度","%"], respiration:["呼吸频率","次/分"], sleepScore:["睡眠评分","分"], sleepQuality:["睡眠质量","等级"],
  ActiveEnergy:["活动消耗","千卡"], RestingEnergy:["静息消耗","千卡"], TemperatureDeviation:["皮温偏差","°C"],
  floorsClimbed:["爬楼","层"], FloorsClimbed:["爬楼","层"], weight:["体重","千克"], bodyFat:["体脂","%"], vo2max:["最大摄氧量","ml/kg/min"],
  stress:["压力自评","等级"], fatigue:["疲劳自评","等级"], soreness:["酸痛自评","等级"], mood:["心情自评","等级"], readiness:["恢复准备度","分"],
  systolic:["收缩压","mmHg"],diastolic:["舒张压","mmHg"],bloodGlucose:["血糖","mmol/L"]
};
export const activityFields:Record<string,[string,string]>={
  moving_time:["运动时长","秒"],elapsed_time:["经过时间","秒"],distance:["距离","米"],average_heartrate:["平均心率","次/分"],
  max_heartrate:["最高心率","次/分"],calories:["运动消耗","千卡"],total_elevation_gain:["累计爬升","米"],total_elevation_loss:["累计下降","米"],
  average_speed:["平均速度","米/秒"],max_speed:["最高速度","米/秒"],average_cadence:["平均踏频或步频","次/分"],
  average_temp:["平均温度","°C"],average_step_length:["平均步长","米"],icu_average_watts:["平均功率","瓦"],icu_training_load:["训练负荷",""],
  average_altitude:["平均海拔","米"],min_altitude:["最低海拔","米"],max_altitude:["最高海拔","米"],pool_length:["泳池长度","米"]
};
export type Metrics=Record<string,number>;
export type DailyWatch={day:string;metrics:Metrics};
type SourceRecord=Record<string,unknown>;
const wellnessMetadata=new Set('id ctl atl rampRate ctlLoad atlLoad sportInfo updated locked tempWeight tempRestingHR'.split(' '));
export type WatchActivity={activity_id:string;day:string;start_local:string;kind:string;metrics:Metrics;source_revision:string};
export function watchDay(value:unknown):value is string {
  if(typeof value!=="string"||!/^\d{4}-\d\d-\d\d$/.test(value))return false;
  const d=new Date(value+"T00:00:00Z");return Number.isFinite(+d)&&d.toISOString().slice(0,10)===value;
}
export function shiftWatchDay(day:string,delta:number){return new Date(Date.parse(day+"T00:00:00Z")+delta*86400000).toISOString().slice(0,10);}
function numbers(row:Record<string,unknown>,fields:typeof wellnessFields){
  const data:Metrics={};
  for(const key of Object.keys(fields))if(typeof row[key]==="number"&&Number.isFinite(row[key]))data[key]=row[key];
  return data;
}
export function readWatchRows(raw:unknown,activities:unknown,oldest:string,newest:string){
  if(!Array.isArray(raw)||!Array.isArray(activities))throw Error("Invalid upstream collection");
  const days=new Map<string,DailyWatch & {raw:SourceRecord}>(),workouts=new Map<string,WatchActivity & {raw:SourceRecord}>();
  for(const row of raw){
    if(!row||!watchDay(row.id)||row.id<oldest||row.id>newest)continue;
    const metrics=numbers(row,wellnessFields);
    const measured=Object.entries(row).some(([key,value])=>!wellnessMetadata.has(key)&&value!=null&&value!=="");
    if(measured)days.set(row.id,{day:row.id,metrics:{...days.get(row.id)?.metrics,...metrics},raw:row});
  }
  for(const row of activities){
    if(!row||row.source==="STRAVA"||typeof row.id!=="string"||!/^i?[0-9]{1,20}$/.test(row.id)||typeof row.start_date_local!=="string")continue;
    const day=row.start_date_local.slice(0,10);
    if(!watchDay(day)||day<oldest||day>newest||typeof row.type!=="string")continue;
    const metrics=numbers(row,activityFields);
    workouts.set(row.id,{activity_id:row.id,raw:row,day,start_local:row.start_date_local.slice(0,19),kind:row.type.slice(0,80),metrics,
      source_revision:String(row.icu_sync_date??row.created??"").slice(0,80)});
  }
  return {days:[...days.values()],workouts:[...workouts.values()]};
}
export function watchValues(metrics:Metrics,fields:typeof wellnessFields){
  return Object.entries(metrics).filter(([k])=>Object.hasOwn(fields,k)).map(([key,value])=>({key,label:fields[key][0],unit:fields[key][1],value}));
}
export function readableMeasurement(value:number,unit:string){
  if(unit==="秒"&&value>=60){const m=Math.floor(value/60);return (m>=60?Math.floor(m/60)+" 小时 ":"")+(m%60)+" 分钟";}
  if(unit==="米"&&value>=1000)return (value/1000).toLocaleString("zh-CN",{maximumFractionDigits:2})+" 公里";
  return value.toLocaleString("zh-CN",{maximumFractionDigits:2})+" "+unit;
}
