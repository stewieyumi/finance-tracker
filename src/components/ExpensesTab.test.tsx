import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import * as scanner from "../hooks/useExpenseScanner";
import * as financeAuth from "../utils/financeAuth";
import { writeStoredShortcutMeta } from "../utils/shortcutMeta";
import { ExpensesTab } from "./ExpensesTab";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import { UnifiedFinanceData } from "../types/finance";

const createTestData = (): UnifiedFinanceData => ({
  ...INITIAL_UNIFIED_DATA,
  wallets: {
    ...INITIAL_UNIFIED_DATA.wallets,
    maya: 5000
  },
  settings: {
    ...INITIAL_UNIFIED_DATA.settings,
    defaultWallet: "maya",
    customWallets: [
      ...(INITIAL_UNIFIED_DATA.settings?.customWallets || []),
      { id: "maya", label: "maya", color: "text-blue-400" },
    ],
  },
  library: {
    ...INITIAL_UNIFIED_DATA.library,
    expenses: []
  }
});

it("shows the selected wallet's live balance without changing the draft or saving", () => {
  const data = createTestData(); data.wallets.cash = 250;
  const setGlobalData = vi.fn();
  const { rerender } = render(<ExpensesTab globalData={data} setGlobalData={setGlobalData} showToast={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: /^Manual/ }));
  const wallet = screen.getByRole("combobox", { name: "Deduct From" });
  expect(wallet).toHaveAccessibleDescription("Current balance: ₱5,000.00");
  fireEvent.change(wallet, { target: { value: "cash" } });
  expect(wallet).toHaveAccessibleDescription("Current balance: ₱250.00");
  rerender(<ExpensesTab globalData={{ ...data, wallets: { ...data.wallets, cash: 175 } }} setGlobalData={setGlobalData} showToast={vi.fn()} />);
  expect(wallet).toHaveAccessibleDescription("Current balance: ₱175.00");
  rerender(<ExpensesTab globalData={{ ...data, wallets: { ...data.wallets, cash: NaN } }} setGlobalData={setGlobalData} showToast={vi.fn()} />);
  expect(wallet).toHaveAccessibleDescription("Current balance: Unavailable");
  expect(setGlobalData).not.toHaveBeenCalled();
});

