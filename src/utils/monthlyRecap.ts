import type { UnifiedFinanceData } from "../types/finance";
import { MONTH_LIST } from "../constants/config";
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

export interface MonthlyRecapGigItem {
  id: string;
  title: string;
  category?: string;
  date?: string;
  completedMonth?: string;
}

export interface MonthlyRecapMerchantVisit {
  id: string;
  date: string;
  amount: number;
  category: string;
  walletLabel: string;
}

export interface MonthlyRecapMerchantStat {
  name: string;
  count: number;
  total: number;
  visits: MonthlyRecapMerchantVisit[];
}

export interface MonthlyRecapDayItem {
  id: string;
  title: string;
  category: string;
  amount: number;
  walletLabel: string;
  kind: "expense" | "bill" | "adjustment" | "fee";
}

export interface MonthlyRecapSpendingDay {
  date: string;
  label: string;
  amount: number;
}

export interface MonthlyRecapTrendPoint {
  month: string;
  monthShort: string;
  spent: number;
  income: number;
}

export type YearRecapAvailability = "full" | "ytd" | "locked";

export interface MonthlyRecap {
  scope: "month" | "year";
  isYearToDate?: boolean;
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
  mostFrequentMerchant: MonthlyRecapMerchantStat | null;
  frequentMerchants: MonthlyRecapMerchantStat[];
  busiestDay: MonthlyRecapSpendingDay | null;
  busiestDayItems: MonthlyRecapDayItem[];
  topSpendingDays: MonthlyRecapSpendingDay[];
  incomeSources: MonthlyRecapSourceItem[];
  walletOutflows: MonthlyRecapWalletItem[];
  gigsCompleted: number;
  completedGigTitles: string[];
  completedGigs: MonthlyRecapGigItem[];
  monthlyTrend?: MonthlyRecapTrendPoint[];
  highestSpendMonth?: { month: string; amount: number } | null;
  lowestSpendMonth?: { month: string; amount: number } | null;
}

const DISMISSED_RECAP_KEY = "ft_dismissed_recap_v1";
const DISMISSED_YEAR_RECAP_KEY = "ft_dismissed_year_recap_v2";

function readDismissedList(storageKey: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey);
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

