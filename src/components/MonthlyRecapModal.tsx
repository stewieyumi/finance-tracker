import React, { useState } from "react";
import {
  X,
  Sparkles,
  TrendingUp,
  TrendingDown,
  Receipt,
  Calendar,
  Wallet,
  Award,
  Flame,
  Clapperboard,
  ArrowRight,
  ChevronRight,
  History,
  ArrowDownLeft,
  CheckCircle2,
  BarChart3,
  Share2,
} from "lucide-react";
import type { MonthlyRecap } from "../utils/monthlyRecap";
import { formatMoney } from "../utils/currency";
import { Modal } from "./ui/Modal";
import { CategorySpendingBreakdown } from "./CategorySpendingBreakdown";
import { RecapShareModal } from "./RecapShareModal";

interface MonthlyRecapModalProps {
  isOpen: boolean;
  recap: MonthlyRecap | null;
  onClose: () => void;
  onReviewHistory?: () => void;
  onReplayStory?: () => void;
  showCardsReminder?: boolean;
  reminderText?: string;
}

type RecapDetailView = "gigs" | "merchants" | "spendingDay" | "share" | null;

function formatShortDate(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return dateStr;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export const MonthlyRecapModal: React.FC<MonthlyRecapModalProps> = ({
  isOpen,
  recap,
  onClose,
  onReviewHistory,
  onReplayStory,
  showCardsReminder = false,
  reminderText,
}) => {
  const [activeDetail, setActiveDetail] = useState<RecapDetailView>(null);

  if (!isOpen || !recap) return null;

  const isYear = recap.scope === "year";
  const isYearToDate = Boolean(isYear && recap.isYearToDate);
  const priorLabelShort = isYear ? recap.priorMonth : recap.priorMonth.split(" ")[0];
  const biggestExpense = recap.topExpenses[0] ?? null;

  const categoryItems = recap.categories.map(cat => ({
    category: cat.name,
    amount: cat.amount,
  }));

  const hasHighlights = Boolean(
    biggestExpense || recap.mostFrequentMerchant || recap.busiestDay || recap.gigsCompleted > 0
  );

  const handleCloseAll = () => {
    setActiveDetail(null);
    onClose();
  };

  const modalTitle = isYear
    ? isYearToDate
      ? `${recap.month} Recap (So Far)`
      : `${recap.month} Year Recap`
    : `${recap.month} Recap`;
  const modalAriaLabel = isYear
    ? isYearToDate
      ? `${recap.month} Recap So Far`
      : `${recap.month} Year Recap`
    : `${recap.month} Full Recap`;
  const resolvedReminder =
    reminderText ??
    (isYear
      ? "Revisit anytime in Yearly Overview."
      : "Revisit anytime in your Dashboard cards.");

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={activeDetail ? () => setActiveDetail(null) : handleCloseAll}
        variant="sheet"
        ariaLabel={modalAriaLabel}
        manageFocus
      >
        <div className="bg-surface-elevated border border-inverse/[0.08] rounded-t-3xl sm:rounded-3xl w-full max-w-2xl mx-auto shadow-2xl flex flex-col max-h-[90dvh] sm:max-h-[86dvh] overflow-hidden animate-in slide-in-from-bottom-8 sm:slide-in-from-bottom-4">
          {/* Header */}
          <header className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-subtle">
            <div className="flex min-w-0 items-center gap-3">
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border ${
                isYear
                  ? "bg-amber-500/15 border-amber-500/25 text-amber-400"
                  : "bg-blue-500/15 border-blue-500/25 text-blue-400"
              }`}>
                <Sparkles size={17} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-strong tracking-tight">
                    {modalTitle}
                  </h2>
                  {isYearToDate ? (
                    <span className="inline-flex items-center rounded-full chip-blue px-2 py-0.5 text-[10px] font-semibold">
                      In progress · Full in Dec {recap.month}
                    </span>
                  ) : recap.spendingDeltaPercent !== null && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        recap.spendingDeltaPercent <= 0 ? "chip-emerald" : "chip-amber"
                      }`}
                    >
                      {recap.spendingDeltaPercent <= 0 ? (
                        <TrendingDown size={10} aria-hidden="true" />
                      ) : (
                        <TrendingUp size={10} aria-hidden="true" />
                      )}
                      {recap.spendingDeltaPercent > 0 ? "+" : ""}
                      {recap.spendingDeltaPercent}% vs {priorLabelShort}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-muted">
                  {recap.expenseCount} {recap.expenseCount === 1 ? "expense" : "expenses"} ·{" "}
                  {recap.billsSettled} {recap.billsSettled === 1 ? "bill" : "bills"} paid
                  {recap.gigsCompleted > 0
                    ? ` · ${recap.gigsCompleted} ${recap.gigsCompleted === 1 ? "gig" : "gigs"} done`
                    : ""}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => setActiveDetail("share")}
                aria-label={`Share ${recap.month} recap to story`}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-fill px-3 text-xs font-semibold text-primary hover:bg-fill-strong transition"
              >
                <Share2 size={13} className="text-blue-400" aria-hidden="true" />
                <span>Share</span>
              </button>
              <button
                type="button"
                onClick={handleCloseAll}
                aria-label={`Close ${recap.month} recap`}
                className="grid min-h-9 min-w-9 shrink-0 place-items-center rounded-full text-faint hover:bg-fill hover:text-strong transition"
              >
                <X size={18} />
              </button>
            </div>
          </header>

          {/* Scrollable Content */}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-5">
            {/* 1. Core Cashflow Summary */}
            <section aria-label="Cashflow summary" className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="rounded-2xl border border-subtle bg-surface p-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Income Received
                </div>
                <div className="privacy-blur mt-1 font-mono text-lg font-bold text-positive">
                  {formatMoney(recap.incomeReceived)}
                </div>
                {recap.incomeDeltaPercent !== null && (
                  <div className="mt-1 text-[11px] text-muted">
                    {recap.incomeDeltaPercent > 0 ? "+" : ""}
                    {recap.incomeDeltaPercent}% vs {priorLabelShort}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-subtle bg-surface p-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Total Spent
                </div>
                <div className="privacy-blur mt-1 font-mono text-lg font-bold text-strong">
                  {formatMoney(recap.totalSpent)}
                </div>
                <div className="privacy-blur mt-1 text-[11px] text-muted font-mono">
                  {formatMoney(recap.dailyAverageSpent)}/day avg
                </div>
              </div>

              <div className="rounded-2xl border border-subtle bg-surface p-3.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Net Cashflow
                  </span>
                  {recap.savingsRate !== null && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        recap.savingsRate >= 0 ? "chip-emerald" : "chip-amber"
                      }`}
                    >
                      {recap.savingsRate >= 0 ? `${recap.savingsRate}% saved` : `${Math.abs(recap.savingsRate)}% over`}
                    </span>
                  )}
                </div>
                <div
                  className={`privacy-blur mt-1 font-mono text-lg font-bold ${
                    recap.netFlow >= 0 ? "text-positive" : "text-negative"
                  }`}
                >
                  {recap.netFlow >= 0 ? "+" : "−"}
                  {formatMoney(Math.abs(recap.netFlow))}
                </div>
                {recap.spendingDelta !== null && (
                  <div className="privacy-blur mt-1 text-[11px] text-muted font-mono">
                    {recap.spendingDelta > 0 ? "+" : "−"}
                    {formatMoney(Math.abs(recap.spendingDelta))} vs {priorLabelShort}
                  </div>
                )}
              </div>
            </section>

            {/* 1B. Month-by-Month Trend (Year Recap only) */}
            {isYear && recap.monthlyTrend && recap.monthlyTrend.length > 0 && (
              <section
                aria-label={`${recap.month} monthly trend`}
                className="rounded-2xl border border-subtle bg-surface p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <h3 className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-primary">
                    <BarChart3 size={13} className="text-blue-400" aria-hidden="true" />
                    Month by Month
                  </h3>
                  <div className="flex items-center gap-3 text-[10px] text-muted">
                    <span className="flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-emerald-500/80" /> Income
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-rose-500/80" /> Spent
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-12 gap-1 items-end h-24 pt-1">
                  {(() => {
                    const maxVal = Math.max(
                      ...recap.monthlyTrend.map(m => Math.max(m.income, m.spent)),
                      1
                    );
                    return recap.monthlyTrend.map(m => {
                      const incH = m.income > 0 ? Math.max(8, (m.income / maxVal) * 100) : 0;
                      const spH = m.spent > 0 ? Math.max(8, (m.spent / maxVal) * 100) : 0;
                      return (
                        <div key={m.month} className="flex flex-col items-center gap-1 h-full justify-end">
                          <div className="w-full flex items-end justify-center gap-0.5 h-16">
                            {incH > 0 && (
                              <div
                                className="w-1.5 sm:w-2 bg-emerald-500/80 rounded-t-sm"
                                style={{ height: `${incH}%` }}
                                title={`${m.month} Income: ${formatMoney(m.income, { decimals: 0 })}`}
                              />
                            )}
                            {spH > 0 && (
                              <div
                                className="w-1.5 sm:w-2 bg-rose-500/80 rounded-t-sm"
                                style={{ height: `${spH}%` }}
                                title={`${m.month} Spent: ${formatMoney(m.spent, { decimals: 0 })}`}
                              />
                            )}
                            {incH === 0 && spH === 0 && (
                              <div className="w-1.5 h-1 rounded-full bg-inverse/10" />
                            )}
                          </div>
                          <span className="text-[9px] font-mono text-faint">{m.monthShort}</span>
                        </div>
                      );
                    });
                  })()}
                </div>
                {(recap.highestSpendMonth || recap.lowestSpendMonth) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-subtle text-[11px] text-muted">
                    {recap.highestSpendMonth && (
                      <span>
                        Highest:{" "}
                        <strong className="text-primary">{recap.highestSpendMonth.month}</strong>{" "}
                        <span className="privacy-blur font-mono">({formatMoney(recap.highestSpendMonth.amount)})</span>
                      </span>
                    )}
                    {recap.lowestSpendMonth && recap.lowestSpendMonth.month !== recap.highestSpendMonth?.month && (
                      <span>
                        Lowest:{" "}
                        <strong className="text-primary">{recap.lowestSpendMonth.month}</strong>{" "}
                        <span className="privacy-blur font-mono">({formatMoney(recap.lowestSpendMonth.amount)})</span>
                      </span>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* 2. Highlights (with expandable detail modals) */}
            {hasHighlights && (
              <section aria-label="Period highlights" className="grid grid-cols-2 gap-2.5">
                {biggestExpense && (
                  <div className="rounded-2xl border border-subtle bg-surface-sunken p-3.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                      <Award size={12} className="text-amber-400 shrink-0" aria-hidden="true" />
                      Biggest Expense
                    </div>
                    <div className="privacy-blur mt-1 truncate text-xs font-bold text-strong">
                      {biggestExpense.merchant}
                    </div>
                    <div className="privacy-blur mt-0.5 font-mono text-xs font-semibold text-primary">
                      {formatMoney(biggestExpense.amount)}
                    </div>
                  </div>
                )}

                {recap.mostFrequentMerchant && (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`View most visited places (${recap.mostFrequentMerchant.name})`}
                    onClick={() => setActiveDetail("merchants")}
                    className="group rounded-2xl border border-subtle bg-surface-sunken p-3.5 text-left transition hover:border-rose-500/35 hover:bg-surface"
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Flame size={12} className="text-rose-400 shrink-0" aria-hidden="true" />
                        <span className="truncate">Most Visited</span>
                      </span>
                      <ChevronRight size={13} className="shrink-0 text-faint group-hover:text-rose-400 group-hover:translate-x-0.5 transition" aria-hidden="true" />
                    </div>
                    <div className="privacy-blur mt-1 truncate text-xs font-bold text-strong">
                      {recap.mostFrequentMerchant.name}
                    </div>
                    <div className="privacy-blur mt-0.5 text-[11px] text-muted font-mono">
                      {recap.mostFrequentMerchant.count}× · {formatMoney(recap.mostFrequentMerchant.total)}
                    </div>
                  </button>
                )}

                {recap.busiestDay && (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`View peak spending day details (${recap.busiestDay.label})`}
                    onClick={() => setActiveDetail("spendingDay")}
                    className="group rounded-2xl border border-subtle bg-surface-sunken p-3.5 text-left transition hover:border-blue-500/35 hover:bg-surface"
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Calendar size={12} className="text-blue-400 shrink-0" aria-hidden="true" />
                        <span className="truncate">Peak Spending Day</span>
                      </span>
                      <ChevronRight size={13} className="shrink-0 text-faint group-hover:text-blue-400 group-hover:translate-x-0.5 transition" aria-hidden="true" />
                    </div>
                    <div className="mt-1 text-xs font-bold text-strong">
                      {recap.busiestDay.label}
                    </div>
                    <div className="privacy-blur mt-0.5 font-mono text-xs font-semibold text-primary">
                      {formatMoney(recap.busiestDay.amount)}
                    </div>
                  </button>
                )}

                {recap.gigsCompleted > 0 && (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`View completed gigs and tasks (${recap.gigsCompleted})`}
                    onClick={() => setActiveDetail("gigs")}
                    className="group rounded-2xl border border-subtle bg-surface-sunken p-3.5 text-left transition hover:border-purple-500/35 hover:bg-surface"
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Clapperboard size={12} className="text-purple-400 shrink-0" aria-hidden="true" />
                        <span className="truncate">Gigs &amp; Tasks Done</span>
                      </span>
                      <ChevronRight size={13} className="shrink-0 text-faint group-hover:text-purple-400 group-hover:translate-x-0.5 transition" aria-hidden="true" />
                    </div>
                    <div className="mt-1 text-xs font-bold text-strong">
                      {recap.gigsCompleted} completed
                    </div>
                    <div className="privacy-blur mt-0.5 truncate text-[11px] text-muted">
                      {recap.completedGigTitles.slice(0, 2).join(", ")}
                    </div>
                  </button>
                )}
              </section>
            )}

            {/* 3. Full Category Breakdown */}
            {categoryItems.length > 0 && recap.totalSpent > 0 && (
              <section
                aria-label="Spending by category"
                className="rounded-2xl border border-subtle bg-surface p-4 space-y-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <h3 className="font-bold uppercase tracking-wider text-primary">
                    Spending by Category
                  </h3>
                  <span className="privacy-blur font-mono font-semibold text-strong">
                    {formatMoney(recap.totalSpent)}
                  </span>
                </div>
                <CategorySpendingBreakdown
                  items={categoryItems}
                  total={recap.totalSpent}
                  ariaLabel={`${recap.month} spending by category`}
                />
              </section>
            )}

            {/* 4. Top Expenses */}
            {recap.topExpenses.length > 0 && (
              <section
                aria-label="Top expenses"
                className="rounded-2xl border border-subtle bg-surface p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <h3 className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-primary">
                    <Receipt size={13} className="text-rose-400" aria-hidden="true" />
                    Top Expenses
                  </h3>
                  <span className="text-[11px] text-muted">{recap.expenseCount} total</span>
                </div>
                <div className="divide-y divide-subtle rounded-xl border border-subtle bg-surface-sunken overflow-hidden">
                  {recap.topExpenses.map(exp => (
                    <div key={exp.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="privacy-blur truncate font-semibold text-strong">{exp.merchant}</div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted mt-0.5">
                          <span>{exp.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="privacy-blur">{exp.walletLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatShortDate(exp.date)}</span>
                        </div>
                      </div>
                      <span className="privacy-blur shrink-0 font-mono font-bold text-strong">
                        −{formatMoney(exp.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 5. Income Sources & Bills Settled */}
            {(recap.incomeSources.length > 0 || recap.settledBills.length > 0) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {recap.incomeSources.length > 0 && (
                  <section
                    aria-label="Income sources"
                    className="rounded-2xl border border-subtle bg-surface p-4 space-y-2.5"
                  >
                    <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
                      <ArrowDownLeft size={13} className="text-positive" aria-hidden="true" />
                      Income Sources
                    </h3>
                    <div className="divide-y divide-subtle rounded-xl border border-subtle bg-surface-sunken overflow-hidden">
                      {recap.incomeSources.slice(0, 5).map(src => (
                        <div key={src.name} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                          <span className="privacy-blur truncate font-medium text-primary">{src.name}</span>
                          <span className="privacy-blur shrink-0 font-mono font-semibold text-positive">
                            +{formatMoney(src.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {recap.settledBills.length > 0 && (
                  <section
                    aria-label="Commitments settled"
                    className="rounded-2xl border border-subtle bg-surface p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <h3 className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-primary">
                        <Calendar size={13} className="text-amber-400" aria-hidden="true" />
                        Bills Paid ({recap.billsSettled})
                      </h3>
                      <span className="privacy-blur font-mono text-[11px] font-semibold text-muted">
                        {formatMoney(recap.billsSettledTotal)}
                      </span>
                    </div>
                    <div className="divide-y divide-subtle rounded-xl border border-subtle bg-surface-sunken overflow-hidden">
                      {recap.settledBills.slice(0, 5).map(bill => (
                        <div key={bill.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                          <span className="privacy-blur truncate font-medium text-primary">{bill.name}</span>
                          <span className="privacy-blur shrink-0 font-mono font-semibold text-strong">
                            {formatMoney(bill.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                    {recap.settledBills.length > 5 && (
                      <div className="text-[11px] text-muted text-right">
                        +{recap.settledBills.length - 5} more paid
                      </div>
                    )}
                  </section>
                )}
              </div>
            )}

            {/* 6. Spent by Wallet */}
            {recap.walletOutflows.length > 0 && (
              <section
                aria-label="Spending by wallet"
                className="rounded-2xl border border-subtle bg-surface p-4 space-y-2.5"
              >
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
                  <Wallet size={13} className="text-blue-400" aria-hidden="true" />
                  Spent by Wallet
                </h3>
                <div className="space-y-2">
                  {recap.walletOutflows.slice(0, 5).map(wallet => (
                    <div key={wallet.walletId} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="privacy-blur truncate font-medium text-primary">{wallet.label}</span>
                        <span className="privacy-blur shrink-0 font-mono text-muted">
                          <strong className="text-strong">{formatMoney(wallet.amount)}</strong> · {wallet.percent}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-fill">
                        <div
                          className="h-full rounded-full bg-blue-500/80"
                          style={{ width: `${Math.min(100, Math.max(4, wallet.percent))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Footer */}
          <footer className="shrink-0 border-t border-subtle px-5 py-3.5 bg-surface-elevated space-y-2.5">
            {showCardsReminder && (
              <p className="text-[11px] text-muted text-center sm:text-left">
                {resolvedReminder}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {onReviewHistory && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveDetail(null);
                      onReviewHistory();
                    }}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-fill px-3.5 text-xs font-semibold text-primary transition hover:bg-fill-strong"
                  >
                    <History size={14} className="text-purple-400" aria-hidden="true" />
                    <span>Review History</span>
                    <ArrowRight size={12} aria-hidden="true" />
                  </button>
                )}
                {isYear && !isYearToDate && onReplayStory && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveDetail(null);
                      onReplayStory();
                    }}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 text-xs font-semibold text-primary transition hover:bg-amber-500/15"
                  >
                    <Sparkles size={13} className="text-amber-400" aria-hidden="true" />
                    <span>Replay Story</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={handleCloseAll}
                className="min-h-11 rounded-xl bg-blue-600 px-6 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-500"
              >
                Done
              </button>
            </div>
          </footer>
        </div>
      </Modal>

      {/* DRILL-DOWN MODAL 1: GIGS & TASKS COMPLETED */}
      <Modal
        isOpen={activeDetail === "gigs"}
        onClose={() => setActiveDetail(null)}
        variant="floating"
        ariaLabel={`Completed Gigs & Tasks (${recap.month})`}
        manageFocus
      >
        <div className="bg-surface-elevated border border-subtle rounded-3xl w-full max-w-md mx-auto shadow-2xl flex flex-col max-h-[82dvh] overflow-hidden">
          <header className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-subtle">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-purple-500/15 text-purple-400">
                <Clapperboard size={15} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-strong truncate">Gigs &amp; Tasks Done</h3>
                <p className="text-[11px] text-muted">{recap.month} · {recap.gigsCompleted} completed</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveDetail(null)}
              aria-label="Close completed gigs"
              className="grid min-h-9 min-w-9 place-items-center rounded-full text-faint hover:bg-fill hover:text-strong transition"
            >
              <X size={17} />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-2">
            {recap.completedGigs.map(gig => (
              <div key={gig.id} className="flex items-start gap-2.5 rounded-2xl border border-subtle bg-surface p-3 text-xs">
                <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-500" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="privacy-blur font-semibold text-strong break-words">{gig.title}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                    {gig.category && <span>{gig.category}</span>}
                    {gig.category && (gig.date || gig.completedMonth) && <span aria-hidden="true">·</span>}
                    {gig.date ? <span>{formatShortDate(gig.date)}</span> : gig.completedMonth ? <span>{gig.completedMonth}</span> : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <footer className="shrink-0 border-t border-subtle px-5 py-3">
            <button
              type="button"
              onClick={() => setActiveDetail(null)}
              className="min-h-10 w-full rounded-xl bg-fill text-xs font-semibold text-primary hover:bg-fill-strong transition"
            >
              Back to Recap
            </button>
          </footer>
        </div>
      </Modal>

      {/* DRILL-DOWN MODAL 2: MOST VISITED PLACES */}
      <Modal
        isOpen={activeDetail === "merchants"}
        onClose={() => setActiveDetail(null)}
        variant="floating"
        ariaLabel={`Most Visited (${recap.month})`}
        manageFocus
      >
        <div className="bg-surface-elevated border border-subtle rounded-3xl w-full max-w-md mx-auto shadow-2xl flex flex-col max-h-[82dvh] overflow-hidden">
          <header className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-subtle">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-rose-500/15 text-rose-400">
                <Flame size={15} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-strong truncate">Most Visited</h3>
                <p className="text-[11px] text-muted">{recap.month} · Repeat spots</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveDetail(null)}
              aria-label="Close most visited"
              className="grid min-h-9 min-w-9 place-items-center rounded-full text-faint hover:bg-fill hover:text-strong transition"
            >
              <X size={17} />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-2.5">
            {recap.frequentMerchants.map((merchant, idx) => (
              <details
                key={merchant.name}
                open={idx === 0}
                className="rounded-2xl border border-subtle bg-surface overflow-hidden"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-3 text-xs [&::-webkit-details-marker]:hidden">
                  <div className="min-w-0">
                    <div className="privacy-blur truncate font-bold text-strong">{merchant.name}</div>
                    <div className="text-[11px] text-muted">{merchant.count} visits</div>
                  </div>
                  <span className="privacy-blur shrink-0 font-mono font-bold text-strong">
                    {formatMoney(merchant.total)}
                  </span>
                </summary>
                <div className="border-t border-subtle divide-y divide-subtle bg-surface-sunken">
                  {merchant.visits.map(visit => (
                    <div key={visit.id} className="flex items-center justify-between gap-2 px-3.5 py-2 text-[11px]">
                      <span className="text-muted">
                        {formatShortDate(visit.date)} · <span className="privacy-blur">{visit.walletLabel}</span>
                      </span>
                      <span className="privacy-blur font-mono font-semibold text-primary">
                        {formatMoney(visit.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            ))}
          </div>
          <footer className="shrink-0 border-t border-subtle px-5 py-3">
            <button
              type="button"
              onClick={() => setActiveDetail(null)}
              className="min-h-10 w-full rounded-xl bg-fill text-xs font-semibold text-primary hover:bg-fill-strong transition"
            >
              Back to Recap
            </button>
          </footer>
        </div>
      </Modal>

      {/* DRILL-DOWN MODAL 3: PEAK SPENDING DAY */}
      <Modal
        isOpen={activeDetail === "spendingDay"}
        onClose={() => setActiveDetail(null)}
        variant="floating"
        ariaLabel={`Peak Spending Day (${recap.busiestDay?.label ?? recap.month})`}
        manageFocus
      >
        <div className="bg-surface-elevated border border-subtle rounded-3xl w-full max-w-md mx-auto shadow-2xl flex flex-col max-h-[82dvh] overflow-hidden">
          <header className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-subtle">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-blue-500/15 text-blue-400">
                <Calendar size={15} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-strong truncate">
                  Peak Day · {recap.busiestDay?.label}
                </h3>
                {recap.busiestDay && (
                  <p className="privacy-blur text-[11px] font-mono text-muted">
                    {formatMoney(recap.busiestDay.amount)} spent
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveDetail(null)}
              aria-label="Close peak spending day"
              className="grid min-h-9 min-w-9 place-items-center rounded-full text-faint hover:bg-fill hover:text-strong transition"
            >
              <X size={17} />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4">
            {recap.busiestDayItems.length > 0 && (
              <section aria-label="Peak day transactions" className="space-y-2">
                <h4 className="text-[10px] font-bold uppercase tracking-wider text-muted px-1">
                  What you spent on {recap.busiestDay?.label}
                </h4>
                <div className="divide-y divide-subtle rounded-2xl border border-subtle bg-surface overflow-hidden">
                  {recap.busiestDayItems.map(item => (
                    <div key={item.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="privacy-blur truncate font-semibold text-strong">{item.title}</div>
                        <div className="text-[10px] text-muted mt-0.5">
                          {item.category} · <span className="privacy-blur">{item.walletLabel}</span>
                        </div>
                      </div>
                      <span className="privacy-blur shrink-0 font-mono font-bold text-strong">
                        −{formatMoney(item.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {recap.topSpendingDays.length > 1 && (
              <section aria-label="Top spending days" className="space-y-2">
                <h4 className="text-[10px] font-bold uppercase tracking-wider text-muted px-1">
                  Top Spending Days
                </h4>
                <div className="divide-y divide-subtle rounded-2xl border border-subtle bg-surface overflow-hidden">
                  {recap.topSpendingDays.map(day => (
                    <div key={day.date} className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs">
                      <span className="font-medium text-primary">{day.label}</span>
                      <span className="privacy-blur font-mono font-semibold text-strong">
                        {formatMoney(day.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
          <footer className="shrink-0 border-t border-subtle px-5 py-3">
            <button
              type="button"
              onClick={() => setActiveDetail(null)}
              className="min-h-10 w-full rounded-xl bg-fill text-xs font-semibold text-primary hover:bg-fill-strong transition"
            >
              Back to Recap
            </button>
          </footer>
        </div>
      </Modal>
      <RecapShareModal
        isOpen={activeDetail === "share"}
        recap={recap}
        onClose={() => setActiveDetail(null)}
      />
    </>
  );
};
