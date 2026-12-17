import { describe, expect, it } from "vitest";
import { readGoalProgress, readSavingsGoalProgress, selectDashboardFeaturedGoal } from "./goalProgress";
import { isValidFinanceBackup } from "./validationHelpers";
import { applySettingsForm, createSettingsForm } from "./settingsForm";
import { applyWalletSavings } from "./walletSavings";
import type { UnifiedFinanceData } from "../types/finance";
const seed = (): UnifiedFinanceData => ({ wallets: { main: 1000, cash: 500 }, settings: { targetFund: 2000, defaultWallet: "main", customWallets: [{ id: "main", label: "Bank" }, { id: "cash", label: "Cash" }], walletSavings: { main: 200, cash: 400 }, savingsWalletIds: ["main", "cash"] }, library: { bills: [], receivables: [], expenses: [], shoots: [] }, logs: {} });
describe("linked goal progress", () => {
  it("preserves the default whole-wallet behavior and switches to the selected wallet's Savings only", () => {
    const data = seed(); const before = structuredClone(data);
    expect(readGoalProgress(data)).toMatchObject({ walletId: "main", amount: 1000, source: "balance", percent: "50.0", needsReview: false });
    data.settings!.milestoneWallet = "cash"; data.settings!.milestoneSource = "savings";
    expect(readGoalProgress(data)).toMatchObject({ walletId: "cash", amount: 400, source: "savings", percent: "20.0", needsReview: false });
    expect(data.wallets).toEqual(before.wallets); expect(data.settings!.walletSavings).toEqual(before.settings!.walletSavings);
  });
  it("updates from real Savings changes without duplicating funds and survives unrelated settings saves", () => {
    const data = seed(); data.settings!.milestoneWallet = "cash"; data.settings!.milestoneSource = "savings";
    const result = applyWalletSavings(data, "cash", 450, { balance: 500, savings: 400 });
    expect(result.ok).toBe(true); if (!result.ok) return;
    expect(result.data.wallets).toBe(data.wallets); expect(readGoalProgress(result.data).amount).toBe(450);
    const settings = applySettingsForm(result.data.settings, { ...createSettingsForm(result.data.settings, result.data.wallets), theme: "light" });
    expect(settings.milestoneSource).toBe("savings");
    expect(readGoalProgress({ ...result.data, settings }).percent).toBe("22.5");
  });
  it("caps stale Savings at remaining wallet cash and flags invalid or missing data", () => {
    const data = seed(); data.settings!.milestoneSource = "savings"; data.wallets.main = 50;
    expect(readGoalProgress(data)).toMatchObject({ amount: 50, needsReview: true });
    data.wallets.main = -5; expect(readGoalProgress(data).amount).toBe(0);
    data.settings!.walletSavings!.main = NaN; expect(readGoalProgress(data)).toMatchObject({ amount: 0, needsReview: true });
    data.settings!.milestoneWallet = "missing"; expect(readGoalProgress(data).needsReview).toBe(true);
  });
  it("round-trips the optional source in backups while rejecting unknown source modes", () => {
    const data = seed(); expect(isValidFinanceBackup(data)).toBe(true);
    data.settings!.milestoneSource = "savings"; const copied = JSON.parse(JSON.stringify(data));
    expect(isValidFinanceBackup(copied)).toBe(true); expect(readGoalProgress(copied).amount).toBe(200);
    copied.settings.milestoneSource = "other"; expect(isValidFinanceBackup(copied)).toBe(false);
  });

  it("tracks Sinking Fund goals by summing active paid commitment settlements across months plus optional prior contributions", () => {
    const data = seed();
    data.library.bills = [
      { id: "b_jp_15", name: "Shared trip Japan (15th)", amount: 2500, dueDay: "15", type: "Bill", wallet: "main" },
      { id: "b_jp_30", name: "Shared trip Japan (30th)", amount: 2500, dueDay: "30", type: "Bill", wallet: "main" },
    ];
    data.logs = {
      "September 2026": {
        billsPaid: ["b_jp_15", "b_jp_30"],
        billSettlements: {
          b_jp_15: [{ id: "s1", paidAt: "2026-09-15T10:00:00Z", amount: 2500, wallet: "main", walletDebit: 2500 }],
          b_jp_30: [{ id: "s2", paidAt: "2026-09-30T10:00:00Z", amount: 2500, wallet: "main", walletDebit: 2500 }],
        },
      },
      "October 2026": {
        billsPaid: ["b_jp_15"],
        billSettlements: {
          b_jp_15: [{ id: "s3", paidAt: "2026-10-15T10:00:00Z", amount: 2500, wallet: "main", walletDebit: 2500 }],
          b_jp_30: [{ id: "s4", paidAt: "2026-10-30T10:00:00Z", reversedAt: "2026-10-30T11:00:00Z", amount: 2500, wallet: "main", walletDebit: 2500 }],
        },
      },
    };
    const beforeWallets = structuredClone(data.wallets);

    const progress = readSavingsGoalProgress(data, {
      id: "g_japan",
      name: "Shared trip Japan",
      targetAmount: 20000,
      walletId: "",
      source: "sinking_fund",
      linkedBillIds: ["b_jp_15", "b_jp_30"],
      startingAmount: 2500,
      months: 6,
    });

    // 3 active settlements (7,500) + 2,500 prior contribution = 10,000 (reversed s4 excluded)
    expect(progress).toMatchObject({
      source: "sinking_fund",
      amount: 10000,
      paidCount: 3,
      percent: "50.0",
      needsReview: false,
      walletLabel: "Shared trip Japan (15th) + 1 more",
    });
    expect(data.wallets).toEqual(beforeWallets);
    data.settings!.additionalGoals = [
      {
        id: "g_japan",
        name: "Shared trip Japan",
        targetAmount: 20000,
        walletId: "",
        source: "sinking_fund",
        linkedBillIds: ["b_jp_15", "b_jp_30"],
        startingAmount: 2500,
        months: 6,
      },
    ];
    expect(isValidFinanceBackup(data)).toBe(true);
  });

  it("supports Manual amount goals without linking any wallet or commitment", () => {
    const data = seed();
    const manualGoal = {
      id: "g_manual",
      name: "Cash Envelope Trip",
      targetAmount: 15000,
      walletId: "",
      source: "manual" as const,
      startingAmount: 6000,
      months: 6,
    };
    expect(readSavingsGoalProgress(data, manualGoal)).toMatchObject({
      source: "manual",
      amount: 6000,
      percent: "40.0",
      needsReview: false,
      walletLabel: "Manual entry",
    });
    data.settings!.additionalGoals = [manualGoal];
    expect(isValidFinanceBackup(data)).toBe(true);
  });

  it("combines Wallet Savings + linked Sinking Fund Commitments + Manual extra amount cleanly", () => {
    const data = seed();
    data.library.bills = [
      { id: "b_jp", name: "Shared trip Japan", amount: 2500, dueDay: "15", type: "Bill", wallet: "main" },
    ];
    data.logs = {
      "September 2026": {
        billsPaid: ["b_jp"],
        billSettlements: {
          b_jp: [{ id: "s1", paidAt: "2026-09-15T10:00:00Z", amount: 2500, wallet: "main", walletDebit: 2500 }],
        },
      },
    };
    const combinedGoal = {
      id: "g_mix",
      name: "Japan Trip All-In",
      targetAmount: 10000,
      walletId: "cash",
      source: "savings" as const, // 400 in cash savings
      linkedBillIds: ["b_jp"], // 2500 paid
      startingAmount: 1100, // 1100 manual extra
      months: 6,
    };
    const progress = readSavingsGoalProgress(data, combinedGoal);
    // 400 + 2500 + 1100 = 4000 (40.0%)
    expect(progress).toMatchObject({
      isMixed: true,
      walletAmount: 400,
      commitmentsAmount: 2500,
      startingAmount: 1100,
      amount: 4000,
      percent: "40.0",
      needsReview: false,
      walletLabel: "Cash Savings + Shared trip Japan + Manual",
    });
    data.settings!.additionalGoals = [combinedGoal];
    expect(isValidFinanceBackup(data)).toBe(true);
  });

  it("selects pinned goal first, else closest-to-complete active goal, else latest goal for Dashboard", () => {
    const data = seed();
    data.settings!.goalName = "Emergency Fund"; // main balance 1000 / 2000 = 50%
    data.settings!.additionalGoals = [
      { id: "g_trip", name: "Japan Trip", targetAmount: 10000, walletId: "", source: "manual", startingAmount: 8500, months: 6 }, // 85%
      { id: "g_car", name: "Car Fund", targetAmount: 100000, walletId: "", source: "manual", startingAmount: 10000, months: 24 }, // 10%
    ];

    // No pin -> automatically highlights Japan Trip (closest to complete at 85%)
    const auto = selectDashboardFeaturedGoal(data);
    expect(auto.reason).toBe("closest");
    expect(auto.goal.id).toBe("g_trip");
    expect(auto.allGoals).toHaveLength(3);

    // Pin Car Fund -> overrides auto selection
    data.settings!.pinnedGoalId = "g_car";
    const pinned = selectDashboardFeaturedGoal(data);
    expect(pinned.reason).toBe("pinned");
    expect(pinned.goal.id).toBe("g_car");
    expect(isValidFinanceBackup(data)).toBe(true);
  });
});
