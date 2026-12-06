import type { User } from "@supabase/supabase-js";
import type {
  AccountPlan,
  AccountPlanId,
  AccountEntitlement,
  AccountProfile,
  AccountSessionState,
  AccountSyncObject,
  AccountSyncWriteResult,
  UsageBalance,
  UsageMetricKey,
  UsageReservation,
} from "@/types/account";
import { phoneFromUser } from "@/lib/userAuth";
import { learningPoints, PLAN_NAMES } from "@/lib/billingPolicy";
import { cleanDocumentArticlePayload, preserveDocumentArticlePayload } from "@/lib/documentArticleSync";

interface ProfileRow {
  user_id: string;
  nickname: string;
  avatar_url: string;
  english_level: string;
  learning_goal: string;
  reading_interests: unknown;
  birth_year: number | null;
  gender: string | null;
  status: AccountProfile["status"];
}

interface EntitlementRow {
  plan_id: AccountPlanId;
  source: AccountEntitlement["source"];
  starts_at: string;
  ends_at: string | null;
}

interface PlanRow {
  id: AccountPlanId;
  display_name: string;
  price_cny: number;
  active: boolean;
}

interface LimitRow {
  plan_id: AccountPlanId;
  metric_key: UsageMetricKey;
  allowance: number;
  window_type: "day" | "month";
}

interface CounterRow {
  metric_key: UsageMetricKey;
  used_units: number;
  window_end: string;
}

export interface UsageActionRecord {
  id: string;
  ownerKey: string;
  userId: string | null;
  guestId: string | null;
  planId: AccountPlanId;
  feature: string;
  metricKey: UsageMetricKey;
  quotaUnits: number;
  status: "reserved" | "succeeded" | "cached" | "failed" | "cancelled";
  cacheHit: boolean;
  metadata: Record<string, unknown>;
}

interface SyncObjectRow {
  kind: AccountSyncObject["kind"];
  object_key: string;
  payload: unknown;
  client_updated_at: string;
  server_version: number;
  deleted_at: string | null;
  updated_at?: string;
}

export interface SyncChangeCursor {
  updatedAt: string;
  kind: AccountSyncObject["kind"];
  objectKey: string;
}

export interface SyncChangePage {
  objects: AccountSyncObject[];
  cursors: SyncChangeCursor[];
}

interface SyncBootstrapRow {
  kind: AccountSyncObject["kind"];
  object_key: string;
  payload?: unknown;
  client_updated_at: string;
  server_version: number;
  deleted_at: string | null;
}

function serviceConfig(): { url: string; key: string } {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    throw new Error("Account service is not configured.");
  }
  return { url: url.replace(/\/$/, ""), key };
}

export async function accountFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { url, key } = serviceConfig();
  for(let attempt=0;;attempt++){
  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });

  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { message?: string; hint?: string; code?: string } | null;
    // PGRST003 means no database connection was acquired: the statement never
    // ran, so even a mutation can be retried safely. Never retry ambiguous writes.
    if(response.status===504&&data?.code==="PGRST003"&&attempt<2){
      await new Promise(resolve=>setTimeout(resolve,200*(attempt+1)));continue;
    }
    throw new Error(data?.message || data?.hint || `Account database request failed with ${response.status}.`);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  const responseText = await response.text();
  if (!responseText.trim()) {
    return undefined as T;
  }
  return JSON.parse(responseText) as T;
  }
}

async function ensureAccountRows(user: User): Promise<void> {
  const nickname = String(user.user_metadata?.nickname ?? user.email?.split("@", 1)[0] ?? "").slice(0, 80);
  await Promise.all([
    accountFetch("account_profiles?on_conflict=user_id", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify([{ user_id: user.id, email: user.email ?? "", nickname }]),
    }),
    accountFetch("user_entitlements?on_conflict=user_id", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify([{ user_id: user.id, plan_id: "free", source: "signup" }]),
    }),
  ]);
}

