import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowRightLeft,
  CheckCircle2,
  CreditCard,
  Edit2,
  History,
  Plus,
  X,
} from "lucide-react";
import type {
  CreditCardAccount,
  CreditCardKind,
  CreditStartingBalanceMode,
  FinanceTransitionCommitter,
  UnifiedFinanceData,
} from "../types/finance";
import {
  applyCreditCardArchiveToggle,
  applyCreditCardBalanceAdjust,
  applyCreditCardPayment,
  applyCreditCardSave,
  computeCreditCardTotals,
  PH_CREDIT_CARD_PRESETS,
  type CreditCardSummary,
} from "../utils/creditCards";
import { formatMoney, getCurrencySymbol } from "../utils/currency";
import { getLocalDateKey, getMonthKey } from "../utils/dateHelpers";
import {
  parseWalletBalance,
  reconcileWalletBalances,
  resolveActiveWalletDefault,
} from "../utils/financeHelpers";
import { Modal } from "./ui/Modal";
import { entryDialogStyles } from "./ui/dialogStyles";

const CARD_COLORS = [
  "text-rose-400",
  "text-amber-400",
  "text-orange-400",
  "text-emerald-400",
  "text-cyan-400",
  "text-blue-400",
  "text-indigo-400",
  "text-purple-400",
];

const CARD_COLOR_NAMES = [
  "Rose",
  "Amber",
  "Orange",
  "Emerald",
  "Cyan",
  "Blue",
  "Indigo",
  "Purple",
];

interface CreditCardsSectionProps {
  globalData: UnifiedFinanceData;
  selectedMonth?: string;
  setGlobalData: React.Dispatch<React.SetStateAction<UnifiedFinanceData>>;
  commitTransition?: FinanceTransitionCommitter;
  showToast?: (msg: string) => void;
  onViewHistory?: (cardId: string) => void;
  openAddSignal?: number;
}

