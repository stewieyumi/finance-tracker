import React, { useId, useMemo, useRef, useState } from "react";
import { CalendarRange, Edit2, Save, Trash2, RotateCcw, X } from "lucide-react";
import { ALL_MONTH_YEAR_OPTIONS } from "../constants/config";
import { BillType, BillViewModel, CreditCardAccount, CustomWallet, EditFormData, MonthLog } from "../types/finance";
import { getMonthRange, isValidMonthRange } from "../utils/dateHelpers";
import { Modal } from "./ui/Modal";
import { entryDialogStyles } from "./ui/dialogStyles";
import { formatMoney, getCurrencySymbol } from "../utils/currency";
import { LoanScheduleModal } from "./LoanScheduleModal";

interface BillEditModalProps {
  editingId: string;
  activeBills: BillViewModel[];
  selectedMonth: string;
  editForm: EditFormData;
  setEditForm: React.Dispatch<React.SetStateAction<EditFormData>>;
  editScope: "monthOnly" | "default";
  onScopeChange: (scope: "monthOnly" | "default") => void;
  onReviewPriorPayments?: () => void;
  onSaveLoanSchedule?: (billId: string, overrides: Record<string, number>, updatedEndMonth?: string) => boolean;
  logs?: Record<string, MonthLog>;
  onCancel: () => void;
  onDeleteBill: (id: string) => void;
  onResetMonthOverride: (billId: string) => void;
  onSaveEdit: (category: "bills", scope?: "monthOnly" | "default") => boolean;
  customWallets?: CustomWallet[];
  creditCards?: CreditCardAccount[];
  defaultWallet: string;
}

