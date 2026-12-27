import React, { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  FileSpreadsheet,
  Upload,
  X,
} from "lucide-react";
import type {
  ExpenseCategory,
  FinanceTransitionCommitter,
  UnifiedFinanceData,
} from "../types/finance";
import { formatMoney } from "../utils/currency";
import {
  applyCsvStatementImport,
  buildCsvImportRows,
  type CsvColumnMapping,
  type CsvImportRow,
  type CsvRowKind,
  parseCsvDocument,
  type ParsedCsvDocument,
} from "../utils/csvStatementImport";
import { NOTE_EXPENSE_CATEGORIES } from "../utils/notesImport";
import { Modal } from "./ui/Modal";
import { entryDialogStyles } from "./ui/dialogStyles";

interface CsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  globalData: UnifiedFinanceData;
  setGlobalData?: React.Dispatch<React.SetStateAction<UnifiedFinanceData>>;
  commitTransition?: FinanceTransitionCommitter;
  showToast: (message: string) => void;
}

export const CsvImportModal: React.FC<CsvImportModalProps> = ({
  isOpen,
  onClose,
  globalData,
  setGlobalData,
  commitTransition,
  showToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeWallets = useMemo(
    () => globalData.settings?.customWallets ?? [],
    [globalData.settings?.customWallets]
  );
  const initialWalletId = useMemo(() => {
    const def = globalData.settings?.defaultWallet;
    if (def && activeWallets.some(w => w.id === def)) return def;
    return activeWallets[0]?.id ?? "";
  }, [activeWallets, globalData.settings?.defaultWallet]);

  const [fileName, setFileName] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [doc, setDoc] = useState<ParsedCsvDocument | null>(null);
  const [mapping, setMapping] = useState<CsvColumnMapping | null>(null);
  const [rows, setRows] = useState<CsvImportRow[]>([]);
  const [skippedCount, setSkippedCount] = useState(0);
  const [duplicateCount, setDuplicateCount] = useState(0);
  const [walletId, setWalletId] = useState(initialWalletId);
  const [alreadyInWalletBalances, setAlreadyInWalletBalances] = useState(true);
  const [error, setError] = useState("");

  const resetState = () => {
    setFileName("");
    setPasteText("");
    setDoc(null);
    setMapping(null);
    setRows([]);
    setSkippedCount(0);
    setDuplicateCount(0);
    setWalletId(initialWalletId);
    setAlreadyInWalletBalances(true);
    setError("");
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const loadCsvText = (rawText: string, sourceLabel: string) => {
    setError("");
    const parsed = parseCsvDocument(rawText);
    if (!parsed) {
      setError("Could not find a header row and transaction rows in this CSV. Check the file format and try again.");
      return;
    }
    const built = buildCsvImportRows(parsed, parsed.suggestedMapping, globalData);
    setFileName(sourceLabel);
    setDoc(parsed);
    setMapping(parsed.suggestedMapping);
    setRows(built.rows);
    setSkippedCount(built.skippedCount);
    setDuplicateCount(built.duplicateCount);
    setWalletId(current =>
      current && activeWallets.some(w => w.id === current) ? current : initialWalletId
    );
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("CSV file is too large (max 5 MB). Export a shorter date range and try again.");
      return;
    }
    try {
      const text = await file.text();
      loadCsvText(text, file.name);
    } catch {
      setError("Could not read that file. Please try again.");
    }
  };

  const updateMapping = (patch: Partial<CsvColumnMapping>) => {
    if (!doc || !mapping) return;
    const next: CsvColumnMapping = { ...mapping, ...patch };
    const built = buildCsvImportRows(doc, next, globalData);
    setMapping(next);
    setRows(built.rows);
    setSkippedCount(built.skippedCount);
    setDuplicateCount(built.duplicateCount);
    setError("");
  };

  const toggleRow = (id: string) => {
    setRows(prev => prev.map(row => (row.id === id ? { ...row, selected: !row.selected } : row)));
  };

  const updateRowKind = (id: string, kind: CsvRowKind) => {
    setRows(prev => prev.map(row => (row.id === id ? { ...row, kind } : row)));
  };

  const updateRowCategory = (id: string, category: ExpenseCategory) => {
    setRows(prev => prev.map(row => (row.id === id ? { ...row, category } : row)));
  };

  const selectAll = (includeDuplicates: boolean) => {
    setRows(prev =>
      prev.map(row => ({ ...row, selected: includeDuplicates ? true : !row.isDuplicate }))
    );
  };

  const clearSelection = () => {
    setRows(prev => prev.map(row => ({ ...row, selected: false })));
  };

  const selectionStats = useMemo(() => {
    let expenses = 0;
    let expenseTotal = 0;
    let income = 0;
    let incomeTotal = 0;
    for (const row of rows) {
      if (!row.selected) continue;
      if (row.kind === "expense") {
        expenses++;
        expenseTotal += row.amount;
      } else {
        income++;
        incomeTotal += row.amount;
      }
    }
    return {
      total: expenses + income,
      expenses,
      expenseTotal,
      income,
      incomeTotal,
    };
  }, [rows]);

  const handleImport = () => {
    setError("");
    const effectiveWallet = walletId || initialWalletId;
    const runTransition = (prev: UnifiedFinanceData) =>
      applyCsvStatementImport(prev, rows, {
        walletId: effectiveWallet,
        alreadyInWalletBalances,
      });

    let outcome: ReturnType<typeof applyCsvStatementImport> | undefined;
    if (commitTransition) {
      outcome = commitTransition(runTransition) as ReturnType<typeof applyCsvStatementImport>;
    } else if (setGlobalData) {
      setGlobalData(prev => {
        outcome = runTransition(prev);
        return outcome.ok ? outcome.data : prev;
      });
    }

    if (!outcome) {
      setError("Unable to save imported transactions right now.");
      return;
    }
    if (!outcome.ok) {
      setError(outcome.error);
      return;
    }

    const parts: string[] = [];
    if (outcome.summary.expensesAdded > 0) {
      parts.push(
        `${outcome.summary.expensesAdded} ${outcome.summary.expensesAdded === 1 ? "expense" : "expenses"}`
      );
    }
    if (outcome.summary.incomeAdded > 0) {
      parts.push(`${outcome.summary.incomeAdded} income`);
    }
    showToast(`Imported ${parts.join(" and ")} from CSV.`);
    handleClose();
  };

  if (!isOpen) return null;

  const usingSeparateDebitCredit =
    mapping !== null && (mapping.debitCol !== null || mapping.creditCol !== null);

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      variant="floating"
      ariaLabel="Import Bank or E-Wallet CSV"
      manageFocus
    >
      <div className={`${entryDialogStyles.card} max-w-2xl mx-auto max-h-[88dvh] flex flex-col`}>
        <div className={entryDialogStyles.header}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={entryDialogStyles.icon}>
              <FileSpreadsheet size={18} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-strong leading-tight">
                Import Bank / E-Wallet CSV
              </h3>
              <p className="text-[11px] text-muted truncate">
                {doc
                  ? `${fileName} · ${rows.length} parsed${skippedCount > 0 ? ` · ${skippedCount} skipped` : ""}`
                  : "Parsed privately in your browser—your statement never leaves your device."}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close CSV import"
            onClick={handleClose}
            className={entryDialogStyles.close}
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-4 flex-1 overflow-y-auto space-y-4 pr-0.5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400"
            >
              <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {!doc ? (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/plain"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-strong bg-surface-sunken px-4 py-8 text-center transition hover:border-blue-500/50 hover:bg-fill"
              >
                <span className="grid size-11 place-items-center rounded-2xl bg-blue-500/15 text-blue-400">
                  <Upload size={20} aria-hidden="true" />
                </span>
                <span className="text-sm font-semibold text-strong">Choose a CSV statement file</span>
                <span className="max-w-sm text-xs text-muted">
                  Works with BPI, BDO, UnionBank, SeaBank/MariBank, GCash, Maya, Wise, Finance Tracker CSV exports, or any generic bank CSV.
                </span>
              </button>

              <details className="rounded-2xl border border-subtle bg-surface-low p-3.5">
                <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold text-primary [&::-webkit-details-marker]:hidden">
                  <span>Or paste CSV text directly</span>
                  <ChevronDown size={14} aria-hidden="true" className="text-muted" />
                </summary>
                <div className="mt-3 space-y-2.5">
                  <textarea
                    rows={5}
                    value={pasteText}
                    onChange={e => setPasteText(e.target.value)}
                    placeholder={"Date,Description,Amount\n2026-12-15,Coffee Shop,-180.00\n2026-12-16,Grab Ride,-245.50"}
                    aria-label="Paste CSV statement text"
                    className="w-full rounded-xl border border-strong bg-surface-input p-3 font-mono text-xs text-strong outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    disabled={!pasteText.trim()}
                    onClick={() => loadCsvText(pasteText, "Pasted CSV")}
                    className="min-h-10 w-full rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-40"
                  >
                    Preview transactions
                  </button>
                </div>
              </details>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="csv-target-wallet"
                    className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wide text-faint"
                  >
                    Target Wallet
                  </label>
                  <select
                    id="csv-target-wallet"
                    value={walletId}
                    onChange={e => setWalletId(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 text-xs font-semibold text-primary outline-none focus:border-blue-500"
                  >
                    {activeWallets.map(w => (
                      <option key={w.id} value={w.id}>
                        {w.label}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-subtle bg-surface-sunken p-3 select-none">
                  <input
                    type="checkbox"
                    checked={alreadyInWalletBalances}
                    onChange={e => setAlreadyInWalletBalances(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-strong accent-blue-500 cursor-pointer"
                  />
                  <span className="min-w-0 text-xs">
                    <span className="block font-semibold text-primary">
                      Already included in wallet balance
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-muted">
                      Recommended for past bank statements—logs history without changing your current balance.
                    </span>
                  </span>
                </label>
              </div>

              {mapping && (
                <details className="rounded-2xl border border-subtle bg-surface-low p-3">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold text-primary [&::-webkit-details-marker]:hidden">
                    <span>Column mapping (auto-detected)</span>
                    <ChevronDown size={14} aria-hidden="true" className="text-muted" />
                  </summary>
                  <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    <div>
                      <label htmlFor="csv-col-date" className="block text-[10px] uppercase text-faint mb-1">
                        Date
                      </label>
                      <select
                        id="csv-col-date"
                        value={mapping.dateCol}
                        onChange={e => updateMapping({ dateCol: Number(e.target.value) })}
                        className="w-full rounded-lg border border-strong bg-surface-input px-2 py-1.5 text-xs text-primary"
                      >
                        {doc.headers.map((h, idx) => (
                          <option key={idx} value={idx}>{h}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="csv-col-desc" className="block text-[10px] uppercase text-faint mb-1">
                        Description
                      </label>
                      <select
                        id="csv-col-desc"
                        value={mapping.descriptionCol}
                        onChange={e => updateMapping({ descriptionCol: Number(e.target.value) })}
                        className="w-full rounded-lg border border-strong bg-surface-input px-2 py-1.5 text-xs text-primary"
                      >
                        {doc.headers.map((h, idx) => (
                          <option key={idx} value={idx}>{h}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="csv-col-amount" className="block text-[10px] uppercase text-faint mb-1">
                        Single Amount
                      </label>
                      <select
                        id="csv-col-amount"
                        value={mapping.amountCol ?? ""}
                        onChange={e =>
                          updateMapping({
                            amountCol: e.target.value === "" ? null : Number(e.target.value),
                            ...(e.target.value !== "" ? { debitCol: null, creditCol: null } : {}),
                          })
                        }
                        className="w-full rounded-lg border border-strong bg-surface-input px-2 py-1.5 text-xs text-primary"
                      >
                        <option value="">— Separate Debit/Credit —</option>
                        {doc.headers.map((h, idx) => (
                          <option key={idx} value={idx}>{h}</option>
                        ))}
                      </select>
                    </div>
                    {usingSeparateDebitCredit && (
                      <>
                        <div>
                          <label htmlFor="csv-col-debit" className="block text-[10px] uppercase text-faint mb-1">
                            Debit / Out
                          </label>
                          <select
                            id="csv-col-debit"
                            value={mapping.debitCol ?? ""}
                            onChange={e =>
                              updateMapping({
                                debitCol: e.target.value === "" ? null : Number(e.target.value),
                              })
                            }
                            className="w-full rounded-lg border border-strong bg-surface-input px-2 py-1.5 text-xs text-primary"
                          >
                            <option value="">None</option>
                            {doc.headers.map((h, idx) => (
                              <option key={idx} value={idx}>{h}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="csv-col-credit" className="block text-[10px] uppercase text-faint mb-1">
                            Credit / In
                          </label>
                          <select
                            id="csv-col-credit"
                            value={mapping.creditCol ?? ""}
                            onChange={e =>
                              updateMapping({
                                creditCol: e.target.value === "" ? null : Number(e.target.value),
                              })
                            }
                            className="w-full rounded-lg border border-strong bg-surface-input px-2 py-1.5 text-xs text-primary"
                          >
                            <option value="">None</option>
                            {doc.headers.map((h, idx) => (
                              <option key={idx} value={idx}>{h}</option>
                            ))}
                          </select>
                        </div>
                      </>
                    )}
                    <div>
                      <label htmlFor="csv-col-category" className="block text-[10px] uppercase text-faint mb-1">
                        Category (optional)
                      </label>
                      <select
                        id="csv-col-category"
                        value={mapping.categoryCol ?? ""}
                        onChange={e =>
                          updateMapping({
                            categoryCol: e.target.value === "" ? null : Number(e.target.value),
                          })
                        }
                        className="w-full rounded-lg border border-strong bg-surface-input px-2 py-1.5 text-xs text-primary"
                      >
                        <option value="">Auto-detect</option>
                        {doc.headers.map((h, idx) => (
                          <option key={idx} value={idx}>{h}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </details>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => selectAll(false)}
                    className="rounded-lg bg-fill px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-fill-strong"
                  >
                    Select new
                  </button>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="rounded-lg bg-fill px-2.5 py-1 text-[11px] font-medium text-muted hover:bg-fill-strong hover:text-primary"
                  >
                    Clear
                  </button>
                  {duplicateCount > 0 && (
                    <span className="chip-amber rounded-lg px-2 py-0.5 text-[11px] font-semibold">
                      {duplicateCount} possible {duplicateCount === 1 ? "duplicate" : "duplicates"} unchecked
                    </span>
                  )}
                </div>
                <span className="font-mono text-[11px] text-muted">
                  {selectionStats.total}/{rows.length} selected
                </span>
              </div>

              {rows.length === 0 ? (
                <div className="rounded-2xl border border-subtle bg-surface-low p-6 text-center text-xs text-muted">
                  No valid transactions found with the current column mapping. Expand{" "}
                  <strong className="text-primary">Column mapping</strong> above to choose the Date, Description, and Amount columns.
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto rounded-2xl border border-subtle bg-surface-low divide-y divide-subtle">
                  {rows.map(row => (
                    <div
                      key={row.id}
                      className={`flex flex-col gap-2 px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between ${
                        row.selected ? "" : "opacity-55"
                      }`}
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={() => toggleRow(row.id)}
                          aria-label={`Select ${row.description}`}
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-strong accent-blue-500 cursor-pointer"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-strong truncate">
                              {row.description}
                            </span>
                            {row.isDuplicate && (
                              <span className="chip-amber rounded px-1.5 py-0.5 text-[10px] font-semibold">
                                Duplicate
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-muted">{row.date}</div>
                        </div>
                      </label>

                      <div className="flex flex-wrap items-center justify-end gap-1.5 pl-6 sm:pl-0">
                        <select
                          aria-label={`Type for ${row.description}`}
                          value={row.kind}
                          onChange={e => updateRowKind(row.id, e.target.value as CsvRowKind)}
                          className="rounded-lg border border-strong bg-surface-input px-2 py-1 text-[11px] text-primary"
                        >
                          <option value="expense">Expense</option>
                          <option value="income">Income</option>
                        </select>
                        {row.kind === "expense" && (
                          <select
                            aria-label={`Category for ${row.description}`}
                            value={row.category}
                            onChange={e =>
                              updateRowCategory(row.id, e.target.value as ExpenseCategory)
                            }
                            className="rounded-lg border border-strong bg-surface-input px-2 py-1 text-[11px] text-primary"
                          >
                            {NOTE_EXPENSE_CATEGORIES.map(cat => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        )}
                        <span
                          className={`min-w-[78px] text-right font-mono font-semibold tabular-nums ${
                            row.kind === "income" ? "text-emerald-400" : "text-strong"
                          }`}
                        >
                          {row.kind === "income" ? "+" : "-"}
                          {formatMoney(row.amount)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-col gap-2 border-t border-subtle pt-3 sm:flex-row sm:items-center sm:justify-between">
          {doc ? (
            <>
              <button
                type="button"
                onClick={resetState}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-fill px-3 text-xs font-semibold text-primary hover:bg-fill-strong"
              >
                <ArrowLeft size={14} aria-hidden="true" /> Different file
              </button>
              <div className="flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                {selectionStats.total > 0 && (
                  <span className="text-[11px] text-muted">
                    {selectionStats.expenses > 0 ? `-${formatMoney(selectionStats.expenseTotal)}` : ""}
                    {selectionStats.expenses > 0 && selectionStats.income > 0 ? " · " : ""}
                    {selectionStats.income > 0 ? `+${formatMoney(selectionStats.incomeTotal)}` : ""}
                  </span>
                )}
                <button
                  type="button"
                  disabled={selectionStats.total === 0}
                  onClick={handleImport}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-40 sm:w-auto"
                >
                  <Check size={14} aria-hidden="true" />
                  Import {selectionStats.total}{" "}
                  {selectionStats.total === 1 ? "transaction" : "transactions"}
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={handleClose}
              className="ml-auto min-h-10 rounded-xl bg-fill px-4 text-xs font-semibold text-primary hover:bg-fill-strong"
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
};
