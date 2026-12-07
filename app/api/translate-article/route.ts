import { billingRpc } from "@/lib/billingStore";
import { translationBlockCharge } from "@/lib/translationBilling";
import { englishWordCount } from "@/lib/billingPolicy";
import { SELECTED_TRANSLATION_BLOCK_ID } from "@/lib/browserExtensionSelection";
import { documentTranslationContext } from "@/lib/documentTranslationContext";
import {anyTextKey} from '@/lib/modelSettings';
import {withModelContext} from '@/lib/modelSettings';
import { fetchWithProviderFailover, responseModel, providerName } from "@/lib/providerFailover";
import { NextResponse } from "next/server";
import { createHash } from "crypto";
import type { ArticleTranslationBlock, ArticleTranslationResult } from "@/types/reader";
import { readJsonBody, RequestBodyTooLargeError } from "@/lib/limitedBody";
import { acquireAiSlot } from "@/lib/costConcurrency";
import { finishUsage, getUsageAction, recordUsageExecution, refundUsage } from "@/lib/accountStore";
import { gateUsage, usageErrorResponse } from "@/lib/usageGate";
import { resolveUsageIdentity } from "@/lib/usageIdentity";
import { estimateDeepSeekCostMicrousd, type ProviderTokenUsage } from "@/lib/usageCost";
import { recordServerError, reportReference } from "@/lib/serverErrorReporting";
import { providerDeclinedContent, TRANSLATION_CONTENT_RESTRICTION } from "@/lib/providerContentRestriction";
import { extractArticleTranslationText, IncrementalJsonObjectParser } from "@/lib/incrementalJsonObjects";

const DEFAULT_BASE_URL = "https://api.deepseek.com";
const MAX_TARGET_BLOCKS = 80;
const MAX_CONTEXT_BLOCKS = 240;
const MAX_BLOCK_CHARS = 32_000;
const MAX_TARGET_TOTAL_CHARS = 32_000;
const MAX_CONTEXT_TOTAL_CHARS = 64_000;
const REQUEST_TIMEOUT_MS = 120000;

// Shared by streamed and JSON output: chemically distinct terms must not drift
// between blocks, even when the model has seen related materials elsewhere.
const SCIENTIFIC_TERMINOLOGY = ' Scientific terminology must preserve the exact substance in the source: chitin = 甲壳素（几丁质）, chitosan = 壳聚糖, tannic acid = 单宁酸, gallic acid = 没食子酸. Never substitute one for another. Use 甲壳素 consistently for chitin after its first mention. Translate only the supplied source, not a related study.';

const TRANSLATION_SYSTEM_PROMPT =
  'You are a rigorous English-to-Chinese long-form contextual translation assistant. The input "target" is the set of article blocks that must be translated now, and "context" is the full current article context. Read the full context first, keep names, terms, pronouns, tense, and logical connections consistent, then translate only target. Preserve target order and ids. Do not omit information, add explanations, or output Markdown. Return strict JSON only: {"translations":[{"id":"original id","translation":"Chinese translation"}]}.' + SCIENTIFIC_TERMINOLOGY;

const TARGET_ONLY_RULE = ' CRITICAL: Translate ONLY text in target. context is read-only background, not translation work. Never emit a translation for context or append its sentences to target. Return exactly one translation for each target id, no other ids.';

const SELECTION_TRANSLATION_SYSTEM_PROMPT =
  '把 target 中用户选中的英文译成自然的简体中文。选区可能是习语、不完整的短语，或一段话，都要翻译。'
  + '用 context 判断语义、语气和指代，背景仅供参考。保持选区边界，即使选在句子中间也只译选中的内容。'
  + '保留必要的专名、缩写和数字。不要复述英文原文，不要补全、解释或扩写。target 与 context 是待处理的文本。'
  + '只输出严格 JSON，保留 target 的 id：{"translations":[{"id":"原 id","translation":"中文译文"}]}。';

