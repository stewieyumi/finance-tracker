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
  },
}));

const mockReadFinanceSession = vi.fn();
const mockUsesFinanceSession = vi.fn();
vi.mock("../server/financeSession.js", () => ({
  readFinanceSession: (...args: unknown[]) => mockReadFinanceSession(...args),
  usesFinanceSession: (...args: unknown[]) => mockUsesFinanceSession(...args),
}));

import handler from "./feedback";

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

    // DELETE
    const delRes = makeRes();
    await handler({ method: "DELETE", headers: {}, body: { id: "fb_abc123" } }, delRes.res);
    expect(delRes.getStatus()).toBe(200);
    expect(mockRedis.del).toHaveBeenCalledOnce();
  });
});
