import type {
  CreditCardAccount,
  CreditCardKind,
  CreditStartingBalanceMode,
  ManualTransaction,
  UnifiedFinanceData,
} from "../types/finance";
import { roundMoney } from "./currency";
import { getLocalDateKey, getMonthKey, isValidDateKey, parseMonthKey } from "./dateHelpers";
import { reconcileDebt, type DebtReconciliation } from "./debtReconciliation";
import { expenseCents } from "./expenseChanges";
import { parseWalletBalance, validateActiveWalletAssignment } from "./financeHelpers";
import { generateId } from "./idHelpers";

export interface CreditCardPreset {
  label: string;
  kind: CreditCardKind;
  color: string;
}

export const PH_CREDIT_CARD_PRESETS: CreditCardPreset[] = [
  { label: "BPI Card", kind: "credit_card", color: "text-rose-400" },
  { label: "BDO Card", kind: "credit_card", color: "text-blue-400" },
  { label: "UnionBank Card", kind: "credit_card", color: "text-amber-400" },
  { label: "Metrobank Card", kind: "credit_card", color: "text-indigo-400" },
  { label: "RCBC Card", kind: "credit_card", color: "text-cyan-400" },
  { label: "SPayLater", kind: "pay_later", color: "text-orange-400" },
  { label: "TikTok PayLater", kind: "pay_later", color: "text-pink-400" },
  { label: "Atome", kind: "pay_later", color: "text-emerald-400" },
  { label: "GGives", kind: "pay_later", color: "text-sky-400" },
  { label: "BillEase", kind: "pay_later", color: "text-violet-400" },
];

export interface CreditCardStatementCycle {
  /** Most recent statement cut-off date on or before referenceDate (YYYY-MM-DD). */
  lastCutoffDate: string;
  /** Regular swipes owed from on or before the last cut-off date. */
  dueThisCycle: number;
  /** Regular swipes logged after the last cut-off date (billed on next statement). */
  nextCycle: number;
}

export interface CreditCardDueSchedule {
  /** Next payment due date (YYYY-MM-DD). */
  dueDate: string;
  /** Month key of the next payment due date (e.g. "January 2027"). */
  dueMonthKey: string;
  /** Whole days from referenceDate until dueDate (0 = today). */
  daysUntilDue: number;
}

export interface CreditCardSummary {
  card: CreditCardAccount;
  balanceOwed: number;
  nonReservedBalance: number;
  reservedForSafeToSpend: number;
  installmentHold: number;
  linkedInstallmentCount: number;
  /** Unpaid linked installment amount due in selectedMonth (already in Commitments). */
  linkedMonthInstallmentDue: number;
  /** Swipe balance due for the current statement (or full balanceOwed when no statementDay is set). */
  currentBillDue: number;
  /** Combined current statement estimate: currentBillDue + linkedMonthInstallmentDue. */
  combinedMonthStatement: number;
  statementCycle: CreditCardStatementCycle | null;
  dueSchedule: CreditCardDueSchedule | null;
  totalUsed: number;
  availableCredit: number;
  overLimitBy: number;
  utilizationPercent: number;
  utilizationTone: "emerald" | "amber" | "rose";
}

export interface CreditCardTotals {
  cards: CreditCardSummary[];
  archivedCards: CreditCardAccount[];
  hasActiveCards: boolean;
  totalBalanceOwed: number;
  totalInstallmentHold: number;
  totalUsed: number;
  totalLimit: number;
  totalCardReserve: number;
}

export interface CreditCardSaveInput {
  id?: string;
  label: string;
  kind: CreditCardKind;
  creditLimit: number;
  startingBalance?: number;
  startingBalanceMode?: CreditStartingBalanceMode;
  statementDay?: number;
  dueDay?: number;
  color?: string;
  /** Optional Loan / Installment bill IDs to link to this card/Pay-Later account. */
  linkedBillIds?: string[];
}

