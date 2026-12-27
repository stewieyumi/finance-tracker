import React, { useId, useMemo, useRef, useState } from "react";
import { CalendarRange, Check, Lock, RotateCcw, X } from "lucide-react";
import { ALL_MONTH_YEAR_OPTIONS } from "../constants/config";
import { getMonthRange, isValidMonthRange, parseMonthKey } from "../utils/dateHelpers";
import { expenseCents } from "../utils/expenseChanges";
import { formatMoney, getCurrencySymbol, roundMoney } from "../utils/currency";
import { Modal } from "./ui/Modal";
import { entryDialogStyles } from "./ui/dialogStyles";

export interface LoanScheduleModalProps {
  isOpen: boolean;
  loanName: string;
  startMonth: string;
  endMonth: string;
  dueDay?: string;
  baseAmount: number;
  initialOverrides?: Record<string, number>;
  paidMonths?: Set<string>;
  paidAmounts?: Record<string, number>;
  allowEndMonthEdit?: boolean;
  submitLabel?: string;
  onSave: (
    overrides: Record<string, number>,
    suggestedBaseAmount?: number,
    updatedEndMonth?: string
  ) => void;
  onClose: () => void;
}

export const LoanScheduleModal: React.FC<LoanScheduleModalProps> = ({
  isOpen,
  loanName,
  startMonth,
  endMonth,
  dueDay,
  baseAmount,
  initialOverrides,
  paidMonths,
  paidAmounts,
  allowEndMonthEdit = false,
  submitLabel = "Apply schedule",
  onSave,
  onClose,
}) => {
  const id = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [activeEndMonth, setActiveEndMonth] = useState(endMonth);
  const validRange = isValidMonthRange(startMonth, activeEndMonth);
  const months = useMemo(
    () => (validRange ? getMonthRange(startMonth, activeEndMonth) : []),
    [validRange, startMonth, activeEndMonth]
  );

  const dueDayNum = dueDay ? parseInt(dueDay, 10) : NaN;
  const formatDueDateHint = (monthKey: string): string | null => {
    if (!Number.isFinite(dueDayNum) || dueDayNum < 1) return null;
    const parsed = parseMonthKey(monthKey);
    const lastDay = new Date(parsed.getFullYear(), parsed.getMonth() + 1, 0).getDate();
    const clampedDay = Math.min(dueDayNum, lastDay);
    const shortMonth = monthKey.replace(/^([A-Za-z]{3})[A-Za-z]*/, "$1");
    const [mPart, yPart] = shortMonth.split(" ");
    return `Due ${mPart} ${clampedDay}, ${yPart}`;
  };

  const [drafts, setDrafts] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const m of months) {
      if (initialOverrides && initialOverrides[m] !== undefined) {
        init[m] = String(initialOverrides[m]);
      } else if (baseAmount > 0) {
        init[m] = String(baseAmount);
      } else {
        init[m] = "";
      }
    }
    return init;
  });
  const [error, setError] = useState("");

  const currencySymbol = getCurrencySymbol();
  const safeBase = Number.isFinite(baseAmount) && baseAmount > 0 ? baseAmount : 0;

  const summary = useMemo(() => {
    let totalCents = 0;
    let customCount = 0;
    let missingCount = 0;
    for (const m of months) {
      const isPaid = paidMonths?.has(m) ?? false;
      if (isPaid) {
        const paidAmt = paidAmounts?.[m] ?? initialOverrides?.[m] ?? safeBase;
        totalCents += Math.round((Number.isFinite(paidAmt) ? paidAmt : 0) * 100);
        continue;
      }
      const raw = (drafts[m] ?? "").trim();
      if (!raw) {
        if (safeBase > 0) {
          totalCents += Math.round(safeBase * 100);
        } else {
          missingCount += 1;
        }
        continue;
      }
      const parsed = Number(raw);
      const cents = expenseCents(parsed);
      if (cents !== null && cents > 0) {
        totalCents += cents;
        if (cents !== Math.round(safeBase * 100)) customCount += 1;
      } else {
        missingCount += 1;
      }
    }
    return {
      total: totalCents / 100,
      customCount,
      missingCount,
    };
  }, [months, drafts, paidMonths, paidAmounts, initialOverrides, safeBase]);

  if (!isOpen) return null;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!validRange || months.length === 0) {
      setError("Choose a valid Start Month on or before the End Month first.");
      return;
    }

    const resolvedPerMonth: Record<string, number> = {};
    let firstValidAmount: number | undefined;

    for (const m of months) {
      if (paidMonths?.has(m)) continue;
      const raw = (drafts[m] ?? "").trim();
      if (!raw) {
        if (safeBase > 0) {
          resolvedPerMonth[m] = roundMoney(safeBase);
          if (firstValidAmount === undefined) firstValidAmount = roundMoney(safeBase);
          continue;
        }
        setError(`Enter an amount for ${m}, or set a base amount first.`);
        return;
      }
      const parsed = Number(raw);
      const cents = expenseCents(parsed);
      if (cents === null || cents <= 0) {
        setError(`Enter a valid amount greater than 0 for ${m} (up to 2 decimal places).`);
        return;
      }
      const rounded = cents / 100;
      resolvedPerMonth[m] = rounded;
      if (firstValidAmount === undefined) firstValidAmount = rounded;
    }

    const effectiveBase = safeBase > 0 ? safeBase : firstValidAmount ?? 0;
    const overrides: Record<string, number> = {};
    for (const [m, amt] of Object.entries(resolvedPerMonth)) {
      if (Math.round(amt * 100) !== Math.round(effectiveBase * 100)) {
        overrides[m] = amt;
      }
    }

    onSave(
      overrides,
      safeBase <= 0 ? firstValidAmount : undefined,
      activeEndMonth !== endMonth ? activeEndMonth : undefined
    );
    onClose();
  };

  const resetAllToBase = () => {
    setError("");
    setDrafts(() => {
      const next: Record<string, string> = {};
      for (const m of months) {
        next[m] = safeBase > 0 ? String(safeBase) : "";
      }
      return next;
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      variant="floating"
      manageFocus
      initialFocusRef={headingRef}
      ariaLabel="Monthly Loan Schedule"
    >
      <form
        onSubmit={handleSubmit}
        className={`${entryDialogStyles.card} max-w-lg !overflow-hidden flex min-h-0 flex-col gap-3.5`}
      >
        <header className="flex shrink-0 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className={entryDialogStyles.icon}>
              <CalendarRange size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="truncate text-sm font-bold text-strong outline-none sm:text-base"
              >
                Monthly Schedule{loanName.trim() ? ` · ${loanName.trim()}` : ""}
              </h2>
              <p className="text-[11px] text-muted">
                {validRange
                  ? `${startMonth} → ${activeEndMonth} (${months.length} ${months.length === 1 ? "month" : "months"})`
                  : "Set Start Month on or before End Month"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close monthly loan schedule"
            className={entryDialogStyles.close}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="shrink-0 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-muted leading-relaxed">
              Match each month’s due date to your statement (e.g. Shopee SPayLater or TikTok PayLater). Reflects across Bills, Debt, Runway, and Financial Summary.
            </p>
            {safeBase > 0 && months.length > 0 && (
              <button
                type="button"
                onClick={resetAllToBase}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-fill px-2.5 text-[11px] font-semibold text-primary transition hover:bg-fill-strong"
              >
                <RotateCcw size={11} aria-hidden="true" />
                Reset all to {formatMoney(safeBase)}
              </button>
            )}
          </div>
          {allowEndMonthEdit && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-subtle bg-surface-low px-3 py-2">
              <label htmlFor={`${id}-end-month`} className="text-[11px] font-semibold text-primary">
                Done / End Month
              </label>
              <select
                id={`${id}-end-month`}
                value={activeEndMonth}
                onChange={e => {
                  setActiveEndMonth(e.target.value);
                  setError("");
                }}
                className="min-h-9 rounded-lg border border-strong bg-surface-input px-2.5 text-xs font-semibold text-strong outline-none focus:border-blue-500"
              >
                {ALL_MONTH_YEAR_OPTIONS.map(m => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-0.5">
          {!validRange ? (
            <p role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-warning">
              Start Month must be on or before End Month before setting monthly amounts.
            </p>
          ) : (
            months.map((month, idx) => {
              const isPaid = paidMonths?.has(month) ?? false;
              const paidAmt = paidAmounts?.[month] ?? initialOverrides?.[month] ?? safeBase;
              const rawVal = drafts[month] ?? "";
              const parsed = Number(rawVal);
              const isCustom =
                !isPaid &&
                rawVal.trim() !== "" &&
                Number.isFinite(parsed) &&
                safeBase > 0 &&
                Math.round(parsed * 100) !== Math.round(safeBase * 100);

              const dueHint = formatDueDateHint(month);

              return (
                <div
                  key={month}
                  className="flex items-center justify-between gap-3 rounded-xl border border-subtle bg-surface-low px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-fill font-mono text-[11px] font-semibold text-muted">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <label
                        htmlFor={`${id}-month-${idx}`}
                        className="block truncate text-xs font-semibold text-primary"
                      >
                        {month}
                      </label>
                      {isPaid ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-positive">
                          <Lock size={9} aria-hidden="true" /> Paid · locked{dueHint ? ` · ${dueHint}` : ""}
                        </span>
                      ) : isCustom ? (
                        <span className="text-[10px] font-medium text-blue-400">
                          {dueHint ? `${dueHint} · Custom` : "Custom statement"}
                        </span>
                      ) : (
                        <span className="text-[10px] text-faint">
                          {dueHint ? `${dueHint} · Base` : "Base amount"}
                        </span>
                      )}
                    </div>
                  </div>

                  {isPaid ? (
                    <span className="privacy-blur shrink-0 rounded-lg chip-emerald px-2.5 py-1.5 font-mono text-xs font-semibold">
                      {formatMoney(paidAmt)}
                    </span>
                  ) : (
                    <div className="relative w-36 shrink-0 sm:w-40">
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs text-faint"
                      >
                        {currencySymbol}
                      </span>
                      <input
                        id={`${id}-month-${idx}`}
                        type="number"
                        inputMode="decimal"
                        min="0.01"
                        step="0.01"
                        aria-label={`${month} statement amount`}
                        placeholder={safeBase > 0 ? String(safeBase) : "0.00"}
                        value={rawVal}
                        onChange={e => {
                          setDrafts(prev => ({ ...prev, [month]: e.target.value }));
                          setError("");
                        }}
                        className="min-h-10 w-full rounded-xl border border-strong bg-surface-input pl-7 pr-3 text-right font-mono text-xs text-strong outline-none focus:border-blue-500 box-border"
                      />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {error && (
          <p role="alert" className="shrink-0 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-negative">
            {error}
          </p>
        )}

        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-subtle pt-3">
          <div className="text-xs text-muted">
            Total tenure:{" "}
            <strong className="privacy-blur font-mono text-strong">
              {formatMoney(summary.total)}
            </strong>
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
              disabled={!validRange || months.length === 0}
              className={`${entryDialogStyles.primary} px-4 text-xs`}
            >
              <Check size={15} aria-hidden="true" />
              {submitLabel}
            </button>
          </div>
        </footer>
      </form>
    </Modal>
  );
};
