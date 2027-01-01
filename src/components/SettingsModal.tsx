import { DeleteAccountSettings } from "./DeleteAccountSettings";
import { GuideButton, GuidePreferences } from "./ContextGuideControls";
import { WORK_PRESETS as PRESETS } from "../constants/workPresets";
import { QuickExpenseShortcutSetup } from "./QuickExpenseShortcutSetup";
import React, { useState, useEffect, useRef } from "react";
import { X, Settings, Briefcase, Save, Cloud, Database, ArrowRightLeft, Download, Upload, Banknote, Plus, Trash2, CalendarPlus, Search, Wallet, ChevronRight, ChevronDown, FileText, Share2, FileSpreadsheet, Bell } from "lucide-react";
import type { DueBillRemindersController } from "../hooks/useDueBillReminders";
import { Deduction, DeductionType, UnifiedFinanceData } from "../types/finance";
import { migrateLegacyBills } from "../utils/financeMigrations";
import { Modal } from "./ui/Modal";
import {
  createSettingsForm,
  applySettingsForm,
} from "../utils/settingsForm";
import {
  calculateDeductionAmount,
  calculateNetSalary,
  getDefaultTransferWallets,
} from "../utils/financeHelpers";
import { QUICK_EXPENSE_HASH } from "../constants/config";
import { generateId } from "../utils/idHelpers";
import { exportPaydaysToCalendar } from "../utils/calendarExport";
import { applyTheme, ThemeMode } from "../hooks/useTheme";
import { formatMoney, getCurrencySymbol, SUPPORTED_CURRENCIES } from "../utils/currency";

const SETTINGS_SECTIONS = {
  account: { label: "Account", icon: Settings, color: "bg-rose-700", description: "Export your data or permanently delete your Finance Tracker account.", keywords: "account delete deletion privacy leave remove export" },
  general: {
    label: "General", icon: Settings, color: "bg-neutral-500",
    description: "Personalize your appearance, currency, reminders, shortcuts, and dashboard labels.",
    keywords: "appearance theme dark light system currency locale usd php eur symbol terminology employee quick expense shortcuts back tap iphone daily entry reminders notifications bills pwa alerts",
  },
  baselines: {
    label: "Payday", icon: Banknote, color: "bg-emerald-700",
    description: "Set your salary, deductions, and pay dates.",
    keywords: "salary deductions pay dates schedule calendar income tax baselines",
  },
  wallets: {
    label: "Wallet Defaults", icon: Wallet, color: "bg-blue-700",
    description: "Choose Savings wallets and default payment accounts.",
    keywords: "bill payments expenses routing savings transit living allowance transfer from to destination",
  },
  sync: {
    label: "Cloud Sync", icon: Cloud, color: "bg-violet-700",
    description: "Manage sync, backups, imports, and recovery.",
    keywords: "backup import export restore recovery network diagnostics scanner migration notes apple keep paste csv bank e-wallet statement",
  },
  calendar: {
    label: "Calendar", icon: CalendarPlus, color: "bg-blue-700",
    description: "Add events to your calendar, with optional advanced sync.",
    keywords: "apple icloud calendar add export connect disconnect gigs tasks advanced",
  },
} as const;

type SettingsSection = keyof typeof SETTINGS_SECTIONS;
const sectionKeys = Object.keys(SETTINGS_SECTIONS) as SettingsSection[];

const settingsGroup = "overflow-hidden rounded-2xl bg-surface divide-y divide-subtle";
const settingsRow = "flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3";
const settingsAction = `${settingsRow} w-full text-left text-sm font-medium text-primary transition hover:bg-fill focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500`;

interface SettingsModalProps {
  isOpen: boolean;
  initialTab?: SettingsSection;
  initialQuickExpense?: boolean;
  onClose: () => void;
  globalData: UnifiedFinanceData;
  setGlobalData: React.Dispatch<React.SetStateAction<UnifiedFinanceData>>;
  totalLiquid: number;
  debugLog: string;
  onForcePush: () => void | Promise<void>;
  onForcePull: () => void | Promise<void>;
  onExport: () => void;
  onImportClick: () => void;
  onImportNotes?: () => void;
  onImportCsv?: () => void;
  onExportNotes?: () => void;
  lastBackupLabel?: string;
  onRestoreImportBackup?: () => void;
  onOpenCalendar?: () => void;
  onOpenCalendarExport?: () => void;
  onDeleteAccount?: () => Promise<void>;
  accountEmail?: string;
  isGuestMode?: boolean;
  dueBillReminders?: DueBillRemindersController;
}

const EXPENSE_CATEGORIES = [
  "Food & Dining",
  "Transport",
  "Utilities",
  "Laundry & Home",
  "Shopping",
  "Other"
] as const;

const formatOrdinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, initialTab = "general", initialQuickExpense = false, isGuestMode = false, onDeleteAccount, accountEmail, onClose, globalData, setGlobalData, totalLiquid, debugLog, onForcePush, onForcePull, onExport, onImportClick, onImportNotes, onImportCsv, onExportNotes, lastBackupLabel, onRestoreImportBackup, onOpenCalendar, onOpenCalendarExport, dueBillReminders }) => {
  const [activeTab, setActiveTab] = useState<SettingsSection>(initialQuickExpense ? "general" : initialTab);
  const [sectionSearch, setSectionSearch] = useState("");
  const [quickExpenseCopyStatus, setQuickExpenseCopyStatus] = useState("");
  const [reminderStatusNote, setReminderStatusNote] = useState("");
  const quickExpenseUrl = `${window.location.origin}/${QUICK_EXPENSE_HASH}`;

  const copyQuickExpenseLink = async () => {
    try {
      await navigator.clipboard.writeText(quickExpenseUrl);
      setQuickExpenseCopyStatus("Link copied.");
    } catch {
      setQuickExpenseCopyStatus("Select and copy the link below.");
    }
  };
  const searchWords = sectionSearch.trim().toLowerCase().split(/\s+/);
  const matchingSections = sectionKeys.filter(key => {
    const { label, keywords } = SETTINGS_SECTIONS[key];
    return searchWords.every(word => `${label} ${keywords}`.toLowerCase().includes(word));
  });
  const activeSection = SETTINGS_SECTIONS[activeTab];
  const SectionIcon = activeSection.icon;

  const [form, setForm] = useState(() =>
    createSettingsForm(globalData.settings, globalData.wallets, {
      inflowCategories: PRESETS.videographer.inflowCats,
      gigCategories: PRESETS.videographer.gigCats,
    })
  );

  const [prevSyncState, setPrevSyncState] = useState(() => ({
    isOpen,
    initialTab,
    initialQuickExpense,
    settings: globalData.settings,
  }));

  if (
    prevSyncState.isOpen !== isOpen ||
    prevSyncState.initialTab !== initialTab ||
    prevSyncState.initialQuickExpense !== initialQuickExpense ||
    prevSyncState.settings !== globalData.settings
  ) {
    const tabTriggerChanged =
      prevSyncState.isOpen !== isOpen ||
      prevSyncState.initialTab !== initialTab ||
      prevSyncState.initialQuickExpense !== initialQuickExpense;
    const formTriggerChanged =
      prevSyncState.isOpen !== isOpen || prevSyncState.settings !== globalData.settings;
    setPrevSyncState({ isOpen, initialTab, initialQuickExpense, settings: globalData.settings });
    if (isOpen && tabTriggerChanged) {
      setActiveTab(initialQuickExpense ? "general" : initialTab);
      setSectionSearch("");
      setQuickExpenseCopyStatus("");
      setReminderStatusNote("");
    }
    if (isOpen && formTriggerChanged && globalData.settings) {
      setForm(
        createSettingsForm(globalData.settings, globalData.wallets, {
          inflowCategories: PRESETS.videographer.inflowCats,
          gigCategories: PRESETS.videographer.gigCats,
        })
      );
    }
  }

  const baselineThemeRef = useRef<ThemeMode>(
    (globalData.settings?.theme as ThemeMode) || "dark"
  );
  const isSavedRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;

    baselineThemeRef.current =
      (globalData.settings?.theme as ThemeMode) || "dark";
    isSavedRef.current = false;

    return () => {
      if (!isSavedRef.current) {
        applyTheme(baselineThemeRef.current);
      }
    };
  }, [isOpen, globalData.settings?.theme]);

  useEffect(() => {
    if (!isOpen) return;
    return applyTheme(form.theme as ThemeMode);
  }, [isOpen, form.theme]);

  const handleCancel = () => {
    if (!isSavedRef.current) {
      applyTheme(baselineThemeRef.current);
    }
    if (globalData.settings) {
      setForm(
        createSettingsForm(globalData.settings, globalData.wallets, {
          inflowCategories: PRESETS.videographer.inflowCats,
          gigCategories: PRESETS.videographer.gigCats,
        })
      );
    }
    onClose();
  };

  const applyPreset = (key: keyof typeof PRESETS) => {
    const p = PRESETS[key];
    setForm(prev => ({ ...prev, inflowsLabel: p.inflows, gigsLabel: p.gigs, inflowCategories: p.inflowCats, gigCategories: p.gigCats }));
  };

  const handleAddDeduction = () => {
    setForm(prev => ({
      ...prev,
      salaryDeductions: [
        ...prev.salaryDeductions,
        {
          id: generateId("ded"),
          name: "",
          type: "fixed",
          value: 0,
        },
      ],
    }));
  };

  const handleUpdateDeduction = (id: string, patch: Partial<Deduction>) => {
    setForm(prev => ({
      ...prev,
      salaryDeductions: prev.salaryDeductions.map(d =>
        d.id === id ? { ...d, ...patch } : d
      ),
    }));
  };

  const handleRemoveDeduction = (id: string) => {
    setForm(prev => ({
      ...prev,
      salaryDeductions: prev.salaryDeductions.filter(d => d.id !== id),
    }));
  };

  const currentGross = Math.max(0, Number(form.grossPerPayoutSalary) || 0);
  const currentDeductions = form.salaryDeductions || [];
  const totalDeductions = Math.min(
    currentGross,
    currentDeductions.reduce(
      (sum, d) => sum + calculateDeductionAmount(currentGross, d),
      0
    )
  );
  const calculatedNet = calculateNetSalary(currentGross, currentDeductions);

  const [newPaydayDay, setNewPaydayDay] = useState(() => {
    const existing = globalData.settings?.paydayDays || [];
    return Array.from({ length: 31 }, (_, i) => i + 1).find(d => !existing.includes(d)) || 1;
  });

  const handleSave = () => {
    isSavedRef.current = true;
    setGlobalData(prev => ({
      ...prev,
      settings: applySettingsForm(prev.settings, form),
      updatedAt: Date.now()
    }));
    onClose();
  };

  const handleMigrateWallets = () => {
    if (confirm("Permanently lock all old bills to their automatically assigned wallets (using the old routing rules)?")) {
      setGlobalData(migrateLegacyBills);
      alert("Migration complete! All old bills are securely linked.");
    }
  };

  if (!isOpen) return null;

  const walletSelectOptions = (
    <>
      {globalData.settings?.customWallets?.map(cw => <option key={cw.id} value={cw.id}>{cw.label}</option>)}
    </>
  );

  const transferDefaults = getDefaultTransferWallets({ ...globalData.settings, ...form });

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleCancel}
      variant="floating"
      ariaLabel="App Settings"
    >
      <div data-guide-screen={`settings-${activeTab}`} className="flex max-h-[88dvh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-default bg-surface-low shadow-2xl">
        <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-3 pt-4 sm:px-6 sm:pt-5">
          <div className="flex items-center gap-2">
            <Settings size={18} className="text-secondary" />
            <h3 className="text-lg font-bold tracking-tight text-strong">App Settings</h3>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <GuideButton screen={`settings-${activeTab}`} name="Settings" />
            <button
              onClick={handleCancel}
              aria-label="Close settings modal"
              className="text-faint hover:text-strong p-1.5 rounded-lg transition"
              title="Close (Esc)"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-2 px-2 pb-2 min-[480px]:flex-row">
          <nav aria-label="Settings sections" className="max-h-[24dvh] shrink-0 overflow-y-auto rounded-2xl border border-default bg-surface-low px-2 py-2 min-[480px]:max-h-none min-[480px]:w-[34%] min-[480px]:max-w-56">
            <label className="flex min-h-9 items-center gap-2 rounded-xl bg-fill px-3 text-muted focus-within:ring-2 focus-within:ring-blue-500">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                aria-label="Search settings"
                placeholder="Search"
                value={sectionSearch}
                onChange={event => setSectionSearch(event.target.value)}
                className="min-w-0 w-full bg-transparent text-sm text-primary outline-none placeholder:text-muted"
              />
            </label>
            <div className="mt-2 grid grid-cols-2 gap-0.5 min-[480px]:grid-cols-1">
              {matchingSections.map(tab => {
                const { label, color, icon: Icon } = SETTINGS_SECTIONS[tab];
                const selected = activeTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setActiveTab(tab);
                      setSectionSearch("");
                    }}
                    className={`flex min-h-10 items-center gap-2 rounded-lg px-2 text-left text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 md:text-sm ${selected ? "bg-[var(--bg-selection)] text-white" : "text-primary hover:bg-fill-strong"}`}
                  >
                    <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-md text-white ${color}`}>
                      <Icon size={14} aria-hidden="true" />
                    </span>
                    <span className="flex-1">{label}</span>
                    <ChevronRight size={13} aria-hidden="true" className="hidden shrink-0 opacity-60 min-[480px]:block" />
                  </button>
                );
              })}
            </div>
            {matchingSections.length === 0 && (
              <p role="status" className="px-2 py-2 text-xs text-muted">No matching settings.</p>
            )}
          </nav>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div key={activeTab} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-2 sm:px-5">
              <header className="flex items-center gap-3 rounded-2xl bg-surface p-3">
                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white ${activeSection.color}`}>
                  <SectionIcon size={22} aria-hidden="true" />
                </span>
                <div>
                  <h4 className="text-base font-semibold tracking-tight text-strong">{activeSection.label}</h4>
                  <p className="text-xs leading-relaxed text-muted">{activeSection.description}</p>
                </div>
              </header>
          {activeTab === "account" && <DeleteAccountSettings email={accountEmail} onExport={onExport} onDelete={onDeleteAccount} />}
          {activeTab === "general" && (
            <div className="space-y-5">
              <div className={settingsGroup}>
                <div className={settingsRow}>
                  <span className="text-sm font-medium text-primary">Appearance</span>
                  <div className="flex max-w-full gap-1 rounded-xl bg-fill p-1">
                    {(["dark", "light", "system"] as const).map(opt => (
                      <button
                        key={opt}
                        type="button"
                        aria-pressed={form.theme === opt}
                        onClick={() => setForm(prev => ({ ...prev, theme: opt }))}
                        className={`min-h-9 rounded-lg px-3 text-xs font-semibold capitalize transition ${form.theme === opt ? "bg-blue-600 text-white" : "text-muted hover:text-primary"}`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
                <div className={settingsRow}>
                  <div className="min-w-0">
                    <label htmlFor="settings-currency-select" className="text-sm font-medium text-primary block">
                      Currency
                    </label>
                    <p className="text-[11px] text-muted">Display symbol &amp; formatting only — balances aren’t converted.</p>
                  </div>
                  <select
                    id="settings-currency-select"
                    value={form.currency}
                    onChange={event => setForm(prev => ({ ...prev, currency: event.target.value }))}
                    className="min-h-10 max-w-full rounded-lg border border-strong bg-surface-input px-2.5 py-1.5 text-xs font-medium text-primary focus-visible:outline focus-visible:outline-blue-500"
                  >
                    {SUPPORTED_CURRENCIES.map(c => (
                      <option key={c.code} value={c.code}>{c.label}</option>
                    ))}
                  </select>
                </div>
                {dueBillReminders && (
                  <div className={settingsRow}>
                    <div className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-sm font-medium text-primary">
                        <Bell size={14} aria-hidden="true" className="shrink-0 text-blue-400" />
                        Due-Bill Reminders
                      </span>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                        {dueBillReminders.permission === "unsupported"
                          ? "Install to Home Screen (iOS 16.4+) or use a browser with notification support."
                          : dueBillReminders.permission === "denied"
                            ? "Blocked in browser settings. Allow notifications for this site to turn on alerts."
                            : dueBillReminders.isActive
                              ? "Active on this device — alerts once a day for bills due within 3 days or overdue."
                              : "Get a browser or PWA alert when bills are due within 3 days or overdue."}
                      </p>
                      {reminderStatusNote && (
                        <p role="status" className="mt-1 text-[11px] font-medium text-blue-400">
                          {reminderStatusNote}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {dueBillReminders.isActive && (
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await dueBillReminders.sendTestReminder();
                            setReminderStatusNote(
                              ok ? "Test alert sent to this device." : "Could not send a test alert."
                            );
                          }}
                          className="min-h-9 rounded-lg border border-strong bg-fill px-2.5 text-xs font-semibold text-primary transition hover:bg-fill-strong"
                        >
                          Test
                        </button>
                      )}
                      <button
                        type="button"
                        aria-pressed={dueBillReminders.isActive}
                        disabled={dueBillReminders.permission === "unsupported"}
                        onClick={async () => {
                          const result = await dueBillReminders.toggleReminders();
                          if (result === "enabled") setReminderStatusNote("Due-bill reminders turned on for this device.");
                          else if (result === "disabled") setReminderStatusNote("Due-bill reminders turned off on this device.");
                          else if (result === "denied") setReminderStatusNote("Notifications are blocked in your browser settings.");
                          else setReminderStatusNote("This browser does not support notifications.");
                        }}
                        className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                          dueBillReminders.isActive
                            ? "bg-blue-600 text-white hover:bg-blue-500"
                            : "bg-fill text-primary hover:bg-fill-strong"
                        }`}
                      >
                        {dueBillReminders.isActive ? "On" : "Enable"}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <QuickExpenseShortcutSetup
                globalData={globalData}
                settingsRow
                initialOpen={initialQuickExpense}
                highlight={initialQuickExpense}
                onOpenWebForm={handleCancel}
                quickExpenseUrl={quickExpenseUrl}
                onCopyQuickExpenseLink={copyQuickExpenseLink}
                quickExpenseCopyStatus={quickExpenseCopyStatus}
              />

              <details className="group overflow-hidden rounded-2xl bg-surface">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-primary transition hover:bg-fill [&::-webkit-details-marker]:hidden">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Briefcase size={15} className="shrink-0 text-muted" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block">Dashboard terminology</span>
                      <span className="block truncate text-[11px] font-normal text-muted">Customize section labels &amp; work presets</span>
                    </span>
                  </span>
                  <ChevronDown size={15} aria-hidden="true" className="shrink-0 text-muted transition group-open:rotate-180" />
                </summary>
                <div className="divide-y divide-subtle border-t border-subtle">
                  <div className={settingsRow}>
                    <span className="text-sm font-medium text-primary">Preset</span>
                    <div className="grid min-w-0 flex-1 grid-cols-2 gap-1">
                      {(Object.keys(PRESETS) as Array<keyof typeof PRESETS>).map(key => (
                        <button key={key} type="button" onClick={() => applyPreset(key)}
                          className="min-h-10 rounded-lg bg-fill px-2 py-1 text-xs text-secondary hover:bg-fill-strong">
                          {PRESETS[key].label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {([
                    ["inflowsLabel", "Receivables Title"],
                    ["gigsLabel", "Gigs/Tasks Title"],
                  ] as const).map(([key, label]) => (
                    <label key={key} className={settingsRow}>
                      <span className="text-sm font-medium text-primary">{label}</span>
                      <input type="text" value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })}
                        className="min-w-0 flex-1 rounded-lg border border-strong bg-surface-input px-3 py-2 text-xs text-primary focus-visible:outline focus-visible:outline-blue-500" />
                    </label>
                  ))}
                </div>
              </details>

              <div data-guide-target="guide-preferences"><GuidePreferences /></div>
            </div>
          )}

          {activeTab === "baselines" && (
            <div className="space-y-5 animate-in fade-in duration-200">
              <div className="text-xs text-muted mb-2">Configure the default amounts injected into your wallets on your configured payday schedule. (Note: These scale down safely if your bills consume too much of your paycheck).</div>
              
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-purple-400 uppercase tracking-wider">
                  <Banknote size={14} /> Payday Salary & Deductions
                </div>

                <div className="bg-surface-sunken border border-subtle rounded-2xl p-4 space-y-4">
                  <div>
                    <label
                      htmlFor="gross-salary-input"
                      className="text-[10px] text-faint uppercase font-semibold mb-1 block"
                    >
                      Gross Salary / Pay Period ({getCurrencySymbol(form.currency)})
                    </label>
                    <input
                      id="gross-salary-input"
                      aria-label="Gross Salary / Pay Period"
                      type="number"
                      min="0"
                      step="1"
                      placeholder="0"
                      value={form.grossPerPayoutSalary === 0 ? "" : form.grossPerPayoutSalary}
                      onChange={e =>
                        setForm({
                          ...form,
                          grossPerPayoutSalary: e.target.value === "" ? 0 : Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2 text-xs text-strong font-mono outline-none focus:border-purple-500"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] text-faint uppercase font-semibold block">
                        Deductions
                      </label>
                      <button
                        type="button"
                        onClick={handleAddDeduction}
                        className="flex items-center gap-1 text-[11px] font-semibold text-purple-400 hover:text-purple-300 transition"
                      >
                        <Plus size={12} /> Add Deduction
                      </button>
                    </div>

                    {form.salaryDeductions.length === 0 ? (
                      <div className="text-[11px] text-faint py-2.5 px-3 rounded-xl bg-surface-lowest border border-subtle">
                        No deductions configured. Net equals gross.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {form.salaryDeductions.map(deduction => (
                          <div
                            key={deduction.id}
                            data-testid={`deduction-row-${deduction.id}`}
                            className="flex items-center gap-2 bg-surface-lowest p-2 rounded-xl border border-subtle"
                          >
                            <input
                              type="text"
                              placeholder="Name (e.g. Tax)"
                              value={deduction.name}
                              onChange={e =>
                                handleUpdateDeduction(deduction.id, { name: e.target.value })
                              }
                              aria-label="Deduction name"
                              className="flex-1 min-w-0 bg-surface-input border border-strong rounded-lg px-2.5 py-1.5 text-xs text-strong outline-none focus:border-purple-500"
                            />
                            <select
                              value={deduction.type}
                              onChange={e =>
                                handleUpdateDeduction(deduction.id, {
                                  type: e.target.value as DeductionType,
                                })
                              }
                              aria-label="Deduction type"
                              className="w-24 bg-surface-input border border-strong rounded-lg px-2 py-1.5 text-xs text-strong outline-none focus:border-purple-500 cursor-pointer"
                            >
                              <option value="fixed">Fixed ({getCurrencySymbol()})</option>
                              <option value="percentage">Percent (%)</option>
                            </select>
                            <div className="w-24">
                              <input
                                type="number"
                                min="0"
                                step={deduction.type === "percentage" ? "0.1" : "1"}
                                placeholder="0"
                                value={deduction.value === 0 ? "" : deduction.value}
                                onChange={e =>
                                  handleUpdateDeduction(deduction.id, {
                                    value: e.target.value === "" ? 0 : Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                aria-label="Deduction value"
                                className="w-full bg-surface-input border border-strong rounded-lg px-2 py-1.5 text-xs text-strong font-mono outline-none focus:border-purple-500"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveDeduction(deduction.id)}
                              aria-label={`Remove ${deduction.name || "deduction"}`}
                              className="text-faint hover:text-rose-400 p-1.5 rounded-lg transition"
                              title="Remove deduction"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-subtle">
                    <div className="bg-surface-lowest border border-subtle rounded-xl p-3 grid grid-cols-3 gap-2 text-center">
                      <div>
                        <div className="text-[10px] text-faint uppercase font-semibold">
                          Gross
                        </div>
                        <div
                          data-testid="salary-gross-display"
                          className="text-xs font-mono font-bold text-strong mt-0.5"
                        >
                          {formatMoney(currentGross)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-faint uppercase font-semibold">
                          Total Deductions
                        </div>
                        <div
                          data-testid="salary-deductions-display"
                          className="text-xs font-mono font-bold text-rose-400 mt-0.5"
                        >
                          -{formatMoney(totalDeductions)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-emerald-500 uppercase font-bold">
                          Net Usable Salary
                        </div>
                        <div
                          data-testid="salary-net-display"
                          className="text-xs font-mono font-bold text-emerald-400 mt-0.5"
                        >
                          {formatMoney(calculatedNet)}
                        </div>
                      </div>
                    </div>

                    <div className="text-[10px] text-faint mt-2">
                      💡 Payday distribution and wallet allocations consume this{" "}
                      <span className="text-emerald-400 font-semibold font-mono">
                        Net Usable Salary ({formatMoney(calculatedNet)})
                      </span>
                      .
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="bg-surface-sunken border border-subtle rounded-2xl p-4">
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <label className="text-[10px] text-faint uppercase font-semibold mb-1 block">Payday Schedule</label>
                      <div className="text-[10px] text-faint">These dates control payday funding and commitment allocation. Not the same as an individual bill's due date.</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => exportPaydaysToCalendar(form.paydayDays.length ? form.paydayDays : [15, 30])}
                      className="px-2.5 py-1 text-muted hover:text-emerald-400 bg-inverse/[0.04] hover:bg-inverse/[0.08] border border-subtle rounded-lg text-[10px] uppercase font-bold tracking-wider transition flex items-center gap-1 shrink-0 ml-2"
                      title="Export Paydays to Calendar (.ics)"
                      aria-label="Export Paydays to Calendar"
                    >
                      <CalendarPlus size={11} className="text-emerald-400" />
                      <span>Export (.ics)</span>
                    </button>
                  </div>

                  {form.paydayDays.length === 0 ? (
                    <div className="p-3 rounded-xl bg-surface-lowest border border-subtle mb-3 flex items-center justify-between">
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-strong flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                          System Default
                        </div>
                        <div className="text-[11px] text-muted">15th and 30th of each month</div>
                      </div>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-400 border border-blue-500/20">
                        Default
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {form.paydayDays.map(day => (
                        <span
                          key={day}
                          data-testid={`payday-chip-${day}`}
                          className="flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg chip-blue text-[11px] font-semibold"
                        >
                          {formatOrdinal(day)}
                          <button
                            type="button"
                            onClick={() => setForm({
                              ...form,
                              paydayDays: form.paydayDays.filter(d => d !== day),
                            })}
                            aria-label={`Remove payday ${day}`}
                            className="text-blue-400 hover:text-strong w-4 h-4 flex items-center justify-center rounded-full hover:bg-blue-500/10 transition"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex gap-2">
                    <select
                      id="new-payday-day"
                      aria-label="Select payday day"
                      value={newPaydayDay}
                      onChange={e => setNewPaydayDay(Number(e.target.value))}
                      className="flex-1 bg-surface-input border border-strong rounded-xl px-3 py-2 text-xs text-strong outline-none focus:border-purple-500 cursor-pointer"
                    >
                      {Array.from({ length: 31 }, (_, i) => i + 1).map(d => (
                        <option
                          key={d}
                          value={d}
                          disabled={form.paydayDays.includes(d)}
                        >
                          {formatOrdinal(d)}{form.paydayDays.includes(d) ? " (Added)" : ""}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (form.paydayDays.includes(newPaydayDay)) return;
                        const nextDays = [...form.paydayDays, newPaydayDay].sort((a, b) => a - b);
                        setForm({ ...form, paydayDays: nextDays });
                        const nextAvailable = Array.from({ length: 31 }, (_, i) => i + 1).find(
                          d => !nextDays.includes(d)
                        );
                        if (nextAvailable) {
                          setNewPaydayDay(nextAvailable);
                        }
                      }}
                      disabled={form.paydayDays.includes(newPaydayDay)}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-fill-strong disabled:cursor-not-allowed text-white text-xs font-semibold transition"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "wallets" && (
            <div className="space-y-4">
              <p className="text-xs text-muted">Choose the wallets used for new payments, expenses, and payday allocations.</p>
              <section aria-labelledby="savings-wallets-heading" className={settingsGroup}>
                <div className="px-4 py-3"><h3 id="savings-wallets-heading" className="text-sm font-semibold text-primary">Savings wallets</h3><p className="mt-1 text-xs text-muted">Check the wallets that can hold Savings. Then choose how much to set aside in Wallets. Checking a wallet does not move money.</p></div>
                {globalData.settings?.customWallets?.map(wallet => {
                  const reserved = globalData.settings?.walletSavings?.[wallet.id] ?? 0;
                  return <label key={wallet.id} className={settingsRow}><span className="privacy-blur min-w-0 break-words text-sm text-primary">{wallet.label}</span><input type="checkbox" aria-label={`Savings for ${wallet.label}`} checked={form.savingsWalletIds.includes(wallet.id)} disabled={reserved > 0} onChange={event => setForm(prev => ({ ...prev, savingsWalletIds: event.target.checked ? [...prev.savingsWalletIds, wallet.id] : prev.savingsWalletIds.filter(id => id !== wallet.id) }))} />{reserved > 0 && <span className="w-full text-xs text-muted">Release this wallet’s Savings in Wallets before turning this off.</span>}</label>;
                })}
                {!globalData.settings?.customWallets?.length && <p className="px-4 py-3 text-xs text-muted">Add a wallet first.</p>}
              </section>
              <div className="space-y-3">
                <div className="bg-surface-sunken border border-subtle rounded-2xl p-4">
                  <div>
                    <label className="text-[10px] text-faint uppercase font-semibold mb-1 block">Default Wallet for New Bills</label>
                    <div className="text-[10px] text-faint mb-2">Pre-selected when you add a bill. Existing bills are unaffected.</div>
                    <select data-guide-target="wallet-routing" value={form.defaultWallet} onChange={e => setForm({...form, defaultWallet: e.target.value})} className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2 text-xs text-strong outline-none focus:border-purple-500 cursor-pointer">
                      {walletSelectOptions}
                    </select>
                  </div>
                </div>

                <section aria-labelledby="transfer-defaults-heading" className={settingsGroup}>
                  <div className="px-4 py-3">
                    <h3 id="transfer-defaults-heading" className="text-sm font-semibold text-primary">Transfer Defaults</h3>
                    <p className="mt-1 text-xs text-muted">Preselect wallets for new transfers. You can change them each time.</p>
                  </div>
                  <label className={settingsRow}>
                    <span className="text-sm font-medium text-primary">From</span>
                    <select aria-label="Default transfer From" value={form.transferFromWallet}
                      onChange={event => {
                        const transferFromWallet = event.target.value;
                        const { destinationWallet } = getDefaultTransferWallets({ ...globalData.settings, ...form, transferFromWallet });
                        setForm({ ...form, transferFromWallet, transferToWallet: destinationWallet });
                      }}
                      className="min-h-11 w-full sm:w-auto sm:max-w-[60%] rounded-xl border border-strong bg-surface-input px-3 py-2 text-sm text-primary focus:border-blue-500">
                      <option value="">Use default wallet</option>
                      {walletSelectOptions}
                    </select>
                  </label>
                  <label className={settingsRow}>
                    <span className="text-sm font-medium text-primary">To</span>
                    <select aria-label="Default transfer To" value={transferDefaults.destinationWallet}
                      onChange={event => setForm({ ...form, transferToWallet: event.target.value })}
                      className="min-h-11 w-full sm:w-auto sm:max-w-[60%] rounded-xl border border-strong bg-surface-input px-3 py-2 text-sm text-primary focus:border-blue-500">
                      <option value="">Choose each time</option>
                      {globalData.settings?.customWallets?.filter(wallet => wallet.id !== transferDefaults.wallet)
                        .map(wallet => <option key={wallet.id} value={wallet.id}>{wallet.label}</option>)}
                    </select>
                  </label>
                </section>

                <details className="group overflow-hidden rounded-2xl border border-subtle bg-surface-sunken">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-primary transition hover:bg-fill [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0">
                      <span className="block">Expense Category Routing</span>
                      <span className="block text-[11px] font-normal text-muted">Auto-select wallet for each of your {EXPENSE_CATEGORIES.length} expense categories</span>
                    </span>
                    <ChevronDown size={15} aria-hidden="true" className="shrink-0 text-muted transition group-open:rotate-180" />
                  </summary>
                  <div className="border-t border-subtle p-3">
                    <div className={settingsGroup}>
                      {EXPENSE_CATEGORIES.map(category => (
                        <label key={category} className={settingsRow}>
                          <span className="text-sm font-medium text-primary">{category}</span>
                          <select
                            value={form.expenseWallets[category] || ""}
                            onChange={e => setForm({
                              ...form,
                              expenseWallets: {
                                ...form.expenseWallets,
                                [category]: e.target.value
                              }
                            })}
                            className="max-w-full min-w-0 bg-surface-input border border-strong rounded-xl px-3 py-2 text-xs text-strong outline-none focus:border-purple-500 cursor-pointer"
                          >
                            {walletSelectOptions}
                          </select>
                        </label>
                      ))}
                    </div>
                  </div>
                </details>

                <details className="group overflow-hidden rounded-2xl border border-subtle bg-surface-sunken">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-primary transition hover:bg-fill [&::-webkit-details-marker]:hidden">
                    <span className="flex min-w-0 items-center gap-2">
                      <ArrowRightLeft size={14} className="shrink-0 text-purple-400" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block">Payday Allocation Targets</span>
                        <span className="block text-[11px] font-normal text-muted">Living allowance, savings target, and transit routes</span>
                      </span>
                    </span>
                    <ChevronDown size={15} aria-hidden="true" className="shrink-0 text-muted transition group-open:rotate-180" />
                  </summary>
                  <div className="space-y-3 border-t border-subtle p-3.5">
                    <div className="bg-surface border border-subtle rounded-2xl p-3.5 grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10px] text-faint uppercase font-semibold mb-1 block">Living Allowance ({getCurrencySymbol()})</label>
                        <input type="number" placeholder="0" value={form.baseLivingAllowance === 0 ? "" : form.baseLivingAllowance} onChange={e => setForm({...form, baseLivingAllowance: e.target.value === "" ? 0 : Number(e.target.value)})} className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2 text-xs text-strong font-mono outline-none focus:border-purple-500" />
                      </div>
                      <div>
                        <label className="text-[10px] text-faint uppercase font-semibold mb-1 block">Routes To</label>
                        <select value={form.livingWallet} onChange={e => setForm({...form, livingWallet: e.target.value})} className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2 text-xs text-strong outline-none focus:border-purple-500 cursor-pointer">
                          {walletSelectOptions}
                        </select>
                      </div>
                    </div>

                    <div className="bg-surface border border-emerald-500/20 rounded-2xl p-3.5 grid grid-cols-2 gap-3 relative overflow-hidden">
                      <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-emerald-400" />
                      <div className="col-span-2 flex items-center justify-between mb-0.5">
                        <div>
                          <div className="text-[10px] text-emerald-500 uppercase font-bold tracking-wider">Savings</div>
                          <div className="text-[10px] text-faint mt-0.5">
                            Set your savings allocation and destination wallet.
                          </div>
                        </div>
                        <div className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_currentColor]" />
                      </div>
                      <div>
                        <label className="text-[10px] text-faint uppercase font-semibold mb-1 block">Savings Target ({getCurrencySymbol()})</label>
                        <input type="number" placeholder="0" value={form.baseSavingsTarget === 0 ? "" : form.baseSavingsTarget} onChange={e => setForm({...form, baseSavingsTarget: e.target.value === "" ? 0 : Number(e.target.value)})} className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2 text-xs text-strong font-mono outline-none focus:border-purple-500" />
                      </div>
                      <div>
                        <label className="text-[10px] text-faint uppercase font-semibold mb-1 block">Routes To</label>
                        <select value={form.savingsWallet} onChange={e => setForm({...form, savingsWallet: e.target.value})} className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2 text-xs text-strong outline-none focus:border-purple-500 cursor-pointer">
                          {walletSelectOptions}
                        </select>
                      </div>
                    </div>

                    <div className="bg-surface border border-subtle rounded-2xl p-3.5 grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10px] text-faint uppercase font-semibold mb-1 block">Transit / Misc ({getCurrencySymbol()})</label>
                        <input type="number" placeholder="0" value={form.defaultTransitAllocation === 0 ? "" : form.defaultTransitAllocation} onChange={e => setForm({...form, defaultTransitAllocation: e.target.value === "" ? 0 : Number(e.target.value)})} className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2 text-xs text-strong font-mono outline-none focus:border-purple-500" />
                      </div>
                      <div>
                        <label className="text-[10px] text-faint uppercase font-semibold mb-1 block">Routes To</label>
                        <select value={form.transitWallet} onChange={e => setForm({...form, transitWallet: e.target.value})} className="w-full bg-surface-input border border-strong rounded-xl px-3 py-2 text-xs text-strong outline-none focus:border-purple-500 cursor-pointer">
                          {walletSelectOptions}
                        </select>
                      </div>
                    </div>
                  </div>
                </details>
              </div>
            </div>
          )}

          {activeTab === "calendar" && <div className="space-y-4">
            <section className={settingsGroup}>
              <button data-guide-interactive="open" type="button" aria-label="Add to Calendar" disabled={!onOpenCalendarExport} onClick={() => { handleCancel(); onOpenCalendarExport?.(); }} className={settingsAction}>
                <span className="min-w-0 flex-1"><span className="block">Add to Calendar</span><span className="mt-1 block text-xs font-normal text-muted">Choose a gig or task, then share or download its calendar file. No Apple account setup needed.</span></span>
                <ChevronRight size={16} className="shrink-0 text-muted" />
              </button>
              <p className="px-4 py-3 text-xs leading-relaxed text-muted">Adds a one-time copy. Later edits, completion, and status changes won’t sync automatically in either direction.</p>
            </section>
            <details className="rounded-2xl bg-surface px-4 py-1">
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-primary">Advanced</summary>
              <p className="pb-3 text-xs leading-relaxed text-muted">Optional direct iCloud sync requires a separate connection and an Apple app-specific password.</p>
              <button type="button" aria-label="Manage Apple Calendar connection" disabled={!onOpenCalendar} onClick={() => { handleCancel(); onOpenCalendar?.(); }} className={`${settingsAction} mb-3 rounded-xl bg-fill`}>
                <span className="min-w-0 flex-1"><span className="block">iCloud sync</span><span className="mt-1 block text-xs font-normal text-muted">Connect, review changes, or disconnect your iCloud account.</span></span>
                <ChevronRight size={16} className="shrink-0 text-muted" />
              </button>
            </details>
          </div>}

          {activeTab === "sync" && (
            <div className="space-y-4 animate-in fade-in duration-200 text-xs font-mono text-secondary">
              <section aria-labelledby="settings-cloud-status" className="font-sans">
                <h4 id="settings-cloud-status" className="mb-2 px-1 text-xs font-semibold text-muted">Cloud Status</h4>
                <dl className={settingsGroup}>
                  <div className={settingsRow}>
                    <dt className="text-sm text-primary">Endpoint</dt>
                    <dd className="font-mono text-xs text-muted">{isGuestMode ? "Local device storage" : "/api/sync"}</dd>
                  </div>
                  <div className={settingsRow}>
                    <dt className="text-sm text-primary">Authentication</dt>
                    <dd className="text-xs text-muted">{isGuestMode ? "Local-only mode" : "Google sign-in"}</dd>
                  </div>
                  <div className={settingsRow}>
                    <dt className="text-sm text-primary">Local liquid cash</dt>
                    <dd className="privacy-blur text-xs tabular-nums text-muted">{formatMoney(totalLiquid)}</dd>
                  </div>
                </dl>
              </section>
              {isGuestMode ? (
                <p className="rounded-xl border border-subtle bg-surface px-3.5 py-2.5 font-sans text-xs leading-relaxed text-muted">
                  Cloud sync is off in local mode. Sign in with Google on the Account tab anytime to sync across devices; JSON and Notes backups below work locally too.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button data-guide-target="cloud-actions" onClick={onForcePush} className="bg-blue-600/20 hover:bg-blue-600/40 text-blue-400 border border-blue-500/30 font-semibold py-2.5 rounded-xl text-xs transition flex items-center justify-center gap-1.5 font-sans"><Cloud size={13} /> Push Data</button>
                  <button onClick={onForcePull} className="bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-400 border border-emerald-500/30 font-semibold py-2.5 rounded-xl text-xs transition flex items-center justify-center gap-1.5 font-sans"><Database size={13} /> Pull Data</button>
                </div>
              )}

              <section aria-labelledby="settings-backups">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1 font-sans">
                  <h4 id="settings-backups" className="text-xs font-semibold text-muted">Backups &amp; recovery</h4>
                  {lastBackupLabel && (
                    <span className="text-[11px] text-faint">{lastBackupLabel}</span>
                  )}
                </div>
                <div className={`${settingsGroup} font-sans`}>
                  {[
                    { label: "Export JSON Backup", action: onExport, icon: Download },
                    { label: "Import JSON Backup", action: onImportClick, icon: Upload },
                    { label: "Import Bank / E-Wallet CSV", action: onImportCsv, icon: FileSpreadsheet },
                    { label: "Import from Notes", action: onImportNotes, icon: FileText },
                    { label: "Export to Notes", action: onExportNotes, icon: Share2 },
                    { label: "Restore Pre-Import Backup", action: onRestoreImportBackup, icon: Database },
                  ].map(({ label, action, icon: Icon }) => action && (
                    <button key={label} type="button" onClick={action} className={settingsAction}>
                      <span className="flex items-center gap-2"><Icon size={15} aria-hidden="true" />{label}</span>
                      <ChevronRight size={15} aria-hidden="true" className="text-muted" />
                    </button>
                  ))}
                </div>
              </section>

              <details className="group rounded-2xl border border-subtle bg-surface-lowest font-sans">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-xs font-semibold text-muted transition hover:text-primary [&::-webkit-details-marker]:hidden">
                  <span>Diagnostics &amp; Maintenance</span>
                  <ChevronDown size={14} aria-hidden="true" className="shrink-0 transition group-open:rotate-180" />
                </summary>
                <div className="space-y-3 border-t border-subtle px-4 py-3">
                  <div>
                    <div className="text-[10px] text-blue-400 font-bold mb-1 uppercase tracking-wider">Cloud Sync &amp; Network Log</div>
                    <pre className="text-[10px] text-muted font-mono overflow-auto whitespace-pre-wrap break-words bg-surface-input p-2.5 rounded-lg border border-subtle">{debugLog || 'No sync activity yet.'}</pre>
                  </div>
                  <div>
                    <div className="text-[10px] text-purple-400 font-bold mb-1 uppercase tracking-wider">AI Scanner Log</div>
                    <pre className="text-[10px] text-faint font-mono overflow-auto max-h-32 whitespace-pre-wrap break-words bg-surface-input p-2.5 rounded-lg border border-subtle">
                      {(() => {
                        if (typeof window === 'undefined') return '';
                        try {
                          const log = window.localStorage.getItem('scanner_status');
                          return log ? JSON.stringify(JSON.parse(log), null, 2) : 'No recent scans.';
                        } catch {
                          return 'No recent scans.';
                        }
                      })()}
                    </pre>
                  </div>
                  <button type="button" onClick={handleMigrateWallets} className="settings-legacy-migration-button w-full font-semibold py-2.5 rounded-xl text-xs transition">
                    ⚡ Force Legacy Bill Migration
                  </button>
                </div>
              </details>
            </div>
          )}
        </div>

        {activeTab !== "sync" && activeTab !== "calendar" && activeTab !== "account" && (
          <div className="flex shrink-0 items-center gap-2 border-t border-subtle bg-surface-elevated p-4 sm:px-6">
            <button
              type="button"
              onClick={handleCancel}
              className="w-1/3 bg-inverse/[0.04] hover:bg-inverse/[0.08] text-secondary text-xs font-semibold py-3 rounded-xl transition"
            >
              Cancel
            </button>
            <button
              type="button"
              data-guide-target="settings-save" onClick={handleSave}
              className="flex-1 bg-[var(--bg-selection)] hover:bg-[var(--bg-selection-hover)] text-white text-xs font-semibold py-3 rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-blue-900/20"
            >
              <Save size={14} /> Save Settings
            </button>
          </div>
        )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
