import { WORK_PRESETS, type WorkPreset } from "../constants/workPresets";
import { PH_WALLET_QUICK_PRESETS } from "../constants/phPresets";
import React, { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import {
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Banknote,
  Wallet,
  Target,
  Plus,
  Trash2,
  ShieldCheck,
  Sun,
  Moon,
  Monitor,
  Sparkles,
  FileText,
  PiggyBank,
  Calendar,
  Info,
} from "lucide-react";
import {
  UnifiedFinanceData,
  Bill,
  BillType,
  CustomWallet,
  Deduction,
  DeductionType,
} from "../types/finance";
import { calculateNetSalary, parseWalletBalance } from "../utils/financeHelpers";
import { formatCompactMoney, formatMoney, getCurrencySymbol, roundMoney } from "../utils/currency";
import { normalizePaydayDays } from "../utils/dateHelpers";
import { generateId } from "../utils/idHelpers";
import { expenseCents } from "../utils/expenseChanges";

const NotesImportModal = lazy(() =>
  import("./NotesImportModal").then(module => ({ default: module.NotesImportModal }))
);

interface OnboardingWizardProps {
  globalData: UnifiedFinanceData;
  onComplete: (completedData: UnifiedFinanceData) => void;
  onSkip: () => void;
  onStartTracking?: () => void;
  onImportNotes?: () => void;
  userName?: string;
}

const currentTimestamp = () => Date.now();

const DEFAULT_WALLETS: CustomWallet[] = [
  { id: "main", label: "Main Account", color: "text-blue-400" },
  { id: "savings", label: "Savings", color: "text-emerald-400" },
  { id: "cash", label: "Cash On-Hand", color: "text-secondary" },
];

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  globalData,
  onComplete,
  onSkip,
  onStartTracking,
  onImportNotes,
  userName,
}) => {
  const [step, setStep] = useState<number>(1);
  const formId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (typeof window !== "undefined" && window.scrollY > 0) {
      window.scrollTo?.(0, 0);
    }
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  const [workPreset, setWorkPreset] = useState<WorkPreset | "custom">("custom");
  const [incomePattern, setIncomePattern] = useState<"later" | "regular" | "irregular" | "mixed">(
    (globalData.settings?.grossPerPayoutSalary ?? globalData.settings?.perPayoutSalary ?? 0) > 0 ? "regular" : "later"
  );
  const hasRegularIncome = incomePattern === "regular" || incomePattern === "mixed";

  // Optional regular-income planning. Individual client payments use Inflows.
  const [grossSalary, setGrossSalary] = useState<number>(
    globalData.settings?.grossPerPayoutSalary ??
      globalData.settings?.perPayoutSalary ??
      0
  );
  const [deductions, setDeductions] = useState<Deduction[]>(
    globalData.settings?.salaryDeductions ?? []
  );
  const [paydayPreset, setPaydayPreset] = useState<"15_30" | "custom">(
    globalData.settings?.paydayDays?.length &&
      !(
        globalData.settings.paydayDays.length === 2 &&
        globalData.settings.paydayDays.includes(15) &&
        globalData.settings.paydayDays.includes(30)
      )
      ? "custom"
      : "15_30"
  );
  const [customPaydayInput, setCustomPaydayInput] = useState<string>(
    globalData.settings?.paydayDays?.length
      ? globalData.settings.paydayDays.join(", ")
      : "15, 30"
  );
  const [showPaydayError, setShowPaydayError] = useState(false);
  const paydayParts = customPaydayInput.split(",").map(value => value.trim());
  const validCustomPaydays = paydayParts.every(value => /^\d{1,2}$/.test(value) && Number(value) >= 1 && Number(value) <= 31);
  const customPaydayDays = normalizePaydayDays(paydayParts.map(Number));

  // Step 3: Wallets
  const initialWallets = globalData.settings?.customWallets?.length
    ? globalData.settings.customWallets.map(w => ({ ...w }))
    : DEFAULT_WALLETS.map(w => ({ ...w }));
  const reservedSavingsIds = Object.entries(globalData.settings?.walletSavings ?? {})
    .filter(([, amount]) => typeof amount === "number" && amount > 0)
    .map(([id]) => id);
  const [wallets, setWallets] = useState<CustomWallet[]>(initialWallets);
  const [walletBalances, setWalletBalances] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    initialWallets.forEach(w => {
      const existing = globalData.wallets?.[w.id];
      const parsed = existing !== undefined ? parseWalletBalance(existing) : null;
      if (parsed?.isValid && parsed.balance > 0) {
        initial[w.id] = String(parsed.balance);
      } else {
        initial[w.id] = "";
      }
    });
    return initial;
  });
  const [walletBalanceError, setWalletBalanceError] = useState("");
  const [savingsWalletIds, setSavingsWalletIds] = useState<string[]>(() => {
    const explicit = globalData.settings?.savingsWalletIds;
    if (Array.isArray(explicit)) {
      return [...new Set([...explicit, ...reservedSavingsIds])].filter(
        id => initialWallets.some(w => w.id === id) || reservedSavingsIds.includes(id)
      );
    }
    const fallback = initialWallets.find(w => w.id === "savings")?.id ?? initialWallets[0]?.id;
    return [...new Set([...(fallback ? [fallback] : []), ...reservedSavingsIds])];
  });
  const [newWalletLabel, setNewWalletLabel] = useState("");
  const [newWalletBalance, setNewWalletBalance] = useState("");
  const [newWalletSavings, setNewWalletSavings] = useState(false);

  // Step 4: Optional Commitments
  const [draftCommitments, setDraftCommitments] = useState<Bill[]>([]);
  const [newBillName, setNewBillName] = useState("");
  const [newBillAmount, setNewBillAmount] = useState("");
  const [newBillDueDay, setNewBillDueDay] = useState("15");
  const [newBillType, setNewBillType] = useState<BillType>("Bill");
  const [newBillWallet, setNewBillWallet] = useState<string>(initialWallets[0]?.id || "main");
  const [billError, setBillError] = useState("");
  const [showStepNotesImport, setShowStepNotesImport] = useState(false);

  // Step 5: Milestone Goal
  const [goalName, setGoalName] = useState<string>(
    globalData.settings?.goalName || "Emergency Fund"
  );
  const [targetFund, setTargetFund] = useState<number>(
    globalData.settings?.targetFund || 50000
  );
  const [milestoneWallet, setMilestoneWallet] = useState<string>(
    globalData.settings?.milestoneWallet || "main"
  );
  const [touchedMilestoneWallet, setTouchedMilestoneWallet] = useState(false);

  // Step 5: Theme
  const [theme, setTheme] = useState<"dark" | "light" | "system">(
    globalData.settings?.theme || "dark"
  );

  const netSalary = calculateNetSalary(grossSalary, deductions);

  const handleAddDeduction = () => {
    const newId = `ded_${Date.now()}`;
    setDeductions(prev => [
      ...prev,
      { id: newId, name: "Tax / SSS", type: "fixed", value: 1000 },
    ]);
  };

  const handleRemoveDeduction = (id: string) => {
    setDeductions(prev => prev.filter(d => d.id !== id));
  };

  const handleUpdateDeduction = (id: string, updates: Partial<Deduction>) => {
    setDeductions(prev =>
      prev.map(d => (d.id === id ? { ...d, ...updates } : d))
    );
  };

  const handleToggleSavingsWallet = (id: string) => {
    if (reservedSavingsIds.includes(id)) return;
    setSavingsWalletIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleAddWallet = () => {
    const trimmed = newWalletLabel.trim();
    if (!trimmed) return;
    const rawBalance = newWalletBalance.trim();
    if (rawBalance !== "") {
      const parsed = Number(rawBalance);
      if (expenseCents(parsed) === null) {
        setWalletBalanceError(`Enter a valid balance of ${formatMoney(0)} or more (up to 2 decimal places) for "${trimmed}".`);
        return;
      }
    }
    const newId = generateId("w");
    const matchedPreset = PH_WALLET_QUICK_PRESETS.find(
      p => p.label.toLowerCase() === trimmed.toLowerCase()
    );
    setWallets(prev => [
      ...prev,
      { id: newId, label: trimmed, color: matchedPreset?.color ?? "text-purple-400" },
    ]);
    setWalletBalances(prev => ({
      ...prev,
      [newId]: rawBalance,
    }));
    if (newWalletSavings) {
      setSavingsWalletIds(prev => (prev.includes(newId) ? prev : [...prev, newId]));
    }
    setNewWalletLabel("");
    setNewWalletBalance("");
    setNewWalletSavings(false);
    setWalletBalanceError("");
  };

  const handleQuickAddPresetWallet = (label: string, color: string) => {
    if (wallets.some(w => w.label.trim().toLowerCase() === label.toLowerCase())) return;
    const newId = generateId("w");
    setWallets(prev => [...prev, { id: newId, label, color }]);
    setWalletBalances(prev => ({ ...prev, [newId]: "" }));
    setWalletBalanceError("");
  };

  const handleRemoveWallet = (id: string) => {
    if (wallets.length <= 1) return; // Keep at least one wallet
    if (reservedSavingsIds.includes(id)) return; // Do not delete wallet with reserved savings
    const existingBal = globalData.wallets?.[id];
    if (existingBal !== undefined) {
      const parsed = parseWalletBalance(existingBal);
      if (!parsed.isValid || parsed.balance !== 0) {
        return; // Do not delete wallet with non-zero or corrupted balance
      }
    }
    setWallets(prev => prev.filter(w => w.id !== id));
    setWalletBalances(prev => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setSavingsWalletIds(prev => prev.filter(item => item !== id));
    setWalletBalanceError("");
    if (milestoneWallet === id) {
      const remaining = wallets.filter(w => w.id !== id);
      if (remaining[0]) setMilestoneWallet(remaining[0].id);
    }
  };

  const validateWalletBalances = (): boolean => {
    for (const w of wallets) {
      const raw = (walletBalances[w.id] ?? "").trim();
      if (raw === "") continue;
      const numeric = Number(raw);
      if (expenseCents(numeric) === null) {
        setWalletBalanceError(
          `Enter a valid starting balance of ${formatMoney(0)} or more (up to 2 decimal places) for "${w.label || "Wallet"}".`
        );
        return false;
      }
    }
    setWalletBalanceError("");
    return true;
  };

  const totalStartingCash = roundMoney(
    wallets.reduce((sum, w) => {
      const raw = (walletBalances[w.id] ?? "").trim();
      if (raw === "") return sum;
      const cents = expenseCents(Number(raw));
      return cents !== null ? sum + cents / 100 : sum;
    }, 0)
  );

  const handleAddDraftCommitment = () => {
    const trimmed = newBillName.trim();
    const numeric = Number(newBillAmount);
    const dueNum = Number(newBillDueDay);
    if (!trimmed) {
      setBillError("Enter a commitment name, such as Rent, Internet, or Shared trip.");
      return;
    }
    if (expenseCents(numeric) === null || numeric <= 0) {
      setBillError(`Enter an amount greater than ${getCurrencySymbol()}0.`);
      return;
    }
    if (!Number.isInteger(dueNum) || dueNum < 1 || dueNum > 31) {
      setBillError("Enter a due day between 1 and 31.");
      return;
    }
    const walletId = wallets.some(w => w.id === newBillWallet) ? newBillWallet : wallets[0]?.id || "main";
    setDraftCommitments(prev => [
      ...prev,
      {
        id: generateId("bill"),
        name: trimmed,
        amount: Math.round(numeric * 100) / 100,
        dueDay: String(dueNum),
        type: newBillType,
        wallet: walletId,
      },
    ]);
    setNewBillName("");
    setNewBillAmount("");
    setNewBillDueDay("15");
    setBillError("");
  };

  const handleRemoveDraftCommitment = (id: string) => {
    setDraftCommitments(prev => prev.filter(bill => bill.id !== id));
  };

  const handleFinish = () => {
    const finalPaydays = paydayPreset === "15_30" ? [15, 30] : customPaydayDays;

    // Build the wallets map, saving entered starting balances or preserving existing/0 safely
    const nextWallets = { ...globalData.wallets };
    wallets.forEach(w => {
      const existing = globalData.wallets?.[w.id];
      const existingParsed = existing !== undefined ? parseWalletBalance(existing) : null;
      // Never silently overwrite an invalid/corrupted existing balance
      if (existingParsed && !existingParsed.isValid) {
        return;
      }
      const raw = (walletBalances[w.id] ?? "").trim();
      if (raw === "") {
        nextWallets[w.id] = 0;
      } else {
        const cents = expenseCents(Number(raw));
        nextWallets[w.id] = cents !== null ? cents / 100 : (nextWallets[w.id] ?? 0);
      }
    });

    const defaultActive = wallets[0]?.id || "main";
    const alignRoute = (currentRoute?: string) =>
      wallets.some(w => w.id === currentRoute) ? currentRoute! : defaultActive;

    const validSavingsWalletIds = [...new Set([
      ...savingsWalletIds.filter(id => wallets.some(w => w.id === id)),
      ...reservedSavingsIds,
    ])];
    const alignedSavingsWallet =
      validSavingsWalletIds.find(id => id === globalData.settings?.savingsWallet && wallets.some(w => w.id === id)) ??
      validSavingsWalletIds.find(id => wallets.some(w => w.id === id)) ??
      alignRoute(globalData.settings?.savingsWallet);

    const preset = workPreset === "custom" ? undefined : WORK_PRESETS[workPreset];
    const incomeSettings = hasRegularIncome ? {
      grossPerPayoutSalary: grossSalary, salaryDeductions: deductions,
      perPayoutSalary: netSalary, paydayDays: finalPaydays,
    } : incomePattern === "irregular" ? {
      grossPerPayoutSalary: 0, salaryDeductions: [], perPayoutSalary: 0, paydayDays: [],
    } : {}; // Setting up later leaves existing configuration untouched.

    const alignedDraftCommitments = draftCommitments.map(bill => ({
      ...bill,
      wallet: alignRoute(bill.wallet),
    }));

    const completedData: UnifiedFinanceData = {
      ...globalData,
      settings: {
        ...globalData.settings,
        ...incomeSettings,
        ...(preset ? {
          inflowsLabel: preset.inflows, gigsLabel: preset.gigs,
          inflowCategories: [...preset.inflowCats], gigCategories: [...preset.gigCats],
        } : {}),
        goalName,
        targetFund,
        defaultWallet: alignRoute(globalData.settings?.defaultWallet),
        milestoneWallet: alignRoute(milestoneWallet),
        livingWallet: alignRoute(globalData.settings?.livingWallet),
        savingsWallet: alignedSavingsWallet,
        savingsWalletIds: validSavingsWalletIds,
        transitWallet: alignRoute(globalData.settings?.transitWallet),
        theme,
        customWallets: wallets,
        hasCompletedOnboarding: true,
        hasMigratedBaseWallets: true,
      },
      ...(alignedDraftCommitments.length > 0
        ? {
            library: {
              ...globalData.library,
              bills: [...(globalData.library?.bills ?? []), ...alignedDraftCommitments],
            },
          }
        : {}),
      targetFund,
      wallets: nextWallets,
      updatedAt: currentTimestamp(),
    };

    onComplete(completedData);
  };

  return (
    <div className="flex min-h-[100dvh] flex-col items-center overflow-x-hidden bg-shell px-4 pb-[calc(env(safe-area-inset-bottom)+2rem)] pt-[calc(env(safe-area-inset-top)+1.5rem)] sm:px-6 sm:py-8">
      <div className="my-auto w-full max-w-lg bg-surface-modal border border-inverse/[0.1] rounded-3xl p-6 sm:p-8 shadow-2xl relative animate-fade-in">
        {/* Step Indicator Progress Bar */}
        <div className="flex items-center justify-between mb-6 pb-4 border-b border-inverse/[0.06]">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-xs font-bold text-blue-400">
              {step}
            </div>
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Step {step} of 6
            </span>
          </div>
          <div className="flex gap-1.5">
            {[1, 2, 3, 4, 5, 6].map(s => (
              <div
                key={s}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  s === step
                    ? "w-6 bg-blue-500"
                    : s < step
                    ? "w-2.5 bg-blue-500/40"
                    : "w-2.5 bg-fill"
                }`}
              />
            ))}
          </div>
        </div>

        {/* STEP 1: Welcome */}
        {step === 1 && (
          <div className="space-y-6 animate-fade-in">
            <div className="text-center space-y-2 py-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 mb-3 shadow-[0_0_24px_rgba(59,130,246,0.15)]">
                <Sparkles size={28} />
              </div>
              <h1 ref={headingRef} tabIndex={-1} className="text-xl font-bold text-strong tracking-tight outline-none">
                {userName ? `Welcome, ${userName}!` : "Welcome to Finance Tracker"}
              </h1>
              <p className="text-xs text-muted max-w-sm mx-auto leading-relaxed">
                Start with the way you work, then choose what to set up. Regular pay, freelance payments, or both are welcome.
              </p>
            </div>

            <div className="bg-surface-sunken border border-inverse/[0.05] rounded-2xl p-4 space-y-3">
              <div className="flex items-start gap-3">
                <ShieldCheck size={18} className="text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <span className="font-semibold text-strong block">
                    Your setup, your pace
                  </span>
                  <span className="text-muted text-[11px]">
                    Presets suggest labels and categories. Every tool stays available, and you can customize them in Settings → General anytime.
                  </span>
                </div>
              </div>
            </div>

            {onStartTracking && <section aria-label="Start tracking today" className="rounded-2xl border border-blue-500/30 bg-blue-500/10 p-4">
              <h2 className="text-sm font-semibold text-primary">Start with what you have today</h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">Set one wallet’s current balance, then record your first expense. Income schedules, goals, and other tools can wait.</p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <button type="button" onClick={onStartTracking} className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-500">
                  Start with a wallet <ArrowRight size={14} aria-hidden="true" />
                </button>
                {onImportNotes && (
                  <button type="button" onClick={onImportNotes} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-strong bg-surface-elevated px-3.5 text-sm font-semibold text-primary transition hover:bg-fill">
                    <FileText size={14} aria-hidden="true" /> Import from Notes
                  </button>
                )}
              </div>
            </section>}

            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-primary">What best describes you?</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(Object.keys(WORK_PRESETS) as WorkPreset[]).map(key => <button key={key} type="button"
                  aria-pressed={workPreset === key} onClick={() => setWorkPreset(key)}
                  className={`min-h-16 rounded-xl border p-3 text-left ${workPreset === key ? "border-blue-500 bg-blue-500/10" : "border-subtle bg-surface-input"}`}>
                  <span className="block text-xs font-semibold text-primary">{WORK_PRESETS[key].label}</span>
                  <span className="mt-1 block text-xs text-muted">{WORK_PRESETS[key].description}</span>
                </button>)}
                <button type="button" aria-pressed={workPreset === "custom"} onClick={() => setWorkPreset("custom")}
                  className={`min-h-16 rounded-xl border p-3 text-left ${workPreset === "custom" ? "border-blue-500 bg-blue-500/10" : "border-subtle bg-surface-input"}`}>
                  <span className="block text-xs font-semibold text-primary">General / choose later</span>
                  <span className="mt-1 block text-xs text-muted">Keep the current labels and make it your own.</span>
                </button>
              </div>
            </fieldset>

            <button
              type="button"
              onClick={() => setStep(2)}
              className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold py-3.5 rounded-2xl text-xs flex items-center justify-center gap-2 transition shadow-lg shadow-blue-900/20"
            >
              Get Started <ArrowRight size={14} />
            </button>
          </div>
        )}

        {/* STEP 2: Salary & Payday */}
        {step === 2 && (
          <div className="space-y-5 animate-fade-in">
            <div>
              <h2 ref={headingRef} tabIndex={-1} className="text-base font-bold text-strong flex items-center gap-2 outline-none">
                <Banknote size={16} className="text-purple-400" /> How does money come in?
              </h2>
              <p className="text-xs text-muted mt-1">
                Your work preset does not decide your pay schedule. Choose what fits, or set it up later.
              </p>
            </div>

            <fieldset>
              <legend className="sr-only">Income pattern</legend>
              <div className="grid grid-cols-2 gap-2">
                {([
                  ["regular", "Regular income", "Salary, allowance, or a fixed retainer."],
                  ["irregular", "Irregular income", "Client payments or sales as they arrive."],
                  ["mixed", "Both", "Regular pay plus other payments."],
                  ["later", "Set up later", "Start tracking without a salary schedule."],
                ] as const).map(([id, label, description]) => <button key={id} type="button"
                  aria-pressed={incomePattern === id} onClick={() => { setIncomePattern(id); setShowPaydayError(false); }}
                  className={`min-h-16 rounded-xl border p-3 text-left ${incomePattern === id ? "border-blue-500 bg-blue-500/10" : "border-subtle bg-surface-input"}`}>
                  <span className="block text-xs font-semibold text-primary">{label}</span>
                  <span className="mt-1 block text-xs text-muted">{description}</span>
                </button>)}
              </div>
            </fieldset>
            {!hasRegularIncome && <p className="rounded-xl bg-surface-sunken p-3 text-xs leading-relaxed text-muted">
              Add client payments, sales, gifts, or allowance in Bills & Income → Inflows. You can start with just a name and add the amount or date later. Record receipt only when money arrives; a work preset never adds money to a wallet.
            </p>}
            {hasRegularIncome && <div className="space-y-4">
              <p className="text-xs text-muted">Plan only your regular pay here. Add variable payments separately in Bills & Income → Inflows. This does not mark any income received.</p>
              <div>
                <label htmlFor={`${formId}-salary`} className="text-[10px] text-faint uppercase font-semibold mb-1 block">
                  Gross Salary / Pay Period ({getCurrencySymbol()})
                </label>
                <input
                  id={`${formId}-salary`}
                  type="number"
                  min="0"
                  step="100"
                  aria-label="Gross Salary"
                  placeholder="0"
                  value={grossSalary === 0 ? "" : grossSalary}
                  onChange={e => setGrossSalary(e.target.value === "" ? 0 : Math.max(0, Number(e.target.value) || 0))}
                  className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong font-mono focus:border-purple-500"
                />
              </div>

              {/* Payday Schedule */}
              <div>
                <label className="text-[10px] text-faint uppercase font-semibold mb-1 block">
                  Payday Schedule
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={paydayPreset === "15_30"}
                    onClick={() => { setPaydayPreset("15_30"); setShowPaydayError(false); }}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border transition text-center ${
                      paydayPreset === "15_30"
                        ? "chip-purple"
                        : "bg-surface-input border-strong text-muted"
                    }`}
                  >
                    15th & 30th (Default)
                  </button>
                  <button
                    type="button"
                    aria-pressed={paydayPreset === "custom"}
                    onClick={() => { setPaydayPreset("custom"); setShowPaydayError(false); }}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border transition text-center ${
                      paydayPreset === "custom"
                        ? "chip-purple"
                        : "bg-surface-input border-strong text-muted"
                    }`}
                  >
                    Custom Days
                  </button>
                </div>

                {paydayPreset === "custom" && (
                  <div className="mt-2.5 space-y-1.5">
                    <label htmlFor={`${formId}-paydays`} className="block text-[11px] text-muted">Days of month (comma-separated):</label>
                    <input
                      id={`${formId}-paydays`}
                      type="text"
                      aria-label="Custom Payday Days"
                      aria-invalid={showPaydayError || undefined}
                      aria-describedby={showPaydayError ? `${formId}-payday-error` : undefined}
                      value={customPaydayInput}
                      onChange={e => {
                        setCustomPaydayInput(e.target.value);
                        setShowPaydayError(false);
                      }}
                      placeholder="e.g. 10, 25"
                      className="min-h-11 w-full min-w-0 bg-surface-input border border-strong rounded-xl px-3 py-1.5 text-xs text-strong font-mono focus:border-purple-500"
                    />
                    {showPaydayError && <p id={`${formId}-payday-error`} role="alert" className="text-xs text-negative">Enter whole days from 1 to 31, separated by commas, like 5, 20.</p>}
                  </div>
                )}
              </div>

              {/* Deductions */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] text-faint uppercase font-semibold block">
                    Deductions (Tax, SSS, etc.)
                  </label>
                  <button
                    type="button"
                    onClick={handleAddDeduction}
                    className="flex items-center gap-1 text-[11px] font-semibold text-violet-accent hover:text-primary transition"
                  >
                    <Plus size={12} /> Add Deduction
                  </button>
                </div>

                {deductions.length === 0 ? (
                  <div className="text-[11px] text-faint py-2.5 px-3 rounded-xl bg-surface-sunken border border-inverse/[0.05]">
                    No deductions added. Net usable salary equals gross.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-36 overflow-y-auto">
                    {deductions.map((d, index) => (
                      <div
                        key={d.id}
                        className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.75rem] items-center gap-2 bg-surface-sunken p-2 rounded-xl border border-inverse/[0.05] sm:flex"
                      >
                        <input
                          type="text"
                          aria-label={`Deduction ${index + 1} name`}
                          value={d.name}
                          onChange={e => handleUpdateDeduction(d.id, { name: e.target.value })}
                          className="col-span-2 min-h-11 min-w-0 flex-1 bg-surface-input border border-strong rounded-lg px-2.5 py-1.5 text-xs text-strong"
                        />
                        <select
                          aria-label={`Deduction ${index + 1} type`}
                          value={d.type}
                          onChange={e =>
                            handleUpdateDeduction(d.id, { type: e.target.value as DeductionType })
                          }
                          className="col-start-1 row-start-2 min-h-11 w-full min-w-0 bg-surface-input border border-strong rounded-lg px-1.5 py-1.5 text-xs text-strong sm:w-20"
                        >
                          <option value="fixed">Fixed {getCurrencySymbol()}</option>
                          <option value="percentage">%</option>
                        </select>
                        <input
                          type="number"
                          aria-label={`Deduction ${index + 1} value`}
                          min="0"
                          placeholder="0"
                          value={d.value === 0 ? "" : d.value}
                          onChange={e =>
                            handleUpdateDeduction(d.id, {
                              value: e.target.value === "" ? 0 : Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="col-start-2 row-start-2 min-h-11 w-full min-w-0 bg-surface-input border border-strong rounded-lg px-2 py-1.5 text-xs text-strong font-mono sm:w-20"
                        />
                        <button
                          type="button"
                          aria-label={`Remove deduction ${index + 1}`}
                          onClick={() => handleRemoveDeduction(d.id)}
                          className="col-start-3 row-start-1 row-span-2 grid size-11 shrink-0 place-items-center text-faint hover:text-rose-400 rounded-lg"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Net Summary Preview */}
                <div className="bg-surface-sunken border border-inverse/[0.05] rounded-xl p-3 flex justify-between items-center text-xs">
                  <span className="text-muted">Net Usable Salary:</span>
                  <span className="font-mono font-bold text-positive text-sm">
                    {formatMoney(netSalary)}
                  </span>
                </div>
              </div>
            </div>}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="w-1/3 bg-surface-high hover:bg-inverse/[0.06] border border-inverse/[0.06] text-secondary font-semibold py-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition"
              >
                <ArrowLeft size={14} /> Back
              </button>
              <button
                type="button"
                onClick={() => {
                  if (hasRegularIncome && paydayPreset === "custom" && !validCustomPaydays) {
                    setShowPaydayError(true);
                    return;
                  }
                  setStep(3);
                }}
                className="w-2/3 bg-blue-600 hover:bg-blue-500 text-white font-semibold py-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition shadow-lg shadow-blue-900/20"
              >
                Next: Wallets <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Baseline Wallets */}
        {step === 3 && (
          <div className="space-y-5 animate-fade-in">
            <div>
              <h2 ref={headingRef} tabIndex={-1} className="text-base font-bold text-strong flex items-center gap-2 outline-none">
                <Wallet size={16} className="text-amber-400" /> Accounts & Wallets
              </h2>
              <p className="text-xs text-muted mt-1">
                Name your accounts, enter each wallet’s current balance, and check which wallet(s) you use for Savings.
              </p>
            </div>

            <div className="flex items-start gap-2.5 rounded-2xl border border-blue-500/25 bg-blue-500/10 p-3 text-xs">
              <Info size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-blue-400" />
              <div className="space-y-0.5 leading-relaxed">
                <p className="font-semibold text-strong">Check your real balances first</p>
                <p className="text-[11px] text-muted">
                  Open your bank apps, e-wallets, and count cash on hand, then input each current balance below so your dashboard and Safe to Spend start accurately. Leave blank to start at {formatMoney(0)} and update anytime in Wallets.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="space-y-2">
                {wallets.map((w, index) => {
                  const isSavings = savingsWalletIds.includes(w.id);
                  const isLockedSavings = reservedSavingsIds.includes(w.id);
                  const existingBal = globalData.wallets?.[w.id];
                  const hasCorruptedExisting =
                    existingBal !== undefined && !parseWalletBalance(existingBal).isValid;
                  return (
                    <div
                      key={w.id}
                      className="space-y-2 p-2.5 rounded-xl bg-surface-sunken border border-inverse/[0.05]"
                    >
                      <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                        <span className={`w-2.5 h-2.5 rounded-full ${w.color || "text-blue-400"} bg-current shrink-0`} />
                        <input
                          type="text"
                          aria-label={`Wallet ${index + 1} name`}
                          value={w.label}
                          onChange={e => {
                            const val = e.target.value;
                            setWallets(prev =>
                              prev.map(item => (item.id === w.id ? { ...item, label: val } : item))
                            );
                          }}
                          className="min-h-11 min-w-0 flex-1 bg-surface-input border border-strong rounded-lg px-2.5 py-1.5 text-xs text-strong"
                        />
                        <label
                          className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
                            isSavings
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-500"
                              : "border-subtle bg-surface-input text-muted hover:text-primary"
                          } ${isLockedSavings ? "opacity-80 cursor-not-allowed" : ""}`}
                          title={isLockedSavings ? "Release this wallet's Savings in Wallets before turning this off." : "Enable Savings reserve in this wallet"}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Use ${w.label || `Wallet ${index + 1}`} for Savings`}
                            checked={isSavings}
                            disabled={isLockedSavings}
                            onChange={() => handleToggleSavingsWallet(w.id)}
                            className="h-3.5 w-3.5 accent-emerald-500"
                          />
                          <PiggyBank size={13} aria-hidden="true" />
                          <span>Savings</span>
                        </label>
                        {wallets.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Remove wallet ${index + 1}`}
                            onClick={() => handleRemoveWallet(w.id)}
                            className="grid size-11 shrink-0 place-items-center text-faint hover:text-rose-400 rounded-lg"
                            title="Delete wallet"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-2 pl-4">
                        <label
                          htmlFor={`${formId}-wallet-balance-${w.id}`}
                          className="text-[11px] font-medium text-muted shrink-0"
                        >
                          Current balance
                        </label>
                        <div className="relative flex-1 min-w-0">
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-xs text-faint"
                          >
                            {getCurrencySymbol()}
                          </span>
                          <input
                            id={`${formId}-wallet-balance-${w.id}`}
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="0.01"
                            disabled={hasCorruptedExisting}
                            aria-label={`Wallet ${index + 1} balance`}
                            placeholder="0.00"
                            value={walletBalances[w.id] ?? ""}
                            onChange={e => {
                              const val = e.target.value;
                              setWalletBalances(prev => ({ ...prev, [w.id]: val }));
                              if (walletBalanceError) setWalletBalanceError("");
                            }}
                            className="min-h-10 w-full min-w-0 rounded-lg border border-strong bg-surface-input pl-7 pr-2.5 py-1.5 text-base font-mono text-strong sm:text-xs disabled:opacity-50"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {totalStartingCash > 0 && (
                <div className="flex items-center justify-between rounded-xl border border-subtle bg-surface-sunken px-3 py-2 text-xs">
                  <span className="text-muted">Total starting cash</span>
                  <span className="font-mono font-bold text-positive">{formatMoney(totalStartingCash)}</span>
                </div>
              )}

              {walletBalanceError && (
                <p role="alert" className="text-xs text-negative">
                  {walletBalanceError}
                </p>
              )}

              {/* Quick-Add PH Wallets */}
              {(() => {
                const existingLower = new Set(wallets.map(w => w.label.trim().toLowerCase()));
                const availablePresets = PH_WALLET_QUICK_PRESETS.filter(
                  p => !existingLower.has(p.label.toLowerCase())
                );
                if (availablePresets.length === 0) return null;
                return (
                  <div className="space-y-1.5" aria-label="Quick add PH wallets">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-faint block">
                      Quick add PH wallets
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {availablePresets.map(preset => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => handleQuickAddPresetWallet(preset.label, preset.color)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-subtle bg-surface-sunken px-2.5 text-xs font-medium text-primary transition hover:border-default hover:bg-fill"
                        >
                          <span aria-hidden="true" className={`size-2 rounded-full bg-current ${preset.color}`} />
                          <span>+ {preset.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Add New Wallet */}
              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_8.5rem_auto]">
                  <input
                    type="text"
                    aria-label="New wallet name"
                    placeholder="New wallet name (e.g. Maya, GCash)..."
                    value={newWalletLabel}
                    onChange={e => setNewWalletLabel(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddWallet();
                      }
                    }}
                    className="min-h-11 min-w-0 w-full bg-surface-input border border-strong rounded-xl px-3 py-2 text-base text-strong focus:border-amber-500 sm:text-xs"
                  />
                  <div className="relative min-w-0">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs text-faint"
                    >
                      {getCurrencySymbol()}
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      aria-label="New wallet balance"
                      placeholder="Balance (0.00)"
                      value={newWalletBalance}
                      onChange={e => {
                        setNewWalletBalance(e.target.value);
                        if (walletBalanceError) setWalletBalanceError("");
                      }}
                      onKeyDown={e => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddWallet();
                        }
                      }}
                      className="min-h-11 min-w-0 w-full bg-surface-input border border-strong rounded-xl pl-7 pr-2.5 py-2 text-base font-mono text-strong focus:border-amber-500 sm:text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddWallet}
                    className="min-h-11 px-3 py-2 bg-inverse/[0.05] hover:bg-inverse/[0.1] border border-inverse/[0.08] text-secondary rounded-xl text-xs font-semibold flex items-center justify-center gap-1 transition"
                  >
                    <Plus size={14} /> Add
                  </button>
                </div>
                <label className="flex items-center gap-2 px-1 text-xs text-muted cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={newWalletSavings}
                    onChange={e => setNewWalletSavings(e.target.checked)}
                    className="h-3.5 w-3.5 accent-emerald-500"
                  />
                  <span>Use new wallet for Savings</span>
                </label>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="w-1/3 bg-surface-high hover:bg-inverse/[0.06] border border-inverse/[0.06] text-secondary font-semibold py-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition"
              >
                <ArrowLeft size={14} /> Back
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!validateWalletBalances()) return;
                  if (!touchedMilestoneWallet) {
                    const preferredSavings = savingsWalletIds.find(id => wallets.some(w => w.id === id));
                    if (preferredSavings) setMilestoneWallet(preferredSavings);
                  }
                  if (!wallets.some(w => w.id === newBillWallet) && wallets[0]) {
                    setNewBillWallet(wallets[0].id);
                  }
                  setStep(4);
                }}
                className="w-2/3 bg-blue-600 hover:bg-blue-500 text-white font-semibold py-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition shadow-lg shadow-blue-900/20"
              >
                Next: Commitments <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: Monthly Commitments (Optional) */}
        {step === 4 && (
          <div className="space-y-5 animate-fade-in">
            <div>
              <h2 ref={headingRef} tabIndex={-1} className="text-base font-bold text-strong flex items-center gap-2 outline-none">
                <Calendar size={16} className="text-blue-400" /> Monthly Commitments
              </h2>
              <p className="text-xs text-muted mt-1">
                Add regular bills, subscriptions, loans, or sinking funds — paste a list from Notes or add your own. Optional; you can skip for now.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowStepNotesImport(true)}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-blue-500/35 bg-blue-500/10 px-4 text-xs font-semibold text-blue-400 transition hover:bg-blue-500/20"
            >
              <FileText size={14} aria-hidden="true" /> Paste Commitments from Notes
            </button>

            <div className="rounded-2xl border border-subtle bg-surface-sunken p-3.5 space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Or add your own</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  aria-label="Commitment name"
                  placeholder="e.g. Rent, Internet, Japan Fund"
                  value={newBillName}
                  onChange={e => { setNewBillName(e.target.value); if (billError) setBillError(""); }}
                  className="min-h-10 min-w-0 rounded-xl border border-strong bg-surface-input px-3 py-1.5 text-base text-strong sm:text-xs"
                />
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  aria-label="Commitment amount"
                  placeholder={`Amount (${getCurrencySymbol()})`}
                  value={newBillAmount}
                  onChange={e => { setNewBillAmount(e.target.value); if (billError) setBillError(""); }}
                  className="min-h-10 min-w-0 rounded-xl border border-strong bg-surface-input px-3 py-1.5 font-mono text-base text-strong sm:text-xs"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  min="1"
                  max="31"
                  aria-label="Commitment due day"
                  placeholder="Due day"
                  value={newBillDueDay}
                  onChange={e => { setNewBillDueDay(e.target.value); if (billError) setBillError(""); }}
                  className="min-h-10 min-w-0 rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 font-mono text-base text-strong sm:text-xs"
                />
                <select
                  aria-label="Commitment type"
                  value={newBillType}
                  onChange={e => setNewBillType(e.target.value as BillType)}
                  className="min-h-10 min-w-0 rounded-xl border border-strong bg-surface-input px-2 py-1.5 text-base text-strong sm:text-xs"
                >
                  <option value="Bill">Bill</option>
                  <option value="Subscription">Subscription</option>
                  <option value="Loan / Installment">Loan / Installment</option>
                </select>
                <select
                  aria-label="Commitment wallet"
                  value={wallets.some(w => w.id === newBillWallet) ? newBillWallet : wallets[0]?.id || "main"}
                  onChange={e => setNewBillWallet(e.target.value)}
                  className="min-h-10 min-w-0 rounded-xl border border-strong bg-surface-input px-2 py-1.5 text-base text-strong sm:text-xs"
                >
                  {wallets.map(w => (
                    <option key={w.id} value={w.id}>{w.label}</option>
                  ))}
                </select>
              </div>
              {billError && <p role="alert" className="text-xs text-negative">{billError}</p>}
              <button
                type="button"
                onClick={handleAddDraftCommitment}
                className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-fill px-3 text-xs font-semibold text-primary transition hover:bg-fill-strong"
              >
                <Plus size={14} aria-hidden="true" /> Add Commitment
              </button>
            </div>

            {draftCommitments.length > 0 && (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {draftCommitments.map(bill => (
                  <div
                    key={bill.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-subtle bg-surface-sunken px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-strong">{bill.name}</span>
                      <span className="text-[11px] text-muted">
                        {bill.type} · Due {bill.dueDay} · {formatMoney(bill.amount)}
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove commitment ${bill.name}`}
                      onClick={() => handleRemoveDraftCommitment(bill.id)}
                      className="grid size-9 shrink-0 place-items-center rounded-lg text-faint hover:bg-rose-500/10 hover:text-rose-400"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="w-1/3 bg-surface-high hover:bg-inverse/[0.06] border border-inverse/[0.06] text-secondary font-semibold py-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition"
              >
                <ArrowLeft size={14} /> Back
              </button>
              <button
                type="button"
                onClick={() => setStep(5)}
                className="w-2/3 bg-blue-600 hover:bg-blue-500 text-white font-semibold py-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition shadow-lg shadow-blue-900/20"
              >
                Next: Milestone Goal <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 5: Milestone Goal */}
        {step === 5 && (
          <div className="space-y-5 animate-fade-in">
            <div>
              <h2 ref={headingRef} tabIndex={-1} className="text-base font-bold text-strong flex items-center gap-2 outline-none">
                <Target size={16} className="text-blue-400" /> Milestone Goal
              </h2>
              <p className="text-xs text-muted mt-1">
                Set a primary savings milestone to track directly on your dashboard.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-[10px] text-faint uppercase font-semibold mb-1 block">
                  Goal Name
                </label>
                <input
                  type="text"
                  aria-label="Goal Name"
                  placeholder="e.g. Emergency Fund, Japan Trip, Laptop"
                  value={goalName}
                  onChange={e => setGoalName(e.target.value)}
                  className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-[10px] text-faint uppercase font-semibold mb-1 block">
                  Target Amount ({getCurrencySymbol()})
                </label>
                <input
                  type="number"
                  min="0"
                  step="1000"
                  aria-label="Target Amount"
                  placeholder="0"
                  value={targetFund === 0 ? "" : targetFund}
                  onChange={e => setTargetFund(e.target.value === "" ? 0 : Math.max(0, Number(e.target.value) || 0))}
                  className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong font-mono focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-[10px] text-faint uppercase font-semibold mb-1 block">
                  Linked Wallet (Tracks Progress)
                </label>
                <select
                  aria-label="Linked Wallet"
                  value={milestoneWallet}
                  onChange={e => { setMilestoneWallet(e.target.value); setTouchedMilestoneWallet(true); }}
                  className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong focus:border-blue-500 cursor-pointer"
                >
                  {wallets.map(w => (
                    <option key={w.id} value={w.id}>
                      {w.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStep(4)}
                className="w-1/3 bg-surface-high hover:bg-inverse/[0.06] border border-inverse/[0.06] text-secondary font-semibold py-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition"
              >
                <ArrowLeft size={14} /> Back
              </button>
              <button
                type="button"
                onClick={() => setStep(6)}
                className="w-2/3 bg-blue-600 hover:bg-blue-500 text-white font-semibold py-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition shadow-lg shadow-blue-900/20"
              >
                Next: Appearance <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 6: Theme & Launch */}
        {step === 6 && (
          <div className="space-y-5 animate-fade-in">
            <div>
              <h2 ref={headingRef} tabIndex={-1} className="text-base font-bold text-strong flex items-center gap-2 outline-none">
                <CheckCircle2 size={16} className="text-emerald-400" /> Appearance & Launch
              </h2>
              <p className="text-xs text-muted mt-1">
                Choose your preferred theme and finalize your setup.
              </p>
            </div>

            <div className="space-y-4">
              {/* Theme Selector */}
              <div>
                <label className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                  Theme
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    aria-pressed={theme === "dark"}
                    onClick={() => setTheme("dark")}
                    className={`py-3 rounded-xl text-xs font-semibold flex flex-col items-center gap-1.5 border transition ${
                      theme === "dark"
                        ? "bg-blue-600 border-blue-500 text-white"
                        : "bg-surface-input border-strong text-muted hover:border-default"
                    }`}
                  >
                    <Moon size={16} /> Dark
                  </button>
                  <button
                    type="button"
                    aria-pressed={theme === "light"}
                    onClick={() => setTheme("light")}
                    className={`py-3 rounded-xl text-xs font-semibold flex flex-col items-center gap-1.5 border transition ${
                      theme === "light"
                        ? "bg-blue-600 border-blue-500 text-white"
                        : "bg-surface-input border-strong text-muted hover:border-default"
                    }`}
                  >
                    <Sun size={16} /> Light
                  </button>
                  <button
                    type="button"
                    aria-pressed={theme === "system"}
                    onClick={() => setTheme("system")}
                    className={`py-3 rounded-xl text-xs font-semibold flex flex-col items-center gap-1.5 border transition ${
                      theme === "system"
                        ? "bg-blue-600 border-blue-500 text-white"
                        : "bg-surface-input border-strong text-muted hover:border-default"
                    }`}
                  >
                    <Monitor size={16} /> System
                  </button>
                </div>
              </div>

              <p className="text-xs text-muted">Work preset: {workPreset === "custom" ? "General / choose later" : WORK_PRESETS[workPreset].label}. All features remain available.</p>
              {/* Review Summary Card */}
              <div className="bg-surface-sunken border border-inverse/[0.05] rounded-2xl p-4 space-y-2 text-xs">
                <div className="flex justify-between items-center text-muted">
                  <span>Regular pay per period:</span>
                  <span className="font-mono font-semibold text-strong">
                    {hasRegularIncome ? formatMoney(netSalary) : incomePattern === "irregular" ? "No fixed pay" : "Set up later"}
                  </span>
                </div>
                <div className="flex justify-between items-center text-muted">
                  <span>Payday Dates:</span>
                  <span className="font-semibold text-strong">
                    {hasRegularIncome ? (paydayPreset === "15_30" ? "15th & 30th" : customPaydayDays.join(", ")) : "Not required"}
                  </span>
                </div>
                <div className="flex justify-between items-center text-muted">
                  <span>Wallets:</span>
                  <span className="font-semibold text-strong">
                    {wallets.map(w => w.label).join(", ")}
                  </span>
                </div>
                <div className="flex justify-between items-center text-muted">
                  <span>Starting Cash:</span>
                  <span className="font-mono font-semibold text-strong">
                    {formatMoney(totalStartingCash)}
                  </span>
                </div>
                <div className="flex justify-between items-center text-muted">
                  <span>Savings Wallets:</span>
                  <span className="font-semibold text-strong">
                    {wallets.filter(w => savingsWalletIds.includes(w.id)).map(w => w.label).join(", ") || "None"}
                  </span>
                </div>
                <div className="flex justify-between items-center text-muted">
                  <span>Commitments:</span>
                  <span className="font-semibold text-strong">
                    {draftCommitments.length > 0
                      ? `${draftCommitments.length} added`
                      : "None yet"}
                  </span>
                </div>
                <div className="flex justify-between items-center text-muted">
                  <span>Milestone Goal:</span>
                  <span className="font-semibold text-strong">
                    {goalName} ({formatCompactMoney(targetFund)})
                  </span>
                </div>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStep(5)}
                className="w-1/3 bg-surface-high hover:bg-inverse/[0.06] border border-inverse/[0.06] text-secondary font-semibold py-3.5 rounded-xl text-xs flex items-center justify-center gap-1.5 transition"
              >
                <ArrowLeft size={14} /> Back
              </button>
              <button
                type="button"
                onClick={handleFinish}
                className="w-2/3 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-3.5 rounded-xl text-xs flex items-center justify-center gap-2 transition shadow-lg shadow-emerald-900/20"
              >
                <CheckCircle2 size={16} /> Finish Setup & Launch
              </button>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={onSkip}
          className="mt-4 min-h-11 w-full rounded-xl px-3 text-sm font-medium text-muted transition hover:bg-fill hover:text-primary"
        >
          Skip setup for now
        </button>
      </div>
      {showStepNotesImport && (
        <Suspense fallback={null}>
          <NotesImportModal
            isOpen={showStepNotesImport}
            onClose={() => setShowStepNotesImport(false)}
            globalData={{
              ...globalData,
              settings: { ...globalData.settings, customWallets: wallets },
            }}
            initialMode="bills"
            onExtractCommitments={bills => {
              setDraftCommitments(prev => [...prev, ...bills]);
            }}
          />
        </Suspense>
      )}
    </div>
  );
};
