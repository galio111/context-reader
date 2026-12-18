import "server-only";
import { privateTodoAccess, todoResponse } from "./privateTodoAccess";
import { normalizeAnkiInfo } from "./ankiData";
import type { Entry } from "./researchLibrary";
import { researchVocabularyEntry } from "./researchVocabulary";
import { vocabularyIdentity } from "./vocabularyMerge";
import { accountFetch, writeSyncObjects } from "./accountStore";
import { readJsonBody, RequestBodyTooLargeError } from "./limitedBody";
export const uuid = (id: unknown): id is string =>
  typeof id === "string" &&
  /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id);
export const label = (v: unknown, limit: number): v is string =>
  typeof v === "string" && !!v.trim() && v.length <= limit;
export class ResearchInput extends Error {}
export function check(
  value: unknown,
  message = "提交内容无效。",
): asserts value {
  if (!value) throw new ResearchInput(message);
}
export async function ownerRoute(fn: (owner: string) => Promise<Response>) {
  const a = await privateTodoAccess();
  if (a.kind !== "owner")
    return todoResponse(
      {
        error:
          a.kind === "denied"
            ? "此账号没有论文专区权限。"
            : a.kind === "guest"
              ? "请先登录站主账号。"
              : "暂时无法核实权限。",
      },
      a.kind === "denied" ? 403 : a.kind === "guest" ? 401 : 503,
    );
  try {
    return await fn(a.id);
  } catch (e) {
    if (e instanceof RequestBodyTooLargeError)
      return todoResponse({ error: "提交内容过大。" }, 413);
    if (e instanceof SyntaxError || e instanceof ResearchInput)
      return todoResponse(
        { error: e instanceof ResearchInput ? e.message : "无效的请求。" },
        400,
      );
    if (
      e instanceof Error &&
      /folder cycle|invalid parent|missing item/.test(e.message)
    )
      return todoResponse(
        { error: "目标文件夹无效，不能移入自身或子文件夹。" },
        409,
      );
    return todoResponse({ error: "论文专区暂时无法完成操作，请重试。" }, 503);
  }
}
export async function body(request: Request, max = 65536) {
  const value = await readJsonBody<Record<string, unknown>>(request, max);
  check(value && typeof value === "object");
  return value;
}
export async function rows<T>(path: string) {
  const all: T[] = [];
  for (let offset = 0; ; offset += 500) {
    const batch = await accountFetch<T[]>(path + "&limit=500&offset=" + offset);
    all.push(...batch);
    if (batch.length < 500) return all;
  }
}
export async function insertEntry(
  owner: string,
  id: string,
  paper: string,
  kind: string,
  data: unknown,
) {
  await accountFetch("research_entries?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates" },
    body: JSON.stringify({ id, owner_id: owner, paper, kind, data }),
  });
}

export function readingEntryForPaper(row: Entry) {
  const entry = researchVocabularyEntry(row);
  entry.id = "research-" + row.id;
  entry.anki = normalizeAnkiInfo(entry, entry.sourceSentence);
  return entry;
}

// Write reading first so a failed sync leaves the paper's save button retryable.
export async function saveResearchWordToReading(owner: string, row: Entry) {
  const entry = readingEntryForPaper(row);
  if (entry.entryKind === "sentence") return;
  const identity = vocabularyIdentity(entry);
  const params = new URLSearchParams({
    user_id: `eq.${owner}`, kind: "eq.vocabulary", deleted_at: "is.null",
    "payload->>word": `ilike.${entry.word}`, select: "payload",
  });
  const existing = await accountFetch<{ payload: typeof entry }[]>(`user_data_objects?${params}`);
  if (existing.some(({ payload }) => vocabularyIdentity(payload) === identity)) return;

  const [result] = await writeSyncObjects(owner, [{
    kind: "vocabulary", objectKey: entry.id, payload: entry,
    clientUpdatedAt: entry.updatedAt, serverVersion: 0,
  }]);
  if (!result?.accepted) throw new ResearchInput("阅读区生词本同步失败，请重试。");
}
