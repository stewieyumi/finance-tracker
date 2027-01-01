import type { TabType } from "../components/BottomNav";

export interface ReleaseFeatureHighlight {
  id: string;
  title: string;
  summary: string;
  details?: string;
  badge?: "New" | "Improved";
  /** App tab to switch to before highlighting this feature. */
  tab?: TabType;
  /** Operations sub-tab when tab === "operations". */
  opsTab?: "bills" | "inflows" | "gigs";
  /** CSS selector to spotlight on screen (reuses Guided Tour spotlight geometry). */
  targetSelector: string;
}

export interface ReleaseUpdate {
  /** Unique monotonically ordered release ID (e.g. "2026-12-17"). */
  id: string;
  date: string;
  title: string;
  subtitle: string;
  features: ReleaseFeatureHighlight[];
}

/**
 * Append new releases at the TOP of this list whenever new features ship.
 * Returning users automatically see a "What's New" notification badge and can launch
 * an interactive Tour-style spotlight highlighting each new feature on screen.
 */
export const RELEASE_UPDATES: readonly ReleaseUpdate[] = [
  {
    id: "2027-01-02-full-recaps-history-wallet-reassignment",
    date: "Jan 2, 2027",
    title: "Full Monthly & Year Recaps, Day-Grouped History & Smarter Wallets",
    subtitle: "Explore full monthly and annual recaps with interactive drill-downs, open History straight from Expenses, switch wallets safely, and carry unfinished gigs forward.",
    features: [
      {
        id: "monthly-and-year-recaps",
        title: "Full Monthly & Year Recaps",
        badge: "New",
        summary: "Get a one-time closeable recap card for each new month and year, tap to view full cashflow and category breakdowns, and expand Gigs Done, Most Visited, and Peak Spending Day.",
        details: "Revisit anytime from your Dashboard cards or Yearly Overview.",
        tab: "home",
        targetSelector: "[data-guide-target='overview']",
      },
      {
        id: "day-grouped-history-and-expenses-shortcut",
        title: "Day-Grouped History & Direct Expenses Button",
        badge: "Improved",
        summary: "Jump straight into Transaction History from Expenses, scan day-grouped entries with an Adjustments filter pill, and edit notes in Manage Ledger.",
        tab: "expenses",
        targetSelector: "[data-guide-target='recent-expenses']",
      },
      {
        id: "safe-wallet-reassignment-and-archive",
        title: "Safe Wallet Switching & Guided Archival",
        badge: "Improved",
        summary: "Change the payment wallet on expenses, bills, and inflows cleanly—and reassign linked items in one step when archiving a wallet.",
        tab: "wallets",
        targetSelector: "#wallets-total",
      },
      {
        id: "gigs-carryover-reminders-and-cleaner-ui",
        title: "Gigs Carryover, Due-Bill Reminders & Cleaner Screens",
        badge: "New",
        summary: "Unfinished Gigs & Tasks carry forward each month while completed ones stay in their done month, plus opt-in due-bill reminders and decluttered Settings.",
        tab: "operations",
        opsTab: "gigs",
        targetSelector: "[data-guide-target='add']",
      },
    ],
  },
  {
    id: "2026-12-27-budgets-splits-loan-schedules-wallet-history",
    date: "Dec 27, 2026",
    title: "Category Budgets, Split Expenses, Loan Schedules & Wallet History",
    subtitle: "Set monthly category limits, split reimbursable expenses, customize per-month loan statements, log wallet balance adjustments, and filter Transaction History by wallet.",
    features: [
      {
        id: "monthly-category-budgets",
        title: "Monthly Category Budgets",
        badge: "New",
        summary: "Set optional monthly caps per spending category with soft 80% and over-limit indicators in Expenses, Transaction History, and Budget Plan.",
        tab: "expenses",
        targetSelector: "[data-guide-screen='expenses']",
      },
      {
        id: "split-expenses-and-loan-schedules",
        title: "Split Expenses & Per-Month Loan Schedules",
        badge: "New",
        summary: "Mark part of any expense as reimbursable to auto-track a linked Inflow, and edit individual monthly statement amounts for variable loans like Shopee or TikTok PayLater.",
        tab: "operations",
        opsTab: "bills",
        targetSelector: "[data-guide-target='add']",
      },
      {
        id: "wallet-adjustment-history-and-filter",
        title: "Wallet Adjustment Logging & History Filter",
        badge: "New",
        summary: "Editing a wallet balance now previews the difference and can log untracked spending or added cash directly to Transaction History—plus filter History by any wallet.",
        details: "Tap any wallet card to edit its balance, check the difference preview, or jump straight to that wallet's History.",
        tab: "wallets",
        targetSelector: "#wallets-total",
      },
      {
        id: "in-app-feedback-and-help",
        title: "In-App Feedback & Quick Help",
        badge: "New",
        summary: "Share feature suggestions, report issues with optional safe device info, or browse quick answers anytime from Account → Feedback & Help.",
        tab: "account",
        targetSelector: "[data-guide-screen='account']",
      },
    ],
  },
  {
    id: "2026-12-23-local-mode-csv-gig-links-offline",
    date: "Dec 23, 2026",
    title: "Local Mode, Bank CSV Import, Linked Gigs & Smart Auto-Distribute",
    subtitle: "Try Finance Tracker without signing in, import bank/e-wallet CSV statements, link Gigs directly to Inflows, top up budgets smarter, and launch faster offline.",
    features: [
      {
        id: "csv-statement-import",
        title: "Bank & E-Wallet CSV Statement Import",
        badge: "New",
        summary: "Import downloaded CSV statements from banks or e-wallets right in Expenses (or Settings → Cloud Sync) with automatic duplicate checks and category mapping.",
        details: "Everything parses locally on your device—preview, edit, or skip rows before applying them to your chosen wallet.",
        tab: "expenses",
        targetSelector: "[data-guide-screen='expenses']",
      },
      {
        id: "gig-inflow-linking",
        title: "Link Gigs & Tasks to Inflows",
        badge: "New",
        summary: "Create a linked Inflow right when adding a Gig, or connect existing gigs and inflows to see payment status and work status side by side.",
        tab: "operations",
        opsTab: "gigs",
        targetSelector: "[data-guide-target='add']",
      },
      {
        id: "smart-balance-auto-distribute",
        title: "Balance-Aware Auto-Distribute",
        badge: "Improved",
        summary: "Auto-Distribute now checks your current wallet balances and tops up only what each category still needs—respecting reserved Savings.",
        details: "You can switch between smart top-up mode and full target amounts anytime inside Budget Plan.",
        tab: "home",
        targetSelector: "#dashboard-hero",
      },
      {
        id: "local-mode-and-offline-pwa",
        title: "Try Without Signing In, Offline PWA & Cleaner Account",
        badge: "New",
        summary: "New users can explore in private Local Mode on this device and safely move data to Google Sign-In later. App assets cache for offline launch, and all import/export tools now live cleanly in Settings → Cloud Sync.",
        tab: "account",
        targetSelector: "[data-guide-target='settings']",
      },
    ],
  },
  {
    id: "2026-12-22-analytics-final-pay-reminders",
    date: "Dec 22, 2026",
    title: "Category Breakdown, Debt Period Views & Calendar Reminders",
    subtitle: "Inspect spending by category inside Transaction History, view debt by Month/Year/Overall, close partial final-pay salaries, and export calendar reminders.",
    features: [
      {
        id: "history-category-breakdown",
        title: "Spending by Category in Transaction History",
        badge: "New",
        summary: "Open Transaction History and tap By category to see where your money goes—and tap any category to filter the list.",
        details: "Internal wallet transfers stay excluded from spending totals so category shares stay accurate.",
        tab: "home",
        targetSelector: "#dashboard-hero",
      },
      {
        id: "debt-period-breakdown",
        title: "Month, Year & Overall Debt Views",
        badge: "New",
        summary: "Open Runway → Debt to compare installment commitments due this month, this year, and overall—including upcoming installment plans.",
        tab: "home",
        targetSelector: "#dashboard-hero",
      },
      {
        id: "final-pay-partial-done",
        title: "Final-Pay Partial Completion & Calendar Reminders",
        badge: "Improved",
        summary: "Record a prorated final salary and mark it done in one tap without crediting the unpaid remainder, and export due-bill or inflow reminders (.ics) to Apple or Google Calendar.",
        tab: "operations",
        opsTab: "inflows",
        targetSelector: "[data-guide-target='filters']",
      },
    ],
  },
  {
    id: "2026-12-22-shortcut-currency-onboarding",
    date: "Dec 22, 2026",
    title: "Updated iPhone Shortcut, 10 Currencies & Setup Balances",
    subtitle: "Install the new 3-in-1 Apple Shortcut, switch display currencies globally, and enter starting wallet balances during setup.",
    features: [
      {
        id: "updated-apple-shortcut",
        title: "New 3-in-1 iPhone Shortcut — Update Available",
        badge: "New",
        summary: "We created a new Apple Shortcut supporting Expense, Transfer, and Add Money right from Back Tap, Action Button, or Control Center.",
        details: "Open Settings → General → Quick Expense (or tap the banner in Expenses) and tap Update shortcut to install the latest version. Your existing private key keeps working.",
        tab: "expenses",
        targetSelector: "[data-guide-screen='expenses']",
      },
      {
        id: "global-currency-selector",
        title: "10 Display Currencies & Locale Formatting",
        badge: "New",
        summary: "Use Finance Tracker in PHP, USD, EUR, GBP, JPY, SGD, AUD, CAD, KRW, or INR across every screen, summary, and export.",
        details: "Switch your currency anytime in Settings → General → Display Currency. Formatting updates instantly without altering or converting your saved amounts.",
        tab: "account",
        targetSelector: "[data-guide-screen='account']",
      },
      {
        id: "bills-and-income-navigation",
        title: "Bills & Income Navigation + Starting Balances",
        badge: "Improved",
        summary: "Operations is now clearly labeled Bills & Income, and first-time setup lets you enter your real bank, e-wallet, and cash balances right away.",
        tab: "operations",
        opsTab: "bills",
        targetSelector: "[data-guide-target='add']",
      },
    ],
  },
  {
    id: "2026-12-17-sinking-funds-notes-goals",
    date: "Dec 17, 2026",
    title: "Sinking Funds, Multi-Goals & Import from Notes",
    subtitle: "Track sinking-fund commitments toward goals, import Apple Notes step by step, and set Savings per wallet.",
    features: [
      {
        id: "sinking-funds-multi-goals",
        title: "Sinking Fund Goals & Multiple Goals",
        badge: "New",
        summary: "Add multiple goals, sub-goal checklists, and track progress from a wallet, Sinking Fund commitments, or your own manual amount.",
        details: "Open any goal or tap + Add goal to pick Whole wallet balance, Savings only, Sinking fund (linked to 1 or more Commitments), or Manual amount (with quick + Add deposit).",
        tab: "home",
        targetSelector: "#dashboard-goals",
      },
      {
        id: "import-from-notes",
        title: "Import from Notes (AI + Offline)",
        badge: "New",
        summary: "Paste commitments, expenses, or balances from Apple Notes or Google Keep and configure each item step by step.",
        details: "You can edit any field, delete items you already added, and review an Overview before importing. Also available during First Setup, Account, and Settings.",
        tab: "operations",
        opsTab: "bills",
        targetSelector: "[data-update-target='notes-import'], [data-guide-target='add']",
      },
      {
        id: "wallet-savings-toggle",
        title: "Per-Wallet Savings Controls",
        badge: "Improved",
        summary: "Total Wallet Balance now sits at the top, and you can toggle 'Use this wallet for Savings' directly when adding or editing a wallet.",
        details: "New accounts enable Savings on 1 wallet by default, and existing reserved Savings remain safely protected before turning a wallet off.",
        tab: "wallets",
        targetSelector: "#wallets-total",
      },
      {
        id: "direct-quick-add",
        title: "Direct Quick Add & Budget Plan",
        badge: "Improved",
        summary: "Tap the floating + button on mobile or desktop to open Expense, Transfer, Commitment, Inflow, or Budget Plan directly over any tab.",
        tab: "home",
        targetSelector: "[data-guide-target='quick-actions']",
      },
    ],
  },
];

export const LATEST_RELEASE: ReleaseUpdate = RELEASE_UPDATES[0];

const seenReleaseKey = (subject?: string | null) =>
  `ft_seen_release_v1_${subject && subject.trim() ? subject.trim() : "default"}`;

export function readSeenReleaseId(subject?: string | null): string | null {
  try {
    return localStorage.getItem(seenReleaseKey(subject));
  } catch {
    return null;
  }
}

export function markReleaseSeen(releaseId: string, subject?: string | null): void {
  try {
    localStorage.setItem(seenReleaseKey(subject), releaseId);
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

export function hasUnseenReleaseUpdate(subject?: string | null): boolean {
  return readSeenReleaseId(subject) !== LATEST_RELEASE.id;
}
