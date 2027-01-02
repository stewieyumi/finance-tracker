import { GuideButton } from "./ContextGuideControls";
import { readInflowIncome } from "../utils/inflowIncome";
import { InflowIncomeNotes } from "./InflowIncomeNotes";
import React, { useState, useMemo, useEffect, useRef } from "react";
import { X, Calendar, ChevronDown, Check, Sparkles, ArrowRight } from "lucide-react";
import { MONTH_LIST, YEAR_LIST } from "../constants/config";
import { parseMonthKey, parseDateKey, getMonthKey } from "../utils/dateHelpers";
import { UnifiedFinanceData } from "../types/finance";
import { formatMoney } from "../utils/currency";
import { buildYearlyRecap, resolveYearRecapAvailability } from "../utils/monthlyRecap";
import { deferredScreen } from "./ui/deferredScreen";
import { Modal } from "./ui/Modal";

const MonthlyRecapModal = deferredScreen(() => import("./MonthlyRecapModal")
  .then(module => ({ default: module.MonthlyRecapModal })), "Year Recap");
const YearWrappedStoryModal = deferredScreen(() => import("./YearWrappedStoryModal")
  .then(module => ({ default: module.YearWrappedStoryModal })), "Year Wrapped");

interface YearlyOverviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  globalData: UnifiedFinanceData;
  selectedYear?: string;
}

