import type { Expense, UnifiedFinanceData } from "../types/finance";
import { expenseCents } from "./expenseChanges";

export type SplitQuickMode = "half" | "third" | "quarter" | "full";

/**
 * Computes how much others owe you back in exact cents.
 * - "half" (50/50, 2 people): others owe 1/2
 * - "third" (3 people): others owe 2/3
 * - "quarter" (4 people): others owe 3/4
 * - "full" (100% client / friend): others owe 100%
 */
export function computeSplitOwedAmount(
  totalAmount: number,
  mode: SplitQuickMode
): number | null {
  const totalCents = expenseCents(totalAmount);
  if (totalCents === null || totalCents <= 0) return null;
  if (mode === "full") return totalCents / 100;
  const people = mode === "half" ? 2 : mode === "third" ? 3 : 4;
  // User keeps floor(total / people) and others owe the remainder so the split sums to exact totalCents
  const myShareCents = Math.floor(totalCents / people);
  const owedCents = totalCents - myShareCents;
  return owedCents > 0 ? owedCents / 100 : null;
}

/**
 * Returns true if the given receivable has any collected amount or non-reversed settlement
 * across any month log (meaning it must never be auto-deleted on expense undo/delete).
 */
export function hasReceivableCollectionActivity(
  data: UnifiedFinanceData,
  receivableId: string
): boolean {
  if (!receivableId) return false;
  for (const log of Object.values(data.logs ?? {})) {
    if (!log || typeof log !== "object") continue;
    const collected = log.recsCollected?.[receivableId];
    if (collected && (collected.collected || (typeof collected.amountReceived === "number" && collected.amountReceived > 0))) {
      return true;
    }
    const settlements = log.receivableSettlements?.[receivableId];
    if (Array.isArray(settlements) && settlements.some(row => row && !row.reversedAt && row.amount > 0)) {
      return true;
    }
  }
  return false;
}

export interface ExpenseReimbursementStatus {
  expected: number;
  yourShare: number;
  collected: number;
  remaining: number;
  isFullyReimbursed: boolean;
  receivableExists: boolean;
}

/**
 * Computes current reimbursement progress for a split/reimbursable expense
 * by reading its linked inflow and recorded month settlements.
 */
export function getExpenseReimbursementStatus(
  data: UnifiedFinanceData,
  expense: Expense
): ExpenseReimbursementStatus | null {
  const expectedCents =
    expense.reimbursableAmount !== undefined ? expenseCents(expense.reimbursableAmount) : null;
  if (expectedCents === null || expectedCents <= 0) return null;

  const totalCents = expenseCents(expense.amount) ?? expectedCents;
  const yourShareCents = Math.max(0, totalCents - expectedCents);
  const recId = expense.linkedReceivableId;
  const receivableExists = Boolean(
    recId && (data.library?.receivables ?? []).some(r => r.id === recId)
  );

  let collectedCents = 0;
  let explicitlyCollected = false;

  if (recId) {
    for (const log of Object.values(data.logs ?? {})) {
      if (!log || typeof log !== "object") continue;
      const settlements = log.receivableSettlements?.[recId];
      if (Array.isArray(settlements) && settlements.length > 0) {
        for (const row of settlements) {
          if (row && !row.reversedAt && Number.isFinite(row.amount) && row.amount > 0) {
            collectedCents += Math.round(row.amount * 100);
          }
        }
      } else {
        const entry = log.recsCollected?.[recId];
        if (entry && typeof entry.amountReceived === "number" && Number.isFinite(entry.amountReceived) && entry.amountReceived > 0) {
          collectedCents += Math.round(entry.amountReceived * 100);
        }
      }
      if (log.recsCollected?.[recId]?.collected) {
        explicitlyCollected = true;
      }
    }
  }

  const remainingCents = explicitlyCollected
    ? 0
    : Math.max(0, expectedCents - collectedCents);

  return {
    expected: expectedCents / 100,
    yourShare: yourShareCents / 100,
    collected: collectedCents / 100,
    remaining: remainingCents / 100,
    isFullyReimbursed: explicitlyCollected || collectedCents >= expectedCents,
    receivableExists,
  };
}
