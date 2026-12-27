import React from "react";
import { Users } from "lucide-react";
import { formatMoney, getCurrencySymbol } from "../utils/currency";
import { computeSplitOwedAmount, type SplitQuickMode } from "../utils/splitExpense";

interface SplitExpenseFieldsProps {
  idPrefix: string;
  totalAmountStr: string;
  enabled: boolean;
  owedAmountStr: string;
  fromStr: string;
  expectedDateStr: string;
  onChange: (patch: {
    isReimbursable?: boolean;
    reimbursableAmount?: string;
    reimbursableFrom?: string;
    reimbursableDate?: string;
  }) => void;
}

const QUICK_MODES: Array<{ mode: SplitQuickMode; label: string }> = [
  { mode: "half", label: "50 / 50" },
  { mode: "third", label: "÷ 3" },
  { mode: "quarter", label: "÷ 4" },
  { mode: "full", label: "100% Owed" },
];

export const SplitExpenseFields: React.FC<SplitExpenseFieldsProps> = ({
  idPrefix,
  totalAmountStr,
  enabled,
  owedAmountStr,
  fromStr,
  expectedDateStr,
  onChange,
}) => {
  const total = Number(totalAmountStr);
  const hasValidTotal = Number.isFinite(total) && total > 0;
  const owed = Number(owedAmountStr);
  const hasValidOwed = owedAmountStr.trim() !== "" && Number.isFinite(owed) && owed > 0;
  const exceedsTotal = hasValidTotal && hasValidOwed && owed > total + 1e-6;
  const yourShare =
    hasValidTotal && hasValidOwed && !exceedsTotal
      ? Math.max(0, Math.round((total - owed) * 100) / 100)
      : null;

  const handleToggle = (checked: boolean) => {
    if (checked && !owedAmountStr.trim() && hasValidTotal) {
      const half = computeSplitOwedAmount(total, "half");
      onChange({
        isReimbursable: true,
        reimbursableAmount: half !== null ? String(half) : "",
      });
      return;
    }
    onChange({ isReimbursable: checked });
  };

  const applyQuickSplit = (mode: SplitQuickMode) => {
    if (!hasValidTotal) return;
    const computed = computeSplitOwedAmount(total, mode);
    if (computed !== null) {
      onChange({ reimbursableAmount: String(computed) });
    }
  };

  return (
    <div className="rounded-2xl border border-subtle bg-surface-low p-3 space-y-2.5">
      <label className="flex min-h-9 cursor-pointer items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-xs font-semibold text-primary">
          <Users size={14} aria-hidden="true" className="text-blue-400 shrink-0" />
          <span>Split / Reimbursable</span>
        </span>
        <input
          type="checkbox"
          checked={enabled}
          onChange={e => handleToggle(e.target.checked)}
          className="h-4 w-4 accent-blue-600 cursor-pointer"
        />
      </label>

      {enabled && (
        <div className="space-y-2.5 border-t border-subtle pt-2.5">
          {hasValidTotal && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick split ratios">
              {QUICK_MODES.map(({ mode, label }) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => applyQuickSplit(mode)}
                  className="min-h-8 rounded-lg border border-subtle bg-fill px-2.5 text-[11px] font-semibold text-primary transition hover:bg-fill-strong"
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor={`${idPrefix}-reimbursable-amount`}
                className="mb-1 block text-[10px] font-semibold uppercase text-faint"
              >
                Owed Back ({getCurrencySymbol()})
              </label>
              <input
                id={`${idPrefix}-reimbursable-amount`}
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                required={enabled}
                value={owedAmountStr}
                onChange={e => onChange({ reimbursableAmount: e.target.value })}
                placeholder="0.00"
                className="min-h-10 w-full min-w-0 rounded-xl border border-strong bg-surface-input px-3 font-mono text-xs text-strong outline-none focus:border-blue-500 box-border"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor={`${idPrefix}-reimbursable-from`}
                className="mb-1 block text-[10px] font-semibold uppercase text-faint"
              >
                From (Optional)
              </label>
              <input
                id={`${idPrefix}-reimbursable-from`}
                type="text"
                value={fromStr}
                onChange={e => onChange({ reimbursableFrom: e.target.value })}
                placeholder="e.g. Friends, Client"
                className="min-h-10 w-full min-w-0 rounded-xl border border-strong bg-surface-input px-3 text-xs text-strong outline-none focus:border-blue-500 box-border"
              />
            </div>
          </div>

          <div className="min-w-0">
            <label
              htmlFor={`${idPrefix}-reimbursable-date`}
              className="mb-1 block text-[10px] font-semibold uppercase text-faint"
            >
              Expected Payback Date (Optional)
            </label>
            <input
              id={`${idPrefix}-reimbursable-date`}
              type="date"
              value={expectedDateStr}
              onChange={e => onChange({ reimbursableDate: e.target.value })}
              className="min-h-10 w-full min-w-0 appearance-none rounded-xl border border-strong bg-surface-input px-3 text-xs text-strong outline-none focus:border-blue-500 box-border"
            />
          </div>

          {exceedsTotal ? (
            <p role="alert" className="text-[11px] font-medium text-negative">
              Amount owed back cannot exceed the total expense ({formatMoney(total)}).
            </p>
          ) : yourShare !== null ? (
            <p className="privacy-blur text-[11px] leading-relaxed text-muted">
              Deducts <strong className="font-mono text-primary">{formatMoney(total)}</strong> now · Your share:{" "}
              <strong className="font-mono text-primary">{formatMoney(yourShare)}</strong> · Creates{" "}
              <strong className="font-mono text-emerald-500">{formatMoney(owed)}</strong> Inflow.
            </p>
          ) : (
            <p className="text-[11px] text-muted">
              Full purchase deducts from your wallet now, and a linked Inflow tracks what’s owed back.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
