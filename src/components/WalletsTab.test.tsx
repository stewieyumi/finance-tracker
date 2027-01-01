import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import React from "react";
import { WalletsTab } from "./WalletsTab";
import type { UnifiedFinanceData } from "../types/finance";

const makeData = (overrides: Partial<UnifiedFinanceData> = {}): UnifiedFinanceData => ({
  wallets: {
    w_del: 1500,
    w_fallback: 2500,
    w_other: 500,
  },
  library: {
    bills: [
      { id: "b_del", name: "Electric", amount: 300, dueDay: "10", type: "Bill", wallet: "w_del" },
      { id: "b_other", name: "Gym", amount: 400, dueDay: "15", type: "Bill", wallet: "w_other" },
    ],
    receivables: [
      { id: "r_del", name: "Invoice A", amount: 1000, frequency: "Monthly", wallet: "w_del" },
      { id: "r_other", name: "Invoice B", amount: 2000, frequency: "Monthly", wallet: "w_other" },
    ],
    shoots: [],
    expenses: [
      { id: "e_del", merchant: "Groceries", amount: 150, category: "Food & Dining", wallet: "w_del", date: "2026-09-01" },
      { id: "e_other", merchant: "Gas", amount: 250, category: "Transport", wallet: "w_other", date: "2026-09-02" },
    ],
    manualTransactions: [
      { id: "mt_1", title: "Manual Entry", amount: 500, date: "2026-09-05", type: "expense", wallet: "w_del", createdAt: 1 },
    ],
  },
  logs: {},
  settings: {
    customWallets: [
      { id: "w_del", label: "Delete Me", color: "text-rose-400" },
      { id: "w_fallback", label: "Fallback Wallet", color: "text-emerald-400" },
      { id: "w_other", label: "Other Wallet", color: "text-blue-400" },
    ],
    milestoneWallet: "w_del",
    livingWallet: "w_del",
    savingsWallet: "w_del",
    transitWallet: "w_del",
    defaultWallet: "w_del",
    expenseWallets: {
      "Food & Dining": "w_del",
      Transport: "w_other",
    },
  } as any,
  paydaySplitExecutions: [
    {
      id: "pd_1",
      date: "2026-09-15",
      timestamp: 100,
      allocations: { w_del: 1000, w_fallback: 500 },
      billContributions: [],
    },
  ],
  updatedAt: 0,
  ...overrides,
});

it("opens Transfer from the wallet summary without changing balances", () => {
  const onTransfer = vi.fn();
  const setGlobalData = vi.fn();
  const onCommit = vi.fn();
  const onIncrement = vi.fn();
  render(<WalletsTab globalData={makeData()} setGlobalData={setGlobalData}
    onCommit={onCommit} onIncrement={onIncrement} onTransfer={onTransfer} />);
  fireEvent.click(screen.getByRole("button", { name: "Transfer" }));
  expect(onTransfer).toHaveBeenCalledOnce();
  expect(setGlobalData).not.toHaveBeenCalled();
  expect(onCommit).not.toHaveBeenCalled();
  expect(onIncrement).not.toHaveBeenCalled();
});

it("explains why Transfer is unavailable with only one wallet", () => {
  const data = makeData();
  data.settings = { ...data.settings, customWallets: data.settings?.customWallets?.slice(0, 1) };
  const onTransfer = vi.fn();
  render(<WalletsTab globalData={data} setGlobalData={vi.fn()}
    onCommit={vi.fn()} onIncrement={vi.fn()} onTransfer={onTransfer} />);
  const button = screen.getByRole("button", { name: "Transfer" });
  expect(button).toBeDisabled();
  expect(screen.getByText("Add another wallet to enable transfers.")).toBeInTheDocument();
  fireEvent.click(button);
  expect(onTransfer).not.toHaveBeenCalled();
});

