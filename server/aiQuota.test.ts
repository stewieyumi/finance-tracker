// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildAiQuotaKey, consumeDailyAiQuota, getDailyAiLimit } from "./aiQuota";

function makeMemoryStore() {
  const counts = new Map<string, number>();
  const ttls = new Map<string, number>();
  return {
    counts,
    ttls,
    store: {
      incr: vi.fn(async (key: string) => {
        const next = (counts.get(key) ?? 0) + 1;
        counts.set(key, next);
        return next;
      }),
      expire: vi.fn(async (key: string, seconds: number) => {
        ttls.set(key, seconds);
        return 1;
      }),
    },
  };
}

describe("server/aiQuota", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("hashes subjects and scopes keys by feature and UTC day", () => {
    const day = new Date("2026-12-17T08:00:00Z");
    const k1 = buildAiQuotaKey("scan", "google-sub-12345", day);
    const k2 = buildAiQuotaKey("parse-notes", "google-sub-12345", day);
    const k3 = buildAiQuotaKey("scan", "google-sub-99999", day);

    expect(k1).not.toContain("google-sub-12345");
    expect(k1).toMatch(/^ai_quota_v1:scan:[a-f0-9]{32}:2026-12-17$/);
    expect(k2).toMatch(/^ai_quota_v1:parse-notes:[a-f0-9]{32}:2026-12-17$/);
    expect(k1).not.toBe(k2);
    expect(k1).not.toBe(k3);
  });

  it("allows calls up to the daily limit, sets TTL once, and rejects calls above the limit", async () => {
    const { store, ttls } = makeMemoryStore();
    const now = new Date("2026-12-17T08:00:00Z");

    const first = await consumeDailyAiQuota("scan", "user-a", { store, now, limit: 2 });
    expect(first).toEqual({ allowed: true, count: 1, limit: 2, remaining: 1, enforced: true });
    expect(store.expire).toHaveBeenCalledTimes(1);
    expect([...ttls.values()][0]).toBe(25 * 60 * 60);

    const second = await consumeDailyAiQuota("scan", "user-a", { store, now, limit: 2 });
    expect(second).toEqual({ allowed: true, count: 2, limit: 2, remaining: 0, enforced: true });
    expect(store.expire).toHaveBeenCalledTimes(1);

    const third = await consumeDailyAiQuota("scan", "user-a", { store, now, limit: 2 });
    expect(third).toEqual({ allowed: false, count: 3, limit: 2, remaining: 0, enforced: true });

    // A separate user still has their own quota
    const otherUser = await consumeDailyAiQuota("scan", "user-b", { store, now, limit: 2 });
    expect(otherUser).toEqual({ allowed: true, count: 1, limit: 2, remaining: 1, enforced: true });
  });

  it("reads optional env overrides safely and falls back to 30/day", () => {
    vi.stubEnv("AI_DAILY_SCAN_LIMIT", "");
    expect(getDailyAiLimit("scan")).toBe(30);

    vi.stubEnv("AI_DAILY_SCAN_LIMIT", "50");
    expect(getDailyAiLimit("scan")).toBe(50);

    vi.stubEnv("AI_DAILY_NOTES_LIMIT", "-5");
    expect(getDailyAiLimit("parse-notes")).toBe(30);
  });

  it("returns enforced=false gracefully when Redis env vars are absent", async () => {
    vi.stubEnv("KV_REST_API_URL", "");
    vi.stubEnv("KV_REST_API_TOKEN", "");
    const res = await consumeDailyAiQuota("scan", "user-a");
    expect(res).toMatchObject({ allowed: true, enforced: false, limit: 30 });
  });
});