export const YearlyOverviewModal: React.FC<YearlyOverviewModalProps> = ({
  isOpen,
  onClose,
  globalData,
  selectedYear = "2026"
}) => {
  const [yearOverride, setYearOverride] = useState<{ base: string; value: string } | null>(null);
  const activeYear = yearOverride?.base === selectedYear ? yearOverride.value : selectedYear;
  const setActiveYear = (value: string) => setYearOverride({ base: selectedYear, value });
  const [referenceDate] = useState(() => new Date());
  const [fallbackStartMonth] = useState(() => getMonthKey(new Date()));
  const [showYearDropdown, setShowYearDropdown] = useState(false);
  const [showFullYearRecap, setShowFullYearRecap] = useState(false);
  const [showWrappedStory, setShowWrappedStory] = useState(false);
  const yearDropdownRef = useRef<HTMLDivElement>(null);

  const yearRecapAvailability = resolveYearRecapAvailability(activeYear, referenceDate);
  const isDecemberWrappedSeason =
    Number(activeYear) === referenceDate.getFullYear() && referenceDate.getMonth() === 11;
  const yearlyRecap = useMemo(
    () => buildYearlyRecap(globalData, activeYear, { referenceDate, allowYearToDate: true }),
    [globalData, activeYear, referenceDate]
  );

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (yearDropdownRef.current && !yearDropdownRef.current.contains(e.target as Node)) {
        setShowYearDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const yearlyStats = useMemo(() => {
    const bills = globalData?.library?.bills || [];
    const receivables = globalData?.library?.receivables || [];
    const logs = globalData?.logs || {};

    let totalYearCommitments = 0;
    let totalYearPaid = 0;
    let totalYearProjectedIncome = 0;
    const incomeReport = readInflowIncome(globalData, activeYear);
    const totalYearCollected = incomeReport.actual;

    MONTH_LIST.forEach(month => {
      const monthKey = `${month} ${activeYear}`;
      const monthDate = parseMonthKey(monthKey);
      const mLog = logs[monthKey] || { billsPaid: [], recsCollected: {} };

      bills.forEach(b => {
        const start = parseMonthKey(b.startMonth || fallbackStartMonth);
        if (monthDate >= start) {
          if (b.type !== "Loan / Installment" || !b.endMonth || monthDate <= parseMonthKey(b.endMonth)) {
            const baseAmount = parseFloat(String(b.amount)) || 0;
            const override = mLog.billOverrides?.[b.id];

            const amt =
              override !== undefined
                ? Math.max(0, parseFloat(String(override)) || 0)
                : baseAmount;

            totalYearCommitments += amt;

            if (mLog.billsPaid?.includes(b.id)) {
              totalYearPaid += amt;
            }
          }
        }
      });

      receivables.forEach(r => {
        if (r.amountUnspecified) return;
        const amt = parseFloat(String(r.amount)) || 0;
        if (r.frequency === "Monthly" || r.frequency === "Bi-monthly") {
          if (monthDate >= parseMonthKey(r.startMonth || fallbackStartMonth)) {
            totalYearProjectedIncome += amt;
          }
        } else if (r.frequency === "By Date" && r.date) {
          const rDate = parseDateKey(r.date);
          if (rDate.getFullYear().toString() === activeYear && MONTH_LIST[rDate.getMonth()] === month) {
            totalYearProjectedIncome += amt;
          }
        }
      });
    });

    return {
      totalYearCommitments,
      totalYearPaid,
      totalYearProjectedIncome,
      totalYearCollected,
      incomeReport,
      netYearBalance: totalYearProjectedIncome - totalYearCommitments
    };
  }, [globalData, activeYear, fallbackStartMonth]);

  if (!isOpen) return null;

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={
          showWrappedStory
            ? () => setShowWrappedStory(false)
            : showFullYearRecap
              ? () => setShowFullYearRecap(false)
              : onClose
        }
        variant="floating"
        ariaLabel="Yearly Overview Modal"
      >
      <div data-guide-screen="yearly" className="bg-surface-elevated border border-inverse/[0.09] rounded-3xl p-5 sm:p-6 w-full max-w-lg space-y-5 shadow-2xl max-h-[88vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-inverse/[0.06]">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Calendar size={16} className="text-blue-400" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-strong">
              Yearly Overview
            </h3>

            <div className="relative" ref={yearDropdownRef}>
              <button
                aria-expanded={showYearDropdown}
                data-guide-interactive="open" data-guide-target="year-choice" onClick={() => setShowYearDropdown(prev => !prev)}
                className="h-7 px-2.5 rounded-xl bg-surface-sunken hover:bg-inverse/[0.08] border border-inverse/[0.08] text-xs font-mono font-bold text-blue-400 flex items-center gap-1.5 transition"
              >
                <span>{activeYear}</span>
                <ChevronDown size={11} className={`text-faint transition-transform duration-200 ease-out motion-reduce:transition-none ${showYearDropdown ? "rotate-180" : ""}`} />
              </button>

              {showYearDropdown && (
                <div className="ft-dropdown-menu-left absolute left-0 mt-1.5 w-28 bg-surface-high/95 backdrop-blur-xl border border-inverse/[0.1] rounded-xl shadow-2xl p-1 z-30 space-y-0.5 max-h-48 overflow-y-auto">
                  {YEAR_LIST.map(y => (
                    <button
                      key={y}
                      onClick={() => { setActiveYear(y); setShowYearDropdown(false); }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-mono transition flex items-center justify-between ${
                        activeYear === y
                          ? "bg-blue-600/20 text-blue-400 font-bold"
                          : "text-secondary hover:bg-inverse/[0.06]"
                      }`}
                    >
                      <span>{y}</span>
                      {activeYear === y && <Check size={11} className="text-blue-400" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1"><GuideButton screen="yearly" name="Yearly overview" />
          <button
            onClick={onClose}
            className="text-faint hover:text-strong p-1 rounded-lg transition"
            title="Close (Esc)"
          >
            <X size={16} />
          </button>
          </div>
        </div>

        <div data-guide-target="year-summary" className="grid grid-cols-2 gap-3">
          <div className="bg-surface-sunken border border-inverse/[0.05] rounded-2xl p-4">
            <div className="text-[10px] uppercase font-semibold text-faint tracking-wider">
              {activeYear} Commitments
            </div>
            <div className="text-base font-bold font-mono text-rose-400 mt-1">
              {formatMoney(yearlyStats.totalYearCommitments)}
            </div>
            <div className="text-[10px] text-faint mt-1 font-mono">
              Paid: {formatMoney(yearlyStats.totalYearPaid)}
            </div>
          </div>

          <div className="bg-surface-sunken border border-inverse/[0.05] rounded-2xl p-4">
            <div className="text-[10px] uppercase font-semibold text-faint tracking-wider">
              {activeYear} Projected Inflows
            </div>
            {globalData.library.receivables.some(r => r.frequency === "No Specific Date") && <p className="mt-1 text-xs text-muted">No-date expectations excluded; actual receipts included below.</p>}
            <div className="text-base font-bold font-mono text-emerald-400 mt-1">
              {formatMoney(yearlyStats.totalYearProjectedIncome)}
            </div>
            <div className="text-[10px] text-faint mt-1 font-mono">
              Collected: {formatMoney(yearlyStats.totalYearCollected)}
            </div>
          </div>
        </div>
        <InflowIncomeNotes report={yearlyStats.incomeReport} />

        <div className="bg-surface-sunken border border-inverse/[0.05] rounded-2xl p-4">
          <div className="flex justify-between items-center text-xs">
            <span className="text-muted font-medium">Net Projected {activeYear} Surplus:</span>
            <span className={`font-mono font-bold text-sm ${yearlyStats.netYearBalance >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
              {formatMoney(yearlyStats.netYearBalance)}
            </span>
          </div>
        </div>

        {yearRecapAvailability === "full" && yearlyRecap && isDecemberWrappedSeason && (
          <button
            type="button"
            onClick={() => setShowWrappedStory(true)}
            className="w-full min-h-11 rounded-xl border border-amber-500/40 bg-gradient-to-r from-amber-500/20 via-purple-500/15 to-blue-500/20 hover:brightness-110 px-4 text-xs font-bold text-strong transition flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-2">
              <Sparkles size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
              <span>See Your {activeYear} Wrapped</span>
            </span>
            <ArrowRight size={13} className="text-amber-400 shrink-0" aria-hidden="true" />
          </button>
        )}
        {yearRecapAvailability === "full" && yearlyRecap && !isDecemberWrappedSeason && (
          <button
            type="button"
            onClick={() => setShowFullYearRecap(true)}
            className="w-full min-h-11 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/15 px-4 text-xs font-semibold text-strong transition flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-2">
              <Sparkles size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
              <span>View {activeYear} Full Year Recap</span>
            </span>
            <ArrowRight size={13} className="text-amber-400 shrink-0" aria-hidden="true" />
          </button>
        )}
        {yearRecapAvailability === "ytd" && yearlyRecap && (
          <button
            type="button"
            onClick={() => setShowFullYearRecap(true)}
            className="w-full min-h-11 rounded-xl border border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/15 px-4 py-2 text-xs font-semibold text-strong transition flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Sparkles size={14} className="text-blue-400 shrink-0" aria-hidden="true" />
              <span className="truncate">View {activeYear} Recap (So Far)</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5 text-[10px] font-medium text-muted">
              <span>Full in Dec</span>
              <ArrowRight size={13} className="text-blue-400 shrink-0" aria-hidden="true" />
            </span>
          </button>
        )}
        {yearRecapAvailability === "locked" && (
          <p className="text-center text-[11px] text-faint">
            {activeYear} Year Recap unlocks in December {activeYear}.
          </p>
        )}

        <button
          onClick={onClose}
          className="w-full bg-inverse/[0.08] hover:bg-inverse/[0.12] text-strong text-xs font-semibold py-2.5 rounded-xl transition"
        >
          Done
        </button>
      </div>
      </Modal>

      {showWrappedStory && yearlyRecap && (
        <YearWrappedStoryModal
          isOpen
          recap={yearlyRecap}
          onClose={() => setShowWrappedStory(false)}
          onOpenFullBreakdown={() => {
            setShowWrappedStory(false);
            setShowFullYearRecap(true);
          }}
        />
      )}

      {showFullYearRecap && (
        <MonthlyRecapModal
          isOpen
          recap={yearlyRecap}
          onClose={() => setShowFullYearRecap(false)}
          onReplayStory={() => {
            setShowFullYearRecap(false);
            setShowWrappedStory(true);
          }}
        />
      )}
    </>
  );
};
