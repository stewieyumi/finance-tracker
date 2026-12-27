import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VercelApiRequest, VercelApiResponse } from "./notion";

const mockRedis = {
  incr: vi.fn(),
  expire: vi.fn(),
  lpush: vi.fn(),
  ltrim: vi.fn(),
  lrange: vi.fn(),
  del: vi.fn(),
  eval: vi.fn(),
};

vi.mock("@upstash/redis", () => ({
  Redis: class {
    incr = mockRedis.incr;
    expire = mockRedis.expire;
    lpush = mockRedis.lpush;
    ltrim = mockRedis.ltrim;
    lrange = mockRedis.lrange;
    del = mockRedis.del;
    eval = mockRedis.eval;
  },
}));

const mockReadFinanceSession = vi.fn();
vi.mock("../server/financeSession.js", () => ({
  readFinanceSession: (...args: unknown[]) => mockReadFinanceSession(...args),
}));

import handler from "./client-error";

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

describe("/api/client-error", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.KV_REST_API_URL = "https://redis.example.invalid";
    process.env.KV_REST_API_TOKEN = "test-token";
    process.env.ALLOWED_GOOGLE_EMAIL = "owner@example.com";
    delete process.env.FEEDBACK_ADMIN_EMAIL;
    mockReadFinanceSession.mockResolvedValue(null);
    mockRedis.incr.mockResolvedValue(1);
    mockRedis.expire.mockResolvedValue(1);
    mockRedis.lpush.mockResolvedValue(1);
    mockRedis.ltrim.mockResolvedValue("OK");
    mockRedis.eval.mockResolvedValue(1);
  });

  it("requires X-Finance-Telemetry header and scrubs sensitive tokens/emails/query params", async () => {
    const missingHeader = makeRes();
    await handler(
      { method: "POST", headers: {}, body: { source: "window-error", message: "Boom" } },
      missingHeader.res
    );
    expect(missingHeader.getStatus()).toBe(403);

    const req: VercelApiRequest = {
      method: "POST",
      headers: { "x-finance-telemetry": "1", "x-forwarded-for": "198.51.100.2" },
      body: {
        source: "error-boundary",
        message: "Crash for user@example.com with Bearer secretToken123 at /app?token=abc",
        stack: "Error: boom\n at https://app.example.com/main.js?key=xyz:10:5",
        route: "/wallets?secret=1#hash",
        diagnostics: {
          theme: "dark",
          displayMode: "pwa",
          viewport: "390x844",
          balances: 12345,
        },
      },
    };
    const res = makeRes();
    await handler(req, res.res);

    expect(res.getStatus()).toBe(202);
    expect(mockRedis.lpush).toHaveBeenCalledOnce();
    const stored = JSON.parse(mockRedis.lpush.mock.calls[0][1]);
    expect(stored.message).not.toContain("user@example.com");
    expect(stored.message).not.toContain("secretToken123");
    expect(stored.message).not.toContain("token=abc");
    expect(stored.stack).not.toContain("key=xyz");
    expect(stored.route).toBe("/wallets");
    expect(stored.diagnostics).toEqual({
      theme: "dark",
      displayMode: "pwa",
      viewport: "390x844",
    });
    expect(stored.diagnostics.balances).toBeUndefined();
  });

  it("enforces hourly rate limits on client error reports", async () => {
    mockRedis.incr.mockResolvedValue(11);
    const res = makeRes();
    await handler(
      {
        method: "POST",
        headers: { "x-finance-telemetry": "1" },
        body: { source: "unhandled-rejection", message: "Repeated failure" },
      },
      res.res
    );
    expect(res.getStatus()).toBe(429);
    expect(mockRedis.lpush).not.toHaveBeenCalled();
  });

  it("restricts GET and DELETE to the verified owner account", async () => {
    mockReadFinanceSession.mockResolvedValue({ sub: "other", email: "user@example.com" });
    const denied = makeRes();
    await handler({ method: "GET", headers: {} }, denied.res);
    expect(denied.getStatus()).toBe(403);

    mockReadFinanceSession.mockResolvedValue({ sub: "owner", email: "owner@example.com" });
    const sample = {
      id: "err_123",
      source: "error-boundary",
      message: "TypeError: Cannot read properties of undefined",
      createdAt: "2026-12-27T12:00:00.000Z",
    };
    mockRedis.lrange.mockResolvedValue([JSON.stringify(sample)]);

    const listRes = makeRes();
    await handler({ method: "GET", headers: {} }, listRes.res);
    expect(listRes.getStatus()).toBe(200);
    expect(listRes.getBody()).toEqual({ errors: [sample] });

    const delOne = makeRes();
    await handler({ method: "DELETE", headers: {}, body: { id: "err_123" } }, delOne.res);
    expect(delOne.getStatus()).toBe(200);
    expect(mockRedis.eval).toHaveBeenCalledOnce();

    const clearAll = makeRes();
    await handler({ method: "DELETE", headers: {}, body: { clearAll: true } }, clearAll.res);
    expect(clearAll.getStatus()).toBe(200);
    expect(mockRedis.del).toHaveBeenCalledWith("ft_client_errors_v1");
  });
});
