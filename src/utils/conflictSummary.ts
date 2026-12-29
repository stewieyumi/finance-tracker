import type { UnifiedFinanceData } from "../types/finance";
import { roundMoney } from "./currency";
import { reconcileWalletBalances } from "./financeHelpers";
import { compareTransactionsNewestFirst } from "./transactionDates";

export interface SnapshotMetrics {
  totalCash: number;
  isComplete: boolean;
  walletCount: number;
  expenseCount: number;
  billCount: number;
  inflowCount: number;
  gigCount: number;
  latestExpense: { merchant: string; amount: number; date: string } | null;
}

export interface WalletBalanceDiff {
  id: string;
  label: string;
  localBalance: number | null;
  cloudBalance: number | null;
}

export interface ConflictComparison {
  local: SnapshotMetrics;
  cloud: SnapshotMetrics;
  walletDiffs: WalletBalanceDiff[];
  cashDelta: number;
  expenseDelta: number;
}

function summarizeSnapshot(snapshot: UnifiedFinanceData): SnapshotMetrics {
  const reconciled = reconcileWalletBalances(snapshot);
  const expenses = [...(snapshot.library?.expenses ?? [])].sort(compareTransactionsNewestFirst);
  const latest = expenses[0] ?? null;

  return {
    totalCash: reconciled.totalLiquid,
    isComplete: reconciled.isComplete,
    walletCount: reconciled.activeWallets.length,
    expenseCount: expenses.length,
    billCount: snapshot.library?.bills?.length ?? 0,
    inflowCount: snapshot.library?.receivables?.length ?? 0,
    gigCount: snapshot.library?.shoots?.length ?? 0,
    latestExpense: latest
      ? { merchant: latest.merchant, amount: latest.amount, date: latest.date }
      : null,
  };
}

function resolveWalletLabel(
  id: string,
  local: UnifiedFinanceData,
  cloud: UnifiedFinanceData
): string {
  return (
    local.settings?.customWallets?.find(w => w.id === id)?.label ??
    cloud.settings?.customWallets?.find(w => w.id === id)?.label ??
    local.settings?.walletLabels?.[id] ??
    cloud.settings?.walletLabels?.[id] ??
    id
  );
}

export function compareConflictSnapshots(
  localSnapshot: UnifiedFinanceData,
  cloudSnapshot: UnifiedFinanceData
): ConflictComparison {
  const local = summarizeSnapshot(localSnapshot);
  const cloud = summarizeSnapshot(cloudSnapshot);

  const localReconciled = reconcileWalletBalances(localSnapshot);
  const cloudReconciled = reconcileWalletBalances(cloudSnapshot);

  const localMap = new Map(localReconciled.activeWallets.map(w => [w.id, w.balance]));
  const cloudMap = new Map(cloudReconciled.activeWallets.map(w => [w.id, w.balance]));
  const allWalletIds = [...new Set([...localMap.keys(), ...cloudMap.keys()])];

  const walletDiffs: WalletBalanceDiff[] = [];
  for (const id of allWalletIds) {
    const localBalance = localMap.has(id) ? (localMap.get(id) ?? null) : null;
    const cloudBalance = cloudMap.has(id) ? (cloudMap.get(id) ?? null) : null;
    if (localBalance === null || cloudBalance === null || roundMoney(localBalance - cloudBalance) !== 0) {
      walletDiffs.push({
        id,
        label: resolveWalletLabel(id, localSnapshot, cloudSnapshot),
        localBalance,
        cloudBalance,
      });
    }
  }

  return {
    local,
    cloud,
    walletDiffs,
    cashDelta: roundMoney(local.totalCash - cloud.totalCash),
    expenseDelta: local.expenseCount - cloud.expenseCount,
  };
}
