import React, { useMemo, useRef, useState } from "react";
import { Edit2, Plus, Save, Trash2, X, ChevronDown } from "lucide-react";
import {
  EditFormData,
  MonthLog,
  ReceivableCategory,
  ReceivableFrequency,
  CustomWallet,
  Deduction,
  DeductionType,
  Shoot,
} from "../types/finance";
import { ALL_MONTH_YEAR_OPTIONS } from "../constants/config";
import { getMonthKey } from "../utils/dateHelpers";
import { formatOrdinal } from "../utils/displayHelpers";
import { formatMoney, getCurrencySymbol } from "../utils/currency";
import {
  calculateDeductionAmount,
  calculateNetSalary,
} from "../utils/financeHelpers";
import { generateId } from "../utils/idHelpers";
import { Modal } from "./ui/Modal";
import { entryDialogStyles } from "./ui/dialogStyles";

interface ReceivableEditModalProps {
  editingId: string;
  editForm: EditFormData;
  categoriesList: string[];
  allWallets: CustomWallet[];
  availableShoots?: Shoot[];
  onChange: React.Dispatch<React.SetStateAction<EditFormData>>;
  onCancel: () => void;
  onDelete: (id: string) => void;
  onSave: () => void;
  selectedMonth?: string;
  logs?: Record<string, MonthLog>;
}