describe("WalletsTab archival", () => {
  beforeEach(() => vi.restoreAllMocks());

  const renderWallets = (globalData: UnifiedFinanceData, setGlobalData = vi.fn()) => {
    const view = render(<WalletsTab globalData={globalData} setGlobalData={setGlobalData}
      onCommit={vi.fn()} onIncrement={vi.fn()} />);
    return { ...view, setGlobalData };
  };

  it("blocks archiving a wallet with money and offers Reassign & Archive when a zero-balance wallet is in use", () => {
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    const { setGlobalData, unmount } = renderWallets(makeData());
    fireEvent.click(screen.getByRole("button", { name: "Archive Delete Me account" }));
    expect(alert).toHaveBeenLastCalledWith("Bring this wallet to zero before archiving it.");
    expect(setGlobalData).not.toHaveBeenCalled();
    unmount();

    const data = makeData();
    data.wallets.w_del = 0;
    const next = renderWallets(data);
    fireEvent.click(screen.getByRole("button", { name: "Archive Delete Me account" }));
    expect(screen.getByRole("dialog", { name: "Reassign and archive wallet" })).toBeInTheDocument();
    expect(next.setGlobalData).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Replacement wallet"), { target: { value: "w_fallback" } });
    fireEvent.click(screen.getByRole("button", { name: /Move & Archive/i }));
    expect(next.setGlobalData).toHaveBeenCalledTimes(1);

    const updater = next.setGlobalData.mock.calls[0][0];
    const archived = updater(data) as UnifiedFinanceData;
    expect(archived.settings?.customWallets?.map(w => w.id)).toEqual(["w_fallback", "w_other"]);
    expect(archived.settings?.archivedWallets?.map(w => w.id)).toEqual(["w_del"]);
    expect(archived.settings?.defaultWallet).toBe("w_fallback");
    expect(archived.settings?.expenseWallets?.["Food & Dining"]).toBe("w_fallback");
    expect(archived.library.bills.find(b => b.id === "b_del")?.wallet).toBe("w_fallback");
    expect(archived.library.receivables.find(r => r.id === "r_del")?.wallet).toBe("w_fallback");
    // Historical expenses, manual transactions, logs, and payday splits remain untouched
    expect(archived.library.expenses).toBe(data.library.expenses);
    expect(archived.library.manualTransactions).toBe(data.library.manualTransactions);
    expect(archived.logs).toBe(data.logs);
    expect(archived.paydaySplitExecutions).toBe(data.paydaySplitExecutions);
  });

  it.each(["transferFromWallet", "transferToWallet"] as const)("reassigns %s cleanly when archiving a zero-balance wallet", preference => {
    const data = makeData();
    data.wallets.w_del = 0;
    data.library.bills = [];
    data.library.receivables = [];
    data.settings = { customWallets: data.settings?.customWallets, [preference]: "w_del" };
    const { setGlobalData } = renderWallets(data);
    fireEvent.click(screen.getByRole("button", { name: "Archive Delete Me account" }));
    expect(screen.getByRole("dialog", { name: "Reassign and archive wallet" })).toBeInTheDocument();
    expect(setGlobalData).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Move & Archive/i }));
    const archived = setGlobalData.mock.calls[0][0](data) as UnifiedFinanceData;
    expect(archived.settings?.[preference]).toBe("w_fallback");
    expect(archived.settings?.archivedWallets?.map(w => w.id)).toEqual(["w_del"]);
  });

  it("archives and restores without rewriting historical records or changing total cash", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const data = makeData();
    data.wallets.w_del = 0;
    data.library.bills = data.library.bills.filter(bill => bill.wallet !== "w_del");
    data.library.receivables = data.library.receivables.filter(receivable => receivable.wallet !== "w_del");
    data.settings = { customWallets: data.settings?.customWallets };
    const { setGlobalData, rerender } = renderWallets(data);

    fireEvent.click(screen.getByRole("button", { name: "Archive Delete Me account" }));
    expect(confirm).toHaveBeenCalled();
    const archive = setGlobalData.mock.calls[0][0];
    const archived = archive(data) as UnifiedFinanceData;
    expect(archive({ ...data, wallets: { ...data.wallets, w_del: 1 } }).wallets.w_del).toBe(1);
    expect(archived.wallets).toEqual({ w_del: 0, w_fallback: 2500, w_other: 500 });
    expect(archived.library).toBe(data.library);
    expect(archived.logs).toBe(data.logs);
    expect(archived.paydaySplitExecutions).toBe(data.paydaySplitExecutions);
    expect(archived.settings?.archivedWallets?.[0].id).toBe("w_del");

    rerender(<WalletsTab globalData={archived} setGlobalData={setGlobalData}
      onCommit={vi.fn()} onIncrement={vi.fn()} />);
    fireEvent.click(screen.getByText("Archived wallets"));
    fireEvent.click(screen.getByRole("button", { name: "Restore Delete Me" }));
    const restored = setGlobalData.mock.calls[1][0](archived) as UnifiedFinanceData;
    expect(restored.wallets).toEqual(data.wallets);
    expect(restored.settings?.customWallets).toContainEqual(data.settings.customWallets?.[0]);
    expect(restored.settings?.archivedWallets).toEqual([]);
  });

  it("rejects archiving a wallet with invalid balance (null, NaN, malformed string)", () => {
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    const data = makeData();
    data.library.bills = [];
    data.library.receivables = [];
    data.settings = { customWallets: data.settings?.customWallets };

    // null balance
    (data.wallets as any).w_del = null;
    const { setGlobalData: set1, unmount: u1 } = renderWallets(data);
    fireEvent.click(screen.getByRole("button", { name: "Archive Delete Me account" }));
    expect(alert).toHaveBeenCalledWith("Cannot archive wallet with an invalid or corrupted balance. Repair the balance first.");
    expect(set1).not.toHaveBeenCalled();
    u1();

    // NaN balance
    (data.wallets as any).w_del = NaN;
    const { setGlobalData: set2, unmount: u2 } = renderWallets(data);
    fireEvent.click(screen.getByRole("button", { name: "Archive Delete Me account" }));
    expect(alert).toHaveBeenCalledWith("Cannot archive wallet with an invalid or corrupted balance. Repair the balance first.");
    expect(set2).not.toHaveBeenCalled();
    u2();

    // malformed string balance
    (data.wallets as any).w_del = "corrupted";
    const { setGlobalData: set3, unmount: u3 } = renderWallets(data);
    fireEvent.click(screen.getByRole("button", { name: "Archive Delete Me account" }));
    expect(alert).toHaveBeenCalledWith("Cannot archive wallet with an invalid or corrupted balance. Repair the balance first.");
    expect(set3).not.toHaveBeenCalled();
    u3();
  });

  it("permits archiving a wallet with absent balance or valid numeric zero string", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const data = makeData();
    delete (data.wallets as any).w_del; // absent balance
    data.library.bills = [];
    data.library.receivables = [];
    data.settings = { customWallets: data.settings?.customWallets };
    const { setGlobalData } = renderWallets(data);

    fireEvent.click(screen.getByRole("button", { name: "Archive Delete Me account" }));
    expect(confirm).toHaveBeenCalled();
    const updater = setGlobalData.mock.calls[0][0];
    const archived = updater(data);
    expect(archived.settings?.archivedWallets?.[0]?.id).toBe("w_del");
    // Absent balance is not modified
    expect(archived.wallets.w_del).toBeUndefined();
  });
});

