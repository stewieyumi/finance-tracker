import type { Expense, Receivable, UnifiedFinanceData } from '../types/finance';
import { isValidDateKey } from './dateHelpers';
import { parseWalletBalance, validateActiveWalletAssignment } from './financeHelpers';
import { generateId } from './idHelpers';
import { hasReceivableCollectionActivity } from './splitExpense';

export interface ExpenseForm {
  merchant: string;
  amount: string;
  category: string;
  wallet: string;
  date: string;
  /** When true, record the expense for spending & history with deductedAmount = 0 (no wallet debit). */
  alreadyInBalance?: boolean;
  isReimbursable?: boolean;
  reimbursableAmount?: string | number;
  reimbursableFrom?: string;
  reimbursableDate?: string;
}
export interface ExpenseChange {
  id: string;
  before?: Expense;
  after?: Expense;
  index: number;
  beforeRevision?: string;
  /** Optional linked reimbursement inflow atomically created alongside this expense. */
  createdReceivable?: Receivable;
  /** Optional uncollected reimbursement inflow atomically removed when deleting this expense. */
  removedReceivable?: Receivable;
}
export type ExpenseTransitionResult =
  | { ok: true; data: UnifiedFinanceData; expense?: Expense; createdReceivable?: Receivable; removedReceivableId?: string; refundAmount?: number; change?: ExpenseChange }
  | { ok: false; data: UnifiedFinanceData; error: string };

export function expenseCents(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) && Math.abs(cents - value * 100) <= 1e-6 ? cents : null;
}
export function sameExpense(a: Expense, b: Expense): boolean {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(key =>
    Object.is(a[key as keyof Expense], b[key as keyof Expense]));
}
export function isHistoryOnlyExpense(expense: Expense): boolean {
  const amount = expenseCents(expense.amount);
  if (amount === null) return false;
  if (expense.creditCardId) {
    const charged = expenseCents(expense.creditChargedAmount ?? expense.amount);
    return charged === 0;
  }
  const debit = expenseCents(expense.deductedAmount ?? expense.amount);
  return debit === 0;
}
export function expenseWalletIsLocked(expense: Expense): boolean {
  const amount = expenseCents(expense.amount);
  if (amount === null) return true;
  if (expense.creditCardId) {
    const charged = expenseCents(expense.creditChargedAmount ?? expense.amount);
    return charged === null;
  }
  const debit = expenseCents(expense.deductedAmount ?? expense.amount);
  return debit === null;
}
export function expenseMoneyIsLocked(expense: Expense): boolean {
  const amount = expenseCents(expense.amount);
  if (amount === null) return true;
  if (expense.creditCardId) {
    const charged = expenseCents(expense.creditChargedAmount ?? expense.amount);
    if (charged === null) return true;
    if (charged === 0) return false;
    return amount !== charged;
  }
  const debit = expenseCents(expense.deductedAmount ?? expense.amount);
  if (debit === null) return true;
  // History-only entries ("Already reflected in my balance", deductedAmount = 0)
  // never touch wallet balances, so both amount and wallet can be updated safely.
  if (debit === 0) return false;
  return amount !== debit;
}
export function validExpenseRevisions(data: UnifiedFinanceData): boolean {
  const revisions = data.expenseRevisions;
  return revisions === undefined || (revisions !== null && typeof revisions === 'object' && !Array.isArray(revisions)
    && Object.entries(revisions).every(([id, value]) => id.trim() !== '' && typeof value === 'string' && value.trim() !== ''));
}
export function makeExpenseChange(data: UnifiedFinanceData, before: Expense | undefined, after: Expense | undefined, index: number): ExpenseChange {
  const id = (after ?? before)!.id;
  return { id: generateId('expense_change'), before: before && { ...before }, after: after && { ...after }, index,
    beforeRevision: data.expenseRevisions?.[id] };
}

