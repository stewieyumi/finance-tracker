import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { LegalDocsModal } from "./LegalDocsModal";
import { LandingPage } from "./LandingPage";

vi.mock("@react-oauth/google", () => ({
  GoogleLogin: () => <button type="button">Sign in with Google</button>,
}));

describe("LegalDocsModal & LandingPage legal links", () => {
  it("renders Privacy Policy and switches to Terms of Service", () => {
    const onClose = vi.fn();
    render(<LegalDocsModal isOpen initialTab="privacy" onClose={onClose} />);

    expect(screen.getByRole("dialog", { name: "Privacy Policy" })).toBeInTheDocument();
    expect(screen.getByText(/What is sent to AI/i)).toBeInTheDocument();
    expect(screen.getByText(/Google Gemini/i)).toBeInTheDocument();
    expect(screen.getByText(/Feedback & automatic error reports/i)).toBeInTheDocument();
    expect(screen.getByText(/matching feedback submissions/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Terms of Service" }));
    expect(screen.getByRole("dialog", { name: "Terms of Service" })).toBeInTheDocument();
    expect(screen.getByText(/Fair use & limits/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("opens Privacy Policy and Terms of Service directly from signed-out LandingPage", () => {
    render(<LandingPage onGoogleSuccess={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Privacy Policy" }));
    expect(screen.getByRole("dialog", { name: "Privacy Policy" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog", { name: "Privacy Policy" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Terms of Service" }));
    expect(screen.getByRole("dialog", { name: "Terms of Service" })).toBeInTheDocument();
  });
});
