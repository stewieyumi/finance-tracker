import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppNotification } from "../types/finance";
import {
  buildDueBillAlertPayload,
  deliverBrowserNotification,
  filterUnsentDueBillAlerts,
  isDueBillRemindersEnabled,
  markDueBillAlertsSent,
  selectDueBillAlerts,
  setDueBillRemindersEnabled,
} from "./dueBillReminders";

const OVERDUE_MERALCO: AppNotification = {
  id: "overdue_bill_meralco_December 2026",
  type: "overdue_commitment",
  title: "Overdue: Meralco",
  message: "Meralco (₱3,200) was due 1 day ago (December 2026).",
  amount: 3200,
  actionRoute: "operations/bills",
  targetId: "meralco",
};

const UPCOMING_PLDT: AppNotification = {
  id: "upcoming_bill_pldt_December 2026",
  type: "upcoming_commitment",
  title: "Upcoming: PLDT",
  message: "PLDT (₱1,699) is due tomorrow.",
  amount: 1699,
  actionRoute: "operations/bills",
  targetId: "pldt",
};

const LOG_REMINDER: AppNotification = {
  id: "log_reminder_2026-12-29",
  type: "log_reminder",
  title: "Reminder to Log Expenses",
  message: "No financial activity recorded in 3 days.",
  actionRoute: "expenses",
};

describe("dueBillReminders", () => {
  let values: Map<string, string>;

  beforeEach(() => {
    values = new Map();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
      clear: () => { values.clear(); },
    };
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("window", {
      localStorage: storage,
      dispatchEvent: vi.fn(),
      focus: vi.fn(),
      location: { hash: "" },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("persists per-owner preference cleanly", () => {
    expect(isDueBillRemindersEnabled("user-1")).toBe(false);
    setDueBillRemindersEnabled("user-1", true);
    expect(isDueBillRemindersEnabled("user-1")).toBe(true);
    expect(isDueBillRemindersEnabled("user-2")).toBe(false);
    setDueBillRemindersEnabled("user-1", false);
    expect(isDueBillRemindersEnabled("user-1")).toBe(false);
  });

  it("selects only overdue and upcoming bill alerts", () => {
    const selected = selectDueBillAlerts([OVERDUE_MERALCO, LOG_REMINDER, UPCOMING_PLDT]);
    expect(selected.map(item => item.id)).toEqual([OVERDUE_MERALCO.id, UPCOMING_PLDT.id]);
  });

  it("deduplicates sent bill reminders once per calendar day", () => {
    const day1 = "2026-12-29";
    const day2 = "2026-12-30";
    const initial = filterUnsentDueBillAlerts([OVERDUE_MERALCO, UPCOMING_PLDT], "user-1", day1);
    expect(initial).toHaveLength(2);

    markDueBillAlertsSent(initial, "user-1", day1);
    expect(filterUnsentDueBillAlerts([OVERDUE_MERALCO, UPCOMING_PLDT], "user-1", day1)).toHaveLength(0);
    expect(filterUnsentDueBillAlerts([OVERDUE_MERALCO, UPCOMING_PLDT], "user-1", day2)).toHaveLength(2);
  });

  it("builds single and grouped notification payloads", () => {
    expect(buildDueBillAlertPayload([])).toBeNull();
    expect(buildDueBillAlertPayload([UPCOMING_PLDT])).toEqual({
      title: "Upcoming: PLDT",
      body: "PLDT (₱1,699) is due tomorrow.",
      tag: "ft-due-bills",
    });

    const grouped = buildDueBillAlertPayload([OVERDUE_MERALCO, UPCOMING_PLDT]);
    expect(grouped?.title).toBe("2 Bills Need Attention");
    expect(grouped?.body).toContain("Meralco");
    expect(grouped?.body).toContain("PLDT");
  });

  it("delivers via active service worker registration when available", async () => {
    const showNotification = vi.fn().mockResolvedValue(undefined);
    const NotificationMock = vi.fn() as unknown as typeof Notification;
    Object.defineProperty(NotificationMock, "permission", { value: "granted", configurable: true });
    vi.stubGlobal("Notification", NotificationMock);
    vi.stubGlobal("navigator", {
      serviceWorker: {
        getRegistration: vi.fn().mockResolvedValue({ showNotification }),
      },
    });

    const ok = await deliverBrowserNotification({
      title: "Upcoming: PLDT",
      body: "PLDT (₱1,699) is due tomorrow.",
      tag: "ft-due-bills",
    });
    expect(ok).toBe(true);
    expect(showNotification).toHaveBeenCalledWith(
      "Upcoming: PLDT",
      expect.objectContaining({
        body: "PLDT (₱1,699) is due tomorrow.",
        tag: "ft-due-bills",
        data: { url: "/#bills" },
      })
    );
  });
});
