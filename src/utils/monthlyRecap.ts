import type { UnifiedFinanceData } from "../types/finance";
import { getAdjacentMonth, parseMonthKey } from "./dateHelpers";
import { readBudgetSpending } from "./budgeting";
import { readInflowIncome } from "./inflowIncome";
import { roundMoney } from "./currency";
import { transactionDay } from "./transactionDates";

export interface MonthlyRecapCategory {
  name: string;
  amount: number;
  percent: number;
}

export interface MonthlyRecapExpenseItem {
  id: string;
  merchant: string;
  amount: number;
  category: string;
  date: string;
  walletLabel: string;
}

export interface MonthlyRecapBillItem {
  id: string;
  name: string;
  amount: number;
}

export interface MonthlyRecapSourceItem {
  name: string;
  amount: number;
  category?: string;
}

export interface MonthlyRecapWalletItem {
  walletId: string;
  label: string;
  amount: number;
  percent: number;
}

export interface MonthlyRecap {
  month: string;
  priorMonth: string;
  daysInMonth: number;
  totalSpent: number;
  priorSpent: number;
  spendingDelta: number | null;
  spendingDeltaPercent: number | null;
  dailyAverageSpent: number;
  incomeReceived: number;
  priorIncome: number;
  incomeDeltaPercent: number | null;
  netFlow: number;
  savingsRate: number | null;
  billsSettled: number;
  billsSettledTotal: number;
  settledBills: MonthlyRecapBillItem[];
  topCategory: { name: string; amount: number } | null;
  categories: MonthlyRecapCategory[];
  expenseCount: number;
  topExpenses: MonthlyRecapExpenseItem[];
  mostFrequentMerchant: { name: string; count: number; total: number } | null;
  busiestDay: { date: string; label: string; amount: number } | null;
  incomeSources: MonthlyRecapSourceItem[];
  walletOutflows: MonthlyRecapWalletItem[];
  gigsCompleted: number;
  completedGigTitles: string[];
}

const DISMISSED_RECAP_KEY = "ft_dismissed_recap_v1";

function readDismissedRecapMonths(): string[] {
  try {
    const raw = localStorage.getItem(DISMISSED_RECAP_KEY);
    if (!raw) return [];
    if (raw.startsWith("[")) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        : [];
    }
    return [raw];
  } catch {
    return [];
  }
}

export function readDismissedRecapMonth(): string | null {
  const months = readDismissedRecapMonths();
  return months.length > 0 ? months[months.length - 1] : null;
}

export function isRecapMonthDismissed(month: string): boolean {
  return readDismissedRecapMonths().includes(month);
}

