import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { GoalSetupModal } from "./GoalSetupModal";
import { UnifiedFinanceData } from "../types/finance";

const createMockData = (overrides: Partial<UnifiedFinanceData> = {}): UnifiedFinanceData => ({
  wallets: {
    main: 1000,
    bpi: 4000,
    gcash: 2000,
  },
  library: {
    bills: [],
    receivables: [],
    shoots: [],
    manualTransactions: [],
  },
  logs: {},
  settings: {
    goalName: "Vacation Fund",
    targetFund: 20000,
    milestoneWallet: "bpi",
    theme: "dark",
    baseLivingAllowance: 2500,
    livingWallet: "gcash",
    baseSavingsTarget: 1000,
    savingsWallet: "bpi",
    defaultTransitAllocation: 1500,
    transitWallet: "gotyme",
    defaultWallet: "main",
    paydayDays: [15, 30],
    expenseWallets: {},
    inflowsLabel: "RECEIVABLES & INFLOWS",
    gigsLabel: "UPCOMING SHOOTS & GIGS",
    inflowCategories: [],
    gigCategories: [],
    walletLabels: {},
    customWallets: [
      { id: "main", label: "Main Wallet" },
      { id: "bpi", label: "BPI" },
      { id: "gcash", label: "GCash" },
    ],
  },
  ...overrides,
});

