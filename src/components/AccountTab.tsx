import { GuideButton } from "./ContextGuideControls";
import { formatHistoryDate } from "../utils/transactionDates";
import React, { useState } from "react";
import { GoogleLogin } from "@react-oauth/google";
import { Settings, History, ArrowDownLeft, Calendar, Receipt, ArrowRight, FileText, Sparkles, Share2, Download, ShieldAlert, FileSpreadsheet, HardDrive, Trash2 } from "lucide-react";
import { TransactionHistoryItem } from "../types/finance";
import type { BackupReminderStatus } from "../utils/backupReminder";
import { LegalDocsModal, type LegalDocTab } from "./LegalDocsModal";
import { formatPHP } from "../utils/currency";

interface AccountTabProps {
  googleUser: any;
  isGuestMode?: boolean;
  onExitGuestMode?: () => void;
  onClearGuestData?: () => void;
  onGoogleLogout: () => void;
  onGoogleSuccess: (credentialResponse: any) => void;
  onGoogleError: () => void;
  onOpenSettings: () => void;
  onImportNotes?: () => void;
  onImportCsv?: () => void;
  onExportNotes?: () => void;
  onExportBackup?: () => void;
  backupStatus?: BackupReminderStatus;
  onDismissBackupReminder?: () => void;
  onOpenWhatsNew?: () => void;
  hasUnseenRelease?: boolean;
  onOpenInstallGuide?: () => void;
  isAppMode?: boolean;
  importInputRef: React.RefObject<HTMLInputElement | null>;
  onImportFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  allTransactions: TransactionHistoryItem[];
  onOpenLedger: () => void;
  onOpenTransactionHistory?: () => void;
  walletLabels?: Record<string, string>;
  formatDateTime: (dateStr: string, loggedAt?: string | number) => string;
}

