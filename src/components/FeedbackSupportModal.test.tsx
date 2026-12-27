import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FeedbackSupportModal } from "./FeedbackSupportModal";

describe("FeedbackSupportModal", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("submits a feature suggestion with safe non-financial diagnostics and shows confirmation", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, id: "fb_test123" }), { status: 201 })
    );
    vi.stubGlobal("fetch", fetchMock);
    const showToast = vi.fn();

    render(
      <FeedbackSupportModal
        isOpen
        onClose={vi.fn()}
        isGuestMode
        theme="dark"
        currency="PHP"
        showToast={showToast}
      />
    );

    // Non-owner does not see Inbox tab
    expect(screen.queryByRole("tab", { name: /Inbox/i })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Feature idea"), {
      target: { value: "Monthly PDF export" },
    });
    fireEvent.change(screen.getByLabelText("Details"), {
      target: { value: "Would be great to download a 1-page monthly PDF summary." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Send Feedback/i }));

    await waitFor(() =>
      expect(screen.getByText(/Thank you for your feedback/i)).toBeInTheDocument()
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/feedback",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "X-Finance-Feedback": "1" }),
      })
    );
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(payload).toMatchObject({
      kind: "suggestion",
      title: "Monthly PDF export",
      diagnostics: expect.objectContaining({ theme: "dark", currency: "PHP", mode: "local" }),
    });
    expect(showToast).toHaveBeenCalled();
  });

  it("switches to Help & FAQ and lets owners view the private Inbox", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [
            {
              id: "fb_1",
              kind: "bug",
              area: "Expenses",
              title: "Leading zero input",
              details: "Typed 150 and saw 0150.",
              status: "new",
              createdAt: "2026-12-27T06:00:00.000Z",
            },
          ],
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<FeedbackSupportModal isOpen onClose={vi.fn()} isOwner />);

    fireEvent.click(screen.getByRole("tab", { name: /Help & FAQ/i }));
    expect(screen.getByText(/Why didn’t my wallet transfer count as spending/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Inbox/i }));
    expect(await screen.findByText("Leading zero input")).toBeInTheDocument();

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          errors: [
            {
              id: "err_1",
              source: "error-boundary",
              message: "TypeError: Cannot read properties of undefined",
              route: "/wallets",
              createdAt: "2026-12-27T12:00:00.000Z",
            },
          ],
        }),
        { status: 200 }
      )
    );
    fireEvent.click(screen.getByRole("button", { name: "Crash Logs" }));
    expect(await screen.findByText("TypeError: Cannot read properties of undefined")).toBeInTheDocument();
  });
});
