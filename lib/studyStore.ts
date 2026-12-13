import "server-only";
import {issueStudyOfflinePermit} from "./studyOfflinePermit";
import { createHash } from "node:crypto";
import { accountFetch } from "@/lib/accountStore";
import { DEFAULT_STUDY_SETTINGS, newMemory, shanghaiDay, buildStudyPlan, studyPaused, budgetSettings, studyWorkload, studyDayStart } from "@/lib/studyScheduler";
import type { StudyCard, StudyDay, StudyPolicy, StudyReview, StudySettings, StudySnapshot, StudyVoucher } from "@/types/study";
import type { VocabularyEntry } from "@/types/vocabulary";

export async function studyRpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  return accountFetch<T>("rpc/study_" + name, { method: "POST", body: JSON.stringify(args) });
}
export async function studyRows<T>(table: string, userId: string, select = "*", extra = "", maxRows = 50000): Promise<T[]> {
  const all: T[] = [];
  for (let offset = 0; offset < maxRows; offset += 500) {
    const rows = await accountFetch<T[]>(table + "?user_id=eq." + encodeURIComponent(userId) + "&select=" + select + extra + "&limit=500&offset=" + offset);
    all.push(...rows);
    if (rows.length < 500) return all;
  }
  throw new Error("Study collection exceeds supported page bound");
}
export async function getStudySettings(userId: string): Promise<StudySettings> {
  const rows = await accountFetch<Array<{ settings: Partial<StudySettings> }>>("study_settings?user_id=eq." + encodeURIComponent(userId) + "&select=settings&limit=1");
  return budgetSettings({ ...DEFAULT_STUDY_SETTINGS, ...rows[0]?.settings, workloadVersion:rows[0]?.settings.workloadVersion, reviewBudgetVersion:rows[0]?.settings.reviewBudgetVersion });
}
export async function getStudyCheckinDays(userId:string) {
  const days=await studyRows<{day:string}>("study_days",userId,"day","&streak=gt.0&order=day.asc");
  return days.map(row=>row.day);
}
export async function getStudyPolicy(): Promise<StudyPolicy> {
  const rows = await accountFetch<Array<{ policy: StudyPolicy }>>("study_policy?id=eq.true&select=policy");
  if (!rows[0]) throw new Error("Study policy unavailable");
  return rows[0].policy;
}
// Project JSON fields in PostgreSQL: discarding dictionaryResult after fetching
// every saved dictionary still makes each answer scale with the entire library.
const STUDY_ENTRY_FIELDS: Array<Exclude<keyof VocabularyEntry, "dictionaryResult">> = [
  "id", "word", "lemma", "phonetic", "phoneticFor", "partOfSpeech", "basicMeaning", "contextMeaning",
  "sentenceTranslation", "usageNote", "collocation", "exampleEnglish", "exampleChinese", "sourceSentence",
  "previousSentence", "nextSentence", "sourceArticle", "difficulty", "shouldAddToVocabulary", "createdAt",
  "updatedAt", "anki", "dictionaryUpdatedAt", "explanationUpdatedAt", "entryKind", "sentenceStudyEnabled",
];
export const STUDY_ENTRY_SELECT = "object_key," + STUDY_ENTRY_FIELDS.map(field => `${field}:payload->${field}`).join(",");
export async function getStudyEntries(userId: string): Promise<VocabularyEntry[]> {
  const rows = await studyRows<VocabularyEntry & { object_key: string }>("user_data_objects", userId, STUDY_ENTRY_SELECT, "&kind=eq.vocabulary&deleted_at=is.null&order=object_key.asc");
  return rows.filter(r => r.id === r.object_key && typeof r.word === "string" && r.anki)
    .map(({ object_key, ...entry }) => { void object_key; return entry; });
}
/** Read a single saved result; this never generates content or changes a card. */
export async function getStudyEntry(userId: string, id: string): Promise<VocabularyEntry | null> {
  const rows = await accountFetch<Array<{ object_key: string; payload: VocabularyEntry }>>(
    "user_data_objects?user_id=eq." + encodeURIComponent(userId) + "&kind=eq.vocabulary&deleted_at=is.null&object_key=eq." + encodeURIComponent(id) + "&select=object_key,payload&limit=1",
  );
  const row = rows[0];
  return row?.object_key === id && row.payload?.id === id && typeof row.payload.word === "string" && row.payload.anki ? row.payload : null;
}
/** The home reminder needs no word list, card memories, review history or plan IDs. */
export async function getStudyReminder(userId: string): Promise<{ settings: StudySettings; today: Pick<StudyDay, "day" | "completed_at"> | null }> {
  const [settings, days] = await Promise.all([
    getStudySettings(userId),
    accountFetch<Array<Pick<StudyDay, "day" | "completed_at">>>("study_days?user_id=eq." + encodeURIComponent(userId) + "&day=eq." + shanghaiDay(new Date()) + "&select=day,completed_at&limit=1"),
  ]);
  return { settings, today: days[0] ?? null };
}
/** Idle polls transfer no dictionaries, FSRS memories, or review history. */
export function studyEntriesRevision(entries: VocabularyEntry[]): string {
  return createHash("sha256").update(JSON.stringify(entries)).digest("hex");
}
export async function getStudyRevision(userId: string): Promise<string> {
  const day=shanghaiDay(new Date());
  const state=await Promise.all([
    studyRows("study_cards",userId,"id,version,suspended,anki_pending","&order=id.asc"),
    getStudySettings(userId),
    studyRows("study_vouchers",userId,"milestone,unit,redeemed_at,choice","&order=milestone.asc,unit.asc"),
    accountFetch("study_days?user_id=eq."+encodeURIComponent(userId)+"&day=eq."+day+"&select=*&limit=1"),
    accountFetch("user_data_objects?user_id=eq."+encodeURIComponent(userId)+"&kind=eq.vocabulary&select=object_key,updated_at,deleted_at&order=updated_at.desc,object_key.desc&limit=1"),
  ]);
  return createHash("sha256").update(JSON.stringify([day,state])).digest("hex");
}
function isStudyEntry(entry: VocabularyEntry) {
  return entry.entryKind !== "sentence" || entry.sentenceStudyEnabled === true;
}
export async function reconcileStudyCards(userId: string, changedSentence?: VocabularyEntry): Promise<VocabularyEntry[]> {
  const cardFilter = changedSentence ? "&entry_id=eq." + encodeURIComponent(changedSentence.id) : "&order=id.asc";
  const [entries, cards] = await Promise.all([changedSentence ? [changedSentence] : getStudyEntries(userId), studyRows<StudyCard>("study_cards", userId, "*", cardFilter)]);
  const existing = new Map(cards.map(c => [c.entry_id, c]));
  const now = new Date();
  const eligible = entries.filter(isStudyEntry);
  const fresh = eligible.filter(e => !existing.has(e.id)).map(e => ({
    user_id: userId, id: createHash("sha256").update(e.id).digest("hex").slice(0, 40),
    entry_id: e.id, mode: e.anki.cardMode, memory: newMemory(now), anki_pending: Boolean(e.anki.ankiNoteId),
    reward_key:createHash("sha256").update(e.word.normalize("NFKC").toLowerCase().trim().replace(/\s+/g," ")).digest("hex"),
  }));
  for (let offset = 0; offset < fresh.length; offset += 100) {
    await accountFetch("study_cards?on_conflict=user_id,id", { method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify(fresh.slice(offset, offset + 100)) });
  }
  const active = new Set(eligible.map(e => e.id));
  const imported = new Map(entries.map(e => [e.id, Boolean(e.anki.ankiNoteId)]));
  for (const card of cards) {
    const suspended = !active.has(card.entry_id);
    const ankiPending = imported.get(card.entry_id) ?? card.anki_pending;
    if (card.suspended === suspended && card.anki_pending === ankiPending) continue;
    await accountFetch("study_cards?user_id=eq." + encodeURIComponent(userId) + "&id=eq." + encodeURIComponent(card.id),
      { method: "PATCH", body: JSON.stringify({ suspended, anki_pending: ankiPending }) });
  }
  return entries;
}
export async function getStudySnapshot(userId: string, prepared?: { entries: VocabularyEntry[]; start?: boolean }): Promise<StudySnapshot> {
  const now = new Date();
  const [settings, cards, entries, today, reviews, daily, policy, streakRows, rewards, claims, vouchers, checkinDays] = await Promise.all([
    getStudySettings(userId), studyRows<StudyCard>("study_cards", userId, "id,entry_id,mode,memory,version,suspended,anki_pending,created_at", "&order=id.asc"),
    prepared?.entries ?? getStudyEntries(userId),
    accountFetch<StudyDay[]>("study_days?user_id=eq." + encodeURIComponent(userId) + "&day=lte." + shanghaiDay(now) + "&select=*&order=day.desc&limit=2"),
    studyRows<StudyReview>("study_reviews",userId,"id,card_id,answer,rating,reviewed_at,active_ms,undone,previous,next","&reviewed_at=gte."+encodeURIComponent(new Date(studyDayStart(shanghaiDay(now)).getTime()-86400000).toISOString())+"&order=reviewed_at.desc,id.desc"),
    studyRpc<StudySnapshot["daily"]>("daily_stats_v3", { p_user: userId }), getStudyPolicy(),
    studyRows<{current:number;best:number;last_day:string|null}>("study_streaks",userId,"current,best,last_day"),
    studyRows<StudySnapshot["rewards"][number]>("study_rewards",userId,"milestone,points,plan,months,earned_at,activated_at,ends_at","&order=milestone.asc"),
    studyRows<StudySnapshot["claims"][number]>("study_claims",userId,"id,day,milestone,points,claimed_points,plan,months,earned_at,claimed_at","&order=earned_at.desc"),
    studyRows<StudyVoucher>("study_vouchers",userId,"milestone,unit,earned_day,redeemed_at,choice","&order=earned_day.desc,milestone.asc,unit.asc"),getStudyCheckinDays(userId),
  ]);
  const ids = new Set(entries.filter(isStudyEntry).map(e => e.id));
  const active=cards.filter(c=>ids.has(c.entry_id)&&!c.suspended);
  const visible=active.filter(c=>!c.anki_pending||settings.includeAnki);
  const visibleIds=new Set(visible.map(c=>c.entry_id));
  const previous=today[0];
  const previousNatural=Boolean(previous?.workload?.natural);
  let plan=previous?.day===shanghaiDay(now)?previous:null;
  if ((plan||prepared?.start) && !studyPaused(settings,now)) {
    const workload=studyWorkload(visible,settings,now,previous,reviews);
    const planned=buildStudyPlan(visible,settings,now,plan,reviews,workload);
    if (!plan||JSON.stringify(planned)!==JSON.stringify(plan.card_ids)||
      Object.entries(workload).some(([k,v])=>plan?.workload?.[k as keyof typeof workload]!==v)||
      Object.entries(settings).some(([k,v])=>plan?.settings[k as keyof StudySettings]!==v))
      plan=await studyRpc<StudyDay>("start_day_workload_v7",{p_user:userId,p_ids:planned,p_settings:settings,p_at:now.toISOString()});
  }
  const prior=today.find(row=>row.day<shanghaiDay(now));
  const previousCheckin=prior&&{day:prior.day,workload:prior.workload,opened:prior.opened,checkin_protected:prior.checkin_protected,
    completed_at:prior.completed_at,review_checkin:prior.review_checkin,streak:prior.streak};
  return { previousNatural,previousCheckin,checkinDays, offlinePermit:issueStudyOfflinePermit(userId), serverNow: now.toISOString(), settings, cards: visible, ankiPendingCount:active.filter(c=>c.anki_pending).length,
    // Full dictionaries remain in synced vocabulary/cache objects. Read one saved
    // result when opening a card instead of repeating every dictionary per answer.
    entries:entries.filter(e=>visibleIds.has(e.id) || e.entryKind === "sentence").map(entry=>({...entry,dictionaryResult:undefined})), today: plan, reviews, daily, policy,
    streak:streakRows[0]??{current:0,best:0,last_day:null},rewards,claims,vouchers };
}
export async function saveStudySettings(userId: string, settings: StudySettings) {
  await accountFetch("study_settings?on_conflict=user_id", { method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ user_id: userId, settings, updated_at: new Date().toISOString() }) });
}
