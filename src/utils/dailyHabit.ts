import type { UnifiedFinanceData } from "../types/finance";
import { roundMoney } from "./currency";
import { getLocalDateKey, isValidDateKey, parseDateKey } from "./dateHelpers";
import { reconcileWalletBalances, validateActiveWalletAssignment } from "./financeHelpers";
import { transactionDay, transactionTimestamp } from "./transactionDates";

const MAX_STORED_CHECKIN_DAYS = 400;
const DISMISSED_TIPS_KEY = "ft_dismissed_smart_tips_v1";
const MASTERY_HIDDEN_KEY = "ft_mastery_hidden_v1";
const INSIGHTS_VIEWED_KEY = "ft_insights_viewed_v1";

const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"] as const;

export interface DailyHabitDay {
  dateKey: string;
  dayLetter: string;
  hasActivity: boolean;
  isNoSpend: boolean;
  checkedIn: boolean;
  isToday: boolean;
}

export interface WeeklySpendingPulse {
  thisWeekSpent: number;
  priorWeekSpent: number;
  deltaPercent: number | null;
  activeDaysCount: number;
}

export interface DailyHabitSummary {
  todayKey: string;
  checkedInToday: boolean;
  isExplicitNoSpendToday: boolean;
  currentStreak: number;
  streakAtRisk: boolean;
  bestStreak: number;
  totalActiveDays: number;
  todaySpent: number;
  last7Days: DailyHabitDay[];
  weeklyPulse: WeeklySpendingPulse;
}

export type MasteryStepAction =
  | "wallet"
  | "expense"
  | "bill"
  | "inflow"
  | "budget"
  | "goals"
  | "analytics"
  | "shortcut"
  | "sync"
  | "checkin";

export interface MasteryStep {
  id: string;
  title: string;
  complete: boolean;
  action: MasteryStepAction;
}

export interface MasteryStage {
  id: "beginner" | "habit" | "control" | "pro";
  number: 1 | 2 | 3 | 4;
  title: string;
  subtitle: string;
  insight: string;
  steps: MasteryStep[];
  completedCount: number;
  isComplete: boolean;
}

export interface MasteryProgress {
  stages: MasteryStage[];
  currentStage: MasteryStage | null;
  completedStagesCount: number;
  allMastered: boolean;
  totalSteps: number;
  completedSteps: number;
  overallPercent: number;
}

export interface MasterySignals {
  hasShortcutConnected?: boolean;
  hasBackup?: boolean;
  isCloudSignedIn?: boolean;
  hasViewedInsights?: boolean;
}

export interface SmartTip {
  id: string;
  message: string;
  actionLabel: string;
  actionTarget: "wallets" | "expenses" | "budget" | "shortcut";
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + deltaDays);
  return getLocalDateKey(date);
}

