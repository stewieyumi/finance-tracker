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
  Sun,
  Moon,
  Monitor,
  Sparkles,
  FileText,
  PiggyBank,
  Calendar,
  ChevronDown,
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
import { applyTheme, type ThemeMode } from "../hooks/useTheme";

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
  const baselineThemeRef = useRef<ThemeMode>(globalData.settings?.theme || "dark");
  const hasPreviewedThemeRef = useRef(false);
  const completedRef = useRef(false);
  const safeApplyTheme = (mode: ThemeMode) => {
    if (typeof applyTheme === "function") applyTheme(mode);
  };

  useEffect(() => {
    if (typeof window !== "undefined" && window.scrollY > 0) {
      window.scrollTo?.(0, 0);
    }
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  // Step 1: Theme & Role
  const [theme, setTheme] = useState<ThemeMode>(globalData.settings?.theme || "dark");
  const [workPreset, setWorkPreset] = useState<WorkPreset | "custom">("custom");

  const handleSelectTheme = (nextTheme: ThemeMode) => {
    hasPreviewedThemeRef.current = true;
    setTheme(nextTheme);
    safeApplyTheme(nextTheme);
  };

  useEffect(() => {
    const baseline = baselineThemeRef.current;
    return () => {
      if (!completedRef.current && hasPreviewedThemeRef.current) {
        if (typeof applyTheme === "function") applyTheme(baseline);
      }
    };
  }, []);

  // Step 2: Wallets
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
  const [showCustomWalletForm, setShowCustomWalletForm] = useState(false);
  const [newWalletLabel, setNewWalletLabel] = useState("");
  const [newWalletBalance, setNewWalletBalance] = useState("");
  const [newWalletSavings, setNewWalletSavings] = useState(false);

  // Step 3: Income, Optional Commitments & Goal
  const [incomePattern, setIncomePattern] = useState<"later" | "regular" | "irregular" | "mixed">(
    (globalData.settings?.grossPerPayoutSalary ?? globalData.settings?.perPayoutSalary ?? 0) > 0 ? "regular" : "later"
  );
  const hasRegularIncome = incomePattern === "regular" || incomePattern === "mixed";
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

  // Optional Commitments (expandable on Step 3)
  const [draftCommitments, setDraftCommitments] = useState<Bill[]>([]);
  const [newBillName, setNewBillName] = useState("");
  const [newBillAmount, setNewBillAmount] = useState("");
  const [newBillDueDay, setNewBillDueDay] = useState("15");
  const [newBillType, setNewBillType] = useState<BillType>("Bill");
  const [newBillWallet, setNewBillWallet] = useState<string>(initialWallets[0]?.id || "main");
  const [billError, setBillError] = useState("");
  const [showStepNotesImport, setShowStepNotesImport] = useState(false);

  // Optional Milestone Goal (expandable on Step 3)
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
    if (wallets.length <= 1) return;
    if (reservedSavingsIds.includes(id)) return;
    const existingBal = globalData.wallets?.[id];
    if (existingBal !== undefined) {
      const parsed = parseWalletBalance(existingBal);
      if (!parsed.isValid || parsed.balance !== 0) {
        return;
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
    if (hasRegularIncome && paydayPreset === "custom" && !validCustomPaydays) {
      setShowPaydayError(true);
      return;
    }

    const finalPaydays = paydayPreset === "15_30" ? [15, 30] : customPaydayDays;

    const nextWallets = { ...globalData.wallets };
    wallets.forEach(w => {
      const existing = globalData.wallets?.[w.id];
      const existingParsed = existing !== undefined ? parseWalletBalance(existing) : null;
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
    } : {};

    const alignedDraftCommitments = draftCommitments.map(bill => ({
      ...bill,
      wallet: alignRoute(bill.wallet),
    }));

    completedRef.current = true;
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

  const handleSkipWithThemeRestore = () => {
    if (hasPreviewedThemeRef.current) safeApplyTheme(baselineThemeRef.current);
    onSkip();
  };

  const handleStartTrackingWithThemeRestore = () => {
    if (hasPreviewedThemeRef.current) safeApplyTheme(baselineThemeRef.current);
    onStartTracking?.();
  };

  return (
    <div className="flex min-h-[100dvh] flex-col items-center overflow-x-hidden bg-shell px-4 pb-[calc(env(safe-area-inset-bottom)+2rem)] pt-[calc(env(safe-area-inset-top)+1.5rem)] sm:px-6 sm:py-8">
      <div className="my-auto w-full max-w-lg rounded-3xl border border-inverse/[0.1] bg-surface-modal p-5 shadow-2xl relative animate-fade-in sm:p-7">
        {/* Step Indicator Progress Bar */}
        <div className="mb-5 flex items-center justify-between border-b border-inverse/[0.06] pb-3.5">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-full border border-blue-500/30 bg-blue-500/10 text-xs font-bold text-blue-400">
              {step}
            </div>
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Step {step} of 3
            </span>
          </div>
          <div className="flex gap-1.5" aria-hidden="true">
            {[1, 2, 3].map(s => (
              <div
                key={s}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  s === step
                    ? "w-8 bg-blue-500"
                    : s < step
                    ? "w-3.5 bg-blue-500/45"
                    : "w-3.5 bg-fill"
                }`}
              />
            ))}
          </div>
        </div>

        {/* STEP 1: Welcome, Live Theme & Role */}
        {step === 1 && (
          <div className="space-y-5 animate-fade-in">
            <div className="space-y-1.5 pt-1 text-center">
              <div className="mx-auto mb-2.5 flex h-12 w-12 items-center justify-center rounded-2xl border border-blue-500/20 bg-blue-500/10 text-blue-400 shadow-[0_0_24px_rgba(59,130,246,0.14)]">
                <Sparkles size={24} />
              </div>
              <h1 ref={headingRef} tabIndex={-1} className="text-xl font-bold tracking-tight text-strong outline-none">
                {userName ? `Welcome, ${userName}!` : "Welcome to Finance Tracker"}
              </h1>
              <p className="mx-auto max-w-sm text-xs leading-relaxed text-muted">
                Quick 3-step setup — regular pay, freelance, or both. Every setting can be changed anytime.
              </p>
            </div>

            {/* Live Appearance Switcher */}
            <div className="space-y-1.5">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-faint">
                Appearance
              </span>
              <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-surface-sunken p-1 border border-inverse/[0.06]">
                {([
                  ["dark", "Dark", Moon],
                  ["light", "Light", Sun],
                  ["system", "System", Monitor],
                ] as const).map(([mode, label, Icon]) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={theme === mode}
                    onClick={() => handleSelectTheme(mode)}
                    className={`flex min-h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
                      theme === mode
                        ? "bg-blue-600 text-white shadow-sm"
                        : "text-muted hover:bg-fill hover:text-primary"
                    }`}
                  >
                    <Icon size={14} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Role Preset */}
            <fieldset>
              <legend className="mb-2 text-xs font-semibold text-primary">
                What best describes you? <span className="font-normal text-muted">(sets suggested labels)</span>
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(Object.keys(WORK_PRESETS) as WorkPreset[]).map(key => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={workPreset === key}
                    onClick={() => setWorkPreset(key)}
                    className={`min-h-[3.5rem] rounded-xl border px-3 py-2.5 text-left transition ${
                      workPreset === key
                        ? "border-blue-500 bg-blue-500/10"
                        : "border-subtle bg-surface-input hover:border-default"
                    }`}
                  >
                    <span className="block text-xs font-semibold text-primary">{WORK_PRESETS[key].label}</span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-muted">{WORK_PRESETS[key].description}</span>
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={workPreset === "custom"}
                  onClick={() => setWorkPreset("custom")}
                  className={`min-h-[3.5rem] rounded-xl border px-3 py-2.5 text-left transition ${
                    workPreset === "custom"
                      ? "border-blue-500 bg-blue-500/10"
                      : "border-subtle bg-surface-input hover:border-default"
                  }`}
                >
                  <span className="block text-xs font-semibold text-primary">General / choose later</span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-muted">Keep the default labels and customize later.</span>
                </button>
              </div>
            </fieldset>

            {/* Single Primary CTA */}
            <button
              type="button"
              onClick={() => setStep(2)}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-900/20 transition hover:bg-blue-500"
            >
              Get Started <ArrowRight size={15} aria-hidden="true" />
            </button>

            {/* Understated Quick Shortcuts */}
            {(onStartTracking || onImportNotes) && (
              <div className="space-y-2 border-t border-inverse/[0.06] pt-3.5">
                <p className="text-center text-[11px] text-faint">Or jump right in</p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  {onStartTracking && (
                    <button
                      type="button"
                      onClick={handleStartTrackingWithThemeRestore}
                      className="flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-subtle bg-surface-sunken px-3 text-xs font-semibold text-primary transition hover:bg-fill"
                    >
                      Start with a wallet <ArrowRight size={13} aria-hidden="true" />
                    </button>
                  )}
                  {onImportNotes && (
                    <button
                      type="button"
                      onClick={onImportNotes}
                      className="flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-subtle bg-surface-sunken px-3 text-xs font-semibold text-primary transition hover:bg-fill"
                    >
                      <FileText size={13} aria-hidden="true" /> Import from Notes
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 2: Accounts & Wallets */}
        {step === 2 && (
          <div className="space-y-4 animate-fade-in">
            <div>
              <h2 ref={headingRef} tabIndex={-1} className="flex items-center gap-2 text-base font-bold text-strong outline-none">
                <Wallet size={16} className="text-amber-400" /> Accounts & Wallets
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Check your real balances in your bank or e-wallet apps and enter them below — or leave blank to start at {formatMoney(0)}.
              </p>
            </div>

            {/* 1-Tap PH Wallet Quick Picks */}
            {(() => {
              const existingLower = new Set(wallets.map(w => w.label.trim().toLowerCase()));
              const availablePresets = PH_WALLET_QUICK_PRESETS.filter(
                p => !existingLower.has(p.label.toLowerCase())
              );
              if (availablePresets.length === 0) return null;
              return (
                <div className="space-y-1.5" aria-label="Quick add PH wallets">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-faint">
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

            {/* Compact Wallet Rows */}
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
                    className="rounded-xl border border-inverse/[0.06] bg-surface-sunken p-2.5 space-y-2 sm:space-y-0 sm:flex sm:items-center sm:gap-2"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full bg-current ${w.color || "text-blue-400"}`} />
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
                        className="min-h-10 min-w-0 flex-1 rounded-lg border border-strong bg-surface-input px-2.5 py-1.5 text-sm text-strong sm:text-xs"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 pl-4 sm:pl-0">
                      <div className="relative min-w-0 flex-1 sm:w-28 sm:flex-none">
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
                          className="min-h-10 w-full min-w-0 rounded-lg border border-strong bg-surface-input py-1.5 pl-6 pr-2 font-mono text-sm text-strong sm:text-xs disabled:opacity-50"
                        />
                      </div>
                      <label
                        className={`flex min-h-10 shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition ${
                          isSavings
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-500"
                            : "border-subtle bg-surface-input text-muted hover:text-primary"
                        } ${isLockedSavings ? "cursor-not-allowed opacity-80" : ""}`}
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
                        <PiggyBank size={12} aria-hidden="true" />
                        <span className="sr-only sm:not-sr-only">Savings</span>
                      </label>
                      {wallets.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Remove wallet ${index + 1}`}
                          onClick={() => handleRemoveWallet(w.id)}
                          className="grid size-10 shrink-0 place-items-center rounded-lg text-faint hover:text-rose-400"
                          title="Delete wallet"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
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

            {/* Collapsible Custom Wallet Form */}
            {!showCustomWalletForm ? (
              <button
                type="button"
                onClick={() => setShowCustomWalletForm(true)}
                className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-strong bg-surface-sunken/60 px-3 text-xs font-semibold text-muted transition hover:border-amber-500/40 hover:text-primary"
              >
                <Plus size={14} aria-hidden="true" /> Add custom wallet
              </button>
            ) : (
              <div className="space-y-2 rounded-xl border border-subtle bg-surface-sunken p-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
                  <input
                    type="text"
                    aria-label="New wallet name"
                    placeholder="Wallet name (e.g. Tonik, Vault)"
                    value={newWalletLabel}
                    onChange={e => setNewWalletLabel(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddWallet();
                      }
                    }}
                    className="min-h-10 w-full min-w-0 rounded-xl border border-strong bg-surface-input px-3 py-2 text-sm text-strong focus:border-amber-500 sm:text-xs"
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
                      placeholder="0.00"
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
                      className="min-h-10 w-full min-w-0 rounded-xl border border-strong bg-surface-input py-2 pl-7 pr-2.5 font-mono text-sm text-strong focus:border-amber-500 sm:text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddWallet}
                    className="flex min-h-10 items-center justify-center gap-1 rounded-xl border border-inverse/[0.08] bg-fill px-3 py-2 text-xs font-semibold text-primary transition hover:bg-fill-strong"
                  >
                    <Plus size={14} /> Add
                  </button>
                </div>
                <label className="flex cursor-pointer select-none items-center gap-2 px-0.5 text-xs text-muted">
                  <input
                    type="checkbox"
                    checked={newWalletSavings}
                    onChange={e => setNewWalletSavings(e.target.checked)}
                    className="h-3.5 w-3.5 accent-emerald-500"
                  />
                  <span>Use new wallet for Savings</span>
                </label>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="flex w-1/3 items-center justify-center gap-1.5 rounded-xl border border-inverse/[0.06] bg-surface-high py-3 text-xs font-semibold text-secondary transition hover:bg-inverse/[0.06]"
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
                  setStep(3);
                }}
                className="flex w-2/3 items-center justify-center gap-1.5 rounded-xl bg-blue-600 py-3 text-xs font-semibold text-white shadow-lg shadow-blue-900/20 transition hover:bg-blue-500"
              >
                Next: Income &amp; Launch <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Income, Optional Extras & Launch */}
        {step === 3 && (
          <div className="space-y-4 animate-fade-in">
            <div>
              <h2 ref={headingRef} tabIndex={-1} className="flex items-center gap-2 text-base font-bold text-strong outline-none">
                <Banknote size={16} className="text-purple-400" /> How does money come in?
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Choose what fits your pay schedule — or tap Finish now and add bills or goals anytime later.
              </p>
            </div>

            <fieldset>
              <legend className="sr-only">Income pattern</legend>
              <div className="grid grid-cols-2 gap-2">
                {([
                  ["regular", "Regular income", "Salary, allowance, or fixed retainer."],
                  ["irregular", "Irregular income", "Client payments or sales as they arrive."],
                  ["mixed", "Both", "Regular pay plus freelance or extra income."],
                  ["later", "Set up later", "Start tracking without a salary schedule."],
                ] as const).map(([id, label, description]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={incomePattern === id}
                    onClick={() => { setIncomePattern(id); setShowPaydayError(false); }}
                    className={`min-h-[3.75rem] rounded-xl border px-3 py-2.5 text-left transition ${
                      incomePattern === id
                        ? "border-blue-500 bg-blue-500/10"
                        : "border-subtle bg-surface-input hover:border-default"
                    }`}
                  >
                    <span className="block text-xs font-semibold text-primary">{label}</span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-muted">{description}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            {!hasRegularIncome && (
              <p className="rounded-xl bg-surface-sunken px-3 py-2.5 text-xs leading-relaxed text-muted">
                Track client payments, sales, or allowance in <strong className="text-primary">Bills &amp; Income → Inflows</strong> whenever money arrives.
              </p>
            )}

            {hasRegularIncome && (
              <div className="space-y-3.5 rounded-2xl border border-subtle bg-surface-sunken p-3.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor={`${formId}-salary`} className="mb-1 block text-[10px] font-semibold uppercase text-faint">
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
                      className="min-h-10 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 font-mono text-sm text-strong focus:border-purple-500 sm:text-xs"
                    />
                  </div>
                  <div>
                    <span className="mb-1 block text-[10px] font-semibold uppercase text-faint">
                      Payday Schedule
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        aria-pressed={paydayPreset === "15_30"}
                        onClick={() => { setPaydayPreset("15_30"); setShowPaydayError(false); }}
                        className={`min-h-10 rounded-xl border px-2 text-xs font-semibold transition ${
                          paydayPreset === "15_30"
                            ? "chip-purple"
                            : "border-strong bg-surface-input text-muted"
                        }`}
                      >
                        15th &amp; 30th
                      </button>
                      <button
                        type="button"
                        aria-pressed={paydayPreset === "custom"}
                        onClick={() => { setPaydayPreset("custom"); setShowPaydayError(false); }}
                        className={`min-h-10 rounded-xl border px-2 text-xs font-semibold transition ${
                          paydayPreset === "custom"
                            ? "chip-purple"
                            : "border-strong bg-surface-input text-muted"
                        }`}
                      >
                        Custom Days
                      </button>
                    </div>
                  </div>
                </div>

                {paydayPreset === "custom" && (
                  <div className="space-y-1">
                    <label htmlFor={`${formId}-paydays`} className="block text-[11px] text-muted">
                      Days of month (comma-separated):
                    </label>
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
                      placeholder="e.g. 5, 20"
                      className="min-h-10 w-full min-w-0 rounded-xl border border-strong bg-surface-input px-3 py-1.5 font-mono text-sm text-strong focus:border-purple-500 sm:text-xs"
                    />
                    {showPaydayError && (
                      <p id={`${formId}-payday-error`} role="alert" className="text-xs text-negative">
                        Enter whole days from 1 to 31, separated by commas, like 5, 20.
                      </p>
                    )}
                  </div>
                )}

                {/* Collapsible Deductions */}
                <details className="group rounded-xl border border-inverse/[0.06] bg-surface-modal/60 px-3 py-2" open={deductions.length > 0}>
                  <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-primary [&::-webkit-details-marker]:hidden">
                    <span className="flex items-center gap-1.5">
                      <span>Deductions (Tax, SSS, etc.)</span>
                      {deductions.length > 0 && (
                        <span className="rounded-full bg-fill px-1.5 py-0.5 text-[10px] text-muted">{deductions.length}</span>
                      )}
                    </span>
                    <span className="flex items-center gap-1.5 font-mono text-xs text-positive">
                      <span>Net: {formatMoney(netSalary)}</span>
                      <ChevronDown size={13} className="text-muted transition group-open:rotate-180" aria-hidden="true" />
                    </span>
                  </summary>
                  <div className="mt-2.5 space-y-2 border-t border-inverse/[0.06] pt-2.5">
                    {deductions.map((d, index) => (
                      <div
                        key={d.id}
                        className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.5rem] items-center gap-1.5 sm:flex"
                      >
                        <input
                          type="text"
                          aria-label={`Deduction ${index + 1} name`}
                          value={d.name}
                          onChange={e => handleUpdateDeduction(d.id, { name: e.target.value })}
                          className="col-span-2 min-h-10 min-w-0 flex-1 rounded-lg border border-strong bg-surface-input px-2.5 py-1.5 text-xs text-strong"
                        />
                        <select
                          aria-label={`Deduction ${index + 1} type`}
                          value={d.type}
                          onChange={e =>
                            handleUpdateDeduction(d.id, { type: e.target.value as DeductionType })
                          }
                          className="col-start-1 row-start-2 min-h-10 w-full min-w-0 rounded-lg border border-strong bg-surface-input px-1.5 py-1.5 text-xs text-strong sm:w-20"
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
                          className="col-start-2 row-start-2 min-h-10 w-full min-w-0 rounded-lg border border-strong bg-surface-input px-2 py-1.5 font-mono text-xs text-strong sm:w-20"
                        />
                        <button
                          type="button"
                          aria-label={`Remove deduction ${index + 1}`}
                          onClick={() => handleRemoveDeduction(d.id)}
                          className="col-start-3 row-start-1 row-span-2 grid size-10 shrink-0 place-items-center rounded-lg text-faint hover:text-rose-400"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={handleAddDeduction}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-fill px-2.5 text-xs font-semibold text-violet-accent transition hover:bg-fill-strong"
                    >
                      <Plus size={12} /> Add Deduction
                    </button>
                  </div>
                </details>
              </div>
            )}

            {/* Optional Expandable Cards: Commitments + Milestone Goal */}
            <div className="space-y-2">
              <details className="group rounded-2xl border border-subtle bg-surface-sunken px-3.5 py-2.5">
                <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-primary [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2">
                    <Calendar size={14} className="text-blue-400 shrink-0" aria-hidden="true" />
                    <span>Monthly Commitments</span>
                    <span className="text-[11px] font-normal text-muted">
                      {draftCommitments.length > 0 ? `(${draftCommitments.length} added)` : "(Optional)"}
                    </span>
                  </span>
                  <ChevronDown size={14} className="shrink-0 text-muted transition group-open:rotate-180" aria-hidden="true" />
                </summary>

                <div className="mt-3 space-y-3 border-t border-inverse/[0.06] pt-3">
                  <button
                    type="button"
                    onClick={() => setShowStepNotesImport(true)}
                    className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-blue-500/35 bg-blue-500/10 px-3 text-xs font-semibold text-blue-400 transition hover:bg-blue-500/20"
                  >
                    <FileText size={13} aria-hidden="true" /> Paste Commitments from Notes
                  </button>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label htmlFor={`${formId}-bill-name`} className="mb-1 block text-[10px] font-semibold uppercase text-faint">
                        Name
                      </label>
                      <input
                        id={`${formId}-bill-name`}
                        type="text"
                        aria-label="Commitment name"
                        placeholder="e.g. Rent, Internet, Meralco"
                        value={newBillName}
                        onChange={e => { setNewBillName(e.target.value); if (billError) setBillError(""); }}
                        className="min-h-10 w-full rounded-xl border border-strong bg-surface-input px-3 py-1.5 text-sm text-strong sm:text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor={`${formId}-bill-amount`} className="mb-1 block text-[10px] font-semibold uppercase text-faint">
                        Amount ({getCurrencySymbol()})
                      </label>
                      <input
                        id={`${formId}-bill-amount`}
                        type="number"
                        min="0.01"
                        step="0.01"
                        aria-label="Commitment amount"
                        placeholder="0.00"
                        value={newBillAmount}
                        onChange={e => { setNewBillAmount(e.target.value); if (billError) setBillError(""); }}
                        className="min-h-10 w-full rounded-xl border border-strong bg-surface-input px-3 py-1.5 font-mono text-sm text-strong sm:text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor={`${formId}-bill-day`} className="mb-1 block text-[10px] font-semibold uppercase text-faint">
                        Due Day (1–31)
                      </label>
                      <input
                        id={`${formId}-bill-day`}
                        type="number"
                        min="1"
                        max="31"
                        aria-label="Commitment due day"
                        value={newBillDueDay}
                        onChange={e => { setNewBillDueDay(e.target.value); if (billError) setBillError(""); }}
                        className="min-h-10 w-full rounded-xl border border-strong bg-surface-input px-3 py-1.5 font-mono text-sm text-strong sm:text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor={`${formId}-bill-type`} className="mb-1 block text-[10px] font-semibold uppercase text-faint">
                        Type
                      </label>
                      <select
                        id={`${formId}-bill-type`}
                        aria-label="Commitment type"
                        value={newBillType}
                        onChange={e => setNewBillType(e.target.value as BillType)}
                        className="min-h-10 w-full rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 text-sm text-strong sm:text-xs"
                      >
                        <option value="Bill">Bill</option>
                        <option value="Subscription">Subscription</option>
                        <option value="Loan / Installment">Loan / Installment</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor={`${formId}-bill-wallet`} className="mb-1 block text-[10px] font-semibold uppercase text-faint">
                        Pay From Wallet
                      </label>
                      <select
                        id={`${formId}-bill-wallet`}
                        aria-label="Commitment wallet"
                        value={wallets.some(w => w.id === newBillWallet) ? newBillWallet : wallets[0]?.id || "main"}
                        onChange={e => setNewBillWallet(e.target.value)}
                        className="min-h-10 w-full rounded-xl border border-strong bg-surface-input px-2.5 py-1.5 text-sm text-strong sm:text-xs"
                      >
                        {wallets.map(w => (
                          <option key={w.id} value={w.id}>{w.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {billError && <p role="alert" className="text-xs text-negative">{billError}</p>}

                  <button
                    type="button"
                    onClick={handleAddDraftCommitment}
                    className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-fill px-3 text-xs font-semibold text-primary transition hover:bg-fill-strong"
                  >
                    <Plus size={14} aria-hidden="true" /> Add Commitment
                  </button>

                  {draftCommitments.length > 0 && (
                    <div className="max-h-36 space-y-1.5 overflow-y-auto">
                      {draftCommitments.map(bill => (
                        <div
                          key={bill.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-subtle bg-surface-modal px-3 py-2 text-xs"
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
                </div>
              </details>

              <details className="group rounded-2xl border border-subtle bg-surface-sunken px-3.5 py-2.5">
                <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-primary [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2 min-w-0">
                    <Target size={14} className="text-emerald-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">Milestone Goal</span>
                    <span className="truncate text-[11px] font-normal text-muted">
                      ({goalName || "Goal"} · {formatCompactMoney(targetFund)})
                    </span>
                  </span>
                  <ChevronDown size={14} className="shrink-0 text-muted transition group-open:rotate-180" aria-hidden="true" />
                </summary>

                <div className="mt-3 space-y-3 border-t border-inverse/[0.06] pt-3">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label htmlFor={`${formId}-goal-name`} className="mb-1 block text-[10px] font-semibold uppercase text-faint">
                        Goal Name
                      </label>
                      <input
                        id={`${formId}-goal-name`}
                        type="text"
                        aria-label="Goal Name"
                        placeholder="e.g. Emergency Fund, Japan Trip"
                        value={goalName}
                        onChange={e => setGoalName(e.target.value)}
                        className="min-h-10 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 text-sm text-strong focus:border-blue-500 sm:text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor={`${formId}-goal-target`} className="mb-1 block text-[10px] font-semibold uppercase text-faint">
                        Target Amount ({getCurrencySymbol()})
                      </label>
                      <input
                        id={`${formId}-goal-target`}
                        type="number"
                        min="0"
                        step="1000"
                        aria-label="Target Amount"
                        placeholder="0"
                        value={targetFund === 0 ? "" : targetFund}
                        onChange={e => setTargetFund(e.target.value === "" ? 0 : Math.max(0, Number(e.target.value) || 0))}
                        className="min-h-10 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 font-mono text-sm text-strong focus:border-blue-500 sm:text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor={`${formId}-goal-wallet`} className="mb-1 block text-[10px] font-semibold uppercase text-faint">
                      Linked Wallet (Tracks Progress)
                    </label>
                    <select
                      id={`${formId}-goal-wallet`}
                      aria-label="Linked Wallet"
                      value={milestoneWallet}
                      onChange={e => { setMilestoneWallet(e.target.value); setTouchedMilestoneWallet(true); }}
                      className="min-h-10 w-full cursor-pointer rounded-xl border border-strong bg-surface-input px-3 py-2 text-sm text-strong focus:border-blue-500 sm:text-xs"
                    >
                      {wallets.map(w => (
                        <option key={w.id} value={w.id}>
                          {w.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </details>
            </div>

            {/* Compact Launch Review Summary */}
            <div className="rounded-2xl border border-inverse/[0.05] bg-surface-sunken px-3.5 py-2.5 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2 text-muted">
                <span>Wallets ({wallets.length})</span>
                <span className="truncate font-mono font-semibold text-strong">{formatMoney(totalStartingCash)}</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-muted">
                <span>Regular pay</span>
                <span className="font-semibold text-strong">
                  {hasRegularIncome
                    ? `${formatMoney(netSalary)} (${paydayPreset === "15_30" ? "15th & 30th" : customPaydayDays.join(", ")})`
                    : incomePattern === "irregular"
                      ? "No fixed pay"
                      : "Set up later"}
                </span>
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="flex w-1/3 items-center justify-center gap-1.5 rounded-xl border border-inverse/[0.06] bg-surface-high py-3.5 text-xs font-semibold text-secondary transition hover:bg-inverse/[0.06]"
              >
                <ArrowLeft size={14} /> Back
              </button>
              <button
                type="button"
                onClick={handleFinish}
                className="flex w-2/3 items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 text-xs font-semibold text-white shadow-lg shadow-emerald-900/20 transition hover:bg-emerald-500"
              >
                <CheckCircle2 size={16} /> Finish Setup &amp; Launch
              </button>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={handleSkipWithThemeRestore}
          className="mt-3.5 min-h-11 w-full rounded-xl px-3 text-xs font-medium text-muted transition hover:bg-fill hover:text-primary"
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
