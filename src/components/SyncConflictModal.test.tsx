import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SyncConflictModal } from "./SyncConflictModal";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";

const snapshots = {
  localSnapshot: { ...INITIAL_UNIFIED_DATA, updatedAt: 1000 },
  cloudSnapshot: { ...INITIAL_UNIFIED_DATA, updatedAt: 2000 },
  cloudRevision: 2,
};

describe("SyncConflictModal keyboard and explicit choice", () => {
  it("moves focus into the unresolved conflict and returns it when resolved", () => {
    const onKeepLocal = vi.fn();
    const onKeepCloud = vi.fn();
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    try {
      const { rerender } = render(<SyncConflictModal isOpen {...snapshots} onKeepLocal={onKeepLocal} onKeepCloud={onKeepCloud} />);
      const dialog = screen.getByRole("dialog", { name: "Sync Conflict" });
      expect(dialog).toHaveFocus();
      fireEvent.keyDown(window, { key: "Escape" });
      fireEvent.click(dialog);
      expect(dialog).toBeInTheDocument();
      expect(onKeepLocal).not.toHaveBeenCalled();
      expect(onKeepCloud).not.toHaveBeenCalled();
      rerender(<SyncConflictModal isOpen={false} {...snapshots} onKeepLocal={onKeepLocal} onKeepCloud={onKeepCloud} />);
      expect(opener).toHaveFocus();
    } finally {
      opener.remove();
    }
  });

  it.each([
    ["Keep This Device Data", "local"],
    ["Use Cloud Data", "cloud"],
  ])("requires confirmation before %s invokes its resolution", (name, choice) => {
    const onKeepLocal = vi.fn();
    const onKeepCloud = vi.fn();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    try {
      render(<SyncConflictModal isOpen {...snapshots} onKeepLocal={onKeepLocal} onKeepCloud={onKeepCloud} />);
      fireEvent.click(screen.getByRole("button", { name }));
      expect(onKeepLocal).not.toHaveBeenCalled();
      expect(onKeepCloud).not.toHaveBeenCalled();
      confirm.mockReturnValue(true);
      fireEvent.click(screen.getByRole("button", { name }));
      expect(choice === "local" ? onKeepLocal : onKeepCloud).toHaveBeenCalledOnce();
      expect(choice === "local" ? onKeepCloud : onKeepLocal).not.toHaveBeenCalled();
    } finally {
      confirm.mockRestore();
    }
  });

  it("displays side-by-side cash totals, latest expense, and differing wallet balances", () => {
    const local = structuredClone(INITIAL_UNIFIED_DATA);
    local.updatedAt = 1000;
    local.wallets = { main: 4200, cash: 500 };
    local.settings = {
      ...local.settings,
      customWallets: [
        { id: "main", label: "GCash", color: "text-blue-400" },
        { id: "cash", label: "Cash On-Hand", color: "text-secondary" },
      ],
    };
    local.library.expenses = [
      { id: "e1", merchant: "Jollibee", amount: 240, category: "Food & Dining", wallet: "main", date: "2026-12-28" },
    ];

    const cloud = structuredClone(local);
    cloud.updatedAt = 2000;
    cloud.wallets.main = 4440;
    cloud.library.expenses = [];

    render(
      <SyncConflictModal
        isOpen
        localSnapshot={local}
        cloudSnapshot={cloud}
        cloudRevision={7}
        onKeepLocal={vi.fn()}
        onKeepCloud={vi.fn()}
      />
    );

    expect(screen.getByText("₱4,700.00")).toBeInTheDocument();
    expect(screen.getByText("₱4,940.00")).toBeInTheDocument();
    expect(screen.getByText(/Latest: Jollibee \(₱240\.00\)/)).toBeInTheDocument();
    expect(screen.getByText("Wallet balance differences")).toBeInTheDocument();
    expect(screen.getByText("GCash")).toBeInTheDocument();
    expect(screen.getByText(/Local ₱4,200\.00 · Cloud ₱4,440\.00/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Save Both/i })).toBeInTheDocument();
  });
});
