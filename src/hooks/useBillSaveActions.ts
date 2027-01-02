import {
  Bill,
  EditFormData,
  FinanceTransitionCommitter,
  UnifiedFinanceData
} from "../types/finance";
import { formatMoney } from "../utils/currency";
import { isValidMonthRange } from "../utils/dateHelpers";
import {
  hasSufficientWalletBalance,
  parseWalletBalance,
  validateActiveWalletAssignment
} from "../utils/financeHelpers";

export type BillEditTransitionResult =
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

export function applyBillEdit(
  prev: UnifiedFinanceData,
  editingId: string,
  editForm: EditFormData,
  selectedMonth: string,
  scope: "monthOnly" | "default" = "monthOnly"
): BillEditTransitionResult {
  const existingBill = prev.library?.bills?.find(item => item.id === editingId);
  if (!existingBill) {
    return { ok: false, error: "Commitment not found in library.", data: prev };
  }

  const inputAmount = parseFloat(String(editForm.amount ?? ""));
  if (!Number.isFinite(inputAmount) || inputAmount <= 0) {
    return { ok: false, error: "Amount must be greater than 0", data: prev };
  }

  if (
    scope === "default" &&
    editForm.type === "Loan / Installment" &&
    !isValidMonthRange(
      String(editForm.startMonth || ""),
      String(editForm.endMonth || "")
    )
  ) {
    return {
      ok: false,
      error: "Loan start month must be on or before the end month",
      data: prev,
    };
  }

  const nextWallet = editForm.wallet !== undefined ? editForm.wallet : existingBill.wallet;
  const walletChanged = Boolean(nextWallet && nextWallet !== existingBill.wallet);
  if (walletChanged && nextWallet && prev.settings?.archivedWallets?.some(w => w.id === nextWallet)) {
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

  // Optionally reassign the already-paid deduction in the active month to the new wallet.
  const targetMonth = editForm.targetMonthForDue || selectedMonth;
  if (nextWallet && editForm.moveSettledWallet) {
    const targetLog = nextLogs[targetMonth];
    const settlements = targetLog?.billSettlements?.[editingId] ?? [];
    let activeIdx = -1;
    for (let i = settlements.length - 1; i >= 0; i--) {
      if (settlements[i] && !settlements[i].reversedAt) {
        activeIdx = i;
        break;
      }
    }

    if (activeIdx >= 0) {
      const activeSettlement = settlements[activeIdx];
      const oldWallet = activeSettlement.wallet;
      const debit = activeSettlement.walletDebit;
      if (oldWallet && oldWallet !== nextWallet && Number.isFinite(debit) && debit > 0) {
        const routing = validateActiveWalletAssignment(nextWallet, prev.settings, prev.wallets);
        if (!routing.ok) {
          return { ok: false, error: routing.message, data: prev };
        }
        const oldParsed = parseWalletBalance(nextWallets[oldWallet]);
        const newParsed = parseWalletBalance(nextWallets[nextWallet]);
        if (!oldParsed.isValid) {
          return {
            ok: false,
            error: `Original wallet (${walletLabelFor(prev, oldWallet)}) has an invalid balance.`,
            data: prev,
          };
        }
        if (!newParsed.isValid) {
          return {
            ok: false,
            error: `Selected wallet (${walletLabelFor(prev, nextWallet)}) has an invalid balance.`,
            data: prev,
          };
        }
        if (!hasSufficientWalletBalance(newParsed.balance, debit)) {
          return {
            ok: false,
            error: `Insufficient balance in ${walletLabelFor(prev, nextWallet)} to move ${formatMoney(debit)}. Uncheck “Move paid deduction” to update only future payments.`,
            data: prev,
          };
        }

        const debitCents = Math.round(debit * 100);
        const oldNextCents = Math.round(oldParsed.balance * 100) + debitCents;
        const newNextCents = Math.round(newParsed.balance * 100) - debitCents;
        if (!Number.isSafeInteger(oldNextCents) || !Number.isSafeInteger(newNextCents)) {
          return {
            ok: false,
            error: "Adjusted wallet balance would be out of range.",
            data: prev,
          };
        }

        nextWallets[oldWallet] = oldNextCents / 100;
        nextWallets[nextWallet] = newNextCents / 100;
        const nextSettlements = settlements.map((entry, idx) =>
          idx === activeIdx ? { ...entry, wallet: nextWallet } : entry
        );
        nextLogs[targetMonth] = {
          ...targetLog,
          billSettlements: {
            ...targetLog.billSettlements,
            [editingId]: nextSettlements,
          },
        };
        movedWalletAmount = debit;
        movedToWalletLabel = walletLabelFor(prev, nextWallet);
      }
    }
  }

  let nextBills = prev.library.bills;
  const linkedCardChanged =
    existingBill.type === "Loan / Installment" &&
    editForm.linkedCreditCardId !== undefined &&
    (editForm.linkedCreditCardId.trim() || undefined) !== (existingBill.linkedCreditCardId || undefined);
  if (scope === "monthOnly") {
    const monthLog = nextLogs[selectedMonth] || {
      billsPaid: [],
      recsCollected: {},
      billOverrides: {},
    };
    nextLogs[selectedMonth] = {
      ...monthLog,
      billOverrides: {
        ...monthLog.billOverrides,
        [editingId]: inputAmount,
      },
    };
    if (walletChanged || linkedCardChanged) {
      nextBills = prev.library.bills.map(item => {
        if (item.id !== editingId) return item;
        const updated: Bill = {
          ...item,
          ...(walletChanged ? { wallet: nextWallet } : {}),
        };
        if (linkedCardChanged) {
          const nextLinked = editForm.linkedCreditCardId?.trim() || undefined;
          if (nextLinked) updated.linkedCreditCardId = nextLinked;
          else delete updated.linkedCreditCardId;
        }
        return updated;
      });
    }
  } else {
    nextBills = prev.library.bills.map(item => {
      if (item.id !== editingId) return item;
      const nextType = editForm.type ?? item.type;
      const rawLinkedCardId =
        editForm.linkedCreditCardId !== undefined
          ? editForm.linkedCreditCardId
          : item.linkedCreditCardId;
      const nextLinkedCardId =
        nextType === "Loan / Installment" && typeof rawLinkedCardId === "string" && rawLinkedCardId.trim() !== ""
          ? rawLinkedCardId.trim()
          : undefined;
      const updatedBill: Bill = {
        id: item.id,
        name: String(editForm.name ?? item.name).trim(),
        amount: inputAmount,
        dueDay: String(editForm.dueDay ?? item.dueDay),
        type: nextType,
        wallet: nextWallet ?? item.wallet,
        ...(nextLinkedCardId ? { linkedCreditCardId: nextLinkedCardId } : {}),
        startMonth: String(editForm.startMonth ?? item.startMonth ?? ""),
        endMonth: String(editForm.endMonth ?? item.endMonth ?? ""),
      };
      return updatedBill;
    });
  }

  return {
    ok: true,
    data: {
      ...prev,
      wallets: nextWallets,
      library: {
        ...prev.library,
        bills: nextBills,
      },
      logs: nextLogs,
      updatedAt: Math.max(Date.now(), (Number.isFinite(prev.updatedAt) ? prev.updatedAt! : 0) + 1),
    },
    movedWalletAmount,
    movedToWalletLabel,
  };
}

interface UseBillSaveActionsParams {
  setGlobalData?: React.Dispatch<React.SetStateAction<UnifiedFinanceData>>;
  commitBillTransition?: FinanceTransitionCommitter;
  selectedMonth: string;
  editingId: string | null;
  editForm: EditFormData;
  setEditingId: React.Dispatch<React.SetStateAction<string | null>>;
  showToast: (message: string) => void;
}

export function useBillSaveActions({
  setGlobalData,
  commitBillTransition,
  selectedMonth,
  editingId,
  editForm,
  setEditingId,
  showToast
}: UseBillSaveActionsParams) {
  const saveBillEdit = (
    scope: "monthOnly" | "default" = "monthOnly"
  ): boolean => {
    if (!editingId) return false;

    const inputAmount = parseFloat(String(editForm.amount ?? ""));
    if (!Number.isFinite(inputAmount) || inputAmount <= 0) {
      showToast("Amount must be greater than 0");
      return false;
    }

    if (
      scope === "default" &&
      editForm.type === "Loan / Installment" &&
      !isValidMonthRange(
        String(editForm.startMonth || ""),
        String(editForm.endMonth || "")
      )
    ) {
      showToast("Loan start month must be on or before the end month");
      return false;
    }

    let outcome: BillEditTransitionResult | undefined;
    if (commitBillTransition) {
      outcome = commitBillTransition(prev =>
        applyBillEdit(prev, editingId, editForm, selectedMonth, scope)
      );
      if (!outcome.ok) {
        showToast(outcome.error);
        return false;
      }
    } else if (setGlobalData) {
      setGlobalData(prev => {
        const res = applyBillEdit(prev, editingId, editForm, selectedMonth, scope);
        outcome = res;
        return res.ok ? res.data : prev;
      });
      if (outcome && !outcome.ok) {
        showToast(outcome.error);
        return false;
      }
    }

    if (outcome?.ok && outcome.movedWalletAmount && outcome.movedToWalletLabel) {
      showToast(
        `Saved & moved ${formatMoney(outcome.movedWalletAmount)} payment to ${outcome.movedToWalletLabel}`
      );
    } else if (scope === "monthOnly") {
      showToast(`Updated ${editForm.name || "Bill"} for ${selectedMonth} only`);
    } else {
      showToast("Default saved in Library");
    }

    setEditingId(null);
    return true;
  };

  return {
    saveBillEdit
  };
}
