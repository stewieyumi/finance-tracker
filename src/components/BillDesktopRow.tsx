import React from "react";
import { Check, Circle, CreditCard, Edit2 } from "lucide-react";
import { BillViewModel, CreditCardAccount, CustomWallet } from "../types/finance";
import { formatMoney } from "../utils/currency";
import { formatDaysRemaining } from "../utils/dateHelpers";
import { LoanProgressBadge } from "./LoanProgressBadge";

interface BillDesktopRowProps {
  bill: BillViewModel;
  selectedMonth: string;
  customWallets?: CustomWallet[];
  creditCards?: CreditCardAccount[];
  highlightOverdue: boolean;
  onToggleStatus: (bill: BillViewModel) => void;
  onEdit: (bill: BillViewModel) => void;
}

export const BillDesktopRow: React.FC<BillDesktopRowProps> = ({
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
    <tr key={bill.id} data-commitment-id={bill.id} tabIndex={-1} onClick={bill.paid ? undefined : () => onToggleStatus(bill)} className={`group transition-all duration-150 ${bill.paid ? "" : "cursor-pointer"} ${bill.paid ? "opacity-40 hover:opacity-70" : "hover:bg-inverse/[0.02]"} ${highlightOverdue && (bill.daysLeft ?? 0) < 0 && !bill.paid ? 'bg-amber-500/10' : ''}`}>
      <td className="py-2.5 px-2 align-top pt-3">
        <button type="button" onClick={(e) => { e.stopPropagation(); onToggleStatus(bill); }} aria-label={bill.paid ? `Mark ${bill.name} as pending` : `Mark ${bill.name} as paid`} className="flex items-center gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg">
          {bill.paid ? <span className="flex items-center justify-center gap-1 w-[85px] text-[11px] font-semibold chip-blue px-2 py-1 rounded-lg transition-all"><Check size={11} className="stroke-[3]" /> Paid</span> : <span className="flex items-center justify-center gap-1 w-[85px] text-[11px] font-medium chip-rose px-2 py-1 rounded-lg transition-all"><Circle size={9} className="fill-current/20" /> Pending</span>}
        </button>
      </td>
      <td className="py-2.5 px-2 align-top pt-3 text-primary truncate font-medium">
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="privacy-blur font-semibold">{bill.name}</span>
            {!bill.paid && bill.targetMonthForDue && bill.targetMonthForDue !== selectedMonth && (
              <span className="text-[9px] px-1.5 py-0.5 rounded font-medium bg-amber-500/10 text-amber-400 border border-amber-500/30">
                For {bill.targetMonthForDue}
              </span>
            )}
          </div>
          {bill.isOverridden && <span className="text-[9px] font-mono text-amber-400 flex items-center gap-1">• {selectedMonth.split(" ")[0]} bill adjusted</span>}
        </div>
      </td>
      <td className={`py-2.5 px-2 align-top pt-3 text-right font-mono font-semibold ${bill.paid ? "text-blue-400" : "text-strong"}`}>
        {formatMoney(bill.amount)}
      </td>
      <td className="py-2.5 px-2 align-top text-muted text-[11px]">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${bill.type === "Subscription" ? "chip-purple" : bill.type === "Loan / Installment" ? "chip-amber" : bill.type === "Credit Card" ? "chip-cyan" : bill.type === "Pay-Later" ? "chip-orange" : "chip-blue"}`}>{bill.type}</span>
            {bill.wallet && <span className="chip-wallet px-1.5 py-0.5 rounded font-semibold tracking-wider text-[9px] uppercase">{customWallets?.find(cw => cw.id === bill.wallet)?.label || bill.wallet}</span>}
            {linkedCard && <span className={`inline-flex items-center gap-1 ${linkedCard.kind === "pay_later" ? "chip-orange" : "chip-cyan"} px-1.5 py-0.5 rounded text-[9px] font-semibold`}><CreditCard size={9} aria-hidden="true" />{linkedCard.label}</span>}
            {bill.dueDay && <span className="text-[11px] text-muted font-mono">Day {bill.dueDay}</span>}
            {bill.paid ? (
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold tracking-wide chip-emerald">Settled</span>
            ) : (
              <span className={`px-2 py-0.5 rounded text-[11px] font-semibold tracking-wide ${formatDaysRemaining(bill.daysLeft).tone === "urgent" ? "chip-rose animate-pulse" : formatDaysRemaining(bill.daysLeft).tone === "overdue" ? "chip-rose" : formatDaysRemaining(bill.daysLeft).tone === "warning" ? "chip-amber" : "chip-neutral"}`}>{formatDaysRemaining(bill.daysLeft).text}</span>
            )}
          </div>
          {bill.type === "Loan / Installment" && <div className="mt-1"><LoanProgressBadge startMonth={bill.startMonth} endMonth={bill.endMonth} targetMonthForDue={bill.targetMonthForDue} isPaid={bill.paid} monthlyAmount={bill.baseAmount} totalPaid={bill.totalLoanPaid} paidInstallments={bill.paidLoanInstallments} remainingScheduled={bill.remainingLoanScheduled} historyApproximate={bill.loanHistoryApproximate} historyIncomplete={bill.loanHistoryIncomplete} /></div>}
        </div>
      </td>
      <td className="py-2.5 px-2 align-top text-center whitespace-nowrap pt-2">
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onEdit(bill); }}
          className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-fill px-2.5 text-xs text-muted transition hover:bg-fill-strong hover:text-primary"
        >
          <Edit2 size={10} aria-hidden="true" />
          Edit
        </button>
      </td>
    </tr>
  );
};