export function dismissRecapMonth(month: string): void {
  try {
    const existing = readDismissedRecapMonths();
    const next = existing.includes(month) ? existing : [...existing.slice(-23), month];
    localStorage.setItem(DISMISSED_RECAP_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function resolveWalletLabel(data: UnifiedFinanceData, walletId?: string | null): string {
  if (!walletId) return "Unassigned";
  return (
    data.settings?.customWallets?.find(w => w.id === walletId)?.label ??
    data.settings?.archivedWallets?.find(w => w.id === walletId)?.label ??
    data.settings?.walletLabels?.[walletId] ??
    walletId
  );
}

function formatShortCalendarDay(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function buildMonthlyRecap(
  data: UnifiedFinanceData,
  selectedMonth: string
): MonthlyRecap | null {
  const month = getAdjacentMonth(selectedMonth, -1);
  const priorMonth = getAdjacentMonth(month, -1);

  const parsedMonth = parseMonthKey(month);
  const year = parsedMonth.getFullYear();
  const monthIndex = parsedMonth.getMonth();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, "0")}-`;

  const spending = readBudgetSpending(data, month);
  const priorSpending = readBudgetSpending(data, priorMonth);
  const income = readInflowIncome(data, month);
  const priorIncomeReport = readInflowIncome(data, priorMonth);
  const billsPaidIds = Array.isArray(data.logs?.[month]?.billsPaid)
    ? Array.from(new Set(data.logs[month].billsPaid))
    : [];
  const billsSettled = billsPaidIds.length;

  if (spending.spent <= 0 && income.actual <= 0 && billsSettled === 0) {
    return null;
  }

  const allCategories = Object.entries(spending.byCategory)
    .filter(([, amount]) => amount > 0)
    .sort(([, a], [, b]) => b - a);
  const everydayCategories = allCategories.filter(
    ([name]) => name !== "Commitments" && name !== "Transfer fees"
  );
  const topEntry = everydayCategories[0] ?? allCategories[0] ?? null;

  const categories: MonthlyRecapCategory[] = allCategories.map(([name, amount]) => ({
    name,
    amount,
    percent: spending.spent > 0 ? Math.round((amount / spending.spent) * 100) : 0,
  }));

  const hasPriorComparison = priorSpending.spent > 0 && spending.spent > 0;
  const spendingDelta = hasPriorComparison
    ? roundMoney(spending.spent - priorSpending.spent)
    : null;
  const spendingDeltaPercent = hasPriorComparison
    ? Math.round(((spending.spent - priorSpending.spent) / priorSpending.spent) * 100)
    : null;

  const hasPriorIncome = priorIncomeReport.actual > 0 && income.actual > 0;
  const incomeDeltaPercent = hasPriorIncome
    ? Math.round(((income.actual - priorIncomeReport.actual) / priorIncomeReport.actual) * 100)
    : null;

  const netFlow = roundMoney(income.actual - spending.spent);
  const savingsRate =
    income.actual > 0 ? Math.round((netFlow / income.actual) * 100) : null;
  const dailyAverageSpent = daysInMonth > 0 ? roundMoney(spending.spent / daysInMonth) : 0;

  // Expenses in month
  const expenseCounts = new Map<string, number>();
  for (const exp of data.library.expenses ?? []) {
    if (exp?.id) expenseCounts.set(exp.id, (expenseCounts.get(exp.id) ?? 0) + 1);
  }
  const monthExpenses = (data.library.expenses ?? []).filter(
    exp =>
      exp?.id &&
      expenseCounts.get(exp.id) === 1 &&
      typeof exp.amount === "number" &&
      Number.isFinite(exp.amount) &&
      exp.amount > 0 &&
      typeof exp.date === "string" &&
      transactionDay(exp.date).startsWith(monthPrefix)
  );

  const topExpenses: MonthlyRecapExpenseItem[] = [...monthExpenses]
    .sort((a, b) => b.amount - a.amount || b.date.localeCompare(a.date))
    .slice(0, 5)
    .map(exp => ({
      id: exp.id,
      merchant: exp.merchant || "Expense",
      amount: roundMoney(exp.amount),
      category: exp.category || "Other",
      date: transactionDay(exp.date),
      walletLabel: resolveWalletLabel(data, exp.wallet),
    }));

  // Most frequent merchant (2+ visits)
  const merchantStats = new Map<string, { name: string; count: number; total: number }>();
  for (const exp of monthExpenses) {
    const clean = (exp.merchant || "").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    const prev = merchantStats.get(key);
    if (prev) {
      prev.count += 1;
      prev.total = roundMoney(prev.total + exp.amount);
    } else {
      merchantStats.set(key, { name: clean, count: 1, total: roundMoney(exp.amount) });
    }
  }
  const frequentCandidates = Array.from(merchantStats.values())
    .filter(item => item.count >= 2)
    .sort((a, b) => b.count - a.count || b.total - a.total);
  const mostFrequentMerchant = frequentCandidates[0] ?? null;

  // Busiest spending day
  let busiestDay: { date: string; label: string; amount: number } | null = null;
  for (const [day, info] of Object.entries(spending.byDay)) {
    if (info.spent > 0 && (!busiestDay || info.spent > busiestDay.amount)) {
      busiestDay = {
        date: day,
        label: formatShortCalendarDay(day),
        amount: roundMoney(info.spent),
      };
    }
  }

  // Settled bills breakdown
  const billsById = new Map((data.library.bills ?? []).map(b => [b.id, b]));
  const monthLog = data.logs?.[month];
  const settledBills: MonthlyRecapBillItem[] = billsPaidIds
    .map(billId => {
      const bill = billsById.get(billId);
      const settlements = (monthLog?.billSettlements?.[billId] ?? []).filter(s => !s.reversedAt);
      const settledAmt = settlements.length > 0
        ? roundMoney(settlements.reduce((sum, s) => sum + (Number.isFinite(s.amount) ? s.amount : 0), 0))
        : roundMoney(monthLog?.billOverrides?.[billId] ?? bill?.amount ?? 0);
      return {
        id: billId,
        name: bill?.name ?? "Commitment",
        amount: settledAmt,
      };
    })
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  const billsSettledTotal = roundMoney(
    settledBills.reduce((sum, item) => sum + item.amount, 0)
  );

  // Income sources breakdown
  const incomeMap = new Map<string, { name: string; amount: number; category?: string }>();
  const addIncomeSource = (name: string, amount: number, category?: string) => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const key = name.trim().toLowerCase();
    const prev = incomeMap.get(key);
    if (prev) {
      prev.amount = roundMoney(prev.amount + amount);
    } else {
      incomeMap.set(key, { name: name.trim() || "Income", amount: roundMoney(amount), category });
    }
  };
  const recsById = new Map((data.library.receivables ?? []).map(r => [r.id, r]));
  const accountedRecIds = new Set<string>();
  for (const log of Object.values(data.logs ?? {})) {
    if (!log || typeof log !== "object") continue;
    for (const [recId, rows] of Object.entries(log.receivableSettlements ?? {})) {
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        if (!row || row.reversedAt || typeof row.amount !== "number" || row.amount <= 0) continue;
        const day = typeof row.receivedAt === "string" ? transactionDay(row.receivedAt) : "";
        if (!day.startsWith(monthPrefix)) continue;
        const rec = recsById.get(recId);
        addIncomeSource(rec?.name ?? "Inflow", row.amount, rec?.category);
        accountedRecIds.add(recId);
      }
    }
  }
  if (monthLog?.recsCollected) {
    for (const [recId, state] of Object.entries(monthLog.recsCollected)) {
      if (accountedRecIds.has(recId)) continue;
      if (state && typeof state.amountReceived === "number" && state.amountReceived > 0) {
        const rec = recsById.get(recId);
        addIncomeSource(rec?.name ?? "Inflow", state.amountReceived, rec?.category);
      }
    }
  }
  for (const tx of data.library.manualTransactions ?? []) {
    if (
      tx?.type === "income" &&
      typeof tx.amount === "number" &&
      tx.amount > 0 &&
      typeof tx.date === "string" &&
      transactionDay(tx.date).startsWith(monthPrefix)
    ) {
      addIncomeSource(tx.title || "Manual Income", tx.amount, tx.category);
    }
  }
  const incomeSources = Array.from(incomeMap.values()).sort((a, b) => b.amount - a.amount);

  // Wallet spending distribution
  const walletTotals = new Map<string, number>();
  const addWalletOutflow = (walletId: string | null | undefined, amount: number) => {
    if (!walletId || !Number.isFinite(amount) || amount <= 0) return;
    walletTotals.set(walletId, roundMoney((walletTotals.get(walletId) ?? 0) + amount));
  };
  for (const exp of monthExpenses) {
    addWalletOutflow(exp.wallet, exp.amount);
  }
  for (const tx of data.library.manualTransactions ?? []) {
    if (!tx || typeof tx.date !== "string" || !transactionDay(tx.date).startsWith(monthPrefix)) continue;
    if (tx.type === "expense" && typeof tx.amount === "number" && tx.amount > 0) {
      addWalletOutflow(tx.wallet, tx.amount);
    } else if (tx.type === "transfer" && typeof tx.transferFee === "number" && tx.transferFee > 0) {
      addWalletOutflow(tx.wallet, tx.transferFee);
    }
  }
  for (const log of Object.values(data.logs ?? {})) {
    if (!log || typeof log !== "object") continue;
    for (const rows of Object.values(log.billSettlements ?? {})) {
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        if (!row || row.reversedAt || typeof row.amount !== "number" || row.amount <= 0) continue;
        const day = typeof row.paidAt === "string" ? transactionDay(row.paidAt) : "";
        if (day.startsWith(monthPrefix)) {
          addWalletOutflow(row.wallet, row.amount);
        }
      }
    }
  }
  const totalWalletOutflow = Array.from(walletTotals.values()).reduce((sum, v) => sum + v, 0);
  const walletOutflows: MonthlyRecapWalletItem[] = Array.from(walletTotals.entries())
    .map(([walletId, amount]) => ({
      walletId,
      label: resolveWalletLabel(data, walletId),
      amount,
      percent: totalWalletOutflow > 0 ? Math.round((amount / totalWalletOutflow) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));

  // Gigs / Tasks completed in month
  const completedGigs = (data.library.shoots ?? []).filter(shoot => {
    if (!shoot.completed) return false;
    if (shoot.completedMonth) return shoot.completedMonth === month;
    return typeof shoot.date === "string" && transactionDay(shoot.date).startsWith(monthPrefix);
  });

  return {
    month,
    priorMonth,
    daysInMonth,
    totalSpent: spending.spent,
    priorSpent: priorSpending.spent,
    spendingDelta,
    spendingDeltaPercent,
    dailyAverageSpent,
    incomeReceived: income.actual,
    priorIncome: priorIncomeReport.actual,
    incomeDeltaPercent,
    netFlow,
    savingsRate,
    billsSettled,
    billsSettledTotal,
    settledBills,
    topCategory: topEntry ? { name: topEntry[0], amount: topEntry[1] } : null,
    categories,
    expenseCount: monthExpenses.length,
    topExpenses,
    mostFrequentMerchant,
    busiestDay,
    incomeSources,
    walletOutflows,
    gigsCompleted: completedGigs.length,
    completedGigTitles: completedGigs.map(s => s.title),
  };
}