export async function getAccountPlan(planId: AccountPlanId): Promise<AccountPlan> {
  const [planRows, limitRows] = await Promise.all([
    accountFetch<PlanRow[]>(
      `quota_plans?id=eq.${encodeURIComponent(planId)}&select=id,display_name,price_cny,active&limit=1`,
    ),
    accountFetch<LimitRow[]>(
      `quota_plan_limits?plan_id=eq.${encodeURIComponent(planId)}&select=plan_id,metric_key,allowance,window_type`,
    ),
  ]);
  const row = planRows[0];
  if (!row) {
    throw new Error(`Unknown quota plan: ${planId}`);
  }
  return {
    id: row.id,
    displayName: PLAN_NAMES[row.id] || row.display_name,
    priceCny: row.price_cny,
    active: row.active,
    limits: limitRows.filter((limit) => row.id === "guest" || row.id === "admin" || limit.metric_key === "learning_points").map((limit) => ({
      metricKey: limit.metric_key,
      allowance: Number(limit.allowance),
      windowType: limit.window_type,
    })),
  };
}

export async function getUserEntitlement(userId: string): Promise<AccountEntitlement | null> {
  const rows = await accountFetch<EntitlementRow[]>(
    `user_entitlements?user_id=eq.${encodeURIComponent(userId)}&select=plan_id,source,starts_at,ends_at&limit=1`,
  );
  const entitlement = rows[0];
  if (!entitlement || (entitlement.ends_at && Date.parse(entitlement.ends_at) <= Date.now())) {
    return null;
  }
  return {
    planId: entitlement.plan_id,
    source: entitlement.source,
    startsAt: entitlement.starts_at,
    endsAt: entitlement.ends_at,
  };
}

export async function getUserPlanId(userId: string): Promise<AccountPlanId> {
  return (await getUserEntitlement(userId))?.planId ?? "free";
}

export async function isActiveDeveloperAccount(userId: string): Promise<boolean> {
  const [planId, profiles] = await Promise.all([
    getUserPlanId(userId),
    accountFetch<Array<{ status: AccountProfile["status"] }>>(
      `account_profiles?user_id=eq.${encodeURIComponent(userId)}&select=status&limit=1`,
    ),
  ]);
  return planId === "admin" && profiles[0]?.status === "active";
}

function profileFromRow(row: ProfileRow, user: User): AccountProfile {
  const phone = phoneFromUser(user);
  return {
    userId: row.user_id,
    email: phone ? "" : (user.email ?? ""),
    phone,
    loginMethod: phone ? "phone_pin" : "email",
    phoneVerified: phone ? Boolean(user.user_metadata?.phone_verified) : false,
    nickname: row.nickname,
    avatarUrl: row.avatar_url,
    englishLevel: row.english_level,
    learningGoal: row.learning_goal,
    readingInterests: Array.isArray(row.reading_interests)
      ? row.reading_interests.filter((item): item is string => typeof item === "string")
      : [],
    birthYear: Number.isInteger(row.birth_year) ? row.birth_year : null,
    gender: row.gender === "male" || row.gender === "female" ? row.gender : null,
    status: row.status,
  };
}

export async function getUsageBalances(ownerKey: string, plan: AccountPlan): Promise<UsageBalance[]> {
  const now = new Date().toISOString();
  const userId = ownerKey.startsWith("user:") ? ownerKey.slice(5) : "";
  if (userId && plan.id !== "admin") {
    await accountFetch("rpc/billing_recover", { method: "POST", body: JSON.stringify({ p_user: userId }) });
    return [await accountFetch<UsageBalance>("rpc/billing_balance", { method: "POST", body: JSON.stringify({ p_user: userId }) })];
  }
  const [rows, bonusRows] = await Promise.all([
    accountFetch<CounterRow[]>(`usage_counters?owner_key=eq.${encodeURIComponent(ownerKey)}&window_end=gt.${encodeURIComponent(now)}&select=metric_key,used_units,window_end`),
    userId ? accountFetch<Array<{ bonus_limits: Record<string, number> }>>(`user_entitlements?user_id=eq.${encodeURIComponent(userId)}&select=bonus_limits&limit=1`) : Promise.resolve([]),
  ]);
  const bonuses = bonusRows[0]?.bonus_limits ?? {};
  const counterByMetric = new Map(rows.map((row) => [row.metric_key, row]));
  return plan.limits.map((limit) => {
    const counter = counterByMetric.get(limit.metricKey);
    const used = Number(counter?.used_units ?? 0);
    const allowance = limit.allowance + Math.max(0, Number(bonuses[limit.metricKey] ?? 0));
    return {
      metricKey: limit.metricKey,
      used,
      allowance,
      remaining: Math.max(0, allowance - used),
      windowEnd: counter?.window_end ?? "",
    };
  });
}

