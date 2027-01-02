import { GuideButton } from "./ContextGuideControls";
import { formatMoney } from "../utils/currency";
import { walletSavingsTotals } from "../utils/walletSavings";
import { budgetCash } from "../utils/budgeting";
import { formatHistoryDate } from "../utils/transactionDates";
import { InflowIncomeNotes } from "./InflowIncomeNotes";
import type { InflowIncomeReport } from "../utils/inflowIncome";
import React, { useState, useRef, useMemo } from "react";
import {
  History,
  ArrowDownLeft,
  ArrowRightLeft,
  Calendar,
  Receipt,
  Copy,
  TrendingUp,
  ShieldCheck,
  CreditCard,
  Wallet,
  AlertCircle,
  Banknote,
  ArrowRight,
  ChevronRight,
  CircleHelp,
  CheckCircle2,
  FileText,
  Plus,
  Pin,
  Sparkles,
  X
} from "lucide-react";
import { ErrorBoundary } from "./ErrorBoundary";
import { MilestoneProgressBar } from "./MilestoneProgressBar";
import { deferredScreen } from "./ui/deferredScreen";
import { type QuickAddAction } from "./QuickAddModal";
import { UpcomingModal } from "./UpcomingModal";
import { Modal } from "./ui/Modal";
import {
  UnifiedFinanceData,
  TransactionHistoryItem,
  BillViewModel,
  PaydayExecution, FinanceTransitionCommitter, ReceivedIncomeDraft, SavingsGoal
} from "../types/finance";
import { calculateSafeToSpend } from "../utils/financialAnalytics";
import { goalSourceLabel, selectDashboardFeaturedGoal } from "../utils/goalProgress";
import { reconcileWalletBalances, validateActiveWalletAssignment } from "../utils/financeHelpers";
import {
  buildMonthlyRecap,
  buildYearlyRecap,
  dismissRecapMonth,
  dismissYearRecap,
  isRecapMonthDismissed,
  isYearRecapDismissed,
  resolveYearRecapAvailability,
} from "../utils/monthlyRecap";

import { reconcileDebt } from "../utils/debtReconciliation";
import { computeCreditCardTotals } from "../utils/creditCards";
import { markInsightsViewed } from "../utils/dailyHabit";
import { DailyHabitCard } from "./DailyHabitCard";

const PaydayModal = deferredScreen(() => import("./PaydayModal")
  .then(module => ({ default: module.PaydayModal })), "Budget Plan");
const MonthlyRecapModal = deferredScreen(() => import("./MonthlyRecapModal")
  .then(module => ({ default: module.MonthlyRecapModal })), "Monthly Recap");
const YearWrappedStoryModal = deferredScreen(() => import("./YearWrappedStoryModal")
  .then(module => ({ default: module.YearWrappedStoryModal })), "Year Wrapped");

const carouselSlideClass = "flex w-full shrink-0 snap-center";

interface DashboardTabProps {
  globalData: UnifiedFinanceData;
  commitBudgetTransition?: FinanceTransitionCommitter;
  onBudgetMessage?: (message: string) => void;
  distributionDraft?: ReceivedIncomeDraft;
  onDistributionClose?: () => void;
  targetMilestoneFund: number;
  totalLiquid: number;
  fundProgressPercent: string;
  totalPendingReceivables: number;
  monthIncomeCollected: number;
  incomeReport?: InflowIncomeReport;
  selectedMonth: string;

  // Execution Flow
  priorityUnpaidSum: number;
  totalUnpaidCommitments: number;
  totalCardReserve?: number;
  overdueBills: BillViewModel[];
  overdueSum: number;
  paydayAllocations: Record<string, number>;
  isViewingCurrentMonth: boolean;
  latestExecution?: PaydayExecution;

  // Transactions
  recentTransactions: TransactionHistoryItem[];

  // Actions
  onOpenSettings: (tab: "general" | "baselines" | "sync" | "wallets") => void;
  onConfigureGoal?: () => void;
  onOpenAllGoals?: () => void;
  onAddGoal?: () => void;
  onEditGoal?: (goal: SavingsGoal) => void;
  onStartTour?: () => void;
  onImportNotes?: () => void;
  onUndoPaydaySplit: (executionId: string) => void;
  onJumpToOverdue: () => void;
  onCommitWallet?: (walletId: string, amount: number) => void;
  onIncrementWallet?: (walletId: string, amount: number) => void;
  onCopySummary: () => void;
  formatDateTime: (dateStr: string, loggedAt?: string | number) => string;

  // Navigation callbacks
  onNavigateToWallets?: () => void;
  onNavigateToOps?: (tab?: "bills" | "inflows" | "gigs") => void;
  onNavigateToExpenses?: () => void;
  onOpenAnalytics?: (tab?: "overview" | "debt") => void;
  onOpenYearlyModal?: () => void;
  onOpenLedger?: () => void;
  onOpenQuickExpenseSetup?: () => void;
  isCloudSignedIn?: boolean;
  onTransfer?: () => void;
  onAddMoney?: () => void;
  activeBills?: BillViewModel[];
}

