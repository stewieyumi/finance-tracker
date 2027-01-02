import React from "react";
import { Check, Circle, CreditCard, Edit2 } from "lucide-react";
import { BillViewModel, CreditCardAccount, CustomWallet } from "../types/finance";
import { formatMoney } from "../utils/currency";
import { formatDaysRemaining } from "../utils/dateHelpers";
import { LoanProgressBadge } from "./LoanProgressBadge";

interface BillMobileRowProps {
  bill: BillViewModel;
  selectedMonth?: string;
  customWallets?: CustomWallet[];
  creditCards?: CreditCardAccount[];
  highlightOverdue: boolean;
  onToggleStatus: (bill: BillViewModel) => void;
  onEdit: (bill: BillViewModel) => void;
}

export const BillMobileRow: React.FC<BillMobileRowProps> = ({
  bill,
  selectedMonth,
  customWallets,
  creditCards,
  highlightOverdue,
  onToggleStatus,
  onEdit,
}) => {
  const linkedCard = bill.linkedCreditCardId
    ? creditCards?.find(card => card.id === bill.linkedCreditCardId)
    : undefined;
  return (
  <div
    key={bill.id}
    data-commitment-id={bill.id}
    tabIndex={-1}
    data-testid={`bill-mobile-row-${bill.id}`}
    onClick={bill.paid ? undefined : () => onToggleStatus(bill)}
    className={`${bill.paid ? "" : "cursor-pointer"} px-3 py-2.5 transition-colors hover:bg-surface-high ${bill.paid ? "bg-surface-low" : ""} ${
      highlightOverdue && (bill.daysLeft ?? 0) < 0 && !bill.paid
        ? "bg-amber-500/10"
        : ""
    }`}
  >
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1 text-left flex-wrap">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleStatus(bill);
            }}
            aria-label={bill.paid ? `Mark ${bill.name} as pending` : `Mark ${bill.name} as paid`}
            className="shrink-0 min-w-[44px] min-h-[44px] -ml-2 -my-2 flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-full"
          >
            {bill.paid ? (
              <span className="w-5 h-5 rounded-full chip-blue flex items-center justify-center">
                <Check size={11} className="stroke-[3]" />
              </span>
            ) : (
              <span className="w-5 h-5 rounded-full chip-rose flex items-center justify-center">
                <Circle size={7} className="fill-current/40" />
              </span>
            )}
          </button>
          <span className="privacy-blur text-xs font-semibold text-strong truncate">
            {bill.name}
          </span>
          {!bill.paid && bill.targetMonthForDue && selectedMonth && bill.targetMonthForDue !== selectedMonth && (
            <span className="text-[9px] px-1.5 py-0.5 rounded font-medium bg-amber-500/10 text-amber-400 border border-amber-500/30 shrink-0">
              For {bill.targetMonthForDue}
            </span>
          )}
          {bill.isOverridden && (
            <span className="text-[8px] bg-amber-500/10 text-amber-400 border border-amber-500/30 px-1 rounded shrink-0">
              adj
            </span>
          )}
        </div>

        <span
          className={`font-mono text-xs font-bold shrink-0 ${
            bill.paid ? "text-blue-400" : "text-strong"
          }`}
        >
          {formatMoney(bill.amount)}
        </span>
      </div>

      <div className="flex items-start justify-between pl-7 text-[10px] text-muted">
        <div className="flex flex-col gap-1.5 mt-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className={`px-1.5 py-0.5 rounded font-medium ${
                bill.type === "Subscription"
                  ? "chip-purple"
                  : bill.type === "Loan / Installment"
                    ? "chip-amber"
                    : bill.type === "Credit Card"
                      ? "chip-cyan"
                      : bill.type === "Pay-Later"
                        ? "chip-orange"
                        : "chip-blue"
              }`}
            >
              {bill.type}
            </span>

            {bill.wallet && (
              <span className="chip-wallet px-1.5 py-0.5 rounded font-semibold tracking-wider text-[9px] uppercase">
                {customWallets?.find((cw) => cw.id === bill.wallet)?.label ||
                  bill.wallet}
              </span>
            )}

            {linkedCard && (
              <span className={`inline-flex items-center gap-1 ${linkedCard.kind === "pay_later" ? "chip-orange" : "chip-cyan"} px-1.5 py-0.5 rounded text-[9px] font-semibold`}>
                <CreditCard size={9} aria-hidden="true" />
                {linkedCard.label}
              </span>
            )}

            {bill.dueDay && (
              <span className="font-mono">Day {bill.dueDay}</span>
            )}

            {bill.paid ? (
              <span className="px-2 py-0.5 rounded font-semibold tracking-wide chip-emerald">
                Settled
              </span>
            ) : (
              <span
                className={`px-2 py-0.5 rounded font-semibold tracking-wide ${
                  formatDaysRemaining(bill.daysLeft).tone === "urgent"
                    ? "chip-rose animate-pulse"
                    : formatDaysRemaining(bill.daysLeft).tone === "overdue"
                      ? "chip-rose"
                      : formatDaysRemaining(bill.daysLeft).tone === "warning"
                        ? "chip-amber"
                        : "chip-neutral"
                }`}
              >
                {formatDaysRemaining(bill.daysLeft).text}
              </span>
            )}
          </div>

          {bill.type === "Loan / Installment" && (
            <div className="mt-1">
              <LoanProgressBadge
                startMonth={bill.startMonth}
                endMonth={bill.endMonth}
                targetMonthForDue={bill.targetMonthForDue}
                isPaid={bill.paid}
                monthlyAmount={bill.baseAmount}
                totalPaid={bill.totalLoanPaid}
                paidInstallments={bill.paidLoanInstallments}
                remainingScheduled={bill.remainingLoanScheduled}
                historyApproximate={bill.loanHistoryApproximate}
                historyIncomplete={bill.loanHistoryIncomplete}
              />
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEdit(bill);
          }}
          className="mt-1 inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg bg-fill px-2.5 text-xs text-muted transition hover:bg-fill-strong hover:text-primary"
        >
          <Edit2 size={10} aria-hidden="true" />
          Edit
        </button>
      </div>
    </div>
  </div>
  );
};
