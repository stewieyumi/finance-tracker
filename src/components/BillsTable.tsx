import React, { useState, useMemo, useEffect, useRef } from "react";
import { Check, Plus, Calendar, CalendarPlus, Filter, ChevronDown, Eye, EyeOff, FileText, Share2 } from "lucide-react";
import { BillEditModal } from "./BillEditModal";
import { BillAddModal, type NewBillForm } from "./BillAddModal";
import { BillPriorPaymentModal } from "./BillPriorPaymentModal";
import { BillsList } from "./BillsList";
import { Bill, BillViewModel, BillType, CreditCardAccount, EditFormData, CustomWallet, MonthLog } from "../types/finance";
import { getMonthKey, parseMonthKey } from "../utils/dateHelpers";
import { filterBills, sortBills, groupBillsByHalf, BillSortOption } from "../utils/bills/billListHelpers";
import { PayPeriodFilter } from "./BillsList";
import { exportMonthBillsToCalendar } from "../utils/calendarExport";

const BILL_TYPES = ["All", "Bill", "Subscription", "Loan / Installment", "Credit Card", "Pay-Later"];

interface BillsTableProps {
  activeBills: BillViewModel[];
  jumpToBillId?: string;
  selectedMonth: string;
  onPayAhead?: () => void;
  onConfirmPriorBillPayments?: (billId: string, months: string[]) => void;
  onSaveLoanSchedule?: (billId: string, overrides: Record<string, number>, updatedEndMonth?: string) => boolean;
  logs?: Record<string, MonthLog>;
  onToggleStatus: (bill: BillViewModel, skipWalletMutation?: boolean) => void;
  onAddBill: (bill: { name: string; amount: number; dueDay: string; type: BillType; startMonth: string; endMonth: string; wallet?: string; linkedCreditCardId?: string; monthlyOverrides?: Record<string, number> }) => Bill | null;
  onDeleteBill: (id: string) => void;
  onSaveEdit: (category: "bills", scope?: "monthOnly" | "default") => boolean;
  onResetMonthOverride: (billId: string) => void;
  editingId: string | null;
  setEditingId: React.Dispatch<React.SetStateAction<string | null>>;
  editForm: EditFormData;
  setEditForm: React.Dispatch<React.SetStateAction<EditFormData>>;
  
  customWallets?: CustomWallet[];
  creditCards?: CreditCardAccount[];
  walletLabels?: Record<string, string>;
  defaultWallet?: string;
  highlightOverdue?: boolean;
  onExportMonthCalendar?: (bills: BillViewModel[], monthKey: string) => void;
  onImportNotes?: () => void;
  onExportNotes?: () => void;
}

