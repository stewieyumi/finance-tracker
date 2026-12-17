import type { GoalProgressSource, SavingsGoal, UnifiedFinanceData } from "../types/finance";
import { DEFAULT_TARGET_FUND } from "../constants/config";
import { expenseCents } from "./expenseChanges";
import { parseWalletBalance, resolveActiveWalletDefault, validateActiveWalletAssignment } from "./financeHelpers";
import { readWalletSavings } from "./walletSavings";

export function normalizeGoalMonths(months?: number): number {
  return typeof months === "number" && Number.isSafeInteger(months) && months >= 1 && months <= 120 ? months : 1;
}

export function goalSourceLabel(source: GoalProgressSource, isMixed = false): string {
  if (isMixed) return "Combined";
  if (source === "sinking_fund") return "Sinking fund";
  if (source === "manual") return "Manual amount";
  if (source === "savings") return "Savings only";
  return "Wallet balance";
}

export function readCommitmentPaidTotals(data: UnifiedFinanceData, billId: string): { paidCents: number; paidCount: number; needsReview: boolean } {
  const bill =
    data.library?.bills?.find(b => b.id === billId) ??
    data.library?.archivedBills?.find(b => b.id === billId);
  let paidCents = 0;
  let paidCount = 0;
  let needsReview = false;

  for (const log of Object.values(data.logs ?? {})) {
    if (!log || typeof log !== "object") continue;
    const rows = log.billSettlements?.[billId];
    if (Array.isArray(rows)) {
      const active = rows.filter(row => row && !row.reversedAt);
      if (active.length > 0) {
        for (const row of active) {
          const cents = expenseCents(row.amount);
          if (cents === null || !Number.isSafeInteger(paidCents + cents)) {
            needsReview = true;
            continue;
          }
          paidCents += cents;
          paidCount++;
        }
        continue;
      }
    }
    if (Array.isArray(log.billsPaid) && log.billsPaid.includes(billId)) {
      const rawAmount = log.billOverrides?.[billId] ?? bill?.amount;
      const cents = expenseCents(rawAmount);
      if (cents === null || !Number.isSafeInteger(paidCents + cents)) {
        needsReview = true;
      } else {
        paidCents += cents;
        paidCount++;
      }
    }
  }

  return { paidCents, paidCount, needsReview };
}

