import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import { NotesImportModal } from "./NotesImportModal";

describe("NotesImportModal", () => {
  it("walks step-by-step through Commitments, lets users configure or delete duplicates, and confirms on Overview", () => {
    const onCommitImport = vi.fn();
    const onClose = vi.fn();

    render(
      <NotesImportModal
        isOpen
        onClose={onClose}
        globalData={INITIAL_UNIFIED_DATA}
        onCommitImport={onCommitImport}
      />
    );

    expect(screen.getByRole("button", { name: "Commitments" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(screen.getByLabelText(/paste your notes/i), {
      target: { value: "Dorm - 6,500\nMom - 5,000\nSPayLater - 1,450 due 15" },
    });
    fireEvent.click(screen.getByRole("button", { name: /parse offline/i }));

    // Item 1 of 3: Dorm -> edit due day to 5 and Keep & Next
    expect(screen.getByText("Configure Item 1 of 3")).toBeInTheDocument();
    expect(screen.getByLabelText(/commitment name/i)).toHaveValue("Dorm");
    fireEvent.change(screen.getByLabelText(/due day/i), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: /keep & next/i }));

    // Item 2 of 3: Mom -> Delete (already added)
    expect(screen.getByText("Configure Item 2 of 3")).toBeInTheDocument();
    expect(screen.getByLabelText(/commitment name/i)).toHaveValue("Mom");
    fireEvent.click(screen.getByRole("button", { name: /^delete$/i }));

    // Item 3 of 3: SPayLater -> Keep & Overview
    expect(screen.getByText("Configure Item 3 of 3")).toBeInTheDocument();
    expect(screen.getByLabelText(/commitment name/i)).toHaveValue("SPayLater");
    fireEvent.click(screen.getByRole("button", { name: /keep & overview/i }));

    // Final Overview: 2 kept items, 1 removed item
    expect(screen.getByText("Review & Add Items")).toBeInTheDocument();
    expect(screen.getByText("1 removed item")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /add 2 items/i }));

    expect(onCommitImport).toHaveBeenCalledTimes(1);
    const [nextData, summary] = onCommitImport.mock.calls[0];
    expect(summary.billsAdded).toBe(2);
    expect(nextData.library.bills.find((b: any) => b.name === "Dorm")?.dueDay).toBe("5");
    expect(nextData.library.bills.some((b: any) => b.name === "Mom")).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("supports Auto (Mixed) mode, Skip to overview, keeps already-included safety toggle on, and commits reviewed items", () => {
    const onCommitImport = vi.fn();
    const onClose = vi.fn();

    render(
      <NotesImportModal
        isOpen
        onClose={onClose}
        globalData={INITIAL_UNIFIED_DATA}
        onCommitImport={onCommitImport}
        markOnboardingComplete
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /auto \(mixed\)/i }));
    fireEvent.click(screen.getByRole("button", { name: /load example/i }));
    fireEvent.click(screen.getByRole("button", { name: /parse offline/i }));

    // Jump straight to Overview
    fireEvent.click(screen.getByRole("button", { name: /skip to overview/i }));

    // Safety toggle is ON by default
    const safetyCheckbox = screen.getByRole("checkbox", {
      name: /already included in my current wallet balances/i,
    });
    expect(safetyCheckbox).toBeChecked();

    // Remove one expense from Overview
    fireEvent.click(screen.getByRole("button", { name: /remove grab ride/i }));

    fireEvent.click(screen.getByRole("button", { name: /add 11 items/i }));

    expect(onCommitImport).toHaveBeenCalledTimes(1);
    const [nextData, summary] = onCommitImport.mock.calls[0];
    expect(summary.expensesAdded).toBe(2);
    expect(summary.walletsUpdated).toBe(3);
    expect(summary.walletsCreated).toBe(1);
    expect(nextData.settings.hasCompletedOnboarding).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows a helpful error when pasted text contains no amounts", () => {
    render(
      <NotesImportModal
        isOpen
        onClose={vi.fn()}
        globalData={INITIAL_UNIFIED_DATA}
        onCommitImport={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText(/paste your notes/i), {
      target: { value: "Just a grocery list with no prices" },
    });
    fireEvent.click(screen.getByRole("button", { name: /parse offline/i }));

    expect(screen.getByRole("alert")).toHaveTextContent(/no items with amounts were detected/i);
  });
});
