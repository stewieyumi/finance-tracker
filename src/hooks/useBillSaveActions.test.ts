import { describe, expect, it } from "vitest";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { UnifiedFinanceData } from "../types/finance";
import { applyBillEdit } from "./useBillSaveActions";

const makeData = (): UnifiedFinanceData => ({
  ...structuredClone(INITIAL_UNIFIED_DATA),
  wallets: { gcash: 1800, bpi: 5000 },
  settings: {
    ...INITIAL_UNIFIED_DATA.settings,
    customWallets: [
      { id: "gcash", label: "GCash" },
      { id: "bpi", label: "BPI" },
    ],
    defaultWallet: "gcash",
  },
  library: {
    bills: [
      {
        id: "bill-1",
        name: "Meralco",
        amount: 3200,
        dueDay: "15",
        type: "Bill",
        wallet: "gcash",
      },
    ],
    receivables: [],
    shoots: [],
    expenses: [],
    manualTransactions: [],
  },
  logs: {
    "January 2027": {
      billsPaid: ["bill-1"],
      recsCollected: {},
      billSettlements: {
        "bill-1": [
          {
            id: "settle-1",
            paidAt: "2027-01-10T08:00:00.000Z",
            amount: 3200,
            wallet: "gcash",
            walletDebit: 3200,
          },
        ],
      },
    },
  },
});

describe("applyBillEdit wallet reassignment", () => {
  it("allows changing wallet route in monthOnly scope without altering base amount", () => {
    const data = makeData();
    const res = applyBillEdit(
      data,
      "bill-1",
      { amount: 3500, wallet: "bpi", moveSettledWallet: false },
      "January 2027",
      "monthOnly"
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.library.bills[0].wallet).toBe("bpi");
    expect(res.data.library.bills[0].amount).toBe(3200);
    expect(res.data.logs["January 2027"].billOverrides?.["bill-1"]).toBe(3500);
    expect(res.data.wallets).toEqual({ gcash: 1800, bpi: 5000 });
  });

  it("atomically moves an already-paid deduction to the new wallet when moveSettledWallet is true", () => {
    const data = makeData();
    const res = applyBillEdit(
      data,
      "bill-1",
      {
        name: "Meralco",
        amount: 3200,
        dueDay: "15",
        type: "Bill",
        wallet: "bpi",
        targetMonthForDue: "January 2027",
        moveSettledWallet: true,
      },
      "January 2027",
      "default"
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.wallets).toEqual({ gcash: 5000, bpi: 1800 });
    expect(res.data.library.bills[0].wallet).toBe("bpi");
    expect(res.data.logs["January 2027"].billSettlements?.["bill-1"]?.[0].wallet).toBe("bpi");
    expect(res.movedWalletAmount).toBe(3200);
    expect(res.movedToWalletLabel).toBe("BPI");
  });

  it("rejects moving a paid deduction when the new wallet has insufficient funds", () => {
    const data = makeData();
    data.wallets.bpi = 1000;
    const res = applyBillEdit(
      data,
      "bill-1",
      {
        name: "Meralco",
        amount: 3200,
        dueDay: "15",
        type: "Bill",
        wallet: "bpi",
        targetMonthForDue: "January 2027",
        moveSettledWallet: true,
      },
      "January 2027",
      "default"
    );

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/Insufficient balance in BPI/i);
    expect(res.data).toBe(data);
    expect(data.wallets).toEqual({ gcash: 1800, bpi: 1000 });
  });
});
