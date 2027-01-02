import { GuideButton } from "./ContextGuideControls";
import { PH_WALLET_QUICK_PRESETS, WALLET_NAME_SUGGESTIONS } from "../constants/phPresets";
import { WalletNameInput } from "./WalletNameInput";
import React, { useState, useId, useEffect, useRef } from 'react';
import { Plus, Archive, Edit2, CreditCard, Info, ArrowRightLeft, PiggyBank, FileText, Share2, X } from 'lucide-react';
import { FinanceTransitionCommitter, UnifiedFinanceData, WalletMutationHandler, WalletMutationOutcome } from '../types/finance';
import { Modal } from './ui/Modal';
import { entryDialogStyles } from './ui/dialogStyles';
import { formatMoney, getCurrencySymbol } from '../utils/currency';
import { getWalletForBill, reconcileWalletBalances, getSafeWalletBalance, parseWalletBalance, validateActiveWalletAssignment } from '../utils/financeHelpers';
import { enabledSavingsWalletIds, readWalletSavings, walletSavingsTotals } from "../utils/walletSavings";
import { WalletGrid } from './WalletGrid';
import { CreditCardsSection } from './CreditCardsSection';

interface WalletsTabProps {
  globalData: UnifiedFinanceData;
  selectedMonth?: string;
  setGlobalData: React.Dispatch<React.SetStateAction<UnifiedFinanceData>>;
  commitTransition?: FinanceTransitionCommitter;
  showToast?: (msg: string) => void;
  onCommit: WalletMutationHandler;
  onIncrement: WalletMutationHandler;
  onSaveSavings?: (id: string, amount: number, expected: { balance: unknown; savings: unknown }) => WalletMutationOutcome | void;
  onOpenSettings?: () => void;
  onTransfer?: () => void;
  onNavigateToExpenses?: () => void;
  onViewWalletHistory?: (walletId: string) => void;
  onImportNotes?: () => void;
  onExportNotes?: () => void;
}

const COLORS = [
  "text-rose-400", "text-amber-400", "text-emerald-400", 
  "text-cyan-400", "text-indigo-400", "text-purple-400", 
  "text-pink-400", "text-secondary", "text-blue-400"
];

const COLOR_NAMES = ["Rose", "Amber", "Emerald", "Cyan", "Indigo", "Purple", "Pink", "Neutral", "Blue"];

