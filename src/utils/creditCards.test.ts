import { describe, expect, it } from "vitest";
import type { UnifiedFinanceData } from "../types/finance";
import {
  applyCreditCardArchiveToggle,
  applyCreditCardPayment,
  applyCreditCardSave,
  computeCreditCardTotals,
} from "./creditCards";
import { applyExpenseDelete, applyExpenseSave } from "../hooks/useExpenseActions";
import { applyExpenseEdit, applyExpenseReplay, isHistoryOnlyExpense } from "./expenseChanges";
import { readBudgetSpending } from "./budgeting";
import { reconcileWalletBalances } from "./financeHelpers";
import { buildTransactionHistory } from "./transactionHistory";
import { isValidFinanceBackup } from "./validationHelpers";
import { applyLedgerDelete, applyLedgerSave } from "../components/HistoricalLedgerModal";
import { calculateSafeToSpend } from "./financialAnalytics";
import { walletSavingsTotals } from "./walletSavings";
import { deriveNotifications } from "../hooks/useNotifications";
import { applyBillEdit } from "../hooks/useBillSaveActions";

function makeBaseData(): UnifiedFinanceData {
  return {
    schemaVersion: 2,
    updatedAt: 1000,
    wallets: {
      bpi_cash: 50000,
      gcash: 10000,
    },
    settings: {
      defaultWallet: "bpi_cash",
      customWallets: [
        { id: "bpi_cash", label: "BPI Savings", color: "text-rose-400" },
        { id: "gcash", label: "GCash", color: "text-blue-400" },
      ],
      archivedWallets: [],
    },
    library: {
      bills: [],
      receivables: [],
      shoots: [],
      expenses: [],
      manualTransactions: [],
    },
    logs: {},
  };
}

