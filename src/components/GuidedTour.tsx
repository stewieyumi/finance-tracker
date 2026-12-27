import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Sparkles, Zap } from "lucide-react";
import { Modal } from "./ui/Modal";

const quickSteps = [
  { target: "home", title: "Your dashboard", text: "See your balances, actual income, upcoming payments, and savings goals together.", details: ["Switch months to review another period. Track multiple goals, sub-goals, or sinking funds linked to Commitments.", "Use the floating + button anytime on mobile or desktop to log expenses, transfers, bills, inflows, or open Budget Plan directly."] },
  { target: "wallets", title: "Your wallets", text: "Total Wallet Balance sits at the top. Add bank accounts, e-wallets, and cash, and choose which wallets hold Savings.", details: ["Tap any wallet card to edit its balance—see the live Difference preview, optionally log untracked spending or added cash to History, or tap History to view that wallet's transactions.", "On mobile, swipe through the wallet card stack. Transfer moves money between your own wallets; only a transfer fee counts as spending."] },
  { target: "expenses", title: "Record your spending", text: "Choose Scan for a receipt or payment screenshot, Manual to enter details, CSV to import bank/e-wallet statements, Limits for monthly category budgets, or Ledger to review past entries.", details: ["Mark part of any expense as reimbursable (Split) to automatically track what friends or a client owe back in Inflows.", "Set optional Monthly Category Budgets (Limits) for soft 80% and over-limit alerts across Expenses, History, and Budget Plan."] },
  { target: "operations", title: "Plan what comes next", text: "Bills & Income separates Commitments, Inflows, and Gigs & Tasks — with Import & Export to Notes to manage lists fast.", details: ["Commitments track bills, subscriptions, variable per-month loan schedules (like Shopee or TikTok PayLater), and sinking funds.", "Inflows track salary, client payments, or allowance (with a Final pay option when a recurring job ends). Gigs & Tasks can link directly to their matching client Inflow."] },
  { target: "account", title: "Make it yours", text: "Account holds Settings, What's New updates, Feedback & Help, installation help, and your full Transaction History.", details: ["Tap Feedback & Help anytime to suggest a feature, report a problem, or browse quick answers.", "Find JSON backups, Bank/E-Wallet CSV import, and Notes import/export inside Settings → Cloud Sync. You can also try Local Mode and sign in with Google anytime."] },
] as const;
const featureSteps = [
  quickSteps[0], quickSteps[1], quickSteps[2],
  { target: "operations", title: "Track incoming money", text: "Use Inflows for a project, retainer, salary, sale, gift, or allowance.", details: ["Start with a name when the amount or payment date is not known yet. Mark Final pay on a recurring inflow when a job or contract ends so past history stays intact.", "Record a full or partial receipt only when paid, choosing the receiving wallet. Expected income stays separate from received income."] },
  { target: "operations", title: "Manage commitments", text: "Track bills, subscriptions, installments, and sinking funds in Commitments — or tap Import from Notes to paste an existing list.", details: ["For loans with changing monthly bills (like Shopee or TikTok PayLater), open the monthly schedule to set exact amounts per month and an end month.", "Mark a payment when you actually pay it. Payments on linked commitments automatically update any Sinking Fund goal."] },
  { target: "operations", title: "Organize gigs and tasks", text: "Track client work and other tasks in Gigs & Tasks — and optionally link each gig directly to its Inflow.", details: ["Pencil and Confirmed are pending work. Use Moved or Cancelled when plans change, and the left check to mark work done.", "Create or link a client payment right inside a gig to keep delivery status and payment status connected without double entry."] },
  { target: "home", title: "Goals and planning", text: "Create one or more goals tracked from a wallet balance, Savings reserve, or linked Sinking Fund commitments, with sub-goal checklists and monthly pace.", details: ["Runway and Yearly views review upcoming commitments, Month/Year/Overall debt payoff, and goal projections.", "Tap the floating + button to open Budget Plan, balance-aware Auto-Distribute, or any entry form directly over any tab."] },
  { target: "account", title: "Review transaction history", text: "Open View Full History from Account (or tap History inside any wallet) to review records, newest first.", details: ["Filter by wallet, month, type, category, search, or expand Date range for Today, Last 7 days, This Month, or custom dates—and export any filtered view to CSV.", "Collapsed Payment history details explain historical installment entries without affecting totals or CSV export."] },
  { target: "account", title: "Settings and backups", text: "Open Settings to adjust currency, appearance, work presets, categories, and wallet defaults, or manage imports and backups.", details: ["Regular pay and deductions are optional. A work preset changes labels and categories, not your balances.", "Settings → Cloud Sync includes JSON backup/restore, Bank & E-Wallet CSV import, and Notes import/export. What's New and Feedback & Help live right on Account."] },
  { target: "account", title: "Optional calendar tools", text: "Start with Add to Calendar when you want an event for a gig or task.", details: ["Direct iCloud sync is an optional advanced connection with its own setup.", "The tracker works without connecting a calendar. You can set up advanced connections later when you need them."] },
] as const;
const shortcutStep = { target: "account", title: "Quick Expense and app access", text: "Add Finance Tracker to your device for quick access. On iPhone, the optional Quick Expense shortcut can collect details and save an expense to your chosen wallet.", details: [] };

interface Props { onClose: () => void; onSetupQuickExpense: () => void; onInstallApp?: () => void; }

interface Layout { highlight?: { left: number; top: number; width: number; height: number }; left: number; top: number; width: number; maxHeight: number; }

