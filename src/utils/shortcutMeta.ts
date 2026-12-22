export const SHORTCUT_META_KEY = "ft_shortcut_meta_v1";
export const SHORTCUT_META_EVENT = "ft:shortcut-meta-changed";
export const SHORTCUT_REMINDER_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
/** Bump whenever a new Apple Shortcut file/iCloud link ships so existing users are prompted to update. */
export const CURRENT_SHORTCUT_VERSION = 2;
export const SHORTCUT_UPDATE_NOTIFICATION_ID = `shortcut_update_v${CURRENT_SHORTCUT_VERSION}`;

export interface StoredShortcutMeta {
  owner: string;
  expiresAt?: number;
  walletSelection?: "each-run" | "fixed";
  setupCompleted?: boolean;
  /** Shortcut template version last installed/confirmed on this device (legacy records omit this = v1). */
  shortcutVersion?: number;
}

export interface ShortcutMetaState {
  status: "not-set-up" | "ready" | "update-available" | "expiring-soon" | "expired";
  daysLeft: number;
  isMarkedDone: boolean;
  isExpired: boolean;
  isExpiringSoon: boolean;
  needsUpdate: boolean;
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
