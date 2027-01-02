import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { MonthlyRecap } from "../utils/monthlyRecap";
import { RecapShareModal } from "./RecapShareModal";

const mockRecap: MonthlyRecap = {
  scope: "month",
  month: "December 2026",
  priorMonth: "November 2026",
  daysInMonth: 31,
  totalSpent: 15000,
  priorSpent: 18000,
  spendingDelta: -3000,
  spendingDeltaPercent: -17,
  dailyAverageSpent: 483.87,
  incomeReceived: 30000,
  priorIncome: 30000,
  incomeDeltaPercent: 0,
  netFlow: 15000,
  savingsRate: 50,
  billsSettled: 4,
  billsSettledTotal: 8000,
  settledBills: [],
  topCategory: { name: "Food & Dining", amount: 5200 },
  categories: [{ name: "Food & Dining", amount: 5200, percent: 35 }],
  expenseCount: 14,
  topExpenses: [],
  mostFrequentMerchant: { name: "Starbucks", count: 4, total: 880, visits: [] },
  frequentMerchants: [],
  busiestDay: { date: "2026-12-24", label: "Dec 24", amount: 3500 },
  busiestDayItems: [],
  topSpendingDays: [],
  incomeSources: [],
  walletOutflows: [{ walletId: "gcash", label: "GCash", amount: 9000, percent: 60 }],
  gigsCompleted: 2,
  completedGigTitles: ["Holiday Shoot"],
  completedGigs: [],
};

describe("RecapShareModal", () => {
  it("renders 9:16 preview, theme switcher, default hidden-amounts privacy toggle, and share actions", () => {
    render(<RecapShareModal isOpen recap={mockRecap} onClose={vi.fn()} />);

    const dialog = screen.getByRole("dialog", { name: "Share December 2026 Recap" });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByLabelText("December 2026 story card preview")).toBeInTheDocument();

    // Theme switches cleanly
    const sunsetBtn = screen.getByRole("button", { name: "Sunset" });
    fireEvent.click(sunsetBtn);
    expect(sunsetBtn).toHaveAttribute("aria-pressed", "true");

    // Amounts hidden by default for safe sharing, toggleable
    const privacyBtn = screen.getByRole("button", { name: /Amounts hidden/i });
    expect(privacyBtn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(privacyBtn);
    expect(screen.getByRole("button", { name: /Amounts shown/i })).toHaveAttribute("aria-pressed", "false");

    // Primary and secondary actions present
    expect(screen.getByRole("button", { name: /Share to Story/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Save PNG/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copy App Link/i })).toBeInTheDocument();
  });
});
