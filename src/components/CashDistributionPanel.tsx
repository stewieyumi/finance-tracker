import { getDefaultTransferWallets } from "../utils/financeHelpers";
import React, { useId, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { BillViewModel, FinanceTransitionCommitter, ReceivedIncomeDraft, UnifiedFinanceData } from '../types/finance';
import { applyBudgetDistribution } from '../utils/budgetDistribution';
import { budgetCash } from '../utils/budgeting';
import { buildDistributionPresets, type DistributionPresetId } from '../utils/distributionPresets';
import { expenseCents } from '../utils/expenseChanges';
import { formatMoney, getCurrencySymbol } from '../utils/currency';
import { generateId } from '../utils/idHelpers';
import { entryDialogStyles } from './ui/dialogStyles';

interface Props {
  data: UnifiedFinanceData;
  selectedMonth?: string;
  activeBills?: BillViewModel[];
  commitTransition?: FinanceTransitionCommitter;
  onSaved: (message: string) => void;
  initialReceipt?: ReceivedIncomeDraft;
  suggestedAllocations?: Record<string, number>;
}

const PRESET_OPTIONS: Array<{ id: DistributionPresetId; label: string }> = [
  { id: 'custom', label: 'Custom split' },
  { id: 'commitments', label: 'Commitments only' },
  { id: 'essentials', label: 'Budget / Essentials' },
  { id: 'all', label: 'All of the above' },
];

export function CashDistributionPanel({ data, selectedMonth, activeBills = [], commitTransition, onSaved, initialReceipt, suggestedAllocations }: Props) {
  const formId = useId();
  const cash = budgetCash(data);
  const defaults = getDefaultTransferWallets(data.settings);
  const [topUpFromBalances, setTopUpFromBalances] = useState(true);
  const presets = useMemo(
    () => buildDistributionPresets(data, selectedMonth, activeBills, { topUpFromBalances }),
    [data, selectedMonth, activeBills, topUpFromBalances],
  );
  const [preset, setPreset] = useState<DistributionPresetId>('custom');
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [receiptContext, setReceiptContext] = useState(initialReceipt);
  const [mode, setMode] = useState<'existing' | 'received'>('existing');
  const [source, setSource] = useState(initialReceipt?.wallet ?? (cash.wallets.some(wallet => wallet.id === defaults.wallet) ? defaults.wallet : cash.wallets[0]?.id ?? ''));
  const [amount, setAmount] = useState(initialReceipt ? String(initialReceipt.amount) : '');
  const [name, setName] = useState(initialReceipt?.name ?? '');
  const [allocations, setAllocations] = useState<Record<string, string>>({});
  const [destination, setDestination] = useState(cash.wallets.some(wallet => wallet.id === defaults.destinationWallet) ? defaults.destinationWallet : cash.wallets.find(wallet => wallet.id !== source)?.id ?? source);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const executionId = useRef(generateId('budget-distribution'));
  const busy = useRef(false);

  const walletLabel = (id: string) => cash.wallets.find(wallet => wallet.id === id)?.label ?? id;
  const activePresetPlan = preset === 'custom' ? null : presets[preset];

  const applyPresetPlan = (plan: ReturnType<typeof buildDistributionPresets>[Exclude<DistributionPresetId, 'custom'>]) => {
    if (plan.total <= 0) {
      setAllocations({});
      if (!receiptContext) setAmount('');
      return;
    }
    if (!receiptContext) {
      setAmount(String(plan.total));
    }
    setAllocations(
      Object.fromEntries(
        Object.entries(plan.allocations).map(([walletId, value]) => [walletId, String(value)]),
      ),
    );
  };

  const selectPreset = (nextPreset: DistributionPresetId) => {
    setPreset(nextPreset);
    setError('');
    if (nextPreset === 'custom') return;
    applyPresetPlan(presets[nextPreset]);
  };

  const handleToggleTopUp = (checked: boolean) => {
    setTopUpFromBalances(checked);
    setError('');
    if (preset !== 'custom') {
      const nextPresets = buildDistributionPresets(data, selectedMonth, activeBills, { topUpFromBalances: checked });
      applyPresetPlan(nextPresets[preset]);
    }
  };

  const amountCents = expenseCents(Number(amount));
  const parts = Object.values(allocations).map(value => value.trim() ? expenseCents(Number(value)) : 0);
  const validParts = parts.every(value => value !== null);
  const allocatedCents = validParts ? (parts as number[]).reduce((sum, value) => sum + value, 0) : NaN;
  const unassigned = amountCents === null || !Number.isSafeInteger(allocatedCents) ? NaN : (amountCents - allocatedCents) / 100;
  const sourceBalance = cash.wallets.find(wallet => wallet.id === source)?.balance ?? 0;
  const sourceShortfall = mode === 'existing' && amountCents !== null && amountCents > Math.round(sourceBalance * 100)
    ? (amountCents - Math.round(sourceBalance * 100)) / 100
    : 0;
  const sourceTargetGap = useMemo(() => {
    if (!topUpFromBalances || mode !== 'existing' || !activePresetPlan || !source || sourceShortfall > 0) return 0;
    const sourceGap = activePresetPlan.walletGaps.find(gap => gap.walletId === source);
    if (!sourceGap || sourceGap.target <= 0) return 0;
    const outgoingCents = Object.entries(allocations).reduce((sum, [walletId, raw]) => {
      if (walletId === source) return sum;
      const cents = raw.trim() ? expenseCents(Number(raw)) : 0;
      return cents !== null ? sum + cents : sum;
    }, 0);
    const remainingCents = Math.round(sourceGap.available * 100) - outgoingCents;
    const targetCents = Math.round(sourceGap.target * 100);
    return remainingCents < targetCents ? (targetCents - remainingCents) / 100 : 0;
  }, [topUpFromBalances, mode, activePresetPlan, source, sourceShortfall, allocations]);
  const inputClass = 'min-h-11 w-full min-w-0 rounded-xl border border-subtle bg-surface-input px-3 text-base text-primary sm:text-sm';
  const canDistribute = amountCents !== null && amountCents > 0 && unassigned === 0 && Boolean(source) && !done && Boolean(commitTransition);

  const execute = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy.current || done || !commitTransition) return;
    setError(''); busy.current = true;
    try {
      const outcome = commitTransition(prev => applyBudgetDistribution(prev, {
        id: executionId.current, mode, sourceWallet: source, amount: Number(amount), name,
        allocations: Object.fromEntries(Object.entries(allocations).map(([wallet, value]) => [wallet, value.trim() ? Number(value) : 0])),
        ...(receiptContext ? { receipt: receiptContext } : {}),
      }, data.wallets));
      if (!outcome.ok) { setError(outcome.error || 'Distribution failed.'); return; }
      setDone(true); onSaved(mode === 'received' ? `Income recorded and allocated. Unassigned: ${formatMoney(0)}.` : `Cash allocated. Unassigned: ${formatMoney(0)}.`);
    } finally { busy.current = false; }
  };

  return <form aria-label="Distribute money" onSubmit={execute} className="space-y-4">
    <p className="text-xs leading-relaxed text-muted">Allocate an actual amount. Every amount needs a destination, including money you keep in the source wallet.</p>
    {receiptContext && <p role="status" className="rounded-xl bg-fill p-3 text-xs text-primary">This receipt is already in your wallet. This step only moves existing cash.</p>}
    <fieldset disabled={done} className="min-w-0 space-y-3">
      <div className="space-y-2">
        <span className="block text-xs font-semibold text-primary">What do you want to allocate for?</span>
        <div role="group" aria-label="Allocation preset" className="grid grid-cols-2 gap-1.5">
          {PRESET_OPTIONS.map(option => {
            const plan = option.id === 'custom' ? null : presets[option.id];
            const active = preset === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => selectPreset(option.id)}
                className={`flex min-h-11 min-w-0 flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition ${
                  active
                    ? 'border-blue-500 bg-blue-600/15 text-strong shadow-sm'
                    : 'border-subtle bg-surface-input text-primary hover:bg-fill'
                }`}
              >
                <span className="w-full truncate text-xs font-semibold">{option.label}</span>
                {plan && (
                  <span className="privacy-blur w-full truncate font-mono text-[11px] text-muted">
                    {plan.fullyCovered
                      ? 'Covered ✓'
                      : plan.total > 0
                        ? topUpFromBalances && plan.alreadyCovered > 0
                          ? `+${formatMoney(plan.total)} needed`
                          : formatMoney(plan.total)
                        : 'None yet'}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-subtle bg-surface-sunken px-3 py-2 text-xs select-none">
          <input
            type="checkbox"
            checked={topUpFromBalances}
            onChange={event => handleToggleTopUp(event.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-strong accent-blue-500 cursor-pointer"
          />
          <span className="min-w-0">
            <span className="block font-semibold text-primary">Only top up what’s needed</span>
            <span className="block text-[11px] text-muted">
              Checks each wallet’s current available balance (excluding Savings reserves) and only adds the shortfall.
            </span>
          </span>
        </label>

        {activePresetPlan && (
          <div className="rounded-xl border border-subtle bg-surface-low p-3 text-xs space-y-1.5">
            {activePresetPlan.emptyReason ? (
              <p className="text-muted">{activePresetPlan.emptyReason}</p>
            ) : activePresetPlan.fullyCovered ? (
              <div className="space-y-1">
                <p className="font-semibold text-positive">
                  All wallets already have enough balance for this preset.
                </p>
                <p className="privacy-blur text-[11px] text-muted">
                  Target {formatMoney(activePresetPlan.fullTotal)} · Covered by current available balances. Uncheck “Only top up what’s needed” to allocate the full amount anyway.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-primary">
                    {activePresetPlan.id === 'commitments'
                      ? `${activePresetPlan.commitmentsCount} unpaid ${activePresetPlan.commitmentsCount === 1 ? 'commitment' : 'commitments'}`
                      : activePresetPlan.id === 'essentials'
                        ? 'Budget & essentials'
                        : 'Commitments + Budget'}
                  </span>
                  <span className="privacy-blur font-mono font-semibold text-strong">{formatMoney(activePresetPlan.total)}</span>
                </div>
                {topUpFromBalances && activePresetPlan.alreadyCovered > 0 && (
                  <p className="privacy-blur text-[11px] text-positive">
                    Target {formatMoney(activePresetPlan.fullTotal)} · Already in wallets {formatMoney(activePresetPlan.alreadyCovered)} · Adding {formatMoney(activePresetPlan.total)}
                  </p>
                )}
                {activePresetPlan.id === 'all' && (
                  <p className="privacy-blur text-[11px] text-muted">
                    Commitments {formatMoney(activePresetPlan.commitmentsTotal)} · Budget / Essentials {formatMoney(activePresetPlan.essentialsTotal)}
                  </p>
                )}
                {activePresetPlan.items.length > 0 && (
                  <details open className="ft-smooth-disclosure pt-1">
                    <summary
                      aria-expanded={showBreakdown}
                      onClick={e => {
                        e.preventDefault();
                        setShowBreakdown(prev => !prev);
                      }}
                      className="no-marker inline-flex cursor-pointer list-none items-center gap-1 text-[11px] font-medium text-muted hover:text-primary select-none"
                    >
                      <span>View breakdown ({activePresetPlan.items.length})</span>
                      <ChevronDown
                        size={12}
                        aria-hidden="true"
                        className={`shrink-0 transition-transform duration-200 ease-out motion-reduce:transition-none ${showBreakdown ? 'rotate-180' : ''}`}
                      />
                    </summary>
                    <div
                      inert={!showBreakdown}
                      className={`grid transition-[grid-template-rows,opacity,visibility] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                        showBreakdown
                          ? 'grid-rows-[1fr] opacity-100 visible'
                          : 'grid-rows-[0fr] opacity-0 invisible pointer-events-none'
                      }`}
                    >
                      <div className="min-h-0 overflow-hidden">
                        {topUpFromBalances && activePresetPlan.walletGaps.length > 0 && (
                          <ul className="mt-2 space-y-1 border-t border-subtle pt-2 text-[11px]">
                            {activePresetPlan.walletGaps.map(gap => (
                              <li key={gap.walletId} className="flex items-center justify-between gap-2">
                                <span className="min-w-0 truncate text-primary">
                                  {walletLabel(gap.walletId)}{' '}
                                  <span className="privacy-blur text-muted">
                                    (has {formatMoney(gap.available)} / needs {formatMoney(gap.target)})
                                  </span>
                                </span>
                                <span className={`privacy-blur shrink-0 font-mono font-semibold ${gap.needed > 0 ? 'text-strong' : 'text-positive'}`}>
                                  {gap.needed > 0 ? `+${formatMoney(gap.needed)}` : 'Covered ✓'}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                        <ul className="mt-2 space-y-1 border-t border-subtle pt-2 text-[11px]">
                          {activePresetPlan.items.map((item, idx) => (
                            <li key={`${item.group}-${item.label}-${idx}`} className="flex items-center justify-between gap-2">
                              <span className="min-w-0 truncate text-primary">{item.label} <span className="text-muted">→ {walletLabel(item.walletId)}</span></span>
                              <span className="privacy-blur shrink-0 font-mono text-strong">{formatMoney(item.amount)}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </details>
                )}
              </>
            )}
            {activePresetPlan.unroutableCount > 0 && (
              <p className="text-[11px] text-warning">
                {activePresetPlan.unroutableCount} {activePresetPlan.unroutableCount === 1 ? 'item uses' : 'items use'} an archived or invalid wallet and {activePresetPlan.unroutableCount === 1 ? 'was' : 'were'} skipped.
              </p>
            )}
          </div>
        )}
      </div>

      <div><label htmlFor={`${formId}-mode`} className="mb-1 block text-xs text-muted">Which money are you allocating?</label>
        <select id={`${formId}-mode`} disabled={Boolean(receiptContext)} className={inputClass} value={mode} onChange={event => { setMode(event.target.value as typeof mode); setError(''); }}>
          <option value="existing">Money already in a wallet</option><option value="received">New income received — not logged yet</option>
        </select>
      </div>
      {mode === 'received' && <div><label htmlFor={`${formId}-name`} className="mb-1 block text-xs text-muted">Where did the income come from?</label>
        <input id={`${formId}-name`} required value={name} onChange={event => setName(event.target.value)} className={inputClass} placeholder="Client payment, sale, or salary" />
        <p className="mt-1 text-[11px] text-muted">Records a received inflow today. Use existing money if you already logged it.</p>
      </div>}
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <div><label htmlFor={`${formId}-source`} className="mb-1 block text-xs text-muted">{mode === 'received' ? 'Receive into' : 'From wallet'}</label>
          <select id={`${formId}-source`} disabled={Boolean(receiptContext)} required className={inputClass} value={source} onChange={event => setSource(event.target.value)}>
            <option value="">Choose a wallet</option>{cash.wallets.map(wallet => <option key={wallet.id} value={wallet.id}>{wallet.label}</option>)}
          </select><p className="privacy-blur mt-1 break-words text-xs text-muted">Current balance: {formatMoney(sourceBalance)}</p>
        </div>
        <div><label htmlFor={`${formId}-amount`} className="mb-1 block text-xs text-muted">{mode === 'received' ? `Amount received (${getCurrencySymbol()})` : `Amount to allocate (${getCurrencySymbol()})`}</label>
          <input id={`${formId}-amount`} required type="number" min="0.01" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} className={inputClass} />
        </div>
      </div>
      {sourceShortfall > 0 && (
        <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-warning">
          Selected wallet is short by <span className="privacy-blur font-mono font-semibold">{formatMoney(sourceShortfall)}</span>. Choose another From wallet, switch to New income received, or adjust the amounts below.
        </p>
      )}
      {sourceTargetGap > 0 && (
        <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-warning">
          After these transfers, {walletLabel(source)} will be short of its own planned target by <span className="privacy-blur font-mono font-semibold">{formatMoney(sourceTargetGap)}</span>.
        </p>
      )}
      {mode === 'received' && (data.settings?.perPayoutSalary ?? 0) > 0 && <button type="button" onClick={() => {
        setPreset('custom');
        setAmount(String(data.settings!.perPayoutSalary)); setName('Salary');
        setAllocations(Object.fromEntries(Object.entries(suggestedAllocations ?? {}).map(([wallet, value]) => [wallet, String(value)])));
      }} className="min-h-11 rounded-lg bg-fill px-3 text-xs text-primary">Use regular pay settings</button>}
      <fieldset className="min-w-0 space-y-2"><legend className="mb-2 text-xs font-semibold text-primary">Where should it go?</legend>
        {!cash.wallets.length && <p className="text-xs text-warning">Add a wallet and set its current balance in Wallets first.</p>}
        {cash.wallets.map((wallet, index) => <div key={wallet.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-2">
          <label htmlFor={`${formId}-wallet-${index}`} className="min-w-0 break-words text-xs text-primary">{wallet.label}{wallet.id === source && <span className="block text-[11px] text-muted">Keep here</span>}</label>
          <input id={`${formId}-wallet-${index}`} aria-label={`Allocate to ${wallet.label}`} className={inputClass} type="number" min="0" step="0.01" value={allocations[wallet.id] ?? ''} onChange={event => setAllocations(current => ({ ...current, [wallet.id]: event.target.value }))} />
        </div>)}
      </fieldset>
      {Number.isFinite(unassigned) && unassigned > 0 && <div className="flex min-w-0 flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1"><label htmlFor={`${formId}-remainder`} className="mb-1 block text-xs text-muted">Put the remainder in</label>
          <select id={`${formId}-remainder`} className={inputClass} value={destination} onChange={event => setDestination(event.target.value)}>
            <option value="">Choose a wallet</option>{cash.wallets.map(wallet => <option key={wallet.id} value={wallet.id}>{wallet.label}</option>)}
          </select>
        </div>
        <button type="button" disabled={!destination} onClick={() => setAllocations(current => ({ ...current, [destination]: String((Math.round((Number(current[destination]) || 0) * 100) + Math.round(unassigned * 100)) / 100) }))}
          className="min-h-11 rounded-xl bg-fill px-3 text-xs font-semibold text-primary disabled:opacity-50">Assign remainder</button>
      </div>}
    </fieldset>
    <div role="status" aria-live="polite" className="rounded-xl border border-subtle bg-surface-low p-3 text-xs">
      <div className="flex flex-wrap justify-between gap-2"><span>Total allocated</span><span className="privacy-blur font-mono">{Number.isFinite(allocatedCents) ? formatMoney(allocatedCents / 100) : 'Review amounts'}</span></div>
      <div className={`mt-2 flex flex-wrap justify-between gap-2 font-semibold ${unassigned === 0 && amountCents ? 'text-positive' : 'text-warning'}`}><span>{unassigned < 0 ? 'Overallocated' : 'Unassigned'}</span><span className="privacy-blur font-mono">{Number.isFinite(unassigned) ? formatMoney(Math.abs(unassigned)) : 'Review amounts'}</span></div>
      {unassigned !== 0 && <p className="mt-2 text-muted">Assign the remainder or reduce allocations until Unassigned is {formatMoney(0)}.</p>}
    </div>
    {error && <p role="alert" className="text-xs text-negative">{error}</p>}
    {done ? <div className="space-y-2"><p role="status" className="text-sm font-semibold text-positive">Distribution recorded. Unassigned: {formatMoney(0)}.</p><button type="button" onClick={() => {
      executionId.current = generateId('budget-distribution'); setDone(false); setPreset('custom'); setShowBreakdown(false); setReceiptContext(undefined); setAmount(''); setAllocations({}); setName(''); setError('');
    }} className={entryDialogStyles.primary}>New allocation</button></div> : <button data-guide-target="payday-save" type="submit" disabled={!canDistribute} className={`${entryDialogStyles.primary} w-full`}>{mode === 'received' ? 'Record income & distribute' : 'Distribute existing cash'}</button>}
    <p className="text-[11px] leading-relaxed text-muted">Records tracking entries here; use your bank or wallet app for actual money transfers. Income is only added in the “New income received” flow.</p>
  </form>;
}
