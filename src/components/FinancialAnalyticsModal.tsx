import { walletSavingsTotals } from "../utils/walletSavings";
import { GuideButton } from "./ContextGuideControls";
import React, { useState, useMemo } from "react";
import { X, Sparkles, ShieldCheck, CreditCard, TrendingUp, Target, Plus, Pin, PieChart } from "lucide-react";
import { parseMonthKey } from "../utils/dateHelpers";
import { SavingsGoal, UnifiedFinanceData } from "../types/finance";
import {
  calculateCashflowMomentum,
  calculateSafeToSpend,
  calculateMonthlyDepositNeeded
} from "../utils/financialAnalytics";
import { readDebtPeriodBreakdown, reconcileDebt } from "../utils/debtReconciliation";
import { computeCreditCardTotals } from "../utils/creditCards";
import { readBudgetSpending } from "../utils/budgeting";
import { normalizeGoalMonths, readGoalProgress, readSavingsGoalProgress } from "../utils/goalProgress";
import { formatMoney } from "../utils/currency";
import { Modal } from "./ui/Modal";
import { CategorySpendingBreakdown } from "./CategorySpendingBreakdown";

const debtColors = ["bg-rose-500", "bg-amber-500", "bg-cyan-500", "bg-violet-500", "bg-emerald-500"];

type AnalyticsTab = "overview" | "cashflow" | "debt" | "goals";

interface FinancialAnalyticsModalProps {
  isOpen: boolean;
  initialTab?: "overview" | "debt";
  onClose: () => void;
  onOpenTransactionHistory?: () => void;
  onGoalMonthsChange?: (months: number) => void;
  onAdditionalGoalMonthsChange?: (goalId: string, months: number) => void;
  onEditGoal?: (goal?: SavingsGoal) => void;
  onAddGoal?: () => void;
  onTogglePinGoal?: (goalId: string) => void;
  globalData: UnifiedFinanceData;
  selectedMonth: string;
  totalLiquid: number;
  totalUnpaidCommitments: number;
}

