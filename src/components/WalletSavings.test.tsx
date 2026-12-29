import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WalletGrid } from './WalletGrid';
import { applyWalletSavings } from '../utils/walletSavings';
import type { UnifiedFinanceData } from '../types/finance';

const seed = (): UnifiedFinanceData => ({ wallets: { main: 1000 }, settings: { customWallets: [{ id: 'main', label: 'MariBank' }] }, library: { bills: [], receivables: [], shoots: [] }, logs: {} });

describe('wallet Savings controls', () => {
  it('keeps edits local until Save and supports set-all and release without changing balances', () => {
    let current = seed(); const commit = vi.fn(); const increment = vi.fn();
    const onSaveSavings = vi.fn((id, amount, expected) => { const result = applyWalletSavings(current, id, amount, expected); if (result.ok) current = result.data; return result; });
    const props = () => ({ enabledSavingsIds: ['main'], wallets: current.wallets, savings: current.settings?.walletSavings, customWallets: current.settings?.customWallets, onSaveSavings, onCommit: commit, onIncrement: increment });
    const view = render(<WalletGrid {...props()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Set savings for MariBank' }));
    expect(screen.getByRole('dialog', { name: 'Savings' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Set all aside' }));
    expect(screen.getByRole('spinbutton', { name: 'Savings amount' })).toHaveValue(1000);
    expect(onSaveSavings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close balance editor' }));
    expect(current.settings?.walletSavings).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Set savings for MariBank' }));
    fireEvent.click(screen.getByRole('button', { name: 'Set all aside' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Savings' }));
    expect(current.wallets.main).toBe(1000); expect(current.settings!.walletSavings!.main).toBe(1000);
    view.rerender(<WalletGrid {...props()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Set savings for MariBank' }));
    fireEvent.click(screen.getByRole('button', { name: 'Release savings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Savings' }));
    expect(current.settings!.walletSavings!.main).toBe(0);
    expect(commit).not.toHaveBeenCalled(); expect(increment).not.toHaveBeenCalled();
  });
  it('keeps the editor open on excessive savings or a concurrently changed wallet', () => {
    let current = seed();
    const onSaveSavings = (id: string, amount: number, expected: { balance: unknown; savings: unknown }) => applyWalletSavings(current, id, amount, expected);
    render(<WalletGrid enabledSavingsIds={['main']} wallets={current.wallets} customWallets={current.settings?.customWallets} onSaveSavings={onSaveSavings} onCommit={vi.fn()} onIncrement={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Set savings for MariBank' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Savings amount' }), { target: { value: '1001' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Savings' }));
    expect(screen.getByRole('alert')).toHaveTextContent('between zero');
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Savings amount' }), { target: { value: '500' } });
    current = { ...current, wallets: { main: 900 } };
    fireEvent.click(screen.getByRole('button', { name: 'Save Savings' }));
    expect(screen.getByRole('alert')).toHaveTextContent('changed');
    expect(screen.getByRole('dialog', { name: 'Savings' })).toBeVisible();
    expect(current.settings?.walletSavings).toBeUndefined();
  });

  it('supports custom Add Money with note in the wallet modal without mutating via commit', () => {
    const commit = vi.fn(() => ({ ok: true as const }));
    const increment = vi.fn(() => ({ ok: true as const }));
    render(<WalletGrid wallets={{ main: 1000 }} customWallets={[{ id: 'main', label: 'MariBank' }]} onCommit={commit} onIncrement={increment} />);
    fireEvent.click(screen.getByRole('button', { name: /^MariBank.*Total balance/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Add Money' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Amount to add' }), { target: { value: '750.5' } });
    fireEvent.change(screen.getByLabelText('Note / source (optional)'), { target: { value: 'Client bonus' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Money' }));
    expect(increment).toHaveBeenCalledWith('main', 750.5, { title: 'Client bonus' });
    expect(commit).not.toHaveBeenCalled();
  });

  it('previews balance difference, defaults adjustment logging ON for non-zero wallets, and respects unchecking', () => {
    const commit = vi.fn(() => ({ ok: true as const }));
    render(<WalletGrid wallets={{ main: 1000 }} customWallets={[{ id: 'main', label: 'MariBank' }]} onCommit={commit} onIncrement={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /^MariBank.*Total balance/ }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Balance' }), { target: { value: '650' } });

    expect(screen.getByText('-₱350.00')).toBeVisible();
    const toggle = screen.getByRole('checkbox', { name: /Log difference in Transaction History/i });
    expect(toggle).toBeChecked();

    fireEvent.change(screen.getByLabelText('Note (optional)'), { target: { value: 'Snacks' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Balance' }));
    expect(commit).toHaveBeenCalledWith('main', 650, {
      logAdjustment: true,
      expectedBalance: 1000,
      title: 'Snacks',
    });

    commit.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /^MariBank.*Total balance/ }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Balance' }), { target: { value: '800' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Log difference in Transaction History/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Balance' }));
    expect(commit).toHaveBeenCalledWith('main', 800);
  });

  it('defaults adjustment logging OFF when setting an initial balance from zero', () => {
    const commit = vi.fn(() => ({ ok: true as const }));
    render(<WalletGrid wallets={{ main: 0 }} customWallets={[{ id: 'main', label: 'MariBank' }]} onCommit={commit} onIncrement={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /^MariBank.*Total balance/ }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Balance' }), { target: { value: '5000' } });

    expect(screen.getByText('+₱5,000.00')).toBeVisible();
    const toggle = screen.getByRole('checkbox', { name: /Log difference in Transaction History/i });
    expect(toggle).not.toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Save Balance' }));
    expect(commit).toHaveBeenCalledWith('main', 5000);
  });

  it('opens wallet-filtered Transaction History from the Edit Balance modal', () => {
    const onViewWalletHistory = vi.fn();
    render(
      <WalletGrid
        wallets={{ main: 1000 }}
        customWallets={[{ id: 'main', label: 'MariBank' }]}
        onCommit={vi.fn()}
        onIncrement={vi.fn()}
        onViewWalletHistory={onViewWalletHistory}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /^MariBank.*Total balance/ }));
    fireEvent.click(screen.getByRole('button', { name: 'View MariBank history' }));
    expect(onViewWalletHistory).toHaveBeenCalledWith('main');
    expect(screen.queryByRole('heading', { name: 'Edit Balance' })).not.toBeInTheDocument();
  });

  it('lets users choose a spending category for balance decreases and hides it for increases', () => {
    const commit = vi.fn(() => ({ ok: true as const }));
    render(<WalletGrid wallets={{ main: 1000 }} customWallets={[{ id: 'main', label: 'MariBank' }]} onCommit={commit} onIncrement={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /^MariBank.*Total balance/ }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Balance' }), { target: { value: '1200' } });
    expect(screen.queryByLabelText('Adjustment category')).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('spinbutton', { name: 'Balance' }), { target: { value: '750' } });
    const categorySelect = screen.getByLabelText('Adjustment category');
    fireEvent.change(categorySelect, { target: { value: 'Food & Dining' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Balance' }));

    expect(commit).toHaveBeenCalledWith('main', 750, {
      logAdjustment: true,
      expectedBalance: 1000,
      category: 'Food & Dining',
    });
  });

  it('fills quick-reason chips and shows the itemize hint for spending adjustments', () => {
    const commit = vi.fn(() => ({ ok: true as const }));
    render(<WalletGrid wallets={{ main: 1000 }} customWallets={[{ id: 'main', label: 'MariBank' }]} onCommit={commit} onIncrement={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /^MariBank.*Total balance/ }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Balance' }), { target: { value: '820' } });

    expect(screen.getByText(/Already reflected in my balance/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Transpo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Balance' }));

    expect(commit).toHaveBeenCalledWith('main', 820, {
      logAdjustment: true,
      expectedBalance: 1000,
      category: 'Transport',
      title: 'Fare / Transpo',
    });
  });
});
