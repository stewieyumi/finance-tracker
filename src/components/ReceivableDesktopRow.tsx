import React from "react";
import { AlertCircle, Calendar, Camera, Check, CreditCard, Hourglass, Receipt, X } from "lucide-react";
import { ReceivableViewModel, Shoot } from "../types/finance";
import { formatCompactMoney, formatMoney, getCurrencySymbol } from "../utils/currency";
import { formatOrdinal, formatShortDate } from "../utils/displayHelpers";
import { ReceivablePaymentActions } from "./ReceivablePaymentActions";

interface ReceivableDesktopRowProps {
  rec: ReceivableViewModel;
  walletLabel?: string;
  linkedShoot?: Shoot;
  onJumpToGig?: () => void;
  customPayAmount: string;
  markFinalOnAdd?: boolean;
  paydayChoice?: React.ReactNode;
  payPopoverId: string | null;
  onToggleStatus: (rec: ReceivableViewModel) => void;
  onTogglePaymentPopover: (id: string) => void;
  onEdit: (rec: ReceivableViewModel) => void;
  onCustomPayAmountChange: (value: string) => void;
  onMarkFinalOnAddChange?: (checked: boolean) => void;
  onCustomPaySubmit: (rec: ReceivableViewModel) => void;
  onMarkFinalPayDone?: (rec: ReceivableViewModel) => void;
  onClosePaymentPopover: () => void;
}

