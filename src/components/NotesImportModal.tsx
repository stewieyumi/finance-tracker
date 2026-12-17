import React, { useEffect, useId, useMemo, useState } from "react";
import {
  X,
  FileText,
  ArrowLeft,
  CheckCircle2,
  ShieldCheck,
  Wallet,
  Receipt,
  Calendar,
  ArrowDownLeft,
  PiggyBank,
  Sparkles,
} from "lucide-react";
import type { BillType, ExpenseCategory, FinanceTransitionCommitter, ReceivableFrequency, UnifiedFinanceData } from "../types/finance";
import {
  applyNotesImport,
  NOTE_EXPENSE_CATEGORIES,
  parseFinanceNotes,
  SAMPLE_COMMITMENTS_NOTE,
  SAMPLE_EXPENSES_NOTE,
  SAMPLE_FINANCE_NOTE,
  type NotesImportMode,
  type NotesImportSummary,
  type NotesParseResult,
} from "../utils/notesImport";

interface NotesImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  globalData: UnifiedFinanceData;
  initialMode?: NotesImportMode;
  commitImportTransition?: FinanceTransitionCommitter;
  onCommitImport?: (nextData: UnifiedFinanceData, summary: NotesImportSummary) => void;
  onImportSuccess?: (summary: NotesImportSummary) => void;
  markOnboardingComplete?: boolean;
}

const IMPORT_MODE_OPTIONS: ReadonlyArray<{
  id: NotesImportMode;
  label: string;
  placeholder: string;
  sample: string;
}> = [
  {
    id: "bills",
    label: "Commitments",
    placeholder: "Example:\n- Dorm / Rent ₱6,500 due 5\n- Kuryente ₱3,200 due 18\n- SPayLater ₱1,450 due 15\n- Mom ₱5,000",
    sample: SAMPLE_COMMITMENTS_NOTE,
  },
  {
    id: "expenses",
    label: "Expenses",
    placeholder: "Example:\nDec 16\n- Coffee ₱180\n- Groceries ₱1,450\n- Grab ride ₱265",
    sample: SAMPLE_EXPENSES_NOTE,
  },
  {
    id: "auto",
    label: "Auto (Mixed)",
    placeholder: "Example:\nBills:\n- Rent ₱8,500 due 5\n\nExpenses:\n- Coffee ₱180\n\nWallets:\n- GCash: ₱3,500",
    sample: SAMPLE_FINANCE_NOTE,
  },
  {
    id: "wallets",
    label: "Wallets",
    placeholder: "Example:\n- Main Account: ₱12,500\n- Savings: ₱25,000\n- GCash: ₱3,450",
    sample: "- Main Account: ₱12,500\n- Savings: ₱25,000\n- GCash: ₱3,450\n- Cash On-Hand: ₱1,200",
  },
  {
    id: "inflows",
    label: "Inflows",
    placeholder: "Example:\n- Salary ₱25,000 monthly\n- Client shoot ₱8,000",
    sample: "- Salary ₱25,000 monthly\n- Client shoot ₱8,000",
  },
];

const BILL_TYPES: readonly BillType[] = ["Bill", "Subscription", "Loan / Installment"];
const INFLOW_FREQUENCIES: readonly ReceivableFrequency[] = [
  "No Specific Date",
  "Monthly",
  "Bi-monthly",
  "By Date",
];