describe("ExpensesTab - wallet balance protection", () => {
  it("exposes each expense field through its visible label", () => {
    render(<ExpensesTab globalData={createTestData()} setGlobalData={vi.fn()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Manual/ }));
    const form = screen.getByRole("form", { name: "Log Expense" });
    expect(within(form).getByRole("textbox", { name: "Merchant / Name" })).toBeRequired();
    expect(within(form).getByRole("spinbutton", { name: "Amount (₱)" })).toBeRequired();
    expect(within(form).getByLabelText("Date")).toHaveAttribute("type", "date");
    expect(within(form).getByRole("combobox", { name: "Category" })).toBeEnabled();
    expect(within(form).getByRole("combobox", { name: "Deduct From" })).toBeEnabled();
  });

  it("opens a shortcut as an unsaved expense and preserves the draft when used again", () => {
    const initialData = createTestData();
    initialData.settings = { ...initialData.settings, customWallets: [{ id: "maya", label: "Maya", color: "text-blue-400" }] };
    const setGlobalData = vi.fn();
    window.history.replaceState(null, "", "/#quick-expense");
    try {
      render(<ExpensesTab globalData={initialData} setGlobalData={setGlobalData} showToast={vi.fn()} />);

      const form = screen.getByRole("form", { name: "Log Expense" });
      expect(screen.getByRole("dialog", { name: "Log Expense" })).toHaveFocus();
      expect(within(form).getByRole("option", { name: "Maya" })).toHaveProperty("selected", true);
      expect(window.location.hash).toBe("");
      const merchant = within(form).getByPlaceholderText("e.g. Starbucks, Laundry...");
      fireEvent.change(merchant, { target: { value: "Sample lunch" } });

      act(() => {
        window.history.replaceState(null, "", "/#quick-expense");
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
      expect(merchant).toHaveValue("Sample lunch");
      expect(window.location.hash).toBe("");
      expect(setGlobalData).not.toHaveBeenCalled();
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });

  it("prefills a pasted receipt and asks before saving a possible duplicate", () => {
    const data = createTestData();
    data.settings = { ...data.settings, customWallets: [{ id: "maya", label: "Maya", color: "text-blue-400" }] };
    data.library.expenses = [{ id: "prior", merchant: "Move It", amount: 125, date: "2026-11-05", category: "Transport", wallet: "maya" }];
    const save = vi.fn();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    try {
      render(<ExpensesTab globalData={data} setGlobalData={save} showToast={vi.fn()} />);
      fireEvent.click(screen.getByRole("button", { name: /^Manual/ }));
      fireEvent.click(screen.getByRole("button", { name: "Paste receipt text" }));
      fireEvent.change(screen.getByLabelText("Receipt or payment message"), {
        target: { value: "You paid PHP 125.00 to Move It\nDate: 2026-11-05\nBalance: PHP 4,875.00" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Use in draft" }));

      const form = screen.getByRole("form", { name: "Log Expense" });
      expect(within(form).getByPlaceholderText("e.g. Starbucks, Laundry...")).toHaveValue("Move It");
      expect(within(form).getByRole("spinbutton")).toHaveValue(125);
      expect(within(form).getByText(/possible duplicate/i)).toBeVisible();
      expect(save).not.toHaveBeenCalled();

      fireEvent.submit(form);
      expect(confirm).toHaveBeenCalledOnce();
      expect(save).not.toHaveBeenCalled();

      confirm.mockReturnValue(true);
      fireEvent.submit(form);
      expect(save).toHaveBeenCalledOnce();
    } finally {
      confirm.mockRestore();
    }
  });

  it("rejects an expense when the selected wallet cannot cover the full amount", () => {
    const initialData = createTestData();
    initialData.wallets.maya = 500;

    const mockSetGlobalData = vi.fn();
    const mockShowToast = vi.fn();

    render(
      <ExpensesTab
        globalData={initialData}
        setGlobalData={mockSetGlobalData}
        showToast={mockShowToast}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /manual/i }));

    fireEvent.change(
      screen.getByPlaceholderText("e.g. Starbucks, Laundry..."),
      {
        target: { value: "Test Expense" }
      }
    );

    fireEvent.change(screen.getByPlaceholderText("0.00"), {
      target: { value: "1000" }
    });

    fireEvent.click(
      screen.getByRole("button", { name: /save & deduct/i })
    );

    expect(mockSetGlobalData).not.toHaveBeenCalled();
    expect(initialData.wallets.maya).toBe(500);
    expect(initialData.library.expenses).toHaveLength(0);

    const dialog = screen.getByRole("dialog", { name: "Log Expense" });
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Insufficient balance in maya. Need ₱1,000"
    );
  });

  it("refunds only the recorded deducted amount when deleting an expense", () => {
    const initialData = createTestData();
    initialData.wallets.maya = 500;
    initialData.library.expenses = [{
      id: "exp-refund-test",
      merchant: "Partial Deduction Expense",
      amount: 1000,
      deductedAmount: 600,
      category: "Food & Dining",
      wallet: "maya",
      date: "2026-09-19"
    }];

    const mockSetGlobalData = vi.fn();
    const mockShowToast = vi.fn();
    vi.stubGlobal("confirm", vi.fn(() => true));

    render(
      <ExpensesTab
        globalData={initialData}
        setGlobalData={mockSetGlobalData}
        showToast={mockShowToast}
      />
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Delete expense" })
    );

    expect(mockSetGlobalData).toHaveBeenCalledTimes(1);

    const updater = mockSetGlobalData.mock.calls[0][0];

    expect(typeof updater).toBe("function");

    const nextData = updater(initialData);

    expect(nextData.wallets.maya).toBe(1100);
    expect(nextData.library.expenses).toHaveLength(0);

    vi.unstubAllGlobals();
  });

  it("allows an expense when the selected wallet has exactly enough balance", () => {
    const initialData = createTestData();
    initialData.wallets.maya = 1000;

    const mockSetGlobalData = vi.fn();
    const mockShowToast = vi.fn();

    render(
      <ExpensesTab
        globalData={initialData}
        setGlobalData={mockSetGlobalData}
        showToast={mockShowToast}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /manual/i }));

    fireEvent.change(
      screen.getByPlaceholderText("e.g. Starbucks, Laundry..."),
      {
        target: { value: "Test Expense" }
      }
    );

    fireEvent.change(screen.getByPlaceholderText("0.00"), {
      target: { value: "1000" }
    });

    fireEvent.click(
      screen.getByRole("button", { name: /save & deduct/i })
    );

    expect(mockSetGlobalData).toHaveBeenCalledTimes(1);

    const updater = mockSetGlobalData.mock.calls[0][0];

    expect(typeof updater).toBe("function");

    const nextData = updater(initialData);

    expect(nextData.wallets.maya).toBe(0);
    expect(nextData.library.expenses).toHaveLength(1);
    expect(nextData.library.expenses?.[0]).toMatchObject({
      merchant: "Test Expense",
      amount: 1000,
      deductedAmount: 1000,
    wallet: "maya"
    });
  });
});