export type CreditCardTransitionResult =
  | { ok: true; data: UnifiedFinanceData; card: CreditCardAccount }
  | { ok: false; data: UnifiedFinanceData; error: string };

export interface CreditCardPaymentInput {
  cardId: string;
  sourceWalletId: string;
  amount: number;
  transferFee?: number;
  date: string;
  note?: string;
  now?: number;
}

export type CreditCardPaymentResult =
  | {
      ok: true;
      data: UnifiedFinanceData;
      card: CreditCardAccount;
      transaction: ManualTransaction;
      paidAmount: number;
      newBalanceOwed: number;
    }
  | { ok: false; data: UnifiedFinanceData; error: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isOptionalDay = (value: unknown): boolean =>
  value === undefined || (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 31);

export function isValidCreditCardAccount(value: unknown): value is CreditCardAccount {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || value.id.trim() === "") return false;
  if (typeof value.label !== "string" || value.label.trim() === "") return false;
  if (value.kind !== "credit_card" && value.kind !== "pay_later") return false;
  const limitCents = expenseCents(value.creditLimit);
  if (limitCents === null || limitCents <= 0) return false;
  const balanceCents = expenseCents(value.balanceOwed);
  if (balanceCents === null) return false;
  if (value.nonReservedBalance !== undefined) {
    const nonReservedCents = expenseCents(value.nonReservedBalance);
    if (nonReservedCents === null || nonReservedCents > balanceCents) return false;
  }
  if (!isOptionalDay(value.statementDay) || !isOptionalDay(value.dueDay)) return false;
  if (value.color !== undefined && typeof value.color !== "string") return false;
  if (value.archived !== undefined && typeof value.archived !== "boolean") return false;
  return true;
}

export function getAllCreditCards(data?: Partial<UnifiedFinanceData>): CreditCardAccount[] {
  return Array.isArray(data?.library?.creditCards) ? data.library.creditCards : [];
}

export function getActiveCreditCards(data?: Partial<UnifiedFinanceData>): CreditCardAccount[] {
  return getAllCreditCards(data).filter(card => !card.archived);
}

export function getArchivedCreditCards(data?: Partial<UnifiedFinanceData>): CreditCardAccount[] {
  return getAllCreditCards(data).filter(card => Boolean(card.archived));
}

export function findCreditCard(
  data: Partial<UnifiedFinanceData> | undefined,
  cardId: string | undefined
): CreditCardAccount | undefined {
  if (!cardId) return undefined;
  return getAllCreditCards(data).find(card => card.id === cardId);
}

export function getCreditCardLabel(
  data: Partial<UnifiedFinanceData> | undefined,
  cardId: string | undefined
): string | undefined {
  return findCreditCard(data, cardId)?.label;
}

export function getCardSafeToSpendReserve(card: Pick<CreditCardAccount, "balanceOwed" | "nonReservedBalance">): number {
  const owedCents = expenseCents(card.balanceOwed) ?? 0;
  const rawNonReserved = card.nonReservedBalance === undefined ? 0 : (expenseCents(card.nonReservedBalance) ?? 0);
  const clampedNonReserved = Math.min(owedCents, rawNonReserved);
  return Math.max(0, owedCents - clampedNonReserved) / 100;
}

function clampedDateInMonth(year: number, monthIndex: number, dayOfMonth: number): Date {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  return new Date(year, monthIndex, Math.min(Math.max(1, dayOfMonth), lastDay));
}

