import React, { useState } from "react";
import { RefreshCw } from "lucide-react";

interface AppUpdateBannerProps {
  isEditing: boolean;
  isSyncing: boolean;
  syncNeedsSignIn: boolean;
  hasActiveConflict: boolean;
  hasInitialSyncCompleted: boolean;
  canReloadSafely: () => boolean;
  onBlocked: (message: string) => void;
  onReload?: () => void;
}

export function triggerCacheBustingReload() {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set("_u", String(Date.now()));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}

export function AppUpdateBanner({
  isEditing, isSyncing, syncNeedsSignIn, hasActiveConflict,
  hasInitialSyncCompleted, canReloadSafely, onBlocked, onReload,
}: AppUpdateBannerProps) {
  const [confirming, setConfirming] = useState(false);
  const [reloading, setReloading] = useState(false);

  const checkBlockReason = (): string | null => {
    // Includes child-owned forms (expense, wallet, payday) as well as app dialogs.
    if (isEditing || document.querySelector('form, [aria-modal="true"], dialog[open]')) {
      return "Finish or cancel your open entry before updating the app.";
    }
    if (syncNeedsSignIn) {
      return "Reconnect cloud sync before updating the app.";
    }
    if (hasActiveConflict) {
      return "Resolve the sync conflict before updating the app.";
    }
    if (!hasInitialSyncCompleted || isSyncing || !canReloadSafely()) {
      return "Wait for your changes to finish syncing before updating the app.";
    }
    return null;
  };

  const requestRefresh = () => {
    const blocked = checkBlockReason();
    if (blocked) {
      setConfirming(false);
      onBlocked(blocked);
      return;
    }
    setConfirming(true);
  };

  const confirmRefresh = () => {
    const blocked = checkBlockReason();
    if (blocked) {
      setConfirming(false);
      onBlocked(blocked);
      return;
    }
    setReloading(true);
    if (onReload) onReload();
    else triggerCacheBustingReload();
  };

  if (confirming) {
    return (
      <div
        role="group"
        aria-label="Confirm app update"
        className="flex min-h-11 max-w-full flex-wrap items-center justify-center gap-2 rounded-full border border-blue-400/30 bg-blue-600 px-3.5 py-1.5 text-xs text-white shadow-[0_0_30px_rgba(37,99,235,0.5)] animate-in fade-in duration-200"
      >
        <span className="flex items-center gap-1.5 pl-1 font-semibold">
          <RefreshCw size={13} aria-hidden="true" className={reloading ? "animate-spin shrink-0" : "shrink-0"} />
          {reloading ? "Updating…" : "Refresh to update?"}
        </span>
        {!reloading && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={confirmRefresh}
              className="min-h-8 rounded-full bg-white px-3 py-1 font-semibold text-blue-700 transition hover:bg-blue-50 active:scale-95"
            >
              Refresh now
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="min-h-8 rounded-full bg-blue-700/80 px-2.5 py-1 font-medium text-white/95 transition hover:bg-blue-700 active:scale-95"
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={requestRefresh}
      className="flex min-h-11 w-max max-w-full items-center gap-2.5 rounded-full bg-blue-600 px-5 py-2.5 text-xs text-white shadow-[0_0_30px_rgba(37,99,235,0.5)] transition-all hover:bg-blue-500 active:scale-95 cursor-pointer animate-in slide-in-from-top-8 duration-500"
    >
      <RefreshCw size={14} aria-hidden="true" className="shrink-0" />
      <span className="font-semibold tracking-wide">New update available. Tap to refresh.</span>
    </button>
  );
}
