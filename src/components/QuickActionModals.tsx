import React, { useId, useMemo, useRef, useState } from "react";
import { Camera, CheckCircle2, Receipt, Upload, X } from "lucide-react";
import {
  Bill,
  BillType,
  BillViewModel,
  ExpenseCategory,
  FinanceTransitionCommitter,
  ReceivableCategory,
  ReceivableFrequency,
  ShootCategory,
  ShootStatus,
  UnifiedFinanceData,
} from "../types/finance";
import { getLocalDateKey, getMonthKey, isValidDateKey, isValidTwiceMonthlySchedule, parseMonthKey } from "../utils/dateHelpers";
import { formatMoney, getCurrencySymbol, roundMoney } from "../utils/currency";
import { getDefaultExpenseWalletId, parseWalletBalance } from "../utils/financeHelpers";
import { computeCreditCardTotals, getActiveCreditCards, getAllCreditCards } from "../utils/creditCards";
import { readFrequentExpenses } from "../utils/frequentExpenses";
import { findPossibleDuplicateExpense, readReceiptDraft } from "../utils/receiptDraft";
import { inferKnownExpenseCategory } from "../utils/notesImport";
import type { PaymentHistoryAction } from "../utils/paymentHistory";
import { useExpenseActions } from "../hooks/useExpenseActions";
import { useExpenseScanner, type ScanResult } from "../hooks/useExpenseScanner";
import { ReceiptReview, type ReceiptTransferDraft } from "./ReceiptReview";
import { SplitExpenseFields } from "./SplitExpenseFields";
import { BillAddModal, type NewBillForm } from "./BillAddModal";
import { BillPriorPaymentModal } from "./BillPriorPaymentModal";
import ReceivableAddModal, { type NewReceivableForm } from "./ReceivableAddModal";
import { ShootAddModal, type NewShootForm } from "./ShootAddModal";
import { Modal } from "./ui/Modal";
import { entryDialogStyles } from "./ui/dialogStyles";

export type DirectQuickActionModal = "expense" | "bill" | "inflow" | "gig";

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  "Food & Dining",
  "Transport",
  "Utilities",
  "Laundry & Home",
  "Shopping",
  "Other",
];

const DEFAULT_INFLOW_CATEGORIES = ["Shoot", "Edit", "Salary", "Allowance", "Other"];
const DEFAULT_GIG_CATEGORIES = ["Solo Shoot", "Assistant", "Video Edit", "Event", "Commercial", "Other"];

const getLocalToday = () => getLocalDateKey();

export interface QuickActionModalsProps {
  activeModal: DirectQuickActionModal | null;
  onClose: () => void;
  selectedMonth: string;
  globalData: UnifiedFinanceData;
  setGlobalData: React.Dispatch<React.SetStateAction<UnifiedFinanceData>>;
  commitExpenseTransition?: FinanceTransitionCommitter;
  showToast: (msg: string, action?: PaymentHistoryAction) => void;
  onReceiptTransfer?: (draft: ReceiptTransferDraft) => void;
  onAddBill: (bill: {
    name: string;
    amount: number;
    dueDay: string;
    type: BillType;
    startMonth: string;
    endMonth: string;
    wallet?: string;
    linkedCreditCardId?: string;
    monthlyOverrides?: Record<string, number>;
  }) => Bill | null;
  onToggleBillStatus: (bill: BillViewModel, skipWalletMutation?: boolean) => void;
  onConfirmPriorBillPayments?: (billId: string, months: string[]) => void;
  onAddReceivable: (rec: {
    name: string;
    amount: number;
    amountUnspecified?: boolean;
    category: ReceivableCategory;
    frequency: ReceivableFrequency;
    biMonthlyDays?: number[];
    monthlyDay?: number;
    date?: string;
    wallet?: string;
  }) => void;
  onAddShoot: (shoot: {
    title: string;
    date: string;
    category: ShootCategory;
    status: ShootStatus;
  }) => void;
}

interface QuickExpenseModalProps {
  globalData: UnifiedFinanceData;
  setGlobalData: React.Dispatch<React.SetStateAction<UnifiedFinanceData>>;
  commitExpenseTransition?: FinanceTransitionCommitter;
  showToast: (msg: string, action?: PaymentHistoryAction) => void;
  onReceiptTransfer?: (draft: ReceiptTransferDraft) => void;
  onClose: () => void;
}

