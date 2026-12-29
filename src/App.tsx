import type { ReceivedIncomeDraft } from "./types/finance";
import { readIncomeReminders } from "./utils/incomeReminders";
import type { AppNotification } from "./types/finance";
import { useAppInstall } from "./hooks/useAppInstall";
import { deferredScreen } from "./components/ui/deferredScreen";
import type { ReceiptTransferDraft } from './components/ReceiptReview';
import { formatTransactionDateTime as formatDateTime } from "./utils/transactionDates";
import { PaymentHistoryMenu } from "./components/PaymentHistoryMenu";
import { ConnectionStatus } from "./components/ConnectionStatus";
import { recordPaymentAction, type PaymentHistory, type PaymentHistoryAction } from "./utils/paymentHistory";
import React, { useState, useMemo, useRef, useCallback, lazy, Suspense } from "react";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { AppUpdateBanner } from "./components/AppUpdateBanner";
import { GoogleLogin, googleLogout } from "@react-oauth/google";
import { Calendar, Cloud, Download, AlertTriangle, CheckCircle2, BarChart2, Sparkles, RefreshCw, Eye, EyeOff, Bell, WifiOff } from "lucide-react";
import { INITIAL_UNIFIED_DATA } from "./constants/initialData";
import { QUICK_EXPENSE_HASH } from "./constants/config";
import { getMonthKey, getAdjacentMonth, getDaysUntil, parseDateKey, parseMonthKey } from "./utils/dateHelpers";
import { useBudgetDate } from "./hooks/useBudgetDate";
import { UnifiedFinanceData, EditFormData, PaydayExecution, FinanceTransitionCommitter } from "./types/finance";
import { getEffectiveBillAmount } from "./utils/financeHelpers";
import { migrateBaseWallets, migrateLegacyBills } from "./utils/financeMigrations";

import { useCloudSync, notifyAuthTokenChanged } from "./hooks/useCloudSync";
import { clearAccountLocalData } from "./utils/accountData";
import { deleteAppAccount, endAppSession, getFinanceSubject, getLegacyToken, readAppSession, startAppSession, LEGACY_TOKEN_KEY, SESSION_STORAGE_KEY } from "./utils/financeAuth";
import {
  clearGuestData,
  GUEST_MODE_KEY,
  GUEST_OWNER_ID,
  hasSavedGuestData,
  hasSubstantiveGuestData,
  isGuestModeActive,
  loadGuestData,
  saveGuestData,
  setGuestModeActive,
} from "./utils/guestMode";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { usePullToRefresh } from "./hooks/usePullToRefresh";
import { useFinanceCalculations } from "./hooks/useFinanceCalculations";
import { useNotifications } from "./hooks/useNotifications";
import { useWalletActions } from "./hooks/useWalletActions";
import { useBillActions } from "./hooks/useBillActions";
import { useReceivableActions } from "./hooks/useReceivableActions";
import { useShootActions } from "./hooks/useShootActions";
import { useBillEditActions } from "./hooks/useBillEditActions";
import { useBillSaveActions } from "./hooks/useBillSaveActions";
import { useReceivableSaveActions, ReceivableTransitionCommitter } from "./hooks/useReceivableSaveActions";
import { useShootSaveActions } from "./hooks/useShootSaveActions";
import { usePaydayActions } from "./hooks/usePaydayActions";

import { DashboardTab } from "./components/DashboardTab";
import { NotificationModal } from "./components/NotificationModal";
import { BottomNav, TabType } from "./components/BottomNav";
import { AssistiveQuickActionButton } from "./components/AssistiveQuickActionButton";
import { QuickAddModal, QuickAddAction } from "./components/QuickAddModal";
import type { DirectQuickActionModal } from "./components/QuickActionModals";
import type { NotesImportMode, NotesImportSummary } from "./utils/notesImport";
import type { NotesExportSection } from "./utils/notesExport";
import type { GoalEditorTarget } from "./components/GoalSetupModal";
import { SyncConflictModal } from "./components/SyncConflictModal";
import { useAppUpdate } from "./hooks/useAppUpdate";
import { useTheme } from "./hooks/useTheme";
import { formatMoney, setActiveCurrency } from "./utils/currency";
import { LandingPage } from "./components/LandingPage";
import { FeatureSpotlightTour } from "./components/FeatureSpotlightTour";
import { hasUnseenReleaseUpdate, LATEST_RELEASE, markReleaseSeen } from "./constants/releaseUpdates";
import { isReturningUser, shouldShowOnboarding } from "./utils/onboardingHelpers";
import { isValidFinanceBackup, isValidFinanceData } from "./utils/validationHelpers";
import { evaluateBackupStatus, recordBackupCompleted, snoozeBackupReminder } from "./utils/backupReminder";

const OperationsTab = deferredScreen(() => import("./components/OperationsTab")
  .then(module => ({ default: module.OperationsTab })), "operations");
const WalletsTab = deferredScreen(() => import("./components/WalletsTab")
  .then(module => ({ default: module.WalletsTab })), "wallets");
const AccountTab = deferredScreen(() => import("./components/AccountTab")
  .then(module => ({ default: module.AccountTab })), "account");
const OnboardingWizard = deferredScreen(() => import("./components/OnboardingWizard")
  .then(module => ({ default: module.OnboardingWizard })), "setup", true);

const ExpensesTab = lazy(() => import("./components/ExpensesTab")
  .then(module => ({ default: module.ExpensesTab })));
const QuickActionModals = lazy(() => import("./components/QuickActionModals")
  .then(module => ({ default: module.QuickActionModals })));
const QuickBudgetModal = lazy(() => import("./components/PaydayModal")
  .then(module => ({ default: module.PaydayModal })));
const NotesImportModal = lazy(() => import("./components/NotesImportModal")
  .then(module => ({ default: module.NotesImportModal })));
const CsvImportModal = lazy(() => import("./components/CsvImportModal")
  .then(module => ({ default: module.CsvImportModal })));
const NotesExportModal = lazy(() => import("./components/NotesExportModal")
  .then(module => ({ default: module.NotesExportModal })));
const GoalsHubModal = lazy(() => import("./components/GoalsHubModal")
  .then(module => ({ default: module.GoalsHubModal })));

const AppleCalendarSync = lazy(() => import("./components/AppleCalendarSync"));

const PayBillsAheadModal = lazy(() => import("./components/PayBillsAheadModal")
  .then(module => ({ default: module.PayBillsAheadModal })));

const HistoricalLedgerModal = lazy(() => import("./components/HistoricalLedgerModal")
  .then(module => ({ default: module.HistoricalLedgerModal })));
const YearlyOverviewModal = lazy(() => import("./components/YearlyOverviewModal")
  .then(module => ({ default: module.YearlyOverviewModal })));
const FinancialAnalyticsModal = lazy(() => import("./components/FinancialAnalyticsModal")
  .then(module => ({ default: module.FinancialAnalyticsModal })));

const InstallAppGuide = lazy(() => import("./components/InstallAppGuide")
  .then(module => ({ default: module.InstallAppGuide })));

const ContextualGuides = lazy(() => import("./components/ContextualGuides").then(module => ({ default: module.ContextualGuides })));

const GuidedTour = lazy(() => import("./components/GuidedTour")
  .then(module => ({ default: module.GuidedTour })));

const SettingsModal = lazy(() => import("./components/SettingsModal")
  .then(module => ({ default: module.SettingsModal })));

const TransactionHistoryModal = lazy(() => import("./components/TransactionHistoryModal")
  .then(module => ({ default: module.TransactionHistoryModal })));

const GoalSetupModal = lazy(() => import("./components/GoalSetupModal")
  .then(module => ({ default: module.GoalSetupModal })));
const CategoryBudgetsModal = lazy(() => import("./components/CategoryBudgetsModal")
  .then(module => ({ default: module.CategoryBudgetsModal })));
const FeedbackSupportModal = lazy(() => import("./components/FeedbackSupportModal")
  .then(module => ({ default: module.FeedbackSupportModal })));
const DateJumpModal = lazy(() => import("./components/DateJumpModal")
  .then(module => ({ default: module.DateJumpModal })));

const deferredModalFallback = (
  <div role="status" className="fixed left-1/2 top-12 z-[100] -translate-x-1/2 rounded-xl border border-strong bg-surface-high px-4 py-2 text-sm text-primary shadow-lg">
    Loading…
  </div>
);

