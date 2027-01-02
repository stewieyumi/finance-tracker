import { GuideButton } from "./ContextGuideControls";
import React, { useMemo, useState } from "react";
import { ArrowRight, ArrowRightLeft, CreditCard } from "lucide-react";
import { UpcomingBillsCard, type UpcomingBill } from "./UpcomingBillsCard";
import { getMonthKey } from "../utils/dateHelpers";
import { formatMoney } from "../utils/currency";
import { computeCreditCardTotals, type CreditCardSummary } from "../utils/creditCards";
import { CreditCardPayModal } from "./CreditCardsSection";
import { BillsTable } from "./BillsTable";
import { ReceivablesTable } from "./ReceivablesTable";
import { ShootsTable } from "./ShootsTable";
import { ErrorBoundary } from "./ErrorBoundary";
import type { NotesImportMode } from "../utils/notesImport";
import type { NotesExportSection } from "../utils/notesExport";
import {
  Bill,
  BillViewModel,
  BillType,
  Receivable,
  ReceivableViewModel,
  ReceivableCategory,
  ReceivableFrequency,
  Shoot,
  ShootCategory,
  ShootStatus,
  EditFormData,
  CreditCardAccount,
  CustomWallet,
  FinanceTransitionCommitter,
  MonthLog,
  UnifiedFinanceData,
} from "../types/finance";
import type { LinkedInflowDraft } from "../hooks/useShootActions";

type OpsTab = "bills" | "inflows" | "gigs";

interface OperationsTabProps {
  opsTab: OpsTab;
  setOpsTab: React.Dispatch<React.SetStateAction<OpsTab>>;
  activeBills: BillViewModel[];
  upcomingBills: UpcomingBill[];
  activeReceivables: ReceivableViewModel[];
  activeShoots: Shoot[];
  allShoots?: Shoot[];
  allReceivables?: Receivable[];
  selectedMonth: string;
  onSelectMonth: (month: string) => void;
  onPayAhead?: () => void;

  onConfirmPriorBillPayments?: (billId: string, months: string[]) => void;
  onSaveLoanSchedule?: (billId: string, overrides: Record<string, number>, updatedEndMonth?: string) => boolean;
  logs?: Record<string, MonthLog>;
  onToggleBillStatus: (bill: BillViewModel, skipWalletMutation?: boolean) => void;
  onAddBill: (bill: {
    name: string;
    amount: number;
    dueDay: string;
    type: BillType;
    startMonth: string;
    endMonth: string;
    wallet?: string;
    linkedCreditCardId?: string;
    monthlyOverrides?: Record<string, number>;
  }) => Bill | null;
  onDeleteBill: (id: string) => void;
  onSaveBillEdit: (
    category: "bills",
    scope?: "monthOnly" | "default"
  ) => boolean;
  onResetMonthOverride: (billId: string) => void;

  onToggleReceivableStatus: (rec: ReceivableViewModel) => void;
  onAddPayment: (rec: ReceivableViewModel, amount: number, paydayDay?: number, markAsFinal?: boolean) => void;
  onMarkFinalPayDone?: (rec: ReceivableViewModel) => void;
  onLinkReceivableToShoot?: (receivableId: string, shootId: string | undefined) => void;
  onAddReceivable: (rec: {
    name: string;
    amount: number;
    amountUnspecified?: boolean;
    category: ReceivableCategory;
    frequency: ReceivableFrequency;
    biMonthlyDays?: number[];
    monthlyDay?: number;
    date?: string;
    wallet?: string;
    linkedShootId?: string;
  }) => void;
  onDeleteReceivable: (id: string) => void;
  onSaveReceivableEdit: () => void;

  calendarSync?: React.ReactNode;
  canSyncNotion?: boolean;
  onChangeShootStatus?: (id: string, status: ShootStatus) => void;
  onToggleShootCompletion: (id: string) => void;
  onAddShoot: (shoot: {
    title: string;
    date: string;
    category: ShootCategory;
    status: ShootStatus;
    linkedInflow?: LinkedInflowDraft;
  }) => void;
  onDeleteShoot: (id: string) => void;
  onSaveShootEdit: () => void;

