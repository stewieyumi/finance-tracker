import type { BillViewModel, UnifiedFinanceData } from "../types/finance";
import { effectiveBudget } from "./budgeting";
import { expenseCents } from "./expenseChanges";
import {
  getDefaultExpenseWalletId,
  getWalletForBill,
  resolveActiveWalletDefault,
  validateActiveWalletAssignment,
} from "./financeHelpers";

export type DistributionPresetId = "custom" | "commitments" | "essentials" | "all";

export interface DistributionPresetItem {
  label: string;
  amount: number;
  walletId: string;
  group: "commitments" | "essentials";
}

export interface DistributionPresetPlan {
  id: Exclude<DistributionPresetId, "custom">;
  total: number;
  allocations: Record<string, number>;
  items: DistributionPresetItem[];
  commitmentsCount: number;
  commitmentsTotal: number;
  essentialsTotal: number;
  unroutableCount: number;
  emptyReason?: string;
}

function centsMapToAllocations(map: Map<string, number>): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [walletId, cents] of map.entries()) {
    if (cents > 0) result[walletId] = cents / 100;
  }
  return result;
}

function addCents(map: Map<string, number>, walletId: string, cents: number) {
  if (cents <= 0) return;
  map.set(walletId, (map.get(walletId) ?? 0) + cents);
}

function resolveActiveWallet(
  candidate: string | undefined,
  data: UnifiedFinanceData,
  allowFallback: boolean,
): string | null {
  if (candidate && validateActiveWalletAssignment(candidate, data.settings, data.wallets).ok) {
    return candidate;
  }
  if (!allowFallback && candidate) return null;
  return resolveActiveWalletDefault(data.settings, data.wallets);
}

function buildCommitmentsParts(data: UnifiedFinanceData, activeBills: BillViewModel[]) {
  const walletCents = new Map<string, number>();
  const items: DistributionPresetItem[] = [];
  let totalCents = 0;
  let count = 0;
  let unroutableCount = 0;

  const fallbackWallet = resolveActiveWalletDefault(data.settings, data.wallets);
  for (const bill of activeBills) {
    if (bill.paid) continue;
    const cents = expenseCents(bill.amount);
    if (cents === null || cents <= 0) continue;

    const explicit = bill.wallet?.trim();
    const resolvedWallet = explicit
      ? resolveActiveWallet(explicit, data, false)
      : resolveActiveWallet(
          fallbackWallet ? getWalletForBill(bill.name, undefined, fallbackWallet) : undefined,
          data,
          true,
        );

    if (!resolvedWallet) {
      unroutableCount++;
      continue;
    }

    addCents(walletCents, resolvedWallet, cents);
    totalCents += cents;
    count++;
    items.push({
      label: bill.name,
      amount: cents / 100,
      walletId: resolvedWallet,
      group: "commitments",
    });
  }

  return { walletCents, items, totalCents, count, unroutableCount };
}

