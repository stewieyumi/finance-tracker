import React from "react";
import { Check, Edit2 } from "lucide-react";
import { ReceivableViewModel } from "../types/finance";
import { getCurrencySymbol } from "../utils/currency";

interface ReceivablePaymentActionsProps {
  rec: ReceivableViewModel;
  onTogglePaymentPopover: (recId: string) => void;
  onMarkFinalPayDone?: (rec: ReceivableViewModel) => void;
  onEdit: (rec: ReceivableViewModel) => void;
  variant: "mobile" | "desktop";
}

export const ReceivablePaymentActions: React.FC<ReceivablePaymentActionsProps> = ({
  rec,
  onTogglePaymentPopover,
  onMarkFinalPayDone,
  onEdit,
  variant,
}) => {
  const isMobile = variant === "mobile";
  const isFinalMonth =
    (rec.frequency === "Monthly" || rec.frequency === "Bi-monthly") &&
    Boolean(rec.endMonth && rec.endMonth === rec.targetMonthForDue);
  const canMarkPartialFinalDone =
    !rec.collected &&
    !rec.needsScheduleReview &&
    !rec.amountUnspecified &&
    rec.amountReceived > 0 &&
    isFinalMonth &&
    Boolean(onMarkFinalPayDone);

  return (
    <>
      {!rec.collected && !rec.needsScheduleReview && !rec.amountUnspecified && (
        <>
          {canMarkPartialFinalDone && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onMarkFinalPayDone?.(rec);
              }}
              aria-label={`Mark ${rec.name} final pay done`}
              title="Mark final pay done with recorded amount"
              className={
                isMobile
                  ? "min-h-10 whitespace-nowrap shrink-0 rounded-lg px-2.5 chip-amber text-xs font-semibold inline-flex items-center gap-1"
                  : "whitespace-nowrap shrink-0 px-1.5 py-0.5 text-[10px] font-semibold chip-amber rounded transition inline-flex items-center gap-0.5"
              }
            >
              <Check size={10} className="stroke-[3]" />
              Done
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTogglePaymentPopover(rec.id);
            }}
            title={isMobile ? undefined : "Add custom payment"}
            className={
              isMobile
                ? "min-h-10 min-w-10 whitespace-nowrap shrink-0 rounded-lg px-2 chip-emerald text-xs font-semibold"
                : "whitespace-nowrap shrink-0 px-1.5 py-0.5 text-[10px] font-mono chip-emerald rounded transition"
            }
          >
            +{getCurrencySymbol()}
          </button>
        </>
      )}

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onEdit(rec);
        }}
        className={
          isMobile
            ? "min-h-10 min-w-10 whitespace-nowrap shrink-0 rounded-lg bg-fill px-2 text-xs text-muted hover:bg-fill-strong hover:text-primary"
            : "whitespace-nowrap shrink-0 px-2 py-1 text-muted hover:text-amber-300 hover:bg-inverse/[0.05] rounded-md text-[11px] flex items-center transition"
        }
      >
        {!isMobile && <Edit2 size={10} className="mr-1" />}
        Edit
      </button>
    </>
  );
};