describe("creditCards accounting & financial safety", () => {
  it("leaves cash-only profiles 100% unchanged when no credit cards exist", () => {
    const data = makeBaseData();
    const totals = computeCreditCardTotals(data, "January 2027");
    expect(totals.hasActiveCards).toBe(false);
    expect(totals.totalCardReserve).toBe(0);
    expect(totals.totalBalanceOwed).toBe(0);
    expect(reconcileWalletBalances(data).totalLiquid).toBe(60000);
    expect(isValidFinanceBackup(data)).toBe(true);
  });

  it("validates card creation, rejects duplicates/cash collisions, and keeps cash liquid separate", () => {
    const base = makeBaseData();

    const collision = applyCreditCardSave(base, {
      label: "BPI Savings",
      kind: "credit_card",
      creditLimit: 100000,
    });
    expect(collision.ok).toBe(false);

    const created = applyCreditCardSave(base, {
      label: "BPI Rewards",
      kind: "credit_card",
      creditLimit: 100000,
      statementDay: 25,
      dueDay: 15,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    // Duplicate card name rejected
    const dup = applyCreditCardSave(created.data, {
      label: "bpi rewards",
      kind: "credit_card",
      creditLimit: 50000,
    });
    expect(dup.ok).toBe(false);

    // Cash total liquid is strictly unaffected by credit cards
    expect(reconcileWalletBalances(created.data).totalLiquid).toBe(60000);
    expect(isValidFinanceBackup(created.data)).toBe(true);
  });

  it("enforces zero double-counting and consistent Safe to Spend across swipe -> pay card flow", () => {
    const created = applyCreditCardSave(makeBaseData(), {
      label: "BPI Rewards",
      kind: "credit_card",
      creditLimit: 100000,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const cardId = created.card.id;

    // 1. Swipe ₱2,000 dinner on credit card
    const swiped = applyExpenseSave(
      created.data,
      {
        merchant: "Jollibee",
        amount: "2000",
        category: "Food & Dining",
        wallet: cardId,
        date: "2027-01-05",
      },
      "2027-01-05T12:00:00.000Z"
    );
    expect(swiped.ok).toBe(true);
    if (!swiped.ok || !swiped.expense) return;

    expect(swiped.expense.creditCardId).toBe(cardId);
    expect(swiped.expense.deductedAmount).toBe(0);
    expect(swiped.expense.creditChargedAmount).toBe(2000);
    expect(isHistoryOnlyExpense(swiped.expense)).toBe(false);

    // Cash untouched; card owed = 2,000; Safe to Spend reserves 2,000
    expect(swiped.data.wallets.bpi_cash).toBe(50000);
    const afterSwipeTotals = computeCreditCardTotals(swiped.data, "January 2027");
    expect(afterSwipeTotals.totalBalanceOwed).toBe(2000);
    expect(afterSwipeTotals.totalCardReserve).toBe(2000);
    expect(afterSwipeTotals.cards[0].availableCredit).toBe(98000);

    const safeAfterSwipe = calculateSafeToSpend(
      walletSavingsTotals(swiped.data).available,
      afterSwipeTotals.totalCardReserve
    );
    expect(safeAfterSwipe).toBe(58000); // 60,000 cash - 2,000 reserved

    // Spending counted ONCE
    expect(readBudgetSpending(swiped.data, "January 2027").spent).toBe(2000);

    // 2. Pay Card ₱2,000 from BPI Savings (+ ₱15 InstaPay fee)
    const paid = applyCreditCardPayment(swiped.data, {
      cardId,
      sourceWalletId: "bpi_cash",
      amount: 2000,
      transferFee: 15,
      date: "2027-01-15",
      note: "Jan statement",
    });
    expect(paid.ok).toBe(true);
    if (!paid.ok) return;

    expect(paid.data.wallets.bpi_cash).toBe(47985); // 50,000 - 2,000 - 15
    const afterPayTotals = computeCreditCardTotals(paid.data, "January 2027");
    expect(afterPayTotals.totalBalanceOwed).toBe(0);
    expect(afterPayTotals.totalCardReserve).toBe(0);
    expect(afterPayTotals.cards[0].availableCredit).toBe(100000);

    // Safe to Spend only moved by the ₱15 fee — NEVER double-dipped the ₱2,000!
    const safeAfterPay = calculateSafeToSpend(
      walletSavingsTotals(paid.data).available,
      afterPayTotals.totalCardReserve
    );
    expect(safeAfterPay).toBe(57985);

    // Budget spending: ₱2,000 food + ₱15 transfer fee (ZERO double-counting!)
    const budget = readBudgetSpending(paid.data, "January 2027");
    expect(budget.spent).toBe(2015);
    expect(budget.byCategory["Food & Dining"]).toBe(2000);
    expect(budget.byCategory["Transfer fees"]).toBe(15);

    // History marks card payment entries as transfers
    const history = buildTransactionHistory(paid.data);
    const paymentRows = history.filter(item => item.category === "Card Payment");
    expect(paymentRows).toHaveLength(2);
    expect(paymentRows.every(row => row.isTransfer)).toBe(true);
    expect(isValidFinanceBackup(paid.data)).toBe(true);
  });

  it("handles carried-over debt (pay_over_time), mixed payment, and exact Historical Ledger delete reversal", () => {
    const created = applyCreditCardSave(makeBaseData(), {
      label: "BDO Visa",
      kind: "credit_card",
      creditLimit: 100000,
      startingBalance: 30000,
      startingBalanceMode: "pay_over_time",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const cardId = created.card.id;

    // Starting balance in pay_over_time does NOT reserve from Safe to Spend
    const initialTotals = computeCreditCardTotals(created.data, "January 2027");
    expect(initialTotals.totalBalanceOwed).toBe(30000);
    expect(initialTotals.totalCardReserve).toBe(0);
    expect(initialTotals.cards[0].nonReservedBalance).toBe(30000);

    // New ₱2,000 swipe reserves ₱2,000 while keeping ₱30,000 non-reserved
    const swiped = applyExpenseSave(
      created.data,
      {
        merchant: "SM Supermarket",
        amount: "2000",
        category: "Food & Dining",
        wallet: cardId,
        date: "2027-01-06",
      },
      "2027-01-06T10:00:00.000Z"
    );
    expect(swiped.ok).toBe(true);
    if (!swiped.ok) return;
    const afterSwipe = computeCreditCardTotals(swiped.data, "January 2027");
    expect(afterSwipe.totalBalanceOwed).toBe(32000);
    expect(afterSwipe.totalCardReserve).toBe(2000);

    // Pay ₱5,000: settles ₱2,000 reserved + ₱3,000 old carried debt
    const paid = applyCreditCardPayment(swiped.data, {
      cardId,
      sourceWalletId: "bpi_cash",
      amount: 5000,
      date: "2027-01-15",
    });
    expect(paid.ok).toBe(true);
    if (!paid.ok) return;

    expect(paid.transaction.cardNonReservedDelta).toBe(3000);
    expect(paid.data.wallets.bpi_cash).toBe(45000);
    const afterPay = computeCreditCardTotals(paid.data, "January 2027");
    expect(afterPay.totalBalanceOwed).toBe(27000);
    expect(afterPay.totalCardReserve).toBe(0);
    expect(afterPay.cards[0].nonReservedBalance).toBe(27000);

    // Direct ledger edit of card payment is safely rejected
    const badEdit = applyLedgerSave(paid.data, {
      id: paid.transaction.id,
      editingId: paid.transaction.id,
      expectedOldTx: paid.transaction,
      title: "Edited",
      amount: "4000",
      type: "transfer",
      date: "2027-01-15",
      wallet: "bpi_cash",
      destinationWallet: "gcash",
      updateWallets: true,
    });
    expect(badEdit.ok).toBe(false);

    // Deleting card payment in Historical Ledger reverses BOTH cash & card (including nonReservedBalance!)
    const reversed = applyLedgerDelete(paid.data, {
      id: paid.transaction.id,
      expectedTx: paid.transaction,
    });
    expect(reversed.ok).toBe(true);
    if (!reversed.ok) return;
    expect(reversed.data.wallets.bpi_cash).toBe(50000);
    const afterReverse = computeCreditCardTotals(reversed.data, "January 2027");
    expect(afterReverse.totalBalanceOwed).toBe(32000);
    expect(afterReverse.totalCardReserve).toBe(2000);
    expect(afterReverse.cards[0].nonReservedBalance).toBe(30000);
  });

  it("holds full remaining PH installment principal (₱78,000 / 12m) on card limit and frees +₱6,500 as months are paid", () => {
    const created = applyCreditCardSave(makeBaseData(), {
      label: "BPI Rewards",
      kind: "credit_card",
      creditLimit: 100000,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const cardId = created.card.id;

    const withInstallment: UnifiedFinanceData = {
      ...created.data,
      library: {
        ...created.data.library,
        bills: [
          {
            id: "b_phone",
            name: "iPhone 12m Installment",
            amount: 6500,
            dueDay: "15",
            type: "Loan / Installment",
            wallet: "bpi_cash",
            linkedCreditCardId: cardId,
            startMonth: "January 2027",
            endMonth: "December 2027",
          },
        ],
      },
    };

    const beforePay = computeCreditCardTotals(withInstallment, "January 2027");
    expect(beforePay.cards[0].installmentHold).toBe(78000);
    expect(beforePay.cards[0].linkedInstallmentCount).toBe(1);
    expect(beforePay.cards[0].availableCredit).toBe(22000);
    expect(beforePay.cards[0].utilizationPercent).toBe(78);
    expect(beforePay.cards[0].utilizationTone).toBe("rose");
    // Installment principal is NOT in totalCardReserve (monthly ₱6,500 is in commitments!)
    expect(beforePay.totalCardReserve).toBe(0);

    // Mark Month 1 paid -> remaining principal drops ₱78,000 -> ₱71,500; available limit +₱6,500!
    const month1Paid: UnifiedFinanceData = {
      ...withInstallment,
      logs: {
        "January 2027": {
          billsPaid: ["b_phone"],
          billSettlements: {
            b_phone: [
              {
                id: "s1",
                paidAt: "2027-01-01T10:00:00.000Z",
                amount: 6500,
                wallet: "bpi_cash",
                walletDebit: 6500,
                historyComplete: true,
                statusHistory: [{ paid: true, at: "2027-01-01T10:00:00.000Z" }],
              },
            ],
          },
        },
      },
    };

    const afterMonth1 = computeCreditCardTotals(month1Paid, "January 2027");
    expect(afterMonth1.cards[0].installmentHold).toBe(71500);
    expect(afterMonth1.cards[0].availableCredit).toBe(28500);
  });

  it("supports atomic expense edit, Cash <-> Card switch, delete, Undo/Redo, and split reimbursement routing", () => {
    const created = applyCreditCardSave(makeBaseData(), {
      label: "SPayLater",
      kind: "pay_later",
      creditLimit: 20000,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const cardId = created.card.id;

    // Save reimbursable expense on card -> reimbursement inflow routes to active CASH wallet
    const saved = applyExpenseSave(
      created.data,
      {
        merchant: "Team Dinner",
        amount: "1200",
        category: "Food & Dining",
        wallet: cardId,
        date: "2027-01-08",
        isReimbursable: true,
        reimbursableAmount: "600",
        reimbursableFrom: "Friends",
      },
      "2027-01-08T18:00:00.000Z"
    );
    expect(saved.ok).toBe(true);
    if (!saved.ok || !saved.expense || !saved.createdReceivable) return;
    expect(saved.createdReceivable.wallet).toBe("bpi_cash");
    expect(computeCreditCardTotals(saved.data, "January 2027").totalBalanceOwed).toBe(1200);

    // Edit: switch from SPayLater -> GCash cash wallet and change amount 1200 -> 1500
    const edited = applyExpenseEdit(saved.data, saved.expense, {
      merchant: "Team Dinner",
      amount: "1500",
      category: "Food & Dining",
      wallet: "gcash",
      date: "2027-01-08",
    });
    expect(edited.ok).toBe(true);
    if (!edited.ok || !edited.change) return;
    expect(computeCreditCardTotals(edited.data, "January 2027").totalBalanceOwed).toBe(0);
    expect(edited.data.wallets.gcash).toBe(8500);
    expect(edited.expense?.creditCardId).toBeUndefined();
    expect(edited.expense?.deductedAmount).toBe(1500);

    // Undo switch -> GCash restored to 10,000, SPayLater back to 1,200
    const undone = applyExpenseReplay(edited.data, edited.change, "Undo");
    expect(undone.ok).toBe(true);
    if (!undone.ok || !undone.expense) return;
    expect(undone.data.wallets.gcash).toBe(10000);
    expect(computeCreditCardTotals(undone.data, "January 2027").totalBalanceOwed).toBe(1200);

    // Delete card expense -> SPayLater back to 0 and uncollected reimbursement removed
    const deleted = applyExpenseDelete(undone.data, undone.expense);
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    expect(computeCreditCardTotals(deleted.data, "January 2027").totalBalanceOwed).toBe(0);
    expect(deleted.removedReceivableId).toBe(saved.createdReceivable.id);

    // Archiving card blocks new swipes until restored
    const archived = applyCreditCardArchiveToggle(deleted.data, cardId, true);
    expect(archived.ok).toBe(true);
    if (!archived.ok) return;
    const blocked = applyExpenseSave(
      archived.data,
      {
        merchant: "Blocked",
        amount: "100",
        category: "Other",
        wallet: cardId,
        date: "2027-01-09",
      },
      "2027-01-09T10:00:00.000Z"
    );
    expect(blocked.ok).toBe(false);
  });

  it("rejects corrupted credit card data in backup validation", () => {
    const bad = makeBaseData();
    bad.library.creditCards = [
      {
        id: "cc_bad",
        label: "Corrupted",
        kind: "credit_card",
        creditLimit: 0,
        balanceOwed: 500,
      },
    ];
    expect(isValidFinanceBackup(bad)).toBe(false);

    const badNonReserved = makeBaseData();
    badNonReserved.library.creditCards = [
      {
        id: "cc_bad2",
        label: "Corrupted 2",
        kind: "credit_card",
        creditLimit: 10000,
        balanceOwed: 500,
        nonReservedBalance: 900,
      },
    ];
    expect(isValidFinanceBackup(badNonReserved)).toBe(false);
  });

  it("splits Due Now vs Next Cycle using statementDay, combines linked installments, and derives due-date notifications", () => {
    const created = applyCreditCardSave(makeBaseData(), {
      label: "BPI Rewards",
      kind: "credit_card",
      creditLimit: 100000,
      statementDay: 25,
      dueDay: 4,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const cardId = created.card.id;

    // Swipe ₱4,000 BEFORE Dec 25 cutoff and ₱2,000 AFTER Dec 25 cutoff
    const s1 = applyExpenseSave(
      created.data,
      {
        merchant: "Groceries",
        amount: "4000",
        category: "Food & Dining",
        wallet: cardId,
        date: "2026-12-20",
      },
      "2026-12-20T12:00:00.000Z"
    );
    expect(s1.ok).toBe(true);
    if (!s1.ok) return;

    const s2 = applyExpenseSave(
      s1.data,
      {
        merchant: "Coffee",
        amount: "2000",
        category: "Food & Dining",
        wallet: cardId,
        date: "2026-12-28",
      },
      "2026-12-28T12:00:00.000Z"
    );
    expect(s2.ok).toBe(true);
    if (!s2.ok) return;

    const withInstallment: UnifiedFinanceData = {
      ...s2.data,
      library: {
        ...s2.data.library,
        bills: [
          {
            id: "b_phone",
            name: "iPhone",
            amount: 6500,
            dueDay: "4",
            type: "Loan / Installment",
            wallet: "bpi_cash",
            linkedCreditCardId: cardId,
            startMonth: "January 2027",
            endMonth: "December 2027",
          },
        ],
      },
    };

    const refDate = new Date(2027, 0, 2, 12, 0, 0); // Jan 2, 2027 (2 days before Due Day 4)
    const totals = computeCreditCardTotals(withInstallment, "January 2027", undefined, refDate);
    const summary = totals.cards[0];
    expect(summary.statementCycle).toEqual({
      lastCutoffDate: "2026-12-25",
      dueThisCycle: 4000,
      nextCycle: 2000,
    });
    expect(summary.currentBillDue).toBe(4000);
    expect(summary.linkedMonthInstallmentDue).toBe(6500);
    expect(summary.combinedMonthStatement).toBe(10500);
    expect(summary.dueSchedule).toEqual({
      dueDate: "2027-01-04",
      dueMonthKey: "January 2027",
      daysUntilDue: 2,
    });

    // Notification derived for upcoming card due in 2 days (routes to Wallets)
    const notifs = deriveNotifications(withInstallment, refDate);
    const cardNotif = notifs.find(n => n.targetId === cardId);
    expect(cardNotif).toBeDefined();
    expect(cardNotif?.title).toBe("Card Due: BPI Rewards");
    expect(cardNotif?.actionRoute).toBe("wallets");
    expect(cardNotif?.amount).toBe(4000);

    // Paying ₱4,000 clears current statement while keeping ₱2,000 in Next Cycle & removes due alert
    const paidStatement = applyCreditCardPayment(withInstallment, {
      cardId,
      sourceWalletId: "bpi_cash",
      amount: 4000,
      date: "2027-01-02",
    });
    expect(paidStatement.ok).toBe(true);
    if (!paidStatement.ok) return;

    const afterPay = computeCreditCardTotals(paidStatement.data, "January 2027", undefined, refDate).cards[0];
    expect(afterPay.statementCycle?.dueThisCycle).toBe(0);
    expect(afterPay.statementCycle?.nextCycle).toBe(2000);
    expect(afterPay.currentBillDue).toBe(0);

    const notifsAfterPay = deriveNotifications(paidStatement.data, refDate);
    expect(notifsAfterPay.find(n => n.targetId === cardId)).toBeUndefined();
  });

  it("connects existing Loan / Installment bills directly from a Pay-Later save and via 1-tap monthOnly bill edit", () => {
    const base = makeBaseData();
    base.library.bills = [
      {
        id: "b_spay",
        name: "Shopee Order",
        amount: 1500,
        dueDay: "5",
        type: "Loan / Installment",
        wallet: "bpi_cash",
        startMonth: "January 2027",
        endMonth: "April 2027",
      },
      {
        id: "b_tiktok",
        name: "TikTok Gadget",
        amount: 1000,
        dueDay: "10",
        type: "Loan / Installment",
        wallet: "bpi_cash",
        startMonth: "January 2027",
        endMonth: "March 2027",
      },
    ];

    // Add SPayLater and connect existing "b_spay" installment right in the card save
    const saved = applyCreditCardSave(base, {
      label: "SPayLater",
      kind: "pay_later",
      creditLimit: 20000,
      dueDay: 4,
      startingBalance: 500,
      startingBalanceMode: "pay_in_full",
      linkedBillIds: ["b_spay"],
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;

    expect(saved.data.library.bills.find(b => b.id === "b_spay")?.linkedCreditCardId).toBe(saved.card.id);
    expect(saved.data.library.bills.find(b => b.id === "b_tiktok")?.linkedCreditCardId).toBeUndefined();
    const totals = computeCreditCardTotals(saved.data, "January 2027", undefined, new Date(2027, 0, 2, 12));
    expect(totals.cards[0].installmentHold).toBe(6000); // 1,500 * 4m

    // Pay-Later due notification uses "Pay-Later Due:" prefix
    const notifs = deriveNotifications(saved.data, new Date(2027, 0, 2, 12));
    expect(notifs.find(n => n.targetId === saved.card.id)?.title).toBe("Pay-Later Due: SPayLater");

    // 1-tap linking in BillEditModal works even under default "monthOnly" scope
    const edited = applyBillEdit(
      saved.data,
      "b_tiktok",
      { amount: 1000, linkedCreditCardId: saved.card.id },
      "January 2027",
      "monthOnly"
    );
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.data.library.bills.find(b => b.id === "b_tiktok")?.linkedCreditCardId).toBe(saved.card.id);
    const updatedTotals = computeCreditCardTotals(edited.data, "January 2027", undefined, new Date(2027, 0, 2, 12));
    expect(updatedTotals.cards[0].installmentHold).toBe(9000); // 6,000 + 3,000
  });
});
