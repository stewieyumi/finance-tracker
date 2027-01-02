import { isEmergencyFundGoal } from "./financialCheckup";
import { isSavingsWalletIds, isWalletSavingsMap } from "./walletSavings";
import { isMonthlyBudgetMap } from "./budgeting";
import { isValidCreditCardAccount } from "./creditCards";
import { isInflowMonth } from "./noDateInflows";
import { isValidDateKey } from "./dateHelpers";
import { expenseCents } from "./expenseChanges";
import { UnifiedFinanceData } from "../types/finance";

/**
 * Validates the core structural schema of UnifiedFinanceData.
 *
 * This performs structural validation only:
 * - Does NOT require updatedAt to exist or be valid (preserving legacy data compatibility).
 * - Checks top-level objects and essential library arrays.
 */
export function isValidFinanceData(data: unknown): data is UnifiedFinanceData {
  if (!data || typeof data !== "object") {
    return false;
  }

  const candidate = data as Record<string, unknown>;

  if (!candidate.wallets || typeof candidate.wallets !== "object") {
    return false;
  }

  if (!candidate.library || typeof candidate.library !== "object") {
    return false;
  }

  const library = candidate.library as Record<string, unknown>;

  if (!Array.isArray(library.bills)) {
    return false;
  }

  if (!Array.isArray(library.receivables)) {
    return false;
  }

  if (!Array.isArray(library.shoots)) {
    return false;
  }

  if (!candidate.logs || typeof candidate.logs !== "object") {
    return false;
  }

  if (!candidate.settings || typeof candidate.settings !== "object") {
    return false;
  }

  return true;
}

