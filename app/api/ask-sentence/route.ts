import { extensionRequestUser } from "@/lib/extensionIdentity";
import { searchExtensionWeb } from "@/lib/extensionWebSearch";
import { searchDocumentKnowledge } from "@/lib/documentKnowledge";
import { providerName } from "@/lib/providerFailover";
import { extensionSelectionMode } from "@/lib/browserExtensionSelection";
import { LATIN_PHRASE_PATTERN } from "@/lib/latinWords";
import {withModelContext} from '@/lib/modelSettings';
import { NextResponse } from "next/server";
import { DeepSeekHttpError, MissingDeepSeekEnvError, sanitizeSentenceQuestionRequest } from "@/lib/deepseek";
import { ClientRequestCancelledError } from "@/lib/requestCancellation";
import { answerSentenceQuestionWithDeepSeek, planDocumentKnowledgeSearch, sentenceQuestionFailure } from "@/lib/sentenceQuestion";
import type { SentenceQuestionRequest } from "@/types/reader";
import { readJsonBody, RequestBodyTooLargeError } from "@/lib/limitedBody";
import { acquireAiSlot } from "@/lib/costConcurrency";
import { finishUsage, recordUsageExecution, refundUsage } from "@/lib/accountStore";
import { gateUsage, usageErrorResponse } from "@/lib/usageGate";
import { estimateDeepSeekCostMicrousd } from "@/lib/usageCost";
import { recordServerError, reportReference } from "@/lib/serverErrorReporting";

export const maxDuration = 60;

function isReadingSelection(word: string) {
  const text = word.trim();
  if (!text || word.length > 5000) return false;
  return Boolean(extensionRequestUser()) || LATIN_PHRASE_PATTERN.test(text) || extensionSelectionMode(text) !== null;
}

function isValidRequestBody(body: unknown): body is SentenceQuestionRequest {
  const input = body as Partial<SentenceQuestionRequest>;
  return (
    typeof input?.word === "string" &&
    typeof input.sentence === "string" &&
    typeof input.previousSentence === "string" &&
    typeof input.nextSentence === "string" &&
    typeof input.question === "string" &&
    input.question.trim().length > 0 &&
    (input.document ? input.word.length <= 12000 && typeof input.document.title === "string"
      && Array.isArray(input.document.blocks) && input.document.blocks.length <= 240
      && input.document.blocks.every(b => b && typeof b.id === "string" && typeof b.text === "string" && b.text.length <= 32000)
      && input.document.blocks.reduce((n,b) => n+b.text.length,0) <= 64000
      : isReadingSelection(input.word))
    && (input.searchQuery === undefined || typeof input.searchQuery === "string")
    && (input.autoSearch === undefined || typeof input.autoSearch === "boolean")
    && (input.history === undefined || Array.isArray(input.history) && input.history.length <= 512 && input.history.every(t => t && typeof t.question === "string" && typeof t.answer === "string"))
  );
}

