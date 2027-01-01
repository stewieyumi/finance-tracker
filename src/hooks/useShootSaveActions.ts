import {
  EditFormData,
  Shoot,
  ShootStatus,
  UnifiedFinanceData
} from "../types/finance";
import { getMonthKey, isValidDateKey } from "../utils/dateHelpers";

interface UseShootSaveActionsParams {
  setGlobalData: React.Dispatch<React.SetStateAction<UnifiedFinanceData>>;
  selectedMonth?: string;
  editingId: string | null;
  editForm: EditFormData;
  setEditingId: React.Dispatch<React.SetStateAction<string | null>>;
  showToast: (message: string) => void;
}

const SHOOT_STATUSES: ShootStatus[] = [
  "Pencil",
  "Confirmed",
  "Moved",
  "Cancelled"
];

export function useShootSaveActions({
  setGlobalData,
  selectedMonth,
  editingId,
  editForm,
  setEditingId,
  showToast
}: UseShootSaveActionsParams) {
  const saveShootEdit = () => {
    if (!editingId) return;

    const title = String(editForm.title ?? "").trim();

    if (!title) {
      showToast("Shoot title is required");
      return;
    }

    const category = editForm.category ?? null;

    const status = SHOOT_STATUSES.includes(
      editForm.status as ShootStatus
    )
      ? (editForm.status as ShootStatus)
      : null;

    setGlobalData(prev => ({
      ...prev,
      library: {
        ...prev.library,
        shoots: prev.library.shoots.map(item => {
          if (item.id !== editingId) return item;

          const newStatus = status ?? item.status;
          const nextDate = String(editForm.date ?? item.date ?? "");
          const hasValidDate = Boolean(nextDate.trim() && isValidDateKey(nextDate.trim()));
          const nextCompleted = newStatus === "Cancelled" ? false : item.completed;
          const updatedShoot: Shoot = {
            id: item.id,
            title,
            date: nextDate,
            ...(!hasValidDate ? { startMonth: item.startMonth || selectedMonth || getMonthKey(new Date()) } : {}),
            ...(nextCompleted && item.completedMonth ? { completedMonth: item.completedMonth } : {}),
            category: category ?? item.category,
            status: newStatus,
            completed: nextCompleted
          };

          return updatedShoot;
        })
      },
      updatedAt: Date.now()
    }));

    setEditingId(null);
    showToast("Default saved in Library");
  };

  return {
    saveShootEdit
  };
}
