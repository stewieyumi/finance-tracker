import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuickExpenseShortcutSetup } from "./QuickExpenseShortcutSetup";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("../utils/financeAuth", () => ({ getFinanceAuth: auth }));
const data = { ...INITIAL_UNIFIED_DATA, wallets: { maya: 1000, cash: 500 }, settings: { ...INITIAL_UNIFIED_DATA.settings, defaultWallet: "maya", customWallets: [{ id: "maya", label: "Maya" }, { id: "cash", label: "Cash" }] } };
const active = { connected: true, walletId: "maya", walletLabel: "Maya", expiresAt: Date.now() + 86400000 };
const storage = new Map<string, string>();
beforeEach(() => {
  storage.clear();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, String(value)); },
      removeItem: (key: string) => { storage.delete(key); },
      clear: () => storage.clear(),
    },
  });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  auth.mockReturnValue({ key: "session:a", sub: "a", headers: { "X-Finance-Session": "binding-a" } });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ connected: false }))));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("offers the official Apple iCloud shortcut link and loads status only when automatic saving is opened", async () => {
  render(<QuickExpenseShortcutSetup globalData={data} />);
  expect(screen.getByRole("link", { name: "Add to Apple Shortcuts" })).toHaveAttribute("href", "https://www.icloud.com/shortcuts/c885bafe10c3482ba636edc65c0b4618");
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Automatic saving" }));
  expect(await screen.findByRole("button", { name: "Create connection" })).toBeEnabled();
  await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/quick-expense", expect.objectContaining({ method: "GET", cache: "no-store", headers: expect.objectContaining({ "X-Finance-Shortcut": "1", "X-Finance-Session": "binding-a" }) })));
});
it("creates a picker connection with the default active wallet and exposes the key only after a successful explicit request", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(new Response('{"connected":false}')).mockResolvedValueOnce(new Response(JSON.stringify({ ...active, token: "fixture-private-key" })));
  render(<QuickExpenseShortcutSetup globalData={data} />);
  fireEvent.click(screen.getByRole("button", { name: "Automatic saving" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Create connection" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Create connection" }));
  expect(await screen.findByLabelText("Private shortcut key")).toHaveValue("fixture-private-key");
  expect(screen.getByLabelText("Private shortcut key")).toHaveAttribute("type", "password");
  expect(vi.mocked(fetch).mock.calls[1][1]?.body).toBe(JSON.stringify({ action: "connect", walletId: "maya", walletSelection: "each-run" }));
});
it("does not create a key when sign-in is absent, and displays recoverable server failures", async () => {
  auth.mockReturnValue({ key: "", sub: null, headers: {} });
  render(<QuickExpenseShortcutSetup globalData={data} />);
  fireEvent.click(screen.getByRole("button", { name: "Automatic saving" }));
  expect(screen.getByRole("status")).toHaveTextContent("Reconnect your sign-in"); expect(fetch).not.toHaveBeenCalled();
});
it("does not expose an old account's connection key after an account switch", async () => {
  let resolve!: (res: Response) => void;
  vi.mocked(fetch).mockResolvedValueOnce(new Response('{"connected":false}')).mockImplementationOnce(() => new Promise(r => { resolve = r; }));
  render(<QuickExpenseShortcutSetup globalData={data} />);
  fireEvent.click(screen.getByRole("button", { name: "Automatic saving" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Create connection" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Create connection" }));
  auth.mockReturnValue({ key: "session:b", sub: "b", headers: { "X-Finance-Session": "binding-b" } });
  await act(async () => resolve(new Response(JSON.stringify({ ...active, token: "old-account-key" }))));
  expect(screen.queryByLabelText("Private shortcut key")).not.toBeInTheDocument();
});
it("disconnects only on confirmation and removes the one-time key from the view", async () => {
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify(active))).mockResolvedValueOnce(new Response('{"connected":false}'));
  render(<QuickExpenseShortcutSetup globalData={data} />);
  fireEvent.click(screen.getByRole("button", { name: "Automatic saving" }));
  fireEvent.click(await screen.findByText("More options"));
  fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Disconnected");
  expect(screen.queryByRole("button", { name: "Disconnect" })).not.toBeInTheDocument();
});
it("keeps failure messages visible and never claims a failed connection succeeded", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ message: "Not saved: Sync your app first." }), { status: 409 }));
  render(<QuickExpenseShortcutSetup globalData={data} />);
  fireEvent.click(screen.getByRole("button", { name: "Automatic saving" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Sync your app first");
  expect(screen.queryByLabelText("Private shortcut key")).not.toBeInTheDocument();
});

it("keeps a legacy connection restricted and requires confirmation before enabling wallet choices", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify(active)));
  vi.mocked(window.confirm).mockReturnValue(false);
  render(<QuickExpenseShortcutSetup globalData={data} />);
  fireEvent.click(screen.getByRole("button", { name: "Automatic saving" }));
  expect(await screen.findByText(/Fixed wallet: Maya/)).toBeInTheDocument();
  fireEvent.click(screen.getByText("More options"));
  fireEvent.click(screen.getByRole("button", { name: "Replace connection" }));
  expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("currently active, synced wallets"));
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("preserves the app context when opening the Apple iCloud shortcut link", () => {
  render(<QuickExpenseShortcutSetup globalData={data} />);
  const link = screen.getByRole("link", { name: "Add to Apple Shortcuts" });
  expect(link).toHaveAttribute("href", "https://www.icloud.com/shortcuts/c885bafe10c3482ba636edc65c0b4618");
  expect(link).toHaveAttribute("target", "_blank");
  expect(link).toHaveAttribute("rel", "noopener noreferrer");
  expect(screen.getByText(/Opens Apple Shortcuts directly/)).toBeVisible();
  expect(fetch).not.toHaveBeenCalled();
});