export function computeCreditCardStatementCycle(
  card: CreditCardAccount,
  data: UnifiedFinanceData,
  referenceDate: Date = new Date()
): CreditCardStatementCycle | null {
  if (!card.statementDay || !Number.isInteger(card.statementDay) || card.statementDay < 1 || card.statementDay > 31) {
    return null;
  }
  const owedCents = expenseCents(card.balanceOwed) ?? 0;
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const todayMidnight = new Date(year, month, referenceDate.getDate());
  const cutoffThisMonth = clampedDateInMonth(year, month, card.statementDay);
  const lastCutoff =
    todayMidnight.getTime() >= cutoffThisMonth.getTime()
      ? cutoffThisMonth
      : clampedDateInMonth(year, month - 1, card.statementDay);
  const lastCutoffDate = getLocalDateKey(lastCutoff);

  let postCutoffCents = 0;
  for (const exp of data.library?.expenses ?? []) {
    if (!exp || exp.creditCardId !== card.id) continue;
    const charged = expenseCents(exp.creditChargedAmount ?? exp.amount);
    if (charged === null || charged <= 0) continue;
    const day = typeof exp.date === "string" ? exp.date.slice(0, 10) : "";
    if (!isValidDateKey(day)) continue;
    if (day > lastCutoffDate) {
      if (Number.isSafeInteger(postCutoffCents + charged)) {
        postCutoffCents += charged;
      }
    }
  }

  const nextCycleCents = Math.min(owedCents, postCutoffCents);
  const dueThisCycleCents = Math.max(0, owedCents - nextCycleCents);
  return {
    lastCutoffDate,
    dueThisCycle: dueThisCycleCents / 100,
    nextCycle: nextCycleCents / 100,
  };
}

export function computeCreditCardDueSchedule(
  card: CreditCardAccount,
  referenceDate: Date = new Date()
): CreditCardDueSchedule | null {
  if (!card.dueDay || !Number.isInteger(card.dueDay) || card.dueDay < 1 || card.dueDay > 31) {
    return null;
  }
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const todayMidnight = new Date(year, month, referenceDate.getDate());
  const dueThisMonth = clampedDateInMonth(year, month, card.dueDay);
  const nextDue =
    todayMidnight.getTime() <= dueThisMonth.getTime()
      ? dueThisMonth
      : clampedDateInMonth(year, month + 1, card.dueDay);
  const daysUntilDue = Math.max(
    0,
    Math.round((nextDue.getTime() - todayMidnight.getTime()) / 86_400_000)
  );
  return {
    dueDate: getLocalDateKey(nextDue),
    dueMonthKey: getMonthKey(nextDue),
    daysUntilDue,
  };
}

