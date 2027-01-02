import { GuideButton } from "./ContextGuideControls";
import { useTransactionListHeight } from "../hooks/useTransactionListHeight";
import { compareTransactionsNewestFirst, formatTransactionDateTime } from "../utils/transactionDates";
import { formatMoney, getCurrencySymbol, roundMoney } from "../utils/currency";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Camera, ScanLine, Plus, Receipt, Trash2, CheckCircle2, Upload, X, Edit2, Zap, ChevronRight, ChevronDown, BookOpen, History, FileText, Share2, FileSpreadsheet, SlidersHorizontal, AlertTriangle, Users, CreditCard } from "lucide-react";
import { computeCreditCardTotals, getActiveCreditCards, getAllCreditCards } from "../utils/creditCards";
import { evaluateCategoryBudgets } from "../utils/categoryBudgets";
import { getExpenseReimbursementStatus } from "../utils/splitExpense";
import { SplitExpenseFields } from "./SplitExpenseFields";
import { UnifiedFinanceData, Expense, ExpenseCategory, FinanceTransitionCommitter } from "../types/finance";
import { getDefaultExpenseWalletId, parseWalletBalance } from "../utils/financeHelpers";
import { getFinanceAuth } from "../utils/financeAuth";
import {
  evaluateShortcutMeta,
  readShortcutUsage,
  readStoredShortcutMeta,
  resolveShortcutBannerState,
  SHORTCUT_META_EVENT,
  SHORTCUT_META_KEY,
  StoredShortcutMeta,
  writeStoredShortcutMeta,
} from "../utils/shortcutMeta";
import type { PaymentHistoryAction } from "../utils/paymentHistory";
import { readFrequentExpenses } from "../utils/frequentExpenses";
import { expenseMoneyIsLocked, expenseWalletIsLocked, isHistoryOnlyExpense } from "../utils/expenseChanges";
import { getLocalDateKey, isValidDateKey, getMonthKey, parseMonthKey } from "../utils/dateHelpers";
import { useExpenseActions } from "../hooks/useExpenseActions";
import { ReceiptReview } from "./ReceiptReview";
import type { ReceiptTransferDraft } from "./ReceiptReview";
import type { ScanResult } from "../hooks/useExpenseScanner";
import { useExpenseScanner } from "../hooks/useExpenseScanner";
import { QUICK_EXPENSE_HASH } from "../constants/config";
import { findPossibleDuplicateExpense, readReceiptDraft } from "../utils/receiptDraft";
import { inferKnownExpenseCategory } from "../utils/notesImport";
import { Modal } from "./ui/Modal";
import { entryDialogStyles } from "./ui/dialogStyles";

const EXPENSE_CATEGORIES: ExpenseCategory[] = ["Food & Dining", "Transport", "Utilities", "Laundry & Home", "Shopping", "Other"];

const expenseEntryCardClass = "flex min-w-0 flex-col items-start gap-2 rounded-2xl border border-subtle bg-surface-elevated p-3 text-left hover:bg-fill sm:p-4";

interface ExpensesTabProps {
  globalData: UnifiedFinanceData;
  selectedMonth?: string;
  setGlobalData: React.Dispatch<React.SetStateAction<UnifiedFinanceData>>;
  commitExpenseTransition?: FinanceTransitionCommitter;
  showToast: (msg: string, action?: PaymentHistoryAction) => void;
  walletLabels?: Record<string, string>;
  onReceiptTransfer?: (draft: ReceiptTransferDraft) => void;
  onOpenLedger?: () => void;
  onOpenTransactionHistory?: () => void;
  onOpenCategoryBudgets?: () => void;
  onOpenQuickExpenseSetup?: () => void;
  onImportNotes?: () => void;
  onImportCsv?: () => void;
  onExportNotes?: () => void;
}

const getLocalToday = () => getLocalDateKey();

