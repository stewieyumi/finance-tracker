import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BACKUP_REMINDER_DAYS,
  BACKUP_SNOOZE_DAYS,
  evaluateBackupStatus,
  readLastBackupAt,
  recordBackupCompleted,
  snoozeBackupReminder,
} from "./backupReminder";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("backupReminder", () => {
  let values: Map<string, string>;

  beforeEach(() => {
    values = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
      clear: () => { values.clear(); },
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("reminds when user has records and has never backed up, and stays silent when empty", () => {
    const empty = evaluateBackupStatus("user-1", false, 1_700_000_000_000);
    expect(empty.shouldRemind).toBe(false);
    expect(empty.summaryLabel).toBe("Not backed up on this device yet");

    const populated = evaluateBackupStatus("user-1", true, 1_700_000_000_000);
    expect(populated.shouldRemind).toBe(true);
  });

  it("records a backup, clears reminders for 30 days, then reminds again", () => {
    const t0 = 1_700_000_000_000;
    recordBackupCompleted("user-1", t0);
    expect(readLastBackupAt("user-1")).toBe(t0);

    const sameDay = evaluateBackupStatus("user-1", true, t0 + 2 * 60 * 60 * 1000);
    expect(sameDay.shouldRemind).toBe(false);
    expect(sameDay.summaryLabel).toBe("Backed up today");

    const day1 = evaluateBackupStatus("user-1", true, t0 + DAY_MS);
    expect(day1.shouldRemind).toBe(false);
    expect(day1.summaryLabel).toBe("Last backed up yesterday");

    const day29 = evaluateBackupStatus("user-1", true, t0 + (BACKUP_REMINDER_DAYS - 1) * DAY_MS);
    expect(day29.shouldRemind).toBe(false);
    expect(day29.summaryLabel).toBe("Last backed up 29 days ago");

    const day30 = evaluateBackupStatus("user-1", true, t0 + BACKUP_REMINDER_DAYS * DAY_MS);
    expect(day30.shouldRemind).toBe(true);
    expect(day30.summaryLabel).toBe("Last backed up 30 days ago");
  });

  it("snoozes reminder for 7 days and isolates status per account", () => {
    const t0 = 1_700_000_000_000;
    snoozeBackupReminder("user-1", t0);

    expect(evaluateBackupStatus("user-1", true, t0 + (BACKUP_SNOOZE_DAYS - 1) * DAY_MS).shouldRemind).toBe(false);
    expect(evaluateBackupStatus("user-1", true, t0 + BACKUP_SNOOZE_DAYS * DAY_MS).shouldRemind).toBe(true);

    // Different account is unaffected
    expect(evaluateBackupStatus("user-2", true, t0 + DAY_MS).shouldRemind).toBe(true);
  });
});
