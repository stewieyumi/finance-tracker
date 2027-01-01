import { isInflowMonth, isInflowMoney } from "../utils/noDateInflows";
import { isValidTwiceMonthlySchedule, isValidDateKey, getMonthKey, parseMonthKey } from "../utils/dateHelpers";
import {
  EditFormData,
  MonthLog,
  Receivable,
  UnifiedFinanceData
} from "../types/finance";
import { formatMoney } from "../utils/currency";
import {
  calculateNetSalary,
  hasSufficientWalletBalance,
  parseWalletBalance,
  validateActiveWalletAssignment
} from "../utils/financeHelpers";

export type ReceivableTransitionResult =
  | {
      ok: true;
      data: UnifiedFinanceData;
      movedWalletAmount?: number;
      movedToWalletLabel?: string;
    }
  | { ok: false; error: string; data: UnifiedFinanceData };

function walletLabelFor(data: UnifiedFinanceData, walletId: string): string {
  return (
    data.settings?.customWallets?.find(w => w.id === walletId)?.label ||
    data.settings?.archivedWallets?.find(w => w.id === walletId)?.label ||
    data.settings?.walletLabels?.[walletId] ||
    walletId
  );
}

export type ReceivableTransitionCommitter = (
  transition: (prev: UnifiedFinanceData) => ReceivableTransitionResult
) => ReceivableTransitionResult;

export function hasReceivablePaymentHistory(
  logs: Record<string, MonthLog> | undefined,
  receivableId: string
): boolean {
  if (!logs) return false;
  return Object.values(logs).some(log => {
    const recCollected = log.recsCollected?.[receivableId];
    const settlements = log.receivableSettlements?.[receivableId];
    const paymentDate = log.paymentDates?.[receivableId];

    const hasCollected = !!recCollected && (recCollected.collected || Number(recCollected.amountReceived) > 0);
    const hasSettlements = !!settlements && settlements.length > 0;
    const hasPaymentDate = !!paymentDate;

    return hasCollected || hasSettlements || hasPaymentDate;
  });
}

