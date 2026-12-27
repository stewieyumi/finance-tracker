import React, { useId, useMemo, useRef, useState } from "react";
import { Check, SlidersHorizontal, X } from "lucide-react";
import type { FinanceTransitionCommitter, UnifiedFinanceData } from "../types/finance";
import {
  applyQuickCategoryLimits,
  classifyCategoryBudget,
  CORE_EXPENSE_BUDGET_CATEGORIES,
  evaluateCategoryBudgets,
  EXTRA_BUDGET_CATEGORIES,
} from "../utils/categoryBudgets";
import { formatMoney, getCurrencySymbol } from "../utils/currency";
import { Modal } from "./ui/Modal";
import { entryDialogStyles } from "./ui/dialogStyles";

interface CategoryBudgetsModalProps {
  isOpen: boolean;
  onClose: () => void;
  globalData: UnifiedFinanceData;
  month: string;
  commitBudgetTransition?: FinanceTransitionCommitter;
  onSaved: (message: string) => void;
}

export const CategoryBudgetsModal: React.FC<CategoryBudgetsModalProps> = ({
  isOpen,
  onClose,
  globalData,
  month,
  commitBudgetTransition,
  onSaved,
}) => {
  const id = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const evaluation = useMemo(
    () => evaluateCategoryBudgets(globalData, month),
    [globalData, month]
  );
  const initialSavedBudget = globalData.settings?.monthlyBudgets?.[month];
  const expectedRef = useRef(initialSavedBudget);

  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(evaluation.limitsByCategory).map(([category, amount]) => [
        category,
        String(amount),
      ])
    )
  );
  const [error, setError] = useState("");

  const currencySymbol = getCurrencySymbol();

  const totalDraftCents = useMemo(() => {
    let sum = 0;
    for (const raw of Object.values(drafts)) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const num = Number(trimmed);
      if (Number.isFinite(num) && num >= 0) {
        sum += Math.round(num * 100);
      }
    }
    return sum;
  }, [drafts]);

  const hasCashPlanLimit = Boolean(evaluation.budget?.cashPlan);
  const overallLimit = evaluation.budget?.limit ?? 0;
  const exceedsCashPlan =
    hasCashPlanLimit && totalDraftCents > Math.round(overallLimit * 100);

  const hasExtraLimit = EXTRA_BUDGET_CATEGORIES.some(
    cat => (drafts[cat] ?? "").trim() !== ""
  );

  if (!isOpen) return null;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!commitBudgetTransition) {
      setError("Category limits cannot be saved until your account is ready.");
      return;
    }
    const result = commitBudgetTransition(prev =>
      applyQuickCategoryLimits(prev, month, drafts, expectedRef.current)
    );
    if (!result.ok) {
      setError(result.error || "Could not save category limits.");
      return;
    }
    const activeCount = Object.values(drafts).filter(v => v.trim() !== "").length;
    onSaved(
      activeCount > 0
        ? `Saved ${activeCount} category ${activeCount === 1 ? "limit" : "limits"} for ${month}.`
        : `Cleared category limits for ${month}.`
    );
    onClose();
  };

  const renderCategoryRow = (category: string, index: number) => {
    const rawValue = drafts[category] ?? "";
    const spent = evaluation.spentByCategory[category] ?? 0;
    const parsed = rawValue.trim() !== "" ? Number(rawValue) : NaN;
    const hasLimit = Number.isFinite(parsed) && parsed >= 0;
    const preview = hasLimit ? classifyCategoryBudget(spent, parsed) : null;

    const barColor =
      preview?.status === "over"
        ? "bg-rose-500"
        : preview?.status === "warning"
          ? "bg-amber-500"
          : "bg-emerald-500";

    return (
      <div
        key={category}
        className="rounded-2xl border border-subtle bg-surface-low p-3 space-y-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor={`${id}-cat-${index}`}
            className="text-xs font-semibold text-primary"
          >
            {category}
          </label>
          <span className="privacy-blur font-mono text-[11px] text-muted">
            {formatMoney(spent)} spent
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs text-faint"
            >
              {currencySymbol}
            </span>
            <input
              id={`${id}-cat-${index}`}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="No limit"
              value={rawValue}
              onChange={event => {
                setDrafts(current => ({ ...current, [category]: event.target.value }));
                setError("");
              }}
              className="min-h-10 w-full rounded-xl border border-strong bg-surface-input pl-7 pr-3 font-mono text-sm text-strong outline-none focus:border-blue-500"
            />
          </div>
          {rawValue.trim() !== "" && (
            <button
              type="button"
              aria-label={`Clear ${category} limit`}
              onClick={() => {
                setDrafts(current => ({ ...current, [category]: "" }));
                setError("");
              }}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-fill text-muted transition hover:bg-fill-strong hover:text-primary"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>

        {preview && (
          <div className="space-y-1">
            <div
              aria-hidden="true"
              className="h-1.5 w-full overflow-hidden rounded-full bg-fill"
            >
              <div
                className={`h-full rounded-full transition-all duration-200 ${barColor}`}
                style={{ width: `${Math.min(100, Math.max(preview.spent > 0 ? 4 : 0, preview.percent))}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span
                className={`font-semibold ${
                  preview.status === "over"
                    ? "text-negative"
                    : preview.status === "warning"
                      ? "text-warning"
                      : "text-positive"
                }`}
              >
                {preview.status === "over"
                  ? `Over by ${formatMoney(preview.overBy)}`
                  : preview.status === "warning"
                    ? `Near limit · ${formatMoney(preview.remaining)} left`
                    : `${formatMoney(preview.remaining)} left`}
              </span>
              <span className="font-mono text-muted">{preview.percent}%</span>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      manageFocus
      initialFocusRef={headingRef}
      ariaLabel={`Category limits for ${month}`}
    >
      <form
        onSubmit={handleSubmit}
        className={`${entryDialogStyles.card} max-w-lg !overflow-hidden flex min-h-0 flex-col gap-4`}
      >
        <header className="flex shrink-0 items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className={entryDialogStyles.icon}>
              <SlidersHorizontal size={17} aria-hidden="true" />
            </span>
            <div>
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="text-base font-bold text-strong outline-none"
              >
                Category Budgets · {month}
              </h2>
              <p className="text-xs text-muted">
                Optional monthly caps with soft 80% &amp; over-budget warnings.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close category budgets"
            className={entryDialogStyles.close}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-0.5">
          {hasCashPlanLimit ? (
            <div
              className={`rounded-xl border px-3 py-2 text-xs ${
                exceedsCashPlan
                  ? "border-rose-500/30 bg-rose-500/10 text-negative"
                  : "border-subtle bg-fill text-muted"
              }`}
            >
              Allocated{" "}
              <strong className="privacy-blur font-mono text-primary">
                {formatMoney(totalDraftCents / 100)}
              </strong>{" "}
              of your{" "}
              <strong className="privacy-blur font-mono text-primary">
                {formatMoney(overallLimit)}
              </strong>{" "}
              {month} budget limit.
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-muted">
              Leave any category blank to track it without a cap. Saving limits moves no money and never blocks logging an expense.
            </p>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {CORE_EXPENSE_BUDGET_CATEGORIES.map((category, index) =>
              renderCategoryRow(category, index)
            )}
          </div>

          <details open={hasExtraLimit} className="rounded-2xl border border-subtle bg-surface px-3 py-2">
            <summary className="min-h-9 cursor-pointer content-center text-xs font-semibold text-primary">
              More categories (Commitments &amp; Transfer fees)
            </summary>
            <div className="mt-2 grid grid-cols-1 gap-2.5 pb-1 sm:grid-cols-2">
              {EXTRA_BUDGET_CATEGORIES.map((category, idx) =>
                renderCategoryRow(category, CORE_EXPENSE_BUDGET_CATEGORIES.length + idx)
              )}
            </div>
          </details>

          {error && (
            <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-negative">
              {error}
            </p>
          )}
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-subtle pt-3">
          <div className="text-xs text-muted">
            Total caps:{" "}
            <span className="privacy-blur font-mono font-semibold text-strong">
              {formatMoney(totalDraftCents / 100)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-xl bg-fill px-4 text-xs font-semibold text-primary transition hover:bg-fill-strong"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!commitBudgetTransition || exceedsCashPlan}
              className={`${entryDialogStyles.primary} px-4 text-xs`}
            >
              <Check size={15} aria-hidden="true" />
              Save limits
            </button>
          </div>
        </footer>
      </form>
    </Modal>
  );
};
