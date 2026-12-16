export const SHORTCUT_META_KEY = "ft_shortcut_meta_v1";
export const SHORTCUT_META_EVENT = "ft:shortcut-meta-changed";
export const SHORTCUT_REMINDER_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export interface StoredShortcutMeta {
  owner: string;
  expiresAt?: number;
  walletSelection?: "each-run" | "fixed";
  setupCompleted?: boolean;
}

export interface ShortcutMetaState {
  status: "not-set-up" | "ready" | "expiring-soon" | "expired";
  daysLeft: number;
  isMarkedDone: boolean;
  isExpired: boolean;
  isExpiringSoon: boolean;
}

export function readStoredShortcutMeta(owner: string): StoredShortcutMeta | null {
  if (!owner || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SHORTCUT_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredShortcutMeta;
    return parsed && parsed.owner === owner ? parsed : null;
  } catch {
    return null;
  }
}

export function writeStoredShortcutMeta(meta: StoredShortcutMeta | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!meta) window.localStorage.removeItem(SHORTCUT_META_KEY);
    else window.localStorage.setItem(SHORTCUT_META_KEY, JSON.stringify(meta));
    window.dispatchEvent(new Event(SHORTCUT_META_EVENT));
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

  const status = isExpired
    ? "expired"
    : isExpiringSoon
      ? "expiring-soon"
      : isActive
        ? "ready"
        : "not-set-up";

  return { status, daysLeft, isMarkedDone, isExpired, isExpiringSoon };
}
