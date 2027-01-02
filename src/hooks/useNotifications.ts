import { readIncomeReminders } from "../utils/incomeReminders";
import { isInflowMonth } from "../utils/noDateInflows";
import { useMemo, useState, useEffect } from "react";
import { AppNotification, UnifiedFinanceData } from "../types/finance";
import { formatCompactMoney } from "../utils/currency";
import { getMonthKey, parseMonthKey, parseDateKey, getMonthRange } from "../utils/dateHelpers";
import { computeCreditCardTotals } from "../utils/creditCards";
import { transactionDay, transactionTimestamp } from "../utils/transactionDates";
import { getFinanceAuth } from "../utils/financeAuth";
import {
  evaluateShortcutMeta,
  readStoredShortcutMeta,
  SHORTCUT_META_EVENT,
  SHORTCUT_META_KEY,
  SHORTCUT_UPDATE_NOTIFICATION_ID,
  type StoredShortcutMeta,
} from "../utils/shortcutMeta";

export function calculateDaysUntil(
  dueDay: string | number,
  targetMonthKey: string,
  today: Date = new Date()
): number {
  const d = typeof dueDay === "string" ? parseInt(dueDay, 10) : dueDay;
  if (!d || isNaN(d)) return 999;

  const targetDate = parseMonthKey(targetMonthKey);
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const year = targetDate.getFullYear();
  const month = targetDate.getMonth();
  const lastDay = new Date(year, month + 1, 0).getDate();
  const actualDay = Math.min(d, lastDay);
  const dueDateMidnight = new Date(year, month, actualDay);

  const diffMs = dueDateMidnight.getTime() - todayMidnight.getTime();
  const msPerDay = 1000 * 60 * 60 * 24;

  const days = Math.round(diffMs / msPerDay);
  return Object.is(days, -0) ? 0 : days;
}

export const NOTIFICATION_GROUPING_THRESHOLD = 3;

