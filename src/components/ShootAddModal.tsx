import React, { useId, useRef } from "react";
import { Plus, X } from "lucide-react";
import { ShootCategory, ShootStatus } from "../types/finance";
import { Modal } from "./ui/Modal";
import { entryDialogStyles } from "./ui/dialogStyles";

export interface NewShootForm {
  title: string;
  date: string;
  category: ShootCategory;
  status: ShootStatus;
}

interface ShootAddModalProps {
  newShoot: NewShootForm;
  setNewShoot: React.Dispatch<React.SetStateAction<NewShootForm>>;
  categoriesList: string[];
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
}

export const ShootAddModal: React.FC<ShootAddModalProps> = ({
  newShoot,
  setNewShoot,
  categoriesList,
  onSubmit,
  onCancel,
}) => {
  const formId = useId();
  const titleRef = useRef<HTMLInputElement>(null);

  return (
    <Modal
      isOpen={true}
      onClose={onCancel}
      variant="floating"
      ariaLabel="Add New Gig"
      manageFocus
      initialFocusRef={titleRef}
    >
      <div className={`${entryDialogStyles.card} max-w-md mx-auto`}>
        <div className={entryDialogStyles.header}>
          <div className="flex items-center gap-3">
            <div className={entryDialogStyles.icon}>
              <Plus size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-strong leading-tight">Add New Gig</h3>
              <p className="text-[11px] text-muted font-medium">Log a new production gig or task</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close new gig"
            onClick={onCancel}
            className={entryDialogStyles.close}
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label htmlFor={`${formId}-title`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
              Gig / Project Title
            </label>
            <input
              id={`${formId}-title`}
              ref={titleRef}
              type="text"
              value={newShoot.title}
              onChange={(e) => setNewShoot({ ...newShoot, title: e.target.value })}
              placeholder="e.g. Wedding Edit, Product Shoot"
              className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-amber-500"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="col-span-1 sm:col-span-2">
              <label htmlFor={`${formId}-date`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                Date
              </label>
              <input
                id={`${formId}-date`}
                type="date"
                value={newShoot.date}
                onChange={(e) => setNewShoot({ ...newShoot, date: e.target.value })}
                className="min-h-11 w-full min-w-0 appearance-none bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-amber-500 box-border"
              />
            </div>
            <div>
              <label htmlFor={`${formId}-category`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                Category
              </label>
              <select
                id={`${formId}-category`}
                value={newShoot.category}
                onChange={(e) => setNewShoot({ ...newShoot, category: e.target.value as ShootCategory })}
                className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-amber-500"
              >
                {categoriesList.map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${formId}-status`} className="text-[10px] text-faint uppercase font-semibold mb-1.5 block">
                Status
              </label>
              <select
                id={`${formId}-status`}
                value={newShoot.status}
                onChange={(e) => setNewShoot({ ...newShoot, status: e.target.value as ShootStatus })}
                className="min-h-11 w-full bg-surface-input border border-strong rounded-xl px-3 py-2.5 text-xs text-strong outline-none focus:border-amber-500"
              >
                <option value="Confirmed">Confirmed</option>
                <option value="Pencil">Pencil</option>
                <option value="Moved">Moved</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
          </div>
          <div className="flex items-center gap-2 pt-4 border-t border-inverse/[0.04]">
            <button
              type="submit"
              className="w-full bg-amber-600 hover:bg-amber-500 text-white font-semibold py-3.5 rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-amber-900/20 transition active:scale-[0.98]"
            >
              <Plus size={16} /> Add Gig
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
};