/** Check backup input independently of the legacy sync reader. */
export function isValidFinanceBackup(data: unknown): data is UnifiedFinanceData {
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === "object" && !Array.isArray(value);
  const isIdentifiedRecord = (value: unknown) =>
    isRecord(value) && typeof value.id === "string" && value.id.trim() !== "";
  const isMoney = (value: unknown) => typeof value === "number" && Number.isFinite(value);
  const isGoalMonths = (value: unknown) =>
    typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= 120;
  const isGoalSubItem = (value: unknown) =>
    isRecord(value) &&
    isIdentifiedRecord(value) &&
    typeof value.name === "string" &&
    value.name.trim() !== "" &&
    (value.amount === undefined || expenseCents(value.amount) !== null) &&
    (value.completed === undefined || typeof value.completed === "boolean");
  const isGoalSource = (value: unknown) =>
    value === "balance" || value === "savings" || value === "sinking_fund" || value === "manual";
  const isBillIdList = (value: unknown) =>
    Array.isArray(value) &&
    value.every(id => typeof id === "string" && id.trim() !== "") &&
    new Set(value).size === value.length;
  const isSavingsGoal = (value: unknown) =>
    isRecord(value) &&
    isIdentifiedRecord(value) &&
    typeof value.name === "string" &&
    value.name.trim() !== "" &&
    expenseCents(value.targetAmount) !== null &&
    (value.source === "sinking_fund" || value.source === "manual"
      ? typeof value.walletId === "string"
      : typeof value.walletId === "string" && value.walletId.trim() !== "") &&
    (value.source === undefined || isGoalSource(value.source)) &&
    (value.linkedBillIds === undefined || isBillIdList(value.linkedBillIds)) &&
    (value.startingAmount === undefined || expenseCents(value.startingAmount) !== null) &&
    (value.months === undefined || isGoalMonths(value.months)) &&
    (value.subItems === undefined || (Array.isArray(value.subItems) && value.subItems.every(isGoalSubItem)));

  if (!isRecord(data) || !isValidFinanceData(data) ||
    !isRecord(data.wallets) || !isRecord(data.library) ||
    !isRecord(data.logs) || !isRecord(data.settings)) return false;

  return (data.schemaVersion === undefined || (typeof data.schemaVersion === 'number' && Number.isInteger(data.schemaVersion) && data.schemaVersion >= 1)) &&
    (data.expenseRevisions === undefined || (isRecord(data.expenseRevisions)
      && Object.entries(data.expenseRevisions).every(([id, revision]) => id.trim() !== '' && typeof revision === 'string' && revision.trim() !== ''))) &&
    (data.settings.milestoneSource === undefined || isGoalSource(data.settings.milestoneSource)) &&
    (data.settings.milestoneBillIds === undefined || isBillIdList(data.settings.milestoneBillIds)) &&
    (data.settings.milestoneStartingAmount === undefined || expenseCents(data.settings.milestoneStartingAmount) !== null) &&
    (data.settings.goalMonths === undefined || isGoalMonths(data.settings.goalMonths)) &&
    (data.settings.goalSubItems === undefined || (Array.isArray(data.settings.goalSubItems) && data.settings.goalSubItems.every(isGoalSubItem))) &&
    (data.settings.additionalGoals === undefined || (Array.isArray(data.settings.additionalGoals) && data.settings.additionalGoals.every(isSavingsGoal))) &&
    (data.settings.pinnedGoalId === undefined || typeof data.settings.pinnedGoalId === "string") &&
    (data.settings.currency === undefined || (typeof data.settings.currency === "string" && data.settings.currency.trim().length > 0 && data.settings.currency.trim().length <= 8)) &&
    (data.settings.locale === undefined || (typeof data.settings.locale === "string" && data.settings.locale.trim().length <= 20)) &&
    (data.settings.savingsWalletIds === undefined || isSavingsWalletIds(data.settings.savingsWalletIds)) &&
    (data.settings.emergencyFundGoal == null || isEmergencyFundGoal(data.settings.emergencyFundGoal)) &&
    (data.settings.walletSavings === undefined || isWalletSavingsMap(data.settings.walletSavings)) &&
    (data.settings.monthlyBudgets === undefined || isMonthlyBudgetMap(data.settings.monthlyBudgets)) &&
    (data.settings.checkInDays === undefined || (Array.isArray(data.settings.checkInDays) && data.settings.checkInDays.every(day => isValidDateKey(day)))) &&
    (data.budgetDistributionIds === undefined || (Array.isArray(data.budgetDistributionIds) && data.budgetDistributionIds.every(id => typeof id === 'string' && id.trim() !== '') && new Set(data.budgetDistributionIds).size === data.budgetDistributionIds.length)) &&
    Object.values(data.wallets).every(isMoney) &&
    Object.values(data.logs).every(isRecord) &&
    data.library.bills.every(bill => isIdentifiedRecord(bill) && isMoney(bill.amount) &&
      (bill.linkedCreditCardId === undefined || typeof bill.linkedCreditCardId === "string")) &&
    data.library.receivables.every(receivable => isIdentifiedRecord(receivable) && isMoney(receivable.amount) &&
      (receivable.endMonth === undefined || receivable.endMonth === "" || isInflowMonth(receivable.endMonth)) &&
      (receivable.linkedShootId === undefined || typeof receivable.linkedShootId === "string") &&
      (receivable.linkedExpenseId === undefined || typeof receivable.linkedExpenseId === "string")) &&
    data.library.shoots.every(isIdentifiedRecord) &&
    (data.library.creditCards === undefined || (Array.isArray(data.library.creditCards) &&
      data.library.creditCards.every(isValidCreditCardAccount))) &&
    (data.library.expenses === undefined || (Array.isArray(data.library.expenses) &&
      data.library.expenses.every(expense => isIdentifiedRecord(expense) && isMoney(expense.amount) &&
        (expense.creditCardId === undefined || typeof expense.creditCardId === "string") &&
        (expense.creditChargedAmount === undefined || expenseCents(expense.creditChargedAmount) !== null) &&
        (expense.reimbursableAmount === undefined || expenseCents(expense.reimbursableAmount) !== null) &&
        (expense.reimbursableFrom === undefined || typeof expense.reimbursableFrom === "string") &&
        (expense.linkedReceivableId === undefined || typeof expense.linkedReceivableId === "string")))) &&
    (data.library.manualTransactions === undefined || (Array.isArray(data.library.manualTransactions) &&
      data.library.manualTransactions.every(entry => isIdentifiedRecord(entry) && isMoney(entry.amount) &&
        (entry.destinationCreditCardId === undefined || typeof entry.destinationCreditCardId === "string") &&
        (entry.cardNonReservedDelta === undefined || expenseCents(entry.cardNonReservedDelta) !== null) &&
        (entry.transferFee === undefined || (entry.type === 'transfer' && isMoney(entry.transferFee) && entry.transferFee >= 0 &&
          Number.isSafeInteger(Math.round(entry.transferFee * 100)) && Math.abs(entry.transferFee * 100 - Math.round(entry.transferFee * 100)) <= 1e-6)))));
}
