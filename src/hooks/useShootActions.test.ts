import { renderHook, act } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useShootActions } from "./useShootActions";
import { isShootVisibleInMonth } from "./useFinanceCalculations";
import { parseMonthKey } from "../utils/dateHelpers";
import { INITIAL_UNIFIED_DATA } from "../constants/initialData";
import type { UnifiedFinanceData } from "../types/finance";

it("keeps Pencil and Confirmed unfinished, clears completion when cancelled, and preserves financial data", () => {
  let data: UnifiedFinanceData = {
    ...INITIAL_UNIFIED_DATA,
    library: { ...INITIAL_UNIFIED_DATA.library, shoots: [{ id: "sample", title: "Sample", status: "Pencil", completed: false }] },
  };
  const walletSnapshot = data.wallets;
  const logSnapshot = data.logs;
  const setter: React.Dispatch<React.SetStateAction<UnifiedFinanceData>> = action => { data = typeof action === "function" ? action(data) : action; };
  const { result } = renderHook(() => useShootActions({ setGlobalData: setter, showToast: vi.fn() }));
  act(() => result.current.changeShootStatus("sample", "Confirmed"));
  expect(data.library.shoots[0]).toMatchObject({ status: "Confirmed", completed: false });
  act(() => result.current.toggleShootCompletion("sample"));
  expect(data.library.shoots[0].completed).toBe(true);
  act(() => result.current.changeShootStatus("sample", "Cancelled"));
  expect(data.library.shoots[0]).toMatchObject({ status: "Cancelled", completed: false });
  const cancelled = data;
  act(() => result.current.toggleShootCompletion("sample"));
  expect(data).toBe(cancelled);
  act(() => result.current.changeShootStatus("sample", "Pencil"));
  expect(data.library.shoots[0]).toMatchObject({ status: "Pencil", completed: false });
  expect(data.wallets).toBe(walletSnapshot);
  expect(data.logs).toBe(logSnapshot);
});

it("creates a linked inflow atomically when adding a gig and clears links when deleting the gig", () => {
  let data: UnifiedFinanceData = {
    ...INITIAL_UNIFIED_DATA,
    library: { ...INITIAL_UNIFIED_DATA.library, shoots: [], receivables: [] },
  };
  const setter: React.Dispatch<React.SetStateAction<UnifiedFinanceData>> = action => {
    data = typeof action === "function" ? action(data) : action;
  };
  const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
  const showToast = vi.fn();
  const { result } = renderHook(() => useShootActions({ setGlobalData: setter, showToast }));

  act(() =>
    result.current.addShoot({
      title: "Acme Commercial",
      date: "2026-12-18",
      category: "Commercial",
      status: "Confirmed",
      linkedInflow: { amount: 15000, wallet: "main" },
    })
  );

  expect(data.library.shoots).toHaveLength(1);
  expect(data.library.receivables).toHaveLength(1);
  const shootId = data.library.shoots[0].id;
  expect(data.library.receivables[0]).toMatchObject({
    name: "Acme Commercial",
    amount: 15000,
    frequency: "By Date",
    date: "2026-12-18",
    linkedShootId: shootId,
  });

  act(() => result.current.deleteShoot(shootId));
  expect(data.library.shoots).toHaveLength(0);
  expect(data.library.receivables[0].linkedShootId).toBeUndefined();
  confirmSpy.mockRestore();
});

it("keeps marked-done gigs/tasks in the month they were completed and carries unfinished ones forward", () => {
  let data: UnifiedFinanceData = {
    ...INITIAL_UNIFIED_DATA,
    library: { ...INITIAL_UNIFIED_DATA.library, shoots: [] },
  };
  const setter: React.Dispatch<React.SetStateAction<UnifiedFinanceData>> = action => {
    data = typeof action === "function" ? action(data) : action;
  };

  // Add one undated task and one dated gig in December 2026
  const dec = renderHook(() =>
    useShootActions({ setGlobalData: setter, selectedMonth: "December 2026", showToast: vi.fn() })
  );
  act(() => {
    dec.result.current.addShoot({
      title: "Undated Edit Task",
      date: "",
      category: "Video Edit",
      status: "Confirmed",
    });
    dec.result.current.addShoot({
      title: "December Shoot",
      date: "2026-12-20",
      category: "Solo Shoot",
      status: "Confirmed",
    });
    dec.result.current.addShoot({
      title: "Cancelled Gig",
      date: "2026-12-12",
      category: "Event",
      status: "Cancelled",
    });
  });

  const [undated, dated, cancelled] = data.library.shoots;
  expect(undated.startMonth).toBe("December 2026");

  // Unfinished tasks carry over to January 2027, while Cancelled stays in December 2026
  expect(isShootVisibleInMonth(undated, parseMonthKey("November 2026"))).toBe(false);
  expect(isShootVisibleInMonth(undated, parseMonthKey("December 2026"))).toBe(true);
  expect(isShootVisibleInMonth(undated, parseMonthKey("January 2027"))).toBe(true);
  expect(isShootVisibleInMonth(dated, parseMonthKey("January 2027"))).toBe(true);
  expect(isShootVisibleInMonth(cancelled, parseMonthKey("December 2026"))).toBe(true);
  expect(isShootVisibleInMonth(cancelled, parseMonthKey("January 2027"))).toBe(false);

  // Marking undated task Done in December 2026 keeps it in December 2026 and removes it from January 2027
  act(() => dec.result.current.toggleShootCompletion(undated.id));
  const doneUndated = data.library.shoots.find(s => s.id === undated.id)!;
  expect(doneUndated.completed).toBe(true);
  expect(doneUndated.completedMonth).toBe("December 2026");
  expect(isShootVisibleInMonth(doneUndated, parseMonthKey("December 2026"))).toBe(true);
  expect(isShootVisibleInMonth(doneUndated, parseMonthKey("January 2027"))).toBe(false);
  dec.unmount();

  // Marking a carried-over December gig Done in January 2027 keeps it in January 2027 and stops it from carrying to February 2027
  const jan = renderHook(() =>
    useShootActions({ setGlobalData: setter, selectedMonth: "January 2027", showToast: vi.fn() })
  );
  act(() => jan.result.current.toggleShootCompletion(dated.id));
  const doneDatedInJan = data.library.shoots.find(s => s.id === dated.id)!;
  expect(doneDatedInJan.completed).toBe(true);
  expect(doneDatedInJan.completedMonth).toBe("January 2027");
  expect(isShootVisibleInMonth(doneDatedInJan, parseMonthKey("January 2027"))).toBe(true);
  expect(isShootVisibleInMonth(doneDatedInJan, parseMonthKey("February 2027"))).toBe(false);

  // Unmarking Done clears completedMonth so it carries forward again
  act(() => jan.result.current.toggleShootCompletion(dated.id));
  const reopened = data.library.shoots.find(s => s.id === dated.id)!;
  expect(reopened.completed).toBe(false);
  expect(reopened.completedMonth).toBeUndefined();
  expect(isShootVisibleInMonth(reopened, parseMonthKey("February 2027"))).toBe(true);
  jan.unmount();
});