function dayEpoch(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

function extractValidDay(date?: string, timestamp?: string | number): string | null {
  const ts = transactionTimestamp(timestamp);
  if (ts !== undefined) {
    const logged = getLocalDateKey(new Date(ts));
    if (isValidDateKey(logged)) return logged;
  }
  const day = transactionDay(date || "");
  return isValidDateKey(day) ? day : null;
}

/** Collect all local YYYY-MM-DD days with real recorded financial activity up to todayKey. */
export function collectActivityDays(data: UnifiedFinanceData, todayKey: string): Set<string> {
  const days = new Set<string>();
  const add = (day: string | null) => {
    if (day && day <= todayKey) days.add(day);
  };

  for (const exp of data.library?.expenses ?? []) {
    add(extractValidDay(exp.date, exp.loggedAt));
    if (isValidDateKey(exp.date)) add(exp.date);
  }
  for (const mt of data.library?.manualTransactions ?? []) {
    add(extractValidDay(mt.date, mt.createdAt));
    if (isValidDateKey(mt.date)) add(mt.date);
  }
  for (const log of Object.values(data.logs ?? {})) {
    if (!log || typeof log !== "object") continue;
    for (const d of Object.values(log.paymentDates ?? {})) {
      add(extractValidDay(d));
    }
    for (const rows of Object.values(log.billSettlements ?? {})) {
      for (const row of rows ?? []) {
        if (!row || row.reversedAt || row.priorConfirmation) continue;
        add(extractValidDay(row.paidAt));
      }
    }
    for (const rows of Object.values(log.receivableSettlements ?? {})) {
      for (const row of rows ?? []) {
        if (!row || row.reversedAt) continue;
        add(extractValidDay(row.receivedAt));
      }
    }
  }
  for (const ex of data.paydaySplitExecutions ?? []) {
    if (ex && typeof ex === "object") {
      add(extractValidDay(ex.date, ex.timestamp));
    }
  }
  return days;
}

export function applyDailyNoSpendCheckIn(
  prev: UnifiedFinanceData,
  dateKey: string = getLocalDateKey()
): { ok: true; data: UnifiedFinanceData; alreadyCheckedIn: boolean } | { ok: false; data: UnifiedFinanceData; error: string } {
  if (!isValidDateKey(dateKey)) {
    return { ok: false, data: prev, error: "Invalid check-in date." };
  }
  const existing = (prev.settings?.checkInDays ?? []).filter(isValidDateKey);
  if (existing.includes(dateKey)) {
    return { ok: true, data: prev, alreadyCheckedIn: true };
  }
  const nextDays = [...new Set([...existing, dateKey])]
    .sort()
    .slice(-MAX_STORED_CHECKIN_DAYS);

  return {
    ok: true,
    alreadyCheckedIn: false,
    data: {
      ...prev,
      settings: {
        ...prev.settings,
        checkInDays: nextDays,
      },
      updatedAt: Math.max(Date.now(), (Number.isFinite(prev.updatedAt) ? prev.updatedAt! : 0) + 1),
    },
  };
}

export function applyUndoNoSpendCheckIn(
  prev: UnifiedFinanceData,
  dateKey: string = getLocalDateKey()
): { ok: true; data: UnifiedFinanceData } {
  const existing = prev.settings?.checkInDays ?? [];
  if (!existing.includes(dateKey)) return { ok: true, data: prev };
  const nextDays = existing.filter(d => d !== dateKey);
  return {
    ok: true,
    data: {
      ...prev,
      settings: {
        ...prev.settings,
        checkInDays: nextDays,
      },
      updatedAt: Math.max(Date.now(), (Number.isFinite(prev.updatedAt) ? prev.updatedAt! : 0) + 1),
    },
  };
}

export function computeDailyHabitSummary(
  data: UnifiedFinanceData,
  referenceDate: Date = new Date()
): DailyHabitSummary {
  const todayKey = getLocalDateKey(referenceDate);
  const activityDays = collectActivityDays(data, todayKey);
  const explicitDays = new Set(
    (data.settings?.checkInDays ?? []).filter(d => isValidDateKey(d) && d <= todayKey)
  );
  const allCheckedDays = new Set<string>([...activityDays, ...explicitDays]);

  const checkedInToday = allCheckedDays.has(todayKey);
  const yesterdayKey = shiftDateKey(todayKey, -1);

  // Compute active streak (kept alive through today if yesterday was checked in)
  let currentStreak = 0;
  let cursor = checkedInToday ? todayKey : allCheckedDays.has(yesterdayKey) ? yesterdayKey : null;
  while (cursor && allCheckedDays.has(cursor)) {
    currentStreak++;
    cursor = shiftDateKey(cursor, -1);
  }
  const streakAtRisk = !checkedInToday && currentStreak > 0;

  // Compute best all-time streak
  const sortedDays = [...allCheckedDays].sort();
  let bestStreak = 0;
  let run = 0;
  let prevEpoch: number | null = null;
  for (const day of sortedDays) {
    const ep = dayEpoch(day);
    if (prevEpoch !== null && ep === prevEpoch + 1) {
      run++;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prevEpoch = ep;
  }

  // Spending today + rolling 7-day pulse vs prior 7 days
  const weekStartKey = shiftDateKey(todayKey, -6);
  const priorWeekStartKey = shiftDateKey(todayKey, -13);
  const priorWeekEndKey = shiftDateKey(todayKey, -7);

  let todaySpentCents = 0;
  let thisWeekCents = 0;
  let priorWeekCents = 0;

  const accumulateSpend = (amount: number, day: string) => {
    if (!Number.isFinite(amount) || amount <= 0 || !isValidDateKey(day)) return;
    const cents = Math.round(amount * 100);
    if (day === todayKey) todaySpentCents += cents;
    if (day >= weekStartKey && day <= todayKey) thisWeekCents += cents;
    else if (day >= priorWeekStartKey && day <= priorWeekEndKey) priorWeekCents += cents;
  };

  for (const exp of data.library?.expenses ?? []) {
    accumulateSpend(exp.amount, transactionDay(exp.date));
  }
  for (const mt of data.library?.manualTransactions ?? []) {
    if (mt.type === "expense") {
      accumulateSpend(mt.amount, transactionDay(mt.date));
    } else if (mt.type === "transfer" && typeof mt.transferFee === "number" && mt.transferFee > 0) {
      accumulateSpend(mt.transferFee, transactionDay(mt.date));
    }
  }

  const todaySpent = roundMoney(todaySpentCents / 100);
  const thisWeekSpent = roundMoney(thisWeekCents / 100);
  const priorWeekSpent = roundMoney(priorWeekCents / 100);
  const deltaPercent =
    priorWeekCents > 0
      ? Math.round(((thisWeekCents - priorWeekCents) / priorWeekCents) * 100)
      : null;

  const last7Days: DailyHabitDay[] = [];
  let activeDaysCount = 0;
  for (let offset = -6; offset <= 0; offset++) {
    const key = shiftDateKey(todayKey, offset);
    const hasActivity = activityDays.has(key);
    const isNoSpend = explicitDays.has(key) && !hasActivity;
    const checkedIn = hasActivity || isNoSpend;
    if (checkedIn) activeDaysCount++;
    const dow = parseDateKey(key).getDay();
    last7Days.push({
      dateKey: key,
      dayLetter: DAY_LETTERS[dow],
      hasActivity,
      isNoSpend,
      checkedIn,
      isToday: offset === 0,
    });
  }

  return {
    todayKey,
    checkedInToday,
    isExplicitNoSpendToday: explicitDays.has(todayKey) && todaySpent === 0,
    currentStreak,
    streakAtRisk,
    bestStreak,
    totalActiveDays: allCheckedDays.size,
    todaySpent,
    last7Days,
    weeklyPulse: {
      thisWeekSpent,
      priorWeekSpent,
      deltaPercent,
      activeDaysCount,
    },
  };
}

export function computeMasteryProgress(
  data: UnifiedFinanceData,
  habit: DailyHabitSummary,
  signals: MasterySignals = {}
): MasteryProgress {
  const reconciled = reconcileWalletBalances(data);
  const hasFundedWallet = reconciled.activeWallets.some(
    w => w.balance > 0 && validateActiveWalletAssignment(w.id, data.settings, data.wallets).ok
  );
  const expenses = data.library?.expenses ?? [];
  const bills = data.library?.bills ?? [];
  const receivables = data.library?.receivables ?? [];
  const manualTxs = data.library?.manualTransactions ?? [];
  const creditCards = (data.library?.creditCards ?? []).filter(c => !c.archived);

  const hasAnyBudget = Object.values(data.settings?.monthlyBudgets ?? {}).some(Boolean);
  const hasCashPlan = Object.values(data.settings?.monthlyBudgets ?? {}).some(b => Boolean(b?.cashPlan));
  const hasPaidBill = Object.values(data.logs ?? {}).some(
    log => (log?.billsPaid?.length ?? 0) > 0
  );
  const hasTransfer = manualTxs.some(tx => tx.type === "transfer");
  const hasSavingsReserve = Object.values(data.settings?.walletSavings ?? {}).some(
    val => typeof val === "number" && val > 0
  );
  const hasGoal =
    Boolean(data.settings?.emergencyFundGoal && data.settings.emergencyFundGoal.target > 0) ||
    (data.settings?.additionalGoals?.length ?? 0) > 0 ||
    Boolean(data.settings?.goalName?.trim() && (data.settings?.targetFund ?? 0) > 0);
  const hasCardOrMultiAccount =
    creditCards.length > 0 ||
    bills.some(b => b.type === "Loan / Installment" || b.type === "Credit Card" || b.type === "Pay-Later") ||
    reconciled.activeWallets.length >= 2;
  const activeMonths = new Set<string>();
  for (const exp of expenses) {
    if (isValidDateKey(exp.date)) activeMonths.add(exp.date.slice(0, 7));
  }
  const hasPaydayExecution = (data.paydaySplitExecutions?.length ?? 0) > 0;

  const makeStage = (
    id: MasteryStage["id"],
    number: MasteryStage["number"],
    title: string,
    subtitle: string,
    insight: string,
    steps: MasteryStep[]
  ): MasteryStage => {
    const completedCount = steps.filter(s => s.complete).length;
    return {
      id,
      number,
      title,
      subtitle,
      insight,
      steps,
      completedCount,
      isComplete: completedCount === steps.length,
    };
  };

  const stages: MasteryStage[] = [
    makeStage(
      "beginner",
      1,
      "Beginner",
      "Know your real cash",
      "You now have a live Safe to Spend number.",
      [
        { id: "fund_wallet", title: "Set a wallet balance", complete: hasFundedWallet, action: "wallet" },
        { id: "first_expense", title: "Log your first expense", complete: expenses.length > 0, action: "expense" },
        { id: "first_bill", title: "Add your first bill or commitment", complete: bills.length > 0, action: "bill" },
        { id: "first_inflow", title: "Track an inflow or payday", complete: receivables.length > 0, action: "inflow" },
      ]
    ),
    makeStage(
      "habit",
      2,
      "Daily Habit",
      "Make tracking effortless",
      "Daily logging takes seconds — your pace updates automatically.",
      [
        { id: "streak_3", title: "Reach a 3-day check-in streak", complete: habit.bestStreak >= 3, action: "checkin" },
        {
          id: "fast_log",
          title: "Log 5+ expenses or connect Quick Expense",
          complete: expenses.length >= 5 || Boolean(signals.hasShortcutConnected),
          action: "shortcut",
        },
        { id: "set_budget", title: "Set a monthly budget limit", complete: hasAnyBudget, action: "budget" },
        { id: "first_settlement", title: "Mark a bill paid or record a transfer", complete: hasPaidBill || hasTransfer, action: "bill" },
      ]
    ),
    makeStage(
      "control",
      3,
      "In Control",
      "Plan ahead with confidence",
      "You’re steering next month instead of reacting to the past.",
      [
        { id: "savings_goal", title: "Set aside Savings or create a Goal", complete: hasSavingsReserve || hasGoal, action: "goals" },
        { id: "card_or_loan", title: "Organize 2+ wallets, cards, or installments", complete: hasCardOrMultiAccount, action: "wallet" },
        {
          id: "review_insights",
          title: "Review Analytics, Debt Runway, or a Recap",
          complete: Boolean(signals.hasViewedInsights) || activeMonths.size >= 2,
          action: "analytics",
        },
      ]
    ),
    makeStage(
      "pro",
      4,
      "Financial Pro",
      "Full money mastery",
      "Every peso has a job — you’ve mastered your daily money system.",
      [
        { id: "streak_7", title: "Reach a 7-day check-in streak", complete: habit.bestStreak >= 7, action: "checkin" },
        { id: "cash_plan", title: "Use Payday Split or a Cash Plan", complete: hasPaydayExecution || hasCashPlan, action: "budget" },
        {
          id: "backup_sync",
          title: "Protect your data with Cloud Sync or Backup",
          complete: Boolean(signals.isCloudSignedIn || signals.hasBackup),
          action: "sync",
        },
      ]
    ),
  ];

  const currentStage = stages.find(stage => !stage.isComplete) ?? null;
  const completedStagesCount = stages.filter(stage => stage.isComplete).length;
  const totalSteps = stages.reduce((sum, s) => sum + s.steps.length, 0);
  const completedSteps = stages.reduce((sum, s) => sum + s.completedCount, 0);

  return {
    stages,
    currentStage,
    completedStagesCount,
    allMastered: currentStage === null,
    totalSteps,
    completedSteps,
    overallPercent: totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 100,
  };
}

export function selectSmartTip(
  data: UnifiedFinanceData,
  dismissedIds: string[],
  options: { hasShortcutConnected?: boolean; totalLiquid?: number } = {}
): SmartTip | null {
  const dismissed = new Set(dismissedIds);
  const cards = (data.library?.creditCards ?? []).filter(c => !c.archived);
  const expenses = data.library?.expenses ?? [];
  const hasSavingsReserve = Object.values(data.settings?.walletSavings ?? {}).some(
    v => typeof v === "number" && v > 0
  );
  const hasBudget = Object.values(data.settings?.monthlyBudgets ?? {}).some(Boolean);
  const liquid = options.totalLiquid ?? reconcileWalletBalances(data).totalLiquid;

  if (!dismissed.has("tip_card_reserve") && cards.some(c => c.balanceOwed > 0)) {
    return {
      id: "tip_card_reserve",
      message: "Card swipes reserve from Safe to Spend; tap Pay Card later with zero double-counting.",
      actionLabel: "View cards",
      actionTarget: "wallets",
    };
  }
  if (!dismissed.has("tip_protect_savings") && liquid >= 15000 && !hasSavingsReserve) {
    return {
      id: "tip_protect_savings",
      message: "Ring-fence part of your wallet as Savings so Safe to Spend protects it automatically.",
      actionLabel: "Set savings",
      actionTarget: "wallets",
    };
  }
  if (!dismissed.has("tip_quick_shortcut") && expenses.length >= 3 && !options.hasShortcutConnected) {
    return {
      id: "tip_quick_shortcut",
      message: "Log expenses in 1 tap from your iPhone using Quick Expense Shortcut.",
      actionLabel: "Set up",
      actionTarget: "shortcut",
    };
  }
  if (!dismissed.has("tip_monthly_budget") && expenses.length >= 5 && !hasBudget) {
    return {
      id: "tip_monthly_budget",
      message: "Set a monthly limit to see your daily safe allowance update automatically.",
      actionLabel: "Set budget",
      actionTarget: "budget",
    };
  }
  return null;
}

export function readDismissedSmartTips(): string[] {
  try {
    const raw = localStorage.getItem(DISMISSED_TIPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function dismissSmartTip(tipId: string): string[] {
  const next = [...new Set([...readDismissedSmartTips(), tipId])];
  try {
    localStorage.setItem(DISMISSED_TIPS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function readMasteryHidden(): boolean {
  try {
    return localStorage.getItem(MASTERY_HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveMasteryHidden(hidden: boolean): void {
  try {
    if (hidden) localStorage.setItem(MASTERY_HIDDEN_KEY, "1");
    else localStorage.removeItem(MASTERY_HIDDEN_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function readInsightsViewed(): boolean {
  try {
    return localStorage.getItem(INSIGHTS_VIEWED_KEY) === "1";
  } catch {
    return false;
  }
}

export function markInsightsViewed(): void {
  try {
    localStorage.setItem(INSIGHTS_VIEWED_KEY, "1");
  } catch {
    // Ignore storage errors
  }
}