async function handlePOST(request: Request) {
  let body: unknown;
  let actionId = "";

  try {
    body = await readJsonBody(request, 384 * 1024);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return NextResponse.json({ error: "请求内容过大。" }, { status: 413 });
    }
    return NextResponse.json({ error: "请求体必须是合法 JSON。" }, { status: 400 });
  }

  if (!isValidRequestBody(body)) {
    return NextResponse.json(
      { error: "请求缺少当前划词、所在句、上下文或问题内容。" },
      { status: 400 },
    );
  }

  try {
    actionId = (await gateUsage(request, {
      feature: "sentence_question",
      metricKey: "lookup_generation",
      guestMetricKey: "guest_article_lookup",
      units: 1,
      loginRequired: true,
    })).actionId;
  } catch (error) {
    return usageErrorResponse(error) ?? NextResponse.json({ error: "用量校验失败。" }, { status: 500 });
  }

  const releaseSlot = await acquireAiSlot(request.signal);
  if (!releaseSlot) {
    if (request.signal.aborted) {
      await refundUsage(actionId, "cancelled", "client_cancelled").catch(() => undefined);
      return new Response(null, { status: 499 });
    }
    await refundUsage(actionId, "failed", "local_concurrency").catch(() => undefined);
    return NextResponse.json({ error: "AI 服务当前请求较多，请稍后再试。" }, { status: 503, headers: { "Retry-After": "3" } });
  }

  try {
    const webSearch = Boolean(extensionRequestUser());
    const safeRequest = sanitizeSentenceQuestionRequest({ ...body, webSearch });
    let searchQuery=safeRequest.searchQuery ?? "";
    let planningFailed=false;
    if((webSearch || safeRequest.document && safeRequest.autoSearch) && !searchQuery){
      try{
        const plan=await planDocumentKnowledgeSearch(safeRequest,request.signal);
        searchQuery=plan.query;
        await recordUsageExecution({actionId,route:"/api/ask-sentence/search-plan",provider:providerName(plan.model),model:plan.model,promptTokens:plan.usage.prompt_tokens,promptCacheHitTokens:plan.usage.prompt_cache_hit_tokens,promptCacheMissTokens:plan.usage.prompt_cache_miss_tokens,completionTokens:plan.usage.completion_tokens,estimatedCostMicrousd:estimateDeepSeekCostMicrousd(plan.model,plan.usage),status:"succeeded"}).catch(()=>undefined);
      }catch{request.signal.throwIfAborted();planningFailed=true;}
    }
    const knowledge = webSearch ? (searchQuery ? await searchExtensionWeb(searchQuery, request.signal) : { sources: [], notice: planningFailed ? "未能确定检索关键词，本次未取得联网资料。" : "本次根据语言知识回答，未调用联网搜索。" }) : safeRequest.document && searchQuery ? await searchDocumentKnowledge(searchQuery, request.signal) : { sources: [], notice: planningFailed ? "自动检索暂时不可用，本次使用一般知识与论文内容回答，未取得外部来源。" : "" };
    const result = await answerSentenceQuestionWithDeepSeek(safeRequest, knowledge.sources, request.signal);
    await recordUsageExecution({ actionId, route: "/api/ask-sentence", provider: result.provider, model: result.model, promptTokens: result.usage.prompt_tokens, promptCacheHitTokens: result.usage.prompt_cache_hit_tokens, promptCacheMissTokens: result.usage.prompt_cache_miss_tokens, completionTokens: result.usage.completion_tokens, estimatedCostMicrousd: estimateDeepSeekCostMicrousd(result.model, result.usage), status: "succeeded" }).catch(() => undefined);
    await finishUsage(actionId, "succeeded").catch(() => undefined);
    return NextResponse.json({ answer: result.answer, sources: knowledge.sources.map(({ title, url }) => ({ title, url })), searchNotice: knowledge.notice, searchQuery });
  } catch (error) {
    if (request.signal.aborted || error instanceof ClientRequestCancelledError) {
      await refundUsage(actionId, "cancelled", "client_cancelled").catch(() => undefined);
      return new Response(null, { status: 499 });
    }
    const { status, code, message } = sentenceQuestionFailure(error);
    await refundUsage(actionId, "failed", code).catch(() => undefined);
    const configurationError = error instanceof MissingDeepSeekEnvError;
    const report = await recordServerError(request, {
      category: configurationError ? "configuration" : "provider",
      severity: configurationError ? "critical" : "error",
      operation: "sentence_question",
      endpoint: "/api/ask-sentence",
      userMessage: message,
      code,
      metadata: error instanceof DeepSeekHttpError ? { upstreamStatus: error.status } : undefined,
      httpStatus: status,
    }, error);
    console.error("Sentence question request failed", error);
    return NextResponse.json(
      { error: message, code, ...reportReference(report) },
      { status },
    );
  } finally {
    releaseSlot();
  }
}

export function POST(request:Request){return withModelContext("question",()=>handlePOST(request));}
