import type { UnifiedFinanceData } from "../types/finance";

export const SHORTCUT_META_KEY = "ft_shortcut_meta_v1";
export const SHORTCUT_META_EVENT = "ft:shortcut-meta-changed";
export const SHORTCUT_REMINDER_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const SHORTCUT_DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
export const SHORTCUT_INACTIVITY_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
/** Bump whenever a new Apple Shortcut file/iCloud link ships so existing users are prompted to update. */
export const CURRENT_SHORTCUT_VERSION = 2;
export const SHORTCUT_UPDATE_NOTIFICATION_ID = `shortcut_update_v${CURRENT_SHORTCUT_VERSION}`;

export type ShortcutBannerStatus =
  | "not-set-up"
  | "ready"
  | "unused"
  | "update-available"
  | "expiring-soon"
  | "expired";

export interface StoredShortcutMeta {
  owner: string;
  expiresAt?: number;
  walletSelection?: "each-run" | "fixed";
  setupCompleted?: boolean;
  setupCompletedAt?: number;
  /** Shortcut template version last installed/confirmed on this device (legacy records omit this = v1). */
  shortcutVersion?: number;
  /** Timestamp when the user closed the Expenses shortcut banner (re-reminds after cooldown if still unused/incomplete). */
  bannerDismissedAt?: number;
  bannerDismissedStatus?: ShortcutBannerStatus;
}

export interface ShortcutMetaState {
  status: "not-set-up" | "ready" | "update-available" | "expiring-soon" | "expired";
  daysLeft: number;
  isMarkedDone: boolean;
  isExpired: boolean;
  isExpiringSoon: boolean;
  needsUpdate: boolean;
}

export interface ShortcutUsageInfo {
  hasUsedAny: boolean;
  hasUsedV2Actions: boolean;
  lastUsedAt: number | null;
}

