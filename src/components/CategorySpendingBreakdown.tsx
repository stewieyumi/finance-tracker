import React from "react";
import { formatPHP } from "../utils/currency";

export interface CategorySpendingItem {
  category: string;
  amount: number;
  count?: number;
  filterable?: boolean;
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
    .filter(item => item.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));

  if (ranked.length === 0 || total <= 0) {
    return null;
  }

  return (
    <div aria-label={ariaLabel} className="space-y-2.5">
      <div
        aria-hidden="true"
        className="flex h-2 w-full overflow-hidden rounded-full bg-fill"
      >
        {ranked.map((item, index) => {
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

      <ul className="space-y-1.5">
        {ranked.map((item, index) => {
          const pct = (item.amount / total) * 100;
          const pctLabel = pct >= 10 ? `${Math.round(pct)}%` : `${pct.toFixed(1)}%`;
          const colorClass = getCategoryBarColor(item.category, index);
          const canFilter = Boolean(onSelectCategory) && item.filterable !== false;
          const isSelected = activeCategory === item.category;

          const rowContent = (
            <div className="w-full space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 shrink-0 rounded-full ${colorClass}`}
                  />
                  <span className="truncate font-medium text-primary">
                    {item.category}
                  </span>
                  {item.count !== undefined && (
                    <span className="shrink-0 text-[10px] text-faint">
                      ({item.count})
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 items-baseline gap-2 font-mono">
                  <span className="privacy-blur font-semibold text-strong">
                    {formatPHP(item.amount)}
                  </span>
                  <span className="w-10 text-right text-[10px] text-muted">
                    {pctLabel}
                  </span>
                </span>
              </div>
              <div
                aria-hidden="true"
                className="h-1 w-full overflow-hidden rounded-full bg-fill"
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${colorClass}`}
                  style={{ width: `${Math.max(2, Math.min(100, pct))}%` }}
                />
              </div>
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
