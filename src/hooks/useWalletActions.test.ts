import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useWalletActions } from "./useWalletActions";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import { buildTransactionHistory } from "../utils/transactionHistory";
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
});
