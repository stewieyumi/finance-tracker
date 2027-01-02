import { useCallback } from "react";
import {
  UnifiedFinanceData,
  Expense,
  Receivable,
  FinanceTransitionCommitter
} from "../types/finance";
import type { PaymentHistoryAction } from "../utils/paymentHistory";
import { applyExpenseEdit, applyExpenseReplay, expenseCents, makeExpenseChange, validExpenseRevisions } from "../utils/expenseChanges";
import type { ExpenseChange, ExpenseForm, ExpenseTransitionResult } from "../utils/expenseChanges";
export type { ExpenseForm, ExpenseTransitionResult } from "../utils/expenseChanges";
import { generateId } from "../utils/idHelpers";
import { isValidDateKey } from "../utils/dateHelpers";
import { hasReceivableCollectionActivity } from "../utils/splitExpense";
import { formatCompactMoney, formatMoney, getCurrencySymbol } from "../utils/currency";
import { getExpenseBudgetWarningMessage } from "../utils/categoryBudgets";
import {
  applyWalletTransaction,
  hasSufficientWalletBalance,
  parseWalletBalance,
  getSafeWalletBalance,
  resolveActiveWalletDefault,
  resolveWalletRoutingOrReject
} from "../utils/financeHelpers";
import { findCreditCard } from "../utils/creditCards";

interface UseExpenseActionsProps {
  globalData: UnifiedFinanceData;
  setGlobalData?: React.Dispatch<React.SetStateAction<UnifiedFinanceData>>;
  commitExpenseTransition?: FinanceTransitionCommitter;
  showToast: (msg: string, action?: PaymentHistoryAction) => void;
}

function insufficientExpenseBalanceMessage(data: UnifiedFinanceData, walletId: string, balance: number, amount: number): string {
  const label = data.settings?.customWallets?.find(wallet => wallet.id === walletId)?.label
    || data.settings?.walletLabels?.[walletId] || walletId;
  return balance === 0
    ? `${label} has ${formatMoney(0)}. Check its balance in Wallets or choose another wallet.`
    : `Insufficient balance in ${label}. Need ${formatCompactMoney(amount)}`;
}

