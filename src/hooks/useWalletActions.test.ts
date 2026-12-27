import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useWalletActions } from "./useWalletActions";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import { buildTransactionHistory } from "../utils/transactionHistory";
import { readBudgetSpending } from "../utils/budgeting";
import { applyLedgerDelete } from "../components/HistoricalLedgerModal";
import { UnifiedFinanceData } from "../types/finance";

describe("useWalletActions", () => {
  it("commits wallet balance via commitTransition when provided", () => {
    let state: UnifiedFinanceData = {
      ...INITIAL_UNIFIED_DATA,
      wallets: { main: 100, savings: 50 },
    };

    const commitTransition = vi.fn((transition) => {
      const res = transition(state);
      if (res.ok) state = res.data;
      return res;
    });

    const { result } = renderHook(() =>
      useWalletActions({ commitTransition })
    );

    act(() => {
      result.current.commitWallet("main", 250.75);
    });

    expect(commitTransition).toHaveBeenCalledTimes(1);
    expect(state.wallets.main).toBe(250.75);
    expect(state.library.manualTransactions ?? []).toHaveLength(0);
  });

  it("increments wallet balance using exact arithmetic and records an income entry in Transaction History", () => {
    let state: UnifiedFinanceData = {
      ...INITIAL_UNIFIED_DATA,
      wallets: { main: 100.5, savings: 50 },
    };

    const commitTransition = vi.fn((transition) => {
      const res = transition(state);
      if (res.ok) state = res.data;
      return res;
    });

    const { result } = renderHook(() =>
      useWalletActions({ commitTransition })
    );

    act(() => {
      result.current.incrementWallet("main", 500, { title: "GCash cash-in", date: "2026-12-15" });
    });

    expect(commitTransition).toHaveBeenCalledTimes(1);
    expect(state.wallets.main).toBe(600.5);
    expect(state.library.manualTransactions).toHaveLength(1);
    expect(state.library.manualTransactions?.[0]).toMatchObject({
      title: "GCash cash-in",
      amount: 500,
      type: "income",
      wallet: "main",
      date: "2026-12-15",
      postingMode: "wallet",
    });

    const history = buildTransactionHistory(state);
    expect(history[0]).toMatchObject({
      title: "GCash cash-in",
      amount: 500,
      type: "inflow",
      wallet: "main",
      date: "2026-12-15",
    });
  });

  it("defaults Quick Add Income title and leaves History untouched when increment fails validation", () => {
    let state: UnifiedFinanceData = {
      ...INITIAL_UNIFIED_DATA,
      wallets: { main: 100 },
    };
    const commitTransition = vi.fn((transition) => {
      const res = transition(state);
      if (res.ok) state = res.data;
      return res;
    });
    const { result } = renderHook(() => useWalletActions({ commitTransition }));

    act(() => {
      const rejected = result.current.incrementWallet("main", -50);
      expect(rejected).toMatchObject({ ok: false });
    });
    expect(state.wallets.main).toBe(100);
    expect(state.library.manualTransactions ?? []).toHaveLength(0);

    act(() => {
      result.current.incrementWallet("main", 250);
    });
    expect(state.wallets.main).toBe(350);
    expect(state.library.manualTransactions?.[0]).toMatchObject({
      title: "Quick Add Money",
      amount: 250,
      type: "income",
      wallet: "main",
      postingMode: "wallet",
    });
  });

  it("falls back to setGlobalData if commitTransition is not provided", () => {
    const setGlobalData = vi.fn();
    const { result } = renderHook(() =>
      useWalletActions({ setGlobalData })
    );

    act(() => {
      result.current.commitWallet("savings", 300);
    });

    expect(setGlobalData).toHaveBeenCalledTimes(1);
    const updater = setGlobalData.mock.calls[0][0];
    const next = updater({
      ...INITIAL_UNIFIED_DATA,
      wallets: { main: 100, savings: 50 },
    });
    expect(next.wallets.savings).toBe(300);
  });

  it("logs balance decreases as untracked spending in History & Budget and reverses cleanly on ledger delete", () => {
    let state: UnifiedFinanceData = {
      ...INITIAL_UNIFIED_DATA,
      wallets: { main: 2500 },
    };
    const commitTransition = vi.fn((transition) => {
      const res = transition(state);
      if (res.ok) state = res.data;
      return res;
    });
    const { result } = renderHook(() => useWalletActions({ commitTransition }));

    act(() => {
      const outcome = result.current.commitWallet("main", 2150.25, {
        logAdjustment: true,
        expectedBalance: 2500,
        title: "Forgotten snacks",
        date: "2026-12-20",
      });
      expect(outcome).toMatchObject({ ok: true });
    });

    expect(state.wallets.main).toBe(2150.25);
    expect(state.library.manualTransactions).toHaveLength(1);
    const entry = state.library.manualTransactions![0];
    expect(entry).toMatchObject({
      title: "Forgotten snacks",
      amount: 349.75,
      type: "expense",
      wallet: "main",
      category: "Other",
      date: "2026-12-20",
      postingMode: "wallet",
    });

    const history = buildTransactionHistory(state);
    expect(history[0]).toMatchObject({
      title: "Forgotten snacks",
      amount: -349.75,
      type: "expense",
      wallet: "main",
      category: "Other",
      date: "2026-12-20",
    });

    const spending = readBudgetSpending(state, "December 2026");
    expect(spending.spent).toBe(349.75);
    expect(spending.byCategory.Other).toBe(349.75);

    const deleted = applyLedgerDelete(state, { id: entry.id, expectedTx: entry });
    expect(deleted.ok).toBe(true);
    expect(deleted.data.wallets.main).toBe(2500);
    expect(deleted.data.library.manualTransactions).toHaveLength(0);
  });

  it("logs balance increases as income without inflating spending, skips zero deltas, and guards stale balances", () => {
    let state: UnifiedFinanceData = {
      ...INITIAL_UNIFIED_DATA,
      wallets: { main: 1000 },
    };
    const commitTransition = vi.fn((transition) => {
      const res = transition(state);
      if (res.ok) state = res.data;
      return res;
    });
    const { result } = renderHook(() => useWalletActions({ commitTransition }));

    act(() => {
      const stale = result.current.commitWallet("main", 1150, {
        logAdjustment: true,
        expectedBalance: 900,
      });
      expect(stale).toMatchObject({ ok: false });
    });
    expect(state.wallets.main).toBe(1000);
    expect(state.library.manualTransactions ?? []).toHaveLength(0);

    act(() => {
      const unchanged = result.current.commitWallet("main", 1000, {
        logAdjustment: true,
        expectedBalance: 1000,
      });
      expect(unchanged).toMatchObject({ ok: true });
    });
    expect(state.library.manualTransactions ?? []).toHaveLength(0);

    act(() => {
      const inc = result.current.commitWallet("main", 1150.5, {
        logAdjustment: true,
        expectedBalance: 1000,
        date: "2026-12-21",
      });
      expect(inc).toMatchObject({ ok: true });
    });

    expect(state.wallets.main).toBe(1150.5);
    expect(state.library.manualTransactions).toHaveLength(1);
    expect(state.library.manualTransactions?.[0]).toMatchObject({
      title: "Balance Adjustment (Added)",
      amount: 150.5,
      type: "income",
      wallet: "main",
      category: "Income",
      date: "2026-12-21",
      postingMode: "wallet",
    });
    expect(readBudgetSpending(state, "December 2026").spent).toBe(0);
  });

  it("applies a custom spending category when logging a balance decrease adjustment", () => {
    let state: UnifiedFinanceData = {
      ...INITIAL_UNIFIED_DATA,
      wallets: { main: 1200 },
    };
    const commitTransition = vi.fn((transition) => {
      const res = transition(state);
      if (res.ok) state = res.data;
      return res;
    });
    const { result } = renderHook(() => useWalletActions({ commitTransition }));

    act(() => {
      const outcome = result.current.commitWallet("main", 950, {
        logAdjustment: true,
        expectedBalance: 1200,
        category: "Food & Dining",
        title: "Lunch & merienda",
        date: "2026-12-22",
      });
      expect(outcome).toMatchObject({ ok: true });
    });

    expect(state.library.manualTransactions?.[0]).toMatchObject({
      title: "Lunch & merienda",
      amount: 250,
      type: "expense",
      category: "Food & Dining",
      postingMode: "wallet",
    });
    const spending = readBudgetSpending(state, "December 2026");
    expect(spending.byCategory["Food & Dining"]).toBe(250);
    expect(spending.byCategory.Other).toBe(0);
  });
});