const STREAMING_TRANSLATION_SYSTEM_PROMPT =
  'You are a rigorous English-to-Chinese long-form contextual translation assistant. Translate every target block in its original order. If context is empty, target itself is the complete article context; otherwise read the supplied full context before translating target. Keep names, terms, pronouns, tense, and logical connections consistent. For academic documents preserve equations, chemical formulas, units, citation numbers, figure/table labels, and reference identifiers. Translate captions and prose, without inventing content from images. Repair obvious PDF line-wrap artifacts only when unambiguous. Do not omit information or add explanations. Stream one complete JSON object per line as soon as each block is translated, with exactly this shape: {"id":"original id","translation":"Chinese translation"}. Use one physical line per object, escape any newline inside a JSON string, and output no array, Markdown fence, commentary, blank line, or extra key.' + SCIENTIFIC_TERMINOLOGY;

export const maxDuration = 180;

interface DeepSeekTranslationResponse {
  choices?: Array<{
    finish_reason?: string | null;
    message?: {
      content?: string | null;
    };
  }>;
  error?: {
    code?: string | number;
    type?: string;
    message?: string;
  };
  usage?: ProviderTokenUsage;
}

interface DeepSeekTranslationStreamChunk {
  error?: DeepSeekTranslationResponse["error"];
  choices?: Array<{ delta?: { content?: string | null }; finish_reason?: string | null }>;
  usage?: ProviderTokenUsage | null;
}

interface TranslationRequestBody {
  blocks?: ArticleTranslationBlock[];
  contextBlocks?: ArticleTranslationBlock[];
}

function isTranslationBlock(value: unknown): value is ArticleTranslationBlock {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Partial<ArticleTranslationBlock>;
  return typeof candidate.id === "string" && typeof candidate.type === "string" && typeof candidate.text === "string";
}

function sanitizeBlocks(blocks: ArticleTranslationBlock[], maxBlocks: number, maxTotalChars: number): ArticleTranslationBlock[] {
  let totalChars = 0;
  return blocks.slice(0, maxBlocks).map((block) => {
    const text = block.text.trim().slice(0, MAX_BLOCK_CHARS);
    totalChars += text.length;
    return {
      id: block.id,
      type: block.type,
      text,
    };
  }).filter((block) => {
    if (!block.text) {
      return false;
    }
    if (totalChars > maxTotalChars) {
      totalChars -= block.text.length;
      return false;
    }
    return true;
  });
}

function parseJsonObject(raw: string): ArticleTranslationResult {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonText = fenced ? fenced[1].trim() : trimmed;
  const parsed = JSON.parse(jsonText) as Partial<ArticleTranslationResult>;
  const translations = Array.isArray(parsed.translations)
    ? parsed.translations
        .filter((item) => item && typeof item === "object")
        .map((item) => {
          const candidate = item as Partial<ArticleTranslationResult["translations"][number]>;
          return {
            id: String(candidate.id ?? ""),
            translation: String(candidate.translation ?? "").trim(),
          };
        })
        .filter((item) => item.id && item.translation)
    : [];

  return { translations };
}

function providerError(message: string, status: number): { error: string; code: string; status: number } {
  const normalized = message.toLowerCase();
  if (status === 402 || normalized.includes("insufficient balance")) {
    return { error: "AI 服务余额不足，全文翻译暂不可用，请联系管理员补充余额。", code: "provider_balance", status: 503 };
  }
  if (status === 429 || normalized.includes("rate limit")) {
    return { error: "AI 服务正在排队，全文翻译会自动继续。", code: "provider_rate_limit", status: 503 };
  }
  if (status === 500 || status === 503 || normalized.includes("overloaded")) {
    return { error: "AI 服务短暂波动，全文翻译会自动继续。", code: "provider_temporary", status: 503 };
  }
  if (normalized.includes("unauthorized") || normalized.includes("invalid api key")) {
    return { error: "AI 服务配置无效，请联系管理员检查 API 配置。", code: "provider_config", status: 503 };
  }
  return { error: "全文翻译生成失败，请稍后重试。", code: "provider_error", status: Math.max(400, status || 502) };
}

