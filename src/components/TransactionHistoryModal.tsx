import { GuideButton } from "./ContextGuideControls";
import { useTransactionListHeight } from "../hooks/useTransactionListHeight";
import React, { useState, useMemo, useRef } from "react";
import {
  X,
  History,
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpDown,
  Calendar,
  ChevronDown,
  Receipt,
  Search,
  BookOpen,
  Download,
  PieChart,
  SlidersHorizontal
} from "lucide-react";
import { reconcileDebt } from "../utils/debtReconciliation";
import { evaluateCategoryBudgets } from "../utils/categoryBudgets";
import { TransactionHistoryItem, UnifiedFinanceData } from "../types/finance";
import { formatMonthYear } from "../utils/dateHelpers";
import { compareTransactionsNewestFirst, confirmedTransactionMonth, formatHistoryDate, formatTransactionDateTime, transactionDay, transactionMonth } from "../utils/transactionDates";
import { downloadTransactionCsv } from "../utils/transactionCsv";
import { formatMoney } from "../utils/currency";
import { Modal } from "./ui/Modal";
import { CategorySpendingBreakdown, type CategorySpendingItem } from "./CategorySpendingBreakdown";

export interface TransactionHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactions: TransactionHistoryItem[];
  globalData?: UnifiedFinanceData;
  reportingMonth?: string;
  walletLabels?: Record<string, string>;
  initialWalletId?: string | null;
  formatDateTime?: (dateStr: string, loggedAt?: string | number) => string;
  onOpenManualLedger?: () => void;
  onOpenCategoryBudgets?: () => void;
}

type HistorySort = "newest" | "oldest" | "highest" | "lowest";

const PAGE_SIZE = 50;

