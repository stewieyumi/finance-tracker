import type { UnifiedFinanceData } from "../types/finance";
import { formatMoney } from "./currency";
import { getSafeWalletBalance } from "./financeHelpers";
import { NOTE_EXPENSE_CATEGORIES } from "./notesImport";
import { enabledSavingsWalletIds } from "./walletSavings";

export type NotesExportSection = "all" | "bills" | "inflows" | "gigs" | "expenses" | "wallets";

export interface NotesExportResult {
  text: string;
  counts: {
    wallets: number;
    bills: number;
    inflows: number;
    gigs: number;
    expenses: number;
  };
  totalItems: number;
}

function formatAmount(amount: number, currency?: string, locale?: string): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return formatMoney(safe, { currency, locale });
}

/**
 * Formats Finance Tracker records as a clean, human-readable plain-text note
 * (Apple Notes / Google Keep friendly) that round-trips cleanly back into `parseFinanceNotes`.
 */
export function formatFinanceNotesExport(
  data: UnifiedFinanceData,
  section: NotesExportSection = "all"
): NotesExportResult {
  const customWallets = data.settings?.customWallets ?? [];
  const walletLabelById = new Map<string, string>(
    customWallets.map(w => [w.id, w.label])
  );
  const savingsSet = new Set(enabledSavingsWalletIds(data.settings));

  const walletTag = (walletId?: string): string => {
    if (!walletId) return "";
    const label = walletLabelById.get(walletId);
    return label ? ` (${label})` : "";
  };

  const blocks: string[] = [];
  const counts = {
    wallets: 0,
    bills: 0,
    inflows: 0,
    gigs: 0,
    expenses: 0,
  };

  const include = (target: Exclude<NotesExportSection, "all">) =>
    section === "all" || section === target;

  const currency = data.settings?.currency;
  const locale = data.settings?.locale;
  const fmt = (amount: number) => formatAmount(amount, currency, locale);

  if (include("wallets") && customWallets.length > 0) {
    const lines = customWallets.map(w => {
      const bal = getSafeWalletBalance(data.wallets?.[w.id], 0);
      const savingsSuffix = savingsSet.has(w.id) ? " (Savings)" : "";
      return `- ${w.label}: ${fmt(bal)}${savingsSuffix}`;
    });
    counts.wallets = lines.length;
    blocks.push(["Wallets:", ...lines].join("\n"));
  }

  const bills = data.library?.bills ?? [];
  if (include("bills") && bills.length > 0) {
    const lines = bills.map(bill => {
      const typeSuffix = bill.type !== "Bill" ? ` [${bill.type}]` : "";
      const rangeSuffix =
        bill.startMonth && bill.endMonth
          ? ` [${bill.startMonth} – ${bill.endMonth}]`
          : bill.endMonth
            ? ` until ${bill.endMonth}`
            : "";
      return `- ${bill.name} ${fmt(bill.amount)} due ${bill.dueDay || "1"}${walletTag(bill.wallet)}${typeSuffix}${rangeSuffix}`;
    });
    counts.bills = lines.length;
    blocks.push(["Bills:", ...lines].join("\n"));
  }

  const inflows = data.library?.receivables ?? [];
  if (include("inflows") && inflows.length > 0) {
    const lines = inflows.map(rec => {
      const amountPart = rec.amountUnspecified
        ? "(amount TBD)"
        : fmt(rec.amount);
      const schedulePart =
        rec.frequency === "Monthly"
          ? " monthly"
          : rec.frequency === "Bi-monthly"
            ? " bi-monthly"
            : rec.frequency === "By Date" && rec.date
              ? ` ${rec.date}`
              : "";
      return `- ${rec.name} ${amountPart}${schedulePart}${walletTag(rec.wallet)}`;
    });
    counts.inflows = lines.length;
    blocks.push(["Inflows:", ...lines].join("\n"));
  }

  const gigs = data.library?.shoots ?? [];
  if (include("gigs") && gigs.length > 0) {
    const lines = gigs.map(gig => {
      const box = gig.completed ? "[x]" : "[ ]";
      const parts = [gig.title];
      if (gig.date) parts.push(gig.date);
      if (gig.category) parts.push(gig.category);
      parts.push(gig.status || "Confirmed");
      return `- ${box} ${parts.join(" · ")}`;
    });
    counts.gigs = lines.length;
    blocks.push(["Gigs & Tasks:", ...lines].join("\n"));
  }

  const expenses = data.library?.expenses ?? [];
  if (include("expenses") && expenses.length > 0) {
    const grouped = new Map<string, typeof expenses>();
    for (const exp of expenses) {
      const key = exp.date || "Undated";
      const list = grouped.get(key);
      if (list) list.push(exp);
      else grouped.set(key, [exp]);
    }
    const sortedDates = [...grouped.keys()].sort((a, b) => b.localeCompare(a));
    const lines: string[] = ["Expenses:"];
    for (const dateKey of sortedDates) {
      if (dateKey !== "Undated") lines.push(dateKey);
      for (const exp of grouped.get(dateKey) ?? []) {
        const catSuffix = (NOTE_EXPENSE_CATEGORIES as readonly string[]).includes(exp.category)
          ? ` [${exp.category}]`
          : "";
        lines.push(`- ${exp.merchant} ${fmt(exp.amount)}${walletTag(exp.wallet)}${catSuffix}`);
      }
    }
    counts.expenses = expenses.length;
    blocks.push(lines.join("\n"));
  }

  const totalItems =
    counts.wallets + counts.bills + counts.inflows + counts.gigs + counts.expenses;

  return {
    text: blocks.join("\n\n"),
    counts,
    totalItems,
  };
}
