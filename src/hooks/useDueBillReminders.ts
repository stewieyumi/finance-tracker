import { useCallback, useEffect, useState } from "react";
import type { AppNotification } from "../types/finance";
import { getLocalDateKey } from "../utils/dateHelpers";
import {
  buildDueBillAlertPayload,
  deliverBrowserNotification,
  DUE_BILL_REMINDERS_EVENT,
  DUE_BILL_REMINDERS_PREF_PREFIX,
  filterUnsentDueBillAlerts,
  getBrowserNotificationPermission,
  isDueBillRemindersEnabled,
  markDueBillAlertsSent,
  setDueBillRemindersEnabled,
  type DueBillReminderPermission,
} from "../utils/dueBillReminders";

export interface DueBillRemindersController {
  permission: DueBillReminderPermission;
  enabled: boolean;
  isActive: boolean;
  toggleReminders: () => Promise<"enabled" | "disabled" | "denied" | "unsupported">;
  sendTestReminder: () => Promise<boolean>;
}

interface UseDueBillRemindersParams {
  ownerSub: string | null;
  enabledForAccount: boolean;
  notifications: AppNotification[];
}

export function useDueBillReminders({
  ownerSub,
  enabledForAccount,
  notifications,
}: UseDueBillRemindersParams): DueBillRemindersController {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const refresh = () => setTick(n => n + 1);
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key.startsWith(DUE_BILL_REMINDERS_PREF_PREFIX)) refresh();
    };
    window.addEventListener(DUE_BILL_REMINDERS_EVENT, refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(DUE_BILL_REMINDERS_EVENT, refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  void tick;
  const permission = getBrowserNotificationPermission();
  const enabled = isDueBillRemindersEnabled(ownerSub);
  const isActive = enabled && permission === "granted";

  const dispatchPendingReminders = useCallback(() => {
    if (!enabledForAccount || !ownerSub || !isActive) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    const todayKey = getLocalDateKey();
    const unsent = filterUnsentDueBillAlerts(notifications, ownerSub, todayKey);
    const payload = buildDueBillAlertPayload(unsent);
    if (!payload) return;
    markDueBillAlertsSent(unsent, ownerSub, todayKey);
    void deliverBrowserNotification(payload);
  }, [enabledForAccount, ownerSub, isActive, notifications]);

  useEffect(() => {
    dispatchPendingReminders();
  }, [dispatchPendingReminders]);

  useEffect(() => {
    if (typeof document === "undefined" || !isActive || !enabledForAccount) return;
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        dispatchPendingReminders();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [dispatchPendingReminders, enabledForAccount, isActive]);

  const toggleReminders = useCallback(async () => {
    const currentPermission = getBrowserNotificationPermission();
    if (currentPermission === "unsupported") return "unsupported";

    if (isDueBillRemindersEnabled(ownerSub) && currentPermission === "granted") {
      setDueBillRemindersEnabled(ownerSub, false);
      return "disabled";
    }

    if (currentPermission === "denied") {
      setDueBillRemindersEnabled(ownerSub, false);
      setTick(n => n + 1);
      return "denied";
    }

    let nextPermission: NotificationPermission = currentPermission;
    if (currentPermission === "default" && typeof Notification?.requestPermission === "function") {
      try {
        nextPermission = await Notification.requestPermission();
      } catch {
        nextPermission = "denied";
      }
    }

    if (nextPermission === "granted") {
      setDueBillRemindersEnabled(ownerSub, true);
      setTick(n => n + 1);
      return "enabled";
    }

    setDueBillRemindersEnabled(ownerSub, false);
    setTick(n => n + 1);
    return "denied";
  }, [ownerSub]);

  const sendTestReminder = useCallback(async () => {
    return deliverBrowserNotification({
      title: "Due-Bill Reminders Active",
      body: "Finance Tracker will alert you once a day when bills are due within 3 days or overdue.",
      tag: "ft-due-bills-test",
    });
  }, []);

  return {
    permission,
    enabled,
    isActive,
    toggleReminders,
    sendTestReminder,
  };
}
