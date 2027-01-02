import React, { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { UnifiedFinanceData } from "../types/finance";
import { CreditCardsSection } from "./CreditCardsSection";
import { BillAddModal, type NewBillForm } from "./BillAddModal";

function makeData(overrides?: Partial<UnifiedFinanceData>): UnifiedFinanceData {
  return {
    schemaVersion: 2,
    updatedAt: 1000,
    wallets: { bpi_cash: 50000 },
    settings: {
      defaultWallet: "bpi_cash",
      customWallets: [{ id: "bpi_cash", label: "BPI Savings", color: "text-rose-400" }],
      archivedWallets: [],
    },
    library: {
      bills: [],
      receivables: [],
      shoots: [],
      expenses: [],
      manualTransactions: [],
      creditCards: [],
    },
    logs: {},
    ...overrides,
  };
}

function CreditCardHarness({ initialData, openAddSignal = 0 }: { initialData: UnifiedFinanceData; openAddSignal?: number }) {
  const [data, setData] = useState(initialData);
  return (
    <div>
      <span data-testid="cash-balance">{data.wallets.bpi_cash}</span>
      <CreditCardsSection
        globalData={data}
        selectedMonth="January 2027"
        setGlobalData={setData}
        openAddSignal={openAddSignal}
      />
    </div>
  );
}

describe("CreditCardsSection UI", () => {
  it("renders nothing visible when the user has zero credit cards", () => {
    const { container } = render(<CreditCardHarness initialData={makeData()} />);
    expect(screen.queryByText(/Credit Cards & Pay-Later/i)).toBeNull();
    expect(container.querySelector("section")).toBeNull();
  });

  it("lets a user add a credit card via PH preset and record a full Pay Card transfer", () => {
    const initial = makeData({
      library: {
        bills: [
          {
            id: "b_phone",
            name: "iPhone",
            amount: 6500,
            dueDay: "15",
            type: "Loan / Installment",
            wallet: "bpi_cash",
            linkedCreditCardId: "cc_1",
            startMonth: "January 2027",
            endMonth: "December 2027",
          },
        ],
        receivables: [],
        shoots: [],
        expenses: [],
        manualTransactions: [],
        creditCards: [
          {
            id: "cc_1",
            label: "BPI Rewards",
            kind: "credit_card",
            creditLimit: 100000,
            balanceOwed: 4000,
            dueDay: 15,
            color: "text-rose-400",
          },
        ],
      },
    });

    render(<CreditCardHarness initialData={initial} />);

    // Displays balance owed, linked installment hold, and Pay Card CTA
    expect(screen.getByText("BPI Rewards")).toBeTruthy();
    expect(screen.getByText(/Installments held \(1\)/i)).toBeTruthy();
    expect(screen.getByText("82% used")).toBeTruthy(); // (4,000 + 78,000) / 100,000

    // Open Pay Card modal and pay full balance
    fireEvent.click(screen.getByRole("button", { name: /Pay Card/i }));
    expect(screen.getByText(/Pay BPI Rewards/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Record Payment/i }));

    // Cash deducted by 4,000 (50,000 -> 46,000) and card is now Paid up
    expect(screen.getByTestId("cash-balance").textContent).toBe("46000");
    expect(screen.getByRole("button", { name: /Paid up/i })).toBeTruthy();
  });
});

function BillAddHarness({ withCards }: { withCards: boolean }) {
  const [newBill, setNewBill] = useState<NewBillForm>({
    name: "iPhone 17",
    amount: "",
    dueDay: "15",
    type: "Loan / Installment",
    startMonth: "January 2027",
    endMonth: "January 2027",
    wallet: "bpi_cash",
  });
  return (
    <div>
      <span data-testid="bill-amount">{newBill.amount}</span>
      <span data-testid="bill-end">{newBill.endMonth}</span>
      <span data-testid="bill-card">{newBill.linkedCreditCardId || ""}</span>
      <BillAddModal
        newBill={newBill}
        setNewBill={setNewBill}
        customWallets={[{ id: "bpi_cash", label: "BPI Savings" }]}
        creditCards={
          withCards
            ? [
                {
                  id: "cc_bpi",
                  label: "BPI Rewards",
                  kind: "credit_card",
                  creditLimit: 100000,
                  balanceOwed: 0,
                },
              ]
            : []
        }
        onSubmit={vi.fn(e => e.preventDefault())}
        onCancel={vi.fn()}
      />
    </div>
  );
}

describe("BillAddModal Credit Card & Installment helpers", () => {
  it("auto-calculates ₱6,500/mo and December 2027 when entering ₱78,000 and tapping 12m", () => {
    render(<BillAddHarness withCards={false} />);

    // Linked Card selector stays hidden when user has no credit cards
    expect(screen.queryByLabelText(/Linked Card/i)).toBeNull();
    // Simple "Credit Card" and "Pay-Later" bill type options are available
    expect(screen.getByRole("option", { name: "Credit Card" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Pay-Later" })).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Total Price/i), { target: { value: "78000" } });
    fireEvent.click(screen.getByRole("button", { name: "12m" }));

    expect(screen.getByTestId("bill-amount").textContent).toBe("6500");
    expect(screen.getByTestId("bill-end").textContent).toBe("December 2027");
  });

  it("shows Linked Card selector when credit cards exist", () => {
    render(<BillAddHarness withCards />);
    const select = screen.getByLabelText(/Linked Card/i);
    fireEvent.change(select, { target: { value: "cc_bpi" } });
    expect(screen.getByTestId("bill-card").textContent).toBe("cc_bpi");
  });
});
