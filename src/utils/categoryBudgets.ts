import type { MonthlyBudget, UnifiedFinanceData } from "../types/finance";
import {
  applyMonthlyBudget,
  BUDGET_CATEGORIES,
  effectiveBudget,
  isBudgetMonth,
  isMonthlyBudget,
  readBudgetSpending,
} from "./budgeting";
import { formatMoney } from "./currency";
import { expenseCents } from "./expenseChanges";
import { getMonthKey, isValidDateKey, parseDateKey } from "./dateHelpers";

export const CATEGORY_BUDGET_WARN_RATIO = 0.8;

export const CORE_EXPENSE_BUDGET_CATEGORIES = [
  "Food & Dining",
  "Transport",
  "Utilities",
  "Laundry & Home",
  "Shopping",
  "Other",
] as const;

export const EXTRA_BUDGET_CATEGORIES = ["Commitments", "Transfer fees"] as const;

export type CategoryBudgetSeverity = "ok" | "warning" | "over";

export interface CategoryBudgetItem {
  category: string;
  spent: number;
  limit: number;
  remaining: number;
  overBy: number;
  ratio: number;
  percent: number;
  status: CategoryBudgetSeverity;
}

export interface CategoryBudgetsEvaluation {
  month: string;
  budget?: MonthlyBudget;
  carriedFrom?: string;
  items: CategoryBudgetItem[];
  alerts: CategoryBudgetItem[];
  limitsByCategory: Record<string, number>;
  spentByCategory: Record<string, number>;
  overCount: number;
  warningCount: number;
  totalBudgeted: number;
  totalSpentInBudgeted: number;
}

const SEVERITY_RANK: Record<CategoryBudgetSeverity, number> = {
  over: 0,
  warning: 1,
  ok: 2,
};

export function classifyCategoryBudget(
  spent: number,
  limit: number
): Omit<CategoryBudgetItem, "category"> {
  const spentCents = Math.max(0, Math.round((Number.isFinite(spent) ? spent : 0) * 100));
  const limitCents = Math.max(0, Math.round((Number.isFinite(limit) ? limit : 0) * 100));

  if (limitCents === 0) {
    const isOver = spentCents > 0;
    return {
      spent: spentCents / 100,
      limit: 0,
      remaining: 0,
      overBy: spentCents / 100,
      ratio: isOver ? 1 : 0,
      percent: isOver ? 100 : 0,
      status: isOver ? "over" : "ok",
    };
  }

  const ratio = spentCents / limitCents;
  const percent = Math.round(ratio * 100);
  const diffCents = limitCents - spentCents;
  const status: CategoryBudgetSeverity =
    spentCents > limitCents
      ? "over"
      : ratio >= CATEGORY_BUDGET_WARN_RATIO
        ? "warning"
        : "ok";

  return {
    spent: spentCents / 100,
    limit: limitCents / 100,
    remaining: Math.max(0, diffCents) / 100,
    overBy: Math.max(0, -diffCents) / 100,
    ratio,
    percent,
    status,
  };
}

export function evaluateCategoryBudgets(
  data: UnifiedFinanceData,
  month: string
): CategoryBudgetsEvaluation {
  if (!isBudgetMonth(month)) {
    return {
      month,
      items: [],
      alerts: [],
      limitsByCategory: {},
      spentByCategory: {},
      overCount: 0,
      warningCount: 0,
      totalBudgeted: 0,
      totalSpentInBudgeted: 0,
    };
  }

  const effective = effectiveBudget(data, month);
  const budget = effective.budget;
  const spending = readBudgetSpending(
    data,
    month,
    budget?.cashPlan
      ? {
          startDate: budget.cashPlan.startDate,
          endDate: budget.cashPlan.endDate,
          walletIds: budget.cashPlan.walletIds,
        }
      : undefined
  );

  const limitsByCategory: Record<string, number> = {};
  const items: CategoryBudgetItem[] = [];
  let totalBudgetedCents = 0;
  let totalSpentCents = 0;

  for (const category of BUDGET_CATEGORIES) {
    const limit = budget?.categoryLimits?.[category];
    if (typeof limit !== "number" || !Number.isFinite(limit) || limit < 0) continue;
    limitsByCategory[category] = limit;
    const spent = spending.byCategory[category] ?? 0;
    const status = classifyCategoryBudget(spent, limit);
    items.push({ category, ...status });
    totalBudgetedCents += Math.round(status.limit * 100);
    totalSpentCents += Math.round(status.spent * 100);
  }

  items.sort(
    (a, b) =>
      SEVERITY_RANK[a.status] - SEVERITY_RANK[b.status] ||
      b.ratio - a.ratio ||
      a.category.localeCompare(b.category)
  );

  const alerts = items.filter(item => item.status === "over" || item.status === "warning");

  return {
    month,
    budget,
    carriedFrom: effective.carriedFrom,
    items,
    alerts,
    limitsByCategory,
    spentByCategory: spending.byCategory,
    overCount: items.filter(item => item.status === "over").length,
    warningCount: items.filter(item => item.status === "warning").length,
    totalBudgeted: totalBudgetedCents / 100,
    totalSpentInBudgeted: totalSpentCents / 100,
  };
}

