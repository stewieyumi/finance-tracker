import { afterEach, describe, expect, it } from "vitest";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import {
  DEFAULT_CURRENCY_CODE,
  formatCompactMoney,
  formatMoney,
  formatPHP,
  getActiveCurrency,
  getCurrencySymbol,
  setActiveCurrency,
} from "./currency";
import { buildBillIcsEvent } from "./calendarExport";
import { formatFinanceNotesExport } from "./notesExport";
import { parseFinanceNotes } from "./notesImport";
import { buildFinancialSummary } from "./summaryHelpers";
import { deriveNotifications } from "../hooks/useNotifications";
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

  it("formats compact money, financial summaries, notifications, and ICS calendar events in the active currency", () => {
    setActiveCurrency("USD");
    expect(formatCompactMoney(1500)).toBe("$1,500");
    expect(formatCompactMoney(-42.5)).toBe("-$42.5");

    const usdData = {
      ...structuredClone(INITIAL_UNIFIED_DATA),
      wallets: { main: 4200 },
      settings: {
        ...INITIAL_UNIFIED_DATA.settings,
        currency: "USD",
        locale: "en-US",
        defaultWallet: "main",
        customWallets: [{ id: "main", label: "Checking" }],
      },
      library: {
        ...INITIAL_UNIFIED_DATA.library,
        bills: [{ id: "b1", name: "Internet", amount: 80, dueDay: "10", type: "Bill" as const, wallet: "main", startMonth: "December 2026" }],
      },
    };

    const summary = buildFinancialSummary({
      activeBills: [{ ...usdData.library.bills[0], baseAmount: 80, paid: false, targetMonthForDue: "December 2026", daysLeft: -2, isOverridden: false }],
      activeReceivables: [],
      globalData: usdData,
      selectedMonth: "December 2026",
      totalLiquid: 4200,
      totalUnpaidCommitments: 80,
      overdueBills: [],
      targetMilestoneFund: 10000,
      fundProgressPercent: "42.0",
    });
    expect(summary).toContain("TOTAL WALLET CASH: $4,200.00");
    expect(summary).toContain("TOTAL UNPAID BILLS: $80.00");
    expect(summary).not.toContain("₱");

    const notifications = deriveNotifications(usdData, new Date(2026, 11, 12));
    expect(notifications.some(n => n.message.includes("$80"))).toBe(true);
    expect(notifications.every(n => !n.message.includes("₱"))).toBe(true);

    const ics = buildBillIcsEvent(usdData.library.bills[0], "December 2026");
    expect(ics).toContain("Bill Due: Internet ($80.00)");
    expect(ics).not.toContain("₱");
  });
});
