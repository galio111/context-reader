export async function request<T>(
  path: string,
  payload?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(path, {
    method: payload === undefined ? "GET" : "POST",
    cache: "no-store",
    signal,
    ...(payload === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
  });
  if (
    path.startsWith("/api/research") &&
    [401, 403].includes(response.status)
  ) {
    location.replace("/research");
    throw Error("请重新登录。");
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(result.error || "请求未完成，请重试。");
  return result;
}
export const update = (payload: unknown) => request("/api/research", payload);
export function message(e: unknown) {
  return e instanceof Error ? e.message : "操作未完成，请重试。";
}