export async function getAccountSessionState(user: User): Promise<AccountSessionState> {
  await ensureAccountRows(user);
  const [profiles, entitlement] = await Promise.all([
    accountFetch<ProfileRow[]>(
      `account_profiles?user_id=eq.${encodeURIComponent(user.id)}&select=user_id,nickname,avatar_url,english_level,learning_goal,reading_interests,birth_year,gender,status&limit=1`,
    ),
    getUserEntitlement(user.id),
  ]);
  const profile = profiles[0];
  if (!profile) {
    throw new Error("Account profile was not created.");
  }
  const plan = await getAccountPlan(entitlement?.planId ?? "free");
  const usage = await getUsageBalances(`user:${user.id}`, plan);
  return {
    configured: true,
    authenticated: true,
    profile: profileFromRow(profile, user),
    plan,
    entitlement,
    usage,
  };
}

export async function reserveUsage(args: {
  actionId: string;
  ownerKey: string;
  userId?: string;
  guestId?: string;
  planId: AccountPlanId;
  feature: string;
  metricKey: UsageMetricKey;
  units: number;
}): Promise<UsageReservation> {
  if (args.userId && args.planId !== "admin") {
    const result = await accountFetch<UsageBalance & { allowed: boolean; duplicate: boolean }>("rpc/billing_consume", {
      method: "POST", body: JSON.stringify({ p_action: args.actionId, p_user: args.userId, p_feature: args.feature, p_units: learningPoints(args.feature, args.units) }),
    });
    return { ...result, actionId: args.actionId, metricKey: "learning_points" };
  }
  const rows = await accountFetch<Array<{
    allowed: boolean;
    used_units: number;
    allowance: number;
    window_end: string;
    duplicate: boolean;
  }>>("rpc/consume_usage", {
    method: "POST",
    body: JSON.stringify({
      p_action_id: args.actionId,
      p_owner_key: args.ownerKey,
      p_user_id: args.userId ?? null,
      p_guest_id: args.guestId ?? null,
      p_plan_id: args.planId,
      p_feature: args.feature,
      p_metric_key: args.metricKey,
      p_units: Math.max(0, Math.floor(args.units)),
    }),
  });
  const row = rows[0] ?? { allowed: false, used_units: 0, allowance: 0, window_end: "", duplicate: false };
  return {
    allowed: row.allowed,
    used: Number(row.used_units),
    allowance: Number(row.allowance),
    remaining: Math.max(0, Number(row.allowance) - Number(row.used_units)),
    windowEnd: row.window_end,
    duplicate: row.duplicate,
    actionId: args.actionId,
    metricKey: args.metricKey,
  };
}

export async function finishUsage(
  actionId: string,
  status: "succeeded" | "cached",
  cacheHit = false,
  refundCacheHit = true,
): Promise<void> {
  if ((await getUsageAction(actionId))?.metricKey === "learning_points") {
    await accountFetch("rpc/billing_finish", { method: "POST", body: JSON.stringify({ p_action: actionId, p_status: status, p_cache: cacheHit, p_refund: cacheHit && refundCacheHit }) });
    return;
  }
  await accountFetch("rpc/finalize_usage", {
    method: "POST",
    body: JSON.stringify({
      p_action_id: actionId,
      p_status: status,
      p_cache_hit: cacheHit,
      p_refund_cache_hit: refundCacheHit,
      p_error_code: "",
    }),
  });
}

