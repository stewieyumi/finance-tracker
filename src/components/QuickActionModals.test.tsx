import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { FinanceTransitionCommitter, UnifiedFinanceData } from "../types/finance";
import { QuickActionModals } from "./QuickActionModals";

const createData = (): UnifiedFinanceData => ({
  ...INITIAL_UNIFIED_DATA,
  wallets: { main: 5000 },
  settings: {
    ...INITIAL_UNIFIED_DATA.settings,
    defaultWallet: "main",
    customWallets: [{ id: "main", label: "Main Account", color: "text-blue-400" }],
  },
  library: {
    ...INITIAL_UNIFIED_DATA.library,
    bills: [],
    receivables: [],
    shoots: [],
    expenses: [],
  },
});

const baseProps = () => ({
  selectedMonth: "December 2026",
  globalData: createData(),
  setGlobalData: vi.fn(),
  showToast: vi.fn(),
  onClose: vi.fn(),
  onAddBill: vi.fn(() => ({
    id: "bill-1",
    name: "Fiber Internet",
    amount: 1699,
    dueDay: "15",
    type: "Bill" as const,
    startMonth: "December 2026",
    endMonth: "December 2026",
    wallet: "main",
  })),
  onToggleBillStatus: vi.fn(),
  onAddReceivable: vi.fn(),
  onAddShoot: vi.fn(),
});

describe("QuickActionModals", () => {
  it("opens the Log Expense modal directly with scan options and commits through the authoritative transition", () => {
    let state = createData();
    const commit: FinanceTransitionCommitter = (transition) => {
      const result = transition(state);
      if (result.ok) state = result.data;
      return result;
    };
    const props = baseProps();
    render(<QuickActionModals {...props} activeModal="expense" commitExpenseTransition={commit} />);

    expect(screen.getByRole("dialog", { name: "Log Expense" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Take photo" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Upload image" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Paste receipt text" })).toBeVisible();

    fireEvent.change(screen.getByLabelText("Amount (₱)"), { target: { value: "250" } });
    fireEvent.change(screen.getByLabelText("Merchant / Name"), { target: { value: "Coffee Shop" } });
    fireEvent.click(screen.getByRole("button", { name: /Save Expense/i }));

    expect(state.wallets.main).toBe(4750);
    expect(state.library.expenses).toHaveLength(1);
    expect(state.library.expenses?.[0].merchant).toBe("Coffee Shop");
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("opens Add New Commitment directly and submits via onAddBill", () => {
    const props = baseProps();
    render(<QuickActionModals {...props} activeModal="bill" />);

    expect(screen.getByRole("dialog", { name: "Add New Commitment" })).toBeVisible();
    fireEvent.change(screen.getByLabelText("Amount (₱)"), { target: { value: "1699" } });
    fireEvent.change(screen.getByLabelText("Commitment Name"), { target: { value: "Fiber Internet" } });
    fireEvent.submit(screen.getByLabelText("Commitment Name").closest("form")!);

    expect(props.onAddBill).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Fiber Internet", amount: 1699, wallet: "main" }),
    );
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("opens Add New Inflow directly and submits via onAddReceivable", () => {
    const props = baseProps();
    render(<QuickActionModals {...props} activeModal="inflow" />);

    expect(screen.getByRole("dialog", { name: "Add New Inflow" })).toBeVisible();
    fireEvent.change(screen.getByLabelText("Amount (₱)"), { target: { value: "12000" } });
    fireEvent.change(screen.getByLabelText("Inflow Name"), { target: { value: "Client Retainer" } });
    fireEvent.submit(screen.getByLabelText("Inflow Name").closest("form")!);

    expect(props.onAddReceivable).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Client Retainer", amount: 12000, wallet: "main" }),
    );
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("opens Add New Gig directly and submits via onAddShoot", () => {
    const props = baseProps();
    render(<QuickActionModals {...props} activeModal="gig" />);

    expect(screen.getByRole("dialog", { name: "Add New Gig" })).toBeVisible();
    fireEvent.change(screen.getByLabelText("Gig / Project Title"), { target: { value: "Brand Shoot" } });
    fireEvent.click(screen.getByRole("button", { name: /Add Gig/i }));

    expect(props.onAddShoot).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Brand Shoot", category: "Solo Shoot", status: "Confirmed" }),
    );
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});
