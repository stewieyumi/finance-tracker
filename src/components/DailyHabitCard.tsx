import React, { useMemo, useState } from "react";
import {
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Flame,
  Lightbulb,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import type { FinanceTransitionCommitter, UnifiedFinanceData } from "../types/finance";
import {
  applyDailyNoSpendCheckIn,
  applyUndoNoSpendCheckIn,
  computeDailyHabitSummary,
  computeMasteryProgress,
  dismissSmartTip,
  readDismissedSmartTips,
  readInsightsViewed,
  readMasteryHidden,
  saveMasteryHidden,
  selectSmartTip,
  type MasteryStepAction,
  type SmartTip,
} from "../utils/dailyHabit";
import { formatMoney } from "../utils/currency";
import { getFinanceAuth } from "../utils/financeAuth";
import { readStoredShortcutMeta } from "../utils/shortcutMeta";
import { readLastBackupAt } from "../utils/backupReminder";

interface DailyHabitCardProps {
  globalData: UnifiedFinanceData;
  totalLiquid: number;
  commitTransition?: FinanceTransitionCommitter;
  onMessage?: (msg: string) => void;
  onLogExpense?: () => void;
  onNavigateToWallets?: () => void;
  onNavigateToOps?: (tab?: "bills" | "inflows" | "gigs") => void;
  onOpenBudget?: () => void;
  onOpenGoals?: () => void;
  onOpenAnalytics?: () => void;
  onOpenShortcutSetup?: () => void;
  onOpenBackupSync?: () => void;
  isCloudSignedIn?: boolean;
  referenceDate?: Date;
}

export const DailyHabitCard: React.FC<DailyHabitCardProps> = ({
  globalData,
  totalLiquid,
  commitTransition,
  onMessage,
  onLogExpense,
  onNavigateToWallets,
  onNavigateToOps,
  onOpenBudget,
  onOpenGoals,
  onOpenAnalytics,
  onOpenShortcutSetup,
  onOpenBackupSync,
  isCloudSignedIn = false,
  referenceDate,
}) => {
  const [defaultRefDate] = useState(() => new Date());
  const activeDate = referenceDate ?? defaultRefDate;
  const authOwner = getFinanceAuth().key;

  const shortcutMeta = useMemo(() => readStoredShortcutMeta(authOwner), [authOwner]);
  const hasShortcutConnected = Boolean(shortcutMeta?.setupCompleted || shortcutMeta?.expiresAt);
  const hasBackup = useMemo(() => Boolean(readLastBackupAt(authOwner || null)), [authOwner]);
  const [insightsViewed] = useState(() => readInsightsViewed());

  const habit = useMemo(
    () => computeDailyHabitSummary(globalData, activeDate),
    [globalData, activeDate]
  );

  const mastery = useMemo(
    () =>
      computeMasteryProgress(globalData, habit, {
        hasShortcutConnected,
        hasBackup,
        isCloudSignedIn,
        hasViewedInsights: insightsViewed,
      }),
    [globalData, habit, hasShortcutConnected, hasBackup, isCloudSignedIn, insightsViewed]
  );

  const [masteryHidden, setMasteryHidden] = useState(() => readMasteryHidden());
  const [masteryExpanded, setMasteryExpanded] = useState(
    () => mastery.currentStage?.number === 1
  );
  const [dismissedTips, setDismissedTips] = useState<string[]>(() => readDismissedSmartTips());

  const activeTip = useMemo(
    () =>
      selectSmartTip(globalData, dismissedTips, {
        hasShortcutConnected,
        totalLiquid,
      }),
    [globalData, dismissedTips, hasShortcutConnected, totalLiquid]
  );

  const handleNoSpendCheckIn = () => {
    if (!commitTransition) return;
    const outcome = commitTransition(prev => applyDailyNoSpendCheckIn(prev, habit.todayKey));
    if (!outcome.ok) {
      onMessage?.(outcome.error);
      return;
    }
    const nextStreak = habit.checkedInToday ? habit.currentStreak : habit.currentStreak + 1;
    onMessage?.(
      outcome.alreadyCheckedIn
        ? "Already checked in for today."
        : `No-spend day logged! ${nextStreak}-day streak`
    );
  };

  const handleUndoNoSpend = () => {
    if (!commitTransition) return;
    commitTransition(prev => applyUndoNoSpendCheckIn(prev, habit.todayKey));
    onMessage?.("No-spend check-in removed.");
  };

  const handleMasteryAction = (action: MasteryStepAction) => {
    switch (action) {
      case "wallet":
        onNavigateToWallets?.();
        break;
      case "expense":
        onLogExpense?.();
        break;
      case "bill":
        onNavigateToOps?.("bills");
        break;
      case "inflow":
        onNavigateToOps?.("inflows");
        break;
      case "budget":
        onOpenBudget?.();
        break;
      case "goals":
        onOpenGoals?.();
        break;
      case "analytics":
        onOpenAnalytics?.();
        break;
      case "shortcut":
        if (onOpenShortcutSetup) onOpenShortcutSetup();
        else onLogExpense?.();
        break;
      case "sync":
        if (onOpenBackupSync) onOpenBackupSync();
        else onOpenShortcutSetup?.();
        break;
      case "checkin":
        if (!habit.checkedInToday && commitTransition) handleNoSpendCheckIn();
        else onLogExpense?.();
        break;
    }
  };

  const handleTipAction = (tip: SmartTip) => {
    switch (tip.actionTarget) {
      case "wallets":
        onNavigateToWallets?.();
        break;
      case "expenses":
        onLogExpense?.();
        break;
      case "budget":
        onOpenBudget?.();
        break;
      case "shortcut":
        onOpenShortcutSetup?.();
        break;
    }
  };

  const handleDismissTip = (tipId: string) => {
    setDismissedTips(dismissSmartTip(tipId));
  };

  const handleHideMastery = () => {
    saveMasteryHidden(true);
    setMasteryHidden(true);
  };

  const showWeeklyPulse = habit.weeklyPulse.thisWeekSpent > 0 || habit.weeklyPulse.priorWeekSpent > 0;

  return (
    <div className="space-y-2.5">
      <section
        aria-label="Daily check-in and streak"
        className="dashboard-material rounded-3xl p-4 sm:p-5 space-y-3.5"
      >
        {/* Top Row: Streak + 7-day dot strip */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              aria-hidden="true"
              className={`flex size-9 shrink-0 items-center justify-center rounded-2xl border ${
                habit.currentStreak > 0
                  ? "border-amber-500/35 bg-amber-500/15 text-warning"
                  : "border-subtle bg-fill text-muted"
              }`}
            >
              <Flame size={17} />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-bold text-strong font-mono">
                  {habit.currentStreak > 0
                    ? `${habit.currentStreak}-day streak`
                    : "Start your streak"}
                </span>
                {habit.streakAtRisk && (
                  <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold chip-amber">
                    Check in today
                  </span>
                )}
                {habit.bestStreak > 1 && (
                  <span className="rounded-full bg-fill px-2 py-0.5 font-mono text-[10px] font-medium text-muted">
                    Best {habit.bestStreak}d
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted">
                {habit.checkedInToday
                  ? habit.todaySpent > 0
                    ? `Checked in · ${formatMoney(habit.todaySpent)} spent today`
                    : "Checked in · No-spend day"
                  : "Log a spend or mark a no-spend day"}
              </p>
            </div>
          </div>

          <div
            role="group"
            aria-label="Last 7 days check-in streak"
            className="flex items-center gap-1.5"
          >
            {habit.last7Days.map(day => (
              <div
                key={day.dateKey}
                title={`${day.dateKey}${day.hasActivity ? " · Logged" : day.isNoSpend ? " · No-spend day" : ""}`}
                className="flex flex-col items-center gap-1"
              >
                <span
                  aria-hidden="true"
                  className={`size-2.5 rounded-full transition-colors ${
                    day.hasActivity
                      ? "bg-emerald-500"
                      : day.isNoSpend
                        ? "bg-blue-400"
                        : day.isToday
                          ? "border-2 border-amber-400 bg-transparent"
                          : "bg-fill-strong"
                  }`}
                />
                <span
                  className={`text-[9px] font-mono leading-none ${
                    day.isToday ? "font-bold text-primary" : "text-faint"
                  }`}
                >
                  {day.dayLetter}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Action Row */}
        <div className="flex flex-wrap items-center gap-2">
          {!habit.checkedInToday ? (
            <>
              {onLogExpense && (
                <button
                  type="button"
                  onClick={onLogExpense}
                  className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white transition hover:bg-blue-500"
                >
                  <Plus size={14} aria-hidden="true" /> Log spend
                </button>
              )}
              {commitTransition && (
                <button
                  type="button"
                  onClick={handleNoSpendCheckIn}
                  className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-subtle bg-fill px-3.5 text-xs font-semibold text-primary transition hover:bg-fill-strong"
                >
                  <Check size={14} aria-hidden="true" className="text-positive" /> No-spend day
                </button>
              )}
            </>
          ) : (
            <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface-low px-3 py-2 text-xs">
              <span className="flex items-center gap-1.5 font-medium text-positive">
                <CheckCircle2 size={14} aria-hidden="true" />
                {habit.todaySpent > 0 ? "Logged today" : "No-spend day saved"}
              </span>
              <div className="flex items-center gap-1.5">
                {habit.isExplicitNoSpendToday && commitTransition && (
                  <button
                    type="button"
                    onClick={handleUndoNoSpend}
                    aria-label="Undo no-spend day"
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-muted transition hover:bg-fill hover:text-primary"
                  >
                    <RotateCcw size={11} aria-hidden="true" /> Undo
                  </button>
                )}
                {onLogExpense && (
                  <button
                    type="button"
                    onClick={onLogExpense}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-fill px-2.5 text-[11px] font-semibold text-primary transition hover:bg-fill-strong"
                  >
                    <Plus size={12} aria-hidden="true" /> Log spend
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Rolling 7-Day Weekly Pulse */}
        {showWeeklyPulse && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-subtle pt-2.5 text-[11px] text-muted">
            <div className="flex flex-wrap items-center gap-2">
              <span>
                Last 7d:{" "}
                <strong className="privacy-blur font-mono font-semibold text-primary">
                  {formatMoney(habit.weeklyPulse.thisWeekSpent)}
                </strong>
              </span>
              {habit.weeklyPulse.deltaPercent !== null && (
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    habit.weeklyPulse.deltaPercent <= 0 ? "chip-emerald" : "chip-amber"
                  }`}
                >
                  {habit.weeklyPulse.deltaPercent > 0 ? "+" : ""}
                  {habit.weeklyPulse.deltaPercent}% vs prior 7d
                </span>
              )}
            </div>
            <span className="font-mono text-[10px] text-faint">
              {habit.weeklyPulse.activeDaysCount}/7 active
            </span>
          </div>
        )}

        {/* Collapsible 4-Stage Mastery Path */}
        {!masteryHidden && (
          <div className="border-t border-subtle pt-3">
            <button
              type="button"
              aria-expanded={masteryExpanded}
              onClick={() => setMasteryExpanded(prev => !prev)}
              className="flex w-full items-center justify-between gap-2 text-left transition hover:opacity-90"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Award
                  size={14}
                  aria-hidden="true"
                  className={`shrink-0 ${mastery.allMastered ? "text-positive" : "text-info"}`}
                />
                <span className="truncate text-xs font-semibold text-primary">
                  {mastery.allMastered
                    ? "Financial Pro · Mastered"
                    : `Stage ${mastery.currentStage!.number}/4 · ${mastery.currentStage!.title}`}
                </span>
                {!mastery.allMastered && mastery.currentStage && (
                  <span className="shrink-0 font-mono text-[10px] text-muted">
                    {mastery.currentStage.completedCount}/{mastery.currentStage.steps.length}
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <div
                  aria-hidden="true"
                  className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-fill sm:block"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      mastery.allMastered ? "bg-emerald-500" : "bg-blue-500"
                    }`}
                    style={{ width: `${mastery.overallPercent}%` }}
                  />
                </div>
                <ChevronDown
                  size={14}
                  aria-hidden="true"
                  className={`text-muted transition-transform ${masteryExpanded ? "rotate-180" : ""}`}
                />
              </div>
            </button>

            {masteryExpanded && (
              <div className="mt-3 space-y-2.5">
                {mastery.completedStagesCount > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {mastery.stages
                      .filter(stage => stage.isComplete)
                      .map(stage => (
                        <span
                          key={stage.id}
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold chip-emerald"
                        >
                          <Check size={10} aria-hidden="true" /> {stage.title}
                        </span>
                      ))}
                  </div>
                )}

                {mastery.currentStage ? (
                  <>
                    <p className="text-[11px] text-muted">
                      {mastery.currentStage.subtitle} — {mastery.currentStage.insight}
                    </p>
                    <ol className="divide-y divide-subtle overflow-hidden rounded-2xl bg-surface-low">
                      {mastery.currentStage.steps.map(step => (
                        <li key={step.id}>
                          <button
                            type="button"
                            onClick={() => handleMasteryAction(step.action)}
                            className="flex min-h-11 w-full items-center justify-between gap-2.5 px-3 py-2 text-left text-xs transition hover:bg-fill"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              {step.complete ? (
                                <CheckCircle2 size={15} className="shrink-0 text-emerald-500" aria-hidden="true" />
                              ) : (
                                <span
                                  aria-hidden="true"
                                  className="size-3.5 shrink-0 rounded-full border border-strong"
                                />
                              )}
                              <span
                                className={`truncate font-medium ${
                                  step.complete ? "text-muted line-through" : "text-primary"
                                }`}
                              >
                                {step.title}
                              </span>
                            </span>
                            {!step.complete && (
                              <ChevronRight size={14} className="shrink-0 text-faint" aria-hidden="true" />
                            )}
                          </button>
                        </li>
                      ))}
                    </ol>
                  </>
                ) : (
                  <p className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 text-xs text-positive">
                    You’ve completed all 4 stages — your daily money system is running like a pro.
                  </p>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleHideMastery}
                    className="text-[11px] font-medium text-faint transition hover:text-muted"
                  >
                    Hide path
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Single Just-in-Time Micro-Tip (dismissible) */}
      {activeTip && (
        <div
          role="note"
          aria-label="Helpful tip"
          className="flex items-center justify-between gap-2.5 rounded-2xl border border-subtle bg-surface px-3.5 py-2.5 text-xs"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Lightbulb size={14} className="shrink-0 text-warning" aria-hidden="true" />
            <p className="min-w-0 flex-1 leading-snug text-muted">{activeTip.message}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => handleTipAction(activeTip)}
              className="min-h-8 rounded-lg bg-fill px-2.5 text-[11px] font-semibold text-info transition hover:bg-fill-strong"
            >
              {activeTip.actionLabel}
            </button>
            <button
              type="button"
              aria-label="Dismiss tip"
              onClick={() => handleDismissTip(activeTip.id)}
              className="grid size-8 place-items-center rounded-lg text-faint transition hover:bg-fill hover:text-primary"
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