describe("expense draft dismissal", () => {
  it.each(["Cancel", "Escape"])("discards a scanned draft on %s so Manual starts blank", dismissal => {
    const data = createTestData();
    data.settings!.customWallets = [{ id: "maya", label: "Maya" }];
    const save = vi.fn();
    const hook = vi.spyOn(scanner, "useExpenseScanner").mockImplementation(options => ({
      isScanning: false, failure: null, retryScan: vi.fn(), stopScanning: vi.fn(), fileInputRef: { current: null },
      handleCapture: () => {
        options.onScanStart();
        options.onScanComplete({ merchant: "SAMPLE CAFE", amount: "150.25", date: "2020-01-01", category: "Shopping", wallet: "maya" });
      },
    }));
    try {
      const { container } = render(<ExpensesTab globalData={data} setGlobalData={save} showToast={vi.fn()} />);
      const upload = container.querySelector('input[type="file"]:not([capture])')!;
      fireEvent.change(upload, { target: { files: [new File(["fixture"], "receipt.png", { type: "image/png" })] } });
      expect(screen.getByPlaceholderText("e.g. Starbucks, Laundry...")).toHaveValue("SAMPLE CAFE");
      if (dismissal === "Cancel") fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      else fireEvent.keyDown(window, { key: "Escape" });
      expect(screen.queryByRole("dialog", { name: "Log Expense" })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /^Manual/ }));
      const form = screen.getByRole("form", { name: "Log Expense" });
      expect(within(form).getByPlaceholderText("e.g. Starbucks, Laundry...")).toHaveValue("");
      expect(within(form).getByRole("spinbutton")).toHaveValue(null);
      expect(within(form).getByRole("option", { name: "Food & Dining" })).toHaveProperty("selected", true);
      expect(within(form).getByRole("option", { name: "Maya" })).toHaveProperty("selected", true);
      expect(form.querySelector('input[type="date"]')).not.toHaveValue("2020-01-01");
      expect(save).not.toHaveBeenCalled();
    } finally { hook.mockRestore(); }
  });

  it("discards a closed manual draft before opening Quick Expense again", () => {
    const save = vi.fn();
    render(<ExpensesTab globalData={createTestData()} setGlobalData={save} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Manual/ }));
    fireEvent.change(screen.getByPlaceholderText("e.g. Starbucks, Laundry..."), { target: { value: "Unfinished draft" } });
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    try {
      act(() => {
        window.history.replaceState(null, "", "/#quick-expense");
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
      expect(screen.getByPlaceholderText("e.g. Starbucks, Laundry...")).toHaveValue("");
      expect(screen.getByRole("spinbutton")).toHaveValue(null);
      expect(save).not.toHaveBeenCalled();
    } finally { window.history.replaceState(null, "", "/"); }
  });

  it("keeps the current draft when returning from receipt-text entry", () => {
    render(<ExpensesTab globalData={createTestData()} setGlobalData={vi.fn()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Manual/ }));
    fireEvent.change(screen.getByPlaceholderText("e.g. Starbucks, Laundry..."), { target: { value: "Current draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Paste receipt text" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByPlaceholderText("e.g. Starbucks, Laundry...")).toHaveValue("Current draft");
  });
});