export const FinancialAnalyticsModal: React.FC<FinancialAnalyticsModalProps> = ({
  isOpen,
  initialTab = "overview",
  onClose,
  onOpenTransactionHistory,
  onGoalMonthsChange,
  onAdditionalGoalMonthsChange,
  onEditGoal,
  onAddGoal,
  onTogglePinGoal,
  globalData,
  selectedMonth,
  totalUnpaidCommitments
}) => {
  const [activeTab, setActiveTab] = useState<AnalyticsTab>(initialTab);
  const [debtScope, setDebtScope] = useState<"month" | "year" | "overall">("overall");
  const selectedYearNum = parseMonthKey(selectedMonth).getFullYear();
  const [debtYearOverride, setDebtYearOverride] = useState<{ base: number; value: number } | null>(null);
  const selectedDebtYear = debtYearOverride?.base === selectedYearNum ? debtYearOverride.value : selectedYearNum;
  const setSelectedDebtYear = (value: number) => setDebtYearOverride({ base: selectedYearNum, value });
  const savedGoalMonths = normalizeGoalMonths(globalData.settings?.goalMonths);
  const [goalMonthsOverride, setGoalMonthsOverride] = useState<{ base: number; value: number } | null>(null);
  const goalMonths = goalMonthsOverride?.base === savedGoalMonths ? goalMonthsOverride.value : savedGoalMonths;
  const setGoalMonths = (value: number) => setGoalMonthsOverride({ base: savedGoalMonths, value });
  const [now] = useState(() => new Date());

  const savingsTotals = walletSavingsTotals(globalData);
  const cardReserve = computeCreditCardTotals(globalData, selectedMonth).totalCardReserve;
  const safeToSpend = calculateSafeToSpend(savingsTotals.available, totalUnpaidCommitments + cardReserve);
  const currentMonthDate = parseMonthKey(selectedMonth);
  const isCurrentActiveMonth = now.getFullYear() === currentMonthDate.getFullYear() && now.getMonth() === currentMonthDate.getMonth();
  const totalDaysInMonth = new Date(currentMonthDate.getFullYear(), currentMonthDate.getMonth() + 1, 0).getDate();
  const remainingDays = isCurrentActiveMonth ? Math.max(1, totalDaysInMonth - now.getDate() + 1) : totalDaysInMonth;

  const goal = readGoalProgress(globalData);
  const goalBalance = goal.amount;
  const targetFund = goal.target;
  const walletLabel = goal.walletLabel;
  const monthlyDepositNeeded = calculateMonthlyDepositNeeded(targetFund, goalBalance, goalMonths);

  const debt = useMemo(() => reconcileDebt(globalData, selectedMonth), [globalData, selectedMonth]);
  const creditCardTotals = useMemo(
    () => computeCreditCardTotals(globalData, selectedMonth, debt),
    [globalData, selectedMonth, debt]
  );
  const debtPeriods = readDebtPeriodBreakdown(globalData, selectedMonth, selectedDebtYear, undefined, debt);
  const debtLoans = debt.activeLoans;
  // Keep the breakdown's balance order; only the runway list uses installments left.
  const runwayLoans = [...debtLoans].sort((a, b) => {
    const left = a.status === "incomplete" ? Infinity : a.totalMonths - a.paidInstallments;
    const right = b.status === "incomplete" ? Infinity : b.totalMonths - b.paidInstallments;
    return left === right ? 0 : left - right;
  });

  const sparklineData = useMemo(
    () => calculateCashflowMomentum(globalData, selectedMonth),
    [globalData, selectedMonth]
  );

  const monthSpending = useMemo(
    () => readBudgetSpending(globalData, selectedMonth),
    [globalData, selectedMonth]
  );
  const monthSpendingCategories = useMemo(
    () =>
      Object.entries(monthSpending.byCategory)
        .filter(([, amount]) => amount > 0)
        .map(([category, amount]) => ({ category, amount })),
    [monthSpending.byCategory]
  );

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      variant="floating"
      ariaLabel="Financial Intelligence Modal"
    >
      <div data-guide-screen={`runway-${activeTab}`}
        className="bg-surface-elevated border border-subtle rounded-3xl p-5 sm:p-6 w-full max-w-2xl space-y-5 shadow-2xl max-h-[88vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between pb-3 border-b border-subtle">
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <Sparkles size={16} className="shrink-0 text-amber-400" />
              <h3 data-guide-target="analytics-content" className="text-sm font-bold uppercase tracking-wider text-strong">
                Financial Intelligence &amp; Runway ({selectedMonth})
              </h3>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1"><GuideButton screen={`runway-${activeTab}`} name="Runway and analytics" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close analytics modal"
            className="grid min-h-9 min-w-9 place-items-center text-faint hover:text-strong hover:bg-fill rounded-full transition"
            title="Close (Esc)"
          >
            <X size={16} />
          </button>
          </div>
        </div>

        <div data-guide-target="analytics-tabs" className="flex gap-4 border-b border-subtle overflow-x-auto whitespace-nowrap hide-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`pb-2 text-xs font-semibold uppercase tracking-wide transition ${
              activeTab === "overview"
                ? "text-strong border-b-2 border-emerald-500"
                : "text-faint hover:text-secondary"
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("cashflow")}
            className={`pb-2 text-xs font-semibold uppercase tracking-wide transition ${
              activeTab === "cashflow"
                ? "text-strong border-b-2 border-blue-500"
                : "text-faint hover:text-secondary"
            }`}
          >
            Cashflow
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("debt")}
            className={`pb-2 text-xs font-semibold uppercase tracking-wide transition ${
              activeTab === "debt"
                ? "text-strong border-b-2 border-purple-500"
                : "text-faint hover:text-secondary"
            }`}
          >
            Debt
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("goals")}
            className={`pb-2 text-xs font-semibold uppercase tracking-wide transition ${
              activeTab === "goals"
                ? "text-strong border-b-2 border-amber-500"
                : "text-faint hover:text-secondary"
            }`}
          >
            Goals
          </button>
        </div>

        {activeTab === "overview" && (
          <div className="space-y-4">
            <div className="bg-surface-sunken border border-subtle rounded-2xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase font-semibold text-faint tracking-wider flex items-center gap-1">
                  <ShieldCheck size={12} className="text-emerald-400" /> Safe to Spend
                </span>
                <span className="text-[10px] text-faint font-mono">{remainingDays}d left in month</span>
              </div>
              <div className="text-2xl font-bold font-mono text-emerald-400 mt-2">
                {formatMoney(safeToSpend)}
              </div>
              <div className="text-[10px] text-faint mt-1 font-mono">
                {cardReserve > 0
                  ? `Cash after savings minus commitments & ${formatMoney(cardReserve)} in card swipes`
                  : "Cash after savings minus all remaining unpaid commitments"}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                aria-label="Inspect monthly spending"
                onClick={() => setActiveTab("cashflow")}
                className="rounded-2xl border border-subtle bg-surface-sunken p-3.5 text-left transition hover:border-blue-500/35 hover:bg-surface"
              >
                <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                  <TrendingUp size={12} className="text-blue-400 shrink-0" aria-hidden="true" />
                  Month spending
                </span>
                <span className="privacy-blur mt-1.5 block font-mono text-sm font-bold text-strong">
                  {formatMoney(monthSpending.spent)}
                </span>
                <span className="mt-1 block text-[11px] text-faint">
                  {monthSpendingCategories.length} {monthSpendingCategories.length === 1 ? "category" : "categories"} · See breakdown
                </span>
              </button>

              <button
                type="button"
                aria-label="Inspect installment plans"
                onClick={() => setActiveTab("debt")}
                className="rounded-2xl border border-subtle bg-surface-sunken p-3.5 text-left transition hover:border-purple-500/35 hover:bg-surface"
              >
                <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                  <CreditCard size={12} className="text-purple-400 shrink-0" aria-hidden="true" />
                  Installments
                </span>
                <span className="privacy-blur mt-1.5 block font-mono text-sm font-bold text-strong">
                  {!debt.isComplete
                    ? "Review needed"
                    : debtLoans.length === 0
                      ? "None active"
                      : formatMoney(debt.remainingScheduled)}
                </span>
                <span className="mt-1 block text-[11px] text-faint">
                  {debtLoans.length} active {debtLoans.length === 1 ? "plan" : "plans"} · See schedule
                </span>
              </button>

              <button
                type="button"
                aria-label="Inspect milestone progress"
                onClick={() => setActiveTab("goals")}
                className="rounded-2xl border border-subtle bg-surface-sunken p-3.5 text-left transition hover:border-amber-500/35 hover:bg-surface"
              >
                <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                  <Target size={12} className="text-amber-400 shrink-0" aria-hidden="true" />
                  Target progress
                </span>
                <span className="privacy-blur mt-1.5 block font-mono text-sm font-bold text-strong">
                  {targetFund > 0 ? `${Math.min(100, (goalBalance / targetFund) * 100).toFixed(1)}%` : "Not set"}
                </span>
                <span className="mt-1 block truncate text-[11px] text-faint">
                  {walletLabel} · See pace
                </span>
              </button>
            </div>
          </div>
        )}

        {activeTab === "cashflow" && (
          <div className="space-y-3">
            <div className="bg-surface-sunken border border-subtle rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-secondary flex items-center gap-1.5">
                  <TrendingUp size={13} className="text-emerald-400" />
                  6-Month Cashflow Momentum (Inflow vs. Commitments)
                </span>
              </div>

              {globalData.library.receivables.some(r => r.frequency === "No Specific Date") && <p className="text-xs text-muted">No-date inflows are excluded from dated projections. Their unpaid balances remain in Pending Inflows.</p>}
              <div className="grid grid-cols-6 gap-1.5 pt-2 items-end h-28">
                {sparklineData.map((d, i) => {
                  const maxVal = Math.max(...sparklineData.map(x => Math.max(x.inflow, x.bills)), 60000);
                  const inflowHeight = Math.max(12, (d.inflow / maxVal) * 100);
                  const billsHeight = Math.max(12, (d.bills / maxVal) * 100);

                  return (
                    <div key={i} className={`flex flex-col items-center gap-1.5 h-full justify-end p-1 rounded-xl transition ${d.isCurrent ? "bg-inverse/[0.08] border border-inverse/[0.12]" : ""}`}>
                      <div className="w-full flex items-end justify-center gap-1 h-16">
                        <div
                          className="w-2.5 bg-emerald-500/80 rounded-t-sm shadow-[0_0_8px_rgba(16,185,129,0.3)] transition-all"
                          style={{ height: `${inflowHeight}%` }}
                          title={`Inflow: ${formatMoney(d.inflow, { decimals: 0 })}`}
                        />
                        <div
                          className="w-2.5 bg-rose-500/80 rounded-t-sm shadow-[0_0_8px_rgba(244,63,94,0.3)] transition-all"
                          style={{ height: `${billsHeight}%` }}
                          title={`Commitments: ${formatMoney(d.bills, { decimals: 0 })}`}
                        />
                      </div>
                      <span className={`text-[10px] font-mono ${d.isCurrent ? "text-strong font-bold" : "text-faint"}`}>
                        {d.month}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <section aria-label={`Spending by category in ${selectedMonth}`} className="bg-surface-sunken border border-subtle rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-secondary flex items-center gap-1.5">
                  <PieChart size={13} className="text-blue-400" aria-hidden="true" />
                  Spending by Category ({selectedMonth})
                </span>
                <span className="privacy-blur font-mono font-bold text-strong">
                  {formatMoney(monthSpending.spent)}
                </span>
              </div>
              {monthSpendingCategories.length > 0 ? (
                <>
                  <CategorySpendingBreakdown
                    items={monthSpendingCategories}
                    total={monthSpending.spent}
                    ariaLabel={`Category breakdown for ${selectedMonth}`}
                  />
                  <p className="text-[11px] text-muted">
                    Includes dated expenses, paid commitments by payment date, and transfer fees. Internal wallet transfers are excluded.
                  </p>
                </>
              ) : (
                <p className="text-xs text-muted">
                  No dated spending recorded in {selectedMonth} yet.
                </p>
              )}
              {monthSpending.excluded > 0 && (
                <p className="text-[11px] text-warning">
                  {monthSpending.excluded} record{monthSpending.excluded === 1 ? "" : "s"} need review and were excluded from this breakdown.
                </p>
              )}
            </section>
          </div>
        )}

        {activeTab === "debt" && (
          <div className="space-y-2.5">
            <div role="group" aria-label="Debt timeframe" className="grid grid-cols-3 gap-1 rounded-xl bg-fill p-1">
              {([
                { id: "month", label: "Month" },
                { id: "year", label: "Year" },
                { id: "overall", label: "Overall" },
              ] as const).map(scope => (
                <button
                  key={scope.id}
                  type="button"
                  aria-pressed={debtScope === scope.id}
                  onClick={() => setDebtScope(scope.id)}
                  className={`min-h-9 rounded-lg px-2 text-xs font-semibold transition ${
                    debtScope === scope.id
                      ? "bg-surface-elevated text-strong shadow-sm"
                      : "text-muted hover:text-primary"
                  }`}
                >
                  {scope.label}
                </button>
              ))}
            </div>

            {debtScope === "month" && (
              <>
                <section aria-label={`Debt for ${selectedMonth}`} className="debt-summary-card min-w-0 overflow-hidden rounded-3xl border border-subtle p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-2 font-semibold text-primary"><CreditCard size={15} aria-hidden="true" /> {selectedMonth} installments</span>
                    <span className="text-muted">{debtPeriods.month.items.length} {debtPeriods.month.items.length === 1 ? "plan" : "plans"} due</span>
                  </div>
                  <dl className="mt-5">
                    <dt className="text-xs text-muted">Scheduled in {selectedMonth}</dt>
                    <dd className="privacy-blur mt-1 break-all font-mono text-3xl font-bold tracking-tight text-strong">
                      {debtPeriods.month.scheduled === null ? "Review needed" : formatMoney(debtPeriods.month.scheduled)}
                    </dd>
                  </dl>
                  <dl className="mt-5 grid min-w-0 grid-cols-2 gap-4 border-t border-subtle pt-4 text-xs">
                    <div className="min-w-0">
                      <dt className="text-muted">Paid for {selectedMonth}</dt>
                      <dd className="privacy-blur mt-1 break-all font-mono text-base font-semibold text-positive">
                        {formatMoney(debtPeriods.month.paid)}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-muted">Remaining in {selectedMonth}</dt>
                      <dd className="privacy-blur mt-1 break-all font-mono text-base font-semibold text-primary">
                        {debtPeriods.month.remaining === null ? "Review needed" : formatMoney(debtPeriods.month.remaining)}
                      </dd>
                    </div>
                  </dl>
                </section>

                {debtPeriods.month.items.length === 0 ? (
                  <div className="bg-surface-sunken border border-subtle rounded-xl p-4 text-center text-xs text-faint">
                    {debt.isComplete
                      ? `No loan installments scheduled in ${selectedMonth}. Check Year or Overall to see upcoming plans.`
                      : "Debt history needs review before confirming monthly installments."}
                  </div>
                ) : (
                  <ol aria-label={`${selectedMonth} installment plans`} className="space-y-2">
                    {debtPeriods.month.items.map(item => (
                      <li key={item.id} className="bg-surface-sunken border border-subtle rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="min-w-0 flex-1 break-words">
                          <span className="privacy-blur font-semibold text-strong">{item.name}{item.archived && " · Archived"}</span>
                          <span className="text-[10px] text-faint block font-mono">
                            Due Day {item.dueDay} · {item.startMonth} – {item.endMonth}
                          </span>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <span className="privacy-blur block font-semibold text-strong">
                            {item.amount === null ? "Review needed" : formatMoney(item.amount)}
                          </span>
                          <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${item.paid ? "bg-emerald-500/15 text-emerald-500" : item.isUpcoming ? "bg-blue-500/15 text-blue-400" : "bg-amber-500/15 text-amber-500"}`}>
                            {item.paid ? "Paid" : item.isUpcoming ? "Upcoming" : "Pending"}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </>
            )}

            {debtScope === "year" && (
              <>
                {debtPeriods.year.availableYears.length > 1 && (
                  <div role="group" aria-label="Debt year" className="flex flex-wrap gap-1.5">
                    {debtPeriods.year.availableYears.map(yr => (
                      <button
                        key={yr}
                        type="button"
                        aria-pressed={debtPeriods.year.year === yr}
                        onClick={() => setSelectedDebtYear(yr)}
                        className={`min-h-8 rounded-lg border px-3 text-xs font-mono font-semibold transition ${
                          debtPeriods.year.year === yr
                            ? "border-blue-500 bg-blue-600/15 text-strong"
                            : "border-subtle bg-surface-sunken text-muted hover:text-primary"
                        }`}
                      >
                        {yr}
                      </button>
                    ))}
                  </div>
                )}

                <section aria-label={`Debt for ${debtPeriods.year.year}`} className="debt-summary-card min-w-0 overflow-hidden rounded-3xl border border-subtle p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-2 font-semibold text-primary"><CreditCard size={15} aria-hidden="true" /> {debtPeriods.year.year} installment schedule</span>
                    <span className="text-muted">{debtPeriods.year.items.length} {debtPeriods.year.items.length === 1 ? "plan" : "plans"}</span>
                  </div>
                  <dl className="mt-5">
                    <dt className="text-xs text-muted">Total scheduled in {debtPeriods.year.year}</dt>
                    <dd className="privacy-blur mt-1 break-all font-mono text-3xl font-bold tracking-tight text-strong">
                      {debtPeriods.year.scheduled === null ? "Review needed" : formatMoney(debtPeriods.year.scheduled)}
                    </dd>
                  </dl>
                  <dl className="mt-5 grid min-w-0 grid-cols-2 gap-4 border-t border-subtle pt-4 text-xs">
                    <div className="min-w-0">
                      <dt className="text-muted">Paid in {debtPeriods.year.year}</dt>
                      <dd className="privacy-blur mt-1 break-all font-mono text-base font-semibold text-positive">
                        {formatMoney(debtPeriods.year.paid)}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-muted">Remaining in {debtPeriods.year.year}</dt>
                      <dd className="privacy-blur mt-1 break-all font-mono text-base font-semibold text-primary">
                        {debtPeriods.year.remaining === null ? "Review needed" : formatMoney(debtPeriods.year.remaining)}
                      </dd>
                    </div>
                  </dl>
                </section>

                {debtPeriods.year.items.length === 0 ? (
                  <div className="bg-surface-sunken border border-subtle rounded-xl p-4 text-center text-xs text-faint">
                    {debt.isComplete
                      ? `No loan installments scheduled in ${debtPeriods.year.year}.`
                      : "Debt history needs review before confirming yearly totals."}
                  </div>
                ) : (
                  <ol aria-label={`${debtPeriods.year.year} installment plans`} className="space-y-2">
                    {debtPeriods.year.items.map(item => {
                      const pct = item.installmentsInYear > 0 ? Math.min(100, (item.paidInYear / item.installmentsInYear) * 100) : 0;
                      return (
                        <li key={item.id} className="bg-surface-sunken border border-subtle rounded-xl p-3 space-y-2">
                          <div className="flex flex-wrap justify-between items-start gap-2 text-xs">
                            <div className="min-w-0 flex-1 break-words">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="privacy-blur font-semibold text-strong">{item.name}{item.archived && " · Archived"}</span>
                                {item.isUpcoming && (
                                  <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-semibold text-blue-400">
                                    Starts {item.startMonth}
                                  </span>
                                )}
                              </div>
                              <span className="text-[10px] text-faint block font-mono">
                                {item.monthlyAmount === null ? "Amount needs review" : `${formatMoney(item.monthlyAmount)}/mo`} · {item.installmentsInYear} {item.installmentsInYear === 1 ? "month" : "months"} in {debtPeriods.year.year}
                              </span>
                            </div>
                            <div className="text-right font-mono shrink-0">
                              <span className="text-xs text-violet-accent font-semibold">
                                {item.paidInYear} of {item.installmentsInYear} paid
                              </span>
                              <span className="privacy-blur text-[10px] text-faint block">
                                {item.remainingInYear === null ? "Review needed" : `${formatMoney(item.remainingInYear)} left`}
                              </span>
                            </div>
                          </div>
                          <div className="w-full bg-inverse/[0.05] rounded-full h-1.5 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-purple-500 to-indigo-500 transition-all duration-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </>
            )}

            {debtScope === "overall" && (
              <>
                <section aria-label="Debt overview" className="debt-summary-card min-w-0 overflow-hidden rounded-3xl border border-subtle p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-2 font-semibold text-primary"><CreditCard size={15} aria-hidden="true" /> Your installment debt</span>
                    <span className="text-muted">
                      {debtLoans.length} active
                      {debt.upcomingLoans.length > 0 ? ` · ${debt.upcomingLoans.length} upcoming` : ""}
                      {" · "}{debt.completedLoans.length} completed
                    </span>
                  </div>
                  <dl className="mt-5">
                    <dt className="text-xs text-muted">Remaining scheduled payments</dt>
                    <dd className="privacy-blur mt-1 break-all font-mono text-3xl font-bold tracking-tight text-strong">{debt.isComplete ? formatMoney(debt.remainingScheduled) : "Review needed"}</dd>
                  </dl>
                  <dl className="mt-5 grid min-w-0 grid-cols-2 gap-4 border-t border-subtle pt-4 text-xs">
                    <div className="min-w-0"><dt className="text-muted">Scheduled in {selectedMonth}</dt><dd className="privacy-blur mt-1 break-all font-mono text-base font-semibold text-primary">{debt.monthlyScheduled === null ? "Review needed" : formatMoney(debt.monthlyScheduled)}</dd></div>
                    <div className="min-w-0"><dt className="text-muted">Last planned payment</dt><dd className="mt-1 break-words text-sm font-semibold text-primary">{debt.scheduledFinish ?? (debt.finishStatus === "past-due" ? "Overdue schedule" : debt.finishStatus === "review" ? "Review needed" : "No payments left")}</dd></div>
                  </dl>
                </section>
                <p className="text-xs leading-relaxed text-muted">
                  Monthly scheduled amounts include payments already settled. The last planned payment includes upcoming plans and assumes the saved schedule is met; it is not a lender payoff quote.
                  {debt.finishStatus === "past-due" && " An ended plan still has unpaid installments. Review its payments before estimating a finish date."}
                  {debt.approximate && " Includes legacy timing estimates."}
                  {!debt.isComplete && " Some schedules or payment history need review."}
                </p>
                {creditCardTotals.hasActiveCards && (creditCardTotals.totalBalanceOwed > 0 || creditCardTotals.totalInstallmentHold > 0) && (
                  <section aria-label="Credit card balances" className="rounded-2xl border border-subtle bg-surface-sunken p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                        <CreditCard size={14} className="text-blue-400" aria-hidden="true" />
                        Credit Cards &amp; Pay-Later
                      </span>
                      <span className="privacy-blur font-mono text-xs font-semibold text-strong">
                        {formatMoney(creditCardTotals.totalBalanceOwed)} owed
                      </span>
                    </div>
                    <ul className="space-y-2">
                      {creditCardTotals.cards.map(summary => {
                        const barTone =
                          summary.utilizationTone === "rose"
                            ? "bg-rose-500"
                            : summary.utilizationTone === "amber"
                              ? "bg-amber-500"
                              : "bg-emerald-500";
                        return (
                          <li key={summary.card.id} className="rounded-xl border border-subtle bg-surface p-3 space-y-1.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="privacy-blur font-semibold text-strong truncate">{summary.card.label}</span>
                              <span className="privacy-blur font-mono font-semibold text-primary shrink-0">
                                {formatMoney(summary.balanceOwed)}
                              </span>
                            </div>
                            <div aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-fill">
                              <div
                                className={`h-full rounded-full ${barTone}`}
                                style={{ width: `${Math.min(100, summary.utilizationPercent)}%` }}
                              />
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-faint font-mono">
                              <span>{summary.utilizationPercent}% of {formatMoney(summary.card.creditLimit)}</span>
                              {summary.installmentHold > 0 ? (
                                <span>+{formatMoney(summary.installmentHold)} held (in runway below)</span>
                              ) : summary.statementCycle && summary.balanceOwed > 0 ? (
                                <span>Due now {formatMoney(summary.statementCycle.dueThisCycle)}</span>
                              ) : (
                                <span>Avail {formatMoney(summary.availableCredit)}</span>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}
                {debt.upcomingLoans.length > 0 && (
                  <div className="rounded-xl bg-surface-sunken p-3 text-xs text-muted space-y-1">
                    <p>
                      {debt.upcomingLoans.length} upcoming {debt.upcomingLoans.length === 1 ? "plan" : "plans"} ·{" "}
                      <span className="privacy-blur font-mono text-primary font-semibold">
                        {debt.upcomingScheduled === null ? "Review needed" : formatMoney(debt.upcomingScheduled)}
                      </span>{" "}
                      scheduled separately from active debt.
                    </p>
                    {debtPeriods.overall.combinedRemaining !== null && debt.remainingScheduled > 0 && (
                      <p className="text-[11px] text-faint">
                        Combined overall (Active + Upcoming):{" "}
                        <span className="privacy-blur font-mono font-semibold text-strong">
                          {formatMoney(debtPeriods.overall.combinedRemaining)}
                        </span>
                      </p>
                    )}
                  </div>
                )}
                {debt.isComplete && debt.remainingScheduled > 0 && (
                  <section aria-label="Active debt breakdown" className="rounded-2xl border border-subtle p-4">
                    <h4 className="text-xs font-semibold text-primary">Debt breakdown</h4>
                    <div aria-hidden="true" className="mt-3 flex h-2 overflow-hidden rounded-full bg-fill">
                      {debtLoans.map((loan, index) => <span key={loan.id} className={debtColors[index % debtColors.length]} style={{ width: `${(loan.remainingScheduled ?? 0) / debt.remainingScheduled * 100}%` }} />)}
                    </div>
                    <ul className="mt-3 grid min-w-0 gap-2 text-xs sm:grid-cols-2">
                      {debtLoans.map((loan, index) => <li key={loan.id} className="flex min-w-0 items-start gap-2"><span aria-hidden="true" className={`mt-1 h-2 w-2 shrink-0 rounded-full ${debtColors[index % debtColors.length]}`} /><span className="privacy-blur min-w-0 break-words text-secondary">{loan.name}</span><span className="ml-auto shrink-0 font-mono text-muted">{((loan.remainingScheduled ?? 0) / debt.remainingScheduled * 100).toFixed(1)}%</span></li>)}
                    </ul>
                  </section>
                )}
                <p className="text-xs text-muted">{debt.isComplete ? "Recorded paid" : "Known paid"}: <span className="privacy-blur font-mono text-primary">{formatMoney(debt.totalPaid)}</span>{debt.approximate ? " · Includes estimates" : ""}</p>
                {onOpenTransactionHistory && <button type="button" onClick={onOpenTransactionHistory} className="min-h-11 rounded-xl bg-fill px-3 text-xs font-semibold text-primary hover:bg-fill-strong">View payment history</button>}
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-secondary flex items-center gap-1.5">
                    <CreditCard size={13} className="text-violet-accent" />
                    Active Debt Freedom Runway
                  </span>
                  <span className="text-[10px] text-faint font-mono">
                    {debt.isComplete ? `${debtLoans.length} Active ${debtLoans.length === 1 ? "Installment" : "Installments"}` : "Review loan history"}
                  </span>
                </div>

                {debtLoans.length > 0 && <p className="text-xs text-muted">Fewest installments left first. Plans needing review appear last.</p>}

                {debtLoans.length === 0 ? (
                  <div className="bg-surface-sunken border border-subtle rounded-xl p-4 text-center text-xs text-faint">
                    {debt.isComplete ? "No active loans or installments for this period." : "Debt history needs review before confirming the balance."}
                  </div>
                ) : (
                  <ol aria-label="Active installment plans" className="space-y-2">
                    {runwayLoans.map(loan => (
                      <li key={loan.id} className="bg-surface-sunken border border-subtle rounded-xl p-3 space-y-2">
                        <div className="flex flex-wrap justify-between items-start gap-3 text-xs">
                          <div className="min-w-0 flex-1 break-words">
                            <span className="privacy-blur font-semibold text-strong">{loan.name}{loan.archived && " · Archived"}</span>
                            <span className="text-[10px] text-faint block font-mono">
                              {loan.monthlyAmount === null ? "Scheduled amount needs review" : `${formatMoney(loan.monthlyAmount)}/mo`} • Ends {loan.endMonth}
                            </span>
                          </div>
                          <div className="text-right font-mono">
                            <span className="text-xs text-violet-accent font-semibold">
                              {loan.status === "incomplete" ? "History needs review" : `Month ${loan.paidInstallments} of ${loan.totalMonths}`}
                            </span>
                            <span className="text-[10px] text-faint block">
                              {loan.remainingScheduled === null ? "Review needed" : `${formatMoney(loan.remainingScheduled)} left`}
                            </span>
                          </div>
                        </div>

                        <div className="w-full bg-inverse/[0.05] rounded-full h-1.5 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-purple-500 to-indigo-500 transition-all duration-500"
                            style={{ width: `${loan.progressPercent}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ol>
                )}

                {debt.upcomingLoans.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                        Upcoming Installment Plans
                      </span>
                      <span className="text-[10px] text-faint font-mono">
                        {debt.upcomingLoans.length} {debt.upcomingLoans.length === 1 ? "Upcoming" : "Upcoming"}
                      </span>
                    </div>
                    <ol aria-label="Upcoming installment plans" className="space-y-2">
                      {debt.upcomingLoans.map(loan => (
                        <li key={loan.id} className="bg-surface-sunken border border-blue-500/25 rounded-xl p-3 space-y-1.5">
                          <div className="flex flex-wrap justify-between items-start gap-3 text-xs">
                            <div className="min-w-0 flex-1 break-words">
                              <span className="privacy-blur font-semibold text-strong">{loan.name}{loan.archived && " · Archived"}</span>
                              <span className="text-[10px] text-faint block font-mono">
                                {loan.monthlyAmount === null ? "Scheduled amount needs review" : `${formatMoney(loan.monthlyAmount)}/mo`} • Starts {loan.startMonth} • Ends {loan.endMonth}
                              </span>
                            </div>
                            <div className="text-right font-mono shrink-0">
                              <span className="text-xs text-blue-400 font-semibold">
                                {loan.totalMonths} {loan.totalMonths === 1 ? "month" : "months"}
                              </span>
                              <span className="privacy-blur text-[10px] text-faint block">
                                {loan.remainingScheduled === null ? "Review needed" : `${formatMoney(loan.remainingScheduled)} scheduled`}
                              </span>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                {debt.completedLoans.length > 0 && (
                  <details className="rounded-xl bg-surface-sunken p-3 text-xs">
                    <summary className="cursor-pointer text-secondary">Completed loans ({debt.completedLoans.length})</summary>
                    <ul className="mt-2 space-y-2 text-muted">
                      {debt.completedLoans.map(loan => <li key={loan.id} className="flex flex-wrap justify-between gap-2"><span>{loan.name}{loan.archived && " · Archived"}</span><span className="font-mono">{formatMoney(loan.totalPaid)} recorded paid</span></li>)}
                    </ul>
                  </details>
                )}
              </>
            )}
          </div>
        )}

        {activeTab === "goals" && targetFund <= 0 && !(globalData.settings?.additionalGoals?.length) && (
          <div className="rounded-xl bg-surface-sunken p-4 space-y-3">
            <p className="text-sm text-muted">
              Set a savings goal to see your monthly deposit pace.
            </p>
            {onAddGoal && (
              <button
                type="button"
                onClick={onAddGoal}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white transition hover:bg-blue-500"
              >
                <Plus size={14} aria-hidden="true" /> Add goal
              </button>
            )}
          </div>
        )}

        {activeTab === "goals" && (targetFund > 0 || (globalData.settings?.additionalGoals?.length ?? 0) > 0) && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted">
                All your savings goals. Pin one to highlight it on Dashboard.
              </p>
              {onAddGoal && (
                <button
                  type="button"
                  onClick={onAddGoal}
                  className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white transition hover:bg-blue-500"
                >
                  <Plus size={13} aria-hidden="true" /> Add goal
                </button>
              )}
            </div>
            {targetFund > 0 && (
              <>
                <p className="text-xs text-muted">Tracking {goal.source === "savings" ? "Savings only" : goal.source === "sinking_fund" ? "Sinking fund" : goal.source === "manual" ? "Manual amount" : "wallet balance"} in {walletLabel}. Linking a goal does not move or set aside money.</p>
                {goal.needsReview && <p role="status" className="text-xs text-warning">Review the linked wallet and Savings before relying on this progress.</p>}
                <div className="bg-surface-sunken border border-subtle rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-400">
                      <Target size={13} />
                      <span>{globalData?.settings?.goalName || "Milestone Goal"}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-mono text-muted bg-inverse/[0.05] px-2 py-0.5 rounded-full border border-subtle">
                        {walletLabel}
                      </span>
                      {onTogglePinGoal && (
                        <button
                          type="button"
                          aria-pressed={globalData.settings?.pinnedGoalId === "primary"}
                          onClick={() => onTogglePinGoal("primary")}
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                            globalData.settings?.pinnedGoalId === "primary"
                              ? "bg-blue-500/20 text-blue-400"
                              : "bg-fill text-muted hover:bg-fill-strong hover:text-primary"
                          }`}
                        >
                          <Pin size={11} aria-hidden="true" />
                          {globalData.settings?.pinnedGoalId === "primary" ? "Pinned" : "Pin"}
                        </button>
                      )}
                      {onEditGoal && (
                        <button
                          type="button"
                          onClick={() => onEditGoal()}
                          className="rounded-lg bg-fill px-2.5 py-1 text-[11px] font-semibold text-primary transition hover:bg-fill-strong"
                        >
                          Edit goal
                        </button>
                      )}
                    </div>
                  </div>

                  <label className="flex flex-wrap items-center gap-2 text-xs text-secondary">
                    Save over
                    <select value={goalMonths} onChange={event => {
                      const next = Number(event.target.value);
                      setGoalMonths(next);
                      onGoalMonthsChange?.(next);
                    }}
                      className="rounded-lg border border-strong bg-surface-input px-2 py-1 text-xs text-strong cursor-pointer">
                      {[1, 3, 6, 12, 24].map(months => (
                        <option key={months} value={months}>{months} {months === 1 ? "month" : "months"}</option>
                      ))}
                    </select>
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
                    <div className="bg-surface border border-subtle rounded-xl p-3">
                      <div className="text-[10px] text-faint uppercase font-semibold">
                        {goal.isMixed
                          ? "Combined Progress"
                          : goal.source === "manual"
                            ? "Saved Progress (Manual)"
                            : goal.source === "sinking_fund"
                              ? `${walletLabel} Sinking Fund`
                              : `${walletLabel} ${goal.source === "savings" ? "Savings" : "Balance"}`}
                      </div>
                      <div className="text-base font-bold font-mono text-strong mt-0.5">
                        {formatMoney(goalBalance)}
                        <span className="text-[11px] text-faint font-normal block sm:inline sm:ml-1">
                          / {formatMoney(targetFund)}
                        </span>
                      </div>
                    </div>

                    <div className="bg-surface border border-subtle rounded-xl p-3">
                      <div className="text-[10px] text-faint uppercase font-semibold">
                        Monthly Deposit Needed
                      </div>
                      <div className="text-base font-bold font-mono text-blue-400 mt-0.5">
                        {formatMoney(monthlyDepositNeeded)}
                      </div>
                      <div className="text-[10px] text-faint mt-1 font-mono">
                        Estimated monthly deposit to reach your target.
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}

            {(globalData.settings?.additionalGoals ?? []).map(extra => {
              const extraProgress = readSavingsGoalProgress(globalData, extra);
              const extraMonths = normalizeGoalMonths(extra.months);
              const extraDeposit = calculateMonthlyDepositNeeded(extra.targetAmount, extraProgress.amount, extraMonths);
              const subCount = extra.subItems?.length ?? 0;
              const subDone = extra.subItems?.filter(item => item.completed).length ?? 0;
              return (
                <div key={extra.id} className="bg-surface-sunken border border-subtle rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                      <Target size={13} />
                      <span>{extra.name}</span>
                      {subCount > 0 && (
                        <span className="text-[10px] font-normal text-muted">
                          ({subDone}/{subCount} sub-goals)
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-mono text-muted bg-inverse/[0.05] px-2 py-0.5 rounded-full border border-subtle">
                        {extraProgress.walletLabel}
                      </span>
                      {onTogglePinGoal && (
                        <button
                          type="button"
                          aria-pressed={globalData.settings?.pinnedGoalId === extra.id}
                          onClick={() => onTogglePinGoal(extra.id)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                            globalData.settings?.pinnedGoalId === extra.id
                              ? "bg-blue-500/20 text-blue-400"
                              : "bg-fill text-muted hover:bg-fill-strong hover:text-primary"
                          }`}
                        >
                          <Pin size={11} aria-hidden="true" />
                          {globalData.settings?.pinnedGoalId === extra.id ? "Pinned" : "Pin"}
                        </button>
                      )}
                      {onEditGoal && (
                        <button
                          type="button"
                          onClick={() => onEditGoal(extra)}
                          className="rounded-lg bg-fill px-2.5 py-1 text-[11px] font-semibold text-primary transition hover:bg-fill-strong"
                        >
                          Edit goal
                        </button>
                      )}
                    </div>
                  </div>

                  {onAdditionalGoalMonthsChange && (
                    <label className="flex flex-wrap items-center gap-2 text-xs text-secondary">
                      Save over
                      <select
                        aria-label={`Save over for ${extra.name}`}
                        value={extraMonths}
                        onChange={event => onAdditionalGoalMonthsChange(extra.id, Number(event.target.value))}
                        className="rounded-lg border border-strong bg-surface-input px-2 py-1 text-xs text-strong cursor-pointer"
                      >
                        {[1, 3, 6, 12, 24].map(months => (
                          <option key={months} value={months}>{months} {months === 1 ? "month" : "months"}</option>
                        ))}
                      </select>
                    </label>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
                    <div className="bg-surface border border-subtle rounded-xl p-3">
                      <div className="text-[10px] text-faint uppercase font-semibold">
                        {extraProgress.isMixed
                          ? "Combined Progress"
                          : extraProgress.source === "manual"
                            ? "Saved Progress (Manual)"
                            : extraProgress.source === "sinking_fund"
                              ? `${extraProgress.walletLabel} Sinking Fund`
                              : `${extraProgress.walletLabel} ${extraProgress.source === "savings" ? "Savings" : "Balance"}`}
                      </div>
                      <div className="text-base font-bold font-mono text-strong mt-0.5">
                        {formatMoney(extraProgress.amount)}
                        <span className="text-[11px] text-faint font-normal block sm:inline sm:ml-1">
                          / {formatMoney(extra.targetAmount)}
                        </span>
                      </div>
                    </div>

                    <div className="bg-surface border border-subtle rounded-xl p-3">
                      <div className="text-[10px] text-faint uppercase font-semibold">
                        Monthly Deposit Needed
                      </div>
                      <div className="text-base font-bold font-mono text-blue-400 mt-0.5">
                        {formatMoney(extraDeposit)}
                      </div>
                      <div className="text-[10px] text-faint mt-1 font-mono">
                        Over {extraMonths} {extraMonths === 1 ? "month" : "months"} to reach your target.
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <button
          onClick={onClose}
          className="w-full bg-inverse/[0.08] hover:bg-inverse/[0.12] text-strong text-xs font-semibold py-2.5 rounded-xl transition"
        >
          Done
        </button>
      </div>
    </Modal>
  );
};
