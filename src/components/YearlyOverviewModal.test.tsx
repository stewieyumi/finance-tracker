import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { YearlyOverviewModal } from "./YearlyOverviewModal";
import { UnifiedFinanceData } from "../types/finance";

const createMockData = (): UnifiedFinanceData => ({
  wallets: {
    main: 10000,
  },
  library: {
    bills: [
      {
        id: "bill-1",
        name: "Rent",
        amount: 15000,
        dueDay: "5",
        type: "Bill",
        startMonth: "Jan 2026",
      },
    ],
    receivables: [
      {
        id: "rec-1",
        name: "Retainer",
        amount: 30000,
        frequency: "Monthly",
        startMonth: "Jan 2026",
      },
    ],
    shoots: [],
    manualTransactions: [],
  },
  logs: {
    "Jan 2026": {
      billsPaid: ["bill-1"],
      recsCollected: {
        "rec-1": { amountReceived: 30000, collected: true },
      },
    },
  },
  settings: {
    milestoneWallet: "main",
    targetFund: 50000,
    goalName: "Emergency Fund",
    walletLabels: {
      main: "Main Account",
    },
  },
});

describe("YearlyOverviewModal", () => {
  it("does not render when closed", () => {
    const { container } = render(
      <YearlyOverviewModal
        isOpen={false}
        onClose={vi.fn()}
        globalData={createMockData()}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders accessible dialog with correct label", () => {
    render(
      <YearlyOverviewModal
        isOpen={true}
        onClose={vi.fn()}
        globalData={createMockData()}
        selectedYear="2026"
      />
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute("aria-label", "Yearly Overview Modal");
    expect(screen.getByText("Yearly Overview")).toBeInTheDocument();
  });

  it("closes modal on Escape key", () => {
    const onClose = vi.fn();
    render(
      <YearlyOverviewModal
        isOpen={true}
        onClose={onClose}
        globalData={createMockData()}
      />
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes modal on backdrop click", () => {
    const onClose = vi.fn();
    render(
      <YearlyOverviewModal
        isOpen={true}
        onClose={onClose}
        globalData={createMockData()}
      />
    );
    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not close modal when clicking inside modal content", () => {
    const onClose = vi.fn();
    render(
      <YearlyOverviewModal
        isOpen={true}
        onClose={onClose}
        globalData={createMockData()}
      />
    );
    fireEvent.click(screen.getByText("Yearly Overview"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("opens year dropdown when clicked", () => {
    render(
      <YearlyOverviewModal
        isOpen={true}
        onClose={vi.fn()}
        globalData={createMockData()}
        selectedYear="2026"
      />
    );
    const yearButton = screen.getByRole("button", { name: "2026" });
    fireEvent.click(yearButton);

    expect(screen.getByRole("button", { name: "2025" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2027" })).toBeInTheDocument();
  });

  it("updates visible year and closes dropdown when year is selected", () => {
    render(
      <YearlyOverviewModal
        isOpen={true}
        onClose={vi.fn()}
        globalData={createMockData()}
        selectedYear="2026"
      />
    );
    const yearButton = screen.getByRole("button", { name: "2026" });
    fireEvent.click(yearButton);

    const year2027 = screen.getByRole("button", { name: "2027" });
    fireEvent.click(year2027);

    // Visible trigger button should now show 2027
    expect(screen.getByRole("button", { name: "2027" })).toBeInTheDocument();
    // Dropdown list options should no longer be rendered
    expect(screen.queryByRole("button", { name: "2025" })).not.toBeInTheDocument();
  });

  it("clicking within the dropdown does NOT close the modal", () => {
    const onClose = vi.fn();
    render(
      <YearlyOverviewModal
        isOpen={true}
        onClose={onClose}
        globalData={createMockData()}
        selectedYear="2026"
      />
    );
    const yearButton = screen.getByRole("button", { name: "2026" });
    fireEvent.click(yearButton);

    const year2027 = screen.getByRole("button", { name: "2027" });
    fireEvent.click(year2027);

    expect(onClose).not.toHaveBeenCalled();
  });

  it("clicking outside the dropdown closes only the dropdown without closing modal", () => {
    const onClose = vi.fn();
    render(
      <YearlyOverviewModal
        isOpen={true}
        onClose={onClose}
        globalData={createMockData()}
        selectedYear="2026"
      />
    );
    const yearButton = screen.getByRole("button", { name: "2026" });
    fireEvent.click(yearButton);
    expect(screen.getByRole("button", { name: "2025" })).toBeInTheDocument();

    // Click outside dropdown (e.g. on modal header or modal box)
    fireEvent.mouseDown(screen.getByText("Yearly Overview"));

    // Dropdown closes
    expect(screen.queryByRole("button", { name: "2025" })).not.toBeInTheDocument();
    // Modal is NOT closed
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes modal on close button click and done button click", () => {
    const onClose = vi.fn();
    render(
      <YearlyOverviewModal
        isOpen={true}
        onClose={onClose}
        globalData={createMockData()}
      />
    );

    const doneButton = screen.getByRole("button", { name: "Done" });
    fireEvent.click(doneButton);
    expect(onClose).toHaveBeenCalledTimes(1);

    const closeButton = screen.getByTitle("Close (Esc)");
    fireEvent.click(closeButton);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("shows Full Year Recap for past years, Recap (So Far) for the ongoing year, and unlocks future years in December", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2027, 0, 15, 12, 0));
      const data = createMockData();
      data.library.expenses = [
        { id: "e-2026", merchant: "Old Expense", amount: 500, category: "Food & Dining", wallet: "main", date: "2026-06-10" },
        { id: "e-2027", merchant: "New Year Coffee", amount: 180, category: "Food & Dining", wallet: "main", date: "2027-01-05" },
      ];

      // Past year (2026) -> Full Year Recap button
      const { rerender } = render(
        <YearlyOverviewModal isOpen={true} onClose={vi.fn()} globalData={data} selectedYear="2026" />
      );
      expect(screen.getByRole("button", { name: /View 2026 Full Year Recap/i })).toBeInTheDocument();

      // Current ongoing year before December (2027 in Jan 2027) -> Recap (So Far)
      rerender(
        <YearlyOverviewModal isOpen={true} onClose={vi.fn()} globalData={data} selectedYear="2027" />
      );
      const ytdBtn = screen.getByRole("button", { name: /View 2027 Recap \(So Far\)/i });
      expect(ytdBtn).toBeInTheDocument();
      fireEvent.click(ytdBtn);
      vi.useRealTimers();
      const ytdDialog = await screen.findByRole("dialog", { name: "2027 Recap So Far" });
      expect(ytdDialog).toHaveTextContent("In progress · Full in Dec 2027");
      fireEvent.click(screen.getByRole("button", { name: "Close 2027 recap" }));

      // Future year (2028) -> locked notice
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2027, 0, 15, 12, 0));
      rerender(
        <YearlyOverviewModal isOpen={true} onClose={vi.fn()} globalData={data} selectedYear="2028" />
      );
      expect(screen.getByText("2028 Year Recap unlocks in December 2028.")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows 'See Your 2027 Wrapped' story CTA during December 2027 and turns into 'View 2027 Full Year Recap' in 2028", async () => {
    vi.useFakeTimers();
    try {
      const data = createMockData();
      data.library.expenses = [
        { id: "e-2027", merchant: "Holiday Dinner", amount: 1500, category: "Food & Dining", wallet: "main", date: "2027-12-05" },
      ];

      // In December 2027 -> "See Your 2027 Wrapped" opens Wrapped Story
      vi.setSystemTime(new Date(2027, 11, 10, 12, 0));
      const decView = render(
        <YearlyOverviewModal isOpen={true} onClose={vi.fn()} globalData={data} selectedYear="2027" />
      );
      const wrappedBtn = screen.getByRole("button", { name: /See Your 2027 Wrapped/i });
      expect(wrappedBtn).toBeInTheDocument();
      fireEvent.click(wrappedBtn);
      vi.useRealTimers();
      expect(await screen.findByRole("dialog", { name: "2027 Wrapped Story" })).toBeInTheDocument();
      decView.unmount();

      // After December (in Jan 2028) -> turns into regular "View 2027 Full Year Recap" with Replay Story option
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2028, 0, 5, 12, 0));
      render(
        <YearlyOverviewModal isOpen={true} onClose={vi.fn()} globalData={data} selectedYear="2027" />
      );
      const fullBtn = screen.getByRole("button", { name: /View 2027 Full Year Recap/i });
      expect(fullBtn).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /See Your 2027 Wrapped/i })).not.toBeInTheDocument();
      fireEvent.click(fullBtn);
      vi.useRealTimers();
      const fullDialog = await screen.findByRole("dialog", { name: "2027 Year Recap" });
      expect(fullDialog).toHaveTextContent("Replay Story");
    } finally {
      vi.useRealTimers();
    }
  });
});