export const BillsTable: React.FC<BillsTableProps> = React.memo(({
  activeBills, selectedMonth, onPayAhead, jumpToBillId, onToggleStatus, onAddBill, onDeleteBill, onSaveEdit, onResetMonthOverride,
  editingId, setEditingId, editForm, setEditForm, customWallets, creditCards, defaultWallet = "main", highlightOverdue = false,
  onExportMonthCalendar, onConfirmPriorBillPayments, onSaveLoanSchedule, logs, onImportNotes, onExportNotes
}) => {
  const [isAdding, setIsAdding] = useState(false);
  const [newBill, setNewBill] = useState<NewBillForm>({ name: "", amount: "", dueDay: "1", type: "Bill" as BillType, startMonth: selectedMonth, endMonth: selectedMonth, wallet: defaultWallet });
  const [selectedFilter, setSelectedFilter] = useState("All");
  const [hideSettled, setHideSettled] = useState(false);
  const [payPeriod, setPayPeriod] = useState<PayPeriodFilter>("all");
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<BillSortOption>("default");
  const [pendingPriorPayment, setPendingPriorPayment] = useState<{ bill: Bill; month: string } | null>(null);
  const [editScope, setEditScope] = useState<"monthOnly" | "default">("monthOnly");
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setNewBill(p => ({ ...p, startMonth: selectedMonth, endMonth: selectedMonth })); }, [selectedMonth]);
  useEffect(() => { setNewBill(p => ({ ...p, wallet: defaultWallet })); }, [defaultWallet]);
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => { if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) setShowFilterDropdown(false); };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const tableRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!jumpToBillId) return;
    const row = Array.from(tableRef.current?.querySelectorAll<HTMLElement>("[data-commitment-id]") ?? [])
      .find(element => element.dataset.commitmentId === jumpToBillId && element.getClientRects().length > 0);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "center" });
  }, [jumpToBillId]);

  const filteredBills = useMemo(() => filterBills(activeBills, selectedFilter, searchQuery, hideSettled), [activeBills, selectedFilter, searchQuery, hideSettled]);
  const sortedBills = useMemo(() => sortBills(filteredBills, sortBy), [filteredBills, sortBy]);
  const { firstHalfBills, secondHalfBills } = useMemo(() => groupBillsByHalf(sortedBills), [sortedBills]);

  const editingLoan = activeBills.find(bill => bill.id === editingId && bill.type === "Loan / Installment");

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newBill.name.trim();
    const amount = parseFloat(newBill.amount);
    if (!name || !Number.isFinite(amount) || amount <= 0) return;

    const createdBill = onAddBill({
      name,
      amount,
      dueDay: newBill.dueDay,
      type: newBill.type,
      startMonth: newBill.startMonth,
      endMonth: newBill.endMonth,
      wallet: newBill.wallet,
      ...(newBill.type === "Loan / Installment" && newBill.linkedCreditCardId
        ? { linkedCreditCardId: newBill.linkedCreditCardId }
        : {}),
      ...(newBill.type === "Loan / Installment" && newBill.monthlyOverrides && Object.keys(newBill.monthlyOverrides).length > 0
        ? { monthlyOverrides: newBill.monthlyOverrides }
        : {}),
    });
    if (!createdBill) return;
    setNewBill({ name: "", amount: "", dueDay: "1", type: "Bill", startMonth: selectedMonth, endMonth: selectedMonth, wallet: defaultWallet, linkedCreditCardId: "", monthlyOverrides: undefined });
    setIsAdding(false);

    if (createdBill.type === "Loan / Installment" && createdBill.startMonth && parseMonthKey(createdBill.startMonth) <= parseMonthKey(getMonthKey(new Date()))) {
      setPendingPriorPayment({ bill: createdBill, month: getMonthKey(new Date()) });
    }
  };

  const handleStartEdit = (bill: BillViewModel) => {
    setEditingId(bill.id);
    setEditScope("monthOnly");
    setEditForm({ ...bill, monthAmount: bill.amount, baseAmount: bill.baseAmount !== undefined ? bill.baseAmount : bill.amount });
  };

  const handleCancelEdit = () => { setEditingId(null); setEditForm({}); };

  const handleScopeChange = (scope: "monthOnly" | "default") => {
    setEditScope(scope);
    if (scope === "default") setEditForm(prev => ({ ...prev, amount: Object.hasOwn(prev, "baseAmount") ? prev.baseAmount : prev.amount }));
    else setEditForm(prev => ({ ...prev, amount: prev.monthAmount === undefined || prev.monthAmount === "" ? undefined : Number(prev.monthAmount) }));
  };


  return (
    <div ref={tableRef} className="bg-surface border border-border-default rounded-2xl p-4 sm:p-5 shadow-lg">
      <div className="mb-3.5 flex flex-col gap-3">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 data-guide-target="filters" className="min-w-0 text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-2">
              <Calendar size={13} className="shrink-0 text-blue-400" /> {selectedMonth} Commitments
            </h2>
            <p className="mt-0.5 text-[11px] text-muted">Bills, subscriptions, and installments you pay regularly.</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden text-[10px] text-faint font-mono sm:inline">{activeBills.filter(b => b.paid).length}/{activeBills.length} Paid</span>
            {onPayAhead && <button type="button" onClick={onPayAhead} className="min-h-11 rounded-xl bg-fill px-3 text-xs font-semibold text-primary transition hover:bg-fill-strong">Pay ahead</button>}
          </div>
        </div>
        <div role="group" aria-label="Commitment controls" className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto_auto] items-center gap-1 sm:gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search..."
            aria-label="Search commitments"
            className="h-7 min-w-0 w-full px-2.5 rounded-xl border border-border-default bg-inverse/[0.04] text-[11px] text-strong placeholder:text-faint outline-none focus:border-blue-500/50 transition-all"
          />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as BillSortOption)}
            aria-label="Sort commitments"
            className="h-7 min-w-0 w-full px-2 rounded-xl border border-border-default bg-inverse/[0.04] text-[11px] text-muted outline-none focus:border-blue-500/50 cursor-pointer truncate"
          >
            <option value="default">Sort</option>
            <option value="dueSoon">Due Soon</option>
            <option value="dueDate">Due Date</option>
            <option value="amountDesc">Amt: High → Low</option>
            <option value="amountAsc">Amt: Low → High</option>
            <option value="nameAsc">Name: A → Z</option>
            <option value="unpaidFirst">Unpaid First</option>
          </select>
          <div className="relative" ref={dropdownRef}>
            <button aria-label={`Filter commitments: ${selectedFilter}`} aria-expanded={showFilterDropdown} title="Filter commitments" onClick={() => setShowFilterDropdown(prev => !prev)} className={`h-7 px-2.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition ${selectedFilter !== "All" ? "bg-blue-600/20 border-blue-500/50 text-blue-400" : "bg-inverse/[0.04] border-border-default text-muted hover:text-primary"}`}>
              <Filter size={11} className={selectedFilter !== "All" ? "text-blue-400" : "text-muted"} />
              <span className="text-[11px] hidden sm:inline">{selectedFilter === "All" ? "Filter" : selectedFilter}</span>
              <ChevronDown size={10} className={`text-faint transition-transform duration-200 ease-out motion-reduce:transition-none ${showFilterDropdown ? "rotate-180" : ""}`} />
            </button>
            {showFilterDropdown && (
              <div className="ft-dropdown-menu absolute right-0 mt-1.5 w-44 bg-surface-elevated/95 backdrop-blur-xl border border-border-default rounded-xl shadow-2xl p-1 z-30 space-y-0.5">
                {BILL_TYPES.map(type => (
                  <button key={type} onClick={() => { setSelectedFilter(type); setShowFilterDropdown(false); }} className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition flex items-center justify-between ${selectedFilter === type ? "bg-blue-600/20 text-blue-400 font-semibold" : "text-secondary hover:bg-inverse/[0.06]"}`}>
                    <span>{type}</span>{selectedFilter === type && <Check size={11} className="text-blue-400" />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setHideSettled(prev => !prev)}
            aria-label={hideSettled ? "Show paid commitments" : "Hide paid commitments"}
            title={hideSettled ? "Show paid commitments" : "Hide paid commitments"}
            className={`h-7 px-2.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition ${
              hideSettled
                ? "bg-blue-600/20 border-blue-500/50 text-blue-400"
                : "bg-inverse/[0.04] border-border-default text-muted hover:text-primary"
            }`}
          >
            {hideSettled ? <EyeOff size={11} className="text-blue-400" /> : <Eye size={11} className="text-muted" />}
            <span className="text-[11px] hidden sm:inline">{hideSettled ? "Paid Hidden" : "Hide Paid"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (onExportMonthCalendar) {
                onExportMonthCalendar(activeBills, selectedMonth);
              } else {
                exportMonthBillsToCalendar(activeBills, selectedMonth);
              }
            }}
            title="Export all commitments for this month to calendar (.ics)"
            aria-label="Export commitments to calendar"
            className="h-7 px-2.5 rounded-xl border border-border-default bg-inverse/[0.04] text-[11px] text-muted hover:text-blue-400 hover:border-blue-500/50 flex items-center gap-1.5 transition"
          >
            <CalendarPlus size={11} className="text-blue-400" />
            <span className="text-[11px] hidden sm:inline">Export</span>
          </button>
        </div>
      </div>

      {/* Pay-period selector: [ All ] [ 1–15 ] [ 16–31 ] */}
      <div className="flex items-center gap-1 bg-surface-lowest border border-inverse/[0.05] p-1 rounded-xl mb-3.5 max-w-fit">
        <button
          type="button"
          onClick={() => setPayPeriod("all")}
          className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition-all ${
            payPeriod === "all"
              ? "bg-blue-600/20 text-blue-400 shadow-sm"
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
              ? "bg-blue-600/20 text-blue-400 shadow-sm"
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
              ? "bg-blue-600/20 text-blue-400 shadow-sm"
              : "text-faint hover:text-secondary"
          }`}
        >
          16–31
        </button>
      </div>

     {activeBills.length === 0 ? <p className="rounded-xl bg-surface-low px-4 py-5 text-center text-sm text-muted">No commitments scheduled for {selectedMonth}. Add a bill, subscription, or installment to get started.</p> : <BillsList
       filteredBills={sortedBills}
       firstHalfBills={firstHalfBills}
       secondHalfBills={secondHalfBills}
       payPeriod={payPeriod}
       selectedFilter={selectedFilter}
       searchQuery={searchQuery}
       selectedMonth={selectedMonth}
       customWallets={customWallets}
       creditCards={creditCards}
       highlightOverdue={highlightOverdue}
       onToggleStatus={onToggleStatus}
       onEdit={handleStartEdit}
       hideSettled={hideSettled}
     />}

      <div className="mt-3.5 flex flex-col gap-2 sm:flex-row">
        <button data-guide-interactive="open" data-guide-target="add" onClick={() => setIsAdding(true)} className="flex-1 py-3.5 border border-dashed border-inverse/[0.15] hover:border-blue-500/50 hover:bg-blue-500/10 text-muted hover:text-blue-400 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-2">
          <Plus size={15} /> Add New Commitment
        </button>
        {(onImportNotes || onExportNotes) && (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
            {onImportNotes && (
              <button type="button" data-update-target="notes-import" onClick={onImportNotes} aria-label="Import commitments from Notes" className="min-h-11 px-3 py-2.5 border border-subtle bg-fill hover:bg-fill-strong text-primary text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5">
                <FileText size={13} aria-hidden="true" /> Import Notes
              </button>
            )}
            {onExportNotes && (
              <button type="button" onClick={onExportNotes} aria-label="Export commitments to Notes" className="min-h-11 px-3 py-2.5 border border-subtle bg-fill hover:bg-fill-strong text-primary text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5">
                <Share2 size={13} aria-hidden="true" /> Export Notes
              </button>
            )}
          </div>
        )}
      </div>

      {/* EDIT MODAL */}
     {editingId && activeBills.some(b => b.id === editingId) && (
       <BillEditModal
         editingId={editingId}
         activeBills={activeBills}
         selectedMonth={selectedMonth}
         editForm={editForm}
         setEditForm={setEditForm}
         editScope={editScope}
         onScopeChange={handleScopeChange}
         onCancel={handleCancelEdit}
         onReviewPriorPayments={editingLoan && onConfirmPriorBillPayments ? () => {
           handleCancelEdit();
           setPendingPriorPayment({ bill: editingLoan, month: getMonthKey(new Date()) });
         } : undefined}
         onSaveLoanSchedule={onSaveLoanSchedule}
         logs={logs}
         onDeleteBill={onDeleteBill}
         onResetMonthOverride={onResetMonthOverride}
         onSaveEdit={onSaveEdit}
         customWallets={customWallets}
         creditCards={creditCards}
         defaultWallet={defaultWallet}
       />
     )}

     {/* ADD MODAL */}
     {isAdding && (
       <BillAddModal
         newBill={newBill}
         setNewBill={setNewBill}
         customWallets={customWallets}
         creditCards={creditCards}
         onSubmit={handleAddSubmit}
         onCancel={() => setIsAdding(false)}
       />
     )}

      {/* PRIOR PAYMENT PROMPT MODAL */}
      {pendingPriorPayment && (
        <BillPriorPaymentModal
          pendingPriorPayment={pendingPriorPayment}
          setPendingPriorPayment={setPendingPriorPayment}
          onToggleStatus={onToggleStatus}
          onConfirmPriorBillPayments={onConfirmPriorBillPayments}
        />
      )}
    </div>
  );
});