  editingId: string | null;
  setEditingId: React.Dispatch<React.SetStateAction<string | null>>;
  editForm: EditFormData;
  setEditForm: React.Dispatch<React.SetStateAction<EditFormData>>;

  customWallets?: CustomWallet[];
  creditCards?: CreditCardAccount[];
  globalData?: UnifiedFinanceData;
  setGlobalData?: React.Dispatch<React.SetStateAction<UnifiedFinanceData>>;
  commitTransition?: FinanceTransitionCommitter;
  showToast?: (msg: string) => void;
  onNavigateToWallets?: () => void;
  defaultWallet?: string;
  inflowsLabel?: string;
  inflowCategories?: string[];
  gigsLabel?: string;
  gigCategories?: string[];
  highlightOverdue?: boolean;
  onImportNotes?: (mode?: NotesImportMode) => void;
  onExportNotes?: (section?: NotesExportSection) => void;
}

export const OperationsTab: React.FC<OperationsTabProps> = ({
  opsTab,
  setOpsTab,
  activeBills,
  upcomingBills,
  activeReceivables,
  activeShoots,
  allShoots,
  allReceivables,
  selectedMonth,
  onSelectMonth,
  onPayAhead,

  onToggleBillStatus,
  onConfirmPriorBillPayments,
  onSaveLoanSchedule,
  logs,
  onAddBill,
  onDeleteBill,
  onSaveBillEdit,
  onResetMonthOverride,

  onToggleReceivableStatus,
  onAddPayment,
  onMarkFinalPayDone,
  onLinkReceivableToShoot,
  onAddReceivable,
  onDeleteReceivable,
  onSaveReceivableEdit,

  calendarSync,
  canSyncNotion,
  onChangeShootStatus,
  onToggleShootCompletion,
  onAddShoot,
  onDeleteShoot,
  onSaveShootEdit,

  editingId,
  setEditingId,
  editForm,
  setEditForm,

  customWallets,
  creditCards,
  globalData,
  setGlobalData,
  commitTransition,
  showToast,
  onNavigateToWallets,
  defaultWallet,
  inflowsLabel,
  inflowCategories,
  gigsLabel,
  gigCategories,
  highlightOverdue,
  onImportNotes,
  onExportNotes,
}) => {
  const [billJump, setBillJump] = React.useState<{ id: string; sequence: number }>();
  const [currentMonth] = React.useState(() => getMonthKey(new Date()));
  const [payingCardSummary, setPayingCardSummary] = useState<CreditCardSummary | null>(null);
  const cardStatements = useMemo(() => {
    if (!globalData) return [];
    return computeCreditCardTotals(globalData, selectedMonth).cards.filter(
      summary => summary.balanceOwed > 0 || summary.linkedMonthInstallmentDue > 0
    );
  }, [globalData, selectedMonth]);

  return (
    <div
      data-guide-screen={`operations-${opsTab}`} id="operations-section"
      className="space-y-4 sm:space-y-5 animate-in fade-in zoom-in-95 duration-400 ease-out"
    >
      <GuideButton screen={`operations-${opsTab}`} name={opsTab === "bills" ? "Commitments" : opsTab === "inflows" ? "Inflows" : "Gigs and tasks"} inPageHeader />
      <nav data-guide-target="sections" aria-label="Bills & Income sections" className="grid grid-cols-3 gap-1 rounded-xl bg-fill p-1">
        {([
          ["bills", "Commitments"],
          ["inflows", "Inflows"],
          ["gigs", "Gigs & Tasks"],
        ] as const).map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            aria-pressed={opsTab === tab}
            onClick={() => setOpsTab(tab)}
            className={`min-h-11 rounded-lg px-1 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-blue-500 ${opsTab === tab
              ? "bg-surface-elevated text-strong shadow-sm"
              : "text-muted hover:bg-fill-strong hover:text-primary"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {opsTab === "bills" && selectedMonth === currentMonth && (
        <UpcomingBillsCard bills={upcomingBills} onSelect={bill => {
          if (bill.isCreditCard) {
            onNavigateToWallets?.();
            return;
          }
          onSelectMonth(bill.month);
          setBillJump(previous => ({ id: bill.id, sequence: (previous?.sequence ?? 0) + 1 }));
        }} onViewAll={() => {
          const section = document.getElementById("plan-commitments");
          section?.scrollIntoView({ block: "start" });
          section?.focus({ preventScroll: true });
        }} />
      )}

      {opsTab === "bills" && cardStatements.length > 0 && (
        <section aria-label="Cards and Pay-Later statements" className="rounded-2xl border border-subtle bg-surface p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CreditCard size={14} className="shrink-0 text-blue-400" aria-hidden="true" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-primary truncate">
                {cardStatements.every(item => item.card.kind === "pay_later")
                  ? "Pay-Later Statements"
                  : cardStatements.every(item => item.card.kind === "credit_card")
                    ? "Credit Card Statements"
                    : "Cards & Pay-Later"}
              </h2>
            </div>
            {onNavigateToWallets && (
              <button
                type="button"
                onClick={onNavigateToWallets}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-400 hover:text-blue-300 transition shrink-0"
              >
                Wallets <ArrowRight size={11} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="divide-y divide-subtle rounded-xl bg-surface-low overflow-hidden">
            {cardStatements.map(summary => {
              const { card } = summary;
              const dueSoon = summary.dueSchedule && summary.currentBillDue > 0 && summary.dueSchedule.daysUntilDue <= 7;
              return (
                <div key={card.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="privacy-blur font-semibold text-strong truncate">{card.label}</span>
                      {dueSoon && summary.dueSchedule && (
                        <span className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold ${summary.dueSchedule.daysUntilDue === 0 ? "chip-rose" : "chip-amber"}`}>
                          {summary.dueSchedule.daysUntilDue === 0 ? "Due today" : `Due in ${summary.dueSchedule.daysUntilDue}d`}
                        </span>
                      )}
                      {!dueSoon && card.dueDay && (
                        <span className="font-mono text-[10px] text-faint">Day {card.dueDay}</span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {summary.balanceOwed > 0 && summary.linkedMonthInstallmentDue > 0 ? (
                        <>
                          Swipes <span className="privacy-blur font-mono text-primary">{formatMoney(summary.currentBillDue)}</span>
                          {" + "}Installment <span className="privacy-blur font-mono text-primary">{formatMoney(summary.linkedMonthInstallmentDue)}</span>
                          {" = "}<span className="privacy-blur font-mono font-semibold text-strong">{formatMoney(summary.combinedMonthStatement)}</span>
                        </>
                      ) : summary.statementCycle && summary.balanceOwed > 0 ? (
                        <>
                          Due now <span className="privacy-blur font-mono font-semibold text-primary">{formatMoney(summary.statementCycle.dueThisCycle)}</span>
                          {summary.statementCycle.nextCycle > 0 && (
                            <> · Next cycle <span className="privacy-blur font-mono">{formatMoney(summary.statementCycle.nextCycle)}</span></>
                          )}
                        </>
                      ) : summary.balanceOwed > 0 ? (
                        <>Balance owed <span className="privacy-blur font-mono font-semibold text-primary">{formatMoney(summary.balanceOwed)}</span></>
                      ) : (
                        <>Installment <span className="privacy-blur font-mono font-semibold text-primary">{formatMoney(summary.linkedMonthInstallmentDue)}</span> (settle in list below)</>
                      )}
                    </p>
                  </div>
                  {summary.balanceOwed > 0 && globalData && setGlobalData ? (
                    <button
                      type="button"
                      onClick={() => setPayingCardSummary(summary)}
                      className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white transition hover:bg-blue-500"
                    >
                      <ArrowRightLeft size={12} aria-hidden="true" /> {card.kind === "pay_later" ? "Pay Balance" : "Pay Card"}
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
          {payingCardSummary && globalData && setGlobalData && (
            <CreditCardPayModal
              summary={payingCardSummary}
              globalData={globalData}
              setGlobalData={setGlobalData}
              commitTransition={commitTransition}
              showToast={showToast}
              onClose={() => setPayingCardSummary(null)}
            />
          )}
        </section>
      )}

      {opsTab === "bills" && (
        <div id="plan-commitments" tabIndex={-1} className="scroll-mt-4 animate-in fade-in zoom-in-95 duration-300 ease-out">
          <ErrorBoundary>
            <BillsTable
              key={billJump?.sequence ?? 0}
              jumpToBillId={billJump?.id}
              activeBills={activeBills}
              onPayAhead={onPayAhead}
              selectedMonth={selectedMonth}
              onToggleStatus={onToggleBillStatus}
              onConfirmPriorBillPayments={onConfirmPriorBillPayments}
              onSaveLoanSchedule={onSaveLoanSchedule}
              logs={logs}
              onAddBill={onAddBill}
              onDeleteBill={onDeleteBill}
              onSaveEdit={onSaveBillEdit}
              onResetMonthOverride={onResetMonthOverride}
              editingId={editingId}
              setEditingId={setEditingId}
              editForm={editForm}
              setEditForm={setEditForm}
              customWallets={customWallets}
              creditCards={creditCards}
              defaultWallet={defaultWallet}
              highlightOverdue={highlightOverdue}
              onImportNotes={onImportNotes ? () => onImportNotes("bills") : undefined}
              onExportNotes={onExportNotes ? () => onExportNotes("bills") : undefined}
            />
          </ErrorBoundary>
        </div>
      )}

      {opsTab === "inflows" && (
        <div className="animate-in fade-in zoom-in-95 duration-300 ease-out">
          <ErrorBoundary>
            <ReceivablesTable
              inflowsLabel={inflowsLabel}
              inflowCategories={inflowCategories}
              defaultWallet={defaultWallet}
              customWallets={customWallets}
              activeReceivables={activeReceivables}
              availableShoots={allShoots ?? activeShoots}
              onJumpToGig={() => setOpsTab("gigs")}
              selectedMonth={selectedMonth}
              onToggleStatus={onToggleReceivableStatus}
              onAddPayment={onAddPayment}
              onMarkFinalPayDone={onMarkFinalPayDone}
              onAddReceivable={onAddReceivable}
              onDeleteReceivable={onDeleteReceivable}
              onSaveEdit={() => onSaveReceivableEdit()}
              editingId={editingId}
              setEditingId={setEditingId}
              editForm={editForm}
              setEditForm={setEditForm}
              logs={logs}
              onImportNotes={onImportNotes ? () => onImportNotes("inflows") : undefined}
              onExportNotes={onExportNotes ? () => onExportNotes("inflows") : undefined}
            />
          </ErrorBoundary>
        </div>
      )}

      {opsTab === "gigs" && (
        <div className="animate-in fade-in zoom-in-95 duration-300 ease-out">
          <ErrorBoundary>
            <ShootsTable
              calendarSync={calendarSync}
              canSyncNotion={canSyncNotion}
              onChangeStatus={onChangeShootStatus}
              gigsLabel={gigsLabel}
              gigCategories={gigCategories}
              activeReceivables={activeReceivables}
              allReceivables={allReceivables}
              customWallets={customWallets}
              defaultWallet={defaultWallet}
              onLinkReceivableToShoot={onLinkReceivableToShoot}
              onAddReceivable={onAddReceivable}
              onJumpToInflows={() => setOpsTab("inflows")}
              activeShoots={activeShoots}
              selectedMonth={selectedMonth}
              onToggleCompletion={onToggleShootCompletion}
              onAddShoot={onAddShoot}
              onDeleteShoot={onDeleteShoot}
              onSaveEdit={() => onSaveShootEdit()}
              editingId={editingId}
              setEditingId={setEditingId}
              editForm={editForm}
              setEditForm={setEditForm}
              onImportNotes={onImportNotes ? () => onImportNotes("gigs") : undefined}
              onExportNotes={onExportNotes ? () => onExportNotes("gigs") : undefined}
            />
          </ErrorBoundary>
        </div>
      )}
    </div>
  );
};