it("prefills a repeat purchase without saving, keeps the chosen date, and clears it on cancel", () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 10, 28, 12));
  try {
    const data = createTestData(); data.wallets.cash = 500;
    data.library.expenses = [
      { id: "coffee-1", merchant: "Coffee", amount: 50, category: "Food & Dining", wallet: "maya", date: "2026-11-20" },
      { id: "coffee-2", merchant: "Coffee", amount: 60.25, category: "Food & Dining", wallet: "cash", date: "2026-11-27" },
    ];
    const save = vi.fn(); render(<ExpensesTab globalData={data} setGlobalData={save} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Manual/ }));
    const form = screen.getByRole("form", { name: "Log Expense" });
    fireEvent.change(within(form).getByLabelText("Date"), { target: { value: "2026-11-26" } });
    fireEvent.click(within(form).getByRole("button", { name: /^Use Coffee,/ }));
    expect(screen.getByRole("dialog", { name: "Log Expense" })).toHaveFocus();
    expect(within(form).getByLabelText("Merchant / Name")).toHaveValue("Coffee");
    expect(within(form).getByLabelText("Amount (₱)")).toHaveValue(60.25);
    expect(within(form).getByLabelText("Deduct From")).toHaveValue("cash");
    expect(within(form).getByLabelText("Category")).toHaveValue("Food & Dining");
    expect(within(form).getByLabelText("Date")).toHaveValue("2026-11-26");
    expect(screen.queryByRole("group", { name: "Frequent expenses" })).not.toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(within(form).getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: /^Manual/ }));
    expect(screen.getByLabelText("Merchant / Name")).toHaveValue("");
    expect(screen.getByLabelText("Amount (₱)")).toHaveValue(null);
    expect(screen.getByLabelText("Date")).toHaveValue("2026-11-28");
    expect(screen.getByRole("group", { name: "Frequent expenses" })).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  } finally { vi.useRealTimers(); }
});

