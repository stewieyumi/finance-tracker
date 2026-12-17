import { describe, expect, it } from "vitest";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { UnifiedFinanceData } from "../types/finance";
import { formatFinanceNotesExport } from "./notesExport";
import { parseFinanceNotes } from "./notesImport";

function makeFullSeed(): UnifiedFinanceData {
  return {
    ...INITIAL_UNIFIED_DATA,
    wallets: { main: 12500, savings: 25000, cash: 1200 },
    settings: {
      ...INITIAL_UNIFIED_DATA.settings,
      defaultWallet: "main",
      savingsWalletIds: ["savings"],
      customWallets: [
        { id: "main", label: "Main Account", color: "text-blue-400" },
        { id: "savings", label: "Savings", color: "text-emerald-400" },
        { id: "cash", label: "Cash On-Hand", color: "text-amber-400" },
      ],
    },
    library: {
      bills: [
        { id: "b1", name: "Rent", amount: 8500, dueDay: "5", type: "Bill", wallet: "main" },
        { id: "b2", name: "Netflix", amount: 549, dueDay: "20", type: "Subscription", wallet: "main" },
        {
          id: "b3",
          name: "Macbook Loan",
          amount: 5444.17,
          dueDay: "15",
          type: "Loan / Installment",
          wallet: "main",
          startMonth: "December 2026",
          endMonth: "October 2027",
        },
      ],
      receivables: [
        { id: "r1", name: "Salary", amount: 25000, frequency: "Monthly", wallet: "main" },
        { id: "r2", name: "Client Shoot", amount: 8000, frequency: "By Date", date: "2026-12-20", wallet: "cash" },
      ],
      shoots: [
        { id: "s1", title: "Brand Product Shoot", date: "2026-12-20", category: "Solo Shoot", status: "Confirmed", completed: false },
        { id: "s2", title: "Studio Prep Call", date: "2026-12-18", category: "Other", status: "Pencil", completed: true },
      ],
      expenses: [
        { id: "e1", merchant: "Coffee", amount: 180, category: "Food & Dining", wallet: "cash", date: "2026-12-16" },
        { id: "e2", merchant: "Grab ride", amount: 265, category: "Transport", wallet: "main", date: "2026-12-15" },
      ],
    },
    logs: {},
  };
}

describe("formatFinanceNotesExport", () => {
  it("exports all sections cleanly and round-trips back through parseFinanceNotes", () => {
    const seed = makeFullSeed();
    const exported = formatFinanceNotesExport(seed, "all");

    expect(exported.totalItems).toBe(12);
    expect(exported.counts).toEqual({
      wallets: 3,
      bills: 3,
      inflows: 2,
      gigs: 2,
      expenses: 2,
    });
    expect(exported.text).toContain("Wallets:");
    expect(exported.text).toContain("Bills:");
    expect(exported.text).toContain("Inflows:");
    expect(exported.text).toContain("Gigs & Tasks:");
    expect(exported.text).toContain("Expenses:");

    // Round-trip back into parseFinanceNotes
    const parsed = parseFinanceNotes(exported.text, seed, new Date("2026-12-17T08:00:00"), "auto");
    expect(parsed.wallets).toHaveLength(3);
    expect(parsed.wallets.find(w => w.label === "Savings")?.useForSavings).toBe(true);

    expect(parsed.bills).toHaveLength(3);
    expect(parsed.bills[0]).toMatchObject({ name: "Rent", amount: 8500, dueDay: "5", type: "Bill", walletRef: "main" });
    expect(parsed.bills[1]).toMatchObject({ name: "Netflix", amount: 549, dueDay: "20", type: "Subscription", walletRef: "main" });
    expect(parsed.bills[2]).toMatchObject({
      name: "Macbook Loan",
      amount: 5444.17,
      dueDay: "15",
      type: "Loan / Installment",
      startMonth: "December 2026",
      endMonth: "October 2027",
    });

    expect(parsed.inflows).toHaveLength(2);
    expect(parsed.inflows[0]).toMatchObject({ name: "Salary", amount: 25000, frequency: "Monthly", walletRef: "main" });
    expect(parsed.inflows[1]).toMatchObject({ name: "Client Shoot", amount: 8000, frequency: "By Date", date: "2026-12-20", walletRef: "cash" });

    expect(parsed.gigs).toHaveLength(2);
    expect(parsed.gigs[0]).toMatchObject({
      title: "Brand Product Shoot",
      date: "2026-12-20",
      category: "Solo Shoot",
      status: "Confirmed",
      completed: false,
    });
    expect(parsed.gigs[1]).toMatchObject({
      title: "Studio Prep Call",
      date: "2026-12-18",
      category: "Other",
      status: "Pencil",
      completed: true,
    });

    expect(parsed.expenses).toHaveLength(2);
    expect(parsed.expenses[0]).toMatchObject({ merchant: "Coffee", amount: 180, category: "Food & Dining", walletRef: "cash", date: "2026-12-16" });
    expect(parsed.expenses[1]).toMatchObject({ merchant: "Grab ride", amount: 265, category: "Transport", walletRef: "main", date: "2026-12-15" });
  });

  it("exports individual sections cleanly", () => {
    const seed = makeFullSeed();

    const inflowsOnly = formatFinanceNotesExport(seed, "inflows");
    expect(inflowsOnly.totalItems).toBe(2);
    expect(inflowsOnly.text).toContain("Inflows:");
    expect(inflowsOnly.text).not.toContain("Bills:");
    expect(inflowsOnly.text).not.toContain("Gigs & Tasks:");

    const gigsOnly = formatFinanceNotesExport(seed, "gigs");
    expect(gigsOnly.totalItems).toBe(2);
    expect(gigsOnly.text).toContain("Gigs & Tasks:");
    expect(gigsOnly.text).toContain("- [ ] Brand Product Shoot · 2026-12-20 · Solo Shoot · Confirmed");
    expect(gigsOnly.text).toContain("- [x] Studio Prep Call · 2026-12-18 · Other · Pencil");
  });
});