/**
 * Updates per-category monthly limits using the existing MonthlyBudget model via applyMonthlyBudget.
 * - Preserves existing cashPlan, rollover, and overall budget limit.
 * - Rejects cleanly if a cash-plan budget's total limit would be exceeded by the category caps.
 * - Creates a clean manual monthly budget (limit = sum of caps) when no monthly budget exists yet.
 */
export function applyQuickCategoryLimits(
  data: UnifiedFinanceData,
  month: string,
  rawLimits: Record<string, string>,
  expected: unknown
) {
  const reject = (error: string) => ({ ok: false as const, data, error });
  if (!isBudgetMonth(month)) {
    return reject("Select a valid month before saving category limits.");
  }

  const parsedLimits: Record<string, number> = {};
  let sumCents = 0;

  for (const [category, rawValue] of Object.entries(rawLimits)) {
    const trimmed = String(rawValue ?? "").trim();
    if (!trimmed) continue;
    if (!BUDGET_CATEGORIES.includes(category as (typeof BUDGET_CATEGORIES)[number])) {
      return reject(`Unsupported budget category: ${category}.`);
    }
    const num = Number(trimmed);
    const cents = expenseCents(num);
    if (cents === null) {
      return reject(`Enter a valid nonnegative amount for ${category} (up to 2 decimal places).`);
    }
    parsedLimits[category] = cents / 100;
    sumCents += cents;
    if (!Number.isSafeInteger(sumCents)) {
      return reject("Total category limits are out of range.");
    }
  }

  const existingRaw = data.settings?.monthlyBudgets?.[month];
  const existing = existingRaw && isMonthlyBudget(existingRaw) ? existingRaw : undefined;
  const hasLimits = Object.keys(parsedLimits).length > 0;

  if (!existing && !hasLimits) {
    return { ok: true as const, data };
  }

  const sumAmount = sumCents / 100;

  if (existing) {
    const existingLimitCents = Math.round(existing.limit * 100);
    if (existing.cashPlan && sumCents > existingLimitCents) {
      return reject(
        `Category limits (${formatMoney(sumAmount)}) exceed your ${month} cash-plan limit (${formatMoney(existing.limit)}). Lower a category limit or edit your overall budget first.`
      );
    }
    const nextLimit = existing.cashPlan
      ? existing.limit
      : Math.max(existingLimitCents, sumCents) / 100;
    const nextBudget: MonthlyBudget = {
      ...existing,
      limit: nextLimit,
      categoryLimits: parsedLimits,
    };
    return applyMonthlyBudget(data, month, nextBudget, expected);
  }

  const nextBudget: MonthlyBudget = {
    limit: sumAmount,
    rollover: false,
    categoryLimits: parsedLimits,
  };
  return applyMonthlyBudget(data, month, nextBudget, expected);
}

/**
 * Returns a gentle, non-blocking warning suffix when an expense's category
 * crosses the 80% threshold or exceeds its monthly cap.
 */
export function getExpenseBudgetWarningMessage(
  data: UnifiedFinanceData,
  dateOrMonth: string,
  category: string
): string | null {
  let monthKey = dateOrMonth;
  if (!isBudgetMonth(monthKey)) {
    const prefix = dateOrMonth.slice(0, 10);
    if (!isValidDateKey(prefix)) return null;
    monthKey = getMonthKey(parseDateKey(prefix));
  }
  const evaluation = evaluateCategoryBudgets(data, monthKey);
  const item = evaluation.items.find(entry => entry.category === category);
  if (!item || item.status === "ok") return null;
  if (item.status === "over") {
    return `${item.category} is ${formatMoney(item.overBy)} over your monthly limit`;
  }
  return `${item.category} is at ${item.percent}% of your monthly limit (${formatMoney(item.remaining)} left)`;
}