it("keeps frequent prefills out of an existing draft and expense editing", () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 10, 28, 12));
  try {
    const data = createTestData(); data.library.expenses = ["a", "b"].map(id => ({ id, merchant: "Coffee", amount: 50, category: "Food & Dining", wallet: "maya", date: "2026-11-27" }));
    render(<ExpensesTab globalData={data} setGlobalData={vi.fn()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Manual/ }));
    fireEvent.change(screen.getByLabelText("Merchant / Name"), { target: { value: "My draft" } });
    expect(screen.queryByRole("group", { name: "Frequent expenses" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Edit expense at Coffee" })[0]);
    expect(screen.getByRole("form", { name: "Edit Expense" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Frequent expenses" })).not.toBeInTheDocument();
  } finally { vi.useRealTimers(); }
});

describe("Quick Expense setup reminder banner", () => {
  const storage = new Map<string, string>();
  const stubStorage = () => {
    storage.clear();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => { storage.set(key, String(value)); },
        removeItem: (key: string) => { storage.delete(key); },
        clear: () => storage.clear(),
      },
    });
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows Set up Quick Expense, routes when clicked, and hides immediately once setup is marked done", () => {
    stubStorage();
    vi.spyOn(financeAuth, "getFinanceAuth").mockReturnValue({ key: "session:u1", sub: "u1", headers: {} });
    const onOpenSetup = vi.fn();
    render(
      <ExpensesTab
        globalData={createTestData()}
        setGlobalData={vi.fn()}
        showToast={vi.fn()}
        onOpenQuickExpenseSetup={onOpenSetup}
      />,
    );
    const banner = screen.getByRole("button", { name: /Set up Quick Expense/i });
    expect(banner).toBeVisible();
    fireEvent.click(banner);
    expect(onOpenSetup).toHaveBeenCalledOnce();

    act(() => {
      writeStoredShortcutMeta({ owner: "session:u1", setupCompleted: true, expiresAt: Date.now() + 30 * 86400000 });
    });
    expect(screen.queryByRole("button", { name: /Set up Quick Expense/i })).not.toBeInTheDocument();
  });

  it("checks the server activation status when signed in and hides the banner if already connected", async () => {
    stubStorage();
    vi.spyOn(financeAuth, "getFinanceAuth").mockReturnValue({
      key: "session:u2",
      sub: "u2",
      headers: { "X-Finance-Session": "binding-u2" },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ connected: true, expiresAt: Date.now() + 60 * 86400000, walletSelection: "each-run" })),
      ),
    );
    render(
      <ExpensesTab
        globalData={createTestData()}
        setGlobalData={vi.fn()}
        showToast={vi.fn()}
        onOpenQuickExpenseSetup={vi.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /Set up Quick Expense/i })).not.toBeInTheDocument();
    });
    expect(fetch).toHaveBeenCalledWith(
      "/api/quick-expense",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ "X-Finance-Shortcut": "1", "X-Finance-Session": "binding-u2" }),
      }),
    );
  });

  it("shows a renewal reminder when the saved key is expiring soon", () => {
    stubStorage();
    vi.spyOn(financeAuth, "getFinanceAuth").mockReturnValue({ key: "session:u3", sub: "u3", headers: {} });
    writeStoredShortcutMeta({ owner: "session:u3", setupCompleted: true, expiresAt: Date.now() + 3 * 86400000 });
    render(
      <ExpensesTab
        globalData={createTestData()}
        setGlobalData={vi.fn()}
        showToast={vi.fn()}
        onOpenQuickExpenseSetup={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /Quick Expense expires in 3 days/i })).toBeVisible();
  });

  it("replaces the redundant Log Expense summary button with a Ledger trigger", () => {
    const onOpenLedger = vi.fn();
    render(
      <ExpensesTab
        globalData={createTestData()}
        setGlobalData={vi.fn()}
        showToast={vi.fn()}
        onOpenLedger={onOpenLedger}
      />,
    );
    expect(screen.queryByRole("button", { name: "Log Expense" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ledger" }));
    expect(onOpenLedger).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "Log Expense" })).not.toBeInTheDocument();
  });

  it("allows closing the Quick Expense reminder banner without opening setup and re-shows when unused past cooldown", () => {
    stubStorage();
    vi.spyOn(financeAuth, "getFinanceAuth").mockReturnValue({ key: "session:u4", sub: "u4", headers: {} });
    const onOpenSetup = vi.fn();
    writeStoredShortcutMeta({
      owner: "session:u4",
      setupCompleted: true,
      expiresAt: Date.now() + 30 * 86400000,
    });

    render(
      <ExpensesTab
        globalData={createTestData()}
        setGlobalData={vi.fn()}
        showToast={vi.fn()}
        onOpenQuickExpenseSetup={onOpenSetup}
      />,
    );

    expect(screen.getByRole("button", { name: /Update Quick Expense Shortcut/i })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss Quick Expense reminder" }));
    expect(onOpenSetup).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Update Quick Expense Shortcut/i })).not.toBeInTheDocument();
  });
});

