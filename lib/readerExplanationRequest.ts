import { EXPLANATION_STREAM_COMPLETE_MARKER } from "@/lib/explanationStreamProtocol";
import { fetchJson } from "@/lib/apiClient";
import { LookupQuotaError } from "@/lib/usagePresentation";
import type { WordContext, WordExplanation } from "@/types/reader";

export async function requestExplanation(
  context: WordContext,
  signal: AbortSignal,
  actionId: string,
  expectedOwner: string,
): Promise<WordExplanation> {
  const { response, data } = await fetchJson<{ explanation?: WordExplanation; error?: string; code?: string }>("/api/explain-word", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-context-action-id": actionId,
      "X-Context-Account": expectedOwner,
    },
    body: JSON.stringify({
      word: context.word,
      sentence: context.sentence,
      previousSentence: context.previousSentence,
      nextSentence: context.nextSentence,
    }),
    signal,
  }, "解释失败，请稍后重试。", {
    operation: "context_word_explanation",
    metadata: {
      selectedCharacters: context.word.length,
      sentenceCharacters: context.sentence.length,
    },
  });

  if (!response.ok) {
    if (data?.code === "quota_exhausted") {
      throw new LookupQuotaError(data?.error);
    }
    throw new Error(data?.error || "解释失败，请稍后重试。");
  }

  if (!data?.explanation?.anki) {
    throw new Error("词条学习信息不完整，请重新点击该词。");
  }

  return data.explanation;
}


export async function requestExplanationStream(
  context: WordContext,
  signal: AbortSignal,
  onChunk: (chunk: string) => void,
  onComplete: (fullText: string) => void,
  actionId: string,
  expectedOwner: string,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch("/api/explain-word-stream", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-context-action-id": actionId,
        "X-Context-Account": expectedOwner,
      },
      body: JSON.stringify({
        word: context.word,
        sentence: context.sentence,
        previousSentence: context.previousSentence,
        nextSentence: context.nextSentence,
      }),
      signal,
    });
  } catch {
    return "";
  }

  if (!response.ok) {
    if (response.status === 429) {
      const data = await response.json().catch(() => null);
      if (data?.code === "quota_exhausted") throw new LookupQuotaError(data.error);
    }
    return "";
  }
  if (!response.body) return "";

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let fullText = "";
  let completionNotified = false;

  function acceptDecodedChunk(chunk: string) {
    const pieces = chunk.split(EXPLANATION_STREAM_COMPLETE_MARKER);
    for (let index = 0; index < pieces.length; index += 1) {
      if (index > 0 && !completionNotified) {
        completionNotified = true;
        onComplete(fullText);
      }
      const piece = pieces[index];
      if (piece) {
        fullText += piece;
        onChunk(piece);
      }
    }
  }

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      const chunk = decoder.decode(value, { stream: true });
      if (chunk) {
        acceptDecodedChunk(chunk);
      }
    }
    const tail = decoder.decode();
    if (tail) {
      acceptDecodedChunk(tail);
    }
  } finally {
    reader.releaseLock();
  }
  return fullText;
}
