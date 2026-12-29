import React, { useState, useId, useRef, useEffect } from 'react';
import { Modal } from './ui/Modal';
import { Plus, X, CreditCard, CheckCircle2, PiggyBank, Pencil, ChevronLeft, ChevronRight, History } from 'lucide-react';
import { entryDialogStyles } from './ui/dialogStyles';
import { WalletState, CustomWallet, WalletMutationHandler, WalletMutationOutcome, AppSettings, ExpenseCategory } from '../types/finance';
import { readWalletSavings } from "../utils/walletSavings";
import { formatMoney, getCurrencySymbol } from "../utils/currency";
import { parseWalletBalance } from '../utils/financeHelpers';

interface WalletGridProps { enabledSavingsIds?: string[]; savings?: AppSettings["walletSavings"]; onSaveSavings?: (id: string, amount: number, expected: { balance: unknown; savings: unknown }) => WalletMutationOutcome | void; firstBalanceButtonRef?: React.Ref<HTMLButtonElement>; wallets: WalletState; customWallets?: CustomWallet[]; milestoneWallet?: string; savingsWallet?: string; onCommit: WalletMutationHandler; onIncrement: WalletMutationHandler; onViewWalletHistory?: (walletId: string) => void; }

const WALLET_CARD_INSET = 28;
const WALLET_CARD_GAP = 0;
const WALLET_BACK_SCALE = 0.89;
const WALLET_OVERLAP_PX = 40;
const ADJUSTMENT_EXPENSE_CATEGORIES: ExpenseCategory[] = [
  "Food & Dining",
  "Transport",
  "Utilities",
  "Laundry & Home",
  "Shopping",
  "Other",
];

const SPENDING_ADJUSTMENT_CHIPS: { label: string; note: string; category: ExpenseCategory }[] = [
  { label: "Snacks / Food", note: "Snacks / Food", category: "Food & Dining" },
  { label: "Transpo", note: "Fare / Transpo", category: "Transport" },
  { label: "Small cash", note: "Small cash spend", category: "Other" },
];

const ADDED_ADJUSTMENT_CHIPS: string[] = ["Cash found", "Interest", "Refund"];