it("offers the next expense step only before a first expense and only navigates when chosen", () => {
  const data = makeData(); data.library.expenses = [];
  const onNavigateToExpenses = vi.fn(); const setGlobalData = vi.fn(); const onCommit = vi.fn(); const onIncrement = vi.fn();
  const props = { globalData: data, setGlobalData, onCommit, onIncrement, onNavigateToExpenses };
  const { rerender } = render(<WalletsTab {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Record your first expense" }));
  expect(onNavigateToExpenses).toHaveBeenCalledOnce();
  expect(setGlobalData).not.toHaveBeenCalled(); expect(onCommit).not.toHaveBeenCalled(); expect(onIncrement).not.toHaveBeenCalled();
  rerender(<WalletsTab {...props} globalData={makeData()} />);
  expect(screen.queryByRole("button", { name: "Record your first expense" })).not.toBeInTheDocument();
});

it("opens the existing balance editor before suggesting a first expense when active wallets have no funds", () => {
  const data = makeData(); data.library.expenses = [];
  data.wallets = { w_del: 0, w_fallback: 0, w_other: 0, old: 9000 };
  data.settings = { ...data.settings, archivedWallets: [{ id: "old", label: "Archived" }] };
  const onCommit = vi.fn(); const setGlobalData = vi.fn(); const onNavigateToExpenses = vi.fn();
  const props = { globalData: data, setGlobalData, onCommit, onIncrement: vi.fn(), onNavigateToExpenses };
  const { rerender } = render(<WalletsTab {...props} />);
  expect(screen.queryByRole("button", { name: "Record your first expense" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Set starting balance" }));
  expect(screen.getByRole("spinbutton", { name: "Balance" })).toHaveFocus();
  expect(onCommit).not.toHaveBeenCalled(); expect(setGlobalData).not.toHaveBeenCalled(); expect(onNavigateToExpenses).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Close balance editor" }));
  // A funded wallet is usable even if another wallet makes the combined total negative.
  rerender(<WalletsTab {...props} globalData={{ ...data, wallets: { w_del: 100, w_fallback: -500, w_other: 0, old: 0 } }} />);
  fireEvent.click(screen.getByRole("button", { name: "Record your first expense" }));
  expect(onNavigateToExpenses).toHaveBeenCalledOnce(); expect(onCommit).not.toHaveBeenCalled(); expect(setGlobalData).not.toHaveBeenCalled();
});

it("offers wallet creation if there is no balance row to open", () => {
  const data = makeData(); data.library = { bills: [], receivables: [], shoots: [], expenses: [] };
  data.wallets = {}; data.settings = { ...data.settings, customWallets: [] };
  const setGlobalData = vi.fn();
  render(<WalletsTab globalData={data} setGlobalData={setGlobalData} onCommit={vi.fn()} onIncrement={vi.fn()} onNavigateToExpenses={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Add your first wallet" }));
  expect(screen.getByRole("form", { name: "Add wallet" })).toBeVisible(); expect(setGlobalData).not.toHaveBeenCalled();
});

it("requires releasing Savings before archiving a wallet whose balance fell to zero", () => {
  const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
  const data = makeData(); data.wallets.w_del = 0; data.settings!.walletSavings = { w_del: 100 };
  const setGlobalData = vi.fn();
  render(<WalletsTab globalData={data} setGlobalData={setGlobalData} onCommit={vi.fn()} onIncrement={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Archive Delete Me account" }));
  expect(alert).toHaveBeenCalledWith("Release this wallet’s savings before archiving it.");
  expect(setGlobalData).not.toHaveBeenCalled(); alert.mockRestore();
});

it("keeps the total, savings and Transfer above wallet cards and Account Management", () => {
  render(<WalletsTab globalData={makeData()} setGlobalData={vi.fn()} onCommit={vi.fn()} onIncrement={vi.fn()} onTransfer={vi.fn()} />);
  const total = screen.getByRole("region", { name: "Total Wallet Balance" });
  const cards = screen.getByRole("region", { name: "Wallet cards" });
  const management = screen.getByRole("heading", { name: "Account Management" });
  expect(total.compareDocumentPosition(cards) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(total.compareDocumentPosition(management) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(total).toHaveTextContent("₱4,500.00");
  expect(total).toHaveTextContent("Available to spend");
});

it("lets users mark a wallet for Savings when adding or editing and locks disabling while savings are reserved", () => {
  const data = makeData();
  data.settings = {
    ...data.settings,
    savingsWalletIds: ["w_fallback"],
    walletSavings: { w_fallback: 500 },
  };
  const setGlobalData = vi.fn();
  render(<WalletsTab globalData={data} setGlobalData={setGlobalData} onCommit={vi.fn()} onIncrement={vi.fn()} />);

  // Add a new account with Use this wallet for Savings checked
  fireEvent.click(screen.getByRole("button", { name: /add new account/i }));
  fireEvent.change(screen.getByLabelText("Account Name"), { target: { value: "GoTyme Stash" } });
  const addSavingsCheckbox = screen.getByRole("checkbox", { name: /use this wallet for savings/i });
  expect(addSavingsCheckbox).not.toBeChecked();
  fireEvent.click(addSavingsCheckbox);
  fireEvent.click(screen.getByRole("button", { name: /save account/i }));

  const addUpdater = setGlobalData.mock.calls[0][0];
  const afterAdd = addUpdater(data) as UnifiedFinanceData;
  const created = afterAdd.settings?.customWallets?.find(w => w.label === "GoTyme Stash");
  expect(created).toBeDefined();
  expect(afterAdd.settings?.savingsWalletIds).toContain(created!.id);
  expect(afterAdd.settings?.savingsWalletIds).toContain("w_fallback");

  // Edit a wallet that currently holds reserved Savings -> checkbox is checked and locked
  fireEvent.click(screen.getByRole("button", { name: "Edit Fallback Wallet account" }));
  const editSavingsCheckbox = screen.getByRole("checkbox", { name: /use this wallet for savings/i });
  expect(editSavingsCheckbox).toBeChecked();
  expect(editSavingsCheckbox).toBeDisabled();
  expect(screen.getByText(/release this wallet’s savings in wallets before turning this off/i)).toBeInTheDocument();
});