/** Apply only the net recorded debit difference. Replays retain original wallets, including archived ones. */
export function applyExpenseReplay(prev: UnifiedFinanceData, change: ExpenseChange, direction: 'Undo' | 'Redo'): ExpenseTransitionResult {
  const expected = direction === 'Undo' ? change.after : change.before;
  const replacement = direction === 'Undo' ? change.before : change.after;
  const id = expected?.id ?? replacement?.id;
  const reject = (error: string): ExpenseTransitionResult => ({ ok: false, data: prev, error });
  if (!id || (expected && replacement && expected.id !== replacement.id)) return reject('Invalid expense history.');
  const expectedRevision = direction === 'Undo' ? change.id : change.beforeRevision;
  if (!validExpenseRevisions(prev) || prev.expenseRevisions?.[id] !== expectedRevision) {
    return reject('This expense has newer history. Review its current details before trying again.');
  }
  const expenses = prev.library.expenses ?? [];
  const matches = expenses.filter(expense => expense.id === id);
  if (expected ? matches.length !== 1 || !sameExpense(matches[0], expected) : matches.length !== 0) {
    return reject('This expense changed. Review its current details before trying again.');
  }
  const deltas = new Map<string, number>();
  const cardDeltas = new Map<string, number>();
  for (const [record, sign] of [[expected, 1], [replacement, -1]] as const) {
    if (!record) continue;
    if (record.creditCardId) {
      const amount = expenseCents(record.amount), charged = expenseCents(record.creditChargedAmount ?? record.amount);
      if (amount === null || charged === null) return reject('The recorded expense amount or deduction needs review.');
      if (!charged) continue;
      cardDeltas.set(record.creditCardId, (cardDeltas.get(record.creditCardId) ?? 0) - sign * charged);
      continue;
    }
    const amount = expenseCents(record.amount), debit = expenseCents(record.deductedAmount ?? record.amount);
    if (amount === null || debit === null) return reject('The recorded expense amount or deduction needs review.');
    if (!debit) continue;
    if (!record.wallet) return reject('The original expense wallet is unavailable.');
    deltas.set(record.wallet, (deltas.get(record.wallet) ?? 0) + sign * debit);
  }
  const wallets = { ...prev.wallets };
  for (const [wallet, delta] of deltas) {
    if (!delta) continue;
    const parsed = parseWalletBalance(wallets[wallet]);
    if (!parsed.isValid || !parsed.isPresent) return reject('An original expense wallet is missing or has an invalid balance.');
    const current = Math.round(parsed.balance * 100), next = current + delta;
    if (!Number.isSafeInteger(delta) || !Number.isSafeInteger(next)) return reject('The adjusted wallet balance would be out of range.');
    if (delta < 0 && current < -delta) return reject('Insufficient balance to apply this expense change.');
    wallets[wallet] = next / 100;
  }
  let nextCreditCards = prev.library.creditCards;
  if (cardDeltas.size > 0) {
    const existingCards = prev.library.creditCards ?? [];
    const updatedMap = new Map(existingCards.map(card => [card.id, card]));
    for (const [cardId, delta] of cardDeltas) {
      if (!delta) continue;
      const card = updatedMap.get(cardId);
      if (!card) return reject('An original credit card is missing.');
      const currentOwed = expenseCents(card.balanceOwed);
      if (currentOwed === null) return reject('An original credit card has an invalid balance.');
      const nextOwed = currentOwed + delta;
      if (!Number.isSafeInteger(delta) || !Number.isSafeInteger(nextOwed)) return reject('The adjusted card balance would be out of range.');
      if (nextOwed < 0) return reject('This card’s balance owed is lower than the amount being reversed. Review card payments first.');
      const rawNonReserved = card.nonReservedBalance === undefined ? 0 : (expenseCents(card.nonReservedBalance) ?? 0);
      const nextNonReserved = Math.min(rawNonReserved, nextOwed);
      const nextCard = { ...card, balanceOwed: nextOwed / 100 };
      if (nextNonReserved > 0) nextCard.nonReservedBalance = nextNonReserved / 100;
      else delete nextCard.nonReservedBalance;
      updatedMap.set(cardId, nextCard);
    }
    nextCreditCards = existingCards.map(card => updatedMap.get(card.id) ?? card);
  }
  const nextExpenses = [...expenses];
  if (expected) {
    const index = nextExpenses.findIndex(expense => expense.id === id);
    if (replacement) nextExpenses[index] = { ...replacement };
    else nextExpenses.splice(index, 1);
  } else if (replacement) {
    nextExpenses.splice(Math.max(0, Math.min(change.index, nextExpenses.length)), 0, { ...replacement });
  }
  const expenseRevisions = { ...prev.expenseRevisions };
  const nextRevision = direction === 'Undo' ? change.beforeRevision : change.id;
  if (nextRevision === undefined) delete expenseRevisions[id];
  else expenseRevisions[id] = nextRevision;

  let nextReceivables = prev.library.receivables ?? [];
  if (change.createdReceivable) {
    const rec = change.createdReceivable;
    if (direction === 'Undo') {
      if (!hasReceivableCollectionActivity(prev, rec.id)) {
        nextReceivables = nextReceivables.filter(item => item.id !== rec.id);
      }
    } else if (!nextReceivables.some(item => item.id === rec.id)) {
      nextReceivables = [...nextReceivables, { ...rec }];
    }
  }
  if (change.removedReceivable) {
    const rec = change.removedReceivable;
    if (direction === 'Undo') {
      if (!nextReceivables.some(item => item.id === rec.id)) {
        nextReceivables = [...nextReceivables, { ...rec }];
      }
    } else if (!hasReceivableCollectionActivity(prev, rec.id)) {
      nextReceivables = nextReceivables.filter(item => item.id !== rec.id);
    }
  }

  return { ok: true, data: { ...prev, expenseRevisions, wallets, library: { ...prev.library, expenses: nextExpenses, receivables: nextReceivables, ...(nextCreditCards !== undefined ? { creditCards: nextCreditCards } : {}) },
    updatedAt: Math.max(Date.now(), (Number.isFinite(prev.updatedAt) ? prev.updatedAt! : 0) + 1) }, expense: replacement };
}