function readComposableGoalProgress(params: {
  data: UnifiedFinanceData;
  walletId: string;
  source: GoalProgressSource;
  rawSource?: unknown;
  billIds: string[];
  startingAmount: number;
  target: number;
}) {
  const { data, walletId, source, rawSource, billIds, startingAmount, target } = params;
  const usesWallet = source === "balance" || source === "savings";
  const uniqueBillIds = [...new Set(billIds.filter(id => typeof id === "string" && id.trim() !== ""))];
  const startingCents = expenseCents(startingAmount);

  let walletCents = 0;
  let walletLabel = "";
  let walletNeedsReview = false;

  if (usesWallet) {
    const parsed = parseWalletBalance(data.wallets[walletId]);
    const funds = readWalletSavings(data, walletId);
    walletLabel =
      data.settings?.customWallets?.find(wallet => wallet.id === walletId)?.label ||
      data.settings?.archivedWallets?.find(wallet => wallet.id === walletId)?.label ||
      data.settings?.walletLabels?.[walletId] ||
      walletId ||
      "No wallet selected";
    const walletAmount =
      source === "savings"
        ? Math.min(funds.savings ?? 0, Math.max(0, funds.balance ?? 0))
        : parsed.isValid
          ? parsed.balance
          : 0;
    walletCents = Math.round(walletAmount * 100);
    walletNeedsReview =
      !walletId ||
      !parsed.isValid ||
      !parsed.isPresent ||
      (source === "savings" && funds.needsReview) ||
      (!!data.settings?.customWallets?.length && !validateActiveWalletAssignment(walletId, data.settings, data.wallets).ok);
  }

  let billCents = 0;
  let paidCount = 0;
  let billNeedsReview = source === "sinking_fund" && uniqueBillIds.length === 0;
  const allBills = [...(data.library?.bills ?? []), ...(data.library?.archivedBills ?? [])];
  const matchedBillNames: string[] = [];

  for (const id of uniqueBillIds) {
    const bill = allBills.find(entry => entry.id === id);
    if (bill?.name) matchedBillNames.push(bill.name);
    const totals = readCommitmentPaidTotals(data, id);
    paidCount += totals.paidCount;
    if (totals.needsReview || !Number.isSafeInteger(billCents + totals.paidCents)) {
      billNeedsReview = true;
    } else {
      billCents += totals.paidCents;
    }
  }

  const billLabel =
    matchedBillNames.length === 0
      ? uniqueBillIds.length > 0
        ? `${uniqueBillIds.length} linked commitment${uniqueBillIds.length === 1 ? "" : "s"}`
        : "No commitment linked"
      : matchedBillNames.length === 1
        ? matchedBillNames[0]
        : `${matchedBillNames[0]} + ${matchedBillNames.length - 1} more`;

  const manualCents = startingCents ?? 0;
  const manualNeedsReview = startingCents === null;
  const sourceInvalid =
    rawSource !== undefined &&
    rawSource !== "balance" &&
    rawSource !== "savings" &&
    rawSource !== "sinking_fund" &&
    rawSource !== "manual";

  const totalCents = walletCents + billCents + manualCents;
  const amount = totalCents / 100;

  const hasWalletPart = usesWallet;
  const hasBillPart = uniqueBillIds.length > 0;
  const hasManualPart = manualCents > 0;
  const isMixed =
    (hasWalletPart && (hasBillPart || hasManualPart)) ||
    (hasBillPart && hasManualPart && !hasWalletPart && source !== "sinking_fund");

  let displayLabel: string;
  if (isMixed) {
    const parts: string[] = [];
    if (hasWalletPart) parts.push(source === "savings" ? `${walletLabel} Savings` : walletLabel);
    if (hasBillPart) parts.push(billLabel);
    if (hasManualPart) parts.push("Manual");
    displayLabel = parts.join(" + ");
  } else if (usesWallet) {
    displayLabel = walletLabel;
  } else if (source === "sinking_fund" || hasBillPart) {
    displayLabel = billLabel;
  } else {
    displayLabel = "Manual entry";
  }

  const needsReview =
    walletNeedsReview ||
    billNeedsReview ||
    manualNeedsReview ||
    sourceInvalid ||
    expenseCents(target) === null ||
    !Number.isSafeInteger(totalCents);

  return {
    walletId: usesWallet ? walletId : "",
    walletLabel: displayLabel,
    source,
    isMixed,
    linkedBillIds: uniqueBillIds,
    paidCount,
    walletAmount: walletCents / 100,
    commitmentsAmount: billCents / 100,
    startingAmount: manualCents / 100,
    amount,
    target,
    needsReview,
    percent: target > 0 && Number.isFinite(target) ? ((amount / target) * 100).toFixed(1) : "0.0",
  };
}

/** A goal observes existing money, recorded sinking-fund payments, manual amounts, or any mix. Linking it never creates a reserve or moves funds. */
export function readGoalProgress(data: UnifiedFinanceData, target = data.settings?.targetFund ?? data.targetFund ?? DEFAULT_TARGET_FUND) {
  const rawSource = data.settings?.milestoneSource;
  const source: GoalProgressSource =
    rawSource === "savings" || rawSource === "sinking_fund" || rawSource === "manual"
      ? rawSource
      : "balance";
  const walletId = data.settings?.milestoneWallet || resolveActiveWalletDefault(data.settings, data.wallets);
  return readComposableGoalProgress({
    data,
    walletId,
    source,
    rawSource,
    billIds: data.settings?.milestoneBillIds ?? [],
    startingAmount: data.settings?.milestoneStartingAmount ?? 0,
    target,
  });
}

/** Read observational progress for any additional savings goal. */
export function readSavingsGoalProgress(data: UnifiedFinanceData, goal: SavingsGoal) {
  const rawSource = goal.source;
  const source: GoalProgressSource =
    rawSource === "savings" || rawSource === "sinking_fund" || rawSource === "manual"
      ? rawSource
      : "balance";
  const walletId = goal.walletId || resolveActiveWalletDefault(data.settings, data.wallets);
  return readComposableGoalProgress({
    data,
    walletId,
    source,
    rawSource,
    billIds: goal.linkedBillIds ?? [],
    startingAmount: goal.startingAmount ?? 0,
    target: goal.targetAmount,
  });
}

