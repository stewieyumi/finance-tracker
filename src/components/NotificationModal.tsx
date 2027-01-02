import React, { useState } from "react";
import { Modal } from "./ui/Modal";
import { AppNotification } from "../types/finance";
import type { ReleaseUpdate } from "../constants/releaseUpdates";
import type { DueBillRemindersController } from "../hooks/useDueBillReminders";
import {
  Bell,
  X,
  AlertCircle,
  Clock,
  ArrowDownLeft,
  Receipt,
  CheckCircle2,
  ChevronRight,
  Trash2,
  Sparkles,
  Smartphone,
} from "lucide-react";

interface NotificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: AppNotification[];
  onDismiss: (id: string) => void;
  onClearAll: () => void;
  onNavigate: (route: NonNullable<AppNotification["actionRoute"]>, receipt?: AppNotification["incomeReceipt"]) => void;
  latestRelease?: {
    release: ReleaseUpdate;
    unseen: boolean;
    onExplore: () => void;
    onDismiss: () => void;
  };
  dueBillReminders?: DueBillRemindersController;
}

export const NotificationModal: React.FC<NotificationModalProps> = ({
  isOpen,
  onClose,
  notifications,
  onDismiss,
  onClearAll,
  onNavigate,
  latestRelease,
  dueBillReminders,
}) => {
  const [reminderNotice, setReminderNotice] = useState("");
  if (!isOpen) return null;

  const getNotificationIcon = (type: AppNotification["type"]) => {
    switch (type) {
      case "overdue_commitment":
        return {
          icon: <AlertCircle size={16} className="text-rose-400" />,
          wrapper: "bg-rose-500/10 border-rose-500/20",
          border: "border-rose-500/30 hover:border-rose-500/50",
        };
      case "upcoming_commitment":
        return {
          icon: <Clock size={16} className="text-amber-400" />,
          wrapper: "bg-amber-500/10 border-amber-500/20",
          border: "border-amber-500/30 hover:border-amber-500/50",
        };
      case "received_income":
      case "pending_receivable":
        return {
          icon: <ArrowDownLeft size={16} className="text-emerald-400" />,
          wrapper: "bg-emerald-500/10 border-emerald-500/20",
          border: "border-emerald-500/30 hover:border-emerald-500/50",
        };
      case "log_reminder":
        return {
          icon: <Receipt size={16} className="text-blue-400" />,
          wrapper: "bg-blue-500/10 border-blue-500/20",
          border: "border-blue-500/30 hover:border-blue-500/50",
        };
      case "shortcut_update":
        return {
          icon: <Smartphone size={16} className="text-blue-400" />,
          wrapper: "bg-blue-500/10 border-blue-500/25",
          border: "border-blue-500/35 hover:border-blue-500/55",
        };
      default:
        return {
          icon: <Bell size={16} className="text-secondary" />,
          wrapper: "bg-surface-elevated border-inverse/[0.1]",
          border: "border-inverse/[0.08] hover:border-inverse/[0.15]",
        };
    }
  };

  const getActionLabel = (route?: string) => {
    switch (route) {
      case "operations/bills":
        return "View Bills";
      case "operations/inflows":
        return "View Inflows";
      case "expenses":
        return "Log Expenses";
      case "wallets":
        return "Open Wallets";
      case "budget/distribute":
        return "Distribute";
      case "settings/quick-expense":
        return "Update Shortcut";
      default:
        return "View Details";
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      variant="sheet"
      ariaLabel="Notification Center"
    >
      <div className="bg-surface-elevated border border-inverse/[0.08] rounded-t-3xl sm:rounded-3xl w-full max-w-lg mx-auto shadow-2xl flex flex-col max-h-[90vh] sm:max-h-[85vh] animate-in slide-in-from-bottom-8 sm:slide-in-from-bottom-4">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-inverse/[0.06]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <Bell size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-strong uppercase tracking-wider">
                  Notifications
                </h2>
                {notifications.length > 0 && (
                  <span className="bg-blue-500/20 border border-blue-500/30 text-blue-400 text-[10px] font-bold px-2 py-0.5 rounded-full">
                    {notifications.length}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted">
                {notifications.length === 0
                  ? "No active alerts or reminders"
                  : `${notifications.length} pending alert${notifications.length === 1 ? "" : "s"}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="flex items-center gap-1.5 text-xs text-muted hover:text-rose-400 px-2.5 py-1.5 rounded-xl border border-inverse/[0.08] hover:border-rose-500/30 bg-fill/50 transition font-medium"
                title="Clear all notifications"
              >
                <Trash2 size={12} />
                <span className="hidden sm:inline">Clear All</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notification center"
              className="text-faint hover:text-strong p-1.5 rounded-xl hover:bg-fill transition"
              title="Close (Esc)"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {dueBillReminders && dueBillReminders.permission !== "unsupported" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-subtle bg-surface px-3.5 py-2.5 text-xs">
              <div className="min-w-0 flex-1">
                <span className="font-semibold text-primary">
                  {dueBillReminders.isActive ? "Due-bill device alerts are on" : "Due-bill device alerts"}
                </span>
                <p className="text-[11px] text-muted">
                  {dueBillReminders.permission === "denied"
                    ? "Blocked in browser settings."
                    : dueBillReminders.isActive
                      ? "Notifies once daily for overdue or due-soon bills."
                      : "Get browser/PWA reminders when bills are due soon."}
                </p>
                {reminderNotice && (
                  <p role="status" className="mt-0.5 text-[11px] font-medium text-blue-400">
                    {reminderNotice}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-pressed={dueBillReminders.isActive}
                onClick={async () => {
                  const res = await dueBillReminders.toggleReminders();
                  if (res === "enabled") setReminderNotice("Device alerts enabled.");
                  else if (res === "disabled") setReminderNotice("Device alerts turned off.");
                  else if (res === "denied") setReminderNotice("Allow notifications in browser settings.");
                }}
                className={`min-h-9 shrink-0 rounded-xl px-3 text-xs font-semibold transition ${
                  dueBillReminders.isActive
                    ? "bg-fill text-primary hover:bg-fill-strong"
                    : "bg-blue-600 text-white hover:bg-blue-500"
                }`}
              >
                {dueBillReminders.isActive ? "Turn Off" : "Enable"}
              </button>
            </div>
          )}

          {latestRelease && latestRelease.unseen && (
            <div className="rounded-2xl border border-blue-500/35 bg-blue-500/10 p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-600/20 text-blue-400">
                    <Sparkles size={15} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                        What’s New
                      </span>
                      <span className="text-[11px] text-muted">{latestRelease.release.date}</span>
                    </div>
                    <h3 className="mt-1 text-xs font-bold text-strong">{latestRelease.release.title}</h3>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{latestRelease.release.subtitle}</p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss What's New update"
                  onClick={latestRelease.onDismiss}
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-faint transition hover:bg-fill hover:text-primary"
                >
                  <X size={14} />
                </button>
              </div>
              <button
                type="button"
                onClick={latestRelease.onExplore}
                className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white transition hover:bg-blue-500"
              >
                <Sparkles size={13} aria-hidden="true" />
                Explore {latestRelease.release.features.length} updates (Spotlight)
                <ChevronRight size={13} aria-hidden="true" />
              </button>
            </div>
          )}

          {notifications.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-center px-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 mb-3 shadow-inner">
                <CheckCircle2 size={24} />
              </div>
              <h3 className="text-sm font-semibold text-strong mb-1">All caught up!</h3>
              <p className="text-xs text-muted max-w-xs">
                No pending reminders, upcoming bills, or overdue payments right now.
              </p>
            </div>
          ) : (
            notifications.map(n => {
              const style = getNotificationIcon(n.type);

              return (
                <div
                  key={n.id}
                  className={`p-3.5 rounded-2xl bg-surface-modal border ${style.border} transition shadow-sm flex items-start gap-3 group`}
                >
                  <div className={`p-2 rounded-xl border ${style.wrapper} shrink-0 mt-0.5`}>
                    {style.icon}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="privacy-blur text-xs font-semibold text-strong leading-tight">
                        {n.title}
                      </h4>
                      <button
                        type="button"
                        onClick={() => onDismiss(n.id)}
                        aria-label={`Dismiss ${n.title}`}
                        className="text-faint hover:text-strong p-1 rounded-lg hover:bg-fill transition -mr-1 -mt-1"
                        title="Dismiss"
                      >
                        <X size={14} />
                      </button>
                    </div>

                    <p className="privacy-blur text-xs text-secondary mt-1 leading-relaxed">
                      {n.message}
                    </p>

                    {n.actionRoute && (
                      <button
                        type="button"
                        onClick={() => n.incomeReceipt ? onNavigate(n.actionRoute!, n.incomeReceipt) : onNavigate(n.actionRoute!)}
                        className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-400 hover:text-blue-300 transition"
                      >
                        <span>{getActionLabel(n.actionRoute)}</span>
                        <ChevronRight size={12} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
};