export function applyReceivableEdit(
  prev: UnifiedFinanceData,
  editingId: string,
  editForm: EditFormData,
  inputAmount: number,
  selectedMonth = getMonthKey(new Date())
): ReceivableTransitionResult {
  const existingItem = prev.library?.receivables?.find(item => item.id === editingId);
  if (!existingItem) {
    return { ok: false, error: "Inflow not found in library.", data: prev };
  }

  const currentFrequency = existingItem.frequency;
  const hasHistory = hasReceivablePaymentHistory(prev.logs, editingId);
  const requestedFrequency = editForm.frequency ?? currentFrequency;
  const currentDate = existingItem.date || "";
  const newDate = editForm.date !== undefined ? String(editForm.date).trim() : currentDate;
  // A newly blank one-time date uses the existing single-occurrence no-date flow.
  // Preserve an undated legacy record's frequency when it already has receipts.
  const newFrequency = requestedFrequency === "By Date" && !newDate &&
    !(currentFrequency === "By Date" && !currentDate && hasHistory)
      ? "No Specific Date" : requestedFrequency;
  const amountUnspecified = editForm.amountUnspecified === true;
  if (amountUnspecified && hasHistory) {
    return { ok: false, error: "This inflow has recorded receipt history. Its amount cannot be left blank.", data: prev };
  }
  if (!String(editForm.name ?? existingItem.name).trim() || !isInflowMoney(inputAmount) ||
      (amountUnspecified ? inputAmount !== 0 : inputAmount <= 0)) {
    return { ok: false, error: "Enter a valid inflow name and amount, or leave the amount blank.", data: prev };
  }
  if (newFrequency === "By Date" && newDate && !isValidDateKey(newDate)) {
    return { ok: false, error: "Please enter a valid date for this inflow.", data: prev };
  }

  const dateChanged = (currentFrequency === "By Date" || newFrequency === "By Date") && newDate !== currentDate;
  const frequencyChanged = newFrequency !== currentFrequency;
  const newStartMonth = newFrequency === "No Specific Date" && currentFrequency !== "No Specific Date"
    ? String(editForm.startMonth || existingItem.startMonth || selectedMonth)
    : String(editForm.startMonth ?? existingItem.startMonth ?? "");
  if (newFrequency === "No Specific Date" && !isInflowMonth(newStartMonth)) {
    return { ok: false, error: "Choose a valid starting month for this inflow.", data: prev };
  }
  const noDateAnchorChanged = (currentFrequency === "No Specific Date" || newFrequency === "No Specific Date") &&
    newStartMonth !== (existingItem.startMonth || "");

  const touchesScheduleOrFrequency =
    (currentFrequency === "By Date" && (dateChanged || frequencyChanged)) ||
    (currentFrequency !== "By Date" && newFrequency === "By Date") ||
    frequencyChanged || noDateAnchorChanged;

  if (touchesScheduleOrFrequency && hasHistory) {
    return {
      ok: false,
      error: noDateAnchorChanged
        ? "This inflow has recorded receipt history. Its starting month cannot be changed."
        : "This inflow has recorded receipt history. Its scheduled date or frequency cannot be changed.",
      data: prev
    };
  }

  const isRecurring = newFrequency === "Monthly" || newFrequency === "Bi-monthly";
  const rawEndMonth = isRecurring
    ? (editForm.endMonth !== undefined ? String(editForm.endMonth).trim() : String(existingItem.endMonth ?? "").trim())
    : "";
  if (rawEndMonth) {
    if (!isInflowMonth(rawEndMonth)) {
      return { ok: false, error: "Choose a valid final month for this inflow.", data: prev };
    }
    const endDate = parseMonthKey(rawEndMonth);
    if (isInflowMonth(newStartMonth) && endDate < parseMonthKey(newStartMonth)) {
      return { ok: false, error: "Final month cannot be earlier than the starting month.", data: prev };
    }
    const recordedAfterEnd = Object.entries(prev.logs ?? {}).some(([monthKey, log]) => {
      if (!isInflowMonth(monthKey) || parseMonthKey(monthKey) <= endDate) return false;
      const recCollected = log.recsCollected?.[editingId];
      const activeSettlements = (log.receivableSettlements?.[editingId] ?? []).filter(row => row && !row.reversedAt);
      return Boolean(
        (recCollected && (recCollected.collected || Number(recCollected.amountReceived) > 0)) ||
        activeSettlements.length > 0
      );
    });
    if (recordedAfterEnd) {
      return { ok: false, error: "Final month cannot be earlier than a month with recorded receipts.", data: prev };
    }
  }

  const nextWallet = editForm.wallet !== undefined ? editForm.wallet : existingItem.wallet;
  if (nextWallet && nextWallet !== existingItem.wallet && prev.settings?.archivedWallets?.some(w => w.id === nextWallet)) {
    return {
      ok: false,
      error: `Selected account "${walletLabelFor(prev, nextWallet)}" is archived. Please select an active account.`,
      data: prev,
    };
  }

  const nextWallets = { ...prev.wallets };
  const nextLogs = { ...prev.logs };
  let movedWalletAmount: number | undefined;
  let movedToWalletLabel: string | undefined;

  // Optionally move active collected receipts in the current month to the new Destination Wallet.
  const targetMonth = editForm.targetMonthForDue || selectedMonth;
  if (nextWallet && editForm.moveSettledWallet) {
    const targetLog = nextLogs[targetMonth];
    const settlements = targetLog?.receivableSettlements?.[editingId] ?? [];
    const movableIndices: number[] = [];
    const outgoingByWallet = new Map<string, number>();

    settlements.forEach((row, idx) => {
      if (
        row &&
        !row.reversedAt &&
        row.wallet &&
        row.wallet !== nextWallet &&
        Number.isFinite(row.walletCredit) &&
        row.walletCredit > 0
      ) {
        movableIndices.push(idx);
        const cents = Math.round(row.walletCredit * 100);
        outgoingByWallet.set(row.wallet, (outgoingByWallet.get(row.wallet) ?? 0) + cents);
      }
    });

    if (movableIndices.length > 0) {
      const routing = validateActiveWalletAssignment(nextWallet, prev.settings, prev.wallets);
      if (!routing.ok) {
        return { ok: false, error: routing.message, data: prev };
      }
      const newParsed = parseWalletBalance(nextWallets[nextWallet]);
      if (!newParsed.isValid) {
        return {
          ok: false,
          error: `Selected wallet (${walletLabelFor(prev, nextWallet)}) has an invalid balance.`,
          data: prev,
        };
      }

      let totalMovedCents = 0;
      for (const [oldWallet, outCents] of outgoingByWallet.entries()) {
        const oldParsed = parseWalletBalance(nextWallets[oldWallet]);
        if (!oldParsed.isValid) {
          return {
            ok: false,
            error: `Original wallet (${walletLabelFor(prev, oldWallet)}) has an invalid balance.`,
            data: prev,
          };
        }
        const outAmount = outCents / 100;
        if (!hasSufficientWalletBalance(oldParsed.balance, outAmount)) {
          return {
            ok: false,
            error: `${walletLabelFor(prev, oldWallet)} doesn’t have enough balance left to move ${formatMoney(outAmount)} to ${walletLabelFor(prev, nextWallet)}. Uncheck “Move collected amount” to update only future receipts.`,
            data: prev,
          };
        }
        const oldNextCents = Math.round(oldParsed.balance * 100) - outCents;
        if (!Number.isSafeInteger(oldNextCents)) {
          return { ok: false, error: "Adjusted wallet balance would be out of range.", data: prev };
        }
        nextWallets[oldWallet] = oldNextCents / 100;
        totalMovedCents += outCents;
      }

      const newNextCents = Math.round(newParsed.balance * 100) + totalMovedCents;
      if (!Number.isSafeInteger(newNextCents)) {
        return { ok: false, error: "Adjusted wallet balance would be out of range.", data: prev };
      }
      nextWallets[nextWallet] = newNextCents / 100;

      const movedSet = new Set(movableIndices);
      nextLogs[targetMonth] = {
        ...targetLog,
        receivableSettlements: {
          ...targetLog.receivableSettlements,
          [editingId]: settlements.map((row, idx) =>
            movedSet.has(idx) ? { ...row, wallet: nextWallet } : row
          ),
        },
      };
      movedWalletAmount = totalMovedCents / 100;
      movedToWalletLabel = walletLabelFor(prev, nextWallet);
    }
  }

  const updatedReceivables = prev.library.receivables.map(item => {
    if (item.id !== editingId) return item;

    const updatedReceivable: Receivable = {
      id: item.id,
      name: String(editForm.name ?? item.name).trim(),
      amount: inputAmount,
      amountUnspecified: amountUnspecified || undefined,
      grossAmount: amountUnspecified ? undefined :
        editForm.grossAmount !== undefined
          ? Math.max(0, Number(editForm.grossAmount) || 0)
          : item.grossAmount,
      deductions:
        editForm.deductions !== undefined
          ? editForm.deductions.map(d => ({ ...d }))
          : item.deductions
          ? item.deductions.map(d => ({ ...d }))
          : undefined,
      category: editForm.category ?? item.category,
      wallet: editForm.wallet ?? item.wallet,
      frequency: newFrequency,
      biMonthlyDays:
        newFrequency === "Bi-monthly"
          ? (editForm.biMonthlyDays ?? item.biMonthlyDays ?? [15, 30])
          : [],
      monthlyDay:
        newFrequency === "Monthly"
          ? (editForm.monthlyDay ?? item.monthlyDay ?? 15)
          : undefined,
      date:
        newFrequency === "By Date"
          ? newDate
          : "",
      startMonth:
        newFrequency === "By Date"
          ? ""
          : newStartMonth,
      ...(rawEndMonth ? { endMonth: rawEndMonth } : {}),
      ...(() => {
        const nextLink =
          editForm.linkedShootId !== undefined
            ? String(editForm.linkedShootId).trim()
            : String(item.linkedShootId ?? "").trim();
        return nextLink ? { linkedShootId: nextLink } : {};
      })()
    };

    return updatedReceivable;
  });

  return {
    ok: true,
    data: {
      ...prev,
      wallets: nextWallets,
      logs: nextLogs,
      library: {
        ...prev.library,
        receivables: updatedReceivables
      },
      updatedAt: Math.max(Date.now(), (Number.isFinite(prev.updatedAt) ? prev.updatedAt! : 0) + 1)
    },
    movedWalletAmount,
    movedToWalletLabel,
  };
}