export const CreditCardsSection: React.FC<CreditCardsSectionProps> = ({
  globalData,
  selectedMonth,
  setGlobalData,
  commitTransition,
  showToast,
  onViewHistory,
  openAddSignal = 0,
}) => {
  const formId = useId();
  const [fallbackMonth] = useState(() => getMonthKey(new Date()));
  const activeMonth = selectedMonth || fallbackMonth;
  const totals = useMemo(
    () => computeCreditCardTotals(globalData, activeMonth),
    [globalData, activeMonth]
  );

  // Add / Edit modal state
  const [showCardModal, setShowCardModal] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCardAccount | null>(null);
  const [kind, setKind] = useState<CreditCardKind>("credit_card");
  const [label, setLabel] = useState("");
  const [creditLimit, setCreditLimit] = useState("");
  const [startingBalance, setStartingBalance] = useState("");
  const [startingMode, setStartingMode] = useState<CreditStartingBalanceMode>("pay_over_time");
  const [statementDay, setStatementDay] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [color, setColor] = useState(CARD_COLORS[5]);
  const [adjustBalance, setAdjustBalance] = useState("");
  const [selectedBillIds, setSelectedBillIds] = useState<string[]>([]);
  const [cardError, setCardError] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);

  const installmentBills = useMemo(
    () => (globalData.library?.bills ?? []).filter(bill => bill.type === "Loan / Installment"),
    [globalData.library?.bills]
  );

  // Pay Card modal state
  const [payingSummary, setPayingSummary] = useState<CreditCardSummary | null>(null);

  const reconciled = useMemo(() => reconcileWalletBalances(globalData), [globalData]);
  const activeCashWallets = reconciled.activeWallets;

  const runTransition = <T extends { ok: boolean; data: UnifiedFinanceData }>(
    transition: (prev: UnifiedFinanceData) => T
  ): T => {
    if (commitTransition) return commitTransition(transition);
    let outcome: T | undefined;
    setGlobalData(prev => {
      outcome = transition(prev);
      return outcome.ok ? outcome.data : prev;
    });
    return outcome ?? transition(globalData);
  };

  const openAddCardModal = () => {
    setEditingCard(null);
    setKind("credit_card");
    setLabel("");
    setCreditLimit("");
    setStartingBalance("");
    setStartingMode("pay_over_time");
    setStatementDay("");
    setDueDay("");
    setColor(CARD_COLORS[5]);
    setAdjustBalance("");
    setSelectedBillIds([]);
    setCardError("");
    setShowCardModal(true);
  };

  const openEditCardModal = (card: CreditCardAccount) => {
    setEditingCard(card);
    setKind(card.kind);
    setLabel(card.label);
    setCreditLimit(String(card.creditLimit));
    setStartingBalance("");
    setStartingMode("pay_over_time");
    setStatementDay(card.statementDay ? String(card.statementDay) : "");
    setDueDay(card.dueDay ? String(card.dueDay) : "");
    setColor(card.color || CARD_COLORS[5]);
    setAdjustBalance(String(card.balanceOwed));
    setSelectedBillIds(
      (globalData.library?.bills ?? [])
        .filter(bill => bill.type === "Loan / Installment" && bill.linkedCreditCardId === card.id)
        .map(bill => bill.id)
    );
    setCardError("");
    setShowCardModal(true);
  };

  const lastSignalRef = useRef(openAddSignal);
  useEffect(() => {
    if (openAddSignal > lastSignalRef.current) {
      lastSignalRef.current = openAddSignal;
      openAddCardModal();
    }
  }, [openAddSignal]);

  const openPayModal = (summary: CreditCardSummary) => {
    setPayingSummary(summary);
  };

  const handleSaveCard = (e: React.FormEvent) => {
    e.preventDefault();
    setCardError("");

    const parsedLimit = Number(creditLimit);
    const parsedStatementDay = statementDay.trim() ? Number(statementDay) : undefined;
    const parsedDueDay = dueDay.trim() ? Number(dueDay) : undefined;
    const parsedStarting = !editingCard && startingBalance.trim() ? Number(startingBalance) : 0;

    const saveResult = runTransition(prev =>
      applyCreditCardSave(prev, {
        id: editingCard?.id,
        label,
        kind,
        creditLimit: parsedLimit,
        startingBalance: parsedStarting,
        startingBalanceMode: startingMode,
        statementDay: parsedStatementDay,
        dueDay: parsedDueDay,
        color,
        ...(installmentBills.length > 0 ? { linkedBillIds: selectedBillIds } : {}),
      })
    );

    if (!saveResult.ok) {
      setCardError(saveResult.error);
      return;
    }

    // If editing and the user explicitly changed balanceOwed, apply the balance adjustment too.
    if (editingCard && adjustBalance.trim() !== "") {
      const nextBal = Number(adjustBalance);
      if (Number.isFinite(nextBal) && nextBal !== editingCard.balanceOwed) {
        const adjustResult = runTransition(prev =>
          applyCreditCardBalanceAdjust(prev, saveResult.card.id, nextBal, "pay_over_time")
        );
        if (!adjustResult.ok) {
          setCardError(adjustResult.error);
          return;
        }
      }
    }

    showToast?.(editingCard ? `Updated ${saveResult.card.label}` : `Added ${saveResult.card.label}`);
    setShowCardModal(false);
  };

  const handleArchiveCard = (card: CreditCardAccount) => {
    const confirmed = window.confirm(
      `Archive "${card.label}"? Past transactions stay in History and you can restore it anytime.`
    );
    if (!confirmed) return;
    const res = runTransition(prev => applyCreditCardArchiveToggle(prev, card.id, true));
    if (!res.ok) {
      showToast?.(res.error);
      return;
    }
    showToast?.(`Archived ${card.label}`);
  };

  const handleRestoreCard = (card: CreditCardAccount) => {
    const res = runTransition(prev => applyCreditCardArchiveToggle(prev, card.id, false));
    if (!res.ok) {
      showToast?.(res.error);
      return;
    }
    showToast?.(`Restored ${card.label}`);
  };

  const parsedStartBal = Number(startingBalance);
  const showStartingModeChoice = !editingCard && Number.isFinite(parsedStartBal) && parsedStartBal > 0;

  const existingCardNamesLower = useMemo(
    () => new Set((globalData.library?.creditCards ?? []).map(c => c.label.trim().toLowerCase())),
    [globalData.library?.creditCards]
  );
  const availablePresets = useMemo(
    () => PH_CREDIT_CARD_PRESETS.filter(p => !existingCardNamesLower.has(p.label.toLowerCase())),
    [existingCardNamesLower]
  );

  const hasAnySectionContent = totals.hasActiveCards || totals.archivedCards.length > 0;

  return (
    <>
      {hasAnySectionContent && (
        <section
          aria-labelledby="credit-cards-heading"
          className="space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-2 min-w-0">
              <CreditCard size={15} className="shrink-0 text-blue-400" aria-hidden="true" />
              <h2
                id="credit-cards-heading"
                className="text-xs font-bold uppercase tracking-wider text-primary"
              >
                Credit Cards &amp; Pay-Later
              </h2>
              {totals.hasActiveCards && (
                <span className="privacy-blur rounded-full bg-fill px-2 py-0.5 font-mono text-[10px] font-semibold text-muted">
                  Owed {formatMoney(totals.totalBalanceOwed)}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={openAddCardModal}
              className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-fill px-3 text-xs font-semibold text-primary transition hover:bg-fill-strong"
            >
              <Plus size={13} aria-hidden="true" /> Add Card
            </button>
          </div>

          {totals.hasActiveCards && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {totals.cards.map(summary => {
                const { card } = summary;
                const barToneClass =
                  summary.utilizationTone === "rose"
                    ? "bg-rose-500"
                    : summary.utilizationTone === "amber"
                      ? "bg-amber-500"
                      : "bg-emerald-500";
                const chipToneClass =
                  summary.utilizationTone === "rose"
                    ? "chip-rose"
                    : summary.utilizationTone === "amber"
                      ? "chip-amber"
                      : "chip-emerald";

                return (
                  <article
                    key={card.id}
                    aria-label={card.label}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-subtle bg-surface-elevated p-4 shadow-sm"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            aria-hidden="true"
                            className={`h-2.5 w-2.5 shrink-0 rounded-full bg-current ${card.color || "text-blue-400"} shadow-[0_0_8px_currentColor]`}
                          />
                          <div className="min-w-0">
                            <h3 className="privacy-blur truncate text-sm font-semibold text-strong">
                              {card.label}
                            </h3>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                  card.kind === "pay_later" ? "chip-orange" : "chip-cyan"
                                }`}
                              >
                                {card.kind === "pay_later" ? "Pay-Later" : "Credit Card"}
                              </span>
                              {card.dueDay && (
                                summary.dueSchedule && summary.currentBillDue > 0 && summary.dueSchedule.daysUntilDue <= 3 ? (
                                  <span className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold ${summary.dueSchedule.daysUntilDue === 0 ? "chip-rose" : "chip-amber"}`}>
                                    {summary.dueSchedule.daysUntilDue === 0 ? "Due today" : `Due in ${summary.dueSchedule.daysUntilDue}d`}
                                  </span>
                                ) : (
                                  <span className="font-mono text-[10px] text-muted">
                                    Due Day {card.dueDay}
                                  </span>
                                )
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-0.5">
                          {onViewHistory && (
                            <button
                              type="button"
                              onClick={() => onViewHistory(card.id)}
                              aria-label={`View ${card.label} history`}
                              className="grid min-h-9 min-w-9 place-items-center rounded-lg text-faint transition hover:bg-fill hover:text-primary"
                            >
                              <History size={14} aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditCardModal(card)}
                            aria-label={`Edit ${card.label}`}
                            className="grid min-h-9 min-w-9 place-items-center rounded-lg text-faint transition hover:bg-amber-500/10 hover:text-amber-400"
                          >
                            <Edit2 size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleArchiveCard(card)}
                            aria-label={`Archive ${card.label}`}
                            className="grid min-h-9 min-w-9 place-items-center rounded-lg text-faint transition hover:bg-rose-500/10 hover:text-rose-400"
                          >
                            <Archive size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-baseline justify-between gap-2">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-faint">
                            Balance Owed
                          </p>
                          <p className="privacy-blur font-mono text-xl font-bold text-strong">
                            {formatMoney(summary.balanceOwed)}
                          </p>
                        </div>
                        <span className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${chipToneClass}`}>
                          {summary.utilizationPercent}% used
                        </span>
                      </div>

                      <div
                        aria-hidden="true"
                        className="h-1.5 w-full overflow-hidden rounded-full bg-fill"
                      >
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${barToneClass}`}
                          style={{ width: `${Math.min(100, summary.utilizationPercent)}%` }}
                        />
                      </div>

                      <div className="space-y-0.5 text-[11px] text-muted">
                        <div className="flex items-center justify-between gap-2">
                          <span>
                            {summary.overLimitBy > 0 ? "Over limit" : "Available credit"}
                          </span>
                          <span
                            className={`privacy-blur font-mono font-semibold ${
                              summary.overLimitBy > 0 ? "text-negative" : "text-primary"
                            }`}
                          >
                            {summary.overLimitBy > 0
                              ? formatMoney(summary.overLimitBy)
                              : formatMoney(summary.availableCredit)}{" "}
                            <span className="font-normal text-faint">
                              / {formatMoney(card.creditLimit)}
                            </span>
                          </span>
                        </div>
                        {summary.statementCycle && summary.balanceOwed > 0 && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-low px-2.5 py-1.5 text-[10px]">
                            <span className="text-muted">
                              Due now:{" "}
                              <span className="privacy-blur font-mono font-semibold text-primary">
                                {formatMoney(summary.statementCycle.dueThisCycle)}
                              </span>
                            </span>
                            {summary.statementCycle.nextCycle > 0 && (
                              <span className="text-faint">
                                Next cycle:{" "}
                                <span className="privacy-blur font-mono font-semibold text-secondary">
                                  {formatMoney(summary.statementCycle.nextCycle)}
                                </span>
                              </span>
                            )}
                          </div>
                        )}
                        {summary.installmentHold > 0 && (
                          <div className="flex items-center justify-between gap-2 text-[10px] text-faint">
                            <span>
                              Installments held ({summary.linkedInstallmentCount})
                            </span>
                            <span className="privacy-blur font-mono">
                              {formatMoney(summary.installmentHold)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={summary.balanceOwed <= 0 || activeCashWallets.length === 0}
                      onClick={() => openPayModal(summary)}
                      className={`flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
                        summary.balanceOwed > 0 && activeCashWallets.length > 0
                          ? "bg-blue-600 text-white hover:bg-blue-500"
                          : "bg-fill text-muted disabled:cursor-not-allowed disabled:opacity-60"
                      }`}
                    >
                      <ArrowRightLeft size={13} aria-hidden="true" />
                      {summary.balanceOwed > 0
                        ? card.kind === "pay_later"
                          ? "Pay Balance"
                          : "Pay Card"
                        : "Paid up"}
                    </button>
                  </article>
                );
              })}
            </div>
          )}

          {totals.archivedCards.length > 0 && (
            <details className="rounded-xl border border-subtle bg-surface p-3">
              <summary className="cursor-pointer text-xs font-semibold text-muted">
                Archived cards ({totals.archivedCards.length})
              </summary>
              <div className="mt-2 divide-y divide-subtle">
                {totals.archivedCards.map(card => (
                  <div
                    key={card.id}
                    className="flex items-center justify-between py-2 text-xs"
                  >
                    <span className="privacy-blur text-primary">{card.label}</span>
                    <button
                      type="button"
                      onClick={() => handleRestoreCard(card)}
                      aria-label={`Restore ${card.label}`}
                      className="min-h-10 rounded-lg px-3 py-1.5 font-semibold text-emerald-400 hover:bg-emerald-500/10"
                    >
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            </details>
          )}
        </section>
      )}

      {/* Add / Edit Credit Card Modal */}
      {showCardModal && (
        <Modal
          isOpen
          onClose={() => setShowCardModal(false)}
          variant="floating"
          ariaLabel={editingCard ? "Edit Credit Card" : "Add Credit Card"}
          manageFocus
          initialFocusRef={nameRef}
        >
          <div className={`${entryDialogStyles.card} max-w-md mx-auto`}>
            <div className={entryDialogStyles.header}>
              <div className="flex items-center gap-3">
                <div className={entryDialogStyles.icon}>
                  <CreditCard size={18} aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-strong leading-tight">
                    {editingCard ? "Edit Card" : "Add Credit Card / Pay-Later"}
                  </h3>
                  <p className="text-[11px] text-muted">
                    Tracked separately from your cash balance
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close card form"
                onClick={() => setShowCardModal(false)}
                className={entryDialogStyles.close}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            {cardError && (
              <p role="alert" className="mb-3 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-negative">
                {cardError}
              </p>
            )}

            <form onSubmit={handleSaveCard} className="space-y-4">
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-strong bg-surface-lowest p-1">
                {([
                  ["credit_card", "Credit Card"],
                  ["pay_later", "Pay-Later"],
                ] as const).map(([value, text]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={kind === value}
                    onClick={() => setKind(value)}
                    className={`min-h-10 rounded-lg text-xs font-semibold transition ${
                      kind === value
                        ? value === "pay_later"
                          ? "chip-orange shadow-sm"
                          : "chip-blue shadow-sm"
                        : "text-faint hover:text-secondary"
                    }`}
                  >
                    {text}
                  </button>
                ))}
              </div>

              <div>
                <label
                  htmlFor={`${formId}-card-name`}
                  className="mb-1.5 block text-[10px] font-semibold uppercase text-faint"
                >
                  Card Name
                </label>
                <input
                  id={`${formId}-card-name`}
                  ref={nameRef}
                  type="text"
                  value={label}
                  onChange={e => {
                    setLabel(e.target.value);
                    setCardError("");
                  }}
                  placeholder={kind === "pay_later" ? "e.g. SPayLater, Atome" : "e.g. BPI Rewards, BDO Visa"}
                  className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2.5 text-xs text-strong outline-none focus:border-blue-500"
                  required
                />
                {!editingCard && availablePresets.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5" aria-label="Quick PH card presets">
                    {availablePresets.map(preset => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setLabel(preset.label);
                          setKind(preset.kind);
                          setColor(preset.color);
                          setCardError("");
                        }}
                        className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition ${
                          label.trim().toLowerCase() === preset.label.toLowerCase()
                            ? "border-blue-500/50 bg-blue-500/10 text-strong"
                            : "border-subtle bg-surface-sunken text-muted hover:border-default hover:text-primary"
                        }`}
                      >
                        <span aria-hidden="true" className={`size-2 rounded-full bg-current ${preset.color}`} />
                        {preset.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${formId}-card-limit`}
                  className="mb-1.5 block text-[10px] font-semibold uppercase text-faint"
                >
                  Credit Limit ({getCurrencySymbol()})
                </label>
                <div className="relative">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-lg text-faint"
                  >
                    {getCurrencySymbol()}
                  </span>
                  <input
                    id={`${formId}-card-limit`}
                    type="number"
                    inputMode="decimal"
                    min="1"
                    step="0.01"
                    value={creditLimit}
                    onChange={e => {
                      setCreditLimit(e.target.value);
                      setCardError("");
                    }}
                    placeholder="50000"
                    className={entryDialogStyles.amount}
                    required
                  />
                </div>
              </div>

              {!editingCard ? (
                <div className="space-y-2.5">
                  <div>
                    <label
                      htmlFor={`${formId}-card-start-bal`}
                      className="mb-1.5 block text-[10px] font-semibold uppercase text-faint"
                    >
                      Current Balance Owed (optional)
                    </label>
                    <input
                      id={`${formId}-card-start-bal`}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={startingBalance}
                      onChange={e => setStartingBalance(e.target.value)}
                      placeholder="0.00"
                      className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2.5 font-mono text-xs text-strong outline-none focus:border-blue-500"
                    />
                  </div>
                  {showStartingModeChoice && (
                    <fieldset className="rounded-xl border border-subtle bg-surface-low p-3 space-y-2">
                      <legend className="text-[11px] font-semibold text-primary">
                        How are you paying this existing balance?
                      </legend>
                      <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                        <input
                          type="radio"
                          name={`${formId}-start-mode`}
                          checked={startingMode === "pay_over_time"}
                          onChange={() => setStartingMode("pay_over_time")}
                          className="mt-0.5 accent-blue-600"
                        />
                        <span>
                          <span className="block font-semibold text-primary">Paying gradually</span>
                          <span className="block text-[11px] text-muted">
                            Tracks on card without lowering today’s Safe to Spend.
                          </span>
                        </span>
                      </label>
                      <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                        <input
                          type="radio"
                          name={`${formId}-start-mode`}
                          checked={startingMode === "pay_in_full"}
                          onChange={() => setStartingMode("pay_in_full")}
                          className="mt-0.5 accent-blue-600"
                        />
                        <span>
                          <span className="block font-semibold text-primary">Paying in full this month</span>
                          <span className="block text-[11px] text-muted">
                            Reserves this amount from Safe to Spend now.
                          </span>
                        </span>
                      </label>
                    </fieldset>
                  )}
                </div>
              ) : (
                <div>
                  <label
                    htmlFor={`${formId}-card-adjust-bal`}
                    className="mb-1.5 block text-[10px] font-semibold uppercase text-faint"
                  >
                    Current Balance Owed ({getCurrencySymbol()})
                  </label>
                  <input
                    id={`${formId}-card-adjust-bal`}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={adjustBalance}
                    onChange={e => setAdjustBalance(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2.5 font-mono text-xs text-strong outline-none focus:border-blue-500"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor={`${formId}-statement-day`}
                    className="mb-1.5 block text-[10px] font-semibold uppercase text-faint"
                  >
                    Statement Day (opt.)
                  </label>
                  <select
                    id={`${formId}-statement-day`}
                    value={statementDay}
                    onChange={e => setStatementDay(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2.5 text-xs text-strong outline-none focus:border-blue-500"
                  >
                    <option value="">Not set</option>
                    {Array.from({ length: 31 }, (_, i) => i + 1).map(day => (
                      <option key={day} value={String(day)}>
                        Day {day}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor={`${formId}-due-day`}
                    className="mb-1.5 block text-[10px] font-semibold uppercase text-faint"
                  >
                    Due Day (opt.)
                  </label>
                  <select
                    id={`${formId}-due-day`}
                    value={dueDay}
                    onChange={e => setDueDay(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2.5 text-xs text-strong outline-none focus:border-blue-500"
                  >
                    <option value="">Not set</option>
                    {Array.from({ length: 31 }, (_, i) => i + 1).map(day => (
                      <option key={day} value={String(day)}>
                        Day {day}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {installmentBills.length > 0 && (
                <fieldset className="rounded-xl border border-subtle bg-surface-low p-3 space-y-2">
                  <legend className="text-[10px] font-semibold uppercase text-faint">
                    Connect existing installments (optional)
                  </legend>
                  <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                    {installmentBills.map(bill => {
                      const checked = selectedBillIds.includes(bill.id);
                      const otherCard =
                        bill.linkedCreditCardId && bill.linkedCreditCardId !== editingCard?.id
                          ? (globalData.library?.creditCards ?? []).find(c => c.id === bill.linkedCreditCardId)
                          : undefined;
                      return (
                        <label
                          key={bill.id}
                          className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-fill cursor-pointer"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={e => {
                                const isChecked = e.target.checked;
                                setSelectedBillIds(prev =>
                                  isChecked
                                    ? prev.includes(bill.id) ? prev : [...prev, bill.id]
                                    : prev.filter(id => id !== bill.id)
                                );
                              }}
                              className="h-4 w-4 shrink-0 accent-blue-600"
                            />
                            <span className="privacy-blur truncate font-medium text-primary">
                              {bill.name}
                            </span>
                            {otherCard && (
                              <span className="shrink-0 text-[10px] text-faint">
                                (on {otherCard.label})
                              </span>
                            )}
                          </span>
                          <span className="privacy-blur shrink-0 font-mono text-[11px] text-muted">
                            {formatMoney(bill.amount)}/mo
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              <div>
                <p id={`${formId}-card-colors`} className="mb-2 block text-[10px] font-semibold uppercase text-faint">
                  Accent Color
                </p>
                <div role="group" aria-labelledby={`${formId}-card-colors`} className="flex flex-wrap items-center gap-1">
                  {CARD_COLORS.map((c, idx) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`${CARD_COLOR_NAMES[idx]} accent`}
                      aria-pressed={color === c}
                      onClick={() => setColor(c)}
                      className="grid size-10 place-items-center rounded-xl hover:bg-fill"
                    >
                      <span
                        aria-hidden="true"
                        className={`size-5 rounded-full bg-current ${c} border-2 transition-all ${
                          color === c ? "border-strong scale-110 shadow-[0_0_10px_currentColor]" : "border-transparent opacity-40"
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-inverse/[0.04]">
                <button
                  type="button"
                  onClick={() => setShowCardModal(false)}
                  className="min-h-11 flex-1 rounded-xl bg-inverse/[0.05] text-xs font-semibold text-secondary transition hover:bg-inverse/[0.1]"
                >
                  Cancel
                </button>
                <button type="submit" className={`${entryDialogStyles.primary} flex-1`}>
                  <CheckCircle2 size={14} aria-hidden="true" /> {editingCard ? "Update Card" : "Save Card"}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {/* Pay Card Modal */}
      {payingSummary && (
        <CreditCardPayModal
          summary={payingSummary}
          globalData={globalData}
          setGlobalData={setGlobalData}
          commitTransition={commitTransition}
          showToast={showToast}
          onClose={() => setPayingSummary(null)}
        />
      )}
    </>
  );
};

interface CreditCardPayModalProps {
  summary: CreditCardSummary;
  globalData: UnifiedFinanceData;
  setGlobalData: React.Dispatch<React.SetStateAction<UnifiedFinanceData>>;
  commitTransition?: FinanceTransitionCommitter;
  showToast?: (msg: string) => void;
  onClose: () => void;
}

export const CreditCardPayModal: React.FC<CreditCardPayModalProps> = ({
  summary,
  globalData,
  setGlobalData,
  commitTransition,
  showToast,
  onClose,
}) => {
  const formId = useId();
  const payAmountRef = useRef<HTMLInputElement>(null);
  const card = summary.card;
  const reconciled = useMemo(() => reconcileWalletBalances(globalData), [globalData]);
  const activeCashWallets = reconciled.activeWallets;
  const hasDistinctStatementDue = Boolean(
    summary.statementCycle &&
    summary.statementCycle.dueThisCycle > 0 &&
    summary.statementCycle.dueThisCycle < summary.balanceOwed
  );
  const defaultAmount = hasDistinctStatementDue
    ? String(summary.statementCycle!.dueThisCycle)
    : summary.balanceOwed > 0
      ? String(summary.balanceOwed)
      : "";

  const [paySourceWallet, setPaySourceWallet] = useState(() =>
    resolveActiveWalletDefault(globalData.settings, globalData.wallets)
  );
  const [payAmount, setPayAmount] = useState(defaultAmount);
  const [payDate, setPayDate] = useState(() => getLocalDateKey());
  const [payFee, setPayFee] = useState("");
  const [showPayFee, setShowPayFee] = useState(false);
  const [payNote, setPayNote] = useState("");
  const [payError, setPayError] = useState("");

  const runTransition = <T extends { ok: boolean; data: UnifiedFinanceData }>(
    transition: (prev: UnifiedFinanceData) => T
  ): T => {
    if (commitTransition) return commitTransition(transition);
    let outcome: T | undefined;
    setGlobalData(prev => {
      outcome = transition(prev);
      return outcome.ok ? outcome.data : prev;
    });
    return outcome ?? transition(globalData);
  };

  const selectedSourceBalance = paySourceWallet
    ? parseWalletBalance(globalData.wallets?.[paySourceWallet])
    : null;
  const payAmountNum = Number(payAmount);
  const projectedCardOwed =
    Number.isFinite(payAmountNum) && payAmountNum > 0
      ? Math.max(0, Math.round((card.balanceOwed - payAmountNum) * 100) / 100)
      : card.balanceOwed;

  const handlePayCardSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPayError("");
    const parsedAmount = Number(payAmount);
    const parsedFee = showPayFee && payFee.trim() ? Number(payFee) : 0;
    const result = runTransition(prev =>
      applyCreditCardPayment(prev, {
        cardId: card.id,
        sourceWalletId: paySourceWallet,
        amount: parsedAmount,
        transferFee: parsedFee,
        date: payDate,
        note: payNote,
      })
    );
    if (!result.ok) {
      setPayError(result.error);
      return;
    }
    showToast?.(`Paid ${formatMoney(result.paidAmount)} toward ${card.label}`);
    onClose();
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      variant="floating"
      ariaLabel={`Pay ${card.label}`}
      manageFocus
      initialFocusRef={payAmountRef}
    >
      <div className={`${entryDialogStyles.card} max-w-md mx-auto`}>
        <div className={entryDialogStyles.header}>
          <div className="flex items-center gap-3">
            <div className={entryDialogStyles.icon}>
              <ArrowRightLeft size={18} aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-strong leading-tight">
                Pay {card.label}
              </h3>
              <p className="privacy-blur text-[11px] text-muted">
                Balance owed: <span className="font-mono font-semibold text-primary">{formatMoney(card.balanceOwed)}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close card payment"
            onClick={onClose}
            className={entryDialogStyles.close}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {payError && (
          <p role="alert" className="mb-3 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-negative">
            {payError}
          </p>
        )}

        <form onSubmit={handlePayCardSubmit} className="space-y-4">
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor={`${formId}-pay-amount`}
                className="text-[10px] font-semibold uppercase text-faint"
              >
                Payment Amount ({getCurrencySymbol()})
              </label>
              <div className="flex items-center gap-1.5">
                {hasDistinctStatementDue && (
                  <button
                    type="button"
                    onClick={() => {
                      setPayAmount(String(summary.statementCycle!.dueThisCycle));
                      setPayError("");
                    }}
                    className="rounded-lg bg-fill px-2 py-0.5 text-[11px] font-semibold text-amber-400 transition hover:bg-fill-strong"
                  >
                    Due now
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPayAmount(String(card.balanceOwed));
                    setPayError("");
                  }}
                  className="rounded-lg bg-fill px-2 py-0.5 text-[11px] font-semibold text-blue-400 transition hover:bg-fill-strong"
                >
                  Full balance
                </button>
              </div>
            </div>
            <div className="relative">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-lg text-faint"
              >
                {getCurrencySymbol()}
              </span>
              <input
                id={`${formId}-pay-amount`}
                ref={payAmountRef}
                type="number"
                inputMode="decimal"
                min="0.01"
                max={card.balanceOwed}
                step="0.01"
                value={payAmount}
                onChange={e => {
                  setPayAmount(e.target.value);
                  setPayError("");
                }}
                placeholder="0.00"
                className={entryDialogStyles.amount}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor={`${formId}-pay-from`}
                className="mb-1.5 block text-[10px] font-semibold uppercase text-faint"
              >
                Pay From Wallet
              </label>
              <select
                id={`${formId}-pay-from`}
                value={paySourceWallet}
                onChange={e => {
                  setPaySourceWallet(e.target.value);
                  setPayError("");
                }}
                className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2.5 text-xs font-semibold text-primary uppercase outline-none focus:border-blue-500"
                required
              >
                {activeCashWallets.map(w => (
                  <option key={w.id} value={w.id}>
                    {w.label}
                  </option>
                ))}
              </select>
              {selectedSourceBalance?.isValid && (
                <p className="mt-1 text-[11px] text-muted">
                  Balance: <span className="privacy-blur font-mono font-semibold">{formatMoney(selectedSourceBalance.balance)}</span>
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor={`${formId}-pay-date`}
                className="mb-1.5 block text-[10px] font-semibold uppercase text-faint"
              >
                Payment Date
              </label>
              <input
                id={`${formId}-pay-date`}
                type="date"
                value={payDate}
                onChange={e => setPayDate(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2.5 text-xs text-strong outline-none focus:border-blue-500"
                required
              />
            </div>
          </div>

          {!showPayFee ? (
            <button
              type="button"
              onClick={() => setShowPayFee(true)}
              className="text-xs text-muted underline hover:text-primary"
            >
              Add transfer fee
            </button>
          ) : (
            <div>
              <label
                htmlFor={`${formId}-pay-fee`}
                className="mb-1.5 block text-[10px] font-semibold uppercase text-faint"
              >
                Transfer Fee ({getCurrencySymbol()})
              </label>
              <input
                id={`${formId}-pay-fee`}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={payFee}
                onChange={e => setPayFee(e.target.value)}
                placeholder="0.00"
                className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2.5 font-mono text-xs text-strong outline-none focus:border-blue-500"
              />
            </div>
          )}

          <div>
            <label
              htmlFor={`${formId}-pay-note`}
              className="mb-1.5 block text-[10px] font-semibold uppercase text-faint"
            >
              Note (optional)
            </label>
            <input
              id={`${formId}-pay-note`}
              type="text"
              maxLength={140}
              value={payNote}
              onChange={e => setPayNote(e.target.value)}
              placeholder="e.g. January statement"
              className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2.5 text-xs text-strong outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex items-center justify-between rounded-xl bg-surface-low px-3 py-2 text-xs text-muted">
            <span>Card balance after payment</span>
            <span className="privacy-blur font-mono font-semibold text-primary">
              {formatMoney(projectedCardOwed)}
            </span>
          </div>

          <div className="flex items-center gap-2 pt-2 border-t border-inverse/[0.04]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 flex-1 rounded-xl bg-inverse/[0.05] text-xs font-semibold text-secondary transition hover:bg-inverse/[0.1]"
            >
              Cancel
            </button>
            <button type="submit" className={`${entryDialogStyles.primary} flex-1`}>
              <CheckCircle2 size={14} aria-hidden="true" /> Record Payment
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
};
