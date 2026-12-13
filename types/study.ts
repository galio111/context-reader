import type { VocabularyEntry } from "./vocabulary";

const studyAnswers = ["forgot", "unsure_wrong", "unsure_right", "remembered", "familiar"] as const;
export type StudyAnswer = typeof studyAnswers[number];
export function isStudyAnswer(value: unknown): value is StudyAnswer {
  return studyAnswers.some(answer => answer === value);
}
export interface StudyMemory {
  due: string; stability: number; difficulty: number; elapsed_days: number;
  scheduled_days: number; reps: number; lapses: number; state: number;
  learning_steps: number; last_review?: string;
}
export interface StudyCard {
  id: string; entry_id: string; mode: string; memory: StudyMemory; version: number;
  suspended: boolean; anki_pending: boolean; created_at: string;
}
export interface StudySettings {
  displayOrder?: "ordered" | "random";
  motion?: boolean;
  reviewBudgetVersion?: number;
  reviewExtraDay?: string; reviewExtraCount?: number;
  learningOrder?: "review_first" | "mixed"; reviewsPerNew?: number;
  workloadVersion?: number; naturalBelow?: number; blockNewAt?: number; oldestPercent?: number;
  newPerDay?: number; reviewsPerDay: number; retention: number;
  forgotMinutes?: number; unsureMinutes?: number;
  pausedUntil: string | null; reminders: boolean; includeAnki: boolean;
}
export interface StudyReview {
  id: string; card_id: string; answer: StudyAnswer; rating: number; reviewed_at: string;
  active_ms: number; undone: boolean; previous: StudyMemory; next: StudyMemory;
}
/** Small authoritative acknowledgement; never contains the vocabulary library. */
export interface StudyReviewReceipt {
  serverNow: string; card: StudyCard; review: StudyReview;
  todayStats?: StudySnapshot["daily"][number];
}
export interface StudyWorkload {
  due: number; hadOverdue: boolean; natural: boolean; newLocked: boolean; rewardTarget: number;
}
export interface StudyDay {
  workload?: StudyWorkload | null; opened?: boolean; checkin_protected?: boolean;
  day: string; card_ids: string[]; new_ids: string[]; settings: StudySettings;
  reward_points: number; review_checkin?: boolean; completed_at: string | null; new_completed: number; streak: number;
}
export interface StudyMilestone { days:number; points:number; plan:"basic"|"plus"|"max"|null; months:number; }
export interface StudyReward { milestone:number; points:number; plan:string|null; months:number; earned_at:string; activated_at:string|null; ends_at:string|null; }
export type VoucherChoice = "clothes" | "shoes";
export interface StudyVoucher { milestone:number; unit:number; earned_day:string; redeemed_at:string|null; choice:VoucherChoice|null; }
export interface StudyClaim { id:string; day:string|null; milestone:number|null; points:number; claimed_points:number; plan:string|null; months:number; earned_at:string; claimed_at:string|null; }
export interface StudyPolicy {
  rewardsEnabled: boolean; pointsPerNew: number; dailyRewardCap: number; rewardDays: number;
  streakMinNew:number; milestones:StudyMilestone[];
  profileEnabled: boolean; profileCost: number; minimumReadingMinutes: number; minimumLookups: number;
}
export interface StudySnapshot {
  offlinePermit?: string; previousNatural?: boolean; checkinDays?: string[]; previousCheckin?: Pick<StudyDay,"day"|"workload"|"opened"|"checkin_protected"|"completed_at"|"review_checkin"|"streak">; rewardSyncPending?: boolean;
  ankiPendingCount?:number;
  serverNow: string; settings: StudySettings; cards: StudyCard[]; entries: VocabularyEntry[];
  today: StudyDay | null; reviews: StudyReview[];
  daily: Array<{ day: string; cards: number; new_cards?:number; review_cards?:number; learning_cards?:number; active_ms: number; successes: number; reviews: number }>;
  policy: StudyPolicy;
  streak: { current:number; best:number; last_day:string|null }; rewards:StudyReward[];
  claims:StudyClaim[];
  vouchers?:StudyVoucher[];
}