function parseUsageTimestamp(loggedAt?: string | number, date?: string): number | null {
  if (typeof loggedAt === "number" && Number.isFinite(loggedAt) && loggedAt > 0) return loggedAt;
  if (typeof loggedAt === "string" && loggedAt.trim()) {
    const parsed = Date.parse(loggedAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}/.test(date)) {
    const parsed = Date.parse(`${date.slice(0, 10)}T12:00:00Z`);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

/**
 * Inspects saved finance records for Apple Shortcut entries (`shortcut_`, `shortcut_tx_`, `shortcut_inc_`)
 * so the app can tell whether the user has actively used their shortcut recently.
 */
export function readShortcutUsage(data: UnifiedFinanceData): ShortcutUsageInfo {
  let lastUsedAt: number | null = null;
  let hasUsedAny = false;
  let hasUsedV2Actions = false;

  const record = (ts: number | null) => {
    hasUsedAny = true;
    if (ts !== null && (lastUsedAt === null || ts > lastUsedAt)) {
      lastUsedAt = ts;
    }
  };

  for (const exp of data.library?.expenses ?? []) {
    if (typeof exp?.id === "string" && exp.id.startsWith("shortcut_")) {
      record(parseUsageTimestamp(exp.loggedAt, exp.date));
    }
  }

  for (const tx of data.library?.manualTransactions ?? []) {
    if (
      typeof tx?.id === "string" &&
      (tx.id.startsWith("shortcut_tx_") || tx.id.startsWith("shortcut_inc_"))
    ) {
      hasUsedV2Actions = true;
      record(parseUsageTimestamp(tx.createdAt, tx.date));
    }
  }

  return { hasUsedAny, hasUsedV2Actions, lastUsedAt };
}

const BANNER_URGENCY: Record<ShortcutBannerStatus, number> = {
  ready: 0,
  unused: 1,
  "not-set-up": 2,
  "update-available": 3,
  "expiring-soon": 4,
  expired: 5,
};

/**
 * Resolves which banner status to show (if any), honoring a 7-day snooze when dismissed
 * and automatically re-reminding if the shortcut still hasn't been set up, updated, or used.
 */
export function resolveShortcutBannerState(
  state: ShortcutMetaState,
  meta: StoredShortcutMeta | null,
  usage: ShortcutUsageInfo,
  now = Date.now(),
): { visible: boolean; mode: ShortcutBannerStatus; daysSinceLastUse: number | null } {
  let mode: ShortcutBannerStatus = state.status;
  const daysSinceLastUse =
    usage.lastUsedAt !== null ? Math.max(0, Math.floor((now - usage.lastUsedAt) / (24 * 60 * 60 * 1000))) : null;

  if (mode === "ready") {
    const referenceTime = usage.lastUsedAt ?? meta?.setupCompletedAt ?? null;
    const isInactive =
      referenceTime !== null && now - referenceTime >= SHORTCUT_INACTIVITY_WINDOW_MS;
    if (isInactive) {
      mode = "unused";
    } else {
      return { visible: false, mode: "ready", daysSinceLastUse };
    }
  }

  const dismissedAt = meta?.bannerDismissedAt;
  const dismissedStatus = meta?.bannerDismissedStatus;
  if (typeof dismissedAt === "number" && Number.isFinite(dismissedAt)) {
    const withinCooldown = now - dismissedAt < SHORTCUT_DISMISS_COOLDOWN_MS;
    const sameOrLowerUrgency =
      dismissedStatus !== undefined && BANNER_URGENCY[mode] <= BANNER_URGENCY[dismissedStatus];
    if (withinCooldown && sameOrLowerUrgency) {
      return { visible: false, mode, daysSinceLastUse };
    }
  }

  return { visible: true, mode, daysSinceLastUse };
}

export function readStoredShortcutMeta(owner: string): StoredShortcutMeta | null {
  if (!owner || typeof globalThis === "undefined") return null;
  try {
    const raw = globalThis.localStorage?.getItem(SHORTCUT_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredShortcutMeta;
    return parsed && parsed.owner === owner ? parsed : null;
  } catch {
    return null;
  }
}

export function writeStoredShortcutMeta(meta: StoredShortcutMeta | null): void {
  if (typeof globalThis === "undefined") return;
  try {
    if (!meta) globalThis.localStorage?.removeItem(SHORTCUT_META_KEY);
    else globalThis.localStorage?.setItem(SHORTCUT_META_KEY, JSON.stringify(meta));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(SHORTCUT_META_EVENT));
    }
  } catch {
    /* ignore storage restrictions */
  }
}

export function evaluateShortcutMeta(
  meta: StoredShortcutMeta | null,
  effectiveExpiresAt?: number,
  now = Date.now(),
): ShortcutMetaState {
  const expiresAt = typeof effectiveExpiresAt === "number" ? effectiveExpiresAt : meta?.expiresAt;
  const remainingMs = typeof expiresAt === "number" ? expiresAt - now : null;
  const isExpired = remainingMs !== null && remainingMs <= 0;
  const isExpiringSoon = remainingMs !== null && remainingMs > 0 && remainingMs <= SHORTCUT_REMINDER_WINDOW_MS;
  const daysLeft = remainingMs !== null && remainingMs > 0 ? Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000))) : 0;
  const isMarkedDone = Boolean(meta?.setupCompleted);
  const isActive = Boolean((typeof expiresAt === "number" && !isExpired) || isMarkedDone);
  const installedVersion = typeof meta?.shortcutVersion === "number" ? meta.shortcutVersion : 1;
  const needsUpdate = isActive && installedVersion < CURRENT_SHORTCUT_VERSION;

  const status = isExpired
    ? "expired"
    : isExpiringSoon
      ? "expiring-soon"
      : needsUpdate
        ? "update-available"
        : isActive
          ? "ready"
          : "not-set-up";

  return { status, daysLeft, isMarkedDone, isExpired, isExpiringSoon, needsUpdate };
}
