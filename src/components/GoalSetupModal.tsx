import { GuideButton } from "./ContextGuideControls";
import React, { useState, useEffect, useRef } from "react";
import { X, Target } from "lucide-react";
import { UnifiedFinanceData } from "../types/finance";
import {
  createSettingsForm,
  applySettingsForm,
  SettingsForm,
} from "../utils/settingsForm";
import { readGoalProgress } from "../utils/goalProgress";
import { calculateMonthlyDepositNeeded } from "../utils/financialAnalytics";
import { formatPHP } from "../utils/currency";
import { expenseCents } from "../utils/expenseChanges";
import { validateActiveWalletAssignment } from "../utils/financeHelpers";
import { Modal } from "./ui/Modal";

export interface GoalSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  globalData: UnifiedFinanceData;
  setGlobalData: React.Dispatch<React.SetStateAction<UnifiedFinanceData>>;
}

const GOAL_MONTH_OPTIONS = [1, 3, 6, 12, 24] as const;

const normalizeGoalMonths = (months?: number) =>
  typeof months === "number" && Number.isSafeInteger(months) && months >= 1 && months <= 120 ? months : 1;

export const GoalSetupModal: React.FC<GoalSetupModalProps> = ({
  isOpen,
  onClose,
  globalData,
  setGlobalData,
}) => {
  const [source, setSource] = useState<"balance" | "savings">(globalData.settings?.milestoneSource === "savings" ? "savings" : "balance");
  const [goalMonths, setGoalMonths] = useState<number>(() => normalizeGoalMonths(globalData.settings?.goalMonths));
  const [error, setError] = useState("");
  const prevIsOpenRef = useRef(false);
  const [form, setForm] = useState<SettingsForm>(() =>
    createSettingsForm(globalData?.settings, globalData?.wallets)
  );

  useEffect(() => {
    if (isOpen && !prevIsOpenRef.current) {
      setForm(createSettingsForm(globalData?.settings, globalData?.wallets));
      setSource(globalData.settings?.milestoneSource === "savings" ? "savings" : "balance");
      setGoalMonths(normalizeGoalMonths(globalData.settings?.goalMonths));
      setError("");
    }
    prevIsOpenRef.current = isOpen;
  }, [isOpen, globalData?.settings, globalData?.wallets]);

  const handleCancel = () => {
    if (globalData?.settings) {
      setForm(createSettingsForm(globalData.settings, globalData.wallets));
    }
    onClose();
  };

  if (!isOpen) return null;

  const preview = readGoalProgress({ ...globalData, settings: { ...globalData.settings, milestoneWallet: form.milestoneWallet, milestoneSource: source } }, form.targetFund);
  const monthlyDepositNeeded = calculateMonthlyDepositNeeded(form.targetFund, preview.amount, goalMonths);
  const handleSave = () => {
    const wallet = validateActiveWalletAssignment(form.milestoneWallet, globalData.settings, globalData.wallets);
    if (!wallet.ok) { setError(wallet.message); return; }
    if (expenseCents(form.targetFund) === null) { setError("Enter a nonnegative goal amount with at most two decimal places."); return; }
    setGlobalData(prev => {
      const currentForm = createSettingsForm(prev.settings, prev.wallets);
      const mergedForm: SettingsForm = {
        ...currentForm,
        goalName: form.goalName,
        targetFund: form.targetFund,
        milestoneWallet: form.milestoneWallet,
      };
      return {
        ...prev,
        settings: { ...applySettingsForm(prev.settings, mergedForm), milestoneSource: source, goalMonths },
        updatedAt: Date.now(),
      };
    });
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleCancel}
      variant="floating"
      ariaLabel="Goal Configuration Modal"
    >
      <div data-guide-screen="goal"
        className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-subtle bg-surface-elevated shadow-2xl"
      >
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-subtle px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--bg-selection)] text-white">
              <Target size={21} aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-lg font-semibold tracking-tight text-strong">Milestone Goal Setup</h3>
              <p className="mt-0.5 text-xs text-muted">Choose what to save for and where to track it.</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1"><GuideButton screen="goal" name="Savings goal" />
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Close goal setup modal"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted hover:bg-fill focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500"
            title="Close (Esc)"
          >
            <X size={18} />
          </button>
          </div>
        </header>

        <div className="min-h-0 overflow-y-auto px-5 py-4 sm:px-6">
          <div className="overflow-hidden rounded-2xl bg-surface divide-y divide-subtle">
            <div className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center">
              <label
                htmlFor="goal-setup-name"
                className="text-sm font-medium text-primary"
              >
                Goal Name
              </label>
              <input
                data-guide-target="goal-fields" id="goal-setup-name"
                type="text"
                value={form.goalName}
                onChange={e => setForm(prev => ({ ...prev, goalName: e.target.value }))}
                placeholder="e.g. Emergency fund"
                className="min-w-0 w-full rounded-lg border border-strong bg-surface-input px-3 py-2 text-sm text-primary focus-visible:outline focus-visible:outline-blue-500"
              />
            </div>

            <div className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center">
              <label
                htmlFor="goal-setup-target"
                className="text-sm font-medium text-primary"
              >
                Target Amount (₱)
              </label>
              <input
                id="goal-setup-target"
                type="number"
                value={form.targetFund}
                onChange={e =>
                  setForm(prev => ({
                    ...prev,
                    targetFund: e.target.value === "" ? 0 : Number(e.target.value),
                  }))
                }
                className="min-w-0 w-full rounded-lg border border-strong bg-surface-input px-3 py-2 text-sm text-primary tabular-nums focus-visible:outline focus-visible:outline-blue-500"
              />
            </div>

            <div className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center">
              <label
                htmlFor="goal-setup-wallet"
                className="text-sm font-medium text-primary"
              >
                Linked Wallet (Tracks Progress)
              </label>
              <select
                id="goal-setup-wallet"
                value={form.milestoneWallet}
                onChange={e => setForm(prev => ({ ...prev, milestoneWallet: e.target.value }))}
                className="min-w-0 w-full rounded-lg border border-strong bg-surface-input px-3 py-2 text-sm text-primary focus-visible:outline focus-visible:outline-blue-500 cursor-pointer"
              >
                {globalData?.settings?.customWallets?.map(cw => (
                  <option key={cw.id} value={cw.id}>
                    {cw.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center">
              <label htmlFor="goal-setup-source" className="text-sm font-medium text-primary">Track progress from</label>
              <select id="goal-setup-source" value={source} onChange={event => { setSource(event.target.value as "balance" | "savings"); setError(""); }} className="min-h-11 min-w-0 rounded-lg border border-strong bg-surface-input px-3 py-2 text-sm text-primary">
                <option value="balance">Whole wallet balance</option><option value="savings">Savings in this wallet</option>
              </select>
            </div>
            <div className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center">
              <label htmlFor="goal-setup-months" className="text-sm font-medium text-primary">Save over</label>
              <select
                id="goal-setup-months"
                value={goalMonths}
                onChange={event => setGoalMonths(Number(event.target.value))}
                className="min-h-11 min-w-0 rounded-lg border border-strong bg-surface-input px-3 py-2 text-sm text-primary cursor-pointer"
              >
                {GOAL_MONTH_OPTIONS.map(months => (
                  <option key={months} value={months}>
                    {months} {months === 1 ? "month" : "months"}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-2xl border border-subtle bg-surface p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-faint">
                {preview.walletLabel} {source === "savings" ? "Savings" : "Balance"}
              </div>
              <div className="mt-1 font-mono text-base font-bold text-strong">
                <span className="privacy-blur">{formatPHP(preview.amount)}</span>
                {form.targetFund > 0 && (
                  <span className="privacy-blur block text-[11px] font-normal text-faint sm:inline sm:ml-1">
                    / {formatPHP(form.targetFund)}
                  </span>
                )}
              </div>
            </div>
            <div className="rounded-2xl border border-subtle bg-surface p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-faint">
                Monthly Deposit Needed
              </div>
              <div className="privacy-blur mt-1 font-mono text-base font-bold text-blue-400">
                {formatPHP(monthlyDepositNeeded)}
              </div>
              <div className="mt-0.5 text-[10px] text-faint">
                Over {goalMonths} {goalMonths === 1 ? "month" : "months"} to reach your target.
              </div>
            </div>
          </div>
          {source === "savings" && <p className="mt-2.5 text-xs text-muted">Uses only the Savings amount set aside in this wallet. Set or update it in Wallets; other wallets and spending money are excluded.</p>}
          {preview.needsReview && <p className="mt-2 text-xs text-warning">Review the selected wallet and its Savings amount.</p>}
          {error && <p role="alert" className="mt-2 text-sm text-negative">{error}</p>}
          <p className="mt-3 px-1 text-xs leading-relaxed text-muted">The linked wallet shows your progress toward the target. Saving a goal does not move money.</p>
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t border-subtle px-5 py-3 sm:px-6">
          <button
            type="button"
            onClick={handleCancel}
            className="min-h-11 flex-1 rounded-xl bg-fill px-4 text-sm font-semibold text-secondary transition hover:bg-fill-strong sm:flex-none"
          >
            Cancel
          </button>
          <button
            type="button"
            data-guide-target="goal-save" onClick={handleSave}
            className="min-h-11 flex-1 rounded-xl bg-[var(--bg-selection)] px-5 text-sm font-semibold text-white transition hover:bg-[var(--bg-selection-hover)] sm:flex-none"
          >
            Save Goal
          </button>
        </div>
      </div>
    </Modal>
  );
};