export function applyExpenseSave(
  prev: UnifiedFinanceData,
  form: ExpenseForm,
  loggedAt: string
): ExpenseTransitionResult {
  if (!validExpenseRevisions(prev)) return { ok: false, data: prev, error: "Expense history needs review." };
  const amount = Number(form.amount);
  const amountCents = expenseCents(amount);
  if (!form.merchant.trim() || amountCents === null || amount <= 0) {
    return { ok: false, error: "Invalid merchant or amount.", data: prev };
  }

  let reimbursableAmount: number | undefined;
  let reimbursableFrom: string | undefined;
  let reimbursableDate: string | undefined;
  if (form.isReimbursable) {
    const owed = Number(form.reimbursableAmount);
    const owedCents = expenseCents(owed);
    if (owedCents === null || owedCents <= 0 || owedCents > amountCents) {
      return {
        ok: false,
        error: "Enter a reimbursable amount greater than 0 and up to the total expense.",
        data: prev,
      };
    }
    const trimmedDate = form.reimbursableDate?.trim() || "";
    if (trimmedDate && !isValidDateKey(trimmedDate)) {
      return {
        ok: false,
        error: "Choose a valid expected payback date, or leave it blank.",
        data: prev,
      };
    }
    reimbursableAmount = owedCents / 100;
    const trimmedFrom = form.reimbursableFrom?.trim() || "";
    if (trimmedFrom) reimbursableFrom = trimmedFrom;
    if (trimmedDate) reimbursableDate = trimmedDate;
  }

  const targetCard = findCreditCard(prev, form.wallet);
  const skipWalletDeduction = form.alreadyInBalance === true;
  let walletId: string;
  let nextWallets = prev.wallets;
  let nextCreditCards = prev.library.creditCards;

  if (targetCard) {
    if (targetCard.archived) {
      return {
        ok: false,
        error: `Selected card "${targetCard.label}" is archived. Please select an active card or wallet.`,
        data: prev,
      };
    }
    const owedCents = expenseCents(targetCard.balanceOwed);
    if (owedCents === null) {
      return { ok: false, error: `Balance on ${targetCard.label} needs review before logging.`, data: prev };
    }
    const nextOwedCents = skipWalletDeduction ? owedCents : owedCents + amountCents;
    if (!Number.isSafeInteger(nextOwedCents)) {
      return { ok: false, error: "The updated card balance would be out of range.", data: prev };
    }
    walletId = targetCard.id;
    if (!skipWalletDeduction) {
      nextCreditCards = (prev.library.creditCards ?? []).map(card =>
        card.id === targetCard.id ? { ...card, balanceOwed: nextOwedCents / 100 } : card
      );
    }
  } else {
    const routing = resolveWalletRoutingOrReject(form.wallet, prev.settings, prev.wallets);
    if (!routing.ok) {
      return { ok: false, error: routing.message, data: prev };
    }
    walletId = routing.walletId;

    if (!skipWalletDeduction) {
      const currentBal = getSafeWalletBalance(prev.wallets?.[walletId], 0);
      if (!hasSufficientWalletBalance(currentBal, amount)) {
        return {
          ok: false,
          error: insufficientExpenseBalanceMessage(prev, walletId, currentBal, amount),
          data: prev
        };
      }
      nextWallets = {
        ...prev.wallets,
        [walletId]: applyWalletTransaction(prev.wallets?.[walletId], -amount),
      };
    }
  }

  const expenseId = generateId("exp");
  let createdReceivable: Receivable | undefined;
  if (reimbursableAmount !== undefined) {
    const merchantLabel = form.merchant.trim();
    const recName = reimbursableFrom
      ? `${merchantLabel} (${reimbursableFrom})`
      : `Reimbursement: ${merchantLabel}`;
    const reimbursementWallet = targetCard
      ? resolveActiveWalletDefault(prev.settings, prev.wallets) || undefined
      : walletId;
    createdReceivable = {
      id: generateId("rec"),
      name: recName,
      amount: reimbursableAmount,
      grossAmount: reimbursableAmount,
      category: "Reimbursement",
      frequency: reimbursableDate ? "By Date" : "No Specific Date",
      ...(reimbursableDate ? { date: reimbursableDate } : {}),
      ...(reimbursementWallet ? { wallet: reimbursementWallet } : {}),
      linkedExpenseId: expenseId,
    };
  }

  const newExpense: Expense = {
    id: expenseId,
    merchant: form.merchant,
    amount,
    deductedAmount: targetCard || skipWalletDeduction ? 0 : amount,
    ...(targetCard ? { creditCardId: targetCard.id, creditChargedAmount: skipWalletDeduction ? 0 : amount } : {}),
    category: form.category,
    wallet: walletId,
    date: form.date,
    loggedAt,
    ...(reimbursableAmount !== undefined ? { reimbursableAmount } : {}),
    ...(reimbursableFrom ? { reimbursableFrom } : {}),
    ...(createdReceivable ? { linkedReceivableId: createdReceivable.id } : {}),
  };

  const change: ExpenseChange = {
    ...makeExpenseChange(prev, undefined, newExpense, 0),
    ...(createdReceivable ? { createdReceivable } : {}),
  };
  return {
    ok: true,
    data: {
      ...prev,
      expenseRevisions: { ...prev.expenseRevisions, [newExpense.id]: change.id },
      wallets: nextWallets,
      library: {
        ...prev.library,
        expenses: [newExpense, ...(prev.library.expenses || [])],
        receivables: createdReceivable
          ? [...(prev.library.receivables || []), createdReceivable]
          : prev.library.receivables || [],
        ...(nextCreditCards !== undefined ? { creditCards: nextCreditCards } : {}),
      },
      updatedAt: Date.now(),
    },
    expense: newExpense,
    ...(createdReceivable ? { createdReceivable } : {}),
    change,
  };
}

