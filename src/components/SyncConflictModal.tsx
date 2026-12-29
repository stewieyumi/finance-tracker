import React, { useMemo } from "react";
import { AlertOctagon, Download } from "lucide-react";
import { UnifiedFinanceData } from "../types/finance";
import { formatMoney } from "../utils/currency";
import { compareConflictSnapshots } from "../utils/conflictSummary";
import { Modal } from "./ui/Modal";
import { entryDialogStyles } from "./ui/dialogStyles";

interface SyncConflictModalProps {
  isOpen: boolean;
  onClose?: () => void;
  localSnapshot: UnifiedFinanceData | undefined;
  cloudSnapshot: UnifiedFinanceData | undefined;
  cloudRevision: number | undefined;
  onKeepLocal: () => void;
  onKeepCloud: () => void;
}

export const SyncConflictModal: React.FC<SyncConflictModalProps> = ({
  isOpen,
  localSnapshot,
  cloudSnapshot,
  cloudRevision,
  onKeepLocal,
  onKeepCloud
}) => {
  const comparison = useMemo(
    () => (localSnapshot && cloudSnapshot ? compareConflictSnapshots(localSnapshot, cloudSnapshot) : null),
    [localSnapshot, cloudSnapshot]
  );

  if (!isOpen || !localSnapshot || !cloudSnapshot || !comparison) return null;

  const handleDownloadBothBackups = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      cloudRevision: cloudRevision ?? null,
      localSnapshot,
      cloudSnapshot,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `finance-tracker-conflict-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {}} // Cannot close without resolving
      variant="floating"
      ariaLabel="Sync Conflict"
      manageFocus
      closeOnBackdropClick={false}
      closeOnEscape={false}
    >
      <div className={`${entryDialogStyles.card} max-w-lg space-y-4 text-xs`}>
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-inverse/[0.06]">
          <div className="flex items-center gap-2 text-amber-500">
            <AlertOctagon size={18} aria-hidden="true" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-strong font-mono">
              Sync Conflict Detected
            </h3>
          </div>
          <button
            type="button"
            onClick={handleDownloadBothBackups}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-subtle bg-fill px-2.5 text-[11px] font-semibold text-primary transition hover:bg-fill-strong"
          >
            <Download size={12} aria-hidden="true" /> Save Both
          </button>
        </div>

        <div className="space-y-3 text-secondary">
          <p className="text-[11px] leading-relaxed text-muted">
            This device and your cloud account both changed since the last sync. Compare the totals and recent records below before choosing which copy to keep.
          </p>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="bg-surface-lowest p-3.5 rounded-2xl border border-inverse/[0.05] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-faint font-semibold text-[10px] uppercase tracking-wider">
                  This Device (Local)
                </span>
              </div>
              <div className="privacy-blur font-mono text-base font-bold text-strong">
                {formatMoney(comparison.local.totalCash)}
              </div>
              <div className="text-[11px] text-muted space-y-0.5">
                <div className="font-mono text-[10px] text-faint">
                  Updated:{" "}
                  {localSnapshot.updatedAt
                    ? new Date(localSnapshot.updatedAt).toLocaleString()
                    : "Unknown"}
                </div>
                <div>
                  {comparison.local.expenseCount} expenses · {comparison.local.billCount} bills · {comparison.local.inflowCount} inflows
                </div>
                {comparison.local.latestExpense && (
                  <div className="privacy-blur truncate text-[11px] text-primary">
                    Latest: {comparison.local.latestExpense.merchant} ({formatMoney(comparison.local.latestExpense.amount)})
                  </div>
                )}
              </div>
            </div>

            <div className="bg-surface-lowest p-3.5 rounded-2xl border border-inverse/[0.05] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-faint font-semibold text-[10px] uppercase tracking-wider">
                  Other Device (Cloud)
                </span>
                <span className="font-mono text-[10px] text-faint">
                  Revision: {cloudRevision ?? "Unknown"}
                </span>
              </div>
              <div className="privacy-blur font-mono text-base font-bold text-strong">
                {formatMoney(comparison.cloud.totalCash)}
              </div>
              <div className="text-[11px] text-muted space-y-0.5">
                <div className="font-mono text-[10px] text-faint">
                  Updated:{" "}
                  {cloudSnapshot.updatedAt
                    ? new Date(cloudSnapshot.updatedAt).toLocaleString()
                    : "Unknown"}
                </div>
                <div>
                  {comparison.cloud.expenseCount} expenses · {comparison.cloud.billCount} bills · {comparison.cloud.inflowCount} inflows
                </div>
                {comparison.cloud.latestExpense && (
                  <div className="privacy-blur truncate text-[11px] text-primary">
                    Latest: {comparison.cloud.latestExpense.merchant} ({formatMoney(comparison.cloud.latestExpense.amount)})
                  </div>
                )}
              </div>
            </div>
          </div>

          {comparison.walletDiffs.length > 0 && (
            <div className="rounded-2xl border border-subtle bg-surface-lowest p-3 space-y-1.5" aria-label="Wallet balance differences">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-faint">
                Wallet balance differences
              </div>
              <div className="space-y-1">
                {comparison.walletDiffs.slice(0, 6).map(diff => (
                  <div key={diff.id} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px]">
                    <span className="privacy-blur font-semibold text-primary truncate">{diff.label}</span>
                    <span className="privacy-blur font-mono text-muted">
                      Local {diff.localBalance !== null ? formatMoney(diff.localBalance) : "—"} · Cloud {diff.cloudBalance !== null ? formatMoney(diff.cloudBalance) : "—"}
                    </span>
                  </div>
                ))}
                {comparison.walletDiffs.length > 6 && (
                  <div className="text-[10px] text-faint">
                    +{comparison.walletDiffs.length - 6} more wallets differ
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="pt-1 text-xs leading-relaxed text-warning">
          The version you choose replaces the other. Recovery copies of both versions are saved in this browser before your choice is applied.
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              if (confirm("Are you sure you want to keep THIS device's data and overwrite the cloud?")) {
                onKeepLocal();
              }
            }}
            className="min-h-11 bg-surface-lowest border border-inverse/10 hover:bg-surface text-strong font-semibold px-2 py-2.5 rounded-xl text-xs transition shadow-sm"
          >
            Keep This Device Data
          </button>

          <button
            type="button"
            onClick={() => {
              if (confirm("Are you sure you want to use the CLOUD data and discard your local changes?")) {
                onKeepCloud();
              }
            }}
            className="min-h-11 bg-amber-700 hover:bg-amber-800 text-white font-semibold px-2 py-2.5 rounded-xl text-xs transition shadow-md"
          >
            Use Cloud Data
          </button>
        </div>
      </div>
    </Modal>
  );
};
