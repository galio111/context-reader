import {
  accountFetch,
  finishUsage,
  refundUsage,
  recordUsageExecution,
} from "@/lib/accountStore";
import { acquireAiSlot } from "@/lib/costConcurrency";
import { withModelContext } from "@/lib/modelSettings";
import {
  answerSentenceQuestionWithDeepSeek,
  sentenceQuestionFailure,
} from "@/lib/sentenceQuestion";
import {
  body,
  check,
  label,
  ownerRoute,
  uuid,
  insertEntry,
} from "@/lib/researchServer";
import { todoResponse } from "@/lib/privateTodoAccess";
import { researchEvidence, type Entry } from "@/lib/researchLibrary";
import { gateUsage, usageErrorResponse } from "@/lib/usageGate";
import { estimateDeepSeekCostMicrousd } from "@/lib/usageCost";
import type { ImportedArticle } from "@/types/article";
export const maxDuration = 60;
export function POST(request: Request) {
  return withModelContext("question", () => answer(request));
}
function answer(request: Request) {
  return ownerRoute(async (owner) => {
    const b = await body(request);
    check(
      uuid(b.id) &&
        uuid(b.paper) &&
        label(b.question, 500) &&
        typeof b.quote === "string" &&
        b.quote.length <= 12000,
    );
    const filter =
      "owner_id=eq." + owner + "&paper=eq." + b.paper + "&kind=eq.chat";
    const [papers, history, existing] = await Promise.all([
      accountFetch<{ name: string; article: ImportedArticle }[]>(
        "research_nodes?select=name,article&kind=neq.folder&owner_id=eq." +
          owner +
          "&id=eq." +
          b.paper,
      ),
      accountFetch<Entry[]>(
        "research_entries?select=data&" +
          filter +
          "&order=created_at.desc,id&limit=64",
      ),
      accountFetch<Entry[]>(
        "research_entries?select=data&" + filter + "&id=eq." + b.id,
      ),
    ]);
    if (existing[0]) return todoResponse(existing[0].data);
    check(papers[0], "找不到这篇论文。");
    let actionId: string;
    try {
      actionId = (
        await gateUsage(request, {
          feature: "sentence_question",
          metricKey: "lookup_generation",
          units: 1,
          loginRequired: true,
        })
      ).actionId;
    } catch (e) {
      return (
        usageErrorResponse(e) ?? todoResponse({ error: "用量校验失败。" }, 503)
      );
    }
    const release = await acquireAiSlot(request.signal);
    if (!release) {
      await refundUsage(actionId, "failed", "local_concurrency");
      return todoResponse({ error: "问答正在忙，请稍后再试。" }, 503);
    }
    try {
      const paper = papers[0],
        question = b.question,
        quote = b.quote;
      const result = await answerSentenceQuestionWithDeepSeek(
          {
            question,
            word: quote,
            sentence: quote,
            previousSentence: "",
            nextSentence: "",
            history: history
              .reverse()
              .map((h) => ({ question: h.data.text, answer: h.data.detail })),
            document: {
              title: paper.name,
              blocks: researchEvidence(paper.article, question, quote),
            },
          },
          [],
          request.signal,
          true,
      );
      const data = { text: question, detail: result.answer };
      await insertEntry(owner, b.id, b.paper, "chat", data);
      await recordUsageExecution({
        actionId,
        route: "/api/research/question",
        provider: result.provider,
        model: result.model,
        promptTokens: result.usage.prompt_tokens,
        completionTokens: result.usage.completion_tokens,
        estimatedCostMicrousd: estimateDeepSeekCostMicrousd(
          result.model,
          result.usage,
        ),
        status: "succeeded",
      }).catch(() => undefined);
      await finishUsage(actionId, "succeeded").catch(() => undefined);
      return todoResponse(data);
    } catch (e) {
      const failure = sentenceQuestionFailure(e);
      await refundUsage(actionId, "failed", failure.code).catch(
        () => undefined,
      );
      return todoResponse({ error: failure.message }, failure.status);
    } finally {
      release();
    }
  });
}
