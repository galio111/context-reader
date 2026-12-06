import test from "node:test";
import assert from "node:assert/strict";
import {buildStudyPlan,DEFAULT_STUDY_SETTINGS,newMemory,sanitizeStudySettings,shanghaiDay,studyDayEnd,studyWorkload} from "../lib/studyScheduler";
import {acknowledgeStudyEvent,localStudyDay,projectStudyRecord,type StudyLocalEvent} from "../lib/studyOffline";
import {DEFAULT_STUDY_POLICY} from "../lib/studyPolicy";
import type {StudyCard,StudySnapshot} from "../types/study";

const now=new Date("2026-12-09T16:30:00Z"); // December 10, 00:30 in Shanghai
const settings={...DEFAULT_STUDY_SETTINGS,newPerDay:2};
function seed(old:number):StudySnapshot {
  const cards:StudyCard[]=Array.from({length:old+4},(_,i)=>({id:String(i),entry_id:String(i),mode:"basic_en_to_cn",version:0,
    memory:{...newMemory(now),state:i<old?2:0,difficulty:i<old?5:0,stability:i<old?2:0,last_review:i<old?"2026-12-08T06:00:00Z":undefined},suspended:false,anki_pending:false,created_at:now.toISOString()}));
  return {settings,cards,serverNow:now.toISOString(),entries:[],today:null,reviews:[],daily:[],checkinDays:["2026-12-08"],
    policy:DEFAULT_STUDY_POLICY,streak:{current:1,best:1,last_day:"2026-12-08"},rewards:[],claims:[],vouchers:[]};
}
test("day boundary preserves historical dates and includes 00:59 in yesterday's work",()=>{
  for(const [at,day] of [["2026-12-06T00:30:00+08:00","2026-12-06"],["2026-12-07T00:59:59.999+08:00","2026-12-06"],["2026-12-07T01:00:00+08:00","2026-12-07"]])
    assert.equal(shanghaiDay(new Date(at)),day);
  assert.equal(studyDayEnd(now).toISOString(),"2026-12-09T17:00:00.000Z");
});
test("49 admits new words only after clearing older debt; 50 stays in catch-up; in natural mode 60 locks the whole day",()=>{
  for(const [n,naturalPrior,natural,locked,newCount] of [[49,false,true,false,2],[50,false,false,true,0],[59,true,true,false,2],[60,true,true,true,0],[310,true,true,true,0]] as const){
    const s=seed(n),w=studyWorkload(s.cards,settings,now,null,[],naturalPrior),ids=buildStudyPlan(s.cards,settings,now,null,[],w);
    assert.equal(w.natural,natural);assert.equal(w.newLocked,locked);assert.equal(w.rewardTarget,natural?n:80);
    assert.equal(ids.length,n+newCount);
  }
  const s=seed(1);s.cards[0].memory.due="2026-12-07T03:00:00Z";
  assert.equal(studyWorkload(s.cards,settings,now).natural,false);
  const high=localStudyDay({...seed(60),previousNatural:true},now);
  const finished=high.cards.map(c=>c.memory.state===2?{...c,memory:{...c.memory,due:"2027-01-01T04:00:00Z"}}:c);
  assert.equal(studyWorkload(finished,settings,now,high.today).newLocked,true);
  assert.throws(()=>sanitizeStudySettings({reviewsPerDay:29}));assert.throws(()=>sanitizeStudySettings({blockNewAt:49}));
  assert.equal(sanitizeStudySettings({newPerDay:0}).newPerDay,0);
});
test("offline completion at 00:59 issues a local voucher; reopening, reconnecting and visiting the next empty day remain idempotent",()=>{
  const base=localStudyDay(seed(1),now),at="2026-12-10T00:59:00+08:00";
  const answer:StudyLocalEvent={id:"answer1",permit:"signed",kind:"review",at,cardId:"0",answer:"familiar",activeMs:1200};
  const journal={owner:"user",base,events:[answer]};
  const local=projectStudyRecord(structuredClone(journal),new Date(at));
  assert.equal(local.today?.review_checkin,true);assert.equal(local.today?.day,"2026-12-09");
  assert.equal(local.streak.current,2);assert.equal(local.vouchers?.length,1);assert.equal(local.rewardSyncPending,true);
  assert.deepEqual(projectStudyRecord(structuredClone(journal),new Date(at)).vouchers,local.vouchers);
  const visit:StudyLocalEvent={id:"open1",kind:"visit",permit:"signed",at:"2026-12-10T01:00:00+08:00"};
  const offlineTomorrow=projectStudyRecord({...journal,events:[answer,visit]},new Date(visit.at));
  assert.equal(offlineTomorrow.streak.current,3);assert.equal(offlineTomorrow.vouchers?.length,2);
  const merged=acknowledgeStudyEvent(journal,{id:answer.id,serverNow:new Date(at).toISOString(),review:local.reviews[0],card:local.cards[0],
    today:local.today!,streak:local.streak,checkinDays:local.checkinDays,vouchers:local.vouchers,outcome:{saved:true}});
  assert.deepEqual(projectStudyRecord(merged,new Date(at)).vouchers,local.vouchers);
  assert.equal(merged.events.length,0);
});