function formatShortDay(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatDayGroupHeading(day: string | null, todayKey: string, yesterdayKey: string): string {
  if (!day) return "Month recorded";
  if (day === todayKey) return "Today";
  if (day === yesterdayKey) return "Yesterday";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function sortTransactions(list: TransactionHistoryItem[], sortOrder: HistorySort): TransactionHistoryItem[] {
  return [...list].sort((a, b) => {
    if (sortOrder === "oldest") return -compareTransactionsNewestFirst(a, b);
    if (sortOrder === "highest") {
      const diff = Math.abs(b.amount) - Math.abs(a.amount);
      return diff !== 0 ? diff : compareTransactionsNewestFirst(a, b);
    }
    if (sortOrder === "lowest") {
      const diff = Math.abs(a.amount) - Math.abs(b.amount);
      return diff !== 0 ? diff : compareTransactionsNewestFirst(a, b);
    }
    return compareTransactionsNewestFirst(a, b);
  });
}

export const TransactionHistoryModal: React.FC<TransactionHistoryModalProps> = ({
  isOpen,
  onClose,
  transactions,
  globalData,
  reportingMonth,
  walletLabels,
  initialWalletId = null,
  formatDateTime = formatTransactionDateTime,
  onOpenManualLedger,
  onOpenCategoryBudgets
}) => {
  const historyLoans = useMemo(() => globalData && reportingMonth
    ? reconcileDebt(globalData, reportingMonth).loans.filter(loan => loan.approximate || loan.issues.length > 0)
    : [], [globalData, reportingMonth]);
  const historyPanelRef = useRef<HTMLDivElement>(null);
  const historyListRef = useRef<HTMLDivElement>(null);
  const historyListHeight = useTransactionListHeight(historyPanelRef, historyListRef, "dialog", isOpen);
  const [selectedMonth, setSelectedMonth] = useState<string>("ALL");
  const [selectedWallet, setSelectedWallet] = useState<string>(() => initialWalletId || "ALL");
  const [selectedType, setSelectedType] = useState<"all" | "inflow" | "expense" | "bill" | "transfer" | "adjustment">("all");
  const [sortOrder, setSortOrder] = useState<HistorySort>("newest");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [exportError, setExportError] = useState("");
  const [showDateRange, setShowDateRange] = useState(false);
  const [showCategoryBreakdown, setShowCategoryBreakdown] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [referenceDate] = useState(() => new Date());
  const paginationFilterKey = `${selectedMonth}|${selectedWallet}|${selectedType}|${selectedCategory ?? ""}|${sortOrder}|${searchQuery}|${fromDate}|${toDate}`;
  const [pagination, setPagination] = useState<{ key: string; limit: number }>({
    key: paginationFilterKey,
    limit: PAGE_SIZE,
  });
  const displayLimit = pagination.key === paginationFilterKey ? pagination.limit : PAGE_SIZE;
  const invalidRange = Boolean(fromDate && toDate && fromDate > toDate);

  const setDateRange = (from: string, to: string) => {
    setSelectedMonth("ALL");
    setFromDate(from);
    setToDate(to);
  };

  const applyDateShortcut = (period: "today" | "week" | "month") => {
    const now = new Date();
    const today = transactionDay(now.toISOString());
    if (period === "today") {
      setDateRange(today, today);
      return;
    }
    if (period === "week") {
      const weekAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 12);
      setDateRange(transactionDay(weekAgo.toISOString()), today);
      return;
    }
    const monthEnd = transactionDay(new Date(now.getFullYear(), now.getMonth() + 1, 0, 12).toISOString());
    setDateRange(`${today.slice(0, 7)}-01`, monthEnd);
  };

  const clearAllFilters = () => {
    setSelectedMonth("ALL");
    setSelectedWallet("ALL");
    setSelectedType("all");
    setSelectedCategory(null);
    setSearchQuery("");
    setFromDate("");
    setToDate("");
  };

  // Derive unique wallets present in transactions (plus any pre-selected wallet), sorted by label
  const availableWallets = useMemo(() => {
    const ids = new Set<string>();
    if (initialWalletId) ids.add(initialWalletId);
    transactions.forEach(tx => {
      if (tx.wallet) ids.add(tx.wallet);
    });
    return Array.from(ids)
      .map(id => ({ id, label: walletLabels?.[id] || id }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [transactions, walletLabels, initialWalletId]);

  // Derive unique months (YYYY-MM) present in transactions, sorted newest first
  const availableMonths = useMemo(() => {
    const monthSet = new Set<string>();
    transactions.forEach(tx => {
      const yyyyMm = transactionMonth(tx);
      if (yyyyMm && /^\d{4}-\d{2}$/.test(yyyyMm)) {
        monthSet.add(yyyyMm);
      }
    });

    return Array.from(monthSet).sort((a, b) => b.localeCompare(a));
  }, [transactions]);

  // Format YYYY-MM into friendly readable label e.g. "September 2026"
  const getMonthLabel = (yyyyMm: string): string => {
    const [yStr, mStr] = yyyyMm.split("-");
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10);
    if (!y || !m) return yyyyMm;
    return formatMonthYear(new Date(y, m - 1, 1));
  };

  // Base scope: date range + month + search (used for accurate type pill counts too)
  const scopedTransactions = useMemo(() => {
    if (invalidRange) return [];
    const query = searchQuery.toLowerCase().trim();
    return transactions.filter(tx => {
      const day = transactionDay(tx.date);
      if ((fromDate || toDate) && (confirmedTransactionMonth(tx) || !day || (fromDate && day < fromDate) || (toDate && day > toDate))) return false;
      if (selectedMonth !== "ALL" && transactionMonth(tx) !== selectedMonth) return false;
      if (selectedWallet !== "ALL" && tx.wallet !== selectedWallet) return false;
      if (query) {
        const titleMatch = tx.title?.toLowerCase().includes(query);
        const categoryMatch = tx.category?.toLowerCase().includes(query);
        const noteMatch = tx.note?.toLowerCase().includes(query);
        const walletLabel = walletLabels?.[tx.wallet || ""] || tx.wallet || "";
        const walletMatch = walletLabel.toLowerCase().includes(query);
        if (!titleMatch && !categoryMatch && !walletMatch && !noteMatch) return false;
      }
      return true;
    });
  }, [transactions, selectedMonth, selectedWallet, searchQuery, walletLabels, fromDate, toDate, invalidRange]);

  // Counts for type pills reflect active date range, month, and search filters
  const typeCounts = useMemo(() => {
    const counts = { all: scopedTransactions.length, inflow: 0, expense: 0, bill: 0, transfer: 0, adjustment: 0 };
    scopedTransactions.forEach(tx => {
      if (tx.id.startsWith("mt_adj_")) counts.adjustment++;
      if (tx.isTransfer) { counts.transfer++; return; }
      if (tx.type === "inflow") counts.inflow++;
      else if (tx.type === "expense") counts.expense++;
      else if (tx.type === "bill") counts.bill++;
    });
    return counts;
  }, [scopedTransactions]);

  // Apply type filter before category breakdown & sorting
  const typedTransactions = useMemo(() => {
    return scopedTransactions.filter(tx => {
      if (selectedType === "adjustment") return tx.id.startsWith("mt_adj_");
      if (selectedType === "transfer") return Boolean(tx.isTransfer);
      if (selectedType !== "all") return !tx.isTransfer && tx.type === selectedType;
      return true;
    });
  }, [scopedTransactions, selectedType]);

  // Attach monthly category caps ONLY when inspecting a single calendar month with no custom date-range override.
  const activeMonthBudgetLimits = useMemo(() => {
    if (!globalData || selectedMonth === "ALL" || fromDate || toDate) return undefined;
    const monthLabel = getMonthLabel(selectedMonth);
    const evaluated = evaluateCategoryBudgets(globalData, monthLabel);
    return Object.keys(evaluated.limitsByCategory).length > 0
      ? evaluated.limitsByCategory
      : undefined;
  }, [globalData, selectedMonth, fromDate, toDate]);

  // Category spending breakdown for currently filtered outflow transactions (excludes internal transfers)
  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, { cents: number; count: number }>();
    let totalCents = 0;
    for (const tx of typedTransactions) {
      if (tx.isTransfer || tx.amount >= 0) continue;
      const cents = Math.round(Math.abs(tx.amount) * 100);
      if (!Number.isSafeInteger(cents) || cents <= 0) continue;
      const category = tx.category || (tx.type === "bill" ? "Commitments" : "Other");
      const prev = totals.get(category) ?? { cents: 0, count: 0 };
      totals.set(category, { cents: prev.cents + cents, count: prev.count + 1 });
      totalCents += cents;
    }
    const items: CategorySpendingItem[] = Array.from(totals.entries())
      .map(([category, info]) => ({
        category,
        amount: info.cents / 100,
        count: info.count,
        filterable: true,
        limit: activeMonthBudgetLimits?.[category],
      }))
      .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));
    return { items, total: totalCents / 100 };
  }, [typedTransactions, activeMonthBudgetLimits]);

  const activeCategory = useMemo(() => {
    if (!selectedCategory) return null;
    return categoryBreakdown.items.some(item => item.category === selectedCategory)
      ? selectedCategory
      : null;
  }, [categoryBreakdown.items, selectedCategory]);

  // Apply category filter and active sort order
  const filteredTransactions = useMemo(() => {
    const narrowed = activeCategory
      ? typedTransactions.filter(tx => {
          if (tx.isTransfer || tx.amount >= 0) return false;
          const category = tx.category || (tx.type === "bill" ? "Commitments" : "Other");
          return category === activeCategory;
        })
      : typedTransactions;
    return sortTransactions(narrowed, sortOrder);
  }, [typedTransactions, activeCategory, sortOrder]);

  // Summary calculations for filtered view
  const summary = useMemo(() => {
    let inflows = 0;
    let outflows = 0;
    filteredTransactions.forEach(tx => {
      if (tx.isTransfer) return;
      if (tx.amount > 0) inflows += tx.amount;
      else outflows += Math.abs(tx.amount);
    });
    return { inflows, outflows, net: inflows - outflows };
  }, [filteredTransactions]);

  if (!isOpen) return null;

  const visibleTransactions = filteredTransactions.slice(0, displayLimit);
  const hasMore = filteredTransactions.length > displayLimit;
  const hasActiveFilters = Boolean(selectedMonth !== "ALL" || selectedWallet !== "ALL" || selectedType !== "all" || activeCategory || searchQuery || fromDate || toDate);
  const rangeSummaryLabel = fromDate && toDate
    ? (fromDate === toDate ? formatShortDay(fromDate) : `${formatShortDay(fromDate)} – ${formatShortDay(toDate)}`)
    : fromDate
      ? `From ${formatShortDay(fromDate)}`
      : toDate
        ? `Until ${formatShortDay(toDate)}`
        : "";

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      variant="sheet"
      ariaLabel="Transaction History"
      manageFocus
      className="!justify-start"
    >
      <div data-guide-screen="history" ref={historyPanelRef} className="history-sheet-panel bg-surface-elevated border border-inverse/[0.08] rounded-t-3xl sm:rounded-3xl w-full max-w-2xl mx-auto shadow-2xl mt-auto sm:mb-auto shrink-0 animate-in slide-in-from-bottom-8 sm:slide-in-from-bottom-4">
        {exportError && <p role="alert" className="shrink-0 px-4 pt-3 text-xs text-negative">{exportError}</p>}

        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 sm:px-5 sm:py-4 border-b border-inverse/[0.06]">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="w-8 h-8 shrink-0 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
              <History size={16} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-strong tracking-tight leading-tight">
                Transaction History
              </h2>
              <p className="text-[11px] text-muted">
                {filteredTransactions.length === transactions.length
                  ? `${transactions.length} total records`
                  : `Showing ${filteredTransactions.length} of ${transactions.length} records`}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <GuideButton screen="history" name="Transaction history" />
            <button
              type="button"
              aria-label="Export filtered transactions as CSV"
              title="Export all filtered records as CSV"
              disabled={!filteredTransactions.length}
              onClick={() => {
                setExportError("");
                try { downloadTransactionCsv(filteredTransactions, walletLabels); } catch { setExportError("CSV download could not start. Please try again."); }
              }}
              className="flex min-h-9 min-w-9 items-center justify-center gap-1 rounded-xl bg-fill px-2 text-xs font-semibold text-primary hover:bg-fill-strong disabled:opacity-50 sm:min-h-10 sm:px-2.5"
            >
              <Download size={14} aria-hidden="true" />
              <span className="hidden sm:inline">CSV</span>
            </button>
            {onOpenManualLedger && (
              <button
                type="button"
                onClick={onOpenManualLedger}
                aria-label="Manage Ledger"
                className="flex min-h-9 items-center gap-1 rounded-xl border border-inverse/[0.06] bg-inverse/[0.05] px-2 text-xs font-semibold text-secondary transition hover:bg-inverse/[0.1] sm:min-h-10 sm:gap-1.5 sm:px-2.5"
              >
                <BookOpen size={13} className="text-purple-400" aria-hidden="true" />
                <span className="hidden min-[375px]:inline"><span className="hidden sm:inline">Manage </span>Ledger</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close transaction history"
              className="grid min-h-9 min-w-9 place-items-center rounded-full text-faint hover:bg-inverse/[0.05] hover:text-strong transition sm:min-h-10 sm:min-w-10"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="shrink-0 px-4 py-2.5 sm:px-5 border-b border-inverse/[0.06] space-y-2 bg-surface-sunken/40">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search
                size={14}
                aria-hidden="true"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
              />
              <input
                type="text"
                placeholder="Search description, category, wallet..."
                aria-label="Search transactions"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full bg-surface-input border border-strong rounded-xl pl-9 pr-8 py-2 text-xs text-strong placeholder:text-muted outline-none focus:border-blue-500 transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-strong"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className={`grid gap-2 sm:flex sm:shrink-0 ${availableWallets.length > 0 ? "grid-cols-2" : "grid-cols-1"}`}>
              <select
                value={selectedMonth}
                onChange={e => { setSelectedMonth(e.target.value); setFromDate(""); setToDate(""); }}
                data-guide-target="history-filters"
                aria-label="Filter by month"
                className="w-full sm:w-40 bg-surface-input border border-strong rounded-xl px-3 py-2 text-xs text-strong outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="ALL">All Months ({transactions.length})</option>
                {availableMonths.map(ym => (
                  <option key={ym} value={ym}>
                    {getMonthLabel(ym)}
                  </option>
                ))}
              </select>
              {availableWallets.length > 0 && (
                <select
                  value={selectedWallet}
                  onChange={e => setSelectedWallet(e.target.value)}
                  aria-label="Filter by wallet"
                  className="w-full sm:w-40 bg-surface-input border border-strong rounded-xl px-3 py-2 text-xs text-strong outline-none focus:border-blue-500 cursor-pointer"
                >
                  <option value="ALL">All Wallets</option>
                  {availableWallets.map(w => (
                    <option key={w.id} value={w.id}>
                      {w.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <details open className="ft-smooth-disclosure rounded-xl border border-subtle bg-surface-input text-xs">
            <summary
              aria-expanded={showDateRange}
              onClick={e => {
                e.preventDefault();
                setShowDateRange(prev => !prev);
              }}
              className="no-marker flex cursor-pointer list-none items-center gap-2 px-3 py-2 font-medium text-primary select-none"
            >
              <Calendar size={14} aria-hidden="true" className="text-muted shrink-0" />
              <span>Date range</span>
              <span className="ml-auto flex items-center gap-1.5">
                {rangeSummaryLabel && (
                  <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-[11px] font-semibold text-blue-500">
                    {rangeSummaryLabel}
                  </span>
                )}
                <ChevronDown
                  size={14}
                  aria-hidden="true"
                  className={`shrink-0 text-muted transition-transform duration-200 ease-out motion-reduce:transition-none ${showDateRange ? "rotate-180" : ""}`}
                />
              </span>
            </summary>
            <div
              inert={!showDateRange}
              className={`grid transition-[grid-template-rows,opacity,visibility] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                showDateRange
                  ? "grid-rows-[1fr] opacity-100 visible"
                  : "grid-rows-[0fr] opacity-0 invisible pointer-events-none"
              }`}
            >
              <div className="min-h-0 overflow-hidden">
                <div className="space-y-3 border-t border-subtle p-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" onClick={() => applyDateShortcut("today")} className="min-h-8 rounded-lg bg-fill px-2.5 py-1 text-xs font-medium text-primary transition hover:bg-fill-strong">Today</button>
                    <button type="button" onClick={() => applyDateShortcut("week")} className="min-h-8 rounded-lg bg-fill px-2.5 py-1 text-xs font-medium text-primary transition hover:bg-fill-strong">Last 7 days</button>
                    <button type="button" onClick={() => applyDateShortcut("month")} className="min-h-8 rounded-lg bg-fill px-2.5 py-1 text-xs font-medium text-primary transition hover:bg-fill-strong">This Month</button>
                    <button type="button" onClick={() => setDateRange("", "")} className="ml-auto min-h-8 rounded-lg px-2 py-1 text-xs font-medium text-muted transition hover:bg-fill hover:text-primary">All dates</button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
                    <label className="block min-w-0 space-y-1">
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted">From</span>
                      <input type="date" aria-label="From date" value={fromDate} onChange={e => setDateRange(e.target.value, toDate)} aria-invalid={invalidRange} aria-describedby={invalidRange ? "history-date-error" : undefined} className="flex h-10 min-h-10 w-full max-w-full min-w-0 box-border appearance-none items-center rounded-xl border border-strong bg-surface px-3 text-left text-xs text-strong outline-none focus:border-blue-500" />
                    </label>
                    <label className="block min-w-0 space-y-1">
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted">To</span>
                      <input type="date" aria-label="To date" value={toDate} onChange={e => setDateRange(fromDate, e.target.value)} aria-invalid={invalidRange} aria-describedby={invalidRange ? "history-date-error" : undefined} className="flex h-10 min-h-10 w-full max-w-full min-w-0 box-border appearance-none items-center rounded-xl border border-strong bg-surface px-3 text-left text-xs text-strong outline-none focus:border-blue-500" />
                    </label>
                  </div>
                  {invalidRange && <p id="history-date-error" role="alert" className="text-rose-500">Choose a To date on or after the From date.</p>}
                  <div className="space-y-0.5 text-[10px] leading-snug text-faint">
                    {transactions.some(tx => confirmedTransactionMonth(tx)) && <p>Exact-date filters exclude receipts whose day is unknown. Use the month filter to include them.</p>}
                    <p>Filters use the transaction date. Times are shown in your local time.</p>
                  </div>
                </div>
              </div>
            </div>
          </details>

          {/* Type Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none text-[11px]">
            <button
              type="button"
              onClick={() => setSelectedType("all")}
              className={`min-h-8 px-3 py-1 rounded-xl font-semibold transition border whitespace-nowrap ${
                selectedType === "all"
                  ? "bg-blue-600 text-white border-blue-500 shadow-sm"
                  : "bg-surface-input border-strong text-muted hover:text-primary"
              }`}
            >
              All ({typeCounts.all})
            </button>
            <button
              type="button"
              onClick={() => setSelectedType("expense")}
              className={`min-h-8 px-3 py-1 rounded-xl font-semibold transition border whitespace-nowrap flex items-center gap-1 ${
                selectedType === "expense"
                  ? "bg-rose-600 text-white border-rose-500 shadow-sm"
                  : "bg-surface-input border-strong text-muted hover:text-rose-400"
              }`}
            >
              <Receipt size={12} aria-hidden="true" /> Expenses ({typeCounts.expense})
            </button>
            <button
              type="button"
              onClick={() => setSelectedType("inflow")}
              className={`min-h-8 px-3 py-1 rounded-xl font-semibold transition border whitespace-nowrap flex items-center gap-1 ${
                selectedType === "inflow"
                  ? "bg-emerald-600 text-white border-emerald-500 shadow-sm"
                  : "bg-surface-input border-strong text-muted hover:text-emerald-400"
              }`}
            >
              <ArrowDownLeft size={12} aria-hidden="true" /> Inflows ({typeCounts.inflow})
            </button>
            <button
              type="button"
              onClick={() => setSelectedType("bill")}
              className={`min-h-8 px-3 py-1 rounded-xl font-semibold transition border whitespace-nowrap flex items-center gap-1 ${
                selectedType === "bill"
                  ? "bg-amber-600 text-white border-amber-500 shadow-sm"
                  : "bg-surface-input border-strong text-muted hover:text-amber-400"
              }`}
            >
              <Calendar size={12} aria-hidden="true" /> Bills ({typeCounts.bill})
            </button>
            <button
              type="button"
              onClick={() => setSelectedType("transfer")}
              className={`min-h-8 px-3 py-1 rounded-xl font-semibold transition border whitespace-nowrap flex items-center gap-1 ${
                selectedType === "transfer"
                  ? "bg-fill-strong border-strong text-primary shadow-sm"
                  : "bg-surface-input border-strong text-muted hover:text-primary"
              }`}
            >
              <ArrowRightLeft size={12} aria-hidden="true" /> Transfers ({typeCounts.transfer})
            </button>
            {(typeCounts.adjustment > 0 || selectedType === "adjustment") && (
              <button
                type="button"
                onClick={() => setSelectedType("adjustment")}
                className={`min-h-8 px-3 py-1 rounded-xl font-semibold transition border whitespace-nowrap flex items-center gap-1 ${
                  selectedType === "adjustment"
                    ? "bg-purple-600 text-white border-purple-500 shadow-sm"
                    : "bg-surface-input border-strong text-muted hover:text-purple-400"
                }`}
              >
                Adjustments ({typeCounts.adjustment})
              </button>
            )}
          </div>

          {/* Compact Summary Strip */}
          {filteredTransactions.length > 0 && (
            <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
              <div className="rounded-xl border border-subtle bg-surface px-2 py-1">
                <span className="text-[10px] text-faint block uppercase">In</span>
                <span className="privacy-blur font-bold font-mono text-emerald-500">
                  +{formatMoney(summary.inflows)}
                </span>
              </div>
              <div className="rounded-xl border border-subtle bg-surface px-2 py-1">
                <span className="text-[10px] text-faint block uppercase">Out</span>
                <span className="privacy-blur font-bold font-mono text-strong">
                  −{formatMoney(summary.outflows)}
                </span>
              </div>
              <div className="rounded-xl border border-subtle bg-surface px-2 py-1">
                <span className="text-[10px] text-faint block uppercase">Net</span>
                <span
                  className={`privacy-blur font-bold font-mono ${
                    summary.net >= 0 ? "text-emerald-500" : "text-rose-500"
                  }`}
                >
                  {summary.net >= 0 ? "+" : "−"}{formatMoney(Math.abs(summary.net))}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Sort, Category Breakdown & Reset Toolbar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 pt-2.5 pb-1.5 sm:px-5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-muted">
              <ArrowUpDown size={13} aria-hidden="true" className="shrink-0" />
              <select
                aria-label="Sort transactions"
                value={sortOrder}
                onChange={e => setSortOrder(e.target.value as HistorySort)}
                className="rounded-lg border border-subtle bg-surface-input px-2.5 py-1 text-xs font-medium text-primary outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="newest" className="bg-surface-modal">Newest first</option>
                <option value="oldest" className="bg-surface-modal">Oldest first</option>
                <option value="highest" className="bg-surface-modal">Highest amount</option>
                <option value="lowest" className="bg-surface-modal">Lowest amount</option>
              </select>
            </label>
            {categoryBreakdown.items.length > 0 && categoryBreakdown.total > 0 && (
              <button
                type="button"
                aria-expanded={showCategoryBreakdown}
                onClick={() => setShowCategoryBreakdown(prev => !prev)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                  showCategoryBreakdown || activeCategory
                    ? "border-blue-500/40 bg-blue-500/15 text-blue-400"
                    : "border-subtle bg-surface-input text-muted hover:text-primary"
                }`}
              >
                <PieChart size={12} aria-hidden="true" />
                <span>By category ({categoryBreakdown.items.length})</span>
                <ChevronDown
                  size={12}
                  aria-hidden="true"
                  className={`transition-transform duration-200 ${showCategoryBreakdown ? "rotate-180" : ""}`}
                />
              </button>
            )}
            {activeCategory && (
              <button
                type="button"
                aria-label={`Clear ${activeCategory} filter`}
                onClick={() => setSelectedCategory(null)}
                className="inline-flex items-center gap-1 rounded-full bg-blue-500/15 px-2 py-0.5 text-[11px] font-semibold text-blue-400 transition hover:bg-blue-500/25"
              >
                <span>{activeCategory}</span>
                <X size={11} aria-hidden="true" />
              </button>
            )}
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-xs font-semibold text-blue-500 hover:underline"
            >
              Reset filters
            </button>
          )}
        </div>

        {/* Independently Scrollable Records */}
        <div
          ref={historyListRef}
          role="region"
          aria-label="History transactions"
          tabIndex={0}
          style={historyListHeight !== undefined ? { height: historyListHeight } : undefined}
          className="history-sheet-list overflow-y-auto overscroll-contain px-4 pb-4 pt-1.5 sm:px-5 sm:pb-5 space-y-2.5"
        >
          {showCategoryBreakdown && categoryBreakdown.items.length > 0 && categoryBreakdown.total > 0 && (
            <section
              aria-label="Spending by category"
              className="rounded-2xl border border-subtle bg-surface-sunken p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-primary">Outflows by category</span>
                <div className="flex items-center gap-2">
                  {onOpenCategoryBudgets && (
                    <button
                      type="button"
                      onClick={onOpenCategoryBudgets}
                      className="inline-flex items-center gap-1 rounded-lg bg-fill px-2 py-1 text-[11px] font-semibold text-primary transition hover:bg-fill-strong"
                    >
                      <SlidersHorizontal size={11} aria-hidden="true" />
                      <span>{activeMonthBudgetLimits ? "Edit limits" : "Set limits"}</span>
                    </button>
                  )}
                  <span className="privacy-blur font-mono font-bold text-strong">
                    {formatMoney(categoryBreakdown.total)}
                  </span>
                </div>
              </div>
              <CategorySpendingBreakdown
                items={categoryBreakdown.items}
                total={categoryBreakdown.total}
                activeCategory={activeCategory}
                onSelectCategory={setSelectedCategory}
                ariaLabel="Transaction history spending by category"
              />
              <p className="text-[11px] text-muted">
                Tap a category to filter the list below. Internal transfers are excluded.
              </p>
            </section>
          )}
          {historyLoans.length > 0 && (
            <details className="rounded-xl border border-subtle bg-surface-sunken p-3 text-xs">
              <summary className="cursor-pointer font-semibold text-primary">Payment history details ({historyLoans.length})</summary>
              <p className="mt-3 leading-relaxed text-muted">Installment notes as of {reportingMonth}. These notes are separate from the filtered transaction totals and CSV.</p>
              <p className="mt-3 leading-relaxed text-muted">Historical entries shown as Paid count toward paid installments. When an original date is missing, the saved Paid month is used and the exact day stays unknown. Amounts come from the saved installment or payment record.</p>
              <ul className="mt-3 space-y-3">
                {historyLoans.map(loan => (
                  <li key={loan.id} className="min-w-0 rounded-xl border border-subtle bg-surface-low p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2"><span className="privacy-blur min-w-0 break-words font-semibold text-primary">{loan.name}{loan.archived && " · Archived"}</span><span className={loan.issues.length ? "text-warning" : "text-muted"}>{loan.issues.length ? "History needs review" : "Historical payments"}</span></div>
                    <ul className="privacy-blur mt-2 list-disc space-y-1 break-words pl-4 leading-relaxed text-secondary">
                      {loan.issues.map(issue => <li key={issue}>Review: {issue}</li>)}
                      {loan.estimateNotes.map(note => <li key={note}>{note}</li>)}
                    </ul>
                  </li>
                ))}
              </ul>
              <p className="mt-3 leading-relaxed text-muted">Existing Paid months need no repeat payment or wallet deduction. To add a missing paid month, use Plan → Commitments → Edit → Review prior payments. Confirm only months you know were paid. Check history conflicts against your records before changing them.</p>
            </details>
          )}

          {filteredTransactions.length === 0 ? (
            <div className="py-12 text-center text-faint text-xs italic flex flex-col items-center justify-center gap-2">
              <History size={24} className="opacity-30" />
              <span>
                {transactions.length === 0
                  ? "No transactions recorded yet."
                  : "No transactions match your current filters."}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="mt-2 text-blue-500 hover:underline text-xs not-italic font-semibold"
                >
                  Clear all filters
                </button>
              )}
            </div>
          ) : (
            <>
              {(() => {
                const groupByDate = sortOrder === "newest" || sortOrder === "oldest";
                const todayKey = transactionDay(referenceDate.toISOString());
                const yesterdayKey = transactionDay(new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate() - 1, 12).toISOString());
                const groups: Array<{ key: string; label: string | null; items: TransactionHistoryItem[] }> = [];
                if (groupByDate) {
                  visibleTransactions.forEach(tx => {
                    const day = confirmedTransactionMonth(tx) ? null : transactionDay(tx.date) || null;
                    const key = day ?? "month-only";
                    const prev = groups[groups.length - 1];
                    if (prev && prev.key === key) {
                      prev.items.push(tx);
                    } else {
                      groups.push({ key, label: formatDayGroupHeading(day, todayKey, yesterdayKey), items: [tx] });
                    }
                  });
                } else {
                  groups.push({ key: "all", label: null, items: visibleTransactions });
                }

                const renderRow = (tx: TransactionHistoryItem) => {
                  const walletName = walletLabels?.[tx.wallet || ""] || tx.wallet;
                  return (
                    <div
                      key={tx.id}
                      className="flex items-start gap-3 px-3.5 py-3 transition-colors hover:bg-surface-high/60"
                    >
                      <div
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${
                          tx.isTransfer
                            ? "bg-fill border-strong text-primary"
                            : tx.type === "inflow"
                              ? "transaction-inflow-icon"
                              : tx.type === "bill"
                                ? "transaction-bill-icon"
                                : "bg-fill border-strong text-muted"
                        }`}
                      >
                        {tx.isTransfer ? (
                          <ArrowRightLeft size={14} aria-hidden="true" />
                        ) : tx.type === "inflow" ? (
                          <ArrowDownLeft size={15} aria-hidden="true" />
                        ) : tx.type === "bill" ? (
                          <Calendar size={14} aria-hidden="true" />
                        ) : (
                          <Receipt size={14} aria-hidden="true" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="privacy-blur truncate text-[13px] font-semibold text-strong">
                            {tx.title}
                          </span>
                          <span
                            className={`privacy-blur shrink-0 font-mono text-[13px] font-bold ${
                              tx.amount > 0 ? "text-emerald-500" : "text-strong"
                            }`}
                          >
                            {tx.amount > 0 ? "+" : tx.amount < 0 ? "−" : ""}{formatMoney(Math.abs(tx.amount))}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-muted">
                          <span className="flex min-w-0 items-center gap-1.5 truncate">
                            <span className="truncate">{tx.category || tx.type}</span>
                            {tx.id.startsWith("mt_adj_") && (
                              <span className="shrink-0 rounded-md border border-subtle bg-fill px-1.5 py-0.5 text-[10px] font-medium text-secondary">
                                Adjustment
                              </span>
                            )}
                            {walletName && (
                              <>
                                <span aria-hidden="true" className="text-faint">·</span>
                                <span className="privacy-blur truncate font-medium text-blue-500/90">
                                  {walletName}
                                </span>
                              </>
                            )}
                          </span>
                          <span className="shrink-0 text-[10px] text-faint">
                            {formatHistoryDate(tx, formatDateTime)}
                          </span>
                        </div>
                        {tx.note && (
                          <p className="privacy-blur line-clamp-2 text-[11px] text-faint" title={tx.note}>
                            {tx.note}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                };

                return (
                  <div className="space-y-3">
                    {groups.map(group => (
                      <div key={group.key} className="space-y-1.5">
                        {group.label && (
                          <div className="flex items-center justify-between px-1 text-[11px] font-semibold uppercase tracking-wider text-faint">
                            <h3>{group.label}</h3>
                            {group.items.length > 1 && (
                              <span className="font-normal normal-case tracking-normal">{group.items.length} items</span>
                            )}
                          </div>
                        )}
                        <div className="overflow-hidden rounded-2xl border border-subtle bg-surface divide-y divide-subtle shadow-sm">
                          {group.items.map(renderRow)}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}

              {/* Bounded Rendering / Load More Button */}
              {hasMore ? (
                <div className="pt-2 pb-1 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setPagination({ key: paginationFilterKey, limit: displayLimit + PAGE_SIZE })}
                    className="px-5 py-2.5 bg-surface-high hover:bg-inverse/[0.08] text-primary border border-inverse/[0.08] rounded-xl text-xs font-semibold transition shadow-sm"
                  >
                    Load More ({filteredTransactions.length - displayLimit} remaining)
                  </button>
                </div>
              ) : (
                filteredTransactions.length > PAGE_SIZE && (
                  <div className="py-2 text-center text-[11px] text-faint">
                    Showing all {filteredTransactions.length} transactions
                  </div>
                )
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
};
