import { describe, expect, it } from "vitest";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import { readBudgetSpending } from "./budgeting";
import { isValidFinanceData } from "./validationHelpers";
import {
  applyNotesImport,
  guessExpenseCategory,
  inferKnownExpenseCategory,
  normalizeAiNoteItems,
  parseFinanceNotes,
  SAMPLE_FINANCE_NOTE,
} from "./notesImport";

describe("parseFinanceNotes", () => {
  const fixedNow = new Date(2026, 11, 17, 10, 0, 0); // Dec 17, 2026

  it("parses structured notes with wallets, bills, expenses, and inflows", () => {
    const parsed = parseFinanceNotes(SAMPLE_FINANCE_NOTE, INITIAL_UNIFIED_DATA, fixedNow);

    expect(parsed.wallets).toHaveLength(4);
    expect(parsed.wallets[0]).toMatchObject({
      label: "Main Account",
      balance: 12500,
      matchedWalletId: "main",
      useForSavings: false,
    });
    expect(parsed.wallets[1]).toMatchObject({
      label: "Savings",
      balance: 25000,
      matchedWalletId: "savings",
      useForSavings: true,
    });
    expect(parsed.wallets[2]).toMatchObject({
      label: "GCash",
      balance: 3450,
      matchedWalletId: null,
      useForSavings: false,
    });

    expect(parsed.bills).toHaveLength(3);
    expect(parsed.bills[0]).toMatchObject({ name: "Rent", amount: 8500, dueDay: "5", type: "Bill" });
    expect(parsed.bills[2]).toMatchObject({ name: "Spotify", amount: 149, dueDay: "20", type: "Subscription" });

    expect(parsed.expenses).toHaveLength(3);
    expect(parsed.expenses[0]).toMatchObject({
      merchant: "Coffee",
      amount: 180,
      category: "Food & Dining",
      walletRef: `new:${parsed.wallets[2].id}`,
      date: "2026-12-17",
    });
    expect(parsed.expenses[2]).toMatchObject({
      merchant: "Grab ride",
      amount: 265,
      category: "Transport",
      walletRef: `new:${parsed.wallets[2].id}`,
    });

    expect(parsed.inflows).toHaveLength(2);
    expect(parsed.inflows[0]).toMatchObject({ name: "Salary", amount: 25000, frequency: "Monthly" });
    expect(parsed.inflows[1]).toMatchObject({ name: "Client shoot", amount: 8000, frequency: "No Specific Date" });
    expect(parsed.skippedLines).toEqual([]);
  });

  it("auto-classifies unstructured Apple Notes with date headers, k-shorthand, and skipped lines", () => {
    const note = `
      My December money notes
      MariBank 15.5k
      Meralco 3,200 due 18
      +5,000 Client invoice
      Dec 15
      - Jollibee 245 (Main Account)
      - Shopee order ₱699.50 via MariBank
      Remember to check receipt later
    `;
    const parsed = parseFinanceNotes(note, INITIAL_UNIFIED_DATA, fixedNow);

    expect(parsed.wallets).toHaveLength(1);
    expect(parsed.wallets[0]).toMatchObject({ label: "MariBank", balance: 15500, matchedWalletId: null });

    expect(parsed.bills).toHaveLength(1);
    expect(parsed.bills[0]).toMatchObject({ name: "Meralco", amount: 3200, dueDay: "18" });

    expect(parsed.inflows).toHaveLength(1);
    expect(parsed.inflows[0]).toMatchObject({ name: "Client invoice", amount: 5000 });

    expect(parsed.expenses).toHaveLength(2);
    expect(parsed.expenses[0]).toMatchObject({
      merchant: "Jollibee",
      amount: 245,
      category: "Food & Dining",
      walletRef: "main",
      date: "2026-12-15",
    });
    expect(parsed.expenses[1]).toMatchObject({
      merchant: "Shopee order",
      amount: 699.5,
      category: "Shopping",
      walletRef: `new:${parsed.wallets[0].id}`,
      date: "2026-12-15",
    });

    expect(parsed.skippedLines).toEqual([
      "My December money notes",
      "Remember to check receipt later",
    ]);
  });

  it("treats every amount line as a commitment in bills mode even without headings", () => {
    const plainCommitments = `
      Dorm - 6,500
      Kuryente - 3,200 due 18
      Gym - 2,000
      Atome - 1,450 due 15
      Mom - 5,000
    `;
    const parsed = parseFinanceNotes(plainCommitments, INITIAL_UNIFIED_DATA, fixedNow, "bills");

    expect(parsed.wallets).toHaveLength(0);
    expect(parsed.expenses).toHaveLength(0);
    expect(parsed.inflows).toHaveLength(0);
    expect(parsed.bills).toHaveLength(5);
    expect(parsed.bills[0]).toMatchObject({ name: "Dorm", amount: 6500, dueDay: "1", type: "Bill" });
    expect(parsed.bills[1]).toMatchObject({ name: "Kuryente", amount: 3200, dueDay: "18", type: "Bill" });
    expect(parsed.bills[2]).toMatchObject({ name: "Gym", amount: 2000, type: "Subscription" });
    expect(parsed.bills[3]).toMatchObject({ name: "Atome", amount: 1450, dueDay: "15", type: "Loan / Installment" });
    expect(parsed.bills[4]).toMatchObject({ name: "Mom", amount: 5000, type: "Bill" });
  });
});

