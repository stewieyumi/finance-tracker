import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { AccountTab } from "./AccountTab";
import { TransactionHistoryItem } from "../types/finance";
import React from "react";

vi.mock("@react-oauth/google", () => ({
  GoogleLogin: () => <div data-testid="google-login-mock">Google Login</div>
}));

const mockTransactions: TransactionHistoryItem[] = [
  { id: "tx1", title: "Test Inflow", amount: 100, type: "inflow", date: "2026-09-01T12:00:00", wallet: "main" },
  { id: "tx2", title: "Test Expense", amount: -50, type: "expense", date: "2026-09-02T12:00:00", wallet: "main" }
];

describe("AccountTab", () => {
  const defaultProps = {
    googleUser: null,
    onGoogleLogout: vi.fn(),
    onGoogleSuccess: vi.fn(),
    onGoogleError: vi.fn(),
    onOpenSettings: vi.fn(),
    importInputRef: React.createRef<HTMLInputElement>(),
    onImportFile: vi.fn(),
    allTransactions: mockTransactions,
    onOpenLedger: vi.fn(),
    walletLabels: { main: "Main Wallet" },
    formatDateTime: (d: string) => d,
  };

  it("renders transaction history", () => {
    render(<AccountTab {...defaultProps} />);

    expect(screen.getByText("Test Inflow")).toBeInTheDocument();
    expect(screen.getByText("Test Expense")).toBeInTheDocument();
    expect(screen.getByText("2 records")).toBeInTheDocument();
  });

  it("renders user profile when googleUser is provided", () => {
    const googleUser = { name: "Test User", email: "test@example.com", picture: "" };
    render(<AccountTab {...defaultProps} googleUser={googleUser} />);

    expect(screen.getByText("Test User")).toBeInTheDocument();
    expect(screen.getByText("test@example.com")).toBeInTheDocument();
    expect(screen.getByText("Sign Out")).toBeInTheDocument();
  });

  it("calls onGoogleLogout when Sign Out is clicked", () => {
    const googleUser = { name: "Test User", email: "test@example.com", picture: "" };
    render(<AccountTab {...defaultProps} googleUser={googleUser} />);

    fireEvent.click(screen.getByText("Sign Out"));
    expect(defaultProps.onGoogleLogout).toHaveBeenCalled();
  });

  it("calls onOpenSettings when Open Settings is clicked", () => {
    render(<AccountTab {...defaultProps} />);

    fireEvent.click(screen.getByText("Open Settings"));
    expect(defaultProps.onOpenSettings).toHaveBeenCalled();
  });

  it("calls onOpenLedger when Manage Ledger is clicked", () => {
    render(<AccountTab {...defaultProps} />);

    fireEvent.click(screen.getByText("Manage Ledger"));
    expect(defaultProps.onOpenLedger).toHaveBeenCalled();
  });

  it("calls onOpenTransactionHistory when View All is clicked", () => {
    const onOpenTransactionHistory = vi.fn();
    render(<AccountTab {...defaultProps} onOpenTransactionHistory={onOpenTransactionHistory} />);

    fireEvent.click(screen.getByRole("button", { name: /View Full History/i }));
    expect(onOpenTransactionHistory).toHaveBeenCalled();
  });

  it("characterizes wallet label display from walletLabels prop when available", () => {
    render(<AccountTab {...defaultProps} />);
    expect(screen.getAllByText("Main Wallet").length).toBeGreaterThanOrEqual(1);
  });

  it("characterizes fallback to raw wallet string when not mapped in walletLabels prop", () => {
    const unmappedTx: TransactionHistoryItem[] = [
      { id: "tx-unmapped", title: "Unmapped Tx", amount: 100, type: "inflow", date: "2026-09-01", wallet: "arbitrary_wallet_id" }
    ];
    render(<AccountTab {...defaultProps} allTransactions={unmappedTx} />);
    expect(screen.getByText("arbitrary_wallet_id")).toBeInTheDocument();
  });

  it("resolves active custom wallet IDs to their custom wallet labels through merged walletLabels", () => {
    const customTx: TransactionHistoryItem[] = [
      { id: "tx-cw", title: "Custom Wallet Inflow", amount: 1200, type: "inflow", date: "2026-09-01", wallet: "cw_active_vault" }
    ];
    render(
      <AccountTab
        {...defaultProps}
        allTransactions={customTx}
        walletLabels={{
          main: "Main Wallet",
          cw_active_vault: "Production Vault"
        }}
      />
    );
    expect(screen.getByText("Production Vault")).toBeInTheDocument();
  });

  it("limits inline transaction preview to the 5 most recent items when many records exist", () => {
    const manyTxs: TransactionHistoryItem[] = Array.from({ length: 8 }, (_, idx) => ({
      id: `tx-preview-${idx}`,
      title: `Preview Tx ${idx + 1}`,
      amount: -100,
      type: "expense",
      date: "2026-09-01",
      wallet: "main",
    }));

    render(
      <AccountTab
        {...defaultProps}
        allTransactions={manyTxs}
        onOpenTransactionHistory={vi.fn()}
      />
    );

    expect(screen.getByText("Preview Tx 1")).toBeInTheDocument();
    expect(screen.getByText("Preview Tx 5")).toBeInTheDocument();
    expect(screen.queryByText("Preview Tx 6")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /View Full Transaction History \(8\)/i })).toBeInTheDocument();
  });
});