export const BillEditModal: React.FC<BillEditModalProps> = ({
  editingId,
  activeBills,
  selectedMonth,
  editForm,
  setEditForm,
  editScope,
  onScopeChange,
  onCancel,
  onReviewPriorPayments,
  onSaveLoanSchedule,
  logs,
  onDeleteBill,
  onResetMonthOverride,
  onSaveEdit,
  customWallets,
  creditCards,
  defaultWallet,
}) => {
  const formId = useId();
  const amountRef = useRef<HTMLInputElement>(null);
  const [showSchedule, setShowSchedule] = useState(false);
  const activeCreditCards = useMemo(
    () => (creditCards ?? []).filter(card => !card.archived),
    [creditCards]
  );

  const liveBill = activeBills.find(b => b.id === editingId);
  const settlementMonth = editForm.targetMonthForDue || liveBill?.targetMonthForDue || selectedMonth;
  const activePaidSettlement = useMemo(() => {
    const rows = logs?.[settlementMonth]?.billSettlements?.[editingId];
    if (!Array.isArray(rows)) return undefined;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i] && !rows[i].reversedAt && rows[i].wallet && rows[i].walletDebit > 0) {
        return rows[i];
      }
    }
    return undefined;
  }, [logs, settlementMonth, editingId]);
  const selectedWalletId = editForm.wallet || defaultWallet;
  const canMovePaidWallet = Boolean(
    activePaidSettlement &&
    activePaidSettlement.wallet &&
    selectedWalletId &&
    activePaidSettlement.wallet !== selectedWalletId
  );
  const labelForWallet = (id?: string | null) =>
    customWallets?.find(w => w.id === id)?.label || id || "previous wallet";
  const loanStart = String(editForm.startMonth || liveBill?.startMonth || "");
  const loanEnd = String(editForm.endMonth || liveBill?.endMonth || "");
  const validLoanRange =
    editForm.type === "Loan / Installment" &&
    Boolean(loanStart && loanEnd) &&
    isValidMonthRange(loanStart, loanEnd);
  const loanMonths = useMemo(
    () => (validLoanRange ? getMonthRange(loanStart, loanEnd) : []),
    [validLoanRange, loanStart, loanEnd]
  );

  const scheduleMeta = useMemo(() => {
    const overrides: Record<string, number> = {};
    const paidMonths = new Set<string>();
    const paidAmounts: Record<string, number> = {};
    for (const m of loanMonths) {
      const log = logs?.[m];
      const ov = log?.billOverrides?.[editingId];
      if (typeof ov === "number" && Number.isFinite(ov)) {
        overrides[m] = ov;
      }
      const settlements = log?.billSettlements?.[editingId];
      const activeSettlement = Array.isArray(settlements)
        ? settlements.find(row => row && !row.reversedAt)
        : undefined;
      if (log?.billsPaid?.includes(editingId) || activeSettlement) {
        paidMonths.add(m);
        if (activeSettlement && Number.isFinite(activeSettlement.amount)) {
          paidAmounts[m] = activeSettlement.amount;
        }
      }
    }
    return { overrides, paidMonths, paidAmounts };
  }, [loanMonths, logs, editingId]);

  if (showSchedule && validLoanRange && onSaveLoanSchedule) {
    const baseAmt = Number(liveBill?.baseAmount ?? editForm.baseAmount ?? editForm.amount ?? 0);
    return (
      <LoanScheduleModal
        key={`${editingId}-${loanStart}-${loanEnd}`}
        isOpen
        loanName={String(editForm.name || liveBill?.name || "")}
        startMonth={loanStart}
        endMonth={loanEnd}
        dueDay={String(editForm.dueDay || liveBill?.dueDay || "")}
        baseAmount={Number.isFinite(baseAmt) && baseAmt > 0 ? baseAmt : 0}
        initialOverrides={scheduleMeta.overrides}
        paidMonths={scheduleMeta.paidMonths}
        paidAmounts={scheduleMeta.paidAmounts}
        allowEndMonthEdit
        submitLabel="Save schedule"
        onSave={(overrides, _suggestedBase, updatedEndMonth) => {
          const targetEnd = updatedEndMonth ?? (loanEnd !== liveBill?.endMonth ? loanEnd : undefined);
          const ok = onSaveLoanSchedule(editingId, overrides, targetEnd);
          if (ok) {
            const nextSelectedAmt = overrides[selectedMonth] ?? baseAmt;
            setEditForm(prev => ({
              ...prev,
              ...(targetEnd ? { endMonth: targetEnd } : {}),
              ...(editScope === "monthOnly" && Number.isFinite(nextSelectedAmt) && nextSelectedAmt > 0
                ? { amount: nextSelectedAmt, monthAmount: nextSelectedAmt }
                : {}),
            }));
          }
        }}
        onClose={() => setShowSchedule(false)}
      />
    );
  }

  return (
  <Modal
    isOpen={true}
    onClose={onCancel}
    variant="floating"
    ariaLabel="Edit Commitment"
    manageFocus
    initialFocusRef={amountRef}
  >
    <div className={`${entryDialogStyles.card} max-w-md mx-auto`}>
            <div className={entryDialogStyles.header}>
              <div className="flex items-center gap-3">
                <div className={entryDialogStyles.icon}><Edit2 size={18} /></div>
                <div><h3 className="text-sm font-bold text-strong leading-tight">Edit Commitment</h3><p className="text-[11px] text-muted font-medium">{editForm.name}</p></div>
              </div>
              <button type="button" aria-label="Cancel commitment edit" onClick={onCancel} className={entryDialogStyles.close}><X size={16}/></button>
            </div>
            <form onSubmit={event => { event.preventDefault(); onSaveEdit("bills", editScope); }} className="space-y-4">
              <div className="flex bg-surface-lowest border border-strong rounded-xl p-1 shadow-inner">
                <button type="button" aria-pressed={editScope === "monthOnly"} onClick={() => onScopeChange("monthOnly")} className={`flex-1 py-2 rounded-lg text-xs font-semibold transition ${editScope === "monthOnly" ? "chip-amber shadow-sm" : "text-faint hover:text-secondary"}`}>{selectedMonth.split(" ")[0]} Only</button>
                <button type="button" aria-pressed={editScope === "default"} onClick={() => onScopeChange("default")} className={`flex-1 py-2 rounded-lg text-xs font-semibold transition ${editScope === "default" ? "chip-blue shadow-sm" : "text-faint hover:text-secondary"}`}>Default Base</button>
              </div>
              <p id={`${formId}-scope-help`} className="text-xs text-muted">{editScope === "monthOnly" ? "This month only leaves your default amount unchanged." : "Default Base updates your recurring amount. Monthly overrides stay separate."}</p>
              <div>
                <label htmlFor={`${formId}-amount`} className="mb-1.5 block text-[10px] font-semibold uppercase text-faint">Amount ({getCurrencySymbol()})</label>
                <div className="relative"><span aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-lg text-faint">{getCurrencySymbol()}</span>
                  <input ref={amountRef} id={`${formId}-amount`} aria-describedby={`${formId}-scope-help`} type="number" inputMode="decimal" step="0.01" value={editForm.amount ?? ""} onChange={(e) => { const val = e.target.value === "" ? undefined : parseFloat(e.target.value); setEditForm(prev => ({ ...prev, amount: val, ...(editScope === "monthOnly" ? { monthAmount: val } : { baseAmount: val }) })); }} placeholder="0.00" className={entryDialogStyles.amount} />
                </div>
              </div>
              <div>
                <label className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">Commitment Name</label>
                <input type="text" value={editForm.name || ""} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} disabled={editScope === "monthOnly"} className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-blue-500 disabled:opacity-50" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">Wallet Route</label>
                  <select
                    aria-label="Wallet Route"
                    value={selectedWalletId}
                    onChange={(e) => {
                      const nextWallet = e.target.value;
                      const willDifferFromPaid = Boolean(
                        activePaidSettlement?.wallet && activePaidSettlement.wallet !== nextWallet
                      );
                      setEditForm(prev => ({
                        ...prev,
                        wallet: nextWallet,
                        moveSettledWallet: willDifferFromPaid ? (prev.moveSettledWallet ?? true) : false,
                      }));
                    }}
                    className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-primary uppercase font-semibold outline-none focus:border-blue-500"
                  >
                    {customWallets?.map(cw => <option key={cw.id} value={cw.id}>{cw.label}</option>)}
                    {selectedWalletId && !customWallets?.some(cw => cw.id === selectedWalletId) && (
                      <option key={selectedWalletId} value={selectedWalletId} disabled>
                        {selectedWalletId} (Archived / Inactive)
                      </option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">Type</label>
                  <select value={editForm.type || "Bill"} onChange={(e) => setEditForm({ ...editForm, type: e.target.value as BillType })} disabled={editScope === "monthOnly"} className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-blue-500 disabled:opacity-50">
                    <option value="Bill">Bill</option><option value="Subscription">Subscription</option><option value="Loan / Installment">Loan / Installment</option><option value="Credit Card">Credit Card</option><option value="Pay-Later">Pay-Later</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">Due Date</label>
                  <select value={editForm.dueDay || "1"} onChange={(e) => setEditForm({ ...editForm, dueDay: e.target.value })} disabled={editScope === "monthOnly"} className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-blue-500 disabled:opacity-50">
                    {Array.from({length: 31}, (_, i) => i + 1).map(d => <option key={d} value={String(d)}>Day {d}</option>)}
                  </select>
                </div>
              </div>
              {canMovePaidWallet && activePaidSettlement && (
                <label className="flex items-start gap-2.5 rounded-xl border border-subtle bg-surface-low p-3 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editForm.moveSettledWallet ?? true}
                    onChange={(e) =>
                      setEditForm(prev => ({ ...prev, moveSettledWallet: e.target.checked }))
                    }
                    className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600"
                  />
                  <span className="min-w-0">
                    <span className="block font-semibold text-primary">
                      Move {settlementMonth.split(" ")[0]}’s paid deduction ({formatMoney(activePaidSettlement.walletDebit)}) to {labelForWallet(selectedWalletId)}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-muted">
                      Refunds {labelForWallet(activePaidSettlement.wallet)} and deducts {labelForWallet(selectedWalletId)} so History and balances stay accurate.
                    </span>
                  </span>
                </label>
              )}
              {editForm.type === "Loan / Installment" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {(activeCreditCards.length > 0 || editForm.linkedCreditCardId) && (
                    <div className="sm:col-span-2">
                      <label htmlFor={`${formId}-linked-card`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                        Linked Card / Pay-Later (optional)
                      </label>
                      <select
                        id={`${formId}-linked-card`}
                        value={editForm.linkedCreditCardId || ""}
                        onChange={(e) => setEditForm({ ...editForm, linkedCreditCardId: e.target.value || "" })}
                        className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-primary font-semibold outline-none focus:border-blue-500"
                      >
                        <option value="">None (standalone loan)</option>
                        {activeCreditCards.map(card => (
                          <option key={card.id} value={card.id}>
                            {card.label}{card.kind === "pay_later" ? " (Pay-Later)" : ""}
                          </option>
                        ))}
                        {editForm.linkedCreditCardId && !activeCreditCards.some(card => card.id === editForm.linkedCreditCardId) && (
                          <option value={editForm.linkedCreditCardId}>
                            {creditCards?.find(c => c.id === editForm.linkedCreditCardId)?.label || editForm.linkedCreditCardId} (Archived)
                          </option>
                        )}
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">Start Month</label>
                    <select value={editForm.startMonth || selectedMonth} onChange={(e) => setEditForm({ ...editForm, startMonth: e.target.value })} disabled={editScope === "monthOnly"} className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none disabled:opacity-50">
                      {ALL_MONTH_YEAR_OPTIONS.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">End Month</label>
                    <select value={editForm.endMonth || selectedMonth} onChange={(e) => setEditForm({ ...editForm, endMonth: e.target.value })} disabled={editScope === "monthOnly"} className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none disabled:opacity-50">
                      {ALL_MONTH_YEAR_OPTIONS.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  {validLoanRange && onSaveLoanSchedule && (
                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        onClick={() => setShowSchedule(true)}
                        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-subtle bg-surface-low px-3.5 py-2 text-left text-xs font-semibold text-primary transition hover:bg-fill"
                      >
                        <span className="flex items-center gap-2">
                          <CalendarRange size={14} aria-hidden="true" className="text-blue-400 shrink-0" />
                          <span>Monthly amounts ({loanMonths.length} {loanMonths.length === 1 ? "month" : "months"})</span>
                        </span>
                        <span className="text-[11px] font-medium text-muted">
                          {Object.keys(scheduleMeta.overrides).length > 0
                            ? `${Object.keys(scheduleMeta.overrides).length} custom`
                            : "Edit per month"}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )}
              <div className="flex items-center gap-2 pt-4 border-t border-inverse/[0.04]">
                {onReviewPriorPayments && (
                  <button type="button" onClick={onReviewPriorPayments} className="rounded-xl bg-inverse/[0.05] px-3 py-2 text-xs">Review prior payments</button>
                )}
                <button type="button" aria-label="Delete commitment" onClick={() => { onDeleteBill(editingId); onCancel(); }} className="p-3.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-xl transition flex items-center justify-center shadow-sm"><Trash2 size={16} /></button>
                {activeBills.find(b => b.id === editingId)?.isOverridden && <button type="button" onClick={() => { onResetMonthOverride(editingId); onCancel(); }} className="px-4 py-3.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 font-semibold rounded-xl text-xs flex items-center justify-center transition shadow-sm"><RotateCcw size={14} className="mr-1.5" /> Reset</button>}
                <button
                  type="submit"
                  className={`${entryDialogStyles.primary} flex-1`}
                >
                  <Save size={16} /> Save Changes
                </button>
              </div>
            </form>
          </div>
  </Modal>
  );
};