export function computeCreditCardSummary(
  card: CreditCardAccount,
  data: UnifiedFinanceData,
  debt: DebtReconciliation,
  selectedMonth?: string,
  referenceDate: Date = new Date()
): CreditCardSummary {
  const owedCents = expenseCents(card.balanceOwed) ?? 0;
  const rawNonReserved = card.nonReservedBalance === undefined ? 0 : (expenseCents(card.nonReservedBalance) ?? 0);
  const nonReservedCents = Math.min(owedCents, rawNonReserved);
  const reservedCents = Math.max(0, owedCents - nonReservedCents);
  const limitCents = expenseCents(card.creditLimit) ?? 0;

  const linkedBills = (data.library?.bills ?? []).filter(
    bill => bill.type === "Loan / Installment" && bill.linkedCreditCardId === card.id
  );

  const selectedDate = selectedMonth ? parseMonthKey(selectedMonth) : null;
  let holdCents = 0;
  let linkedInstallmentCount = 0;
  let linkedMonthDueCents = 0;
  for (const bill of linkedBills) {
    const loan = debt.loans.find(item => item.id === bill.id);
    if (!loan || loan.status === "completed") continue;
    const rem = loan.remainingScheduled;
    if (typeof rem === "number" && Number.isFinite(rem) && rem > 0) {
      const remCents = Math.round(rem * 100);
      if (Number.isSafeInteger(holdCents + remCents)) {
        holdCents += remCents;
        linkedInstallmentCount++;
      }
    }

    if (selectedMonth && selectedDate) {
      const startOk = !bill.startMonth || selectedDate >= parseMonthKey(bill.startMonth);
      const endOk = !bill.endMonth || selectedDate <= parseMonthKey(bill.endMonth);
      const isPaid = Boolean(data.logs?.[selectedMonth]?.billsPaid?.includes(bill.id));
      if (startOk && endOk && !isPaid) {
        const rawMonthly = data.logs?.[selectedMonth]?.billOverrides?.[bill.id] ?? bill.amount;
        const monthlyCents = expenseCents(rawMonthly);
        if (monthlyCents !== null && Number.isSafeInteger(linkedMonthDueCents + monthlyCents)) {
          linkedMonthDueCents += monthlyCents;
        }
      }
    }
  }

  const statementCycle = computeCreditCardStatementCycle(card, data, referenceDate);
  const dueSchedule = computeCreditCardDueSchedule(card, referenceDate);
  const currentBillDueCents = statementCycle
    ? Math.round(statementCycle.dueThisCycle * 100)
    : owedCents;
  const combinedMonthStatementCents = currentBillDueCents + linkedMonthDueCents;

  const totalUsedCents = owedCents + holdCents;
  const availableCents = Math.max(0, limitCents - totalUsedCents);
  const overLimitCents = Math.max(0, totalUsedCents - limitCents);
  const utilizationPercent = limitCents > 0 ? Math.round((totalUsedCents / limitCents) * 100) : 0;
  const utilizationTone: CreditCardSummary["utilizationTone"] =
    utilizationPercent >= 70 ? "rose" : utilizationPercent >= 30 ? "amber" : "emerald";

  return {
    card,
    balanceOwed: owedCents / 100,
    nonReservedBalance: nonReservedCents / 100,
    reservedForSafeToSpend: reservedCents / 100,
    installmentHold: holdCents / 100,
    linkedInstallmentCount,
    linkedMonthInstallmentDue: linkedMonthDueCents / 100,
    currentBillDue: currentBillDueCents / 100,
    combinedMonthStatement: combinedMonthStatementCents / 100,
    statementCycle,
    dueSchedule,
    totalUsed: totalUsedCents / 100,
    availableCredit: availableCents / 100,
    overLimitBy: overLimitCents / 100,
    utilizationPercent,
    utilizationTone,
  };
}

export function computeCreditCardTotals(
  data: UnifiedFinanceData,
  selectedMonth: string,
  precomputedDebt?: DebtReconciliation,
  referenceDate: Date = new Date()
): CreditCardTotals {
  const active = getActiveCreditCards(data);
  const archivedCards = getArchivedCreditCards(data);
  if (active.length === 0) {
    return {
      cards: [],
      archivedCards,
      hasActiveCards: false,
      totalBalanceOwed: 0,
      totalInstallmentHold: 0,
      totalUsed: 0,
      totalLimit: 0,
      totalCardReserve: 0,
    };
  }

  const debt = precomputedDebt ?? reconcileDebt(data, selectedMonth, referenceDate);
  const cards = active.map(card => computeCreditCardSummary(card, data, debt, selectedMonth, referenceDate));

  let owedCents = 0;
  let holdCents = 0;
  let usedCents = 0;
  let limitCents = 0;
  let reserveCents = 0;
  for (const summary of cards) {
    owedCents += Math.round(summary.balanceOwed * 100);
    holdCents += Math.round(summary.installmentHold * 100);
    usedCents += Math.round(summary.totalUsed * 100);
    limitCents += Math.round(summary.card.creditLimit * 100);
    reserveCents += Math.round(summary.reservedForSafeToSpend * 100);
  }

  return {
    cards,
    archivedCards,
    hasActiveCards: true,
    totalBalanceOwed: owedCents / 100,
    totalInstallmentHold: holdCents / 100,
    totalUsed: usedCents / 100,
    totalLimit: limitCents / 100,
    totalCardReserve: reserveCents / 100,
  };
}