describe("GoalSetupModal", () => {
  it("1. renders goal fields", () => {
    const data = createMockData();
    render(
      <GoalSetupModal
        isOpen={true}
        onClose={vi.fn()}
        globalData={data}
        setGlobalData={vi.fn()}
      />
    );

    expect(screen.getByText("Milestone Goal Setup")).toBeInTheDocument();
    expect(screen.getByLabelText(/goal name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/target amount/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/linked wallet/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /cancel/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save goal/i })).toBeInTheDocument();
  });

  it("2. loads existing goal values", () => {
    const data = createMockData({
      settings: {
        ...createMockData().settings!,
        goalName: "Japan ADB Milestone",
        targetFund: 85000,
        milestoneWallet: "main",
      },
    });

    render(
      <GoalSetupModal
        isOpen={true}
        onClose={vi.fn()}
        globalData={data}
        setGlobalData={vi.fn()}
      />
    );

    expect(screen.getByDisplayValue("Japan ADB Milestone")).toBeInTheDocument();
    expect(screen.getByDisplayValue("85000")).toBeInTheDocument();
    const select = screen.getByRole("combobox", { name: /linked wallet/i }) as HTMLSelectElement;
    expect(select.value).toBe("main");
  });

  it("3. updates goal fields locally", () => {
    const data = createMockData();
    render(
      <GoalSetupModal
        isOpen={true}
        onClose={vi.fn()}
        globalData={data}
        setGlobalData={vi.fn()}
      />
    );

    const goalNameInput = screen.getByDisplayValue("Vacation Fund");
    const targetAmountInput = screen.getByDisplayValue("20000");
    const select = screen.getByRole("combobox", { name: /linked wallet/i }) as HTMLSelectElement;

    fireEvent.change(goalNameInput, { target: { value: "New Camera Lens" } });
    fireEvent.change(targetAmountInput, { target: { value: "45000" } });
    fireEvent.change(select, { target: { value: "gcash" } });

    expect(goalNameInput).toHaveValue("New Camera Lens");
    expect(targetAmountInput).toHaveValue(45000);
    expect(select.value).toBe("gcash");
  });

  it("4. save persists goal values", () => {
    const data = createMockData();
    const setGlobalData = vi.fn();
    const onClose = vi.fn();

    render(
      <GoalSetupModal
        isOpen={true}
        onClose={onClose}
        globalData={data}
        setGlobalData={setGlobalData}
      />
    );

    fireEvent.change(screen.getByDisplayValue("Vacation Fund"), {
      target: { value: "Emergency Fund" },
    });
    fireEvent.change(screen.getByDisplayValue("20000"), {
      target: { value: "100000" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: /linked wallet/i }), {
      target: { value: "gcash" },
    });

    fireEvent.click(screen.getByRole("button", { name: /save goal/i }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(setGlobalData).toHaveBeenCalledTimes(1);

    const updater = setGlobalData.mock.calls[0][0];
    const updated = updater(data);
    expect(updated.settings.goalName).toBe("Emergency Fund");
    expect(updated.settings.targetFund).toBe(100000);
    expect(updated.settings.milestoneWallet).toBe("gcash");
  });

  it("5. save preserves unrelated settings", () => {
    const data = createMockData({
      settings: {
        ...createMockData().settings!,
        baseLivingAllowance: 9876,
        paydayDays: [5, 20],
        theme: "light",
      },
    });
    const setGlobalData = vi.fn();

    render(
      <GoalSetupModal
        isOpen={true}
        onClose={vi.fn()}
        globalData={data}
        setGlobalData={setGlobalData}
      />
    );

    fireEvent.change(screen.getByDisplayValue("Vacation Fund"), {
      target: { value: "MacBook Pro" },
    });
    fireEvent.click(screen.getByRole("button", { name: /save goal/i }));

    const updater = setGlobalData.mock.calls[0][0];
    const updated = updater(data);

    expect(updated.settings.goalName).toBe("MacBook Pro");
    expect(updated.settings.baseLivingAllowance).toBe(9876);
    expect(updated.settings.paydayDays).toEqual([5, 20]);
    expect(updated.settings.theme).toBe("light");
  });

  it("6. cancel does not persist", () => {
    const data = createMockData();
    const setGlobalData = vi.fn();
    const onClose = vi.fn();

    render(
      <GoalSetupModal
        isOpen={true}
        onClose={onClose}
        globalData={data}
        setGlobalData={setGlobalData}
      />
    );

    fireEvent.change(screen.getByDisplayValue("Vacation Fund"), {
      target: { value: "Discarded Goal" },
    });
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(setGlobalData).not.toHaveBeenCalled();
  });

  it("7. X/backdrop/Escape do not persist", () => {
    const data = createMockData();
    const setGlobalData = vi.fn();
    const onClose = vi.fn();

    const { rerender } = render(
      <GoalSetupModal
        isOpen={true}
        onClose={onClose}
        globalData={data}
        setGlobalData={setGlobalData}
      />
    );

    // Test X button
    fireEvent.change(screen.getByDisplayValue("Vacation Fund"), {
      target: { value: "Discarded X" },
    });
    fireEvent.click(screen.getByRole("button", { name: /close goal setup modal/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(setGlobalData).not.toHaveBeenCalled();

    // Test Escape key
    rerender(
      <GoalSetupModal
        isOpen={true}
        onClose={onClose}
        globalData={data}
        setGlobalData={setGlobalData}
      />
    );
    fireEvent.change(screen.getByDisplayValue("Vacation Fund"), {
      target: { value: "Discarded Esc" },
    });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(setGlobalData).not.toHaveBeenCalled();

    // Test Backdrop click
    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(3);
    expect(setGlobalData).not.toHaveBeenCalled();
  });

  it("8. reopening modal reflects current globalData settings", () => {
    const initialData = createMockData({
      settings: {
        ...createMockData().settings!,
        goalName: "Initial Goal",
        targetFund: 10000,
      },
    });
    const onClose = vi.fn();

    const { rerender } = render(
      <GoalSetupModal
        isOpen={true}
        onClose={onClose}
        globalData={initialData}
        setGlobalData={vi.fn()}
      />
    );

    // Edit without saving
    fireEvent.change(screen.getByDisplayValue("Initial Goal"), {
      target: { value: "Dirty Unsaved Draft" },
    });
    expect(screen.getByDisplayValue("Dirty Unsaved Draft")).toBeInTheDocument();

    // Close modal
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));

    // Reopen modal with updated data
    const updatedData = createMockData({
      settings: {
        ...createMockData().settings!,
        goalName: "Updated External Goal",
        targetFund: 50000,
      },
    });

    rerender(
      <GoalSetupModal
        isOpen={false}
        onClose={onClose}
        globalData={updatedData}
        setGlobalData={vi.fn()}
      />
    );

    rerender(
      <GoalSetupModal
        isOpen={true}
        onClose={onClose}
        globalData={updatedData}
        setGlobalData={vi.fn()}
      />
    );

    expect(screen.getByDisplayValue("Updated External Goal")).toBeInTheDocument();
    expect(screen.getByDisplayValue("50000")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Dirty Unsaved Draft")).not.toBeInTheDocument();
  });

  it("9. unrelated globalData change while modal is OPEN does not overwrite active unsaved draft", () => {
    const initialData = createMockData({
      settings: {
        ...createMockData().settings!,
        goalName: "Initial Goal",
        targetFund: 10000,
        baseLivingAllowance: 2500,
      },
    });

    const { rerender } = render(
      <GoalSetupModal
        isOpen={true}
        onClose={vi.fn()}
        globalData={initialData}
        setGlobalData={vi.fn()}
      />
    );

    // User types an active unsaved draft
    const input = screen.getByDisplayValue("Initial Goal");
    fireEvent.change(input, { target: { value: "Active Unsaved Draft" } });
    expect(screen.getByDisplayValue("Active Unsaved Draft")).toBeInTheDocument();

    // Parent re-renders while modal is STILL OPEN with a new globalData reference / unrelated change
    const updatedUnrelatedData = createMockData({
      settings: {
        ...createMockData().settings!,
        goalName: "Initial Goal",
        targetFund: 10000,
        baseLivingAllowance: 5000,
      },
      wallets: {
        ...createMockData().wallets,
        main: 9999,
      },
    });

    rerender(
      <GoalSetupModal
        isOpen={true}
        onClose={vi.fn()}
        globalData={updatedUnrelatedData}
        setGlobalData={vi.fn()}
      />
    );

    // Active unsaved draft must NOT be overwritten
    expect(screen.getByDisplayValue("Active Unsaved Draft")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Initial Goal")).not.toBeInTheDocument();
  });
});

it("links a specific wallet's existing Savings without moving or reserving money again", () => {
  const data = createMockData(); data.settings!.walletSavings = { bpi: 750, main: 100 };
  const setter = vi.fn();
  render(<GoalSetupModal isOpen onClose={vi.fn()} globalData={data} setGlobalData={setter} />);
  fireEvent.change(screen.getByLabelText("Track progress from"), { target: { value: "savings" } });
  expect(screen.getByText("₱750.00")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Save Goal" }));
  const next = setter.mock.calls[0][0](data) as UnifiedFinanceData;
  expect(next.settings!.milestoneWallet).toBe("bpi"); expect(next.settings!.milestoneSource).toBe("savings");
  expect(next.wallets).toBe(data.wallets); expect(next.settings!.walletSavings).toEqual(data.settings!.walletSavings);
});

it("computes Monthly Deposit Needed live and persists the selected Save over duration", () => {
  const data = createMockData({
    settings: { ...createMockData().settings!, targetFund: 20000, milestoneWallet: "bpi", goalMonths: 3 },
  });
  const setter = vi.fn();
  render(<GoalSetupModal isOpen onClose={vi.fn()} globalData={data} setGlobalData={setter} />);

  // Remaining: 20000 - 4000 = 16000; over 3 months => 5333.34
  expect(screen.getByLabelText("Save over")).toHaveValue("3");
  expect(screen.getByText("Monthly Deposit Needed")).toBeInTheDocument();
  expect(screen.getByText("₱5,333.34")).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("Save over"), { target: { value: "6" } });
  // 16000 / 6 => 2666.67
  expect(screen.getByText("₱2,666.67")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Save Goal" }));
  const next = setter.mock.calls[0][0](data) as UnifiedFinanceData;
  expect(next.settings!.goalMonths).toBe(6);
});

it("starts Edit goal settings collapsed on an existing configured goal and supports sub-items with target sync", () => {
  const data = createMockData();
  const setter = vi.fn();
  render(<GoalSetupModal isOpen onClose={vi.fn()} globalData={data} setGlobalData={setter} />);

  const summary = screen.getByText("Edit goal settings").closest("summary")!;
  expect(summary).toHaveAttribute("aria-expanded", "false");

  fireEvent.change(screen.getByLabelText("Step or item name"), { target: { value: "Flights" } });
  fireEvent.change(screen.getByLabelText("Step amount (₱)"), { target: { value: "25000" } });
  fireEvent.click(screen.getByRole("button", { name: /^Add$/i }));

  fireEvent.change(screen.getByLabelText("Step or item name"), { target: { value: "Hotel" } });
  fireEvent.change(screen.getByLabelText("Step amount (₱)"), { target: { value: "15000" } });
  fireEvent.click(screen.getByRole("button", { name: /^Add$/i }));

  fireEvent.click(screen.getByRole("checkbox", { name: "Mark Flights done" }));
  fireEvent.click(screen.getByRole("button", { name: /Use ₱40,000\.00 as target/i }));
  fireEvent.click(screen.getByRole("button", { name: "Save Goal" }));

  const next = setter.mock.calls[0][0](data) as UnifiedFinanceData;
  expect(next.settings!.targetFund).toBe(40000);
  expect(next.settings!.goalSubItems).toHaveLength(2);
  expect(next.settings!.goalSubItems?.[0]).toMatchObject({ name: "Flights", amount: 25000, completed: true });
  expect(next.settings!.goalSubItems?.[1]).toMatchObject({ name: "Hotel", amount: 15000 });
  expect(next.wallets).toBe(data.wallets);
});

it("creates, edits, and deletes additional independent goals without mutating wallet balances", () => {
  const data = createMockData();
  const setter = vi.fn();
  const onClose = vi.fn();

  render(<GoalSetupModal isOpen editingGoal="new" onClose={onClose} globalData={data} setGlobalData={setter} />);

  // New goal starts with Edit goal settings expanded
  expect(screen.getByText("Edit goal settings").closest("summary")).toHaveAttribute("aria-expanded", "true");
  fireEvent.change(screen.getByLabelText("Goal Name"), { target: { value: "New Lens" } });
  fireEvent.change(screen.getByLabelText("Target Amount (₱)"), { target: { value: "30000" } });
  fireEvent.change(screen.getByLabelText("Linked Wallet (Tracks Progress)"), { target: { value: "gcash" } });
  fireEvent.change(screen.getByLabelText("Save over"), { target: { value: "12" } });
  fireEvent.click(screen.getByRole("button", { name: "Save Goal" }));

  const afterAdd = setter.mock.calls[0][0](data) as UnifiedFinanceData;
  expect(afterAdd.settings!.additionalGoals).toHaveLength(1);
  expect(afterAdd.settings!.additionalGoals?.[0]).toMatchObject({
    name: "New Lens",
    targetAmount: 30000,
    walletId: "gcash",
    months: 12,
  });
  expect(afterAdd.wallets).toBe(data.wallets);

  // Deleting an existing additional goal removes only that goal
  const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
  try {
    const existingGoal = afterAdd.settings!.additionalGoals![0];
    const deleteSetter = vi.fn();
    render(
      <GoalSetupModal
        isOpen
        editingGoal={existingGoal}
        onClose={vi.fn()}
        globalData={afterAdd}
        setGlobalData={deleteSetter}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete goal" }));
    const afterDelete = deleteSetter.mock.calls[0][0](afterAdd) as UnifiedFinanceData;
    expect(afterDelete.settings!.additionalGoals).toEqual([]);
    expect(afterDelete.wallets).toBe(afterAdd.wallets);
  } finally {
    confirmSpy.mockRestore();
  }
});
