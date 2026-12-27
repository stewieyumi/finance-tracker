import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VercelApiRequest, VercelApiResponse } from "./notion";

const mockRedis = {
  incr: vi.fn(),
  expire: vi.fn(),
  lpush: vi.fn(),
  ltrim: vi.fn(),
  lrange: vi.fn(),
  lset: vi.fn(),
  del: vi.fn(),
  rpush: vi.fn(),
  eval: vi.fn(),
};

vi.mock("@upstash/redis", () => ({
  Redis: class {
    incr = mockRedis.incr;
    expire = mockRedis.expire;
    lpush = mockRedis.lpush;
    ltrim = mockRedis.ltrim;
    lrange = mockRedis.lrange;
    lset = mockRedis.lset;
    del = mockRedis.del;
    rpush = mockRedis.rpush;
    eval = mockRedis.eval;
  },
}));

const mockReadFinanceSession = vi.fn();
const mockUsesFinanceSession = vi.fn();
vi.mock("../server/financeSession.js", () => ({
  readFinanceSession: (...args: unknown[]) => mockReadFinanceSession(...args),
  usesFinanceSession: (...args: unknown[]) => mockUsesFinanceSession(...args),
}));

import handler from "./feedback";
import { hashFeedbackSub, purgeFeedbackForAccount } from "../server/feedbackStore";

function makeRes() {
  let statusCode = 200;
  let body: unknown;
  const headers: Record<string, string> = {};
  const res: VercelApiResponse = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(data: unknown) {
      body = data;
    },
    setHeader(name: string, value: string) {
      headers[name.toLowerCase()] = value;
    },
    end() {},
  };
  return { res, getStatus: () => statusCode, getBody: () => body, headers };
}