interface UseReceivableSaveActionsParams {
  commitReceivableTransition: ReceivableTransitionCommitter;
  editingId: string | null;
  editForm: EditFormData;
  setEditingId: React.Dispatch<React.SetStateAction<string | null>>;
  showToast: (message: string) => void;
  selectedMonth?: string;
}

export function useReceivableSaveActions({
  commitReceivableTransition,
  editingId,
  editForm,
  setEditingId,
  showToast,
  selectedMonth
}: UseReceivableSaveActionsParams) {
  const saveReceivableEdit = (): boolean => {
    if (!editingId) return false;
    if (editForm.frequency === "Bi-monthly" && editForm.biMonthlyDays &&
      !isValidTwiceMonthlySchedule(editForm.biMonthlyDays)) {
      showToast("Choose two different days for a twice-monthly inflow.");
      return false;
    }
    if (editForm.frequency === "By Date" && editForm.date?.trim() && !isValidDateKey(editForm.date)) {
      showToast("Please enter a valid date for this inflow.");
      return false;
    }

    const inputAmount =
      editForm.grossAmount !== undefined
        ? calculateNetSalary(editForm.grossAmount, editForm.deductions)
        : parseFloat(String(editForm.amount ?? ""));

    if (!Number.isFinite(inputAmount) || (editForm.amountUnspecified ? inputAmount !== 0 : inputAmount <= 0)) {
      showToast("Amount must be greater than 0");
      return false;
    }

    const outcome = commitReceivableTransition(prev => applyReceivableEdit(prev, editingId, editForm, inputAmount, selectedMonth));

    if (!outcome.ok) {
      showToast(outcome.error);
      return false;
    }

    setEditingId(null);
    if (outcome.movedWalletAmount && outcome.movedToWalletLabel) {
      showToast(
        `Saved & moved ${formatMoney(outcome.movedWalletAmount)} receipt to ${outcome.movedToWalletLabel}`
      );
    } else {
      showToast("Default saved in Library");
    }
    return true;
  };

  return {
    saveReceivableEdit
  };
}