export const NotesImportModal: React.FC<NotesImportModalProps> = ({
  isOpen,
  onClose,
  globalData,
  initialMode = "bills",
  commitImportTransition,
  onCommitImport,
  onImportSuccess,
  markOnboardingComplete = false,
}) => {
  const formId = useId();
  const [step, setStep] = useState<"paste" | "review">("paste");
  const [mode, setMode] = useState<NotesImportMode>(initialMode);
  const [noteText, setNoteText] = useState("");
  const [draft, setDraft] = useState<NotesParseResult | null>(null);
  const [alreadyInWalletBalances, setAlreadyInWalletBalances] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
    }
  }, [isOpen, initialMode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const existingWallets = globalData.settings?.customWallets ?? [];

  const walletOptions = useMemo(() => {
    const base = existingWallets.map(w => ({ value: w.id, label: w.label }));
    const extras = (draft?.wallets ?? [])
      .filter(w => w.selected && !w.matchedWalletId && w.label.trim())
      .map(w => ({ value: `new:${w.id}`, label: `${w.label.trim()} (New)` }));
    return [...base, ...extras];
  }, [existingWallets, draft?.wallets]);

  if (!isOpen) return null;

  const selectedCount = draft
    ? draft.wallets.filter(w => w.selected).length +
      draft.expenses.filter(e => e.selected).length +
      draft.bills.filter(b => b.selected).length +
      draft.inflows.filter(i => i.selected).length
    : 0;

  const activeModeMeta = IMPORT_MODE_OPTIONS.find(opt => opt.id === mode) ?? IMPORT_MODE_OPTIONS[0];

  const handleParse = () => {
    setError("");
    const parsed = parseFinanceNotes(noteText, globalData, new Date(), mode);
    const totalFound =
      parsed.wallets.length +
      parsed.expenses.length +
      parsed.bills.length +
      parsed.inflows.length;
    if (totalFound === 0) {
      setError("No amounts were detected. Try lines like \"GCash: 5,000\" or \"Coffee 180\".");
      return;
    }
    setDraft(parsed);
    setAlreadyInWalletBalances(true);
    setStep("review");
  };

  const handleImport = () => {
    if (!draft) return;
    setError("");
    const options = {
      alreadyInWalletBalances,
      markOnboardingComplete,
    };
    const result = commitImportTransition
      ? commitImportTransition(prev => applyNotesImport(prev, draft, options))
      : applyNotesImport(globalData, draft, options);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (!commitImportTransition) {
      onCommitImport?.(result.data, result.summary);
    }
    onImportSuccess?.(result.summary);
    setNoteText("");
    setDraft(null);
    setStep("paste");
    setError("");
    onClose();
  };

  const handleClose = () => {
    setError("");
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[260] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import from Notes"
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-strong bg-surface-modal shadow-2xl animate-in fade-in zoom-in-95 duration-200"
        onClick={event => event.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-subtle px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-blue-500/30 bg-blue-500/10 text-blue-400">
              <FileText size={18} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-strong">Import from Notes</h2>
              <p className="text-xs text-muted">
                {step === "paste"
                  ? "Paste from Apple Notes, Google Keep, or any text list."
                  : "Review and edit detected items before saving."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close Import from Notes"
            className="grid size-10 shrink-0 place-items-center rounded-xl text-muted transition hover:bg-fill hover:text-strong"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {step === "paste" ? (
            <>
              <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-muted">
                <ShieldCheck size={16} className="mt-0.5 shrink-0 text-emerald-400" aria-hidden="true" />
                <span>
                  <strong className="font-semibold text-primary">100% local &amp; private.</strong>{" "}
                  Your notes are parsed right on this device and never sent to any server. You review everything before anything is saved.
                </span>
              </div>

              <div className="space-y-2">
                <p id={`${formId}-mode`} className="text-xs font-semibold text-primary">
                  What are you pasting?
                </p>
                <div role="group" aria-labelledby={`${formId}-mode`} className="flex flex-wrap gap-1.5">
                  {IMPORT_MODE_OPTIONS.map(option => (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={mode === option.id}
                      onClick={() => { setMode(option.id); setError(""); }}
                      className={`min-h-9 rounded-xl border px-3 text-xs font-semibold transition ${
                        mode === option.id
                          ? "border-blue-500 bg-blue-600 text-white"
                          : "border-subtle bg-surface-sunken text-muted hover:bg-fill hover:text-primary"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor={`${formId}-notes`} className="text-xs font-semibold text-primary">
                    Paste your notes
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { setNoteText(activeModeMeta.sample); setError(""); }}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-fill px-2.5 text-xs font-medium text-primary transition hover:bg-fill-strong"
                    >
                      <Sparkles size={12} aria-hidden="true" /> Load example
                    </button>
                    {noteText && (
                      <button
                        type="button"
                        onClick={() => { setNoteText(""); setError(""); }}
                        className="min-h-9 rounded-lg px-2 text-xs font-medium text-muted transition hover:text-primary"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  id={`${formId}-notes`}
                  rows={10}
                  value={noteText}
                  onChange={event => { setNoteText(event.target.value); if (error) setError(""); }}
                  placeholder={activeModeMeta.placeholder}
                  className="w-full rounded-2xl border border-strong bg-surface-input p-3.5 font-mono text-base leading-relaxed text-strong outline-none transition focus:border-blue-500 sm:text-xs"
                />
                <p className="text-[11px] leading-relaxed text-muted">
                  {mode === "bills"
                    ? "Every line with an amount imports as a Commitment/Bill — no headings needed. Add \"due 15\" for a due day."
                    : mode === "expenses"
                      ? "Every line with an amount imports as an Expense. Add date lines like \"Dec 16\" to group by day."
                      : "Optional headings like Bills:, Expenses:, Wallets:, or Inflows: group mixed notes automatically."}
                </p>
              </div>
            </>
          ) : draft ? (
            <>
              {/* Detected counts */}
              <div className="flex flex-wrap gap-2 text-xs">
                {draft.wallets.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-medium text-emerald-500">
                    <Wallet size={12} aria-hidden="true" /> {draft.wallets.filter(w => w.selected).length} Wallets
                  </span>
                )}
                {draft.expenses.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 font-medium text-rose-400">
                    <Receipt size={12} aria-hidden="true" /> {draft.expenses.filter(e => e.selected).length} Expenses
                  </span>
                )}
                {draft.bills.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/10 px-2.5 py-1 font-medium text-blue-400">
                    <Calendar size={12} aria-hidden="true" /> {draft.bills.filter(b => b.selected).length} Bills
                  </span>
                )}
                {draft.inflows.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-purple-500/30 bg-purple-500/10 px-2.5 py-1 font-medium text-purple-400">
                    <ArrowDownLeft size={12} aria-hidden="true" /> {draft.inflows.filter(i => i.selected).length} Inflows
                  </span>
                )}
              </div>

              {/* Wallets section */}
              {draft.wallets.length > 0 && (
                <section aria-label="Detected wallets" className="space-y-2.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
                    <Wallet size={13} className="text-emerald-400" aria-hidden="true" /> Wallets &amp; Balances
                  </h3>
                  <div className="space-y-2">
                    {draft.wallets.map((w, idx) => (
                      <div key={w.id} className="rounded-2xl border border-subtle bg-surface-sunken p-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="checkbox"
                            aria-label={`Include wallet ${w.label || idx + 1}`}
                            checked={w.selected}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                wallets: prev.wallets.map(item =>
                                  item.id === w.id ? { ...item, selected: event.target.checked } : item
                                ),
                              } : prev)
                            }
                            className="h-4 w-4 shrink-0 accent-blue-500"
                          />
                          <input
                            type="text"
                            aria-label={`Wallet ${idx + 1} label`}
                            value={w.label}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                wallets: prev.wallets.map(item =>
                                  item.id === w.id ? { ...item, label: event.target.value } : item
                                ),
                              } : prev)
                            }
                            className="min-h-10 min-w-0 flex-1 rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 text-base text-strong sm:text-xs"
                          />
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            aria-label={`Wallet ${idx + 1} balance`}
                            value={w.balance}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                wallets: prev.wallets.map(item =>
                                  item.id === w.id ? { ...item, balance: Number(event.target.value) || 0 } : item
                                ),
                              } : prev)
                            }
                            className="min-h-10 w-28 rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 font-mono text-base text-strong sm:text-xs"
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pl-6 text-[11px]">
                          <span className="text-muted">
                            {w.matchedWalletId ? "Updates existing wallet balance" : "Creates new wallet"}
                          </span>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-emerald-500">
                            <input
                              type="checkbox"
                              checked={w.useForSavings}
                              onChange={event =>
                                setDraft(prev => prev ? {
                                  ...prev,
                                  wallets: prev.wallets.map(item =>
                                    item.id === w.id ? { ...item, useForSavings: event.target.checked } : item
                                  ),
                                } : prev)
                              }
                              className="h-3.5 w-3.5 accent-emerald-500"
                            />
                            <PiggyBank size={12} aria-hidden="true" /> Use for Savings
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Expenses section */}
              {draft.expenses.length > 0 && (
                <section aria-label="Detected expenses" className="space-y-2.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
                    <Receipt size={13} className="text-rose-400" aria-hidden="true" /> Expenses
                  </h3>
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3">
                    <input
                      type="checkbox"
                      checked={alreadyInWalletBalances}
                      onChange={event => setAlreadyInWalletBalances(event.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500"
                    />
                    <span className="min-w-0 flex-1 text-xs">
                      <span className="block font-semibold text-primary">
                        Already included in my current wallet balances
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">
                        {alreadyInWalletBalances
                          ? "Logs these expenses in history & budgets without subtracting from wallets again."
                          : "Deducts each selected expense from its chosen wallet balance."}
                      </span>
                    </span>
                  </label>
                  <div className="space-y-2">
                    {draft.expenses.map((exp, idx) => (
                      <div key={exp.id} className="rounded-2xl border border-subtle bg-surface-sunken p-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="checkbox"
                            aria-label={`Include expense ${exp.merchant || idx + 1}`}
                            checked={exp.selected}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                expenses: prev.expenses.map(item =>
                                  item.id === exp.id ? { ...item, selected: event.target.checked } : item
                                ),
                              } : prev)
                            }
                            className="h-4 w-4 shrink-0 accent-blue-500"
                          />
                          <input
                            type="text"
                            aria-label={`Expense ${idx + 1} merchant`}
                            value={exp.merchant}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                expenses: prev.expenses.map(item =>
                                  item.id === exp.id ? { ...item, merchant: event.target.value } : item
                                ),
                              } : prev)
                            }
                            className="min-h-10 min-w-0 flex-1 rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 text-base text-strong sm:text-xs"
                          />
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            aria-label={`Expense ${idx + 1} amount`}
                            value={exp.amount}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                expenses: prev.expenses.map(item =>
                                  item.id === exp.id ? { ...item, amount: Number(event.target.value) || 0 } : item
                                ),
                              } : prev)
                            }
                            className="min-h-10 w-24 rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 font-mono text-base text-strong sm:text-xs"
                          />
                        </div>
                        <div className="grid grid-cols-1 gap-2 pl-6 sm:grid-cols-3">
                          <select
                            aria-label={`Expense ${idx + 1} category`}
                            value={exp.category}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                expenses: prev.expenses.map(item =>
                                  item.id === exp.id ? { ...item, category: event.target.value as ExpenseCategory } : item
                                ),
                              } : prev)
                            }
                            className="min-h-10 w-full rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 text-base text-strong sm:text-xs"
                          >
                            {NOTE_EXPENSE_CATEGORIES.map(cat => (
                              <option key={cat} value={cat}>{cat}</option>
                            ))}
                          </select>
                          <select
                            aria-label={`Expense ${idx + 1} wallet`}
                            value={walletOptions.some(o => o.value === exp.walletRef) ? exp.walletRef : walletOptions[0]?.value ?? ""}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                expenses: prev.expenses.map(item =>
                                  item.id === exp.id ? { ...item, walletRef: event.target.value } : item
                                ),
                              } : prev)
                            }
                            className="min-h-10 w-full rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 text-base text-strong sm:text-xs"
                          >
                            {walletOptions.map(opt => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                          <input
                            type="date"
                            aria-label={`Expense ${idx + 1} date`}
                            value={exp.date}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                expenses: prev.expenses.map(item =>
                                  item.id === exp.id ? { ...item, date: event.target.value } : item
                                ),
                              } : prev)
                            }
                            className="flex h-10 min-h-10 w-full items-center rounded-xl border border-strong bg-surface-input px-2.5 font-mono text-base text-strong sm:text-xs"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Bills section */}
              {draft.bills.length > 0 && (
                <section aria-label="Detected bills" className="space-y-2.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
                    <Calendar size={13} className="text-blue-400" aria-hidden="true" /> Bills &amp; Commitments
                  </h3>
                  <div className="space-y-2">
                    {draft.bills.map((bill, idx) => (
                      <div key={bill.id} className="rounded-2xl border border-subtle bg-surface-sunken p-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="checkbox"
                            aria-label={`Include bill ${bill.name || idx + 1}`}
                            checked={bill.selected}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                bills: prev.bills.map(item =>
                                  item.id === bill.id ? { ...item, selected: event.target.checked } : item
                                ),
                              } : prev)
                            }
                            className="h-4 w-4 shrink-0 accent-blue-500"
                          />
                          <input
                            type="text"
                            aria-label={`Bill ${idx + 1} name`}
                            value={bill.name}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                bills: prev.bills.map(item =>
                                  item.id === bill.id ? { ...item, name: event.target.value } : item
                                ),
                              } : prev)
                            }
                            className="min-h-10 min-w-0 flex-1 rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 text-base text-strong sm:text-xs"
                          />
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            aria-label={`Bill ${idx + 1} amount`}
                            value={bill.amount}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                bills: prev.bills.map(item =>
                                  item.id === bill.id ? { ...item, amount: Number(event.target.value) || 0 } : item
                                ),
                              } : prev)
                            }
                            className="min-h-10 w-24 rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 font-mono text-base text-strong sm:text-xs"
                          />
                        </div>
                        <div className="grid grid-cols-1 gap-2 pl-6 sm:grid-cols-3">
                          <div className="flex items-center gap-1.5">
                            <span className="shrink-0 text-[11px] text-muted">Due day</span>
                            <input
                              type="number"
                              min="1"
                              max="31"
                              aria-label={`Bill ${idx + 1} due day`}
                              value={bill.dueDay}
                              onChange={event =>
                                setDraft(prev => prev ? {
                                  ...prev,
                                  bills: prev.bills.map(item =>
                                    item.id === bill.id ? { ...item, dueDay: event.target.value } : item
                                  ),
                                } : prev)
                              }
                              className="min-h-10 w-full rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 font-mono text-base text-strong sm:text-xs"
                            />
                          </div>
                          <select
                            aria-label={`Bill ${idx + 1} type`}
                            value={bill.type}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                bills: prev.bills.map(item =>
                                  item.id === bill.id ? { ...item, type: event.target.value as BillType } : item
                                ),
                              } : prev)
                            }
                            className="min-h-10 w-full rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 text-base text-strong sm:text-xs"
                          >
                            {BILL_TYPES.map(t => (
                              <option key={t} value={t}>{t}</option>
                            ))}
                          </select>
                          <select
                            aria-label={`Bill ${idx + 1} wallet`}
                            value={walletOptions.some(o => o.value === bill.walletRef) ? bill.walletRef : walletOptions[0]?.value ?? ""}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                bills: prev.bills.map(item =>
                                  item.id === bill.id ? { ...item, walletRef: event.target.value } : item
                                ),
                              } : prev)
                            }
                            className="min-h-10 w-full rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 text-base text-strong sm:text-xs"
                          >
                            {walletOptions.map(opt => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Inflows section */}
              {draft.inflows.length > 0 && (
                <section aria-label="Detected inflows" className="space-y-2.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
                    <ArrowDownLeft size={13} className="text-purple-400" aria-hidden="true" /> Inflows &amp; Receivables
                  </h3>
                  <div className="space-y-2">
                    {draft.inflows.map((inflow, idx) => (
                      <div key={inflow.id} className="rounded-2xl border border-subtle bg-surface-sunken p-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="checkbox"
                            aria-label={`Include inflow ${inflow.name || idx + 1}`}
                            checked={inflow.selected}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                inflows: prev.inflows.map(item =>
                                  item.id === inflow.id ? { ...item, selected: event.target.checked } : item
                                ),
                              } : prev)
                            }
                            className="h-4 w-4 shrink-0 accent-blue-500"
                          />
                          <input
                            type="text"
                            aria-label={`Inflow ${idx + 1} name`}
                            value={inflow.name}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                inflows: prev.inflows.map(item =>
                                  item.id === inflow.id ? { ...item, name: event.target.value } : item
                                ),
                              } : prev)
                            }
                            className="min-h-10 min-w-0 flex-1 rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 text-base text-strong sm:text-xs"
                          />
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            aria-label={`Inflow ${idx + 1} amount`}
                            value={inflow.amount}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                inflows: prev.inflows.map(item =>
                                  item.id === inflow.id ? { ...item, amount: Number(event.target.value) || 0 } : item
                                ),
                              } : prev)
                            }
                            className="min-h-10 w-24 rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 font-mono text-base text-strong sm:text-xs"
                          />
                        </div>
                        <div className="grid grid-cols-1 gap-2 pl-6 sm:grid-cols-2">
                          <select
                            aria-label={`Inflow ${idx + 1} frequency`}
                            value={inflow.frequency}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                inflows: prev.inflows.map(item =>
                                  item.id === inflow.id ? { ...item, frequency: event.target.value as ReceivableFrequency } : item
                                ),
                              } : prev)
                            }
                            className="min-h-10 w-full rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 text-base text-strong sm:text-xs"
                          >
                            {INFLOW_FREQUENCIES.map(freq => (
                              <option key={freq} value={freq}>{freq}</option>
                            ))}
                          </select>
                          <select
                            aria-label={`Inflow ${idx + 1} wallet`}
                            value={walletOptions.some(o => o.value === inflow.walletRef) ? inflow.walletRef : walletOptions[0]?.value ?? ""}
                            onChange={event =>
                              setDraft(prev => prev ? {
                                ...prev,
                                inflows: prev.inflows.map(item =>
                                  item.id === inflow.id ? { ...item, walletRef: event.target.value } : item
                                ),
                              } : prev)
                            }
                            className="min-h-10 w-full rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 text-base text-strong sm:text-xs"
                          >
                            {walletOptions.map(opt => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Skipped lines */}
              {draft.skippedLines.length > 0 && (
                <details className="rounded-2xl border border-subtle bg-surface-sunken p-3 text-xs">
                  <summary className="cursor-pointer font-semibold text-muted hover:text-primary">
                    {draft.skippedLines.length} line{draft.skippedLines.length === 1 ? "" : "s"} skipped (no amount detected)
                  </summary>
                  <ul className="mt-2 space-y-1 font-mono text-[11px] text-faint">
                    {draft.skippedLines.map((line, i) => (
                      <li key={i} className="truncate">{line}</li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          ) : null}

          {error && (
            <p role="alert" className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-medium text-negative">
              {error}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2 border-t border-subtle px-5 py-3.5">
          {step === "paste" ? (
            <>
              <button
                type="button"
                onClick={handleClose}
                className="min-h-11 rounded-xl bg-fill px-4 text-xs font-semibold text-secondary transition hover:bg-fill-strong"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!noteText.trim()}
                onClick={handleParse}
                className="min-h-11 flex-1 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white shadow-lg shadow-blue-900/20 transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Review Detected Items
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => { setStep("paste"); setError(""); }}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-fill px-4 text-xs font-semibold text-secondary transition hover:bg-fill-strong"
              >
                <ArrowLeft size={14} aria-hidden="true" /> Edit Note
              </button>
              <button
                type="button"
                disabled={selectedCount === 0}
                onClick={handleImport}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white shadow-lg shadow-emerald-900/20 transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CheckCircle2 size={15} aria-hidden="true" />
                Import {selectedCount} {selectedCount === 1 ? "Item" : "Items"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