export const WalletsTab: React.FC<WalletsTabProps> = ({ globalData, selectedMonth, setGlobalData, commitTransition, showToast, onCommit, onIncrement, onSaveSavings, onOpenSettings, onTransfer, onNavigateToExpenses, onViewWalletHistory, onImportNotes, onExportNotes }) => {
  const [showAdd, setShowAdd] = useState(false);
  const [openAddCardSignal, setOpenAddCardSignal] = useState(0);
  const formId = useId();
  const returnFocusId = useRef<string | null>(null);
  const firstBalanceButtonRef = useRef<HTMLButtonElement>(null);
  const addWalletButtonRef = useRef<HTMLButtonElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [nameError, setNameError] = useState('');
  useEffect(() => {
    if (!showAdd && returnFocusId.current) {
      document.getElementById(returnFocusId.current)?.focus();
      returnFocusId.current = null;
    }
  }, [showAdd]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [walletName, setWalletName] = useState("");
  const [walletColor, setWalletColor] = useState(COLORS[2]);
  const [walletUseForSavings, setWalletUseForSavings] = useState(false);
  const [archiveReassign, setArchiveReassign] = useState<{
    id: string;
    name: string;
    replacementId: string;
    settingsCount: number;
    billsCount: number;
    receivablesCount: number;
  } | null>(null);

  const editingReservedSavings = editingId ? (readWalletSavings(globalData, editingId).savings ?? 0) : 0;

  const handleAddOrEdit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = walletName.trim();
    if (!name) { setNameError('Enter a name for this wallet, such as Cash or GCash.'); nameInputRef.current?.focus(); return; }

    setGlobalData(prev => {
      let updatedWallets = [...(prev.settings?.customWallets || [])];
      const nextWallets = { ...prev.wallets };
      let targetWalletId = editingId;

      if (editingId) {
        updatedWallets = updatedWallets.map(w => w.id === editingId ? { ...w, label: name, color: walletColor } : w);
      } else {
        let newId = "cw_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7);
        while (
          updatedWallets.some(w => w.id === newId) ||
          prev.settings?.archivedWallets?.some(w => w.id === newId) ||
          Object.prototype.hasOwnProperty.call(nextWallets, newId)
        ) {
          newId = "cw_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7);
        }
        updatedWallets.push({ id: newId, label: name, color: walletColor });
        nextWallets[newId] = 0;
        targetWalletId = newId;
      }

      const prevEnabled = enabledSavingsWalletIds(prev.settings);
      const reservedIds = Object.entries(prev.settings?.walletSavings ?? {})
        .filter(([, amount]) => typeof amount === "number" && amount > 0)
        .map(([id]) => id);
      let nextSavingsWalletIds = prev.settings?.savingsWalletIds;
      if (targetWalletId) {
        const hasReserved = reservedIds.includes(targetWalletId);
        if (walletUseForSavings || hasReserved) {
          nextSavingsWalletIds = [...new Set([...prevEnabled, targetWalletId, ...reservedIds])];
        } else if (prev.settings?.savingsWalletIds !== undefined || prevEnabled.includes(targetWalletId)) {
          nextSavingsWalletIds = [...new Set([...prevEnabled.filter(id => id !== targetWalletId), ...reservedIds])];
        }
      }

      return {
        ...prev,
        settings: {
          ...prev.settings,
          customWallets: updatedWallets,
          ...(nextSavingsWalletIds !== undefined ? { savingsWalletIds: nextSavingsWalletIds } : {}),
        },
        wallets: nextWallets,
        updatedAt: Date.now(),
      } as any;
    });
    setWalletName(""); setEditingId(null); setWalletUseForSavings(false); setShowAdd(false);
  };

  const openEdit = (id: string, currentLabel: string, currentColor: string) => {
    returnFocusId.current = `${formId}-edit-${id}`; setNameError('');
    setEditingId(id);
    setWalletName(currentLabel);
    setWalletColor(currentColor || COLORS[2]);
    setWalletUseForSavings(enabledSavingsWalletIds(globalData.settings).includes(id));
    setShowAdd(true);
  };

  const balanceArchiveBlock = (data: UnifiedFinanceData, id: string) => {
    const rawBalance = data.wallets[id];
    const parsed = parseWalletBalance(rawBalance);
    if (!parsed.isValid) {
      return "Cannot archive wallet with an invalid or corrupted balance. Repair the balance first.";
    }
    if (readWalletSavings(data, id).savings === null) return "Review this wallet’s savings before archiving it.";
    if ((readWalletSavings(data, id).savings ?? 0) !== 0) return "Release this wallet’s savings before archiving it.";
    if (parsed.balance !== 0) {
      return "Bring this wallet to zero before archiving it.";
    }
    return undefined;
  };

  const inspectArchiveUsage = (data: UnifiedFinanceData, id: string) => {
    const settings = data.settings;
    const directRoutes = [
      settings?.milestoneWallet,
      settings?.livingWallet,
      settings?.savingsWallet,
      settings?.transitWallet,
      settings?.defaultWallet,
      settings?.transferFromWallet,
      settings?.transferToWallet,
      ...Object.values(settings?.expenseWallets ?? {}),
    ];
    const settingsCount = directRoutes.filter(route => route === id).length;
    const billsCount = data.library.bills.filter(
      bill => (bill.wallet || getWalletForBill(bill.name)) === id
    ).length;
    const receivablesCount = data.library.receivables.filter(
      receivable => receivable.wallet === id
    ).length;
    const inUse = settingsCount > 0 || billsCount > 0 || receivablesCount > 0 || id === "main";
    return { settingsCount, billsCount, receivablesCount, inUse };
  };

  const handleArchive = (id: string, name: string) => {
    const balanceBlocked = balanceArchiveBlock(globalData, id);
    if (balanceBlocked) {
      alert(balanceBlocked);
      return;
    }

    const usage = inspectArchiveUsage(globalData, id);
    if (usage.inUse) {
      const alternatives = (globalData.settings?.customWallets ?? []).filter(w => w.id !== id);
      if (alternatives.length === 0) {
        alert("Add another active wallet before archiving this wallet.");
        return;
      }
      setArchiveReassign({
        id,
        name,
        replacementId: alternatives[0].id,
        settingsCount: usage.settingsCount,
        billsCount: usage.billsCount,
        receivablesCount: usage.receivablesCount,
      });
      return;
    }

    if (!confirm(`Archive "${name}"? Its history will be kept and you can restore it anytime.`)) return;

    let reason: string | undefined;
    setGlobalData(prev => {
      const settings = prev.settings;
      const wallet = settings?.customWallets?.find(entry => entry.id === id);
      if (!wallet) return prev;
      reason = balanceArchiveBlock(prev, id);
      if (reason) return prev;
      if (inspectArchiveUsage(prev, id).inUse) {
        reason = "This wallet is now used by settings, commitments, or inflows. Try archiving again to reassign its routes.";
        return prev;
      }
      const wallets = { ...prev.wallets };
      return {
        ...prev,
        wallets,
        settings: {
          ...settings,
          customWallets: settings?.customWallets?.filter(entry => entry.id !== id),
          archivedWallets: [...(settings?.archivedWallets ?? []), wallet],
        },
        updatedAt: Date.now(),
      };
    });
    if (reason) alert(reason);
  };

  const confirmReassignAndArchive = (e: React.FormEvent) => {
    e.preventDefault();
    if (!archiveReassign) return;
    const { id, replacementId } = archiveReassign;
    let reason: string | undefined;
    setGlobalData(prev => {
      const settings = prev.settings;
      const wallet = settings?.customWallets?.find(entry => entry.id === id);
      const replacement = settings?.customWallets?.find(entry => entry.id === replacementId && entry.id !== id);
      if (!wallet || !replacement) {
        reason = "Choose an active replacement wallet before archiving.";
        return prev;
      }
      reason = balanceArchiveBlock(prev, id);
      if (reason) return prev;

      const remap = (value?: string) => (value === id ? replacementId : value);
      const nextTransferFrom = remap(settings?.transferFromWallet);
      let nextTransferTo = remap(settings?.transferToWallet);
      if (nextTransferTo && nextTransferTo === nextTransferFrom) {
        nextTransferTo = "";
      }

      const nextExpenseWallets = settings?.expenseWallets
        ? Object.fromEntries(
            Object.entries(settings.expenseWallets).map(([cat, wId]) => [
              cat,
              wId === id ? replacementId : wId,
            ])
          )
        : undefined;

      const nextBills = prev.library.bills.map(bill =>
        (bill.wallet || getWalletForBill(bill.name)) === id
          ? { ...bill, wallet: replacementId }
          : bill
      );
      const nextReceivables = prev.library.receivables.map(rec =>
        rec.wallet === id ? { ...rec, wallet: replacementId } : rec
      );

      return {
        ...prev,
        library: {
          ...prev.library,
          bills: nextBills,
          receivables: nextReceivables,
        },
        settings: {
          ...settings,
          milestoneWallet: remap(settings?.milestoneWallet),
          livingWallet: remap(settings?.livingWallet),
          savingsWallet: remap(settings?.savingsWallet),
          transitWallet: remap(settings?.transitWallet),
          defaultWallet: settings?.defaultWallet === id || (id === "main" && !settings?.defaultWallet)
            ? replacementId
            : settings?.defaultWallet,
          ...(settings?.transferFromWallet !== undefined ? { transferFromWallet: nextTransferFrom } : {}),
          ...(settings?.transferToWallet !== undefined ? { transferToWallet: nextTransferTo } : {}),
          ...(nextExpenseWallets ? { expenseWallets: nextExpenseWallets } : {}),
          customWallets: settings?.customWallets?.filter(entry => entry.id !== id),
          archivedWallets: [...(settings?.archivedWallets ?? []), wallet],
        },
        updatedAt: Math.max(Date.now(), (Number.isFinite(prev.updatedAt) ? prev.updatedAt! : 0) + 1),
      };
    });
    if (reason) {
      alert(reason);
      return;
    }
    setArchiveReassign(null);
  };

  const handleRestore = (id: string) => {
    setGlobalData(prev => {
      const settings = prev.settings;
      const wallet = settings?.archivedWallets?.find(entry => entry.id === id);
      if (!wallet || settings?.customWallets?.some(entry => entry.id === id)) return prev;
      return {
        ...prev,
        wallets: { ...prev.wallets, [id]: Object.prototype.hasOwnProperty.call(prev.wallets, id) ? prev.wallets[id] : 0 },
        settings: {
          ...settings,
          customWallets: [...(settings?.customWallets ?? []), wallet],
          archivedWallets: settings?.archivedWallets?.filter(entry => entry.id !== id),
        },
        updatedAt: Date.now(),
      };
    });
  };

  const reconciled = reconcileWalletBalances(globalData);
  const customWallets = globalData.settings?.customWallets || [];
  const savingsEnabledIds = enabledSavingsWalletIds(globalData.settings);
  const totalWalletBalance = reconciled.totalLiquid;
  const savingsTotals = walletSavingsTotals(globalData);
  const hasFundedWallet = reconciled.activeWallets.some(wallet => wallet.balance > 0 &&
    validateActiveWalletAssignment(wallet.id, globalData.settings, globalData.wallets).ok);

  const closeAddModal = () => {
    setShowAdd(false);
    setEditingId(null);
    setWalletName("");
    setWalletUseForSavings(false);
    setNameError("");
  };

  return (
    <div data-guide-screen="wallets" className="space-y-5 sm:space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]">
      <GuideButton screen="wallets" name="Wallets" inPageHeader />
      <section aria-labelledby="wallets-total" className="rounded-2xl border border-subtle bg-surface-elevated p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="wallets-total" className="text-sm font-semibold text-muted">Total Wallet Balance</h2>
          {onTransfer && <button data-guide-interactive="open" data-guide-target="transfer" type="button" onClick={onTransfer} disabled={customWallets.length < 2}
            className="flex min-h-11 items-center gap-2 rounded-xl bg-fill px-3 text-sm font-medium text-primary transition hover:bg-fill-strong disabled:cursor-not-allowed disabled:opacity-50">
            <ArrowRightLeft size={16} aria-hidden="true" /> Transfer
          </button>}
        </div>
        <p className="privacy-blur mt-1 break-words font-mono text-2xl font-bold text-strong">{formatMoney(totalWalletBalance)}</p>
        <dl className="mt-3 grid min-w-0 grid-cols-2 gap-3 text-xs"><div><dt className="text-muted">Savings</dt><dd className="privacy-blur mt-1 break-all font-mono font-semibold text-primary">{formatMoney(savingsTotals.savings)}</dd></div><div><dt className="text-muted">Available to spend</dt><dd className="privacy-blur mt-1 break-all font-mono font-semibold text-primary">{formatMoney(savingsTotals.available)}</dd></div></dl>
        {savingsTotals.needsReview && <p role="status" className="mt-2 text-xs text-warning">Review wallet savings and balances.</p>}
        {onTransfer && customWallets.length < 2 && <p className="mt-2 text-xs text-muted">Add another wallet to enable transfers.</p>}
      </section>
      {onNavigateToExpenses && (globalData.library.expenses?.length ?? 0) === 0 && <section aria-label="Your first steps" className="rounded-2xl border border-blue-500/30 bg-blue-500/10 p-4">
        <h2 className="text-sm font-semibold text-primary">One wallet, then one expense</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">Tap a wallet balance to set what you have, then log your first expense.</p>
        <button type="button" onClick={() => {
          if (hasFundedWallet) onNavigateToExpenses();
          else if (customWallets.length) firstBalanceButtonRef.current?.click();
          else addWalletButtonRef.current?.click();
        }} className="mt-3 min-h-11 rounded-xl bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-500">{hasFundedWallet ? "Record your first expense" : customWallets.length ? "Set starting balance" : "Add your first wallet"}</button>
      </section>}

      {!reconciled.isComplete && (
        <div role="alert" className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-negative">
          <div className="flex items-center gap-2 font-semibold">
            <Info size={14} /> Corrupted balance detected in account(s): {reconciled.invalidWalletIds.join(", ")}
          </div>
          <p className="mt-1 text-muted">Balances must be valid numbers to ensure financial accuracy.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {reconciled.invalidWalletIds.map(id => (
              <button
                key={id}
                type="button"
                onClick={() => onCommit(id, 0)}
                className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
              >
                Repair {id} to {getCurrencySymbol()}0
              </button>
            ))}
          </div>
        </div>
      )}
      {reconciled.unlistedWallets.some(w => w.balance !== 0) && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-warning">
          <div className="flex items-center gap-2 font-semibold">
            <Info size={14} /> Unlisted Accounts with Balances ({formatMoney(reconciled.unlistedTotal)})
          </div>
          <p className="mt-1 text-muted">The following accounts hold funds but are not in your active account list:</p>
          <div className="mt-2 divide-y divide-subtle">
            {reconciled.unlistedWallets.filter(w => w.balance !== 0).map(w => (
              <div key={w.id} className="flex items-center justify-between py-1.5 text-xs">
                <span>{w.label}</span>
                <span className="font-mono font-medium">{formatMoney(w.balance)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {reconciled.archivedWallets.some(w => w.balance !== 0) && (
        <div className="rounded-2xl border border-blue-500/30 bg-blue-500/10 p-4 text-xs text-info">
          <div className="flex items-center gap-2 font-semibold">
            <Info size={14} /> Archived Accounts with Balances ({formatMoney(reconciled.archivedTotal)})
          </div>
          <div className="mt-2 divide-y divide-subtle">
            {reconciled.archivedWallets.filter(w => w.balance !== 0).map(w => (
              <div key={w.id} className="flex items-center justify-between py-1.5 text-xs">
                <span>{w.label}</span>
                <span className="font-mono font-medium">{formatMoney(w.balance)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {reconciled.anomalies.hasMetadataAnomalies && (
        <details className="rounded-2xl border border-subtle bg-surface p-4 text-xs">
          <summary className="cursor-pointer font-semibold text-muted hover:text-primary">
            Account Metadata Diagnostics ({reconciled.anomalies.duplicateActiveWallets.length + reconciled.anomalies.conflictingActiveAndArchived.length} issues)
          </summary>
          <div className="mt-2 space-y-2 text-muted">
            {reconciled.anomalies.duplicateActiveWallets.map(dup => (
              <p key={dup.id}>Duplicate active account ID "{dup.id}" found across labels: {dup.labels.join(", ")}.</p>
            ))}
            {reconciled.anomalies.conflictingActiveAndArchived.map(conf => (
              <p key={conf.id}>Account ID "{conf.id}" is listed as both active ("{conf.activeLabel}") and archived ("{conf.archivedLabel}"). Active status takes precedence.</p>
            ))}
          </div>
        </details>
      )}
      <WalletGrid enabledSavingsIds={savingsEnabledIds} savings={globalData.settings?.walletSavings} onSaveSavings={onSaveSavings} firstBalanceButtonRef={firstBalanceButtonRef} wallets={globalData.wallets} milestoneWallet={globalData.settings?.milestoneWallet} savingsWallet={globalData.settings?.savingsWallet} customWallets={customWallets} onCommit={onCommit} onIncrement={onIncrement} onViewWalletHistory={onViewWalletHistory} />
      <CreditCardsSection
        globalData={globalData}
        selectedMonth={selectedMonth}
        setGlobalData={setGlobalData}
        commitTransition={commitTransition}
        showToast={showToast}
        onViewHistory={onViewWalletHistory}
        openAddSignal={openAddCardSignal}
      />
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-subtle bg-surface-elevated px-4 py-2.5 shadow-sm"><p className="min-w-0 flex-1 text-xs leading-snug text-muted">Manage savings wallets</p>{onOpenSettings && <button type="button" onClick={onOpenSettings} className="min-h-11 shrink-0 rounded-xl bg-fill px-3 text-xs font-semibold text-primary transition hover:bg-fill-strong">Savings settings</button>}</div>
      <div className="rounded-2xl bg-surface p-3 sm:p-4">
        <div className="flex items-center justify-between mb-3"><h2 data-guide-target="accounts" className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-2"><CreditCard size={14} className="text-emerald-400" /> Account Management</h2></div>
        <p id={`${formId}-help`} className="mb-3 text-xs text-muted">Add cash, bank, or e-wallet accounts.</p>
        {customWallets.length > 0 && (
          <div className="mb-4 overflow-hidden rounded-xl bg-surface-low divide-y divide-subtle">
            {customWallets.map(w => (
              <div key={w.id} className="flex min-h-12 items-center justify-between px-3 py-2">
                <div className="flex min-w-0 flex-1 items-center gap-2.5"><div className={`h-2.5 w-2.5 shrink-0 rounded-full bg-current ${w.color || 'text-emerald-400'} shadow-[0_0_8px_currentColor]`} /><div className="min-w-0"><div className="flex flex-wrap items-center gap-1.5"><span className="privacy-blur block break-words text-xs font-semibold text-primary">{w.label}</span>{savingsEnabledIds.includes(w.id) && <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-500"><PiggyBank size={10} aria-hidden="true" /> Savings</span>}</div><span className="privacy-blur mt-1 block break-all font-mono text-xs text-muted">{parseWalletBalance(globalData.wallets[w.id]).isValid ? formatMoney(getSafeWalletBalance(globalData.wallets[w.id])) : "Balance needs review"}</span></div></div>
                <div className="flex items-center gap-1">
                  <button id={`${formId}-edit-${w.id}`} type="button" onClick={() => openEdit(w.id, w.label, w.color || COLORS[2])} aria-label={`Edit ${w.label} account`} className="grid min-h-11 min-w-11 place-items-center text-faint hover:text-amber-400 p-1.5 transition rounded-lg hover:bg-amber-500/10"><Edit2 size={14} /></button>
                  <button onClick={() => handleArchive(w.id, w.label)} aria-label={`Archive ${w.label} account`} className="grid min-h-11 min-w-11 place-items-center text-faint hover:text-rose-400 p-1.5 transition rounded-lg hover:bg-rose-500/10"><Archive size={14} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
        {!!globalData.settings?.archivedWallets?.length && (
          <details className="mb-4 rounded-xl border border-subtle p-3">
            <summary className="cursor-pointer text-xs font-semibold">Archived wallets</summary>
            {globalData.settings.archivedWallets.map(wallet => (
              <div key={wallet.id} className="mt-3 flex items-center justify-between text-xs">
                <span className="privacy-blur">{wallet.label}</span>
                <button type="button" onClick={() => handleRestore(wallet.id)} aria-label={`Restore ${wallet.label}`} className="min-h-11 rounded-lg px-3 py-2 text-emerald-400">Restore</button>
              </div>
            ))}
          </details>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button ref={addWalletButtonRef} data-guide-interactive="open" data-guide-target="add-wallet" id={`${formId}-add`} type="button" onClick={() => { returnFocusId.current = `${formId}-add`; setNameError(''); setShowAdd(true); setEditingId(null); setWalletName(""); setWalletColor(COLORS[2]); setWalletUseForSavings(false); }} className="flex-1 py-3.5 border border-dashed border-inverse/[0.15] hover:border-emerald-500/50 hover:bg-emerald-500/10 text-muted hover:text-emerald-400 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-2"><Plus size={15} /> Add New Account</button>
          <button type="button" onClick={() => setOpenAddCardSignal(n => n + 1)} className="min-h-11 px-3.5 py-2.5 border border-dashed border-inverse/[0.15] hover:border-blue-500/50 hover:bg-blue-500/10 text-muted hover:text-blue-400 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5 sm:shrink-0">
            <CreditCard size={14} aria-hidden="true" /> + Card / Pay-Later
          </button>
          {(onImportNotes || onExportNotes) && (
            <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
              {onImportNotes && (
                <button type="button" onClick={onImportNotes} aria-label="Import wallets from Notes" className="min-h-11 px-3 py-2.5 border border-subtle bg-fill hover:bg-fill-strong text-primary text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5">
                  <FileText size={13} aria-hidden="true" /> Import Notes
                </button>
              )}
              {onExportNotes && (
                <button type="button" onClick={onExportNotes} aria-label="Export wallets to Notes" className="min-h-11 px-3 py-2.5 border border-subtle bg-fill hover:bg-fill-strong text-primary text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5">
                  <Share2 size={13} aria-hidden="true" /> Export Notes
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {showAdd && (
        <Modal
          isOpen
          onClose={closeAddModal}
          variant="floating"
          ariaLabel={editingId ? "Edit Account" : "Add New Account"}
          manageFocus
          initialFocusRef={nameInputRef}
        >
          <div className={`${entryDialogStyles.card} max-w-md mx-auto`}>
            <div className={entryDialogStyles.header}>
              <div className="flex items-center gap-3">
                <div className={entryDialogStyles.icon}>
                  <Plus size={18} aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-strong leading-tight">
                    {editingId ? "Edit Account" : "Add New Account"}
                  </h3>
                  <p className="text-[11px] text-muted">
                    Cash, bank, or e-wallet account
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close account form"
                onClick={closeAddModal}
                className={entryDialogStyles.close}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <form aria-label={editingId ? "Edit wallet" : "Add wallet"} aria-describedby={`${formId}-help`} onSubmit={handleAddOrEdit} className="space-y-4">
              <div>
                <label htmlFor={`${formId}-name`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">Account Name</label>
                <WalletNameInput id={`${formId}-name`} ref={nameInputRef} aria-invalid={Boolean(nameError)} aria-describedby={nameError ? `${formId}-name-error` : `${formId}-balance-help`} type="text" suggestions={WALLET_NAME_SUGGESTIONS} placeholder="e.g., BPI, GCash, Vault..." value={walletName} onValueChange={value => { setWalletName(value); setNameError(''); }} autoFocus className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-base text-strong outline-none focus:border-emerald-500 sm:text-xs" required />
                {!editingId && (() => {
                  const existingLower = new Set((globalData.settings?.customWallets || []).map(w => w.label.trim().toLowerCase()));
                  const available = PH_WALLET_QUICK_PRESETS.filter(p => !existingLower.has(p.label.toLowerCase()));
                  if (available.length === 0) return null;
                  return (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5" aria-label="Quick PH wallet presets">
                      <span className="text-[10px] font-medium text-faint mr-0.5">Quick pick:</span>
                      {available.map(preset => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setWalletName(preset.label);
                            setWalletColor(preset.color);
                            setNameError('');
                          }}
                          className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition ${
                            walletName.trim().toLowerCase() === preset.label.toLowerCase()
                              ? "border-emerald-500/50 bg-emerald-500/10 text-strong"
                              : "border-subtle bg-surface-sunken text-muted hover:border-default hover:text-primary"
                          }`}
                        >
                          <span aria-hidden="true" className={`size-2 rounded-full bg-current ${preset.color}`} />
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  );
                })()}
                <p id={`${formId}-balance-help`} className="mt-1 text-xs text-muted">{editingId ? 'Updating the name or color keeps the current balance.' : `New wallets start at ${getCurrencySymbol()}0. Set the current balance from the wallet list after saving.`}</p>
                {nameError && <p id={`${formId}-name-error`} role="alert" className="mt-1 text-xs text-negative">{nameError}</p>}
              </div>
              <div><p id={`${formId}-colors`} className="text-[10px] text-faint uppercase font-semibold mb-2 block">Accent Color</p>
                <div role="group" aria-labelledby={`${formId}-colors`} className="flex items-center flex-wrap gap-1">{COLORS.map((c, index) => <button type="button" key={c} aria-label={`${COLOR_NAMES[index]} accent`} aria-pressed={walletColor === c} onClick={() => setWalletColor(c)} className="grid size-11 place-items-center rounded-xl hover:bg-fill"><span aria-hidden="true" className={`size-6 rounded-full bg-current ${c} border-2 transition-all duration-300 ${walletColor === c ? 'border-strong scale-110 shadow-[0_0_12px_currentColor]' : 'border-transparent opacity-40'}`} /></button>)}</div>
              </div>
              <label className={`flex items-start gap-3 rounded-xl border border-subtle bg-surface-sunken p-3 ${editingReservedSavings > 0 ? "opacity-80 cursor-not-allowed" : "cursor-pointer"}`}>
                <input
                  type="checkbox"
                  checked={walletUseForSavings || editingReservedSavings > 0}
                  disabled={editingReservedSavings > 0}
                  onChange={event => setWalletUseForSavings(event.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-500"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <PiggyBank size={13} className="text-emerald-400 shrink-0" aria-hidden="true" />
                    Use this wallet for Savings
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">
                    {editingReservedSavings > 0
                      ? "Release this wallet’s Savings in Wallets before turning this off."
                      : "Lets you set aside a Savings reserve inside this wallet without moving money."}
                  </span>
                </span>
              </label>
              <div className="flex items-center gap-2 pt-2 border-t border-inverse/[0.04]">
                <button type="button" onClick={closeAddModal} className="min-h-11 flex-1 py-2.5 bg-inverse/[0.05] hover:bg-inverse/[0.1] text-xs font-semibold rounded-xl transition">Cancel</button>
                <button type="submit" className="min-h-11 flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl shadow-lg shadow-emerald-900/20 transition">{editingId ? "Update" : "Save"} Account</button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {archiveReassign && (
        <Modal
          isOpen
          onClose={() => setArchiveReassign(null)}
          ariaLabel="Reassign and archive wallet"
          manageFocus
          className="z-[200]"
        >
          <div className={`${entryDialogStyles.card} max-w-sm`}>
            <div className={entryDialogStyles.header}>
              <div className="flex items-center gap-3">
                <div className={entryDialogStyles.icon}>
                  <Archive size={18} aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-strong leading-tight">Reassign &amp; Archive</h3>
                  <p className="text-[11px] font-medium text-muted">{archiveReassign.name}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Cancel archive"
                onClick={() => setArchiveReassign(null)}
                className={entryDialogStyles.close}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={confirmReassignAndArchive} className="space-y-4">
              <p className="text-xs leading-relaxed text-muted">
                <strong className="text-primary">{archiveReassign.name}</strong> is still assigned to{" "}
                {[
                  archiveReassign.settingsCount > 0
                    ? `${archiveReassign.settingsCount} setting${archiveReassign.settingsCount === 1 ? "" : "s"}`
                    : null,
                  archiveReassign.billsCount > 0
                    ? `${archiveReassign.billsCount} commitment${archiveReassign.billsCount === 1 ? "" : "s"}`
                    : null,
                  archiveReassign.receivablesCount > 0
                    ? `${archiveReassign.receivablesCount} inflow${archiveReassign.receivablesCount === 1 ? "" : "s"}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(", ") || "your default route"}
                . Choose another active wallet to take over these routes before archiving.
              </p>
              <label className="block space-y-1.5">
                <span className="text-[11px] font-semibold text-muted">Move routes to</span>
                <select
                  aria-label="Replacement wallet"
                  value={archiveReassign.replacementId}
                  onChange={e =>
                    setArchiveReassign(prev =>
                      prev ? { ...prev, replacementId: e.target.value } : null
                    )
                  }
                  className="min-h-11 w-full rounded-xl border border-strong bg-surface-input px-3 py-2 text-xs font-semibold text-primary outline-none focus:border-blue-500"
                >
                  {customWallets
                    .filter(w => w.id !== archiveReassign.id)
                    .map(w => (
                      <option key={w.id} value={w.id}>
                        {w.label}
                      </option>
                    ))}
                </select>
              </label>
              <p className="text-[11px] leading-snug text-faint">
                Past transactions and history stay linked to {archiveReassign.name}. You can restore it anytime from Archived wallets.
              </p>
              <div className="flex items-center gap-2 pt-2 border-t border-inverse/[0.04]">
                <button
                  type="button"
                  onClick={() => setArchiveReassign(null)}
                  className="min-h-11 flex-1 rounded-xl bg-inverse/[0.05] hover:bg-inverse/[0.1] text-xs font-semibold text-secondary transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-11 flex-1 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition"
                >
                  Move &amp; Archive
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
};
