import { readJsonBody } from "@/lib/limitedBody";
import { privateTodoAccess, todoAccessFailure, todoResponse } from "@/lib/privateTodoAccess";
import { requestExternalOrigin } from "@/lib/requestSecurity";
import { hasJournalVisit, openJournalVisit, closeJournalVisit, matchesJournalPassword } from "@/lib/journalVisits";

export async function POST(req: Request) {
  if (req.headers.get("origin") !== requestExternalOrigin(req)) return todoResponse({}, 403);
  const owner = await privateTodoAccess();
  if (owner.kind !== "owner") return todoAccessFailure(owner.kind);
  const body = await readJsonBody<{password?: unknown}>(req, 512).catch(() => null);
  try {
    if (!await matchesJournalPassword(body?.password)) return todoResponse({error: "密码不正确，请重新输入。"}, 403);
  } catch { return todoResponse({error: "暂时无法验证日记密码。"}, 503); }
  return todoResponse({visit: openJournalVisit(owner.id)});
}

export async function PUT(req: Request) {
  if (req.headers.get("origin") !== requestExternalOrigin(req)) return todoResponse({},403);
  const owner=await privateTodoAccess();
  if(owner.kind!=="owner") return todoAccessFailure(owner.kind);
  return todoResponse({},hasJournalVisit(owner.id,req.headers.get("x-journal-visit") || "")?200:423);
}

export async function DELETE(req: Request) {
  if (req.headers.get("origin") !== requestExternalOrigin(req)) return todoResponse({}, 403);
  const owner = await privateTodoAccess();
  if (owner.kind !== "owner") return todoAccessFailure(owner.kind);
  closeJournalVisit(owner.id, req.headers.get("x-journal-visit") || "");
  return todoResponse({});
}
