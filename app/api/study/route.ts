import { NextResponse } from "next/server";
import { accountFetch } from "@/lib/accountStore";
import { getAuthenticatedUser } from "@/lib/userAuth";
import { requestExternalOrigin } from "@/lib/requestSecurity";
import { readJsonBody, RequestBodyTooLargeError } from "@/lib/limitedBody";
import { sanitizeStudySettings, scheduleStudy, shanghaiDay, STUDY_ALGORITHM, studyPaused, studyRating } from "@/lib/studyScheduler";
import { getStudyEntry, studyEntriesRevision, getStudyReminder, getStudyRevision, getStudySettings, getStudySnapshot, reconcileStudyCards, saveStudySettings, studyRpc } from "@/lib/studyStore";
import { isStudyAnswer } from "@/types/study";
import type { StudyCard, StudyDay, StudyReview, StudySnapshot } from "@/types/study";
import { recordServerError } from "@/lib/serverErrorReporting";
import { compactStudyResponse, STUDY_COMPACT_FORMAT } from "@/lib/studyTransport";
import { saveStudyLocalEvent } from "@/lib/studyOfflineServer";


export const dynamic = "force-dynamic";
class StudyError extends Error { constructor(message: string, public status = 400, public code = "") { super(message); } }
async function owner(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) throw new StudyError("登录后即可开始复习。", 401);
  const expected = request.headers.get("X-Context-Account");
  if (expected && expected !== user.id) throw new StudyError("账号已切换，请刷新后继续。", 409);
  if (request.method !== "GET") {
    const origin = request.headers.get("origin");
    if (!origin || origin !== requestExternalOrigin(request)) throw new StudyError("请在本站完成学习操作。", 403);
  }
  const profiles = await accountFetch<Array<{status: string}>>("account_profiles?user_id=eq." + encodeURIComponent(user.id) + "&select=status&limit=1");
  if (profiles[0]?.status !== "active") throw new StudyError("此账号暂时无法使用复习服务。", 403);
  return user.id;
}
function result(request: Request, data: unknown) { return NextResponse.json(request.headers.get("X-Study-Format") === STUDY_COMPACT_FORMAT ? compactStudyResponse(data) : data, { headers: { "Cache-Control": "private, no-store", Vary: "Cookie, X-Study-Format" } }); }
async function failure(error: unknown,request:Request) {

  if (error instanceof StudyError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  if (error instanceof RequestBodyTooLargeError) return NextResponse.json({ error: "请求内容过大。" }, { status: 413 });
  console.error("[study]", error instanceof Error ? error.message : "unknown");
  await recordServerError(request,{category:"service",operation:"vocabulary_study",endpoint:"/api/study",userMessage:"学习记录暂时无法读取或保存。",httpStatus:503},error);
  return NextResponse.json({ error: "学习记录暂时无法读取或保存，请稍后重试。进度不会被自动重置。" }, { status: 503 });
}
export async function GET(request: Request) {
  try {
    const userId = await owner(request);
    const query = new URL(request.url).searchParams;
    if (query.has("dictionaryBatch")) {
      const { dictionaryBatch } = await import("@/lib/studyDictionaryBatch");
      return result(request, await dictionaryBatch(userId));
    }
    if (query.has("entry")) {
      const id = query.get("entry") ?? "";
      if (!id || id.length > 500) throw new StudyError("这个词条已移除。", 404, "state_changed");
      const entry = await getStudyEntry(userId, id);
      if (!entry) throw new StudyError("这个词条已移除。", 404, "state_changed");
      return result(request, { entry });
    }
    if (query.get("summary") === "1") return result(request, await getStudyReminder(userId));
    await studyRpc("settle_rewards",{p_user:userId});
    return result(request, await getStudySnapshot(userId));
  } catch (error) { return failure(error,request); }
}
export async function POST(request: Request) {
  try {
    const userId = await owner(request);
    let body: Record<string, unknown>;
    try { body = await readJsonBody<Record<string, unknown>>(request, 8192); } catch (error) {
      if (error instanceof RequestBodyTooLargeError) throw error;
      throw new StudyError("请求格式不正确。");
    }
    const op = body.op;
    if (op === "dictionaryBatch") {
      if (request.headers.get("X-Context-Account") !== userId) throw new StudyError("请刷新账号后重试。", 409);
      const { dictionaryBatch } = await import("@/lib/studyDictionaryBatch");
      const status = await dictionaryBatch(userId, body);
      if (!status) throw new StudyError("此账号无法更新词典。", 403);
      return result(request, status);
    }
    if (op === "sentence_study") {
      if (typeof body.id !== "string" || !/^sentence-[a-f0-9]{64}$/.test(body.id) || typeof body.enabled !== "boolean") throw new StudyError("好句或背诵选项无效。");
      const { setSentenceStudyEnabled, SavedSentenceWriteError } = await import("@/lib/savedSentencesServer");
      try {
        const entry = await setSentenceStudyEnabled(userId, body.id, body.enabled);
        await reconcileStudyCards(userId, entry);
        return result(request, { entry });
      } catch (error) {
        if (error instanceof SavedSentenceWriteError) throw new StudyError(error.message, error.status);
        throw error;
      }
    }
    if(op==="local_revision")return result(request,{revision:await getStudyRevision(userId)});
    if(op==="local_event")return result(request,await saveStudyLocalEvent(userId,body.event));
    if (op === "prepare") {const entries=await reconcileStudyCards(userId);return result(request, await getStudySnapshot(userId,{entries}));}
    if (op === "start" || op === "local_refresh") {
      // Hash the state before preparing the snapshot. A concurrent write will be
      // picked up by the next check even if preparation spans that write.
      const revision=op==="local_refresh"&&typeof body.knownRevision==="string"
        ?await getStudyRevision(userId):undefined;
      if(revision&&revision===body.knownRevision)return result(request,{unchanged:true,revision});
      const entries=await reconcileStudyCards(userId);
      // Background local refreshes retain the fifteen-minute undo window.
      // Explicit completion/claims remain server-only operations.
      const recent=op==="local_refresh"?await accountFetch<Array<{id:string}>>("study_reviews?user_id=eq."+userId+"&undone=eq.false&reviewed_at=gt."+encodeURIComponent(new Date(Date.now()-15*60000).toISOString())+"&select=id&limit=1"):[];
      if(!recent.length)await studyRpc("settle_rewards",{p_user:userId});
      await getStudySnapshot(userId,{entries,start:true});
      const snapshot=await getStudySnapshot(userId,{entries});
      if((revision||op==="start")&&request.headers.get("X-Study-Format")==="offline-v1"){
        const entryRevision=studyEntriesRevision(snapshot.entries);
        return result(request,{...snapshot,revision,entryRevision,entries:revision&&entryRevision===body.knownEntryRevision?null:snapshot.entries});
      }
      return result(request,snapshot);
    }
    if(op==="visit"){
      const day=shanghaiDay(new Date());
      await studyRpc("open_day_v7",{p_user:userId,p_day:day});
      return result(request,await getStudySnapshot(userId));
    }
    if (op === "settings" || op === "pause" || op === "resume") {
      const current = await getStudySettings(userId);
      let next = current;
      if (op === "settings") {
        try { next = sanitizeStudySettings(body.settings, current); } catch (e) { throw new StudyError((e as Error).message); }
      } else if (op === "pause") {
        const days = Number(body.days);
        if (![1,3,7,14,30].includes(days)) throw new StudyError("请选择暂停天数。");
        next = { ...current, pausedUntil: new Date(Date.now() + days * 86400000).toISOString() };
      } else next = { ...current, pausedUntil: null };
      if(op==="pause")await studyRpc("pause",{p_user:userId,p_settings:next});
      else await saveStudySettings(userId, next);
      return result(request, await getStudySnapshot(userId));
    }
    const cardId = String(body.cardId ?? "");
    if(op==="activateMembership"){
      if(!Number.isSafeInteger(body.milestone))throw new StudyError("奖励记录无效。");
      const claims=await accountFetch<Array<{claimed_at:string|null}>>("study_claims?user_id=eq."+encodeURIComponent(userId)+"&milestone=eq."+body.milestone+"&select=claimed_at");
      if(claims.some(c=>!c.claimed_at))throw new StudyError("请先在奖励页领取这份会员奖励。",409);
      const reward=await studyRpc<{activated?:boolean;existingPlan?:boolean}>("activate_membership",{p_user:userId,p_milestone:body.milestone});
      if(!reward.activated)throw new StudyError(reward.existingPlan?"你正在使用不同档位的会员。奖励已保留，可在当前会员到期后启用。":"没有可启用的会员奖励。",409);
      return result(request, await getStudySnapshot(userId));
    }
    if(op==="redeemVoucher"){
      if(!Number.isInteger(body.milestone)||!Number.isInteger(body.unit)||
        (body.choice!=null && body.choice!=="clothes" && body.choice!=="shoes")) throw new StudyError("兑换选项无效。");
      const redeemed=await studyRpc<{redeemed?:boolean;invalidChoice?:boolean}>("redeem_voucher",{
        p_user:userId,p_milestone:body.milestone,p_unit:body.unit,p_choice:body.choice??null});
      if(!redeemed.redeemed) throw new StudyError(redeemed.invalidChoice?"请选择衣服或鞋。":"没有找到这张奖励券。",409);
      return result(request,await getStudySnapshot(userId));
    }
    if(op==="claimReward"){
      const id=String(body.id??"");
      if(!/^(daily:\d{4}-\d{2}-\d{2}|milestone:\d{1,5})$/.test(id))throw new StudyError("奖励记录无效。");
      const claimed=await studyRpc<{claimed?:boolean;points?:number}>("claim_reward",{p_user:userId,p_id:id});
      if(!claimed.claimed)throw new StudyError("这份奖励暂时无法领取，请稍后再试。",409);
      return result(request, {claimed,snapshot:await getStudySnapshot(userId)});
    }
    if (op === "present" || op === "review") {
      if (!/^[a-f0-9]{40}$/.test(cardId) || !Number.isSafeInteger(body.version)) throw new StudyError("这张卡片已变化，请刷新学习记录。");
      const rows = await accountFetch<StudyCard[]>("study_cards?user_id=eq." + encodeURIComponent(userId) + "&id=eq." + cardId + "&limit=1");
      const card = rows[0];
      if (!card || card.suspended) throw new StudyError("这个词条已移除。", 404, "state_changed");
      if (card.anki_pending && !(await getStudySettings(userId)).includeAnki) throw new StudyError("这个词的历史进度尚未迁移，暂不加入复习。", 409, "state_changed");
      if (op === "present") {
        const state = await studyRpc<Record<string,unknown>>("present_workload_v7", { p_user: userId, p_card: cardId, p_version: body.version });
        if (!state.token) throw new StudyError("这张卡片暂时不能作答，请刷新学习记录。", 409, "presentation_changed");
        return result(request, state);
      }
      const answer = body.answer;
      if (!isStudyAnswer(answer)) throw new StudyError("请选择本次回忆结果。");
      if (!/^[0-9a-f-]{36}$/i.test(String(body.id)) || !/^[0-9a-f-]{36}$/i.test(String(body.token))) throw new StudyError("本次答题凭据无效。");
      const [settings, days] = await Promise.all([
        getStudySettings(userId),
        accountFetch<Array<Pick<StudyDay, "settings">>>("study_days?user_id=eq." + encodeURIComponent(userId) + "&day=eq." + shanghaiDay(new Date()) + "&select=settings&limit=1"),
      ]);
      const retention = days[0]?.settings.retention ?? settings.retention;
      const scheduled = scheduleStudy(card.memory, answer, new Date(), retention,settings);
      const saved = await studyRpc<Record<string,unknown>>("review_v3", {
        p_user: userId, p_id: body.id, p_card: cardId, p_version: body.version, p_token: body.token,
        p_answer: answer, p_rating: studyRating(answer), p_active: Math.max(0, Math.min(60000, Math.floor(Number(body.activeMs) || 0))),
        p_memory: scheduled.memory, p_algorithm: STUDY_ALGORITHM, p_parameters: { retention, forgotMinutes:settings.forgotMinutes??5, unsureMinutes:settings.unsureMinutes??10, shortTermStrategy:"explicit-again-hard-v1", fuzz: false },
      });
      if (saved.dayChanged) throw new StudyError("正在更新今日计划，本次答案仍然保留。", 409, "day_changed");
      if (!saved.saved && !saved.duplicate) throw new StudyError(saved.tooFast ? "请先回忆并核对答案，再记录结果。" : "学习状态已变化，本次没有重复记分。已保留服务器上的最新进度。", 409, saved.tooFast ? "too_fast" : "state_changed");
      if (body.response === "receipt") {
        // Confirm the committed ledger before any library reconciliation or reward
        // refresh. Those reads must never turn a saved answer into a timeout.
        const [cards,reviews,daily]=await Promise.all([
          accountFetch<StudyCard[]>("study_cards?user_id=eq."+encodeURIComponent(userId)+"&id=eq."+cardId+"&select=id,entry_id,mode,memory,version,suspended,anki_pending,created_at&limit=1"),
          accountFetch<StudyReview[]>("study_reviews?user_id=eq."+encodeURIComponent(userId)+"&id=eq."+encodeURIComponent(String(body.id))+"&select=id,card_id,answer,rating,reviewed_at,active_ms,undone,previous,next&limit=1"),
          studyRpc<StudySnapshot["daily"]>("daily_stats_v3",{p_user:userId}),
        ]);
        if(!cards[0]||!reviews[0])throw new Error("Committed study receipt unavailable");
        const serverNow=new Date();
        return result(request, {saved:true,id:body.id,receipt:{serverNow:serverNow.toISOString(),card:cards[0],review:reviews[0],todayStats:daily.find(d=>d.day===shanghaiDay(serverNow))}});
      }
      if(scheduled.memory.state===2)await reconcileStudyCards(userId);
      await studyRpc("settle_rewards",{p_user:userId});
      const updated=await getStudySnapshot(userId);
      return result(request, { saved: true, id: body.id, snapshot: updated });
    }
    if (op === "undo") {
      if (!/^[0-9a-f-]{36}$/i.test(String(body.id))) throw new StudyError("记录无效。");
      const saved = await studyRpc<Record<string,unknown>>("undo_flexible", { p_user: userId, p_id: body.id });
      if (!saved.saved && !saved.duplicate) throw new StudyError(saved.settled?"这次作答已经计入奖励，无法撤销。":"仅能撤销十五分钟内、尚未再次作答的那次记录。", 409);
      return result(request, await getStudySnapshot(userId));
    }
    if (op === "complete") {
      await reconcileStudyCards(userId);
      const completion = await studyRpc("settle_rewards", { p_user: userId });
      return result(request, { completion, snapshot: await getStudySnapshot(userId) });
    }
    throw new StudyError("学习操作无效。");
  } catch (error) { return failure(error,request); }
}
