import { roundMoney } from "../utils/currency";
import { isValidTwiceMonthlySchedule, normalizePaydayDays, isValidDateKey } from "../utils/dateHelpers";
import React, { useState, useMemo, useEffect, useRef } from "react";
import { Check, Hourglass, Plus, ArrowDownLeft, Filter, ChevronDown, X, Eye, EyeOff, FileText, Share2, CalendarPlus } from "lucide-react";
import { Receivable, ReceivableViewModel, ReceivableCategory, ReceivableFrequency, EditFormData, CustomWallet, Shoot } from "../types/finance";
import { formatOrdinal, formatShortDate } from "../utils/displayHelpers";
import { filterReceivables, groupReceivablesByHalf } from "../utils/receivablesHelpers";
import { exportMonthReceivablesToCalendar } from "../utils/calendarExport";
import { ReceivablePaymentActions } from "./ReceivablePaymentActions";
import { ReceivableMobileRow } from "./ReceivableMobileRow";
import { ReceivableDesktopRow } from "./ReceivableDesktopRow";
import { ReceivableEditModal } from "./ReceivableEditModal";
import ReceivableAddModal, { NewReceivableForm } from "./ReceivableAddModal";

interface ReceivablesTableProps {
  inflowsLabel?: string;
  inflowCategories?: string[];
  walletLabels?: Record<string, string>;
  defaultWallet?: string;
  customWallets?: CustomWallet[];
  activeReceivables: ReceivableViewModel[];
  availableShoots?: Shoot[];
  onJumpToGig?: () => void;
  selectedMonth: string;
  onToggleStatus: (rec: ReceivableViewModel) => void;
  onAddPayment: (rec: ReceivableViewModel, amt: number, paydayDay?: number, markAsFinal?: boolean) => void;
  onMarkFinalPayDone?: (rec: ReceivableViewModel) => void;
  onAddReceivable: (rec: { name: string; amount: number; amountUnspecified?: boolean; category: ReceivableCategory; frequency: ReceivableFrequency; biMonthlyDays?: number[]; monthlyDay?: number; date?: string; wallet?: string; linkedShootId?: string; }) => void;
  onDeleteReceivable: (id: string) => void;
  onSaveEdit: (category: "receivables") => void;
  editingId: string | null;
  setEditingId: React.Dispatch<React.SetStateAction<string | null>>;
  editForm: EditFormData;
  setEditForm: React.Dispatch<React.SetStateAction<EditFormData>>;
  onImportNotes?: () => void;
  onExportNotes?: () => void;
}