export const ReceivableDesktopRow: React.FC<ReceivableDesktopRowProps> = ({
  rec,
  walletLabel,
  linkedShoot,
  onJumpToGig,
  customPayAmount,
  markFinalOnAdd = false,
  paydayChoice,
  payPopoverId,
  onToggleStatus,
  onTogglePaymentPopover,
  onEdit,
  onCustomPayAmountChange,
  onMarkFinalOnAddChange,
  onCustomPaySubmit,
  onMarkFinalPayDone,
  onClosePaymentPopover,
}) => {
  const isBiMonthly = rec.frequency === "Bi-monthly";
  const isFinalMonth =
    (rec.frequency === "Monthly" || rec.frequency === "Bi-monthly") &&
    Boolean(rec.endMonth && rec.endMonth === rec.targetMonthForDue);
  const received = rec.amountReceived || 0;
  const isPartial = !rec.collected && received > 0;
  const isSettledFinalPartial = Boolean(rec.collected && rec.settledFinal && received < rec.amount);

  return (
    <tr
      data-testid={`receivable-desktop-row-${rec.id}`}
      onClick={rec.collected || rec.needsScheduleReview || rec.amountUnspecified ? undefined : () => onToggleStatus(rec)}
      className={`group transition-all duration-150 ${rec.collected || rec.needsScheduleReview || rec.amountUnspecified ? "" : "cursor-pointer"} ${
        rec.collected ? "opacity-45" : "hover:bg-inverse/[0.02]"
      }`}
    >
      <td className="py-3 px-4 whitespace-nowrap">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleStatus(rec);
          }}
          disabled={rec.needsScheduleReview || rec.amountUnspecified}
          aria-label={
            rec.collected
              ? `Undo received payment for ${rec.name}`
              : isBiMonthly
                    ? rec.amountReceived > 0 ? `Settle remaining payment for ${rec.name}` : `Record first payday for ${rec.name}`
                    : `Mark ${rec.name} as received`
          }
          className="flex items-center gap-1.5 focus:outline-none"
        >
          {rec.collected ? (
            <span className="flex items-center justify-center gap-1 w-[82px] text-[10px] font-semibold chip-emerald px-2 py-0.5 rounded-lg">
              <Check size={10} className="stroke-[3]" /> Received
            </span>
          ) : isPartial ? (
            <span className="flex items-center justify-center gap-1 w-[82px] text-[10px] font-semibold chip-cyan px-2 py-0.5 rounded-lg">
              <CreditCard size={9} /> Partial
            </span>
          ) : (
            <span className="flex items-center justify-center gap-1 w-[82px] text-[10px] font-medium chip-amber px-2 py-0.5 rounded-lg">
              <Hourglass size={8} /> Pending
            </span>
          )}
        </button>
      </td>

      <td className="py-3 px-4 text-primary font-medium">
        <div className="min-w-0">
          <span className="privacy-blur block text-left font-semibold truncate">
            {rec.name}
          </span>
          {linkedShoot && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onJumpToGig?.();
              }}
              title={`View linked gig: ${linkedShoot.title}`}
              className="mt-1 inline-flex max-w-full items-center gap-1 rounded-md chip-amber px-1.5 py-0.5 text-[10px] font-medium transition hover:brightness-110"
            >
              <Camera size={9} aria-hidden="true" className="shrink-0" />
              <span className="truncate">{linkedShoot.title}</span>
              {linkedShoot.completed && <span className="shrink-0 opacity-80">· Done</span>}
            </button>
          )}
          {rec.linkedExpenseId && (
            <span className="mt-1 inline-flex items-center gap-1 rounded-md chip-blue px-1.5 py-0.5 text-[10px] font-medium">
              <Receipt size={9} aria-hidden="true" className="shrink-0" />
              <span>From expense</span>
            </span>
          )}
        </div>
      </td>

      <td
        className={`py-2.5 px-3 text-right font-mono font-semibold whitespace-nowrap ${
          rec.collected ? "text-emerald-400" : "text-strong"
        }`}
      >
        <div>
          <div>
            {rec.amountUnspecified ? "—" : formatMoney(isSettledFinalPartial ? received : rec.amount)}
          </div>
          {isSettledFinalPartial ? (
            <div className="text-[9px] text-muted font-mono font-normal mt-0.5">
              Final pay (of {formatMoney(rec.amount)})
            </div>
          ) : isPartial ? (
            <div className="space-y-0.5 mt-0.5">
              <div className="text-[10px] text-emerald-400 font-mono font-medium">
                {formatMoney(received)} received
              </div>
              <div className="text-[9px] text-muted font-mono">
                {formatMoney(rec.amount - received)} remaining
              </div>
            </div>
          ) : (
            isBiMonthly && !rec.collected && !rec.amountUnspecified && (
              <div className="text-[9px] text-faint font-mono font-normal">
                {formatCompactMoney(rec.amount / 2)}/payout
              </div>
            )
          )}
        </div>
      </td>

      <td className="py-3 px-4 text-center whitespace-nowrap">
        <div className="flex flex-col items-center gap-1">
          <span
            className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
              rec.category === "Salary"
                ? "chip-cyan"
                : rec.category === "Shoot"
                  ? "chip-amber"
                  : rec.category === "Edit"
                    ? "chip-purple"
                    : "chip-neutral"
            }`}
          >
            {rec.category || "Other"}
          </span>
          {rec.wallet && (
            <span className="chip-wallet px-1.5 py-0.5 rounded font-semibold tracking-wider text-[9px] uppercase">
              {walletLabel || rec.wallet}
            </span>
          )}
        </div>
      </td>

      <td className="py-3 px-4 text-center">
        <div className="text-secondary text-xs min-w-0 break-words leading-tight">
          {rec.frequency === "Bi-monthly" && (
            <span className="text-secondary font-medium text-[11px]">
              Bi-Monthly (
              {rec.biMonthlyDays && rec.biMonthlyDays.length > 0
                ? rec.biMonthlyDays.map(formatOrdinal).join(" & ")
                : "15th & 30th"}
              )
            </span>
          )}
          {rec.frequency === "No Specific Date" && (
            <span aria-label={rec.needsScheduleReview ? "Inflow history needs review" : "No specific date"} title={`No specific date · Since ${rec.startMonth}`} className={rec.needsScheduleReview ? "chip-amber rounded px-1.5 py-0.5 text-xs" : "text-muted"}>{rec.needsScheduleReview ? "Inflow history needs review" : "—"}</span>
          )}
          {rec.frequency === "Monthly" && (
            <span className="text-muted text-[11px]">
              Monthly • Day {rec.monthlyDay || 15}
            </span>
          )}
          {(rec.frequency === "Monthly" || rec.frequency === "Bi-monthly") && rec.endMonth && (
            <div className="mt-1">
              <span className="chip-amber inline-block rounded-md px-1.5 py-0.5 text-[10px] font-semibold">
                {rec.endMonth === rec.targetMonthForDue ? "Final month" : `Ends ${rec.endMonth}`}
              </span>
            </div>
          )}
          {rec.frequency === "By Date" &&
            (rec.needsDate || !rec.date ? (
              <span className="chip-amber text-[10px] font-semibold px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                <AlertCircle size={10} /> Needs Date
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-secondary font-mono text-[11px]">
                <Calendar size={10} className="text-faint" />
                {formatShortDate(rec.date)}
              </span>
            ))}
        </div>
      </td>

      <td className="py-3 px-4 text-right relative min-w-[150px]">
        <div className="flex flex-nowrap items-center gap-1 justify-end whitespace-nowrap">
          <ReceivablePaymentActions
            rec={rec}
            onTogglePaymentPopover={onTogglePaymentPopover}
            onMarkFinalPayDone={onMarkFinalPayDone}
            onEdit={onEdit}
            variant="desktop"
          />
        </div>

        {payPopoverId === rec.id && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-3 top-9 z-20 bg-surface-elevated border border-border-default rounded-xl p-2 shadow-2xl space-y-1.5 min-w-[195px]"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {paydayChoice}
              <input
                type="number"
                inputMode="decimal"
                placeholder={`+${getCurrencySymbol()}`}
                value={customPayAmount}
                onChange={(e) => onCustomPayAmountChange(e.target.value)}
                className="w-20 bg-surface-input border border-strong rounded px-1.5 py-0.5 text-xs text-strong font-mono outline-none text-right"
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCustomPaySubmit(rec);
                }}
                className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-[10px] font-medium whitespace-nowrap"
              >
                {isFinalMonth && markFinalOnAdd ? "Add & Done" : "Add"}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClosePaymentPopover();
                }}
                aria-label="Close payment popover"
                className="p-1 text-muted hover:text-strong ml-auto"
              >
                <X size={11} />
              </button>
            </div>
            {isFinalMonth && onMarkFinalOnAddChange && (
              <label className="flex items-center gap-1.5 text-[11px] text-secondary cursor-pointer select-none pt-1 border-t border-border-subtle">
                <input
                  type="checkbox"
                  checked={markFinalOnAdd}
                  onChange={(e) => onMarkFinalOnAddChange(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-strong accent-emerald-500 cursor-pointer"
                />
                <span>Mark done (final pay)</span>
              </label>
            )}
            {isFinalMonth && isPartial && onMarkFinalPayDone && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onMarkFinalPayDone(rec);
                }}
                className="w-full rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[10px] font-semibold text-amber-500 hover:bg-amber-500/20 transition text-center"
              >
                Mark {formatCompactMoney(received)} as final pay done
              </button>
            )}
          </div>
        )}
      </td>
    </tr>
  );
};
