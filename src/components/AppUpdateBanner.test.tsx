import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { AppUpdateBanner } from "./AppUpdateBanner";

describe("AppUpdateBanner", () => {
  const baseProps = {
    isEditing: false,
    isSyncing: false,
    syncNeedsSignIn: false,
    hasActiveConflict: false,
    hasInitialSyncCompleted: true,
    canReloadSafely: () => true,
    onBlocked: vi.fn(),
  };

  it("uses an inline 2-tap confirmation instead of window.confirm and runs reload on confirm", () => {
    const onReload = vi.fn();
    const confirmSpy = vi.spyOn(window, "confirm");
    try {
      render(<AppUpdateBanner {...baseProps} onReload={onReload} />);
      fireEvent.click(screen.getByRole("button", { name: /new update available/i }));
      expect(confirmSpy).not.toHaveBeenCalled();
      expect(screen.getByText("Refresh to update?")).toBeVisible();

      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(onReload).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: /new update available/i })).toBeVisible();

      fireEvent.click(screen.getByRole("button", { name: /new update available/i }));
      fireEvent.click(screen.getByRole("button", { name: "Refresh now" }));
      expect(onReload).toHaveBeenCalledOnce();
      expect(screen.getByText("Updating…")).toBeVisible();
    } finally {
      confirmSpy.mockRestore();
    }
  });

  it("blocks refresh and surfaces the reason when syncing or editing", () => {
    const onBlocked = vi.fn();
    const onReload = vi.fn();
    render(<AppUpdateBanner {...baseProps} isSyncing onBlocked={onBlocked} onReload={onReload} />);
    fireEvent.click(screen.getByRole("button", { name: /new update available/i }));
    expect(onBlocked).toHaveBeenCalledWith("Wait for your changes to finish syncing before updating the app.");
    expect(onReload).not.toHaveBeenCalled();
    expect(screen.queryByText("Refresh to update?")).not.toBeInTheDocument();
  });
});
