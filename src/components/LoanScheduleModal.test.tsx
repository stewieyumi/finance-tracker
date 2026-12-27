import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { UnifiedFinanceData } from "../types/finance";
import { applyLoanMonthlySchedule } from "../hooks/useBillActions";
import { reconcileDebt } from "../utils/debtReconciliation";
import { buildFinancialSummary } from "../utils/summaryHelpers";
import { LoanScheduleModal } from "./LoanScheduleModal";

function seedLoanData(): UnifiedFinanceData {
  const data = structuredClone(INITIAL_UNIFIED_DATA);
  data.wallets = { main: 15000 };
  data.settings = {
    ...data.settings,
    customWallets: [{ id: "main", label: "GCash" }],
    defaultWallet: "main",
  };
  data.library.bills = [
    {
      id: "loan-tiktok",
      name: "TikTok PayLater",
      amount: 2000,
      dueDay: "15",
      type: "Loan / Installment",
      wallet: "main",
      startMonth: "December 2026",
      endMonth: "March 2027",
    },
  ];
  return data;
}

describe("LoanScheduleModal & variable per-month loan schedule", () => {
  it("lets users input different amounts per month across the tenure and locks paid months", () => {
    const onSave = vi.fn();
    const onClose = vi.fn();

    render(
      <LoanScheduleModal
        isOpen
        loanName="TikTok PayLater"
        startMonth="December 2026"
        endMonth="March 2027"
        dueDay="1"
        baseAmount={2000}
        paidMonths={new Set(["December 2026"])}
        paidAmounts={{ "December 2026": 3420 }}
        allowEndMonthEdit
        onSave={onSave}
        onClose={onClose}
      />
    );

    expect(screen.getByText(/Paid · locked/i)).toBeInTheDocument();
    expect(screen.getByText(/Due Jan 1, 2027/i)).toBeInTheDocument();
    expect(screen.queryByLabelText("December 2026 statement amount")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("January 2027 statement amount"), { target: { value: "3426.29" } });
    fireEvent.change(screen.getByLabelText("February 2027 statement amount"), { target: { value: "4371.36" } });
    fireEvent.change(screen.getByLabelText("March 2027 statement amount"), { target: { value: "4099.54" } });

    fireEvent.click(screen.getByRole("button", { name: /Apply schedule/i }));

    expect(onSave).toHaveBeenCalledWith(
      {
        "January 2027": 3426.29,
        "February 2027": 4371.36,
        "March 2027": 4099.54,
      },
      undefined,
      undefined
    );
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("supports extending End Month atomically when new Shopee/TikTok installments are added, and blocks shortening before paid months", () => {
    const data = seedLoanData();
    data.logs["February 2027"] = { billsPaid: ["loan-tiktok"], recsCollected: {} };

    // Extending March 2027 -> May 2027 succeeds and writes April & May amounts
    const extended = applyLoanMonthlySchedule(
      data,
      "loan-tiktok",
      { "April 2027": 2922.41, "May 2027": 1550.67 },
      "May 2027"
    );
    expect(extended.ok).toBe(true);
    expect(extended.data.library.bills[0].endMonth).toBe("May 2027");
    expect(extended.data.logs["April 2027"].billOverrides?.["loan-tiktok"]).toBe(2922.41);
    expect(extended.data.logs["May 2027"].billOverrides?.["loan-tiktok"]).toBe(1550.67);

    // Shortening before already-paid February 2027 is rejected
    const shortened = applyLoanMonthlySchedule(data, "loan-tiktok", {}, "January 2027");
    expect(shortened.ok).toBe(false);
    if (!shortened.ok) {
      expect(shortened.error).toMatch(/earlier than already-paid month February 2027/i);
    }
  });

  it("applies monthly overrides safely, preserves settled paid months, and reflects in Debt & Financial Summary", () => {
    const data = seedLoanData();
    // Mark December 2026 already paid at 3420
    data.logs["December 2026"] = {
      billsPaid: ["loan-tiktok"],
      recsCollected: {},
      billOverrides: { "loan-tiktok": 3420 },
      billSettlements: {
        "loan-tiktok": [
          {
            id: "pay-1",
            paidAt: "2026-12-15T10:00:00.000Z",
            amount: 3420,
            wallet: "main",
            walletDebit: 3420,
            historyComplete: true,
            statusHistory: [{ paid: true, at: "2026-12-15T10:00:00.000Z" }],
          },
        ],
      },
    };

    // Attempt to overwrite paid December AND set custom Jan/Feb/Mar amounts
    const res = applyLoanMonthlySchedule(data, "loan-tiktok", {
      "December 2026": 9999,
      "January 2027": 2850,
      "February 2027": 1900,
      "March 2027": 800,
    });

    expect(res.ok).toBe(true);
    // Paid December override stays untouched (3420, not 9999)
    expect(res.data.logs["December 2026"].billOverrides?.["loan-tiktok"]).toBe(3420);
    // Unpaid months reflect the custom schedule
    expect(res.data.logs["January 2027"].billOverrides?.["loan-tiktok"]).toBe(2850);
    expect(res.data.logs["February 2027"].billOverrides?.["loan-tiktok"]).toBe(1900);
    expect(res.data.logs["March 2027"].billOverrides?.["loan-tiktok"]).toBe(800);

    // Debt reconciliation sums exact custom unpaid amounts (2850 + 1900 + 800 = 5550)
    const debt = reconcileDebt(res.data, "December 2026", new Date("2026-12-27T12:00:00.000Z"));
    expect(debt.loans[0].totalPaid).toBe(3420);
    expect(debt.loans[0].remainingScheduled).toBe(5550);

    // Financial Summary reflects exact totals AND prints the upcoming custom monthly schedule
    const summary = buildFinancialSummary({
      activeBills: [],
      activeReceivables: [],
      globalData: res.data,
      selectedMonth: "December 2026",
      totalLiquid: 15000,
      totalUnpaidCommitments: 0,
      overdueBills: [],
      targetMilestoneFund: 0,
      fundProgressPercent: "0",
    });
    expect(summary).toContain("TikTok PayLater: 1/4 installments");
    expect(summary).toContain("5,550.00 remaining scheduled");
    expect(summary).toContain("Upcoming monthly schedule: Jan 2027:");
    expect(summary).toContain("2,850.00");
    expect(summary).toContain("1,900.00");
    expect(summary).toContain("800.00");
  });
});
