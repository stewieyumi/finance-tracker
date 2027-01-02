import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { UnifiedFinanceData } from "../types/finance";
import { isValidFinanceData } from "./validationHelpers";

export const GUEST_OWNER_ID = "__local_guest__";
export const GUEST_MODE_KEY = "ft_guest_mode_v1";
export const GUEST_DATA_KEY = `ft_master_data_v1_${GUEST_OWNER_ID}`;

export function isGuestModeActive(): boolean {
  try {
    return localStorage.getItem(GUEST_MODE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setGuestModeActive(active: boolean): void {
  try {
    if (active) {
      localStorage.setItem(GUEST_MODE_KEY, "1");
    } else {
      localStorage.removeItem(GUEST_MODE_KEY);
    }
  } catch {
    // Ignore storage unavailability (e.g., restricted private mode)
  }
}

export function loadGuestData(): UnifiedFinanceData {
  try {
    const raw = localStorage.getItem(GUEST_DATA_KEY);
    if (!raw) return INITIAL_UNIFIED_DATA;
    const parsed: unknown = JSON.parse(raw);
    if (!isValidFinanceData(parsed)) return INITIAL_UNIFIED_DATA;
    const updatedAt =
      typeof parsed.updatedAt === "number" &&
      Number.isFinite(parsed.updatedAt) &&
      parsed.updatedAt >= 0
        ? parsed.updatedAt
        : 0;
    return { ...parsed, updatedAt };
  } catch {
    return INITIAL_UNIFIED_DATA;
  }
}

export function saveGuestData(data: UnifiedFinanceData): boolean {
  try {
    localStorage.setItem(GUEST_DATA_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function clearGuestData(): void {
  try {
    localStorage.removeItem(GUEST_DATA_KEY);
    localStorage.removeItem(GUEST_MODE_KEY);
    localStorage.removeItem(`ft_import_preimage_${GUEST_OWNER_ID}`);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Returns true if the guest profile contains meaningful user-entered data
 * worth preserving or offering to migrate when signing in with Google.
 */
export function hasSubstantiveGuestData(data: UnifiedFinanceData | null | undefined): boolean {
  if (!data) return false;
  if (data.settings?.hasCompletedOnboarding) return true;
  if ((data.library?.bills?.length ?? 0) > 0) return true;
  if ((data.library?.receivables?.length ?? 0) > 0) return true;
  if ((data.library?.expenses?.length ?? 0) > 0) return true;
  if ((data.library?.shoots?.length ?? 0) > 0) return true;
  if ((data.library?.manualTransactions?.length ?? 0) > 0) return true;
  if ((data.library?.creditCards?.length ?? 0) > 0) return true;
  if (Object.keys(data.logs ?? {}).length > 0) return true;
  if (Object.values(data.wallets ?? {}).some(v => typeof v === "number" && v !== 0)) return true;
  return false;
}

export function hasSavedGuestData(): boolean {
  return hasSubstantiveGuestData(loadGuestData());
}