export const ReceivablesTable: React.FC<ReceivablesTableProps> = React.memo(({
  inflowsLabel, inflowCategories, walletLabels, defaultWallet, customWallets, activeReceivables, availableShoots = [], onJumpToGig, selectedMonth,
  onToggleStatus, onAddPayment, onMarkFinalPayDone, onAddReceivable, onDeleteReceivable, onSaveEdit, editingId, setEditingId, editForm, setEditForm,
  onImportNotes, onExportNotes
}) => {
  const categoriesList = inflowCategories?.length ? inflowCategories : ["Salary", "Shoot", "Edit", "Payment", "Other"];
  const filterList = ["All", ...categoriesList];
  const allWallets = useMemo(() => customWallets || [], [customWallets]);
  const shootById = useMemo(
    () => new Map(availableShoots.map(shoot => [shoot.id, shoot])),
    [availableShoots]
  );
  const initialWallet = useMemo(() => {
    if (defaultWallet && customWallets?.some(w => w.id === defaultWallet)) return defaultWallet;
    return customWallets?.[0]?.id || "main";
  }, [defaultWallet, customWallets]);

  const [isAdding, setIsAdding] = useState(false);
  const [newReceivable, setNewReceivable] = useState<NewReceivableForm>({ name: "", amount: "", category: "Shoot", frequency: "By Date", biMonthlyDays: [15, 30], monthlyDay: 15, date: "", wallet: initialWallet, linkedShootId: "" });
  const [selectedFilter, setSelectedFilter] = useState<"All" | ReceivableCategory>("All");
  const [hideSettled, setHideSettled] = useState(false);
  const [payPeriod, setPayPeriod] = useState<"all" | "firstHalf" | "secondHalf">("all");
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [payPopoverId, setPayPopoverId] = useState<string | null>(null);
  const [customPayAmount, setCustomPayAmount] = useState<string>("");
  const [customPayday, setCustomPayday] = useState("");
  const [markFinalOnAdd, setMarkFinalOnAdd] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => { if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) setShowFilterDropdown(false); };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredByCategory = useMemo(
    () => filterReceivables(activeReceivables, selectedFilter, hideSettled),
    [activeReceivables, selectedFilter, hideSettled]
  );

  const { firstHalf, secondHalf } = useMemo(
    () => groupReceivablesByHalf(filteredByCategory),
    [filteredByCategory]
  );

  const filteredReceivables = useMemo(() => {
    if (payPeriod === "firstHalf") return firstHalf;
    if (payPeriod === "secondHalf") return secondHalf;
    return filteredByCategory;
  }, [payPeriod, firstHalf, secondHalf, filteredByCategory]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amountUnspecified = !newReceivable.amount.trim();
    const amount = roundMoney(Number(newReceivable.amount));
    const monthlyAmount = newReceivable.frequency === "Bi-monthly" ? roundMoney(amount * 2) : amount;
    if (!newReceivable.name.trim() || !Number.isFinite(monthlyAmount) || (!amountUnspecified && monthlyAmount <= 0)) return;
    if (newReceivable.frequency === "Bi-monthly" && !isValidTwiceMonthlySchedule(newReceivable.biMonthlyDays)) {
      alert("Choose two different days for a twice-monthly inflow.");
      return;
    }
    if (newReceivable.frequency === "By Date" && newReceivable.date.trim() && !isValidDateKey(newReceivable.date)) {
      alert("Please enter a valid date for this inflow.");
      return;
    }
    onAddReceivable({
      name: newReceivable.name, amount: monthlyAmount, amountUnspecified: amountUnspecified || undefined, category: newReceivable.category, frequency: newReceivable.frequency,
      biMonthlyDays: newReceivable.frequency === "Bi-monthly" ? newReceivable.biMonthlyDays : undefined, monthlyDay: newReceivable.frequency === "Monthly" ? newReceivable.monthlyDay : undefined,
      date: newReceivable.frequency === "By Date" ? newReceivable.date : undefined, wallet: newReceivable.wallet,
      ...(newReceivable.linkedShootId ? { linkedShootId: newReceivable.linkedShootId } : {})
    });
    setNewReceivable({ name: "", amount: "", category: "Shoot", frequency: "By Date", biMonthlyDays: [15, 30], monthlyDay: 15, date: "", wallet: initialWallet, linkedShootId: "" });
    setIsAdding(false);
  };

  const handleStartEdit = (rec: ReceivableViewModel) => { setEditingId(rec.id); setEditForm({ ...rec }); setPayPopoverId(null); };
  const handleCancelEdit = () => { setEditingId(null); setEditForm({}); };
  const handlePaymentStatus = (rec: ReceivableViewModel) => {
    if (rec.amountUnspecified) return;
    if (rec.frequency !== "Bi-monthly" || rec.collected || rec.amount <= 0) {
      onToggleStatus(rec);
      return;
    }

    const days = normalizePaydayDays(rec.biMonthlyDays);
    const firstAmount = roundMoney(rec.amount / 2);
    const remaining = roundMoney(rec.amount - rec.amountReceived);
    if (rec.amountReceived <= 0 && days.length === 2 && firstAmount < remaining) {
      onAddPayment(rec, firstAmount, days[0]);
      return;
    }

    const firstReceived = roundMoney(rec.paydayReceived?.[days[0]] ?? 0);
    const secondReceived = roundMoney(rec.paydayReceived?.[days[1]] ?? 0);
    const secondRemaining = roundMoney(rec.amount - firstAmount - secondReceived);
    if (days.length === 2 && firstReceived >= firstAmount && remaining === secondRemaining) {
      onAddPayment(rec, remaining, days[1]);
    } else {
      // A legacy or custom monthly receipt may have no payday assignment.
      onAddPayment(rec, rec.amountReceived > 0 ? remaining : firstAmount);
    }
  };
  const isFinalMonthRec = (rec: ReceivableViewModel) =>
    (rec.frequency === "Monthly" || rec.frequency === "Bi-monthly") &&
    Boolean(rec.endMonth && rec.endMonth === rec.targetMonthForDue);

  const handleCustomPaySubmit = (rec: ReceivableViewModel) => {
    const amount = Number(customPayAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const shouldMarkFinal = markFinalOnAdd && isFinalMonthRec(rec);
    if (customPayday && rec.frequency === "Bi-monthly") {
      if (shouldMarkFinal) onAddPayment(rec, amount, Number(customPayday), true);
      else onAddPayment(rec, amount, Number(customPayday));
    } else {
      if (shouldMarkFinal) onAddPayment(rec, amount, undefined, true);
      else onAddPayment(rec, amount);
    }
    setPayPopoverId(null);
  };
  const handleMarkFinalPayDone = onMarkFinalPayDone
    ? (rec: ReceivableViewModel) => {
        setPayPopoverId(null);
        onMarkFinalPayDone(rec);
      }
    : undefined;
  const togglePaymentPopover = (id: string) => {
    const target = activeReceivables.find(rec => rec.id === id);
    setCustomPayAmount("");
    setCustomPayday("");
    setMarkFinalOnAdd(Boolean(target && isFinalMonthRec(target)));
    setPayPopoverId(current => current === id ? null : id);
  };
  const renderPaydayChoice = (rec: ReceivableViewModel) => {
    const days = normalizePaydayDays(rec.biMonthlyDays);
    if (rec.frequency !== "Bi-monthly" || days.length !== 2) return null;
    return (
      <select aria-label="Apply payment to" value={customPayday}
        onChange={event => setCustomPayday(event.target.value)}
        className="max-w-full rounded border border-strong bg-surface-input px-2 py-1 text-xs text-strong">
        <option value="">Monthly total</option>
        {days.map(day => <option key={day} value={day}>{formatOrdinal(day)} payday</option>)}
      </select>
    );
  };

  return (
    <div className="w-full rounded-2xl bg-surface p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="min-w-0">
          <h2 data-guide-target="filters" className="flex items-center gap-2 text-sm font-semibold text-primary"><ArrowDownLeft size={13} className="shrink-0 text-emerald-400" />{selectedMonth} {inflowsLabel || 'Receivables & Inflows'}</h2>
          <p className="mt-0.5 text-[11px] text-muted">Salary, client payments, and money coming in.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-faint font-mono hidden sm:inline">{activeReceivables.filter(r => r.collected).length}/{activeReceivables.length} Received</span>
          <div className="relative" ref={dropdownRef}>
            <button aria-expanded={showFilterDropdown} onClick={() => setShowFilterDropdown(prev => !prev)} className={`h-7 px-2.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition ${selectedFilter !== "All" ? "bg-emerald-600/20 border-emerald-500/50 text-emerald-400" : "bg-inverse/[0.04] border-border-default text-muted hover:text-primary"}`}>
              <Filter size={11} className={selectedFilter !== "All" ? "text-emerald-400" : "text-muted"} />
              <span className="text-[11px]">{selectedFilter === "All" ? "Filter" : selectedFilter}</span>
              <ChevronDown size={10} className={`text-faint transition-transform duration-200 ease-out motion-reduce:transition-none ${showFilterDropdown ? "rotate-180" : ""}`} />
            </button>
            {showFilterDropdown && (
              <div className="ft-dropdown-menu absolute right-0 mt-1.5 w-40 bg-surface-elevated/95 backdrop-blur-xl border border-border-default rounded-xl shadow-2xl p-1 z-30 space-y-0.5">
                {filterList.map(cat => (
                  <button key={cat} onClick={() => { setSelectedFilter(cat); setShowFilterDropdown(false); }} className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition flex items-center justify-between ${selectedFilter === cat ? "bg-emerald-600/20 text-emerald-400 font-semibold" : "text-secondary hover:bg-inverse/[0.06]"}`}>
                    <span>{cat}</span>{selectedFilter === cat && <Check size={11} className="text-emerald-400" />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setHideSettled(prev => !prev)}
            aria-label={hideSettled ? "Show collected receivables" : "Hide collected receivables"}
            title={hideSettled ? "Show collected receivables" : "Hide collected receivables"}
            className={`h-7 px-2.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition ${
              hideSettled
                ? "bg-emerald-600/20 border-emerald-500/50 text-emerald-400"
                : "bg-inverse/[0.04] border-border-default text-muted hover:text-primary"
            }`}
          >
            {hideSettled ? <EyeOff size={11} className="text-emerald-400" /> : <Eye size={11} className="text-muted" />}
            <span className="text-[11px] hidden sm:inline">{hideSettled ? "Collected Hidden" : "Hide Collected"}</span>
          </button>
          <button
            type="button"
            onClick={() => exportMonthReceivablesToCalendar(activeReceivables, selectedMonth)}
            title="Export dated inflows for this month to calendar (.ics)"
            aria-label="Export inflows to calendar"
            className="h-7 px-2.5 rounded-xl border border-border-default bg-inverse/[0.04] text-[11px] text-muted hover:text-emerald-400 hover:border-emerald-500/50 flex items-center gap-1.5 transition"
          >
            <CalendarPlus size={11} className="text-emerald-400" />
            <span className="text-[11px] hidden sm:inline">Export</span>
          </button>
        </div>
      </div>

      {activeReceivables.some(r => r.amountUnspecified) && <p className="mb-3 text-xs text-muted">Inflows shown as — have no amount yet and are excluded from totals. Use Edit to add details.</p>}

      {/* Pay-period selector: [ All ] [ 1–15 ] [ 16–31 ] */}
      <div className="flex items-center gap-1 bg-surface-lowest border border-inverse/[0.05] p-1 rounded-xl mb-3.5 max-w-fit">
        <button
          type="button"
          onClick={() => setPayPeriod("all")}
          className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition-all ${
            payPeriod === "all"
              ? "bg-emerald-600/20 text-emerald-400 shadow-sm"
              : "text-faint hover:text-secondary"
          }`}
        >
          All
        </button>
        <button
          type="button"
          onClick={() => setPayPeriod("firstHalf")}
          className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition-all ${
            payPeriod === "firstHalf"
              ? "bg-emerald-600/20 text-emerald-400 shadow-sm"
              : "text-faint hover:text-secondary"
          }`}
        >
          1–15
        </button>
        <button
          type="button"
          onClick={() => setPayPeriod("secondHalf")}
          className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition-all ${
            payPeriod === "secondHalf"
              ? "bg-emerald-600/20 text-emerald-400 shadow-sm"
              : "text-faint hover:text-secondary"
          }`}
        >
          16–31
        </button>
      </div>

      {payPeriod !== "all" && filteredByCategory.some(r => r.frequency === "No Specific Date") && (
        <p className="mb-3 text-xs text-muted">No-date inflows appear under <button type="button" className="font-medium text-primary underline" onClick={() => setPayPeriod("all")}>Show all inflows</button>.</p>
      )}

      {/* MOBILE LIST */}
      <div className="mb-3 block overflow-hidden rounded-2xl bg-surface divide-y divide-subtle lg:hidden">
        {filteredReceivables.length === 0 ? (
          <div className="py-6 text-center text-faint text-xs italic">No {hideSettled ? "uncollected " : ""}{selectedFilter !== "All" ? selectedFilter.toLowerCase() + " " : ""}receivables found.</div>
          ) : filteredReceivables.map(rec => (
            <ReceivableMobileRow
              key={rec.id}
              rec={rec}
              walletLabel={rec.wallet ? allWallets.find(w => w.id === rec.wallet)?.label : undefined}
              linkedShoot={rec.linkedShootId ? shootById.get(rec.linkedShootId) : undefined}
              onJumpToGig={onJumpToGig}
              customPayAmount={customPayAmount}
              markFinalOnAdd={markFinalOnAdd}
              paydayChoice={payPopoverId === rec.id ? renderPaydayChoice(rec) : null}
              payPopoverId={payPopoverId}
              onToggleStatus={handlePaymentStatus}
              onTogglePaymentPopover={togglePaymentPopover}
              onEdit={handleStartEdit}
              onCustomPayAmountChange={setCustomPayAmount}
              onMarkFinalOnAddChange={setMarkFinalOnAdd}
              onCustomPaySubmit={handleCustomPaySubmit}
              onMarkFinalPayDone={handleMarkFinalPayDone}
              onClosePaymentPopover={() => setPayPopoverId(null)}
            />
          ))}
      </div>

      {/* DESKTOP LIST */}
      <div className="hidden lg:block overflow-x-auto pb-2">
        <table className="w-full table-fixed text-left text-xs min-w-[650px]">
          <thead>
            <tr className="text-muted border-b border-border-subtle text-[11px] uppercase tracking-wider">
              <th className="py-3 px-4 font-semibold w-[15%]">STATUS</th>
              <th className="py-3 px-4 font-semibold w-[20%]">RECEIVABLE</th>
              <th className="py-3 px-4 font-semibold text-right w-[15%]">AMOUNT</th>
              <th className="py-3 px-4 font-semibold text-center w-[15%]">CATEGORY</th>
              <th className="py-3 px-4 font-semibold text-center w-[17%] min-w-[140px]">SCHEDULE</th>
              <th className="py-3 px-4 font-semibold text-right w-[18%] min-w-[150px]">ACTION</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {filteredReceivables.length === 0 ? (
              <tr><td colSpan={6} className="py-8 text-center text-faint italic">No {hideSettled ? "uncollected " : ""}{selectedFilter !== "All" ? selectedFilter.toLowerCase() + " " : ""}receivables found.</td></tr>
            ) : filteredReceivables.map(rec => (
              <ReceivableDesktopRow
                key={rec.id}
                rec={rec}
                walletLabel={rec.wallet ? allWallets.find(w => w.id === rec.wallet)?.label : undefined}
                linkedShoot={rec.linkedShootId ? shootById.get(rec.linkedShootId) : undefined}
                onJumpToGig={onJumpToGig}
                customPayAmount={customPayAmount}
                markFinalOnAdd={markFinalOnAdd}
                paydayChoice={payPopoverId === rec.id ? renderPaydayChoice(rec) : null}
                payPopoverId={payPopoverId}
                onToggleStatus={handlePaymentStatus}
                onTogglePaymentPopover={togglePaymentPopover}
                onEdit={handleStartEdit}
                onCustomPayAmountChange={setCustomPayAmount}
                onMarkFinalOnAddChange={setMarkFinalOnAdd}
                onCustomPaySubmit={handleCustomPaySubmit}
                onMarkFinalPayDone={handleMarkFinalPayDone}
                onClosePaymentPopover={() => setPayPopoverId(null)}
              />
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-3.5 flex flex-col gap-2 sm:flex-row">
        <button data-guide-interactive="open" data-guide-target="add" onClick={() => setIsAdding(true)} className="flex-1 py-3.5 border border-dashed border-inverse/[0.15] hover:border-emerald-500/50 hover:bg-emerald-500/10 text-muted hover:text-emerald-400 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-2">
          <Plus size={15} /> Add New Inflow
        </button>
        {(onImportNotes || onExportNotes) && (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
            {onImportNotes && (
              <button type="button" onClick={onImportNotes} aria-label="Import inflows from Notes" className="min-h-11 px-3 py-2.5 border border-subtle bg-fill hover:bg-fill-strong text-primary text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5">
                <FileText size={13} aria-hidden="true" /> Import Notes
              </button>
            )}
            {onExportNotes && (
              <button type="button" onClick={onExportNotes} aria-label="Export inflows to Notes" className="min-h-11 px-3 py-2.5 border border-subtle bg-fill hover:bg-fill-strong text-primary text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5">
                <Share2 size={13} aria-hidden="true" /> Export Notes
              </button>
            )}
          </div>
        )}
      </div>

      {/* EDIT MODAL */}
  {editingId && activeReceivables.some(r => r.id === editingId) && (
    <ReceivableEditModal
      selectedMonth={selectedMonth}
      editingId={editingId}
      editForm={editForm}
      categoriesList={categoriesList}
      allWallets={allWallets}
      availableShoots={availableShoots}
      onChange={setEditForm}
      onCancel={handleCancelEdit}
      onDelete={onDeleteReceivable}
      onSave={() => onSaveEdit("receivables")}
    />
  )}

  {/* ADD MODAL */}
      {isAdding && (
        <ReceivableAddModal
          startMonth={selectedMonth}
          newReceivable={newReceivable}
          categoriesList={categoriesList}
          allWallets={allWallets}
          availableShoots={availableShoots}
          onChange={setNewReceivable}
          onClose={() => setIsAdding(false)}
          onSubmit={handleAddSubmit}
        />
      )}

      </div>
    );
});