export function applyCreditCardSave(
  prev: UnifiedFinanceData,
  input: CreditCardSaveInput
): CreditCardTransitionResult {
  const reject = (error: string): CreditCardTransitionResult => ({ ok: false, data: prev, error });
  const label = input.label.trim();
  if (!label) return reject("Enter a card or Pay-Later name.");

  const limitCents = expenseCents(input.creditLimit);
  if (limitCents === null || limitCents <= 0) {
    return reject("Enter a credit limit greater than 0.");
  }

  if (input.statementDay !== undefined && (!Number.isInteger(input.statementDay) || input.statementDay < 1 || input.statementDay > 31)) {
    return reject("Statement day must be between 1 and 31.");
  }
  if (input.dueDay !== undefined && (!Number.isInteger(input.dueDay) || input.dueDay < 1 || input.dueDay > 31)) {
    return reject("Due day must be between 1 and 31.");
  }

  const existingCards = getAllCreditCards(prev);
  const existing = input.id ? existingCards.find(c => c.id === input.id) : undefined;
  if (input.id && !existing) {
    return reject("Card not found.");
  }

  const duplicateLabel = existingCards.some(
    c => c.id !== input.id && c.label.trim().toLowerCase() === label.toLowerCase()
  );
  if (duplicateLabel) {
    return reject(`A card named "${label}" already exists.`);
  }

  // Also avoid colliding with active cash wallet labels to keep pickers unambiguous.
  const collidesWithWallet = (prev.settings?.customWallets ?? []).some(
    w => w.label.trim().toLowerCase() === label.toLowerCase()
  );
  if (collidesWithWallet) {
    return reject(`"${label}" is already used by a cash wallet. Add "Card" to tell them apart.`);
  }

  let balanceOwed: number;
  let nonReservedBalance: number;
  if (existing) {
    balanceOwed = existing.balanceOwed;
    const rawNonReserved = existing.nonReservedBalance ?? 0;
    nonReservedBalance = Math.min(balanceOwed, Math.max(0, rawNonReserved));
  } else {
    const startRaw = input.startingBalance ?? 0;
    const startCents = expenseCents(startRaw);
    if (startCents === null) {
      return reject("Enter a valid starting balance (0 or higher).");
    }
    balanceOwed = startCents / 100;
    const mode: CreditStartingBalanceMode = input.startingBalanceMode ?? "pay_over_time";
    nonReservedBalance = mode === "pay_over_time" ? balanceOwed : 0;
  }

  const nextCard: CreditCardAccount = {
    id: existing?.id ?? generateId("cc"),
    label,
    kind: input.kind,
    creditLimit: limitCents / 100,
    balanceOwed,
    ...(nonReservedBalance > 0 ? { nonReservedBalance } : {}),
    ...(input.statementDay !== undefined ? { statementDay: input.statementDay } : {}),
    ...(input.dueDay !== undefined ? { dueDay: input.dueDay } : {}),
    color: input.color || existing?.color || (input.kind === "pay_later" ? "text-orange-400" : "text-blue-400"),
    ...(existing?.archived ? { archived: true } : {}),
  };

  const nextCards = existing
    ? existingCards.map(c => (c.id === existing.id ? nextCard : c))
    : [...existingCards, nextCard];

  let nextBills = prev.library.bills;
  if (input.linkedBillIds !== undefined) {
    const selectedSet = new Set(input.linkedBillIds);
    nextBills = prev.library.bills.map(bill => {
      if (bill.type !== "Loan / Installment") return bill;
      if (selectedSet.has(bill.id)) {
        return bill.linkedCreditCardId === nextCard.id
          ? bill
          : { ...bill, linkedCreditCardId: nextCard.id };
      }
      if (bill.linkedCreditCardId === nextCard.id) {
        const updated = { ...bill };
        delete updated.linkedCreditCardId;
        return updated;
      }
      return bill;
    });
  }

  return {
    ok: true,
    card: nextCard,
    data: {
      ...prev,
      library: {
        ...prev.library,
        bills: nextBills,
        creditCards: nextCards,
      },
      updatedAt: Math.max(Date.now(), (Number.isFinite(prev.updatedAt) ? prev.updatedAt! : 0) + 1),
    },
  };
}

