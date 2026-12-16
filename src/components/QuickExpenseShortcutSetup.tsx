import React, { useEffect, useRef, useState } from "react";
import { Copy, Download, Link2, RefreshCw } from "lucide-react";
import { UnifiedFinanceData } from "../types/finance";
import { getDefaultExpenseWalletId } from "../utils/financeHelpers";
import { getFinanceAuth } from "../utils/financeAuth";

const SHORTCUT_URL = "/shortcuts/Finance%20Tracker%20Quick%20Expense.shortcut";
const SHORTCUT_FILENAME = "Finance Tracker Quick Expense.shortcut";

function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  return (window.navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia?.("(display-mode: standalone)").matches === true;
}

interface Connection { connected: boolean; walletId?: string; walletLabel?: string; walletSelection?: "each-run" | "fixed"; expiresAt?: number; }
export function QuickExpenseShortcutSetup({ globalData }: { globalData: UnifiedFinanceData }) {
  const [open, setOpen] = useState(false);
  const [connection, setConnection] = useState<Connection>();
  const [walletId, setWalletId] = useState(() => getDefaultExpenseWalletId("Food & Dining", globalData.settings, globalData.wallets));
  const [token, setToken] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const mounted = useRef(true);
  const owner = getFinanceAuth().key;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { setToken(""); setConnection(undefined); setOpen(false); setStatus(""); setBusy(false); setWalletId(getDefaultExpenseWalletId("Food & Dining", globalData.settings, globalData.wallets)); }, [owner]);

  const handleInstallClick = async (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!isStandalonePwa()) return;
    event.preventDefault();
    if (sharing) return;
    setSharing(true);
    setStatus("");
    try {
      const response = await fetch(SHORTCUT_URL, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load shortcut file.");
      const blob = await response.blob();
      const file = new File([blob], SHORTCUT_FILENAME, { type: "application/x-apple-shortcut" });
      if (typeof navigator.share === "function" && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        await navigator.share({ files: [file], title: "Finance Tracker Quick Actions" });
        if (mounted.current) setStatus("Opened Share Sheet. Choose Shortcuts, tap Add Shortcut, and paste your key.");
        return;
      }
      window.open(SHORTCUT_URL, "_blank", "noopener,noreferrer");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      window.open(SHORTCUT_URL, "_blank", "noopener,noreferrer");
    } finally {
      if (mounted.current) setSharing(false);
    }
  };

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
      if (action === "connect") {
        setToken(result.token);
        try {
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(result.token);
            if (mounted.current && getFinanceAuth().key === auth.key) setStatus("Private key created and copied. Now tap Add to Apple Shortcuts and paste it when asked.");
          } else {
            setStatus("Connection created. Copy the private key below, then tap Add to Apple Shortcuts.");
          }
        } catch {
          if (mounted.current && getFinanceAuth().key === auth.key) setStatus("Connection created. Copy the private key below, then tap Add to Apple Shortcuts.");
        }
      } else {
        setToken("");
        if (action === "refresh") setStatus("Wallets refreshed and connection renewed. Your existing Apple Shortcut key still works.");
        if (action === "disconnect") setStatus("Disconnected. This shortcut can no longer save expenses, transfers, or added money.");
      }
    } catch (error) {
      if (mounted.current && getFinanceAuth().key === auth.key) setStatus(error instanceof Error ? error.message : "Could not connect. Try again.");
    } finally { if (mounted.current && getFinanceAuth().key === auth.key) setBusy(false); }
  };
  const wallets = Object.keys(globalData.wallets).filter(id => !globalData.settings?.archivedWallets?.some(wallet => wallet.id === id));
  const walletLabel = (id: string) => globalData.settings?.customWallets?.find(wallet => wallet.id === id)?.label ?? globalData.settings?.walletLabels?.[id] ?? id;
  return <div className="space-y-3">
    <p>Record an <strong>Expense</strong>, <strong>Transfer</strong>, or <strong>Add Money</strong> straight from your iPhone. The shortcut asks which wallet to use each time.</p>
    <div className="space-y-2 rounded-xl border border-subtle p-3">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Step 1 · Connect &amp; copy key</div>
      <button type="button" aria-expanded={open} onClick={() => { setOpen(value => !value); if (!open) void request(); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-fill px-3 font-semibold text-primary hover:bg-fill-strong"><Link2 size={14} /> Automatic saving</button>
      {open && <div className="space-y-3 border-t border-subtle pt-3">
        {connection?.connected ? (
          <>
            <p className="font-medium text-primary">{connection.walletSelection === "each-run" ? "Connected to your active wallets" : `Fixed wallet: ${connection.walletLabel}. Refresh or replace to enable wallet choices`}. Expires {new Date(connection.expiresAt!).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.</p>
            <button type="button" disabled={busy || !wallets.includes(walletId)} onClick={() => { if (window.confirm("Refresh your connected wallets and extend expiry using the same private key?")) void request("refresh"); }} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-fill px-3 font-semibold text-primary hover:bg-fill-strong disabled:opacity-50"><RefreshCw size={13} /> {busy ? "Please wait…" : "Refresh wallets & renew"}</button>
            <details className="rounded-lg border border-subtle p-2.5">
              <summary className="cursor-pointer text-xs font-semibold text-muted hover:text-primary">More options</summary>
              <div className="mt-3 space-y-3">
                <label className="block space-y-1 text-xs font-medium text-primary">Default first wallet in list
                  <select aria-label="Preferred shortcut wallet" value={walletId} onChange={e => setWalletId(e.target.value)} disabled={busy} className="block w-full rounded-lg border border-subtle bg-surface-input px-3 py-2 text-primary">{wallets.map(id => <option key={id} value={id}>{walletLabel(id)}</option>)}</select>
                </label>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy || !wallets.includes(walletId)} onClick={() => { if (window.confirm("Replace the current connection? The old key will stop working. Allow this shortcut to record expenses, transfers, and added money using your currently active, synced wallets?")) void request("connect"); }} className="min-h-11 rounded-xl bg-fill px-3 font-semibold text-primary disabled:opacity-50">Replace connection</button>
                  <button type="button" disabled={busy} onClick={() => { if (window.confirm("Disconnect automatic shortcut saving?")) void request("disconnect"); }} className="min-h-11 rounded-xl px-3 font-semibold text-rose-500 disabled:opacity-50">Disconnect</button>
                </div>
              </div>
            </details>
          </>
        ) : (
          <div className="space-y-2.5">
            <p>Creates a private key and copies it automatically. You can refresh new wallets later without re-pasting the key.</p>
            <button type="button" disabled={busy || !wallets.includes(walletId)} onClick={() => { if (window.confirm("Allow this shortcut to record expenses, transfers, and added money using your currently active, synced wallets?")) void request("connect"); }} className="min-h-11 rounded-xl bg-fill px-3 font-semibold text-primary hover:bg-fill-strong disabled:opacity-50">{busy ? "Please wait…" : "Create connection"}</button>
          </div>
        )}
        {token && <div className="space-y-2">
          <p>This key is shown once. Paste it into the shortcut’s setup screen and keep the configured shortcut private.</p>
          <label className="block font-medium text-primary">Private shortcut key<input aria-label="Private shortcut key" readOnly type="password" value={token} onFocus={e => e.currentTarget.select()} className="mt-1 block w-full min-w-0 rounded-lg border border-subtle bg-surface-input px-3 py-2" /></label>
          <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(token); setStatus("Private key copied. Paste it into the shortcut’s setup question."); } catch { setStatus("Select and copy the private key above."); } }} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-fill px-3 font-semibold text-primary"><Copy size={14} /> Copy private key</button>
        </div>}
      </div>}
    </div>
    <div className="space-y-2 rounded-xl border border-subtle p-3">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Step 2 · Install &amp; trigger</div>
      <a href={SHORTCUT_URL} download={SHORTCUT_FILENAME} target="_blank" rel="noopener noreferrer" onClick={handleInstallClick} aria-describedby="shortcut-return-help" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-fill px-3 font-semibold text-primary hover:bg-fill-strong"><Download size={15} /> {sharing ? "Opening…" : "Add to Apple Shortcuts"}</a>
      <p id="shortcut-return-help">On iPhone Home Screen, tap <strong>Shortcuts</strong> in the sheet (or <strong>Open in “Shortcuts”</strong>), tap <strong>Add Shortcut</strong>, and paste your key. To return here on iPhone, tap Finance Tracker on your Home Screen.</p>
      <p>Apple doesn’t allow web apps to open iOS Settings or turn on Back Tap automatically. Fastest triggers: iPhone <strong>Action Button</strong>, <strong>Control Center / Lock Screen</strong>, or <strong>Accessibility → Touch → Back Tap</strong>.</p>
    </div>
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
    {status && <p role="status">{status}</p>}
  </div>;
}
