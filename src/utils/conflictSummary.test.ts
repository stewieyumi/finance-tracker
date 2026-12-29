import { describe, expect, it } from "vitest";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { UnifiedFinanceData } from "../types/finance";
import { compareConflictSnapshots } from "./conflictSummary";

function seed(): UnifiedFinanceData {
  return {
    ...structuredClone(INITIAL_UNIFIED_DATA),
    wallets: { main: 5000, gcash: 1200 },
    settings: {
      ...structuredClone(INITIAL_UNIFIED_DATA.settings),
      customWallets: [
        { id: "main", label: "BPI", color: "text-rose-400" },
        { id: "gcash", label: "GCash", color: "text-blue-400" },
      ],
    },
  };
}

describe("compareConflictSnapshots", () => {
  it("highlights differing wallet balances, totals, record counts, and latest expenses", () => {
    const local = seed();
    local.wallets.gcash = 960;
    local.library.expenses = [
      { id: "e1", merchant: "Jollibee", amount: 240, category: "Food & Dining", wallet: "gcash", date: "2026-12-28", loggedAt: "2026-12-28T04:00:00.000Z" },
    ];

    const cloud = seed();
    cloud.wallets.main = 4500;
    cloud.library.bills = [
      { id: "b1", name: "Meralco", amount: 3000, dueDay: "20", type: "Bill", wallet: "main" },
    ];

    const comparison = compareConflictSnapshots(local, cloud);

    expect(comparison.local.totalCash).toBe(5960);
    expect(comparison.cloud.totalCash).toBe(5700);
    expect(comparison.cashDelta).toBe(260);
    expect(comparison.local.expenseCount).toBe(1);
    expect(comparison.cloud.expenseCount).toBe(0);
    expect(comparison.cloud.billCount).toBe(1);
    expect(comparison.local.latestExpense).toEqual({
      merchant: "Jollibee",
      amount: 240,
      date: "2026-12-28",
    });
    expect(comparison.cloud.latestExpense).toBeNull();
    expect(comparison.walletDiffs).toEqual([
      { id: "main", label: "BPI", localBalance: 5000, cloudBalance: 4500 },
      { id: "gcash", label: "GCash", localBalance: 960, cloudBalance: 1200 },
    ]);
  });

  it("reports zero walletDiffs when balances match", () => {
    const local = seed();
    const cloud = seed();
    const comparison = compareConflictSnapshots(local, cloud);
    expect(comparison.walletDiffs).toEqual([]);
    expect(comparison.cashDelta).toBe(0);
  });
});
