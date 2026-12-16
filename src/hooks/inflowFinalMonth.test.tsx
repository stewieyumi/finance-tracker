import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { EditFormData, UnifiedFinanceData } from "../types/finance";
import { applyReceivableEdit } from "./useReceivableSaveActions";
import { applyReceivableStatusToggle } from "./useReceivableActions";
import { useFinanceCalculations } from "./useFinanceCalculations";
import { useNotifications } from "./useNotifications";
import { calculateCashflowMomentum } from "../utils/financialAnalytics";
import { isValidFinanceBackup } from "../utils/validationHelpers";
import { ReceivableEditModal } from "../components/ReceivableEditModal";

function seedSalaryData(endMonth?: string, decCollected = true): UnifiedFinanceData {
  return {
    ...INITIAL_UNIFIED_DATA,
    wallets: { main: 10000 },
    settings: {
      ...INITIAL_UNIFIED_DATA.settings,
      defaultWallet: "main",
      customWallets: [{ id: "main", label: "Main Account", color: "text-blue-400" }],
    },
    library: {
      bills: [],
      shoots: [],
      expenses: [],
      manualTransactions: [],
      receivables: [
        {
          id: "salary-1",
          name: "Old Job Salary",
          amount: 30000,
          category: "Salary",
          frequency: "Bi-monthly",
          biMonthlyDays: [15, 30],
          wallet: "main",
          startMonth: "September 2026",
          ...(endMonth ? { endMonth } : {}),
        },
      ],
    },
    logs: {
      "September 2026": {
        billsPaid: [],
        recsCollected: { "salary-1": { amountReceived: 30000, collected: true } },
        receivableSettlements: {
          "salary-1": [{ id: "r-sep", amount: 30000, walletCredit: 30000, wallet: "main", receivedAt: "2026-09-30T10:00:00.000Z" }],
        },
      },
      "October 2026": {
        billsPaid: [],
        recsCollected: { "salary-1": { amountReceived: 30000, collected: true } },
        receivableSettlements: {
          "salary-1": [{ id: "r-oct", amount: 30000, walletCredit: 30000, wallet: "main", receivedAt: "2026-10-30T10:00:00.000Z" }],
        },
      },
      "November 2026": {
        billsPaid: [],
        recsCollected: { "salary-1": { amountReceived: 30000, collected: true } },
        receivableSettlements: {
          "salary-1": [{ id: "r-nov", amount: 30000, walletCredit: 30000, wallet: "main", receivedAt: "2026-11-30T10:00:00.000Z" }],
        },
      },
      ...(decCollected
        ? {
            "December 2026": {
              billsPaid: [],
              recsCollected: { "salary-1": { amountReceived: 30000, collected: true } },
              receivableSettlements: {
                "salary-1": [{ id: "r-dec", amount: 30000, walletCredit: 30000, wallet: "main", receivedAt: "2026-12-16T10:00:00.000Z" }],
              },
            },
          }
        : {}),
    },
  };
}

