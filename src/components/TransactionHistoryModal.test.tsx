import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import React from "react";
import * as csv from "../utils/transactionCsv";
import { TransactionHistoryModal } from "./TransactionHistoryModal";
import { TransactionHistoryItem, UnifiedFinanceData } from "../types/finance";

const mockTransactions: TransactionHistoryItem[] = [
  {
    id: "tx-1",
    title: "Client Payment",
    amount: 15000,
    date: "2026-09-15",
    type: "inflow",
    wallet: "main",
    category: "Salary"
  },
  {
    id: "tx-2",
    title: "Grocery Store",
    amount: -2500,
    date: "2026-09-10",
    type: "expense",
    wallet: "gcash",
    category: "Food & Dining"
  },
  {
    id: "tx-3",
    title: "Internet Bill",
    amount: -1800,
    date: "2026-08-20",
    type: "bill",
    wallet: "bpi",
    category: "Utilities"
  }
];

describe("TransactionHistoryModal", () => {
  const defaultProps = {
    isOpen: true,
    onClose: vi.fn(),
    transactions: mockTransactions,
    walletLabels: { main: "Main Account", gcash: "GCash Wallet", bpi: "BPI Savings" },
    formatDateTime: (d: string) => `Date: ${d}`,
    onOpenManualLedger: vi.fn()
  };

  it("does not render when isOpen is false", () => {
    const { container } = render(
      <TransactionHistoryModal {...defaultProps} isOpen={false} />
    );
    expect(container.firstChild).toBeNull();
  });

  it("moves keyboard focus into history and restores the opener on close", () => {
    const opener = document.createElement("button");
    opener.textContent = "View history";
    document.body.append(opener);
    opener.focus();
    const view = render(<TransactionHistoryModal {...defaultProps} />);
    try {
      expect(screen.getByRole("dialog", { name: "Transaction History" })).toHaveFocus();
      view.rerender(<TransactionHistoryModal {...defaultProps} isOpen={false} />);
      expect(opener).toHaveFocus();
    } finally {
      view.unmount();
      opener.remove();
    }
  });

  it("renders transactions and summary when isOpen is true", () => {
    render(<TransactionHistoryModal {...defaultProps} />);

    const list = screen.getByRole("region", { name: "History transactions" });
    expect(screen.getByText("Transaction History")).toBeInTheDocument();
    expect(within(list).getByText("Client Payment")).toBeInTheDocument();
    expect(within(list).getByText("Grocery Store")).toBeInTheDocument();
    expect(within(list).getByText("Internet Bill")).toBeInTheDocument();
    expect(within(list).getByText("Main Account")).toBeInTheDocument();
    expect(within(list).getByText("GCash Wallet")).toBeInTheDocument();
    expect(within(list).getByText("Date: 2026-09-15")).toBeInTheDocument();
  });

  it("calls onClose when the close button is clicked", () => {
    render(<TransactionHistoryModal {...defaultProps} />);

    const closeBtn = screen.getByLabelText("Close transaction history");
    fireEvent.click(closeBtn);
    expect(defaultProps.onClose).toHaveBeenCalled();
  });

  it("calls onOpenManualLedger when Manage Ledger is clicked", () => {
    render(<TransactionHistoryModal {...defaultProps} />);

    const manageBtn = screen.getByLabelText("Manage Ledger");
    fireEvent.click(manageBtn);
    expect(defaultProps.onOpenManualLedger).toHaveBeenCalled();
  });

  it("filters transactions by month", () => {
    render(<TransactionHistoryModal {...defaultProps} />);

    const monthSelect = screen.getByLabelText("Filter by month");
    // Select August 2026 ("2026-08")
    fireEvent.change(monthSelect, { target: { value: "2026-08" } });

    expect(screen.getByText("Internet Bill")).toBeInTheDocument();
    expect(screen.queryByText("Client Payment")).not.toBeInTheDocument();
    expect(screen.queryByText("Grocery Store")).not.toBeInTheDocument();
  });

  it("filters transactions by type", () => {
    render(<TransactionHistoryModal {...defaultProps} />);

    // Click "Inflows"
    fireEvent.click(screen.getByRole("button", { name: /Inflows/i }));
    expect(screen.getByText("Client Payment")).toBeInTheDocument();
    expect(screen.queryByText("Grocery Store")).not.toBeInTheDocument();
    expect(screen.queryByText("Internet Bill")).not.toBeInTheDocument();

    // Click "Expenses"
    fireEvent.click(screen.getByRole("button", { name: /Expenses/i }));
    expect(screen.getByText("Grocery Store")).toBeInTheDocument();
    expect(screen.queryByText("Client Payment")).not.toBeInTheDocument();
    expect(screen.queryByText("Internet Bill")).not.toBeInTheDocument();

    // Click "Bills"
    fireEvent.click(screen.getByRole("button", { name: /Bills/i }));
    expect(screen.getByText("Internet Bill")).toBeInTheDocument();
    expect(screen.queryByText("Client Payment")).not.toBeInTheDocument();
    expect(screen.queryByText("Grocery Store")).not.toBeInTheDocument();
  });

  it("filters transactions by search query", () => {
    render(<TransactionHistoryModal {...defaultProps} />);

    const searchInput = screen.getByPlaceholderText("Search description, category, wallet...");
    fireEvent.change(searchInput, { target: { value: "grocery" } });

    expect(screen.getByText("Grocery Store")).toBeInTheDocument();
    expect(screen.queryByText("Client Payment")).not.toBeInTheDocument();
    expect(screen.queryByText("Internet Bill")).not.toBeInTheDocument();
  });

  it("displays empty state and resets filters when clear button is clicked", () => {
    render(<TransactionHistoryModal {...defaultProps} />);

    const searchInput = screen.getByPlaceholderText("Search description, category, wallet...");
    fireEvent.change(searchInput, { target: { value: "nonexistent query" } });

    expect(screen.getByText("No transactions match your current filters.")).toBeInTheDocument();

    const clearBtn = screen.getByText("Clear all filters");
    fireEvent.click(clearBtn);

    expect(screen.getByText("Client Payment")).toBeInTheDocument();
    expect(screen.getByText("Grocery Store")).toBeInTheDocument();
  });

  it("supports bounded rendering and Load More for large transaction lists", () => {
    // Generate 65 mock transactions
    const largeList: TransactionHistoryItem[] = Array.from({ length: 65 }, (_, i) => ({
      id: `bulk-${i}`,
      loggedAt: new Date(Date.UTC(2026, 8, 1, 12, 0, 65 - i)).toISOString(),
      title: `Bulk Item ${i}`,
      amount: -100,
      date: "2026-09-01",
      type: "expense",
      wallet: "main"
    }));

    render(<TransactionHistoryModal {...defaultProps} transactions={largeList} />);

    // First page contains Bulk Item 0 to Bulk Item 49 (50 items)
    expect(screen.getByText("Bulk Item 0")).toBeInTheDocument();
    expect(screen.getByText("Bulk Item 49")).toBeInTheDocument();
    expect(screen.queryByText("Bulk Item 50")).not.toBeInTheDocument();

    // Click Load More
    const loadMoreBtn = screen.getByText(/Load More \(15 remaining\)/);
    fireEvent.click(loadMoreBtn);

    // Bulk Item 50 is now rendered
    expect(screen.getByText("Bulk Item 50")).toBeInTheDocument();
    expect(screen.getByText("Bulk Item 64")).toBeInTheDocument();
    expect(screen.getByText("Showing all 65 transactions")).toBeInTheDocument();
  });

  it("shows same-day records newest first without mutating input and includes known local times", () => {
    const records: TransactionHistoryItem[] = [
      { ...mockTransactions[1], id: "z-early", title: "Early purchase", loggedAt: new Date(2026, 8, 10, 9, 15).toISOString() },
      { ...mockTransactions[1], id: "a-late", title: "Late purchase", loggedAt: new Date(2026, 8, 10, 19, 30).toISOString() },
    ];
    Object.freeze(records);
    render(<TransactionHistoryModal {...defaultProps} transactions={records} formatDateTime={undefined} />);
    const titles = screen.getAllByText(/purchase/).map(el => el.textContent);
    expect(titles).toEqual(["Late purchase", "Early purchase"]);
    expect(screen.getByText("Sep 10, 2026 · 7:30 PM")).toBeInTheDocument();
    expect(records[0].title).toBe("Early purchase");
  });

  it("filters inclusive calendar dates together with type and search, then clears the range", () => {
    render(<TransactionHistoryModal {...defaultProps} />);
    fireEvent.click(screen.getByText("Date range"));
    fireEvent.change(screen.getByLabelText("From date"), { target: { value: "2026-09-10" } });
    fireEvent.change(screen.getByLabelText("To date"), { target: { value: "2026-09-15" } });
    expect(screen.getByText("Client Payment")).toBeInTheDocument();
    expect(screen.getByText("Grocery Store")).toBeInTheDocument();
    expect(screen.queryByText("Internet Bill")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Expenses/ }));
    fireEvent.change(screen.getByLabelText("Search transactions"), { target: { value: "gcash" } });
    expect(screen.getByText("Grocery Store")).toBeInTheDocument();
    expect(screen.queryByText("Client Payment")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "All dates" }));
    expect(screen.getByLabelText("From date")).toHaveValue("");
    expect(screen.getByText("Grocery Store")).toBeInTheDocument();
  });

  it("uses local transaction days at midnight, rather than the logging day or UTC prefix", () => {
    const records: TransactionHistoryItem[] = [
      { ...mockTransactions[0], title: "Local midnight", date: new Date(2026, 10, 6, 0, 5).toISOString() },
      { ...mockTransactions[1], title: "Backdated expense", date: "2026-11-05", loggedAt: new Date(2026, 10, 6, 12).toISOString() },
    ];
    render(<TransactionHistoryModal {...defaultProps} transactions={records} />);
    fireEvent.click(screen.getByText("Date range"));
    fireEvent.change(screen.getByLabelText("From date"), { target: { value: "2026-11-06" } });
    fireEvent.change(screen.getByLabelText("To date"), { target: { value: "2026-11-06" } });
    expect(screen.getByText("Local midnight")).toBeInTheDocument();
    expect(screen.queryByText("Backdated expense")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Filter by month"), { target: { value: "2026-11" } });
    expect(screen.getByLabelText("From date")).toHaveValue("");
    expect(screen.getByText("Backdated expense")).toBeInTheDocument();
  });

  it("explains a reversed range and lets Clear all filters recover", () => {
    render(<TransactionHistoryModal {...defaultProps} />);
    fireEvent.click(screen.getByText("Date range"));
    fireEvent.change(screen.getByLabelText("From date"), { target: { value: "2026-09-15" } });
    fireEvent.change(screen.getByLabelText("To date"), { target: { value: "2026-09-10" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a To date on or after the From date.");
    expect(screen.queryByText("Client Payment")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear all filters" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("Client Payment")).toBeInTheDocument();
  });

  it("offers Today and This Month shortcuts without retaining a conflicting month selection", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 8, 15, 10));
      render(<TransactionHistoryModal {...defaultProps} />);
      fireEvent.change(screen.getByLabelText("Filter by month"), { target: { value: "2026-08" } });
      fireEvent.click(screen.getByText("Date range"));
      fireEvent.click(screen.getByRole("button", { name: "Today" }));
      expect(screen.getByLabelText("Filter by month")).toHaveValue("ALL");
      expect(screen.getByLabelText("From date")).toHaveValue("2026-09-15");
      expect(screen.getByLabelText("To date")).toHaveValue("2026-09-15");
      expect(screen.getByText("Client Payment")).toBeInTheDocument();
      expect(screen.queryByText("Grocery Store")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "This Month" }));
      expect(screen.getByLabelText("From date")).toHaveValue("2026-09-01");
      expect(screen.getByLabelText("To date")).toHaveValue("2026-09-30");
      expect(screen.getByText("Grocery Store")).toBeInTheDocument();
    } finally { vi.useRealTimers(); }
  });

  it("resets Load More when calendar dates change, including open-ended ranges", () => {
    const records: TransactionHistoryItem[] = Array.from({ length: 65 }, (_, i) => ({ ...mockTransactions[1], id: `item-${i}`, title: `Purchase ${i}` }));
    render(<TransactionHistoryModal {...defaultProps} transactions={records} />);
    fireEvent.click(screen.getByRole("button", { name: /Load More/ }));
    expect(screen.getByText("Showing all 65 transactions")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Date range"));
    fireEvent.change(screen.getByLabelText("From date"), { target: { value: "2026-09-01" } });
    expect(screen.getByRole("button", { name: "Load More (15 remaining)" })).toBeInTheDocument();
    expect(screen.queryByText("Showing all 65 transactions")).not.toBeInTheDocument();
  });

  it("characterizes fallback to raw wallet ID when key is not in walletLabels prop", () => {
    const unmappedTx: TransactionHistoryItem[] = [
      { id: "tx-unmapped", title: "Unmapped Item", amount: 500, date: "2026-09-01", type: "inflow", wallet: "unmapped_wallet_id" }
    ];
    render(<TransactionHistoryModal {...defaultProps} transactions={unmappedTx} />);
    expect(within(screen.getByRole("region", { name: "History transactions" })).getByText("unmapped_wallet_id")).toBeInTheDocument();
  });

  it("resolves active custom wallet IDs to custom labels through merged walletLabels map", () => {
    const customTx: TransactionHistoryItem[] = [
      { id: "tx-cw", title: "Payout Deposit", amount: 8000, date: "2026-09-01", type: "inflow", wallet: "cw_vault_999" }
    ];
    const props = {
      ...defaultProps,
      transactions: customTx,
      walletLabels: {
        main: "Main Account",
        cw_vault_999: "Vault Account"
      }
    };
    render(<TransactionHistoryModal {...props} />);
    expect(within(screen.getByRole("region", { name: "History transactions" })).getByText("Vault Account")).toBeInTheDocument();
  });

  it("calls onClose when Escape key or backdrop is clicked", () => {
    const onClose = vi.fn();
    render(<TransactionHistoryModal {...defaultProps} onClose={onClose} />);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

it("exports every filtered result beyond pagination and disables export for invalid dates", () => {
  const rows = Array.from({ length: 55 }, (_, index) => ({ ...mockTransactions[0], id: `csv-${index}`, title: `CSV Match ${index}` }));
  const download = vi.spyOn(csv, "downloadTransactionCsv").mockImplementation(() => {});
  try {
    render(<TransactionHistoryModal isOpen onClose={vi.fn()} transactions={[...rows, mockTransactions[1]]} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Search transactions" }), { target: { value: "CSV Match" } });
    fireEvent.click(screen.getByRole("button", { name: "Export filtered transactions as CSV" }));
    expect(download).toHaveBeenCalledOnce();
    expect(download.mock.calls[0][0]).toHaveLength(55);
    expect(download.mock.calls[0][0].map(row => row.id).sort()).toEqual(rows.map(row => row.id).sort());
    fireEvent.change(screen.getByLabelText("From date"), { target: { value: "2026-11-30" } });
    fireEvent.change(screen.getByLabelText("To date"), { target: { value: "2026-11-01" } });
    expect(screen.getByRole("button", { name: "Export filtered transactions as CSV" })).toBeDisabled();
  } finally { download.mockRestore(); }
});

it("keeps older installment details in Transaction History without adding them to transaction totals", () => {
  const data: UnifiedFinanceData = {
    wallets: { main: 1000 },
    library: { bills: [
      { id: "old", name: "Older plan", amount: 100, dueDay: "15", type: "Loan / Installment", startMonth: "January 2026", endMonth: "March 2026" },
      { id: "broken", name: "Check schedule", amount: 100, dueDay: "15", type: "Loan / Installment" },
    ], receivables: [], shoots: [], expenses: [] },
    logs: { "January 2026": { billsPaid: ["old"] } },
  };
  const before = structuredClone(data);
  render(<TransactionHistoryModal isOpen onClose={vi.fn()} transactions={[]} globalData={data} reportingMonth="November 2026" />);
  const summary = screen.getByText("Payment history details (2)");
  expect(summary.closest("details")).not.toHaveAttribute("open");
  fireEvent.click(summary);
  const details = within(summary.closest("details")!);
  expect(details.getByText("Historical payments", { exact: true })).toBeVisible();
  expect(details.getByText("History needs review", { exact: true })).toBeVisible();
  expect(details.getByText(/Paid for January 2026 · ₱100.00 · exact date unknown/)).toBeVisible();
  expect(details.getByText(/Review: The loan schedule needs review/)).toBeVisible();
  expect(details.getByText(/separate from the filtered transaction totals and CSV/)).toBeVisible();
  expect(screen.getByText("0 total records")).toBeVisible();
  expect(screen.getByRole("button", { name: "Export filtered transactions as CSV" })).toBeDisabled();
  expect(data).toEqual(before);
});

it("sorts date-range filtered transactions by newest, oldest, highest, and lowest amount and updates type counts", () => {
  render(
    <TransactionHistoryModal
      isOpen
      onClose={vi.fn()}
      transactions={mockTransactions}
      walletLabels={{ main: "Main Account", gcash: "GCash Wallet", bpi: "BPI Savings" }}
    />,
  );

  fireEvent.click(screen.getByText("Date range"));
  fireEvent.change(screen.getByLabelText("From date"), { target: { value: "2026-09-01" } });
  fireEvent.change(screen.getByLabelText("To date"), { target: { value: "2026-09-30" } });

  // Type pill counts reflect the active date range (2 records in Sept: 1 inflow, 1 expense, 0 bills)
  expect(screen.getByRole("button", { name: /All \(2\)/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Inflows \(1\)/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Expenses \(1\)/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Bills \(0\)/ })).toBeInTheDocument();

  const list = screen.getByRole("region", { name: "History transactions" });
  const visibleTitles = () => within(list).getAllByText(/Client Payment|Grocery Store/).map(el => el.textContent);

  expect(visibleTitles()).toEqual(["Client Payment", "Grocery Store"]);

  fireEvent.change(screen.getByLabelText("Sort transactions"), { target: { value: "oldest" } });
  expect(visibleTitles()).toEqual(["Grocery Store", "Client Payment"]);

  fireEvent.change(screen.getByLabelText("Sort transactions"), { target: { value: "lowest" } });
  expect(visibleTitles()).toEqual(["Grocery Store", "Client Payment"]);

  fireEvent.change(screen.getByLabelText("Sort transactions"), { target: { value: "highest" } });
  expect(visibleTitles()).toEqual(["Client Payment", "Grocery Store"]);
});

it("toggles Date range expansion state cleanly without closing the disclosure element", () => {
  render(<TransactionHistoryModal isOpen onClose={vi.fn()} transactions={mockTransactions} />);
  const summary = screen.getByText("Date range").closest("summary")!;
  expect(summary).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(summary);
  expect(summary).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(summary);
  expect(summary).toHaveAttribute("aria-expanded", "false");
});

it("shows outflows by category inside Transaction History and filters rows when a category is tapped", () => {
  render(
    <TransactionHistoryModal
      isOpen
      onClose={vi.fn()}
      transactions={[
        ...mockTransactions,
        {
          id: "tx-transfer",
          title: "Move to Savings",
          amount: -5000,
          date: "2026-09-12",
          type: "expense",
          isTransfer: true,
          category: "Transfer",
          wallet: "main",
        },
      ]}
    />,
  );

  const toggle = screen.getByRole("button", { name: /By category \(2\)/i });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");

  const breakdown = screen.getByRole("region", { name: "Spending by category" });
  expect(within(breakdown).getByText("Food & Dining")).toBeInTheDocument();
  expect(within(breakdown).getByText("Utilities")).toBeInTheDocument();
  // Internal transfer is excluded from category spending breakdown
  expect(within(breakdown).queryByText("Transfer")).not.toBeInTheDocument();

  // Clicking Food & Dining filters the transaction list below
  fireEvent.click(within(breakdown).getByRole("button", { name: /Food & Dining/i }));
  const list = screen.getByRole("region", { name: "History transactions" });
  expect(within(list).getByText("Grocery Store")).toBeInTheDocument();
  expect(within(list).queryByText("Internet Bill")).not.toBeInTheDocument();

  // Clear filter brings back Internet Bill
  fireEvent.click(screen.getByRole("button", { name: "Clear Food & Dining filter" }));
  expect(within(list).getByText("Internet Bill")).toBeInTheDocument();
});

it("filters transactions by wallet and supports initialWalletId pre-filtering", () => {
  const walletLabels = { main: "Main Account", gcash: "GCash Wallet", bpi: "BPI Savings" };
  render(
    <TransactionHistoryModal
      isOpen
      onClose={vi.fn()}
      transactions={mockTransactions}
      walletLabels={walletLabels}
      initialWalletId="gcash"
    />,
  );

  const walletSelect = screen.getByLabelText("Filter by wallet") as HTMLSelectElement;
  expect(walletSelect.value).toBe("gcash");

  const list = screen.getByRole("region", { name: "History transactions" });
  expect(within(list).getByText("Grocery Store")).toBeInTheDocument();
  expect(within(list).queryByText("Internet Bill")).not.toBeInTheDocument();
  expect(within(list).queryByText("Client Payment")).not.toBeInTheDocument();

  // Switch to BPI
  fireEvent.change(walletSelect, { target: { value: "bpi" } });
  expect(within(list).getByText("Internet Bill")).toBeInTheDocument();
  expect(within(list).queryByText("Grocery Store")).not.toBeInTheDocument();

  // Switch back to All Wallets
  fireEvent.change(walletSelect, { target: { value: "ALL" } });
  expect(within(list).getByText("Grocery Store")).toBeInTheDocument();
  expect(within(list).getByText("Internet Bill")).toBeInTheDocument();
  expect(within(list).getByText("Client Payment")).toBeInTheDocument();
});

it("displays balance adjustment badge and note, and allows searching by note", () => {
  const adjustmentTx: TransactionHistoryItem = {
    id: "mt_adj_exp_1",
    title: "Snacks / Food",
    amount: -180,
    date: "2026-09-12",
    type: "expense",
    wallet: "gcash",
    category: "Food & Dining",
    note: "Balance edited from 1000.00 to 820.00",
  };

  render(
    <TransactionHistoryModal
      isOpen
      onClose={vi.fn()}
      transactions={[adjustmentTx, ...mockTransactions]}
      walletLabels={{ gcash: "GCash", main: "Main", bpi: "BPI" }}
    />,
  );

  const list = screen.getByRole("region", { name: "History transactions" });
  expect(within(list).getByText("Adjustment")).toBeInTheDocument();
  expect(within(list).getByText("Balance edited from 1000.00 to 820.00")).toBeInTheDocument();

  const search = screen.getByPlaceholderText("Search description, category, wallet...");
  fireEvent.change(search, { target: { value: "820.00" } });
  expect(within(list).getByText("Snacks / Food")).toBeInTheDocument();
  expect(within(list).queryByText("Internet Bill")).not.toBeInTheDocument();
});

it("groups date-sorted rows by day (including Today/Yesterday) and supports filtering Adjustments", () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date(2026, 8, 15, 14, 0));
    const adjustmentTx: TransactionHistoryItem = {
      id: "mt_adj_exp_2",
      title: "Balance adjustment",
      amount: -120,
      date: "2026-09-14",
      type: "expense",
      wallet: "gcash",
      category: "Other",
      note: "Unlogged snack",
    };

    render(
      <TransactionHistoryModal
        isOpen
        onClose={vi.fn()}
        transactions={[mockTransactions[0], adjustmentTx, mockTransactions[1]]}
        walletLabels={{ main: "Main Account", gcash: "GCash Wallet", bpi: "BPI Savings" }}
      />,
    );

    const list = screen.getByRole("region", { name: "History transactions" });
    expect(within(list).getByRole("heading", { name: "Today" })).toBeInTheDocument();
    expect(within(list).getByRole("heading", { name: "Yesterday" })).toBeInTheDocument();
    expect(within(list).getByRole("heading", { name: "Sep 10, 2026" })).toBeInTheDocument();

    // Filter directly to wallet adjustments
    fireEvent.click(screen.getByRole("button", { name: /Adjustments \(1\)/i }));
    expect(within(list).getByText("Balance adjustment")).toBeInTheDocument();
    expect(within(list).queryByText("Client Payment")).not.toBeInTheDocument();

    // Amount-sorted mode switches to a flat list without day headers
    fireEvent.click(screen.getByRole("button", { name: /All \(3\)/i }));
    fireEvent.change(screen.getByLabelText("Sort transactions"), { target: { value: "highest" } });
    expect(within(list).queryByRole("heading", { name: "Today" })).not.toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});
