import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { DashboardTab } from "./DashboardTab";
import { TransactionHistoryItem, BillViewModel, PaydayExecution } from "../types/finance";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import { calculateSafeToSpend } from "../utils/financialAnalytics";
import React from "react";

const mockTransactions: TransactionHistoryItem[] = [
  { id: "tx1", title: "Test Inflow", amount: 100, type: "inflow", date: "2026-09-01T12:00:00", wallet: "main" },
];

describe("DashboardTab", () => {
  const defaultProps = {
    globalData: {
      ...INITIAL_UNIFIED_DATA,
      settings: { ...INITIAL_UNIFIED_DATA.settings, perPayoutSalary: 15000 },
      wallets: { main: 5000, savings: 2000 },
      library: {
        ...INITIAL_UNIFIED_DATA.library,
        bills: [
          {
            id: "loan-1",
            name: "MacBook",
            amount: 1500,
            dueDay: "15",
            type: "Loan / Installment" as const,
            startMonth: "January 2026",
            endMonth: "December 2026"
          }
        ]
      }
    },
    targetMilestoneFund: 10000,
    totalLiquid: 7000,
    fundProgressPercent: "50.0",
    totalPendingReceivables: 3200,
    monthIncomeCollected: 12500,
    selectedMonth: "September 2026",
    priorityUnpaidSum: 1500,
    totalUnpaidCommitments: 4000,
    overdueBills: [] as BillViewModel[],
    overdueSum: 0,
    paydayAllocations: { main: 2500, savings: 1000 },
    remainingBuffer: 500,
    isViewingCurrentMonth: true,
    hasExecutedToday: false,
    latestExecution: undefined as PaydayExecution | undefined,
    recentTransactions: mockTransactions,
    onOpenSettings: vi.fn(),
    onExecutePaydaySplit: vi.fn(),
    onUndoPaydaySplit: vi.fn(),
    onJumpToOverdue: vi.fn(),
    onCommitWallet: vi.fn(),
    onIncrementWallet: vi.fn(),
    onCopySummary: vi.fn(),
    formatDateTime: (d: string) => d,
    onNavigateToWallets: vi.fn(),
    onNavigateToOps: vi.fn(),
    onNavigateToExpenses: vi.fn(),
    onOpenAnalytics: vi.fn(),
    onOpenYearlyModal: vi.fn(),
    onOpenLedger: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders transaction history", () => {
    render(<DashboardTab {...defaultProps} />);
    expect(screen.getByText("Test Inflow")).toBeInTheDocument();
  });

  it("calls onCopySummary when Copy Summary is clicked", () => {
    render(<DashboardTab {...defaultProps} />);
    fireEvent.click(screen.getByText("Copy Summary"));
    expect(defaultProps.onCopySummary).toHaveBeenCalled();
  });

  it("renders Slide 1 Financial Overview with Fund Progress, Pending Inflows, and Income", () => {
    render(<DashboardTab {...defaultProps} />);
    expect(screen.getByText("Financial Overview")).toBeInTheDocument();
    expect(screen.getByText("50.0%")).toBeInTheDocument();
    expect(screen.getByText("₱3,200.00")).toBeInTheDocument();
    expect(screen.getByText("₱12,500.00")).toBeInTheDocument();
  });

  it("renders Slide 2 Safe to Spend using authoritative calculation", () => {
    render(<DashboardTab {...defaultProps} />);
    expect(screen.getByText("Safe to Spend")).toBeInTheDocument();
    const expected = calculateSafeToSpend(defaultProps.totalLiquid, defaultProps.totalUnpaidCommitments);
    expect(expected).toBe(3000);
    expect(screen.getByText("₱3,000.00")).toBeInTheDocument();
  });

  it("calls onOpenAnalytics when Safe to Spend card is active and clicked anywhere or via Runway & Details", () => {
    render(<DashboardTab {...defaultProps} />);
    // Advance to Slide 2
    fireEvent.click(screen.getByLabelText("Go to slide 2"));

    const safeToSpendCard = screen.getByRole("button", { name: /Safe to Spend/i });
    expect(safeToSpendCard).toBeInTheDocument();

    // Clicking anywhere on the card triggers onOpenAnalytics
    fireEvent.click(safeToSpendCard);
    expect(defaultProps.onOpenAnalytics).toHaveBeenCalledTimes(1);

    // Clicking specifically on Runway & Details cue triggers onOpenAnalytics
    fireEvent.click(screen.getByText(/Runway & Details/i));
    expect(defaultProps.onOpenAnalytics).toHaveBeenCalledTimes(2);

    // Keyboard activation (Enter key) also triggers onOpenAnalytics
    fireEvent.keyDown(safeToSpendCard, { key: "Enter" });
    expect(defaultProps.onOpenAnalytics).toHaveBeenCalledTimes(3);
  });

  it("ensures all four carousel slides use the shared uniform card dimensions and classes", () => {
    const { container } = render(<DashboardTab {...defaultProps} />);
    const cards = container.querySelectorAll(".snap-center > div");
    expect(cards.length).toBe(4);
    cards.forEach((card) => {
      expect(card.className).toContain("h-[156px]");
      expect(card.className).toContain("sm:min-h-[160px]");
      expect(card.className).toContain("rounded-3xl");
      expect(card.className).toContain("p-5");
      expect(card.className).toContain("sm:p-6");
      expect(card.className).toContain("dashboard-material");
    });
  });

  it("renders Slide 3 Active Debt with loan count and runway action", () => {
    render(<DashboardTab {...defaultProps} />);
    expect(screen.getByText("Active Debt")).toBeInTheDocument();
    expect(screen.getByText(/1 Active Loan/i)).toBeInTheDocument();
    expect(screen.getByText(/View Debt Runway/i)).toBeInTheDocument();
  });

  it("renders Slide 4 Yearly Overview with selected year and annual summary action", () => {
    render(<DashboardTab {...defaultProps} />);
    expect(screen.getByText("Yearly Overview")).toBeInTheDocument();
    expect(screen.getByText("2026 Summary")).toBeInTheDocument();
    expect(screen.getByText(/Open Annual Summary/i)).toBeInTheDocument();
  });

  it("renders 4 pagination dots for the 4 carousel slides", () => {
    render(<DashboardTab {...defaultProps} />);
    expect(screen.getByLabelText("Go to slide 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Go to slide 2")).toBeInTheDocument();
    expect(screen.getByLabelText("Go to slide 3")).toBeInTheDocument();
    expect(screen.getByLabelText("Go to slide 4")).toBeInTheDocument();
  });

  it("keeps owned cash visible while excluding wallet Savings from Safe to Spend", () => {
    const data = { ...defaultProps.globalData, settings: { ...defaultProps.globalData.settings, walletSavings: { main: 4000 } } };
    render(<DashboardTab {...defaultProps} globalData={data} />);
    expect(screen.getByRole("button", { name: /Wallets.*Total cash/ })).toHaveTextContent("Savings ₱4,000.00 · Available ₱3,000.00");
    expect(screen.getByRole("button", { name: "Safe to Spend, View Runway and Details" })).toHaveTextContent("₱0.00");
  });

  it("shows total cash in a wallet shortcut", () => {
    render(<DashboardTab {...defaultProps} />);
    const walletCard = screen.getByRole("button", { name: /Wallets.*total cash across 2 wallets/i });
    expect(walletCard).toHaveTextContent("₱7,000.00");
    fireEvent.click(walletCard);
    expect(defaultProps.onNavigateToWallets).toHaveBeenCalled();
  });

  it("renders compact Upcoming card and opens UpcomingModal on click, then CTA navigates to Commitments", () => {
    render(<DashboardTab {...defaultProps} />);
    expect(screen.getByText("₱4,000.00")).toBeInTheDocument();
    const upcomingCard = screen.getByRole("button", { name: /^Upcoming\b/ });
    fireEvent.click(upcomingCard);

    // Modal should now be visible
    expect(screen.getByRole("dialog", { name: "Upcoming Commitments Modal" })).toBeInTheDocument();
    expect(screen.getByText("Total Unpaid")).toBeInTheDocument();

    // Clicking CTA "View All Commitments" navigates to operations bills
    const viewAllBtn = screen.getByText("View All Commitments");
    fireEvent.click(viewAllBtn);
    expect(defaultProps.onNavigateToOps).toHaveBeenCalledWith("bills");
  });

  it("renders overdue indicator and opens UpcomingModal with overdue banner, allowing jump to overdue", () => {
    const overdueBill: BillViewModel = {
      id: "bill-overdue",
      name: "Electric Bill",
      amount: 2500,
      baseAmount: 2500,
      dueDay: "5",
      type: "Bill",
      paid: false,
      startMonth: "Sep 2026",
      endMonth: "Sep 2026",
      targetMonthForDue: "Sep 2026",
      daysLeft: -3,
      isOverridden: false
    };

    render(
      <DashboardTab
        {...defaultProps}
        overdueBills={[overdueBill]}
        overdueSum={2500}
      />
    );

    expect(screen.getByText("1 overdue")).toBeInTheDocument();
    const upcomingCard = screen.getByRole("button", { name: /^Upcoming\b.*1 overdue/ });
    fireEvent.click(upcomingCard);

    // Modal should be open and display overdue warning banner
    expect(screen.getByRole("dialog", { name: "Upcoming Commitments Modal" })).toBeInTheDocument();
    expect(screen.getByText("1 Overdue Commitment")).toBeInTheDocument();

    // Clicking the overdue banner jumps to overdue
    const overdueBanner = screen.getByRole("button", { name: /1 Overdue Commitment/ });
    expect(overdueBanner).toBeTruthy();
    fireEvent.click(overdueBanner!);
    expect(defaultProps.onJumpToOverdue).toHaveBeenCalled();
  });

  it("offers Budget Plan for irregular incomes without an extra Income at your pace card", () => {
    render(<DashboardTab {...defaultProps} globalData={{ ...defaultProps.globalData, settings: { ...defaultProps.globalData.settings, perPayoutSalary: 0 } }} />);
    expect(screen.getByRole("button", { name: /^Budget Plan/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Income at your pace" })).not.toBeInTheDocument();
  });

  it("opens Budget Plan on its planning tab and restores focus when closed", async () => {
    render(<DashboardTab {...defaultProps} />);
    const opener = screen.getByRole("button", { name: /^Budget Plan/ }); opener.focus(); fireEvent.click(opener);
    const dialog = await screen.findByRole("dialog", { name: "Budget Plan" });
    expect(within(dialog).getByRole("tab", { name: "Budget" })).toHaveAttribute("aria-selected", "true");
    expect(defaultProps.onExecutePaydaySplit).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" }); expect(opener).toHaveFocus();
  });

  it("uses actual income or existing cash allocation instead of executing a configured salary on open", async () => {
    render(<DashboardTab {...defaultProps} />); fireEvent.click(screen.getByRole("button", { name: /^Budget Plan/ }));
    fireEvent.click(await screen.findByRole("tab", { name: "Auto-Distribute" }));
    expect(screen.getByLabelText("Which money are you allocating?")).toHaveValue("existing");
    expect(defaultProps.onExecutePaydaySplit).not.toHaveBeenCalled();
  });

  it("keeps historical payday Undo accessible after the rename", async () => {
    render(<DashboardTab {...defaultProps} latestExecution={{ id: "exec-1", date: "2026-09-15", timestamp: 1, allocations: { main: 2500 }, billContributions: [] }} />);
    fireEvent.click(screen.getByRole("button", { name: /^Budget Plan/ })); fireEvent.click(await screen.findByRole("tab", { name: "Auto-Distribute" }));
    fireEvent.click(screen.getByText("Earlier regular-pay distribution")); fireEvent.click(screen.getByRole("button", { name: "Undo earlier distribution" }));
    expect(defaultProps.onUndoPaydaySplit).toHaveBeenCalledWith("exec-1");
  });

  it("does not render a separate Quick Actions card on Dashboard and keeps Getting Started accessible", () => {
    render(<DashboardTab {...defaultProps} />);
    expect(screen.queryByRole("region", { name: "Quick Actions" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Getting Started" })).toBeInTheDocument();
  });

  it("derives checklist indicators from usable funds and saved entries without recording completion", () => {
    const data = structuredClone(INITIAL_UNIFIED_DATA);
    // Extra zero-balance wallets alone do not mean a starting balance is ready.
    data.settings = { ...data.settings, customWallets: [...data.settings!.customWallets!, { id: "extra", label: "Extra" }] };
    data.wallets.extra = 0;
    const { rerender } = render(<DashboardTab {...defaultProps} globalData={data} />);
    fireEvent.click(screen.getByRole("button", { name: "Getting Started" }));
    const guide = screen.getByRole("dialog", { name: "Getting Started" });
    expect(within(guide).getAllByText("Not added yet")).toHaveLength(4);
    const funded = structuredClone(data); funded.wallets.main = 100;
    funded.library.expenses = [{ id: "expense", merchant: "Lunch", amount: 10, category: "Other", wallet: "main", date: "2026-11-20" }];
    funded.library.receivables = [{ id: "inflow", name: "Client", amount: 0, amountUnspecified: true, frequency: "No Specific Date" }];
    funded.library.bills = [{ id: "bill", name: "Internet", amount: 50, dueDay: "20", type: "Bill" }];
    const before = structuredClone(funded);
    rerender(<DashboardTab {...defaultProps} globalData={funded} />);
    expect(within(guide).getByText("Balance ready")).toBeInTheDocument();
    expect(within(guide).getAllByText("Already added")).toHaveLength(3);
    expect(within(guide).queryByText("Not added yet")).not.toBeInTheDocument();
    expect(funded).toEqual(before);
    expect(defaultProps.onCommitWallet).not.toHaveBeenCalled(); expect(defaultProps.onExecutePaydaySplit).not.toHaveBeenCalled();
    rerender(<DashboardTab {...defaultProps} globalData={data} />);
    expect(within(guide).getAllByText("Not added yet")).toHaveLength(4);
  });

  it.each([
    ["Start with a wallet", "wallets"],
    ["Record your first expense", "expenses"],
    ["Set up a commitment", "bills"],
  ])("Getting Started routes %s without executing financial actions", (title, destination) => {
    render(<DashboardTab {...defaultProps} />);
    fireEvent.click(screen.getByRole("button", { name: "Getting Started" }));
    const dialog = screen.getByRole("dialog", { name: "Getting Started" });
    expect(dialog).toHaveFocus();
    fireEvent.click(within(dialog).getByRole("button", { name: new RegExp(`^${title}`) }));
    expect(screen.queryByRole("dialog", { name: "Getting Started" })).not.toBeInTheDocument();
    expect(defaultProps.onNavigateToWallets).toHaveBeenCalledTimes(destination === "wallets" ? 1 : 0);
    expect(defaultProps.onNavigateToExpenses).toHaveBeenCalledTimes(destination === "expenses" ? 1 : 0);
    if (destination === "bills") expect(defaultProps.onNavigateToOps).toHaveBeenCalledExactlyOnceWith("bills");
    else expect(defaultProps.onNavigateToOps).not.toHaveBeenCalled();
    expect(defaultProps.onCommitWallet).not.toHaveBeenCalled();
    expect(defaultProps.onIncrementWallet).not.toHaveBeenCalled();
    expect(defaultProps.onExecutePaydaySplit).not.toHaveBeenCalled();
  });

  it("lets beginners dismiss and reopen the guide without saving data", () => {
    render(<DashboardTab {...defaultProps} />);
    const opener = screen.getByRole("button", { name: "Getting Started" });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(opener).toHaveFocus();
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog", { name: "Getting Started" })).not.toBeInTheDocument();
    expect(defaultProps.onNavigateToWallets).not.toHaveBeenCalled();
    expect(defaultProps.onNavigateToExpenses).not.toHaveBeenCalled();
    expect(defaultProps.onNavigateToOps).not.toHaveBeenCalled();
  });

  it("calls onOpenLedger when View Ledger is clicked in Recent Activity", () => {
    render(<DashboardTab {...defaultProps} />);
    fireEvent.click(screen.getByText("View Ledger"));
    expect(defaultProps.onOpenLedger).toHaveBeenCalled();
  });

  it("opens the Debt tab directly from the active debt card", () => {
    render(<DashboardTab {...defaultProps} />);
    fireEvent.click(screen.getByLabelText('Go to slide 3'));
    fireEvent.click(screen.getByRole('button', { name: 'Active Debt, View Debt Runway' }));
    expect(defaultProps.onOpenAnalytics).toHaveBeenCalledWith('debt');
    expect(screen.queryByText('100% Debt-Free')).not.toBeInTheDocument();
  });

  it("navigates all slides with pagination dots and has no side-arrow controls", () => {
    render(<DashboardTab {...defaultProps} />);
    for (const number of [1, 2, 3, 4, 3, 2, 1]) {
      fireEvent.click(screen.getByLabelText(`Go to slide ${number}`));
      expect(screen.getByLabelText(`Go to slide ${number}`)).toHaveAttribute("aria-current", "true");
      expect(screen.queryByLabelText("Next slide")).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Previous slide")).not.toBeInTheDocument();
    }
    expect(defaultProps.onOpenAnalytics).not.toHaveBeenCalled();
    expect(defaultProps.onOpenYearlyModal).not.toHaveBeenCalled();
  });

  it("invokes onConfigureGoal when milestone goal card is clicked", () => {
    const onConfigureGoal = vi.fn();
    render(<DashboardTab {...defaultProps} onConfigureGoal={onConfigureGoal} />);
    const goalCard = screen.getByText("Tap to set a goal...").closest("div[role='button']");
    expect(goalCard).toBeInTheDocument();
    fireEvent.click(goalCard!);
    expect(onConfigureGoal).toHaveBeenCalledTimes(1);
  });

  it("characterizes recent transaction wallet label resolution from globalData.settings.walletLabels", () => {
    const propsWithLabels = {
      ...defaultProps,
      globalData: {
        ...defaultProps.globalData,
        settings: {
          ...defaultProps.globalData.settings,
          walletLabels: { main: "Primary Account" }
        }
      }
    };
    render(<DashboardTab {...propsWithLabels} />);
    expect(screen.getByText("Primary Account")).toBeInTheDocument();
  });

  it("resolves active custom wallet IDs in recent transactions when walletLabels is merged into settings", () => {
    const customTx: TransactionHistoryItem[] = [
      { id: "tx-dash-cw", title: "Recent Deposit", amount: 500, type: "inflow", date: "2026-09-01", wallet: "cw_active_456" }
    ];
    const props = {
      ...defaultProps,
      recentTransactions: customTx,
      globalData: {
        ...defaultProps.globalData,
        settings: {
          ...defaultProps.globalData.settings,
          walletLabels: {
            main: "Main Account",
            cw_active_456: "Production Vault"
          }
        }
      }
    };
    render(<DashboardTab {...props} />);
    expect(screen.getByText("Production Vault")).toBeInTheDocument();
  });
  it("shows actual income separately from unverified historical amounts and review notices", () => {
    render(<DashboardTab {...defaultProps} monthIncomeCollected={800} incomeReport={{ actual: 800, historicalDateUnverified: 200, needsReview: true }} />);
    expect(screen.getByText("₱800.00")).toBeInTheDocument();
    expect(screen.getByText("Historical income — date unverified")).toBeInTheDocument();
    expect(screen.getByText("₱200.00")).toBeInTheDocument();
    expect(screen.getByText("Saved under this period; excluded from actual income.")).toBeInTheDocument();
    expect(screen.getByText("Income history needs review. Check receipt details before relying on this total.")).toBeInTheDocument();
  });

  it("resolves milestone goal progress from the active default wallet when milestoneWallet is unset", () => {
    const data = structuredClone(INITIAL_UNIFIED_DATA);
    data.wallets = { cw_primary: 4250 };
    data.settings = {
      ...data.settings,
      milestoneWallet: undefined,
      defaultWallet: "cw_primary",
      goalName: "Emergency Fund",
      customWallets: [{ id: "cw_primary", label: "Primary Bank" }],
    };
    render(<DashboardTab {...defaultProps} globalData={data} targetMilestoneFund={10000} />);
    const goalsSection = screen.getByRole("region", { name: "Goals" });
    expect(within(goalsSection).getByText("4,250.00")).toBeInTheDocument();
    expect(within(goalsSection).getByText("42.5%")).toBeInTheDocument();
  });

  const withMemoryStorage = async (run: () => void | Promise<void>) => {
    const store = new Map<string, string>();
    const originalStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
        clear: () => { store.clear(); },
      },
    });
    try {
      await run();
    } finally {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: originalStorage,
      });
    }
  };

  it("shows Previous Month Recap banner once above the cards, reminds user it stays in Dashboard cards, and reopens full recap from Slide 3", async () => {
    await withMemoryStorage(async () => {
      const data = structuredClone(INITIAL_UNIFIED_DATA);
      data.wallets = { main: 5000 };
      data.library.bills = [
        { id: "b1", name: "Fiber Internet", amount: 1500, dueDay: "10", type: "Bill", wallet: "main" },
      ];
      data.library.expenses = [
        { id: "e-jul", merchant: "Groceries", amount: 1000, category: "Food & Dining", wallet: "main", date: "2026-07-12" },
        { id: "e-aug-1", merchant: "Dinner", amount: 1500, category: "Food & Dining", wallet: "main", date: "2026-08-10" },
      ];
      data.logs = {
        "August 2026": {
          billsPaid: ["b1"],
          billSettlements: {
            b1: [{ id: "bs1", paidAt: "2026-08-10", amount: 1500, wallet: "main", walletDebit: 1500 }],
          },
        },
      };
      const onOpenLedger = vi.fn();
      const onBudgetMessage = vi.fn();
      const { container } = render(
        <DashboardTab
          {...defaultProps}
          selectedMonth="September 2026"
          globalData={data}
          onOpenLedger={onOpenLedger}
          onBudgetMessage={onBudgetMessage}
        />
      );

      // Carousel keeps Recap as Slide 3 so user can revisit anytime
      const slides = Array.from(container.querySelectorAll(".snap-center > div"));
      expect(slides).toHaveLength(5);
      expect(slides[0].textContent).toContain("Financial Overview");
      expect(slides[1].textContent).toContain("Safe to Spend");
      expect(slides[2].textContent).toContain("August 2026 Recap");
      expect(slides[3].textContent).toContain("Active Debt");
      expect(slides[4].textContent).toContain("Yearly Overview");

      // Dismissible recap banner sits above the cards on first view
      const recapBanner = screen.getByRole("region", { name: "August 2026 Recap" });
      expect(within(recapBanner).getByText("+200% vs July")).toBeInTheDocument();
      expect(within(recapBanner).getByText("Food & Dining")).toBeInTheDocument();

      // Clicking the top banner opens Full Recap modal, shows Dashboard cards reminder, and hides the top banner
      fireEvent.click(screen.getByRole("button", { name: "Open August 2026 full recap" }));
      expect(screen.queryByRole("region", { name: "August 2026 Recap" })).not.toBeInTheDocument();
      const dialog = await screen.findByRole("dialog", { name: "August 2026 Full Recap" });
      expect(within(dialog).getByText("Spending by Category")).toBeInTheDocument();
      expect(within(dialog).getByText("Top Expenses")).toBeInTheDocument();
      expect(within(within(dialog).getByRole("region", { name: "Top expenses" })).getByText("Dinner")).toBeInTheDocument();
      expect(within(dialog).getByText("Fiber Internet")).toBeInTheDocument();
      expect(within(dialog).getByText(/Revisit anytime in your Dashboard cards/i)).toBeInTheDocument();

      // Closing modal triggers reminder toast
      fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
      expect(onBudgetMessage).toHaveBeenCalledWith(expect.stringMatching(/Dashboard cards/i));

      // User can still revisit the Full Recap anytime via Slide 3 card
      fireEvent.click(screen.getByLabelText("Go to slide 3"));
      fireEvent.click(screen.getByRole("button", { name: "August 2026 Recap, View Full Recap" }));
      const reopened = await screen.findByRole("dialog", { name: "August 2026 Full Recap" });
      fireEvent.click(within(reopened).getByRole("button", { name: /Review History/i }));
      expect(onOpenLedger).toHaveBeenCalledTimes(1);
    });
  });

  it("allows closing the recap banner directly and reminds the user it stays in Dashboard cards", async () => {
    await withMemoryStorage(() => {
      const data = structuredClone(INITIAL_UNIFIED_DATA);
      data.wallets = { main: 5000 };
      data.library.expenses = [
        { id: "e-aug-1", merchant: "Coffee", amount: 250, category: "Food & Dining", wallet: "main", date: "2026-08-10" },
      ];
      const onBudgetMessage = vi.fn();

      const view = render(
        <DashboardTab
          {...defaultProps}
          selectedMonth="September 2026"
          globalData={data}
          onBudgetMessage={onBudgetMessage}
        />
      );

      expect(screen.getByRole("region", { name: "August 2026 Recap" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Dismiss August 2026 recap" }));
      expect(screen.queryByRole("region", { name: "August 2026 Recap" })).not.toBeInTheDocument();
      expect(screen.queryByRole("dialog", { name: "August 2026 Full Recap" })).not.toBeInTheDocument();
      expect(onBudgetMessage).toHaveBeenCalledWith(expect.stringMatching(/Dashboard cards/i));

      // Re-mounting stays dismissed for that month
      view.unmount();
      render(
        <DashboardTab
          {...defaultProps}
          selectedMonth="September 2026"
          globalData={data}
        />
      );
      expect(screen.queryByRole("region", { name: "August 2026 Recap" })).not.toBeInTheDocument();
    });
  });

  it("expands Gigs & Tasks Done, Most Visited, and Peak Spending Day into detail modals and shows Year Recap in January", async () => {
    await withMemoryStorage(async () => {
      const data = structuredClone(INITIAL_UNIFIED_DATA);
      data.wallets = { main: 10000 };
      data.library.expenses = [
        { id: "e-1", merchant: "Jollibee", amount: 280, category: "Food & Dining", wallet: "main", date: "2026-12-05" },
        { id: "e-2", merchant: "Jollibee", amount: 320, category: "Food & Dining", wallet: "main", date: "2026-12-12" },
        { id: "e-3", merchant: "SM Supermarket", amount: 1800, category: "Food & Dining", wallet: "main", date: "2026-12-12" },
      ];
      data.library.shoots = [
        { id: "g-1", title: "Holiday Campaign Shoot", date: "2026-12-18", category: "Commercial", status: "Confirmed", completed: true, completedMonth: "December 2026" },
      ];
      const onBudgetMessage = vi.fn();

      render(
        <DashboardTab
          {...defaultProps}
          selectedMonth="January 2027"
          globalData={data}
          onBudgetMessage={onBudgetMessage}
        />
      );

      // In January 2027, clicking the 2026 Year Recap banner launches the Spotify-Wrapped style Story modal once
      expect(screen.getByRole("region", { name: "2026 Year Recap" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Open 2026 year recap" }));

      const storyDialog = await screen.findByRole("dialog", { name: "2026 Wrapped Story" });
      expect(within(storyDialog).getByText("Your money story, wrapped.")).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "2026 Year Recap" })).not.toBeInTheDocument();

      // Advance through the story slides to the closing summary card and jump to Full Breakdown
      let safety = 10;
      while (!within(storyDialog).queryByRole("button", { name: /View Full Breakdown/i }) && safety > 0) {
        fireEvent.click(within(storyDialog).getByRole("button", { name: "Next slide" }));
        safety--;
      }
      expect(within(storyDialog).getByText("2026 Summary")).toBeInTheDocument();
      fireEvent.click(within(storyDialog).getByRole("button", { name: /View Full Breakdown/i }));

      const yearDialog = await screen.findByRole("dialog", { name: "2026 Year Recap" });
      expect(within(yearDialog).getByText("Month by Month")).toBeInTheDocument();
      expect(within(yearDialog).getByText(/Revisit anytime in Yearly Overview/i)).toBeInTheDocument();

      // Expand Most Visited modal
      fireEvent.click(within(yearDialog).getByRole("button", { name: /View most visited places/i }));
      const merchantsModal = screen.getByRole("dialog", { name: "Most Visited (2026)" });
      expect(within(merchantsModal).getByText("2 visits")).toBeInTheDocument();
      fireEvent.click(within(merchantsModal).getByRole("button", { name: "Back to Recap" }));

      // Expand Peak Spending Day modal
      fireEvent.click(within(yearDialog).getByRole("button", { name: /View peak spending day details/i }));
      const dayModal = screen.getByRole("dialog", { name: "Peak Spending Day (Dec 12)" });
      expect(within(dayModal).getByText("SM Supermarket")).toBeInTheDocument();
      expect(within(dayModal).getByText("Jollibee")).toBeInTheDocument();
      fireEvent.click(within(dayModal).getByRole("button", { name: "Back to Recap" }));

      // Expand Gigs & Tasks Done modal
      fireEvent.click(within(yearDialog).getByRole("button", { name: /View completed gigs and tasks/i }));
      const gigsModal = screen.getByRole("dialog", { name: "Completed Gigs & Tasks (2026)" });
      expect(within(gigsModal).getByText("Holiday Campaign Shoot")).toBeInTheDocument();
      fireEvent.click(within(gigsModal).getByRole("button", { name: "Back to Recap" }));

      // Closing Year Recap reminds user it stays in Yearly Overview and top banner stays hidden
      fireEvent.click(within(yearDialog).getByRole("button", { name: "Done" }));
      expect(onBudgetMessage).toHaveBeenCalledWith(expect.stringMatching(/Yearly Overview/i));
      expect(screen.queryByRole("region", { name: "2026 Year Recap" })).not.toBeInTheDocument();
    });
  });

  it("shows the current year's Year Recap banner in December once December arrives, and not early", async () => {
    await withMemoryStorage(() => {
      const data = structuredClone(INITIAL_UNIFIED_DATA);
      data.wallets = { main: 10000 };
      data.library.expenses = [
        { id: "e-2027-dec", merchant: "Gift Shop", amount: 1200, category: "Shopping", wallet: "main", date: "2027-12-03" },
      ];

      vi.useFakeTimers();
      try {
        // In January 2027, browsing to December 2027 does NOT prematurely pop 2027 Year Recap
        vi.setSystemTime(new Date(2027, 0, 15, 12, 0));
        const earlyView = render(
          <DashboardTab {...defaultProps} selectedMonth="December 2027" globalData={data} />
        );
        expect(screen.queryByRole("region", { name: "2027 Year Recap" })).not.toBeInTheDocument();
        earlyView.unmount();

        // Once December 2027 actually arrives, 2027 Year Recap banner appears once
        vi.setSystemTime(new Date(2027, 11, 5, 12, 0));
        render(
          <DashboardTab {...defaultProps} selectedMonth="December 2027" globalData={data} />
        );
        expect(screen.getByRole("region", { name: "2027 Year Recap" })).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });
  });

});
