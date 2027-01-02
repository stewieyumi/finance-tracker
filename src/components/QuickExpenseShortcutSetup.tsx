import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronRight, Copy, Download, Link2, RefreshCw, Smartphone, X, Zap } from "lucide-react";
import { UnifiedFinanceData } from "../types/finance";
import { QUICK_EXPENSE_HASH } from "../constants/config";
import { getDefaultExpenseWalletId } from "../utils/financeHelpers";
import { getFinanceAuth } from "../utils/financeAuth";
import {
  CURRENT_SHORTCUT_VERSION,
  evaluateShortcutMeta,
  readStoredShortcutMeta,
  StoredShortcutMeta,
  writeStoredShortcutMeta,
} from "../utils/shortcutMeta";
import { entryDialogStyles } from "./ui/dialogStyles";

const ICLOUD_SHORTCUT_URL = "https://www.icloud.com/shortcuts/910c30618c434096800f86b87f624028";
const SHORTCUT_FILE_URL = "/shortcuts/Finance%20Tracker%20Quick%20Expense.shortcut";
const SHORTCUT_FILENAME = "Finance Tracker Quick Expense.shortcut";

type SetupStep = 1 | 2 | 3;
type TriggerTab = "back-tap" | "action-button" | "control-center";

const TRIGGER_GUIDES: Record<TriggerTab, { label: string; badge: string; steps: string[]; note: string }> = {
  "back-tap": {
    label: "Back Tap",
    badge: "Any iPhone",
    steps: ["Settings", "Accessibility", "Touch", "Back Tap", "Double Tap", "Finance Tracker Quick Actions"],
    note: "Double-tap the back of your iPhone anytime to log an expense, transfer, or added money.",
  },
  "action-button": {
    label: "Action Button",
    badge: "iPhone 15 Pro+",
    steps: ["Settings", "Action Button", "Shortcut", "Choose a Shortcut", "Finance Tracker Quick Actions"],
    note: "Press and hold the side Action Button for instant 1-press logging.",
  },
  "control-center": {
    label: "Control Center",
    badge: "Fastest setup",
    steps: ["Swipe down top-right", "Tap +", "Add a Control", "Shortcuts", "Run Shortcut", "Finance Tracker Quick Actions"],
    note: "Works from your Lock Screen or anywhere on iPhone with one swipe and tap.",
  },
};

const UPDATE_KEY_STEPS = ["Shortcuts app", "Tap ••• on Finance Tracker", "Tap top Text box", "Select All", "Paste", "Done"];

