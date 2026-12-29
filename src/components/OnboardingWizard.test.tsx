import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { OnboardingWizard } from "./OnboardingWizard";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import { UnifiedFinanceData } from "../types/finance";

describe("OnboardingWizard", () => {
  it("can start with a wallet without applying a preset or completing the full wizard", () => {
    const onStartTracking = vi.fn(); const onComplete = vi.fn(); const onSkip = vi.fn();
    const data = structuredClone(INITIAL_UNIFIED_DATA); const original = structuredClone(data);
    render(<OnboardingWizard globalData={data} onComplete={onComplete} onSkip={onSkip} onStartTracking={onStartTracking} />);
    fireEvent.click(screen.getByRole("button", { name: /^Freelancer/ }));
    fireEvent.click(screen.getByRole("button", { name: "Start with a wallet" }));
    expect(onStartTracking).toHaveBeenCalledOnce();
    expect(onComplete).not.toHaveBeenCalled(); expect(onSkip).not.toHaveBeenCalled();
    expect(data).toEqual(original);
  });

  it("renders Welcome step and navigates through the wizard to completion", () => {
    const onComplete = vi.fn();

    render(
      <OnboardingWizard
        globalData={INITIAL_UNIFIED_DATA}
        onComplete={onComplete}
        onSkip={vi.fn()}
        userName="Alex"
      />
    );

    // Step 1: Welcome
    expect(screen.getByText("Welcome, Alex!")).toBeInTheDocument();
    const getStartedBtn = screen.getByRole("button", { name: /get started/i });
    fireEvent.click(getStartedBtn);
    fireEvent.click(screen.getByRole("button", { name: /^Regular income/ }));

    // Step 2: Salary & Payday
    expect(screen.getByText(/How does money come in/i)).toBeInTheDocument();
    const salaryInput = screen.getByLabelText("Gross Salary");
    fireEvent.change(salaryInput, { target: { value: "30000" } });

    // Add a deduction
    const addDeductionBtn = screen.getByRole("button", { name: /add deduction/i });
    fireEvent.click(addDeductionBtn);
    expect(screen.getByText(/Net Usable Salary:/i)).toBeInTheDocument();

    const nextToWalletsBtn = screen.getByRole("button", { name: /next: wallets/i });
    fireEvent.click(nextToWalletsBtn);

    // Step 3: Wallets
    expect(screen.getByText(/Accounts & Wallets/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /next: commitments/i }));

    // Step 4: Monthly Commitments (optional)
    expect(screen.getByText(/Monthly Commitments/i)).toBeInTheDocument();
    const nextToGoalBtn = screen.getByRole("button", { name: /next: milestone goal/i });
    fireEvent.click(nextToGoalBtn);

    // Step 4: Milestone Goal
    expect(screen.getByText(/Milestone Goal/i)).toBeInTheDocument();
    const goalInput = screen.getByLabelText("Goal Name");
    fireEvent.change(goalInput, { target: { value: "Japan 2027" } });

    const targetInput = screen.getByLabelText("Target Amount");
    fireEvent.change(targetInput, { target: { value: "100000" } });

    const nextToThemeBtn = screen.getByRole("button", { name: /next: appearance/i });
    fireEvent.click(nextToThemeBtn);

    // Step 5: Appearance & Finish
    expect(screen.getByText(/Appearance & Launch/i)).toBeInTheDocument();
    const finishBtn = screen.getByRole("button", { name: /finish setup & launch/i });
    fireEvent.click(finishBtn);

    expect(onComplete).toHaveBeenCalledTimes(1);
    const completedData: UnifiedFinanceData = onComplete.mock.calls[0][0];

    // Assert that configuration was set correctly
    expect(completedData.settings?.hasCompletedOnboarding).toBe(true);
    expect(completedData.settings?.grossPerPayoutSalary).toBe(30000);
    expect(completedData.settings?.salaryDeductions?.length).toBe(1);
    expect(completedData.settings?.perPayoutSalary).toBe(29000); // 30000 - 1000
    expect(completedData.settings?.goalName).toBe("Japan 2027");
    expect(completedData.settings?.targetFund).toBe(100000);
    expect(completedData.updatedAt).toBeGreaterThan(0);

    // Assert no fake transactions were created
    expect(completedData.library.bills).toEqual([]);
    expect(completedData.library.receivables).toEqual([]);
    expect(completedData.library.expenses).toEqual([]);
    expect(completedData.library.shoots).toEqual([]);
  });

  it("navigates back to previous steps", () => {
    const onComplete = vi.fn();

    render(
      <OnboardingWizard
        globalData={INITIAL_UNIFIED_DATA}
        onComplete={onComplete}
        onSkip={vi.fn()}
      />
    );

    // Step 1 -> Step 2
    fireEvent.click(screen.getByRole("button", { name: /get started/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Regular income/ }));
    expect(screen.getByText(/How does money come in/i)).toBeInTheDocument();

    // Step 2 -> Step 1 (Back)
    fireEvent.click(screen.getByRole("button", { name: /back/i }));
    expect(screen.getByText(/Welcome to Finance Tracker/i)).toBeInTheDocument();
  });
  it("can skip setup without applying partial wizard edits", () => {
    const onComplete = vi.fn();
    const onSkip = vi.fn();
    render(<OnboardingWizard globalData={INITIAL_UNIFIED_DATA} onComplete={onComplete} onSkip={onSkip} />);

    fireEvent.click(screen.getByRole("button", { name: /get started/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Regular income/ }));
    fireEvent.change(screen.getByLabelText("Gross Salary"), { target: { value: "30000" } });
    fireEvent.click(screen.getByRole("button", { name: /skip setup/i }));

    expect(onSkip).toHaveBeenCalledOnce();
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("lets a beginner type custom payday dates without rewriting the draft and saves the chosen schedule", () => {
    const data = structuredClone(INITIAL_UNIFIED_DATA);
    data.wallets.main = 1234.56;
    const original = structuredClone(data);
    const onComplete = vi.fn();
    render(<OnboardingWizard globalData={data} onComplete={onComplete} onSkip={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /get started/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Regular income/ }));
    fireEvent.click(screen.getByRole("button", { name: "Custom Days" }));
    const days = screen.getByLabelText("Custom Payday Days") as HTMLInputElement;
    fireEvent.change(days, { target: { value: "" } });
    expect(days).toHaveValue("");
    for (const character of "5, 20") {
      fireEvent.change(days, { target: { value: days.value + character } });
    }
    expect(days).toHaveValue("5, 20");
    fireEvent.click(screen.getByRole("button", { name: /next: wallets/i }));
    expect(screen.getByRole("heading", { name: /accounts & wallets/i })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: /back/i }));
    expect(screen.getByLabelText("Custom Payday Days")).toHaveValue("5, 20");
    fireEvent.click(screen.getByRole("button", { name: /next: wallets/i }));
    fireEvent.click(screen.getByRole("button", { name: /next: commitments/i }));
    fireEvent.click(screen.getByRole("button", { name: /next: milestone goal/i }));
    fireEvent.click(screen.getByRole("button", { name: /next: appearance/i }));
    expect(onComplete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /finish setup & launch/i }));
    expect(onComplete).toHaveBeenCalledOnce();
    expect(onComplete.mock.calls[0][0].settings.paydayDays).toEqual([5, 20]);
    expect(onComplete.mock.calls[0][0].wallets).toEqual(original.wallets);
    expect(onComplete.mock.calls[0][0].library).toEqual(original.library);
    expect(data).toEqual(original);
  });

  it.each(["", "0, 20", "5, 32", "5.5, 20", "5, 20days", "5,"])("explains invalid custom dates (%s) without silently using another schedule", value => {
    const onComplete = vi.fn();
    render(<OnboardingWizard globalData={INITIAL_UNIFIED_DATA} onComplete={onComplete} onSkip={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /get started/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Regular income/ }));
    fireEvent.click(screen.getByRole("button", { name: "Custom Days" }));
    fireEvent.change(screen.getByLabelText("Custom Payday Days"), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: /next: wallets/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/whole days from 1 to 31/i);
    expect(screen.getByLabelText("Custom Payday Days")).toHaveAttribute("aria-invalid", "true");
    expect(onComplete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /15th & 30th/i }));
    fireEvent.click(screen.getByRole("button", { name: /next: wallets/i }));
    expect(screen.getByRole("heading", { name: /accounts & wallets/i })).toBeInTheDocument();
  });

  it("names deduction and wallet controls and announces selected preferences", () => {
    render(<OnboardingWizard globalData={INITIAL_UNIFIED_DATA} onComplete={vi.fn()} onSkip={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /get started/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Regular income/ }));
    expect(screen.getByRole("button", { name: /15th & 30th/i })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /add deduction/i }));
    expect(screen.getByRole("textbox", { name: "Deduction 1 name" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Deduction 1 type" })).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Deduction 1 value" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove deduction 1" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /next: wallets/i }));
    expect(screen.getByRole("textbox", { name: "New wallet name" })).toBeInTheDocument();
    expect(screen.getAllByRole("textbox", { name: /^Wallet \d+ name$/ }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /next: commitments/i }));
    fireEvent.click(screen.getByRole("button", { name: /next: milestone goal/i }));
    fireEvent.click(screen.getByRole("button", { name: /next: appearance/i }));
    fireEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(screen.getByRole("button", { name: "Light" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "false");
  });
});

