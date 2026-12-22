import { describe, expect, it } from "vitest";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import { deriveNotifications } from "../hooks/useNotifications";
import {
  CURRENT_SHORTCUT_VERSION,
  evaluateShortcutMeta,
  readShortcutUsage,
  resolveShortcutBannerState,
  SHORTCUT_DISMISS_COOLDOWN_MS,
  SHORTCUT_INACTIVITY_WINDOW_MS,
  SHORTCUT_UPDATE_NOTIFICATION_ID,
  type StoredShortcutMeta,
} from "./shortcutMeta";

describe("shortcutMeta & update notifications", () => {
  const now = new Date("2026-12-22T08:00:00Z").getTime();

  it("flags active legacy shortcuts (missing or older shortcutVersion) as update-available", () => {
    const legacyMeta: StoredShortcutMeta = {
      owner: "session:u1",
      setupCompleted: true,
      expiresAt: now + 30 * 86400000,
    };
    const state = evaluateShortcutMeta(legacyMeta, undefined, now);
    expect(state.status).toBe("update-available");
    expect(state.needsUpdate).toBe(true);

    const updatedMeta: StoredShortcutMeta = {
      ...legacyMeta,
      shortcutVersion: CURRENT_SHORTCUT_VERSION,
    };
    const updatedState = evaluateShortcutMeta(updatedMeta, undefined, now);
    expect(updatedState.status).toBe("ready");
    expect(updatedState.needsUpdate).toBe(false);
  });

  it("prioritizes expired and expiring-soon states over update-available while keeping needsUpdate accurate", () => {
    const expiringLegacy: StoredShortcutMeta = {
      owner: "session:u1",
      setupCompleted: true,
      expiresAt: now + 3 * 86400000,
    };
    const expiringState = evaluateShortcutMeta(expiringLegacy, undefined, now);
    expect(expiringState.status).toBe("expiring-soon");
    expect(expiringState.needsUpdate).toBe(true);

    const expiredLegacy: StoredShortcutMeta = {
      owner: "session:u1",
      setupCompleted: true,
      expiresAt: now - 1000,
    };
    const expiredState = evaluateShortcutMeta(expiredLegacy, undefined, now);
    expect(expiredState.status).toBe("expired");
  });

  it("emits a dismissible shortcut_update notification only when an active shortcut needs an update", () => {
    const baseData = structuredClone(INITIAL_UNIFIED_DATA);
    const legacyMeta: StoredShortcutMeta = {
      owner: "session:u1",
      setupCompleted: true,
      expiresAt: now + 30 * 86400000,
    };

    const withUpdate = deriveNotifications(baseData, new Date(now), legacyMeta);
    expect(withUpdate).toContainEqual(
      expect.objectContaining({
        id: SHORTCUT_UPDATE_NOTIFICATION_ID,
        type: "shortcut_update",
        title: "New Apple Shortcut Available",
        actionRoute: "settings/quick-expense",
      })
    );

    const dismissedData = {
      ...baseData,
      settings: {
        ...baseData.settings,
        dismissedNotifications: { [SHORTCUT_UPDATE_NOTIFICATION_ID]: now },
      },
    };
    expect(deriveNotifications(dismissedData, new Date(now), legacyMeta)).toEqual([]);

    const upToDateMeta: StoredShortcutMeta = {
      ...legacyMeta,
      shortcutVersion: CURRENT_SHORTCUT_VERSION,
    };
    expect(deriveNotifications(baseData, new Date(now), upToDateMeta)).toEqual([]);
  });

  it("snoozes a dismissed banner for 7 days, re-reminds after cooldown or if unused for 14+ days, and clears once used", () => {
    const baseData = structuredClone(INITIAL_UNIFIED_DATA);
    const noUsage = readShortcutUsage(baseData);
    expect(noUsage).toEqual({ hasUsedAny: false, hasUsedV2Actions: false, lastUsedAt: null });

    // Dismissed update-available banner stays hidden during 7-day cooldown
    const dismissedUpdate: StoredShortcutMeta = {
      owner: "session:u1",
      setupCompleted: true,
      expiresAt: now + 30 * 86400000,
      bannerDismissedAt: now - 2 * 86400000,
      bannerDismissedStatus: "update-available",
    };
    const updateState = evaluateShortcutMeta(dismissedUpdate, undefined, now);
    expect(resolveShortcutBannerState(updateState, dismissedUpdate, noUsage, now).visible).toBe(false);

    // After 7 days, it shows up again automatically
    const afterCooldown = now + SHORTCUT_DISMISS_COOLDOWN_MS;
    expect(resolveShortcutBannerState(updateState, dismissedUpdate, noUsage, afterCooldown)).toMatchObject({
      visible: true,
      mode: "update-available",
    });

    // If set up on latest version and NOT used for 14+ days, shows the unused reminder
    const readyStaleMeta: StoredShortcutMeta = {
      owner: "session:u1",
      setupCompleted: true,
      setupCompletedAt: now - SHORTCUT_INACTIVITY_WINDOW_MS - 1000,
      shortcutVersion: CURRENT_SHORTCUT_VERSION,
      expiresAt: now + 60 * 86400000,
    };
    const readyState = evaluateShortcutMeta(readyStaleMeta, undefined, now);
    expect(resolveShortcutBannerState(readyState, readyStaleMeta, noUsage, now)).toMatchObject({
      visible: true,
      mode: "unused",
    });

    // Once the user logs an entry through the shortcut, usage clears the reminder immediately
    const usedData = structuredClone(INITIAL_UNIFIED_DATA);
    usedData.library.manualTransactions = [
      {
        id: "shortcut_tx_conn1_req1",
        title: "Transfer",
        amount: 500,
        type: "transfer",
        date: "2026-12-21",
        wallet: "main",
        destinationWallet: "cash",
        createdAt: now - 1 * 86400000,
      },
    ];
    const recentUsage = readShortcutUsage(usedData);
    expect(recentUsage.hasUsedAny).toBe(true);
    expect(recentUsage.hasUsedV2Actions).toBe(true);
    expect(resolveShortcutBannerState(readyState, readyStaleMeta, recentUsage, now)).toMatchObject({
      visible: false,
      mode: "ready",
    });
  });
});
