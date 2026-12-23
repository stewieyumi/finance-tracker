import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PaydayModal } from './PaydayModal';
import { INITIAL_UNIFIED_DATA } from '../constants/initialData';
import { applyMonthlyBudget } from '../utils/budgeting';
import type { UnifiedFinanceData, FinanceTransitionCommitter } from '../types/finance';

function setup(overrides: Record<string, unknown> = {}) {
  let data: UnifiedFinanceData = structuredClone(INITIAL_UNIFIED_DATA);
  data.wallets = { main: 5000, cash: 1000 };
  data.settings = { ...data.settings, customWallets: [{ id: 'main', label: 'Bank' }, { id: 'cash', label: 'Cash' }], perPayoutSalary: 0 };
  const commit: FinanceTransitionCommitter = transition => { const result = transition(data); if (result.ok) data = result.data; return result; };
  const close = vi.fn(), message = vi.fn(), legacyExecute = vi.fn(), undo = vi.fn();
  const props = { isOpen: true, onClose: close, globalData: data, selectedMonth: 'November 2026', commitBudgetTransition: commit, onBudgetMessage: message,
    paydayAllocations: {}, remainingBuffer: 0, onConfigureBaselines: vi.fn(), onExecutePaydaySplit: legacyExecute, onUndoSplit: undo, ...overrides };
  const view = render(<PaydayModal {...props} />);
  return { ...view, read: () => data, close, message, legacyExecute, undo };
}
afterEach(() => vi.useRealTimers());

