import type { UnifiedFinanceData } from "../types/finance";
import { getAdjacentMonth } from "./dateHelpers";
import { readBudgetSpending } from "./budgeting";
import { readInflowIncome } from "./inflowIncome";
import { roundMoney } from "./currency";

export interface MonthlyRecap {
  month: string;
  priorMonth: string;
  totalSpent: number;
  priorSpent: number;
  spendingDelta: number | null;
  spendingDeltaPercent: number | null;
  incomeReceived: number;
  netFlow: number;
  billsSettled: number;
  topCategory: { name: string; amount: number } | null;
}

const DISMISSED_RECAP_KEY = "ft_dismissed_recap_v1";

export function readDismissedRecapMonth(): string | null {
  try {
    return localStorage.getItem(DISMISSED_RECAP_KEY);
  } catch {
    return null;
  }
}

export function dismissRecapMonth(month: string): void {
  try {
    localStorage.setItem(DISMISSED_RECAP_KEY, month);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

export function buildMonthlyRecap(
  data: UnifiedFinanceData,
  selectedMonth: string
): MonthlyRecap | null {
  const month = getAdjacentMonth(selectedMonth, -1);
  const priorMonth = getAdjacentMonth(month, -1);

  const spending = readBudgetSpending(data, month);
  const priorSpending = readBudgetSpending(data, priorMonth);
  const income = readInflowIncome(data, month);
  const billsSettled = Array.isArray(data.logs?.[month]?.billsPaid)
    ? new Set(data.logs[month].billsPaid).size
    : 0;

  if (spending.spent <= 0 && income.actual <= 0 && billsSettled === 0) {
    return null;
  }

  const allCategories = Object.entries(spending.byCategory)
    .filter(([, amount]) => amount > 0)
    .sort(([, a], [, b]) => b - a);
  const everydayCategories = allCategories.filter(
    ([name]) => name !== "Commitments" && name !== "Transfer fees"
  );
  const topEntry = everydayCategories[0] ?? allCategories[0] ?? null;

  const hasPriorComparison = priorSpending.spent > 0 && spending.spent > 0;
  const spendingDelta = hasPriorComparison
    ? roundMoney(spending.spent - priorSpending.spent)
    : null;
  const spendingDeltaPercent = hasPriorComparison
    ? Math.round(((spending.spent - priorSpending.spent) / priorSpending.spent) * 100)
    : null;

  return {
    month,
    priorMonth,
    totalSpent: spending.spent,
    priorSpent: priorSpending.spent,
    spendingDelta,
    spendingDeltaPercent,
    incomeReceived: income.actual,
    netFlow: roundMoney(income.actual - spending.spent),
    billsSettled,
    topCategory: topEntry ? { name: topEntry[0], amount: topEntry[1] } : null,
  };
}
