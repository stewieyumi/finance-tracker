import { useRef, useState } from "react";
import type { ChangeEvent, Dispatch, SetStateAction } from "react";
import type { UnifiedFinanceData } from "../types/finance";
import { recordBackupCompleted } from "../utils/backupReminder";
import { migrateBaseWallets, migrateLegacyBills } from "../utils/financeMigrations";
import { isValidFinanceBackup } from "../utils/validationHelpers";

interface UseBackupImportParams {
  globalData: UnifiedFinanceData;
  dataOwnerSub: string | null;
  getActiveOwnerSub: () => string | null;
  hasActiveConflict: boolean;
  syncedSetGlobalData: Dispatch<SetStateAction<UnifiedFinanceData>>;
  resetPaymentHistory: () => void;
  showToast: (msg: string) => void;
}

export function useBackupImport({
  globalData,
  dataOwnerSub,
  getActiveOwnerSub,
  hasActiveConflict,
  syncedSetGlobalData,
  resetPaymentHistory,
  showToast,
}: UseBackupImportParams) {
  const importInputRef = useRef<HTMLInputElement>(null);
  const [backupRevision, setBackupRevision] = useState(0);

  const exportBackup = () => {
    const blob = new Blob([JSON.stringify(globalData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `finance-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    recordBackupCompleted(dataOwnerSub);
    setBackupRevision(n => n + 1);
    showToast("Exported backup file");
  };

  const handleImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const importSub = getActiveOwnerSub();
    if (!importSub || importSub !== dataOwnerSub) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        if (getActiveOwnerSub() !== importSub) {
          alert("The signed-in account changed. Select the backup again.");
          return;
        }
        const parsed: unknown = JSON.parse(evt.target?.result as string);
        if (!isValidFinanceBackup(parsed)) {
          alert("This file doesn't look like a valid backup.");
          return;
        }

        const preview = [
          `Wallets: ${Object.keys(parsed.wallets).length}`,
          `Commitments: ${parsed.library.bills.length}`,
          `Inflows: ${parsed.library.receivables.length}`,
          `Gigs: ${parsed.library.shoots.length}`,
          `Months with records: ${Object.keys(parsed.logs).length}`,
        ].join("\n");
        if (confirm(`Import this backup? It will replace current data.\n\n${preview}`)) {
          const importedData = migrateLegacyBills(migrateBaseWallets({
            ...parsed,
            updatedAt:
              typeof parsed.updatedAt === "number" &&
              Number.isFinite(parsed.updatedAt) &&
              parsed.updatedAt >= 0
                ? parsed.updatedAt
                : Date.now(),
          }));

          let importError: string | undefined;
          let applied = false;
          // The sync commit evaluates this against its latest snapshot.
          syncedSetGlobalData(current => {
            if (getActiveOwnerSub() !== importSub) {
              importError = "The signed-in account changed. Select the backup again.";
              return current;
            }

            try {
              const key = `ft_import_preimage_${importSub}`;
              const recovery = JSON.stringify({
                version: 2,
                sub: importSub,
                savedAt: Date.now(),
                snapshot: current,
                imported: importedData,
              });
              localStorage.setItem(key, recovery);
              if (localStorage.getItem(key) !== recovery) {
                throw new Error("Import recovery snapshot could not be verified.");
              }
            } catch {
              importError = "Import cancelled because the current data could not be backed up.";
              return current;
            }

            applied = true;
            return importedData;
          });
          if (importError) alert(importError);
          if (applied) {
            resetPaymentHistory();
            showToast("Imported backup successfully");
          }
        }
      } catch {
        alert("Could not read that file.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const restorePreImportBackup = () => {
    const sub = getActiveOwnerSub();
    if (!sub || sub !== dataOwnerSub) return;
    if (hasActiveConflict) {
      alert("Resolve the active sync conflict before restoring an import backup.");
      return;
    }

    try {
      const raw = localStorage.getItem(`ft_import_preimage_${sub}`);
      const recovery = raw ? JSON.parse(raw) : null;
      if (
        recovery?.version !== 2 ||
        recovery.sub !== sub ||
        !isValidFinanceBackup(recovery.snapshot) ||
        !isValidFinanceBackup(recovery.imported)
      ) {
        alert("No verified pre-import backup is available for this account.");
        return;
      }
      if (
        !confirm(
          "Restore the data saved before the last import? Restore will stop if the current data has changed."
        )
      ) {
        return;
      }

      const snapshot = recovery.snapshot;
      const imported = recovery.imported;
      const comparable = (data: UnifiedFinanceData) =>
        JSON.stringify({ ...data, updatedAt: undefined });
      let restored = false;
      syncedSetGlobalData(current => {
        if (
          getActiveOwnerSub() !== sub ||
          localStorage.getItem(`ft_import_preimage_${sub}`) !== raw ||
          comparable(current) !== comparable(imported)
        ) {
          return current;
        }
        restored = true;
        return snapshot;
      });
      if (restored) {
        resetPaymentHistory();
        showToast("Pre-import data restored locally.");
      } else {
        alert("Restore cancelled because the account, backup, or current data changed.");
      }
    } catch {
      alert("Could not read the pre-import backup.");
    }
  };

  return {
    importInputRef,
    backupRevision,
    setBackupRevision,
    exportBackup,
    handleImportFile,
    restorePreImportBackup,
  };
}
