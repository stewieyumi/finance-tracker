import { describe, expect, it } from "vitest";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import { deriveNotifications } from "../hooks/useNotifications";
import {
  CURRENT_SHORTCUT_VERSION,
  evaluateShortcutMeta,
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
});