const QuickExpenseModal: React.FC<QuickExpenseModalProps> = ({
  globalData,
  setGlobalData,
  commitExpenseTransition,
  showToast,
  onReceiptTransfer,
  onClose,
}) => {
  const formId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const hasDraft = useRef(false);
  const categoryTouchedRef = useRef(false);
  const walletTouchedRef = useRef(false);
  const defaultWallet = getDefaultExpenseWalletId("Food & Dining", globalData.settings, globalData.wallets);

  const [form, setForm] = useState({
    merchant: "",
    amount: "",
    category: "Food & Dining" as ExpenseCategory | string,
    wallet: defaultWallet,
    date: getLocalToday(),
    alreadyInBalance: false,
    isReimbursable: false,
    reimbursableAmount: "",
    reimbursableFrom: "",
    reimbursableDate: "",
  });
  const [receiptReview, setReceiptReview] = useState<ScanResult | null>(null);
  const [showPaste, setShowPaste] = useState(false);
  const [receiptText, setReceiptText] = useState("");
  const [importNote, setImportNote] = useState("");
  const [saveError, setSaveError] = useState("");

  const { isScanning, failure, retryScan, fileInputRef, handleCapture, stopScanning } = useExpenseScanner({
    showToast,
    globalData,
    onScanStart: () => {
      setReceiptReview(null);
      setSaveError("");
    },
    onScanComplete: (result) => {
      hasDraft.current = true;
      categoryTouchedRef.current = true;
      walletTouchedRef.current = true;
      if (result.review) {
        setReceiptReview(result);
        return;
      }
      setForm(prev => ({ ...prev, ...result }));
    },
  });

  const { handleSaveExpense } = useExpenseActions({
    globalData,
    setGlobalData,
    commitExpenseTransition,
    showToast,
  });

  const customWallets = globalData.settings?.customWallets || [];
  const activeCreditCards = getActiveCreditCards(globalData);
  const today = getLocalToday();
  const [fallbackMonth] = useState(() => getMonthKey(new Date()));
  const creditCardTotals = useMemo(
    () => computeCreditCardTotals(globalData, fallbackMonth),
    [globalData, fallbackMonth]
  );
  const selectedCreditSummary = creditCardTotals.cards.find(item => item.card.id === form.wallet);
  const selectedWalletBalance = !selectedCreditSummary && form.wallet ? parseWalletBalance(globalData.wallets?.[form.wallet]) : undefined;
  const frequentExpenses = useMemo(() => readFrequentExpenses(globalData, today), [globalData, today]);
  const duplicate = findPossibleDuplicateExpense(globalData.library?.expenses || [], form);

  const closePaste = () => {
    setShowPaste(false);
    setReceiptText("");
  };

  const closeModal = () => {
    if (isScanning) stopScanning();
    onClose();
  };

  const createTextDraft = (event: React.FormEvent) => {
    event.preventDefault();
    if (!receiptText.trim()) return;
    const extracted = readReceiptDraft(receiptText);
    const hadDraft = hasDraft.current;
    stopScanning();
    setForm(current => {
      const nextMerchant = current.merchant || extracted.merchant || "";
      const inferred = !categoryTouchedRef.current ? inferKnownExpenseCategory(nextMerchant) : null;
      const nextCategory = inferred ?? current.category;
      const nextWallet =
        inferred && !walletTouchedRef.current
          ? getDefaultExpenseWalletId(nextCategory, globalData.settings, globalData.wallets)
          : current.wallet;
      return {
        ...current,
        merchant: nextMerchant,
        amount: current.amount || extracted.amount || "",
        date: hadDraft ? current.date : extracted.date ?? getLocalToday(),
        category: nextCategory,
        wallet: nextWallet,
      };
    });
    hasDraft.current = true;
    setImportNote(
      extracted.merchant || extracted.amount || extracted.date
        ? "Check the filled details, including the date and wallet, before saving."
        : "No clear expense details found. Enter them manually before saving.",
    );
    closePaste();
    setSaveError("");
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (isScanning) return;
    if (duplicate && !window.confirm("A saved expense has the same merchant, amount, and date. Save this as a separate expense?")) {
      return;
    }
    handleSaveExpense(
      form,
      () => {
        stopScanning();
        onClose();
      },
      () => {
        hasDraft.current = false;
      },
      setSaveError,
    );
  };

  return (
    <Modal
      isOpen={true}
      onClose={showPaste ? closePaste : closeModal}
      ariaLabel={receiptReview ? "Review receipt" : undefined}
      ariaLabelledBy={receiptReview ? undefined : showPaste ? "quick-paste-expense-title" : "quick-expense-form-title"}
      closeOnBackdropClick={false}
      manageFocus
    >
      <div ref={panelRef} className={`${entryDialogStyles.card} max-w-md`}>
        <input type="file" accept="image/*" capture="environment" ref={fileInputRef} onChange={handleCapture} className="hidden" />
        <input type="file" accept="image/*" ref={uploadInputRef} onChange={handleCapture} className="hidden" />

        {receiptReview ? (
          <ReceiptReview
            result={receiptReview}
            onCancel={closeModal}
            onExpense={(result, fee) => {
              setForm(prev => ({
                ...prev,
                merchant: result.merchant,
                amount: String((Math.round(Number(result.amount) * 100) + Math.round(fee * 100)) / 100),
                date: result.date,
                category: result.category,
                wallet: result.wallet,
              }));
              setImportNote(
                fee > 0
                  ? `Includes a ${formatMoney(fee)} transaction fee. Check the total and wallet before saving.`
                  : "Check the details and wallet before saving.",
              );
              setReceiptReview(null);
            }}
            onTransfer={
              onReceiptTransfer
                ? (draft) => {
                    onReceiptTransfer(draft);
                    closeModal();
                  }
                : undefined
            }
          />
        ) : showPaste ? (
          <form onSubmit={createTextDraft} className="space-y-4">
            <h2 id="quick-paste-expense-title" className="text-base font-semibold text-primary">Paste receipt text</h2>
            <p id="quick-receipt-text-help" className="text-sm text-muted">
              Paste the purchase details from a receipt, email, or SMS. Any fields you already filled in stay as they are.
            </p>
            <label htmlFor="quick-receipt-text" className="block text-sm font-medium text-primary">
              Receipt or payment message
            </label>
            <textarea
              id="quick-receipt-text"
              aria-describedby="quick-receipt-text-help"
              rows={5}
              maxLength={8000}
              value={receiptText}
              onChange={event => setReceiptText(event.target.value)}
              className="w-full rounded-xl border border-strong bg-surface-input p-3 text-sm text-primary"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={closePaste} className="min-h-11 rounded-lg px-3 text-sm text-primary hover:bg-fill">
                Back
              </button>
              <button type="submit" disabled={!receiptText.trim()} className="min-h-11 rounded-lg bg-fill-strong px-3 text-sm font-semibold text-primary disabled:opacity-50">
                Use in draft
              </button>
            </div>
          </form>
        ) : (
          <form
            aria-labelledby="quick-expense-form-title"
            onChange={() => {
              hasDraft.current = true;
              setSaveError("");
            }}
            onSubmit={handleSave}
            className="relative"
          >
            <div className={entryDialogStyles.header}>
              <div className="flex min-w-0 items-center gap-3">
                <span className={entryDialogStyles.icon}><Receipt size={18} aria-hidden="true" /></span>
                <h2 id="quick-expense-form-title" className="text-sm font-semibold text-strong">Log Expense</h2>
              </div>
              <button type="button" aria-label="Cancel" onClick={closeModal} className={entryDialogStyles.close}>
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="mb-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isScanning}
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-subtle bg-fill px-3 py-2 text-xs font-medium text-primary transition hover:bg-fill-strong disabled:opacity-50"
              >
                <Camera size={14} aria-hidden="true" className="text-violet-accent" />
                <span>Take photo</span>
              </button>
              <button
                type="button"
                disabled={isScanning}
                onClick={() => uploadInputRef.current?.click()}
                className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-subtle bg-fill px-3 py-2 text-xs font-medium text-primary transition hover:bg-fill-strong disabled:opacity-50"
              >
                <Upload size={14} aria-hidden="true" className="text-muted" />
                <span>Upload image</span>
              </button>
            </div>

            {saveError && <p role="alert" className="mb-3 rounded-lg bg-fill px-3 py-2 text-sm text-primary">{saveError}</p>}
            {importNote && <p role="status" className="mb-3 text-sm text-muted">{importNote}</p>}
            {duplicate && (
              <p role="status" className="mb-3 rounded-lg bg-fill px-3 py-2 text-sm text-primary">
                Possible duplicate. A saved expense has the same merchant, amount, and date.
              </p>
            )}
            {failure && (
              <div className="mb-4 rounded-xl bg-fill px-3 py-2.5 text-sm text-primary">
                <p role="status">{failure.message}</p>
                {failure.canRetry && (
                  <button type="button" onClick={retryScan} className="mt-1 min-h-11 rounded-lg bg-surface px-3 text-xs font-semibold hover:bg-fill-strong">
                    Retry photo
                  </button>
                )}
              </div>
            )}
            {isScanning && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-surface-low/80 backdrop-blur-sm">
                <div className="mb-3 h-1 w-full max-w-[200px] overflow-hidden rounded-full bg-fill-strong">
                  <div className="h-full w-1/2 bg-purple-500 animate-pulse" />
                </div>
                <span className="font-mono text-xs font-bold text-purple-400 animate-pulse">Extracting data...</span>
                <button type="button" onClick={stopScanning} className="mt-3 min-h-11 rounded-lg bg-fill px-3 text-xs font-semibold text-primary hover:bg-fill-strong">
                  Enter manually
                </button>
              </div>
            )}

            <fieldset disabled={isScanning} className="space-y-3">
              {!form.merchant.trim() && !form.amount.trim() && !importNote && frequentExpenses.length > 0 && (
                <div role="group" aria-label="Frequent expenses" className="rounded-2xl bg-fill p-3">
                  <p className="text-xs font-semibold text-primary">Use a frequent expense</p>
                  <p className="mt-1 text-xs text-muted">Tap to fill, then review before saving.</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {frequentExpenses.map(expense => {
                      const walletLabel =
                        customWallets.find(wallet => wallet.id === expense.wallet)?.label ||
                        getAllCreditCards(globalData).find(card => card.id === expense.wallet)?.label ||
                        expense.wallet;
                      return (
                        <button
                          key={expense.key}
                          type="button"
                          aria-label={`Use ${expense.merchant}, ${formatMoney(expense.amount)}, ${walletLabel}`}
                          onClick={() => {
                            hasDraft.current = true;
                            categoryTouchedRef.current = true;
                            walletTouchedRef.current = true;
                            setSaveError("");
                            setForm(current => ({
                              ...current,
                              merchant: expense.merchant,
                              amount: String(expense.amount),
                              category: expense.category,
                              wallet: expense.wallet,
                            }));
                            panelRef.current?.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
                          }}
                          className="privacy-blur min-h-11 min-w-0 rounded-xl border border-subtle bg-surface-elevated p-2 text-left text-xs transition hover:bg-fill-strong"
                        >
                          <span className="block break-words font-semibold text-primary">{expense.merchant}</span>
                          <span className="mt-1 block break-words text-muted">
                            <span className="font-mono">{formatMoney(expense.amount)}</span> · {walletLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 min-w-0">
                  <label htmlFor={`${formId}-amount`} className="mb-1 block text-[10px] font-semibold uppercase text-faint">
                    Amount ({getCurrencySymbol()})
                  </label>
                  <div className="relative">
                    <span aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-lg text-muted">{getCurrencySymbol()}</span>
                    <input
                      id={`${formId}-amount`}
                      type="number"
                      inputMode="decimal"
                      min="0.01"
                      step="0.01"
                      value={form.amount}
                      onChange={e => setForm({ ...form, amount: e.target.value })}
                      placeholder="0.00"
                      className={entryDialogStyles.amount}
                      required
                    />
                  </div>
                </div>
                <div className="col-span-2 min-w-0">
                  <label htmlFor={`${formId}-merchant`} className="mb-1 block text-[10px] font-semibold uppercase text-faint">
                    Merchant / Name
                  </label>
                  <input
                    id={`${formId}-merchant`}
                    type="text"
                    value={form.merchant}
                    onChange={e => {
                      const merchant = e.target.value;
                      const inferred = !categoryTouchedRef.current ? inferKnownExpenseCategory(merchant) : null;
                      setForm(prev => ({
                        ...prev,
                        merchant,
                        ...(inferred
                          ? {
                              category: inferred,
                              wallet: walletTouchedRef.current
                                ? prev.wallet
                                : getDefaultExpenseWalletId(inferred, globalData.settings, globalData.wallets),
                            }
                          : {}),
                      }));
                    }}
                    placeholder="e.g. Starbucks, Laundry..."
                    className="box-border min-h-11 w-full min-w-0 rounded-xl border border-strong bg-surface-input px-3 py-2.5 text-xs text-strong focus:border-blue-500"
                    required
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor={`${formId}-date`} className="mb-1 block text-[10px] font-semibold uppercase text-faint">
                    Date
                  </label>
                  <input
                    id={`${formId}-date`}
                    type="date"
                    value={form.date}
                    required
                    onChange={e => setForm({ ...form, date: e.target.value })}
                    className="box-border min-h-11 w-full min-w-0 appearance-none rounded-xl border border-strong bg-surface-input px-2 py-2.5 text-[11px] text-strong focus:border-emerald-500/50 sm:px-3"
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor={`${formId}-category`} className="mb-1 block text-[10px] font-semibold uppercase text-faint">
                    Category
                  </label>
                  <select
                    id={`${formId}-category`}
                    value={form.category}
                    onChange={e => {
                      const category = e.target.value;
                      categoryTouchedRef.current = true;
                      setForm(prev => ({
                        ...prev,
                        category,
                        wallet: walletTouchedRef.current
                          ? prev.wallet
                          : getDefaultExpenseWalletId(category, globalData.settings, globalData.wallets),
                      }));
                    }}
                    className="box-border min-h-11 w-full min-w-0 rounded-xl border border-strong bg-surface-input px-2 py-2.5 text-[11px] text-strong"
                  >
                    {!EXPENSE_CATEGORIES.includes(form.category as ExpenseCategory) && (
                      <option value={form.category}>{form.category}</option>
                    )}
                    {EXPENSE_CATEGORIES.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2 min-w-0">
                  <label htmlFor={`${formId}-wallet`} className="mb-1 block text-[10px] font-semibold uppercase text-faint">
                    {activeCreditCards.length > 0 ? "Pay With" : "Deduct From"}
                  </label>
                  <select
                    id={`${formId}-wallet`}
                    aria-describedby={`${formId}-wallet-balance`}
                    value={form.wallet}
                    onChange={e => {
                      walletTouchedRef.current = true;
                      setForm({ ...form, wallet: e.target.value });
                    }}
                    className="box-border min-h-11 w-full min-w-0 rounded-xl border border-strong bg-surface-input px-2 py-2.5 text-[11px] font-semibold uppercase text-primary"
                  >
                    {activeCreditCards.length > 0 ? (
                      <>
                        <optgroup label="Cash & Wallets">
                          {customWallets.map(w => (
                            <option key={w.id} value={w.id}>{w.label}</option>
                          ))}
                        </optgroup>
                        <optgroup label="Credit Cards & Pay-Later">
                          {activeCreditCards.map(c => (
                            <option key={c.id} value={c.id}>{c.label}</option>
                          ))}
                        </optgroup>
                      </>
                    ) : (
                      customWallets.map(w => (
                        <option key={w.id} value={w.id}>{w.label}</option>
                      ))
                    )}
                  </select>
                  {selectedCreditSummary ? (
                    <p id={`${formId}-wallet-balance`} aria-live="polite" className={`mt-1 text-xs ${Number(form.amount) > selectedCreditSummary.availableCredit && !form.alreadyInBalance ? "text-warning" : "text-muted"}`}>
                      Owed <span className="privacy-blur font-mono font-semibold">{formatMoney(selectedCreditSummary.balanceOwed)}</span> · Avail <span className="privacy-blur font-mono font-semibold">{formatMoney(selectedCreditSummary.availableCredit)}</span>
                      {!form.alreadyInBalance ? " · Reserves from Safe to Spend" : ""}
                    </p>
                  ) : (
                    <p id={`${formId}-wallet-balance`} aria-live="polite" className="mt-1 text-xs text-muted">
                      Current balance:{" "}
                      <span className="privacy-blur font-mono font-semibold">
                        {selectedWalletBalance?.isValid ? formatMoney(selectedWalletBalance.balance) : "Unavailable"}
                      </span>
                    </p>
                  )}
                </div>
              </div>

              <label className="flex items-start gap-2.5 rounded-xl border border-subtle bg-surface-low p-3 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.alreadyInBalance}
                  onChange={e => setForm(prev => ({ ...prev, alreadyInBalance: e.target.checked }))}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600"
                />
                <span className="min-w-0">
                  <span className="block font-semibold text-primary">Already reflected in my balance</span>
                  <span className="block text-[11px] leading-snug text-muted">
                    Track this expense in spending &amp; budgets without deducting from your wallet again.
                  </span>
                </span>
              </label>

              <SplitExpenseFields
                idPrefix={formId}
                totalAmountStr={form.amount}
                enabled={form.isReimbursable}
                owedAmountStr={form.reimbursableAmount}
                fromStr={form.reimbursableFrom}
                expectedDateStr={form.reimbursableDate}
                onChange={patch => setForm(prev => ({ ...prev, ...patch }))}
              />

              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => setShowPaste(true)}
                className="min-h-11 rounded-lg px-2 text-xs font-medium text-muted hover:bg-fill hover:text-primary"
              >
                Paste receipt text
              </button>

              <button type="submit" className={`${entryDialogStyles.primary} w-full`}>
                <CheckCircle2 size={16} aria-hidden="true" />
                {selectedCreditSummary && !form.alreadyInBalance ? "Save on Card" : "Save Expense"}
              </button>
            </fieldset>
          </form>
        )}
      </div>
    </Modal>
  );
};

export const QuickActionModals: React.FC<QuickActionModalsProps> = ({
  activeModal,
  onClose,
  selectedMonth,
  globalData,
  setGlobalData,
  commitExpenseTransition,
  showToast,
  onReceiptTransfer,
  onAddBill,
  onToggleBillStatus,
  onConfirmPriorBillPayments,
  onAddReceivable,
  onAddShoot,
}) => {
  const customWallets = globalData.settings?.customWallets || [];
  const defaultWallet = globalData.settings?.defaultWallet || customWallets[0]?.id || "main";
  const initialReceivableWallet =
    defaultWallet && customWallets.some(w => w.id === defaultWallet)
      ? defaultWallet
      : customWallets[0]?.id || "main";

  const [newBill, setNewBill] = useState<NewBillForm>({
    name: "",
    amount: "",
    dueDay: "1",
    type: "Bill" as BillType,
    startMonth: selectedMonth,
    endMonth: selectedMonth,
    wallet: defaultWallet,
  });
  const [pendingPriorPayment, setPendingPriorPayment] = useState<{ bill: Bill; month: string } | null>(null);

  const [newReceivable, setNewReceivable] = useState<NewReceivableForm>({
    name: "",
    amount: "",
    category: "Shoot",
    frequency: "By Date",
    biMonthlyDays: [15, 30],
    monthlyDay: 15,
    date: "",
    wallet: initialReceivableWallet,
  });

  const [newShoot, setNewShoot] = useState<NewShootForm>({
    title: "",
    date: "",
    category: "Solo Shoot",
    status: "Confirmed",
  });

  const inflowCategories = globalData.settings?.inflowCategories?.length
    ? globalData.settings.inflowCategories
    : DEFAULT_INFLOW_CATEGORIES;
  const gigCategories = globalData.settings?.gigCategories?.length
    ? globalData.settings.gigCategories
    : DEFAULT_GIG_CATEGORIES;

  const handleBillSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newBill.name.trim();
    const amount = parseFloat(newBill.amount);
    if (!name || !Number.isFinite(amount) || amount <= 0) return;

    const createdBill = onAddBill({
      name,
      amount,
      dueDay: newBill.dueDay,
      type: newBill.type,
      startMonth: newBill.startMonth,
      endMonth: newBill.endMonth,
      wallet: newBill.wallet,
      ...(newBill.type === "Loan / Installment" && newBill.linkedCreditCardId
        ? { linkedCreditCardId: newBill.linkedCreditCardId }
        : {}),
      ...(newBill.type === "Loan / Installment" && newBill.monthlyOverrides && Object.keys(newBill.monthlyOverrides).length > 0
        ? { monthlyOverrides: newBill.monthlyOverrides }
        : {}),
    });
    if (!createdBill) return;

    setNewBill({
      name: "",
      amount: "",
      dueDay: "1",
      type: "Bill",
      startMonth: selectedMonth,
      endMonth: selectedMonth,
      wallet: defaultWallet,
      linkedCreditCardId: "",
      monthlyOverrides: undefined,
    });

    if (
      createdBill.type === "Loan / Installment" &&
      createdBill.startMonth &&
      parseMonthKey(createdBill.startMonth) <= parseMonthKey(getMonthKey(new Date()))
    ) {
      setPendingPriorPayment({ bill: createdBill, month: getMonthKey(new Date()) });
      return;
    }
    onClose();
  };

  const handleReceivableSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amountUnspecified = !newReceivable.amount.trim();
    const amount = roundMoney(Number(newReceivable.amount));
    const monthlyAmount = newReceivable.frequency === "Bi-monthly" ? roundMoney(amount * 2) : amount;
    if (!newReceivable.name.trim() || !Number.isFinite(monthlyAmount) || (!amountUnspecified && monthlyAmount <= 0)) {
      return;
    }
    if (newReceivable.frequency === "Bi-monthly" && !isValidTwiceMonthlySchedule(newReceivable.biMonthlyDays)) {
      alert("Choose two different days for a twice-monthly inflow.");
      return;
    }
    if (newReceivable.frequency === "By Date" && newReceivable.date.trim() && !isValidDateKey(newReceivable.date)) {
      alert("Please enter a valid date for this inflow.");
      return;
    }
    onAddReceivable({
      name: newReceivable.name,
      amount: monthlyAmount,
      amountUnspecified: amountUnspecified || undefined,
      category: newReceivable.category,
      frequency: newReceivable.frequency,
      biMonthlyDays: newReceivable.frequency === "Bi-monthly" ? newReceivable.biMonthlyDays : undefined,
      monthlyDay: newReceivable.frequency === "Monthly" ? newReceivable.monthlyDay : undefined,
      date: newReceivable.frequency === "By Date" ? newReceivable.date : undefined,
      wallet: newReceivable.wallet,
    });
    setNewReceivable({
      name: "",
      amount: "",
      category: "Shoot",
      frequency: "By Date",
      biMonthlyDays: [15, 30],
      monthlyDay: 15,
      date: "",
      wallet: initialReceivableWallet,
    });
    onClose();
  };

  const handleShootSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newShoot.title.trim();
    if (!title) return;
    onAddShoot({
      title,
      date: newShoot.date,
      category: newShoot.category,
      status: newShoot.status,
    });
    setNewShoot({ title: "", date: "", category: "Solo Shoot", status: "Confirmed" });
    onClose();
  };

  if (pendingPriorPayment) {
    return (
      <BillPriorPaymentModal
        pendingPriorPayment={pendingPriorPayment}
        setPendingPriorPayment={(next) => {
          setPendingPriorPayment(next);
          if (!next) onClose();
        }}
        onToggleStatus={onToggleBillStatus}
        onConfirmPriorBillPayments={onConfirmPriorBillPayments}
      />
    );
  }

  if (activeModal === "expense") {
    return (
      <QuickExpenseModal
        globalData={globalData}
        setGlobalData={setGlobalData}
        commitExpenseTransition={commitExpenseTransition}
        showToast={showToast}
        onReceiptTransfer={onReceiptTransfer}
        onClose={onClose}
      />
    );
  }

  if (activeModal === "bill") {
    return (
      <BillAddModal
        newBill={newBill}
        setNewBill={setNewBill}
        customWallets={customWallets}
        creditCards={globalData.library?.creditCards}
        onSubmit={handleBillSubmit}
        onCancel={onClose}
      />
    );
  }

  if (activeModal === "inflow") {
    return (
      <ReceivableAddModal
        startMonth={selectedMonth}
        newReceivable={newReceivable}
        categoriesList={inflowCategories}
        allWallets={customWallets}
        onChange={setNewReceivable}
        onClose={onClose}
        onSubmit={handleReceivableSubmit}
      />
    );
  }

  if (activeModal === "gig") {
    return (
      <ShootAddModal
        newShoot={newShoot}
        setNewShoot={setNewShoot}
        categoriesList={gigCategories}
        onSubmit={handleShootSubmit}
        onCancel={onClose}
      />
    );
  }

  return null;
};