export const DashboardTab: React.FC<DashboardTabProps> = ({
  globalData,
  commitBudgetTransition, onBudgetMessage, distributionDraft, onDistributionClose,
  targetMilestoneFund,
  totalLiquid,
  fundProgressPercent,
  totalPendingReceivables,
  monthIncomeCollected,
  incomeReport,
  selectedMonth,

  priorityUnpaidSum,
  totalUnpaidCommitments,
  totalCardReserve,
  overdueBills = [],
  overdueSum = 0,
  paydayAllocations = {},
  isViewingCurrentMonth,
  latestExecution,

  recentTransactions = [],

  onOpenSettings,
  onConfigureGoal,
  onOpenAllGoals,
  onAddGoal,
  onStartTour,
  onImportNotes,
  onUndoPaydaySplit,
  onJumpToOverdue,
  onCopySummary,
  formatDateTime,

  onNavigateToWallets,
  onNavigateToOps,
  onNavigateToExpenses,
  onOpenAnalytics,
  onOpenYearlyModal,
  onOpenLedger,
  onOpenQuickExpenseSetup,
  isCloudSignedIn,
  onTransfer,
  onAddMoney,
  activeBills
}) => {
  const [activeSlide, setActiveSlide] = useState(0);
  const [showPaydayModal, setShowPaydayModal] = useState(false);
  const [showUpcomingModal, setShowUpcomingModal] = useState(false);
  const [showGettingStarted, setShowGettingStarted] = useState(false);
  const [activeRecapScope, setActiveRecapScope] = useState<"month" | "year" | null>(null);
  const [showYearWrappedStory, setShowYearWrappedStory] = useState(false);
  const [recapOpenedFromBanner, setRecapOpenedFromBanner] = useState(false);
  const [dismissedRecapMonths, setDismissedRecapMonths] = useState<string[]>([]);
  const [dismissedRecapYears, setDismissedRecapYears] = useState<string[]>([]);
  const [referenceDate] = useState(() => new Date());
  const carouselRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);

  const selectedYear = selectedMonth.split(" ")[1] || "2026";
  const isDecemberMonth = selectedMonth.startsWith("December ");
  const isNewYearMonth = selectedMonth.startsWith("January ");
  const priorYearStr = String(Math.max(2000, (Number(selectedYear) || 2026) - 1));
  const yearRecapBannerCandidate = isDecemberMonth
    ? (resolveYearRecapAvailability(selectedYear, referenceDate) === "full" ? selectedYear : null)
    : isNewYearMonth
      ? (resolveYearRecapAvailability(priorYearStr, referenceDate) === "full" ? priorYearStr : null)
      : null;
  const savingsTotals = useMemo(() => walletSavingsTotals(globalData), [globalData]);
  const cardReserve = useMemo(
    () => totalCardReserve ?? computeCreditCardTotals(globalData, selectedMonth).totalCardReserve,
    [totalCardReserve, globalData, selectedMonth]
  );
  const safeToSpend = calculateSafeToSpend(savingsTotals.available, totalUnpaidCommitments + cardReserve);
  const reconciled = useMemo(() => reconcileWalletBalances(globalData), [globalData]);
  const { goal: featuredGoal, allGoals, reason: featuredReason } = useMemo(
    () => selectDashboardFeaturedGoal(globalData, targetMilestoneFund),
    [globalData, targetMilestoneFund]
  );
  const monthlyRecap = useMemo(
    () => buildMonthlyRecap(globalData, selectedMonth),
    [globalData, selectedMonth]
  );
  const yearlyRecap = useMemo(
    () => (yearRecapBannerCandidate ? buildYearlyRecap(globalData, yearRecapBannerCandidate, { referenceDate }) : null),
    [globalData, yearRecapBannerCandidate, referenceDate]
  );
  const showMonthlyRecapSlide = Boolean(monthlyRecap);
  const showYearRecapBanner = Boolean(
    yearlyRecap &&
    !dismissedRecapYears.includes(yearlyRecap.month) &&
    !isYearRecapDismissed(yearlyRecap.month)
  );
  const showMonthlyRecapBanner = Boolean(
    monthlyRecap &&
    !dismissedRecapMonths.includes(monthlyRecap.month) &&
    !isRecapMonthDismissed(monthlyRecap.month)
  );
  const handleDismissRecap = (month: string, notifyReminder = false) => {
    dismissRecapMonth(month);
    setDismissedRecapMonths(prev => (prev.includes(month) ? prev : [...prev, month]));
    if (notifyReminder) {
      onBudgetMessage?.("Recap can still be viewed anytime in your Dashboard cards.");
    }
  };
  const handleDismissYearRecap = (year: string, notifyReminder = false) => {
    dismissYearRecap(year);
    setDismissedRecapYears(prev => (prev.includes(year) ? prev : [...prev, year]));
    if (notifyReminder) {
      onBudgetMessage?.("Year recap can still be viewed anytime in Yearly Overview.");
    }
  };
  const handleOpenRecapFromBanner = () => {
    if (!monthlyRecap) return;
    handleDismissRecap(monthlyRecap.month);
    setRecapOpenedFromBanner(true);
    setActiveRecapScope("month");
  };
  const handleOpenYearRecapFromBanner = () => {
    if (!yearlyRecap) return;
    handleDismissYearRecap(yearlyRecap.month);
    setRecapOpenedFromBanner(true);
    setShowYearWrappedStory(true);
  };
  const handleCloseYearWrappedStory = () => {
    setShowYearWrappedStory(false);
    if (recapOpenedFromBanner) {
      setRecapOpenedFromBanner(false);
      onBudgetMessage?.("Year recap can still be viewed anytime in Yearly Overview.");
    }
  };
  const handleOpenYearBreakdownFromStory = () => {
    setShowYearWrappedStory(false);
    setActiveRecapScope("year");
  };
  const handleOpenRecapFromCard = () => {
    setRecapOpenedFromBanner(false);
    setActiveRecapScope("month");
  };
  const handleCloseRecapModal = () => {
    const closingScope = activeRecapScope;
    setActiveRecapScope(null);
    if (recapOpenedFromBanner) {
      setRecapOpenedFromBanner(false);
      onBudgetMessage?.(
        closingScope === "year"
          ? "Year recap can still be viewed anytime in Yearly Overview."
          : "Recap can still be viewed anytime in your Dashboard cards."
      );
    }
  };
  const activeRecap = activeRecapScope === "year" ? yearlyRecap : activeRecapScope === "month" ? monthlyRecap : null;
  const slideCount = showMonthlyRecapSlide ? 5 : 4;
  const safeActiveSlide = Math.min(activeSlide, slideCount - 1);
  const recapSlideIndex = showMonthlyRecapSlide ? 2 : -1;
  const debtSlideIndex = showMonthlyRecapSlide ? 3 : 2;
  const yearlySlideIndex = showMonthlyRecapSlide ? 4 : 3;
  const goal = featuredGoal.progress;
  const milestoneBalance = goal.amount;

  const debt = useMemo(() => reconcileDebt(globalData, selectedMonth), [globalData, selectedMonth]);
  const creditCardTotals = useMemo(
    () => computeCreditCardTotals(globalData, selectedMonth, debt),
    [globalData, selectedMonth, debt]
  );
  const debtLoans = debt.activeLoans;
  const totalDebtPrincipal = debt.remainingScheduled;
  const cardDebtOwed = creditCardTotals.totalBalanceOwed;
  const activeCardDebtCount = creditCardTotals.cards.filter(item => item.balanceOwed > 0).length;
  const combinedActiveDebt = Math.round((totalDebtPrincipal + cardDebtOwed) * 100) / 100;

  const unpaidCount = useMemo(() => {
    if (activeBills && activeBills.length > 0) {
      return activeBills.filter(b => !b.paid).length;
    }
    return overdueBills.length;
  }, [activeBills, overdueBills]);

  const handleCarouselScroll = () => {
    const container = carouselRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();
    const viewportCenter = containerRect.left + container.clientWidth / 2;

    let closestIndex = 0;
    let minDistance = Infinity;

    slideRefs.current.slice(0, slideCount).forEach((slide, idx) => {
      if (!slide) return;
      const slideRect = slide.getBoundingClientRect();
      const slideCenter = slideRect.left + slideRect.width / 2;
      const distance = Math.abs(slideCenter - viewportCenter);
      if (distance < minDistance) {
        minDistance = distance;
        closestIndex = idx;
      }
    });

    if (closestIndex !== safeActiveSlide) {
      setActiveSlide(closestIndex);
    }
  };

  const scrollToSlide = (index: number) => {
    const container = carouselRef.current;
    if (!container) return;
    const clampedIndex = Math.max(0, Math.min(index, slideCount - 1));
    const slide = slideRefs.current[clampedIndex];

    if (!slide) return;
    const targetScrollLeft = slide.offsetLeft;

    if (typeof container.scrollTo === "function") {
      container.scrollTo({
        left: targetScrollLeft,
        behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? "instant" : "smooth"
      });
    } else {
      container.scrollLeft = targetScrollLeft;
    }
    setActiveSlide(clampedIndex);
  };

  const handleQuickAddAction = (action: QuickAddAction) => {
    switch (action) {
      case "expense":
        onNavigateToExpenses?.();
        break;
      case "transfer":
        onTransfer?.();
        break;
      case "income":
        onAddMoney?.();
        break;
      case "bill":
        onNavigateToOps?.("bills");
        break;
      case "inflow":
        onNavigateToOps?.("inflows");
        break;
      case "gig":
        onNavigateToOps?.("gigs");
        break;
      case "wallet":
        onNavigateToWallets?.();
        break;
    }
  };

  const gettingStartedSteps = ([
    {
      action: "wallet",
      complete: reconciled.activeWallets.some(wallet => wallet.balance > 0 && validateActiveWalletAssignment(wallet.id, globalData.settings, globalData.wallets).ok),
      title: "Start with a wallet",
      description: "Use an existing wallet or add an account, then enter its current balance.",
      icon: Wallet,
      available: onNavigateToWallets,
    },
    {
      action: "expense",
      complete: (globalData.library.expenses?.length ?? 0) > 0,
      title: "Record your first expense",
      description: "Choose Scan or Manual, review the details, and save to the wallet you paid from.",
      icon: Receipt,
      available: onNavigateToExpenses,
    },
    {
      action: "inflow",
      complete: (globalData.library.receivables?.length ?? 0) > 0,
      title: "Track incoming money",
      description: "Add a client payment, salary, sale, or allowance. Amount and date can wait.",
      icon: ArrowDownLeft,
      available: onNavigateToOps,
    },
    {
      action: "bill",
      complete: (globalData.library.bills?.length ?? 0) > 0,
      title: "Set up a commitment",
      description: "Choose Add New Commitment to track a bill, subscription, or installment.",
      icon: Calendar,
      available: onNavigateToOps,
    },
  ] as const).filter(step => step.available);

  const getCarouselCardClass = (isActive: boolean, interactiveHover?: string) =>
    `min-w-0 flex-1 min-h-[156px] sm:min-h-[160px] dashboard-material rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-3 transition-colors ${
      isActive
        ? interactiveHover || ""
        : "cursor-pointer"
    }`;

  return (
    <div data-guide-screen="dashboard" className="space-y-5 sm:space-y-6 animate-in fade-in zoom-in-95 duration-400 ease-out">
      <GuideButton screen="dashboard" name="Dashboard" inPageHeader />

      {/* DISMISSIBLE NEW YEAR RECAP BANNER (SHOWS ONCE IN JANUARY ABOVE CARDS) */}
      {showYearRecapBanner && yearlyRecap && (
        <section
          aria-label={`${yearlyRecap.month} Year Recap`}
          className="relative dashboard-material rounded-3xl border border-amber-500/30 hover:border-amber-500/50 transition-colors overflow-hidden"
        >
          <button
            type="button"
            aria-label={`Open ${yearlyRecap.month} year recap`}
            onClick={handleOpenYearRecapFromBanner}
            className="w-full text-left p-4 pr-12 sm:p-5 sm:pr-14 group cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-amber-500"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
                <Sparkles size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
                {yearlyRecap.month} Year Recap
              </span>
              {yearlyRecap.savingsRate !== null && (
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  yearlyRecap.savingsRate >= 0 ? "chip-emerald" : "chip-amber"
                }`}>
                  {yearlyRecap.savingsRate >= 0 ? `${yearlyRecap.savingsRate}% saved` : `${Math.abs(yearlyRecap.savingsRate)}% over`}
                </span>
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs">
                <span className="text-muted">
                  Spent{" "}
                  <strong className="privacy-blur font-mono text-strong">
                    {formatMoney(yearlyRecap.totalSpent)}
                  </strong>
                </span>
                <span className="text-muted">
                  Income{" "}
                  <strong className="privacy-blur font-mono text-positive">
                    {formatMoney(yearlyRecap.incomeReceived)}
                  </strong>
                </span>
                {yearlyRecap.topCategory && (
                  <span className="text-muted hidden min-[420px]:inline">
                    Top <strong className="text-primary">{yearlyRecap.topCategory.name}</strong>
                  </span>
                )}
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400">
                Full year recap <ArrowRight size={12} className="group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
              </span>
            </div>
          </button>

          <button
            type="button"
            aria-label={`Dismiss ${yearlyRecap.month} year recap`}
            onClick={(e) => {
              e.stopPropagation();
              handleDismissYearRecap(yearlyRecap.month, true);
            }}
            className="absolute right-2.5 top-2.5 grid min-h-9 min-w-9 place-items-center rounded-full text-faint hover:bg-fill hover:text-strong transition"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </section>
      )}

      {/* DISMISSIBLE MONTHLY RECAP BANNER (SHOWS ONCE PER MONTH ABOVE CARDS) */}
      {showMonthlyRecapBanner && monthlyRecap && (
        <section
          aria-label={`${monthlyRecap.month} Recap`}
          className="relative dashboard-material rounded-3xl border border-blue-500/25 hover:border-blue-500/45 transition-colors overflow-hidden"
        >
          <button
            type="button"
            aria-label={`Open ${monthlyRecap.month} full recap`}
            onClick={handleOpenRecapFromBanner}
            className="w-full text-left p-4 pr-12 sm:p-5 sm:pr-14 group cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-500"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
                <Sparkles size={14} className="text-blue-400 shrink-0" aria-hidden="true" />
                {monthlyRecap.month} Recap
              </span>
              {monthlyRecap.spendingDeltaPercent !== null && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    monthlyRecap.spendingDeltaPercent <= 0 ? "chip-emerald" : "chip-amber"
                  }`}
                >
                  {monthlyRecap.spendingDeltaPercent > 0 ? "+" : ""}
                  {monthlyRecap.spendingDeltaPercent}% vs {monthlyRecap.priorMonth.split(" ")[0]}
                </span>
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs">
                <span className="text-muted">
                  Spent{" "}
                  <strong className="privacy-blur font-mono text-strong">
                    {formatMoney(monthlyRecap.totalSpent)}
                  </strong>
                </span>
                <span className="text-muted">
                  Income{" "}
                  <strong className="privacy-blur font-mono text-positive">
                    {formatMoney(monthlyRecap.incomeReceived)}
                  </strong>
                </span>
                {monthlyRecap.topCategory && (
                  <span className="text-muted hidden min-[420px]:inline">
                    Top <strong className="text-primary">{monthlyRecap.topCategory.name}</strong>
                  </span>
                )}
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-400">
                Full recap <ArrowRight size={12} className="group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
              </span>
            </div>
          </button>

          <button
            type="button"
            aria-label={`Dismiss ${monthlyRecap.month} recap`}
            onClick={(e) => {
              e.stopPropagation();
              handleDismissRecap(monthlyRecap.month, true);
            }}
            className="absolute right-2.5 top-2.5 grid min-h-9 min-w-9 place-items-center rounded-full text-faint hover:bg-fill hover:text-strong transition"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </section>
      )}

      {/* 1. FINANCIAL OVERVIEW CAROUSEL STAGE */}
      <div className="w-full space-y-2.5">
        {/* Contained Stage Viewport */}
        <div className="relative py-2 sm:py-3">
          {/* Scroll Viewport */}
          <div
            ref={carouselRef}
            onScroll={handleCarouselScroll}
            className="w-full overflow-x-auto overflow-y-hidden rounded-3xl snap-x snap-mandatory shadow-sm"
            style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
          >
            <div className="relative flex gap-4">
              {/* SLIDE 1: FINANCIAL OVERVIEW */}
              <div
                ref={(el) => {
                  slideRefs.current[0] = el;
                }}
                className={carouselSlideClass}
              >
                <div
                  role={safeActiveSlide !== 0 ? "button" : undefined}
                  tabIndex={safeActiveSlide !== 0 ? 0 : undefined}
                  data-guide-target="overview" aria-label="Financial Overview"
                  onClick={() => {
                    if (safeActiveSlide !== 0) scrollToSlide(0);
                  }}
                  onKeyDown={(e) => {
                    if ((e.key === "Enter" || e.key === " ") && safeActiveSlide !== 0) {
                      e.preventDefault();
                      scrollToSlide(0);
                    }
                  }}
                  className={getCarouselCardClass(safeActiveSlide === 0)}
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 sm:mb-2">
                    <div className="flex items-center gap-2">
                      <TrendingUp size={14} className="text-blue-400" />
                      <h2 className="text-xs font-bold uppercase tracking-wider text-primary">
                        Financial Overview
                      </h2>
                    </div>
                    <span className="text-[10px] text-faint font-mono">{selectedMonth}</span>
                  </div>

                  <div className="grid divide-y divide-subtle sm:my-auto sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:text-center">
                    <div className="flex min-w-0 items-center justify-between gap-3 py-3 sm:block sm:px-4">
                      <div className="text-xs font-medium text-muted">Fund Progress</div>
                      <div className="text-sm sm:text-base font-semibold font-mono tracking-tight text-right sm:mt-1 sm:text-center text-strong">
                        {fundProgressPercent}%
                      </div>
                    </div>

                    <div className="flex min-w-0 items-center justify-between gap-3 py-3 sm:block sm:px-4">
                      <div className="text-xs font-medium text-muted">Pending Inflows</div>
                      <div className="text-sm sm:text-base font-semibold font-mono tracking-tight text-right sm:mt-1 sm:text-center text-warning">
                        {formatMoney(totalPendingReceivables)}
                      </div>
                    </div>

                    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-3 sm:block sm:px-4">
                      <div className="text-xs font-medium text-muted">
                        {selectedMonth.split(" ")[0]} Income
                      </div>
                      <div className="text-sm sm:text-base font-semibold font-mono tracking-tight text-right sm:mt-1 sm:text-center text-positive">
                        {formatMoney(monthIncomeCollected)}
                      </div>
                      {incomeReport && <div className="col-span-2"><InflowIncomeNotes report={incomeReport} /></div>}
                    </div>
                  </div>
                </div>
              </div>

              {/* SLIDE 2: SAFE TO SPEND */}
              <div
                ref={(el) => {
                  slideRefs.current[1] = el;
                }}
                className={carouselSlideClass}
              >
                <div
                  role="button"
                  tabIndex={0}
                  aria-label="Safe to Spend, View Runway and Details"
                  onClick={() => {
                    if (safeActiveSlide !== 1) {
                      scrollToSlide(1);
                    } else if (onOpenAnalytics) {
                      onOpenAnalytics();
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      if (safeActiveSlide !== 1) {
                        scrollToSlide(1);
                      } else if (onOpenAnalytics) {
                        onOpenAnalytics();
                      }
                    }
                  }}
                  className={getCarouselCardClass(
                    safeActiveSlide === 1,
                    onOpenAnalytics ? "cursor-pointer hover:border-emerald-500/30 group" : ""
                  )}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2">
                      <ShieldCheck size={16} className="text-positive" />
                      <h2 className="text-xs font-bold uppercase tracking-wider text-positive">
                        Safe to Spend
                      </h2>
                    </div>
                    {onOpenAnalytics && (
                      <span className="text-[11px] font-medium text-muted group-hover:text-positive transition flex items-center gap-1">
                        Runway & Details <ArrowRight size={12} className="group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    )}
                  </div>

                  <div className="my-auto">
                    <div className="text-2xl sm:text-3xl font-bold font-mono text-positive tracking-tight">
                      {formatMoney(safeToSpend)}
                    </div>
                    <p className="text-xs text-muted mt-0.5 sm:mt-1 font-medium">
                      {cardReserve > 0
                        ? "Cash after savings minus unpaid commitments & card swipes"
                        : "Cash after savings minus all remaining unpaid commitments"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-2 border-t border-inverse/[0.04] text-[11px] text-faint">
                    <span className="font-mono">
                      After savings: {formatMoney(savingsTotals.available)}
                    </span>
                    <span className="font-mono">
                      Commitments: {formatMoney(totalUnpaidCommitments)}
                    </span>
                    {cardReserve > 0 && (
                      <span className="font-mono">
                        Cards: {formatMoney(cardReserve)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* SLIDE 3 (when prior-month activity exists): PREVIOUS MONTH RECAP */}
              {showMonthlyRecapSlide && monthlyRecap && (
                <div
                  ref={(el) => {
                    slideRefs.current[recapSlideIndex] = el;
                  }}
                  className={carouselSlideClass}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={`${monthlyRecap.month} Recap, View Full Recap`}
                    onClick={() => {
                      if (safeActiveSlide !== recapSlideIndex) {
                        scrollToSlide(recapSlideIndex);
                      } else {
                        handleOpenRecapFromCard();
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        if (safeActiveSlide !== recapSlideIndex) {
                          scrollToSlide(recapSlideIndex);
                        } else {
                          handleOpenRecapFromCard();
                        }
                      }
                    }}
                    className={getCarouselCardClass(
                      safeActiveSlide === recapSlideIndex,
                      "cursor-pointer hover:border-blue-500/30 group"
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <Sparkles size={14} className="text-blue-400 shrink-0" aria-hidden="true" />
                        <h2 className="text-xs font-bold uppercase tracking-wider text-primary truncate">
                          {monthlyRecap.month} Recap
                        </h2>
                      </div>
                      {monthlyRecap.spendingDeltaPercent !== null ? (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                            monthlyRecap.spendingDeltaPercent <= 0 ? "chip-emerald" : "chip-amber"
                          }`}
                        >
                          {monthlyRecap.spendingDeltaPercent > 0 ? "+" : ""}
                          {monthlyRecap.spendingDeltaPercent}% vs {monthlyRecap.priorMonth.split(" ")[0]}
                        </span>
                      ) : (
                        <span className="text-[10px] text-faint font-mono shrink-0">Previous Month</span>
                      )}
                    </div>

                    <div className="grid divide-y divide-subtle sm:my-auto sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:text-center">
                      <div className="flex min-w-0 items-center justify-between gap-3 py-2 sm:block sm:px-3">
                        <div className="text-xs font-medium text-muted">Total Spent</div>
                        <div className="privacy-blur text-sm sm:text-base font-semibold font-mono tracking-tight text-right sm:mt-1 sm:text-center text-strong">
                          {formatMoney(monthlyRecap.totalSpent)}
                        </div>
                      </div>

                      <div className="flex min-w-0 items-center justify-between gap-3 py-2 sm:block sm:px-3">
                        <div className="text-xs font-medium text-muted">Income Received</div>
                        <div className="privacy-blur text-sm sm:text-base font-semibold font-mono tracking-tight text-right sm:mt-1 sm:text-center text-positive">
                          {formatMoney(monthlyRecap.incomeReceived)}
                        </div>
                      </div>

                      <div className="flex min-w-0 items-center justify-between gap-3 py-2 sm:block sm:px-3">
                        <div className="text-xs font-medium text-muted shrink-0">Top Category</div>
                        <div className="min-w-0 text-right sm:mt-1 sm:text-center">
                          <div className="text-sm sm:text-base font-semibold tracking-tight text-primary truncate">
                            {monthlyRecap.topCategory ? monthlyRecap.topCategory.name : "None"}
                          </div>
                          {monthlyRecap.topCategory && (
                            <div className="privacy-blur text-[10px] font-mono text-muted">
                              {formatMoney(monthlyRecap.topCategory.amount)}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-2 border-t border-inverse/[0.04] text-[11px]">
                      <span className="text-faint font-mono">
                        {monthlyRecap.billsSettled} {monthlyRecap.billsSettled === 1 ? "bill" : "bills"} settled
                      </span>
                      <span className="font-medium text-blue-400 flex items-center gap-1">
                        Full recap <ArrowRight size={12} className="group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* ACTIVE DEBT */}
              <div
                ref={(el) => {
                  slideRefs.current[debtSlideIndex] = el;
                }}
                className={carouselSlideClass}
              >
                <div
                  role="button"
                  tabIndex={0}
                  aria-label="Active Debt, View Debt Runway"
                  onClick={() => {
                    if (safeActiveSlide !== debtSlideIndex) {
                      scrollToSlide(debtSlideIndex);
                    } else if (onOpenAnalytics) {
                      onOpenAnalytics("debt");
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      if (safeActiveSlide !== debtSlideIndex) {
                        scrollToSlide(debtSlideIndex);
                      } else if (onOpenAnalytics) {
                        onOpenAnalytics("debt");
                      }
                    }
                  }}
                  className={getCarouselCardClass(
                    safeActiveSlide === debtSlideIndex,
                    onOpenAnalytics ? "cursor-pointer hover:border-purple-500/30 group" : ""
                  )}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2">
                      <CreditCard size={15} className="text-violet-accent" />
                      <h2 className="text-xs font-bold uppercase tracking-wider text-violet-accent">
                        Active Debt
                      </h2>
                    </div>
                    <span className="text-[10px] text-faint font-mono">
                      {!debt.isComplete
                        ? "Review loan history"
                        : cardDebtOwed > 0 && debtLoans.length > 0
                          ? `${debtLoans.length} ${debtLoans.length === 1 ? "Loan" : "Loans"} · ${activeCardDebtCount} ${activeCardDebtCount === 1 ? "Card" : "Cards"}`
                          : cardDebtOwed > 0
                            ? `${activeCardDebtCount} ${activeCardDebtCount === 1 ? "Active Card" : "Active Cards"}`
                            : `${debtLoans.length} ${debtLoans.length === 1 ? "Active Loan" : "Active Loans"}`}
                    </span>
                  </div>

                  <div className="my-auto">
                    <div className="text-2xl sm:text-3xl font-bold font-mono text-strong tracking-tight">
                      {!debt.isComplete ? "Review needed" : (debtLoans.length > 0 || cardDebtOwed > 0)
                        ? formatMoney(combinedActiveDebt)
                        : formatMoney(0)}
                    </div>
                    <p className="text-xs text-muted mt-0.5 sm:mt-1 font-medium">
                      {!debt.isComplete ? "Some records need review before calculating debt" : debtLoans.length > 0 && cardDebtOwed > 0
                        ? `Installments ${formatMoney(totalDebtPrincipal)} · Cards ${formatMoney(cardDebtOwed)}`
                        : debtLoans.length > 0
                          ? debt.upcomingLoans.length > 0
                            ? `Active remaining · +${debt.upcomingLoans.length} upcoming (${debt.upcomingScheduled !== null ? formatMoney(debt.upcomingScheduled) : "review needed"})`
                            : "Remaining scheduled payments, including archived debt"
                          : cardDebtOwed > 0
                            ? "Regular credit card & Pay-Later balances owed"
                            : debt.upcomingLoans.length > 0 ? `${debt.upcomingLoans.length} upcoming plans tracked separately` : "No active installment debt obligations"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-2 border-t border-inverse/[0.04] text-[11px]">
                    <span className="text-faint font-mono">
                      {debt.monthlyScheduled === null ? "Monthly schedule needs review" : `${formatMoney(debt.monthlyScheduled)} scheduled this month`}
                    </span>
                    {onOpenAnalytics && (
                      <span className="font-medium text-violet-accent flex items-center gap-1 group-hover:text-violet-accent transition">
                        View Debt Runway <ArrowRight size={12} className="group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* YEARLY OVERVIEW */}
              <div
                ref={(el) => {
                  slideRefs.current[yearlySlideIndex] = el;
                }}
                className={carouselSlideClass}
              >
                <div
                  role="button"
                  tabIndex={0}
                  aria-label="Yearly Overview, Open Annual Summary"
                  onClick={() => {
                    if (safeActiveSlide !== yearlySlideIndex) {
                      scrollToSlide(yearlySlideIndex);
                    } else if (onOpenYearlyModal) {
                      onOpenYearlyModal();
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      if (safeActiveSlide !== yearlySlideIndex) {
                        scrollToSlide(yearlySlideIndex);
                      } else if (onOpenYearlyModal) {
                        onOpenYearlyModal();
                      }
                    }
                  }}
                  className={getCarouselCardClass(
                    safeActiveSlide === yearlySlideIndex,
                    onOpenYearlyModal ? "cursor-pointer hover:border-emerald-500/30 group" : ""
                  )}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2">
                      <Calendar size={15} className="text-positive" />
                      <h2 className="text-xs font-bold uppercase tracking-wider text-positive">
                        Yearly Overview
                      </h2>
                    </div>
                    <span className="text-[10px] text-faint font-mono">{selectedYear}</span>
                  </div>

                  <div className="my-auto">
                    <div className="text-2xl sm:text-3xl font-bold font-mono text-positive tracking-tight">
                      {selectedYear} Summary
                    </div>
                    <p className="text-xs text-muted mt-0.5 sm:mt-1 font-medium">
                      Annual commitment schedule, projected income, and net year cashflow
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-2 border-t border-inverse/[0.04] text-[11px]">
                    <span className="text-faint font-mono">12-Month Horizon</span>
                    {onOpenYearlyModal && (
                      <span className="font-medium text-positive flex items-center gap-1 group-hover:text-positive transition">
                        Open Annual Summary <ArrowRight size={12} className="group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-1.5 pt-0.5 pb-1">
          {Array.from({ length: slideCount }, (_, idx) => (
            <button
              key={idx}
              type="button"
              aria-label={`Go to slide ${idx + 1}`}
              aria-current={safeActiveSlide === idx ? "true" : undefined}
              onClick={() => scrollToSlide(idx)}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                safeActiveSlide === idx
                  ? "w-5 bg-blue-500"
                  : "w-1.5 bg-inverse/20 hover:bg-inverse/40"
              }`}
            />
          ))}
        </div>
      </div>

      <DailyHabitCard
        globalData={globalData}
        totalLiquid={totalLiquid}
        commitTransition={commitBudgetTransition}
        onMessage={onBudgetMessage}
        onLogExpense={onNavigateToExpenses}
        onNavigateToWallets={onNavigateToWallets}
        onNavigateToOps={onNavigateToOps}
        onOpenBudget={() => setShowPaydayModal(true)}
        onOpenGoals={onOpenAllGoals ?? onConfigureGoal}
        onOpenAnalytics={
          onOpenAnalytics
            ? () => {
                markInsightsViewed();
                onOpenAnalytics("overview");
              }
            : undefined
        }
        onOpenShortcutSetup={onOpenQuickExpenseSetup ?? (() => onOpenSettings("general"))}
        onOpenBackupSync={() => onOpenSettings("sync")}
        isCloudSignedIn={isCloudSignedIn}
        referenceDate={referenceDate}
      />

      <button
        type="button"
        data-guide-interactive="open" data-guide-target="wallets" onClick={onNavigateToWallets}
        className="group block w-full dashboard-material rounded-3xl p-5 text-left transition hover:border-default focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 sm:p-6"
      >
        <span className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-sm font-semibold text-muted">
            <Wallet size={16} /> Wallets
          </span>
          <ArrowRight size={16} className="text-muted transition group-hover:translate-x-0.5" />
        </span>
        <span className="privacy-blur mt-3 block font-mono text-3xl font-bold tracking-tight text-strong sm:text-4xl">
          {formatMoney(totalLiquid)}
        </span>
        <span className="mt-2 block text-xs text-muted">
          Total cash across {Object.keys(globalData.wallets || {}).length} wallets
          {!reconciled.isComplete && " • ⚠️ Corrupted balances detected"}
        </span>
        {(savingsTotals.savings > 0 || savingsTotals.needsReview) && <span className="privacy-blur mt-2 block text-xs text-muted">Savings {formatMoney(savingsTotals.savings)} · Available {formatMoney(savingsTotals.available)}{savingsTotals.needsReview ? " · Savings need review" : ""}</span>}
      </button>

      <section aria-labelledby="dashboard-goals">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 id="dashboard-goals" className="text-sm font-semibold text-primary">Goals</h2>
          <div className="flex flex-wrap items-center gap-1">
            {onOpenAllGoals && (
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={onOpenAllGoals}
                className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg bg-fill px-2.5 text-[11px] font-semibold text-primary transition hover:bg-fill-strong"
              >
                All goals{allGoals.length > 1 ? ` (${allGoals.length})` : ""}
              </button>
            )}
            {!onOpenAllGoals && onAddGoal && (
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={onAddGoal}
                className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg bg-fill px-2.5 text-[11px] font-semibold text-primary transition hover:bg-fill-strong"
              >
                <Plus size={12} aria-hidden="true" /> Add goal
              </button>
            )}
            {gettingStartedSteps.length > 0 && (
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => setShowGettingStarted(true)}
                className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-muted transition hover:bg-fill hover:text-primary"
              >
                <CircleHelp size={13} aria-hidden="true" /> Getting Started
              </button>
            )}
          </div>
        </div>
        <ErrorBoundary>
          <MilestoneProgressBar
            currentBalance={milestoneBalance}
            targetFund={featuredGoal.targetAmount}
            goalName={featuredGoal.name}
            onConfigureGoal={
              onOpenAllGoals && (featuredGoal.name !== "" || allGoals.length > 1)
                ? onOpenAllGoals
                : onConfigureGoal
            }
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-1 text-xs text-muted">
            <span>
              {goalSourceLabel(goal.source, goal.isMixed)} · {goal.walletLabel}
              {goal.paidCount > 0 && ` (${goal.paidCount} ${goal.paidCount === 1 ? "payment" : "payments"})`}
              {featuredGoal.subItemsCount > 0 && (
                <>
                  {" · "}
                  {featuredGoal.subItemsDone}/{featuredGoal.subItemsCount} sub-goals
                </>
              )}
            </span>
            {(featuredReason === "pinned" || allGoals.length > 1) && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-faint">
                {featuredReason === "pinned" && <Pin size={10} className="text-blue-400" aria-hidden="true" />}
                {featuredReason === "pinned"
                  ? "Pinned"
                  : featuredReason === "closest"
                    ? "Closest to complete"
                    : "Latest"}
                {allGoals.length > 1 ? ` · ${allGoals.length} goals` : ""}
              </span>
            )}
          </div>
          {goal.needsReview && (
            <p className="mt-1 px-1 text-xs text-warning">
              {goal.source === "sinking_fund"
                ? "Link at least one Commitment to track this sinking fund."
                : "Review the linked wallet and Savings before relying on this progress."}
            </p>
          )}
        </ErrorBoundary>
      </section>

      {/* 2. UPCOMING COMMITMENTS */}
      <div>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setShowUpcomingModal(true)}
          className="dashboard-material w-full text-left hover:border-amber-500/30 rounded-2xl p-4 sm:p-5 transition-all cursor-pointer group active:scale-[0.99] flex flex-col justify-between"
        >
          <span className="flex items-center justify-between mb-2 w-full">
            <span className="flex items-center gap-2">
              <Calendar size={14} className="text-amber-400" />
              <span className="text-xs font-bold uppercase tracking-wider text-muted group-hover:text-primary transition">
                Upcoming
              </span>
            </span>
            <ArrowRight size={13} className="text-faint group-hover:text-amber-400 group-hover:translate-x-0.5 transition-all" />
          </span>
          <span className="block w-full">
            <span className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-lg sm:text-xl font-bold font-mono text-strong tracking-tight">
                {formatMoney(totalUnpaidCommitments)}
              </span>
              {overdueBills.length > 0 && (
                <span className="chip-amber text-[11px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1">
                  <AlertCircle size={12} className="shrink-0" />
                  {overdueBills.length} overdue
                </span>
              )}
            </span>
            <span className="block text-xs text-muted mt-1 font-medium">
              {unpaidCount} payment{unpaidCount === 1 ? "" : "s"} remaining
            </span>
          </span>
        </button>
      </div>

      <button type="button" aria-haspopup="dialog" data-guide-target="planning" onClick={() => setShowPaydayModal(true)}
        className="dashboard-material flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-left transition hover:border-emerald-500/30 sm:p-5">
        <span className="flex min-w-0 items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-fill text-positive"><Banknote size={18} /></span><span><span className="block text-xs font-bold uppercase tracking-wider text-positive">Budget Plan</span><span className="mt-1 block text-xs text-muted">Daily guide, savings &amp; splits</span></span></span>
        <span className="privacy-blur font-mono text-sm font-bold text-primary">{formatMoney(budgetCash(globalData).available)}</span>
      </button>

      {/* 5. RECENT ACTIVITY */}
      <ErrorBoundary>
        <div className="dashboard-material rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-2">
              <History size={13} className="text-violet-accent" /> Recent Activity
            </h2>
            {onOpenLedger && (
              <button
                onClick={onOpenLedger}
                className="text-[11px] font-medium text-muted hover:text-primary transition flex items-center gap-1"
              >
                View Ledger <ArrowRight size={11} />
              </button>
            )}
          </div>
          <div className="space-y-2">
            {recentTransactions.length === 0 ? (
              <div className="py-4 text-center text-faint text-xs italic">No transactions yet.</div>
            ) : (
              recentTransactions.slice(0, 5).map((tx: TransactionHistoryItem) => (
                <div key={tx.id} className="flex flex-wrap items-center justify-between p-3.5 rounded-xl bg-surface border border-inverse/[0.04] group hover:border-subtle transition">
                  <div className="flex items-center gap-3 min-w-0 flex-1 pr-2">
                    <div className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 ${tx.isTransfer ? "bg-fill border-strong text-primary" : tx.type === "inflow" ? "transaction-inflow-icon" : tx.type === "bill" ? "transaction-bill-icon" : "bg-fill border-strong text-muted"}`}>
                      {tx.isTransfer ? <ArrowRightLeft size={13} aria-hidden="true" /> : tx.type === "inflow" ? <ArrowDownLeft size={14} aria-hidden="true" /> : tx.type === "bill" ? <Calendar size={14} aria-hidden="true" /> : <Receipt size={14} aria-hidden="true" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="privacy-blur text-[13px] font-semibold text-primary truncate">{tx.title}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[9px] text-faint mt-0.5">
                        <span className="bg-fill-strong/80 px-1.5 py-0.5 rounded text-secondary font-medium truncate max-w-[90px]">{tx.category || tx.type}</span>
                        {tx.id.startsWith("mt_adj_") && (
                          <span className="shrink-0 rounded border border-subtle bg-fill px-1.5 py-0.5 text-[9px] font-medium text-secondary">
                            Adjustment
                          </span>
                        )}
                        <span className="privacy-blur uppercase text-blue-400/80 font-bold truncate max-w-[80px]">{globalData?.settings?.walletLabels?.[tx.wallet || ""] || tx.wallet}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col items-end shrink-0">
                    <span className={`privacy-blur text-[13px] font-bold font-mono ${tx.amount > 0 ? "text-positive" : "text-strong"}`}>
                      {tx.amount > 0 ? "+" : tx.amount < 0 ? "−" : ""}{formatMoney(Math.abs(tx.amount))}
                    </span>
                  </div>
                  <span className="basis-full text-[10px] text-faint mt-1 text-right">{formatHistoryDate(tx, formatDateTime)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </ErrorBoundary>

      {/* 6. COPY SUMMARY BUTTON */}
      <button onClick={onCopySummary} className="w-full bg-surface-elevated/90 hover:bg-inverse/[0.06] border border-subtle text-primary font-semibold py-3 px-4 rounded-2xl flex items-center justify-center gap-2 transition text-xs shadow-md">
        <Copy size={14} /> Copy Summary
      </button>

      {/* ONE-TIME YEAR WRAPPED STORY MODAL */}
      {showYearWrappedStory && yearlyRecap && (
        <YearWrappedStoryModal
          isOpen
          recap={yearlyRecap}
          onClose={handleCloseYearWrappedStory}
          onOpenFullBreakdown={handleOpenYearBreakdownFromStory}
        />
      )}

      {/* MONTHLY / YEARLY RECAP MODAL */}
      {activeRecapScope !== null && (
        <MonthlyRecapModal
          isOpen
          recap={activeRecap}
          onClose={handleCloseRecapModal}
          showCardsReminder={recapOpenedFromBanner}
          onReplayStory={
            activeRecapScope === "year" && yearlyRecap
              ? () => {
                  setActiveRecapScope(null);
                  setShowYearWrappedStory(true);
                }
              : undefined
          }
          onReviewHistory={
            onOpenLedger
              ? () => {
                  setActiveRecapScope(null);
                  setRecapOpenedFromBanner(false);
                  onOpenLedger();
                }
              : undefined
          }
        />
      )}

      {/* UPCOMING MODAL */}
      <UpcomingModal
        isOpen={showUpcomingModal}
        onClose={() => setShowUpcomingModal(false)}
        overdueBills={overdueBills}
        overdueSum={overdueSum}
        totalUnpaidCommitments={totalUnpaidCommitments}
        priorityUnpaidSum={priorityUnpaidSum}
        activeBills={activeBills}
        selectedMonth={selectedMonth}
        onViewAllCommitments={() => onNavigateToOps?.("bills")}
        onJumpToOverdue={onJumpToOverdue}
      />

      {/* PAYDAY MODAL */}
      {(showPaydayModal || distributionDraft) && <PaydayModal key={distributionDraft?.receiptId ?? "manual"}
        isOpen
        onClose={() => { setShowPaydayModal(false); onDistributionClose?.(); }}
        globalData={globalData} selectedMonth={selectedMonth} commitBudgetTransition={commitBudgetTransition} onBudgetMessage={onBudgetMessage}
        initialReceipt={distributionDraft} unpaidCommitments={totalUnpaidCommitments} activeBills={activeBills} distributionDisabled={!isViewingCurrentMonth}
        paydayDays={globalData.settings?.paydayDays}
        paydayAllocations={paydayAllocations}
        onConfigureSavings={() => onOpenSettings("wallets")}
        onConfigureBaselines={() => onOpenSettings("baselines")}
        latestExecution={latestExecution}
        onUndoSplit={onUndoPaydaySplit}
      />}

      <Modal
        isOpen={showGettingStarted}
        onClose={() => setShowGettingStarted(false)}
        ariaLabelledBy="getting-started-title"
        manageFocus
      >
        <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-3xl border border-subtle bg-surface-modal p-5 shadow-xl sm:max-h-[calc(100dvh-3rem)] sm:p-6">
          <h2 id="getting-started-title" className="text-lg font-semibold text-strong">Getting Started</h2>
          <p className="mt-1 text-sm text-muted">Start with a wallet and your first expense.</p>
          {onStartTour && <button type="button" onClick={() => { setShowGettingStarted(false); onStartTour(); }}
            className="mt-4 min-h-11 w-full rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-500">
            Take a quick tour
          </button>}
          {onImportNotes && <button type="button" onClick={() => { setShowGettingStarted(false); onImportNotes(); }}
            className="mt-2.5 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-subtle bg-fill px-4 text-sm font-semibold text-primary transition hover:bg-fill-strong">
            <FileText size={15} aria-hidden="true" /> Import Commitments or Expenses from Notes
          </button>}
          <ol className="my-4 divide-y divide-subtle overflow-hidden rounded-2xl bg-surface">
            {gettingStartedSteps.map(({ action, complete, title, description, icon: Icon }) => (
              <li key={action}>
                <button
                  type="button"
                  onClick={() => {
                    setShowGettingStarted(false);
                    handleQuickAddAction(action);
                  }}
                  className="flex min-h-12 w-full items-center gap-3 px-3 py-3 text-left transition hover:bg-fill focus-visible:outline-offset-[-2px]"
                >
                  {complete ? <CheckCircle2 size={17} className="shrink-0 text-emerald-500" aria-hidden="true" /> : <Icon size={17} className="shrink-0 text-muted" aria-hidden="true" />}
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-primary">{title}</span>
                    <span className="sr-only">{complete ? action === "wallet" ? "Balance ready" : "Already added" : "Not added yet"}</span>
                    <span className="mt-0.5 block text-xs text-muted">{description}</span>
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol>
          <button type="button" onClick={() => setShowGettingStarted(false)} className="min-h-11 w-full rounded-xl bg-fill px-4 text-sm font-medium text-primary transition hover:bg-fill-strong">
            Done
          </button>
        </div>
      </Modal>
    </div>
  );
};