export async function refundUsage(actionId: string, status: "failed" | "cancelled", errorCode: string): Promise<void> {
  if ((await getUsageAction(actionId))?.metricKey === "learning_points") {
    await accountFetch("rpc/billing_finish", { method: "POST", body: JSON.stringify({ p_action: actionId, p_status: status, p_refund: true }) });
    return;
  }
  await accountFetch("rpc/refund_usage", {
    method: "POST",
    body: JSON.stringify({ p_action_id: actionId, p_status: status, p_error_code: errorCode.slice(0, 120) }),
  });
}

export async function getUsageAction(actionId: string): Promise<UsageActionRecord | null> {
  const rows = await accountFetch<Array<{
    id: string;
    owner_key: string;
    user_id: string | null;
    guest_id: string | null;
    plan_id: AccountPlanId;
    feature: string;
    metric_key: UsageMetricKey;
    quota_units: number;
    status: UsageActionRecord["status"];
    cache_hit: boolean;
    metadata: Record<string, unknown> | null;
  }>>(
    `usage_actions?id=eq.${encodeURIComponent(actionId)}&select=id,owner_key,user_id,guest_id,plan_id,feature,metric_key,quota_units,status,cache_hit,metadata&limit=1`,
  );
  const row = rows[0];
  return row ? {
    id: row.id,
    ownerKey: row.owner_key,
    userId: row.user_id,
    guestId: row.guest_id,
    planId: row.plan_id,
    feature: row.feature,
    metricKey: row.metric_key,
    quotaUnits: Number(row.quota_units),
    status: row.status,
    cacheHit: Boolean(row.cache_hit),
    metadata: row.metadata && typeof row.metadata === "object" ? row.metadata : {},
  } : null;
}

