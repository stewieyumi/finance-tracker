import { describe, expect, it } from "vitest";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { UnifiedFinanceData } from "../types/finance";
import {
  applyCsvStatementImport,
  buildCsvImportRows,
  detectCsvDelimiter,
  parseCsvDocument,
  parseCsvRows,
  parseStatementAmount,
  parseStatementDate,
} from "./csvStatementImport";

const createBaseData = (): UnifiedFinanceData => ({
  ...INITIAL_UNIFIED_DATA,
  wallets: { main: 10000, maya: 2500 },
  settings: {
    ...INITIAL_UNIFIED_DATA.settings,
    defaultWallet: "main",
    customWallets: [
      { id: "main", label: "BPI", color: "text-blue-400" },
      { id: "maya", label: "Maya", color: "text-emerald-400" },
    ],
  },
  library: {
    ...INITIAL_UNIFIED_DATA.library,
    expenses: [
      {
        id: "exp-existing",
        merchant: "Starbucks Coffee",
        amount: 210,
        deductedAmount: 210,
        category: "Food & Dining",
        wallet: "main",
        date: "2026-12-15",
      },
    ],
    manualTransactions: [],
  },
});

describe("csvStatementImport utility", () => {
  it("parses RFC 4180 CSV with BOM, quoted commas, escaped quotes, and semicolons", () => {
    const csv = '\uFEFFDate,Description,Amount\r\n2026-12-15,"Grab, ""Airport"" Ride",-450.50\r\n';
    expect(detectCsvDelimiter(csv)).toBe(",");
    expect(parseCsvRows(csv)).toEqual([
      ["Date", "Description", "Amount"],
      ["2026-12-15", 'Grab, "Airport" Ride', "-450.50"],
    ]);

    const semi = "Date;Merchant;Amount\n2026-12-15;Bakery;-120";
    expect(detectCsvDelimiter(semi)).toBe(";");
  });

  it("parses common bank statement date and money formats", () => {
    expect(parseStatementDate("2026-12-15")).toBe("2026-12-15");
    expect(parseStatementDate("2026-12-15T09:15:00Z")).toBe("2026-12-15");
    expect(parseStatementDate("12/15/2026")).toBe("2026-12-15");
    expect(parseStatementDate("25/12/2026")).toBe("2026-12-25");
    expect(parseStatementDate("Dec 15, 2026")).toBe("2026-12-15");
    expect(parseStatementDate("15 Dec 2026")).toBe("2026-12-15");
    expect(parseStatementDate("not-a-date")).toBeNull();

    expect(parseStatementAmount("₱1,250.50")).toBe(1250.5);
    expect(parseStatementAmount("-1,250.50")).toBe(-1250.5);
    expect(parseStatementAmount("(420.00)")).toBe(-420);
    expect(parseStatementAmount("PHP 350 DR")).toBe(-350);
    expect(parseStatementAmount("1500 CR")).toBe(1500);
    expect(parseStatementAmount("-")).toBeNull();
  });

  it("auto-detects preamble headers, separate Debit/Credit columns, and duplicate entries", () => {
    const bankCsv = [
      "BPI Account Statement",
      "Account Number: 1234-5678",
      "",
      "Posting Date,Particulars,Debit,Credit,Balance",
      "12/15/2026,Starbucks Coffee,210.00,,9790.00",
      "12/16/2026,Grab Car Airport,450.00,,9340.00",
      "12/17/2026,Client Deposit,,5000.00,14340.00",
    ].join("\n");

    const doc = parseCsvDocument(bankCsv);
    expect(doc).not.toBeNull();
    expect(doc!.headerRowIndex).toBe(2);
    expect(doc!.suggestedMapping.debitCol).toBe(2);
    expect(doc!.suggestedMapping.creditCol).toBe(3);

    const built = buildCsvImportRows(doc!, doc!.suggestedMapping, createBaseData());
    expect(built.rows).toHaveLength(3);
    expect(built.duplicateCount).toBe(1);
    expect(built.rows[0].isDuplicate).toBe(true);
    expect(built.rows[0].selected).toBe(false);
    expect(built.rows[1]).toMatchObject({
      date: "2026-12-16",
      description: "Grab Car Airport",
      amount: 450,
      kind: "expense",
      category: "Transport",
      selected: true,
      isDuplicate: false,
    });
    expect(built.rows[2]).toMatchObject({
      date: "2026-12-17",
      description: "Client Deposit",
      amount: 5000,
      kind: "income",
      selected: true,
    });
  });

  it("treats all-positive single-amount statements as expenses by default", () => {
    const cardCsv = "Date,Merchant,Amount\n2026-12-10,Jollibee,245.00\n2026-12-11,Meralco,3200.00";
    const doc = parseCsvDocument(cardCsv)!;
    const built = buildCsvImportRows(doc, doc.suggestedMapping, createBaseData());
    expect(built.rows.every(r => r.kind === "expense")).toBe(true);
    expect(built.rows[0].category).toBe("Food & Dining");
    expect(built.rows[1].category).toBe("Utilities");
  });

  it("imports selected rows without altering wallet balances when alreadyInWalletBalances is true", () => {
    const base = createBaseData();
    const doc = parseCsvDocument(
      "Date,Description,Debit,Credit\n2026-12-16,Grab Ride,450.00,\n2026-12-17,Refund,,300.00"
    )!;
    const built = buildCsvImportRows(doc, doc.suggestedMapping, base);

    const result = applyCsvStatementImport(base, built.rows, {
      walletId: "main",
      alreadyInWalletBalances: true,
      now: 1700000000000,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.wallets.main).toBe(10000);
    expect(result.summary).toEqual({
      expensesAdded: 1,
      incomeAdded: 1,
      totalExpenseAmount: 450,
      totalIncomeAmount: 300,
    });
    const addedExp = result.data.library.expenses?.find(e => e.merchant === "Grab Ride");
    expect(addedExp).toMatchObject({ amount: 450, deductedAmount: 0, wallet: "main" });
    expect(result.data.expenseRevisions?.[addedExp!.id]).toBeTruthy();

    const addedIncome = result.data.library.manualTransactions?.find(t => t.title === "Refund");
    expect(addedIncome).toMatchObject({ amount: 300, type: "income", postingMode: "history-only" });
  });

  it("deducts and credits wallet balances atomically when alreadyInWalletBalances is false", () => {
    const base = createBaseData();
    const doc = parseCsvDocument(
      "Date,Description,Debit,Credit\n2026-12-16,Dinner,1000.00,\n2026-12-17,Bonus,,500.00"
    )!;
    const built = buildCsvImportRows(doc, doc.suggestedMapping, base);

    const okResult = applyCsvStatementImport(base, built.rows, {
      walletId: "maya",
      alreadyInWalletBalances: false,
    });
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.data.wallets.maya).toBe(2000);
    }

    const overBalanceDoc = parseCsvDocument("Date,Description,Debit\n2026-12-16,Big Buy,99999.00")!;
    const overRows = buildCsvImportRows(overBalanceDoc, overBalanceDoc.suggestedMapping, base);
    const rejected = applyCsvStatementImport(base, overRows.rows, {
      walletId: "maya",
      alreadyInWalletBalances: false,
    });
    expect(rejected.ok).toBe(false);
    expect(rejected.data.wallets.maya).toBe(2500);
  });
});
