import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { googleLogout } from "@react-oauth/google";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { UnifiedFinanceData } from "../types/finance";
import { clearAccountLocalData } from "../utils/accountData";
import {
  deleteAppAccount,
  endAppSession,
  getFinanceSubject,
  getLegacyToken,
  LEGACY_TOKEN_KEY,
  readAppSession,
  SESSION_STORAGE_KEY,
  startAppSession,
} from "../utils/financeAuth";
import {
  clearGuestData,
  GUEST_MODE_KEY,
  GUEST_OWNER_ID,
  hasSubstantiveGuestData,
  isGuestModeActive,
  loadGuestData,
  setGuestModeActive,
} from "../utils/guestMode";
import { notifyAuthTokenChanged } from "./useCloudSync";

export interface PendingGuestMigration {
  targetSub: string;
  snapshot: UnifiedFinanceData;
}

interface UseAuthLifecycleParams {
  dataOwnerSub: string | null;
  setDataOwnerSub: Dispatch<SetStateAction<string | null>>;
  setGlobalData: Dispatch<SetStateAction<UnifiedFinanceData>>;
  latestDataRef: MutableRefObject<UnifiedFinanceData>;
  safeLoadAll: (sub: string) => UnifiedFinanceData;
  closeSettingsModal: () => void;
  showToastRef: MutableRefObject<(msg: string) => void>;
}

