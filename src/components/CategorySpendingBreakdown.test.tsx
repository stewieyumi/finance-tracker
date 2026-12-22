import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CategorySpendingBreakdown } from "./CategorySpendingBreakdown";

describe("CategorySpendingBreakdown", () => {
  it("sorts categories highest to lowest, displays amounts and percentages, and toggles category selection", () => {
    const onSelect = vi.fn();
    render(
      <CategorySpendingBreakdown
        items={[
          { category: "Transport", amount: 300, count: 2 },
          { category: "Food & Dining", amount: 1200, count: 4 },
          { category: "Transfer fees", amount: 15, count: 1, filterable: false },
          { category: "Shopping", amount: 0, count: 0 },
        ]}
        total={1515}
        activeCategory={null}
        onSelectCategory={onSelect}
      />
    );

    const listItems = screen.getAllByRole("listitem");
    expect(listItems).toHaveLength(3);
    expect(listItems[0]).toHaveTextContent("Food & Dining");
    expect(listItems[0]).toHaveTextContent("₱1,200.00");
    expect(listItems[0]).toHaveTextContent("79%");
    expect(listItems[1]).toHaveTextContent("Transport");
    expect(listItems[2]).toHaveTextContent("Transfer fees");

    // Food & Dining and Transport are interactive filter buttons; Transfer fees is informational only
    const foodBtn = screen.getByRole("button", { name: /Food & Dining/i });
    expect(foodBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(foodBtn);
    expect(onSelect).toHaveBeenCalledWith("Food & Dining");
    expect(screen.queryByRole("button", { name: /Transfer fees/i })).not.toBeInTheDocument();
  });

  it("clears the active category when clicked again", () => {
    const onSelect = vi.fn();
    render(
      <CategorySpendingBreakdown
        items={[{ category: "Food & Dining", amount: 500, count: 2 }]}
        total={500}
        activeCategory="Food & Dining"
        onSelectCategory={onSelect}
      />
    );

    const foodBtn = screen.getByRole("button", { name: /Food & Dining/i });
    expect(foodBtn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(foodBtn);
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it("renders nothing when total is 0 or no positive categories exist", () => {
    const { container } = render(
      <CategorySpendingBreakdown items={[{ category: "Other", amount: 0 }]} total={0} />
    );
    expect(container.firstChild).toBeNull();
  });
});