export function GuidedTour({ onClose, onSetupQuickExpense, onInstallApp }: Props) {
  const [index, setIndex] = useState(0);
  const [fullTour, setFullTour] = useState(false);
  const steps = [...(fullTour ? featureSteps : quickSteps), shortcutStep];
  const [layout, setLayout] = useState<Layout>();
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const step = steps[index];
  const final = index === steps.length - 1;

  useLayoutEffect(() => {
    const target = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    target?.scrollIntoView?.({ block: "nearest", behavior: "instant" });
    const position = () => {
      const viewport = window.visualViewport;
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const cardWidth = Math.min(360, width - 32);
      const cardHeight = Math.min(panel.current?.offsetHeight || 280, height - 32);
      const rect = target?.getBoundingClientRect();
      const visible = rect && rect.width > 0 && rect.height > 0 && rect.bottom > y && rect.top < y + height;
      const highlight = visible ? { left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 } : undefined;
      const top = visible
        ? (rect.top - cardHeight - 20 >= y + 16 ? rect.top - cardHeight - 20 : rect.bottom + 20)
        : y + (height - cardHeight) / 2;
      setLayout({ highlight, left: Math.max(x + 16, Math.min((rect ? rect.left + rect.width / 2 : x + width / 2) - cardWidth / 2, x + width - cardWidth - 16)),
        top: Math.max(y + 16, Math.min(top, y + height - cardHeight - 16)), width: cardWidth, maxHeight: height - 32 });
    };
    position();
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(position);
    if (panel.current) observer?.observe(panel.current);
    if (target) observer?.observe(target);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    window.visualViewport?.addEventListener("resize", position);
    window.visualViewport?.addEventListener("scroll", position);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      window.visualViewport?.removeEventListener("resize", position);
      window.visualViewport?.removeEventListener("scroll", position);
    };
  }, [step]);

  const positioned = Boolean(layout);
  useEffect(() => {
    if (!positioned) return;
    // Let the preceding Getting Started dialog restore its focus before taking over.
    const frame = requestAnimationFrame(() => heading.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [index, positioned]);

  return (
    <Modal isOpen onClose={onClose} ariaLabel="App tour" manageFocus initialFocusRef={heading}
      closeOnBackdropClick={false} closeOnEscape={false}
      className="!block !overflow-hidden !bg-transparent !p-0 !backdrop-blur-none">
      <div className="absolute inset-0" onKeyDown={event => {
        // Keep app-wide shortcuts from navigating or saving behind the tour.
        if (event.key === "Escape") { event.stopPropagation(); onClose(); }
        else if (event.key !== "Tab") event.stopPropagation();
      }}>
        {layout?.highlight ? (
          <div data-testid="tour-spotlight" data-target={step.target} aria-hidden="true"
            className={`pointer-events-none fixed rounded-2xl border-2 ${final ? "border-amber-400" : "border-blue-400"}`}
            style={{ ...layout.highlight, boxShadow: "0 0 0 9999px rgba(0,0,0,0.55)" }} />
        ) : <div aria-hidden="true" className="absolute inset-0 bg-black/55" />}
        <div ref={panel} style={layout ? { position: "fixed", left: layout.left, top: layout.top, width: layout.width, maxHeight: layout.maxHeight } : { position: "fixed", left: 16, top: 16, width: "calc(100% - 32px)", maxWidth: 360 }}
          className="relative overflow-y-auto rounded-3xl border border-subtle bg-surface-modal p-5 text-primary shadow-2xl motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
          <div className="mb-3 flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-secondary">
              {final ? <Zap size={16} aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
              {final ? "Tour complete" : `${index + 1} of ${steps.length - 1}`}
            </span>
            <button type="button" onClick={onClose} className="min-h-11 rounded-xl px-3 text-xs font-medium text-muted hover:bg-fill">
              {final ? "Maybe later" : "Skip tour"}
            </button>
          </div>
          {index === 0 && <div role="group" aria-label="Tour length" className="mb-3 flex gap-2">
            {([false, true] as const).map(full => <button key={String(full)} type="button" aria-pressed={fullTour === full}
              onClick={() => setFullTour(full)} className={`min-h-11 flex-1 rounded-xl px-3 text-xs font-semibold ${fullTour === full ? "bg-blue-600 text-white" : "bg-fill text-primary"}`}>{full ? "All features" : "Quick tour"}</button>)}
          </div>}
          <h2 ref={heading} tabIndex={-1} className="text-lg font-bold text-strong outline-none">{step.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">{step.text}</p>
          {!final && <details className="mt-3 text-xs text-muted">
            <summary className="min-h-11 cursor-pointer py-3 font-semibold text-primary">More about this area</summary>
            <ul className="list-disc space-y-2 pl-4 leading-relaxed">{step.details.map(detail => <li key={detail}>{detail}</li>)}</ul>
          </details>}
          {final && onInstallApp && <button type="button" onClick={onInstallApp} className="mt-3 min-h-11 w-full rounded-xl bg-fill px-3 text-sm font-semibold text-primary">Install app / see steps</button>}
          {final && <p className="mt-2 text-xs leading-relaxed text-muted">Quick Expense / Back Tap is for iPhone. We’ll open its setup section; adding the shortcut and assigning Back Tap happen in Apple’s apps. You can finish here without setting it up.</p>}
          <div className="mt-5 flex gap-2">
            {index > 0 && !final && <button type="button" onClick={() => setIndex(value => value - 1)} className="min-h-11 rounded-xl bg-fill px-4 text-sm font-semibold hover:bg-fill-strong">Back</button>}
            <button type="button" onClick={final ? onSetupQuickExpense : () => setIndex(value => value + 1)}
              className="min-h-11 flex-1 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-500">
              {final ? "Set up Quick Expense" : index === steps.length - 2 ? "Finish tour" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
