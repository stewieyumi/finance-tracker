import { describe, it, expect, beforeEach, vi } from "vitest";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import {
  clearGuestData,
  GUEST_DATA_KEY,
  GUEST_MODE_KEY,
  GUEST_OWNER_ID,
  hasSavedGuestData,
  hasSubstantiveGuestData,
  isGuestModeActive,
  loadGuestData,
  saveGuestData,
  setGuestModeActive,
} from "./guestMode";

describe("guestMode storage & isolation helpers", () => {
  let store: Record<string, string>;

  beforeEach(() => {
    store = {};
    vi.stubGlobal("localStorage", {
      getItem: vi.fn((key: string) => store[key] ?? null),
      setItem: vi.fn((key: string, value: string) => {
        store[key] = value;
      }),
      removeItem: vi.fn((key: string) => {
        delete store[key];
      }),
      clear: vi.fn(() => {
        store = {};
      }),
    });
  });

  it("toggles the guest mode flag cleanly in localStorage", () => {
    expect(isGuestModeActive()).toBe(false);
    setGuestModeActive(true);
    expect(store[GUEST_MODE_KEY]).toBe("1");
    expect(isGuestModeActive()).toBe(true);
    setGuestModeActive(false);
    expect(store[GUEST_MODE_KEY]).toBeUndefined();
    expect(isGuestModeActive()).toBe(false);
  });

  it("loads INITIAL_UNIFIED_DATA when guest data is missing, malformed, or invalid", () => {
    expect(loadGuestData()).toBe(INITIAL_UNIFIED_DATA);

    store[GUEST_DATA_KEY] = "{not-valid-json";
    expect(loadGuestData()).toBe(INITIAL_UNIFIED_DATA);

    store[GUEST_DATA_KEY] = JSON.stringify({ nope: true });
    expect(loadGuestData()).toBe(INITIAL_UNIFIED_DATA);
  });

  it("saves and loads valid guest data strictly under GUEST_DATA_KEY without touching Google account keys", () => {
    store["ft_master_data_v1_google_user_1"] = JSON.stringify({
      ...INITIAL_UNIFIED_DATA,
      targetFund: 99999,
      updatedAt: 100,
    });

    const guestSnapshot = {
      ...INITIAL_UNIFIED_DATA,
      wallets: { ...INITIAL_UNIFIED_DATA.wallets, main: 12500 },
      settings: { ...INITIAL_UNIFIED_DATA.settings, hasCompletedOnboarding: true },
      updatedAt: 4200,
    };

    expect(saveGuestData(guestSnapshot)).toBe(true);
    expect(GUEST_DATA_KEY).toBe(`ft_master_data_v1_${GUEST_OWNER_ID}`);
    expect(loadGuestData().wallets.main).toBe(12500);
    expect(loadGuestData().updatedAt).toBe(4200);
    // Real Google account storage remains untouched
    expect(JSON.parse(store["ft_master_data_v1_google_user_1"]).targetFund).toBe(99999);
  });

  it("clears guest data, guest flag, and guest pre-import recovery key without touching other accounts", () => {
    setGuestModeActive(true);
    saveGuestData({
      ...INITIAL_UNIFIED_DATA,
      wallets: { ...INITIAL_UNIFIED_DATA.wallets, main: 500 },
      updatedAt: 10,
    });
    store[`ft_import_preimage_${GUEST_OWNER_ID}`] = "preimage";
    store["ft_master_data_v1_user_123"] = "keep-me";

    clearGuestData();

    expect(store[GUEST_DATA_KEY]).toBeUndefined();
    expect(store[GUEST_MODE_KEY]).toBeUndefined();
    expect(store[`ft_import_preimage_${GUEST_OWNER_ID}`]).toBeUndefined();
    expect(store["ft_master_data_v1_user_123"]).toBe("keep-me");
  });

  it("detects substantive guest data accurately", () => {
    expect(hasSubstantiveGuestData(null)).toBe(false);
    expect(hasSubstantiveGuestData(undefined)).toBe(false);
    expect(hasSubstantiveGuestData(INITIAL_UNIFIED_DATA)).toBe(false);
    expect(hasSavedGuestData()).toBe(false);

    const withWalletBalance = {
      ...INITIAL_UNIFIED_DATA,
      wallets: { ...INITIAL_UNIFIED_DATA.wallets, main: 250 },
    };
    expect(hasSubstantiveGuestData(withWalletBalance)).toBe(true);

    const withBill = {
      ...INITIAL_UNIFIED_DATA,
      library: {
        ...INITIAL_UNIFIED_DATA.library,
        bills: [{ id: "b1", name: "Rent", amount: 8000, dueDay: "1", type: "Bill" as const, wallet: "main" }],
      },
    };
    expect(hasSubstantiveGuestData(withBill)).toBe(true);

    const withOnboarding = {
      ...INITIAL_UNIFIED_DATA,
      settings: { ...INITIAL_UNIFIED_DATA.settings, hasCompletedOnboarding: true },
    };
    expect(hasSubstantiveGuestData(withOnboarding)).toBe(true);

    saveGuestData(withWalletBalance);
    expect(hasSavedGuestData()).toBe(true);
  });
});
