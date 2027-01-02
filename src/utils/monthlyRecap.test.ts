import { beforeEach, describe, expect, it } from "vitest";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { UnifiedFinanceData } from "../types/finance";
import {
  buildMonthlyRecap,
  buildYearlyRecap,
  dismissRecapMonth,
  dismissYearRecap,
  isRecapMonthDismissed,
  isYearRecapDismissed,
  resolveYearRecapAvailability,
} from "./monthlyRecap";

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
    expect(recap!.completedGigs).toEqual([
      { id: "s1", title: "Brand Shoot", category: "Solo Shoot", date: "2026-11-12", completedMonth: "November 2026" },
    ]);
    expect(recap!.frequentMerchants[0].visits).toHaveLength(2);
    expect(recap!.busiestDayItems).toEqual([
      expect.objectContaining({ title: "Rent", amount: 5000, kind: "bill" }),
    ]);
  });

  it("builds a full Year Recap across all 12 months with monthly trends, highlights, and drill-down items", () => {
    const data = seed();
    data.library.expenses = [
      { id: "e1", merchant: "Coffee Bean", amount: 300, category: "Food & Dining", wallet: "gcash", date: "2026-03-10" },
      { id: "e2", merchant: "Coffee Bean", amount: 450, category: "Food & Dining", wallet: "gcash", date: "2026-11-10" },
      { id: "e3", merchant: "Laptop Stand", amount: 2200, category: "Shopping", wallet: "main", date: "2026-11-10" },
    ];
    data.library.shoots = [
      { id: "s-yr", title: "Annual Gala", date: "2026-12-01", category: "Event", status: "Confirmed", completed: true, completedMonth: "December 2026" },
    ];
    data.logs = {
      "November 2026": {
        billsPaid: ["b1"],
        billSettlements: {
          b1: [{ id: "bs-yr", paidAt: "2026-11-05", amount: 5000, wallet: "main", walletDebit: 5000 }],
        },
        recsCollected: {
          r1: { amountReceived: 40000, collected: true },
        },
        receivableSettlements: {
          r1: [{ id: "rs-yr", receivedAt: "2026-11-15", amount: 40000, wallet: "main", walletCredit: 40000 }],
        },
      },
    };

    const yearRecap = buildYearlyRecap(data, "2026", { referenceDate: new Date(2027, 0, 2) });
    expect(yearRecap).not.toBeNull();
    expect(yearRecap).toMatchObject({
      scope: "year",
      month: "2026",
      priorMonth: "2025",
      totalSpent: 7950,
      incomeReceived: 40000,
      netFlow: 32050,
      savingsRate: 80,
      billsSettled: 1,
      expenseCount: 3,
      gigsCompleted: 1,
      highestSpendMonth: { month: "November", amount: 7650 },
      lowestSpendMonth: { month: "March", amount: 300 },
    });
    expect(yearRecap!.monthlyTrend).toHaveLength(12);
    expect(yearRecap!.mostFrequentMerchant).toMatchObject({ name: "Coffee Bean", count: 2, total: 750 });
    expect(yearRecap!.busiestDay).toMatchObject({ date: "2026-11-05", label: "Nov 5", amount: 5000 });
    expect(yearRecap!.completedGigs).toEqual([
      expect.objectContaining({ title: "Annual Gala", category: "Event" }),
    ]);
  });

  it("tracks dismissed recap months and years independently", () => {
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

      expect(isYearRecapDismissed("2026")).toBe(false);
      dismissYearRecap("2026");
      expect(isYearRecapDismissed("2026")).toBe(true);
      expect(isYearRecapDismissed("2027")).toBe(false);
    } finally {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: originalStorage,
      });
    }
  });

  it("unlocks full Year Recap in December and following years, and builds Year-to-Date recap while in progress", () => {
    const jan2027 = new Date(2027, 0, 10);
    const dec2027 = new Date(2027, 11, 15);
    const jan2028 = new Date(2028, 0, 2);

    expect(resolveYearRecapAvailability("2026", jan2027)).toBe("full");
    expect(resolveYearRecapAvailability("2027", jan2027)).toBe("ytd");
    expect(resolveYearRecapAvailability("2028", jan2027)).toBe("locked");
    expect(resolveYearRecapAvailability("2027", dec2027)).toBe("full");
    expect(resolveYearRecapAvailability("2027", jan2028)).toBe("full");

    const data = seed();
    data.library.expenses = [
      { id: "e-2027-1", merchant: "Lunch", amount: 1000, category: "Food & Dining", wallet: "main", date: "2027-01-05" },
    ];

    // Without allowYearToDate, 2027 full recap stays hidden in January 2027
    expect(buildYearlyRecap(data, "2027", { referenceDate: jan2027 })).toBeNull();

    // With allowYearToDate, 2027 returns an in-progress recap with accurate 10-day average
    const ytd = buildYearlyRecap(data, "2027", { referenceDate: jan2027, allowYearToDate: true });
    expect(ytd).toMatchObject({
      scope: "year",
      isYearToDate: true,
      month: "2027",
      totalSpent: 1000,
      daysInMonth: 10,
      dailyAverageSpent: 100,
      spendingDelta: null,
    });

    // Once December 2027 arrives, full 2027 recap unlocks
    const decFull = buildYearlyRecap(data, "2027", { referenceDate: dec2027 });
    expect(decFull).toMatchObject({
      scope: "year",
      month: "2027",
      totalSpent: 1000,
    });
    expect(decFull?.isYearToDate).toBeUndefined();
  });
});
