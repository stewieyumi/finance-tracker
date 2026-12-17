import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import { NotesImportModal } from "./NotesImportModal";

describe("NotesImportModal", () => {
  it("defaults to Commitments mode and imports a plain commitments list without headings", () => {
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
    fireEvent.click(screen.getByRole("button", { name: /review detected items/i }));
    fireEvent.click(screen.getByRole("button", { name: /import 3 items/i }));

    expect(onCommitImport).toHaveBeenCalledTimes(1);
    const [, summary] = onCommitImport.mock.calls[0];
    expect(summary.billsAdded).toBe(3);
    expect(summary.expensesAdded).toBe(0);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("supports Auto (Mixed) mode, keeps already-included safety toggle on by default, and commits reviewed items", () => {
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
    fireEvent.click(screen.getByRole("button", { name: /review detected items/i }));

    // Safety toggle is ON by default
    const safetyCheckbox = screen.getByRole("checkbox", {
      name: /already included in my current wallet balances/i,
    });
    expect(safetyCheckbox).toBeChecked();

    // Uncheck one expense before importing
    fireEvent.click(screen.getByRole("checkbox", { name: /include expense grab ride/i }));

    fireEvent.click(screen.getByRole("button", { name: /import 11 items/i }));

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
    fireEvent.click(screen.getByRole("button", { name: /review detected items/i }));

    expect(screen.getByRole("alert")).toHaveTextContent(/no amounts were detected/i);
  });
});
