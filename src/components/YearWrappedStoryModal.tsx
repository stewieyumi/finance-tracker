import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  TrendingUp,
  TrendingDown,
  Flame,
  Calendar,
  Award,
  Clapperboard,
  Wallet,
  BarChart3,
  ArrowRight,
  Share2,
} from "lucide-react";
import type { MonthlyRecap } from "../utils/monthlyRecap";
import { formatMoney } from "../utils/currency";
import { Modal } from "./ui/Modal";
import { RecapShareModal } from "./RecapShareModal";

interface YearWrappedStoryModalProps {
  isOpen: boolean;
  recap: MonthlyRecap | null;
  onClose: () => void;
  onOpenFullBreakdown?: () => void;
}

type StorySlideId =
  | "cover"
  | "cashflow"
  | "category"
  | "highlights"
  | "trend"
  | "wins"
  | "summary";

const SLIDE_DURATION_MS = 6500;

const SLIDE_GRADIENTS: Record<StorySlideId, string> = {
  cover: "from-slate-950 via-indigo-950 to-amber-950/90",
  cashflow: "from-slate-950 via-emerald-950/95 to-teal-950",
  category: "from-slate-950 via-violet-950/95 to-fuchsia-950/90",
  highlights: "from-slate-950 via-rose-950/95 to-amber-950/90",
  trend: "from-slate-950 via-blue-950/95 to-cyan-950/90",
  wins: "from-slate-950 via-purple-950/95 to-indigo-950",
  summary: "from-slate-950 via-slate-900 to-blue-950/95",
};

