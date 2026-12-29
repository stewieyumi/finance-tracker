import React, { useId, useMemo, useState } from "react";
import { X, FileText, Copy, Check, Share2, Download } from "lucide-react";
import type { UnifiedFinanceData } from "../types/finance";
import {
  formatFinanceNotesExport,
  type NotesExportSection,
} from "../utils/notesExport";
import { Modal } from "./ui/Modal";

interface NotesExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  globalData: UnifiedFinanceData;
  initialSection?: NotesExportSection;
  onBackupRecorded?: () => void;
}

const SECTION_OPTIONS: ReadonlyArray<{ id: NotesExportSection; label: string }> = [
  { id: "all", label: "All" },
  { id: "bills", label: "Commitments" },
  { id: "inflows", label: "Inflows" },
  { id: "gigs", label: "Gigs & Tasks" },
  { id: "expenses", label: "Expenses" },
  { id: "wallets", label: "Wallets" },
];

function localDateStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export const NotesExportModal: React.FC<NotesExportModalProps> = ({
  isOpen,
  onClose,
  globalData,
  initialSection = "all",
  onBackupRecorded,
}) => {
  const formId = useId();
  const [sectionOverride, setSectionOverride] = useState<{ base: NotesExportSection; value: NotesExportSection } | null>(null);
  const [copied, setCopied] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const section = sectionOverride?.base === initialSection ? sectionOverride.value : initialSection;
  const setSection = (value: NotesExportSection) => setSectionOverride({ base: initialSection, value });

  const handleClose = () => {
    setSectionOverride(null);
    setCopied(false);
    setStatusNote("");
    onClose();
  };

  const exported = useMemo(
    () => formatFinanceNotesExport(globalData, section),
    [globalData, section]
  );

  if (!isOpen) return null;

  const canShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  const handleCopy = async () => {
    if (!exported.text) return;
    try {
      await navigator.clipboard.writeText(exported.text);
      onBackupRecorded?.();
      setCopied(true);
      setStatusNote("Copied! Paste directly into Apple Notes or any notes app.");
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setStatusNote("Select the text above and copy manually.");
    }
  };

  const handleShareOrDownload = async () => {
    if (!exported.text) return;
    const sectionLabel =
      SECTION_OPTIONS.find(opt => opt.id === section)?.label ?? "Finance Tracker";
    if (canShare) {
      try {
        await navigator.share({
          title: `Finance Tracker — ${sectionLabel}`,
          text: exported.text,
        });
        onBackupRecorded?.();
        setStatusNote("Opened share sheet.");
        return;
      } catch (err) {
        if (err && typeof err === "object" && "name" in err && err.name === "AbortError") {
          return;
        }
      }
    }
    const blob = new Blob([exported.text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `finance-tracker-notes-${section}-${localDateStamp()}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    onBackupRecorded?.();
    setStatusNote("Downloaded as plain text (.txt) note.");
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      variant="floating"
      ariaLabel="Export to Notes"
    >
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-subtle bg-surface-elevated shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-subtle px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-600/20 text-emerald-400">
              <FileText size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-strong">
                Export to Notes
              </h2>
              <p className="text-xs text-muted">
                Readable plain-text backup you can paste back into Import from Notes anytime.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Export to Notes"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted transition hover:bg-fill hover:text-strong"
          >
            <X size={18} />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
          <div className="space-y-1.5">
            <p id={`${formId}-section`} className="text-xs font-semibold text-primary">
              What do you want to export?
            </p>
            <div role="group" aria-labelledby={`${formId}-section`} className="flex flex-wrap gap-1.5">
              {SECTION_OPTIONS.map(option => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={section === option.id}
                  onClick={() => {
                    setSection(option.id);
                    setCopied(false);
                    setStatusNote("");
                  }}
                  className={`min-h-9 rounded-xl border px-3 text-xs font-semibold transition ${
                    section === option.id
                      ? "border-blue-500 bg-blue-600 text-white"
                      : "border-subtle bg-surface-sunken text-muted hover:bg-fill hover:text-primary"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {exported.totalItems === 0 ? (
            <div className="rounded-2xl border border-subtle bg-surface-sunken p-5 text-center space-y-1.5">
              <p className="text-sm font-semibold text-primary">Nothing to export here yet</p>
              <p className="text-xs text-muted">
                Switch to another section or tap All to export the rest of your data.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={`${formId}-preview`} className="text-xs font-semibold text-primary">
                  Notes preview ({exported.totalItems} {exported.totalItems === 1 ? "item" : "items"})
                </label>
              </div>
              <textarea
                id={`${formId}-preview`}
                readOnly
                rows={10}
                value={exported.text}
                onFocus={event => event.currentTarget.select()}
                className="privacy-blur w-full rounded-2xl border border-strong bg-surface-input p-3.5 font-mono text-base leading-relaxed text-strong outline-none sm:text-xs"
              />
            </div>
          )}

          {statusNote && (
            <p role="status" className="text-xs font-medium text-emerald-400">
              {statusNote}
            </p>
          )}
        </div>

        <footer className="flex flex-wrap shrink-0 items-center gap-2 border-t border-subtle px-5 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-xl bg-fill px-3.5 text-xs font-semibold text-secondary transition hover:bg-fill-strong"
          >
            Done
          </button>
          <button
            type="button"
            disabled={!exported.text}
            onClick={handleShareOrDownload}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-subtle bg-surface-sunken px-3.5 text-xs font-semibold text-primary transition hover:bg-fill disabled:cursor-not-allowed disabled:opacity-50"
          >
            {canShare ? <Share2 size={14} aria-hidden="true" /> : <Download size={14} aria-hidden="true" />}
            {canShare ? "Share" : "Save .txt"}
          </button>
          <button
            type="button"
            disabled={!exported.text}
            onClick={handleCopy}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white shadow-lg shadow-blue-900/20 transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
            {copied ? "Copied!" : "Copy for Notes"}
          </button>
        </footer>
      </div>
    </Modal>
  );
};
