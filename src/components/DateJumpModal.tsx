import React, { useState } from "react";
import { X, Calendar } from "lucide-react";
import { MONTH_LIST, YEAR_LIST } from "../constants/config";
import { Modal } from "./ui/Modal";
import { entryDialogStyles } from "./ui/dialogStyles";

interface DateJumpModalProps {
  isOpen: boolean;
  onClose: () => void;
  onJump: (monthKey: string) => void;
  selectedMonth: string;
}

export const DateJumpModal: React.FC<DateJumpModalProps> = ({ isOpen, onClose, onJump, selectedMonth }) => {
  const parts = selectedMonth ? selectedMonth.split(" ") : [];
  const defaultMonth = parts.length === 2 ? parts[0] : "August";
  const defaultYear = parts.length === 2 ? parts[1] : "2026";
  const [draft, setDraft] = useState<{ base: string; month: string; year: string } | null>(null);

  const jumpMonth = draft?.base === selectedMonth ? draft.month : defaultMonth;
  const jumpYear = draft?.base === selectedMonth ? draft.year : defaultYear;
  const setJumpMonth = (month: string) =>
    setDraft(prev => ({
      base: selectedMonth,
      month,
      year: prev?.base === selectedMonth ? prev.year : defaultYear,
    }));
  const setJumpYear = (year: string) =>
    setDraft(prev => ({
      base: selectedMonth,
      month: prev?.base === selectedMonth ? prev.month : defaultMonth,
      year,
    }));

  if (!isOpen) return null;

  const handleClose = () => {
    setDraft(null);
    onClose();
  };

  const handleConfirm = () => {
    setDraft(null);
    onJump(`${jumpMonth} ${jumpYear}`);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      variant="floating"
      ariaLabel="Jump to Specific Date"
      closeOnBackdropClick={false}
    >
      <div className={`${entryDialogStyles.card} max-w-sm space-y-4`}>
        <div className="flex items-center justify-between pb-2 border-b border-inverse/[0.05]">
          <div className="flex items-center gap-2">
            <Calendar size={16} className="text-blue-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-strong">Jump to Specific Date</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-faint hover:text-strong p-1 rounded-lg transition"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-[10px] uppercase font-semibold text-muted block mb-1.5">Year</label>
            <select
              value={jumpYear}
              onChange={(e) => setJumpYear(e.target.value)}
              className="bg-surface-input border border-inverse/[0.08] rounded-xl px-3 py-2 text-xs text-strong font-mono outline-none w-full cursor-pointer focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              {YEAR_LIST.map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] uppercase font-semibold text-muted block mb-1.5">Month</label>
            <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Month selection">
              {MONTH_LIST.map((m) => {
                const isSelected = jumpMonth === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setJumpMonth(m)}
                    aria-pressed={isSelected}
                    className={`py-2 px-1 text-xs rounded-xl font-medium transition text-center truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      isSelected
                        ? "bg-blue-600 text-white font-semibold shadow-sm shadow-blue-600/30"
                        : "bg-surface-input hover:bg-inverse/[0.06] text-secondary hover:text-strong border border-inverse/[0.06]"
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            const now = new Date();
            setJumpMonth(now.toLocaleString("default", { month: "long" }));
            setJumpYear(String(now.getFullYear()));
          }}
          className="w-full text-center text-[11px] text-blue-400 hover:text-blue-300 font-semibold py-1.5 transition"
        >
          Jump to Current Month
        </button>

        <div className="flex gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="w-1/2 bg-inverse/[0.04] hover:bg-inverse/[0.08] text-secondary text-xs font-semibold py-2 rounded-xl transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="w-1/2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold py-2 rounded-xl transition shadow-lg shadow-blue-600/20"
          >
            Jump Now
          </button>
        </div>
      </div>
    </Modal>
  );
};
