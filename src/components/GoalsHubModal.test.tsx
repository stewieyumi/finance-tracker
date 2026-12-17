import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { UnifiedFinanceData } from "../types/finance";
import { GoalsHubModal } from "./GoalsHubModal";

describe("GoalsHubModal", () => {
  it("lists all main goals, supports pinning/unpinning, adding a new goal, and isolating a single goal to edit", () => {
    const data: UnifiedFinanceData = {
      ...structuredClone(INITIAL_UNIFIED_DATA),
      wallets: { main: 5000, savings: 15000, cash: 1000 },
      settings: {
        ...INITIAL_UNIFIED_DATA.settings,
        goalName: "Emergency Fund",
        targetFund: 50000,
        milestoneWallet: "savings",
        additionalGoals: [
          {
            id: "g_japan",
            name: "Shared trip Japan",
            targetAmount: 20000,
            walletId: "",
            source: "manual",
            startingAmount: 16000,
            months: 6,
          },
        ],
      },
    };

    const onAddGoal = vi.fn();
    const onEditPrimaryGoal = vi.fn();
    const onEditAdditionalGoal = vi.fn();
    const onTogglePinGoal = vi.fn();

    render(
      <GoalsHubModal
        isOpen
        onClose={vi.fn()}
        globalData={data}
        targetMilestoneFund={50000}
        onAddGoal={onAddGoal}
        onEditPrimaryGoal={onEditPrimaryGoal}
        onEditAdditionalGoal={onEditAdditionalGoal}
        onTogglePinGoal={onTogglePinGoal}
      />
    );

    expect(screen.getByText("Your Goals (2)")).toBeInTheDocument();
    expect(screen.getByText("Emergency Fund")).toBeInTheDocument();
    expect(screen.getByText("Shared trip Japan")).toBeInTheDocument();
    expect(screen.getByText("On Dashboard · Closest")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Pin Emergency Fund to Dashboard" }));
    expect(onTogglePinGoal).toHaveBeenCalledWith("primary");

    fireEvent.click(screen.getByRole("button", { name: "Edit goal Shared trip Japan" }));
    expect(onEditAdditionalGoal).toHaveBeenCalledWith(data.settings!.additionalGoals![0]);

    fireEvent.click(screen.getByRole("button", { name: /add new goal/i }));
    expect(onAddGoal).toHaveBeenCalledOnce();
  });
});
