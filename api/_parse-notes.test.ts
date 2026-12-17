// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler from "./parse-notes";

const quotaMock = vi.hoisted(() => vi.fn());
vi.mock("../server/aiQuota", () => ({
  consumeDailyAiQuota: quotaMock,
}));

function createResponse() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown = null;
  return {
    res: {
      setHeader(name: string, value: string) { headers[name] = value; },
      status(code: number) { statusCode = code; return this; },
      json(payload: unknown) { body = payload; return this; },
    } as any,
    get statusCode() { return statusCode; },
    get body() { return body as any; },
    headers,
  };
}

const VALID_JWT = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyXzEifQ.sig";

describe("POST /api/parse-notes", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.VITE_GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
    process.env.GEMINI_API_KEY = "test-gemini-key";
    quotaMock.mockReset();
    quotaMock.mockResolvedValue({ allowed: true, count: 1, limit: 30, remaining: 29, enforced: true });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("rejects non-POST methods and unauthenticated requests", async () => {
    const getRes = createResponse();
    await handler({ method: "GET", headers: {} } as any, getRes.res);
    expect(getRes.statusCode).toBe(405);
    expect(getRes.headers["Cache-Control"]).toBe("no-store");

    const noAuth = createResponse();
    await handler({ method: "POST", headers: {}, body: { text: "Rent 5000" } } as any, noAuth.res);
    expect(noAuth.statusCode).toBe(401);
    expect(noAuth.body.code).toBe("AUTH_REQUIRED");
  });

  it("rejects empty notes and oversized notes after auth", async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ sub: "u1", aud: "test-client.apps.googleusercontent.com" }),
    }) as any;

    const emptyRes = createResponse();
    await handler(
      { method: "POST", headers: { authorization: `Bearer ${VALID_JWT}` }, body: { text: "   " } } as any,
      emptyRes.res
    );
    expect(emptyRes.statusCode).toBe(400);

    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ sub: "u1", aud: "test-client.apps.googleusercontent.com" }),
    }) as any;

    const hugeRes = createResponse();
    await handler(
      { method: "POST", headers: { authorization: `Bearer ${VALID_JWT}` }, body: { text: "a".repeat(12_001) } } as any,
      hugeRes.res
    );
    expect(hugeRes.statusCode).toBe(413);
  });

  it("sanitizes structured Gemini output and drops invalid entries", async () => {
    globalThis.fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ sub: "u1", aud: "test-client.apps.googleusercontent.com" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  items: [
                    {
                      kind: "bill",
                      name: "Macbook Loan",
                      amount: 5444.17,
                      walletHint: "Maya",
                      billType: "Loan / Installment",
                      dueDay: 15,
                      startMonth: "December 2026",
                      endMonth: "October 2027",
                      category: "Other",
                      date: "",
                      frequency: "No Specific Date",
                      useForSavings: false,
                    },
                    {
                      kind: "expense",
                      name: "Invalid negative",
                      amount: -50,
                      walletHint: "",
                      billType: "Bill",
                      dueDay: 0,
                      startMonth: "",
                      endMonth: "",
                      category: "Food & Dining",
                      date: "2026-12-16",
                      frequency: "No Specific Date",
                      useForSavings: false,
                    },
                    {
                      kind: "wallet",
                      name: "MariBank",
                      amount: 20000,
                      walletHint: "",
                      billType: "Bill",
                      dueDay: 0,
                      startMonth: "",
                      endMonth: "",
                      category: "Other",
                      date: "",
                      frequency: "No Specific Date",
                      useForSavings: true,
                      gigCategory: "Other",
                      gigStatus: "Confirmed",
                      completed: false,
                    },
                    {
                      kind: "gig",
                      name: "Brand Shoot",
                      amount: 0,
                      walletHint: "",
                      billType: "Bill",
                      dueDay: 0,
                      startMonth: "",
                      endMonth: "",
                      category: "Other",
                      date: "2026-12-20",
                      frequency: "No Specific Date",
                      useForSavings: false,
                      gigCategory: "Solo Shoot",
                      gigStatus: "Pencil",
                      completed: true,
                    },
                  ],
                }),
              }],
            },
          }],
        }),
      }) as any;

    const res = createResponse();
    await handler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${VALID_JWT}` },
        body: { text: "Macbook loan 5444.17 due 15 until Oct 2027", mode: "bills", wallets: ["Maya"] },
      } as any,
      res.res
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.items).toHaveLength(3);
    expect(res.body.items[2]).toMatchObject({
      kind: "gig",
      name: "Brand Shoot",
      amount: 0,
      date: "2026-12-20",
      gigCategory: "Solo Shoot",
      gigStatus: "Pencil",
      completed: true,
    });
    expect(res.body.items[0]).toMatchObject({
      kind: "bill",
      name: "Macbook Loan",
      amount: 5444.17,
      billType: "Loan / Installment",
      dueDay: 15,
      startMonth: "December 2026",
      endMonth: "October 2027",
      walletHint: "Maya",
    });
    expect(res.body.items[1]).toMatchObject({
      kind: "wallet",
      name: "MariBank",
      amount: 20000,
      useForSavings: true,
    });
  });

  it("returns 503 PARSER_UNAVAILABLE when GEMINI_API_KEY is missing", async () => {
    delete process.env.GEMINI_API_KEY;
    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ sub: "u1", aud: "test-client.apps.googleusercontent.com" }),
    }) as any;

    const res = createResponse();
    await handler(
      { method: "POST", headers: { authorization: `Bearer ${VALID_JWT}` }, body: { text: "Rent 8000" } } as any,
      res.res
    );
    expect(res.statusCode).toBe(503);
    expect(res.body.code).toBe("PARSER_UNAVAILABLE");
  });

  it("returns 429 AI_DAILY_LIMIT without calling Gemini when the user exceeds daily quota", async () => {
    quotaMock.mockResolvedValueOnce({ allowed: false, count: 31, limit: 30, remaining: 0, enforced: true });
    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ sub: "u1", aud: "test-client.apps.googleusercontent.com" }),
    }) as any;

    const res = createResponse();
    await handler(
      { method: "POST", headers: { authorization: `Bearer ${VALID_JWT}` }, body: { text: "Rent 8000" } } as any,
      res.res
    );
    expect(res.statusCode).toBe(429);
    expect(res.body.code).toBe("AI_DAILY_LIMIT");
    expect(quotaMock).toHaveBeenCalledWith("parse-notes", "u1");
    expect(globalThis.fetch).toHaveBeenCalledTimes(1); // Google auth only, never Gemini
  });
});