function isValidAppRevision(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

function isValidAppConflictState(data: any): boolean {
  if (!data || typeof data !== "object") return false;
  if (!isValidFinanceData(data.localSnapshot)) return false;
  if (!isValidFinanceData(data.cloudSnapshot)) return false;
  if (data.baseRevision !== null && !isValidAppRevision(data.baseRevision)) return false;
  if (!isValidAppRevision(data.cloudRevision)) return false;
  if (!Number.isInteger(data.detectedAt) || data.detectedAt < 0) return false;
  return true;
}

function safeLoadAll(sub: string | null = getFinanceSubject()): UnifiedFinanceData {
  if (!sub || typeof sub !== "string" || sub.trim() === "") {
    return INITIAL_UNIFIED_DATA;
  }

  const trimmedSub = sub.trim();

  try {
    const saved = localStorage.getItem(`ft_master_data_v1_${trimmedSub}`);

    if (saved) {
      const parsed = JSON.parse(saved);

      if (isValidFinanceData(parsed)) {
        const updatedAt =
          typeof parsed.updatedAt === "number" &&
          Number.isFinite(parsed.updatedAt) &&
          parsed.updatedAt >= 0
            ? parsed.updatedAt
            : 0;

        return {
          ...parsed,
          updatedAt
        } as UnifiedFinanceData;
      }

      console.warn(
        "Invalid local finance data found. Using fallback data instead."
      );
    }
  } catch (err) {
    console.warn(
      "Could not load local finance data. Using fallback data instead.",
      err
    );
  }

  try {
    const savedConflict = localStorage.getItem(`ft_sync_conflict_${trimmedSub}`);
    if (savedConflict) {
      const parsedConflict = JSON.parse(savedConflict);
      if (isValidAppConflictState(parsedConflict)) {
        const fallbackSnapshot = parsedConflict.localSnapshot;
        const updatedAt =
          typeof fallbackSnapshot.updatedAt === "number" &&
          Number.isFinite(fallbackSnapshot.updatedAt) &&
          fallbackSnapshot.updatedAt >= 0
            ? fallbackSnapshot.updatedAt
            : 0;

        return {
          ...fallbackSnapshot,
          updatedAt
        } as UnifiedFinanceData;
      }
    }
  } catch {}

  return INITIAL_UNIFIED_DATA;
}






export default function App() {
  const { updateAvailable } = useAppUpdate();
  const [compactMonthLabels, setCompactMonthLabels] = useState(() => Boolean(window.matchMedia?.("(max-width: 639px)")?.matches));
  React.useEffect(() => {
    const query = window.matchMedia?.("(max-width: 639px)");
    if (!query) return;
    const changed = () => setCompactMonthLabels(query.matches);
    query.addEventListener("change", changed);
    return () => query.removeEventListener("change", changed);
  }, []);
  const appInstall = useAppInstall();
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [incomeReminderToast, setIncomeReminderToast] = useState<{ owner: string; notification: AppNotification } | null>(null);
  const announcedIncomeReminders = useRef<{ owner: string | null; ids: Set<string> }>({ owner: null, ids: new Set() });
  const [distributionDraft, setDistributionDraft] = useState<{ owner: string; receipt: ReceivedIncomeDraft } | null>(null);
  const [contextGuideOpen, setContextGuideOpen] = useState(false);
  const [showShortcutsHelp, setShowShortcutsHelp] = useState<boolean>(false);
  const [isGuestMode, setIsGuestMode] = useState<boolean>(() => !getFinanceSubject() && isGuestModeActive());
  const isGuestModeRef = useRef<boolean>(isGuestMode);
  React.useLayoutEffect(() => {
    isGuestModeRef.current = isGuestMode;
  }, [isGuestMode]);
  const [pendingGuestMigration, setPendingGuestMigration] = useState<{
    targetSub: string;
    snapshot: UnifiedFinanceData;
  } | null>(null);
  const getActiveOwnerSub = useCallback(
    () => getFinanceSubject() ?? (isGuestModeRef.current ? GUEST_OWNER_ID : null),
    []
  );
  const [dataOwnerSub, setDataOwnerSub] = useState<string | null>(() =>
    getFinanceSubject() ?? (isGuestModeActive() ? GUEST_OWNER_ID : null)
  );
  const [globalData, setGlobalData] = useState<UnifiedFinanceData>(() => {
    const authSub = getFinanceSubject();
    if (authSub) return safeLoadAll(authSub);
    return isGuestModeActive() ? loadGuestData() : INITIAL_UNIFIED_DATA;
  });
  const latestDataRef = useRef<UnifiedFinanceData>(globalData);
  React.useLayoutEffect(() => {
    latestDataRef.current = globalData;
  }, [globalData]);
  const handleSetGlobalData = useCallback(
    (action: React.SetStateAction<UnifiedFinanceData>) => {
      setDataOwnerSub(getActiveOwnerSub());
      setGlobalData(action);
    },
    [getActiveOwnerSub]
  );
  setActiveCurrency(globalData?.settings?.currency, globalData?.settings?.locale);
  useTheme(globalData?.settings);
  const commitDataChangeRef = useRef<
    React.Dispatch<React.SetStateAction<UnifiedFinanceData>>
  >(handleSetGlobalData);

  const commitGuestSnapshot = useCallback((nextRaw: UnifiedFinanceData, updatedAt: number): UnifiedFinanceData => {
    const nextData: UnifiedFinanceData = { ...nextRaw, updatedAt };
    latestDataRef.current = nextData;
    saveGuestData(nextData);
    setDataOwnerSub(GUEST_OWNER_ID);
    setGlobalData(nextData);
    return nextData;
  }, []);

  const syncedSetGlobalData = useCallback(
    (action: React.SetStateAction<UnifiedFinanceData>) => {
      if (!getFinanceSubject() && isGuestModeRef.current) {
        const current = latestDataRef.current;
        const nextRaw = typeof action === "function"
          ? (action as (prev: UnifiedFinanceData) => UnifiedFinanceData)(current)
          : action;
        if (!nextRaw || nextRaw === current) return;
        const monotonic = Math.max(Date.now(), typeof current.updatedAt === "number" ? current.updatedAt : 0);
        commitGuestSnapshot(nextRaw, monotonic);
        return;
      }
      commitDataChangeRef.current(action);
    },
    [commitGuestSnapshot]
  );

  const commitDataTransitionRef = useRef<
    <T extends { ok: boolean; data: UnifiedFinanceData }>(
      transition: (prev: UnifiedFinanceData) => T
    ) => T
  >(null as any);

  const syncedCommitTransition: FinanceTransitionCommitter = useCallback(
    <T extends { ok: boolean; data: UnifiedFinanceData }>(
      transition: (prev: UnifiedFinanceData) => T
    ): T => {
      if (!getFinanceSubject() && isGuestModeRef.current) {
        const current = latestDataRef.current;
        const result = transition(current);
        if (result.ok && result.data && result.data !== current) {
          const monotonic = Math.max(
            Date.now(),
            typeof result.data.updatedAt === "number" && Number.isFinite(result.data.updatedAt) ? result.data.updatedAt : 0,
            typeof current.updatedAt === "number" && Number.isFinite(current.updatedAt) ? current.updatedAt : 0
          );
          const nextData = commitGuestSnapshot(result.data, monotonic);
          return { ...result, data: nextData };
        }
        return result;
      }
      if (commitDataTransitionRef.current) {
        return commitDataTransitionRef.current(transition);
      }
      return {
        ok: false,
        error: "Authoritative sync transition committer is not ready.",
        data: globalData,
      } as unknown as T;
    },
    [commitGuestSnapshot, globalData]
  );
  const syncedCommitReceivableTransition: ReceivableTransitionCommitter = syncedCommitTransition;
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getMonthKey(new Date()));
const {
  commitWallet,
  incrementWallet,
  setWalletSavings
} = useWalletActions({
  setGlobalData: syncedSetGlobalData,
  commitTransition: syncedCommitTransition
});
  const [showDatePickerModal, setShowDatePickerModal] = useState(false);
  const [showYearlyModal, setShowYearlyModal] = useState(false);
  const [showAnalyticsModal, setShowAnalyticsModal] = useState<false | "overview" | "debt">(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showGoalsHubModal, setShowGoalsHubModal] = useState(false);
  const [showNotesImportModal, setShowNotesImportModal] = useState(false);
  const [showCsvImportModal, setShowCsvImportModal] = useState(false);
  const [notesImportFromOnboarding, setNotesImportFromOnboarding] = useState(false);
  const [notesImportMode, setNotesImportMode] = useState<NotesImportMode>("bills");
  const [showNotesExportModal, setShowNotesExportModal] = useState(false);
  const [notesExportSection, setNotesExportSection] = useState<NotesExportSection>("all");
  const [backupRevision, setBackupRevision] = useState(0);
  const [showReleaseSpotlight, setShowReleaseSpotlight] = useState(false);
  const [unseenRelease, setUnseenRelease] = useState(() => hasUnseenReleaseUpdate(dataOwnerSub));
  const [tourOwnerSub, setTourOwnerSub] = useState<string | null>(null);
  const [highlightQuickExpense, setHighlightQuickExpense] = useState(false);
  const [showAppleCalendar, setShowAppleCalendar] = useState(false);
  const [showGoalSetupModal, setShowGoalSetupModal] = useState(false);
  const [showCategoryBudgetsModal, setShowCategoryBudgetsModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [editingGoal, setEditingGoal] = useState<GoalEditorTarget>(null);
  const [activeTab, setActiveTab] = useState<TabType>(() =>
    window.location.hash === QUICK_EXPENSE_HASH ? "expenses" : "home"
  );
  React.useEffect(() => {
    const openQuickExpense = () => {
      if (window.location.hash !== QUICK_EXPENSE_HASH) return;
      setSelectedMonth(getMonthKey(new Date()));
      setActiveTab("expenses");
    };
    window.addEventListener("hashchange", openQuickExpense);
    return () => window.removeEventListener("hashchange", openQuickExpense);
  }, []);
  const [opsTab, setOpsTab] = useState<"bills" | "inflows" | "gigs">("bills");
  const [settingsInitialTab, setSettingsInitialTab] = useState<"general" | "baselines" | "sync" | "wallets">("general");
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startupToastTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  React.useEffect(() => () => {
    startupToastTimersRef.current.forEach(clearTimeout);
    startupToastTimersRef.current = [];
    if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current);
  }, []);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [paymentHistory, setPaymentHistory] = useState<PaymentHistory>({ owner: null, undo: [], redo: [] });
  const [toastAction, setToastAction] = useState<PaymentHistoryAction | null>(null);
  const [highlightOverdue, setHighlightOverdue] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<EditFormData>({});
  const [payAhead, setPayAhead] = useState<{ owner: string; month: string } | null>(null);
  const [showLedgerModal, setShowLedgerModal] = useState(false);
  const [ledgerInitialType, setLedgerInitialType] = useState<'transfer' | 'income' | undefined>();
  const [ledgerReceipt, setLedgerReceipt] = useState<ReceiptTransferDraft | undefined>();
  const [ledgerReceiptOwner, setLedgerReceiptOwner] = useState<string | null>(null);
  const openLedger = (initialType?: 'transfer' | 'income', receipt?: ReceiptTransferDraft) => {
    setLedgerReceipt(receipt);
    setLedgerReceiptOwner(receipt ? getActiveOwnerSub() : null);
    setLedgerInitialType(initialType);
    setShowLedgerModal(true);
  };
  const [showTransactionHistoryModal, setShowTransactionHistoryModal] = useState(false);
  const [historyInitialWallet, setHistoryInitialWallet] = useState<string | null>(null);
  const openTransactionHistory = (walletId?: string | null) => {
    setHistoryInitialWallet(walletId ?? null);
    setShowTransactionHistoryModal(true);
  };
  const [isPrivacyMode, setIsPrivacyMode] = useState<boolean>(false);
  const [showNotificationModal, setShowNotificationModal] = useState(false);
  const [showGlobalQuickAdd, setShowGlobalQuickAdd] = useState(false);
  const [quickActionModal, setQuickActionModal] = useState<DirectQuickActionModal | null>(null);
  const [showQuickBudgetModal, setShowQuickBudgetModal] = useState(false);
  const notifications = useNotifications(globalData);

  const handleDismissNotification = useCallback(
    (id: string) => {
      const target = notifications.find(n => n.id === id);
      const idsToDismiss =
        target?.groupedIds && target.groupedIds.length > 0
          ? [id, ...target.groupedIds]
          : [id];

      syncedSetGlobalData(prev => {
        const nextDismissed = { ...prev.settings?.dismissedNotifications };
        const now = Date.now();
        idsToDismiss.forEach(dId => {
          nextDismissed[dId] = now;
        });
        return {
          ...prev,
          settings: {
            ...prev.settings,
            dismissedNotifications: nextDismissed,
          },
          updatedAt: now,
        };
      });
    },
    [notifications, syncedSetGlobalData]
  );

  const handleClearAllNotifications = useCallback(() => {
    syncedSetGlobalData(prev => {
      const newDismissed = { ...prev.settings?.dismissedNotifications };
      const now = Date.now();
      notifications.forEach(n => {
        newDismissed[n.id] = now;
        if (n.groupedIds) {
          n.groupedIds.forEach(gId => {
            newDismissed[gId] = now;
          });
        }
      });
      return {
        ...prev,
        settings: {
          ...prev.settings,
          dismissedNotifications: newDismissed,
        },
        updatedAt: now,
      };
    });
  }, [notifications, syncedSetGlobalData]);

  const handleNotificationNavigate = useCallback(
    (route: "operations/bills" | "operations/inflows" | "expenses" | "settings/quick-expense") => {
      setShowNotificationModal(false);
      if (route === "operations/bills") {
        setActiveTab("operations");
        setOpsTab("bills");
      } else if (route === "operations/inflows") {
        setActiveTab("operations");
        setOpsTab("inflows");
      } else if (route === "expenses") {
        setActiveTab("expenses");
      } else if (route === "settings/quick-expense") {
        setSettingsInitialTab("general");
        setHighlightQuickExpense(true);
        setShowSettingsModal(true);
      }
    },
    []
  );

  const [googleUser, setGoogleUser] = useState<any>(() => {
    const session = readAppSession();
    if (session) return session.profile;
    try {
      const saved = localStorage.getItem("ft_google_user");
      return saved && getLegacyToken() ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const authRequestPending = useRef(false);
  const [signInError, setSignInError] = useState("");

  const handleEnterGuestMode = () => {
    setGuestModeActive(true);
    isGuestModeRef.current = true;
    setIsGuestMode(true);
    setSignInError("");
    const guestData = loadGuestData();
    latestDataRef.current = guestData;
    setDataOwnerSub(GUEST_OWNER_ID);
    setGlobalData(guestData);
  };

  const handleExitGuestMode = () => {
    setGuestModeActive(false);
    isGuestModeRef.current = false;
    setIsGuestMode(false);
    setShowSettingsModal(false);
    setDataOwnerSub(null);
    latestDataRef.current = INITIAL_UNIFIED_DATA;
    setGlobalData(INITIAL_UNIFIED_DATA);
  };

  const handleClearGuestData = () => {
    if (!confirm("Clear all local guest data on this device? Export a JSON backup first if you want a copy.")) return;
    clearGuestData();
    isGuestModeRef.current = false;
    setIsGuestMode(false);
    setShowSettingsModal(false);
    setDataOwnerSub(null);
    latestDataRef.current = INITIAL_UNIFIED_DATA;
    setGlobalData(INITIAL_UNIFIED_DATA);
    showToast("Local guest data cleared.");
  };

  const handleGoogleSuccess = async (response: { credential?: string }, reconnecting = false) => {
    if (authRequestPending.current) return;
    const currentSub = getFinanceSubject();
    const upgradingFromGuest = !currentSub && isGuestModeRef.current;
    const guestSnapshot = upgradingFromGuest ? loadGuestData() : null;
    if (!response.credential) {
      const message = "Google did not return a sign-in credential. Please try again.";
      if (currentSub || upgradingFromGuest) showToast(message);
      else setSignInError(message);
      return;
    }
    if (reconnecting && !currentSub) return;
    authRequestPending.current = true;
    setSignInError("");
    try {
      const previousEpoch = readAppSession()?.accountEpoch ?? "";
      const session = await startAppSession(response.credential, currentSub ?? undefined);
      const { profile } = session;
      if (upgradingFromGuest) {
        setGuestModeActive(false);
        isGuestModeRef.current = false;
        setIsGuestMode(false);
        if (hasSubstantiveGuestData(guestSnapshot)) {
          setPendingGuestMigration({ targetSub: profile.sub, snapshot: guestSnapshot! });
        }
      }
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
      localStorage.removeItem(LEGACY_TOKEN_KEY);
      localStorage.removeItem("ft_google_user");
      localStorage.setItem("ft_last_profile", JSON.stringify(profile));
      if (dataOwnerSub !== profile.sub || previousEpoch !== (session.accountEpoch ?? "")) {
        setDataOwnerSub(profile.sub);
        setGlobalData(safeLoadAll(profile.sub));
      }
      setGoogleUser(profile);
      notifyAuthTokenChanged?.();
      if (!currentSub) showToast(`Welcome, ${profile.name || "User"}!`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Sign-in failed. Please try again.";
      if (getFinanceSubject() || isGuestModeRef.current) showToast(message);
      else setSignInError(message);
    } finally {
      authRequestPending.current = false;
    }
  };

  const handleDeleteAccount = async () => {
    if (authRequestPending.current) throw new Error("Another account action is running. Please wait.");
    const session = readAppSession();
    if (!session) throw new Error("Reconnect your Finance Tracker account before deleting it.");
    authRequestPending.current = true;
    try {
      await deleteAppAccount(session);
      let localCleanupFailed = false;
      try { clearAccountLocalData(session.profile.sub); } catch { localCleanupFailed = true; }
      if (readAppSession()?.binding !== session.binding) return; // Preserve another account opened while the request was running.
      googleLogout();
      for (const key of [LEGACY_TOKEN_KEY, "ft_google_user", "ft_last_profile", SESSION_STORAGE_KEY]) {
        try { localStorage.removeItem(key); } catch { localCleanupFailed = true; }
      }
      setShowSettingsModal(false); setGoogleUser(null); setDataOwnerSub(null); setGlobalData(INITIAL_UNIFIED_DATA);
      notifyAuthTokenChanged?.();
      setSignInError(localCleanupFailed ? "Cloud account deleted. This browser could not clear all cached copies; clear this site’s browser data to remove them." : "");
      showToast(localCleanupFailed ? "Cloud account deleted. Browser cleanup needs attention." : "Finance Tracker account deleted.");
    } finally { authRequestPending.current = false; }
  };

  const handleGoogleLogout = async () => {
    if (authRequestPending.current) return;
    authRequestPending.current = true;
    try {
      const session = readAppSession();
      if (session) {
        await endAppSession(session);
        if (readAppSession()?.binding !== session.binding) return;
      }
      googleLogout();
      localStorage.removeItem(LEGACY_TOKEN_KEY);
      localStorage.removeItem("ft_google_user");
      localStorage.removeItem(SESSION_STORAGE_KEY);
      setGoogleUser(null);
      setDataOwnerSub(null);
      setGlobalData(INITIAL_UNIFIED_DATA);
      notifyAuthTokenChanged?.();
      showToast("Signed out");
    } catch {
      showToast("Could not sign out. Check your connection and try again.");
    } finally {
      authRequestPending.current = false;
    }
  };

  React.useEffect(() => {
    const handleStorageAuthChange = (e: StorageEvent) => {
      if (e.key === GUEST_MODE_KEY && !getFinanceSubject()) {
        const nextGuest = isGuestModeActive();
        if (!nextGuest && isGuestModeRef.current) {
          isGuestModeRef.current = false;
          setIsGuestMode(false);
          setShowSettingsModal(false);
          setDataOwnerSub(null);
          latestDataRef.current = INITIAL_UNIFIED_DATA;
          setGlobalData(INITIAL_UNIFIED_DATA);
        }
        return;
      }
      if (e.key === LEGACY_TOKEN_KEY || e.key === SESSION_STORAGE_KEY || e.key === "ft_google_user" || e.key === null) {
        const nextSub = getFinanceSubject();
        if (!nextSub) {
          setGoogleUser(null);
          if (!isGuestModeRef.current) {
            setDataOwnerSub(null);
            setGlobalData(INITIAL_UNIFIED_DATA);
          }
        } else {
          if (isGuestModeRef.current) {
            setGuestModeActive(false);
            isGuestModeRef.current = false;
            setIsGuestMode(false);
          }
          if (dataOwnerSub !== nextSub) {
            setDataOwnerSub(nextSub);
            setGlobalData(safeLoadAll(nextSub));
          }
          const session = readAppSession();
          const savedUser = localStorage.getItem("ft_google_user");
          if (session) {
            setGoogleUser(session.profile);
          } else if (savedUser) {
            try {
              setGoogleUser(JSON.parse(savedUser));
            } catch {
              setGoogleUser({ sub: nextSub });
            }
          }
        }
      }
    };
    window.addEventListener("storage", handleStorageAuthChange);
    return () => window.removeEventListener("storage", handleStorageAuthChange);
  }, [dataOwnerSub]);




  const importInputRef = useRef<HTMLInputElement>(null);
  const paydaySplitInProgressRef = useRef(false);

  const handleJumpToOverdue = () => {
    setActiveTab("operations");
    setOpsTab("bills");
    setTimeout(() => {
      document.getElementById("operations-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
    setHighlightOverdue(true);
    setTimeout(() => setHighlightOverdue(false), 2500);
  };

  const showToast = useCallback((msg: string, action?: PaymentHistoryAction) => {
    if (action && dataOwnerSub && dataOwnerSub === getActiveOwnerSub()) {
      setPaymentHistory(previous => recordPaymentAction(previous, dataOwnerSub, action));
    }
    if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current);
    setToastMessage(msg);
    setToastAction(action || null);
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setToastMessage(null);
      setToastAction(null);
    }, action ? 4500 : 2500);
  }, [dataOwnerSub, getActiveOwnerSub]);

const removeReversedPayments = (ids: string[]) => {
  setPaymentHistory(history => history.owner === dataOwnerSub ? {
    ...history,
    undo: history.undo.filter(action => !ids.includes(action.paymentId)),
    redo: history.redo.filter(action => !ids.includes(action.paymentId)),
  } : history);
};

const {
  addBill: handleAddBill,
  toggleBillStatus,
  confirmPriorBillPayments,
  updateLoanMonthlySchedule,
  deleteBill
} = useBillActions({
  globalData,
  setGlobalData: syncedSetGlobalData,
  commitBillTransition: syncedCommitTransition,
  selectedMonth,
  showToast,
  onPaymentsReversed: removeReversedPayments,
});

const {
  addReceivable: handleAddReceivable,
  toggleReceivableStatus,
  addPayment,
  markFinalPayDone,
  linkReceivableToShoot,
  deleteReceivable
} = useReceivableActions({
  globalData,
  setGlobalData: syncedSetGlobalData,
  commitReceivableTransition: syncedCommitTransition,
  selectedMonth,
  showToast,
  onPaymentsReversed: removeReversedPayments,
});

const {
  addShoot: handleAddShoot,
  toggleShootCompletion,
  changeShootStatus,
  deleteShoot
} = useShootActions({
  setGlobalData: syncedSetGlobalData,
  showToast
});

const { resetMonthOverride } = useBillEditActions({
  setGlobalData: syncedSetGlobalData,
  selectedMonth,
  showToast
});

const { saveBillEdit } = useBillSaveActions({
  setGlobalData: syncedSetGlobalData,
  selectedMonth,
  editingId,
  editForm,
  setEditingId,
  showToast
});

const { saveReceivableEdit } = useReceivableSaveActions({
  selectedMonth,
  commitReceivableTransition: syncedCommitReceivableTransition,
  editingId,
  editForm,
  setEditingId,
  showToast
});

const { saveShootEdit } = useShootSaveActions({
  setGlobalData: syncedSetGlobalData,
  editingId,
  editForm,
  setEditingId,
  showToast
});

  const {
    canReloadSafely,
    isSyncing,
    isOnline,
    syncNeedsSignIn,
    debugLog,
    forceManualSync,
    pullLatestData,
    commitDataChange,
    commitDataTransition,
    hasInitialSyncCompleted,
    hasActiveConflict,
    conflictState,
    resolveConflict,
    activeSub: syncActiveSub
  } = useCloudSync(globalData, handleSetGlobalData, showToast);

  React.useLayoutEffect(() => {
    commitDataChangeRef.current = commitDataChange;
    commitDataTransitionRef.current = commitDataTransition;
  }, [commitDataChange, commitDataTransition]);

  const [prevDataOwnerSub, setPrevDataOwnerSub] = useState<string | null>(dataOwnerSub);
  if (prevDataOwnerSub !== dataOwnerSub) {
    setPrevDataOwnerSub(dataOwnerSub);
    setTourOwnerSub(null);
    setHighlightQuickExpense(false);
    setIncomeReminderToast(null);
    setDistributionDraft(null);
    setShowNotesImportModal(false);
    setShowCsvImportModal(false);
    setNotesImportFromOnboarding(false);
    setShowNotesExportModal(false);
    setShowGoalsHubModal(false);
    setShowCategoryBudgetsModal(false);
    setShowFeedbackModal(false);
    setShowTransactionHistoryModal(false);
    setHistoryInitialWallet(null);
    setShowReleaseSpotlight(false);
    setUnseenRelease(hasUnseenReleaseUpdate(dataOwnerSub));
  }

  const activeTokenSub = getFinanceSubject();
  const isGuestActive = !activeTokenSub && isGuestMode;
  const activeOwnerSub = activeTokenSub ?? (isGuestActive ? GUEST_OWNER_ID : null);
  const isAuth = Boolean(activeOwnerSub);
  const isDataOwnedByActiveSub = isGuestActive
    ? dataOwnerSub === GUEST_OWNER_ID
    : Boolean(
        activeTokenSub &&
        dataOwnerSub === activeTokenSub &&
        (syncActiveSub === undefined || syncActiveSub === activeTokenSub)
      );
  const effectiveInitialSyncCompleted = isGuestActive ? true : hasInitialSyncCompleted;
  const effectiveSyncNeedsSignIn = isGuestActive ? false : syncNeedsSignIn;
  const effectiveCanReloadSafely = isGuestActive ? () => true : canReloadSafely;
  const hasValidatedActiveConflict = Boolean(
    activeTokenSub &&
    isDataOwnedByActiveSub &&
    conflictState &&
    (hasActiveConflict === undefined || hasActiveConflict === true) &&
    isValidAppConflictState(conflictState)
  );
  const isAccountHydrated =
    isAuth &&
    isDataOwnedByActiveSub &&
    effectiveInitialSyncCompleted &&
    !hasValidatedActiveConflict;

  const pendingGuestReturning = Boolean(
    pendingGuestMigration &&
    !isGuestActive &&
    isAccountHydrated &&
    pendingGuestMigration.targetSub === activeTokenSub &&
    isReturningUser(globalData)
  );
  if (
    pendingGuestMigration &&
    !isGuestActive &&
    isAccountHydrated &&
    pendingGuestMigration.targetSub !== activeTokenSub
  ) {
    setPendingGuestMigration(null);
  }
  React.useEffect(() => {
    if (!pendingGuestReturning) return;
    queueMicrotask(() => setPendingGuestMigration(null));
    showToast("Signed in! Your local guest data was kept separate on this device so nothing was overwritten.");
  }, [pendingGuestReturning, showToast]);

  const [prevPaymentOwnerSub, setPrevPaymentOwnerSub] = useState<string | null>(activeOwnerSub);
  if (prevPaymentOwnerSub !== activeOwnerSub) {
    setPrevPaymentOwnerSub(activeOwnerSub);
    setPaymentHistory(history => history.owner === activeOwnerSub || history.owner === null
      ? history
      : { owner: null, undo: [], redo: [] });
  }

  const canUsePaymentHistory = isDataOwnedByActiveSub && !hasValidatedActiveConflict &&
    paymentHistory.owner === activeOwnerSub;
  const undoPayment = canUsePaymentHistory ? paymentHistory.undo.at(-1) : undefined;
  const redoPayment = canUsePaymentHistory ? paymentHistory.redo.at(-1) : undefined;
  const runPaymentAction = (action: PaymentHistoryAction) => {
    const current = action.label === "Undo" ? undoPayment : redoPayment;
    if (current !== action || getActiveOwnerSub() !== activeOwnerSub) return false;
    action.onClick();
    return true;
  };

  // ⚡ SILENT AUTO-MIGRATION FOR BASE WALLETS
  React.useEffect(() => {
    if (!isAccountHydrated) return;
    if (!globalData.settings?.hasMigratedBaseWallets) {
      syncedSetGlobalData(migrateBaseWallets);
      startupToastTimersRef.current.push(setTimeout(() => showToast("✨ Migrated base wallets to fully customizable accounts"), 1000));
    }
  }, [isAccountHydrated, globalData.settings?.hasMigratedBaseWallets, syncedSetGlobalData, showToast]);

  // ⚡ SILENT AUTO-MIGRATION FOR OLD BILLS
  React.useEffect(() => {
    if (!isAccountHydrated) return;
    const needsMigration = globalData.library?.bills?.some(b => b && !b.wallet && typeof b.name === "string");
    if (needsMigration) {
      syncedSetGlobalData(migrateLegacyBills);
      startupToastTimersRef.current.push(setTimeout(() => showToast("✨ Auto-migrated legacy bills to new wallet system"), 1000));
    }
  }, [isAccountHydrated, globalData.library?.bills, syncedSetGlobalData, showToast]);

  const {
    activeBills,
    activeReceivables,
    activeShoots,
    totalLiquid,
    targetMilestoneFund,
    fundProgressPercent,
    totalPendingReceivables,
    monthIncomeCollected,
    incomeReport,
    totalUnpaidCommitments,
    priorityUnpaidSum,
    overdueBills,
    overdueSum,
    cashShortfall,
    paydayAllocations,
    remainingBuffer
  ,
    billPaydayAllocations,
    allTransactions,
    recentTransactions
  } = useFinanceCalculations(globalData, selectedMonth);

  const globalSettings = globalData?.settings;
  const walletDisplayLabels = useMemo(() => {
    const map: Record<string, string> = { ...globalSettings?.walletLabels };
    [...(globalSettings?.archivedWallets ?? []), ...(globalSettings?.customWallets ?? [])].forEach(w => {
      map[w.id] = w.label;
    });
    return map;
  }, [globalSettings]);

  const dashboardGlobalData = useMemo(() => {
    if (!globalData?.settings) return globalData;
    return {
      ...globalData,
      settings: {
        ...globalData.settings,
        walletLabels: walletDisplayLabels,
      },
    };
  }, [globalData, walletDisplayLabels]);

  const isTourOpen = Boolean(tourOwnerSub && tourOwnerSub === dataOwnerSub && isDataOwnedByActiveSub && !hasValidatedActiveConflict);
  const isModalOpen =
    Boolean(payAhead && payAhead.owner === dataOwnerSub && isDataOwnedByActiveSub) ||
    contextGuideOpen ||
    showInstallGuide ||
    isTourOpen ||
    showDatePickerModal ||
    showYearlyModal ||
    !!showAnalyticsModal ||
    showSettingsModal ||
    showAppleCalendar ||
    showLedgerModal ||
    showGlobalQuickAdd ||
    quickActionModal !== null ||
    showQuickBudgetModal ||
    showNotesImportModal ||
    showCsvImportModal ||
    showNotesExportModal ||
    showGoalsHubModal ||
    showCategoryBudgetsModal ||
    showFeedbackModal ||
    showReleaseSpotlight;

  const handleGlobalQuickAdd = (action: QuickAddAction) => {
    switch (action) {
      case "expense": setQuickActionModal("expense"); break;
      case "transfer": openLedger("transfer"); break;
      case "income": openLedger("income"); break;
      case "bill": setQuickActionModal("bill"); break;
      case "inflow": setQuickActionModal("inflow"); break;
      case "gig": setQuickActionModal("gig"); break;
      case "budget": setShowQuickBudgetModal(true); break;
      case "wallet": setActiveTab("wallets"); break;
    }
  };

  const isEditing = editingId !== null;
  React.useEffect(() => {
    if (!dataOwnerSub || !isDataOwnedByActiveSub) {
      announcedIncomeReminders.current = { owner: null, ids: new Set() };
      queueMicrotask(() => setIncomeReminderToast(null));
      return;
    }
    if (hasValidatedActiveConflict) return;
    const received = notifications.filter(item => item.type === "received_income");
    if (announcedIncomeReminders.current.owner !== dataOwnerSub) {
      announcedIncomeReminders.current = { owner: dataOwnerSub, ids: new Set(received.map(item => item.id)) };
      return; // Previously received income stays in the bell without another popup on launch.
    }
    if (isModalOpen || isEditing || showNotificationModal || toastMessage || document.visibilityState === "hidden") return;
    const fresh = received.filter(item => !announcedIncomeReminders.current.ids.has(item.id));
    if (!fresh.length) return;
    fresh.forEach(item => announcedIncomeReminders.current.ids.add(item.id));
    const nextNotification = fresh[0];
    queueMicrotask(() => setIncomeReminderToast({ owner: dataOwnerSub, notification: nextNotification }));
  }, [notifications, dataOwnerSub, isDataOwnedByActiveSub, hasValidatedActiveConflict, isModalOpen, isEditing, showNotificationModal, toastMessage]);
  React.useEffect(() => {
    if (!incomeReminderToast) return;
    const timer = setTimeout(() => setIncomeReminderToast(null), 12000);
    return () => clearTimeout(timer);
  }, [incomeReminderToast]);

  const openIncomeDistribution = (receipt: ReceivedIncomeDraft) => {
    if (!dataOwnerSub || dataOwnerSub !== getActiveOwnerSub() || !isDataOwnedByActiveSub || hasValidatedActiveConflict) return;
    const current = readIncomeReminders(globalData).notifications.find(item => item.incomeReceipt?.receiptId === receipt.receiptId);
    if (!current?.incomeReceipt) { setIncomeReminderToast(null); showToast("This receipt changed. Review the inflow before distributing it."); return; }
    handleDismissNotification(current.id);
    setIncomeReminderToast(null); setShowNotificationModal(false);
    setDistributionDraft({ owner: dataOwnerSub, receipt: current.incomeReceipt });
    setSelectedMonth(getMonthKey(new Date())); setActiveTab("home");
  };

  const latestExecution = globalData.paydaySplitExecutions?.slice().reverse().find(ex => typeof ex !== "string") as PaydayExecution | undefined;

  const handleManualSync = () => {
    if (isGuestActive) {
      showToast("Local mode — changes are saved automatically on this device.");
      return;
    }
    forceManualSync();
  };

  const handlePullData = () => {
    if (isGuestActive) {
      showToast("Local mode — sign in on Account to sync across devices.");
      return;
    }
    if (isEditing) {
      showToast("✏️ Finish editing before pulling cloud data.");
      return;
    }
    pullLatestData(false);
  };

  usePullToRefresh(
    handlePullData,
    isModalOpen || isEditing || isGuestActive
  );

  useKeyboardShortcuts({
    onToggleDatePicker: () => setShowDatePickerModal(prev => !prev),
    onToggleDebug: () => { setSettingsInitialTab("sync"); setShowSettingsModal(true); },
    onToggleYearly: () => setShowYearlyModal(prev => !prev),
    onToggleAnalytics: () => setShowAnalyticsModal(prev => prev ? false : "overview"),
    onManualSync: handleManualSync,
    onPullData: handlePullData,
    onTogglePrivacy: () => setIsPrivacyMode(prev => !prev),
    onPaymentHistory: redo => {
      const action = redo ? redoPayment : undoPayment;
      return Boolean(action && !isEditing && !isModalOpen &&
        !document.querySelector('[aria-modal="true"]') && runPaymentAction(action));
    },
    onSelectTab: (tab) => setActiveTab(tab),
    onSelectOpsTab: (sub) => setOpsTab(sub),
    activeTab,
    onCloseAll: () => {
    setShowDatePickerModal(false);
    setShowYearlyModal(false);
    setShowAnalyticsModal(false);
    setEditingId(null);
  }
});

  const dropdownMonths = useMemo(() => [
    getAdjacentMonth(selectedMonth, -1),
    selectedMonth,
    getAdjacentMonth(selectedMonth, 1),
    getAdjacentMonth(selectedMonth, 2)
  ], [selectedMonth]);

  const currentDateKey = useBudgetDate();
  const currentMonth = useMemo(() => getMonthKey(parseDateKey(currentDateKey)), [currentDateKey]);
  const isViewingCurrentMonth = selectedMonth === currentMonth;
  const upcomingBills = useMemo(() => {
    void currentDateKey;
    return [currentMonth, getAdjacentMonth(currentMonth, 1)].flatMap(month => {
      const date = parseMonthKey(month);
      const log = globalData.logs[month];
      return globalData.library.bills.flatMap(bill => {
        const daysLeft = getDaysUntil(bill.dueDay, month);
        if (daysLeft < 0 || daysLeft >= 7 || log?.billsPaid?.includes(bill.id)) return [];
        if (bill.startMonth && date < parseMonthKey(bill.startMonth)) return [];
        if (bill.type === "Loan / Installment" && bill.endMonth && date > parseMonthKey(bill.endMonth)) return [];
        return [{
          id: bill.id,
          month,
          name: bill.name,
          daysLeft,
          amount: getEffectiveBillAmount(bill.amount, log?.billOverrides?.[bill.id]),
          dueDay: bill.dueDay,
          type: bill.type,
          wallet: bill.wallet,
        }];
      });
    }).sort((a, b) => a.daysLeft - b.daysLeft);
  }, [currentMonth, currentDateKey, globalData.logs, globalData.library.bills]);

  const {
   handleUndoPaydaySplit,
 } = usePaydayActions({
   globalData,
   setGlobalData: syncedSetGlobalData,
   commitPaydayTransition: syncedCommitTransition,
   paydayAllocations,
   billPaydayAllocations,
   remainingBuffer,
   isViewingCurrentMonth,
   selectedMonth,
   showToast,
   paydaySplitInProgressRef,
 });

const copySummaryToClipboard = async () => {
  try {
    const summary = import("./utils/summaryHelpers").then(({ buildFinancialSummary }) => new Blob([buildFinancialSummary({
      activeBills,
      activeReceivables,
      globalData,
      selectedMonth,
      totalLiquid,
      totalUnpaidCommitments,
      overdueBills,
      targetMilestoneFund,
      fundProgressPercent,
      incomeReport
    })], { type: "text/plain" }));
    // Start the write during the click gesture; Safari can resolve the report afterward.
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": summary })]);
    } else {
      await navigator.clipboard.writeText(await (await summary).text());
    }
    showToast("📋 Detailed summary copied to clipboard!");
  } catch {
    showToast("Could not copy summary");
  }
};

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

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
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
            updatedAt: (typeof parsed.updatedAt === "number" && Number.isFinite(parsed.updatedAt) && parsed.updatedAt >= 0)
              ? parsed.updatedAt
              : Date.now()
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
                version: 2, sub: importSub, savedAt: Date.now(), snapshot: current, imported: importedData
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
            setPaymentHistory({ owner: null, undo: [], redo: [] });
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
      if (recovery?.version !== 2 || recovery.sub !== sub ||
        !isValidFinanceBackup(recovery.snapshot) || !isValidFinanceBackup(recovery.imported)) {
        alert("No verified pre-import backup is available for this account.");
        return;
      }
      if (!confirm("Restore the data saved before the last import? Restore will stop if the current data has changed.")) return;

      const snapshot = recovery.snapshot;
      const imported = recovery.imported;
      const comparable = (data: UnifiedFinanceData) => JSON.stringify({ ...data, updatedAt: undefined });
      let restored = false;
      syncedSetGlobalData(current => {
        if (getActiveOwnerSub() !== sub ||
          localStorage.getItem(`ft_import_preimage_${sub}`) !== raw ||
          comparable(current) !== comparable(imported)) return current;
        restored = true;
        return snapshot;
      });
      if (restored) {
        setPaymentHistory({ owner: null, undo: [], redo: [] });
        showToast("Pre-import data restored locally.");
      } else {
        alert("Restore cancelled because the account, backup, or current data changed.");
      }
    } catch {
      alert("Could not read the pre-import backup.");
    }
  };

  // --- WHITE-LABEL AUTH GATE ---
  // If they don't have a valid Google session and haven't opted into Local Guest Mode, show the Landing Page.
  if (!isAuth) {
    return (
      <LandingPage
        onGoogleSuccess={handleGoogleSuccess}
        onContinueAsGuest={handleEnterGuestMode}
        hasExistingGuestData={hasSavedGuestData()}
        signInError={signInError}
      />
    );
  }

  // --- CLOUD HYDRATION & ONBOARDING GATE ---
  // Never render finance UI unless displayed data belongs to the active subject.
  // If the user has no existing local data for this subject, wait for the initial cloud sync
  // to settle before determining whether they need onboarding, unless a validated conflict
  // belonging to the active subject requires immediate recovery UI access.
  const reconnectNotice = effectiveSyncNeedsSignIn ? (
    <section aria-label="Cloud sync paused" className="dashboard-material flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
      <div role="status" className="text-sm text-primary">
        <p className="font-semibold">Cloud sync paused</p>
        <p className="text-xs text-muted">Reconnect your Google account to sync your local changes.</p>
      </div>
      <div className="google-sign-in-frame">
        <GoogleLogin
          onSuccess={(response) => handleGoogleSuccess(response, true)}
          onError={() => showToast("Google sign-in failed. Cloud sync is still paused.")}
          theme="filled_black"
          shape="pill"
          size="medium"
        />
      </div>
    </section>
  ) : null;
  const returning = isDataOwnedByActiveSub && isReturningUser(globalData);
  if (
    !isDataOwnedByActiveSub ||
    (!returning && (effectiveSyncNeedsSignIn || !effectiveInitialSyncCompleted) && !hasValidatedActiveConflict)
  ) {
    return (
      <div className="min-h-screen bg-shell flex flex-col items-center justify-center p-6 text-text-secondary font-sans">
        {reconnectNotice ?? (
          <div className="flex flex-col items-center gap-3">
            <RefreshCw size={24} className="animate-spin text-blue-400" />
            <p className="text-xs text-muted font-medium">Checking for existing cloud data...</p>
          </div>
        )}
      </div>
    );
  }

  if (
    pendingGuestMigration &&
    !isGuestActive &&
    activeTokenSub &&
    pendingGuestMigration.targetSub === activeTokenSub &&
    !returning &&
    !hasValidatedActiveConflict
  ) {
    const snap = pendingGuestMigration.snapshot;
    const walletCount = snap.settings?.customWallets?.length ?? Object.keys(snap.wallets ?? {}).length;
    const billCount = snap.library?.bills?.length ?? 0;
    const expenseCount = snap.library?.expenses?.length ?? 0;
    return (
      <div className="min-h-screen bg-shell flex flex-col items-center justify-center p-6 text-text-secondary font-sans">
        <section
          aria-label="Move local guest data"
          className="w-full max-w-md rounded-3xl border border-subtle bg-surface-elevated p-6 shadow-2xl space-y-4"
        >
          <h1 className="text-lg font-bold text-strong">Move your local data to this Google account?</h1>
          <p className="text-xs leading-relaxed text-muted">
            You have saved data in local mode on this device ({walletCount} {walletCount === 1 ? "wallet" : "wallets"} · {billCount} {billCount === 1 ? "commitment" : "commitments"} · {expenseCount} {expenseCount === 1 ? "expense" : "expenses"}). Your new Google account is empty.
          </p>
          <div className="flex flex-col gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                syncedSetGlobalData({
                  ...snap,
                  settings: { ...snap.settings, hasCompletedOnboarding: true },
                  updatedAt: Date.now(),
                });
                clearGuestData();
                setPendingGuestMigration(null);
                showToast("Local guest data moved to your Google account.");
              }}
              className="min-h-11 w-full rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white transition hover:bg-blue-500"
            >
              Move local data to my account
            </button>
            <button
              type="button"
              onClick={() => setPendingGuestMigration(null)}
              className="min-h-11 w-full rounded-xl bg-fill px-4 text-sm font-semibold text-primary transition hover:bg-fill-strong"
            >
              Start fresh
            </button>
          </div>
        </section>
      </div>
    );
  }

  const handleTogglePinGoal = (goalId: string) => {
    syncedSetGlobalData(prev => {
      const nextPinned = prev.settings?.pinnedGoalId === goalId ? undefined : goalId;
      return {
        ...prev,
        settings: {
          ...prev.settings,
          pinnedGoalId: nextPinned,
        },
        updatedAt: Date.now(),
      };
    });
  };

  const dismissLatestRelease = () => {
    markReleaseSeen(LATEST_RELEASE.id, dataOwnerSub);
    setUnseenRelease(false);
  };

  const openReleaseSpotlight = () => {
    markReleaseSeen(LATEST_RELEASE.id, dataOwnerSub);
    setUnseenRelease(false);
    setShowNotificationModal(false);
    setShowReleaseSpotlight(true);
  };

  const openNotesImport = (mode: NotesImportMode = "bills", fromOnboarding = false) => {
    setNotesImportMode(mode);
    setNotesImportFromOnboarding(fromOnboarding);
    setShowNotesImportModal(true);
  };

  const hasBackupWorthyRecords =
    (globalData.library?.bills?.length ?? 0) +
      (globalData.library?.receivables?.length ?? 0) +
      (globalData.library?.expenses?.length ?? 0) +
      (globalData.library?.shoots?.length ?? 0) >
    0;
  void backupRevision;
  const backupStatus = evaluateBackupStatus(dataOwnerSub, hasBackupWorthyRecords);

  const openNotesExport = (section: NotesExportSection = "all") => {
    setNotesExportSection(section);
    setShowNotesExportModal(true);
  };

  const handleNotesImportSuccess = (summary: NotesImportSummary) => {
    const parts: string[] = [];
    const totalWallets = summary.walletsUpdated + summary.walletsCreated;
    if (totalWallets > 0) parts.push(`${totalWallets} ${totalWallets === 1 ? "wallet" : "wallets"}`);
    if (summary.expensesAdded > 0) parts.push(`${summary.expensesAdded} ${summary.expensesAdded === 1 ? "expense" : "expenses"}`);
    if (summary.billsAdded > 0) parts.push(`${summary.billsAdded} ${summary.billsAdded === 1 ? "bill" : "bills"}`);
    if (summary.inflowsAdded > 0) parts.push(`${summary.inflowsAdded} ${summary.inflowsAdded === 1 ? "inflow" : "inflows"}`);
    if (summary.gigsAdded > 0) parts.push(`${summary.gigsAdded} ${summary.gigsAdded === 1 ? "gig" : "gigs"}`);
    if (notesImportFromOnboarding) {
      setActiveTab("home");
    }
    setNotesImportFromOnboarding(false);
    showToast(`Imported ${parts.join(", ")} from notes.`);
  };

  if (
    !hasValidatedActiveConflict &&
    shouldShowOnboarding({ globalData, isAuth, hasInitialSyncCompleted: effectiveInitialSyncCompleted })
  ) {
    return (
      <>
        <OnboardingWizard
          globalData={globalData}
          userName={googleUser?.name}
          onStartTracking={() => {
            markReleaseSeen(LATEST_RELEASE.id, dataOwnerSub);
            setUnseenRelease(false);
            syncedSetGlobalData(previous => ({ ...previous, settings: { ...previous.settings, hasCompletedOnboarding: true } }));
            setActiveTab("wallets");
          }}
          onImportNotes={() => openNotesImport("bills", true)}
          onSkip={() => {
            markReleaseSeen(LATEST_RELEASE.id, dataOwnerSub);
            setUnseenRelease(false);
            syncedSetGlobalData(previous => ({
              ...previous,
              settings: { ...previous.settings, hasCompletedOnboarding: true },
            }));
          }}
          onComplete={(completedData) => {
            markReleaseSeen(LATEST_RELEASE.id, dataOwnerSub);
            setUnseenRelease(false);
            syncedSetGlobalData(completedData);
            setActiveTab("home");
            setTourOwnerSub(dataOwnerSub);
            showToast("✨ Setup complete! Welcome to Finance Tracker.");
          }}
        />
        {showNotesImportModal && (
          <ErrorBoundary onRetry={() => setShowNotesImportModal(false)}>
            <Suspense fallback={deferredModalFallback}>
              <NotesImportModal
                isOpen={showNotesImportModal}
                onClose={() => { setShowNotesImportModal(false); setNotesImportFromOnboarding(false); }}
                globalData={globalData}
                initialMode={notesImportMode}
                commitImportTransition={syncedCommitTransition}
                onImportSuccess={handleNotesImportSuccess}
                markOnboardingComplete
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </>
    );
  }

  return (
    <div style={updateAvailable ? { paddingTop: "calc(env(safe-area-inset-top) + 6.5rem)" } : undefined} className={`min-h-screen bg-shell text-text-secondary px-4 sm:px-6 app-navigation-clearance pt-[calc(env(safe-area-inset-top)+2rem)] sm:pt-8 flex justify-center selection:bg-blue-600 selection:text-white ${isPrivacyMode ? "privacy-mode" : ""}`}>
      <div className="fixed top-0 left-0 right-0 z-[200] bg-shell pointer-events-none" style={{ height: "env(safe-area-inset-top)" }} />

      {updateAvailable && (
        <section aria-label="App update notice" className="fixed inset-x-4 top-[calc(env(safe-area-inset-top)+12px)] z-[9999] mx-auto flex max-w-lg justify-center">
          <ErrorBoundary message="The update notice couldn't load. You can keep using the app.">
            <AppUpdateBanner isEditing={isEditing} isSyncing={isSyncing} syncNeedsSignIn={effectiveSyncNeedsSignIn}
              hasActiveConflict={hasActiveConflict} hasInitialSyncCompleted={effectiveInitialSyncCompleted}
              canReloadSafely={effectiveCanReloadSafely} onBlocked={showToast} />
          </ErrorBoundary>
        </section>
      )}

      {toastMessage && (
        <div className="pointer-events-none fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[250] flex items-center gap-2 bg-surface-high sm:inset-x-auto sm:bottom-auto sm:right-6 sm:top-12 text-strong text-xs px-4 py-2.5 rounded-xl border border-inverse/10 shadow-2xl animate-fade-in">
          <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
          {toastAction && (toastAction === undoPayment || toastAction === redoPayment) && (
            <button
              onClick={() => runPaymentAction(toastAction)}
              className="pointer-events-auto ml-1 px-2 py-0.5 rounded-lg chip-blue hover:brightness-95 font-semibold transition"
            >
              {toastAction.label}
            </button>
          )}
        </div>
      )}

      <div className="w-full max-w-[860px] space-y-4">
        {reconnectNotice}
        {cashShortfall > 0 && (
          <div className="warning-material text-xs rounded-2xl px-4 py-3 flex items-center gap-2.5 leading-relaxed">
            <AlertTriangle size={14} className="shrink-0" />
            <span>Cash available after savings is <strong className="font-mono font-semibold">{formatMoney(cashShortfall)}</strong> short of covering unpaid commitments{overdueBills.length > 0 ? ` (including ${overdueBills.length} overdue)` : ""}.</span>
          </div>
        )}

        <div className="flex flex-col gap-3.5 pb-2">
          <div className="flex flex-col gap-2 min-[375px]:flex-row min-[375px]:items-center min-[375px]:justify-between">
            <div className="flex min-w-0 items-center gap-1">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-strong">
                {{ home: "Dashboard", operations: "Plan", wallets: "Wallets", expenses: "Expenses", account: "Account" }[activeTab]}
              </h1>
              <span id="page-guide-slot" className="inline-flex h-8 w-8 shrink-0" />
              <ConnectionStatus isOnline={isOnline} syncNeedsSignIn={effectiveSyncNeedsSignIn} isSyncing={isSyncing} isLocalOnly={isGuestActive} />
            </div>

            <div className="flex shrink-0 items-center gap-1 self-end min-[375px]:self-auto sm:gap-2">
              <div className="hidden md:flex items-center gap-2 mr-2 pr-4 border-r border-inverse/[0.08]">
                <div className="relative">
                  <button onClick={() => setShowShortcutsHelp(prev => !prev)} className="text-xs font-medium text-muted hover:text-primary bg-fill/80 hover:bg-fill-strong border border-strong px-2.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 shadow-sm">
                    <span>⌨️</span> Shortcuts
                  </button>
                  {showShortcutsHelp && (
                    <div className="absolute right-0 mt-2 w-64 p-3 bg-surface-modal border border-strong rounded-xl shadow-2xl backdrop-blur-md text-xs z-[100]">
                      <div className="flex items-center justify-between pb-1.5 border-b border-strong/80 mb-2">
                        <span className="text-secondary font-semibold flex items-center gap-1.5"><span>⌨️</span> Shortcuts</span>
                        <button onClick={() => setShowShortcutsHelp(false)} className="text-faint hover:text-secondary">✕</button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        <div className="flex items-center justify-between bg-fill/60 p-1.5 rounded border border-strong/50"><span className="text-muted">Tabs</span><kbd className="bg-fill-strong text-primary px-1.5 py-0.5 rounded font-mono text-[10px]">1-5</kbd></div>
                        <div className="flex items-center justify-between bg-fill/60 p-1.5 rounded border border-strong/50"><span className="text-muted">Ops Views</span><kbd className="bg-fill-strong text-primary px-1.5 py-0.5 rounded font-mono text-[10px]">B,I,G</kbd></div>
                        <div className="flex items-center justify-between bg-fill/60 p-1.5 rounded border border-strong/50"><span className="text-muted">Month</span><kbd className="bg-fill-strong text-primary px-1.5 py-0.5 rounded font-mono text-[10px]">⌘K</kbd></div>
                        <div className="flex items-center justify-between bg-fill/60 p-1.5 rounded border border-strong/50"><span className="text-muted">Yearly</span><kbd className="bg-fill-strong text-primary px-1.5 py-0.5 rounded font-mono text-[10px]">Y</kbd></div>
                        <div className="flex items-center justify-between bg-fill/60 p-1.5 rounded border border-strong/50"><span className="text-muted">Analytics</span><kbd className="bg-fill-strong text-primary px-1.5 py-0.5 rounded font-mono text-[10px]">A</kbd></div>
                        <div className="flex items-center justify-between bg-fill/60 p-1.5 rounded border border-strong/50"><span className="text-muted">Privacy</span><kbd className="bg-fill-strong text-primary px-1.5 py-0.5 rounded font-mono text-[10px]">P</kbd></div>
                        <div className="flex items-center justify-between bg-fill/60 p-1.5 rounded border border-strong/50"><span className="text-muted">Pull/Sync</span><kbd className="bg-fill-strong text-primary px-1.5 py-0.5 rounded font-mono text-[10px]">R / S</kbd></div>
                        <div className="flex items-center justify-between bg-fill/60 p-1.5 rounded border border-strong/50"><span className="text-muted">Close</span><kbd className="bg-fill-strong text-primary px-1.5 py-0.5 rounded font-mono text-[10px]">Esc</kbd></div>
                      </div>
                    </div>
                  )}
                </div>
                {!isGuestActive && (
                  <>
                    <button onClick={handleManualSync} className="h-7 w-7 rounded-lg bg-fill/80 hover:bg-fill-strong border border-strong hover:border-blue-500/50 flex items-center justify-center text-muted hover:text-blue-400 transition shadow-sm" title="Save & Sync (S)"><Cloud size={13} className={isSyncing ? "animate-pulse text-blue-400" : ""} /></button>
                    <button onClick={handlePullData} className="h-7 w-7 rounded-lg bg-fill/80 hover:bg-fill-strong border border-strong hover:border-emerald-500/50 flex items-center justify-center text-muted hover:text-emerald-400 transition shadow-sm" title="Pull Data (R)"><RefreshCw size={12} className={isSyncing ? "animate-spin text-emerald-400" : ""} /></button>
                  </>
                )}
              </div>
              {!isGuestActive && (
                <button onClick={handlePullData} aria-label="Refresh Data" className="md:hidden h-8 w-8 rounded-full border border-strong bg-fill/80 hover:bg-fill-strong flex items-center justify-center text-muted hover:text-emerald-400 transition shadow-sm" title="Refresh Data"><RefreshCw size={13} className={isSyncing ? "animate-spin text-emerald-400" : ""} /></button>
              )}
              <button onClick={() => setIsPrivacyMode(prev => !prev)} aria-label={isPrivacyMode ? "Show Balances" : "Hide Balances"} className={`h-8 w-8 rounded-full border flex items-center justify-center transition shadow-sm ${isPrivacyMode ? "chip-amber" : "bg-fill/80 hover:bg-fill-strong border-strong text-muted hover:text-primary"}`}>
                {isPrivacyMode ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
              <button
                onClick={() => setShowNotificationModal(true)}
                aria-label="Notifications"
                className="relative h-8 w-8 rounded-full border border-strong bg-fill/80 hover:bg-fill-strong flex items-center justify-center text-muted hover:text-primary transition shadow-sm"
                title="Notifications"
              >
                <Bell size={14} />
                {(notifications.length > 0 || unseenRelease) && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white shadow-sm">
                    {notifications.length + (unseenRelease ? 1 : 0) > 9 ? "9+" : notifications.length + (unseenRelease ? 1 : 0)}
                  </span>
                )}
              </button>
              <PaymentHistoryMenu undo={undoPayment} redo={redoPayment} isPrivate={isPrivacyMode} onSelect={runPaymentAction} />
            </div>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-1 sm:flex sm:flex-wrap sm:gap-2">
            <div className="flex min-w-0 items-center gap-1 bg-surface-elevated border border-inverse/[0.08] px-2 py-1.5 rounded-xl text-[10px] shadow-md min-[375px]:text-[11px] sm:gap-1.5 sm:px-3 sm:text-xs">
              <Calendar size={13} className="shrink-0 text-blue-400 cursor-pointer" onClick={() => setShowDatePickerModal(true)} />
              <select aria-label="Reporting month" title={selectedMonth} value={selectedMonth} onChange={(e) => { if (e.target.value === "CUSTOM_DATE_JUMP") setShowDatePickerModal(true); else setSelectedMonth(e.target.value); }} className="min-w-0 w-full bg-transparent text-strong font-semibold outline-none cursor-pointer sm:w-auto">
                {dropdownMonths.map(m => <option key={m} value={m} className="bg-surface-modal">{compactMonthLabels ? m.replace(/^([A-Za-z]{3})[A-Za-z]*/, "$1") : m}</option>)}
                <option disabled>──────────</option>
                <option value="CUSTOM_DATE_JUMP" className="bg-surface-modal font-semibold text-blue-400">Select Month...</option>
              </select>
            </div>
            <button onClick={() => setShowAnalyticsModal("overview")} className="flex items-center gap-1 warning-material hover:brightness-95 px-2 py-1.5 rounded-xl text-[11px] transition font-medium sm:gap-1.5 sm:px-3 sm:text-xs"><Sparkles size={13} /><span>Runway</span></button>
            <button onClick={() => setShowYearlyModal(true)} aria-label="Yearly" title="Yearly overview" className="flex items-center gap-1 dashboard-material text-positive hover:border-default px-2 py-1.5 rounded-xl text-[11px] transition font-medium sm:gap-1.5 sm:px-3 sm:text-xs"><BarChart2 size={13} aria-hidden="true" /><span className="hidden min-[375px]:inline">Yearly</span></button>
          </div>
        </div>

        {!isOnline && !isGuestActive && (
          <section
            role="status"
            aria-label="Offline notice"
            className="warning-material text-xs rounded-2xl px-4 py-3 flex items-center gap-2.5 leading-relaxed"
          >
            <WifiOff size={14} className="shrink-0" aria-hidden="true" />
            <span>You’re offline — changes are saved on this device and will sync automatically once your connection returns.</span>
          </section>
        )}

        {showDatePickerModal && (
          <ErrorBoundary>
            <Suspense fallback={deferredModalFallback}>
              <DateJumpModal isOpen={showDatePickerModal} onClose={() => setShowDatePickerModal(false)} onJump={(m) => { setSelectedMonth(m); setShowDatePickerModal(false); }} selectedMonth={selectedMonth} />
            </Suspense>
          </ErrorBoundary>
        )}
        {showYearlyModal && (
          <ErrorBoundary>
            <Suspense fallback={deferredModalFallback}>
              <YearlyOverviewModal isOpen={showYearlyModal} onClose={() => setShowYearlyModal(false)} globalData={globalData} selectedYear={selectedMonth.split(" ")[1] || "2026"} />
            </Suspense>
          </ErrorBoundary>
        )}
        <SyncConflictModal
          isOpen={hasValidatedActiveConflict}
          localSnapshot={conflictState?.localSnapshot}
          cloudSnapshot={conflictState?.cloudSnapshot}
          cloudRevision={conflictState?.cloudRevision}
          onKeepLocal={() => resolveConflict("local")}
          onKeepCloud={() => resolveConflict("cloud")}
        />
        {showSettingsModal && (
          <ErrorBoundary>
            <Suspense fallback={deferredModalFallback}>
              <SettingsModal isGuestMode={isGuestActive} onDeleteAccount={readAppSession() ? handleDeleteAccount : undefined} accountEmail={googleUser?.email} onOpenCalendarExport={() => { setActiveTab("operations"); setOpsTab("gigs"); }} onOpenCalendar={isGuestActive ? undefined : () => setShowAppleCalendar(true)} onRestoreImportBackup={restorePreImportBackup} onExport={exportBackup} onImportClick={() => importInputRef.current?.click()} onImportNotes={() => { setShowSettingsModal(false); openNotesImport("auto"); }} onImportCsv={() => { setShowSettingsModal(false); setShowCsvImportModal(true); }} onExportNotes={() => { setShowSettingsModal(false); openNotesExport("all"); }} lastBackupLabel={backupStatus.summaryLabel} isOpen={showSettingsModal} initialTab={settingsInitialTab} initialQuickExpense={highlightQuickExpense} onClose={() => { setShowSettingsModal(false); setHighlightQuickExpense(false); }} globalData={globalData} setGlobalData={syncedSetGlobalData} totalLiquid={totalLiquid} debugLog={debugLog} onForcePush={handleManualSync} onForcePull={handlePullData} />
            </Suspense>
          </ErrorBoundary>
        )}
        {payAhead && payAhead.owner === dataOwnerSub && isDataOwnedByActiveSub && !hasValidatedActiveConflict && <ErrorBoundary><Suspense fallback={deferredModalFallback}>
          <PayBillsAheadModal key={`${payAhead.owner}-${payAhead.month}`} data={globalData} month={payAhead.month} commitBillTransition={syncedCommitTransition} showToast={showToast} onPaymentsReversed={removeReversedPayments} onClose={() => setPayAhead(null)} />
        </Suspense></ErrorBoundary>}

        {showAppleCalendar && <ErrorBoundary><Suspense fallback={deferredModalFallback}>
          <AppleCalendarSync key={dataOwnerSub} autoOpen onClose={() => setShowAppleCalendar(false)} data={globalData} setData={syncedSetGlobalData} />
        </Suspense></ErrorBoundary>}
        {showGoalsHubModal && (
          <ErrorBoundary onRetry={() => setShowGoalsHubModal(false)}>
            <Suspense fallback={deferredModalFallback}>
              <GoalsHubModal
                isOpen={showGoalsHubModal}
                onClose={() => setShowGoalsHubModal(false)}
                globalData={globalData}
                targetMilestoneFund={targetMilestoneFund}
                onAddGoal={() => {
                  setShowGoalsHubModal(false);
                  setEditingGoal("new");
                  setShowGoalSetupModal(true);
                }}
                onEditPrimaryGoal={() => {
                  setShowGoalsHubModal(false);
                  setEditingGoal(null);
                  setShowGoalSetupModal(true);
                }}
                onEditAdditionalGoal={(goal) => {
                  setShowGoalsHubModal(false);
                  setEditingGoal(goal);
                  setShowGoalSetupModal(true);
                }}
                onTogglePinGoal={handleTogglePinGoal}
              />
            </Suspense>
          </ErrorBoundary>
        )}
        {showGoalSetupModal && (
          <ErrorBoundary>
            <Suspense fallback={deferredModalFallback}>
              <GoalSetupModal
                isOpen={showGoalSetupModal}
                editingGoal={editingGoal}
                onClose={() => { setShowGoalSetupModal(false); setEditingGoal(null); }}
                globalData={globalData}
                setGlobalData={syncedSetGlobalData}
              />
            </Suspense>
          </ErrorBoundary>
        )}
        {showLedgerModal && (!ledgerReceipt || (ledgerReceiptOwner === dataOwnerSub && isDataOwnedByActiveSub)) && (
          <ErrorBoundary>
            <Suspense fallback={deferredModalFallback}>
              <HistoricalLedgerModal isOpen={showLedgerModal} initialType={ledgerInitialType} initialReceipt={ledgerReceipt} onClose={() => setShowLedgerModal(false)} globalData={globalData} commitLedgerTransition={transition => {
                if (ledgerReceipt && ledgerReceiptOwner !== getActiveOwnerSub()) return { ok: false, data: globalData, error: "Your account changed. Scan this receipt again for the current account." };
                return syncedCommitTransition(transition);
              }} showToast={showToast} />
            </Suspense>
          </ErrorBoundary>
        )}
        {showTransactionHistoryModal && (
          <ErrorBoundary>
            <Suspense fallback={deferredModalFallback}>
              <TransactionHistoryModal
                key={historyInitialWallet ?? "all"}
                isOpen={showTransactionHistoryModal}
                onClose={() => {
                  setShowTransactionHistoryModal(false);
                  setHistoryInitialWallet(null);
                }}
                transactions={allTransactions}
                globalData={globalData}
                reportingMonth={selectedMonth}
                walletLabels={walletDisplayLabels}
                initialWalletId={historyInitialWallet}
                formatDateTime={formatDateTime}
                onOpenManualLedger={() => {
                  setShowTransactionHistoryModal(false);
                  setHistoryInitialWallet(null);
                  openLedger();
                }}
                onOpenCategoryBudgets={() => {
                  setShowTransactionHistoryModal(false);
                  setHistoryInitialWallet(null);
                  setShowCategoryBudgetsModal(true);
                }}
              />
            </Suspense>
          </ErrorBoundary>
        )}
        {showCategoryBudgetsModal && (
          <ErrorBoundary onRetry={() => setShowCategoryBudgetsModal(false)}>
            <Suspense fallback={deferredModalFallback}>
              <CategoryBudgetsModal
                key={selectedMonth}
                isOpen={showCategoryBudgetsModal}
                onClose={() => setShowCategoryBudgetsModal(false)}
                globalData={globalData}
                month={selectedMonth}
                commitBudgetTransition={syncedCommitTransition}
                onSaved={message => showToast(message)}
              />
            </Suspense>
          </ErrorBoundary>
        )}
        {showFeedbackModal && (
          <ErrorBoundary onRetry={() => setShowFeedbackModal(false)}>
            <Suspense fallback={deferredModalFallback}>
              <FeedbackSupportModal
                isOpen={showFeedbackModal}
                onClose={() => setShowFeedbackModal(false)}
                isOwner={Boolean(readAppSession()?.isOwner)}
                isGuestMode={isGuestActive}
                theme={globalData.settings?.theme || "dark"}
                currency={globalData.settings?.currency || "PHP"}
                isAppMode={appInstall.added}
                showToast={showToast}
              />
            </Suspense>
          </ErrorBoundary>
        )}
        {showAnalyticsModal && (
          <ErrorBoundary>
            <Suspense fallback={deferredModalFallback}>
              <FinancialAnalyticsModal
                isOpen={!!showAnalyticsModal}
                initialTab={showAnalyticsModal}
                onClose={() => setShowAnalyticsModal(false)}
                onOpenTransactionHistory={() => { setShowAnalyticsModal(false); openTransactionHistory(); }}
                onGoalMonthsChange={(months) => {
                  syncedSetGlobalData(prev => ({
                    ...prev,
                    settings: { ...prev.settings, goalMonths: months },
                    updatedAt: Date.now(),
                  }));
                }}
                onAdditionalGoalMonthsChange={(goalId, months) => {
                  syncedSetGlobalData(prev => ({
                    ...prev,
                    settings: {
                      ...prev.settings,
                      additionalGoals: (prev.settings?.additionalGoals ?? []).map(g =>
                        g.id === goalId ? { ...g, months } : g
                      ),
                    },
                    updatedAt: Date.now(),
                  }));
                }}
                onEditGoal={(goal) => { setShowAnalyticsModal(false); setEditingGoal(goal ?? null); setShowGoalSetupModal(true); }}
                onAddGoal={() => { setShowAnalyticsModal(false); setEditingGoal("new"); setShowGoalSetupModal(true); }}
                onTogglePinGoal={handleTogglePinGoal}
                globalData={globalData}
                selectedMonth={selectedMonth}
                totalLiquid={totalLiquid}
                totalUnpaidCommitments={totalUnpaidCommitments}
              />
            </Suspense>
          </ErrorBoundary>
        )}
        <NotificationModal
          isOpen={showNotificationModal}
          onClose={() => setShowNotificationModal(false)}
          notifications={notifications}
          onDismiss={handleDismissNotification}
          onClearAll={handleClearAllNotifications}
          onNavigate={(route, receipt) => {
            if (route === "budget/distribute") { if (receipt) openIncomeDistribution(receipt); }
            else handleNotificationNavigate(route);
          }}
          latestRelease={{
            release: LATEST_RELEASE,
            unseen: unseenRelease,
            onExplore: openReleaseSpotlight,
            onDismiss: dismissLatestRelease,
          }}
        />

        {activeTab === "home" && (!isModalOpen || showInstallGuide) && ((!appInstall.added && !appInstall.dismissed) || showInstallGuide) && !isEditing && !hasValidatedActiveConflict && (
          <section aria-label="Add Finance Tracker to your device" className="dashboard-material grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-2xl p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
            <Download size={20} aria-hidden="true" className="shrink-0 text-muted" />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-strong">Keep Finance Tracker one tap away</h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">Add it to your Home Screen or desktop for quicker access.</p>
            </div>
            <div className="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-1">
              <button type="button" onClick={() => { setShowInstallGuide(true); if (appInstall.canPrompt) void appInstall.install(); }} className="min-h-11 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-500">{appInstall.canPrompt ? "Install app" : "How to install"}</button>
              <button type="button" onClick={appInstall.dismissOffer} className="min-h-11 rounded-xl px-3 text-xs font-medium text-muted hover:bg-fill">Not now</button>
            </div>
          </section>
        )}
        {activeTab === "home" && (
          <DashboardTab key={dataOwnerSub}
            globalData={dashboardGlobalData}
            commitBudgetTransition={syncedCommitTransition}
            onBudgetMessage={message => showToast(message)}
            distributionDraft={distributionDraft?.owner === dataOwnerSub ? distributionDraft.receipt : undefined}
            onDistributionClose={() => setDistributionDraft(null)}
            targetMilestoneFund={targetMilestoneFund}
            totalLiquid={totalLiquid}
            fundProgressPercent={fundProgressPercent}
            totalPendingReceivables={totalPendingReceivables}
            monthIncomeCollected={monthIncomeCollected}
            incomeReport={incomeReport}
            selectedMonth={selectedMonth}
            priorityUnpaidSum={priorityUnpaidSum}
            totalUnpaidCommitments={totalUnpaidCommitments}
            overdueBills={overdueBills}
            overdueSum={overdueSum}
            paydayAllocations={paydayAllocations}
            isViewingCurrentMonth={isViewingCurrentMonth}
            latestExecution={latestExecution}
            recentTransactions={recentTransactions}
            onOpenSettings={(tab) => { setSettingsInitialTab(tab); setShowSettingsModal(true); }}
            onStartTour={() => setTourOwnerSub(dataOwnerSub)}
            onImportNotes={() => openNotesImport("bills")}
            onOpenAllGoals={() => setShowGoalsHubModal(true)}
            onConfigureGoal={() => { setEditingGoal(null); setShowGoalSetupModal(true); }}
            onAddGoal={() => { setEditingGoal("new"); setShowGoalSetupModal(true); }}
            onEditGoal={(goal) => { setEditingGoal(goal); setShowGoalSetupModal(true); }}
            onUndoPaydaySplit={handleUndoPaydaySplit}
            onJumpToOverdue={handleJumpToOverdue}
            onCommitWallet={commitWallet}
            onIncrementWallet={incrementWallet}
            onCopySummary={copySummaryToClipboard}
            formatDateTime={formatDateTime}
            onNavigateToWallets={() => setActiveTab("wallets")}
            onNavigateToOps={(tab = "bills") => { setActiveTab("operations"); setOpsTab(tab); }}
            onNavigateToExpenses={() => setActiveTab("expenses")}
            onOpenAnalytics={(tab = "overview") => setShowAnalyticsModal(tab)}
            onOpenYearlyModal={() => setShowYearlyModal(true)}
            onOpenLedger={() => openTransactionHistory()}
            onTransfer={() => openLedger("transfer")}
            onAddMoney={() => openLedger("income")}
            activeBills={activeBills}
          />
        )}

        {activeTab === "operations" && (
          <OperationsTab
            opsTab={opsTab}
            setOpsTab={setOpsTab}
            upcomingBills={upcomingBills}
            onSelectMonth={setSelectedMonth}
            activeBills={activeBills}
            activeReceivables={activeReceivables}
            activeShoots={activeShoots}
            allShoots={globalData.library.shoots}
            allReceivables={globalData.library.receivables}
            selectedMonth={selectedMonth}
            onPayAhead={() => { if (dataOwnerSub && isDataOwnedByActiveSub) setPayAhead({ owner: dataOwnerSub, month: getAdjacentMonth(selectedMonth, 1) }); }}
            onToggleBillStatus={toggleBillStatus}
            onConfirmPriorBillPayments={confirmPriorBillPayments}
            onSaveLoanSchedule={updateLoanMonthlySchedule}
            logs={globalData.logs}
            onAddBill={handleAddBill}
            onDeleteBill={deleteBill}
            onSaveBillEdit={(_, scope) => saveBillEdit(scope)}
            onResetMonthOverride={resetMonthOverride}
            onToggleReceivableStatus={toggleReceivableStatus}
            onAddPayment={addPayment}
            onMarkFinalPayDone={markFinalPayDone}
            onLinkReceivableToShoot={linkReceivableToShoot}
            onAddReceivable={handleAddReceivable}
            onDeleteReceivable={deleteReceivable}
            onSaveReceivableEdit={saveReceivableEdit}
            calendarSync={isGuestActive ? undefined : <button type="button" onClick={() => setShowAppleCalendar(true)} className="flex min-h-11 items-center gap-1.5 rounded-xl bg-fill px-3 text-xs font-medium text-primary hover:bg-fill-strong"><Calendar size={13} /> iCloud sync</button>}
            canSyncNotion={Boolean(readAppSession()?.canSyncNotion)}
            onChangeShootStatus={changeShootStatus}
            onToggleShootCompletion={toggleShootCompletion}
            onAddShoot={handleAddShoot}
            onDeleteShoot={deleteShoot}
            onSaveShootEdit={saveShootEdit}
            editingId={editingId}
            setEditingId={setEditingId}
            editForm={editForm}
            setEditForm={setEditForm}
            customWallets={globalData?.settings?.customWallets}
            defaultWallet={globalData?.settings?.defaultWallet}
            inflowsLabel={globalData?.settings?.inflowsLabel}
            inflowCategories={globalData?.settings?.inflowCategories}
            gigsLabel={globalData?.settings?.gigsLabel}
            gigCategories={globalData?.settings?.gigCategories}
            highlightOverdue={highlightOverdue}
            onImportNotes={(mode = "bills") => openNotesImport(mode)}
            onExportNotes={(section = "bills") => openNotesExport(section)}
          />
        )}

        {activeTab === "wallets" && <WalletsTab key={dataOwnerSub} onSaveSavings={setWalletSavings} onNavigateToExpenses={() => setActiveTab("expenses")} onViewWalletHistory={walletId => openTransactionHistory(walletId)} onTransfer={() => openLedger('transfer')} onImportNotes={() => openNotesImport("wallets")} onExportNotes={() => openNotesExport("wallets")} globalData={globalData} setGlobalData={syncedSetGlobalData} onCommit={commitWallet} onIncrement={incrementWallet} onOpenSettings={() => { setSettingsInitialTab("wallets"); setShowSettingsModal(true); }} />}
        {activeTab === "expenses" && (
          <ErrorBoundary>
            <Suspense fallback={<p role="status" className="p-4 text-sm text-muted">Loading expenses…</p>}>
              <ExpensesTab
                selectedMonth={selectedMonth}
                globalData={globalData}
                setGlobalData={syncedSetGlobalData}
                onReceiptTransfer={draft => openLedger('transfer', draft)}
                onOpenLedger={() => openLedger()}
                onOpenCategoryBudgets={() => setShowCategoryBudgetsModal(true)}
                onOpenQuickExpenseSetup={() => { setSettingsInitialTab("general"); setHighlightQuickExpense(true); setShowSettingsModal(true); }}
                onImportNotes={() => openNotesImport("expenses")}
                onImportCsv={() => setShowCsvImportModal(true)}
                onExportNotes={() => openNotesExport("expenses")}
                commitExpenseTransition={syncedCommitTransition}
                showToast={showToast}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === "account" && (
          <AccountTab
            googleUser={googleUser}
            isGuestMode={isGuestActive}
            onExitGuestMode={handleExitGuestMode}
            onClearGuestData={handleClearGuestData}
            onGoogleLogout={handleGoogleLogout}
            onGoogleSuccess={handleGoogleSuccess}
            onGoogleError={() => showToast("Google Sign-In Failed")}
            onOpenSettings={() => setShowSettingsModal(true)}
            onExportNotes={() => openNotesExport("all")}
            onExportBackup={exportBackup}
            backupStatus={backupStatus}
            onDismissBackupReminder={() => {
              snoozeBackupReminder(dataOwnerSub);
              setBackupRevision(n => n + 1);
            }}
            onOpenWhatsNew={openReleaseSpotlight}
            onOpenFeedback={() => setShowFeedbackModal(true)}
            hasUnseenRelease={unseenRelease}
            onOpenInstallGuide={() => setShowInstallGuide(true)}
            isAppMode={appInstall.added}
            importInputRef={importInputRef}
            onImportFile={handleImportFile}
            allTransactions={allTransactions}
            onOpenLedger={() => openLedger()}
            onOpenTransactionHistory={() => openTransactionHistory()}
            walletLabels={walletDisplayLabels}
            formatDateTime={formatDateTime}
          />
        )}
      </div>
      <BottomNav activeTab={activeTab} onChange={setActiveTab} />
      {!isModalOpen && !isEditing && !hasValidatedActiveConflict && !showNotificationModal && !showTransactionHistoryModal && !showGoalSetupModal && (
        <AssistiveQuickActionButton onClick={() => setShowGlobalQuickAdd(true)} />
      )}
      <QuickAddModal
        isOpen={showGlobalQuickAdd}
        onClose={() => setShowGlobalQuickAdd(false)}
        onSelectAction={handleGlobalQuickAdd}
      />
      {quickActionModal && (
        <ErrorBoundary onRetry={() => setQuickActionModal(null)}>
          <Suspense fallback={deferredModalFallback}>
            <QuickActionModals
              key={quickActionModal}
              activeModal={quickActionModal}
              onClose={() => setQuickActionModal(null)}
              selectedMonth={selectedMonth}
              globalData={globalData}
              setGlobalData={syncedSetGlobalData}
              commitExpenseTransition={syncedCommitTransition}
              showToast={showToast}
              onReceiptTransfer={draft => openLedger("transfer", draft)}
              onAddBill={handleAddBill}
              onToggleBillStatus={toggleBillStatus}
              onConfirmPriorBillPayments={confirmPriorBillPayments}
              onAddReceivable={handleAddReceivable}
              onAddShoot={handleAddShoot}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {showQuickBudgetModal && (
        <ErrorBoundary onRetry={() => setShowQuickBudgetModal(false)}>
          <Suspense fallback={deferredModalFallback}>
            <QuickBudgetModal
              isOpen={showQuickBudgetModal}
              onClose={() => setShowQuickBudgetModal(false)}
              globalData={dashboardGlobalData}
              selectedMonth={selectedMonth}
              commitBudgetTransition={syncedCommitTransition}
              onBudgetMessage={message => showToast(message)}
              unpaidCommitments={totalUnpaidCommitments}
              activeBills={activeBills}
              distributionDisabled={!isViewingCurrentMonth}
              paydayDays={globalData.settings?.paydayDays}
              paydayAllocations={paydayAllocations}
              onConfigureSavings={() => {
                setShowQuickBudgetModal(false);
                setSettingsInitialTab("wallets");
                setShowSettingsModal(true);
              }}
              onConfigureBaselines={() => {
                setShowQuickBudgetModal(false);
                setSettingsInitialTab("baselines");
                setShowSettingsModal(true);
              }}
              latestExecution={latestExecution}
              onUndoSplit={handleUndoPaydaySplit}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {showNotesImportModal && (
        <ErrorBoundary onRetry={() => setShowNotesImportModal(false)}>
          <Suspense fallback={deferredModalFallback}>
            <NotesImportModal
              isOpen={showNotesImportModal}
              onClose={() => { setShowNotesImportModal(false); setNotesImportFromOnboarding(false); }}
              globalData={globalData}
              initialMode={notesImportMode}
              commitImportTransition={syncedCommitTransition}
              onImportSuccess={handleNotesImportSuccess}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {showCsvImportModal && (
        <ErrorBoundary onRetry={() => setShowCsvImportModal(false)}>
          <Suspense fallback={deferredModalFallback}>
            <CsvImportModal
              isOpen={showCsvImportModal}
              onClose={() => setShowCsvImportModal(false)}
              globalData={globalData}
              setGlobalData={syncedSetGlobalData}
              commitTransition={syncedCommitTransition}
              showToast={showToast}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {showNotesExportModal && (
        <ErrorBoundary onRetry={() => setShowNotesExportModal(false)}>
          <Suspense fallback={deferredModalFallback}>
            <NotesExportModal
              isOpen={showNotesExportModal}
              onClose={() => setShowNotesExportModal(false)}
              globalData={globalData}
              initialSection={notesExportSection}
              onBackupRecorded={() => {
                recordBackupCompleted(dataOwnerSub);
                setBackupRevision(n => n + 1);
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {incomeReminderToast && incomeReminderToast.owner === dataOwnerSub && isDataOwnedByActiveSub && !hasValidatedActiveConflict && !isModalOpen && !isEditing && !showNotificationModal && !toastMessage && notifications.some(item => item.id === incomeReminderToast.notification.id) && (
        <section role="status" aria-label="Income reminder" className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 rounded-2xl border border-subtle bg-surface-elevated p-4 text-primary shadow-xl sm:inset-x-auto sm:right-6 sm:top-12 sm:bottom-auto sm:max-w-sm">
          <div className="flex items-start justify-between gap-3"><div><h2 className="text-sm font-semibold">New inflow received</h2><p className="privacy-blur mt-1 text-xs leading-relaxed text-muted">{incomeReminderToast.notification.message}</p></div><button type="button" aria-label="Close income reminder" className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-fill" onClick={() => setIncomeReminderToast(null)}>×</button></div>
          <button type="button" className="mt-3 min-h-11 rounded-xl bg-fill px-3 text-xs font-semibold text-primary hover:bg-fill-strong" onClick={() => openIncomeDistribution(incomeReminderToast.notification.incomeReceipt!)}>Distribute</button>
        </section>
      )}

      {showReleaseSpotlight && (
        <FeatureSpotlightTour
          release={LATEST_RELEASE}
          onNavigate={(tab, nextOpsTab) => {
            setActiveTab(tab);
            if (nextOpsTab) setOpsTab(nextOpsTab);
          }}
          onClose={() => setShowReleaseSpotlight(false)}
        />
      )}
      {dataOwnerSub && isDataOwnedByActiveSub && <ErrorBoundary message="Guidance is unavailable. Your records are still accessible."><Suspense fallback={null}>
        <ContextualGuides key={dataOwnerSub} subject={dataOwnerSub} onActiveChange={setContextGuideOpen}
          automaticPaused={highlightQuickExpense} paused={isTourOpen || hasValidatedActiveConflict || isEditing || showInstallGuide} />
      </Suspense></ErrorBoundary>}
      {showInstallGuide && !hasValidatedActiveConflict && <ErrorBoundary onRetry={() => setShowInstallGuide(false)} message="Installation help couldn't load. Try again from Account.">
        <Suspense fallback={deferredModalFallback}>
          <InstallAppGuide onClose={() => setShowInstallGuide(false)} canPrompt={appInstall.canPrompt}
            added={appInstall.added} busy={appInstall.busy} status={appInstall.status} onInstall={appInstall.install} />
        </Suspense>
      </ErrorBoundary>}
      {isTourOpen && <ErrorBoundary onRetry={() => setTourOwnerSub(null)} message="The tour couldn't load. Close it and try again from Getting Started.">
        <Suspense fallback={deferredModalFallback}>
          <GuidedTour onClose={() => setTourOwnerSub(null)} onInstallApp={() => { setTourOwnerSub(null); setShowInstallGuide(true); }} onSetupQuickExpense={() => {
            setTourOwnerSub(null);
            setSettingsInitialTab("general");
            setHighlightQuickExpense(true);
            setShowSettingsModal(true);
          }} />
        </Suspense>
      </ErrorBoundary>}
    </div>
  );
}