export function deriveNotifications(
  globalData: UnifiedFinanceData,
  currentDate: Date = new Date(),
  shortcutMeta?: StoredShortcutMeta | null
): AppNotification[] {
  const derived: AppNotification[] = [];
  const fmtMoney = (value: number) =>
    formatCompactMoney(value, {
      currency: globalData.settings?.currency,
      locale: globalData.settings?.locale,
    });
  const dismissed = globalData.settings?.dismissedNotifications || {};
  const todayMidnight = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate());
  const currentRealMonthKey = getMonthKey(currentDate);
  const currentRealMonthDate = parseMonthKey(currentRealMonthKey);

  // 1. Overdue & Upcoming Commitments (Bills)
  const overdueBills: AppNotification[] = [];
  const upcomingBills: AppNotification[] = [];

  (globalData.library?.bills || []).forEach(b => {
    const startMonth = b.startMonth || currentRealMonthKey;
    if (currentRealMonthDate < parseMonthKey(startMonth)) return;
    if (b.type === "Loan / Installment" && b.endMonth && currentRealMonthDate > parseMonthKey(b.endMonth)) return;

    const monthsToCheck = getMonthRange(startMonth, currentRealMonthKey);
    let oldestUnpaid: string | null = null;

    for (const m of monthsToCheck) {
      if (b.type === "Loan / Installment" && b.endMonth && parseMonthKey(m) > parseMonthKey(b.endMonth)) {
        break;
      }
      const isPaid = globalData.logs?.[m]?.billsPaid?.includes(b.id);
      if (!isPaid) {
        if (!oldestUnpaid) oldestUnpaid = m;
      }
    }

    if (!oldestUnpaid) return; // Paid up to date

    const targetMonthForDue = oldestUnpaid;
    const targetOverride = globalData.logs?.[targetMonthForDue]?.billOverrides?.[b.id];
    const effectiveAmount = targetOverride !== undefined && Number.isFinite(targetOverride) ? targetOverride : b.amount;
    const daysLeft = calculateDaysUntil(b.dueDay, targetMonthForDue, currentDate);

    if (daysLeft < 0) {
      const daysOverdue = Math.abs(daysLeft);
      overdueBills.push({
        id: `overdue_bill_${b.id}_${targetMonthForDue}`,
        type: "overdue_commitment",
        title: `Overdue: ${b.name}`,
        message: `${b.name} (${fmtMoney(effectiveAmount)}) was due ${daysOverdue} day${daysOverdue === 1 ? "" : "s"} ago (${targetMonthForDue}).`,
        amount: effectiveAmount,
        actionRoute: "operations/bills",
        targetId: b.id,
      });
    } else if (daysLeft <= 3) {
      const dueText = daysLeft === 0 ? "due today" : daysLeft === 1 ? "due tomorrow" : `due in ${daysLeft} days`;
      upcomingBills.push({
        id: `upcoming_bill_${b.id}_${targetMonthForDue}`,
        type: "upcoming_commitment",
        title: `Upcoming: ${b.name}`,
        message: `${b.name} (${fmtMoney(effectiveAmount)}) is ${dueText}.`,
        amount: effectiveAmount,
        actionRoute: "operations/bills",
        targetId: b.id,
      });
    }
  });

  // 1b. Upcoming Credit Card & Pay-Later Statements (due within 3 days)
  const cardTotals = computeCreditCardTotals(globalData, currentRealMonthKey, undefined, currentDate);
  for (const summary of cardTotals.cards) {
    if (!summary.dueSchedule || summary.currentBillDue <= 0) continue;
    const daysLeft = summary.dueSchedule.daysUntilDue;
    if (daysLeft <= 3) {
      const dueText = daysLeft === 0 ? "due today" : daysLeft === 1 ? "due tomorrow" : `due in ${daysLeft} days`;
      upcomingBills.push({
        id: `upcoming_card_${summary.card.id}_${summary.dueSchedule.dueMonthKey}`,
        type: "upcoming_commitment",
        title: `${summary.card.kind === "pay_later" ? "Pay-Later Due" : "Card Due"}: ${summary.card.label}`,
        message: `${summary.card.label} (${fmtMoney(summary.currentBillDue)}) is ${dueText}.`,
        amount: summary.currentBillDue,
        actionRoute: "wallets",
        targetId: summary.card.id,
      });
    }
  }

  // Decision 7: Overdue commitments remain individually derived
  const activeOverdueBills = overdueBills.filter(n => !dismissed[n.id]);
  derived.push(...activeOverdueBills);
  derived.push(...readIncomeReminders(globalData, currentDate).notifications);

  // Decision 9: Avoid flooding for upcoming commitments
  // Filter dismissed INDIVIDUAL notifications before applying grouping
  const activeUpcomingBills = upcomingBills.filter(n => !dismissed[n.id]);
  if (activeUpcomingBills.length > NOTIFICATION_GROUPING_THRESHOLD) {
    const totalAmount = activeUpcomingBills.reduce((sum, item) => sum + (item.amount || 0), 0);
    derived.push({
      id: `upcoming_bills_group_${currentRealMonthKey}`,
      type: "upcoming_commitment",
      title: `${activeUpcomingBills.length} Upcoming Bills`,
      message: `You have ${activeUpcomingBills.length} bills due within 3 days totaling ${fmtMoney(totalAmount)}.`,
      amount: totalAmount,
      count: activeUpcomingBills.length,
      actionRoute: "operations/bills",
      isGroup: true,
      groupedIds: activeUpcomingBills.map(item => item.id),
    });
  } else {
    derived.push(...activeUpcomingBills);
  }

  // 2. Pending Receivables (Due within 3 days or already due)
  const pendingReceivables: AppNotification[] = [];

  (globalData.library?.receivables || []).forEach(r => {
    let targetMonthForDue = currentRealMonthKey;
    let daysLeft = 999;

    if (r.frequency === "Monthly" || r.frequency === "Bi-monthly") {
      const startMonth = r.startMonth || currentRealMonthKey;
      if (currentRealMonthDate < parseMonthKey(startMonth)) return;

      const endMonth = r.endMonth && isInflowMonth(r.endMonth) ? r.endMonth : undefined;
      const lastMonth = endMonth && currentRealMonthDate > parseMonthKey(endMonth) ? endMonth : currentRealMonthKey;
      const monthsToCheck = getMonthRange(startMonth, lastMonth);
      const oldestUncollected = monthsToCheck.find(m => !globalData.logs?.[m]?.recsCollected?.[r.id]?.collected) || null;
      if (!oldestUncollected && endMonth && currentRealMonthDate > parseMonthKey(endMonth)) return;
      targetMonthForDue = oldestUncollected || lastMonth;

      const log = globalData.logs?.[targetMonthForDue]?.recsCollected?.[r.id];
      if (log?.collected) return;

      if (r.frequency === "Monthly") {
        const day = r.monthlyDay ?? 15;
        daysLeft = calculateDaysUntil(day, targetMonthForDue, currentDate);
      } else {
        const days = r.biMonthlyDays && r.biMonthlyDays.length > 0 ? r.biMonthlyDays : [15, 30];
        if (parseMonthKey(targetMonthForDue) < currentRealMonthDate) {
          daysLeft = calculateDaysUntil(Math.max(...days), targetMonthForDue, currentDate);
        } else {
          const diffs = days.map(d => calculateDaysUntil(d, targetMonthForDue, currentDate));
          const overdue = diffs.filter(d => d < 0);
          daysLeft = overdue.length > 0 ? Math.max(...overdue) : Math.min(...diffs);
        }
      }
    } else if (r.frequency === "By Date") {
      if (!r.date) return;

      const parsed = parseDateKey(r.date);
      if (isNaN(parsed.getTime())) return;

      targetMonthForDue = getMonthKey(parsed);
      const log = globalData.logs?.[targetMonthForDue]?.recsCollected?.[r.id];
      if (log?.collected) return;

      const dueMidnight = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
      daysLeft = Math.round((dueMidnight.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));
    }

    // Pending receivable threshold: due within 3 days or already due (daysLeft <= 3)
    if (daysLeft <= 3) {
      const dueText = daysLeft < 0 ? `${Math.abs(daysLeft)} day${Math.abs(daysLeft) === 1 ? "" : "s"} overdue` : daysLeft === 0 ? "due today" : daysLeft === 1 ? "due tomorrow" : `due in ${daysLeft} days`;
      pendingReceivables.push({
        id: `pending_rec_${r.id}_${targetMonthForDue}`,
        type: "pending_receivable",
        title: `Pending: ${r.name}`,
        message: `${r.name} (${r.amountUnspecified ? "—" : fmtMoney(r.amount)}) is ${dueText}.`,
        amount: r.amount,
        actionRoute: "operations/inflows",
        targetId: r.id,
      });
    }
  });

  // Avoid flooding for pending receivables
  // Filter dismissed INDIVIDUAL notifications before applying grouping
  const activePendingReceivables = pendingReceivables.filter(r => !dismissed[r.id]);
  if (activePendingReceivables.length > NOTIFICATION_GROUPING_THRESHOLD) {
    const totalAmount = activePendingReceivables.reduce((sum, item) => sum + (item.amount || 0), 0);
    derived.push({
      id: `pending_receivables_group_${currentRealMonthKey}`,
      type: "pending_receivable",
      title: `${activePendingReceivables.length} Pending Inflows`,
      message: `You have ${activePendingReceivables.length} receivables due now or within 3 days totaling ${fmtMoney(totalAmount)}.`,
      amount: totalAmount,
      count: activePendingReceivables.length,
      actionRoute: "operations/inflows",
      isGroup: true,
      groupedIds: activePendingReceivables.map(item => item.id),
    });
  } else {
    derived.push(...activePendingReceivables);
  }

  // 3. Log Reminder: use actual recording time when available, with date-only
  // fallback for legacy records. Future or invalid dates cannot hide a reminder.
  const todayStr = transactionDay(currentDate.toISOString());
  let latestDay = "";
  const recordActivity = (date?: string, loggedAt?: string | number) => {
    const timestamp = transactionTimestamp(loggedAt);
    const loggedDay = timestamp === undefined ? "" : transactionDay(new Date(timestamp).toISOString());
    const day = loggedDay && loggedDay <= todayStr ? loggedDay : transactionDay(date || "");
    if (day && day <= todayStr && day > latestDay) latestDay = day;
  };

  (globalData.library?.expenses || []).forEach(e => recordActivity(e.date, e.loggedAt));
  (globalData.library?.manualTransactions || []).forEach(mt => recordActivity(mt.date, mt.createdAt));
  Object.values(globalData.logs || {}).forEach(log => {
    Object.values(log.paymentDates || {}).forEach(date => recordActivity(date));
    Object.values(log.billSettlements || {}).forEach(settlements => settlements.forEach(settlement => {
      recordActivity(settlement.paidAt);
      recordActivity(settlement.reversedAt);
    }));
    Object.values(log.receivableSettlements || {}).forEach(settlements => settlements.forEach(settlement => {
      recordActivity(settlement.receivedAt);
      recordActivity(settlement.reversedAt);
    }));
  });
  (globalData.paydaySplitExecutions || []).forEach(ex => {
    if (typeof ex === "object" && ex) recordActivity(ex.date, ex.timestamp);
  });

  if (latestDay) {
    // Compare calendar dates, so a 23-hour daylight-saving day still counts as a day.
    const diffDays = (Date.parse(`${todayStr}T00:00:00Z`) - Date.parse(`${latestDay}T00:00:00Z`)) / 86400000;
    const reminderId = `log_reminder_${todayStr}`;
    if (diffDays >= 3 && !dismissed[reminderId]) {
      derived.push({
        id: reminderId,
        type: "log_reminder",
        title: "Reminder to Log Expenses",
        message: `No financial activity recorded in ${diffDays} days. Remember to log your daily expenses.`,
        actionRoute: "expenses",
      });
    }
  }

  // 4. Apple Shortcut Update Notice (when an existing shortcut is on an older template version)
  if (shortcutMeta) {
    const shortcutState = evaluateShortcutMeta(shortcutMeta, undefined, currentDate.getTime());
    if (shortcutState.needsUpdate && !dismissed[SHORTCUT_UPDATE_NOTIFICATION_ID]) {
      derived.push({
        id: SHORTCUT_UPDATE_NOTIFICATION_ID,
        type: "shortcut_update",
        title: "New Apple Shortcut Available",
        message:
          "We released a new 3-in-1 iPhone Shortcut (Expense, Transfer & Add Money). Update your shortcut to get the latest version—your existing key keeps working.",
        actionRoute: "settings/quick-expense",
      });
    }
  }

  // Prevent duplicate IDs
  const seen = new Set<string>();
  return derived.filter(n => {
    if (seen.has(n.id)) return false;
    seen.add(n.id);
    return true;
  });
}