export function useAuthLifecycle({
  dataOwnerSub,
  setDataOwnerSub,
  setGlobalData,
  latestDataRef,
  safeLoadAll,
  closeSettingsModal,
  showToastRef,
}: UseAuthLifecycleParams) {
  const [isGuestMode, setIsGuestMode] = useState<boolean>(() => !getFinanceSubject() && isGuestModeActive());
  const isGuestModeRef = useRef<boolean>(isGuestMode);
  useLayoutEffect(() => {
    isGuestModeRef.current = isGuestMode;
  }, [isGuestMode]);

  const [pendingGuestMigration, setPendingGuestMigration] = useState<PendingGuestMigration | null>(null);

  const getActiveOwnerSub = useCallback(
    () => getFinanceSubject() ?? (isGuestModeRef.current ? GUEST_OWNER_ID : null),
    []
  );

  const [googleUser, setGoogleUser] = useState<any>(() => {
    const session = readAppSession();
    if (session) return session.profile;
    try {
      const saved = localStorage.getItem("ft_google_user");
      return saved && getLegacyToken() ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const authRequestPending = useRef(false);
  const [signInError, setSignInError] = useState("");

  const handleEnterGuestMode = () => {
    setGuestModeActive(true);
    isGuestModeRef.current = true;
    setIsGuestMode(true);
    setSignInError("");
    const guestData = loadGuestData();
    latestDataRef.current = guestData;
    setDataOwnerSub(GUEST_OWNER_ID);
    setGlobalData(guestData);
  };

  const handleExitGuestMode = () => {
    setGuestModeActive(false);
    isGuestModeRef.current = false;
    setIsGuestMode(false);
    closeSettingsModal();
    setDataOwnerSub(null);
    latestDataRef.current = INITIAL_UNIFIED_DATA;
    setGlobalData(INITIAL_UNIFIED_DATA);
  };

  const handleClearGuestData = () => {
    if (!confirm("Clear all local guest data on this device? Export a JSON backup first if you want a copy.")) return;
    clearGuestData();
    isGuestModeRef.current = false;
    setIsGuestMode(false);
    closeSettingsModal();
    setDataOwnerSub(null);
    latestDataRef.current = INITIAL_UNIFIED_DATA;
    setGlobalData(INITIAL_UNIFIED_DATA);
    showToastRef.current("Local guest data cleared.");
  };

  const handleGoogleSuccess = async (response: { credential?: string }, reconnecting = false) => {
    if (authRequestPending.current) return;
    const currentSub = getFinanceSubject();
    const upgradingFromGuest = !currentSub && isGuestModeRef.current;
    const guestSnapshot = upgradingFromGuest ? loadGuestData() : null;
    if (!response.credential) {
      const message = "Google did not return a sign-in credential. Please try again.";
      if (currentSub || upgradingFromGuest) showToastRef.current(message);
      else setSignInError(message);
      return;
    }
    if (reconnecting && !currentSub) return;
    authRequestPending.current = true;
    setSignInError("");
    try {
      const previousEpoch = readAppSession()?.accountEpoch ?? "";
      const session = await startAppSession(response.credential, currentSub ?? undefined);
      const { profile } = session;
      if (upgradingFromGuest) {
        setGuestModeActive(false);
        isGuestModeRef.current = false;
        setIsGuestMode(false);
        if (hasSubstantiveGuestData(guestSnapshot)) {
          setPendingGuestMigration({ targetSub: profile.sub, snapshot: guestSnapshot! });
        }
      }
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
      localStorage.removeItem(LEGACY_TOKEN_KEY);
      localStorage.removeItem("ft_google_user");
      localStorage.setItem("ft_last_profile", JSON.stringify(profile));
      if (dataOwnerSub !== profile.sub || previousEpoch !== (session.accountEpoch ?? "")) {
        setDataOwnerSub(profile.sub);
        setGlobalData(safeLoadAll(profile.sub));
      }
      setGoogleUser(profile);
      notifyAuthTokenChanged?.();
      if (!currentSub) showToastRef.current(`Welcome, ${profile.name || "User"}!`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Sign-in failed. Please try again.";
      if (getFinanceSubject() || isGuestModeRef.current) showToastRef.current(message);
      else setSignInError(message);
    } finally {
      authRequestPending.current = false;
    }
  };

  const handleDeleteAccount = async () => {
    if (authRequestPending.current) throw new Error("Another account action is running. Please wait.");
    const session = readAppSession();
    if (!session) throw new Error("Reconnect your Finance Tracker account before deleting it.");
    authRequestPending.current = true;
    try {
      await deleteAppAccount(session);
      let localCleanupFailed = false;
      try { clearAccountLocalData(session.profile.sub); } catch { localCleanupFailed = true; }
      if (readAppSession()?.binding !== session.binding) return; // Preserve another account opened while the request was running.
      googleLogout();
      for (const key of [LEGACY_TOKEN_KEY, "ft_google_user", "ft_last_profile", SESSION_STORAGE_KEY]) {
        try { localStorage.removeItem(key); } catch { localCleanupFailed = true; }
      }
      closeSettingsModal();
      setGoogleUser(null);
      setDataOwnerSub(null);
      setGlobalData(INITIAL_UNIFIED_DATA);
      notifyAuthTokenChanged?.();
      setSignInError(
        localCleanupFailed
          ? "Cloud account deleted. This browser could not clear all cached copies; clear this site’s browser data to remove them."
          : ""
      );
      showToastRef.current(
        localCleanupFailed
          ? "Cloud account deleted. Browser cleanup needs attention."
          : "Finance Tracker account deleted."
      );
    } finally {
      authRequestPending.current = false;
    }
  };

  const handleGoogleLogout = async () => {
    if (authRequestPending.current) return;
    authRequestPending.current = true;
    try {
      const session = readAppSession();
      if (session) {
        await endAppSession(session);
        if (readAppSession()?.binding !== session.binding) return;
      }
      googleLogout();
      localStorage.removeItem(LEGACY_TOKEN_KEY);
      localStorage.removeItem("ft_google_user");
      localStorage.removeItem(SESSION_STORAGE_KEY);
      setGoogleUser(null);
      setDataOwnerSub(null);
      setGlobalData(INITIAL_UNIFIED_DATA);
      notifyAuthTokenChanged?.();
      showToastRef.current("Signed out");
    } catch {
      showToastRef.current("Could not sign out. Check your connection and try again.");
    } finally {
      authRequestPending.current = false;
    }
  };

  useEffect(() => {
    const handleStorageAuthChange = (e: StorageEvent) => {
      if (e.key === GUEST_MODE_KEY && !getFinanceSubject()) {
        const nextGuest = isGuestModeActive();
        if (!nextGuest && isGuestModeRef.current) {
          isGuestModeRef.current = false;
          setIsGuestMode(false);
          closeSettingsModal();
          setDataOwnerSub(null);
          latestDataRef.current = INITIAL_UNIFIED_DATA;
          setGlobalData(INITIAL_UNIFIED_DATA);
        }
        return;
      }
      if (
        e.key === LEGACY_TOKEN_KEY ||
        e.key === SESSION_STORAGE_KEY ||
        e.key === "ft_google_user" ||
        e.key === null
      ) {
        const nextSub = getFinanceSubject();
        if (!nextSub) {
          setGoogleUser(null);
          if (!isGuestModeRef.current) {
            setDataOwnerSub(null);
            setGlobalData(INITIAL_UNIFIED_DATA);
          }
        } else {
          if (isGuestModeRef.current) {
            setGuestModeActive(false);
            isGuestModeRef.current = false;
            setIsGuestMode(false);
          }
          if (dataOwnerSub !== nextSub) {
            setDataOwnerSub(nextSub);
            setGlobalData(safeLoadAll(nextSub));
          }
          const session = readAppSession();
          const savedUser = localStorage.getItem("ft_google_user");
          if (session) {
            setGoogleUser(session.profile);
          } else if (savedUser) {
            try {
              setGoogleUser(JSON.parse(savedUser));
            } catch {
              setGoogleUser({ sub: nextSub });
            }
          }
        }
      }
    };
    window.addEventListener("storage", handleStorageAuthChange);
    return () => window.removeEventListener("storage", handleStorageAuthChange);
  }, [closeSettingsModal, dataOwnerSub, latestDataRef, safeLoadAll, setDataOwnerSub, setGlobalData]);

  return {
    googleUser,
    signInError,
    isGuestMode,
    isGuestModeRef,
    pendingGuestMigration,
    setPendingGuestMigration,
    getActiveOwnerSub,
    handleEnterGuestMode,
    handleExitGuestMode,
    handleClearGuestData,
    handleGoogleSuccess,
    handleDeleteAccount,
    handleGoogleLogout,
  };
}
