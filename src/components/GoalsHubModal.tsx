import React from "react";
import { X, Target, Plus, Pin, Edit2 } from "lucide-react";
import type { SavingsGoal, UnifiedFinanceData } from "../types/finance";
import { formatMoney } from "../utils/currency";
import { calculateMonthlyDepositNeeded } from "../utils/financialAnalytics";
import {
  goalSourceLabel,
  selectDashboardFeaturedGoal,
} from "../utils/goalProgress";
import { Modal } from "./ui/Modal";

interface GoalsHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  globalData: UnifiedFinanceData;
  targetMilestoneFund: number;
  onAddGoal: () => void;
  onEditPrimaryGoal: () => void;
  onEditAdditionalGoal: (goal: SavingsGoal) => void;
  onTogglePinGoal: (goalId: string) => void;
}

export const GoalsHubModal: React.FC<GoalsHubModalProps> = ({
  isOpen,
  onClose,
  globalData,
  targetMilestoneFund,
  onAddGoal,
  onEditPrimaryGoal,
  onEditAdditionalGoal,
  onTogglePinGoal,
}) => {
  if (!isOpen) return null;

  const { goal: featured, allGoals, reason } = selectDashboardFeaturedGoal(
    globalData,
    targetMilestoneFund
  );
  const pinnedId = globalData.settings?.pinnedGoalId?.trim() || "";

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      variant="floating"
      ariaLabel="All Goals Modal"
    >
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-subtle bg-surface-elevated shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-subtle px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--bg-selection)] text-white">
              <Target size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-strong">
                Your Goals ({allGoals.length})
              </h2>
              <p className="text-xs text-muted">
                Pin a goal to Dashboard, or let it highlight the one closest to complete.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close goals overview"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted transition hover:bg-fill hover:text-strong"
          >
            <X size={18} />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 sm:px-6">
          {allGoals.map(entry => {
            const isPinned = pinnedId === entry.id;
            const isFeaturedOnDashboard = featured.id === entry.id;
            const clampedPct = Math.min(100, Math.max(0, entry.pct));
            const monthlyPace = calculateMonthlyDepositNeeded(
              entry.targetAmount,
              entry.progress.amount,
              entry.months
            );
            const displayName = entry.name || "Primary Savings Goal";

            return (
              <div
                key={entry.id}
                className={`rounded-2xl border p-4 space-y-3 transition ${
                  isPinned
                    ? "border-blue-500/40 bg-blue-500/[0.06]"
                    : "border-subtle bg-surface"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          entry.isPrimary ? "bg-blue-500" : "bg-emerald-500"
                        }`}
                      />
                      <h3 className="privacy-blur truncate text-sm font-bold text-strong">
                        {displayName}
                      </h3>
                      {isPinned ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-blue-500/35 bg-blue-500/15 px-2 py-0.5 text-[10px] font-semibold text-blue-400">
                          <Pin size={10} aria-hidden="true" /> Pinned
                        </span>
                      ) : isFeaturedOnDashboard && allGoals.length > 1 ? (
                        <span className="rounded-full border border-subtle bg-fill px-2 py-0.5 text-[10px] font-medium text-muted">
                          {reason === "closest" ? "On Dashboard · Closest" : "On Dashboard"}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-[11px] text-muted">
                      {goalSourceLabel(entry.progress.source, entry.progress.isMixed)} · {entry.progress.walletLabel}
                      {entry.progress.paidCount > 0
                        ? ` (${entry.progress.paidCount} ${entry.progress.paidCount === 1 ? "payment" : "payments"})`
                        : ""}
                      {entry.subItemsCount > 0
                        ? ` · ${entry.subItemsDone}/${entry.subItemsCount} sub-goals`
                        : ""}
                    </p>
                  </div>

                  <span className="chip-blue shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold">
                    {clampedPct.toFixed(1)}%
                  </span>
                </div>

                <div>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="privacy-blur font-mono font-bold text-strong">
                      {formatMoney(entry.progress.amount)}
                      {entry.targetAmount > 0 && (
                        <span className="ml-1 font-normal text-faint">
                          / {formatMoney(entry.targetAmount)}
                        </span>
                      )}
                    </span>
                    {entry.targetAmount > 0 && (
                      <span className="privacy-blur font-mono text-[11px] text-muted">
                        {monthlyPace > 0 ? `${formatMoney(monthlyPace)}/mo · ${entry.months}m` : "Target reached"}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full border border-inverse/[0.04] bg-surface-lowest p-0.5">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        entry.isPrimary
                          ? "bg-gradient-to-r from-blue-600 to-indigo-500"
                          : "bg-gradient-to-r from-emerald-500 to-teal-400"
                      }`}
                      style={{ width: `${clampedPct}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    aria-pressed={isPinned}
                    aria-label={isPinned ? `Unpin ${displayName} from Dashboard` : `Pin ${displayName} to Dashboard`}
                    onClick={() => onTogglePinGoal(entry.id)}
                    className={`inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                      isPinned
                        ? "border-blue-500/40 bg-blue-500/15 text-blue-400 hover:bg-blue-500/20"
                        : "border-subtle bg-fill text-secondary hover:bg-fill-strong hover:text-primary"
                    }`}
                  >
                    <Pin size={12} aria-hidden="true" />
                    {isPinned ? "Pinned to Dashboard" : "Pin to Dashboard"}
                  </button>
                  <button
                    type="button"
                    aria-label={`Edit goal ${displayName}`}
                    onClick={() => {
                      if (entry.isPrimary) onEditPrimaryGoal();
                      else if (entry.rawGoal) onEditAdditionalGoal(entry.rawGoal);
                    }}
                    className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-fill px-3 text-xs font-semibold text-primary transition hover:bg-fill-strong"
                  >
                    <Edit2 size={12} aria-hidden="true" />
                    Edit goal
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <footer className="flex shrink-0 items-center gap-2 border-t border-subtle px-5 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-xl bg-fill px-4 text-xs font-semibold text-secondary transition hover:bg-fill-strong"
          >
            Done
          </button>
          <button
            type="button"
            onClick={onAddGoal}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white shadow-lg shadow-blue-900/20 transition hover:bg-blue-500"
          >
            <Plus size={15} aria-hidden="true" /> Add New Goal
          </button>
        </footer>
      </div>
    </Modal>
  );
};
