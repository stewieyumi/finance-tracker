import type { AppNotification } from "../types/finance";
import { getLocalDateKey } from "./dateHelpers";

export const DUE_BILL_REMINDERS_PREF_PREFIX = "ft_due_bill_reminders_v1_";
export const DUE_BILL_REMINDERS_SENT_PREFIX = "ft_due_bill_reminders_sent_v1_";
export const DUE_BILL_REMINDERS_EVENT = "ft-due-bill-reminders-changed";
export const DUE_BILLS_HASH = "#bills";

export type DueBillReminderPermission = NotificationPermission | "unsupported";

export interface DueBillNotificationPayload {
  title: string;
  body: string;
  tag: string;
}

const RETENTION_DAYS = 14;

function ownerKey(prefix: string, ownerSub: string | null): string {
  const safeOwner = ownerSub && ownerSub.trim() ? ownerSub.trim() : "default";
  return `${prefix}${safeOwner}`;
}

export function getBrowserNotificationPermission(): DueBillReminderPermission {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return "unsupported";
  }
  return Notification.permission;
}

export function isDueBillRemindersEnabled(ownerSub: string | null): boolean {
  if (typeof window === "undefined" || !ownerSub) return false;
  try {
    return window.localStorage.getItem(ownerKey(DUE_BILL_REMINDERS_PREF_PREFIX, ownerSub)) === "1";
  } catch {
    return false;
  }
}

export function setDueBillRemindersEnabled(ownerSub: string | null, enabled: boolean): void {
  if (typeof window === "undefined" || !ownerSub) return;
  try {
    const key = ownerKey(DUE_BILL_REMINDERS_PREF_PREFIX, ownerSub);
    if (enabled) window.localStorage.setItem(key, "1");
    else window.localStorage.removeItem(key);
    window.dispatchEvent(new CustomEvent(DUE_BILL_REMINDERS_EVENT));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function selectDueBillAlerts(notifications: AppNotification[]): AppNotification[] {
  return notifications.filter(
    item => item.type === "overdue_commitment" || item.type === "upcoming_commitment"
  );
}

function pruneSentMap(entries: Record<string, string>, todayKey: string): Record<string, string> {
  const todayMs = Date.parse(`${todayKey}T00:00:00Z`);
  if (!Number.isFinite(todayMs)) return {};
  const maxAgeMs = RETENTION_DAYS * 86_400_000;
  const pruned: Record<string, string> = {};
  for (const [key, day] of Object.entries(entries)) {
    const dayMs = Date.parse(`${day}T00:00:00Z`);
    if (Number.isFinite(dayMs) && todayMs - dayMs <= maxAgeMs && todayMs - dayMs >= -86_400_000) {
      pruned[key] = day;
    }
  }
  return pruned;
}

export function readSentReminderMap(
  ownerSub: string | null,
  todayKey: string = getLocalDateKey()
): Record<string, string> {
  if (typeof window === "undefined" || !ownerSub) return {};
  try {
    const raw = window.localStorage.getItem(ownerKey(DUE_BILL_REMINDERS_SENT_PREFIX, ownerSub));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return pruneSentMap(parsed as Record<string, string>, todayKey);
  } catch {
    return {};
  }
}

export function filterUnsentDueBillAlerts(
  notifications: AppNotification[],
  ownerSub: string | null,
  todayKey: string = getLocalDateKey()
): AppNotification[] {
  const dueAlerts = selectDueBillAlerts(notifications);
  if (dueAlerts.length === 0 || !ownerSub) return [];
  const sent = readSentReminderMap(ownerSub, todayKey);
  return dueAlerts.filter(alert => sent[alert.id] !== todayKey);
}

export function markDueBillAlertsSent(
  alerts: AppNotification[],
  ownerSub: string | null,
  todayKey: string = getLocalDateKey()
): void {
  if (typeof window === "undefined" || !ownerSub || alerts.length === 0) return;
  try {
    const next = readSentReminderMap(ownerSub, todayKey);
    for (const alert of alerts) {
      next[alert.id] = todayKey;
    }
    window.localStorage.setItem(
      ownerKey(DUE_BILL_REMINDERS_SENT_PREFIX, ownerSub),
      JSON.stringify(next)
    );
  } catch {
    // Ignore storage errors.
  }
}

export function buildDueBillAlertPayload(
  alerts: AppNotification[]
): DueBillNotificationPayload | null {
  if (alerts.length === 0) return null;
  if (alerts.length === 1) {
    return {
      title: alerts[0].title,
      body: alerts[0].message,
      tag: "ft-due-bills",
    };
  }

  const overdueCount = alerts.filter(item => item.type === "overdue_commitment").length;
  const upcomingCount = alerts.length - overdueCount;
  const title =
    overdueCount > 0 && upcomingCount > 0
      ? `${alerts.length} Bills Need Attention`
      : overdueCount > 0
        ? `${overdueCount} Overdue Bills`
        : `${upcomingCount} Upcoming Bills`;

  const preview = alerts
    .slice(0, 3)
    .map(item => item.message)
    .join(" ");
  const extra = alerts.length > 3 ? ` (+${alerts.length - 3} more)` : "";
  return {
    title,
    body: `${preview}${extra}`,
    tag: "ft-due-bills",
  };
}

export async function deliverBrowserNotification(
  payload: DueBillNotificationPayload
): Promise<boolean> {
  if (typeof window === "undefined" || typeof Notification === "undefined") return false;
  if (Notification.permission !== "granted") return false;

  try {
    if ("serviceWorker" in navigator && typeof navigator.serviceWorker.getRegistration === "function") {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration && typeof registration.showNotification === "function") {
        await registration.showNotification(payload.title, {
          body: payload.body,
          icon: "/icon-192.png",
          badge: "/icon-192.png",
          tag: payload.tag,
          data: { url: `/${DUE_BILLS_HASH}` },
        });
        return true;
      }
    }
  } catch {
    // Fall through to standard Web Notification API.
  }

  try {
    const notification = new Notification(payload.title, {
      body: payload.body,
      icon: "/icon-192.png",
      tag: payload.tag,
    });
    notification.onclick = () => {
      window.focus?.();
      if (window.location.hash !== DUE_BILLS_HASH) {
        window.location.hash = DUE_BILLS_HASH;
      }
      notification.close?.();
    };
    return true;
  } catch {
    return false;
  }
}
