import { GuideButton } from "./ContextGuideControls";
import React, { useState, useCallback, useEffect, useRef } from "react";
import { X, Target, ChevronDown, Plus, Trash2 } from "lucide-react";
import { GoalProgressSource, GoalSubItem, SavingsGoal, UnifiedFinanceData } from "../types/finance";
import {
  createSettingsForm,
  applySettingsForm,
  SettingsForm,
} from "../utils/settingsForm";
import { normalizeGoalMonths, readCommitmentPaidTotals, readGoalProgress, readSavingsGoalProgress } from "../utils/goalProgress";
import { calculateMonthlyDepositNeeded } from "../utils/financialAnalytics";
import { formatMoney, getCurrencySymbol, roundMoney } from "../utils/currency";
import { expenseCents } from "../utils/expenseChanges";
import { resolveActiveWalletDefault, validateActiveWalletAssignment } from "../utils/financeHelpers";
import { generateId } from "../utils/idHelpers";
import { Modal } from "./ui/Modal";

export type GoalEditorTarget = null | "new" | SavingsGoal;

export interface GoalSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  globalData: UnifiedFinanceData;
  setGlobalData: React.Dispatch<React.SetStateAction<UnifiedFinanceData>>;
  /** Omit or pass null to edit the primary milestone goal; pass "new" or a SavingsGoal for additional goals. */
  editingGoal?: GoalEditorTarget;
}

const GOAL_MONTH_OPTIONS = [1, 3, 6, 12, 24] as const;

