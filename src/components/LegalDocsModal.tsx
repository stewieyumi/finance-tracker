import React, { useState } from "react";
import { ShieldCheck, FileText, X } from "lucide-react";
import { Modal } from "./ui/Modal";

export type LegalDocTab = "privacy" | "terms";

interface LegalDocsModalProps {
  isOpen: boolean;
  initialTab?: LegalDocTab;
  onClose: () => void;
}

export const LegalDocsModal: React.FC<LegalDocsModalProps> = ({
  isOpen,
  initialTab = "privacy",
  onClose,
}) => {
  const [tabOverride, setTabOverride] = useState<{ open: boolean; initial: LegalDocTab; tab: LegalDocTab } | null>(null);
  const activeTab: LegalDocTab =
    tabOverride && tabOverride.open === isOpen && tabOverride.initial === initialTab
      ? tabOverride.tab
      : initialTab;
  const setActiveTab = (tab: LegalDocTab) => setTabOverride({ open: isOpen, initial: initialTab, tab });

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      variant="floating"
      ariaLabel={activeTab === "privacy" ? "Privacy Policy" : "Terms of Service"}
    >
      <div className="flex max-h-[86dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-subtle bg-surface-elevated shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-subtle px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-600/15 text-blue-400">
              {activeTab === "privacy" ? (
                <ShieldCheck size={20} aria-hidden="true" />
              ) : (
                <FileText size={20} aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-strong">
                {activeTab === "privacy" ? "Privacy Policy" : "Terms of Service"}
              </h2>
              <p className="text-xs text-muted">Last updated December 2026</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal document"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted transition hover:bg-fill hover:text-strong"
          >
            <X size={18} />
          </button>
        </header>

        <div className="shrink-0 border-b border-subtle px-5 py-2.5 sm:px-6">
          <div role="tablist" aria-label="Legal documents" className="grid grid-cols-2 gap-1.5 rounded-xl bg-fill p-1">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "privacy"}
              onClick={() => setActiveTab("privacy")}
              className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition ${
                activeTab === "privacy"
                  ? "bg-surface-elevated text-strong shadow-sm"
                  : "text-muted hover:text-primary"
              }`}
            >
              Privacy Policy
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "terms"}
              onClick={() => setActiveTab("terms")}
              className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition ${
                activeTab === "terms"
                  ? "bg-surface-elevated text-strong shadow-sm"
                  : "text-muted hover:text-primary"
              }`}
            >
              Terms of Service
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs leading-relaxed text-secondary sm:px-6">
          {activeTab === "privacy" ? (
            <>
              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-strong">1. Data we store</h3>
                <p>
                  When you sign in with Google, Finance Tracker stores your Google account ID, name, verified email,
                  and profile photo to identify your account. Your financial records (wallets, commitments, inflows,
                  gigs, expenses, goals, and preferences) are saved in your browser and synced to isolated per-account
                  cloud storage (Upstash Redis) protected by an HttpOnly session cookie.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-strong">2. What is sent to AI</h3>
                <p>
                  AI features are strictly opt-in per action. Receipt images are sent to Google Gemini only when you
                  explicitly tap <strong>Scan</strong>, and pasted notes are sent only when you tap{" "}
                  <strong>Review Items</strong> (you can always choose <strong>Parse Offline</strong> to keep notes
                  entirely on your device). Finance Tracker does not store your receipt images or raw note text on the
                  server after extraction. Daily per-user usage counts are stored to prevent abuse.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-strong">3. Optional integrations</h3>
                <p>
                  If you choose to connect Apple Calendar (iCloud), your app-specific password is encrypted at rest on
                  the server and can be disconnected anytime. If you create a Quick Expense shortcut key, you can revoke
                  or regenerate it anytime in Settings.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-strong">4. Feedback &amp; automatic error reports</h3>
                <p>
                  When you submit a message through <strong>Account → Feedback &amp; Help</strong>, Finance Tracker
                  stores your text, optional non-sensitive device details (screen size, theme, currency code, and
                  app/browser mode), and—if you are signed in—your name and email (capped at the 200 most recent
                  submissions) so the developer can investigate and respond. If an unexpected client crash occurs,
                  Finance Tracker may also send a minimal technical error report (error message, code stack location,
                  and non-sensitive display info—never balances, wallets, transactions, or tokens; capped at 100 recent
                  reports).
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-strong">5. Your control &amp; deletion</h3>
                <p>
                  You can export a full JSON or plain-text Notes backup anytime, sign out to end your session, or
                  permanently delete your account, cloud records, and matching feedback submissions from{" "}
                  <strong>Settings → Account → Delete Account</strong>.
                </p>
              </section>
            </>
          ) : (
            <>
              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-strong">1. Personal planning tool</h3>
                <p>
                  Finance Tracker is a personal budgeting, expense tracking, and schedule organization tool. It does not
                  connect directly to your bank accounts and does not provide financial, tax, legal, or investment
                  advice.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-strong">2. Accuracy &amp; AI review</h3>
                <p>
                  You remain responsible for reviewing all balances, transactions, and AI-extracted receipt or note
                  items before saving them. Always keep periodic backups using JSON Export or Export to Notes.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-strong">3. Fair use &amp; limits</h3>
                <p>
                  AI receipt scanning and smart note parsing are subject to per-user daily limits to keep the service
                  reliable for everyone. Automated abuse, scraping, or attempts to bypass authentication or quotas are
                  prohibited.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-strong">4. Availability</h3>
                <p>
                  Finance Tracker is provided &ldquo;as is&rdquo; without warranties of uninterrupted availability. You
                  may stop using the service and delete your account at any time.
                </p>
              </section>
            </>
          )}
        </div>

        <footer className="flex shrink-0 justify-end border-t border-subtle px-5 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-xl bg-blue-600 px-5 text-xs font-semibold text-white transition hover:bg-blue-500"
          >
            Done
          </button>
        </footer>
      </div>
    </Modal>
  );
};
