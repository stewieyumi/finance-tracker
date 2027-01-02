import { GuideButton } from "./ContextGuideControls";
import React from "react";
import { UpcomingBillsCard, type UpcomingBill } from "./UpcomingBillsCard";
import { getMonthKey } from "../utils/dateHelpers";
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
  MonthLog,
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
          onSelectMonth(bill.month);
          setBillJump(previous => ({ id: bill.id, sequence: (previous?.sequence ?? 0) + 1 }));
        }} onViewAll={() => {
          const section = document.getElementById("plan-commitments");
          section?.scrollIntoView({ block: "start" });
          section?.focus({ preventScroll: true });
        }} />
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
