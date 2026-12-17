import { createHash } from "node:crypto";
import { Redis } from "@upstash/redis";

export type AiQuotaFeature = "scan" | "parse-notes";

export interface AiQuotaStore {
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
}

export interface AiQuotaResult {
  allowed: boolean;
  count: number;
  limit: number;
  remaining: number;
  enforced: boolean;
}

const DEFAULT_DAILY_LIMITS: Record<AiQuotaFeature, number> = {
  scan: 30,
  "parse-notes": 30,
};

const LIMIT_ENV_KEYS: Record<AiQuotaFeature, string> = {
  scan: "AI_DAILY_SCAN_LIMIT",
  "parse-notes": "AI_DAILY_NOTES_LIMIT",
};

const QUOTA_TTL_SECONDS = 25 * 60 * 60;

let cachedRedis: { url: string; token: string; client: Redis } | undefined;

function getQuotaStore(): AiQuotaStore | null {
  const { KV_REST_API_URL, KV_REST_API_TOKEN } = process.env;
  if (!KV_REST_API_URL || !KV_REST_API_TOKEN) return null;
  if (!cachedRedis || cachedRedis.url !== KV_REST_API_URL || cachedRedis.token !== KV_REST_API_TOKEN) {
    cachedRedis = {
      url: KV_REST_API_URL,
      token: KV_REST_API_TOKEN,
      client: new Redis({ url: KV_REST_API_URL, token: KV_REST_API_TOKEN }),
    };
  }
  return cachedRedis.client;
}

export function getDailyAiLimit(feature: AiQuotaFeature): number {
  const raw = process.env[LIMIT_ENV_KEYS[feature]];
  const parsed = raw ? Number.parseInt(raw, 10) : NaN;
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 1000) return parsed;
  return DEFAULT_DAILY_LIMITS[feature];
}

export function buildAiQuotaKey(feature: AiQuotaFeature, subject: string, now: Date = new Date()): string {
  const dayKey = now.toISOString().slice(0, 10);
  const subHash = createHash("sha256").update(subject).digest("hex").slice(0, 32);
  return `ai_quota_v1:${feature}:${subHash}:${dayKey}`;
}

/**
 * Increments and enforces a per-user UTC-day quota for Gemini-backed API endpoints.
 * When Redis env vars are not configured (e.g. local dev or offline unit tests without Redis),
 * returns `enforced: false` so non-Redis environments continue working.
 */
export async function consumeDailyAiQuota(
  feature: AiQuotaFeature,
  subject: string,
  options?: { store?: AiQuotaStore; now?: Date; limit?: number }
): Promise<AiQuotaResult> {
  const limit = options?.limit ?? getDailyAiLimit(feature);
  const store = options?.store ?? getQuotaStore();
  if (!store) {
    return { allowed: true, count: 0, limit, remaining: limit, enforced: false };
  }

  const key = buildAiQuotaKey(feature, subject, options?.now);
  const count = await store.incr(key);
  if (count === 1) {
    await store.expire(key, QUOTA_TTL_SECONDS);
  }
  const allowed = count <= limit;
  return {
    allowed,
    count,
    limit,
    remaining: Math.max(0, limit - count),
    enforced: true,
  };
}