describe('Budget Plan', () => {
  it('opens on Budget without requiring salary and supports tab keyboard navigation', () => {
    const app = setup(); const dialog = screen.getByRole('dialog', { name: 'Budget Plan' });
    expect(dialog).toHaveFocus(); expect(screen.getByRole('tab', { name: 'Budget' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'Build my budget' })).toBeEnabled();
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Auto-Distribute' })).toHaveFocus();
    expect(screen.getByRole('form', { name: 'Distribute money' })).toBeVisible();
    expect(app.legacyExecute).not.toHaveBeenCalled();
  });
  it('does not render when closed and closes through its accessible button', () => {
    const closed = setup({ isOpen: false }); expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); closed.unmount();
    const app = setup(); fireEvent.click(screen.getByRole('button', { name: 'Close budget plan' })); expect(app.close).toHaveBeenCalledOnce();
  });
  it('saves a guided cash budget without changing wallets, receipts, or transactions', () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-21T12:00:00Z'));
    const app = setup(); const before = structuredClone(app.read());
    fireEvent.click(screen.getByRole('button', { name: 'Build my budget' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Usual daily essentials (₱)'), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Upcoming payments to reserve (₱)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Extra savings target (₱)'), { target: { value: '1000' } });
    expect(screen.queryByRole('button', { name: 'Save budget' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText(/Potential savings before optional spending: ₱3,000.00/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save budget' })).toBeEnabled();
    fireEvent.submit(screen.getByRole('button', { name: 'Save budget' }).closest('form')!);
    expect(app.read().settings!.monthlyBudgets!['November 2026']!.limit).toBe(5000);
    expect(app.read().wallets).toEqual(before.wallets); expect(app.read().library).toEqual(before.library); expect(app.read().logs).toEqual(before.logs);
  });
  it('can plan to save all available cash with a zero spending cap', () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-21T12:00:00Z'));
    const app = setup(); fireEvent.click(screen.getByRole('button', { name: 'Build my budget' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Usual daily essentials (₱)'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Extra savings target (₱)'), { target: { value: '6000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.submit(screen.getByRole('button', { name: 'Save budget' }).closest('form')!);
    expect(app.read().settings!.monthlyBudgets!['November 2026']!.limit).toBe(0);
    expect(app.read().wallets).toEqual({ main: 5000, cash: 1000 });
  });
  it('keeps Cancel and stale-plan failures from overwriting another saved plan', () => {
    const app = setup(); const before = structuredClone(app.read());
    fireEvent.click(screen.getByRole('button', { name: 'Build my budget' })); fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); expect(app.read()).toEqual(before);
    fireEvent.click(screen.getByRole('button', { name: 'Build my budget' }));
    fireEvent.click(screen.getByText('Already know your spending limit?'));
    fireEvent.click(screen.getByRole('button', { name: 'Enter a manual limit' }));
    fireEvent.change(screen.getByLabelText('Period spending limit (₱)'), { target: { value: '100' } });
    const current = applyMonthlyBudget(app.read(), 'November 2026', { limit: 200 }, undefined); Object.assign(app.read(), current.data);
    fireEvent.submit(screen.getByRole('button', { name: 'Save budget' }).closest('form')!);
    expect(screen.getByRole('alert')).toHaveTextContent('This budget changed'); expect(app.read().settings!.monthlyBudgets!['November 2026']!.limit).toBe(200);
  });
  it('requires zero unassigned and distributes existing cash with no new income', () => {
    const app = setup(); const before = structuredClone(app.read()); fireEvent.click(screen.getByRole('tab', { name: 'Auto-Distribute' }));
    fireEvent.change(screen.getByLabelText('Amount to allocate (₱)'), { target: { value: '1000' } });
    expect(screen.getByRole('button', { name: 'Distribute existing cash' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Allocate to Cash'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('Put the remainder in'), { target: { value: 'main' } }); fireEvent.click(screen.getByRole('button', { name: 'Assign remainder' }));
    fireEvent.submit(screen.getByRole('form', { name: 'Distribute money' }));
    expect(app.read().wallets).toEqual({ main: 4500, cash: 1500 });
    expect(app.read().library.receivables).toEqual(before.library.receivables);
    expect(screen.getByText('Distribution recorded. Unassigned: ₱0.00.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Distribute existing cash' })).not.toBeInTheDocument();
  });
  it('uses configured transfer defaults instead of always choosing the first wallet', () => {
    setup({ globalData: { ...INITIAL_UNIFIED_DATA, wallets: { main: 1000, cash: 500 }, settings: { ...INITIAL_UNIFIED_DATA.settings, customWallets: [{ id: 'main', label: 'Bank' }, { id: 'cash', label: 'Cash' }], transferFromWallet: 'cash', transferToWallet: 'main' } } });
    fireEvent.click(screen.getByRole('tab', { name: 'Auto-Distribute' }));
    expect(screen.getByLabelText('From wallet')).toHaveValue('cash');
    fireEvent.change(screen.getByLabelText('Amount to allocate (₱)'), { target: { value: '100' } });
    expect(screen.getByLabelText('Put the remainder in')).toHaveValue('main');
  });
  it('records and allocates actual irregular income and preserves the source balance', () => {
    const app = setup(); fireEvent.click(screen.getByRole('tab', { name: 'Auto-Distribute' }));
    fireEvent.change(screen.getByLabelText('Which money are you allocating?'), { target: { value: 'received' } });
    fireEvent.change(screen.getByLabelText('Where did the income come from?'), { target: { value: 'Freelance client' } });
    fireEvent.change(screen.getByLabelText('Amount received (₱)'), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText('Allocate to Cash'), { target: { value: '1000' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Distribute money' }));
    expect(app.read().wallets).toEqual({ main: 5000, cash: 2000 });
    expect(app.read().library.receivables[0].name).toBe('Freelance client'); expect(app.legacyExecute).not.toHaveBeenCalled();
  });
  it('preserves optional payday calendar export for regular-pay users', () => {
    const exported = vi.fn();
    setup({ globalData: { ...INITIAL_UNIFIED_DATA, settings: { ...INITIAL_UNIFIED_DATA.settings, perPayoutSalary: 1000 } }, paydayDays: [5, 20], onExportCalendar: exported });
    fireEvent.click(screen.getByRole('tab', { name: 'Auto-Distribute' }));
    fireEvent.click(screen.getByRole('button', { name: 'Export Paydays (.ics)' }));
    expect(exported).toHaveBeenCalledWith([5, 20]);
  });
  it('keeps earlier salary reversals available without silently distributing on open', () => {
    const app = setup({ latestExecution: { id: 'old', date: '2026-11-15', timestamp: 1, allocations: { main: 100 }, billContributions: [] } });
    fireEvent.click(screen.getByRole('tab', { name: 'Auto-Distribute' }));
    fireEvent.click(screen.getByText('Earlier regular-pay distribution')); fireEvent.click(screen.getByRole('button', { name: 'Undo earlier distribution' }));
    expect(app.undo).toHaveBeenCalledWith('old'); expect(app.legacyExecute).not.toHaveBeenCalled(); expect(app.close).not.toHaveBeenCalled();
  });
  it('prefills Commitments only, Budget / Essentials, and All of the above presets and distributes from the chosen wallet', () => {
    const data: UnifiedFinanceData = structuredClone(INITIAL_UNIFIED_DATA);
    data.wallets = { main: 10000, cash: 500, gcash: 500 };
    data.settings = {
      ...data.settings,
      defaultWallet: 'main',
      livingWallet: 'cash',
      transitWallet: 'gcash',
      customWallets: [{ id: 'main', label: 'Bank' }, { id: 'cash', label: 'Cash' }, { id: 'gcash', label: 'GCash' }],
      monthlyBudgets: {
        'November 2026': {
          limit: 6000,
          categoryLimits: { 'Food & Dining': 1500, Transport: 500, Commitments: 3000 },
        },
      },
    };
    const activeBills = [
      { id: 'b1', name: 'Internet', amount: 1200, baseAmount: 1200, dueDay: '15', type: 'Bill' as const, wallet: 'gcash', paid: false, targetMonthForDue: 'November 2026', daysLeft: 3, isOverridden: false },
      { id: 'b2', name: 'Rent', amount: 1800, baseAmount: 1800, dueDay: '20', type: 'Bill' as const, wallet: 'main', paid: false, targetMonthForDue: 'November 2026', daysLeft: 8, isOverridden: false },
      { id: 'b3', name: 'Paid Water', amount: 400, baseAmount: 400, dueDay: '5', type: 'Bill' as const, wallet: 'gcash', paid: true, targetMonthForDue: 'November 2026', daysLeft: -5, isOverridden: false },
    ];
    let current = data;
    const commit: FinanceTransitionCommitter = transition => {
      const result = transition(current);
      if (result.ok) current = result.data;
      return result;
    };
    setup({ globalData: data, activeBills, commitBudgetTransition: commit });
    fireEvent.click(screen.getByRole('tab', { name: 'Auto-Distribute' }));

    // Default mode: "Only top up what’s needed" is ON -> checks existing balances (Bank 10000, Cash 500, GCash 500)
    const topUpCheckbox = screen.getByRole('checkbox', { name: /only top up what’s needed/i });
    expect(topUpCheckbox).toBeChecked();

    // 1. Commitments only (top-up): Bank already covers 1800; GCash has 500 -> needs +700
    fireEvent.click(screen.getByRole('button', { name: /Commitments only/ }));
    expect(screen.getByLabelText('Amount to allocate (₱)')).toHaveValue(700);
    expect(screen.getByLabelText('Allocate to Bank')).toHaveValue(null);
    expect(screen.getByLabelText('Allocate to GCash')).toHaveValue(700);
    expect(screen.getByLabelText('Allocate to Cash')).toHaveValue(null);

    // 2. Budget / Essentials only (top-up): Cash has 500 -> needs +1000; GCash already covers 500
    fireEvent.click(screen.getByRole('button', { name: /Budget \/ Essentials/ }));
    expect(screen.getByLabelText('Amount to allocate (₱)')).toHaveValue(1000);
    expect(screen.getByLabelText('Allocate to Cash')).toHaveValue(1000);
    expect(screen.getByLabelText('Allocate to GCash')).toHaveValue(null);
    expect(screen.getByLabelText('Allocate to Bank')).toHaveValue(null);

    // 3. All of the above (top-up): Bank covers 1800; GCash needs +1200 (to 1700); Cash needs +1000 (to 1500)
    fireEvent.click(screen.getByRole('button', { name: /All of the above/ }));
    expect(screen.getByLabelText('Amount to allocate (₱)')).toHaveValue(2200);
    expect(screen.getByLabelText('Allocate to Bank')).toHaveValue(null);
    expect(screen.getByLabelText('Allocate to GCash')).toHaveValue(1200);
    expect(screen.getByLabelText('Allocate to Cash')).toHaveValue(1000);

    // Unchecking top-up switches to full target amounts (Bank 1800, GCash 1700, Cash 1500)
    fireEvent.click(topUpCheckbox);
    expect(screen.getByLabelText('Amount to allocate (₱)')).toHaveValue(5000);
    expect(screen.getByLabelText('Allocate to Bank')).toHaveValue(1800);
    expect(screen.getByLabelText('Allocate to GCash')).toHaveValue(1700);
    expect(screen.getByLabelText('Allocate to Cash')).toHaveValue(1500);

    // Re-check top-up and distribute -> brings GCash to exact 1700 and Cash to exact 1500
    fireEvent.click(topUpCheckbox);
    expect(screen.getByLabelText('Amount to allocate (₱)')).toHaveValue(2200);
    fireEvent.submit(screen.getByRole('form', { name: 'Distribute money' }));
    expect(current.wallets).toEqual({ main: 7800, cash: 1500, gcash: 1700 });
    expect(screen.getByText('Distribution recorded. Unassigned: ₱0.00.')).toBeVisible();
  });
});