describe("applyNotesImport", () => {
  const fixedNow = new Date(2026, 11, 17, 10, 0, 0);

  it("imports wallets, expenses, bills, and inflows atomically without double-deducting when alreadyInWalletBalances is true", () => {
    const seed = structuredClone(INITIAL_UNIFIED_DATA);
    const parsed = parseFinanceNotes(SAMPLE_FINANCE_NOTE, seed, fixedNow);

    const result = applyNotesImport(
      seed,
      parsed,
      { alreadyInWalletBalances: true, markOnboardingComplete: true },
      fixedNow.getTime()
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.summary).toEqual({
      walletsUpdated: 3,
      walletsCreated: 1,
      expensesAdded: 3,
      billsAdded: 3,
      inflowsAdded: 2,
      gigsAdded: 2,
    });
    expect(isValidFinanceData(result.data)).toBe(true);
    expect(result.data.settings?.hasCompletedOnboarding).toBe(true);

    // Wallet balances match exactly (expenses NOT double-deducted)
    expect(result.data.wallets.main).toBe(12500);
    expect(result.data.wallets.savings).toBe(25000);
    expect(result.data.wallets.cash).toBe(1200);
    const gcash = result.data.settings?.customWallets?.find(w => w.label === "GCash");
    expect(gcash).toBeDefined();
    expect(result.data.wallets[gcash!.id]).toBe(3450);

    // Expenses reference real active wallets, carry deductedAmount: 0 and revisions, and pass budget reading cleanly
    expect(result.data.library.expenses).toHaveLength(3);
    for (const exp of result.data.library.expenses!) {
      expect(exp.deductedAmount).toBe(0);
      expect(result.data.expenseRevisions?.[exp.id]).toBeTruthy();
    }
    const coffee = result.data.library.expenses!.find(e => e.merchant === "Coffee");
    expect(coffee?.wallet).toBe(gcash!.id);

    const spending = readBudgetSpending(result.data, "December 2026");
    expect(spending.excluded).toBe(0);
    expect(spending.spent).toBeCloseTo(180 + 1450 + 265, 2);
  });

  it("deducts wallet balances when alreadyInWalletBalances is false and rejects atomically on insufficient funds", () => {
    const seed = structuredClone(INITIAL_UNIFIED_DATA);
    seed.wallets.main = 500;
    const parsed = parseFinanceNotes("Expenses:\n- Lunch ₱200 (Main Account)\n- Taxi ₱150 (Main Account)", seed, fixedNow);

    const okResult = applyNotesImport(seed, parsed, { alreadyInWalletBalances: false }, fixedNow.getTime());
    expect(okResult.ok).toBe(true);
    if (!okResult.ok) return;
    expect(okResult.data.wallets.main).toBe(150);
    expect(okResult.data.library.expenses?.every(e => e.deductedAmount === e.amount)).toBe(true);

    // Now test atomic rejection when balance is insufficient
    const tooMuch = parseFinanceNotes("Expenses:\n- Laptop ₱60,000 (Main Account)", seed, fixedNow);
    const failResult = applyNotesImport(seed, tooMuch, { alreadyInWalletBalances: false }, fixedNow.getTime());
    expect(failResult.ok).toBe(false);
    expect(failResult.data).toBe(seed);
    expect(seed.wallets.main).toBe(500);
  });

  it("normalizes AI-extracted installment start/end months and new wallet references cleanly", () => {
    const seed = structuredClone(INITIAL_UNIFIED_DATA);
    const normalized = normalizeAiNoteItems(
      [
        { kind: "wallet", name: "Maya", amount: 18000, useForSavings: true },
        {
          kind: "bill",
          name: "Macbook Loan",
          amount: 5444.17,
          billType: "Loan / Installment",
          dueDay: 15,
          startMonth: "December 2026",
          endMonth: "October 2027",
          walletHint: "Maya",
        },
      ],
      seed,
      fixedNow
    );

    const applied = applyNotesImport(seed, normalized, { alreadyInWalletBalances: true }, fixedNow.getTime());
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const maya = applied.data.settings?.customWallets?.find(w => w.label === "Maya");
    expect(maya).toBeDefined();
    expect(applied.data.settings?.savingsWalletIds).toContain(maya!.id);
    expect(applied.data.library.bills[0]).toMatchObject({
      name: "Macbook Loan",
      amount: 5444.17,
      dueDay: "15",
      type: "Loan / Installment",
      startMonth: "December 2026",
      endMonth: "October 2027",
      wallet: maya!.id,
    });
  });

  it("parses and imports Gigs & Tasks without requiring money amounts", () => {
    const seed = structuredClone(INITIAL_UNIFIED_DATA);
    const note = `Gigs & Tasks:
- [ ] Brand Product Shoot · 2026-12-20 · Solo Shoot · Confirmed
- [ ] Wedding Highlight Reel · 2026-12-22 · Video Edit · Pencil
- [x] Studio Prep Call · 2026-12-18 · Other · Confirmed`;

    const parsed = parseFinanceNotes(note, seed, fixedNow, "gigs");
    expect(parsed.gigs).toHaveLength(3);
    expect(parsed.gigs[0]).toMatchObject({
      title: "Brand Product Shoot",
      date: "2026-12-20",
      category: "Solo Shoot",
      status: "Confirmed",
      completed: false,
    });
    expect(parsed.gigs[1]).toMatchObject({
      title: "Wedding Highlight Reel",
      date: "2026-12-22",
      category: "Video Edit",
      status: "Pencil",
      completed: false,
    });
    expect(parsed.gigs[2]).toMatchObject({
      title: "Studio Prep Call",
      date: "2026-12-18",
      category: "Other",
      status: "Confirmed",
      completed: true,
    });

    const applied = applyNotesImport(seed, parsed, { alreadyInWalletBalances: true }, fixedNow.getTime());
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.summary.gigsAdded).toBe(3);
    expect(applied.data.library.shoots).toHaveLength(3);
    expect(applied.data.library.shoots[0]).toMatchObject({
      title: "Brand Product Shoot",
      date: "2026-12-20",
      category: "Solo Shoot",
      status: "Confirmed",
      completed: false,
    });
    expect(applied.data.library.shoots[2].completed).toBe(true);
    // Wallets stay completely untouched when importing gigs
    expect(applied.data.wallets).toEqual(seed.wallets);
  });

  it("normalizes AI-parsed gigs cleanly into the import draft", () => {
    const seed = structuredClone(INITIAL_UNIFIED_DATA);
    const normalized = normalizeAiNoteItems(
      [
        {
          kind: "gig",
          name: "Commercial Shoot Day 1",
          amount: 0,
          date: "2026-12-28",
          gigCategory: "Commercial",
          gigStatus: "Pencil",
          completed: false,
        },
      ],
      seed,
      fixedNow
    );
    expect(normalized.gigs).toHaveLength(1);
    expect(normalized.gigs[0]).toMatchObject({
      title: "Commercial Shoot Day 1",
      date: "2026-12-28",
      category: "Commercial",
      status: "Pencil",
      completed: false,
    });
  });
});

