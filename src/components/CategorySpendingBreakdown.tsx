import React from "react";
import { formatMoney } from "../utils/currency";
import { classifyCategoryBudget } from "../utils/categoryBudgets";

export interface CategorySpendingItem {
  category: string;
  amount: number;
  count?: number;
  filterable?: boolean;
  /** Optional monthly spending cap for this category (when viewing a single month). */
  limit?: number;
}

const CATEGORY_COLORS: Record<string, string> = {
  "Food & Dining": "bg-amber-500",
  Transport: "bg-sky-500",
  Utilities: "bg-violet-500",
  "Laundry & Home": "bg-teal-500",
  Shopping: "bg-pink-500",
  Commitments: "bg-rose-500",
  "Transfer fees": "bg-slate-400",
  Other: "bg-indigo-400",
};

const FALLBACK_COLORS = [
  "bg-blue-500",
  "bg-emerald-500",
  "bg-orange-500",
  "bg-cyan-500",
  "bg-fuchsia-500",
];

export function getCategoryBarColor(category: string, index: number): string {
  return CATEGORY_COLORS[category] ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length];
}

interface CategorySpendingBreakdownProps {
  items: CategorySpendingItem[];
  total: number;
  activeCategory?: string | null;
  onSelectCategory?: (category: string | null) => void;
  ariaLabel?: string;
}

export const CategorySpendingBreakdown: React.FC<CategorySpendingBreakdownProps> = ({
  items,
  total,
  activeCategory = null,
  onSelectCategory,
  ariaLabel = "Spending by category",
}) => {
  const ranked = items
    .filter(item => item.amount > 0 || (typeof item.limit === "number" && item.limit > 0))
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));

  if (ranked.length === 0 || (total <= 0 && !ranked.some(i => typeof i.limit === "number" && i.limit > 0))) {
    return null;
  }

  return (
    <div aria-label={ariaLabel} className="space-y-2.5">
      {total > 0 && (
        <div
          aria-hidden="true"
          className="flex h-2 w-full overflow-hidden rounded-full bg-fill"
        >
          {ranked.filter(item => item.amount > 0).map((item, index) => {
            const pct = Math.max(0, Math.min(100, (item.amount / total) * 100));
            const isMuted = activeCategory !== null && activeCategory !== item.category;
            return (
              <span
                key={item.category}
                className={`${getCategoryBarColor(item.category, index)} transition-opacity duration-200 ${
                  isMuted ? "opacity-30" : "opacity-100"
                }`}
                style={{ width: `${pct}%` }}
              />
            );
          })}
        </div>
      )}

      <ul className="space-y-1.5">
        {ranked.map((item, index) => {
          const pct = total > 0 ? (item.amount / total) * 100 : 0;
          const pctLabel = pct >= 10 ? `${Math.round(pct)}%` : `${pct.toFixed(1)}%`;
          const hasBudget = typeof item.limit === "number" && Number.isFinite(item.limit) && item.limit >= 0;
          const budgetStatus = hasBudget ? classifyCategoryBudget(item.amount, item.limit!) : null;
          const colorClass = getCategoryBarColor(item.category, index);
          const barColorClass = budgetStatus
            ? budgetStatus.status === "over"
              ? "bg-rose-500"
              : budgetStatus.status === "warning"
                ? "bg-amber-500"
                : colorClass
            : colorClass;
          const barWidth = budgetStatus
            ? Math.min(100, Math.max(item.amount > 0 ? 3 : 0, budgetStatus.percent))
            : Math.max(2, Math.min(100, pct));
          const canFilter = Boolean(onSelectCategory) && item.filterable !== false && item.amount > 0;
          const isSelected = activeCategory === item.category;

          const rowContent = (
            <div className="w-full space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 shrink-0 rounded-full ${colorClass}`}
                  />
                  <span className="truncate font-medium text-primary">
                    {item.category}
                  </span>
                  {item.count !== undefined && item.count > 0 && (
                    <span className="shrink-0 text-[10px] text-faint">
                      ({item.count})
                    </span>
                  )}
                  {budgetStatus?.status === "over" && (
                    <span className="shrink-0 rounded-full chip-rose px-1.5 py-0.5 text-[10px] font-semibold">
                      Over
                    </span>
                  )}
                  {budgetStatus?.status === "warning" && (
                    <span className="shrink-0 rounded-full chip-amber px-1.5 py-0.5 text-[10px] font-semibold">
                      {budgetStatus.percent}%
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 items-baseline gap-1.5 font-mono">
                  <span
                    className={`privacy-blur font-semibold ${
                      budgetStatus?.status === "over"
                        ? "text-negative"
                        : budgetStatus?.status === "warning"
                          ? "text-warning"
                          : "text-strong"
                    }`}
                  >
                    {formatMoney(item.amount)}
                  </span>
                  {budgetStatus ? (
                    <span className="privacy-blur text-[10px] text-muted">
                      / {formatMoney(budgetStatus.limit)}
                    </span>
                  ) : (
                    <span className="w-10 text-right text-[10px] text-muted">
                      {pctLabel}
                    </span>
                  )}
                </span>
              </div>
              <div
                aria-hidden="true"
                className="h-1 w-full overflow-hidden rounded-full bg-fill"
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${barColorClass}`}
                  style={{ width: `${barWidth}%` }}
                />
              </div>
              {budgetStatus && (budgetStatus.status === "over" || budgetStatus.status === "warning") && (
                <p
                  className={`privacy-blur text-[10px] ${
                    budgetStatus.status === "over" ? "text-negative" : "text-warning"
                  }`}
                >
                  {budgetStatus.status === "over"
                    ? `${formatMoney(budgetStatus.overBy)} over monthly limit`
                    : `${formatMoney(budgetStatus.remaining)} left in monthly limit`}
                </p>
              )}
            </div>
          );

          return (
            <li key={item.category}>
              {canFilter ? (
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() =>
                    onSelectCategory?.(isSelected ? null : item.category)
                  }
                  className={`block w-full rounded-xl px-2 py-1.5 text-left transition ${
                    isSelected
                      ? "bg-blue-500/15 ring-1 ring-blue-500/40"
                      : "hover:bg-fill"
                  }`}
                >
                  {rowContent}
                </button>
              ) : (
                <div className="rounded-xl px-2 py-1">{rowContent}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};
