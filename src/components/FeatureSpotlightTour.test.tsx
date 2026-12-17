import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { FeatureSpotlightTour } from "./FeatureSpotlightTour";
import { LATEST_RELEASE } from "../constants/releaseUpdates";

describe("FeatureSpotlightTour", () => {
  it("steps through release highlights, navigates to each feature tab, and closes on Got it", () => {
    const onNavigate = vi.fn();
    const onClose = vi.fn();

    render(
      <FeatureSpotlightTour
        release={LATEST_RELEASE}
        onNavigate={onNavigate}
        onClose={onClose}
      />
    );

    const total = LATEST_RELEASE.features.length;
    expect(screen.getByText(`What’s New · 1 of ${total}`)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: LATEST_RELEASE.features[0].title })).toBeInTheDocument();
    expect(onNavigate).toHaveBeenCalledWith(LATEST_RELEASE.features[0].tab, LATEST_RELEASE.features[0].opsTab);

    for (let i = 1; i < total; i++) {
      fireEvent.click(screen.getByRole("button", { name: /^next$/i }));
      expect(screen.getByText(`What’s New · ${i + 1} of ${total}`)).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: LATEST_RELEASE.features[i].title })).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole("button", { name: /got it/i }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