function appendDismissedValue(storageKey: string, value: string): void {
  try {
    const existing = readDismissedList(storageKey);
    const next = existing.includes(value) ? existing : [...existing.slice(-23), value];
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

export function readDismissedRecapMonth(): string | null {
  const months = readDismissedList(DISMISSED_RECAP_KEY);
  return months.length > 0 ? months[months.length - 1] : null;
}

export function isRecapMonthDismissed(month: string): boolean {
  return readDismissedList(DISMISSED_RECAP_KEY).includes(month);
}

export function dismissRecapMonth(month: string): void {
  appendDismissedValue(DISMISSED_RECAP_KEY, month);
}

export function isYearRecapDismissed(year: string): boolean {
  return readDismissedList(DISMISSED_YEAR_RECAP_KEY).includes(year);
}

export function dismissYearRecap(year: string): void {
  appendDismissedValue(DISMISSED_YEAR_RECAP_KEY, year);
}

export function resolveYearRecapAvailability(
  yearStr: string,
  referenceDate: Date = new Date()
): YearRecapAvailability {
  const targetYear = Number(yearStr);
  if (!Number.isInteger(targetYear) || targetYear < 2000 || targetYear > 2100) {
    return "locked";
  }
  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth(); // 0 = Jan, 11 = Dec
  if (targetYear < refYear) return "full";
  if (targetYear === refYear) return refMonth === 11 ? "full" : "ytd";
  return "locked";
}

function resolveWalletLabel(data: UnifiedFinanceData, walletId?: string | null): string {
  if (!walletId) return "Unassigned";
  return (
    data.settings?.customWallets?.find(w => w.id === walletId)?.label ??
    data.settings?.archivedWallets?.find(w => w.id === walletId)?.label ??
    data.library?.creditCards?.find(c => c.id === walletId)?.label ??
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

interface PeriodBuildParams {
  scope: "month" | "year";
  isYearToDate?: boolean;
  periodLabel: string;
  priorLabel: string;
  datePrefix: string;
  monthKeys: string[];
  daysInPeriod: number;
  totalSpent: number;
  priorSpent: number;
  byCategory: Record<string, number>;
  byDay: Record<string, { spent: number; commitments: number }>;
  incomeReceived: number;
  priorIncome: number;
  monthlyTrend?: MonthlyRecapTrendPoint[];
}

function buildRecapForPeriod(
  data: UnifiedFinanceData,
  params: PeriodBuildParams
): MonthlyRecap | null {
  const {
    scope,
    isYearToDate = false,
    periodLabel,
    priorLabel,
    datePrefix,
    monthKeys,
    daysInPeriod,
    totalSpent,
    priorSpent,
    byCategory,
    byDay,
    incomeReceived,
    priorIncome,
    monthlyTrend,
  } = params;

  const monthKeySet = new Set(monthKeys);
  const billsById = new Map((data.library.bills ?? []).map(b => [b.id, b]));

  // Aggregate settled bills across the period
  let billsSettled = 0;
  const settledBillMap = new Map<string, { id: string; name: string; amount: number }>();
  for (const mk of monthKeys) {
    const monthLog = data.logs?.[mk];
    const paidIds = Array.isArray(monthLog?.billsPaid) ? Array.from(new Set(monthLog.billsPaid)) : [];
    billsSettled += paidIds.length;
    for (const billId of paidIds) {
      const bill = billsById.get(billId);
      const settlements = (monthLog?.billSettlements?.[billId] ?? []).filter(s => !s.reversedAt);
      const settledAmt = settlements.length > 0
        ? roundMoney(settlements.reduce((sum, s) => sum + (Number.isFinite(s.amount) ? s.amount : 0), 0))
        : roundMoney(monthLog?.billOverrides?.[billId] ?? bill?.amount ?? 0);
      const prev = settledBillMap.get(billId);
      if (prev) {
        prev.amount = roundMoney(prev.amount + settledAmt);
      } else {
        settledBillMap.set(billId, {
          id: billId,
          name: bill?.name ?? "Commitment",
          amount: settledAmt,
        });
      }
    }
  }

  // Completed gigs in period
  const completedGigs: MonthlyRecapGigItem[] = (data.library.shoots ?? [])
    .filter(shoot => {
      if (!shoot.completed) return false;
      if (shoot.completedMonth) return monthKeySet.has(shoot.completedMonth);
      return typeof shoot.date === "string" && transactionDay(shoot.date).startsWith(datePrefix);
    })
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.title.localeCompare(b.title))
    .map(shoot => ({
      id: shoot.id,
      title: shoot.title,
      category: shoot.category,
      date: shoot.date ? transactionDay(shoot.date) || shoot.date : undefined,
      completedMonth: shoot.completedMonth,
    }));

  if (totalSpent <= 0 && incomeReceived <= 0 && billsSettled === 0 && completedGigs.length === 0) {
    return null;
  }

  const allCategories = Object.entries(byCategory)
    .filter(([, amount]) => amount > 0)
    .sort(([, a], [, b]) => b - a);
  const everydayCategories = allCategories.filter(
    ([name]) => name !== "Commitments" && name !== "Transfer fees"
  );
  const topEntry = everydayCategories[0] ?? allCategories[0] ?? null;

  const categories: MonthlyRecapCategory[] = allCategories.map(([name, amount]) => ({
    name,
    amount,
    percent: totalSpent > 0 ? Math.round((amount / totalSpent) * 100) : 0,
  }));

  const hasPriorComparison = priorSpent > 0 && totalSpent > 0;
  const spendingDelta = hasPriorComparison
    ? roundMoney(totalSpent - priorSpent)
    : null;
  const spendingDeltaPercent = hasPriorComparison
    ? Math.round(((totalSpent - priorSpent) / priorSpent) * 100)
    : null;

  const hasPriorIncome = priorIncome > 0 && incomeReceived > 0;
  const incomeDeltaPercent = hasPriorIncome
    ? Math.round(((incomeReceived - priorIncome) / priorIncome) * 100)
    : null;

  const netFlow = roundMoney(incomeReceived - totalSpent);
  const savingsRate =
    incomeReceived > 0 ? Math.round((netFlow / incomeReceived) * 100) : null;
  const dailyAverageSpent = daysInPeriod > 0 ? roundMoney(totalSpent / daysInPeriod) : 0;

  // Unique expenses in period
  const expenseCounts = new Map<string, number>();
  for (const exp of data.library.expenses ?? []) {
    if (exp?.id) expenseCounts.set(exp.id, (expenseCounts.get(exp.id) ?? 0) + 1);
  }
  const periodExpenses = (data.library.expenses ?? []).filter(
    exp =>
      exp?.id &&
      expenseCounts.get(exp.id) === 1 &&
      typeof exp.amount === "number" &&
      Number.isFinite(exp.amount) &&
      exp.amount > 0 &&
      typeof exp.date === "string" &&
      transactionDay(exp.date).startsWith(datePrefix)
  );

  const topExpenses: MonthlyRecapExpenseItem[] = [...periodExpenses]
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

  // Frequent merchants (2+ visits) with full visit details
  const merchantStats = new Map<string, MonthlyRecapMerchantStat>();
  for (const exp of periodExpenses) {
    const clean = (exp.merchant || "").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    const visit: MonthlyRecapMerchantVisit = {
      id: exp.id,
      date: transactionDay(exp.date),
      amount: roundMoney(exp.amount),
      category: exp.category || "Other",
      walletLabel: resolveWalletLabel(data, exp.wallet),
    };
    const prev = merchantStats.get(key);
    if (prev) {
      prev.count += 1;
      prev.total = roundMoney(prev.total + exp.amount);
      prev.visits.push(visit);
    } else {
      merchantStats.set(key, {
        name: clean,
        count: 1,
        total: roundMoney(exp.amount),
        visits: [visit],
      });
    }
  }
  const frequentMerchants = Array.from(merchantStats.values())
    .filter(item => item.count >= 2)
    .map(item => ({
      ...item,
      visits: [...item.visits].sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount),
    }))
    .sort((a, b) => b.count - a.count || b.total - a.total)
    .slice(0, 10);
  const mostFrequentMerchant = frequentMerchants[0] ?? null;

  // Spending days ranked
  const topSpendingDays: MonthlyRecapSpendingDay[] = Object.entries(byDay)
    .filter(([, info]) => info.spent > 0)
    .map(([day, info]) => ({
      date: day,
      label: formatShortCalendarDay(day),
      amount: roundMoney(info.spent),
    }))
    .sort((a, b) => b.amount - a.amount || b.date.localeCompare(a.date))
    .slice(0, 5);
  const busiestDay = topSpendingDays[0] ?? null;

  // Line items on the busiest spending day
  const busiestDayItems: MonthlyRecapDayItem[] = [];
  if (busiestDay) {
    const targetDay = busiestDay.date;
    for (const exp of periodExpenses) {
      if (transactionDay(exp.date) !== targetDay) continue;
      busiestDayItems.push({
        id: exp.id,
        title: exp.merchant || "Expense",
        category: exp.category || "Other",
        amount: roundMoney(exp.amount),
        walletLabel: resolveWalletLabel(data, exp.wallet),
        kind: "expense",
      });
    }
    for (const tx of data.library.manualTransactions ?? []) {
      if (!tx || typeof tx.date !== "string" || transactionDay(tx.date) !== targetDay) continue;
      if (tx.type === "expense" && typeof tx.amount === "number" && tx.amount > 0) {
        busiestDayItems.push({
          id: tx.id,
          title: tx.title || "Manual Expense",
          category: tx.category || "Other",
          amount: roundMoney(tx.amount),
          walletLabel: resolveWalletLabel(data, tx.wallet),
          kind: tx.id.startsWith("mt_adj_") ? "adjustment" : "expense",
        });
      } else if (tx.type === "transfer" && typeof tx.transferFee === "number" && tx.transferFee > 0) {
        busiestDayItems.push({
          id: `${tx.id}-fee`,
          title: tx.title ? `${tx.title} (Fee)` : "Transfer fee",
          category: "Transfer fees",
          amount: roundMoney(tx.transferFee),
          walletLabel: resolveWalletLabel(data, tx.wallet),
          kind: "fee",
        });
      }
    }
    for (const log of Object.values(data.logs ?? {})) {
      if (!log || typeof log !== "object") continue;
      for (const [billId, rows] of Object.entries(log.billSettlements ?? {})) {
        if (!Array.isArray(rows)) continue;
        const bill = billsById.get(billId);
        for (const row of rows) {
          if (!row || row.reversedAt || typeof row.amount !== "number" || row.amount <= 0) continue;
          const paidDay = typeof row.paidAt === "string" ? transactionDay(row.paidAt) : "";
          if (paidDay !== targetDay) continue;
          busiestDayItems.push({
            id: row.id || `${billId}-${paidDay}`,
            title: bill?.name ?? "Commitment",
            category: "Commitments",
            amount: roundMoney(row.amount),
            walletLabel: resolveWalletLabel(data, row.wallet),
            kind: "bill",
          });
        }
      }
    }
    busiestDayItems.sort((a, b) => b.amount - a.amount || a.title.localeCompare(b.title));
  }

  const settledBills = Array.from(settledBillMap.values())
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
  const accountedMonthRecKeys = new Set<string>();
  for (const [bucket, log] of Object.entries(data.logs ?? {})) {
    if (!log || typeof log !== "object") continue;
    for (const [recId, rows] of Object.entries(log.receivableSettlements ?? {})) {
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        if (!row || row.reversedAt || typeof row.amount !== "number" || row.amount <= 0) continue;
        const day = typeof row.receivedAt === "string" ? transactionDay(row.receivedAt) : "";
        if (!day.startsWith(datePrefix)) continue;
        const rec = recsById.get(recId);
        addIncomeSource(rec?.name ?? "Inflow", row.amount, rec?.category);
        accountedMonthRecKeys.add(`${bucket}|${recId}`);
      }
    }
  }
  for (const mk of monthKeys) {
    const mLog = data.logs?.[mk];
    if (!mLog?.recsCollected) continue;
    for (const [recId, state] of Object.entries(mLog.recsCollected)) {
      if (accountedMonthRecKeys.has(`${mk}|${recId}`)) continue;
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
      transactionDay(tx.date).startsWith(datePrefix)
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
  for (const exp of periodExpenses) {
    addWalletOutflow(exp.wallet, exp.amount);
  }
  for (const tx of data.library.manualTransactions ?? []) {
    if (!tx || typeof tx.date !== "string" || !transactionDay(tx.date).startsWith(datePrefix)) continue;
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
        if (day.startsWith(datePrefix)) {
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

  // Highest & lowest active spending months (for yearly recaps)
  let highestSpendMonth: { month: string; amount: number } | null = null;
  let lowestSpendMonth: { month: string; amount: number } | null = null;
  if (monthlyTrend && monthlyTrend.length > 0) {
    const activeMonths = monthlyTrend.filter(m => m.spent > 0);
    if (activeMonths.length > 0) {
      const sorted = [...activeMonths].sort((a, b) => b.spent - a.spent);
      highestSpendMonth = { month: sorted[0].month, amount: sorted[0].spent };
      lowestSpendMonth = { month: sorted[sorted.length - 1].month, amount: sorted[sorted.length - 1].spent };
    }
  }

  return {
    scope,
    ...(isYearToDate ? { isYearToDate: true } : {}),
    month: periodLabel,
    priorMonth: priorLabel,
    daysInMonth: daysInPeriod,
    totalSpent,
    priorSpent,
    spendingDelta,
    spendingDeltaPercent,
    dailyAverageSpent,
    incomeReceived,
    priorIncome,
    incomeDeltaPercent,
    netFlow,
    savingsRate,
    billsSettled,
    billsSettledTotal,
    settledBills,
    topCategory: topEntry ? { name: topEntry[0], amount: topEntry[1] } : null,
    categories,
    expenseCount: periodExpenses.length,
    topExpenses,
    mostFrequentMerchant,
    frequentMerchants,
    busiestDay,
    busiestDayItems,
    topSpendingDays,
    incomeSources,
    walletOutflows,
    gigsCompleted: completedGigs.length,
    completedGigTitles: completedGigs.map(s => s.title),
    completedGigs,
    ...(monthlyTrend ? { monthlyTrend, highestSpendMonth, lowestSpendMonth } : {}),
  };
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

  return buildRecapForPeriod(data, {
    scope: "month",
    periodLabel: month,
    priorLabel: priorMonth,
    datePrefix: monthPrefix,
    monthKeys: [month],
    daysInPeriod: daysInMonth,
    totalSpent: spending.spent,
    priorSpent: priorSpending.spent,
    byCategory: spending.byCategory,
    byDay: spending.byDay,
    incomeReceived: income.actual,
    priorIncome: priorIncomeReport.actual,
  });
}

export function buildYearlyRecap(
  data: UnifiedFinanceData,
  yearStr: string,
  options?: { referenceDate?: Date; allowYearToDate?: boolean }
): MonthlyRecap | null {
  const yearNum = Number(yearStr);
  if (!Number.isInteger(yearNum) || yearNum < 2000 || yearNum > 2100) return null;

  const referenceDate = options?.referenceDate ?? new Date();
  const availability = resolveYearRecapAvailability(yearStr, referenceDate);
  if (availability === "locked") return null;
  if (availability === "ytd" && !options?.allowYearToDate) return null;

  const isYearToDate = availability === "ytd";
  const priorYearStr = String(yearNum - 1);
  const isLeap = (yearNum % 4 === 0 && yearNum % 100 !== 0) || yearNum % 400 === 0;
  const daysInYear = isLeap ? 366 : 365;
  const elapsedDays = isYearToDate
    ? Math.max(
        1,
        Math.min(
          daysInYear,
          Math.floor(
            (Date.UTC(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate()) -
              Date.UTC(yearNum, 0, 1)) /
              86400000
          ) + 1
        )
      )
    : daysInYear;
  const maxMonthIndex = isYearToDate ? referenceDate.getMonth() : 11;

  const activeMonths = MONTH_LIST.slice(0, maxMonthIndex + 1);
  const monthKeys = activeMonths.map(m => `${m} ${yearStr}`);
  const byCategory: Record<string, number> = {};
  const byDay: Record<string, { spent: number; commitments: number }> = {};
  let totalSpent = 0;
  let priorSpent = 0;
  const monthlyTrend: MonthlyRecapTrendPoint[] = [];

  for (let i = 0; i < MONTH_LIST.length; i++) {
    const monthName = MONTH_LIST[i];
    if (i > maxMonthIndex) {
      monthlyTrend.push({
        month: monthName,
        monthShort: monthName.slice(0, 3),
        spent: 0,
        income: 0,
      });
      continue;
    }

    const mk = `${monthName} ${yearStr}`;
    const priorMk = `${monthName} ${priorYearStr}`;
    const mSpend = readBudgetSpending(data, mk);
    const pSpend = isYearToDate ? { spent: 0 } : readBudgetSpending(data, priorMk);
    const mIncome = readInflowIncome(data, mk);

    totalSpent = roundMoney(totalSpent + mSpend.spent);
    priorSpent = roundMoney(priorSpent + pSpend.spent);
    monthlyTrend.push({
      month: monthName,
      monthShort: monthName.slice(0, 3),
      spent: mSpend.spent,
      income: mIncome.actual,
    });

    for (const [cat, amount] of Object.entries(mSpend.byCategory)) {
      if (amount > 0) {
        byCategory[cat] = roundMoney((byCategory[cat] ?? 0) + amount);
      }
    }
    for (const [day, info] of Object.entries(mSpend.byDay)) {
      const existing = byDay[day];
      if (existing) {
        byDay[day] = {
          spent: roundMoney(existing.spent + info.spent),
          commitments: roundMoney(existing.commitments + info.commitments),
        };
      } else {
        byDay[day] = { ...info };
      }
    }
  }

  const income = isYearToDate
    ? { actual: roundMoney(monthlyTrend.reduce((sum, m) => sum + m.income, 0)) }
    : readInflowIncome(data, yearStr);
  const priorIncomeReport = isYearToDate ? { actual: 0 } : readInflowIncome(data, priorYearStr);

  return buildRecapForPeriod(data, {
    scope: "year",
    isYearToDate,
    periodLabel: yearStr,
    priorLabel: priorYearStr,
    datePrefix: `${yearStr}-`,
    monthKeys,
    daysInPeriod: elapsedDays,
    totalSpent,
    priorSpent,
    byCategory,
    byDay,
    incomeReceived: income.actual,
    priorIncome: priorIncomeReport.actual,
    monthlyTrend,
  });
}
