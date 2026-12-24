import { describe, expect, it } from "vitest";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { UnifiedFinanceData } from "../types/finance";
import {
  applyQuickCategoryLimits,
  classifyCategoryBudget,
  evaluateCategoryBudgets,
  getExpenseBudgetWarningMessage,
} from "./categoryBudgets";

function seedData(): UnifiedFinanceData {
  const data = structuredClone(INITIAL_UNIFIED_DATA);
  data.wallets = { main: 20000 };
  data.settings = {
    ...data.settings,
    customWallets: [{ id: "main", label: "Main Bank" }],
    defaultWallet: "main",
  };
  return data;
}

describe("categoryBudgets", () => {
  it("classifies under-80% as ok, 80%-100% as warning, and >100% as over", () => {
    expect(classifyCategoryBudget(799, 1000)).toMatchObject({ status: "ok", percent: 80, remaining: 201, overBy: 0 });
    expect(classifyCategoryBudget(800, 1000)).toMatchObject({ status: "warning", percent: 80, remaining: 200, overBy: 0 });
    expect(classifyCategoryBudget(1000, 1000)).toMatchObject({ status: "warning", percent: 100, remaining: 0, overBy: 0 });
    expect(classifyCategoryBudget(1000.01, 1000)).toMatchObject({ status: "over", overBy: 0.01, remaining: 0 });
    expect(classifyCategoryBudget(0, 0)).toMatchObject({ status: "ok", overBy: 0 });
    expect(classifyCategoryBudget(50, 0)).toMatchObject({ status: "over", overBy: 50 });
  });

  it("evaluates monthly category spending against limits and sorts alerts first", () => {
    const data = seedData();
    data.settings!.monthlyBudgets = {
      "December 2026": {
        limit: 12000,
        categoryLimits: {
          "Food & Dining": 5000,
          Transport: 2000,
          Shopping: 3000,
        },
      },
    };
    data.library.expenses = [
      { id: "e1", merchant: "Groceries", amount: 4200, category: "Food & Dining", wallet: "main", date: "2026-12-05" },
      { id: "e2", merchant: "Grab", amount: 2350, category: "Transport", wallet: "main", date: "2026-12-08" },
      { id: "e3", merchant: "Shirt", amount: 500, category: "Shopping", wallet: "main", date: "2026-12-10" },
    ];

    const result = evaluateCategoryBudgets(data, "December 2026");
    expect(result.overCount).toBe(1);
    expect(result.warningCount).toBe(1);
    expect(result.items.map(i => i.category)).toEqual(["Transport", "Food & Dining", "Shopping"]);
    expect(result.items[0]).toMatchObject({ status: "over", spent: 2350, limit: 2000, overBy: 350 });
    expect(result.items[1]).toMatchObject({ status: "warning", spent: 4200, limit: 5000, percent: 84, remaining: 800 });
    expect(result.items[2]).toMatchObject({ status: "ok", spent: 500, limit: 3000, remaining: 2500 });
    expect(result.alerts.map(i => i.category)).toEqual(["Transport", "Food & Dining"]);
  });

  it("creates a valid manual MonthlyBudget when setting quick category limits for a month without a budget", () => {
    const data = seedData();
    const res = applyQuickCategoryLimits(
      data,
      "December 2026",
      { "Food & Dining": "6000", Transport: "2500", Shopping: "" },
      undefined
    );

    expect(res.ok).toBe(true);
    expect(res.data.settings?.monthlyBudgets?.["December 2026"]).toEqual({
      limit: 8500,
      rollover: false,
      categoryLimits: {
        "Food & Dining": 6000,
        Transport: 2500,
      },
    });
    // Wallets and records remain untouched
    expect(res.data.wallets).toEqual(data.wallets);
  });

  it("raises overall limit automatically for manual budgets but protects cashPlan budgets from exceeding their limit", () => {
    const manual = seedData();
    manual.settings!.monthlyBudgets = {
      "December 2026": { limit: 4000, rollover: true, categoryLimits: { "Food & Dining": 3000 } },
    };
    const expanded = applyQuickCategoryLimits(
      manual,
      "December 2026",
      { "Food & Dining": "3500", Transport: "2000" },
      manual.settings!.monthlyBudgets["December 2026"]
    );
    expect(expanded.ok).toBe(true);
    expect(expanded.data.settings?.monthlyBudgets?.["December 2026"]).toEqual({
      limit: 5500,
      rollover: true,
      categoryLimits: { "Food & Dining": 3500, Transport: 2000 },
    });

    const cashPlanned = seedData();
    cashPlanned.settings!.monthlyBudgets = {
      "December 2026": {
        limit: 4000,
        rollover: true,
        cashPlan: {
          walletIds: ["main"],
          startDate: "2026-12-01",
          endDate: "2026-12-31",
          dailyEssentials: 100,
          savingsTarget: 0,
          commitmentsReserve: 0,
          cushion: 0,
          baselineSpent: 0,
          baselineCommitments: 0,
          baselineDailyFlexible: {},
        },
      },
    };
    const rejected = applyQuickCategoryLimits(
      cashPlanned,
      "December 2026",
      { "Food & Dining": "3500", Transport: "2000" },
      cashPlanned.settings!.monthlyBudgets["December 2026"]
    );
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.error).toMatch(/exceed your December 2026 cash-plan limit/i);
    }
  });

  it("builds a concise soft warning message only when a category reaches >=80% or exceeds its cap", () => {
    const data = seedData();
    data.settings!.monthlyBudgets = {
      "December 2026": {
        limit: 10000,
        categoryLimits: { "Food & Dining": 1000, Transport: 500 },
      },
    };
    data.library.expenses = [
      { id: "e1", merchant: "Lunch", amount: 500, category: "Food & Dining", wallet: "main", date: "2026-12-05" },
      { id: "e2", merchant: "Grab", amount: 420, category: "Transport", wallet: "main", date: "2026-12-06" },
    ];

    expect(getExpenseBudgetWarningMessage(data, "2026-12-05", "Food & Dining")).toBeNull();
    expect(getExpenseBudgetWarningMessage(data, "2026-12-06", "Transport")).toMatch(/Transport is at 84%/);

    data.library.expenses.push({
      id: "e3",
      merchant: "Dinner",
      amount: 650,
      category: "Food & Dining",
      wallet: "main",
      date: "2026-12-07",
    });
    expect(getExpenseBudgetWarningMessage(data, "2026-12-07", "Food & Dining")).toMatch(/Food & Dining is .*150\.00 over your monthly limit/);
  });
});
