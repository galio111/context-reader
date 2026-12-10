import { readJsonBody } from "@/lib/limitedBody";
import { hasJournalVisit } from "@/lib/journalVisits";
import { validDay } from "@/lib/personalJournal";
import { searchJournal } from "@/lib/personalJournalServer";
import { privateTodoAccess, todoAccessFailure, todoResponse } from "@/lib/privateTodoAccess";
import { requestExternalOrigin } from "@/lib/requestSecurity";

export async function POST(req: Request) {
  if (req.headers.get("origin") !== requestExternalOrigin(req)) return todoResponse({error: "请从本站操作。"}, 403);
  const owner = await privateTodoAccess();
  if (owner.kind !== "owner") return todoAccessFailure(owner.kind);
  if (!hasJournalVisit(owner.id, req.headers.get("x-journal-visit") || "")) return todoResponse({error: "请先输入日记密码。"}, 423);
  const body = await readJsonBody<{query?: unknown; before?: unknown}>(req, 2048).catch(() => null);
  const query = typeof body?.query === "string" ? body.query.trim() : "";
  const before = body?.before ?? null;
  if (!query || query.length > 80 || (before !== null && !validDay(before))) {
    return todoResponse({error: "请输入 1–80 个字符的关键词。"}, 400);
  }
  try {
    return todoResponse(await searchJournal(owner.id, query, before, req.signal));
  } catch {
    return todoResponse({error: "暂时无法检索日记，请重试。"}, 503);
  }
}