describe("Recurring inflow final month (endMonth)", () => {
  it("allows setting and clearing endMonth on a recurring inflow with receipt history, and blocks invalid bounds", () => {
    const data = seedSalaryData(undefined, true);

    const setEnd = applyReceivableEdit(data, "salary-1", { endMonth: "December 2026" }, 30000, "December 2026");
    expect(setEnd.ok).toBe(true);
    expect(setEnd.data.library.receivables[0].endMonth).toBe("December 2026");

    // Cannot set earlier than recorded December receipt
    const tooEarlyForHistory = applyReceivableEdit(setEnd.data, "salary-1", { endMonth: "November 2026" }, 30000, "December 2026");
    expect(tooEarlyForHistory.ok).toBe(false);

    // Cannot set earlier than startMonth
    const tooEarlyForStart = applyReceivableEdit(data, "salary-1", { endMonth: "August 2026" }, 30000, "December 2026");
    expect(tooEarlyForStart.ok).toBe(false);

    // Clearing endMonth resumes recurring schedule
    const cleared = applyReceivableEdit(setEnd.data, "salary-1", { endMonth: "" }, 30000, "December 2026");
    expect(cleared.ok).toBe(true);
    expect(cleared.data.library.receivables[0].endMonth).toBeUndefined();
  });

  it("keeps past and final month visible on Plan, hides upcoming months after final pay is collected, and surfaces uncollected final pay until received", () => {
    const collectedData = seedSalaryData("December 2026", true);

    const decView = renderHook(() => useFinanceCalculations(collectedData, "December 2026"));
    expect(decView.result.current.activeReceivables).toHaveLength(1);
    expect(decView.result.current.activeReceivables[0].collected).toBe(true);

    const janView = renderHook(() => useFinanceCalculations(collectedData, "January 2027"));
    expect(janView.result.current.activeReceivables).toHaveLength(0);

    const febView = renderHook(() => useFinanceCalculations(collectedData, "February 2027"));
    expect(febView.result.current.activeReceivables).toHaveLength(0);

    // When December final pay is still unpaid, January surfaces December's final pay (never creates a January occurrence)
    const unpaidData = seedSalaryData("December 2026", false);
    const janUnpaid = renderHook(() => useFinanceCalculations(unpaidData, "January 2027"));
    expect(janUnpaid.result.current.activeReceivables).toHaveLength(1);
    expect(janUnpaid.result.current.activeReceivables[0].targetMonthForDue).toBe("December 2026");

    // Collecting that final December pay credits the wallet and removes it from January immediately
    const collectedOutcome = applyReceivableStatusToggle(
      unpaidData,
      janUnpaid.result.current.activeReceivables[0],
      "January 2027",
    );
    expect(collectedOutcome.ok).toBe(true);
    expect(collectedOutcome.data.wallets.main).toBe(40000);

    const janAfterCollect = renderHook(() => useFinanceCalculations(collectedOutcome.data, "January 2027"));
    expect(janAfterCollect.result.current.activeReceivables).toHaveLength(0);
  });

  it("preserves Sep-Dec bars in 6-Month Cashflow Momentum and removes ended salary from Jan-Feb projections", () => {
    const data = seedSalaryData("December 2026", true);
    const momentum = calculateCashflowMomentum(data, "December 2026");

    expect(momentum.map(item => [item.month, item.inflow])).toEqual([
      ["Sep", 30000],
      ["Oct", 30000],
      ["Nov", 30000],
      ["Dec", 30000],
      ["Jan", 0],
      ["Feb", 0],
    ]);
  });

  it("stops firing payday notifications after endMonth once collected", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2027-01-15T09:00:00"));
      const data = seedSalaryData("December 2026", true);
      const { result } = renderHook(() => useNotifications(data));
      expect(result.current.some(n => n.message.includes("Old Job Salary") || n.title.includes("Old Job Salary"))).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("validates receivable endMonth in backup imports", () => {
    const valid = seedSalaryData("December 2026", true);
    expect(isValidFinanceBackup(valid)).toBe(true);

    const invalid = seedSalaryData("not-a-month", true);
    expect(isValidFinanceBackup(invalid)).toBe(false);
  });

  it("toggles endMonth via the Final pay checkbox in ReceivableEditModal", () => {
    let form: EditFormData = {
      name: "Old Job Salary",
      amount: 30000,
      frequency: "Bi-monthly",
      biMonthlyDays: [15, 30],
      wallet: "main",
      category: "Salary",
    };
    const onChange: React.Dispatch<React.SetStateAction<EditFormData>> = vi.fn((next) => {
      form = typeof next === "function" ? next(form) : next;
    });

    const { rerender } = render(
      <ReceivableEditModal
        editingId="salary-1"
        selectedMonth="December 2026"
        editForm={form}
        categoriesList={["Salary", "Other"]}
        allWallets={[{ id: "main", label: "Main Account" }]}
        onChange={onChange}
        onCancel={vi.fn()}
        onDelete={vi.fn()}
        onSave={vi.fn()}
      />,
    );

    const checkbox = screen.getByRole("checkbox", { name: /Final pay — stop after December 2026/i });
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);
    expect(form.endMonth).toBe("December 2026");

    rerender(
      <ReceivableEditModal
        editingId="salary-1"
        selectedMonth="December 2026"
        editForm={form}
        categoriesList={["Salary", "Other"]}
        allWallets={[{ id: "main", label: "Main Account" }]}
        onChange={onChange}
        onCancel={vi.fn()}
        onDelete={vi.fn()}
        onSave={vi.fn()}
      />,
    );

    expect(screen.getByLabelText("Final month")).toHaveValue("December 2026");
    fireEvent.click(screen.getByRole("checkbox", { name: /Final pay — stop after December 2026/i }));
    expect(form.endMonth).toBe("");
  });
});
