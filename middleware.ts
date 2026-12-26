import { NextRequest, NextResponse } from "next/server";
import { protectApiRequest } from "@/lib/requestSecurity";
import { acceptsBrotli } from "@/lib/staticEncoding";
import { personalRoute, safeReturnPath } from "@/lib/personalRoutes";

const privacy = { "Cache-Control": "private, no-store", "Vary": "Cookie", "X-Robots-Tag": "noindex, nofollow" };

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const kind = personalRoute(path, request.method);
  if (kind === "closed") return NextResponse.json({ error: "此入口已关闭。" }, { status: 403, headers: privacy });
  if (path.startsWith("/_next/static/")) {
    const response = process.env.NODE_ENV === "production" && /\.(js|css)$/.test(path)
      && !request.headers.has("range") && acceptsBrotli(request.headers.get("accept-encoding"))
      ? NextResponse.rewrite(new URL("/api/static-asset/" + path.slice("/_next/static/".length), request.url))
      : NextResponse.next();
    response.headers.set("Vary", "Accept-Encoding");
    return response;
  }
  if (path.startsWith("/api/") && path !== "/api/personal/access") {
    const blocked = protectApiRequest(request);
    if (blocked) return blocked;
  }
  let renewed: string[] = [];
  if (kind === "owner") {
    let status = 401;
    if (request.cookies.has("context_reader_active_account") || request.cookies.has("context_reader_access") || request.cookies.has("context_reader_refresh")) {
      try {
        // Only the local app can receive credentials. Never derive the host from a request header.
        const check = await fetch("http://127.0.0.1:" + (process.env.PORT || "3000") + "/api/personal/access", {
          headers: { cookie: request.headers.get("cookie") || "" }, cache: "no-store", redirect: "error",
          signal: AbortSignal.timeout(8000),
        });
        status = check.status;
        renewed = check.headers.getSetCookie();
      } catch { status = 503; }
    }
    if (status !== 204) {
      if (!path.startsWith("/api/") && (status === 401 || status === 403) && ["GET","HEAD"].includes(request.method)) {
        const next = safeReturnPath(path + request.nextUrl.search);
        const login = new URL("/login", process.env.CONTEXT_READER_RUNTIME_MODE === "mainland" ? "https://context-reader.com" : request.url);
        login.searchParams.set("next", next);
        return NextResponse.redirect(login, { status: 307, headers: privacy });
      }
      return NextResponse.json({ error: status === 503 ? "暂时无法核实权限。" : "需要站主身份。" }, { status, headers: privacy });
    }
    for (const line of renewed) {
      const first = line.split(";")[0], eq = first.indexOf("=");
      if (eq > 0) request.cookies.set(first.slice(0, eq), first.slice(eq + 1));
    }
  }
  const response = NextResponse.next({ request: { headers: request.headers } });
  response.headers.set("X-Request-Id", crypto.randomUUID());
  if (kind !== "asset") {
    response.headers.set("Cache-Control", privacy["Cache-Control"]);
    response.headers.append("Vary","Cookie");
    response.headers.set("X-Robots-Tag", privacy["X-Robots-Tag"]);
  }
  if (path.startsWith("/chat-connect/")) {
    response.headers.set("Content-Security-Policy", "frame-ancestors 'none'");
    response.headers.set("Referrer-Policy", "no-referrer");
  }
  for (const cookie of renewed) response.headers.append("Set-Cookie", cookie);
  return response;
}

// These handlers apply the API and owner guards before reading the original request stream.
export const config = { matcher: ["/((?!(?:api/personal/journal/image|api/todo/photo|api/todo)/?$).*)"], runtime: "nodejs" };