export function applyExpenseDelete(
  prev: UnifiedFinanceData,
  exp: Expense,
  expectedRevision: string | null = prev.expenseRevisions?.[exp.id] ?? null
): ExpenseTransitionResult {
  if (!validExpenseRevisions(prev)) return { ok: false, data: prev, error: "Expense history needs review." };
  const matches = (prev.library.expenses || []).filter(entry => entry.id === exp.id);
  if (matches.length !== 1) {
    return { ok: false, error: "This expense no longer exists or its ID is duplicated.", data: prev };
  }
  if ((prev.expenseRevisions?.[exp.id] ?? null) !== expectedRevision) return { ok: false, data: prev, error: "This expense has newer history. Review it before deleting." };
  const current = matches[0];
  const fields: Array<keyof Expense> = [
    "id", "merchant", "amount", "deductedAmount", "creditCardId", "creditChargedAmount", "wallet", "category", "date", "loggedAt",
  ];
  if (fields.some(field => !Object.is(current[field], exp[field]))) {
    return { ok: false, error: "This expense changed. Review it before deleting.", data: prev };
  }
  const nextWallets = { ...prev.wallets };
  let nextCreditCards = prev.library.creditCards;
  let refundAmount: number;

  if (current.creditCardId) {
    const chargedAmount = current.creditChargedAmount ?? current.amount;
    const chargedCents = expenseCents(chargedAmount);
    if (chargedCents === null) {
      return { ok: false, error: "The recorded card charge is invalid.", data: prev };
    }
    refundAmount = chargedAmount;
    if (chargedCents > 0) {
      const card = findCreditCard(prev, current.creditCardId);
      if (!card) {
        return { ok: false, error: "The original credit card is unavailable.", data: prev };
      }
      const owedCents = expenseCents(card.balanceOwed);
      if (owedCents === null) {
        return { ok: false, error: "Original card has an invalid balance.", data: prev };
      }
      if (owedCents < chargedCents) {
        return { ok: false, error: "This card’s balance owed is lower than the expense being deleted. Review card payments first.", data: prev };
      }
      const nextOwedCents = owedCents - chargedCents;
      const rawNonReserved = card.nonReservedBalance === undefined ? 0 : (expenseCents(card.nonReservedBalance) ?? 0);
      const nextNonReserved = Math.min(rawNonReserved, nextOwedCents);
      nextCreditCards = (prev.library.creditCards ?? []).map(entry => {
        if (entry.id !== card.id) return entry;
        const updated = { ...entry, balanceOwed: nextOwedCents / 100 };
        if (nextNonReserved > 0) updated.nonReservedBalance = nextNonReserved / 100;
        else delete updated.nonReservedBalance;
        return updated;
      });
    }
  } else {
    refundAmount = current.deductedAmount ?? current.amount;
    const refundCents = Math.round(refundAmount * 100);
    if (typeof refundAmount !== "number" || !Number.isFinite(refundAmount) ||
        refundAmount < 0 || !Number.isSafeInteger(refundCents) ||
        Math.abs(refundAmount * 100 - refundCents) > 1e-6) {
      return { ok: false, error: "The recorded expense debit is invalid.", data: prev };
    }

    if (refundCents > 0) {
      if (!current.wallet) {
        return { ok: false, error: "The original expense wallet is unavailable.", data: prev };
      }
      const parsed = parseWalletBalance(nextWallets[current.wallet]);
      if (!parsed.isValid) {
        return { ok: false, error: "Original wallet has an invalid balance.", data: prev };
      }
      const finalCents = Math.round(parsed.balance * 100) + refundCents;
      if (!Number.isSafeInteger(finalCents)) {
        return { ok: false, error: "The refunded wallet balance would be out of range.", data: prev };
      }
      nextWallets[current.wallet] = finalCents / 100;
    }
  }

  const linkedReceivable = current.linkedReceivableId
    ? (prev.library.receivables || []).find(r => r.id === current.linkedReceivableId)
    : undefined;
  const removableReceivable =
    linkedReceivable && !hasReceivableCollectionActivity(prev, linkedReceivable.id)
      ? linkedReceivable
      : undefined;

  const change: ExpenseChange = {
    ...makeExpenseChange(prev, current, undefined, (prev.library.expenses || []).findIndex(entry => entry.id === current.id)),
    ...(removableReceivable ? { removedReceivable: removableReceivable } : {}),
  };
  return {
    ok: true,
    data: {
      ...prev,
      expenseRevisions: { ...prev.expenseRevisions, [current.id]: change.id },
      wallets: nextWallets,
      library: {
        ...prev.library,
        expenses: (prev.library.expenses || []).filter(e => e.id !== current.id),
        receivables: removableReceivable
          ? (prev.library.receivables || []).filter(r => r.id !== removableReceivable.id)
          : prev.library.receivables || [],
        ...(nextCreditCards !== undefined ? { creditCards: nextCreditCards } : {}),
      },
      updatedAt: Date.now(),
    },
    refundAmount,
    ...(removableReceivable ? { removedReceivableId: removableReceivable.id } : {}),
    change,
  };
}

