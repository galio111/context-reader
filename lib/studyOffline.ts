import type { StudyAnswer, StudySnapshot, StudyReviewReceipt,StudyCard,StudyReview,StudySettings,StudyDay } from "@/types/study";
import { buildStudyPlan, scheduleStudy, shanghaiDay, studyDayEnd, studyRating, sanitizeStudySettings, budgetSettings, studyWorkload } from "./studyScheduler";

import { PERSONAL_STUDY_REWARDS } from "./studyPolicy";

export type StudyLocalEvent = {id:string; at:string; permit:string} & (
  {kind:"review";cardId:string;answer:StudyAnswer;activeMs:number} |
  {kind:"visit"} | {kind:"undo";reviewId:string} | {kind:"settings";settings:Partial<StudySettings>}
);
export interface StudyLocalRecord {owner:string;base:StudySnapshot;revision?:string;entryRevision?:string;events:StudyLocalEvent[];clockOffset?:number}
export interface StudyLocalAck {checkinDays?:string[];streak?:StudySnapshot["streak"];vouchers?:StudySnapshot["vouchers"];id:string;serverNow:string;card?:StudyCard;review?:StudyReview;settings?:StudySettings;today?:StudyDay;removedCardId?:string;outcome:Record<string,boolean>}
export function acknowledgeStudyEvent(record:StudyLocalRecord,ack:StudyLocalAck):StudyLocalRecord{
  if(!record.events.some(e=>e.id===ack.id))return record;
  const base=record.base;
  const cards=base.cards.filter(c=>c.id!==ack.removedCardId).map(c=>c.id===ack.card?.id&&c.version<=ack.card.version?ack.card:c);
  const reviews=ack.review?[ack.review,...base.reviews.filter(r=>r.id!==ack.review!.id)]:base.reviews;
  const previousCheckin=base.today&&ack.today&&base.today.day<ack.today.day?base.today:base.previousCheckin;
  return {...record,base:{...base,previousCheckin,cards,reviews,checkinDays:ack.checkinDays??base.checkinDays,streak:ack.streak??base.streak,vouchers:ack.vouchers??base.vouchers,settings:ack.settings??base.settings,today:ack.today??base.today,serverNow:ack.serverNow},events:record.events.filter(e=>e.id!==ack.id)};
}