export const AccountTab: React.FC<AccountTabProps> = ({
  googleUser,
  isGuestMode = false,
  onExitGuestMode,
  onClearGuestData,
  onGoogleLogout,
  onGoogleSuccess,
  onGoogleError,
  onOpenSettings,
  onImportNotes,
  onImportCsv,
  onExportNotes,
  onExportBackup,
  backupStatus,
  onDismissBackupReminder,
  onOpenWhatsNew,
  hasUnseenRelease = false,
  onOpenInstallGuide,
  isAppMode = false,
  importInputRef,
  onImportFile,
  allTransactions,
  onOpenLedger,
  onOpenTransactionHistory,
  walletLabels,
  formatDateTime,
}) => {
  const [legalTab, setLegalTab] = useState<LegalDocTab | null>(null);
  return (
    <div data-guide-screen="account" className="space-y-6 animate-in fade-in zoom-in-95 duration-400 ease-out">
      <GuideButton screen="account" name="Account" inPageHeader />
      <div className="flex flex-col items-center justify-center rounded-2xl bg-surface p-4 text-center sm:p-5">
        <div className="mb-4 flex w-full flex-col items-center gap-3 rounded-xl bg-surface-low p-4">
          {googleUser ? (
            <div className="flex flex-col items-center gap-2 w-full">
              {googleUser.picture && <img src={googleUser.picture} alt="Profile" className="w-12 h-12 rounded-full border border-strong shadow-md" />}
              <div className="text-sm font-bold text-strong">{googleUser.name}</div>
              <div className="text-[10px] text-muted mb-2">{googleUser.email}</div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2.5 w-full">
              {isGuestMode && (
                <span className="inline-flex items-center gap-1.5 rounded-full chip-blue px-2.5 py-1 text-[11px] font-semibold">
                  <HardDrive size={12} aria-hidden="true" /> Local-only mode (this device)
                </span>
              )}
              <div className="text-xs text-muted text-center mb-1">
                {isGuestMode
                  ? "Your finances are saved privately in this browser. Sign in with Google anytime to back up and sync across devices."
                  : "Sign in to sync your data securely."}
              </div>
              <GoogleLogin onSuccess={onGoogleSuccess} onError={onGoogleError} theme="filled_black" shape="pill" />
              {isGuestMode && (onExitGuestMode || onClearGuestData) && (
                <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                  {onExitGuestMode && (
                    <button
                      type="button"
                      onClick={onExitGuestMode}
                      className="min-h-9 rounded-lg px-2.5 text-xs font-medium text-muted transition hover:bg-fill hover:text-primary"
                    >
                      Back to sign-in screen
                    </button>
                  )}
                  {onClearGuestData && (
                    <button
                      type="button"
                      onClick={onClearGuestData}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-rose-400 transition hover:bg-rose-500/10"
                    >
                      <Trash2 size={12} aria-hidden="true" /> Clear local data
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-3 mx-auto w-full">
          <button data-guide-interactive="open" data-guide-target="settings" onClick={onOpenSettings} className="w-full px-6 py-3.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm rounded-xl transition shadow-lg shadow-blue-900/20 flex items-center justify-center gap-2"><Settings size={16} /> Open Settings</button>
        </div>
        {(onImportNotes || onExportNotes) && (
          <div className="mt-3 grid w-full grid-cols-2 gap-2">
            {onImportNotes && (
              <button type="button" onClick={onImportNotes} className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-fill px-3 text-xs font-semibold text-primary transition hover:bg-fill-strong sm:text-sm">
                <FileText size={15} aria-hidden="true" /> Import Notes
              </button>
            )}
            {onExportNotes && (
              <button type="button" onClick={onExportNotes} className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-fill px-3 text-xs font-semibold text-primary transition hover:bg-fill-strong sm:text-sm">
                <Share2 size={15} aria-hidden="true" /> Export Notes
              </button>
            )}
          </div>
        )}
        {onImportCsv && (
          <button type="button" onClick={onImportCsv} className="mt-2.5 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-fill px-4 text-sm font-semibold text-primary transition hover:bg-fill-strong">
            <FileSpreadsheet size={15} className="text-emerald-400" aria-hidden="true" />
            <span>Import Bank / E-Wallet CSV</span>
          </button>
        )}
        {onOpenWhatsNew && (
          <button type="button" onClick={onOpenWhatsNew} className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-fill px-4 text-sm font-semibold text-primary transition hover:bg-fill-strong">
            <Sparkles size={15} className="text-blue-400" aria-hidden="true" />
            <span>What’s New</span>
            {hasUnseenRelease && <span className="h-2 w-2 rounded-full bg-blue-500" aria-label="New updates available" />}
          </button>
        )}
        {onOpenInstallGuide && <button data-guide-interactive="open" data-guide-target="installation" type="button" onClick={onOpenInstallGuide} className="mt-3 min-h-11 w-full rounded-xl bg-fill px-4 text-sm font-semibold text-primary hover:bg-fill-strong">{isAppMode ? "Installation help" : "Install app"}</button>}
        <div className="mt-3 flex items-center justify-center gap-3 text-xs text-muted">
          <button
            type="button"
            onClick={() => setLegalTab("privacy")}
            className="min-h-9 rounded-lg px-2 underline-offset-4 transition hover:text-strong hover:underline"
          >
            Privacy Policy
          </button>
          <span aria-hidden="true" className="text-faint">·</span>
          <button
            type="button"
            onClick={() => setLegalTab("terms")}
            className="min-h-9 rounded-lg px-2 underline-offset-4 transition hover:text-strong hover:underline"
          >
            Terms of Service
          </button>
        </div>
        <input ref={importInputRef} type="file" accept="application/json" onChange={onImportFile} className="hidden" />
      </div>

      {backupStatus?.shouldRemind && (onExportBackup || onExportNotes) && (
        <section
          aria-label="Backup reminder"
          className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-3"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-500/15 text-warning">
              <ShieldAlert size={17} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-strong">Keep a backup copy</h3>
              <p className="mt-0.5 text-xs text-muted">
                {backupStatus.summaryLabel}. Save a quick JSON file or plain-text Note copy for peace of mind.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onExportBackup && (
              <button
                type="button"
                onClick={onExportBackup}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white transition hover:bg-blue-500"
              >
                <Download size={13} aria-hidden="true" /> Export JSON
              </button>
            )}
            {onExportNotes && (
              <button
                type="button"
                onClick={onExportNotes}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-subtle bg-surface-elevated px-3.5 text-xs font-semibold text-primary transition hover:bg-fill"
              >
                <Share2 size={13} aria-hidden="true" /> Export Notes
              </button>
            )}
            {onDismissBackupReminder && (
              <button
                type="button"
                onClick={onDismissBackupReminder}
                className="min-h-10 rounded-xl px-3 text-xs font-medium text-muted transition hover:text-primary"
              >
                Remind later
              </button>
            )}
          </div>
        </section>
      )}

      <LegalDocsModal
        isOpen={legalTab !== null}
        initialTab={legalTab ?? "privacy"}
        onClose={() => setLegalTab(null)}
      />

      <div className="rounded-2xl bg-surface p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-y-2.5 gap-x-3 mb-4 pb-4 border-b border-subtle">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-strong">
            <History size={16} className="text-purple-400" /> Transaction History
          </h3>
          <span className="text-xs text-faint font-mono sm:order-3 sm:ml-auto">
            {allTransactions.length} records
          </span>
          <div className="flex items-center gap-1.5 w-full sm:w-auto sm:order-2">
            <button
              onClick={onOpenLedger}
              className="min-h-10 rounded-lg bg-fill px-3 text-xs font-semibold text-primary transition hover:bg-fill-strong"
            >
              Manage Ledger
            </button>
            {onOpenTransactionHistory && (
              <button
                type="button"
                onClick={onOpenTransactionHistory}
                data-guide-interactive="open" data-guide-target="history" aria-label="View Full History"
                className="px-2.5 py-1 bg-blue-600/15 hover:bg-blue-600/25 text-blue-400 rounded-lg text-[10px] uppercase font-bold tracking-wider transition border border-blue-500/25 flex items-center gap-1"
              >
                View All <ArrowRight size={10} />
              </button>
            )}
          </div>
        </div>

        <div className="max-h-[60vh] overflow-y-auto rounded-xl bg-surface-low divide-y divide-subtle">
          {allTransactions.length === 0 ? (
            <div className="py-8 text-center text-faint text-xs italic">No history available.</div>
          ) : (
            allTransactions.map((tx: TransactionHistoryItem) => (
              <div key={tx.id} className="flex flex-wrap items-center justify-between px-3 py-2.5 transition-colors hover:bg-surface-high">
                <div className="flex items-center gap-3.5 overflow-hidden flex-1">
                  <div className={`w-9 h-9 rounded-full border flex items-center justify-center shrink-0 ${tx.type === 'inflow' ? 'transaction-inflow-icon' : tx.type === 'bill' ? 'transaction-bill-icon' : 'bg-fill border-strong text-muted'}`}>
                    {tx.type === 'inflow' ? <ArrowDownLeft size={15}/> : tx.type === 'bill' ? <Calendar size={15}/> : <Receipt size={15}/>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="privacy-blur text-[13px] font-semibold text-strong truncate">{tx.title}</div>
                    <div className="flex items-center gap-2 text-[10px] text-muted mt-1">
                      <span className="truncate text-muted">{tx.category || tx.type}</span>
                      <span className="privacy-blur truncate text-muted before:mr-1 before:content-['·']">{walletLabels?.[tx.wallet || ''] || tx.wallet}</span>
                    </div>
                  </div>
                </div>
                <div className="flex flex-col items-end shrink-0 ml-3">
                  <span className={`privacy-blur text-[13px] font-bold font-mono ${tx.amount > 0 ? "text-emerald-400" : "text-strong"}`}>
                    {tx.amount > 0 ? "+" : tx.amount < 0 ? "−" : ""}{formatPHP(Math.abs(tx.amount))}
                  </span>
                </div>
                <span className="basis-full text-[10px] text-faint font-medium mt-1 text-right">{formatHistoryDate(tx, formatDateTime)}</span>
              </div>
            ))
          )}
          {onOpenTransactionHistory && allTransactions.length > 5 && (
            <button
              type="button"
              onClick={onOpenTransactionHistory}
              className="w-full mt-2 py-2.5 bg-surface hover:bg-inverse/[0.05] border border-subtle rounded-xl text-xs font-semibold text-primary transition flex items-center justify-center gap-1.5"
            >
              View Full Transaction History ({allTransactions.length}) <ArrowRight size={12} />
            </button>
          )}
        </div>
      </div>
      {googleUser && (
        <button data-guide-target="signout" type="button" onClick={onGoogleLogout} className="min-h-11 w-full rounded-xl border border-rose-500/30 bg-rose-600/20 py-2.5 text-xs font-semibold text-rose-400 transition hover:bg-rose-600/40">
          Sign Out
        </button>
      )}
    </div>
  );
};