export const GoalSetupModal: React.FC<GoalSetupModalProps> = ({
  isOpen,
  onClose,
  globalData,
  setGlobalData,
  editingGoal = null,
}) => {
  const isNewAdditional = editingGoal === "new";
  const isAdditionalGoal = isNewAdditional || Boolean(editingGoal && typeof editingGoal === "object");
  const targetKey = isNewAdditional
    ? "new"
    : editingGoal && typeof editingGoal === "object"
      ? editingGoal.id
      : "primary";

  const buildInitialState = useCallback(() => {
    if (isNewAdditional) {
      const defaultWallet = resolveActiveWalletDefault(globalData?.settings, globalData?.wallets);
      return {
        form: {
          ...createSettingsForm(globalData?.settings, globalData?.wallets),
          goalName: "",
          targetFund: 0,
          milestoneWallet: defaultWallet,
        },
        source: "balance" as GoalProgressSource,
        linkedBillIds: [] as string[],
        startingAmount: 0,
        goalMonths: 6,
        subItems: [] as GoalSubItem[],
        showEditSettings: true,
      };
    }
    if (editingGoal && typeof editingGoal === "object") {
      return {
        form: {
          ...createSettingsForm(globalData?.settings, globalData?.wallets),
          goalName: editingGoal.name,
          targetFund: editingGoal.targetAmount,
          milestoneWallet: editingGoal.walletId || resolveActiveWalletDefault(globalData?.settings, globalData?.wallets),
        },
        source: (editingGoal.source === "savings" || editingGoal.source === "sinking_fund" || editingGoal.source === "manual"
          ? editingGoal.source
          : "balance") as GoalProgressSource,
        linkedBillIds: [...(editingGoal.linkedBillIds ?? [])],
        startingAmount: editingGoal.startingAmount ?? 0,
        goalMonths: normalizeGoalMonths(editingGoal.months),
        subItems: (editingGoal.subItems ?? []).map(item => ({ ...item })),
        showEditSettings: !(editingGoal.name.trim() && editingGoal.targetAmount > 0),
      };
    }
    const settingsForm = createSettingsForm(globalData?.settings, globalData?.wallets);
    const primarySource: GoalProgressSource =
      globalData.settings?.milestoneSource === "savings" ||
      globalData.settings?.milestoneSource === "sinking_fund" ||
      globalData.settings?.milestoneSource === "manual"
        ? globalData.settings.milestoneSource
        : "balance";
    return {
      form: settingsForm,
      source: primarySource,
      linkedBillIds: [...(globalData.settings?.milestoneBillIds ?? [])],
      startingAmount: globalData.settings?.milestoneStartingAmount ?? 0,
      goalMonths: normalizeGoalMonths(globalData.settings?.goalMonths),
      subItems: (globalData.settings?.goalSubItems ?? []).map(item => ({ ...item })),
      showEditSettings: !(settingsForm.goalName.trim() && settingsForm.targetFund > 0),
    };
  }, [isNewAdditional, editingGoal, globalData]);

  const initial = buildInitialState();
  const [source, setSource] = useState<GoalProgressSource>(initial.source);
  const [linkedBillIds, setLinkedBillIds] = useState<string[]>(initial.linkedBillIds);
  const [startingAmount, setStartingAmount] = useState<number>(initial.startingAmount);
  const [quickDeposit, setQuickDeposit] = useState("");
  const [goalMonths, setGoalMonths] = useState<number>(initial.goalMonths);
  const [subItems, setSubItems] = useState<GoalSubItem[]>(initial.subItems);
  const [newSubName, setNewSubName] = useState("");
  const [newSubAmount, setNewSubAmount] = useState("");
  const [showEditSettings, setShowEditSettings] = useState<boolean>(initial.showEditSettings);
  const [error, setError] = useState("");
  const prevIsOpenRef = useRef(false);
  const prevTargetKeyRef = useRef(targetKey);
  const [form, setForm] = useState<SettingsForm>(initial.form);

  useEffect(() => {
    const justOpened = isOpen && !prevIsOpenRef.current;
    const switchedTarget = isOpen && prevTargetKeyRef.current !== targetKey;
    if (justOpened || switchedTarget) {
      const fresh = buildInitialState();
      setForm(fresh.form);
      setSource(fresh.source);
      setLinkedBillIds(fresh.linkedBillIds);
      setStartingAmount(fresh.startingAmount);
      setGoalMonths(fresh.goalMonths);
      setSubItems(fresh.subItems);
      setShowEditSettings(fresh.showEditSettings);
      setNewSubName("");
      setNewSubAmount("");
      setQuickDeposit("");
      setError("");
    }
    prevIsOpenRef.current = isOpen;
    prevTargetKeyRef.current = targetKey;
  }, [isOpen, targetKey, buildInitialState]);

  const handleCancel = () => {
    if (globalData?.settings) {
      const fresh = buildInitialState();
      setForm(fresh.form);
      setSource(fresh.source);
      setLinkedBillIds(fresh.linkedBillIds);
      setStartingAmount(fresh.startingAmount);
      setGoalMonths(fresh.goalMonths);
      setSubItems(fresh.subItems);
    }
    onClose();
  };

  if (!isOpen) return null;

  const availableCommitments = globalData?.library?.bills ?? [];

  const preview = isAdditionalGoal
    ? readSavingsGoalProgress(globalData, {
        id: targetKey,
        name: form.goalName,
        targetAmount: form.targetFund,
        walletId: form.milestoneWallet,
        source,
        linkedBillIds,
        startingAmount,
        months: goalMonths,
      })
    : readGoalProgress(
        {
          ...globalData,
          settings: {
            ...globalData.settings,
            milestoneWallet: form.milestoneWallet,
            milestoneSource: source,
            milestoneBillIds: linkedBillIds,
            milestoneStartingAmount: startingAmount,
          },
        },
        form.targetFund,
      );

  const monthlyDepositNeeded = calculateMonthlyDepositNeeded(form.targetFund, preview.amount, goalMonths);
  const pct = form.targetFund > 0 ? Math.min(100, Math.max(0, (preview.amount / form.targetFund) * 100)) : 0;
  const subItemsTotal = roundMoney(subItems.reduce((sum, item) => sum + (item.amount ?? 0), 0));
  const completedSubItems = subItems.filter(item => item.completed).length;

  const handleAddSubItem = () => {
    const name = newSubName.trim();
    if (!name) return;
    const rawAmount = newSubAmount.trim();
    let parsedAmount: number | undefined;
    if (rawAmount !== "") {
      const num = Number(rawAmount);
      if (expenseCents(num) === null) {
        setError("Enter a valid nonnegative sub-item amount with at most two decimal places.");
        return;
      }
      parsedAmount = roundMoney(num);
    }
    setError("");
    setSubItems(prev => [
      ...prev,
      { id: generateId("gsub"), name, ...(parsedAmount !== undefined ? { amount: parsedAmount } : {}), completed: false },
    ]);
    setNewSubName("");
    setNewSubAmount("");
  };

  const handleToggleSubItem = (id: string) => {
    setSubItems(prev => prev.map(item => (item.id === id ? { ...item, completed: !item.completed } : item)));
  };

  const handleRemoveSubItem = (id: string) => {
    setSubItems(prev => prev.filter(item => item.id !== id));
  };

  const handleSave = () => {
    const trimmedName = form.goalName.trim();
    if (isAdditionalGoal && !trimmedName) {
      setShowEditSettings(true);
      setError("Enter a name for this goal.");
      return;
    }
    const cleanBillIds = [...new Set(linkedBillIds.filter(Boolean))];
    const cleanStarting = roundMoney(Math.max(0, startingAmount || 0));

    // Preserve wallet tracking when selected; when "No wallet" is chosen, store "sinking_fund" if commitments are linked else "manual".
    const usesWallet = source === "balance" || source === "savings";
    const resolvedSource: GoalProgressSource = usesWallet
      ? source
      : cleanBillIds.length > 0
        ? "sinking_fund"
        : "manual";

    if (usesWallet) {
      const wallet = validateActiveWalletAssignment(form.milestoneWallet, globalData.settings, globalData.wallets);
      if (!wallet.ok) {
        setShowEditSettings(true);
        setError(wallet.message);
        return;
      }
    }
    if (expenseCents(startingAmount) === null) {
      setShowEditSettings(true);
      setError("Enter a valid nonnegative manual amount with at most two decimal places.");
      return;
    }
    if (expenseCents(form.targetFund) === null || (isAdditionalGoal && form.targetFund <= 0)) {
      setShowEditSettings(true);
      setError(
        isAdditionalGoal
          ? "Enter a goal target greater than 0 with at most two decimal places."
          : "Enter a nonnegative goal amount with at most two decimal places.",
      );
      return;
    }

    const sanitizedSubItems = subItems
      .map(item => ({
        id: item.id,
        name: item.name.trim(),
        ...(item.amount !== undefined ? { amount: roundMoney(item.amount) } : {}),
        ...(item.completed ? { completed: true } : {}),
      }))
      .filter(item => item.name !== "");

    if (isAdditionalGoal) {
      const nextGoal: SavingsGoal = {
        id: isNewAdditional ? generateId("goal") : (editingGoal as SavingsGoal).id,
        name: trimmedName,
        targetAmount: roundMoney(form.targetFund),
        walletId: usesWallet ? form.milestoneWallet : "",
        source: resolvedSource,
        ...(cleanBillIds.length > 0 ? { linkedBillIds: cleanBillIds } : {}),
        ...(resolvedSource === "manual" || cleanStarting > 0 ? { startingAmount: cleanStarting } : {}),
        months: goalMonths,
        ...(sanitizedSubItems.length > 0 ? { subItems: sanitizedSubItems } : {}),
      };
      setGlobalData(prev => {
        const existing = prev.settings?.additionalGoals ?? [];
        const updated = isNewAdditional
          ? [...existing, nextGoal]
          : existing.map(g => (g.id === nextGoal.id ? nextGoal : g));
        return {
          ...prev,
          settings: {
            ...prev.settings,
            additionalGoals: updated,
          },
          updatedAt: Date.now(),
        };
      });
      onClose();
      return;
    }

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
        settings: {
          ...applySettingsForm(prev.settings, mergedForm),
          milestoneSource: resolvedSource,
          milestoneBillIds: cleanBillIds.length > 0 ? cleanBillIds : undefined,
          milestoneStartingAmount: resolvedSource === "manual" || cleanStarting > 0 ? cleanStarting : undefined,
          goalMonths,
          goalSubItems: sanitizedSubItems.length > 0 ? sanitizedSubItems : undefined,
        },
        updatedAt: Date.now(),
      };
    });
    onClose();
  };

  const handleDeleteAdditionalGoal = () => {
    if (!editingGoal || editingGoal === "new") return;
    if (!window.confirm(`Remove "${editingGoal.name}"? Your wallet balances and savings will not change.`)) return;
    setGlobalData(prev => ({
      ...prev,
      settings: {
        ...prev.settings,
        additionalGoals: (prev.settings?.additionalGoals ?? []).filter(g => g.id !== editingGoal.id),
        ...(prev.settings?.pinnedGoalId === editingGoal.id ? { pinnedGoalId: undefined } : {}),
      },
      updatedAt: Date.now(),
    }));
    onClose();
  };

  const modalTitle = isNewAdditional
    ? "New Savings Goal"
    : isAdditionalGoal
      ? form.goalName.trim() || "Savings Goal"
      : "Milestone Goal Setup";

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleCancel}
      variant="floating"
      ariaLabel="Goal Configuration Modal"
    >
      <div
        data-guide-screen="goal"
        className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-subtle bg-surface-elevated shadow-2xl"
      >
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-subtle px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--bg-selection)] text-white">
              <Target size={21} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-lg font-semibold tracking-tight text-strong">{modalTitle}</h3>
              <p className="mt-0.5 text-xs text-muted">
                {isAdditionalGoal
                  ? "Track progress and break down this goal into steps."
                  : "Choose what to save for and where to track it."}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {!isAdditionalGoal && <GuideButton screen="goal" name="Savings goal" />}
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

        <div className="min-h-0 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
          {/* 1. TOP SUMMARY CARDS (Progress + Monthly Pace) */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-2xl border border-subtle bg-surface p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[10px] font-semibold uppercase tracking-wide text-faint">
                    {preview.isMixed
                      ? "Combined Progress"
                      : source === "manual"
                        ? "Saved Progress (Manual)"
                        : source === "sinking_fund"
                          ? `${preview.walletLabel} (Sinking Fund)`
                          : `${preview.walletLabel} ${source === "savings" ? "Savings" : "Balance"}`}
                  </span>
                  {form.targetFund > 0 && (
                    <span className="chip-blue shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold">
                      {pct.toFixed(1)}%
                    </span>
                  )}
                </div>
                <div className="mt-1 font-mono text-base font-bold text-strong">
                  <span className="privacy-blur">{formatMoney(preview.amount)}</span>
                  {form.targetFund > 0 && (
                    <span className="privacy-blur block text-[11px] font-normal text-faint sm:ml-1 sm:inline">
                      / {formatMoney(form.targetFund)}
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-subtle bg-surface p-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-faint">
                  Monthly Deposit Needed
                </div>
                <div className="privacy-blur mt-1 font-mono text-base font-bold text-blue-400">
                  {formatMoney(monthlyDepositNeeded)}
                </div>
                <div className="mt-0.5 text-[10px] text-faint">
                  Over {goalMonths} {goalMonths === 1 ? "month" : "months"} to reach your target.
                </div>
              </div>
            </div>

            {form.targetFund > 0 && (
              <div className="h-2 w-full overflow-hidden rounded-full border border-inverse/[0.04] bg-surface-lowest p-0.5">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-500 transition-all duration-500 ease-out"
                  style={{ width: `${pct}%` }}
                />
              </div>
            )}

            {preview.isMixed && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                {(source === "balance" || source === "savings") && (
                  <span className="rounded-lg border border-subtle bg-surface px-2 py-0.5 font-mono">
                    Wallet {formatMoney(preview.walletAmount)}
                  </span>
                )}
                {linkedBillIds.length > 0 && (
                  <span className="rounded-lg border border-subtle bg-surface px-2 py-0.5 font-mono">
                    Commitments {formatMoney(preview.commitmentsAmount)}
                  </span>
                )}
                {startingAmount > 0 && (
                  <span className="rounded-lg border border-subtle bg-surface px-2 py-0.5 font-mono">
                    Manual {formatMoney(preview.startingAmount)}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* 2. COLLAPSIBLE EDIT GOAL SETTINGS DROPDOWN */}
          <details open className="ft-smooth-disclosure rounded-2xl border border-subtle bg-surface">
            <summary
              aria-expanded={showEditSettings}
              onClick={e => {
                e.preventDefault();
                setShowEditSettings(prev => !prev);
              }}
              className="no-marker flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 text-xs font-semibold text-primary select-none"
            >
              <span>Edit goal settings</span>
              <span className="flex items-center gap-2 text-[11px] font-normal text-muted">
                {!showEditSettings && (
                  <span className="truncate max-w-[160px]">
                    {preview.walletLabel} · {goalMonths}m
                  </span>
                )}
                <ChevronDown
                  size={15}
                  aria-hidden="true"
                  className={`shrink-0 text-muted transition-transform duration-200 ease-out motion-reduce:transition-none ${showEditSettings ? "rotate-180" : ""}`}
                />
              </span>
            </summary>

            <div
              inert={!showEditSettings}
              className={`grid transition-[grid-template-rows,opacity,visibility] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                showEditSettings
                  ? "grid-rows-[1fr] opacity-100 visible"
                  : "grid-rows-[0fr] opacity-0 invisible pointer-events-none"
              }`}
            >
              <div className="min-h-0 overflow-hidden">
                <div className="border-t border-subtle divide-y divide-subtle">
                  <div className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center">
                    <label htmlFor="goal-setup-name" className="text-sm font-medium text-primary">
                      Goal Name
                    </label>
                    <input
                      data-guide-target="goal-fields"
                      id="goal-setup-name"
                      type="text"
                      value={form.goalName}
                      onChange={e => setForm(prev => ({ ...prev, goalName: e.target.value }))}
                      placeholder="e.g. Emergency fund, Japan Trip"
                      className="min-w-0 w-full rounded-lg border border-strong bg-surface-input px-3 py-2 text-sm text-primary focus-visible:outline focus-visible:outline-blue-500"
                    />
                  </div>

                  <div className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center">
                    <label htmlFor="goal-setup-target" className="text-sm font-medium text-primary">
                      Target Amount ({getCurrencySymbol()})
                    </label>
                    <input
                      id="goal-setup-target"
                      type="number"
                      placeholder="0"
                      value={form.targetFund === 0 ? "" : form.targetFund}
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
                    <label htmlFor="goal-setup-source" className="text-sm font-medium text-primary">
                      Track progress from
                    </label>
                    <select
                      id="goal-setup-source"
                      value={source === "balance" || source === "savings" ? source : "manual"}
                      onChange={event => {
                        const val = event.target.value as GoalProgressSource;
                        setSource(val === "manual" && linkedBillIds.length > 0 ? "sinking_fund" : val);
                        setError("");
                      }}
                      className="min-h-11 min-w-0 rounded-lg border border-strong bg-surface-input px-3 py-2 text-sm text-primary"
                    >
                      <option value="balance">Whole wallet balance</option>
                      <option value="savings">Savings in this wallet</option>
                      <option value="manual">No wallet (Commitments / Manual only)</option>
                    </select>
                  </div>

                  {(source === "balance" || source === "savings") && (
                    <div className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center">
                      <label htmlFor="goal-setup-wallet" className="text-sm font-medium text-primary">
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
                  )}

                  {/* Composable Sinking Fund Commitments (can be combined with Wallet and/or Manual amount) */}
                  <div className="px-4 py-3 space-y-2">
                    <div>
                      <p className="text-sm font-medium text-primary">Linked Commitments / Sinking Fund (Optional)</p>
                      <p className="text-[11px] text-muted">
                        Check 1 or more commitments (e.g. bi-monthly trip payments). Their recorded paid totals add to this goal automatically.
                      </p>
                    </div>
                    {availableCommitments.length === 0 ? (
                      <p className="rounded-xl border border-subtle bg-surface-sunken px-3 py-2.5 text-xs text-muted">
                        No commitments saved yet. Add commitments in Bills & Income → Commitments to link them here.
                      </p>
                    ) : (
                      <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5">
                        {availableCommitments.map(bill => {
                          const checked = linkedBillIds.includes(bill.id);
                          const paid = readCommitmentPaidTotals(globalData, bill.id);
                          return (
                            <label
                              key={bill.id}
                              className={`flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                                checked
                                  ? "border-blue-500/40 bg-blue-500/10 text-primary"
                                  : "border-subtle bg-surface-sunken text-muted hover:text-primary"
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={event => {
                                    setError("");
                                    setLinkedBillIds(prev => {
                                      const next = event.target.checked
                                        ? [...prev, bill.id]
                                        : prev.filter(id => id !== bill.id);
                                      if (source === "manual" && next.length > 0) setSource("sinking_fund");
                                      if (source === "sinking_fund" && next.length === 0) setSource("manual");
                                      return next;
                                    });
                                  }}
                                  className="h-4 w-4 shrink-0 accent-blue-500"
                                />
                                <span className="privacy-blur truncate font-medium text-primary">{bill.name}</span>
                              </span>
                              <span className="privacy-blur shrink-0 font-mono text-[11px] text-muted">
                                {formatMoney(paid.paidCents / 100)} ({paid.paidCount} paid)
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Composable Manual / Extra Saved Amount (can be used alone or combined with Wallet / Commitments) */}
                  <div className="px-4 py-3 space-y-3">
                    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center">
                      <div>
                        <label htmlFor="goal-setup-manual-saved" className="text-sm font-medium text-primary">
                          {source === "balance" || source === "savings" || linkedBillIds.length > 0
                            ? `Extra / manual saved (${getCurrencySymbol()})`
                            : `Current saved (${getCurrencySymbol()})`}
                        </label>
                        <p className="text-[11px] text-muted">
                          {source === "balance" || source === "savings" || linkedBillIds.length > 0
                            ? "Optional extra amount (e.g. cash held elsewhere or prior payments) added on top."
                            : "Enter your own saved total anytime."}
                        </p>
                      </div>
                      <input
                        id="goal-setup-manual-saved"
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0"
                        value={startingAmount === 0 ? "" : startingAmount}
                        onChange={e => setStartingAmount(e.target.value === "" ? 0 : Math.max(0, Number(e.target.value) || 0))}
                        className="min-w-0 w-full rounded-lg border border-strong bg-surface-input px-3 py-2 text-sm text-primary tabular-nums focus-visible:outline focus-visible:outline-blue-500"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        aria-label="Add deposit to saved amount"
                        placeholder="Quick add deposit (e.g. 2500)"
                        value={quickDeposit}
                        onChange={e => setQuickDeposit(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            const add = Number(quickDeposit);
                            if (expenseCents(add) !== null && add > 0) {
                              setStartingAmount(prev => roundMoney((prev || 0) + add));
                              setQuickDeposit("");
                              setError("");
                            }
                          }
                        }}
                        className="min-h-10 min-w-0 flex-1 rounded-lg border border-strong bg-surface-input px-3 py-1.5 font-mono text-xs text-primary"
                      />
                      <button
                        type="button"
                        aria-label="Add deposit"
                        disabled={!quickDeposit.trim() || Number(quickDeposit) <= 0}
                        onClick={() => {
                          const add = Number(quickDeposit);
                          if (expenseCents(add) === null || add <= 0) {
                            setError("Enter a positive deposit amount with at most two decimal places.");
                            return;
                          }
                          setStartingAmount(prev => roundMoney((prev || 0) + add));
                          setQuickDeposit("");
                          setError("");
                        }}
                        className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg bg-fill px-3 text-xs font-semibold text-blue-400 transition hover:bg-fill-strong disabled:opacity-40"
                      >
                        <Plus size={13} aria-hidden="true" /> Deposit
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center">
                    <label htmlFor="goal-setup-months" className="text-sm font-medium text-primary">
                      Save over
                    </label>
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
              </div>
            </div>
          </details>

          {/* 3. SUB-GOALS / BREAKDOWN */}
          <div className="rounded-2xl border border-subtle bg-surface p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-semibold text-primary">Sub-goals &amp; Breakdown</h4>
                <p className="text-[11px] text-muted">
                  {subItems.length > 0
                    ? `${completedSubItems}/${subItems.length} done${subItemsTotal > 0 ? ` · ${formatMoney(subItemsTotal)} planned` : ""}`
                    : "Optional steps or cost items inside this goal."}
                </p>
              </div>
              {subItemsTotal > 0 && subItemsTotal !== form.targetFund && (
                <button
                  type="button"
                  onClick={() => setForm(prev => ({ ...prev, targetFund: subItemsTotal }))}
                  className="rounded-lg bg-fill px-2.5 py-1 text-[11px] font-semibold text-blue-400 transition hover:bg-fill-strong"
                >
                  Use {formatMoney(subItemsTotal)} as target
                </button>
              )}
            </div>

            {subItems.length > 0 && (
              <ul className="divide-y divide-subtle overflow-hidden rounded-xl border border-subtle bg-surface-sunken">
                {subItems.map(item => (
                  <li key={item.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={Boolean(item.completed)}
                        onChange={() => handleToggleSubItem(item.id)}
                        aria-label={`Mark ${item.name} done`}
                        className="h-4 w-4 shrink-0 rounded border-strong accent-emerald-500 cursor-pointer"
                      />
                      <span className={`min-w-0 truncate font-medium ${item.completed ? "text-faint line-through" : "text-primary"}`}>
                        {item.name}
                      </span>
                    </label>
                    <div className="flex shrink-0 items-center gap-2">
                      {item.amount !== undefined && (
                        <span className="privacy-blur font-mono text-[11px] text-muted">
                          {formatMoney(item.amount)}
                        </span>
                      )}
                      <button
                        type="button"
                        aria-label={`Remove sub-goal ${item.name}`}
                        onClick={() => handleRemoveSubItem(item.id)}
                        className="grid h-7 w-7 place-items-center rounded-lg text-faint transition hover:bg-rose-500/10 hover:text-rose-400"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                aria-label="Step or item name"
                value={newSubName}
                onChange={e => setNewSubName(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddSubItem();
                  }
                }}
                placeholder="e.g. Flights, Hotel, Lens..."
                className="min-h-10 min-w-0 flex-1 rounded-xl border border-strong bg-surface-input px-3 py-2 text-xs text-primary outline-none focus:border-blue-500"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  aria-label={`Step amount (${getCurrencySymbol()})`}
                  value={newSubAmount}
                  onChange={e => setNewSubAmount(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddSubItem();
                    }
                  }}
                  placeholder={`${getCurrencySymbol()} Optional`}
                  className="min-h-10 w-full min-w-0 rounded-xl border border-strong bg-surface-input px-3 py-2 text-xs text-primary tabular-nums outline-none focus:border-blue-500 sm:w-28"
                />
                <button
                  type="button"
                  onClick={handleAddSubItem}
                  disabled={!newSubName.trim()}
                  className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1 rounded-xl bg-fill px-3 text-xs font-semibold text-primary transition hover:bg-fill-strong disabled:opacity-40"
                >
                  <Plus size={14} aria-hidden="true" />
                  Add
                </button>
              </div>
            </div>
          </div>

          {source === "savings" && (
            <p className="text-xs text-muted">
              Uses only the Savings amount set aside in this wallet. Set or update it in Wallets; other wallets and spending money are excluded.
            </p>
          )}
          {source === "sinking_fund" && (
            <p className="text-xs text-muted">
              Sums all active paid payments for the linked Commitment(s) across months, plus any prior amount paid. Marking a commitment paid updates this goal automatically.
            </p>
          )}
          {source === "manual" && (
            <p className="text-xs text-muted">
              Tracks the number you enter directly — useful for shared funds, cash envelopes, or savings kept outside your tracked wallets.
            </p>
          )}
          {preview.needsReview && (
            <p className="text-xs text-warning">
              {source === "sinking_fund"
                ? "Select at least one Commitment to track this sinking fund."
                : source === "manual"
                  ? "Enter a valid nonnegative saved amount."
                  : "Review the selected wallet and its Savings amount."}
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-negative">
              {error}
            </p>
          )}
          <p className="px-1 text-xs leading-relaxed text-muted">
            {source === "manual"
              ? "Manual goal amounts are for tracking only. Saving a goal does not change your wallet balances."
              : source === "sinking_fund"
                ? "Linked commitment payments show your progress toward the target. Saving a goal does not move money."
                : "The linked wallet shows your progress toward the target. Saving a goal does not move money."}
          </p>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-subtle px-5 py-3 sm:px-6">
          {isAdditionalGoal && !isNewAdditional ? (
            <button
              type="button"
              onClick={handleDeleteAdditionalGoal}
              aria-label="Delete goal"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-rose-500/10 px-3 text-xs font-semibold text-rose-400 transition hover:bg-rose-500/20"
            >
              <Trash2 size={14} aria-hidden="true" />
              Delete
            </button>
          ) : (
            <span />
          )}
          <div className="flex flex-1 justify-end gap-2 sm:flex-none">
            <button
              type="button"
              onClick={handleCancel}
              className="min-h-11 flex-1 rounded-xl bg-fill px-4 text-sm font-semibold text-secondary transition hover:bg-fill-strong sm:flex-none"
            >
              Cancel
            </button>
            <button
              type="button"
              data-guide-target="goal-save"
              onClick={handleSave}
              className="min-h-11 flex-1 rounded-xl bg-[var(--bg-selection)] px-5 text-sm font-semibold text-white transition hover:bg-[var(--bg-selection-hover)] sm:flex-none"
            >
              Save Goal
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
