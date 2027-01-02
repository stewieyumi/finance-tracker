import React, { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { UnifiedFinanceData } from "../types/finance";
import { DailyHabitCard } from "./DailyHabitCard";

function makeData(): UnifiedFinanceData {
  return {
    schemaVersion: 2,
    updatedAt: 1000,
    wallets: { bpi: 20000 },
    settings: {
      defaultWallet: "bpi",
      customWallets: [{ id: "bpi", label: "BPI", color: "text-rose-400" }],
      archivedWallets: [],
    },
    library: {
      bills: [],
      receivables: [],
      shoots: [],
      expenses: [
        { id: "e1", merchant: "Coffee", amount: 120, category: "Food & Dining", wallet: "bpi", date: "2027-01-09" },
      ],
      manualTransactions: [],
    },
    logs: {},
  };
}

function Harness({ onNavigateToWallets = vi.fn() }: { onNavigateToWallets?: () => void }) {
  const [data, setData] = useState<UnifiedFinanceData>(makeData);
  const commitTransition = <T extends { ok: boolean; data: UnifiedFinanceData }>(
    fn: (prev: UnifiedFinanceData) => T
  ): T => {
    const result = fn(data);
    if (result.ok) setData(result.data);
    return result;
  };
  return (
    <DailyHabitCard
      globalData={data}
      totalLiquid={20000}
      commitTransition={commitTransition}
      onLogExpense={vi.fn()}
      onNavigateToWallets={onNavigateToWallets}
      referenceDate={new Date(2027, 0, 10, 12, 0, 0)}
    />
  );
}

describe("DailyHabitCard UI", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
      clear: () => { store.clear(); },
    });
  });

  it("lets the user log a No-spend day to extend their streak, undo it, and dismiss a smart tip", () => {
    render(<Harness />);

    expect(screen.getByText("1-day streak")).toBeTruthy();
    expect(screen.getByText("Check in today")).toBeTruthy();
    // Stage 1 is auto-expanded for beginners
    expect(screen.getByText(/Stage 1\/4 · Beginner/i)).toBeTruthy();

    // Tap No-spend day -> streak jumps to 2 days
    fireEvent.click(screen.getByRole("button", { name: /No-spend day/i }));
    expect(screen.getByText("2-day streak")).toBeTruthy();
    expect(screen.getByText("No-spend day saved")).toBeTruthy();

    // Undo no-spend check-in
    fireEvent.click(screen.getByRole("button", { name: /Undo no-spend day/i }));
    expect(screen.getByText("1-day streak")).toBeTruthy();

    // Smart tip for protecting savings is visible and dismissible
    expect(screen.getByRole("note", { name: "Helpful tip" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss tip" }));
    expect(screen.queryByRole("note", { name: "Helpful tip" })).toBeNull();
  });
});
