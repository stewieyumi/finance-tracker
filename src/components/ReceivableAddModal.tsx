import React, { useId, useRef } from "react";
import { Plus, X } from "lucide-react";
import { ReceivableCategory, ReceivableFrequency, Shoot } from "../types/finance";
import { formatOrdinal } from "../utils/displayHelpers";
import { formatMoney, getCurrencySymbol, roundMoney } from "../utils/currency";
import { Modal } from "./ui/Modal";
import { entryDialogStyles } from "./ui/dialogStyles";

export interface NewReceivableForm {
  name: string;
  amount: string;
  category: ReceivableCategory;
  wallet: string;
  frequency: ReceivableFrequency;
  biMonthlyDays: number[];
  monthlyDay: number;
  date: string;
  linkedShootId?: string;
}

interface ReceivableAddModalProps {
  newReceivable: NewReceivableForm;
  categoriesList: string[];
  allWallets: { id: string; label: string }[];
  availableShoots?: Shoot[];
  onChange: React.Dispatch<React.SetStateAction<NewReceivableForm>>;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  startMonth?: string;
}

export default function ReceivableAddModal({
  newReceivable,
  categoriesList,
  allWallets,
  availableShoots = [],
  onChange,
  onClose,
  onSubmit,
  startMonth,
}: ReceivableAddModalProps) {
  const formId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      variant="floating"
      ariaLabel="Add New Inflow"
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
              <h3 className="text-sm font-bold text-strong leading-tight">Add New Inflow</h3>
              <p className="text-[11px] text-muted font-medium">Log a receivable or salary</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Cancel new inflow"
            onClick={onClose}
            className={entryDialogStyles.close}
          >
            <X size={16} />
          </button>
        </div>

        <form aria-describedby={`${formId}-help`} onSubmit={onSubmit} className="space-y-4">
          <p id={`${formId}-help`} className="text-xs text-muted">Amount and date are optional. Leave them blank and edit later.</p>
            <div>
              <label htmlFor={`${formId}-amount`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                {newReceivable.frequency === "Bi-monthly" ? `Amount per payday (${getCurrencySymbol()})` : `Amount (${getCurrencySymbol()})`}
              </label>
              <div className="relative"><span aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-lg text-faint">{getCurrencySymbol()}</span>
              <input id={`${formId}-amount`}
                aria-describedby={`${formId}-help`}
                type="number"
                inputMode="decimal"
                step="0.01"
                value={newReceivable.amount}
                onChange={(e) => onChange({ ...newReceivable, amount: e.target.value })}
                min="0.01"
                placeholder="—"
                className={entryDialogStyles.amount}
              /></div>
              {newReceivable.frequency === "Bi-monthly" && (
                <p className="mt-1 text-xs text-muted">Monthly total: {newReceivable.amount.trim() ? formatMoney(roundMoney(Number(newReceivable.amount)) * 2) : "—"}</p>
              )}
            </div>

          <div>
            <label htmlFor={`${formId}-name`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
              Inflow Name
            </label>
            <input id={`${formId}-name`}
              type="text"
              value={newReceivable.name}
              onChange={(e) => onChange({ ...newReceivable, name: e.target.value })}
              ref={nameRef}
              placeholder="e.g. Salary, Client Payment"
              className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-emerald-500"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${formId}-category`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                Category
              </label>
              <select id={`${formId}-category`}
                value={newReceivable.category}
                onChange={(e) =>
                  onChange({ ...newReceivable, category: e.target.value as ReceivableCategory })
                }
                className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-emerald-500"
              >
                {categoriesList.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor={`${formId}-wallet`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                Destination Wallet
              </label>
              <select id={`${formId}-wallet`}
                value={newReceivable.wallet}
                onChange={(e) => onChange({ ...newReceivable, wallet: e.target.value })}
                className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-primary uppercase font-semibold outline-none focus:border-emerald-500"
              >
                {allWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor={`${formId}-frequency`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                Frequency
              </label>
              <select id={`${formId}-frequency`}
                value={newReceivable.frequency}
                onChange={(e) =>
                  onChange({
                    ...newReceivable,
                    frequency: e.target.value as ReceivableFrequency,
                  })
                }
                className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-emerald-500"
              >
                <option value="By Date">Specific Date</option>
                <option value="No Specific Date">One-time — No Specific Date</option>
                <option value="Monthly">Monthly</option>
                <option value="Bi-monthly">Bi-Monthly</option>
              </select>
            </div>

            {newReceivable.frequency === "No Specific Date" && (
              <p className="col-span-1 sm:col-span-2 text-xs text-muted">Starts {startMonth || "in the selected month"}. No due date. The unpaid balance stays pending; this inflow does not repeat.</p>
            )}

            {newReceivable.frequency === "Bi-monthly" && (
              <div className="col-span-1 sm:col-span-2">
                <div className="flex gap-2 mb-3">
                  <div className="flex-1">
                    <label htmlFor={`${formId}-first-day`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                      First Day
                    </label>
                    <select id={`${formId}-first-day`}
                      value={newReceivable.biMonthlyDays?.[0] || 15}
                      onChange={(e) =>
                        onChange({
                          ...newReceivable,
                          biMonthlyDays: [
                            parseInt(e.target.value, 10),
                            newReceivable.biMonthlyDays?.[1] || 30,
                          ].sort((a, b) => a - b),
                        })
                      }
                      className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none"
                    >
                      {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={d}>
                          {formatOrdinal(d)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex-1">
                    <label htmlFor={`${formId}-second-day`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                      Second Day
                    </label>
                    <select id={`${formId}-second-day`}
                      value={newReceivable.biMonthlyDays?.[1] || 30}
                      onChange={(e) =>
                        onChange({
                          ...newReceivable,
                          biMonthlyDays: [
                            newReceivable.biMonthlyDays?.[0] || 15,
                            parseInt(e.target.value, 10),
                          ].sort((a, b) => a - b),
                        })
                      }
                      className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none"
                    >
                      {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={d}>
                          {formatOrdinal(d)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {newReceivable.frequency === "Monthly" && (
              <div className="col-span-1 sm:col-span-2">
                <label htmlFor={`${formId}-monthly-day`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                  Day of Month
                </label>
                <select id={`${formId}-monthly-day`}
                  value={newReceivable.monthlyDay}
                  onChange={(e) =>
                    onChange({
                      ...newReceivable,
                      monthlyDay: parseInt(e.target.value, 10),
                    })
                  }
                  className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-emerald-500"
                >
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={d}>
                      {formatOrdinal(d)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {newReceivable.frequency === "By Date" && (
              <div className="col-span-1 sm:col-span-2">
                <label htmlFor={`${formId}-date`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                  Date
                </label>
                <input id={`${formId}-date`}
                  aria-describedby={`${formId}-help`}
                  type="date"
                  value={newReceivable.date}
                  onChange={(e) => onChange({ ...newReceivable, date: e.target.value })}
                  className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-emerald-500"
                />
              </div>
            )}

            {availableShoots.filter(s => s.status !== "Cancelled").length > 0 && (
              <div className="col-span-1 sm:col-span-2">
                <label htmlFor={`${formId}-linked-gig`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                  Linked Gig / Task (Optional)
                </label>
                <select
                  id={`${formId}-linked-gig`}
                  value={newReceivable.linkedShootId || ""}
                  onChange={(e) => onChange({ ...newReceivable, linkedShootId: e.target.value })}
                  className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-emerald-500"
                >
                  <option value="">None</option>
                  {availableShoots
                    .filter(s => s.status !== "Cancelled")
                    .map(s => (
                      <option key={s.id} value={s.id}>
                        {s.title}{s.date ? ` (${s.date})` : ""}
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 pt-4 border-t border-inverse/[0.04]">
            <button
              type="submit"
              className={`${entryDialogStyles.primary} w-full`}
            >
              <Plus size={16} /> Add Inflow
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
