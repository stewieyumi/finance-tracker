import React, { useCallback, useId, useRef, useState } from "react";
import {
  Bug,
  CheckCircle2,
  Copy,
  HelpCircle,
  Inbox,
  Lightbulb,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { getFinanceAuth } from "../utils/financeAuth";
import { Modal } from "./ui/Modal";
import { entryDialogStyles } from "./ui/dialogStyles";

type FeedbackKind = "suggestion" | "bug" | "question";
type FeedbackStatus = "new" | "planned" | "done";
type ModalTab = "send" | "faq" | "inbox";

interface FeedbackDiagnostics {
  theme?: string;
  currency?: string;
  mode?: "signed-in" | "local";
  displayMode?: "pwa" | "browser";
  viewport?: string;
  platform?: string;
}

interface FeedbackItem {
  id: string;
  kind: FeedbackKind;
  area: string;
  title: string;
  details: string;
  status: FeedbackStatus;
  createdAt: string;
  submittedBy?: {
    mode: "signed-in" | "local";
    name?: string;
    email?: string;
  };
  diagnostics?: FeedbackDiagnostics;
}

interface ClientErrorLogItem {
  id: string;
  source: string;
  message: string;
  stack?: string;
  route?: string;
  createdAt: string;
  diagnostics?: FeedbackDiagnostics;
}

export interface FeedbackSupportModalProps {
  isOpen: boolean;
  onClose: () => void;
  isOwner?: boolean;
  isGuestMode?: boolean;
  theme?: string;
  currency?: string;
  isAppMode?: boolean;
  showToast?: (message: string) => void;
}

const APP_AREAS = [
  "Dashboard",
  "Wallets",
  "Bills & Income",
  "Expenses",
  "Budget & Goals",
  "Sync / Sign-In",
  "Other",
] as const;

const FAQ_ITEMS = [
  {
    q: "Why didn’t my wallet transfer count as spending?",
    a: "Moving money between your own wallets (for example, Bank → GCash) is a transfer, not an expense. Only an optional transfer fee counts toward spending so your totals stay accurate.",
  },
  {
    q: "How does Local Mode (Try without signing in) work?",
    a: "In Local Mode, your records stay privately in this browser without cloud sync. You can sign in with Google anytime from the Account tab to move local data into a new account without overwriting existing cloud accounts.",
  },
  {
    q: "How do Savings wallets and Sinking Fund goals work?",
    a: "Setting money aside as Savings inside a wallet does not move cash—it simply marks part of that balance as reserved so spending guides protect it. Sinking Fund goals automatically track recorded payments on linked Commitments.",
  },
  {
    q: "How do I back up or import my data?",
    a: "Open Account → Open Settings → Cloud Sync → Backups & recovery. You can export/import JSON backups, import Bank/E-Wallet CSV statements, or import/export plain text from Apple Notes or Google Keep.",
  },
  {
    q: "How does the iPhone Quick Expense Shortcut work?",
    a: "Open Settings → General → Quick Expense to generate a private 90-day key and install the 3-in-1 Apple Shortcut (Expense, Transfer, or Add Money). You can trigger it via Back Tap, Action Button, or Control Center.",
  },
  {
    q: "Is my financial data sent when I submit feedback?",
    a: "Never. Feedback only sends what you type. If you check “Include safe device info,” only non-sensitive technical details (screen size, theme, currency code, and app/browser mode) are attached—never balances, wallets, or transactions.",
  },
] as const;

export const FeedbackSupportModal: React.FC<FeedbackSupportModalProps> = ({
  isOpen,
  onClose,
  isOwner = false,
  isGuestMode = false,
  theme = "dark",
  currency = "PHP",
  isAppMode = false,
  showToast,
}) => {
  const id = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [activeTab, setActiveTab] = useState<ModalTab>("send");

  // Form state
  const [kind, setKind] = useState<FeedbackKind>("suggestion");
  const [area, setArea] = useState<string>("Dashboard");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");

  // Owner Inbox state
  const [inboxView, setInboxView] = useState<"feedback" | "crashes">("feedback");
  const [inboxItems, setInboxItems] = useState<FeedbackItem[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [inboxError, setInboxError] = useState("");
  const [inboxFilter, setInboxFilter] = useState<"all" | FeedbackStatus>("all");
  const [crashLogs, setCrashLogs] = useState<ClientErrorLogItem[]>([]);
  const [crashesLoading, setCrashesLoading] = useState(false);
  const [crashesError, setCrashesError] = useState("");

  const collectSafeDiagnostics = (): FeedbackDiagnostics => ({
    theme,
    currency,
    mode: isGuestMode ? "local" : "signed-in",
    displayMode: isAppMode ? "pwa" : "browser",
    viewport:
      typeof window !== "undefined"
        ? `${window.innerWidth}x${window.innerHeight}`
        : undefined,
    platform:
      typeof navigator !== "undefined" ? navigator.platform?.slice(0, 48) : undefined,
  });

  const loadInbox = useCallback(async () => {
    if (!isOwner) return;
    setInboxLoading(true);
    setInboxError("");
    try {
      const auth = getFinanceAuth();
      const res = await fetch("/api/feedback", {
        method: "GET",
        cache: "no-store",
        headers: { ...auth.headers },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setInboxError(data?.error || "Could not load feedback inbox.");
        return;
      }
      setInboxItems(Array.isArray(data?.items) ? data.items : []);
    } catch {
      setInboxError("Could not reach the feedback inbox right now.");
    } finally {
      setInboxLoading(false);
    }
  }, [isOwner]);

  const loadCrashLogs = useCallback(async () => {
    if (!isOwner) return;
    setCrashesLoading(true);
    setCrashesError("");
    try {
      const auth = getFinanceAuth();
      const res = await fetch("/api/client-error", {
        method: "GET",
        cache: "no-store",
        headers: { ...auth.headers },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setCrashesError(data?.error || "Could not load crash logs.");
        return;
      }
      setCrashLogs(Array.isArray(data?.errors) ? data.errors : []);
    } catch {
      setCrashesError("Could not reach crash logs right now.");
    } finally {
      setCrashesLoading(false);
    }
  }, [isOwner]);

  if (!isOpen) return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError("");
    const cleanTitle = title.trim();
    const cleanDetails = details.trim();
    if (cleanTitle.length < 3) {
      setFormError("Please enter a short summary (at least 3 characters).");
      return;
    }
    if (cleanDetails.length < 5) {
      setFormError("Please add a bit more detail (at least 5 characters).");
      return;
    }

    setSubmitting(true);
    try {
      const auth = getFinanceAuth();
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Finance-Feedback": "1",
          ...auth.headers,
        },
        body: JSON.stringify({
          kind,
          area,
          title: cleanTitle,
          details: cleanDetails,
          ...(includeDiagnostics ? { diagnostics: collectSafeDiagnostics() } : {}),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setFormError(data?.error || "Could not send feedback. You can copy your report below.");
        return;
      }
      setSubmittedId(data?.id || "sent");
      setTitle("");
      setDetails("");
      showToast?.("Thanks! Your feedback was sent.");
    } catch {
      setFormError("You appear to be offline or the server is unreachable. Use Copy report to save it.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyReport = async () => {
    const label = kind === "bug" ? "Bug Report" : kind === "suggestion" ? "Suggestion" : "Question";
    const lines = [
      `[${label} · ${area}] ${title.trim() || "(Untitled)"}`,
      "",
      details.trim() || "(No details)",
    ];
    if (includeDiagnostics) {
      const diag = collectSafeDiagnostics();
      lines.push(
        "",
        `Diagnostics: theme=${diag.theme}, currency=${diag.currency}, mode=${diag.mode}, display=${diag.displayMode}${diag.viewport ? `, viewport=${diag.viewport}` : ""}`
      );
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      showToast?.("Feedback copied to clipboard.");
    } catch {
      setFormError("Could not copy automatically. Select and copy your text above.");
    }
  };

  const handleStatusChange = async (itemId: string, status: FeedbackStatus) => {
    try {
      const auth = getFinanceAuth();
      const res = await fetch("/api/feedback", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...auth.headers },
        body: JSON.stringify({ id: itemId, status }),
      });
      if (!res.ok) {
        setInboxError("Could not update item status.");
        return;
      }
      setInboxItems(prev => prev.map(item => (item.id === itemId ? { ...item, status } : item)));
    } catch {
      setInboxError("Could not update item status.");
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    try {
      const auth = getFinanceAuth();
      const res = await fetch("/api/feedback", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", ...auth.headers },
        body: JSON.stringify({ id: itemId }),
      });
      if (!res.ok) {
        setInboxError("Could not delete item.");
        return;
      }
      setInboxItems(prev => prev.filter(item => item.id !== itemId));
    } catch {
      setInboxError("Could not delete item.");
    }
  };

  const handleDeleteCrash = async (errorId: string) => {
    try {
      const auth = getFinanceAuth();
      const res = await fetch("/api/client-error", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", ...auth.headers },
        body: JSON.stringify({ id: errorId }),
      });
      if (!res.ok) {
        setCrashesError("Could not delete crash log.");
        return;
      }
      setCrashLogs(prev => prev.filter(entry => entry.id !== errorId));
    } catch {
      setCrashesError("Could not delete crash log.");
    }
  };

  const handleClearAllCrashes = async () => {
    try {
      const auth = getFinanceAuth();
      const res = await fetch("/api/client-error", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", ...auth.headers },
        body: JSON.stringify({ clearAll: true }),
      });
      if (!res.ok) {
        setCrashesError("Could not clear crash logs.");
        return;
      }
      setCrashLogs([]);
    } catch {
      setCrashesError("Could not clear crash logs.");
    }
  };

  const filteredInbox =
    inboxFilter === "all"
      ? inboxItems
      : inboxItems.filter(item => item.status === inboxFilter);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      variant="floating"
      manageFocus
      initialFocusRef={headingRef}
      ariaLabel="Feedback and Help"
    >
      <div className={`${entryDialogStyles.card} max-w-lg !overflow-hidden flex min-h-0 flex-col gap-3.5`}>
        <header className="flex shrink-0 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className={entryDialogStyles.icon}>
              <MessageSquarePlus size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="text-base font-bold text-strong outline-none"
              >
                Feedback &amp; Help
              </h2>
              <p className="text-xs text-muted">
                Share a feature idea, report a bug, or browse quick answers.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close feedback and help"
            className={entryDialogStyles.close}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div
          role="tablist"
          aria-label="Feedback sections"
          className={`grid shrink-0 gap-1 rounded-xl bg-fill p-1 ${isOwner ? "grid-cols-3" : "grid-cols-2"}`}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "send"}
            onClick={() => setActiveTab("send")}
            className={`min-h-10 rounded-lg px-2 text-xs font-semibold transition ${
              activeTab === "send"
                ? "bg-surface-elevated text-strong shadow-sm"
                : "text-muted hover:text-primary"
            }`}
          >
            Send Feedback
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "faq"}
            onClick={() => setActiveTab("faq")}
            className={`min-h-10 rounded-lg px-2 text-xs font-semibold transition ${
              activeTab === "faq"
                ? "bg-surface-elevated text-strong shadow-sm"
                : "text-muted hover:text-primary"
            }`}
          >
            Help &amp; FAQ
          </button>
          {isOwner && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "inbox"}
              onClick={() => {
                setActiveTab("inbox");
                void loadInbox();
              }}
              className={`inline-flex min-h-10 items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold transition ${
                activeTab === "inbox"
                  ? "bg-surface-elevated text-strong shadow-sm"
                  : "text-muted hover:text-primary"
              }`}
            >
              <Inbox size={12} aria-hidden="true" />
              <span>Inbox</span>
            </button>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-0.5">
          {activeTab === "send" && (
            submittedId ? (
              <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-5 text-center space-y-3">
                <CheckCircle2 size={28} className="mx-auto text-emerald-400" aria-hidden="true" />
                <h3 className="text-sm font-bold text-strong">Thank you for your feedback!</h3>
                <p className="text-xs leading-relaxed text-muted">
                  Your {kind === "bug" ? "problem report" : kind === "suggestion" ? "feature idea" : "message"} was saved. Every suggestion helps make Finance Tracker better.
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSubmittedId(null)}
                    className="min-h-10 rounded-xl bg-fill px-4 text-xs font-semibold text-primary hover:bg-fill-strong"
                  >
                    Send another
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className={`${entryDialogStyles.primary} px-4 text-xs`}
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div role="group" aria-label="Feedback type" className="grid grid-cols-3 gap-2">
                  {([
                    { value: "suggestion", label: "Suggestion", icon: Lightbulb },
                    { value: "bug", label: "Problem", icon: Bug },
                    { value: "question", label: "Question", icon: HelpCircle },
                  ] as const).map(({ value, label, icon: Icon }) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={kind === value}
                      onClick={() => {
                        setKind(value);
                        setFormError("");
                      }}
                      className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-semibold transition ${
                        kind === value
                          ? "border-blue-500/50 bg-blue-500/15 text-blue-400"
                          : "border-subtle bg-surface-low text-muted hover:text-primary"
                      }`}
                    >
                      <Icon size={14} aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                <div>
                  <label htmlFor={`${id}-area`} className="mb-1 block text-[10px] font-semibold uppercase text-faint">
                    Area of the app
                  </label>
                  <select
                    id={`${id}-area`}
                    value={area}
                    onChange={e => setArea(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 text-xs text-strong outline-none focus:border-blue-500"
                  >
                    {APP_AREAS.map(opt => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor={`${id}-title`} className="mb-1 block text-[10px] font-semibold uppercase text-faint">
                    {kind === "bug" ? "What went wrong?" : kind === "suggestion" ? "Feature idea" : "Subject"}
                  </label>
                  <input
                    id={`${id}-title`}
                    type="text"
                    required
                    maxLength={120}
                    value={title}
                    onChange={e => {
                      setTitle(e.target.value);
                      setFormError("");
                    }}
                    placeholder={
                      kind === "bug"
                        ? "e.g. Amount box adds a leading zero"
                        : kind === "suggestion"
                          ? "e.g. Export monthly report to PDF"
                          : "e.g. How do sinking funds work?"
                    }
                    className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 text-xs text-strong outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label htmlFor={`${id}-details`} className="text-[10px] font-semibold uppercase text-faint">
                      Details
                    </label>
                    <span className="text-[10px] font-mono text-faint">{details.length}/1500</span>
                  </div>
                  <textarea
                    id={`${id}-details`}
                    required
                    rows={4}
                    maxLength={1500}
                    value={details}
                    onChange={e => {
                      setDetails(e.target.value);
                      setFormError("");
                    }}
                    placeholder={
                      kind === "bug"
                        ? "Steps to reproduce or what you expected to happen..."
                        : "Tell us how this would help your daily workflow..."
                    }
                    className="w-full rounded-xl border border-strong bg-surface-input p-3 text-xs text-strong outline-none focus:border-blue-500"
                  />
                </div>

                <label className="flex items-start gap-2.5 rounded-xl border border-subtle bg-surface-low p-3 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeDiagnostics}
                    onChange={e => setIncludeDiagnostics(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600"
                  />
                  <span className="min-w-0">
                    <span className="block font-semibold text-primary">Include safe device info</span>
                    <span className="block text-[11px] text-muted">
                      Only screen size, theme, currency, and app/browser mode. Never balances, wallets, or transactions.
                    </span>
                  </span>
                </label>

                {formError && (
                  <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-negative">
                    {formError}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleCopyReport}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-fill px-3.5 text-xs font-semibold text-primary transition hover:bg-fill-strong"
                  >
                    <Copy size={13} aria-hidden="true" />
                    <span>Copy report</span>
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className={`${entryDialogStyles.primary} flex-1 text-xs`}
                  >
                    <Send size={14} aria-hidden="true" />
                    <span>{submitting ? "Sending..." : "Send Feedback"}</span>
                  </button>
                </div>
              </form>
            )
          )}

          {activeTab === "faq" && (
            <div className="space-y-2">
              {FAQ_ITEMS.map(item => (
                <details
                  key={item.q}
                  className="rounded-2xl border border-subtle bg-surface-low px-3.5 py-2.5 text-xs"
                >
                  <summary className="cursor-pointer font-semibold text-primary leading-snug">
                    {item.q}
                  </summary>
                  <p className="mt-2 leading-relaxed text-muted">{item.a}</p>
                </details>
              ))}
            </div>
          )}

          {activeTab === "inbox" && isOwner && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-fill p-1">
                <button
                  type="button"
                  onClick={() => {
                    setInboxView("feedback");
                    void loadInbox();
                  }}
                  className={`min-h-8 rounded-lg px-2 text-[11px] font-semibold transition ${
                    inboxView === "feedback"
                      ? "bg-surface-elevated text-strong shadow-sm"
                      : "text-muted hover:text-primary"
                  }`}
                >
                  User Feedback
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInboxView("crashes");
                    void loadCrashLogs();
                  }}
                  className={`min-h-8 rounded-lg px-2 text-[11px] font-semibold transition ${
                    inboxView === "crashes"
                      ? "bg-surface-elevated text-strong shadow-sm"
                      : "text-muted hover:text-primary"
                  }`}
                >
                  Crash Logs
                </button>
              </div>

              {inboxView === "crashes" ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-muted">
                      Privacy-safe client crashes (max 100, zero financial data)
                    </span>
                    <div className="flex items-center gap-1.5">
                      {crashLogs.length > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleClearAllCrashes()}
                          className="min-h-8 rounded-lg bg-rose-500/10 px-2.5 text-[11px] font-semibold text-negative hover:bg-rose-500/20"
                        >
                          Clear all
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void loadCrashLogs()}
                        disabled={crashesLoading}
                        aria-label="Refresh crash logs"
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-fill px-2.5 text-[11px] font-semibold text-primary hover:bg-fill-strong disabled:opacity-50"
                      >
                        <RefreshCw size={11} className={crashesLoading ? "animate-spin" : ""} aria-hidden="true" />
                        <span>Refresh</span>
                      </button>
                    </div>
                  </div>

                  {crashesError && (
                    <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-negative">
                      {crashesError}
                    </p>
                  )}

                  {crashesLoading && crashLogs.length === 0 ? (
                    <p className="py-8 text-center text-xs text-muted">Loading crash logs...</p>
                  ) : crashLogs.length === 0 ? (
                    <p className="py-8 text-center text-xs text-faint italic">No client crashes logged.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {crashLogs.map(entry => (
                        <article
                          key={entry.id}
                          className="rounded-2xl border border-subtle bg-surface-low p-3 space-y-1.5 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="chip-rose rounded-md px-1.5 py-0.5 text-[10px] font-semibold">
                                  {entry.source}
                                </span>
                                {entry.route && (
                                  <span className="font-mono text-[10px] text-muted">{entry.route}</span>
                                )}
                              </div>
                              <h3 className="mt-1 break-words font-mono text-[11px] font-semibold text-strong">
                                {entry.message}
                              </h3>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleDeleteCrash(entry.id)}
                              aria-label={`Delete crash log ${entry.id}`}
                              className="rounded-lg p-1.5 text-faint transition hover:bg-rose-500/10 hover:text-rose-400"
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          </div>
                          {entry.stack && (
                            <details className="text-[10px] text-muted">
                              <summary className="cursor-pointer font-semibold text-primary">Stack trace</summary>
                              <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded-lg bg-surface-sunken p-2 font-mono text-[10px] leading-snug">
                                {entry.stack}
                              </pre>
                            </details>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-subtle pt-1 text-[10px] text-muted">
                            <span>{new Date(entry.createdAt).toLocaleString()}</span>
                            {entry.diagnostics && (
                              <span>
                                {[entry.diagnostics.theme, entry.diagnostics.displayMode, entry.diagnostics.viewport]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(["all", "new", "planned", "done"] as const).map(status => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setInboxFilter(status)}
                      className={`min-h-8 rounded-lg px-2.5 text-[11px] font-semibold capitalize transition ${
                        inboxFilter === status
                          ? "bg-blue-600 text-white"
                          : "bg-fill text-muted hover:text-primary"
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void loadInbox()}
                  disabled={inboxLoading}
                  aria-label="Refresh feedback inbox"
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-fill px-2.5 text-[11px] font-semibold text-primary hover:bg-fill-strong disabled:opacity-50"
                >
                  <RefreshCw size={11} className={inboxLoading ? "animate-spin" : ""} aria-hidden="true" />
                  <span>Refresh</span>
                </button>
              </div>

              {inboxError && (
                <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-negative">
                  {inboxError}
                </p>
              )}

              {inboxLoading && inboxItems.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted">Loading submissions...</p>
              ) : filteredInbox.length === 0 ? (
                <p className="py-8 text-center text-xs text-faint italic">No feedback submissions yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {filteredInbox.map(item => (
                    <article
                      key={item.id}
                      className="rounded-2xl border border-subtle bg-surface-low p-3 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold capitalize ${
                                item.kind === "bug"
                                  ? "chip-rose"
                                  : item.kind === "suggestion"
                                    ? "chip-blue"
                                    : "chip-amber"
                              }`}
                            >
                              {item.kind}
                            </span>
                            <span className="text-[10px] font-medium text-muted">{item.area}</span>
                          </div>
                          <h3 className="mt-1 font-bold text-strong">{item.title}</h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteItem(item.id)}
                          aria-label={`Delete feedback ${item.title}`}
                          className="rounded-lg p-1.5 text-faint transition hover:bg-rose-500/10 hover:text-rose-400"
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      </div>
                      <p className="whitespace-pre-wrap leading-relaxed text-secondary">{item.details}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-subtle text-[10px] text-muted">
                        <span>
                          {item.submittedBy?.email || (item.submittedBy?.mode === "local" ? "Local user" : "User")} ·{" "}
                          {new Date(item.createdAt).toLocaleDateString()}
                        </span>
                        <div className="flex items-center gap-1">
                          {(["new", "planned", "done"] as const).map(st => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => void handleStatusChange(item.id, st)}
                              className={`rounded-md px-2 py-0.5 font-semibold capitalize transition ${
                                item.status === st
                                  ? "bg-blue-600 text-white"
                                  : "bg-fill text-muted hover:text-primary"
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
