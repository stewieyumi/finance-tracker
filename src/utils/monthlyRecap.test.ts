import { beforeEach, describe, expect, it } from "vitest";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { UnifiedFinanceData } from "../types/finance";
import { buildMonthlyRecap, dismissRecapMonth, isRecapMonthDismissed } from "./monthlyRecap";

function seed(): UnifiedFinanceData {
  return {
    ...INITIAL_UNIFIED_DATA,
    wallets: { main: 10000, gcash: 5000 },
    settings: {
      ...INITIAL_UNIFIED_DATA.settings,
      customWallets: [
        { id: "main", label: "Main", color: "text-blue-400" },
        { id: "gcash", label: "GCash", color: "text-cyan-400" },
      ],
      defaultWallet: "main",
    },
    library: {
      bills: [
        { id: "b1", name: "Rent", amount: 5000, dueDay: "5", type: "Bill", wallet: "main" },
        { id: "b2", name: "Internet", amount: 1500, dueDay: "15", type: "Bill", wallet: "main" },
      ],
      receivables: [
        { id: "r1", name: "Salary", amount: 25000, category: "Salary", frequency: "Monthly", monthlyDay: 15, wallet: "main" },
      ],
      shoots: [],
      expenses: [],
      manualTransactions: [],
    },
    logs: {},
  };
}

describe("buildMonthlyRecap", () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      // ignore in non-DOM test env
    }
  });

  it("returns null when the previous month has no recorded spending, income, or settled bills", () => {
    const data = seed();
    expect(buildMonthlyRecap(data, "December 2026")).toBeNull();
  });

  it("summarizes full previous-month breakdown including categories, top expenses, highlights, wallets, bills, income, and gigs", () => {
    const data = seed();
    data.library.expenses = [
      { id: "e-oct", merchant: "Groceries", amount: 4000, category: "Food & Dining", wallet: "main", date: "2026-10-12" },
      { id: "e-nov-1", merchant: "Groceries", amount: 2000, category: "Food & Dining", wallet: "main", date: "2026-11-10" },
      { id: "e-nov-2", merchant: "Groceries", amount: 500, category: "Food & Dining", wallet: "gcash", date: "2026-11-14" },
      { id: "e-nov-3", merchant: "Grab", amount: 500, category: "Transport", wallet: "gcash", date: "2026-11-14" },
    ];
    data.library.manualTransactions = [
      {
        id: "mt-nov-adj",
        title: "Balance Adjustment (Spending)",
        amount: 200,
        type: "expense",
        wallet: "main",
        category: "Other",
        date: "2026-11-20",
        createdAt: 1,
        postingMode: "wallet",
      },
    ];
    data.library.shoots = [
      { id: "s1", title: "Brand Shoot", date: "2026-11-12", category: "Solo Shoot", status: "Confirmed", completed: true, completedMonth: "November 2026" },
      { id: "s2", title: "Upcoming Shoot", date: "2026-11-25", category: "Solo Shoot", status: "Confirmed", completed: false },
    ];
    data.logs = {
      "November 2026": {
        billsPaid: ["b1", "b2"],
        billSettlements: {
          b1: [{ id: "bs1", paidAt: "2026-11-05", amount: 5000, wallet: "main", walletDebit: 5000 }],
          b2: [{ id: "bs2", paidAt: "2026-11-15", amount: 1500, wallet: "main", walletDebit: 1500 }],
        },
        recsCollected: {
          r1: { amountReceived: 25000, collected: true },
        },
        receivableSettlements: {
          r1: [{ id: "rs1", receivedAt: "2026-11-15", amount: 25000, wallet: "main", walletCredit: 25000 }],
        },
      },
    };

    const recap = buildMonthlyRecap(data, "December 2026");
    expect(recap).not.toBeNull();
    // November spending: 2000 + 500 + 500 + 200 + 5000 + 1500 = 9700 vs October 4000 -> +5700 (+143%)
    expect(recap).toMatchObject({
      month: "November 2026",
      priorMonth: "October 2026",
      daysInMonth: 30,
      totalSpent: 9700,
      priorSpent: 4000,
      spendingDelta: 5700,
      spendingDeltaPercent: 143,
      incomeReceived: 25000,
      netFlow: 15300,
      savingsRate: 61,
      billsSettled: 2,
      billsSettledTotal: 6500,
      topCategory: { name: "Food & Dining", amount: 2500 },
      expenseCount: 3,
      mostFrequentMerchant: { name: "Groceries", count: 2, total: 2500 },
      busiestDay: { date: "2026-11-05", label: "Nov 5", amount: 5000 },
      gigsCompleted: 1,
      completedGigTitles: ["Brand Shoot"],
    });
    expect(recap!.topExpenses[0]).toMatchObject({ merchant: "Groceries", amount: 2000, walletLabel: "Main" });
    expect(recap!.settledBills.map(b => b.name)).toEqual(["Rent", "Internet"]);
    expect(recap!.incomeSources).toEqual([{ name: "Salary", amount: 25000, category: "Salary" }]);
    expect(recap!.walletOutflows.map(w => ({ label: w.label, amount: w.amount }))).toEqual([
      { label: "Main", amount: 8700 },
      { label: "GCash", amount: 1000 },
    ]);
  });

  it("tracks dismissed recap months independently without re-showing a dismissed month", () => {
    const store = new Map<string, string>();
    const originalStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
        clear: () => { store.clear(); },
      },
    });
    try {
      expect(isRecapMonthDismissed("November 2026")).toBe(false);
      dismissRecapMonth("November 2026");
      expect(isRecapMonthDismissed("November 2026")).toBe(true);
      expect(isRecapMonthDismissed("December 2026")).toBe(false);
    } finally {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: originalStorage,
      });
    }
  });
});
