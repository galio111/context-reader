import { requestExternalOrigin } from "@/lib/requestSecurity";
import { isSiteOwner } from "@/lib/siteOwner";
import { savedSessionSlots, forgetSavedAccount, listSavedAccounts } from "@/lib/savedAccountSessions";
import { NextResponse } from "next/server";
import { getAccountSessionState } from "@/lib/accountStore";
import { readJsonBody, RequestBodyTooLargeError } from "@/lib/limitedBody";
import { establishUserSession, isAccountSystemConfigured, loginPhonePinAccount } from "@/lib/userAuth";

interface RequestBody {
  phone?: string;
  pin?: string;
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== requestExternalOrigin(request)) return NextResponse.json({error:"请从本站登录。"}, {status:403});
  if (!isAccountSystemConfigured()) {
    return NextResponse.json({ error: "账号服务尚未配置。" }, { status: 503 });
  }

  let body: RequestBody;
  try {
    body = await readJsonBody<RequestBody>(request, 4 * 1024);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof RequestBodyTooLargeError ? "请求内容过大。" : "请求格式不正确。" },
      { status: error instanceof RequestBodyTooLargeError ? 413 : 400 },
    );
  }

  try {
    const session = await loginPhonePinAccount(body.phone ?? "", body.pin ?? "");
    if (!await isSiteOwner(session.user.id)) return NextResponse.json({ error: "需要站主身份。" }, { status: 403 });
    const account = await getAccountSessionState(session.user);
    if (account.profile?.status !== "active") {
      return NextResponse.json({ error: "账号已停用，请联系管理员。" }, { status: 403 });
    }
    for (const slot of await savedSessionSlots()) {
      if (slot.session && slot.session.userId !== session.user.id) await forgetSavedAccount(slot.session.userId);
    }
    await establishUserSession(session);
    return NextResponse.json({ account, savedAccounts: await listSavedAccounts() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "登录失败，请稍后重试。" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
}