export async function setUsageActionMetadata(actionId: string, metadata: Record<string, unknown>): Promise<void> {
  await accountFetch(`usage_actions?id=eq.${encodeURIComponent(actionId)}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ metadata }),
  });
}

const SHANGHAI_ACTIVITY_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export async function recordDailyActivity(args: {
  ownerKey: string;
  userId?: string;
  guestId?: string;
}): Promise<void> {
  if (!args.userId && !args.guestId) return;
  const now = new Date();
  await accountFetch("account_activity_days?on_conflict=activity_day,owner_key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([{
      activity_day: SHANGHAI_ACTIVITY_DAY.format(now),
      owner_key: args.ownerKey,
      user_id: args.userId ?? null,
      guest_id: args.guestId ?? null,
      identity_kind: args.userId ? "account" : "guest",
      last_seen_at: now.toISOString(),
    }]),
  });
}

export async function recordUsageExecution(args: {
  actionId: string;
  route: string;
  provider: string;
  model: string;
  promptTokens?: number;
  promptCacheHitTokens?: number;
  promptCacheMissTokens?: number;
  completionTokens?: number;
  estimatedCostMicrousd?: number;
  status: "succeeded" | "failed" | "cancelled";
  errorCode?: string;
}): Promise<void> {
  await accountFetch("usage_executions", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify([{
      action_id: args.actionId,
      route: args.route,
      provider: args.provider,
      model: args.model,
      prompt_tokens: Math.max(0, Math.floor(args.promptTokens ?? 0)),
      prompt_cache_hit_tokens: Math.max(0, Math.floor(args.promptCacheHitTokens ?? 0)),
      prompt_cache_miss_tokens: Math.max(0, Math.floor(args.promptCacheMissTokens ?? 0)),
      completion_tokens: Math.max(0, Math.floor(args.completionTokens ?? 0)),
      estimated_cost_microusd: Math.max(0, Math.floor(args.estimatedCostMicrousd ?? 0)),
      status: args.status,
      error_code: (args.errorCode ?? "").slice(0, 120),
    }]),
  });
}

export async function recordSystemUsageExecution(args: Omit<Parameters<typeof recordUsageExecution>[0], "actionId"> & {
  feature: string;
}): Promise<void> {
  const actionId = crypto.randomUUID();
  const now = new Date().toISOString();
  await accountFetch("usage_actions", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify([{
      id: actionId,
      owner_key: `system:${args.feature}`,
      user_id: null,
      guest_id: null,
      plan_id: "admin",
      feature: args.feature,
      metric_key: "system_ai",
      quota_units: 0,
      counter_window_start: null,
      status: args.status,
      cache_hit: false,
      error_code: (args.errorCode ?? "").slice(0, 120),
      created_at: now,
      completed_at: now,
    }]),
  });
  await recordUsageExecution({ ...args, actionId });
}

export async function listSyncObjects(
  userId: string,
  page?: { offset: number; limit: number },
): Promise<AccountSyncObject[]> {
  const rows: SyncObjectRow[] = [];
  if (page) {
    const limit = Math.max(1, Math.min(1_000, Math.floor(page.limit)));
    const offset = Math.max(0, Math.floor(page.offset));
    rows.push(...await accountFetch<SyncObjectRow[]>(
      `user_data_objects?user_id=eq.${encodeURIComponent(userId)}&select=kind,object_key,payload,client_updated_at,server_version,deleted_at&order=kind.asc,object_key.asc&limit=${limit}&offset=${offset}`,
    ));
  } else {
  const pageSize = 1_000;
    for (let offset = 0; offset < 20_000; offset += pageSize) {
      const nextPage = await accountFetch<SyncObjectRow[]>(
        `user_data_objects?user_id=eq.${encodeURIComponent(userId)}&select=kind,object_key,payload,client_updated_at,server_version,deleted_at&order=kind.asc,object_key.asc&limit=${pageSize}&offset=${offset}`,
      );
      rows.push(...nextPage);
      if (nextPage.length < pageSize) break;
    }
  }
  return rows.map((row) => ({
    kind: row.kind,
    objectKey: row.object_key,
    payload: row.payload,
    clientUpdatedAt: row.client_updated_at,
    serverVersion: Number(row.server_version),
    ...(row.deleted_at ? { deletedAt: row.deleted_at } : {}),
  }));
}

function postgrestQuoted(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export async function listSyncChanges(
  userId: string,
  cursor: SyncChangeCursor | null,
  requestedLimit: number,
): Promise<SyncChangePage> {
  const limit = Math.max(1, Math.min(1_000, Math.floor(requestedLimit)));
  const params = new URLSearchParams({
    user_id: `eq.${userId}`,
    select: "kind,object_key,payload,client_updated_at,server_version,deleted_at,updated_at",
    order: "updated_at.asc,kind.asc,object_key.asc",
    limit: String(limit),
  });
  if (cursor) {
    const updatedAt = postgrestQuoted(cursor.updatedAt);
    const kind = postgrestQuoted(cursor.kind);
    const objectKey = postgrestQuoted(cursor.objectKey);
    params.set(
      "or",
      `(updated_at.gt.${updatedAt},and(updated_at.eq.${updatedAt},kind.gt.${kind}),and(updated_at.eq.${updatedAt},kind.eq.${kind},object_key.gt.${objectKey}))`,
    );
  }
  const rows = await accountFetch<Array<SyncObjectRow & { updated_at: string }>>(
    `user_data_objects?${params.toString()}`,
  );
  return {
    objects: rows.map((row) => ({
      kind: row.kind,
      objectKey: row.object_key,
      payload: row.payload,
      clientUpdatedAt: row.client_updated_at,
      serverVersion: Number(row.server_version),
      ...(row.deleted_at ? { deletedAt: row.deleted_at } : {}),
    })),
    cursors: rows.map((row) => ({
      updatedAt: row.updated_at,
      kind: row.kind,
      objectKey: row.object_key,
    })),
  };
}

export async function getLatestSyncCursor(userId: string): Promise<SyncChangeCursor | null> {
  const params = new URLSearchParams({
    user_id: `eq.${userId}`,
    select: "kind,object_key,updated_at",
    order: "updated_at.desc,kind.desc,object_key.desc",
    limit: "1",
  });
  const rows = await accountFetch<Array<{ kind: AccountSyncObject["kind"]; object_key: string; updated_at: string }>>(
    `user_data_objects?${params.toString()}`,
  );
  const row = rows[0];
  return row ? { updatedAt: row.updated_at, kind: row.kind, objectKey: row.object_key } : null;
}

export async function listSyncBootstrapObjects(
  userId: string,
  snapshot: SyncChangeCursor,
  deleted: boolean,
  requestedOffset: number,
  requestedLimit: number,
  group?: "learning" | "cache",
): Promise<AccountSyncObject[]> {
  const offset = Math.max(0, Math.min(100_000, Math.floor(requestedOffset)));
  const limit = Math.max(1, Math.min(1_000, Math.floor(requestedLimit)));
  const params = new URLSearchParams({
    user_id: `eq.${userId}`,
    deleted_at: deleted ? "not.is.null" : "is.null",
    updated_at: `lte.${snapshot.updatedAt}`,
    select: deleted
      ? "kind,object_key,client_updated_at,server_version,deleted_at"
      : "kind,object_key,payload,client_updated_at,server_version,deleted_at",
    order: "kind.asc,object_key.asc",
    limit: String(limit),
    offset: String(offset),
  });
  if (group) params.set("kind", group === "learning" ? "in.(article,vocabulary,reading_state)" : "not.in.(article,vocabulary,reading_state)");
  const rows = await accountFetch<SyncBootstrapRow[]>(`user_data_objects?${params.toString()}`);
  return rows.map((row) => ({
    kind: row.kind,
    objectKey: row.object_key,
    payload: deleted ? {} : row.payload,
    clientUpdatedAt: row.client_updated_at,
    serverVersion: Number(row.server_version),
    ...(row.deleted_at ? { deletedAt: row.deleted_at } : {}),
  }));
}

export async function writeSyncObjects(userId: string, objects: AccountSyncObject[]): Promise<AccountSyncWriteResult[]> {
  if (!objects.length) {
    return [];
  }
  const articleKeys = [...new Set(objects.filter(object => object.kind === "article" && !object.deletedAt).map(object => object.objectKey))];
  const originals = new Map<string, unknown>();
  for (let offset = 0; offset < articleKeys.length; offset += 100) {
    const params = new URLSearchParams({ user_id: `eq.${userId}`, kind: "eq.article", deleted_at: "is.null",
      object_key: `in.(${articleKeys.slice(offset, offset + 100).map(postgrestQuoted).join(",")})`,
      or: "(payload->importedArticle->document.not.is.null,payload->importedArticle->>book.eq.true)", select: "object_key,payload", limit: "100" });
    const sources = await accountFetch<Array<{ object_key: string; payload: unknown }>>(`user_data_objects?${params}`);
    for (const source of sources) originals.set(source.object_key, source.payload);
  }
  const protectedObjects = objects.map(object => object.kind === "article" && !object.deletedAt && originals.has(object.objectKey)
    ? { ...object, payload: preserveDocumentArticlePayload(object.payload, originals.get(object.objectKey)) } : object);
  // Keep the caller's expected version: a concurrent write must still fail CAS.
  const rows = await accountFetch<Array<SyncObjectRow & { accepted: boolean }>>("rpc/merge_user_data_objects", {
    method: "POST",
    body: JSON.stringify({ p_user_id: userId, p_objects: protectedObjects.map(object => object.kind === "article" && !object.deletedAt
      ? { ...object, payload: cleanDocumentArticlePayload(object.payload) } : object) }),
  });
  return rows.map((row) => ({
    kind: row.kind,
    objectKey: row.object_key,
    payload: row.payload,
    clientUpdatedAt: row.client_updated_at,
    serverVersion: Number(row.server_version),
    ...(row.deleted_at ? { deletedAt: row.deleted_at } : {}),
    accepted: row.accepted,
  }));
}