export const ReceivableEditModal: React.FC<ReceivableEditModalProps> = ({
  editingId,
  editForm,
  categoriesList,
  allWallets,
  availableShoots = [],
  onChange,
  onCancel,
  onDelete,
  onSave,
  selectedMonth,
  logs,
}) => {
  const amountRef = useRef<HTMLInputElement>(null);
  const [fallbackMonth] = useState(() => getMonthKey(new Date()));
  const settlementMonth = editForm.targetMonthForDue || selectedMonth || fallbackMonth;
  const selectedWalletId = editForm.wallet || allWallets[0]?.id || "main";
  const movableCollected = useMemo(() => {
    const rows = logs?.[settlementMonth]?.receivableSettlements?.[editingId] ?? [];
    let totalCents = 0;
    const fromWallets = new Set<string>();
    for (const row of rows) {
      if (row && !row.reversedAt && row.wallet && row.wallet !== selectedWalletId && row.walletCredit > 0) {
        totalCents += Math.round(row.walletCredit * 100);
        fromWallets.add(row.wallet);
      }
    }
    return { amount: totalCents / 100, fromWallets: Array.from(fromWallets) };
  }, [logs, settlementMonth, editingId, selectedWalletId]);
  const labelForWallet = (id: string) => allWallets.find(w => w.id === id)?.label || id;
  const currentGross =
    editForm.grossAmount !== undefined
      ? editForm.grossAmount
      : (editForm.amount ?? 0);

  const currentDeductions: Deduction[] = (editForm.deductions ?? []).map((d) => ({
    id: d.id,
    name: d.name,
    type: d.type,
    value: Number(d.value) || 0,
  }));

  const totalDeductions = Math.min(
    currentGross,
    currentDeductions.reduce(
      (sum, d) => sum + calculateDeductionAmount(currentGross, d),
      0
    )
  );

  const netAmount = calculateNetSalary(currentGross, currentDeductions);

  const handleGrossChange = (valStr: string) => {
    const amountUnspecified = !valStr.trim();
    const parsed = amountUnspecified ? 0 : parseFloat(valStr);
    const nextGross = isNaN(parsed) ? 0 : Math.max(0, parsed);
    const nextNet = calculateNetSalary(nextGross, currentDeductions);
    onChange({
      ...editForm,
      amountUnspecified: amountUnspecified || undefined,
      grossAmount: nextGross,
      deductions: currentDeductions,
      amount: nextNet,
    });
  };

  const handleAddDeduction = () => {
    const newDeduction: Deduction = {
      id: generateId("deduction"),
      name: "",
      type: "fixed",
      value: 0,
    };
    const nextDeductions = [...currentDeductions, newDeduction];
    const nextNet = calculateNetSalary(currentGross, nextDeductions);
    onChange({
      ...editForm,
      grossAmount: currentGross,
      deductions: nextDeductions,
      amount: nextNet,
    });
  };

  const handleUpdateDeduction = (id: string, updates: Partial<Deduction>) => {
    const nextDeductions = currentDeductions.map((d) =>
      d.id === id ? { ...d, ...updates } : d
    );
    const nextNet = calculateNetSalary(currentGross, nextDeductions);
    onChange({
      ...editForm,
      grossAmount: currentGross,
      deductions: nextDeductions,
      amount: nextNet,
    });
  };

  const handleRemoveDeduction = (id: string) => {
    const nextDeductions = currentDeductions.filter((d) => d.id !== id);
    const nextNet = calculateNetSalary(currentGross, nextDeductions);
    onChange({
      ...editForm,
      grossAmount: currentGross,
      deductions: nextDeductions,
      amount: nextNet,
    });
  };

  const handleSave = () => {
    onSave();
  };

  return (
    <Modal
      isOpen={true}
      onClose={onCancel}
      variant="floating"
      ariaLabel="Edit Inflow"
      manageFocus
      initialFocusRef={amountRef}
    >
      <div className={`${entryDialogStyles.card} max-w-md mx-auto`}>
        <div className={entryDialogStyles.header}>
          <div className="flex items-center gap-3">
            <div className={entryDialogStyles.icon}>
              <Edit2 size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-strong leading-tight">Edit Inflow</h3>
              <p className="text-[11px] text-muted font-medium">{editForm.name}</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Cancel inflow edit"
            onClick={onCancel}
            className={entryDialogStyles.close}
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-4">
            <div>
              <label
                htmlFor="gross-amount-input"
                className="text-[10px] text-faint uppercase font-semibold mb-1.5 block"
              >
                {editForm.frequency === "Bi-monthly" ? `Gross Monthly Amount (${getCurrencySymbol()})` : `Gross Amount (${getCurrencySymbol()})`}
              </label>
              <div className="relative"><span aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-lg text-faint">{getCurrencySymbol()}</span>
              <input
                ref={amountRef}
                id="gross-amount-input"
                aria-label="Gross Amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={editForm.amountUnspecified ? "" : editForm.grossAmount !== undefined ? editForm.grossAmount : (editForm.amount ?? "")}
                onChange={(e) => handleGrossChange(e.target.value)}
                placeholder="—"
                className={entryDialogStyles.amount}
              /></div>
            </div>

          <div>
            <label className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
              Inflow Name
            </label>
            <input
              type="text"
              value={editForm.name || ""}
              onChange={(e) => onChange({ ...editForm, name: e.target.value })}
              className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                Category
              </label>
              <select
                aria-label="Category"
                value={editForm.category || "Salary"}
                onChange={(e) =>
                  onChange({
                    ...editForm,
                    category: e.target.value as ReceivableCategory,
                  })
                }
                className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-emerald-500"
              >
                {categoriesList.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                Destination Wallet
              </label>
              <select
                aria-label="Destination Wallet"
                value={selectedWalletId}
                onChange={(e) => {
                  const nextWallet = e.target.value;
                  const rows = logs?.[settlementMonth]?.receivableSettlements?.[editingId] ?? [];
                  const hasMovable = rows.some(
                    row => row && !row.reversedAt && row.wallet && row.wallet !== nextWallet && row.walletCredit > 0
                  );
                  onChange({
                    ...editForm,
                    wallet: nextWallet,
                    moveSettledWallet: hasMovable ? (editForm.moveSettledWallet ?? true) : false,
                  });
                }}
                className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-primary uppercase font-semibold outline-none focus:border-emerald-500"
              >
                {allWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label}
                  </option>
                ))}
                {editForm.wallet && !allWallets.some(w => w.id === editForm.wallet) && (
                  <option key={editForm.wallet} value={editForm.wallet} disabled>
                    {editForm.wallet} (Archived / Inactive)
                  </option>
                )}
              </select>
            </div>

            {movableCollected.amount > 0 && (
              <label className="col-span-1 sm:col-span-2 flex items-start gap-2.5 rounded-xl border border-subtle bg-surface-low p-3 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={editForm.moveSettledWallet ?? true}
                  onChange={(e) =>
                    onChange({ ...editForm, moveSettledWallet: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-500"
                />
                <span className="min-w-0">
                  <span className="block font-semibold text-primary">
                    Move {settlementMonth.split(" ")[0]}’s collected amount ({formatMoney(movableCollected.amount)}) to {labelForWallet(selectedWalletId)}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-muted">
                    Moves the recorded receipt from {movableCollected.fromWallets.map(labelForWallet).join(", ")} to {labelForWallet(selectedWalletId)} so History and balances stay accurate.
                  </span>
                </span>
              </label>
            )}

            <div>
              <label className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                Frequency
              </label>
              <select
                aria-label="Frequency"
                value={editForm.frequency || "By Date"}
                onChange={(e) =>
                  onChange({
                    ...editForm,
                    frequency: e.target.value as ReceivableFrequency,
                    ...(e.target.value === "No Specific Date" ? { startMonth: editForm.startMonth || selectedMonth || getMonthKey(new Date()) } : {}),
                  })
                }
                className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-emerald-500"
              >
                <option value="By Date">Specific Date</option>
                <option value="No Specific Date">One-time — No Specific Date</option>
                <option value="Monthly">Monthly</option>
                <option value="Bi-monthly">Bi-Monthly</option>
              </select>
            </div>

            {editForm.frequency === "No Specific Date" && (
              <div>
                <label className="text-xs text-muted" htmlFor="inflow-start-month">Start month</label>
                <select id="inflow-start-month" value={editForm.startMonth || ""} onChange={e => onChange({ ...editForm, startMonth: e.target.value })} className="mt-1 w-full rounded-xl border border-strong bg-surface-input px-3 py-2.5 text-xs text-primary">
                  <option value="">Choose a start month</option>
                  {editForm.startMonth && !ALL_MONTH_YEAR_OPTIONS.includes(editForm.startMonth) && <option value={editForm.startMonth}>{editForm.startMonth}</option>}
                  {ALL_MONTH_YEAR_OPTIONS.map(month => <option key={month} value={month}>{month}</option>)}
                </select>
                <p className="mt-1 text-xs text-muted">One payment, no due date. The start month is locked after receipt history is recorded.</p>
              </div>
            )}

            {editForm.frequency === "Bi-monthly" && (
              <div className="flex gap-2 mb-3">
                <div className="flex-1">
                  <label className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                    First Day
                  </label>
                  <select
                    value={editForm.biMonthlyDays?.[0] || 15}
                    onChange={(e) =>
                      onChange({
                        ...editForm,
                        biMonthlyDays: [
                          parseInt(e.target.value, 10),
                          editForm.biMonthlyDays?.[1] || 30,
                        ].sort((a, b) => a - b),
                      })
                    }
                    className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none"
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>
                        {formatOrdinal(d)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex-1">
                  <label className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                    Second Day
                  </label>
                  <select
                    value={editForm.biMonthlyDays?.[1] || 30}
                    onChange={(e) =>
                      onChange({
                        ...editForm,
                        biMonthlyDays: [
                          editForm.biMonthlyDays?.[0] || 15,
                          parseInt(e.target.value, 10),
                        ].sort((a, b) => a - b),
                      })
                    }
                    className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none"
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>
                        {formatOrdinal(d)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {editForm.frequency === "Monthly" && (
              <div className="col-span-1 sm:col-span-2">
                <label className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                  Monthly Day
                </label>
                <select
                  value={editForm.monthlyDay || 15}
                  onChange={(e) =>
                    onChange({
                      ...editForm,
                      monthlyDay: parseInt(e.target.value, 10),
                    })
                  }
                  className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-emerald-500"
                >
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={String(d)}>
                      Day {d}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {editForm.frequency === "By Date" && (
              <div className="col-span-1 sm:col-span-2">
                <label className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                  Specific Date
                </label>
                <input
                  type="date"
                  value={editForm.date || ""}
                  onChange={(e) =>
                    onChange({ ...editForm, date: e.target.value })
                  }
                  className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-emerald-500"
                />
              </div>
            )}

            {(editForm.frequency === "Monthly" || editForm.frequency === "Bi-monthly") && (
              <div className="col-span-1 sm:col-span-2 rounded-2xl border border-subtle bg-surface-sunken p-3.5 space-y-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(editForm.endMonth)}
                    onChange={(e) =>
                      onChange({
                        ...editForm,
                        endMonth: e.target.checked
                          ? (editForm.endMonth || selectedMonth || getMonthKey(new Date()))
                          : "",
                      })
                    }
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-strong accent-emerald-500 cursor-pointer"
                  />
                  <span className="min-w-0 text-xs">
                    <span className="block font-semibold text-primary">
                      Final pay — stop after {editForm.endMonth || selectedMonth || fallbackMonth}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-muted">
                      Keeps past and final-month records in your Plan and graphs, and stops repeating in future months once collected.
                    </span>
                  </span>
                </label>
                {Boolean(editForm.endMonth) && (
                  <div className="pl-6">
                    <label htmlFor="inflow-end-month" className="block text-[10px] font-semibold uppercase tracking-wide text-faint">
                      Final month
                    </label>
                    <select
                      id="inflow-end-month"
                      value={editForm.endMonth || ""}
                      onChange={(e) => onChange({ ...editForm, endMonth: e.target.value })}
                      className="mt-1 min-h-10 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 text-xs text-primary outline-none focus:border-emerald-500"
                    >
                      {editForm.endMonth && !ALL_MONTH_YEAR_OPTIONS.includes(editForm.endMonth) && (
                        <option value={editForm.endMonth}>{editForm.endMonth}</option>
                      )}
                      {ALL_MONTH_YEAR_OPTIONS.map(month => (
                        <option key={month} value={month}>{month}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {(availableShoots.length > 0 || Boolean(editForm.linkedShootId)) && (
              <div className="col-span-1 sm:col-span-2">
                <label htmlFor="inflow-linked-gig" className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                  Linked Gig / Task (Optional)
                </label>
                <select
                  id="inflow-linked-gig"
                  value={editForm.linkedShootId || ""}
                  onChange={(e) => onChange({ ...editForm, linkedShootId: e.target.value })}
                  className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-emerald-500"
                >
                  <option value="">None</option>
                  {availableShoots
                    .filter(s => s.status !== "Cancelled" || s.id === editForm.linkedShootId)
                    .map(s => (
                      <option key={s.id} value={s.id}>
                        {s.title}{s.date ? ` (${s.date})` : ""}{s.completed ? " · Done" : ""}
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>

          <details className="group bg-surface-sunken border border-inverse/[0.05] rounded-2xl p-4">
            <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-primary [&::-webkit-details-marker]:hidden">
              <span>Deductions ({currentDeductions.length})</span>
              <span className="flex min-w-0 items-center gap-2"><span className="privacy-blur break-all font-mono text-muted">{editForm.amountUnspecified ? "—" : `-${formatMoney(totalDeductions)}`}</span><ChevronDown size={14} aria-hidden="true" className="shrink-0 transition-transform group-open:rotate-180" /></span>
            </summary>
            <div className="mt-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-muted">Optional adjustments</span>
                <button
                  type="button"
                  onClick={handleAddDeduction}
                  className="flex items-center gap-1 text-[11px] font-semibold text-positive hover:text-strong transition"
                >
                  <Plus size={12} /> Add Deduction
                </button>
              </div>

              {currentDeductions.length === 0 ? (
                <div className="text-[11px] text-faint py-2.5 px-3 rounded-xl bg-surface-lowest border border-inverse/[0.05]">
                  No deductions configured. Net equals gross.
                </div>
              ) : (
                <div className="space-y-2">
                  {currentDeductions.map((deduction) => (
                    <div
                      key={deduction.id}
                      data-testid={`deduction-row-${deduction.id}`}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 min-[375px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] bg-surface-lowest p-2 rounded-xl border border-inverse/[0.05] sm:grid-cols-[minmax(0,1fr)_6rem_6rem_auto]"
                    >
                      <input
                        type="text"
                        placeholder="Deduction Name (e.g. Tax)"
                        value={deduction.name}
                        onChange={(e) =>
                          handleUpdateDeduction(deduction.id, {
                            name: e.target.value,
                          })
                        }
                        aria-label="Deduction name"
                        className="col-span-2 min-w-0 bg-surface-input min-[375px]:col-span-3 sm:col-span-1 border border-strong rounded-lg px-2.5 py-1.5 text-xs text-strong outline-none focus:border-emerald-500"
                      />
                      <select
                        value={deduction.type}
                        onChange={(e) =>
                          handleUpdateDeduction(deduction.id, {
                            type: e.target.value as DeductionType,
                          })
                        }
                        aria-label="Deduction type"
                        className="col-span-2 min-w-0 w-full bg-surface-input border border-strong rounded-lg px-2 py-1.5 text-xs text-strong outline-none focus:border-emerald-500 cursor-pointer min-[375px]:col-span-1"
                      >
                        <option value="fixed">Fixed {getCurrencySymbol()}</option>
                        <option value="percentage">Percent</option>
                      </select>
                      <div className="min-w-0">
                        <input
                          type="number"
                          min="0"
                          step={deduction.type === "percentage" ? "0.1" : "0.01"}
                          placeholder="0"
                          value={deduction.value === 0 ? "" : deduction.value}
                          onChange={(e) =>
                            handleUpdateDeduction(deduction.id, {
                              value: e.target.value === "" ? 0 : Math.max(0, parseFloat(e.target.value) || 0),
                            })
                          }
                          aria-label="Deduction value"
                          className="w-full bg-surface-input border border-strong rounded-lg px-2 py-1.5 text-xs text-strong font-mono outline-none focus:border-emerald-500"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveDeduction(deduction.id)}
                        aria-label={`Remove ${deduction.name || "deduction"}`}
                        className="text-faint hover:text-rose-400 p-1.5 rounded-lg transition"
                        title="Remove deduction"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Live calculation display */}
            <div className="mt-4 pt-4 border-t border-inverse/[0.05]">
              <div className="bg-surface-lowest border border-inverse/[0.05] rounded-xl p-3 grid grid-cols-3 gap-2 text-center">
                <div>
                  <div className="text-[10px] text-faint uppercase font-semibold">
                    Gross
                  </div>
                  <div
                    data-testid="receivable-gross-display"
                    className="text-xs font-mono font-bold text-strong mt-0.5"
                  >
                    {editForm.amountUnspecified ? "—" : formatMoney(currentGross)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-faint uppercase font-semibold">
                    Total Deductions
                  </div>
                  <div
                    data-testid="receivable-deductions-display"
                    className="text-xs font-mono font-bold text-negative mt-0.5"
                  >
                    {editForm.amountUnspecified ? "—" : `-${formatMoney(totalDeductions)}`}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-positive uppercase font-bold">
                    Net Expected / Usable
                  </div>
                  <div
                    data-testid="receivable-net-display"
                    className="text-xs font-mono font-bold text-positive mt-0.5"
                  >
                    {editForm.amountUnspecified ? "—" : formatMoney(netAmount)}
                  </div>
                </div>
              </div>
            </div>
          </details>

          <div className="flex items-center gap-2 pt-4 border-t border-inverse/[0.04]">
            <button
              onClick={() => {
                onDelete(editingId);
                onCancel();
              }}
              className="p-3.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-xl transition flex items-center justify-center shadow-sm"
            >
              <Trash2 size={16} />
            </button>

            <button
              onClick={handleSave}
              className={`${entryDialogStyles.primary} flex-1`}
            >
              <Save size={16} /> Save Changes
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
