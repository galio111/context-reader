const publicFiles = new Set(["/login", "/dots", "/dots/session", "/dots/health", "/dots/experiment", "/dots/journal-image", "/api/connectivity", "/api/auth/phone-login",
  "/api/personal/access", "/sw.js", "/icon.svg", "/favicon.ico", "/manifest.webmanifest", "/offline.html"]);
const chatEndpoints = new Set(["/mcp", "/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-protected-resource", "/.well-known/oauth-authorization-server", "/chat-connect/register", "/chat-connect/token"]);
const machineRoutes = new Set(["/api/cron/recommendations", "/api/cron/todo-reminders", "/api/cron/sleep-sync"]);
const retired = new Set(["/api/auth/adopt-session", "/api/auth/request-otp", "/api/auth/verify-otp", "/api/auth/phone-register"]);

export function personalRoute(path: string, method: string) {
  if (retired.has(path) || (path === "/api/auth/accounts" && method !== "GET")) return "closed";
  if (chatEndpoints.has(path) || publicFiles.has(path) || machineRoutes.has(path) || /^\/api\/extension\/execute\/[a-z-]+$/.test(path)) return "self";
  if (path.startsWith("/_next/static/") || path.startsWith("/api/static-asset/")) return "asset";
  return "owner";
}

export function safeReturnPath(value: string | null) {
  if (!value || !/^\/(?!\/)/.test(value) || /[\\\u0000-\u001f]/.test(value)) return "/";
  const url = new URL(value, "https://local.invalid");
  return ["/", "/chat-connect/authorize", "/english", "/research", "/study", "/todo", "/health", "/connections", "/journal", "/experiment", "/browser-extension", "/admin"].includes(url.pathname)
    ? url.pathname + url.search : "/";
}