export const WalletGrid: React.FC<WalletGridProps> = React.memo(({ enabledSavingsIds = [], savings, onSaveSavings, firstBalanceButtonRef, wallets, milestoneWallet, savingsWallet, customWallets, onCommit, onIncrement, onViewWalletHistory }) => {
  const [editingWallet, setEditingWallet] = useState<(CustomWallet & { balance: number | null }) | null>(null);
  const [editMode, setEditMode] = useState<"balance" | "add" | "savings">("balance");
  const savingsSnapshot = useRef<{ balance: unknown; savings: unknown }>({ balance: undefined, savings: undefined });
  const [editValue, setEditValue] = useState("");
  const [addNote, setAddNote] = useState("");
  const [logAdjustment, setLogAdjustment] = useState(false);
  const [adjustmentNote, setAdjustmentNote] = useState("");
  const [adjustmentCategory, setAdjustmentCategory] = useState<ExpenseCategory>("Other");
  const [error, setError] = useState("");

  const cardStackRef = useRef<HTMLDivElement>(null);
  const cardStepRef = useRef(0);
  const activeIndexRef = useRef(0);
  const [stackIndex, setStackIndex] = useState(0);
  const [stackReady, setStackReady] = useState(false);
  const browseWallet = (index: number) => {
    const stack = cardStackRef.current;
    const step = cardStepRef.current;
    if (!stack || !step) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    stack.scrollTo({ left: index * step, behavior: reduced ? "instant" : "smooth" });
  };
  useEffect(() => {
    const stack = cardStackRef.current;
    if (!stack || typeof window.matchMedia !== "function") return;
    const mobile = window.matchMedia("(max-width: 639px)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const slots = Array.from(stack.querySelectorAll<HTMLElement>(".wallet-snap-slot"));
    const cards = Array.from(stack.querySelectorAll<HTMLElement>(".wallet-account-card"));
    let frame = 0;
    const reset = () => {
      delete stack.dataset.rollingStack;
      stack.style.removeProperty("--wallet-card-width");
      cardStepRef.current = 0;
      activeIndexRef.current = 0;
      slots.forEach(slot => slot.style.removeProperty("z-index"));
      cards.forEach(card => {
        delete card.dataset.deckPos;
        card.style.removeProperty("transform");
        card.style.removeProperty("opacity");
        card.inert = false;
        card.removeAttribute("aria-hidden");
      });
    };
    const applyDeckState = (selected: number) => {
      activeIndexRef.current = selected;
      setStackIndex(selected);
      cards.forEach((card, index) => {
        const active = index === selected;
        card.dataset.deckPos = active ? "active" : index < selected ? "prev" : "next";
        card.inert = !active;
        card.setAttribute("aria-hidden", String(!active));
      });
    };
    const paintCards = (position: number, selected: number) => {
      const cardWidth = cardStepRef.current;
      const shrinkEdge = ((1 - WALLET_BACK_SCALE) / 2) * cardWidth;
      cards.forEach((card, index) => {
        const signed = index - position;
        const absDist = Math.abs(signed);
        const slot = slots[index];
        if (slot) slot.style.zIndex = String(Math.max(1, Math.round(30 - absDist * 10)));
        if (reduced.matches) {
          card.style.removeProperty("transform");
          card.style.opacity = index === selected ? "1" : "0.55";
          return;
        }
        const clamped = Math.max(-1.25, Math.min(1.25, signed));
        const unit = Math.max(-1, Math.min(1, signed));
        const t = Math.min(1, absDist);
        const tuckX = -clamped * (shrinkEdge + WALLET_OVERLAP_PX);
        const scale = Math.max(0.84, 1 - Math.min(1.4, absDist) * (1 - WALLET_BACK_SCALE));
        const rotateY = -unit * 6 - Math.sign(signed) * Math.sin(Math.PI * t) * 8;
        const opacity = Math.max(0.18, 1 - t * 0.48);
        card.style.transform = `perspective(1100px) translate3d(${tuckX.toFixed(1)}px, 0, 0) scale(${scale.toFixed(4)}) rotateY(${rotateY.toFixed(2)}deg)`;
        card.style.opacity = opacity.toFixed(3);
      });
    };
    const syncScroll = () => {
      frame = 0;
      const step = cardStepRef.current;
      if (!step) return;
      const position = Math.max(0, Math.min(cards.length - 1, stack.scrollLeft / step));
      const selected = Math.round(position);
      if (selected !== activeIndexRef.current) applyDeckState(selected);
      paintCards(position, selected);
    };
    const syncSize = () => {
      if (!mobile.matches || cards.length < 2) {
        reset(); setStackReady(false); setStackIndex(0); return;
      }
      stack.dataset.rollingStack = "true";
      const cardWidth = Math.max(0, stack.clientWidth - WALLET_CARD_INSET * 2);
      const step = cardWidth + WALLET_CARD_GAP;
      cardStepRef.current = step;
      stack.style.setProperty("--wallet-card-width", `${cardWidth}px`);
      setStackReady(true);
      const selected = Math.max(0, Math.min(cards.length - 1, activeIndexRef.current));
      applyDeckState(selected);
      if (step && Math.abs(stack.scrollLeft - selected * step) > 1) {
        stack.scrollLeft = selected * step;
      }
      paintCards(selected, selected);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(syncScroll); };
    stack.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", syncSize); window.visualViewport?.addEventListener("resize", syncSize);
    mobile.addEventListener("change", syncSize); reduced.addEventListener("change", onScroll);
    syncSize();
    return () => { cancelAnimationFrame(frame); reset(); stack.removeEventListener("scroll", onScroll); window.removeEventListener("resize", syncSize); window.visualViewport?.removeEventListener("resize", syncSize); mobile.removeEventListener("change", syncSize); reduced.removeEventListener("change", onScroll); };
  }, [customWallets]);

  const balanceFormId = useId();
  const balanceInputRef = useRef<HTMLInputElement>(null);

  const openEdit = (wallet: CustomWallet, currentBalance: number | null, mode: "balance" | "add" | "savings" = "balance") => {
    setEditMode(mode);
    savingsSnapshot.current = { balance: wallets[wallet.id], savings: savings?.[wallet.id] };
    setError("");
    setAddNote("");
    setAdjustmentNote("");
    setAdjustmentCategory("Other");
    setLogAdjustment(currentBalance !== null && currentBalance !== 0);
    setEditingWallet({ ...wallet, balance: currentBalance });
    setEditValue(
      mode === "savings"
        ? (savings?.[wallet.id] ?? 0) === 0
          ? ""
          : String(savings?.[wallet.id])
        : mode === "add"
          ? ""
          : currentBalance === null || currentBalance === 0
            ? ""
            : String(currentBalance)
    );
  };

  const switchBalanceMode = (mode: "balance" | "add") => {
    if (!editingWallet || editMode === mode) return;
    setEditMode(mode);
    setError("");
    setEditValue(mode === "add" ? "" : editingWallet.balance === null || editingWallet.balance === 0 ? "" : String(editingWallet.balance));
  };

  const finishChange = (outcome: WalletMutationOutcome | void) => {
    if (!outcome?.ok) {
      setError(outcome && !outcome.ok ? outcome.error : "The change could not be confirmed. Check your balance before trying again.");
      return;
    }
    setError("");
    setEditingWallet(null);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWallet) return;
    const cleaned = editValue.replace(/,/g, "").trim();
    if (editMode === "savings") {
      if (!onSaveSavings) { setError("Savings changes are unavailable until your account is ready."); return; }
      finishChange(onSaveSavings(editingWallet.id, Number(cleaned || 0), savingsSnapshot.current));
      return;
    }
    if (editMode === "add") {
      const parsed = parseWalletBalance(cleaned);
      if (!cleaned || !parsed.isValid || parsed.balance <= 0) {
        setError("Enter a positive amount to add.");
        return;
      }
      finishChange(onIncrement(editingWallet.id, parsed.balance, addNote.trim() ? { title: addNote.trim() } : undefined));
      return;
    }
    const parsed = parseWalletBalance(cleaned === "" && editingWallet.balance !== null ? 0 : cleaned);
    if (!parsed.isValid) {
      setError("Enter the correct balance before saving.");
      return;
    }
    const deltaCents =
      editingWallet.balance !== null
        ? Math.round(parsed.balance * 100) - Math.round(editingWallet.balance * 100)
        : 0;
    if (editingWallet.balance !== null && logAdjustment && deltaCents !== 0) {
      finishChange(
        onCommit(editingWallet.id, parsed.balance, {
          logAdjustment: true,
          expectedBalance: editingWallet.balance,
          ...(deltaCents < 0 && adjustmentCategory !== "Other" ? { category: adjustmentCategory } : {}),
          ...(adjustmentNote.trim() ? { title: adjustmentNote.trim() } : {}),
        })
      );
      return;
    }
    finishChange(onCommit(editingWallet.id, parsed.balance));
  };

  const cleanedPreview = editValue.replace(/,/g, "").trim();
  const parsedBalancePreview =
    editingWallet && editMode === "balance"
      ? parseWalletBalance(cleanedPreview === "" && editingWallet.balance !== null ? 0 : cleanedPreview)
      : null;
  const balanceDeltaCents =
    editingWallet &&
    editMode === "balance" &&
    editingWallet.balance !== null &&
    parsedBalancePreview?.isValid
      ? Math.round(parsedBalancePreview.balance * 100) - Math.round(editingWallet.balance * 100)
      : 0;
  const balanceDelta = balanceDeltaCents / 100;

  return (
    <>
      <section aria-label="Wallet balances">
        <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2 px-1">
          <div className="text-sm font-semibold text-primary">Your wallets</div>
          {stackReady && <div className="flex items-center gap-1 text-xs text-muted sm:hidden">
            <span aria-live="polite" className="mr-1">{stackIndex + 1} / {customWallets?.length} · Swipe to browse</span>
            <button type="button" aria-label="Previous wallet" disabled={stackIndex === 0} onClick={() => browseWallet(stackIndex - 1)} className="grid size-11 place-items-center rounded-xl bg-fill text-primary disabled:opacity-30"><ChevronLeft size={16} /></button>
            <button type="button" aria-label="Next wallet" disabled={stackIndex === (customWallets?.length ?? 0) - 1} onClick={() => browseWallet(stackIndex + 1)} className="grid size-11 place-items-center rounded-xl bg-fill text-primary disabled:opacity-30"><ChevronRight size={16} /></button>
          </div>}
        </div>
        <div ref={cardStackRef} role="region" aria-label="Wallet cards" tabIndex={0} className="wallet-card-stack grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <div className="wallet-stack-track">
          {(customWallets || []).map((w, index) => {
            const parsed = parseWalletBalance(wallets[w.id]);
            const currentBalance = parsed.isValid ? parsed.balance : null;
            const funds = readWalletSavings({ wallets, settings: { walletSavings: savings } }, w.id);
            const isMilestoneWallet = w.id === milestoneWallet;
            const isSavingsWallet = w.id === savingsWallet;

            const roleClass = isMilestoneWallet || isSavingsWallet ? "wallet-role" : "";

            const displayColor = `${w.color || "text-strong"} font-bold`;

            const hasSavings = enabledSavingsIds.includes(w.id);

            return (
              <div key={w.id} className="wallet-snap-slot">
              <article className={`wallet-account-card dashboard-material relative flex min-h-[188px] min-w-0 flex-col overflow-hidden rounded-3xl border border-subtle ${roleClass}`}>
                <span aria-hidden="true" className={`wallet-card-art pointer-events-none absolute inset-0 ${w.color || "text-muted"}`} />
                <button type="button" ref={index === 0 ? firstBalanceButtonRef : undefined} data-guide-interactive="open" onClick={() => openEdit({ ...w, color: displayColor }, currentBalance)} className={`wallet-balance-row group relative flex w-full min-w-0 flex-1 flex-col justify-between gap-4 rounded-3xl px-4 text-left transition-colors hover:bg-fill sm:px-5 ${hasSavings ? "pt-4 pb-3" : "py-4 sm:py-5"}`}>
                  <span className="relative flex w-full min-w-0 items-center gap-2.5">
                    <span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-current/15 bg-fill ${w.color || "text-muted"}`}><CreditCard size={17} /></span>
                    <span className="privacy-blur min-w-0 break-words text-sm font-semibold leading-snug text-primary">{w.label}</span>
                    <span aria-hidden="true" className="wallet-card-chip ml-auto shrink-0" />
                    <Pencil size={13} aria-hidden="true" className="shrink-0 text-faint" />
                  </span>
                  {isMilestoneWallet && <span className="sr-only">Goal wallet</span>}
                  {isSavingsWallet && <span className="sr-only">Savings wallet</span>}
                  <span className="relative block w-full min-w-0">
                    <span className="block text-[10px] font-medium uppercase tracking-wider text-muted">Total balance</span>
                    <span className="privacy-blur mt-0.5 block break-all font-mono text-2xl font-bold tracking-tight text-strong">{currentBalance === null ? "Invalid balance" : formatMoney(currentBalance)}</span>
                  </span>
                  {!hasSavings && <span aria-hidden="true" className="relative flex w-full items-center justify-between text-[10px] text-muted">
                    <span>Tap to edit balance</span>
                    <span className="font-mono uppercase tracking-widest opacity-60">Wallet</span>
                  </span>}
                </button>
                {hasSavings && <div className="relative mx-4 mb-3 grid min-w-0 grid-cols-2 gap-2 border-t border-subtle pt-2.5 text-xs sm:mx-5">
                  <button type="button" onClick={() => openEdit(w, currentBalance, "savings")} aria-label={`Set savings for ${w.label}`} className="min-h-11 min-w-0 rounded-xl bg-fill px-2.5 py-1.5 text-left transition hover:bg-surface-high">
                    <span className="flex items-center gap-1 text-[11px] text-muted"><PiggyBank size={11} aria-hidden="true" /> Savings</span>
                    <span className="privacy-blur mt-0.5 block break-all font-mono text-xs font-semibold text-primary">{funds.savings === null ? "Needs review" : formatMoney(funds.savings)}</span>
                  </button>
                  <div className="min-w-0 px-2 py-1.5"><span className="block text-[11px] text-muted">Available to spend</span><span className="privacy-blur mt-0.5 block break-all font-mono text-xs font-semibold text-primary">{funds.balance === null || funds.savings === null ? "Needs review" : formatMoney(funds.available)}</span></div>
                </div>}
                {funds.needsReview && <p className="relative px-4 pb-3 text-xs text-warning sm:px-5">Review this wallet’s savings. Actual spending may have reduced its balance.</p>}
              </article>
              </div>
            );
          })}
          </div>
          {(!customWallets || customWallets.length === 0) && <div className="col-span-full py-4 text-center text-faint text-xs italic">No wallets yet. Add a wallet below, then tap it to set its current balance.</div>}
        </div>
      </section>

      {editingWallet && (
        <Modal isOpen onClose={() => setEditingWallet(null)} ariaLabelledBy={`${balanceFormId}-title`} manageFocus initialFocusRef={balanceInputRef} className="z-[200]">
          <div className={`${entryDialogStyles.card} max-w-sm`}>
            <div className={entryDialogStyles.header}>
              <div className="flex items-center gap-3">
                <div className={entryDialogStyles.icon}>{editMode === "savings" ? <PiggyBank size={18} /> : <CreditCard size={18} />}</div>
                <div><h3 id={`${balanceFormId}-title`} className="text-sm font-bold text-strong leading-tight">{editMode === "savings" ? "Savings" : editMode === "add" ? "Add Money" : "Edit Balance"}</h3><p className="text-[11px] text-muted font-medium">{editingWallet.label}</p></div>
              </div>
              <div className="flex items-center gap-1.5">
                {editMode !== "savings" && onViewWalletHistory && (
                  <button
                    type="button"
                    aria-label={`View ${editingWallet.label} history`}
                    onClick={() => {
                      const targetId = editingWallet.id;
                      setEditingWallet(null);
                      onViewWalletHistory(targetId);
                    }}
                    className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-fill px-2.5 text-xs font-semibold text-primary transition hover:bg-fill-strong"
                  >
                    <History size={13} aria-hidden="true" />
                    <span>History</span>
                  </button>
                )}
                <button type="button" aria-label="Close balance editor" onClick={() => setEditingWallet(null)} className={entryDialogStyles.close}><X size={16}/></button>
              </div>
            </div>
            {editMode !== "savings" && (
              <div role="tablist" aria-label="Wallet balance mode" className="mb-4 grid grid-cols-2 gap-1.5 rounded-xl bg-fill p-1">
                <button type="button" role="tab" aria-selected={editMode === "balance"} onClick={() => switchBalanceMode("balance")} className={`min-h-9 rounded-lg text-xs font-semibold transition ${editMode === "balance" ? "bg-surface-elevated text-strong shadow-sm" : "text-muted hover:text-primary"}`}>Set Balance</button>
                <button type="button" role="tab" aria-selected={editMode === "add"} onClick={() => switchBalanceMode("add")} className={`min-h-9 rounded-lg text-xs font-semibold transition ${editMode === "add" ? "bg-surface-elevated text-strong shadow-sm" : "text-muted hover:text-primary"}`}>Add Money</button>
              </div>
            )}
            <p id={`${balanceFormId}-help`} className="mb-4 text-xs text-muted">{editMode === "savings" ? "Set aside part or all of this wallet for savings. This reduces spending guidance without moving money or blocking actual expenses and transfers." : editMode === "add" ? "Add money to this wallet and record it in Transaction History." : "Set the current balance to match your bank, e-wallet, or cash on hand. Balance changes can be logged in History, and Quick Add Income adds money directly."}</p>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="relative flex items-center justify-center bg-surface-lowest border border-strong rounded-2xl p-5 focus-within:border-blue-500/50 transition-colors shadow-inner">
                <span className="absolute left-5 text-faint font-mono text-xl">{getCurrencySymbol()}</span>
                <input ref={balanceInputRef} aria-label={editMode === "savings" ? "Savings amount" : editMode === "add" ? "Amount to add" : "Balance"} aria-describedby={`${balanceFormId}-help${error ? ` ${balanceFormId}-error` : ''}`} aria-invalid={Boolean(error)} type="number" inputMode="decimal" step="0.01" value={editValue} onChange={e => { setEditValue(e.target.value); setError(""); }} className="bg-transparent text-center text-3xl font-bold font-mono outline-none w-full text-strong" placeholder="0.00" />
              </div>
              {editMode === "balance" && editingWallet.balance !== null && balanceDeltaCents !== 0 && (
                <div className="space-y-2.5 rounded-2xl border border-subtle bg-surface-low p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-muted">Difference</span>
                    <span className={`font-mono font-bold tabular-nums ${balanceDeltaCents < 0 ? "text-negative" : "text-positive"}`}>
                      {balanceDeltaCents > 0 ? "+" : "-"}{formatMoney(Math.abs(balanceDelta))}
                    </span>
                  </div>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={logAdjustment}
                      onChange={e => setLogAdjustment(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600"
                    />
                    <span className="min-w-0">
                      <span className="block font-semibold text-primary">Log difference in Transaction History</span>
                      <span className="block text-[11px] leading-snug text-muted">
                        {balanceDeltaCents < 0
                          ? `Counts as untracked spending (${adjustmentCategory}) in History & Budgets.`
                          : "Records as added money in Transaction History."}
                      </span>
                    </span>
                  </label>
                  {logAdjustment && balanceDeltaCents < 0 && (
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-muted">Category</span>
                      <select
                        aria-label="Adjustment category"
                        value={adjustmentCategory}
                        onChange={e => setAdjustmentCategory(e.target.value as ExpenseCategory)}
                        className="w-full rounded-xl border border-subtle bg-surface-input px-3 py-2 text-xs text-primary outline-none focus:border-blue-500/50 cursor-pointer"
                      >
                        {ADJUSTMENT_EXPENSE_CATEGORIES.map(cat => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {logAdjustment && (
                    <div className="space-y-2">
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-muted">Note (optional)</span>
                        <input
                          type="text"
                          maxLength={120}
                          value={adjustmentNote}
                          onChange={e => setAdjustmentNote(e.target.value)}
                          placeholder={balanceDeltaCents < 0 ? "e.g. Forgotten snacks or GCash ref #4821" : "e.g. Cash found, refund, or interest"}
                          className="w-full rounded-xl border border-subtle bg-surface-input px-3 py-2 text-xs text-primary outline-none focus:border-blue-500/50"
                        />
                      </label>
                      <div className="flex flex-wrap gap-1.5" aria-label="Quick adjustment reasons">
                        {balanceDeltaCents < 0
                          ? SPENDING_ADJUSTMENT_CHIPS.map(chip => (
                              <button
                                key={chip.label}
                                type="button"
                                onClick={() => {
                                  setAdjustmentNote(chip.note);
                                  setAdjustmentCategory(chip.category);
                                }}
                                className="rounded-lg border border-subtle bg-fill px-2 py-1 text-[11px] font-medium text-secondary transition hover:bg-fill-strong hover:text-primary"
                              >
                                {chip.label}
                              </button>
                            ))
                          : ADDED_ADJUSTMENT_CHIPS.map(label => (
                              <button
                                key={label}
                                type="button"
                                onClick={() => setAdjustmentNote(label)}
                                className="rounded-lg border border-subtle bg-fill px-2 py-1 text-[11px] font-medium text-secondary transition hover:bg-fill-strong hover:text-primary"
                              >
                                {label}
                              </button>
                            ))}
                      </div>
                      {balanceDeltaCents < 0 && (
                        <p className="text-[11px] leading-snug text-faint">
                          Remember the exact items later? Add them in Expenses with “Already reflected in my balance” so your wallet isn’t deducted twice.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
              {editMode === "add" && (
                <label className="block space-y-1.5">
                  <span className="text-[11px] font-semibold text-muted">Note / source (optional)</span>
                  <input type="text" maxLength={120} value={addNote} onChange={e => setAddNote(e.target.value)} placeholder="Quick Add Money" className="w-full rounded-xl border border-subtle bg-surface-input px-3 py-2.5 text-sm text-primary outline-none focus:border-blue-500/50" />
                </label>
              )}
              {error && <p id={`${balanceFormId}-error`} role="alert" className="text-sm text-primary">{error}</p>}
              {editMode === "savings" ? <>
                <dl className="grid min-w-0 grid-cols-2 gap-3 text-xs"><div><dt className="text-muted">Total balance</dt><dd className="privacy-blur mt-1 break-all font-mono text-primary">{editingWallet.balance === null ? "Needs review" : formatMoney(editingWallet.balance)}</dd></div><div><dt className="text-muted">Available after savings</dt><dd className="privacy-blur mt-1 break-all font-mono text-primary">{editingWallet.balance === null || !Number.isFinite(Number(editValue)) ? "—" : formatMoney(Math.max(0, editingWallet.balance - Math.max(0, Number(editValue))))}</dd></div></dl>
                <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => { setEditValue(String(Math.max(0, editingWallet.balance ?? 0))); setError(""); }} className="min-h-11 rounded-xl bg-fill px-3 text-xs font-semibold text-primary">Set all aside</button><button type="button" onClick={() => { setEditValue("0"); setError(""); }} className="min-h-11 rounded-xl bg-fill px-3 text-xs font-semibold text-primary">Release savings</button></div>
                <p className="text-xs text-muted">New money stays available. You can change this amount whenever needed.</p>
              </> : <div>
                <div className="text-[10px] uppercase tracking-wider font-semibold text-faint mb-2.5 text-center">Quick Add Income (logs to History)</div>
                <div className="grid grid-cols-3 gap-2">
                  {[100, 500, 1000].map(amt => <button key={amt} type="button" onClick={() => finishChange(onIncrement(editingWallet.id, amt, addNote.trim() ? { title: addNote.trim() } : undefined))} className="min-h-11 py-3 chip-blue rounded-xl text-xs font-mono font-bold transition active:scale-95 flex items-center justify-center gap-1 shadow-sm"><Plus size={12} />{amt}</button>)}
                </div>
              </div>}
              <button type="submit" className={`${entryDialogStyles.primary} w-full`}><CheckCircle2 size={16} /> {editMode === "savings" ? "Save Savings" : editMode === "add" ? "Add Money" : "Save Balance"}</button>
            </form>
          </div>
        </Modal>
      )}
    </>
  );
});
