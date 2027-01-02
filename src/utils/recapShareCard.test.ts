import { describe, expect, it, vi } from "vitest";
import type { MonthlyRecap } from "./monthlyRecap";
import {
  buildRecapShareCopy,
  buildRecapShareFilename,
  resolveAppShareUrl,
} from "./recapShareCard";

const sampleYearRecap: MonthlyRecap = {
  scope: "year",
  month: "2026",
  priorMonth: "2025",
  daysInMonth: 365,
  totalSpent: 120000,
  priorSpent: 100000,
  spendingDelta: 20000,
  spendingDeltaPercent: 20,
  dailyAverageSpent: 328.77,
  incomeReceived: 240000,
  priorIncome: 200000,
  incomeDeltaPercent: 20,
  netFlow: 120000,
  savingsRate: 50,
  billsSettled: 18,
  billsSettledTotal: 60000,
  settledBills: [{ id: "b1", name: "Rent", amount: 60000 }],
  topCategory: { name: "Food & Dining", amount: 38000 },
  categories: [{ name: "Food & Dining", amount: 38000, percent: 32 }],
  expenseCount: 95,
  topExpenses: [],
  mostFrequentMerchant: { name: "Jollibee", count: 14, total: 4200, visits: [] },
  frequentMerchants: [],
  busiestDay: { date: "2026-12-20", label: "Dec 20", amount: 9500 },
  busiestDayItems: [],
  topSpendingDays: [],
  incomeSources: [],
  walletOutflows: [{ walletId: "gcash", label: "GCash", amount: 70000, percent: 58 }],
  gigsCompleted: 6,
  completedGigTitles: ["Wedding Film"],
  completedGigs: [],
};

describe("recapShareCard helpers", () => {
  it("builds clean filenames for monthly, full year, and year-to-date recaps", () => {
    expect(buildRecapShareFilename(sampleYearRecap)).toBe("finance-tracker-2026-wrapped.png");
    expect(buildRecapShareFilename({ ...sampleYearRecap, isYearToDate: true })).toBe(
      "finance-tracker-2026-recap-so-far.png"
    );
    expect(buildRecapShareFilename({ ...sampleYearRecap, scope: "month", month: "December 2026" })).toBe(
      "finance-tracker-december-2026-recap.png"
    );
  });

  it("formats share copy with web app link and highlights without leaking peso figures", () => {
    const copy = buildRecapShareCopy(sampleYearRecap, "https://my-finance.vercel.app/");
    expect(copy.url).toBe("https://my-finance.vercel.app");
    expect(copy.title).toBe("My 2026 Wrapped · Finance Tracker");
    expect(copy.text).toContain("50% saved");
    expect(copy.text).toContain("Top: Food & Dining");
    expect(copy.text).toContain("18 bills paid");
    expect(copy.text).toContain("https://my-finance.vercel.app");
    expect(copy.text).not.toContain("240,000");
    expect(copy.text).not.toContain("120,000");
  });

  it("resolves custom and fallback web app URLs cleanly", () => {
    expect(resolveAppShareUrl("https://tracker.example.com/")).toEqual({
      url: "https://tracker.example.com",
      displayHost: "tracker.example.com",
    });
    expect(resolveAppShareUrl()).toMatchObject({
      url: expect.stringMatching(/^https?:\/\//),
      displayHost: expect.any(String),
    });
  });

  it("uses Web Share API when available with PNG file and app URL", async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    const canShareMock = vi.fn().mockReturnValue(true);
    const origNav = globalThis.navigator;
    const origDoc = globalThis.document;

    const fakeBlob = new Blob(["png"], { type: "image/png" });
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: {
        createElement: () => ({
          width: 0,
          height: 0,
          getContext: () => null,
          toBlob: (cb: (b: Blob | null) => void) => cb(fakeBlob),
        }),
      },
    });
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        ...origNav,
        share: shareMock,
        canShare: canShareMock,
      },
    });

    try {
      const { shareRecapToStory } = await import("./recapShareCard");
      const result = await shareRecapToStory(sampleYearRecap, {
        theme: "midnight",
        hideAmounts: true,
        appUrl: "https://finance.example.com",
      });
      expect(result).toBe("shared");
      expect(shareMock).toHaveBeenCalledWith(
        expect.objectContaining({
          url: "https://finance.example.com",
          title: "My 2026 Wrapped · Finance Tracker",
          files: [expect.any(File)],
        })
      );
    } finally {
      Object.defineProperty(globalThis, "navigator", { configurable: true, value: origNav });
      Object.defineProperty(globalThis, "document", { configurable: true, value: origDoc });
    }
  });
});