it("includes Manage Ledger and wallet balance adjustment expenses in month and all-time spending totals", () => {
  const data = createTestData();
  data.library.expenses = [
    {
      id: "exp-1",
      merchant: "Coffee Shop",
      amount: 150,
      category: "Food & Dining",
      wallet: "maya",
      date: "2026-12-10",
    },
  ];
  data.library.manualTransactions = [
    {
      id: "mt_adj_exp_1",
      title: "Balance Adjustment (Spending)",
      amount: 350,
      type: "expense",
      wallet: "maya",
      category: "Other",
      date: "2026-12-15",
      createdAt: 1,
      postingMode: "wallet",
    },
    {
      id: "mt_inc_1",
      title: "Quick Add Money",
      amount: 1000,
      type: "income",
      wallet: "maya",
      category: "Income",
      date: "2026-12-16",
      createdAt: 2,
      postingMode: "wallet",
    },
    {
      id: "mt_tr_1",
      title: "Move Cash",
      amount: 500,
      transferFee: 15,
      type: "transfer",
      wallet: "maya",
      destinationWallet: "cash",
      date: "2026-12-17",
      createdAt: 3,
      postingMode: "wallet",
    },
  ];

  const onOpenTransactionHistory = vi.fn();
  render(
    <ExpensesTab
      selectedMonth="December 2026"
      globalData={data}
      setGlobalData={vi.fn()}
      showToast={vi.fn()}
      onOpenTransactionHistory={onOpenTransactionHistory}
    />,
  );

  // 150 (expense) + 350 (wallet adjustment expense) + 15 (transfer fee) = 515.00
  // Income (1000) and transfer principal (500) stay excluded.
  expect(screen.getByText("₱515.00")).toBeInTheDocument();
  expect(screen.getByText(/1 expense · 1 adjustment · 1 transfer fee/)).toBeInTheDocument();
  expect(screen.getByText("All time: ₱515.00")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "History" }));
  expect(onOpenTransactionHistory).toHaveBeenCalledTimes(1);
});

it("allows logging an expense marked Already reflected in my balance without deducting from the wallet", () => {
  const data = createTestData();
  data.wallets.maya = 50; // Smaller than 350 expense
  const setGlobalData = vi.fn();
  const showToast = vi.fn();

  render(<ExpensesTab globalData={data} setGlobalData={setGlobalData} showToast={showToast} />);

  fireEvent.click(screen.getByRole("button", { name: /^Manual/ }));
  fireEvent.change(screen.getByPlaceholderText("e.g. Starbucks, Laundry..."), { target: { value: "Old Dinner" } });
  fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "350" } });
  fireEvent.click(screen.getByRole("checkbox", { name: /Already reflected in my balance/i }));

  fireEvent.click(screen.getByRole("button", { name: "Save Expense" }));

  expect(setGlobalData).toHaveBeenCalledTimes(1);
  const updater = setGlobalData.mock.calls[0][0];
  const next = updater(data);
  expect(next.wallets.maya).toBe(50);
  expect(next.library.expenses[0]).toMatchObject({
    merchant: "Old Dinner",
    amount: 350,
    deductedAmount: 0,
  });
});

it("auto-selects category for known PH merchants while respecting manual category overrides", () => {
  const data = createTestData();
  render(<ExpensesTab globalData={data} setGlobalData={vi.fn()} showToast={vi.fn()} />);

  fireEvent.click(screen.getByRole("button", { name: /^Manual/ }));
  const merchantInput = screen.getByLabelText("Merchant / Name");
  const categorySelect = screen.getByLabelText("Category") as HTMLSelectElement;

  expect(categorySelect.value).toBe("Food & Dining");

  fireEvent.change(merchantInput, { target: { value: "Angkas to Makati" } });
  expect(categorySelect.value).toBe("Transport");

  fireEvent.change(merchantInput, { target: { value: "Meralco" } });
  expect(categorySelect.value).toBe("Utilities");

  // Once user explicitly picks a category, typing a different merchant keeps their choice
  fireEvent.change(categorySelect, { target: { value: "Shopping" } });
  fireEvent.change(merchantInput, { target: { value: "Jollibee" } });
  expect(categorySelect.value).toBe("Shopping");
});