describe("/api/feedback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.KV_REST_API_URL = "https://redis.example.invalid";
    process.env.KV_REST_API_TOKEN = "test-token";
    process.env.ALLOWED_GOOGLE_EMAIL = "owner@example.com";
    delete process.env.FEEDBACK_ADMIN_EMAIL;
    delete process.env.FEEDBACK_WEBHOOK_URL;
    mockUsesFinanceSession.mockReturnValue(false);
    mockReadFinanceSession.mockResolvedValue(null);
    mockRedis.incr.mockResolvedValue(1);
    mockRedis.expire.mockResolvedValue(1);
    mockRedis.lpush.mockResolvedValue(1);
    mockRedis.ltrim.mockResolvedValue("OK");
    mockRedis.eval.mockResolvedValue(1);
  });

  it("saves a sanitized suggestion from a local/guest user and strips non-whitelisted diagnostic fields", async () => {
    const req: VercelApiRequest = {
      method: "POST",
      headers: { "x-finance-feedback": "1", "x-forwarded-for": "203.0.113.10" },
      body: {
        kind: "suggestion",
        area: "Expenses",
        title: "Add receipt cropper",
        details: "Would love to crop long receipts before scanning.",
        diagnostics: {
          theme: "dark",
          currency: "PHP",
          mode: "local",
          displayMode: "pwa",
          walletBalance: 99999,
          secretToken: "nope",
        },
      },
    };
    const { res, getStatus, getBody } = makeRes();

    await handler(req, res);

    expect(getStatus()).toBe(201);
    expect(getBody()).toMatchObject({ ok: true, id: expect.stringMatching(/^fb_/) });
    expect(mockRedis.lpush).toHaveBeenCalledOnce();
    const stored = JSON.parse(mockRedis.lpush.mock.calls[0][1]);
    expect(stored.title).toBe("Add receipt cropper");
    expect(stored.submittedBy).toEqual({ mode: "local" });
    expect(stored.diagnostics).toEqual({
      theme: "dark",
      currency: "PHP",
      mode: "local",
      displayMode: "pwa",
    });
    expect(stored.diagnostics.walletBalance).toBeUndefined();
    expect(stored.diagnostics.secretToken).toBeUndefined();
  });

  it("enforces hourly rate limiting on feedback submissions", async () => {
    mockRedis.incr.mockResolvedValue(6);
    const req: VercelApiRequest = {
      method: "POST",
      headers: { "x-finance-feedback": "1" },
      body: {
        kind: "bug",
        area: "Dashboard",
        title: "Spam report",
        details: "Trying to submit too many times in an hour.",
      },
    };
    const { res, getStatus } = makeRes();

    await handler(req, res);
    expect(getStatus()).toBe(429);
    expect(mockRedis.lpush).not.toHaveBeenCalled();
  });

  it("blocks non-owner users from viewing or modifying the feedback inbox", async () => {
    mockReadFinanceSession.mockResolvedValue({ sub: "other_1", email: "user@example.com" });
    const req: VercelApiRequest = { method: "GET", headers: {} };
    const { res, getStatus } = makeRes();

    await handler(req, res);
    expect(getStatus()).toBe(403);
    expect(mockRedis.lrange).not.toHaveBeenCalled();
  });

  it("allows the verified owner account to read, update status, and delete feedback items", async () => {
    mockReadFinanceSession.mockResolvedValue({ sub: "owner_1", email: "owner@example.com" });
    const sample = {
      id: "fb_abc123",
      kind: "bug",
      area: "Wallets",
      title: "Sample bug",
      details: "Details here.",
      status: "new",
      createdAt: "2026-12-27T06:00:00.000Z",
    };
    mockRedis.lrange.mockResolvedValue([JSON.stringify(sample)]);

    // GET
    const getRes = makeRes();
    await handler({ method: "GET", headers: {} }, getRes.res);
    expect(getRes.getStatus()).toBe(200);
    expect(getRes.getBody()).toEqual({ items: [sample] });

    // PATCH
    const patchRes = makeRes();
    await handler({ method: "PATCH", headers: {}, body: { id: "fb_abc123", status: "planned" } }, patchRes.res);
    expect(patchRes.getStatus()).toBe(200);
    expect(mockRedis.lset).toHaveBeenCalledOnce();

    // DELETE uses atomic Lua LREM without wiping the list
    const delRes = makeRes();
    await handler({ method: "DELETE", headers: {}, body: { id: "fb_abc123" } }, delRes.res);
    expect(delRes.getStatus()).toBe(200);
    expect(mockRedis.eval).toHaveBeenCalledOnce();
    expect(mockRedis.del).not.toHaveBeenCalled();

    // DELETE returns 404 when Lua reports no match
    mockRedis.eval.mockResolvedValueOnce(0);
    const missingRes = makeRes();
    await handler({ method: "DELETE", headers: {}, body: { id: "fb_missing" } }, missingRes.res);
    expect(missingRes.getStatus()).toBe(404);
  });

  it("stores subHash for signed-in submissions, strips it on GET, and purges by subHash/email on account deletion", async () => {
    mockUsesFinanceSession.mockReturnValue(true);
    mockReadFinanceSession.mockResolvedValue({
      sub: "google-sub-42",
      name: "Alex",
      email: "Alex@Example.com",
    });

    const postRes = makeRes();
    await handler(
      {
        method: "POST",
        headers: { "x-finance-feedback": "1" },
        body: {
          kind: "question",
          area: "Other",
          title: "Question about backups",
          details: "How do I export a JSON backup?",
        },
      },
      postRes.res
    );
    expect(postRes.getStatus()).toBe(201);
    const stored = JSON.parse(mockRedis.lpush.mock.calls[0][1]);
    expect(stored.submittedBy.subHash).toBe(hashFeedbackSub("google-sub-42"));

    // Owner GET strips internal subHash
    mockReadFinanceSession.mockResolvedValue({ sub: "owner_1", email: "owner@example.com" });
    mockRedis.lrange.mockResolvedValue([JSON.stringify(stored)]);
    const getRes = makeRes();
    await handler({ method: "GET", headers: {} }, getRes.res);
    expect(getRes.getStatus()).toBe(200);
    expect((getRes.getBody() as { items: Array<{ submittedBy?: { subHash?: string; email?: string } }> }).items[0].submittedBy).toEqual({
      mode: "signed-in",
      name: "Alex",
      email: "Alex@Example.com",
    });

    // Account deletion invokes atomic Lua purge with subHash, lowercase email, and rate-limit key
    mockRedis.eval.mockResolvedValueOnce(1);
    const removed = await purgeFeedbackForAccount(mockRedis as never, {
      sub: "google-sub-42",
      email: "Alex@Example.com",
    });
    expect(removed).toBe(1);
    expect(mockRedis.eval).toHaveBeenLastCalledWith(
      expect.stringContaining("LREM"),
      ["ft_feedback_v1", "ft_feedback_rl_v1:sub:google-sub-42"],
      [hashFeedbackSub("google-sub-42"), "alex@example.com", "200"]
    );
  });
});