function buildEssentialsParts(data: UnifiedFinanceData, selectedMonth?: string) {
  const walletCents = new Map<string, number>();
  const items: DistributionPresetItem[] = [];
  let totalCents = 0;
  let unroutableCount = 0;

  const fallbackWallet = resolveActiveWalletDefault(data.settings, data.wallets);
  const resolveCategoryWallet = (category: string): string | null => {
    const explicit = data.settings?.expenseWallets?.[category];
    if (explicit) {
      const validated = resolveActiveWallet(explicit, data, false);
      if (validated) return validated;
    }
    if (category === "Transport") {
      const transit = resolveActiveWallet(data.settings?.transitWallet, data, false);
      if (transit) return transit;
    }
    if (category === "Food & Dining" || category === "Laundry & Home" || category === "Shopping") {
      const living = resolveActiveWallet(data.settings?.livingWallet, data, false);
      if (living) return living;
    }
    const candidate = getDefaultExpenseWalletId(category, data.settings, data.wallets);
    return resolveActiveWallet(candidate, data, true) ?? fallbackWallet;
  };

  const budgetResult = selectedMonth ? effectiveBudget(data, selectedMonth) : {};
  const plan = budgetResult.budget;

  // 1. Prefer explicit non-commitment category limits from the active Monthly Budget Plan
  if (plan?.categoryLimits) {
    for (const [category, rawAmount] of Object.entries(plan.categoryLimits)) {
      if (category === "Commitments") continue;
      const cents = expenseCents(rawAmount);
      if (cents === null || cents <= 0) continue;
      const walletId = resolveCategoryWallet(category);
      if (!walletId) {
        unroutableCount++;
        continue;
      }
      addCents(walletCents, walletId, cents);
      totalCents += cents;
      items.push({ label: category, amount: cents / 100, walletId, group: "essentials" });
    }
  }

  // 2. Otherwise use the Monthly Budget Plan's non-commitment spending allowance (limit - commitmentsReserve)
  if (totalCents === 0 && plan) {
    const limitCents = expenseCents(plan.limit) ?? 0;
    const reserveCents = expenseCents(plan.cashPlan?.commitmentsReserve ?? 0) ?? 0;
    const essentialsCents = Math.max(0, limitCents - reserveCents);
    if (essentialsCents > 0) {
      const walletId = resolveCategoryWallet("Food & Dining");
      if (walletId) {
        addCents(walletCents, walletId, essentialsCents);
        totalCents += essentialsCents;
        items.push({ label: "Daily essentials & spending", amount: essentialsCents / 100, walletId, group: "essentials" });
      } else {
        unroutableCount++;
      }
    }
  }

  // 3. Fallback to configured Payday living / transit / savings allowances when no monthly budget exists
  if (totalCents === 0 && !plan) {
    const allowanceDefs: Array<{ label: string; amount: unknown; preferred?: string; category: string }> = [
      { label: "Living allowance", amount: data.settings?.baseLivingAllowance, preferred: data.settings?.livingWallet, category: "Food & Dining" },
      { label: "Transport allowance", amount: data.settings?.defaultTransitAllocation, preferred: data.settings?.transitWallet, category: "Transport" },
      { label: "Savings target", amount: data.settings?.baseSavingsTarget, preferred: data.settings?.savingsWallet, category: "Other" },
    ];
    for (const entry of allowanceDefs) {
      const cents = expenseCents(entry.amount);
      if (cents === null || cents <= 0) continue;
      const walletId = resolveActiveWallet(entry.preferred, data, true) ?? resolveCategoryWallet(entry.category);
      if (!walletId) {
        unroutableCount++;
        continue;
      }
      addCents(walletCents, walletId, cents);
      totalCents += cents;
      items.push({ label: entry.label, amount: cents / 100, walletId, group: "essentials" });
    }
  }

  return { walletCents, items, totalCents, unroutableCount };
}

export function buildDistributionPresets(
  data: UnifiedFinanceData,
  selectedMonth?: string,
  activeBills: BillViewModel[] = [],
): Record<Exclude<DistributionPresetId, "custom">, DistributionPresetPlan> {
  const commitments = buildCommitmentsParts(data, activeBills);
  const essentials = buildEssentialsParts(data, selectedMonth);

  const combinedCentsMap = new Map<string, number>();
  for (const [walletId, cents] of commitments.walletCents.entries()) {
    addCents(combinedCentsMap, walletId, cents);
  }
  for (const [walletId, cents] of essentials.walletCents.entries()) {
    addCents(combinedCentsMap, walletId, cents);
  }
  const combinedTotalCents = commitments.totalCents + essentials.totalCents;

  return {
    commitments: {
      id: "commitments",
      total: commitments.totalCents / 100,
      allocations: centsMapToAllocations(commitments.walletCents),
      items: commitments.items,
      commitmentsCount: commitments.count,
      commitmentsTotal: commitments.totalCents / 100,
      essentialsTotal: 0,
      unroutableCount: commitments.unroutableCount,
      ...(commitments.totalCents === 0
        ? {
            emptyReason: commitments.unroutableCount > 0
              ? "Your unpaid commitments use archived or invalid wallets. Update their wallet in Plan → Commitments first."
              : "No unpaid commitments left for this month.",
          }
        : {}),
    },
    essentials: {
      id: "essentials",
      total: essentials.totalCents / 100,
      allocations: centsMapToAllocations(essentials.walletCents),
      items: essentials.items,
      commitmentsCount: 0,
      commitmentsTotal: 0,
      essentialsTotal: essentials.totalCents / 100,
      unroutableCount: essentials.unroutableCount,
      ...(essentials.totalCents === 0
        ? { emptyReason: "No monthly budget or essentials allowances set yet. Build a budget first or use Custom split." }
        : {}),
    },
    all: {
      id: "all",
      total: combinedTotalCents / 100,
      allocations: centsMapToAllocations(combinedCentsMap),
      items: [...commitments.items, ...essentials.items],
      commitmentsCount: commitments.count,
      commitmentsTotal: commitments.totalCents / 100,
      essentialsTotal: essentials.totalCents / 100,
      unroutableCount: commitments.unroutableCount + essentials.unroutableCount,
      ...(combinedTotalCents === 0
        ? { emptyReason: "No unpaid commitments or budget essentials found yet. Use Custom split." }
        : {}),
    },
  };
}