export const ExpensesTab: React.FC<ExpensesTabProps> = ({
  globalData,
  setGlobalData,
  commitExpenseTransition,
  showToast,
  onReceiptTransfer,
  onOpenLedger,
  onOpenTransactionHistory,
  onOpenCategoryBudgets,
  onOpenQuickExpenseSetup,
  onImportNotes,
  onImportCsv,
  onExportNotes,
  selectedMonth: selectedMonthProp
}) => {
  const [defaultMonth] = useState(() => getMonthKey(new Date()));
  const selectedMonth = selectedMonthProp ?? defaultMonth;
  const expenseLayoutRef = useRef<HTMLDivElement>(null);
  const expenseListRef = useRef<HTMLDivElement>(null);
  const expenseListHeight = useTransactionListHeight(expenseLayoutRef, expenseListRef, "page");
  const expenseFormId = useId();
  const auth = getFinanceAuth();
  const shortcutOwner = auth.key;
  const hasShortcutSession = Boolean(auth.headers["X-Finance-Session"]);
  const [shortcutMeta, setShortcutMeta] = useState<StoredShortcutMeta | null>(() => readStoredShortcutMeta(shortcutOwner));
  const [renderedAt] = useState(() => Date.now());
  const [showForm, setShowForm] = useState(false);
  const [receiptReview, setReceiptReview] = useState<ScanResult | null>(null);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [editingRevision, setEditingRevision] = useState<string | null>(null);
  const [showScanOptions, setShowScanOptions] = useState(false);
  const [showPaste, setShowPaste] = useState(false);
  const [receiptText, setReceiptText] = useState("");
  const [importNote, setImportNote] = useState("");
  const [saveError, setSaveError] = useState("");
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [quickEntryCount, setQuickEntryCount] = useState(0);
  const expensePanelRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    const syncMeta = () => setShortcutMeta(readStoredShortcutMeta(shortcutOwner));
    syncMeta();
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === SHORTCUT_META_KEY) syncMeta();
    };
    window.addEventListener(SHORTCUT_META_EVENT, syncMeta);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SHORTCUT_META_EVENT, syncMeta);
      window.removeEventListener("storage", onStorage);
    };
  }, [shortcutOwner]);

  useEffect(() => {
    if (!onOpenQuickExpenseSetup || !shortcutOwner || !hasShortcutSession) return;
    const existingMeta = readStoredShortcutMeta(shortcutOwner);
    if (existingMeta?.setupCompleted || existingMeta?.expiresAt) return;
    const currentAuth = getFinanceAuth();
    if (!currentAuth.headers["X-Finance-Session"]) return;
    const controller = new AbortController();
    fetch("/api/quick-expense", {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
      headers: { ...currentAuth.headers, "X-Finance-Shortcut": "1" },
    })
      .then(res => (res.ok ? res.json() : null))
      .then(result => {
        if (!result || controller.signal.aborted || getFinanceAuth().key !== currentAuth.key) return;
        if (result.connected && typeof result.expiresAt === "number") {
          const latest = readStoredShortcutMeta(currentAuth.key);
          const nextMeta: StoredShortcutMeta = {
            ...latest,
            owner: currentAuth.key,
            expiresAt: result.expiresAt,
            walletSelection: result.walletSelection,
            setupCompleted: true,
          };
          writeStoredShortcutMeta(nextMeta);
          setShortcutMeta(nextMeta);
        }
      })
      .catch(() => { /* ignore background status check failure */ });
    return () => controller.abort();
  }, [onOpenQuickExpenseSetup, shortcutOwner, hasShortcutSession]);

  useEffect(() => {
    const openQuickExpense = () => {
      const { hash, pathname, search } = window.location;
      if (hash !== QUICK_EXPENSE_HASH) return;
      // Consume the request after this screen mounts, so sign-in can finish first.
      window.history.replaceState(window.history.state, "", pathname + search);
      if (!hasDraft.current) {
        setForm(current => ({ ...current, wallet: defaultWallet, date: getLocalToday() }));
      }
      setShowScanOptions(false);
      setShowForm(true);
      setQuickEntryCount(count => count + 1);
    };
    openQuickExpense();
    window.addEventListener("hashchange", openQuickExpense);
    return () => window.removeEventListener("hashchange", openQuickExpense);
  }, [defaultWallet]);

  useEffect(() => {
    if (showForm) {
      expensePanelRef.current?.closest<HTMLElement>('[role="dialog"]')?.focus();
    }
  }, [showForm, showPaste, quickEntryCount, receiptReview]);

  const { isScanning, failure, retryScan, fileInputRef, handleCapture, stopScanning } = useExpenseScanner({
    showToast,
    globalData,
    onScanStart: () => { setReceiptReview(null); setSaveError(""); setShowForm(true); },
    onScanComplete: (result) => {
      hasDraft.current = true;
      categoryTouchedRef.current = true;
      walletTouchedRef.current = true;
      if (result.review) { setReceiptReview(result); return; }
      setForm(prev => ({ ...prev, ...result }));
    },
  });

  const {
    handleSaveExpense,
    handleDeleteExpense,
    handleEditExpense,
  } = useExpenseActions({
    globalData,
    setGlobalData,
    commitExpenseTransition,
    showToast,
  });

  const closePaste = () => {
    setShowPaste(false);
    setReceiptText("");
  };

  const resetDraft = () => {
    hasDraft.current = false;
    categoryTouchedRef.current = false;
    walletTouchedRef.current = false;
    setReceiptReview(null);
    setEditingExpense(null);
    setEditingRevision(null);
    setImportNote("");
    setForm({
      merchant: "",
      amount: "",
      category: "Food & Dining",
      wallet: defaultWallet,
      date: getLocalToday(),
      alreadyInBalance: false,
      isReimbursable: false,
      reimbursableAmount: "",
      reimbursableFrom: "",
      reimbursableDate: "",
    });
  };

  const closeExpense = () => {
    if (isScanning) stopScanning();
    closePaste();
    resetDraft();
    setSaveError("");
    setShowForm(false);
  };

  const openExpenseEdit = (expense: Expense) => {
    stopScanning();
    closePaste();
    setImportNote("");
    setSaveError("");
    setEditingExpense({ ...expense });
    setEditingRevision(globalData.expenseRevisions?.[expense.id] ?? null);
    setForm({
      merchant: expense.merchant,
      amount: String(expense.amount),
      category: expense.category,
      wallet: expense.creditCardId || expense.wallet,
      date: expense.date,
      alreadyInBalance: isHistoryOnlyExpense(expense),
      isReimbursable: false,
      reimbursableAmount: "",
      reimbursableFrom: "",
      reimbursableDate: "",
    });
    hasDraft.current = true;
    categoryTouchedRef.current = true;
    walletTouchedRef.current = true;
    setShowForm(true);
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
        inferred && !walletTouchedRef.current && !editingExpense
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
    setImportNote(extracted.merchant || extracted.amount || extracted.date
      ? "Check the filled details, including the date and wallet, before saving."
      : "No clear expense details found. Enter them manually before saving.");
    closePaste();
    setSaveError("");
  };

  const today = getLocalToday();
  const frequentExpenses = useMemo(() => readFrequentExpenses(globalData, today), [globalData, today]);
  const expenses = [...(globalData.library?.expenses || [])].sort(compareTransactionsNewestFirst);
  const duplicate = showForm ? findPossibleDuplicateExpense(expenses.filter(expense => expense.id !== editingExpense?.id), form) : undefined;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (isScanning) return;
    if (duplicate && !window.confirm(editingExpense
      ? "Another saved expense has the same merchant, amount, and date. Save these changes anyway?"
      : "A saved expense has the same merchant, amount, and date. Save this as a separate expense?")) return;
    if (editingExpense) {
      handleEditExpense(editingExpense, form, closeExpense, setSaveError, editingRevision);
      return;
    }

    handleSaveExpense(
      form,
      () => { stopScanning(); setShowForm(false); },
      resetDraft,
      setSaveError
    );
  };

  const handleDelete = (exp: Expense) => {
    handleDeleteExpense(exp);
  };

  const customWallets = globalData.settings?.customWallets || [];
  const allCreditCards = getAllCreditCards(globalData);
  const activeCreditCards = getActiveCreditCards(globalData);
  const creditCardTotals = useMemo(
    () => computeCreditCardTotals(globalData, selectedMonth),
    [globalData, selectedMonth]
  );

  const allWallets = customWallets || [];
  const selectedCreditSummary = creditCardTotals.cards.find(item => item.card.id === form.wallet);
  const selectedCardObj = allCreditCards.find(c => c.id === form.wallet);
  const selectedWalletBalance = !selectedCardObj && form.wallet ? parseWalletBalance(globalData.wallets?.[form.wallet]) : undefined;
  const resolveAccountLabel = (id: string) =>
    allWallets.find(wallet => wallet.id === id)?.label ||
    allCreditCards.find(card => card.id === id)?.label ||
    globalData.settings?.archivedWallets?.find(wallet => wallet.id === id)?.label ||
    globalData.settings?.walletLabels?.[id] ||
    id;
  const moneyLocked = Boolean(editingExpense && expenseMoneyIsLocked(editingExpense));
  const walletLocked = Boolean(editingExpense && expenseWalletIsLocked(editingExpense));
  const editingHistoryOnly = Boolean(editingExpense && isHistoryOnlyExpense(editingExpense));
  const originalAccountId = editingExpense ? (editingExpense.creditCardId || editingExpense.wallet) : "";
  const originalWalletLabel = editingExpense ? resolveAccountLabel(originalAccountId) : "";

  const manualTxs = globalData.library.manualTransactions ?? [];
  const manualIdCounts = new Map<string, number>();
  for (const tx of manualTxs) {
    if (tx?.id) manualIdCounts.set(tx.id, (manualIdCounts.get(tx.id) ?? 0) + 1);
  }
  const uniqueManualTxs = manualTxs.filter(tx => tx?.id && manualIdCounts.get(tx.id) === 1);
  const transferFees = uniqueManualTxs.filter(tx => tx.type === 'transfer' &&
    typeof tx.transferFee === 'number' && Number.isFinite(tx.transferFee) && tx.transferFee > 0);
  const manualExpenses = uniqueManualTxs.filter(tx => tx.type === 'expense' &&
    typeof tx.amount === 'number' && Number.isFinite(tx.amount) && tx.amount > 0);
  const feeTotal = roundMoney(transferFees.reduce((sum, tx) => sum + tx.transferFee!, 0));
  const manualExpenseTotal = roundMoney(manualExpenses.reduce((sum, tx) => sum + tx.amount, 0));
  const totalSpent = roundMoney(expenses.reduce((total, expense) => total + expense.amount, 0) + manualExpenseTotal + feeTotal);
  const month = parseMonthKey(selectedMonth);
  const monthPrefix = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-`;
  const monthExpenses = expenses.filter(expense => expense.date.startsWith(monthPrefix));
  const monthManualExpenses = manualExpenses.filter(tx => tx.date.startsWith(monthPrefix));
  const monthManualExpenseTotal = roundMoney(monthManualExpenses.reduce((sum, tx) => sum + tx.amount, 0));
  const monthFeeTransactions = transferFees.filter(tx => tx.date.startsWith(monthPrefix));
  const monthFeeTotal = roundMoney(monthFeeTransactions.reduce((sum, tx) => sum + tx.transferFee!, 0));
  const monthTotal = roundMoney(
    monthExpenses.reduce((total, expense) => total + expense.amount, 0) +
    monthManualExpenseTotal +
    monthFeeTotal
  );

  const shortcutState = evaluateShortcutMeta(shortcutMeta, undefined, renderedAt);
  const shortcutUsage = useMemo(() => readShortcutUsage(globalData), [globalData]);
  const shortcutBanner = resolveShortcutBannerState(shortcutState, shortcutMeta, shortcutUsage, renderedAt);
  const showQuickExpenseBanner = Boolean(onOpenQuickExpenseSetup) && shortcutBanner.visible;
  const categoryBudgets = useMemo(
    () => evaluateCategoryBudgets(globalData, selectedMonth),
    [globalData, selectedMonth]
  );

  const handleDismissShortcutBanner = () => {
    const ownerKey = shortcutOwner || "default";
    const latest = readStoredShortcutMeta(ownerKey);
    const nextMeta: StoredShortcutMeta = {
      ...latest,
      owner: ownerKey,
      bannerDismissedAt: Date.now(),
      bannerDismissedStatus: shortcutBanner.mode,
    };
    writeStoredShortcutMeta(nextMeta);
    setShortcutMeta(nextMeta);
  };

  return (
    <>
      <div data-guide-screen="expenses" ref={expenseLayoutRef} className="space-y-5 sm:space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]">
      <GuideButton screen="expenses" name="Expenses" inPageHeader />

        {showQuickExpenseBanner && (
          <div
            role="region"
            aria-label="Quick Expense shortcut reminder"
            className={`flex w-full items-center gap-2 rounded-2xl border pr-2 shadow-sm transition ${
              shortcutBanner.mode === "expired"
                ? "border-rose-500/30 bg-rose-500/10"
                : shortcutBanner.mode === "expiring-soon"
                  ? "border-amber-500/30 bg-amber-500/10"
                  : "border-blue-500/25 bg-blue-500/10"
            }`}
          >
            <button
              type="button"
              onClick={onOpenQuickExpenseSetup}
              className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-2xl py-3 pl-4 pr-1 text-left transition hover:brightness-95 dark:hover:brightness-110"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span
                  className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${
                    shortcutBanner.mode === "expired"
                      ? "bg-rose-500/15 text-rose-500"
                      : shortcutBanner.mode === "expiring-soon"
                        ? "bg-amber-500/15 text-amber-500"
                        : "bg-blue-600 text-white"
                  }`}
                >
                  <Zap size={16} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-strong">
                    {shortcutBanner.mode === "expired"
                      ? "Renew Quick Expense"
                      : shortcutBanner.mode === "expiring-soon"
                        ? `Quick Expense expires in ${shortcutState.daysLeft} ${shortcutState.daysLeft === 1 ? "day" : "days"}`
                        : shortcutBanner.mode === "update-available"
                          ? "Update Quick Expense Shortcut"
                          : shortcutBanner.mode === "unused"
                            ? "Try your Quick Expense Shortcut"
                            : "Set up Quick Expense"}
                  </span>
                  <span className="block text-xs text-muted">
                    {shortcutBanner.mode === "expired"
                      ? "Your shortcut key expired. Tap to set up a fresh 90-day key."
                      : shortcutBanner.mode === "expiring-soon"
                        ? "Tap to renew for 90 days—your existing shortcut key keeps working."
                        : shortcutBanner.mode === "update-available"
                          ? "A new 3-in-1 iPhone Shortcut (Expense, Transfer & Add Money) is available. Tap to install."
                          : shortcutBanner.mode === "unused"
                            ? shortcutBanner.daysSinceLastUse !== null
                              ? `Not used in ${shortcutBanner.daysSinceLastUse} days. Tap to check your iPhone trigger or refresh wallets.`
                              : "No shortcut entries logged yet. Tap to finish setup or check your iPhone trigger."
                            : "Log expenses, transfers, or added money in 1 tap from your iPhone."}
                  </span>
                </span>
              </span>
              <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted" />
            </button>
            <button
              type="button"
              onClick={handleDismissShortcutBanner}
              aria-label="Dismiss Quick Expense reminder"
              title="Close (reminds again later if unused)"
              className="grid size-9 shrink-0 place-items-center rounded-xl text-muted transition hover:bg-fill hover:text-primary"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        )}

        <section aria-labelledby="expenses-month" className="rounded-2xl border border-subtle bg-surface-elevated p-4 shadow-sm sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="expenses-month" className="text-sm font-semibold text-muted">{selectedMonth} Spending</h2>
              <p className="privacy-blur mt-1 break-words font-mono text-2xl font-bold text-strong">{formatMoney(monthTotal)}</p>
              <p className="mt-1 text-xs text-muted">
                {monthExpenses.length} {monthExpenses.length === 1 ? "expense" : "expenses"}
                {monthManualExpenses.length > 0 ? ` · ${monthManualExpenses.length} ${monthManualExpenses.length === 1 ? "adjustment" : "adjustments"}` : ""}
                {monthFeeTransactions.length > 0 ? ` · ${monthFeeTransactions.length} transfer ${monthFeeTransactions.length === 1 ? "fee" : "fees"}` : ""}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {onOpenCategoryBudgets && (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={onOpenCategoryBudgets}
                  className="relative inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-fill px-2.5 py-2 text-xs font-medium text-primary transition hover:bg-fill-strong"
                >
                  <SlidersHorizontal size={13} className={categoryBudgets.overCount > 0 ? "text-rose-400" : categoryBudgets.warningCount > 0 ? "text-amber-400" : "text-blue-400"} aria-hidden="true" />
                  <span>Limits</span>
                  {(categoryBudgets.overCount > 0 || categoryBudgets.warningCount > 0) && (
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${categoryBudgets.overCount > 0 ? "bg-rose-500" : "bg-amber-500"}`}
                    />
                  )}
                </button>
              )}
              {onOpenLedger && (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={onOpenLedger}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-fill px-3 py-2 text-xs font-medium text-primary transition hover:bg-fill-strong"
                >
                  <BookOpen size={13} className="text-purple-400" aria-hidden="true" />
                  <span>Ledger</span>
                </button>
              )}
            </div>
          </div>
          {categoryBudgets.alerts.length > 0 && (
            <div
              role="region"
              aria-label="Category budget alerts"
              className="mt-3 space-y-2 border-t border-subtle pt-3"
            >
              {categoryBudgets.alerts.slice(0, 3).map(alert => {
                const isOver = alert.status === "over";
                return (
                  <button
                    key={alert.category}
                    type="button"
                    disabled={!onOpenCategoryBudgets}
                    onClick={onOpenCategoryBudgets}
                    className={`block w-full rounded-xl border px-3 py-2 text-left transition ${
                      isOver
                        ? "border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/15"
                        : "border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/15"
                    } disabled:cursor-default`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className={`flex min-w-0 items-center gap-1.5 font-semibold ${isOver ? "text-negative" : "text-warning"}`}>
                        <AlertTriangle size={12} aria-hidden="true" className="shrink-0" />
                        <span className="truncate">{alert.category}</span>
                      </span>
                      <span className="privacy-blur shrink-0 font-mono text-[11px] text-primary">
                        {formatMoney(alert.spent)} / {formatMoney(alert.limit)}
                      </span>
                    </div>
                    <div aria-hidden="true" className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-fill">
                      <div
                        className={`h-full rounded-full ${isOver ? "bg-rose-500" : "bg-amber-500"}`}
                        style={{ width: `${Math.min(100, alert.percent)}%` }}
                      />
                    </div>
                    <p className={`privacy-blur mt-1 text-[11px] ${isOver ? "text-negative" : "text-warning"}`}>
                      {isOver
                        ? `${formatMoney(alert.overBy)} over your ${selectedMonth} limit`
                        : `${alert.percent}% used · ${formatMoney(alert.remaining)} left`}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section id="expense-entry" aria-labelledby="expense-entry-title" tabIndex={-1} className="scroll-mt-4 rounded-2xl border border-subtle bg-surface p-4 sm:p-5">
          <h2 id="expense-entry-title" className="mb-3 text-sm font-semibold text-primary">Add an expense</h2>
          <input type="file" accept="image/*" capture="environment" ref={fileInputRef} onChange={handleCapture} className="hidden" />
          <input type="file" accept="image/*" ref={uploadInputRef} onChange={handleCapture} className="hidden" />
          <div className="grid grid-cols-2 gap-3">
            <button data-guide-interactive="open" data-guide-target="scan" type="button" aria-haspopup="dialog" disabled={isScanning} onClick={() => setShowScanOptions(true)} className={expenseEntryCardClass}>
              <span className="scanner-icon flex size-9 items-center justify-center rounded-xl border text-violet-accent"><ScanLine size={18} aria-hidden="true" /></span>
              <span className="text-sm font-semibold text-primary">Scan</span>
              <span className="text-xs text-muted">Photo or screenshot</span>
            </button>
            <button data-guide-interactive="open" data-guide-target="manual" type="button" aria-haspopup="dialog" onClick={() => setShowForm(true)} className={expenseEntryCardClass}>
              <span className="flex size-9 items-center justify-center rounded-xl bg-fill text-muted"><Plus size={18} aria-hidden="true" /></span>
              <span className="text-sm font-semibold text-primary">Manual</span>
              <span className="text-xs text-muted">Type or paste details</span>
            </button>
          </div>
          {(onImportNotes || onImportCsv || onExportNotes) && (
            <details className="group mt-3 rounded-xl border border-subtle bg-surface-sunken">
              <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-muted transition hover:text-primary [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-2 min-w-0">
                  <FileSpreadsheet size={13} aria-hidden="true" className="shrink-0 text-blue-400" />
                  <span className="truncate">Import or export expenses</span>
                  <span className="hidden text-[11px] text-faint sm:inline">· CSV, Notes</span>
                </span>
                <ChevronDown size={14} aria-hidden="true" className="shrink-0 text-muted transition group-open:rotate-180" />
              </summary>
              <div className="flex flex-wrap gap-2 border-t border-subtle p-2.5">
                {onImportCsv && (
                  <button type="button" onClick={onImportCsv} aria-label="Import bank or e-wallet CSV" className="min-h-10 flex-1 min-w-[110px] rounded-xl border border-subtle bg-fill px-3 py-2 text-xs font-semibold text-primary transition hover:bg-fill-strong flex items-center justify-center gap-1.5">
                    <FileSpreadsheet size={13} aria-hidden="true" /> Import CSV
                  </button>
                )}
                {onImportNotes && (
                  <button type="button" onClick={onImportNotes} aria-label="Import expenses from Notes" className="min-h-10 flex-1 min-w-[110px] rounded-xl border border-subtle bg-fill px-3 py-2 text-xs font-semibold text-primary transition hover:bg-fill-strong flex items-center justify-center gap-1.5">
                    <FileText size={13} aria-hidden="true" /> Import Notes
                  </button>
                )}
                {onExportNotes && (
                  <button type="button" onClick={onExportNotes} aria-label="Export expenses to Notes" className="min-h-10 flex-1 min-w-[110px] rounded-xl border border-subtle bg-fill px-3 py-2 text-xs font-semibold text-primary transition hover:bg-fill-strong flex items-center justify-center gap-1.5">
                    <Share2 size={13} aria-hidden="true" /> Export Notes
                  </button>
                )}
              </div>
            </details>
          )}
        </section>

        {/* Recent Expenses Ledger */}
        <div className="rounded-2xl bg-surface p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="min-w-0">
              <h2 data-guide-target="recent-expenses" className="text-sm font-semibold text-primary">Recent Transactions</h2>
              <span className="privacy-blur text-[11px] text-muted">All time: {formatMoney(totalSpent)}</span>
            </div>
            {onOpenTransactionHistory && (
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={onOpenTransactionHistory}
                className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg bg-fill px-3 text-xs font-semibold text-primary transition hover:bg-fill-strong"
              >
                <History size={13} className="text-purple-400" aria-hidden="true" />
                <span>History</span>
              </button>
            )}
          </div>

          <div ref={expenseListRef} role="region" aria-label="Recent expenses" tabIndex={0}
            style={{ height: expenseListHeight ?? "40dvh" }}
            className="overflow-y-auto overscroll-contain rounded-xl bg-surface-low divide-y divide-subtle">
            {expenses.length === 0 ? (
              <div className="py-8 text-center text-faint text-xs italic">No expenses yet.</div>
            ) : (
              expenses.map(exp => {
                // Format the raw YYYY-MM-DD date into a cleaner format (e.g., "Sep 16, 2026")
                const formattedDate = formatTransactionDateTime(exp.date, exp.loggedAt);
                const reimbursement = getExpenseReimbursementStatus(globalData, exp);

                return (
                  <div key={exp.id} className="group flex flex-wrap items-center justify-between px-3 py-2.5 transition-colors hover:bg-surface-high">
                    <div className="flex items-center gap-3.5 overflow-hidden flex-1 pr-2">
                      <div className="w-9 h-9 rounded-full bg-fill border border-strong flex items-center justify-center shrink-0 text-muted">
                        {exp.creditCardId ? <CreditCard size={15} className="text-blue-400" /> : <Receipt size={15} />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="privacy-blur text-[13px] font-semibold text-strong truncate">{exp.merchant}</div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-muted mt-1">
                          <span className="truncate text-muted">{exp.category}</span>
                          <span className="privacy-blur truncate text-muted before:mr-1 before:content-['·']">{resolveAccountLabel(exp.creditCardId || exp.wallet)}</span>
                          {isHistoryOnlyExpense(exp) && (
                            <span className="rounded-md bg-fill px-1.5 py-0.5 text-[9px] font-medium text-muted">
                              Balance unchanged
                            </span>
                          )}
                        </div>
                        {reimbursement && (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span
                              className={`privacy-blur inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold ${
                                reimbursement.isFullyReimbursed ? "chip-emerald" : "chip-blue"
                              }`}
                            >
                              <Users size={9} aria-hidden="true" className="shrink-0" />
                              {reimbursement.isFullyReimbursed
                                ? `Reimbursed ${formatMoney(reimbursement.expected)}`
                                : reimbursement.collected > 0
                                  ? `${formatMoney(reimbursement.remaining)} left owed`
                                  : `Owed ${formatMoney(reimbursement.expected)}${exp.reimbursableFrom ? ` (${exp.reimbursableFrom})` : ""}`}
                            </span>
                            {reimbursement.yourShare > 0 && (
                              <span className="privacy-blur text-faint">
                                Your share {formatMoney(reimbursement.yourShare)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col items-end shrink-0 ml-2">
                      <div className="flex items-center gap-2">
                        <span className="privacy-blur text-[13px] font-bold font-mono text-strong">{formatMoney(-exp.amount)}</span>
                        <button type="button" onClick={() => openExpenseEdit(exp)} aria-label={`Edit expense at ${exp.merchant}`} className="min-h-9 min-w-9 rounded-lg bg-fill p-2 text-muted transition hover:bg-fill-strong hover:text-primary">
                          <Edit2 size={13} />
                        </button>
                        <button type="button" onClick={() => handleDelete(exp)} aria-label="Delete expense" className="text-faint hover:text-rose-400 transition p-1 bg-inverse/[0.03] hover:bg-rose-500/10 rounded-lg">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                    <span className="basis-full pr-[30px] text-[10px] text-faint font-medium mt-1 text-right">{formattedDate}</span>
                  </div>
                );
              })
            )}
          </div>
        </div>

      </div>
      <Modal isOpen={showScanOptions} onClose={() => setShowScanOptions(false)} ariaLabel="Scan receipt" manageFocus>
        <div className="w-full max-w-md space-y-3 rounded-2xl border border-subtle bg-surface-modal p-4 shadow-xl sm:p-5">
          <h2 className="text-base font-semibold text-primary">Scan receipt</h2>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" aria-labelledby="scan-camera-title" aria-describedby="scan-camera-description" onClick={() => { setShowScanOptions(false); fileInputRef.current?.click(); }} className={expenseEntryCardClass}>
              <span className="scanner-icon flex size-9 items-center justify-center rounded-xl border text-violet-accent"><Camera size={18} aria-hidden="true" /></span>
              <span id="scan-camera-title" className="text-sm font-semibold text-primary">Take a photo</span>
              <span id="scan-camera-description" className="text-xs text-muted">Use your camera.</span>
            </button>
            <button type="button" aria-labelledby="scan-upload-title" aria-describedby="scan-upload-description" onClick={() => { setShowScanOptions(false); uploadInputRef.current?.click(); }} className={expenseEntryCardClass}>
              <span className="flex size-9 items-center justify-center rounded-xl bg-fill text-muted"><Upload size={18} aria-hidden="true" /></span>
              <span id="scan-upload-title" className="text-sm font-semibold text-primary">Upload an image</span>
              <span id="scan-upload-description" className="text-xs text-muted">Choose a saved receipt or screenshot.</span>
            </button>
          </div>
          <button type="button" onClick={() => setShowScanOptions(false)} className="min-h-11 w-full rounded-lg px-3 text-sm text-muted hover:bg-fill">Cancel</button>
        </div>
      </Modal>

      <Modal
        isOpen={showForm}
        onClose={showPaste ? closePaste : closeExpense}
        ariaLabel={receiptReview ? "Review receipt" : undefined}
        ariaLabelledBy={receiptReview ? undefined : showPaste ? "paste-expense-title" : "expense-form-title"}
        closeOnBackdropClick={false}
        manageFocus
      >
        <div ref={expensePanelRef} className={`${entryDialogStyles.card} max-w-md`}>
          {receiptReview ? <ReceiptReview result={receiptReview} onCancel={closeExpense}
            onExpense={(result, fee) => {
              setForm(prev => ({
                ...prev,
                merchant: result.merchant,
                amount: String((Math.round(Number(result.amount) * 100) + Math.round(fee * 100)) / 100),
                date: result.date,
                category: result.category,
                wallet: result.wallet,
              }));
              setImportNote(fee > 0 ? `Includes a ${formatMoney(fee)} transaction fee. Check the total and wallet before saving.` : 'Check the details and wallet before saving.');
              setReceiptReview(null);
            }} onTransfer={onReceiptTransfer ? draft => { onReceiptTransfer(draft); closeExpense(); } : undefined} /> : showPaste ? (
            <form onSubmit={createTextDraft} className="space-y-4">
              <h2 id="paste-expense-title" className="text-base font-semibold text-primary">Paste receipt text</h2>
              <p id="receipt-text-help" className="text-sm text-muted">Paste the purchase details from a receipt, email, or SMS. Any fields you already filled in stay as they are.</p>
              <label htmlFor="receipt-text" className="block text-sm font-medium text-primary">Receipt or payment message</label>
              <textarea id="receipt-text" aria-describedby="receipt-text-help" rows={5} maxLength={8000} value={receiptText} onChange={event => setReceiptText(event.target.value)} className="w-full rounded-xl border border-strong bg-surface-input p-3 text-sm text-primary" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={closePaste} className="min-h-11 rounded-lg px-3 text-sm text-primary hover:bg-fill">Back</button>
                <button type="submit" disabled={!receiptText.trim()} className="min-h-11 rounded-lg bg-fill-strong px-3 text-sm font-semibold text-primary disabled:opacity-50">Use in draft</button>
              </div>
            </form>
          ) : (
            <form aria-labelledby="expense-form-title" onChange={() => { hasDraft.current = true; setSaveError(""); }} onSubmit={handleSave} className="relative">
              <div className={entryDialogStyles.header}>
                <div className="flex min-w-0 items-center gap-3">
                  <span className={entryDialogStyles.icon}><Receipt size={18} aria-hidden="true" /></span>
                  <h2 id="expense-form-title" className="text-sm font-semibold text-strong">{editingExpense ? "Edit Expense" : "Log Expense"}</h2>
                </div>
                <button type="button" aria-label="Cancel" onClick={closeExpense} className={entryDialogStyles.close}><X size={18} aria-hidden="true" /></button>
              </div>

              {editingExpense && <p className="mb-3 text-xs text-muted">{editingHistoryOnly
                ? "Logged as already reflected in your balance — updating the amount or wallet won’t change your wallet balances."
                : moneyLocked
                  ? "This entry has a separate wallet deduction. You can update its details or wallet; amount changes need review."
                  : "Saving adjusts only the difference in your wallets. You can undo the change from Payment history."}</p>}
              {saveError && <p role="alert" className="mb-3 rounded-lg bg-fill px-3 py-2 text-sm text-primary">{saveError}</p>}
              {importNote && <p role="status" className="mb-3 text-sm text-muted">{importNote}</p>}
              {duplicate && <p role="status" className="mb-3 rounded-lg bg-fill px-3 py-2 text-sm text-primary">Possible duplicate. A saved expense has the same merchant, amount, and date.</p>}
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
                <div className="absolute inset-0 z-10 bg-surface-low/80 backdrop-blur-sm flex flex-col items-center justify-center">
                  <div className="w-full max-w-[200px] h-1 bg-fill-strong rounded-full overflow-hidden mb-3">
                    <div className="h-full bg-purple-500 w-1/2 animate-[pulse_1s_ease-in-out_infinite]" style={{ animation: 'scan 1.5s infinite linear' }} />
                  </div>
                  <span className="text-xs font-mono text-purple-400 font-bold animate-pulse">Extracting data...</span>
                  <button type="button" onClick={stopScanning} className="mt-3 min-h-11 rounded-lg bg-fill px-3 text-xs font-semibold text-primary hover:bg-fill-strong">
                    Enter manually
                  </button>
                  <style>{`@keyframes scan { 0% { transform: translateX(-100%); } 100% { transform: translateX(200%); } }`}</style>
                </div>
              )}

              <fieldset disabled={isScanning} className="space-y-3">
                {!editingExpense && !form.merchant.trim() && !form.amount.trim() && !importNote && frequentExpenses.length > 0 && <div role="group" aria-label="Frequent expenses" className="rounded-2xl bg-fill p-3">
                  <p className="text-xs font-semibold text-primary">Use a frequent expense</p>
                  <p className="mt-1 text-xs text-muted">Tap to fill, then review before saving.</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">{frequentExpenses.map(expense => {
                    const walletLabel = resolveAccountLabel(expense.wallet);
                    return <button key={expense.key} type="button" aria-label={`Use ${expense.merchant}, ${formatMoney(expense.amount)}, ${walletLabel}`} onClick={() => {
                      hasDraft.current = true; categoryTouchedRef.current = true; walletTouchedRef.current = true; setSaveError("");
                      setForm(current => ({ ...current, merchant: expense.merchant, amount: String(expense.amount), category: expense.category, wallet: expense.wallet }));
                      expensePanelRef.current?.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
                    }} className="privacy-blur min-h-11 min-w-0 rounded-xl border border-subtle bg-surface-elevated p-2 text-left text-xs transition hover:bg-fill-strong">
                      <span className="block break-words font-semibold text-primary">{expense.merchant}</span>
                      <span className="mt-1 block break-words text-muted"><span className="font-mono">{formatMoney(expense.amount)}</span> · {walletLabel}</span>
                    </button>;
                  })}</div>
                </div>}
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2 min-w-0">
                    <label htmlFor={`${expenseFormId}-amount`} className="text-[10px] text-faint uppercase font-semibold mb-1 block">Amount ({getCurrencySymbol()})</label>
                    <div className="relative">
                      <span aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-lg text-muted">{getCurrencySymbol()}</span>
                      <input id={`${expenseFormId}-amount`} disabled={moneyLocked} type="number" inputMode="decimal" min="0.01" step="0.01" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} placeholder="0.00" className={entryDialogStyles.amount} required />
                    </div>
                  </div>
                  <div className="col-span-2 min-w-0">
                    <label htmlFor={`${expenseFormId}-merchant`} className="text-[10px] text-faint uppercase font-semibold mb-1 block">Merchant / Name</label>
                    <input id={`${expenseFormId}-merchant`} type="text" value={form.merchant} onChange={e => {
                      const merchant = e.target.value;
                      const inferred = !editingExpense && !categoryTouchedRef.current ? inferKnownExpenseCategory(merchant) : null;
                      setForm(prev => ({
                        ...prev,
                        merchant,
                        ...(inferred ? {
                          category: inferred,
                          wallet: walletTouchedRef.current ? prev.wallet : getDefaultExpenseWalletId(inferred, globalData.settings, globalData.wallets),
                        } : {}),
                      }));
                    }} placeholder="e.g. Starbucks, Laundry..." className="min-h-11 w-full min-w-0 bg-surface-input border border-strong focus:border-blue-500 rounded-xl px-3 py-2.5 text-xs text-strong box-border" required />
                  </div>
                  <div className="min-w-0">
                    <label htmlFor={`${expenseFormId}-date`} className="text-[10px] text-faint uppercase font-semibold mb-1 block">Date</label>
                    <input id={`${expenseFormId}-date`} type="date" value={form.date} required={!editingExpense || isValidDateKey(editingExpense.date)} onChange={e => setForm({...form, date: e.target.value})} className="w-full min-w-0 appearance-none bg-surface-input border border-strong focus:border-emerald-500/50 rounded-xl px-2 sm:px-3 py-2.5 text-[11px] text-strong min-h-11 box-border" />
                  </div>
                  <div className="min-w-0">
                    <label htmlFor={`${expenseFormId}-category`} className="text-[10px] text-faint uppercase font-semibold mb-1 block">Category</label>
                    <select id={`${expenseFormId}-category`}
                      value={form.category}
                      onChange={e => {
                        const category = e.target.value;
                        categoryTouchedRef.current = true;
                        setForm(prev => ({
                          ...prev,
                          category,
                          wallet: editingExpense || walletTouchedRef.current ? prev.wallet : getDefaultExpenseWalletId(category, globalData.settings, globalData.wallets)
                        }));
                      }}
                      className="w-full min-w-0 bg-surface-input border border-strong rounded-xl px-2 py-2.5 text-[11px] text-strong min-h-11 box-border"
                    >
                      {!EXPENSE_CATEGORIES.includes(form.category as ExpenseCategory) && <option value={form.category}>{form.category}</option>}
                      {EXPENSE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="col-span-2 min-w-0">
                    <label htmlFor={`${expenseFormId}-wallet`} className="text-[10px] text-faint uppercase font-semibold mb-1 block">{activeCreditCards.length > 0 ? "Pay With" : "Deduct From"}</label>
                    <select id={`${expenseFormId}-wallet`} aria-describedby={`${expenseFormId}-wallet-balance`} disabled={walletLocked} value={form.wallet} onChange={e => { walletTouchedRef.current = true; setForm({...form, wallet: e.target.value}); }} className="w-full min-w-0 bg-surface-input border border-strong rounded-xl px-2 py-2.5 text-[11px] text-primary font-semibold uppercase min-h-11 box-border">
                      {editingExpense && !allWallets.some(wallet => wallet.id === originalAccountId) && !activeCreditCards.some(card => card.id === originalAccountId) && (
                        <option value={originalAccountId} disabled>{originalWalletLabel}</option>
                      )}
                      {activeCreditCards.length > 0 ? (
                        <>
                          <optgroup label="Cash & Wallets">
                            {allWallets.map(w => <option key={w.id} value={w.id}>{w.label}</option>)}
                          </optgroup>
                          <optgroup label="Credit Cards & Pay-Later">
                            {activeCreditCards.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                          </optgroup>
                        </>
                      ) : (
                        allWallets.map(w => <option key={w.id} value={w.id}>{w.label}</option>)
                      )}
                    </select>
                    {selectedCreditSummary ? (
                      <p id={`${expenseFormId}-wallet-balance`} aria-live="polite" className={`mt-1 text-xs ${Number(form.amount) > selectedCreditSummary.availableCredit && !form.alreadyInBalance ? "text-warning" : "text-muted"}`}>
                        Owed <span className="privacy-blur font-mono font-semibold">{formatMoney(selectedCreditSummary.balanceOwed)}</span> · Avail <span className="privacy-blur font-mono font-semibold">{formatMoney(selectedCreditSummary.availableCredit)}</span>
                        {!form.alreadyInBalance ? " · Reserves from Safe to Spend" : ""}
                      </p>
                    ) : (
                      <p id={`${expenseFormId}-wallet-balance`} aria-live="polite" className="mt-1 text-xs text-muted">Current balance: <span className="privacy-blur font-mono font-semibold">{selectedWalletBalance?.isValid ? formatMoney(selectedWalletBalance.balance) : "Unavailable"}</span></p>
                    )}
                  </div>
                </div>

                {!editingExpense && (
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
                        Log spending without deducting again.
                      </span>
                    </span>
                  </label>
                )}

                {!editingExpense && (
                  <SplitExpenseFields
                    idPrefix={expenseFormId}
                    totalAmountStr={form.amount}
                    enabled={form.isReimbursable}
                    owedAmountStr={form.reimbursableAmount}
                    fromStr={form.reimbursableFrom}
                    expectedDateStr={form.reimbursableDate}
                    onChange={patch => setForm(prev => ({ ...prev, ...patch }))}
                  />
                )}

                {!editingExpense && <button type="button" aria-haspopup="dialog" onClick={() => setShowPaste(true)} className="min-h-11 rounded-lg px-2 text-xs font-medium text-muted hover:bg-fill hover:text-primary">
                  Paste receipt text
                </button>}
                <button type="submit" disabled={isScanning} className={`${entryDialogStyles.primary} w-full`}>
                  <CheckCircle2 size={14} /> {editingExpense ? "Save Changes" : form.alreadyInBalance ? "Save Expense" : selectedCreditSummary ? "Save on Card" : "Save & Deduct"}
                </button>
              </fieldset>
            </form>
          )}
        </div>
      </Modal>
    </>
  );
};