export function localStudyDay(snapshot:StudySnapshot,now:Date):StudySnapshot {
  const settings=budgetSettings(snapshot.settings);
  const workload=studyWorkload(snapshot.cards,settings,now,snapshot.today,snapshot.reviews,snapshot.previousNatural);
  const ids=buildStudyPlan(snapshot.cards,settings,now,snapshot.today,snapshot.reviews,workload);
  if(snapshot.today?.day===shanghaiDay(now)) {
    return {...snapshot,settings,today:{...snapshot.today,workload,card_ids:ids,settings:{...snapshot.today.settings,...settings}}};
  }
  return {...snapshot,settings,previousCheckin:snapshot.today&&snapshot.today.day<shanghaiDay(now)?snapshot.today:snapshot.previousCheckin,today:{day:shanghaiDay(now),workload,card_ids:ids,new_ids:snapshot.cards.filter(c=>ids.includes(c.id)&&[0,1].includes(c.memory.state)).map(c=>c.id),settings,reward_points:0,completed_at:null,new_completed:0,streak:0}};
}
export function applyLocalStudyEvent(snapshot:StudySnapshot,event:StudyLocalEvent):StudySnapshot {
  const now=new Date(event.at);
  snapshot=localStudyDay(snapshot,now);
  if(event.kind==="visit")return {...snapshot,today:snapshot.today&&{...snapshot.today,opened:true}};
  if(event.kind==="settings")return localStudyDay({...snapshot,settings:sanitizeStudySettings(event.settings,snapshot.settings)},now);
  if(event.kind==="undo"){
    const review=snapshot.reviews.find(r=>r.id===event.reviewId);
    if(!review||review.undone)return snapshot;
    const later=snapshot.reviews.some(r=>!r.undone&&r.card_id===review.card_id&&Date.parse(r.reviewed_at)>Date.parse(review.reviewed_at));
    if(later)return snapshot;
    return {...snapshot,cards:snapshot.cards.map(c=>c.id===review.card_id?{...c,memory:review.previous,version:c.version+1}:c),reviews:snapshot.reviews.map(r=>r.id===review.id?{...r,undone:true}:r)};
  }
  if(snapshot.reviews.some(r=>r.id===event.id))return snapshot;
  const card=snapshot.cards.find(c=>c.id===event.cardId&&!c.suspended);
  if(!card)return snapshot;
  const at=new Date(Math.max(now.getTime(),Date.parse(card.memory.last_review??event.at)));
  const memory=scheduleStudy(card.memory,event.answer,at,snapshot.settings.retention,snapshot.settings).memory;
  return {...snapshot,cards:snapshot.cards.map(c=>c.id===card.id?{...c,memory,version:c.version+1}:c),reviews:[{id:event.id,card_id:card.id,answer:event.answer,rating:studyRating(event.answer),reviewed_at:at.toISOString(),active_ms:event.activeMs,undone:false,previous:card.memory,next:memory},...snapshot.reviews]};
}
function adjacentDay(day:string,delta:number){
  return new Date(Date.parse(day+"T00:00:00Z")+delta*86400000).toISOString().slice(0,10);
}
/** Project the same distinct old-word credit as the server into the durable event journal. */
function settleLocalCheckin(snapshot:StudySnapshot,at:string):StudySnapshot {
  const plan=snapshot.today;
  if(!plan?.workload)return snapshot;
  const valid=snapshot.reviews.filter(r=>!r.undone&&shanghaiDay(new Date(r.reviewed_at))===plan.day);
  const introduced=new Set(valid.filter(r=>r.previous.state===0).map(r=>r.card_id));
  const reviewed=new Set(valid.filter(r=>r.previous.state===2&&!introduced.has(r.card_id)).map(r=>r.card_id));
  const target=plan.workload.rewardTarget;
  const complete=Boolean(plan.checkin_protected||(target===0?plan.opened:reviewed.size>=target));
  const prior=snapshot.streak??{last_day:null,current:0,best:0};
  // Older downloaded snapshots contain the latest run but no list of qualified dates.
  const days=new Set(snapshot.checkinDays??Array.from({length:prior.last_day?prior.current:0},(_,i)=>adjacentDay(prior.last_day!,-i)));
  if(days.has(plan.day)===complete&&Boolean(plan.review_checkin)===complete)return snapshot;
  if(complete)days.add(plan.day);else days.delete(plan.day);
  const sorted=[...days].sort();
  let previous:string|null=null,run=0,best=snapshot.checkinDays?0:prior.best,todayRun=0;
  for(const day of sorted){
    run=previous&&adjacentDay(previous,1)===day?run+1:1;
    best=Math.max(best,run);previous=day;
    if(day===plan.day)todayRun=run;
  }
  const vouchers=[...(snapshot.vouchers??[])];
  if(complete&&snapshot.policy?.rewardsEnabled){
    for(const {days:milestone} of PERSONAL_STUDY_REWARDS){
      if(todayRun<milestone)continue;
      for(let unit=1;unit<=(milestone===180?2:1);unit++){
        if(!vouchers.some(v=>v.milestone===milestone&&v.unit===unit))
          vouchers.push({milestone,unit,earned_day:plan.day,redeemed_at:null,choice:null});
      }
    }
  }
  return {...snapshot,checkinDays:sorted,streak:{current:run,best,last_day:previous},vouchers,
    today:{...plan,review_checkin:complete,streak:todayRun,completed_at:complete?(plan.completed_at??at):null}};
}
export function projectStudyRecord(record:StudyLocalRecord,now=new Date(Date.now()+(record.clockOffset??0))):StudySnapshot {
  let snapshot=record.base;
  for(const event of record.events){
    snapshot=applyLocalStudyEvent(snapshot,event);
    if(event.kind==="undo"&&snapshot.today&&snapshot.previousCheckin){
      const review=snapshot.reviews.find(r=>r.id===event.reviewId);
      if(review&&shanghaiDay(new Date(review.reviewed_at))===snapshot.previousCheckin.day){
        const today=snapshot.today;
        const prior=settleLocalCheckin({...snapshot,today:{...today,...snapshot.previousCheckin}},event.at);
        snapshot={...prior,today,previousCheckin:prior.today??undefined};
      }
    }
    snapshot=settleLocalCheckin(snapshot,event.at);
  }
  snapshot=localStudyDay(snapshot,now);
  // Recompute today's distinct-word counters from the complete daily ledger,
  // including reversals. Local check-ins are reconciled by the server using event time.
  const day=shanghaiDay(now), rows=snapshot.reviews.filter(r=>!r.undone&&shanghaiDay(new Date(r.reviewed_at))===day);
  const grouped=new Map<string,typeof rows>();
  for(const r of rows)grouped.set(r.card_id,[...(grouped.get(r.card_id)??[]),r]);
  let fresh=0,review=0,learning=0;
  for(const rs of grouped.values()){
    // Match study_daily_stats_v3: category follows what was actually studied,
    // not the resulting memory state or whether the word graduated today.
    if(rs.some(r=>r.previous.state===0))fresh++;
    else if(rs.some(r=>[2,3].includes(r.previous.state)))review++;
    else learning++;
  }
  const daily={day,cards:grouped.size,new_cards:fresh,review_cards:review,learning_cards:learning,active_ms:rows.reduce((n,r)=>n+r.active_ms,0),successes:rows.filter(r=>r.rating>1).length,reviews:rows.length};
  return {...snapshot,rewardSyncPending:record.events.length>0,serverNow:now.toISOString(),daily:[...snapshot.daily.filter(d=>d.day!==day),daily]};
}
export function localReceipt(snapshot:StudySnapshot,id:string):StudyReviewReceipt {
  const review=snapshot.reviews.find(r=>r.id===id)!;
  return {serverNow:snapshot.serverNow,review,card:snapshot.cards.find(c=>c.id===review.card_id)!,todayStats:snapshot.daily.find(d=>d.day===shanghaiDay(new Date(snapshot.serverNow)))};
}
export function canUndoStudy(snapshot:StudySnapshot,id:string,now:Date) {
  const r=snapshot.reviews.find(r=>r.id===id&&!r.undone);
  return !!r&&now.getTime()-Date.parse(r.reviewed_at)<=15*60000&&!snapshot.reviews.some(x=>!x.undone&&x.card_id===r.card_id&&Date.parse(x.reviewed_at)>Date.parse(r.reviewed_at));
}
export function finishedForStudyDay(snapshot:StudySnapshot,now:Date){return snapshot.cards.filter(c=>c.memory.state===2&&Date.parse(c.memory.due)>=studyDayEnd(now).getTime());}