describe("inclusive first setup", () => {
  const finishFromIncome = () => {
    fireEvent.click(screen.getByRole("button", { name: /next: wallets/i }));
    fireEvent.click(screen.getByRole("button", { name: /next: commitments/i }));
    fireEvent.click(screen.getByRole("button", { name: /next: milestone goal/i }));
    fireEvent.click(screen.getByRole("button", { name: /next: appearance/i }));
    fireEvent.click(screen.getByRole("button", { name: /finish setup & launch/i }));
  };

  it.each([
    ["Employee", "Regular income", "SALARY & BONUSES", "Bonus"],
    ["Creative / Multimedia", "Both", "RECEIVABLES & INFLOWS", "Edit"],
    ["Freelancer", "Irregular income", "INVOICES & PAYMENTS", "Retainer"],
    ["Business / Self-employed", "Irregular income", "SALES & PAYMENTS", "Customer Payment"],
    ["Personal / Student", "Set up later", "INCOME & ALLOWANCE", "Gift"],
  ])("supports %s with independently chosen %s", (work, pattern, title, category) => {
    const data = structuredClone(INITIAL_UNIFIED_DATA);
    data.wallets.main = 1234.56;
    const original = structuredClone(data);
    const complete = vi.fn();
    render(<OnboardingWizard globalData={data} onComplete={complete} onSkip={vi.fn()} />);
    fireEvent.click(screen.getByText(work));
    fireEvent.click(screen.getByRole("button", { name: "Get Started" }));
    // Occupation never selects a salary schedule for the user.
    expect(screen.queryByLabelText("Gross Salary")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${pattern}`) }));
    if (pattern === "Regular income" || pattern === "Both") {
      fireEvent.change(screen.getByLabelText("Gross Salary"), { target: { value: "12000" } });
    } else {
      expect(screen.queryByLabelText("Gross Salary")).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Custom Payday Days")).not.toBeInTheDocument();
    }
    expect(complete).not.toHaveBeenCalled();
    finishFromIncome();
    const saved: UnifiedFinanceData = complete.mock.calls[0][0];
    expect(saved.settings?.inflowsLabel).toBe(title);
    expect(saved.settings?.inflowCategories).toContain(category);
    expect(saved.settings?.perPayoutSalary).toBe(pattern === "Regular income" || pattern === "Both" ? 12000 : 0);
    if (pattern === "Irregular income") expect(saved.settings?.paydayDays).toEqual([]);
    if (pattern === "Set up later") expect(saved.settings?.paydayDays).toBeUndefined();
    expect(saved.wallets).toEqual(original.wallets);
    expect(saved.library).toEqual(original.library);
    expect(saved.logs).toEqual(original.logs);
    expect(data).toEqual(original);
  });

  it("keeps custom labels and existing regular-pay configuration when choosing later", () => {
    const data = structuredClone(INITIAL_UNIFIED_DATA);
    data.settings = { ...data.settings, inflowsLabel: "My payments", gigCategories: ["Custom"],
      perPayoutSalary: 9000, grossPerPayoutSalary: 10000,
      salaryDeductions: [{ id: "tax", name: "Tax", type: "fixed", value: 1000 }], paydayDays: [7, 21] };
    const complete = vi.fn();
    render(<OnboardingWizard globalData={data} onComplete={complete} onSkip={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Get Started" }));
    fireEvent.click(screen.getByRole("button", { name: /^Set up later/ }));
    finishFromIncome();
    expect(complete.mock.calls[0][0].settings).toMatchObject({ inflowsLabel: "My payments", gigCategories: ["Custom"],
      perPayoutSalary: 9000, grossPerPayoutSalary: 10000, paydayDays: [7, 21], salaryDeductions: data.settings.salaryDeductions });
  });

  it("discards a regular-pay draft when irregular is chosen and does not validate hidden custom dates", () => {
    const data = structuredClone(INITIAL_UNIFIED_DATA);
    const complete = vi.fn();
    render(<OnboardingWizard globalData={data} onComplete={complete} onSkip={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Get Started" }));
    fireEvent.click(screen.getByRole("button", { name: /^Regular income/ }));
    fireEvent.change(screen.getByLabelText("Gross Salary"), { target: { value: "15000" } });
    fireEvent.click(screen.getByRole("button", { name: "Custom Days" }));
    fireEvent.change(screen.getByLabelText("Custom Payday Days"), { target: { value: "invalid" } });
    fireEvent.click(screen.getByRole("button", { name: /^Irregular income/ }));
    finishFromIncome();
    expect(complete.mock.calls[0][0].settings).toMatchObject({ perPayoutSalary: 0, grossPerPayoutSalary: 0, paydayDays: [], salaryDeductions: [] });
    expect(complete.mock.calls[0][0].wallets).toEqual(data.wallets);
  });

  it("defaults Savings wallet enabled during setup, allows toggling or adding Savings wallets, and exposes Import from Notes", () => {
    const onComplete = vi.fn();
    const onImportNotes = vi.fn();
    render(
      <OnboardingWizard
        globalData={INITIAL_UNIFIED_DATA}
        onComplete={onComplete}
        onSkip={vi.fn()}
        onStartTracking={vi.fn()}
        onImportNotes={onImportNotes}
      />
    );

    // Step 1 shows Import from Notes alongside Start with a wallet
    fireEvent.click(screen.getByRole("button", { name: /import from notes/i }));
    expect(onImportNotes).toHaveBeenCalledOnce();

    // Advance to Step 3: Wallets
    fireEvent.click(screen.getByRole("button", { name: /get started/i }));
    fireEvent.click(screen.getByRole("button", { name: /next: wallets/i }));

    // Savings is checked by default; Main Account is unchecked
    expect(screen.getByRole("checkbox", { name: "Use Savings for Savings" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Use Main Account for Savings" })).not.toBeChecked();

    // Add a new wallet marked for Savings
    fireEvent.change(screen.getByLabelText("New wallet name"), { target: { value: "MariBank Vault" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /use new wallet for savings/i }));
    fireEvent.click(screen.getByRole("button", { name: /^add$/i }));
    expect(screen.getByRole("checkbox", { name: "Use MariBank Vault for Savings" })).toBeChecked();

    // Finish setup
    fireEvent.click(screen.getByRole("button", { name: /next: commitments/i }));
    // Add a commitment during Step 4
    fireEvent.change(screen.getByLabelText("Commitment name"), { target: { value: "Shared trip Japan" } });
    fireEvent.change(screen.getByLabelText("Commitment amount"), { target: { value: "3000" } });
    fireEvent.change(screen.getByLabelText("Commitment due day"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: /add commitment/i }));
    expect(screen.getByText("Shared trip Japan")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /next: milestone goal/i }));
    fireEvent.click(screen.getByRole("button", { name: /next: appearance/i }));
    fireEvent.click(screen.getByRole("button", { name: /finish setup & launch/i }));

    expect(onComplete).toHaveBeenCalledOnce();
    const saved: UnifiedFinanceData = onComplete.mock.calls[0][0];
    const vault = saved.settings?.customWallets?.find(w => w.label === "MariBank Vault");
    expect(vault).toBeDefined();
    expect(saved.settings?.savingsWalletIds).toEqual(["savings", vault!.id]);
    expect(saved.settings?.savingsWallet).toBe("savings");
    expect(saved.library.bills).toEqual([
      expect.objectContaining({ name: "Shared trip Japan", amount: 3000, dueDay: "15", type: "Bill" }),
    ]);
  });

  it("instructs users to check their balances, lets them enter starting balances for default and new wallets, and rejects negative values", () => {
    const onComplete = vi.fn();
    render(
      <OnboardingWizard
        globalData={structuredClone(INITIAL_UNIFIED_DATA)}
        onComplete={onComplete}
        onSkip={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /get started/i }));
    fireEvent.click(screen.getByRole("button", { name: /next: wallets/i }));

    expect(screen.getByText(/check your real balances first/i)).toBeInTheDocument();

    // Enter balances on existing starter wallets
    fireEvent.change(screen.getByLabelText("Wallet 1 balance"), { target: { value: "12500.5" } });
    fireEvent.change(screen.getByLabelText("Wallet 2 balance"), { target: { value: "25000" } });

    // Reject negative balance before proceeding
    fireEvent.change(screen.getByLabelText("Wallet 3 balance"), { target: { value: "-50" } });
    fireEvent.click(screen.getByRole("button", { name: /next: commitments/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/valid starting balance/i);

    // Fix wallet 3 balance and add a 4th wallet with an initial balance
    fireEvent.change(screen.getByLabelText("Wallet 3 balance"), { target: { value: "1200" } });
    fireEvent.change(screen.getByLabelText("New wallet name"), { target: { value: "GCash" } });
    fireEvent.change(screen.getByLabelText("New wallet balance"), { target: { value: "3450.25" } });
    fireEvent.click(screen.getByRole("button", { name: /^add$/i }));

    expect(screen.getByText("₱42,150.75")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /next: commitments/i }));
    fireEvent.click(screen.getByRole("button", { name: /next: milestone goal/i }));
    fireEvent.click(screen.getByRole("button", { name: /next: appearance/i }));
    expect(screen.getByText("Starting Cash:")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /finish setup & launch/i }));

    expect(onComplete).toHaveBeenCalledOnce();
    const saved: UnifiedFinanceData = onComplete.mock.calls[0][0];
    const gcash = saved.settings?.customWallets?.find(w => w.label === "GCash");
    expect(gcash).toBeDefined();
    expect(saved.wallets.main).toBe(12500.5);
    expect(saved.wallets.savings).toBe(25000);
    expect(saved.wallets.cash).toBe(1200);
    expect(saved.wallets[gcash!.id]).toBe(3450.25);
  });

  it("lets users quick-add PH wallets in Step 3 with one tap without duplicates", () => {
    const onComplete = vi.fn();
    render(
      <OnboardingWizard
        globalData={INITIAL_UNIFIED_DATA}
        onComplete={onComplete}
        onSkip={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /get started/i }));
    fireEvent.click(screen.getByRole("button", { name: /next: wallets/i }));

    const gcashChip = screen.getByRole("button", { name: "+ GCash" });
    const seabankChip = screen.getByRole("button", { name: "+ SeaBank" });
    fireEvent.click(gcashChip);
    fireEvent.click(seabankChip);

    // Quick-add chips hide once added so duplicates cannot be added accidentally
    expect(screen.queryByRole("button", { name: "+ GCash" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ SeaBank" })).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("GCash")).toBeInTheDocument();
    expect(screen.getByDisplayValue("SeaBank")).toBeInTheDocument();
  });
});