export function useExpenseActions({
  globalData,
  setGlobalData,
  commitExpenseTransition,
  showToast,
}: UseExpenseActionsProps) {
  const executeTransition = useCallback(
    <T extends { ok: boolean; data: UnifiedFinanceData }>(
      transition: (prev: UnifiedFinanceData) => T
    ): T => {
      if (commitExpenseTransition) {
        return commitExpenseTransition(transition);
      }
      if (setGlobalData) {
        let result: T | undefined;
        setGlobalData(prev => {
          result = transition(prev);
          return result.ok ? result.data : prev;
        });
        if (result) return result;
        return transition(globalData);
      }
      return { ok: false, error: "No state updater or transition committer provided.", data: globalData } as unknown as T;
    },
    [commitExpenseTransition, setGlobalData, globalData]
  );

  const showExpenseChange = useCallback(
    function notifyExpenseChange(message: string, change?: ExpenseChange, label: "Undo" | "Redo" = "Undo") {
      // Legacy setter-only consumers cannot acknowledge a mutation. The app supplies an authoritative committer.
      if (!change || !commitExpenseTransition) { showToast(message); return; }
      let available = true;
      showToast(message, {
        label, paymentId: change.id,
        description: `expense at ${(change.after ?? change.before)!.merchant}`,
        onClick: () => {
          if (!available) { showToast("This expense action was already applied."); return; }
          const result = executeTransition(prev => applyExpenseReplay(prev, change, label));
          if (!result.ok) { showToast(result.error); return; }
          available = false;
          notifyExpenseChange(`Expense change ${label === "Undo" ? "undone" : "reapplied"}.`, change, label === "Undo" ? "Redo" : "Undo");
        },
      });
    },
    [commitExpenseTransition, executeTransition, showToast]
  );

  const handleEditExpense = (expense: Expense, form: ExpenseForm, onSuccess: () => void, onError = showToast, expectedRevision?: string | null) => {
    if (!commitExpenseTransition) { onError("Expense editing is unavailable until the account is ready."); return; }
    const result = executeTransition(prev => applyExpenseEdit(prev, expense, form, expectedRevision));
    if (!result.ok) { onError(result.error); return; }
    showExpenseChange("Expense updated.", result.change);
    onSuccess();
  };

  const handleSaveExpense = useCallback(
    (
      form: ExpenseForm,
      onSuccess: () => void,
      resetForm: () => void,
      onError: (message: string) => void = showToast
    ) => {
      const amount = parseFloat(form.amount);
      if (!form.merchant || isNaN(amount) || amount <= 0) return;

      const targetCard = findCreditCard(globalData, form.wallet);
      if (targetCard) {
        if (targetCard.archived) {
          onError(`⚠️ Selected card "${targetCard.label}" is archived. Please select an active card or wallet.`);
          return;
        }
      } else {
        const routing = resolveWalletRoutingOrReject(form.wallet, globalData.settings, globalData.wallets);
        if (!routing.ok) {
          onError("⚠️ " + routing.message);
          return;
        }
        const walletId = routing.walletId;

        if (!form.alreadyInBalance) {
          const currentBal = getSafeWalletBalance(globalData.wallets?.[walletId], 0);
          if (!hasSufficientWalletBalance(currentBal, amount)) {
            onError(insufficientExpenseBalanceMessage(globalData, walletId, currentBal, amount));
            return;
          }
        }
      }

      const loggedAt = new Date().toISOString();
      const outcome = executeTransition(prev =>
        applyExpenseSave(prev, form, loggedAt)
      );

      if (!outcome.ok) {
        onError("⚠️ " + outcome.error);
        return;
      }

      const budgetWarning = getExpenseBudgetWarningMessage(outcome.data, form.date, form.category);
      const baseToast = outcome.createdReceivable
        ? `Logged ${getCurrencySymbol()}${amount} & created ${formatMoney(outcome.createdReceivable.amount)} reimbursement inflow`
        : targetCard
          ? form.alreadyInBalance
            ? `Logged ${getCurrencySymbol()}${amount} (${targetCard.label} balance unchanged)`
            : `Logged ${getCurrencySymbol()}${amount} on ${targetCard.label}`
          : form.alreadyInBalance
            ? `Logged ${getCurrencySymbol()}${amount} (wallet balance unchanged)`
            : `Logged ${getCurrencySymbol()}${amount} & deducted from wallet`;
      showExpenseChange(
        budgetWarning ? `${baseToast} · ${budgetWarning}` : baseToast,
        outcome.change
      );
      onSuccess();
      resetForm();
    },
    [globalData, executeTransition, showExpenseChange, showToast]
  );

  const handleDeleteExpense = useCallback(
    (exp: Expense) => {
      const expectedRevision = globalData.expenseRevisions?.[exp.id] ?? null;
      const isCardExpense = Boolean(exp.creditCardId);
      const refundAmount = isCardExpense
        ? (exp.creditChargedAmount ?? exp.amount)
        : (exp.deductedAmount ?? exp.amount);
      const cardLabel = isCardExpense
        ? (findCreditCard(globalData, exp.creditCardId)?.label || "card")
        : "";

      const hasUncollectedLinkedInflow = Boolean(
        exp.linkedReceivableId &&
          (globalData.library.receivables || []).some(r => r.id === exp.linkedReceivableId) &&
          !hasReceivableCollectionActivity(globalData, exp.linkedReceivableId)
      );

      const confirmMsg = isCardExpense
        ? refundAmount > 0
          ? hasUncollectedLinkedInflow
            ? `Delete ${exp.merchant}, reduce ${cardLabel} balance by ${getCurrencySymbol()}${refundAmount}, and remove its uncollected reimbursement inflow?`
            : `Delete ${exp.merchant} and reduce ${cardLabel} balance by ${getCurrencySymbol()}${refundAmount}?`
          : hasUncollectedLinkedInflow
            ? `Delete ${exp.merchant} and remove its uncollected reimbursement inflow? (${cardLabel} balance won't change.)`
            : `Delete ${exp.merchant}? (${cardLabel} balance won't change.)`
        : refundAmount > 0
          ? hasUncollectedLinkedInflow
            ? `Delete ${exp.merchant}, refund ${getCurrencySymbol()}${refundAmount} to your wallet, and remove its uncollected reimbursement inflow?`
            : `Delete ${exp.merchant} and refund ${getCurrencySymbol()}${refundAmount} back to your wallet?`
          : hasUncollectedLinkedInflow
            ? `Delete ${exp.merchant} and remove its uncollected reimbursement inflow? (Your wallet balance won't change.)`
            : `Delete ${exp.merchant}? (Your wallet balance won't change.)`;

      if (!confirm(confirmMsg)) {
        return;
      }

      const outcome = executeTransition(prev =>
        applyExpenseDelete(prev, exp, expectedRevision)
      );

      if (!outcome.ok) {
        showToast(outcome.error);
        return;
      }

      showExpenseChange(
        refundAmount > 0
          ? isCardExpense
            ? "Expense deleted and card balance updated."
            : "Expense deleted and refunded."
          : "Expense deleted.",
        outcome.change
      );
    },
    [globalData, executeTransition, showExpenseChange, showToast]
  );

  return {
    handleSaveExpense,
    handleDeleteExpense,
    handleEditExpense,
  };
}
