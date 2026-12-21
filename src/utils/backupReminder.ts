const LAST_BACKUP_PREFIX = "ft_last_backup_at_v1_";
const SNOOZE_PREFIX = "ft_backup_reminder_snooze_v1_";
const DAY_MS = 24 * 60 * 60 * 1000;

export const BACKUP_REMINDER_DAYS = 30;
export const BACKUP_SNOOZE_DAYS = 7;

export interface BackupReminderStatus {
  lastBackupAt: number | null;
  daysSinceBackup: number | null;
  shouldRemind: boolean;
  summaryLabel: string;
}

function ownerScope(ownerSub?: string | null): string {
  const cleaned = typeof ownerSub === "string" ? ownerSub.trim() : "";
  return cleaned || "local";
}

function readTimestamp(key: string): number | null {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function readLastBackupAt(ownerSub?: string | null): number | null {
  return readTimestamp(`${LAST_BACKUP_PREFIX}${ownerScope(ownerSub)}`);
}

export function recordBackupCompleted(ownerSub?: string | null, now: number = Date.now()): number {
  const scope = ownerScope(ownerSub);
  try {
    globalThis.localStorage?.setItem(`${LAST_BACKUP_PREFIX}${scope}`, String(now));
    globalThis.localStorage?.removeItem(`${SNOOZE_PREFIX}${scope}`);
  } catch {
    // Ignore storage quota / privacy mode restrictions.
  }
  return now;
}

export function snoozeBackupReminder(ownerSub?: string | null, now: number = Date.now()): number {
  const until = now + BACKUP_SNOOZE_DAYS * DAY_MS;
  try {
    globalThis.localStorage?.setItem(`${SNOOZE_PREFIX}${ownerScope(ownerSub)}`, String(until));
  } catch {
    // Ignore storage quota / privacy mode restrictions.
  }
  return until;
}

export function evaluateBackupStatus(
  ownerSub: string | null | undefined,
  hasRecords: boolean,
  now: number = Date.now()
): BackupReminderStatus {
  const scope = ownerScope(ownerSub);
  const lastBackupAt = readTimestamp(`${LAST_BACKUP_PREFIX}${scope}`);
  const snoozedUntil = readTimestamp(`${SNOOZE_PREFIX}${scope}`);
  const isSnoozed = snoozedUntil !== null && now < snoozedUntil;

  if (lastBackupAt === null) {
    return {
      lastBackupAt: null,
      daysSinceBackup: null,
      shouldRemind: hasRecords && !isSnoozed,
      summaryLabel: "Not backed up on this device yet",
    };
  }

  const daysSinceBackup = Math.max(0, Math.floor((now - lastBackupAt) / DAY_MS));
  const summaryLabel =
    daysSinceBackup === 0
      ? "Backed up today"
      : daysSinceBackup === 1
        ? "Last backed up yesterday"
        : `Last backed up ${daysSinceBackup} days ago`;

  return {
    lastBackupAt,
    daysSinceBackup,
    shouldRemind: hasRecords && daysSinceBackup >= BACKUP_REMINDER_DAYS && !isSnoozed,
    summaryLabel,
  };
}
