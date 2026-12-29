import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  X,
  FileText,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  Wallet,
  Receipt,
  Calendar,
  ArrowDownLeft,
  PiggyBank,
  Sparkles,
  Trash2,
  Edit2,
  RotateCcw,
  Loader2,
  Camera,
} from "lucide-react";
import { ALL_MONTH_YEAR_OPTIONS } from "../constants/config";
import type {
  Bill,
  BillType,
  ExpenseCategory,
  FinanceTransitionCommitter,
  ReceivableFrequency,
  ShootStatus,
  UnifiedFinanceData,
} from "../types/finance";
import { formatMoney, getCurrencySymbol } from "../utils/currency";
import { getFinanceAuth } from "../utils/financeAuth";
import {
  applyNotesImport,
  buildReviewQueue,
  DEFAULT_NOTE_GIG_CATEGORIES,
  NOTE_EXPENSE_CATEGORIES,
  NOTE_GIG_STATUSES,
  normalizeAiNoteItems,
  parseFinanceNotes,
  queueToDraft,
  SAMPLE_COMMITMENTS_NOTE,
  SAMPLE_EXPENSES_NOTE,
  SAMPLE_FINANCE_NOTE,
  SAMPLE_GIGS_NOTE,
  type AiParsedNoteItem,
  type NotesImportMode,
  type NotesImportSummary,
  type ReviewItemKind,
  type ReviewQueueItem,
} from "../utils/notesImport";

interface NotesImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  globalData: UnifiedFinanceData;
  initialMode?: NotesImportMode;
  commitImportTransition?: FinanceTransitionCommitter;
  onCommitImport?: (nextData: UnifiedFinanceData, summary: NotesImportSummary) => void;
  onImportSuccess?: (summary: NotesImportSummary) => void;
  /** Draft-only mode (e.g. inside Onboarding Step 4): extracts bills without mutating globalData yet. */
  onExtractCommitments?: (bills: Bill[]) => void;
  markOnboardingComplete?: boolean;
}

const BILL_TYPES: readonly BillType[] = ["Bill", "Subscription", "Loan / Installment"];
const INFLOW_FREQUENCIES: readonly ReceivableFrequency[] = [
  "No Specific Date",
  "Monthly",
  "Bi-monthly",
  "By Date",
];

const KIND_META: Record<
  ReviewItemKind,
  { label: string; badgeClass: string; icon: React.ComponentType<{ size?: number; className?: string }> }
> = {
  bill: {
    label: "Commitment",
    badgeClass: "border-blue-500/30 bg-blue-500/10 text-blue-400",
    icon: Calendar,
  },
  expense: {
    label: "Expense",
    badgeClass: "border-rose-500/30 bg-rose-500/10 text-rose-400",
    icon: Receipt,
  },
  wallet: {
    label: "Wallet",
    badgeClass: "border-emerald-500/30 bg-emerald-500/10 text-emerald-500",
    icon: Wallet,
  },
  inflow: {
    label: "Inflow",
    badgeClass: "border-purple-500/30 bg-purple-500/10 text-purple-400",
    icon: ArrowDownLeft,
  },
  gig: {
    label: "Gig / Task",
    badgeClass: "border-amber-500/30 bg-amber-500/10 text-amber-400",
    icon: Camera,
  },
};

function getImportModeOptions(sym: string): ReadonlyArray<{
  id: NotesImportMode;
  label: string;
  placeholder: string;
  sample: string;
}> {
  const localize = (text: string) => (sym === "₱" ? text : text.replace(/₱/g, sym));
  return [
    {
      id: "bills",
      label: "Commitments",
      placeholder:
        `Example:\n- Dorm / Rent ${sym}6,500 due 5\n- Kuryente ${sym}3,200 due 18\n- SPayLater ${sym}1,450 due 15 until Oct 2027\n- Mom ${sym}5,000`,
      sample: localize(SAMPLE_COMMITMENTS_NOTE),
    },
    {
      id: "inflows",
      label: "Inflows",
      placeholder: `Example:\n- Salary ${sym}25,000 monthly\n- Client shoot ${sym}8,000 2026-12-20`,
      sample: `- Salary ${sym}25,000 monthly\n- Client shoot ${sym}8,000 2026-12-20`,
    },
    {
      id: "gigs",
      label: "Gigs & Tasks",
      placeholder:
        "Example:\n- [ ] Brand Product Shoot · 2026-12-20 · Solo Shoot · Confirmed\n- [ ] Wedding Highlight Reel · Video Edit · Pencil\n- [x] Studio Prep Call · 2026-12-18",
      sample: SAMPLE_GIGS_NOTE,
    },
    {
      id: "expenses",
      label: "Expenses",
      placeholder: `Example:\nDec 16\n- Coffee ${sym}180\n- Groceries ${sym}1,450\n- Grab ride ${sym}265`,
      sample: localize(SAMPLE_EXPENSES_NOTE),
    },
    {
      id: "wallets",
      label: "Wallets",
      placeholder: `Example:\n- Main Account: ${sym}12,500\n- Savings: ${sym}25,000\n- GCash: ${sym}3,450`,
      sample: `- Main Account: ${sym}12,500\n- Savings: ${sym}25,000\n- GCash: ${sym}3,450\n- Cash On-Hand: ${sym}1,200`,
    },
    {
      id: "auto",
      label: "Auto (Mixed)",
      placeholder:
        `Example:\nBills:\n- Rent ${sym}8,500 due 5\n\nGigs & Tasks:\n- [ ] Brand Shoot · 2026-12-20 · Confirmed\n\nWallets:\n- GCash: ${sym}3,500`,
      sample: localize(SAMPLE_FINANCE_NOTE),
    },
  ];
}

function localTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export const NotesImportModal: React.FC<NotesImportModalProps> = ({
  isOpen,
  onClose,
  globalData,
  initialMode = "bills",
  commitImportTransition,
  onCommitImport,
  onImportSuccess,
  onExtractCommitments,
  markOnboardingComplete = false,
}) => {
  const formId = useId();
  const [step, setStep] = useState<"paste" | "configure" | "overview">("paste");
  const [modeOverride, setModeOverride] = useState<{ base: NotesImportMode; value: NotesImportMode } | null>(null);
  const mode = modeOverride?.base === initialMode ? modeOverride.value : initialMode;
  const setMode = (value: NotesImportMode) => setModeOverride({ base: initialMode, value });
  const [noteText, setNoteText] = useState("");
  const [queue, setQueue] = useState<ReviewQueueItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [skippedLines, setSkippedLines] = useState<string[]>([]);
  const [parseSource, setParseSource] = useState<"ai" | "local" | "local-fallback">("local");
  const [isParsing, setIsParsing] = useState(false);
  const [alreadyInWalletBalances, setAlreadyInWalletBalances] = useState(true);
  const [error, setError] = useState("");
  const parseAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) {
      parseAbortRef.current?.abort();
      parseAbortRef.current = null;
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => () => { parseAbortRef.current?.abort(); }, []);

  const existingWallets = useMemo(
    () => globalData.settings?.customWallets ?? [],
    [globalData.settings?.customWallets]
  );
  const defaultWalletId =
    existingWallets.find(w => w.id === globalData.settings?.defaultWallet)?.id ??
    existingWallets[0]?.id ??
    "main";

  const walletOptions = useMemo(() => {
    const base = existingWallets.map(w => ({ value: w.id, label: w.label }));
    const extras = queue
      .filter(item => item.kind === "wallet" && item.status !== "removed" && !item.matchedWalletId && item.name.trim())
      .map(item => ({ value: `new:${item.id}`, label: `${item.name.trim()} (New)` }));
    return [...base, ...extras];
  }, [existingWallets, queue]);

  const gigCategoryOptions = useMemo(
    () =>
      Array.from(
        new Set([...(globalData.settings?.gigCategories ?? []), ...DEFAULT_NOTE_GIG_CATEGORIES])
      ),
    [globalData.settings?.gigCategories]
  );

  if (!isOpen) return null;

  const importModeOptions = getImportModeOptions(getCurrencySymbol());
  const activeModeMeta = importModeOptions.find(opt => opt.id === mode) ?? importModeOptions[0];
  const currentItem = queue[currentIndex] ?? null;
  const keptItems = queue.filter(item => item.status !== "removed");
  const removedItems = queue.filter(item => item.status === "removed");
  const hasKeptExpenses = keptItems.some(item => item.kind === "expense");

  const startReviewWithResult = (
    parsed: ReturnType<typeof parseFinanceNotes>,
    source: "ai" | "local" | "local-fallback"
  ) => {
    const items = buildReviewQueue(parsed, defaultWalletId, localTodayKey());
    if (items.length === 0) {
      setError(
        mode === "gigs"
          ? 'No gigs or tasks were detected. Try lines like "- Brand Shoot · 2026-12-20 · Confirmed".'
          : 'No items with amounts were detected. Try lines like "Dorm - 6,500 due 5" or "Coffee 180".'
      );
      return;
    }
    setQueue(items);
    setSkippedLines(parsed.skippedLines);
    setCurrentIndex(0);
    setParseSource(source);
    setAlreadyInWalletBalances(true);
    setStep("configure");
  };

  const handleLocalParse = () => {
    setError("");
    const parsed = parseFinanceNotes(noteText, globalData, new Date(), mode);
    startReviewWithResult(parsed, "local");
  };

  const handleSmartParse = async () => {
    setError("");
    const trimmed = noteText.trim();
    if (!trimmed) return;

    const auth = getFinanceAuth();
    const hasAuthHeader = Boolean(auth.headers && Object.keys(auth.headers).length > 0);
    if (!hasAuthHeader) {
      handleLocalParse();
      return;
    }

    parseAbortRef.current?.abort();
    const controller = new AbortController();
    parseAbortRef.current = controller;
    setIsParsing(true);

    try {
      const response = await fetch("/api/parse-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...auth.headers },
        body: JSON.stringify({
          text: trimmed,
          mode,
          today: localTodayKey(),
          wallets: existingWallets.map(w => w.label),
        }),
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      const body = await response.json().catch(() => null);
      if (response.ok && body?.success && Array.isArray(body.items) && body.items.length > 0) {
        const normalized = normalizeAiNoteItems(body.items as AiParsedNoteItem[], globalData, new Date());
        startReviewWithResult(normalized, "ai");
        return;
      }

      // Automatic local fallback when AI is unavailable, busy, or returned no items
      const localParsed = parseFinanceNotes(trimmed, globalData, new Date(), mode);
      startReviewWithResult(localParsed, "local-fallback");
    } catch {
      if (controller.signal.aborted) return;
      const localParsed = parseFinanceNotes(trimmed, globalData, new Date(), mode);
      startReviewWithResult(localParsed, "local-fallback");
    } finally {
      if (parseAbortRef.current === controller) {
        parseAbortRef.current = null;
      }
      setIsParsing(false);
    }
  };

  const updateCurrentItem = (patch: Partial<ReviewQueueItem>) => {
    setError("");
    setQueue(prev => prev.map((item, idx) => (idx === currentIndex ? { ...item, ...patch } : item)));
  };

  const validateItem = (item: ReviewQueueItem): string | null => {
    if (!item.name.trim()) return "Enter a name for this item, or click Delete to skip it.";
    if (item.kind !== "gig") {
      if (!Number.isFinite(item.amount) || (item.kind === "wallet" ? item.amount < 0 : item.amount <= 0)) {
        return item.kind === "wallet"
          ? "Enter a valid non-negative balance."
          : `Enter a valid amount greater than ${getCurrencySymbol()}0.`;
      }
    }
    if (item.kind === "bill") {
      const day = Number(item.dueDay);
      if (!Number.isInteger(day) || day < 1 || day > 31) {
        return "Due day must be between 1 and 31.";
      }
    }
    return null;
  };

  const advanceFromCurrent = (status: "kept" | "removed") => {
    if (!currentItem) return;
    if (status === "kept") {
      const validationError = validateItem(currentItem);
      if (validationError) {
        setError(validationError);
        return;
      }
    }
    setError("");
    setQueue(prev => prev.map((item, idx) => (idx === currentIndex ? { ...item, status } : item)));
    if (currentIndex + 1 < queue.length) {
      setCurrentIndex(currentIndex + 1);
    } else {
      setStep("overview");
    }
  };

  const handleImport = () => {
    if (keptItems.length === 0) {
      setError("Keep at least one item to import.");
      return;
    }
    setError("");
    const draft = queueToDraft(queue);
    if (onExtractCommitments) {
      const existingCount = globalData.library?.bills?.length ?? 0;
      const previewResult = applyNotesImport(
        globalData,
        { wallets: [], expenses: [], inflows: [], bills: draft.bills },
        { alreadyInWalletBalances: true }
      );
      if (!previewResult.ok) {
        setError(previewResult.error);
        return;
      }
      const extracted = previewResult.data.library.bills.slice(existingCount);
      onExtractCommitments(extracted);
      setNoteText("");
      setQueue([]);
      setSkippedLines([]);
      setCurrentIndex(0);
      setStep("paste");
      setError("");
      onClose();
      return;
    }
    const options = {
      alreadyInWalletBalances,
      markOnboardingComplete,
    };
    const result = commitImportTransition
      ? commitImportTransition(prev => applyNotesImport(prev, draft, options))
      : applyNotesImport(globalData, draft, options);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (!commitImportTransition) {
      onCommitImport?.(result.data, result.summary);
    }
    onImportSuccess?.(result.summary);
    setNoteText("");
    setQueue([]);
    setSkippedLines([]);
    setCurrentIndex(0);
    setStep("paste");
    setError("");
    onClose();
  };

  const handleClose = () => {
    parseAbortRef.current?.abort();
    setIsParsing(false);
    setError("");
    onClose();
  };

  const walletLabelFor = (ref: string) =>
    walletOptions.find(opt => opt.value === ref)?.label ??
    existingWallets.find(w => w.id === defaultWalletId)?.label ??
    "Default wallet";

  const progressPercent = queue.length > 0
    ? Math.round(((currentIndex + 1) / queue.length) * 100)
    : 0;

  return (
    <div
      className="fixed inset-0 z-[260] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import from Notes"
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-strong bg-surface-modal shadow-2xl animate-in fade-in zoom-in-95 duration-200"
        onClick={event => event.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-subtle px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-blue-500/30 bg-blue-500/10 text-blue-400">
              <FileText size={18} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-strong">
                {step === "paste"
                  ? "Import from Notes"
                  : step === "configure"
                    ? `Configure Item ${currentIndex + 1} of ${queue.length}`
                    : "Review & Add Items"}
              </h2>
              <p className="text-xs text-muted">
                {step === "paste"
                  ? "Paste from Apple Notes, Google Keep, or any list."
                  : step === "configure"
                    ? "Tweak details, delete duplicates, or keep and move to the next item."
                    : `${keptItems.length} ${keptItems.length === 1 ? "item" : "items"} ready to add to Finance Tracker.`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close Import from Notes"
            className="grid size-10 shrink-0 place-items-center rounded-xl text-muted transition hover:bg-fill hover:text-strong"
          >
            <X size={18} />
          </button>
        </div>

        {/* Step 2 Progress Strip */}
        {step === "configure" && queue.length > 0 && (
          <div className="border-b border-subtle bg-surface-sunken px-5 py-2.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-muted">
                {parseSource === "ai" ? (
                  <>
                    <Sparkles size={12} className="text-blue-400" aria-hidden="true" />
                    Smart AI extracted {queue.length} {queue.length === 1 ? "item" : "items"}
                  </>
                ) : (
                  <>
                    <ShieldCheck size={12} className="text-emerald-400" aria-hidden="true" />
                    Parsed locally ({queue.length} {queue.length === 1 ? "item" : "items"})
                  </>
                )}
              </span>
              <button
                type="button"
                onClick={() => { setError(""); setStep("overview"); }}
                className="font-semibold text-blue-400 transition hover:underline"
              >
                Skip to overview →
              </button>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-fill">
              <div
                className="h-full rounded-full bg-blue-500 transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {step === "paste" && (
            <>
              <div className="space-y-2">
                <p id={`${formId}-mode`} className="text-xs font-semibold text-primary">
                  What are you pasting?
                </p>
                <div role="group" aria-labelledby={`${formId}-mode`} className="flex flex-wrap gap-1.5">
                  {importModeOptions.map(option => (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={mode === option.id}
                      onClick={() => { setMode(option.id); setError(""); }}
                      className={`min-h-9 rounded-xl border px-3 text-xs font-semibold transition ${
                        mode === option.id
                          ? "border-blue-500 bg-blue-600 text-white"
                          : "border-subtle bg-surface-sunken text-muted hover:bg-fill hover:text-primary"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor={`${formId}-notes`} className="text-xs font-semibold text-primary">
                    Paste your notes
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { setNoteText(activeModeMeta.sample); setError(""); }}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-fill px-2.5 text-xs font-medium text-primary transition hover:bg-fill-strong"
                    >
                      <Sparkles size={12} aria-hidden="true" /> Load example
                    </button>
                    {noteText && (
                      <button
                        type="button"
                        onClick={() => { setNoteText(""); setError(""); }}
                        className="min-h-9 rounded-lg px-2 text-xs font-medium text-muted transition hover:text-primary"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  id={`${formId}-notes`}
                  rows={9}
                  value={noteText}
                  onChange={event => { setNoteText(event.target.value); if (error) setError(""); }}
                  placeholder={activeModeMeta.placeholder}
                  className="w-full rounded-2xl border border-strong bg-surface-input p-3.5 font-mono text-base leading-relaxed text-strong outline-none transition focus:border-blue-500 sm:text-xs"
                />
                <p className="text-[11px] leading-relaxed text-muted">
                  Nothing is saved automatically. Next, you’ll configure each item one by one (or remove ones you already added) before confirming.
                </p>
              </div>
            </>
          )}

          {step === "configure" && currentItem && (
            <div className="space-y-4">
              {/* Item type switcher */}
              <div className="space-y-1.5">
                <p id={`${formId}-kind`} className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Item Type
                </p>
                <div role="group" aria-labelledby={`${formId}-kind`} className="flex flex-wrap gap-1.5">
                  {(["bill", "inflow", "gig", "expense", "wallet"] as const).map(kind => {
                    const meta = KIND_META[kind];
                    const Icon = meta.icon;
                    const active = currentItem.kind === kind;
                    return (
                      <button
                        key={kind}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updateCurrentItem({ kind })}
                        className={`flex min-h-10 flex-1 basis-[calc(50%-0.375rem)] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition sm:basis-auto ${
                          active
                            ? "border-blue-500 bg-blue-600 text-white"
                            : "border-subtle bg-surface-sunken text-muted hover:bg-fill hover:text-primary"
                        }`}
                      >
                        <Icon size={13} aria-hidden="true" />
                        <span>{meta.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Focused configuration card */}
              <div className="rounded-2xl border border-subtle bg-surface-sunken p-4 space-y-3.5">
                {/* Name / Merchant / Title */}
                <div>
                  <label htmlFor={`${formId}-item-name`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                    {currentItem.kind === "expense"
                      ? "Merchant / Description"
                      : currentItem.kind === "wallet"
                        ? "Wallet / Account Name"
                        : currentItem.kind === "inflow"
                          ? "Inflow Name"
                          : currentItem.kind === "gig"
                            ? "Gig / Task Title"
                            : "Commitment Name"}
                  </label>
                  <input
                    id={`${formId}-item-name`}
                    type="text"
                    value={currentItem.name}
                    onChange={event => updateCurrentItem({ name: event.target.value })}
                    className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 text-base text-strong outline-none focus:border-blue-500 sm:text-sm"
                  />
                </div>

                {/* Amount + contextual second column (non-gig items) */}
                {currentItem.kind !== "gig" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor={`${formId}-item-amount`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                      {currentItem.kind === "wallet" ? `Current Balance (${getCurrencySymbol()})` : `Amount (${getCurrencySymbol()})`}
                    </label>
                    <input
                      id={`${formId}-item-amount`}
                      type="number"
                      min={currentItem.kind === "wallet" ? "0" : "0.01"}
                      step="0.01"
                      placeholder="0.00"
                      value={currentItem.amount === 0 ? "" : currentItem.amount}
                      onChange={event => updateCurrentItem({ amount: event.target.value === "" ? 0 : Number(event.target.value) || 0 })}
                      className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 font-mono text-base text-strong outline-none focus:border-blue-500 sm:text-sm"
                    />
                  </div>

                  {currentItem.kind === "bill" && (
                    <div>
                      <label htmlFor={`${formId}-item-due`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Due Day (1–31)
                      </label>
                      <input
                        id={`${formId}-item-due`}
                        type="number"
                        min="1"
                        max="31"
                        value={currentItem.dueDay}
                        onChange={event => updateCurrentItem({ dueDay: event.target.value })}
                        className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 font-mono text-base text-strong outline-none focus:border-blue-500 sm:text-sm"
                      />
                    </div>
                  )}

                  {currentItem.kind === "expense" && (
                    <div>
                      <label htmlFor={`${formId}-item-date`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Date
                      </label>
                      <input
                        id={`${formId}-item-date`}
                        type="date"
                        value={currentItem.date}
                        onChange={event => updateCurrentItem({ date: event.target.value })}
                        className="flex h-11 min-h-11 w-full items-center rounded-xl border border-strong bg-surface-input px-3 font-mono text-base text-strong outline-none focus:border-blue-500 sm:text-sm"
                      />
                    </div>
                  )}

                  {currentItem.kind === "inflow" && (
                    <div>
                      <label htmlFor={`${formId}-item-freq`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Frequency
                      </label>
                      <select
                        id={`${formId}-item-freq`}
                        value={currentItem.frequency}
                        onChange={event => updateCurrentItem({ frequency: event.target.value as ReceivableFrequency })}
                        className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 text-base text-strong outline-none focus:border-blue-500 sm:text-sm"
                      >
                        {INFLOW_FREQUENCIES.map(freq => (
                          <option key={freq} value={freq}>{freq}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
                )}

                {/* Gig / Task-specific fields */}
                {currentItem.kind === "gig" && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor={`${formId}-gig-date`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Date (Optional)
                        </label>
                        <input
                          id={`${formId}-gig-date`}
                          type="date"
                          value={currentItem.date}
                          onChange={event => updateCurrentItem({ date: event.target.value })}
                          className="flex h-11 min-h-11 w-full items-center rounded-xl border border-strong bg-surface-input px-3 font-mono text-base text-strong outline-none focus:border-blue-500 sm:text-sm"
                        />
                      </div>
                      <div>
                        <label htmlFor={`${formId}-gig-status`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Booking Status
                        </label>
                        <select
                          id={`${formId}-gig-status`}
                          value={currentItem.gigStatus}
                          onChange={event => updateCurrentItem({ gigStatus: event.target.value as ShootStatus })}
                          className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 text-base text-strong outline-none focus:border-blue-500 sm:text-sm"
                        >
                          {NOTE_GIG_STATUSES.map(status => (
                            <option key={status} value={status}>{status}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label htmlFor={`${formId}-gig-cat`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Category
                      </label>
                      <select
                        id={`${formId}-gig-cat`}
                        value={gigCategoryOptions.includes(currentItem.gigCategory) ? currentItem.gigCategory : gigCategoryOptions[0] ?? "Other"}
                        onChange={event => updateCurrentItem({ gigCategory: event.target.value })}
                        className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 text-base text-strong outline-none focus:border-blue-500 sm:text-sm"
                      >
                        {gigCategoryOptions.map(cat => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                      </select>
                    </div>
                    <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-subtle bg-surface-input p-3 text-xs font-semibold text-primary">
                      <input
                        type="checkbox"
                        checked={currentItem.gigCompleted}
                        onChange={event => updateCurrentItem({ gigCompleted: event.target.checked })}
                        className="h-4 w-4 accent-amber-500"
                      />
                      <span>Mark as completed</span>
                    </label>
                  </div>
                )}

                {/* Commitment-specific fields */}
                {currentItem.kind === "bill" && (
                  <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor={`${formId}-bill-type`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Category / Type
                        </label>
                        <select
                          id={`${formId}-bill-type`}
                          value={currentItem.billType}
                          onChange={event => updateCurrentItem({ billType: event.target.value as BillType })}
                          className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 text-base text-strong outline-none focus:border-blue-500 sm:text-sm"
                        >
                          {BILL_TYPES.map(t => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor={`${formId}-bill-wallet`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Payment Wallet
                        </label>
                        <select
                          id={`${formId}-bill-wallet`}
                          value={walletOptions.some(o => o.value === currentItem.walletRef) ? currentItem.walletRef : walletOptions[0]?.value ?? ""}
                          onChange={event => updateCurrentItem({ walletRef: event.target.value })}
                          className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 text-base text-strong outline-none focus:border-blue-500 sm:text-sm"
                        >
                          {walletOptions.map(opt => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {currentItem.billType === "Loan / Installment" && (
                      <div className="grid grid-cols-1 gap-3 border-t border-subtle pt-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor={`${formId}-bill-start`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                            Start Month (Optional)
                          </label>
                          <select
                            id={`${formId}-bill-start`}
                            value={currentItem.startMonth}
                            onChange={event => updateCurrentItem({ startMonth: event.target.value })}
                            className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 text-base text-strong outline-none focus:border-blue-500 sm:text-sm"
                          >
                            <option value="">Not set</option>
                            {ALL_MONTH_YEAR_OPTIONS.map(m => (
                              <option key={m} value={m}>{m}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor={`${formId}-bill-end`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                            End Month (Optional)
                          </label>
                          <select
                            id={`${formId}-bill-end`}
                            value={currentItem.endMonth}
                            onChange={event => updateCurrentItem({ endMonth: event.target.value })}
                            className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 text-base text-strong outline-none focus:border-blue-500 sm:text-sm"
                          >
                            <option value="">Not set</option>
                            {ALL_MONTH_YEAR_OPTIONS.map(m => (
                              <option key={m} value={m}>{m}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* Expense-specific fields */}
                {currentItem.kind === "expense" && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor={`${formId}-exp-cat`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Category
                      </label>
                      <select
                        id={`${formId}-exp-cat`}
                        value={currentItem.category}
                        onChange={event => updateCurrentItem({ category: event.target.value as ExpenseCategory })}
                        className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 text-base text-strong outline-none focus:border-blue-500 sm:text-sm"
                      >
                        {NOTE_EXPENSE_CATEGORIES.map(cat => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`${formId}-exp-wallet`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Wallet
                      </label>
                      <select
                        id={`${formId}-exp-wallet`}
                        value={walletOptions.some(o => o.value === currentItem.walletRef) ? currentItem.walletRef : walletOptions[0]?.value ?? ""}
                        onChange={event => updateCurrentItem({ walletRef: event.target.value })}
                        className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 text-base text-strong outline-none focus:border-blue-500 sm:text-sm"
                      >
                        {walletOptions.map(opt => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {/* Wallet-specific fields */}
                {currentItem.kind === "wallet" && (
                  <div className="space-y-2.5">
                    <p className="text-xs text-muted">
                      {currentItem.matchedWalletId
                        ? "Matches an existing account — importing will update its balance."
                        : "Creates a new wallet account with this starting balance."}
                    </p>
                    <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-subtle bg-surface-input p-3 text-xs font-semibold text-primary">
                      <input
                        type="checkbox"
                        checked={currentItem.useForSavings}
                        onChange={event => updateCurrentItem({ useForSavings: event.target.checked })}
                        className="h-4 w-4 accent-emerald-500"
                      />
                      <PiggyBank size={14} className="text-emerald-400 shrink-0" aria-hidden="true" />
                      <span>Use this wallet for Savings</span>
                    </label>
                  </div>
                )}

                {/* Inflow-specific fields */}
                {currentItem.kind === "inflow" && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor={`${formId}-inflow-wallet`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Destination Wallet
                      </label>
                      <select
                        id={`${formId}-inflow-wallet`}
                        value={walletOptions.some(o => o.value === currentItem.walletRef) ? currentItem.walletRef : walletOptions[0]?.value ?? ""}
                        onChange={event => updateCurrentItem({ walletRef: event.target.value })}
                        className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 text-base text-strong outline-none focus:border-blue-500 sm:text-sm"
                      >
                        {walletOptions.map(opt => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </div>
                    {currentItem.frequency === "By Date" && (
                      <div>
                        <label htmlFor={`${formId}-inflow-date`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Expected Date
                        </label>
                        <input
                          id={`${formId}-inflow-date`}
                          type="date"
                          value={currentItem.date}
                          onChange={event => updateCurrentItem({ date: event.target.value })}
                          className="flex h-11 min-h-11 w-full items-center rounded-xl border border-strong bg-surface-input px-3 font-mono text-base text-strong outline-none focus:border-blue-500 sm:text-sm"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {step === "overview" && (
            <div className="space-y-4">
              {keptItems.length === 0 ? (
                <div className="rounded-2xl border border-subtle bg-surface-sunken p-6 text-center space-y-2">
                  <p className="text-sm font-semibold text-primary">No items selected to import</p>
                  <p className="text-xs text-muted">Restore a removed item below or go back to edit your note.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {keptItems.map(item => {
                    const meta = KIND_META[item.kind];
                    const Icon = meta.icon;
                    const originalIndex = queue.findIndex(q => q.id === item.id);
                    const subline =
                      item.kind === "bill"
                        ? `${item.billType} · Due ${item.dueDay} · ${walletLabelFor(item.walletRef)}${item.endMonth ? ` · Ends ${item.endMonth}` : ""}`
                        : item.kind === "expense"
                          ? `${item.category} · ${item.date} · ${walletLabelFor(item.walletRef)}`
                          : item.kind === "wallet"
                            ? `${item.matchedWalletId ? "Updates balance" : "New wallet"}${item.useForSavings ? " · Savings enabled" : ""}`
                            : item.kind === "gig"
                              ? `${item.gigCategory}${item.date ? ` · ${item.date}` : ""}${item.gigCompleted ? " · Completed" : ""}`
                              : `${item.frequency} · ${walletLabelFor(item.walletRef)}`;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2.5 rounded-2xl border border-subtle bg-surface-sunken px-3.5 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}>
                              <Icon size={10} aria-hidden="true" /> {meta.label}
                            </span>
                            <span className="truncate text-xs font-semibold text-strong">{item.name}</span>
                          </div>
                          <p className="mt-1 truncate text-[11px] text-muted">{subline}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {item.kind === "gig" ? (
                            <span className="mr-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-400">
                              {item.gigStatus}
                            </span>
                          ) : (
                            <span className="mr-1 font-mono text-xs font-bold text-strong">{formatMoney(item.amount)}</span>
                          )}
                          <button
                            type="button"
                            aria-label={`Edit ${item.name}`}
                            onClick={() => {
                              setCurrentIndex(originalIndex);
                              setStep("configure");
                            }}
                            className="grid size-9 place-items-center rounded-xl text-muted transition hover:bg-fill hover:text-primary"
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${item.name}`}
                            onClick={() =>
                              setQueue(prev =>
                                prev.map(q => (q.id === item.id ? { ...q, status: "removed" } : q))
                              )
                            }
                            className="grid size-9 place-items-center rounded-xl text-muted transition hover:bg-rose-500/10 hover:text-rose-400"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Financial safety toggle for Expenses */}
              {hasKeptExpenses && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3">
                  <input
                    type="checkbox"
                    checked={alreadyInWalletBalances}
                    onChange={event => setAlreadyInWalletBalances(event.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500"
                  />
                  <span className="min-w-0 flex-1 text-xs">
                    <span className="block font-semibold text-primary">
                      Already included in my current wallet balances
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">
                      {alreadyInWalletBalances
                        ? "Logs these expenses in history & budgets without subtracting from wallets again."
                        : "Deducts each expense from its chosen wallet balance."}
                    </span>
                  </span>
                </label>
              )}

              {/* Removed items restore drawer */}
              {removedItems.length > 0 && (
                <details className="rounded-2xl border border-subtle bg-surface-sunken p-3 text-xs">
                  <summary className="cursor-pointer font-semibold text-muted hover:text-primary">
                    {removedItems.length} removed {removedItems.length === 1 ? "item" : "items"}
                  </summary>
                  <div className="mt-2.5 space-y-1.5">
                    {removedItems.map(item => (
                      <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl bg-surface-input px-3 py-2">
                        <span className="truncate text-muted line-through">
                          {item.name} ({item.kind === "gig" ? item.gigStatus : formatMoney(item.amount)})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setQueue(prev =>
                              prev.map(q => (q.id === item.id ? { ...q, status: "kept" } : q))
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-blue-400 transition hover:bg-blue-500/10"
                        >
                          <RotateCcw size={11} aria-hidden="true" /> Restore
                        </button>
                      </div>
                    ))}
                  </div>
                </details>
              )}

              {/* Unrecognized lines */}
              {skippedLines.length > 0 && (
                <details className="rounded-2xl border border-subtle bg-surface-sunken p-3 text-xs">
                  <summary className="cursor-pointer font-semibold text-muted hover:text-primary">
                    {skippedLines.length} line{skippedLines.length === 1 ? "" : "s"} skipped (no amount detected)
                  </summary>
                  <ul className="mt-2 space-y-1 font-mono text-[11px] text-faint">
                    {skippedLines.map((line, i) => (
                      <li key={i} className="truncate">{line}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-medium text-negative">
              {error}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center gap-2 border-t border-subtle px-5 py-3.5">
          {step === "paste" && (
            <>
              <button
                type="button"
                disabled={isParsing}
                onClick={handleClose}
                className="min-h-11 rounded-xl bg-fill px-3.5 text-xs font-semibold text-secondary transition hover:bg-fill-strong"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!noteText.trim() || isParsing}
                onClick={handleLocalParse}
                className="min-h-11 rounded-xl border border-subtle bg-surface-sunken px-3.5 text-xs font-semibold text-primary transition hover:bg-fill disabled:cursor-not-allowed disabled:opacity-50"
              >
                Parse Offline
              </button>
              <button
                type="button"
                disabled={!noteText.trim() || isParsing}
                onClick={handleSmartParse}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white shadow-lg shadow-blue-900/20 transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isParsing ? (
                  <>
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" /> Reading notes…
                  </>
                ) : (
                  <>
                    <Sparkles size={14} aria-hidden="true" /> Review Items
                  </>
                )}
              </button>
            </>
          )}

          {step === "configure" && currentItem && (
            <>
              <button
                type="button"
                onClick={() => {
                  setError("");
                  if (currentIndex > 0) setCurrentIndex(currentIndex - 1);
                  else setStep("paste");
                }}
                className="inline-flex min-h-11 items-center justify-center gap-1 rounded-xl bg-fill px-3.5 text-xs font-semibold text-secondary transition hover:bg-fill-strong"
              >
                <ArrowLeft size={14} aria-hidden="true" /> Back
              </button>
              <button
                type="button"
                onClick={() => advanceFromCurrent("removed")}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 text-xs font-semibold text-rose-400 transition hover:bg-rose-500/20"
              >
                <Trash2 size={14} aria-hidden="true" /> Delete
              </button>
              <button
                type="button"
                onClick={() => advanceFromCurrent("kept")}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white shadow-lg shadow-blue-900/20 transition hover:bg-blue-500"
              >
                {currentIndex + 1 < queue.length ? (
                  <>
                    Keep &amp; Next <ArrowRight size={14} aria-hidden="true" />
                  </>
                ) : (
                  <>
                    Keep &amp; Overview <ArrowRight size={14} aria-hidden="true" />
                  </>
                )}
              </button>
            </>
          )}

          {step === "overview" && (
            <>
              <button
                type="button"
                onClick={() => {
                  setError("");
                  if (queue.length > 0) {
                    setCurrentIndex(Math.min(currentIndex, queue.length - 1));
                    setStep("configure");
                  } else {
                    setStep("paste");
                  }
                }}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-fill px-3.5 text-xs font-semibold text-secondary transition hover:bg-fill-strong"
              >
                <ArrowLeft size={14} aria-hidden="true" /> Back
              </button>
              <button
                type="button"
                disabled={keptItems.length === 0}
                onClick={handleImport}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white shadow-lg shadow-emerald-900/20 transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CheckCircle2 size={15} aria-hidden="true" />
                Add {keptItems.length} {keptItems.length === 1 ? "Item" : "Items"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