describe("PH merchant auto-categorization", () => {
  it("recognizes everyday PH merchants across categories including punctuation names", () => {
    expect(inferKnownExpenseCategory("Jollibee Chickenjoy")).toBe("Food & Dining");
    expect(inferKnownExpenseCategory("7-Eleven snacks")).toBe("Food & Dining");
    expect(inferKnownExpenseCategory("S&R groceries")).toBe("Food & Dining");
    expect(inferKnownExpenseCategory("GrabFood lunch")).toBe("Food & Dining");
    expect(inferKnownExpenseCategory("Angkas to BGC")).toBe("Transport");
    expect(inferKnownExpenseCategory("Move It ride")).toBe("Transport");
    expect(inferKnownExpenseCategory("Petron fuel")).toBe("Transport");
    expect(inferKnownExpenseCategory("Meralco bill")).toBe("Utilities");
    expect(inferKnownExpenseCategory("PLDT Home fiber")).toBe("Utilities");
    expect(inferKnownExpenseCategory("Watsons toiletries")).toBe("Laundry & Home");
    expect(inferKnownExpenseCategory("Mr. DIY hooks")).toBe("Laundry & Home");
    expect(inferKnownExpenseCategory("Shopee checkout")).toBe("Shopping");
    expect(inferKnownExpenseCategory("H&M shirt")).toBe("Shopping");
    expect(inferKnownExpenseCategory("J&T Express shipping")).toBe("Shopping");
    expect(inferKnownExpenseCategory("Random unknown store")).toBeNull();
    expect(guessExpenseCategory("Random unknown store")).toBe("Other");
  });
});
