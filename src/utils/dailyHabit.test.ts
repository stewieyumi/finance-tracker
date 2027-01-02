import { describe, expect, it } from "vitest";
import type { UnifiedFinanceData } from "../types/finance";
import {
  applyDailyNoSpendCheckIn,
  applyUndoNoSpendCheckIn,
  computeDailyHabitSummary,
  computeMasteryProgress,
  selectSmartTip,
} from "./dailyHabit";
import { isValidFinanceBackup } from "./validationHelpers";

function makeBaseData(): UnifiedFinanceData {
  return {
    schemaVersion: 2,
    updatedAt: 1000,
    wallets: { bpi: 0 },
    settings: {
      defaultWallet: "bpi",
      customWallets: [{ id: "bpi", label: "BPI", color: "text-rose-400" }],
      archivedWallets: [],
    },
    library: {
      bills: [],
      receivables: [],
      shoots: [],
      expenses: [],
      manualTransactions: [],
    },
    logs: {},
  };
}

describe("dailyHabit streak, weekly pulse, mastery & smart tips", () => {
  const refDate = new Date(2027, 0, 10, 10, 0, 0); // 2027-01-10

  it("tracks active streaks across expenses + no-spend days, keeps yesterday's streak alive, and supports undo", () => {
    const data = makeBaseData();
    data.library.expenses = [
      { id: "e1", merchant: "Cafe", amount: 150, category: "Food & Dining", wallet: "bpi", date: "2027-01-08" },
      { id: "e2", merchant: "Lunch", amount: 250, category: "Food & Dining", wallet: "bpi", date: "2027-01-09" },
    ];

    // Before today's check-in: 2-day streak is alive and flagged at risk
    const before = computeDailyHabitSummary(data, refDate);
    expect(before.todayKey).toBe("2027-01-10");
    expect(before.checkedInToday).toBe(false);
    expect(before.currentStreak).toBe(2);
    expect(before.streakAtRisk).toBe(true);
    expect(before.bestStreak).toBe(2);
    expect(before.last7Days).toHaveLength(7);

    // Mark today as No-spend day -> streak becomes 3 and no longer at risk
    const checked = applyDailyNoSpendCheckIn(data, "2027-01-10");
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    expect(checked.alreadyCheckedIn).toBe(false);
    expect(isValidFinanceBackup(checked.data)).toBe(true);

    const after = computeDailyHabitSummary(checked.data, refDate);
    expect(after.checkedInToday).toBe(true);
    expect(after.isExplicitNoSpendToday).toBe(true);
    expect(after.currentStreak).toBe(3);
    expect(after.streakAtRisk).toBe(false);
    expect(after.bestStreak).toBe(3);

    // Undo no-spend check-in returns cleanly to 2-day streak at risk
    const undone = applyUndoNoSpendCheckIn(checked.data, "2027-01-10");
    const afterUndo = computeDailyHabitSummary(undone.data, refDate);
    expect(afterUndo.checkedInToday).toBe(false);
    expect(afterUndo.currentStreak).toBe(2);
    expect(afterUndo.streakAtRisk).toBe(true);
  });

  it("preserves best all-time streak after a missed gap and calculates rolling 7-day weekly pulse", () => {
    const data = makeBaseData();
    data.library.expenses = [
      // Prior 7 days (Jan 1 - Jan 3): 4-day historical run Dec 30 - Jan 2, total 1,000 in prior 7d (Dec 28 - Jan 3)
      { id: "p1", merchant: "A", amount: 250, category: "Other", wallet: "bpi", date: "2026-12-30" },
      { id: "p2", merchant: "B", amount: 250, category: "Other", wallet: "bpi", date: "2026-12-31" },
      { id: "p3", merchant: "C", amount: 250, category: "Other", wallet: "bpi", date: "2027-01-01" },
      { id: "p4", merchant: "D", amount: 250, category: "Other", wallet: "bpi", date: "2027-01-02" },
      // Current 7 days (Jan 4 - Jan 10): total 800 on Jan 6 -> missed Jan 9 & Jan 10 so currentStreak = 0
      { id: "c1", merchant: "E", amount: 800, category: "Other", wallet: "bpi", date: "2027-01-06" },
    ];

    const summary = computeDailyHabitSummary(data, refDate);
    expect(summary.currentStreak).toBe(0);
    expect(summary.bestStreak).toBe(4);
    expect(summary.weeklyPulse.thisWeekSpent).toBe(800);
    expect(summary.weeklyPulse.priorWeekSpent).toBe(1000);
    expect(summary.weeklyPulse.deltaPercent).toBe(-20);
    expect(summary.weeklyPulse.activeDaysCount).toBe(1);
  });

  it("advances cleanly through all 4 mastery stages based on real data", () => {
    const fresh = makeBaseData();
    const freshHabit = computeDailyHabitSummary(fresh, refDate);
    const stage1 = computeMasteryProgress(fresh, freshHabit);
    expect(stage1.currentStage?.number).toBe(1);
    expect(stage1.currentStage?.completedCount).toBe(0);
    expect(stage1.allMastered).toBe(false);

    // Complete Stage 1 (Beginner)
    fresh.wallets.bpi = 25000;
    fresh.library.expenses = [
      { id: "e1", merchant: "Food", amount: 200, category: "Food & Dining", wallet: "bpi", date: "2027-01-10" },
    ];
    fresh.library.bills = [
      { id: "b1", name: "Internet", amount: 1500, dueDay: "15", type: "Bill", wallet: "bpi" },
    ];
    fresh.library.receivables = [
      { id: "r1", name: "Salary", amount: 30000, frequency: "Monthly", wallet: "bpi" },
    ];
    const stage2 = computeMasteryProgress(fresh, computeDailyHabitSummary(fresh, refDate));
    expect(stage2.currentStage?.number).toBe(2);
    expect(stage2.completedStagesCount).toBe(1);

    // Complete all remaining stages -> Mastered!
    fresh.settings!.checkInDays = [
      "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10",
    ];
    fresh.settings!.monthlyBudgets = { "January 2027": { limit: 15000 } };
    fresh.settings!.walletSavings = { bpi: 5000 };
    fresh.logs = { "January 2027": { billsPaid: ["b1"] } };
    fresh.library.creditCards = [
      { id: "cc1", label: "BPI Card", kind: "credit_card", creditLimit: 50000, balanceOwed: 0 },
    ];
    fresh.paydaySplitExecutions = [
      { id: "pd1", date: "2027-01-05", timestamp: 1, allocations: { bpi: 5000 }, billContributions: [] },
    ];

    const mastered = computeMasteryProgress(fresh, computeDailyHabitSummary(fresh, refDate), {
      hasShortcutConnected: true,
      hasViewedInsights: true,
      isCloudSignedIn: true,
    });
    expect(mastered.allMastered).toBe(true);
    expect(mastered.currentStage).toBeNull();
    expect(mastered.overallPercent).toBe(100);
    expect(mastered.stages[3].steps.find(s => s.id === "backup_sync")?.action).toBe("sync");

    // Debt-free user with 2+ active wallets and no credit cards can still master Stage 3 & 4
    fresh.library.creditCards = [];
    fresh.wallets.gcash = 2000;
    fresh.settings!.customWallets = [
      { id: "bpi", label: "BPI", color: "text-rose-400" },
      { id: "gcash", label: "GCash", color: "text-blue-400" },
    ];
    const debtFreeMastered = computeMasteryProgress(fresh, computeDailyHabitSummary(fresh, refDate), {
      hasShortcutConnected: true,
      hasViewedInsights: true,
      isCloudSignedIn: true,
    });
    expect(debtFreeMastered.allMastered).toBe(true);
  });

  it("picks at most one relevant smart tip and respects dismissed tips", () => {
    const data = makeBaseData();
    data.wallets.bpi = 20000;
    data.library.creditCards = [
      { id: "cc1", label: "BPI Card", kind: "credit_card", creditLimit: 50000, balanceOwed: 1500 },
    ];

    const firstTip = selectSmartTip(data, [], { totalLiquid: 20000 });
    expect(firstTip?.id).toBe("tip_card_reserve");

    const secondTip = selectSmartTip(data, ["tip_card_reserve"], { totalLiquid: 20000 });
    expect(secondTip?.id).toBe("tip_protect_savings");

    const noTip = selectSmartTip(data, ["tip_card_reserve", "tip_protect_savings"], { totalLiquid: 20000 });
    expect(noTip).toBeNull();
  });

  it("rejects malformed checkInDays in backup validation", () => {
    const data = makeBaseData();
    data.settings!.checkInDays = ["not-a-date"];
    expect(isValidFinanceBackup(data)).toBe(false);
  });
});