it("offers mobile-data troubleshooting without sending or retrying an expense", () => {
  render(<QuickExpenseShortcutSetup globalData={data} />);
  fireEvent.click(screen.getByText("Shortcut not working on mobile data?"));
  expect(screen.getByText(/If an expense may have been sent/)).toBeVisible();
  expect(screen.getByText(/There is no offline queue/)).toBeVisible();
  expect(screen.getByRole("link", { name: "Apple’s mobile data instructions" })).toHaveAttribute("href", "https://support.apple.com/guide/iphone/view-or-change-cellular-data-settings-iph3dd5f213/ios");
  expect(fetch).not.toHaveBeenCalled();
});

it("refreshes connected wallets and renews expiry without rotating or showing a new key", async () => {
  const refreshed = { ...active, walletId: "cash", walletLabel: "Cash", walletSelection: "each-run", expiresAt: Date.now() + 172800000 };
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify(active))).mockResolvedValueOnce(new Response(JSON.stringify(refreshed)));
  render(<QuickExpenseShortcutSetup globalData={data} />);
  fireEvent.click(screen.getByRole("button", { name: "Automatic saving" }));
  await screen.findByRole("button", { name: "Refresh wallets & renew" });
  fireEvent.click(screen.getByText("More options"));
  fireEvent.change(screen.getByLabelText("Preferred shortcut wallet"), { target: { value: "cash" } });
  fireEvent.click(screen.getByRole("button", { name: "Refresh wallets & renew" }));
  expect(await screen.findByRole("status")).toHaveTextContent("existing Apple Shortcut key still works");
  expect(vi.mocked(fetch).mock.calls[1][1]?.body).toBe(JSON.stringify({ action: "refresh", walletId: "cash", walletSelection: "each-run" }));
  expect(screen.queryByLabelText("Private shortcut key")).not.toBeInTheDocument();
});

it("keeps a local .shortcut file download fallback inside Step 2", async () => {
  render(<QuickExpenseShortcutSetup globalData={data} />);
  fireEvent.click(screen.getByRole("button", { name: "Automatic saving" }));
  fireEvent.click(await screen.findByRole("button", { name: /Next: Install shortcut/ }));
  const fallback = screen.getByRole("link", { name: "Download .shortcut file instead" });
  expect(fallback).toHaveAttribute("href", "/shortcuts/Finance%20Tracker%20Quick%20Expense.shortcut");
  expect(fallback).toHaveAttribute("download", "Finance Tracker Quick Expense.shortcut");
});

it("reminds the user before key expiry and shows how to update the key in Apple Shortcuts", () => {
  window.localStorage.setItem("ft_shortcut_meta_v1", JSON.stringify({ owner: "session:a", expiresAt: Date.now() + 3 * 24 * 60 * 60 * 1000 }));
  render(<QuickExpenseShortcutSetup globalData={data} />);
  expect(screen.getByRole("note")).toHaveTextContent(/expires in 3 days/i);
  expect(screen.getByText("How to update your key later")).toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
});

it("walks beginners through the 3-step setup modal, marks setup done, and reopens with renew/set-up-again options", async () => {
  const longActive = { ...active, expiresAt: Date.now() + 30 * 86400000 };
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(longActive)));
  render(<QuickExpenseShortcutSetup globalData={data} settingsRow />);
  fireEvent.click(screen.getByRole("button", { name: /Quick Expense/ }));
  const dialog = await screen.findByRole("dialog", { name: "iPhone Shortcut Setup" });
  expect(dialog).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Next: Install shortcut/ }));
  expect(screen.getByText(/What to tap on iPhone/i)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Next: Pick trigger/ }));
  expect(screen.getByText("Double Tap")).toBeVisible();
  fireEvent.click(screen.getByRole("tab", { name: "Action Button" }));
  expect(screen.getByText("Choose a Shortcut")).toBeVisible();
  fireEvent.click(screen.getByRole("tab", { name: "Control Center" }));
  expect(screen.getByText("Add a Control")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(screen.queryByRole("dialog", { name: "iPhone Shortcut Setup" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Quick Expense/ })).toHaveTextContent("Set up");
  fireEvent.click(screen.getByRole("button", { name: /Quick Expense/ }));
  expect(await screen.findByText("iPhone Shortcut is set up")).toBeVisible();
  expect(screen.getByRole("button", { name: "Refresh wallets & renew" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Set up again / Update shortcut" }));
  expect(screen.getByRole("navigation", { name: "Setup steps" })).toBeVisible();
});

it("shows an Update badge and update prompt for users on an older shortcut version, clearing once updated", async () => {
  const longActive = { ...active, expiresAt: Date.now() + 30 * 86400000 };
  window.localStorage.setItem(
    "ft_shortcut_meta_v1",
    JSON.stringify({ owner: "session:a", setupCompleted: true, expiresAt: longActive.expiresAt })
  );
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(longActive)));

  render(<QuickExpenseShortcutSetup globalData={data} settingsRow />);
  expect(screen.getByRole("button", { name: /Quick Expense/ })).toHaveTextContent("Update");

  fireEvent.click(screen.getByRole("button", { name: /Quick Expense/ }));
  expect(await screen.findByText("New Apple Shortcut available")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: /Update shortcut now/i }));
  expect(screen.getByRole("link", { name: "Add to Apple Shortcuts" })).toBeVisible();

  fireEvent.click(screen.getByRole("link", { name: "Add to Apple Shortcuts" }));
  fireEvent.click(screen.getByRole("button", { name: /Close shortcut setup/i }));
  expect(screen.getByRole("button", { name: /Quick Expense/ })).toHaveTextContent("Set up");
});
