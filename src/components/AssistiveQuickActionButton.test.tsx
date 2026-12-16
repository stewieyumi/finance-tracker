import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AssistiveQuickActionButton } from "./AssistiveQuickActionButton";

describe("AssistiveQuickActionButton", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("dims after idle delay, wakes on hover/focus, and opens quick actions on click", () => {
    const onClick = vi.fn();
    render(<AssistiveQuickActionButton onClick={onClick} idleDelayMs={3000} />);
    const button = screen.getByRole("button", { name: "Quick actions" });
    expect(button).toHaveAttribute("data-idle", "false");
    expect(button.className).toContain("opacity-100");

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(button).toHaveAttribute("data-idle", "true");
    expect(button.className).toContain("opacity-35");

    fireEvent.mouseEnter(button);
    expect(button).toHaveAttribute("data-idle", "false");
    expect(button.className).toContain("opacity-100");

    fireEvent.mouseLeave(button);
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(button).toHaveAttribute("data-idle", "true");

    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute("data-idle", "false");
  });
});
