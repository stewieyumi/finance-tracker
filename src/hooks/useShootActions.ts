import {
  Receivable,
  ReceivableCategory,
  Shoot,
  ShootCategory,
  ShootStatus,
  UnifiedFinanceData
} from "../types/finance";

import { getMonthKey, isValidDateKey } from "../utils/dateHelpers";
import { GIG_BOOKING_STATUSES } from "../utils/gigStatus";
import { generateId } from "../utils/idHelpers";
import { isInflowMoney } from "../utils/noDateInflows";

export interface LinkedInflowDraft {
  amount?: number;
  amountUnspecified?: boolean;
  wallet?: string;
  category?: ReceivableCategory;
  startMonth?: string;
}

interface UseShootActionsParams {
  setGlobalData: React.Dispatch<React.SetStateAction<UnifiedFinanceData>>;
  selectedMonth?: string;
  showToast: (message: string) => void;
}

export function useShootActions({
  setGlobalData,
  selectedMonth,
  showToast
}: UseShootActionsParams) {
  const activeMonth = () => selectedMonth || getMonthKey(new Date());

  const addShoot = (shoot: {
    title: string;
    date: string;
    category: ShootCategory;
    status: ShootStatus;
    startMonth?: string;
    linkedInflow?: LinkedInflowDraft;
  }) => {
    const hasLinkedInflow = Boolean(shoot.linkedInflow);
    const hasValidDate = Boolean(shoot.date?.trim() && isValidDateKey(shoot.date.trim()));
    const anchorMonth = shoot.startMonth || activeMonth();
    setGlobalData(prev => {
      const newShoot: Shoot = {
        id: generateId("s"),
        title: shoot.title,
        date: shoot.date,
        ...(!hasValidDate ? { startMonth: anchorMonth } : {}),
        category: shoot.category || "Other",
        status: shoot.status,
        completed: false
      };

      let nextReceivables = prev.library.receivables;
      if (shoot.linkedInflow) {
        const rawAmt = shoot.linkedInflow.amount ?? 0;
        const amountUnspecified = Boolean(shoot.linkedInflow.amountUnspecified || rawAmt <= 0);
        const amount = amountUnspecified ? 0 : (isInflowMoney(rawAmt) ? rawAmt : 0);
        const fallbackMonth = shoot.linkedInflow.startMonth || anchorMonth;
        const linkedReceivable: Receivable = {
          id: generateId("r"),
          name: shoot.title.trim(),
          amount,
          ...(amountUnspecified ? { amountUnspecified: true } : {}),
          category: shoot.linkedInflow.category || (shoot.category === "Video Edit" ? "Edit" : "Shoot"),
          frequency: hasValidDate ? "By Date" : "No Specific Date",
          wallet: shoot.linkedInflow.wallet || prev.settings?.defaultWallet || prev.settings?.customWallets?.[0]?.id || "main",
          biMonthlyDays: [],
          date: hasValidDate ? shoot.date.trim() : "",
          startMonth: hasValidDate ? "" : fallbackMonth,
          linkedShootId: newShoot.id,
        };
        nextReceivables = [...prev.library.receivables, linkedReceivable];
      }

      return {
        ...prev,
        library: {
          ...prev.library,
          shoots: [...prev.library.shoots, newShoot],
          receivables: nextReceivables,
        },
        updatedAt: Date.now()
      };
    });

    showToast(hasLinkedInflow ? `Added ${shoot.title} with linked inflow` : `Added ${shoot.title}`);
  };

const toggleShootCompletion = (id: string) => {
  const currentMonth = activeMonth();
  setGlobalData(prev => {
    const targetShoot = prev.library.shoots.find(s => s.id === id);
    if (!targetShoot || targetShoot.status === "Cancelled") {
      return prev; // Bail out completely to avoid unnecessary cloud pushes
    }

    const nextCompleted = !targetShoot.completed;
    return {
      ...prev,
      library: {
        ...prev.library,
        shoots: prev.library.shoots.map(item => {
          if (item.id !== id) return item;
          const { completedMonth: _prevCompletedMonth, ...rest } = item;
          return {
            ...rest,
            completed: nextCompleted,
            ...(nextCompleted ? { completedMonth: currentMonth } : {}),
          };
        })
      },
      updatedAt: Date.now()
    };
  });
};

const changeShootStatus = (id: string, status: ShootStatus) => {
  if (!GIG_BOOKING_STATUSES.includes(status)) return;
  const currentMonth = activeMonth();
  setGlobalData(prev => {
    const target = prev.library.shoots.find(shoot => shoot.id === id);
    if (!target || target.status === status) return prev;
    return {
      ...prev,
      library: {
        ...prev.library,
        shoots: prev.library.shoots.map(shoot => {
          if (shoot.id !== id) return shoot;
          if (status === "Cancelled") {
            const { completedMonth: _cleared, ...rest } = shoot;
            const hasValidDate = Boolean(shoot.date?.trim() && isValidDateKey(shoot.date.trim()));
            return {
              ...rest,
              status,
              completed: false,
              ...(!hasValidDate && !shoot.startMonth ? { startMonth: currentMonth } : {}),
            };
          }
          return { ...shoot, status };
        }),
      },
      updatedAt: Date.now(),
    };
  });
};

const deleteShoot = (id: string) => {
  if (!confirm("Delete this shoot from your library?")) return;

  setGlobalData(prev => ({
    ...prev,
    library: {
      ...prev.library,
      shoots: prev.library.shoots.filter(
        shoot => shoot.id !== id
      ),
      receivables: prev.library.receivables.map(rec => {
        if (rec.linkedShootId !== id) return rec;
        const { linkedShootId: _removed, ...rest } = rec;
        return rest;
      }),
    },
    updatedAt: Date.now()
  }));

  showToast("Shoot deleted");
};

  return {
    addShoot,
    toggleShootCompletion,
    changeShootStatus,
    deleteShoot
  };
}