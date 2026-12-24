import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { FinanceTransitionCommitter, UnifiedFinanceData } from "../types/finance";
import { CategoryBudgetsModal } from "./CategoryBudgetsModal";
import { CategorySpendingBreakdown } from "./CategorySpendingBreakdown";

function seedData(): UnifiedFinanceData {
  const data = structuredClone(INITIAL_UNIFIED_DATA);
  data.wallets = { main: 15000 };
  data.settings = {
    ...data.settings,
    customWallets: [{ id: "main", label: "Main Bank" }],
    defaultWallet: "main",
  };
  data.library.expenses = [
    { id: "e1", merchant: "Groceries", amount: 4500, category: "Food & Dining", wallet: "main", date: "2026-12-04" },
    { id: "e2", merchant: "Grab", amount: 1800, category: "Transport", wallet: "main", date: "2026-12-06" },
  ];
  return data;
}

describe("CategoryBudgetsModal", () => {
  it("shows live progress warnings while typing and saves limits through commitBudgetTransition without mutating wallets", () => {
    let current = seedData();
    const commit: FinanceTransitionCommitter = transition => {
      const res = transition(current);
      if (res.ok) current = res.data;
      return res;
    };
    const onSaved = vi.fn();
    const onClose = vi.fn();

    render(
      <CategoryBudgetsModal
        isOpen
        onClose={onClose}
        globalData={current}
        month="December 2026"
        commitBudgetTransition={commit}
        onSaved={onSaved}
      />
    );

    const foodInput = screen.getByLabelText("Food & Dining");
    const transportInput = screen.getByLabelText("Transport");

    // 4500 / 5000 = 90% -> Near limit
    fireEvent.change(foodInput, { target: { value: "5000" } });
    expect(screen.getByText(/Near limit/i)).toBeInTheDocument();

    // 1800 / 1500 -> Over by 300
    fireEvent.change(transportInput, { target: { value: "1500" } });
    expect(screen.getByText(/Over by/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Save limits/i }));

    expect(onSaved).toHaveBeenCalledWith("Saved 2 category limits for December 2026.");
    expect(onClose).toHaveBeenCalledOnce();
    expect(current.settings?.monthlyBudgets?.["December 2026"]).toEqual({
      limit: 6500,
      rollover: false,
      categoryLimits: {
        "Food & Dining": 5000,
        Transport: 1500,
      },
    });
    expect(current.wallets).toEqual({ main: 15000 });
  });

  it("blocks saving when category caps exceed an active cashPlan budget limit", () => {
    const data = seedData();
    data.settings!.monthlyBudgets = {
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
    const commit = vi.fn();
    render(
      <CategoryBudgetsModal
        isOpen
        onClose={vi.fn()}
        globalData={data}
        month="December 2026"
        commitBudgetTransition={commit}
        onSaved={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText("Food & Dining"), { target: { value: "4500" } });
    expect(screen.getByRole("button", { name: /Save limits/i })).toBeDisabled();
    expect(commit).not.toHaveBeenCalled();
  });
});

describe("CategorySpendingBreakdown with monthly limits", () => {
  it("renders limit ratios, near-limit badges, and over-budget indicators", () => {
    render(
      <CategorySpendingBreakdown
        items={[
          { category: "Food & Dining", amount: 4400, count: 5, limit: 5000 },
          { category: "Transport", amount: 2200, count: 4, limit: 2000 },
          { category: "Shopping", amount: 500, count: 1 },
        ]}
        total={7100}
      />
    );

    expect(screen.getByText("88%")).toBeInTheDocument();
    expect(screen.getByText(/left in monthly limit/i)).toBeInTheDocument();
    expect(screen.getByText("Over")).toBeInTheDocument();
    expect(screen.getByText(/over monthly limit/i)).toBeInTheDocument();
  });
});