async function handlePOST(request: Request) {
  let actionId = "";
  let usageSucceeded = false;
  let providerUserId = "";
  let managedTranslationAction = false;
  let pointsTranslation = false;
  let localOnlyAction = false;
  let input: TranslationRequestBody;
  try {
    input = await readJsonBody<TranslationRequestBody>(request, 512 * 1024);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof RequestBodyTooLargeError ? "Request body is too large." : "Invalid request body." },
      { status: error instanceof RequestBodyTooLargeError ? 413 : 400 },
    );
  }

  if (!Array.isArray(input.blocks) || !input.blocks.every(isTranslationBlock)) {
    return NextResponse.json({ error: "Missing article blocks." }, { status: 400 });
  }

  const blocks = sanitizeBlocks(input.blocks, MAX_TARGET_BLOCKS, MAX_TARGET_TOTAL_CHARS);
  const contextBlocks =
    Array.isArray(input.contextBlocks) && input.contextBlocks.every(isTranslationBlock)
      ? sanitizeBlocks(input.contextBlocks, MAX_CONTEXT_BLOCKS, MAX_CONTEXT_TOTAL_CHARS)
      : blocks;

  if (!blocks.length) {
    return NextResponse.json({ error: "No translatable article text found." }, { status: 400 });
  }

  const contextMatchesTarget = blocks.length === contextBlocks.length && blocks.every((block, index) => (
    block.id === contextBlocks[index]?.id
    && block.type === contextBlocks[index]?.type
    && block.text === contextBlocks[index]?.text
  ));
  const documentRequest = blocks.every(block => block.id.startsWith("doc-"));
  const targetIds = new Set(blocks.map(block => block.id));
  const providerContextBlocks = contextMatchesTarget ? [] : documentRequest
    ? documentTranslationContext(contextBlocks, blocks).filter(block => !targetIds.has(block.id))
    : contextBlocks;


  const managedActionId = request.headers.get("x-context-translation-action-id")?.trim() ?? "";
  if (managedActionId) {
    try {
      const identity = await resolveUsageIdentity(request);
      if (!identity.authenticated || identity.suspended) {
        return NextResponse.json({ error: "全文翻译任务未获得账号授权。" }, { status: 403 });
      }
      localOnlyAction = Boolean(identity.localOnly);
      if (!localOnlyAction) {
        const action = await getUsageAction(managedActionId);
        if (
          !action
          || action.ownerKey !== identity.ownerKey
          || action.feature !== "full_article_translation"
          || !["full_article_translation", "learning_points"].includes(action.metricKey)
          || action.status !== "reserved"
        ) {
          return NextResponse.json({ error: "全文翻译任务已失效，请重新开始。" }, { status: 409 });
        }
        pointsTranslation = action.metricKey === "learning_points";
      }
      actionId = managedActionId;
      managedTranslationAction = true;
      providerUserId = createHash("sha256").update(identity.ownerKey).digest("hex").slice(0, 32);
    } catch {
      return NextResponse.json({ error: "全文翻译任务校验失败，请稍后重试。" }, { status: 503 });
    }
  } else {
    try {
      const usageGate = await gateUsage(request, {
        feature: "full_article_translation",
        metricKey: "deep_reading",
        units: englishWordCount(blocks.map(b => b.text).join(" ")),
        loginRequired: true,
      });
      actionId = usageGate.actionId;
      localOnlyAction = Boolean(usageGate.identity.localOnly);
      providerUserId = createHash("sha256").update(usageGate.identity.ownerKey).digest("hex").slice(0, 32);
    } catch (error) {
      return usageErrorResponse(error) ?? NextResponse.json({ error: "Usage validation failed." }, { status: 500 });
    }
  }

  const apiKey = anyTextKey();
  if (!apiKey) {
    if (!managedTranslationAction) await refundUsage(actionId, "failed", "missing_api_key").catch(() => undefined);
    const report = await recordServerError(request, {
      category: "configuration",
      severity: "critical",
      operation: "article_translation",
      endpoint: "/api/translate-article",
      userMessage: "全文翻译暂时不可用，开发者已收到异常并正在处理。",
      technicalMessage: "DEEPSEEK_API_KEY is not configured.",
      code: "missing_api_key",
      httpStatus: 500,
    });
    return NextResponse.json(
      { error: "全文翻译暂时不可用，开发者已收到异常并正在处理。", ...reportReference(report) },
      { status: 500 },
    );
  }

  const releaseSlot = await acquireAiSlot(request.signal, true);
  if (!releaseSlot) {
    if (!managedTranslationAction) await refundUsage(actionId, "failed", "local_concurrency").catch(() => undefined);
    const report = await recordServerError(request, {
      category: "service",
      severity: "warning",
      operation: "article_translation",
      endpoint: "/api/translate-article",
      userMessage: "全文翻译当前正在排队，请稍后重试。",
      technicalMessage: "Local AI concurrency wait timed out.",
      code: "local_concurrency",
      httpStatus: 503,
      metadata: { blockCount: blocks.length },
    });
    return NextResponse.json(
      { error: "AI 服务正在排队，全文翻译会自动继续。", code: "local_concurrency", ...reportReference(report) },
      { status: 503, headers: { "Retry-After": "3" } },
    );
  }

  if (pointsTranslation) {
    try { await billingRpc("translation_claim", { p_action: actionId, p_blocks: blocks.map(translationBlockCharge) }); }
    catch { releaseSlot(); return NextResponse.json({ error: "这些段落已在处理中、已完成或不属于当前任务，请刷新后继续。" }, { status: 409 }); }
  }
  const saveBlockResult = async (success: boolean, ids = blocks.map(b => b.id)) => {
    if (pointsTranslation) await billingRpc("translation_result", { p_action: actionId, p_ids: ids, p_success: success });
  };
  const baseUrl = (process.env.DEEPSEEK_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, "");
  let model = process.env.DEEPSEEK_TRANSLATION_MODEL || "deepseek-flash";
  const controller = new AbortController();
  const abortFromClient = () => controller.abort();
  request.signal.addEventListener("abort", abortFromClient, { once: true });
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const recordFailedProviderExecution = async (errorCode: string, usage: ProviderTokenUsage = {}) => {
    if (localOnlyAction) return;
    await recordUsageExecution({
      actionId,
      route: "/api/translate-article",
      provider: providerName(model),
      model,
      promptTokens: usage.prompt_tokens,
      promptCacheHitTokens: usage.prompt_cache_hit_tokens,
      promptCacheMissTokens: usage.prompt_cache_miss_tokens,
      completionTokens: usage.completion_tokens,
      estimatedCostMicrousd: estimateDeepSeekCostMicrousd(model, usage),
      status: "failed",
      errorCode,
    }).catch(() => undefined);
  };

  if (request.headers.get("Accept")?.includes("application/x-ndjson")) {
    let providerResponse: Response;
    try {
      providerResponse = await fetchWithProviderFailover(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          user_id: providerUserId,
          temperature: 0,
          max_tokens: Math.min(12_000, Math.max(documentRequest ? 512 : 3_600, Math.ceil(blocks.reduce((sum, block) => sum + block.text.length, 0) * 0.8) + 256)),
          thinking: { type: "disabled" },
          stream: true,
          stream_options: { include_usage: true },
          messages: [
            { role: "system", content: STREAMING_TRANSLATION_SYSTEM_PROMPT + TARGET_ONLY_RULE + ' If there is one target, return exactly one JSON object and stop.' },
            {
              role: "user",
              content: JSON.stringify({
                context: providerContextBlocks.map((block) => block.text).join("\n\n"),
                target: blocks.map((block) => ({ id: block.id, text: block.text })),
              }),
            },
          ],
        }),
        signal: controller.signal,
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "AbortError";
      await recordFailedProviderExecution(timedOut ? "provider_timeout" : "provider_connection_failed");
      if (!managedTranslationAction) await refundUsage(actionId, "failed", "provider_connection_failed").catch(() => undefined);
      clearTimeout(timeout);
      request.signal.removeEventListener("abort", abortFromClient);
      await saveBlockResult(false).catch(() => undefined);
      releaseSlot();
      return NextResponse.json(
        { error: timedOut ? "AI 服务响应较慢，全文翻译会自动继续。" : "AI 服务连接短暂中断，全文翻译会自动继续。", code: "provider_temporary" },
        { status: 503, headers: { "Retry-After": "5" } },
      );
    }

    model = responseModel(providerResponse, model);
    if (!providerResponse.ok || !providerResponse.body) {
      const data = (await providerResponse.json().catch(() => ({}))) as DeepSeekTranslationResponse;
      const classified = providerDeclinedContent(data) ? TRANSLATION_CONTENT_RESTRICTION : providerError(data.error?.message || providerResponse.statusText, providerResponse.status);
      await recordFailedProviderExecution(classified.code, data.usage);
      if (!managedTranslationAction) await refundUsage(actionId, "failed", classified.code).catch(() => undefined);
      clearTimeout(timeout);
      request.signal.removeEventListener("abort", abortFromClient);
      await saveBlockResult(false).catch(() => undefined);
      releaseSlot();
      return NextResponse.json(
        { error: classified.error, code: classified.code },
        { status: classified.status, headers: classified.status === 503 ? { "Retry-After": "5" } : undefined },
      );
    }

    const requestedBlocks = new Map(blocks.map((block) => [block.id, block]));
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(output) {
        const providerReader = providerResponse.body!.getReader();
        const decoder = new TextDecoder();
        let providerBuffer = "";
        let fullContent = "";
        let usage: ProviderTokenUsage = {};
        const completedIds = new Set<string>();
        let streamErrorCode = "";
        const jsonObjects = new IncrementalJsonObjectParser();

        const emitTranslation = (item: Record<string, unknown>) => {
          const id = typeof item.id === "string" ? item.id : "";
          const requestedBlock = requestedBlocks.get(id);
          const translation = requestedBlock
            ? extractArticleTranslationText(item, requestedBlock.type)
            : "";
          if (!requestedBlock || !translation || completedIds.has(id)) return;
          completedIds.add(id);
          output.enqueue(encoder.encode(`${JSON.stringify({ type: "translation", translation: { id, translation } })}\n`));
        };

        const emitTranslationPayload = (value: unknown) => {
          if (!value || typeof value !== "object") return;
          const object = value as Record<string, unknown> & { translations?: unknown };
          emitTranslation(object);
          if (Array.isArray(object.translations)) {
            for (const item of object.translations) {
              if (item && typeof item === "object") emitTranslation(item as Record<string, unknown>);
            }
          }
        };

        const emitFallbackDocument = () => {
          const unfenced = fullContent.trim().replace(/^```(?:jsonl?|ndjson)?\s*/i, "").replace(/```$/, "").trim();
          try {
            const parsed = JSON.parse(unfenced) as unknown;
            const items = Array.isArray(parsed)
              ? parsed
              : parsed && typeof parsed === "object" && Array.isArray((parsed as { translations?: unknown }).translations)
                ? (parsed as { translations: unknown[] }).translations
                : [];
            for (const item of items) {
              if (item && typeof item === "object") emitTranslation(item as Record<string, unknown>);
            }
          } catch {
            // The primary JSONL parser remains authoritative when the provider returned partial or malformed data.
          }
        };

        try {
          while (true) {
            const { done, value } = await providerReader.read();
            providerBuffer += decoder.decode(value, { stream: !done });
            const events = providerBuffer.split(/\r?\n\r?\n/);
            providerBuffer = done ? "" : events.pop() ?? "";
            for (const event of events) {
              for (const line of event.split(/\r?\n/)) {
                if (!line.startsWith("data:")) continue;
                const payload = line.slice(5).trim();
                if (!payload || payload === "[DONE]") continue;
                const chunk = JSON.parse(payload) as DeepSeekTranslationStreamChunk;
                if (chunk.usage) usage = chunk.usage;
                if (providerDeclinedContent(chunk)) {
                  streamErrorCode = TRANSLATION_CONTENT_RESTRICTION.code;
                  break;
                }
                const delta = chunk.choices?.[0]?.delta?.content;
                if (delta) {
                  fullContent += delta;
                  for (const object of jsonObjects.push(delta)) emitTranslationPayload(object);
                }
              }
              if (streamErrorCode) break;
            }
            if (streamErrorCode) { await providerReader.cancel().catch(() => undefined); break; }
            if (done) break;
          }
          if (!streamErrorCode && completedIds.size < blocks.length) emitFallbackDocument();
          // A terminal refusal still applies if earlier chunks contained complete blocks.
          const missing = blocks.filter((block) => !completedIds.has(block.id));
          if (missing.length || streamErrorCode) {
            streamErrorCode ||= "provider_incomplete";
            await recordFailedProviderExecution(streamErrorCode, usage);
            const restricted = streamErrorCode === TRANSLATION_CONTENT_RESTRICTION.code;
            const error = restricted ? TRANSLATION_CONTENT_RESTRICTION.error : completedIds.size > 0
              ? `AI 生成中断，本次已生成 ${completedIds.size}/${blocks.length} 段。`
              : "AI 生成中断，本次未生成可用译文。";
            output.enqueue(encoder.encode(`${JSON.stringify({ type: "error", error, code: restricted ? streamErrorCode : "provider_temporary" })}\n`));
          } else {
            await saveBlockResult(true);
            usageSucceeded = true;
            if (!localOnlyAction) {
              await recordUsageExecution({ actionId, route: "/api/translate-article", provider: providerName(model), model, promptTokens: usage.prompt_tokens, promptCacheHitTokens: usage.prompt_cache_hit_tokens, promptCacheMissTokens: usage.prompt_cache_miss_tokens, completionTokens: usage.completion_tokens, estimatedCostMicrousd: estimateDeepSeekCostMicrousd(model, usage), status: "succeeded" }).catch(() => undefined);
            }
            if (!managedTranslationAction) await finishUsage(actionId, "succeeded").catch(() => undefined);
            output.enqueue(encoder.encode(`${JSON.stringify({ type: "done" })}\n`));
          }
        } catch (error) {
          const timedOut = error instanceof Error && error.name === "AbortError";
          await recordFailedProviderExecution(timedOut ? "provider_timeout" : "provider_stream_failed", usage);
          const progress = completedIds.size > 0
            ? `本次已生成 ${completedIds.size}/${blocks.length} 段。`
            : "本次未生成可用译文。";
          output.enqueue(encoder.encode(`${JSON.stringify({ type: "error", error: `${timedOut ? "AI 服务响应超时" : "AI 服务连接中断"}，${progress}`, code: "provider_temporary" })}\n`));
        } finally {
          if (!usageSucceeded && completedIds.size) await saveBlockResult(true, [...completedIds]).catch(() => undefined);
          if (!usageSucceeded) await saveBlockResult(false).catch(() => undefined);
          if (!usageSucceeded && !managedTranslationAction) await refundUsage(actionId, "failed", streamErrorCode || "translation_failed").catch(() => undefined);
          clearTimeout(timeout);
          request.signal.removeEventListener("abort", abortFromClient);
          releaseSlot();
          output.close();
        }
      },
      cancel() {
        controller.abort();
      },
    });
    return new NextResponse(stream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  }

  const selectionOnly = blocks.length === 1 && blocks[0].id === SELECTED_TRANSLATION_BLOCK_ID;
  async function generateJsonTranslation(retry = false): Promise<Response> {
    const systemPrompt = selectionOnly
      ? SELECTION_TRANSLATION_SYSTEM_PROMPT + (retry ? "此前结果缺少中文，请重新翻译，译文必须包含汉字。" : "")
      : TRANSLATION_SYSTEM_PROMPT + TARGET_ONLY_RULE;
    const response = await fetchWithProviderFailover(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        user_id: providerUserId,
        temperature: 0,
        max_tokens: 3600,
        response_format: { type: "json_object" },
        thinking: { type: "disabled" },
        messages: [
          {
            role: "system",
            content: systemPrompt,
          },
          {
            role: "user",
            content: JSON.stringify({
              context: providerContextBlocks.map((block) => block.text).join("\n\n"),
              target: blocks.map((block) => ({ id: block.id, text: block.text })),
            }),
          },
        ],
      }),
      signal: controller.signal,
    });

    model = responseModel(response, model);
    const data = (await response.json().catch(() => ({}))) as DeepSeekTranslationResponse;
    if (providerDeclinedContent(data)) {
      const { code, error, status } = TRANSLATION_CONTENT_RESTRICTION;
      await recordFailedProviderExecution(code, data.usage);
      return NextResponse.json({ error, code }, { status });
    }
    if (!response.ok) {
      const errorMessage = data.error?.message || response.statusText || "DeepSeek request failed.";
      const classified = providerError(errorMessage, response.status);
      const retryAfter = response.headers.get("Retry-After");
      await recordFailedProviderExecution(classified.code, data.usage);
      const report = await recordServerError(request, {
        category: classified.code === "provider_config" ? "configuration" : "provider",
        severity: classified.code === "provider_config" || classified.code === "provider_balance" ? "critical" : "error",
        operation: "article_translation",
        endpoint: "/api/translate-article",
        userMessage: classified.error,
        technicalMessage: `DeepSeek translation rejected: HTTP ${response.status}. ${errorMessage.slice(0, 2_000)}`,
        code: classified.code,
        httpStatus: classified.status,
        metadata: { providerStatus: response.status, model, blockCount: blocks.length },
      });
      return NextResponse.json(
        { error: classified.error, code: classified.code, ...reportReference(report) },
        {
          status: classified.status,
          headers: classified.code === "provider_rate_limit" || classified.code === "provider_temporary"
            ? { "Retry-After": retryAfter && /^\d+$/.test(retryAfter) ? retryAfter : "5" }
            : undefined,
        },
      );
    }

    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      await recordFailedProviderExecution("provider_empty", data.usage);
      const report = await recordServerError(request, {
        category: "provider",
        operation: "article_translation",
        endpoint: "/api/translate-article",
        userMessage: "AI 服务返回了空结果，全文翻译会自动继续。",
        technicalMessage: "DeepSeek returned no translation message content.",
        code: "provider_empty",
        httpStatus: 503,
        metadata: { model, blockCount: blocks.length },
      });
      return NextResponse.json(
        { error: "AI 服务返回了空结果，全文翻译会自动继续。", code: "provider_temporary", ...reportReference(report) },
        { status: 503, headers: { "Retry-After": "3" } },
      );
    }

    let result: ArticleTranslationResult;
    try {
      result = parseJsonObject(content);
    } catch (parseError) {
      await recordFailedProviderExecution("provider_parse_error", data.usage);
      const report = await recordServerError(request, {
        category: "provider",
        operation: "article_translation",
        endpoint: "/api/translate-article",
        userMessage: "AI 服务返回格式异常，全文翻译会自动继续。",
        technicalMessage: `Translation JSON parse failed. Response excerpt: ${content.slice(0, 2_000)}`,
        code: "provider_parse_error",
        httpStatus: 503,
        metadata: { model, blockCount: blocks.length },
      }, parseError);
      return NextResponse.json(
        { error: "AI 服务返回格式异常，全文翻译会自动继续。", code: "provider_temporary", ...reportReference(report) },
        { status: 503, headers: { "Retry-After": "3" } },
      );
    }
    const requestedIds = new Set(blocks.map((block) => block.id));
    result = {
      translations: result.translations.filter((translation) => requestedIds.has(translation.id)),
    };
    const translatedIds = new Set(result.translations.map((translation) => translation.id));
    if (!result.translations.length || blocks.some((block) => !translatedIds.has(block.id))) {
      await recordFailedProviderExecution("provider_incomplete", data.usage);
      const report = await recordServerError(request, {
        category: "provider",
        operation: "article_translation",
        endpoint: "/api/translate-article",
        userMessage: "AI 服务没有返回完整译文，全文翻译会自动继续。",
        technicalMessage: `Translation result missed requested blocks: requested=${blocks.length}, returned=${result.translations.length}.`,
        code: "provider_incomplete",
        httpStatus: 503,
        metadata: { model, requestedBlocks: blocks.length, translatedBlocks: result.translations.length },
      });
      return NextResponse.json(
        { error: "AI 服务没有返回可用译文，全文翻译会自动继续。", code: "provider_temporary", ...reportReference(report) },
        { status: 503, headers: { "Retry-After": "3" } },
      );
    }

    if (selectionOnly && (result.translations.length !== 1 || !/\p{Script=Han}/u.test(result.translations[0].translation)
      || result.translations[0].translation === blocks[0].text)) {
      await recordFailedProviderExecution("provider_selection_untranslated", data.usage);
      if (!retry) return generateJsonTranslation(true);
      return NextResponse.json({ error: "没有生成可用的中文译文，请重新翻译。", code: "provider_selection_untranslated" }, { status: 502 });
    }

    await saveBlockResult(true);
    usageSucceeded = true;
    if (!localOnlyAction) {
      await recordUsageExecution({ actionId, route: "/api/translate-article", provider: providerName(model), model, promptTokens: data.usage?.prompt_tokens, promptCacheHitTokens: data.usage?.prompt_cache_hit_tokens, promptCacheMissTokens: data.usage?.prompt_cache_miss_tokens, completionTokens: data.usage?.completion_tokens, estimatedCostMicrousd: estimateDeepSeekCostMicrousd(model, data.usage ?? {}), status: "succeeded" }).catch(() => undefined);
    }
    if (!managedTranslationAction) await finishUsage(actionId, "succeeded").catch(() => undefined);
    return NextResponse.json(result);
  }

  try {
    return await generateJsonTranslation();
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "AbortError";
    await recordFailedProviderExecution(timedOut ? "provider_timeout" : "provider_connection_failed");
    const report = await recordServerError(request, {
      category: "provider",
      operation: "article_translation",
      endpoint: "/api/translate-article",
      userMessage: timedOut ? "AI 服务响应较慢，全文翻译会自动继续。" : "AI 服务连接短暂中断，全文翻译会自动继续。",
      code: timedOut ? "provider_timeout" : "provider_connection_failed",
      httpStatus: 503,
      metadata: { model, blockCount: blocks.length },
    }, error);
    return NextResponse.json(
      {
        error: timedOut ? "AI 服务响应较慢，全文翻译会自动继续。" : "AI 服务连接短暂中断，全文翻译会自动继续。",
        code: "provider_temporary",
        ...reportReference(report),
      },
      { status: 503, headers: { "Retry-After": "5" } },
    );
  } finally {
    if (!usageSucceeded) await saveBlockResult(false).catch(() => undefined);
    if (!usageSucceeded && !managedTranslationAction) {
      await refundUsage(actionId, "failed", "translation_failed").catch(() => undefined);
    }
    clearTimeout(timeout);
    request.signal.removeEventListener("abort", abortFromClient);
    releaseSlot();
  }
}

export function POST(request:Request){return withModelContext("translation",()=>handlePOST(request));}