export const YearWrappedStoryModal: React.FC<YearWrappedStoryModalProps> = ({
  isOpen,
  recap,
  onClose,
  onOpenFullBreakdown,
}) => {
  const [slideIndex, setSlideIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const slides = useMemo<StorySlideId[]>(() => {
    if (!recap) return [];
    const list: StorySlideId[] = ["cover", "cashflow"];
    if (recap.categories.length > 0 && recap.totalSpent > 0) list.push("category");
    if (recap.topExpenses.length > 0 || recap.mostFrequentMerchant || recap.busiestDay) {
      list.push("highlights");
    }
    if (recap.monthlyTrend && recap.monthlyTrend.some(m => m.spent > 0 || m.income > 0)) {
      list.push("trend");
    }
    if (recap.billsSettled > 0 || recap.gigsCompleted > 0 || recap.walletOutflows.length > 0) {
      list.push("wins");
    }
    list.push("summary");
    return list;
  }, [recap]);

  const totalSlides = slides.length;
  const safeIndex = Math.max(0, Math.min(slideIndex, Math.max(0, totalSlides - 1)));
  const currentSlide = slides[safeIndex];
  const isLastSlide = safeIndex === totalSlides - 1;

  // Auto-advance like IG Stories (respecting Pause, Share modal & reduced motion, stops on final summary slide)
  useEffect(() => {
    if (!isOpen || !recap || isPaused || showShareModal || isLastSlide || totalSlides <= 1) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
      return;
    }
    const timer = window.setTimeout(() => {
      setSlideIndex(prev => Math.min(totalSlides - 1, prev + 1));
    }, SLIDE_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [isOpen, recap, isPaused, showShareModal, isLastSlide, safeIndex, totalSlides]);

  // Keyboard arrow navigation
  useEffect(() => {
    if (!isOpen || !recap || showShareModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        setSlideIndex(prev => Math.min(totalSlides - 1, prev + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setSlideIndex(prev => Math.max(0, prev - 1));
      } else if (e.key === " ") {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === "BUTTON" || target.tagName === "A")) return;
        e.preventDefault();
        setIsPaused(p => !p);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, recap, showShareModal, totalSlides]);

  if (!isOpen || !recap || !currentSlide) return null;

  const goPrev = () => setSlideIndex(prev => Math.max(0, prev - 1));
  const goNext = () => {
    if (safeIndex < totalSlides - 1) {
      setSlideIndex(prev => prev + 1);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < 40) return;
    if (delta < 0) goNext();
    else goPrev();
  };

  const biggestExpense = recap.topExpenses[0] ?? null;
  const topWallet = recap.walletOutflows[0] ?? null;
  const gradient = SLIDE_GRADIENTS[currentSlide];

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={showShareModal ? () => setShowShareModal(false) : onClose}
        variant="floating"
        ariaLabel={`${recap.month} Wrapped Story`}
        manageFocus
      >
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={`relative w-full max-w-md h-[88dvh] max-h-[760px] min-h-[480px] mx-auto rounded-3xl overflow-hidden shadow-2xl border border-white/15 bg-gradient-to-br ${gradient} text-white flex flex-col select-none transition-colors duration-500`}
      >
        {/* Top IG-Story Progress Bars */}
        <div className="shrink-0 px-4 pt-3.5 pb-2 z-20 space-y-2.5">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Story slides">
            {slides.map((id, idx) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={idx === safeIndex}
                aria-label={`Story slide ${idx + 1} of ${totalSlides}`}
                onClick={() => setSlideIndex(idx)}
                className="h-1 flex-1 rounded-full bg-white/25 overflow-hidden cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              >
                <span
                  className={`block h-full rounded-full bg-white transition-all duration-300 ${
                    idx < safeIndex ? "w-full" : idx === safeIndex ? "w-full" : "w-0"
                  }`}
                />
              </button>
            ))}
          </div>

          {/* Story Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[11px] font-bold tracking-wide backdrop-blur-md">
              <Sparkles size={12} className="text-amber-300" aria-hidden="true" />
              <span>{recap.month} Wrapped</span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowShareModal(true)}
                aria-label={`Share ${recap.month} wrapped to story`}
                className="grid min-h-9 min-w-9 place-items-center rounded-full bg-white/10 text-white/90 hover:bg-white/20 hover:text-white transition"
              >
                <Share2 size={14} aria-hidden="true" />
              </button>
              {!isLastSlide && (
                <button
                  type="button"
                  onClick={() => setIsPaused(p => !p)}
                  aria-label={isPaused ? "Resume story" : "Pause story"}
                  className="grid min-h-9 min-w-9 place-items-center rounded-full bg-white/10 text-white/85 hover:bg-white/20 hover:text-white transition"
                >
                  {isPaused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${recap.month} wrapped story`}
                className="grid min-h-9 min-w-9 place-items-center rounded-full bg-white/10 text-white/85 hover:bg-white/20 hover:text-white transition"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Interactive Tap Zones (Left 30% = Prev, Right 70% = Next, disabled on final summary buttons) */}
        {!isLastSlide && (
          <div aria-hidden="true" className="absolute inset-x-0 top-20 bottom-20 z-10 flex">
            <div
              onClick={goPrev}
              className="w-[30%] h-full cursor-pointer"
            />
            <div
              onClick={goNext}
              className="w-[70%] h-full cursor-pointer"
            />
          </div>
        )}

        {/* Active Story Slide Body */}
        <div
          key={currentSlide}
          className="relative z-0 flex-1 min-h-0 flex flex-col justify-center px-6 py-4 overflow-y-auto animate-in fade-in zoom-in-95 duration-300"
        >
          {/* SLIDE 1: COVER */}
          {currentSlide === "cover" && (
            <div className="space-y-5 text-center">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 border border-amber-300/30 px-3.5 py-1 text-xs font-semibold text-amber-200">
                <Sparkles size={13} aria-hidden="true" />
                Year in Review
              </div>
              <div className="text-6xl sm:text-7xl font-black tracking-tighter bg-gradient-to-b from-white via-amber-100 to-amber-300 bg-clip-text text-transparent">
                {recap.month}
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-white">
                Your money story, wrapped.
              </h2>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <span className="rounded-full bg-white/10 border border-white/15 px-3 py-1 text-xs font-medium text-white/90">
                  {recap.expenseCount} {recap.expenseCount === 1 ? "expense" : "expenses"}
                </span>
                <span className="rounded-full bg-white/10 border border-white/15 px-3 py-1 text-xs font-medium text-white/90">
                  {recap.billsSettled} {recap.billsSettled === 1 ? "bill" : "bills"} paid
                </span>
                {recap.gigsCompleted > 0 && (
                  <span className="rounded-full bg-white/10 border border-white/15 px-3 py-1 text-xs font-medium text-white/90">
                    {recap.gigsCompleted} {recap.gigsCompleted === 1 ? "gig" : "gigs"} done
                  </span>
                )}
              </div>
            </div>
          )}

          {/* SLIDE 2: MONEY FLOW */}
          {currentSlide === "cashflow" && (
            <div className="space-y-5">
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">
                Your Money Flow
              </p>
              <div className="space-y-4">
                <div className="rounded-2xl bg-white/10 border border-white/15 p-4 backdrop-blur-md">
                  <div className="text-xs text-white/70">Income Received</div>
                  <div className="privacy-blur mt-1 font-mono text-3xl font-black text-emerald-300">
                    {formatMoney(recap.incomeReceived)}
                  </div>
                </div>

                <div className="rounded-2xl bg-white/10 border border-white/15 p-4 backdrop-blur-md">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-white/70">Total Spent</span>
                    {recap.spendingDeltaPercent !== null && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold">
                        {recap.spendingDeltaPercent <= 0 ? (
                          <TrendingDown size={10} aria-hidden="true" />
                        ) : (
                          <TrendingUp size={10} aria-hidden="true" />
                        )}
                        {recap.spendingDeltaPercent > 0 ? "+" : ""}
                        {recap.spendingDeltaPercent}% vs {recap.priorMonth}
                      </span>
                    )}
                  </div>
                  <div className="privacy-blur mt-1 font-mono text-3xl font-black text-white">
                    {formatMoney(recap.totalSpent)}
                  </div>
                  <div className="privacy-blur mt-1 text-xs font-mono text-white/70">
                    {formatMoney(recap.dailyAverageSpent)}/day average
                  </div>
                </div>

                <div className="rounded-2xl bg-white/10 border border-white/15 p-4 backdrop-blur-md flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-white/70">Net Cashflow</div>
                    <div
                      className={`privacy-blur mt-0.5 font-mono text-xl font-black ${
                        recap.netFlow >= 0 ? "text-emerald-300" : "text-rose-300"
                      }`}
                    >
                      {recap.netFlow >= 0 ? "+" : "−"}
                      {formatMoney(Math.abs(recap.netFlow))}
                    </div>
                  </div>
                  {recap.savingsRate !== null && (
                    <span className="rounded-full bg-emerald-400/20 border border-emerald-300/30 px-3 py-1 text-xs font-bold text-emerald-200">
                      {recap.savingsRate >= 0
                        ? `${recap.savingsRate}% saved`
                        : `${Math.abs(recap.savingsRate)}% over`}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SLIDE 3: TOP CATEGORY */}
          {currentSlide === "category" && (
            <div className="space-y-5">
              <p className="text-xs font-bold uppercase tracking-widest text-fuchsia-300">
                Top Spending Category
              </p>
              {recap.topCategory && (
                <div>
                  <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
                    {recap.topCategory.name}
                  </h2>
                  <p className="privacy-blur mt-1 font-mono text-2xl font-bold text-fuchsia-200">
                    {formatMoney(recap.topCategory.amount)}
                  </p>
                </div>
              )}

              <div className="space-y-2.5 pt-2">
                {recap.categories.slice(0, 4).map(cat => (
                  <div key={cat.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-white/95 truncate">{cat.name}</span>
                      <span className="privacy-blur font-mono text-white/80 shrink-0">
                        {formatMoney(cat.amount)} · {cat.percent}%
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-white/15 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-fuchsia-400 to-violet-300"
                        style={{ width: `${Math.min(100, Math.max(6, cat.percent))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SLIDE 4: PEAK MOMENTS */}
          {currentSlide === "highlights" && (
            <div className="space-y-4">
              <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
                Peak Moments
              </p>
              <div className="space-y-3">
                {recap.busiestDay && (
                  <div className="rounded-2xl bg-white/10 border border-white/15 p-4 backdrop-blur-md">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-200">
                      <Calendar size={13} aria-hidden="true" /> Peak Spending Day
                    </div>
                    <div className="mt-1 flex items-baseline justify-between gap-2">
                      <span className="text-xl font-black text-white">{recap.busiestDay.label}</span>
                      <span className="privacy-blur font-mono text-lg font-bold text-amber-200">
                        {formatMoney(recap.busiestDay.amount)}
                      </span>
                    </div>
                  </div>
                )}

                {recap.mostFrequentMerchant && (
                  <div className="rounded-2xl bg-white/10 border border-white/15 p-4 backdrop-blur-md">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-rose-200">
                      <Flame size={13} aria-hidden="true" /> Go-To Spot
                    </div>
                    <div className="privacy-blur mt-1 text-xl font-black text-white truncate">
                      {recap.mostFrequentMerchant.name}
                    </div>
                    <div className="privacy-blur mt-0.5 text-xs font-mono text-white/80">
                      {recap.mostFrequentMerchant.count} visits · {formatMoney(recap.mostFrequentMerchant.total)}
                    </div>
                  </div>
                )}

                {biggestExpense && (
                  <div className="rounded-2xl bg-white/10 border border-white/15 p-4 backdrop-blur-md">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-200">
                      <Award size={13} aria-hidden="true" /> Biggest Single Expense
                    </div>
                    <div className="privacy-blur mt-1 text-lg font-bold text-white truncate">
                      {biggestExpense.merchant}
                    </div>
                    <div className="privacy-blur mt-0.5 font-mono text-base font-bold text-white/90">
                      {formatMoney(biggestExpense.amount)}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SLIDE 5: MONTH-BY-MONTH JOURNEY */}
          {currentSlide === "trend" && recap.monthlyTrend && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-cyan-300">
                  <BarChart3 size={13} aria-hidden="true" /> Month by Month
                </p>
                <div className="flex items-center gap-2.5 text-[10px] text-white/75">
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" /> In
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-rose-400" /> Out
                  </span>
                </div>
              </div>

              <div className="rounded-2xl bg-white/10 border border-white/15 p-4 backdrop-blur-md">
                <div className="grid grid-cols-12 gap-1 items-end h-32">
                  {(() => {
                    const maxVal = Math.max(
                      ...recap.monthlyTrend.map(m => Math.max(m.income, m.spent)),
                      1
                    );
                    return recap.monthlyTrend.map(m => {
                      const incH = m.income > 0 ? Math.max(8, (m.income / maxVal) * 100) : 0;
                      const spH = m.spent > 0 ? Math.max(8, (m.spent / maxVal) * 100) : 0;
                      return (
                        <div key={m.month} className="flex flex-col items-center gap-1.5 h-full justify-end">
                          <div className="w-full flex items-end justify-center gap-0.5 h-24">
                            {incH > 0 && (
                              <div className="w-1.5 rounded-t-sm bg-emerald-400" style={{ height: `${incH}%` }} />
                            )}
                            {spH > 0 && (
                              <div className="w-1.5 rounded-t-sm bg-rose-400" style={{ height: `${spH}%` }} />
                            )}
                            {incH === 0 && spH === 0 && (
                              <div className="w-1.5 h-1 rounded-full bg-white/20" />
                            )}
                          </div>
                          <span className="text-[9px] font-mono text-white/75">{m.monthShort.slice(0, 1)}</span>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                {recap.highestSpendMonth && (
                  <div className="rounded-2xl bg-white/10 border border-white/15 p-3.5">
                    <div className="text-[10px] uppercase tracking-wider text-white/70">Highest Month</div>
                    <div className="mt-1 font-bold text-white">{recap.highestSpendMonth.month}</div>
                    <div className="privacy-blur mt-0.5 font-mono text-cyan-200 font-semibold">
                      {formatMoney(recap.highestSpendMonth.amount)}
                    </div>
                  </div>
                )}
                {recap.lowestSpendMonth && recap.lowestSpendMonth.month !== recap.highestSpendMonth?.month && (
                  <div className="rounded-2xl bg-white/10 border border-white/15 p-3.5">
                    <div className="text-[10px] uppercase tracking-wider text-white/70">Lowest Active</div>
                    <div className="mt-1 font-bold text-white">{recap.lowestSpendMonth.month}</div>
                    <div className="privacy-blur mt-0.5 font-mono text-emerald-200 font-semibold">
                      {formatMoney(recap.lowestSpendMonth.amount)}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SLIDE 6: WINS & TOP WALLET */}
          {currentSlide === "wins" && (
            <div className="space-y-4">
              <p className="text-xs font-bold uppercase tracking-widest text-purple-300">
                Wins &amp; Top Wallet
              </p>
              <div className="space-y-3">
                {recap.gigsCompleted > 0 && (
                  <div className="rounded-2xl bg-white/10 border border-white/15 p-4 backdrop-blur-md">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-purple-200">
                      <Clapperboard size={13} aria-hidden="true" /> Gigs &amp; Tasks Completed
                    </div>
                    <div className="mt-1 text-2xl font-black text-white">
                      {recap.gigsCompleted} done
                    </div>
                    <div className="privacy-blur mt-1 text-xs text-white/80 truncate">
                      {recap.completedGigTitles.slice(0, 3).join(" · ")}
                    </div>
                  </div>
                )}

                {recap.billsSettled > 0 && (
                  <div className="rounded-2xl bg-white/10 border border-white/15 p-4 backdrop-blur-md">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-200">
                      <Calendar size={13} aria-hidden="true" /> Bills Settled
                    </div>
                    <div className="mt-1 flex items-baseline justify-between gap-2">
                      <span className="text-xl font-black text-white">
                        {recap.billsSettled} paid
                      </span>
                      <span className="privacy-blur font-mono text-base font-bold text-amber-200">
                        {formatMoney(recap.billsSettledTotal)}
                      </span>
                    </div>
                  </div>
                )}

                {topWallet && (
                  <div className="rounded-2xl bg-white/10 border border-white/15 p-4 backdrop-blur-md">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-200">
                      <Wallet size={13} aria-hidden="true" /> Most Used Wallet
                    </div>
                    <div className="mt-1 flex items-baseline justify-between gap-2">
                      <span className="privacy-blur text-xl font-black text-white truncate">
                        {topWallet.label}
                      </span>
                      <span className="privacy-blur font-mono text-base font-bold text-sky-200 shrink-0">
                        {topWallet.percent}%
                      </span>
                    </div>
                    <div className="privacy-blur mt-0.5 font-mono text-xs text-white/75">
                      {formatMoney(topWallet.amount)} spent
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SLIDE 7: CLOSING SUMMARY */}
          {currentSlide === "summary" && (
            <div className="space-y-5">
              <div className="text-center space-y-1">
                <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
                  That’s a wrap
                </p>
                <h2 className="text-3xl font-black tracking-tight text-white">
                  {recap.month} Summary
                </h2>
              </div>

              <div className="rounded-2xl bg-white/10 border border-white/15 p-4 backdrop-blur-md divide-y divide-white/10 text-xs">
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-white/75">Income Received</span>
                  <span className="privacy-blur font-mono font-bold text-emerald-300">
                    {formatMoney(recap.incomeReceived)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-white/75">Total Spent</span>
                  <span className="privacy-blur font-mono font-bold text-white">
                    {formatMoney(recap.totalSpent)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-white/75">Net Cashflow</span>
                  <span
                    className={`privacy-blur font-mono font-bold ${
                      recap.netFlow >= 0 ? "text-emerald-300" : "text-rose-300"
                    }`}
                  >
                    {recap.netFlow >= 0 ? "+" : "−"}
                    {formatMoney(Math.abs(recap.netFlow))}
                  </span>
                </div>
                {recap.topCategory && (
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-white/75">Top Category</span>
                    <span className="font-bold text-white">{recap.topCategory.name}</span>
                  </div>
                )}
                {topWallet && (
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-white/75">Top Wallet</span>
                    <span className="privacy-blur font-bold text-white">{topWallet.label}</span>
                  </div>
                )}
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowShareModal(true)}
                  className="w-full min-h-11 rounded-xl bg-gradient-to-r from-amber-400 via-pink-500 to-indigo-500 hover:brightness-110 text-white font-bold text-xs shadow-lg transition flex items-center justify-center gap-1.5"
                >
                  <Share2 size={14} aria-hidden="true" />
                  <span>Share to Story</span>
                </button>
                {onOpenFullBreakdown && (
                  <button
                    type="button"
                    onClick={onOpenFullBreakdown}
                    className="w-full min-h-11 rounded-xl bg-white text-slate-950 font-bold text-xs shadow-lg hover:bg-white/90 transition flex items-center justify-center gap-1.5"
                  >
                    <span>View Full Breakdown</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full min-h-11 rounded-xl bg-white/15 hover:bg-white/25 text-white font-semibold text-xs transition"
                >
                  Done
                </button>
                <p className="text-center text-[11px] text-white/65 pt-0.5">
                  Revisit anytime in Yearly Overview.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Navigation Bar */}
        {!isLastSlide && (
          <footer className="shrink-0 z-20 flex items-center justify-between gap-3 px-5 py-3.5 border-t border-white/10 bg-black/20 backdrop-blur-md">
            <button
              type="button"
              onClick={goPrev}
              disabled={safeIndex === 0}
              aria-label="Previous slide"
              className="inline-flex min-h-9 items-center gap-1 rounded-xl px-3 text-xs font-semibold text-white/85 hover:bg-white/10 disabled:opacity-30 transition"
            >
              <ChevronLeft size={15} aria-hidden="true" />
              <span>Back</span>
            </button>

            <span className="text-[11px] font-mono text-white/70">
              {safeIndex + 1} / {totalSlides}
            </span>

            <button
              type="button"
              onClick={goNext}
              aria-label="Next slide"
              className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-white/15 hover:bg-white/25 px-3.5 text-xs font-semibold text-white transition"
            >
              <span>Next</span>
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </footer>
        )}
      </div>
      </Modal>

      <RecapShareModal
        isOpen={showShareModal}
        recap={recap}
        onClose={() => setShowShareModal(false)}
      />
    </>
  );
};
