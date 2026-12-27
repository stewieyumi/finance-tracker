import React, { useId, useMemo, useRef, useState } from "react";
import { CalendarRange, Plus, X } from "lucide-react";
import { ALL_MONTH_YEAR_OPTIONS } from "../constants/config";
import { BillType, CustomWallet } from "../types/finance";
import { getMonthRange, isValidMonthRange } from "../utils/dateHelpers";
import { Modal } from "./ui/Modal";
import { entryDialogStyles } from "./ui/dialogStyles";
import { formatMoney, getCurrencySymbol } from "../utils/currency";
import { LoanScheduleModal } from "./LoanScheduleModal";

export interface NewBillForm {
  name: string;
  amount: string;
  dueDay: string;
  type: BillType;
  startMonth: string;
  endMonth: string;
  wallet: string;
  monthlyOverrides?: Record<string, number>;
}

interface BillAddModalProps {
  newBill: NewBillForm;
  setNewBill: React.Dispatch<React.SetStateAction<NewBillForm>>;
  customWallets?: CustomWallet[];
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
}

export const BillAddModal: React.FC<BillAddModalProps> = ({
  newBill,
  setNewBill,
  customWallets,
  onSubmit,
  onCancel,
}) => {
  const formId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const [showSchedule, setShowSchedule] = useState(false);

  const isLoan = newBill.type === "Loan / Installment";
  const validLoanRange = isLoan && isValidMonthRange(newBill.startMonth, newBill.endMonth);
  const loanMonths = useMemo(
    () => (validLoanRange ? getMonthRange(newBill.startMonth, newBill.endMonth) : []),
    [validLoanRange, newBill.startMonth, newBill.endMonth]
  );
  const baseAmt = Number(newBill.amount);
  const safeBaseAmt = Number.isFinite(baseAmt) && baseAmt > 0 ? baseAmt : 0;
  const activeOverrides = useMemo(() => {
    const raw = newBill.monthlyOverrides || {};
    const allowed = new Set(loanMonths);
    return Object.fromEntries(Object.entries(raw).filter(([m]) => allowed.has(m)));
  }, [newBill.monthlyOverrides, loanMonths]);
  const customCount = Object.keys(activeOverrides).length;
  const scheduleTotal = useMemo(() => {
    let cents = 0;
    for (const m of loanMonths) {
      const amt = activeOverrides[m] ?? safeBaseAmt;
      cents += Math.round((Number.isFinite(amt) ? amt : 0) * 100);
    }
    return cents / 100;
  }, [loanMonths, activeOverrides, safeBaseAmt]);

  if (showSchedule && validLoanRange) {
    return (
      <LoanScheduleModal
        key={`${newBill.startMonth}-${newBill.endMonth}`}
        isOpen
        loanName={newBill.name}
        startMonth={newBill.startMonth}
        endMonth={newBill.endMonth}
        dueDay={newBill.dueDay}
        baseAmount={safeBaseAmt}
        initialOverrides={activeOverrides}
        allowEndMonthEdit
        submitLabel="Apply schedule"
        onSave={(overrides, suggestedBase, updatedEndMonth) => {
          setNewBill(prev => ({
            ...prev,
            ...(suggestedBase !== undefined && !prev.amount.trim()
              ? { amount: String(suggestedBase) }
              : {}),
            ...(updatedEndMonth ? { endMonth: updatedEndMonth } : {}),
            monthlyOverrides: overrides,
          }));
        }}
        onClose={() => setShowSchedule(false)}
      />
    );
  }

  return <Modal
    isOpen={true}
    onClose={onCancel}
    variant="floating"
    ariaLabel="Add New Commitment"
    manageFocus
    initialFocusRef={nameRef}
  >
    <div className={`${entryDialogStyles.card} max-w-md mx-auto`}>
      <div className={entryDialogStyles.header}>
        <div className="flex items-center gap-3">
          <div className={entryDialogStyles.icon}>
            <Plus size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-strong leading-tight">
              Add New Commitment
            </h3>
            <p className="text-[11px] text-muted font-medium">
              Track a bill, subscription, or installment
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Cancel new commitment"
          onClick={onCancel}
          className={entryDialogStyles.close}
        >
          <X size={16} />
        </button>
      </div>

      <p id={`${formId}-help`} className="mb-4 text-xs text-muted">Adding a commitment sets up what you owe. Money is deducted when you record a payment.</p>
      <form aria-describedby={`${formId}-help`} onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor={`${formId}-amount`} className="mb-1.5 block text-[10px] font-semibold uppercase text-faint">Amount ({getCurrencySymbol()})</label>
          <div className="relative"><span aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-lg text-faint">{getCurrencySymbol()}</span>
            <input id={`${formId}-amount`} type="number" inputMode="decimal" step="0.01" value={newBill.amount} onChange={e => setNewBill({ ...newBill, amount: e.target.value })} placeholder="0.00" className={entryDialogStyles.amount} required />
          </div>
        </div>
        <div>
          <label htmlFor={`${formId}-name`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
            Commitment Name
          </label>
          <input id={`${formId}-name`}
            type="text"
            value={newBill.name}
            onChange={(e) =>
              setNewBill({ ...newBill, name: e.target.value })
            }
            ref={nameRef}
            placeholder="e.g. Internet Bill"
            className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-blue-500"
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor={`${formId}-wallet`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
              Pay from wallet
            </label>
            <select id={`${formId}-wallet`}
              value={newBill.wallet}
              onChange={(e) =>
                setNewBill({ ...newBill, wallet: e.target.value })
              }
              aria-describedby={`${formId}-wallet-help`}
              className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-primary uppercase font-semibold outline-none focus:border-blue-500"
            >
              {customWallets?.map((cw) => (
                <option key={cw.id} value={cw.id}>
                  {cw.label}
                </option>
              ))}
            </select>
            <p id={`${formId}-wallet-help`} className="mt-1 text-xs text-muted">Choose the wallet you normally use to pay this commitment.</p>
          </div>

          <div>
            <label htmlFor={`${formId}-type`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
              Type
            </label>
            <select id={`${formId}-type`}
              value={newBill.type}
              onChange={(e) =>
                setNewBill({
                  ...newBill,
                  type: e.target.value as BillType,
                })
              }
              className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-blue-500"
            >
              <option value="Bill">Bill</option>
              <option value="Subscription">Subscription</option>
              <option value="Loan / Installment">
                Loan / Installment
              </option>
            </select>
          </div>

          <div>
            <label htmlFor={`${formId}-dueDay`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
              Due day each month
            </label>
            <select id={`${formId}-dueDay`}
              value={newBill.dueDay}
              onChange={(e) =>
                setNewBill({ ...newBill, dueDay: e.target.value })
              }
              className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-blue-500"
            >
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={String(d)}>
                  Day {d}
                </option>
              ))}
            </select>
          </div>
        </div>

        {newBill.type === "Loan / Installment" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${formId}-startMonth`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                Start Month
              </label>
              <select id={`${formId}-startMonth`}
                value={newBill.startMonth}
                onChange={(e) =>
                  setNewBill({
                    ...newBill,
                    startMonth: e.target.value,
                  })
                }
                className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-blue-500"
              >
                {ALL_MONTH_YEAR_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor={`${formId}-endMonth`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                End Month
              </label>
              <select id={`${formId}-endMonth`}
                value={newBill.endMonth}
                onChange={(e) =>
                  setNewBill({
                    ...newBill,
                    endMonth: e.target.value,
                  })
                }
                className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-blue-500"
              >
                {ALL_MONTH_YEAR_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            {validLoanRange && (
              <div className="sm:col-span-2 rounded-2xl border border-subtle bg-surface-low p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-primary">
                      Different amount per month?
                    </p>
                    <p className="text-[11px] text-muted">
                      {customCount > 0
                        ? `${customCount} custom ${customCount === 1 ? "month" : "months"} · ${loanMonths.length}-month total: ${formatMoney(scheduleTotal)}`
                        : `Set each month’s statement (TikTok PayLater, SPayLater, etc.) across ${loanMonths.length} ${loanMonths.length === 1 ? "month" : "months"}.`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSchedule(true)}
                    className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-fill px-3 text-xs font-semibold text-primary transition hover:bg-fill-strong"
                  >
                    <CalendarRange size={13} aria-hidden="true" className="text-blue-400" />
                    <span>{customCount > 0 ? "Edit monthly amounts" : "Set monthly amounts"}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-2 pt-4 border-t border-inverse/[0.04]">
          <button
            type="submit"
            className={`${entryDialogStyles.primary} w-full`}
          >
            <Plus size={16} /> Add Commitment
          </button>
        </div>
      </form>
    </div>
  </Modal>;
};
