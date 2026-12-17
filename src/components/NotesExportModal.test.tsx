import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { UnifiedFinanceData } from "../types/finance";
import { NotesExportModal } from "./NotesExportModal";

const seedData: UnifiedFinanceData = {
  ...INITIAL_UNIFIED_DATA,
  wallets: { main: 15000, savings: 10000 },
  settings: {
    ...INITIAL_UNIFIED_DATA.settings,
    customWallets: [
      { id: "main", label: "Main Account" },
      { id: "savings", label: "Savings" },
    ],
    savingsWalletIds: ["savings"],
  },
  library: {
    bills: [{ id: "b1", name: "Internet", amount: 1699, dueDay: "15", type: "Bill", wallet: "main" }],
    receivables: [{ id: "r1", name: "Salary", amount: 30000, frequency: "Monthly", wallet: "main" }],
    shoots: [{ id: "s1", title: "Product Shoot", date: "2026-12-20", category: "Solo Shoot", status: "Confirmed", completed: false }],
    expenses: [],
  },
  logs: {},
};

describe("NotesExportModal", () => {
  it("opens on the requested section and switches sections cleanly", () => {
    render(
      <NotesExportModal
        isOpen
        onClose={vi.fn()}
        globalData={seedData}
        initialSection="inflows"
      />
    );

    const preview = screen.getByLabelText(/notes preview/i) as HTMLTextAreaElement;
    expect(preview.value).toContain("Inflows:");
    expect(preview.value).toContain("Salary ₱30,000.00 monthly");
    expect(preview.value).not.toContain("Gigs & Tasks:");

    fireEvent.click(screen.getByRole("button", { name: "Gigs & Tasks" }));
    expect(preview.value).toContain("Gigs & Tasks:");
    expect(preview.value).toContain("Product Shoot");

    fireEvent.click(screen.getByRole("button", { name: "Expenses" }));
    expect(screen.getByText(/nothing to export here yet/i)).toBeInTheDocument();
  });

  it("copies exported note text to clipboard", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(
      <NotesExportModal
        isOpen
        onClose={vi.fn()}
        globalData={seedData}
        initialSection="all"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /copy for notes/i }));
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain("Internet");
    expect(writeText.mock.calls[0][0]).toContain("Product Shoot");
  });
});
