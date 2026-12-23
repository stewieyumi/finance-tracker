import { describe, expect, it } from "vitest";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { BillViewModel, UnifiedFinanceData } from "../types/finance";
import { buildDistributionPresets } from "./distributionPresets";

function makeData(): UnifiedFinanceData {
  const data = structuredClone(INITIAL_UNIFIED_DATA);
  data.wallets = { main: 20000, gcash: 5000, cash: 2000, archived_w: 0 };
  data.settings = {
    ...data.settings,
    defaultWallet: "main",
    livingWallet: "cash",
    transitWallet: "gcash",
    savingsWallet: "main",
    customWallets: [
      { id: "main", label: "Bank" },
      { id: "gcash", label: "GCash" },
      { id: "cash", label: "Cash" },
    ],
    archivedWallets: [{ id: "archived_w", label: "Old Wallet" }],
    monthlyBudgets: {
      "December 2026": {
        limit: 10000,
        categoryLimits: {
          "Food & Dining": 3000.5,
          Transport: 1200.25,
          Utilities: 800,
          Commitments: 4000,
        },
      },
    },
  };
  return data;
}

const bill = (overrides: Partial<BillViewModel> & Pick<BillViewModel, "id" | "name" | "amount" | "dueDay" | "type">): BillViewModel => ({
  baseAmount: overrides.amount,
  paid: false,
  targetMonthForDue: "December 2026",
  daysLeft: 5,
  isOverridden: false,
  ...overrides,
});

const sampleBills: BillViewModel[] = [
  bill({ id: "b1", name: "Rent", amount: 5000, dueDay: "15", type: "Bill", wallet: "main", paid: false }),
  bill({ id: "b2", name: "Internet", amount: 1599.75, dueDay: "20", type: "Bill", wallet: "gcash", paid: false }),
  bill({ id: "b3", name: "Paid Phone", amount: 999, dueDay: "5", type: "Bill", wallet: "gcash", paid: true }),
];

describe("buildDistributionPresets", () => {
  it("computes unpaid commitments only grouped by each bill's active wallet with cent accuracy", () => {
    const presets = buildDistributionPresets(makeData(), "December 2026", sampleBills);
    expect(presets.commitments.total).toBe(6599.75);
    expect(presets.commitments.commitmentsCount).toBe(2);
    expect(presets.commitments.allocations).toEqual({ main: 5000, gcash: 1599.75 });
    expect(presets.commitments.unroutableCount).toBe(0);
  });

  it("computes budget/essentials only (excluding Commitments category) routed to configured living/transit/default wallets", () => {
    const presets = buildDistributionPresets(makeData(), "December 2026", sampleBills);
    expect(presets.essentials.total).toBe(5000.75);
    expect(presets.essentials.allocations).toEqual({
      cash: 3000.5, // Food & Dining -> livingWallet
      gcash: 1200.25, // Transport -> transitWallet
      main: 800, // Utilities -> defaultWallet
    });
  });

  it("computes all-of-the-above by combining commitments and essentials cent-for-cent by wallet", () => {
    const presets = buildDistributionPresets(makeData(), "December 2026", sampleBills);
    expect(presets.all.total).toBe(11600.5);
    expect(presets.all.commitmentsTotal).toBe(6599.75);
    expect(presets.all.essentialsTotal).toBe(5000.75);
    expect(presets.all.allocations).toEqual({
      main: 5800,
      gcash: 2800,
      cash: 3000.5,
    });
  });

  it("never silently reroutes a commitment explicitly assigned to an archived wallet", () => {
    const bills: BillViewModel[] = [
      ...sampleBills,
      bill({ id: "b4", name: "Archived Bill", amount: 750, dueDay: "22", type: "Bill", wallet: "archived_w", paid: false }),
    ];
    const presets = buildDistributionPresets(makeData(), "December 2026", bills);
    expect(presets.commitments.total).toBe(6599.75);
    expect(presets.commitments.unroutableCount).toBe(1);
    expect(presets.commitments.allocations).not.toHaveProperty("archived_w");
  });

  it("falls back to Payday allowances when no monthly budget is configured", () => {
    const data = makeData();
    data.settings!.monthlyBudgets = {};
    data.settings!.baseLivingAllowance = 2500;
    data.settings!.defaultTransitAllocation = 600;
    data.settings!.baseSavingsTarget = 1000;
    const presets = buildDistributionPresets(data, "December 2026", []);
    expect(presets.essentials.total).toBe(4100);
    expect(presets.essentials.allocations).toEqual({ cash: 2500, gcash: 600, main: 1000 });
    expect(presets.commitments.emptyReason).toContain("No unpaid commitments");
  });

  it("tops up only the shortfall when topUpFromBalances is enabled and respects Savings reserves", () => {
    const data = makeData();
    // main: 20000 (covers 5800), gcash: 5000 (covers 2800), cash: 2000 with 1500 reserved savings -> only 500 available!
    data.settings!.walletSavings = { cash: 1500 };

    const presets = buildDistributionPresets(data, "December 2026", sampleBills, {
      topUpFromBalances: true,
    });

    expect(presets.all.fullTotal).toBe(11600.5);
    expect(presets.all.alreadyCovered).toBe(9100);
    expect(presets.all.total).toBe(2500.5);
    expect(presets.all.allocations).toEqual({ cash: 2500.5 });
    expect(presets.all.fullyCovered).toBeUndefined();

    // Commitments only: main (20k >= 5k) and gcash (5k >= 1599.75) are both already covered
    expect(presets.commitments.fullTotal).toBe(6599.75);
    expect(presets.commitments.alreadyCovered).toBe(6599.75);
    expect(presets.commitments.total).toBe(0);
    expect(presets.commitments.allocations).toEqual({});
    expect(presets.commitments.fullyCovered).toBe(true);
  });
});
