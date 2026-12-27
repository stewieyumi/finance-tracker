import React from "react";
import { AlertCircle, Camera, Check, Hourglass, Receipt, X } from "lucide-react";
import { ReceivableViewModel, Shoot } from "../types/finance";
import { formatCompactMoney, formatMoney, getCurrencySymbol } from "../utils/currency";
import { formatOrdinal, formatShortDate } from "../utils/displayHelpers";
import { ReceivablePaymentActions } from "./ReceivablePaymentActions";

interface ReceivableMobileRowProps {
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

export const ReceivableMobileRow: React.FC<ReceivableMobileRowProps> = ({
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
    <div
      key={rec.id}
      data-testid={`receivable-mobile-row-${rec.id}`}
      onClick={rec.collected || rec.needsScheduleReview || rec.amountUnspecified ? undefined : () => onToggleStatus(rec)}
      className={`${rec.collected || rec.needsScheduleReview || rec.amountUnspecified ? "" : "cursor-pointer"} px-3 py-2.5 transition-colors hover:bg-surface-high ${rec.collected ? "bg-surface-low" : ""}`}
    >
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0 flex-1 text-left flex-wrap">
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
              className="shrink-0 min-w-[44px] min-h-[44px] -ml-2 -my-2 flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 rounded-full"
            >
              {rec.collected ? (
                <span className="w-5 h-5 rounded-full chip-emerald flex items-center justify-center">
                  <Check size={11} className="stroke-[3]" />
                </span>
              ) : (
                <span className="w-5 h-5 rounded-full chip-amber flex items-center justify-center">
                  <Hourglass size={9} />
                </span>
              )}
            </button>

            <span className="privacy-blur text-sm font-medium text-strong truncate">
              {rec.name}
            </span>
          </div>

          <div className="text-right shrink-0">
            <span
              className={`text-sm font-semibold tabular-nums ${
                rec.collected ? "text-emerald-400" : "text-strong"
              }`}
            >
              {rec.amountUnspecified ? "—" : formatMoney(isSettledFinalPartial ? received : rec.amount)}
            </span>

            {isSettledFinalPartial ? (
              <div className="text-[9px] text-muted font-mono mt-0.5">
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
              !rec.collected && isBiMonthly && !rec.amountUnspecified && (
                <div className="text-[9px] text-faint font-mono">
                  ({formatCompactMoney(rec.amount / 2)}/payout)
                </div>
              )
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pl-8 text-xs text-muted">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span>{rec.category || "Other"}</span>
            {rec.wallet && (
              <span className="before:mr-1.5 before:content-['·']">{walletLabel || rec.wallet}</span>
            )}

            {isBiMonthly && (
              <span>
                Bi-Monthly (
                {rec.biMonthlyDays && rec.biMonthlyDays.length > 0
                  ? rec.biMonthlyDays.map(formatOrdinal).join(" &")
                  : "15th & 30th"}
                )
              </span>
            )}

            {rec.frequency === "No Specific Date" && (
              <span aria-label={rec.needsScheduleReview ? "Inflow history needs review" : "No specific date"} title={`No specific date · Since ${rec.startMonth}`} className={rec.needsScheduleReview ? "chip-amber rounded px-1.5 py-0.5 text-xs" : "text-muted"}>{rec.needsScheduleReview ? "Inflow history needs review" : "—"}</span>
            )}
            {rec.frequency === "Monthly" && (
              <span>Day {rec.monthlyDay || 15}</span>
            )}

            {(rec.frequency === "Monthly" || rec.frequency === "Bi-monthly") && rec.endMonth && (
              <span className="chip-amber rounded-md px-1.5 py-0.5 text-[10px] font-semibold">
                {rec.endMonth === rec.targetMonthForDue ? "Final month" : `Ends ${rec.endMonth}`}
              </span>
            )}

            {rec.frequency === "By Date" && (
              rec.needsDate || !rec.date ? (
                <span className="chip-amber text-[10px] font-semibold px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                  <AlertCircle size={10} /> Needs Date
                </span>
              ) : (
                <span>{formatShortDate(rec.date)}</span>
              )
            )}

            {linkedShoot && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onJumpToGig?.();
                }}
                title={`View linked gig: ${linkedShoot.title}`}
                className="inline-flex max-w-[190px] items-center gap-1 rounded-md chip-amber px-1.5 py-0.5 text-[10px] font-semibold"
              >
                <Camera size={9} aria-hidden="true" className="shrink-0" />
                <span className="truncate">{linkedShoot.title}</span>
                {linkedShoot.completed && <span className="shrink-0 opacity-80">· Done</span>}
              </button>
            )}
            {rec.linkedExpenseId && (
              <span className="inline-flex items-center gap-1 rounded-md chip-blue px-1.5 py-0.5 text-[10px] font-semibold">
                <Receipt size={9} aria-hidden="true" className="shrink-0" />
                <span>From expense</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <ReceivablePaymentActions
              rec={rec}
              onTogglePaymentPopover={onTogglePaymentPopover}
              onMarkFinalPayDone={onMarkFinalPayDone}
              onEdit={onEdit}
              variant="mobile"
            />
          </div>
        </div>

        {payPopoverId === rec.id && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="mt-2 pt-2 border-t border-strong/60 space-y-2"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {paydayChoice}
              <input
                type="number"
                inputMode="decimal"
                placeholder={`${getCurrencySymbol()} Amount`}
                value={customPayAmount}
                onChange={(e) => onCustomPayAmountChange(e.target.value)}
                className="w-24 bg-surface-input border border-strong rounded px-2 py-1 text-xs text-strong font-mono outline-none"
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCustomPaySubmit(rec);
                }}
                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-semibold whitespace-nowrap"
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
                <X size={12} />
              </button>
            </div>
            {isFinalMonth && onMarkFinalOnAddChange && (
              <label className="flex items-center gap-2 text-xs text-secondary cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={markFinalOnAdd}
                  onChange={(e) => onMarkFinalOnAddChange(e.target.checked)}
                  className="h-4 w-4 rounded border-strong accent-emerald-500 cursor-pointer"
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
                className="w-full min-h-9 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-500 hover:bg-amber-500/20 transition"
              >
                Mark {formatCompactMoney(received)} as final pay done
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
