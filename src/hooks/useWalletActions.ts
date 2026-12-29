import { applyWalletSavings } from "../utils/walletSavings";
import { parseWalletBalance, validateActiveWalletAssignment } from "../utils/financeHelpers";
import { getLocalDateKey, isValidDateKey } from "../utils/dateHelpers";
import { generateId } from "../utils/idHelpers";
import type { UnifiedFinanceData, FinanceTransitionCommitter, WalletMutationOutcome, WalletIncrementOptions, ManualTransaction } from "../types/finance";

interface UseWalletActionsParams {
  setGlobalData?: React.Dispatch<React.SetStateAction<UnifiedFinanceData>>;
  commitTransition?: FinanceTransitionCommitter;
}

type WalletTransitionResult = WalletMutationOutcome & { data: UnifiedFinanceData };

export function useWalletActions({ setGlobalData, commitTransition }: UseWalletActionsParams) {
  const execute = (transition: (prev: UnifiedFinanceData) => WalletTransitionResult): WalletMutationOutcome | void => {
    if (commitTransition) return commitTransition(transition);
    if (setGlobalData) {
      // A React setter does not provide synchronous commit acknowledgement.
      setGlobalData(prev => {
        const result = transition(prev);
        return result.ok ? result.data : prev;
      });
      return;
    }
    return { ok: false, error: "The wallet change could not be committed." };
  };

  const commitWallet = (key: string, value: number, options?: WalletIncrementOptions): WalletMutationOutcome | void => {
    const now = Date.now();
    return execute(prev => {
      const identity = validateActiveWalletAssignment(key, prev.settings);
      const isKnownBalance = key && Object.prototype.hasOwnProperty.call(prev.wallets, key);
      if (!identity.ok && (identity.error === "duplicate" || !isKnownBalance)) {
        return { ok: false, error: identity.message, data: prev };
      }
      const parsed = parseWalletBalance(value);
      if (typeof value !== "number" || !parsed.isValid) {
        return { ok: false, error: "Enter a valid balance within the supported range.", data: prev };
      }

      if (options?.logAdjustment) {
        if (!identity.ok) {
          return { ok: false, error: identity.message, data: prev };
        }
        const prevParsed = parseWalletBalance(prev.wallets?.[key]);
        if (!prevParsed.isValid) {
          return {
            ok: false,
            error: "Save the repaired balance without logging an adjustment first, because the previous balance needs review.",
            data: prev,
          };
        }
        const prevCents = Math.round(prevParsed.balance * 100);
        if (options.expectedBalance !== undefined) {
          const expectedCents = Math.round(options.expectedBalance * 100);
          if (!Number.isFinite(options.expectedBalance) || prevCents !== expectedCents) {
            return {
              ok: false,
              error: "This wallet balance changed before you saved. Reopen the editor to review the latest balance.",
              data: prev,
            };
          }
        }
        const nextCents = Math.round(parsed.balance * 100);
        const deltaCents = nextCents - prevCents;
        if (!Number.isSafeInteger(deltaCents)) {
          return { ok: false, error: "The balance adjustment amount is out of range.", data: prev };
        }
        if (deltaCents !== 0) {
          const isIncrease = deltaCents > 0;
          const amount = Math.abs(deltaCents) / 100;
          const defaultTitle = isIncrease
            ? "Balance Adjustment (Added)"
            : "Balance Adjustment (Spending)";
          const title = typeof options.title === "string" && options.title.trim()
            ? options.title.trim().slice(0, 120)
            : defaultTitle;
          const date = isValidDateKey(options.date) ? options.date! : getLocalDateKey(now);
          const expenseCategory = typeof options.category === "string" && options.category.trim()
            ? options.category.trim().slice(0, 60)
            : "Other";
          const auditNote = `Balance edited from ${prevParsed.balance.toFixed(2)} to ${parsed.balance.toFixed(2)}`;
          const extraNote = typeof options.note === "string" ? options.note.trim().slice(0, 160) : "";
          const historyEntry: ManualTransaction = {
            id: generateId(isIncrease ? "mt_adj_inc" : "mt_adj_exp"),
            title,
            amount,
            type: isIncrease ? "income" : "expense",
            wallet: key,
            category: isIncrease ? "Income" : expenseCategory,
            date,
            note: extraNote ? `${extraNote} · ${auditNote}` : auditNote,
            createdAt: now,
            postingMode: "wallet",
          };
          return {
            ok: true,
            data: {
              ...prev,
              wallets: { ...prev.wallets, [key]: parsed.balance },
              library: {
                ...prev.library,
                manualTransactions: [historyEntry, ...(prev.library.manualTransactions ?? [])],
              },
              updatedAt: now,
            },
          };
        }
      }

      // An explicit replacement may repair a known invalid balance. Quick Add cannot.
      return {
        ok: true,
        data: { ...prev, wallets: { ...prev.wallets, [key]: parsed.balance }, updatedAt: now },
      };
    });
  };

  const incrementWallet = (key: string, addAmount: number, options?: WalletIncrementOptions): WalletMutationOutcome | void => {
    const now = Date.now();
    return execute(prev => {
      const validation = validateActiveWalletAssignment(key, prev.settings, prev.wallets);
      if (!validation.ok) return { ok: false, error: validation.message, data: prev };
      const parsed = parseWalletBalance(prev.wallets?.[key]);
      const addedCents = Math.round(addAmount * 100);
      if (!parsed.isValid || typeof addAmount !== "number" || !Number.isFinite(addAmount) ||
          addAmount <= 0 || !Number.isSafeInteger(addedCents) ||
          Math.abs(addAmount * 100 - addedCents) > 1e-6) {
        return { ok: false, error: "Cannot add income to an invalid balance or using an invalid amount.", data: prev };
      }
      const finalCents = Math.round(parsed.balance * 100) + addedCents;
      if (!Number.isSafeInteger(finalCents)) {
        return { ok: false, error: "The new wallet balance would be out of range.", data: prev };
      }
      const title = typeof options?.title === "string" && options.title.trim()
        ? options.title.trim().slice(0, 120)
        : "Quick Add Money";
      const date = isValidDateKey(options?.date) ? options!.date! : getLocalDateKey(now);
      const historyEntry: ManualTransaction = {
        id: generateId("mt_inc"),
        title,
        amount: addedCents / 100,
        type: "income",
        wallet: key,
        category: "Income",
        date,
        createdAt: now,
        postingMode: "wallet",
      };
      return {
        ok: true,
        data: {
          ...prev,
          wallets: { ...prev.wallets, [key]: finalCents / 100 },
          library: {
            ...prev.library,
            manualTransactions: [historyEntry, ...(prev.library.manualTransactions ?? [])],
          },
          updatedAt: now,
        },
      };
    });
  };

  const setWalletSavings = (id: string, amount: number, expected: { balance: unknown; savings: unknown }) =>
    execute(prev => applyWalletSavings(prev, id, amount, expected));

  return { commitWallet, incrementWallet, setWalletSavings };
}