export function applyCreditCardArchiveToggle(
  prev: UnifiedFinanceData,
  cardId: string,
  archived: boolean
): CreditCardTransitionResult {
  const reject = (error: string): CreditCardTransitionResult => ({ ok: false, data: prev, error });
  const existingCards = getAllCreditCards(prev);
  const existing = existingCards.find(c => c.id === cardId);
  if (!existing) return reject("Card not found.");

  const updated: CreditCardAccount = archived
    ? { ...existing, archived: true }
    : (() => {
        const rest = { ...existing };
        delete rest.archived;
        return rest;
      })();

  return {
    ok: true,
    card: updated,
    data: {
      ...prev,
      library: {
        ...prev.library,
        creditCards: existingCards.map(c => (c.id === cardId ? updated : c)),
      },
      updatedAt: Math.max(Date.now(), (Number.isFinite(prev.updatedAt) ? prev.updatedAt! : 0) + 1),
    },
  };
}

export function applyCreditCardBalanceAdjust(
  prev: UnifiedFinanceData,
  cardId: string,
  nextBalance: number,
  mode: CreditStartingBalanceMode = "pay_over_time"
): CreditCardTransitionResult {
  const reject = (error: string): CreditCardTransitionResult => ({ ok: false, data: prev, error });
  const nextCents = expenseCents(nextBalance);
  if (nextCents === null) return reject("Enter a valid balance of 0 or higher.");

  const existingCards = getAllCreditCards(prev);
  const existing = existingCards.find(c => c.id === cardId);
  if (!existing) return reject("Card not found.");

  const nextOwed = nextCents / 100;
  const currentOwedCents = Math.round(existing.balanceOwed * 100);
  const currentNonReservedCents = Math.min(currentOwedCents, Math.round((existing.nonReservedBalance ?? 0) * 100));
  const deltaCents = nextCents - currentOwedCents;

  let nextNonReservedCents: number;
  if (deltaCents >= 0) {
    nextNonReservedCents = mode === "pay_over_time" ? currentNonReservedCents + deltaCents : currentNonReservedCents;
  } else {
    nextNonReservedCents = Math.min(currentNonReservedCents, nextCents);
  }

  const updated: CreditCardAccount = {
    ...existing,
    balanceOwed: nextOwed,
    ...(nextNonReservedCents > 0 ? { nonReservedBalance: nextNonReservedCents / 100 } : {}),
  };
  if (nextNonReservedCents <= 0) {
    delete updated.nonReservedBalance;
  }

  return {
    ok: true,
    card: updated,
    data: {
      ...prev,
      library: {
        ...prev.library,
        creditCards: existingCards.map(c => (c.id === cardId ? updated : c)),
      },
      updatedAt: Math.max(Date.now(), (Number.isFinite(prev.updatedAt) ? prev.updatedAt! : 0) + 1),
    },
  };
}

/**
 * Atomic credit card payment (cash wallet -> credit card).
 * - Debits source cash wallet by `amount + transferFee`
 * - Lowers card `balanceOwed` by `amount`
 * - Settles reserved swipes first so Safe to Spend stays consistent without double-dipping;
 *   any remainder pays down `nonReservedBalance` (old carried-over debt)
 * - Logs a `transfer` ManualTransaction so spending totals never double-count the principal.
 */