function PathPills({ steps }: { steps: string[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {steps.map((step, index) => (
        <React.Fragment key={step}>
          <span className="inline-flex items-center rounded-lg border border-subtle bg-surface-elevated px-2.5 py-1 text-xs font-medium text-primary shadow-sm">
            {step}
          </span>
          {index < steps.length - 1 && <ChevronRight size={13} aria-hidden="true" className="shrink-0 text-faint" />}
        </React.Fragment>
      ))}
    </div>
  );
}

interface Connection { connected: boolean; walletId?: string; walletLabel?: string; walletSelection?: "each-run" | "fixed"; expiresAt?: number; }

export interface QuickExpenseShortcutSetupProps {
  globalData: UnifiedFinanceData;
  /** When true, renders as a direct clickable row inside SettingsModal (no dropdown). */
  settingsRow?: boolean;
  /** Opens the setup modal immediately (e.g. from the guided tour). */
  initialOpen?: boolean;
  highlight?: boolean;
  onOpenWebForm?: () => void;
  quickExpenseUrl?: string;
  onCopyQuickExpenseLink?: () => void;
  quickExpenseCopyStatus?: string;
}

export function QuickExpenseShortcutSetup({
  globalData,
  settingsRow = false,
  initialOpen = false,
  highlight = false,
  onOpenWebForm,
  quickExpenseUrl,
  onCopyQuickExpenseLink,
  quickExpenseCopyStatus,
}: QuickExpenseShortcutSetupProps) {
  const owner = getFinanceAuth().key;
  const dialogTitleId = useId();
  const [storedMeta, setStoredMeta] = useState<StoredShortcutMeta | null>(() => readStoredShortcutMeta(owner));
  const [open, setOpen] = useState(initialOpen);
  const [view, setView] = useState<"wizard" | "ready">(() => (storedMeta?.setupCompleted ? "ready" : "wizard"));
  const [step, setStep] = useState<SetupStep>(1);
  const [triggerTab, setTriggerTab] = useState<TriggerTab>("back-tap");
  const [connection, setConnection] = useState<Connection>();
  const [renderedAt] = useState(() => Date.now());
  const [walletId, setWalletId] = useState(() => getDefaultExpenseWalletId("Food & Dining", globalData.settings, globalData.wallets));
  const [token, setToken] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const [prevResetKey, setPrevResetKey] = useState(() => `${owner}|${initialOpen}`);
  const resetKey = `${owner}|${initialOpen}`;
  if (prevResetKey !== resetKey) {
    setPrevResetKey(resetKey);
    const nextMeta = readStoredShortcutMeta(owner);
    setToken("");
    setConnection(undefined);
    setStoredMeta(nextMeta);
    setOpen(initialOpen);
    setView(nextMeta?.setupCompleted ? "ready" : "wizard");
    setStep(1);
    setStatus("");
    setBusy(false);
    setWalletId(getDefaultExpenseWalletId("Food & Dining", globalData.settings, globalData.wallets));
  }

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open]);

  const request = async (action?: "connect" | "refresh" | "disconnect") => {
    const auth = getFinanceAuth();
    if (!auth.headers["X-Finance-Session"]) { setStatus("Reconnect your sign-in before setting up automatic saving."); return; }
    setBusy(true); setStatus("");
    try {
      const res = await fetch("/api/quick-expense", {
        method: action ? "POST" : "GET", cache: "no-store", signal: AbortSignal.timeout(15000), headers: { ...auth.headers, "Content-Type": "application/json", "X-Finance-Shortcut": "1" },
        ...(action ? { body: JSON.stringify({ action, ...(action === "connect" || action === "refresh" ? { walletId, walletSelection: "each-run" } : {}) }) } : {}),
      });
      const result = await res.json();
      if (!mounted.current || getFinanceAuth().key !== auth.key) return;
      if (!res.ok) throw new Error(result.message || "Could not update the connection. Try again.");
      setConnection(result);
      if (result.connected && typeof result.expiresAt === "number") {
        const currentMeta = readStoredShortcutMeta(auth.key);
        const nextMeta: StoredShortcutMeta = {
          owner: auth.key,
          expiresAt: result.expiresAt,
          walletSelection: result.walletSelection,
          setupCompleted: currentMeta?.setupCompleted,
          setupCompletedAt: currentMeta?.setupCompletedAt,
          shortcutVersion: currentMeta?.shortcutVersion,
          bannerDismissedAt: currentMeta?.bannerDismissedAt,
          bannerDismissedStatus: currentMeta?.bannerDismissedStatus,
        };
        writeStoredShortcutMeta(nextMeta);
        setStoredMeta(nextMeta);
      } else if (action === "disconnect") {
        writeStoredShortcutMeta(null);
        setStoredMeta(null);
        setView("wizard");
      } else if (!result.connected) {
        const currentMeta = readStoredShortcutMeta(auth.key);
        if (currentMeta?.setupCompleted) {
          const nextMeta: StoredShortcutMeta = {
            owner: auth.key,
            setupCompleted: true,
            setupCompletedAt: currentMeta.setupCompletedAt,
            shortcutVersion: currentMeta.shortcutVersion,
            bannerDismissedAt: currentMeta.bannerDismissedAt,
            bannerDismissedStatus: currentMeta.bannerDismissedStatus,
          };
          writeStoredShortcutMeta(nextMeta);
          setStoredMeta(nextMeta);
        } else {
          writeStoredShortcutMeta(null);
          setStoredMeta(null);
        }
      }
      if (action === "connect") {
        setToken(result.token);
        try {
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(result.token);
            if (mounted.current && getFinanceAuth().key === auth.key) setStatus("Private key created and copied. Now tap Next to add the shortcut.");
          } else {
            setStatus("Connection created. Copy the private key below, then tap Next.");
          }
        } catch {
          if (mounted.current && getFinanceAuth().key === auth.key) setStatus("Connection created. Copy the private key below, then tap Next.");
        }
      } else {
        setToken("");
        if (action === "refresh") setStatus("Wallets refreshed and renewed for 90 days. Your existing Apple Shortcut key still works—no need to copy or paste anything.");
        if (action === "disconnect") setStatus("Disconnected. This shortcut can no longer save expenses, transfers, or added money.");
      }
    } catch (error) {
      if (mounted.current && getFinanceAuth().key === auth.key) setStatus(error instanceof Error ? error.message : "Could not connect. Try again.");
    } finally { if (mounted.current && getFinanceAuth().key === auth.key) setBusy(false); }
  };

  const openModal = () => {
    const latestMeta = readStoredShortcutMeta(owner);
    setStoredMeta(latestMeta);
    setView(latestMeta?.setupCompleted ? "ready" : "wizard");
    setStep(1);
    setOpen(true);
    void request();
  };

  const markShortcutUpdated = () => {
    if (!owner) return;
    const currentMeta = readStoredShortcutMeta(owner);
    const nextMeta: StoredShortcutMeta = {
      owner,
      expiresAt: connection?.connected ? connection.expiresAt : (currentMeta?.expiresAt ?? storedMeta?.expiresAt),
      walletSelection: connection?.connected ? connection.walletSelection : (currentMeta?.walletSelection ?? storedMeta?.walletSelection),
      setupCompleted: currentMeta?.setupCompleted ?? storedMeta?.setupCompleted,
      setupCompletedAt: currentMeta?.setupCompletedAt ?? storedMeta?.setupCompletedAt ?? Date.now(),
      shortcutVersion: CURRENT_SHORTCUT_VERSION,
    };
    writeStoredShortcutMeta(nextMeta);
    setStoredMeta(nextMeta);
  };

  const finishSetup = () => {
    if (owner) {
      const nextMeta: StoredShortcutMeta = {
        owner,
        expiresAt: connection?.connected ? connection.expiresAt : storedMeta?.expiresAt,
        walletSelection: connection?.connected ? connection.walletSelection : storedMeta?.walletSelection,
        setupCompleted: true,
        setupCompletedAt: Date.now(),
        shortcutVersion: CURRENT_SHORTCUT_VERSION,
      };
      writeStoredShortcutMeta(nextMeta);
      setStoredMeta(nextMeta);
    }
    setOpen(false);
  };

  const startAgain = () => {
    setView("wizard");
    setStep(1);
  };

  const startShortcutUpdate = () => {
    setView("wizard");
    setStep(2);
  };

  const wallets = Object.keys(globalData.wallets).filter(id => !globalData.settings?.archivedWallets?.some(wallet => wallet.id === id));
  const walletLabel = (id: string) => globalData.settings?.customWallets?.find(wallet => wallet.id === id)?.label ?? globalData.settings?.walletLabels?.[id] ?? id;
  const effectiveExpiresAt = connection?.connected ? connection.expiresAt : storedMeta?.expiresAt;
  const { isExpired, isExpiringSoon, daysLeft, isMarkedDone, needsUpdate } = evaluateShortcutMeta(storedMeta, effectiveExpiresAt, renderedAt);
  const currentTrigger = TRIGGER_GUIDES[triggerTab];

  const moreOptionsDetails = (
    <details className="rounded-xl border border-subtle p-2.5">
      <summary className="cursor-pointer text-xs font-semibold text-muted hover:text-primary">More options</summary>
      <div className="mt-3 space-y-3 text-xs">
        <label className="block space-y-1 font-medium text-primary">Default first wallet in list
          <select aria-label="Preferred shortcut wallet" value={walletId} onChange={e => setWalletId(e.target.value)} disabled={busy} className="block w-full rounded-lg border border-subtle bg-surface-input px-3 py-2 text-primary">{wallets.map(id => <option key={id} value={id}>{walletLabel(id)}</option>)}</select>
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy || !wallets.includes(walletId)} onClick={() => { if (window.confirm("Replace the current connection? The old key will stop working. Allow this shortcut to record expenses, transfers, and added money using your currently active, synced wallets?")) { setView("wizard"); setStep(1); void request("connect"); } }} className="min-h-11 rounded-xl bg-fill px-3 font-semibold text-primary disabled:opacity-50">Replace connection</button>
          <button type="button" disabled={busy} onClick={() => { if (window.confirm("Disconnect automatic shortcut saving?")) void request("disconnect"); }} className="min-h-11 rounded-xl px-3 font-semibold text-rose-500 disabled:opacity-50">Disconnect</button>
        </div>
        <div className="space-y-1.5 border-t border-subtle pt-2.5">
          <p className="font-semibold text-primary">How to update your key later</p>
          <PathPills steps={UPDATE_KEY_STEPS} />
        </div>
      </div>
    </details>
  );

  const webFormDetails = quickExpenseUrl ? (
    <details className="rounded-xl border border-subtle p-2.5 text-xs text-muted">
      <summary className="cursor-pointer font-semibold text-primary">Web form link &amp; troubleshooting</summary>
      <div className="mt-3 space-y-3">
        <p>Prefer the browser form instead of automatic saving? Open or copy the direct link below. In iPhone Settings → Accessibility → Touch → Back Tap you can run either your Apple Shortcut or a browser shortcut.</p>
        <div className="flex flex-wrap gap-2">
          <a href={QUICK_EXPENSE_HASH} onClick={() => { setOpen(false); onOpenWebForm?.(); }} className="inline-flex min-h-11 items-center rounded-xl bg-fill px-3 font-semibold text-primary hover:bg-fill-strong">Open Quick Expense</a>
          {onCopyQuickExpenseLink && <button type="button" onClick={onCopyQuickExpenseLink} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-fill px-3 font-semibold text-primary hover:bg-fill-strong"><Copy size={14} aria-hidden="true" /> Copy link</button>}
        </div>
        <label className="block font-medium text-primary" htmlFor="quick-expense-link">Quick Expense link</label>
        <input id="quick-expense-link" readOnly value={quickExpenseUrl} onFocus={event => event.currentTarget.select()} className="w-full min-w-0 rounded-lg border border-strong bg-surface-input px-3 py-2 text-xs text-primary" />
        {quickExpenseCopyStatus && <p role="status">{quickExpenseCopyStatus}</p>}
        <div className="border-t border-subtle pt-2.5">
          <p className="font-semibold text-primary">Shortcut not working on mobile data?</p>
          <ol className="mt-1.5 list-decimal space-y-1.5 pl-4">
            <li>Turn off Wi-Fi and open Finance Tracker in Safari to verify your mobile connection.</li>
            <li>In iPhone Settings → Cellular / Mobile Data, allow Shortcuts to use mobile data.</li>
            <li>If an expense may have been sent, check History before entering it again. There is no offline queue.</li>
          </ol>
          <a href="https://support.apple.com/guide/iphone/view-or-change-cellular-data-settings-iph3dd5f213/ios" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-9 items-center font-medium text-primary underline">Apple’s mobile data instructions</a>
        </div>
      </div>
    </details>
  ) : null;

  const setupModal = open && typeof document !== "undefined" ? createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={dialogTitleId}
      className="fixed inset-0 z-[210] flex items-end justify-center bg-[var(--bg-modal-scrim)] p-0 backdrop-blur-md sm:items-center sm:p-4 animate-in fade-in duration-200"
      onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}
    >
      <div className={`${entryDialogStyles.card} max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-b-none rounded-t-3xl sm:rounded-3xl`}>
        <div className={entryDialogStyles.header}>
          <div className="flex items-center gap-3">
            <div className={entryDialogStyles.icon}><Smartphone size={18} aria-hidden="true" /></div>
            <div>
              <h3 id={dialogTitleId} className="text-sm font-bold leading-tight text-strong">iPhone Shortcut Setup</h3>
              <p className="text-[11px] font-medium text-muted">Expense · Transfer · Add Money</p>
            </div>
          </div>
          <button type="button" aria-label="Close shortcut setup" onClick={() => setOpen(false)} className={entryDialogStyles.close}><X size={16} /></button>
        </div>

        {view === "ready" ? (
          <div className="space-y-3">
            <div className={`space-y-2 rounded-2xl border p-3.5 ${isExpired ? "border-rose-500/30 bg-rose-500/10" : isExpiringSoon ? "border-amber-500/30 bg-amber-500/10" : "border-emerald-500/30 bg-emerald-500/5"}`}>
              <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                <CheckCircle2 size={16} aria-hidden="true" className={isExpired ? "text-rose-500" : isExpiringSoon ? "text-amber-500" : "text-emerald-500"} />
                <span>{isExpired ? "Shortcut key expired" : isExpiringSoon ? `Shortcut expires in ${daysLeft} ${daysLeft === 1 ? "day" : "days"}` : "iPhone Shortcut is set up"}</span>
              </div>
              {effectiveExpiresAt && !isExpired ? (
                <p className="text-xs text-muted">
                  Active until {new Date(effectiveExpiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}. Renewing before expiry keeps your same key—no need to edit Apple Shortcuts.
                </p>
              ) : isExpired ? (
                <p className="text-xs text-muted">Your previous key expired. Tap Set up again to generate a fresh 90-day key and paste it into Apple Shortcuts.</p>
              ) : (
                <p className="text-xs text-muted">Need to reconnect, update your shortcut, or change your trigger? Run setup again anytime.</p>
              )}
            </div>

            {needsUpdate && !isExpired && (
              <div role="note" className="space-y-2 rounded-2xl border border-blue-500/35 bg-blue-500/10 p-3.5 text-xs">
                <p className="font-semibold text-strong">New Apple Shortcut available</p>
                <p className="leading-relaxed text-muted">
                  We created an updated 3-in-1 iPhone Shortcut supporting Expense, Transfer, and Add Money. Install the new version to stay up to date—your existing key keeps working.
                </p>
                <button
                  type="button"
                  onClick={startShortcutUpdate}
                  className={`${entryDialogStyles.primary} w-full`}
                >
                  <Download size={15} aria-hidden="true" /> Update shortcut now
                </button>
              </div>
            )}

            {effectiveExpiresAt && !isExpired && (
              <button
                type="button"
                disabled={busy || !wallets.includes(walletId)}
                onClick={() => { if (window.confirm("Refresh your connected wallets and extend expiry for 90 days using the same private key?")) void request("refresh"); }}
                className={`${entryDialogStyles.primary} w-full`}
              >
                <RefreshCw size={15} aria-hidden="true" /> {busy ? "Please wait…" : "Refresh wallets & renew"}
              </button>
            )}

            <button
              type="button"
              onClick={startAgain}
              className={effectiveExpiresAt && !isExpired
                ? "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-fill px-4 text-xs font-semibold text-primary transition hover:bg-fill-strong"
                : `${entryDialogStyles.primary} w-full`}
            >
              Set up again / Update shortcut
            </button>

            {status && <p role="status" className="text-xs text-primary">{status}</p>}
            {connection?.connected && moreOptionsDetails}
            {webFormDetails}
          </div>
        ) : (
          <>
            <nav aria-label="Setup steps" className="mb-4 grid grid-cols-3 gap-1.5 rounded-xl bg-fill p-1">
              {([
                { id: 1, label: "1. Key", done: Boolean(connection?.connected || token) },
                { id: 2, label: "2. Install", done: step > 2 },
                { id: 3, label: "3. Trigger", done: isMarkedDone },
              ] as const).map(item => (
                <button
                  key={item.id}
                  type="button"
                  aria-current={step === item.id ? "step" : undefined}
                  onClick={() => setStep(item.id)}
                  className={`flex min-h-9 items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold transition ${step === item.id ? "bg-surface-elevated text-strong shadow-sm" : "text-muted hover:text-primary"}`}
                >
                  {item.done && <Check size={12} aria-hidden="true" className="text-emerald-500" />}
                  {item.label}
                </button>
              ))}
            </nav>

            {step === 1 && (
              <div className="space-y-3">
                {connection?.connected ? (
                  <div className="space-y-3 rounded-2xl border border-subtle bg-surface p-3.5">
                    <p className="text-xs font-semibold text-primary">
                      {connection.walletSelection === "each-run" ? "Connected to your active wallets" : `Fixed wallet: ${connection.walletLabel}. Refresh or replace to enable wallet choices`}. Expires {new Date(connection.expiresAt!).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.
                    </p>
                    <p className="text-xs text-muted">Renewing before expiry keeps your same key—you don’t need to open Apple Shortcuts.</p>
                    <button type="button" disabled={busy || !wallets.includes(walletId)} onClick={() => { if (window.confirm("Refresh your connected wallets and extend expiry for 90 days using the same private key?")) void request("refresh"); }} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-fill px-3 text-xs font-semibold text-primary hover:bg-fill-strong disabled:opacity-50"><RefreshCw size={14} /> {busy ? "Please wait…" : "Refresh wallets & renew"}</button>
                    {moreOptionsDetails}
                  </div>
                ) : (
                  <div className="space-y-3 rounded-2xl border border-subtle bg-surface p-3.5">
                    <p className="text-xs leading-relaxed text-muted">Creates a private 90-day key for your synced wallets and copies it straight to your clipboard.</p>
                    <button type="button" disabled={busy || !wallets.includes(walletId)} onClick={() => { if (window.confirm("Allow this shortcut to record expenses, transfers, and added money using your currently active, synced wallets?")) void request("connect"); }} className={`${entryDialogStyles.primary} w-full`}>{busy ? "Please wait…" : "Create connection"}</button>
                  </div>
                )}

                {token && (
                  <div className="space-y-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
                    <p className="text-xs font-semibold text-primary">Key copied! Keep this private—it is only shown once.</p>
                    <label className="block text-xs font-medium text-primary">Private shortcut key
                      <input aria-label="Private shortcut key" readOnly type="password" autoComplete="off" value={token} onFocus={e => e.currentTarget.select()} className="mt-1 block w-full min-w-0 rounded-lg border border-subtle bg-surface-input px-3 py-2" />
                    </label>
                    <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(token); setStatus("Private key copied. Paste it into Apple Shortcuts."); } catch { setStatus("Select and copy the private key above."); } }} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-fill px-3 text-xs font-semibold text-primary hover:bg-fill-strong"><Copy size={14} /> Copy private key</button>
                    <div className="space-y-1.5 border-t border-subtle pt-2.5">
                      <p className="text-xs font-semibold text-primary">Already installed? Update your key:</p>
                      <PathPills steps={UPDATE_KEY_STEPS} />
                    </div>
                  </div>
                )}

                {status && <p role="status" className="text-xs text-primary">{status}</p>}

                <div className="flex justify-end pt-1">
                  <button type="button" onClick={() => setStep(2)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-fill px-4 text-xs font-semibold text-primary hover:bg-fill-strong">
                    Next: Install shortcut <ArrowRight size={14} aria-hidden="true" />
                  </button>
                </div>

                {webFormDetails}
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div className="space-y-3 rounded-2xl border border-subtle bg-surface p-3.5">
                  <p className="text-xs leading-relaxed text-muted">Install the 3-in-1 shortcut on your iPhone, then paste your key when Apple Shortcuts asks.</p>
                  <a href={ICLOUD_SHORTCUT_URL} target="_blank" rel="noopener noreferrer" onClick={markShortcutUpdated} className={`${entryDialogStyles.primary} w-full text-center`}><Download size={15} /> Add to Apple Shortcuts</a>
                  <p className="text-xs text-muted">Opens Apple Shortcuts directly. Switch back to Finance Tracker when done—you’ll stay right here.</p>
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">What to tap on iPhone</p>
                    <PathPills steps={["Add to Apple Shortcuts", "Set Up Shortcut", "Paste key", "Add Shortcut"]} />
                  </div>
                  <a href={SHORTCUT_FILE_URL} download={SHORTCUT_FILENAME} target="_blank" rel="noopener noreferrer" onClick={markShortcutUpdated} className="inline-flex min-h-9 items-center text-xs font-medium text-muted underline hover:text-primary">Download .shortcut file instead</a>
                </div>

                {status && <p role="status" className="text-xs text-primary">{status}</p>}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button type="button" onClick={() => setStep(1)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-fill px-3 text-xs font-semibold text-primary hover:bg-fill-strong"><ArrowLeft size={14} aria-hidden="true" /> Back</button>
                  <button type="button" onClick={() => setStep(3)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-fill px-4 text-xs font-semibold text-primary hover:bg-fill-strong">Next: Pick trigger <ArrowRight size={14} aria-hidden="true" /></button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div role="tablist" aria-label="iPhone trigger options" className="grid grid-cols-3 gap-1.5 rounded-xl bg-fill p-1">
                  {(["back-tap", "action-button", "control-center"] as const).map(tab => (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={triggerTab === tab}
                      onClick={() => setTriggerTab(tab)}
                      className={`min-h-9 rounded-lg px-2 text-xs font-semibold transition ${triggerTab === tab ? "bg-surface-elevated text-strong shadow-sm" : "text-muted hover:text-primary"}`}
                    >
                      {TRIGGER_GUIDES[tab].label}
                    </button>
                  ))}
                </div>

                <div className="space-y-3 rounded-2xl border border-subtle bg-surface p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-primary">{currentTrigger.label}</span>
                    <span className="rounded-full bg-fill px-2 py-0.5 text-[10px] font-medium text-muted">{currentTrigger.badge}</span>
                  </div>
                  <PathPills steps={currentTrigger.steps} />
                  <p className="text-xs leading-relaxed text-muted">{currentTrigger.note}</p>
                </div>

                <p className="text-[11px] leading-relaxed text-muted">Apple doesn’t allow web apps to open iOS Settings automatically, so follow the path above once.</p>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button type="button" onClick={() => setStep(2)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-fill px-3 text-xs font-semibold text-primary hover:bg-fill-strong"><ArrowLeft size={14} aria-hidden="true" /> Back</button>
                  <button type="button" onClick={finishSetup} className={`${entryDialogStyles.primary} px-5`}>Done</button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>,
    document.body
  ) : null;

  if (settingsRow) {
    const statusBadge = isExpired
      ? { label: "Expired", cls: "bg-rose-500/15 text-rose-500" }
      : isExpiringSoon
        ? { label: `Renew (${daysLeft}d)`, cls: "bg-amber-500/15 text-amber-500" }
        : needsUpdate
          ? { label: "Update", cls: "bg-blue-500/15 text-blue-400" }
          : isMarkedDone
            ? { label: "Set up", cls: "bg-emerald-500/15 text-emerald-500" }
            : { label: "iPhone", cls: "bg-fill text-muted" };

    return (
      <>
        <div className={`divide-y divide-subtle overflow-hidden rounded-2xl border border-subtle bg-surface-elevated ${highlight ? "ring-2 ring-blue-500/60" : ""}`}>
          <button
            type="button"
            data-guide-target="quick-expense"
            data-guide-interactive="open"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={openModal}
            className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm font-medium text-primary transition hover:bg-fill"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Zap size={16} aria-hidden="true" className="shrink-0" />
              <span className="truncate">Quick Expense</span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusBadge.cls}`}>{statusBadge.label}</span>
              <ChevronRight size={15} aria-hidden="true" className="text-muted" />
            </span>
          </button>
        </div>
        {setupModal}
      </>
    );
  }

  return <div className="space-y-3">
    <p>Record an <strong>Expense</strong>, <strong>Transfer</strong>, or <strong>Add Money</strong> straight from your iPhone. The shortcut asks which wallet to use each time.</p>
    {(isExpired || isExpiringSoon || needsUpdate) && (
      <div role="note" className={`rounded-xl border p-3 text-xs ${isExpired ? "border-rose-500/30 bg-rose-500/10 text-primary" : isExpiringSoon ? "border-amber-500/30 bg-amber-500/10 text-primary" : "border-blue-500/30 bg-blue-500/10 text-primary"}`}>
        {isExpired ? (
          <p><strong>Shortcut key expired.</strong> Tap <strong>Automatic saving</strong> to copy a new key, then update your Apple Shortcut in 3 steps.</p>
        ) : isExpiringSoon ? (
          <p><strong>Reminder:</strong> Your shortcut key expires in {daysLeft} {daysLeft === 1 ? "day" : "days"}. Tap <strong>Automatic saving</strong> → <strong>Refresh wallets &amp; renew</strong> to extend 90 days with the <strong>same key</strong>.</p>
        ) : (
          <p><strong>New Apple Shortcut available.</strong> We updated the iPhone shortcut to support Expense, Transfer, and Add Money. Tap <strong>Add to Apple Shortcuts</strong> to install the new version—your existing key keeps working.</p>
        )}
      </div>
    )}
    <div className="flex flex-wrap gap-2">
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={openModal} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white transition hover:bg-blue-500"><Link2 size={14} /> Automatic saving</button>
      <a href={ICLOUD_SHORTCUT_URL} target="_blank" rel="noopener noreferrer" onClick={markShortcutUpdated} aria-describedby="shortcut-return-help" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-fill px-3 text-xs font-semibold text-primary hover:bg-fill-strong"><Download size={15} /> Add to Apple Shortcuts</a>
    </div>
    <p id="shortcut-return-help" className="text-xs text-muted">Opens Apple Shortcuts directly on iPhone. Switch back to Finance Tracker when done—you’ll stay right here.</p>
    <details className="rounded-xl border border-subtle p-3">
      <summary className="min-h-11 cursor-pointer font-semibold text-primary">How to update your key later</summary>
      <div className="mt-2 space-y-2 text-xs">
        <p className="text-muted">Before expiry, tap <strong>Automatic saving → Refresh wallets &amp; renew</strong> to keep the same key with zero Apple Shortcuts changes. If expired or replaced:</p>
        <PathPills steps={UPDATE_KEY_STEPS} />
      </div>
    </details>
    <details className="rounded-xl border border-subtle p-3">
      <summary className="min-h-11 cursor-pointer font-semibold text-primary">Shortcut not working on mobile data?</summary>
      <ol className="mt-2 list-decimal space-y-2 pl-5">
        <li>Turn off Wi-Fi for this check and open Finance Tracker in Safari. If it cannot load, check your mobile connection first.</li>
        <li>In iPhone Settings → Cellular or Mobile Data, allow Shortcuts to use data if it appears in the app list.</li>
        <li>Open the shortcut in Apple’s Shortcuts app. If it works there, check the shortcut assigned to Back Tap or Action Button.</li>
        <li>If an expense may have been sent, check History before entering it again. A connection check in Safari does not confirm that Shortcuts can connect.</li>
      </ol>
      <p className="mt-2">Automatic saving needs internet. There is no offline queue.</p>
      <a href="https://support.apple.com/guide/iphone/view-or-change-cellular-data-settings-iph3dd5f213/ios" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center font-medium text-primary underline">Apple’s mobile data instructions</a>
    </details>
    {!open && status && <p role="status">{status}</p>}
    {setupModal}
  </div>;
}
