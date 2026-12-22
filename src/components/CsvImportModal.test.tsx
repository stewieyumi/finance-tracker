import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { UnifiedFinanceData } from "../types/finance";
import { CsvImportModal } from "./CsvImportModal";

const createData = (): UnifiedFinanceData => ({
  ...INITIAL_UNIFIED_DATA,
  wallets: { main: 5000, maya: 3000 },
  settings: {
    ...INITIAL_UNIFIED_DATA.settings,
    defaultWallet: "main",
    customWallets: [
      { id: "main", label: "BPI", color: "text-blue-400" },
      { id: "maya", label: "Maya", color: "text-emerald-400" },
    ],
  },
  library: {
    ...INITIAL_UNIFIED_DATA.library,
    expenses: [],
    manualTransactions: [],
  },
});

describe("CsvImportModal", () => {
  it("parses pasted CSV, previews rows, and commits selected transactions", () => {
    let state = createData();
    const showToast = vi.fn();
    const onClose = vi.fn();
    const commitTransition = vi.fn(transition => {
      const result = transition(state);
      if (result.ok) state = result.data;
      return result;
    });

    render(
      <CsvImportModal
        isOpen
        onClose={onClose}
        globalData={state}
        commitTransition={commitTransition as any}
        showToast={showToast}
      />
    );

    fireEvent.change(screen.getByLabelText("Paste CSV statement text"), {
      target: {
        value: "Date,Description,Amount\n2026-12-15,Coffee Shop,-180.00\n2026-12-16,Freelance Payment,2500.00",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview transactions" }));

    expect(screen.getByText("Coffee Shop")).toBeInTheDocument();
    expect(screen.getByText("Freelance Payment")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /already included in wallet balance/i })).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: /import 2 transactions/i }));

    expect(commitTransition).toHaveBeenCalledTimes(1);
    expect(state.wallets.main).toBe(5000);
    expect(state.library.expenses?.some(e => e.merchant === "Coffee Shop" && e.amount === 180)).toBe(true);
    expect(state.library.manualTransactions?.some(t => t.title === "Freelance Payment" && t.amount === 2500)).toBe(true);
    expect(showToast).toHaveBeenCalledWith("Imported 1 expense and 1 income from CSV.");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
