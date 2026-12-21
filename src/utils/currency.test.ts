import { afterEach, describe, expect, it } from "vitest";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import {
  DEFAULT_CURRENCY_CODE,
  formatMoney,
  formatPHP,
  getActiveCurrency,
  getCurrencySymbol,
  setActiveCurrency,
} from "./currency";
import { formatFinanceNotesExport } from "./notesExport";
import { parseFinanceNotes } from "./notesImport";
import { isValidFinanceBackup } from "./validationHelpers";

describe("currency & locale formatting", () => {
  afterEach(() => {
    setActiveCurrency(DEFAULT_CURRENCY_CODE);
  });

  it("defaults to PHP (₱) and preserves exact legacy formatPHP output", () => {
    expect(getActiveCurrency().code).toBe("PHP");
    expect(getCurrencySymbol()).toBe("₱");
    expect(formatPHP(12500.5)).toBe("₱12,500.50");
    expect(formatPHP(-420)).toBe("-₱420.00");
    expect(formatPHP(150, { showSign: true })).toBe("+₱150.00");
  });

  it("switches active currency cleanly for formatMoney and formatPHP without converting values", () => {
    setActiveCurrency("USD");
    expect(getCurrencySymbol()).toBe("$");
    expect(formatPHP(1250.75)).toBe("$1,250.75");
    expect(formatMoney(-99.5)).toBe("-$99.50");

    setActiveCurrency("EUR");
    expect(getCurrencySymbol()).toBe("€");
    expect(formatPHP(250)).toBe("€250.00");

    // Unknown currency falls back safely to PHP
    setActiveCurrency("ZZZ");
    expect(getActiveCurrency().code).toBe("PHP");
    expect(formatPHP(100)).toBe("₱100.00");
  });

  it("validates currency and locale fields on backups and round-trips USD Notes export/import", () => {
    const usdSeed = {
      ...structuredClone(INITIAL_UNIFIED_DATA),
      wallets: { main: 2500 },
      settings: {
        ...INITIAL_UNIFIED_DATA.settings,
        currency: "USD",
        locale: "en-US",
        defaultWallet: "main",
        customWallets: [{ id: "main", label: "Checking" }],
      },
      library: {
        ...INITIAL_UNIFIED_DATA.library,
        bills: [{ id: "b1", name: "Rent", amount: 1200, dueDay: "1", type: "Bill" as const, wallet: "main" }],
        expenses: [{ id: "e1", merchant: "Coffee", amount: 5.5, category: "Food & Dining", wallet: "main", date: "2026-12-20" }],
      },
    };

    expect(isValidFinanceBackup(usdSeed)).toBe(true);
    expect(isValidFinanceBackup({ ...usdSeed, settings: { ...usdSeed.settings, currency: "" } })).toBe(false);

    const exported = formatFinanceNotesExport(usdSeed, "all");
    expect(exported.text).toContain("$2,500.00");
    expect(exported.text).toContain("Rent $1,200.00 due 1");
    expect(exported.text).toContain("Coffee $5.50");

    const parsed = parseFinanceNotes(exported.text, usdSeed, new Date("2026-12-21T08:00:00"), "auto");
    expect(parsed.wallets[0]).toMatchObject({ label: "Checking", balance: 2500 });
    expect(parsed.bills[0]).toMatchObject({ name: "Rent", amount: 1200, dueDay: "1" });
    expect(parsed.expenses[0]).toMatchObject({ merchant: "Coffee", amount: 5.5 });
  });
});