export function applyCreditCardPayment(
  prev: UnifiedFinanceData,
  input: CreditCardPaymentInput
): CreditCardPaymentResult {
  const reject = (error: string): CreditCardPaymentResult => ({ ok: false, data: prev, error });

  const card = getAllCreditCards(prev).find(c => c.id === input.cardId);
  if (!card) return reject("Selected card was not found.");
  if (card.archived) return reject(`"${card.label}" is archived. Restore it before recording a payment.`);

  const routing = validateActiveWalletAssignment(input.sourceWalletId, prev.settings, prev.wallets);
  if (!routing.ok) return reject(routing.message);
  const sourceWalletId = routing.walletId;

  const amountCents = expenseCents(input.amount);
  if (amountCents === null || amountCents <= 0) {
    return reject("Enter a payment amount greater than 0.");
  }

  const feeRaw = input.transferFee ?? 0;
  const feeCents = expenseCents(feeRaw);
  if (feeCents === null) {
    return reject("Enter a valid transfer fee (0 or higher).");
  }

  if (!isValidDateKey(input.date)) {
    return reject("Choose a valid payment date.");
  }

  const owedCents = expenseCents(card.balanceOwed);
  if (owedCents === null) return reject("This card balance needs review before paying.");
  if (owedCents === 0) return reject(`${card.label} already has a zero balance.`);
  if (amountCents > owedCents) {
    return reject(`Payment cannot exceed the current balance owed on ${card.label}.`);
  }

  const parsedSource = parseWalletBalance(prev.wallets?.[sourceWalletId]);
  if (!parsedSource.isValid) {
    return reject("Selected source wallet has an invalid balance.");
  }
  const sourceCents = Math.round(parsedSource.balance * 100);
  const totalDebitCents = amountCents + feeCents;
  if (!Number.isSafeInteger(totalDebitCents) || !Number.isSafeInteger(sourceCents - totalDebitCents)) {
    return reject("Payment amount is out of supported range.");
  }
  if (sourceCents < totalDebitCents) {
    const label =
      prev.settings?.customWallets?.find(w => w.id === sourceWalletId)?.label ||
      prev.settings?.walletLabels?.[sourceWalletId] ||
      sourceWalletId;
    return reject(`Insufficient balance in ${label}.`);
  }

  const currentNonReservedCents = Math.min(owedCents, expenseCents(card.nonReservedBalance ?? 0) ?? 0);
  const currentReservedCents = Math.max(0, owedCents - currentNonReservedCents);
  const paidReservedCents = Math.min(amountCents, currentReservedCents);
  const nonReservedDeltaCents = amountCents - paidReservedCents;
  const nextNonReservedCents = Math.max(0, currentNonReservedCents - nonReservedDeltaCents);
  const nextOwedCents = owedCents - amountCents;

  const updatedCard: CreditCardAccount = {
    ...card,
    balanceOwed: nextOwedCents / 100,
    ...(nextNonReservedCents > 0 ? { nonReservedBalance: nextNonReservedCents / 100 } : {}),
  };
  if (nextNonReservedCents <= 0) {
    delete updatedCard.nonReservedBalance;
  }

  const now = input.now ?? Date.now();
  const trimmedNote = input.note?.trim();
  const transaction: ManualTransaction = {
    id: generateId("ccpay"),
    title: `Card Payment · ${card.label}`,
    amount: amountCents / 100,
    type: "transfer",
    date: input.date,
    wallet: sourceWalletId,
    destinationWallet: card.id,
    destinationCreditCardId: card.id,
    ...(nonReservedDeltaCents > 0 ? { cardNonReservedDelta: nonReservedDeltaCents / 100 } : {}),
    ...(feeCents > 0 ? { transferFee: feeCents / 100 } : {}),
    category: "Card Payment",
    ...(trimmedNote ? { note: trimmedNote } : {}),
    createdAt: now,
    postingMode: "wallet",
  };

  const nextWallets = {
    ...prev.wallets,
    [sourceWalletId]: (sourceCents - totalDebitCents) / 100,
  };

  const nextCards = getAllCreditCards(prev).map(c => (c.id === card.id ? updatedCard : c));
  const nextManualTxs = [transaction, ...(prev.library?.manualTransactions ?? [])];

  return {
    ok: true,
    card: updatedCard,
    transaction,
    paidAmount: roundMoney(amountCents / 100),
    newBalanceOwed: updatedCard.balanceOwed,
    data: {
      ...prev,
      wallets: nextWallets,
      library: {
        ...prev.library,
        creditCards: nextCards,
        manualTransactions: nextManualTxs,
      },
      updatedAt: Math.max(now, (Number.isFinite(prev.updatedAt) ? prev.updatedAt! : 0) + 1),
    },
  };
}
