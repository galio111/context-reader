import { BasicLearningStepsStrategy, createEmptyCard, fsrs, Rating, State, StrategyMode, type Card, type StepUnit } from "ts-fsrs";
import type { StudyAnswer, StudyCard, StudyMemory, StudySettings, StudyReview, StudyDay, StudyWorkload } from "@/types/study";

// Pin the library and store the identity with every event. No hand-written interval multiplier.
export const STUDY_ALGORITHM = "FSRS-6/ts-fsrs-5.4.2";
export const DEFAULT_STUDY_SETTINGS: StudySettings = {
  learningOrder: "mixed", reviewsPerNew: 3, workloadVersion: 1, newPerDay: 10, naturalBelow: 50, blockNewAt: 60, oldestPercent: 40,
  reviewsPerDay: 80, reviewBudgetVersion: 1, retention: 0.9, forgotMinutes:5, unsureMinutes:10, pausedUntil: null, reminders: true, includeAnki: false,
};
export function studyRating(answer: StudyAnswer): Rating.Again | Rating.Hard | Rating.Good | Rating.Easy {
  switch (answer) {
    case "forgot": case "unsure_wrong": return Rating.Again;
    case "unsure_right": return Rating.Hard;
    case "remembered": return Rating.Good;
    case "familiar": return Rating.Easy;
    default: throw new Error("Invalid recall outcome");
  }
}
export function scheduler(retention = 0.9, steps: Pick<StudySettings,"forgotMinutes"|"unsureMinutes"> = {}) {
  const forgot=steps.forgotMinutes??5,unsure=steps.unsureMinutes??10;
  return fsrs({ request_retention: retention, enable_fuzz: false, enable_short_term: true,
    learning_steps: [(forgot+"m") as StepUnit, (unsure+"m") as StepUnit], relearning_steps: [(forgot+"m") as StepUnit], maximum_interval: 36500 })
    .useStrategy(StrategyMode.LEARNING_STEPS,(params,state,step)=>{
      const result=BasicLearningStepsStrategy(params,state,step);
      // FSRS still updates S/D and all long-term intervals. Only explicit intraday steps change.
      result[Rating.Again]={scheduled_minutes:forgot,next_step:0};
      if(state!==State.Review)result[Rating.Hard]={scheduled_minutes:unsure,next_step:step};
      return result;
    });
}
export function memoryFromCard(card: Card): StudyMemory {
  return { ...card, due: card.due.toISOString(), last_review: card.last_review?.toISOString() };
}
export function cardFromMemory(memory: StudyMemory): Card {
  return { ...memory, due: new Date(memory.due), last_review: memory.last_review ? new Date(memory.last_review) : undefined };
}
export function newMemory(now: Date): StudyMemory { return memoryFromCard(createEmptyCard(now)); }
export function scheduleStudy(memory: StudyMemory, answer: StudyAnswer, now: Date, retention: number, steps: Pick<StudySettings,"forgotMinutes"|"unsureMinutes"> = {}) {
  if (memory.last_review && now.getTime() < Date.parse(memory.last_review)) throw new Error("Review clock moved backwards");
  const result = scheduler(retention,steps).next(cardFromMemory(memory), now, studyRating(answer));
  return { memory: memoryFromCard(result.card), log: result.log };
}
export function recallProbability(memory: StudyMemory, now: Date): number | null {
  if (!memory.last_review || memory.state === State.New) return null;
  return scheduler().get_retrievability(cardFromMemory(memory), now, false) as number;
}
// December 6 is the first extended day. Earlier ledger dates keep their original midnight boundary.
const EXTENDED_STUDY_DAYS = Date.parse("2026-12-07T00:00:00+08:00");
export function shanghaiDay(now: Date): string {
  const offset=now.getTime()>=EXTENDED_STUDY_DAYS?7:8;
  return new Date(now.getTime()+offset*3600000).toISOString().slice(0,10);
}
export function studyDayStart(day:string): Date {
  return new Date(day+(day>="2026-12-07"?"T01:00:00+08:00":"T00:00:00+08:00"));
}
export function studyDayEnd(now: Date): Date {
  const next=new Date(Date.parse(shanghaiDay(now)+"T00:00:00Z")+86400000).toISOString().slice(0,10);
  return studyDayStart(next);
}
export function studyPaused(settings: StudySettings, now: Date) { return Boolean(settings.pausedUntil && Date.parse(settings.pausedUntil) > now.getTime()); }
export function sanitizeStudySettings(input: unknown, current = DEFAULT_STUDY_SETTINGS): StudySettings {
  const p = input as Partial<StudySettings>;
  if (!p || typeof p !== "object") throw new Error("学习设置无效。");
  const integer = (value: unknown, fallback: number, max: number, min = 0) => {
    if (value === undefined) return fallback;
    if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) throw new Error("每日数量超出允许范围。");
    return value;
  };
  const retention = p.retention ?? current.retention;
  if (typeof retention !== "number" || !Number.isFinite(retention) || retention < .8 || retention > .95) throw new Error("目标记住概率应在 80%–95% 之间。");
  for (const key of ["reminders", "includeAnki", "motion"] as const) if (p[key] !== undefined && typeof p[key] !== "boolean") throw new Error("学习设置无效。");
  if (p.displayOrder !== undefined && !["ordered","random"].includes(p.displayOrder)) throw new Error("出词顺序无效。");
  if (p.learningOrder !== undefined && !["review_first","mixed"].includes(p.learningOrder)) throw new Error("学习顺序无效。");
  if(p.reviewExtraDay!==undefined&&!/^\d{4}-\d{2}-\d{2}$/.test(p.reviewExtraDay))throw new Error("追加日期无效。");
  const naturalBelow=integer(p.naturalBelow,current.naturalBelow??50,300,1);
  const blockNewAt=integer(p.blockNewAt,current.blockNewAt??60,1000,50);
  if(naturalBelow>blockNewAt)throw new Error("正常复习门槛不能高于暂停新词门槛。");
  return { ...current, displayOrder:p.displayOrder??current.displayOrder, motion:p.motion??current.motion, reviewBudgetVersion:1, workloadVersion:1, naturalBelow, blockNewAt,
    oldestPercent:integer(p.oldestPercent,current.oldestPercent??40,100),
    newPerDay:integer(p.newPerDay,current.newPerDay??10,1000),
    reviewExtraDay:p.reviewExtraDay??current.reviewExtraDay,
    reviewExtraCount:integer(p.reviewExtraCount,current.reviewExtraCount??0,300),
    learningOrder:p.learningOrder??current.learningOrder??"review_first",
    reviewsPerNew:Math.max(1,integer(p.reviewsPerNew,current.reviewsPerNew??5,100)),
    forgotMinutes:Math.max(1,integer(p.forgotMinutes,current.forgotMinutes??5,120)),
    unsureMinutes:Math.max(1,integer(p.unsureMinutes,current.unsureMinutes??10,120)),
    reviewsPerDay: integer(p.reviewsPerDay, current.reviewsPerDay, 300, 30), retention,
    reminders: p.reminders ?? current.reminders, includeAnki: p.includeAnki ?? current.includeAnki };
}
/** Older saved settings carried an unused limit, not an active user budget. */
export function budgetSettings(settings: StudySettings): StudySettings {
  if(settings.workloadVersion===1)return settings;
  return {...settings,workloadVersion:1,reviewsPerDay:80,reviewBudgetVersion:1,newPerDay:10,
    blockNewAt:60,naturalBelow:50,oldestPercent:40};
}
export function studyReviewBudget(settings: StudySettings, now: Date) {
  const s=budgetSettings(settings);
  return s.reviewsPerDay+(s.reviewExtraDay===shanghaiDay(now)?s.reviewExtraCount??0:0);
}
export function studyDayCardHistory(reviews: StudyReview[], now: Date) {
  const day = shanghaiDay(now);
  const introduced = new Set<string>();
  const reviewed = new Set<string>();
  const continued = new Set<string>();
  for (const review of reviews) {
    if (shanghaiDay(new Date(review.reviewed_at)) !== day) continue;
    if (review.previous.state === State.New) introduced.add(review.card_id);
    else if (review.previous.state === State.Review) reviewed.add(review.card_id);
    else if (isStudyLearning(review.previous)) continued.add(review.card_id);
  }
  // Even an undone answer reserves the original old-word slot.
  for (const id of introduced) reviewed.delete(id);
  return { introduced, reviewed, continued };
}
/** Include old words already answered today so finishing them cannot release the new-word gate. */
export function studyWorkload(cards: StudyCard[], settings: StudySettings, now: Date, today?: StudyDay|null, reviews: StudyReview[]=[], previousNatural=false): StudyWorkload {
  const day=shanghaiDay(now), end=studyDayEnd(now).getTime(), start=studyDayStart(day).getTime();
  const same=today?.day===day?today:undefined;
  const seen=new Set<string>();
  let hadOverdue=same?.workload?.hadOverdue??false;
  const { introduced, continued }=studyDayCardHistory(reviews,now);
  for(const card of cards){
    if(card.suspended||(!settings.includeAnki&&card.anki_pending)||card.memory.state!==2||introduced.has(card.id)||continued.has(card.id))continue;
    const due=Date.parse(card.memory.due);
    if(due<end){seen.add(card.id);if(due<start)hadOverdue=true;}
  }
  for(const r of reviews){
    if(r.previous.state!==2||shanghaiDay(new Date(r.reviewed_at))!==day||introduced.has(r.card_id))continue;
    seen.add(r.card_id);
    if(Date.parse(r.previous.due)<start)hadOverdue=true;
  }
  const due=Math.max(same?.workload?.due??0,seen.size);
  const natural=previousNatural||Boolean(today&&today.day<=day&&today.workload?.natural)||(!hadOverdue&&due<(settings.naturalBelow??50));
  const rewardTarget=(same?.checkin_protected||(!same?.workload&&same?.review_checkin))?(same?.workload?.rewardTarget??30):(natural?due:settings.reviewsPerDay);
  return {due,hadOverdue,natural,newLocked:!natural||due>=(settings.blockNewAt??60),rewardTarget};
}
export function buildStudyPlan(cards: StudyCard[], settings: StudySettings, now: Date, today?: StudyDay|null, reviews: StudyReview[]=[], workload=studyWorkload(cards,settings,now,today,reviews)): string[] {
  if (studyPaused(settings, now)) return [];
  const eligible = cards.filter(c => !c.suspended && (!c.anki_pending || settings.includeAnki));
  const { introduced, reviewed, continued } = studyDayCardHistory(reviews, now);
  const day = shanghaiDay(now), end = studyDayEnd(now).getTime();
  const byId = new Map(eligible.map(c => [c.id, c]));
  const selected = [...reviewed].sort();
  const budget = workload.natural ? workload.due : studyReviewBudget(settings, now);
  const isReviewCandidate = (card: StudyCard) => card.memory.state === State.Review
    && !introduced.has(card.id) && !continued.has(card.id) && !selected.includes(card.id);
  if (today?.day === day && today.settings.reviewBudgetVersion === 1) {
    for (const id of today.card_ids) {
      const card = byId.get(id);
      if (selected.length < budget && card && isReviewCandidate(card) && Date.parse(card.memory.due)<end) selected.push(id);
    }
  }
  const slots=Math.max(0,budget-selected.length);
  if(slots){
    const oldest=eligible.filter(c=>isReviewCandidate(c)&&Date.parse(c.memory.due)<end)
      .sort((a,b)=>Date.parse(a.memory.due)-Date.parse(b.memory.due)||a.id.localeCompare(b.id));
    const fairCount=Math.min(oldest.length,Math.ceil(slots*(settings.oldestPercent??40)/100));
    const fair=oldest.slice(0,fairCount);
    selected.push(...fair.map(c=>c.id));
    if(fairCount<slots&&fairCount<oldest.length){
      const riskScheduler=scheduler();
      const ranked=oldest.slice(fairCount).map(card=>({card,risk:card.memory.last_review
        ?riskScheduler.get_retrievability(cardFromMemory(card.memory),now,false):0}));
      // Stable sort retains oldest-due / ID ordering when risks are equal.
      ranked.sort((a,b)=>a.risk-b.risk);
      selected.push(...ranked.slice(0,slots-fairCount).map(row=>row.card.id));
    }
  }
  const introductions=new Set(reviews.filter(r=>!r.undone&&r.previous.state===0&&shanghaiDay(new Date(r.reviewed_at))===day).map(r=>r.card_id));
  let freshSlots=workload.newLocked?0:Math.max(0,(settings.newPerDay??10)-introductions.size);
  const other = eligible.filter(c => !reviewed.has(c.id)
    && (c.memory.state === State.New || isStudyLearning(c.memory) || introduced.has(c.id) || continued.has(c.id)))
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  return [...selected.filter(id => byId.has(id)), ...other.filter(c=>{
    if(c.memory.state!==0)return true;
    if(freshSlots===0)return false;
    freshSlots--;return true;
  }).map(c=>c.id)];
}
/** Long-term reviews use the Shanghai calendar day; short steps retain their clock. */
export function studyReady(memory: StudyMemory, now: Date): boolean {
  return memory.state === State.Review
    ? Date.parse(memory.due) < studyDayEnd(now).getTime()
    : Date.parse(memory.due) <= now.getTime();
}
export function isStudyLearning(memory: StudyMemory): boolean {
  return memory.state === State.Learning || memory.state === State.Relearning;
}
export function studyQueuePriority(card: StudyCard): number {
  return isStudyLearning(card.memory) ? 0 : card.memory.state === State.Review ? 1 : 2;
}
export function planProgress(cards: StudyCard[], ids: string[], now: Date, newIds?: string[], settings: StudySettings = DEFAULT_STUDY_SETTINGS, reviews: StudyReview[] = []) {
  const byId = new Map(cards.map(c => [c.id,c]));
  const selected = ids.flatMap(id => { const c = byId.get(id); return c && !c.suspended ? [c] : []; });
  const end = studyDayEnd(now).getTime();
  const finished = selected.filter(c => c.memory.last_review && shanghaiDay(new Date(c.memory.last_review)) === shanghaiDay(now)
    && c.memory.state === State.Review && Date.parse(c.memory.due) >= end);
  const finishedSet=new Set(finished);
  void newIds; // Kept for compatible callers; current state identifies untouched words.
  const history=reviews.filter(r=>!r.undone&&shanghaiDay(new Date(r.reviewed_at))===shanghaiDay(now));
  const { introduced, reviewed } = studyDayCardHistory(history, now);
  const lastNew=Math.max(0,...history.filter(r=>r.previous.state===State.New).map(r=>Date.parse(r.reviewed_at)));
  // Only distinct old words finished for today count. Today's introduced words
  // never fund another new word, including when their learning steps return.
  const passed=new Set(history.filter(r=>reviewed.has(r.card_id)&&Date.parse(r.reviewed_at)>lastNew&&r.previous.state!==State.New&&r.next.state===State.Review&&Date.parse(r.next.due)>=end&&finished.some(c=>c.id===r.card_id)).map(r=>r.card_id)).size;
  const reviewRemaining=selected.some(c=>c.memory.state!==State.New&&!introduced.has(c.id)&&!finishedSet.has(c)&&Date.parse(c.memory.due)<end);
  const mixed=settings.learningOrder==="mixed";
  const newTurn=mixed&&passed>=(settings.reviewsPerNew??5);
  const allowNew=!reviewRemaining||newTurn;
  const available=selected.filter(c=>!finishedSet.has(c)&&(allowNew||c.memory.state!==State.New));
  const ready = available.filter(c => studyReady(c.memory, now))
    .sort((a,b) => (newTurn?Number(b.memory.state===0)-Number(a.memory.state===0):0) || studyQueuePriority(a)-studyQueuePriority(b) || Date.parse(a.memory.due) - Date.parse(b.memory.due) || a.id.localeCompare(b.id));
  const readySet = new Set(ready);
  const waiting = available.filter(c => !readySet.has(c));
  return { total: selected.length, finished: finished.length, ready, waiting, newTurn, blockedNew:!allowNew?selected.filter(c=>c.memory.state===State.New).length:0 };
}