export function useNotifications(
  globalData: UnifiedFinanceData,
  overrideDate?: Date
): AppNotification[] {
  const [currentCalendarDate, setCurrentCalendarDate] = useState(() => new Date());
  const shortcutOwner = getFinanceAuth().key;
  const [shortcutTick, setShortcutTick] = useState(0);
  const shortcutMeta = useMemo(() => {
    void shortcutTick;
    return readStoredShortcutMeta(shortcutOwner);
  }, [shortcutOwner, shortcutTick]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncShortcut = () => setShortcutTick(n => n + 1);
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === SHORTCUT_META_KEY) syncShortcut();
    };
    window.addEventListener(SHORTCUT_META_EVENT, syncShortcut);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SHORTCUT_META_EVENT, syncShortcut);
      window.removeEventListener("storage", onStorage);
    };
  }, [shortcutOwner]);

  useEffect(() => {
    if (overrideDate) return;

    let timerId: ReturnType<typeof setTimeout>;

    const scheduleMidnightRefresh = () => {
      const now = new Date();
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        0,
        100
      );
      const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());

      timerId = setTimeout(() => {
        setCurrentCalendarDate(new Date());
        scheduleMidnightRefresh();
      }, msUntilMidnight);
    };

    scheduleMidnightRefresh();

    const handleWakeOrFocus = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      const now = new Date();
      setCurrentCalendarDate(now);
    };

    if (typeof window !== "undefined") {
      window.addEventListener("focus", handleWakeOrFocus);
      document.addEventListener("visibilitychange", handleWakeOrFocus);
    }

    return () => {
      clearTimeout(timerId);
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", handleWakeOrFocus);
        document.removeEventListener("visibilitychange", handleWakeOrFocus);
      }
    };
  }, [overrideDate]);

  useEffect(() => {
    if (overrideDate) return;
    const next = readIncomeReminders(globalData).nextUpdateAt;
    if (next === undefined) return;
    const timer = setTimeout(() => setCurrentCalendarDate(new Date()), Math.max(1, next - Date.now() + 1));
    return () => clearTimeout(timer);
  }, [globalData, overrideDate, currentCalendarDate]);

  const activeDate = overrideDate ?? currentCalendarDate;

  return useMemo(
    () => deriveNotifications(globalData, activeDate, shortcutMeta),
    [globalData, activeDate, shortcutMeta]
  );
}
