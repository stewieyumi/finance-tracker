import React from "react";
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
  History,
  ArrowDownLeft,
} from "lucide-react";
import type { MonthlyRecap } from "../utils/monthlyRecap";
import { formatMoney } from "../utils/currency";
import { Modal } from "./ui/Modal";
import { CategorySpendingBreakdown } from "./CategorySpendingBreakdown";

interface MonthlyRecapModalProps {
  isOpen: boolean;
  recap: MonthlyRecap | null;
  onClose: () => void;
  onReviewHistory?: () => void;
  showCardsReminder?: boolean;
}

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
  showCardsReminder = false,
}) => {
  if (!isOpen || !recap) return null;

  const priorMonthShort = recap.priorMonth.split(" ")[0];
  const biggestExpense = recap.topExpenses[0] ?? null;

  const categoryItems = recap.categories.map(cat => ({
    category: cat.name,
    amount: cat.amount,
  }));

  const hasHighlights = Boolean(
    biggestExpense || recap.mostFrequentMerchant || recap.busiestDay || recap.gigsCompleted > 0
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      variant="sheet"
      ariaLabel={`${recap.month} Full Recap`}
      manageFocus
    >
      <div className="bg-surface-elevated border border-inverse/[0.08] rounded-t-3xl sm:rounded-3xl w-full max-w-2xl mx-auto shadow-2xl flex flex-col max-h-[90dvh] sm:max-h-[86dvh] overflow-hidden animate-in slide-in-from-bottom-8 sm:slide-in-from-bottom-4">
        {/* Header */}
        <header className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-subtle">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-blue-500/15 border border-blue-500/25 text-blue-400">
              <Sparkles size={17} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-strong tracking-tight">
                  {recap.month} Recap
                </h2>
                {recap.spendingDeltaPercent !== null && (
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
                    {recap.spendingDeltaPercent}% vs {priorMonthShort}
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
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${recap.month} recap`}
            className="grid min-h-9 min-w-9 shrink-0 place-items-center rounded-full text-faint hover:bg-fill hover:text-strong transition"
          >
            <X size={18} />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-5">
          {/* 1. Core Cashflow Summary */}
          <section aria-label="Monthly cashflow summary" className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
                  {recap.incomeDeltaPercent}% vs {priorMonthShort}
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
                  {formatMoney(Math.abs(recap.spendingDelta))} vs {priorMonthShort}
                </div>
              )}
            </div>
          </section>

          {/* 2. Highlights */}
          {hasHighlights && (
            <section aria-label="Month highlights" className="grid grid-cols-2 gap-2.5">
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
                <div className="rounded-2xl border border-subtle bg-surface-sunken p-3.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                    <Flame size={12} className="text-rose-400 shrink-0" aria-hidden="true" />
                    Most Visited
                  </div>
                  <div className="privacy-blur mt-1 truncate text-xs font-bold text-strong">
                    {recap.mostFrequentMerchant.name}
                  </div>
                  <div className="privacy-blur mt-0.5 text-[11px] text-muted font-mono">
                    {recap.mostFrequentMerchant.count}× · {formatMoney(recap.mostFrequentMerchant.total)}
                  </div>
                </div>
              )}

              {recap.busiestDay && (
                <div className="rounded-2xl border border-subtle bg-surface-sunken p-3.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                    <Calendar size={12} className="text-blue-400 shrink-0" aria-hidden="true" />
                    Peak Spending Day
                  </div>
                  <div className="mt-1 text-xs font-bold text-strong">
                    {recap.busiestDay.label}
                  </div>
                  <div className="privacy-blur mt-0.5 font-mono text-xs font-semibold text-primary">
                    {formatMoney(recap.busiestDay.amount)}
                  </div>
                </div>
              )}

              {recap.gigsCompleted > 0 && (
                <div className="rounded-2xl border border-subtle bg-surface-sunken p-3.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                    <Clapperboard size={12} className="text-purple-400 shrink-0" aria-hidden="true" />
                    Gigs &amp; Tasks Done
                  </div>
                  <div className="mt-1 text-xs font-bold text-strong">
                    {recap.gigsCompleted} completed
                  </div>
                  <div className="privacy-blur mt-0.5 truncate text-[11px] text-muted">
                    {recap.completedGigTitles.slice(0, 2).join(", ")}
                  </div>
                </div>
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

          {/* 5. Income Sources & Bills Settled (2-column on desktop) */}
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
              Revisit anytime in your Dashboard cards.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {onReviewHistory ? (
              <button
                type="button"
                onClick={onReviewHistory}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-fill px-3.5 text-xs font-semibold text-primary transition hover:bg-fill-strong"
              >
                <History size={14} className="text-purple-400" aria-hidden="true" />
                <span>Review History</span>
                <ArrowRight size={12} aria-hidden="true" />
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-xl bg-blue-600 px-6 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-500"
            >
              Done
            </button>
          </div>
        </footer>
      </div>
    </Modal>
  );
};