export interface UnifiedGoalEntry {
  id: string;
  isPrimary: boolean;
  name: string;
  targetAmount: number;
  months: number;
  subItemsCount: number;
  subItemsDone: number;
  rawGoal: SavingsGoal | null;
  progress: ReturnType<typeof readGoalProgress>;
  pct: number;
}

/** Returns all main goals (primary milestone goal + every additional goal) with computed progress. */
export function readAllGoals(
  data: UnifiedFinanceData,
  primaryTarget = data.settings?.targetFund ?? data.targetFund ?? DEFAULT_TARGET_FUND
): UnifiedGoalEntry[] {
  const entries: UnifiedGoalEntry[] = [];
  const primaryName = data.settings?.goalName?.trim() || "";
  const primaryProgress = readGoalProgress(data, primaryTarget);
  const primarySubItems = data.settings?.goalSubItems ?? [];
  const additional = data.settings?.additionalGoals ?? [];

  if (primaryName !== "" || primaryTarget > 0 || additional.length === 0) {
    const pct = primaryTarget > 0 ? Math.max(0, (primaryProgress.amount / primaryTarget) * 100) : 0;
    entries.push({
      id: "primary",
      isPrimary: true,
      name: primaryName,
      targetAmount: primaryTarget,
      months: normalizeGoalMonths(data.settings?.goalMonths),
      subItemsCount: primarySubItems.length,
      subItemsDone: primarySubItems.filter(item => item.completed).length,
      rawGoal: null,
      progress: primaryProgress,
      pct,
    });
  }

  for (const extra of additional) {
    const progress = readSavingsGoalProgress(data, extra);
    const subItems = extra.subItems ?? [];
    const pct = extra.targetAmount > 0 ? Math.max(0, (progress.amount / extra.targetAmount) * 100) : 0;
    entries.push({
      id: extra.id,
      isPrimary: false,
      name: extra.name,
      targetAmount: extra.targetAmount,
      months: normalizeGoalMonths(extra.months),
      subItemsCount: subItems.length,
      subItemsDone: subItems.filter(item => item.completed).length,
      rawGoal: extra,
      progress,
      pct,
    });
  }

  return entries;
}

export type FeaturedGoalReason = "pinned" | "closest" | "latest" | "primary";

/**
 * Picks the single main goal to highlight on the Dashboard:
 * 1. Pinned goal (if pinnedGoalId matches an active goal)
 * 2. Closest to complete (highest % strictly below 100%, tie-breaking to newest)
 * 3. Latest goal (if all goals are already 100%+ reached)
 */
export function selectDashboardFeaturedGoal(
  data: UnifiedFinanceData,
  primaryTarget = data.settings?.targetFund ?? data.targetFund ?? DEFAULT_TARGET_FUND
): { goal: UnifiedGoalEntry; allGoals: UnifiedGoalEntry[]; reason: FeaturedGoalReason } {
  const allGoals = readAllGoals(data, primaryTarget);
  const pinnedId = data.settings?.pinnedGoalId?.trim();
  if (pinnedId) {
    const pinned = allGoals.find(entry => entry.id === pinnedId);
    if (pinned) return { goal: pinned, allGoals, reason: "pinned" };
  }

  if (allGoals.length <= 1) {
    return { goal: allGoals[0], allGoals, reason: "primary" };
  }

  const inProgress = allGoals.filter(entry => entry.targetAmount > 0 && entry.pct < 100);
  if (inProgress.length > 0) {
    let best = inProgress[0];
    for (let i = 1; i < inProgress.length; i++) {
      // >= so ties favor the most recently added goal
      if (inProgress[i].pct >= best.pct) best = inProgress[i];
    }
    return { goal: best, allGoals, reason: "closest" };
  }

  return { goal: allGoals[allGoals.length - 1], allGoals, reason: "latest" };
}
