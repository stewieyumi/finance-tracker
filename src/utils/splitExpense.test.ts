import { describe, expect, it } from "vitest";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { UnifiedFinanceData } from "../types/finance";
import { applyExpenseDelete, applyExpenseSave } from "../hooks/useExpenseActions";
import { applyExpenseReplay } from "./expenseChanges";
import {
  computeSplitOwedAmount,
  getExpenseReimbursementStatus,
  hasReceivableCollectionActivity,
} from "./splitExpense";
import { isValidFinanceBackup } from "./validationHelpers";

function seedData(mainBalance = 5000): UnifiedFinanceData {
  const data = structuredClone(INITIAL_UNIFIED_DATA);
  data.wallets = { main: mainBalance };
  data.settings = {
    ...data.settings,
    customWallets: [{ id: "main", label: "GCash" }],
    defaultWallet: "main",
  };
  return data;
}

describe("Split / Reimbursable Expenses financial flows", () => {
  it("computes exact cent split ratios without floating-point drift", () => {
    expect(computeSplitOwedAmount(1500, "half")).toBe(750);
    expect(computeSplitOwedAmount(1500, "third")).toBe(1000);
    expect(computeSplitOwedAmount(100, "third")).toBe(66.67);
    expect(computeSplitOwedAmount(1000, "quarter")).toBe(750);
    expect(computeSplitOwedAmount(2400, "full")).toBe(2400);
    expect(computeSplitOwedAmount(0, "half")).toBeNull();
  });

  it("atomically deducts full wallet amount and creates linked No Specific Date reimbursement inflow", () => {
    const data = seedData(5000);
    const saved = applyExpenseSave(
      data,
      {
        merchant: "Group Dinner",
        amount: "1500",
        category: "Food & Dining",
        wallet: "main",
        date: "2026-12-20",
        isReimbursable: true,
        reimbursableAmount: "1000",
        reimbursableFrom: "Friends",
      },
      "2026-12-20T19:00:00.000Z"
    );

    expect(saved.ok).toBe(true);
    if (!saved.ok) return;

    // Wallet reflects full cash paid today
    expect(saved.data.wallets.main).toBe(3500);
    expect(saved.expense).toMatchObject({
      merchant: "Group Dinner",
      amount: 1500,
      deductedAmount: 1500,
      reimbursableAmount: 1000,
      reimbursableFrom: "Friends",
      linkedReceivableId: saved.createdReceivable?.id,
    });
    expect(saved.createdReceivable).toMatchObject({
      name: "Group Dinner (Friends)",
      amount: 1000,
      grossAmount: 1000,
      category: "Reimbursement",
      frequency: "No Specific Date",
      wallet: "main",
      linkedExpenseId: saved.expense?.id,
    });
    expect(saved.data.library.receivables).toHaveLength(1);
    expect(isValidFinanceBackup(saved.data)).toBe(true);

    const status = getExpenseReimbursementStatus(saved.data, saved.expense!);
    expect(status).toEqual({
      expected: 1000,
      yourShare: 500,
      collected: 0,
      remaining: 1000,
      isFullyReimbursed: false,
      receivableExists: true,
    });
  });

  it("supports an optional expected payback date (By Date inflow) and rejects invalid splits atomically", () => {
    const data = seedData(2000);

    // Owed > total -> rejected cleanly without mutating wallet or receivables
    const overTotal = applyExpenseSave(
      data,
      {
        merchant: "Client Props",
        amount: "1000",
        category: "Shopping",
        wallet: "main",
        date: "2026-12-20",
        isReimbursable: true,
        reimbursableAmount: "1200",
      },
      "2026-12-20T12:00:00.000Z"
    );
    expect(overTotal.ok).toBe(false);
    expect(overTotal.data.wallets.main).toBe(2000);
    expect(overTotal.data.library.receivables).toHaveLength(0);

    // Insufficient wallet balance -> neither expense nor inflow created
    const insufficient = applyExpenseSave(
      data,
      {
        merchant: "Big Purchase",
        amount: "3000",
        category: "Shopping",
        wallet: "main",
        date: "2026-12-20",
        isReimbursable: true,
        reimbursableAmount: "1500",
      },
      "2026-12-20T12:00:00.000Z"
    );
    expect(insufficient.ok).toBe(false);
    expect(insufficient.data.library.receivables).toHaveLength(0);

    // Valid By Date 100% client reimbursement
    const dated = applyExpenseSave(
      data,
      {
        merchant: "Client Props",
        amount: "1200",
        category: "Shopping",
        wallet: "main",
        date: "2026-12-20",
        isReimbursable: true,
        reimbursableAmount: "1200",
        reimbursableDate: "2026-12-28",
      },
      "2026-12-20T12:00:00.000Z"
    );
    expect(dated.ok).toBe(true);
    if (!dated.ok) return;
    expect(dated.createdReceivable).toMatchObject({
      name: "Reimbursement: Client Props",
      frequency: "By Date",
      date: "2026-12-28",
      amount: 1200,
    });
  });

  it("undoes and redoes uncollected split expenses cleanly while preserving already-collected inflows", () => {
    const data = seedData(5000);
    const saved = applyExpenseSave(
      data,
      {
        merchant: "Team Lunch",
        amount: "1000",
        category: "Food & Dining",
        wallet: "main",
        date: "2026-12-21",
        isReimbursable: true,
        reimbursableAmount: "600",
      },
      "2026-12-21T13:00:00.000Z"
    );
    expect(saved.ok).toBe(true);
    if (!saved.ok || !saved.change || !saved.createdReceivable) return;

    // Undo uncollected creation -> refunds 1000 AND removes uncollected inflow
    const undone = applyExpenseReplay(saved.data, saved.change, "Undo");
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    expect(undone.data.wallets.main).toBe(5000);
    expect(undone.data.library.expenses).toHaveLength(0);
    expect(undone.data.library.receivables).toHaveLength(0);

    // Redo -> restores expense, wallet deduction, and linked inflow
    const redone = applyExpenseReplay(undone.data, saved.change, "Redo");
    expect(redone.ok).toBe(true);
    if (!redone.ok) return;
    expect(redone.data.wallets.main).toBe(4000);
    expect(redone.data.library.expenses).toHaveLength(1);
    expect(redone.data.library.receivables).toHaveLength(1);

    // Now delete while uncollected -> removes uncollected inflow too
    const deleted = applyExpenseDelete(redone.data, redone.data.library.expenses![0]);
    expect(deleted.ok).toBe(true);
    if (!deleted.ok || !deleted.change) return;
    expect(deleted.data.wallets.main).toBe(5000);
    expect(deleted.data.library.receivables).toHaveLength(0);

    // Undo delete -> restores both expense and uncollected inflow
    const restored = applyExpenseReplay(deleted.data, deleted.change, "Undo");
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.data.wallets.main).toBe(4000);
    expect(restored.data.library.receivables).toHaveLength(1);

    // Mark inflow partially collected -> deleting expense MUST preserve the collected inflow
    const recId = saved.createdReceivable.id;
    const withCollection: UnifiedFinanceData = {
      ...restored.data,
      logs: {
        "December 2026": {
          recsCollected: { [recId]: { amountReceived: 300, collected: false } },
          receivableSettlements: {
            [recId]: [{ id: "s1", receivedAt: "2026-12-22", amount: 300, wallet: "main", walletCredit: 300 }],
          },
        },
      },
    };
    expect(hasReceivableCollectionActivity(withCollection, recId)).toBe(true);
    expect(getExpenseReimbursementStatus(withCollection, withCollection.library.expenses![0])).toEqual({
      expected: 600,
      yourShare: 400,
      collected: 300,
      remaining: 300,
      isFullyReimbursed: false,
      receivableExists: true,
    });

    const deletedAfterCollection = applyExpenseDelete(withCollection, withCollection.library.expenses![0]);
    expect(deletedAfterCollection.ok).toBe(true);
    if (!deletedAfterCollection.ok) return;
    expect(deletedAfterCollection.data.wallets.main).toBe(5000);
    // Collected reimbursement inflow stays intact!
    expect(deletedAfterCollection.data.library.receivables).toHaveLength(1);
  });
});
