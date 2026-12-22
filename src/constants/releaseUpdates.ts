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