export function applyExpenseEdit(prev: UnifiedFinanceData, expected: Expense, form: ExpenseForm,
  expectedRevision: string | null = prev.expenseRevisions?.[expected.id] ?? null): ExpenseTransitionResult {
  const reject = (error: string): ExpenseTransitionResult => ({ ok: false, data: prev, error });
  if (!validExpenseRevisions(prev) || (prev.expenseRevisions?.[expected.id] ?? null) !== expectedRevision) {
    return reject('This expense has newer history. Close the editor and reopen its current details.');
  }
  const matches = (prev.library.expenses ?? []).filter(expense => expense.id === expected.id);
  if (matches.length !== 1 || !sameExpense(matches[0], expected)) return reject('This expense changed. Close the editor and reopen its current details.');
  const current = matches[0];
  const amount = Number(form.amount), cents = expenseCents(amount);
  if (!form.merchant.trim() || cents === null || cents <= 0) return reject('Enter a name and a valid amount with at most two decimal places.');
  if (!isValidDateKey(form.date) && form.date !== current.date) return reject('Choose a valid transaction date.');
  const amountChanged = amount !== current.amount;
  const walletChanged = form.wallet !== current.wallet;
  const moneyChanged = amountChanged || walletChanged;
  const historyOnly = isHistoryOnlyExpense(current);
  if (moneyChanged && expenseWalletIsLocked(current)) {
    return reject('This entry has a separate wallet deduction. Amount and wallet changes need review.');
  }
  if (amountChanged && expenseMoneyIsLocked(current)) {
    return reject('This entry has a separate wallet deduction. Amount changes need review.');
  }
  const targetCard = (prev.library.creditCards ?? []).find(card => card.id === form.wallet);
  // A refund can return to its original archived wallet/card. A new/increased charge or account switch requires an active account.
  if (targetCard) {
    if ((walletChanged || (!historyOnly && amount > current.amount)) && targetCard.archived) {
      return reject(`Selected card "${targetCard.label}" is archived. Please select an active card or wallet.`);
    }
  } else if (walletChanged || (!historyOnly && amount > current.amount)) {
    const route = validateActiveWalletAssignment(form.wallet, prev.settings, prev.wallets);
    if (!route.ok) return reject(route.message);
  }
  const baseAfter: Expense = {
    ...current,
    merchant: form.merchant.trim(),
    amount,
    category: form.category,
    wallet: form.wallet,
    date: form.date,
  };
  const switchedKind = Boolean(current.creditCardId) !== Boolean(targetCard);
  let after: Expense;
  if (targetCard) {
    const nextCreditCharged = historyOnly
      ? 0
      : amountChanged
        ? amount
        : switchedKind
          ? current.deductedAmount ?? current.amount
          : current.creditChargedAmount ?? current.amount;
    after = {
      ...baseAfter,
      deductedAmount: 0,
      creditCardId: targetCard.id,
      creditChargedAmount: nextCreditCharged,
    };
  } else {
    const nextDeductedAmount = historyOnly
      ? 0
      : amountChanged
        ? amount
        : switchedKind
          ? current.creditChargedAmount ?? current.amount
          : current.deductedAmount ?? current.amount;
    const cleaned: Expense = { ...baseAfter, ...(moneyChanged ? { deductedAmount: nextDeductedAmount } : {}) };
    delete cleaned.creditCardId;
    delete cleaned.creditChargedAmount;
    after = cleaned;
  }
  if (sameExpense(current, after)) return { ok: true, data: prev, expense: current };
  const change = makeExpenseChange(prev, current, after, prev.library.expenses!.findIndex(expense => expense.id === current.id));
  const result = applyExpenseReplay(prev, change, 'Redo');
  return result.ok ? { ...result, change } : result;
}
