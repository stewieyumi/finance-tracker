import React, { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";

interface AssistiveQuickActionButtonProps {
  onClick: () => void;
  idleDelayMs?: number;
}

export const AssistiveQuickActionButton: React.FC<AssistiveQuickActionButtonProps> = ({
  onClick,
  idleDelayMs = 3500,
}) => {
  const [idle, setIdle] = useState(false);
  const timerRef = useRef<number | null>(null);

  const startIdleTimer = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setIdle(true);
    }, idleDelayMs);
  };

  const wakeAndSchedule = () => {
    setIdle(false);
    startIdleTimer();
  };

  useEffect(() => {
    timerRef.current = window.setTimeout(() => {
      setIdle(true);
    }, idleDelayMs);
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [idleDelayMs]);

  return (
    <button
      type="button"
      aria-label="Quick Add"
      title="Quick Add"
      data-guide-target="quick-actions"
      data-idle={idle ? "true" : "false"}
      onMouseEnter={() => {
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        setIdle(false);
      }}
      onMouseLeave={wakeAndSchedule}
      onFocus={() => {
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        setIdle(false);
      }}
      onBlur={wakeAndSchedule}
      onClick={() => {
        wakeAndSchedule();
        onClick();
      }}
      className={`assistive-quick-btn navigation-glass fixed left-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[55] grid size-12 place-items-center rounded-full border border-strong text-strong shadow-lg transition-all duration-500 hover:opacity-100 focus-visible:opacity-100 active:scale-95 sm:bottom-6 ${idle ? "opacity-35" : "opacity-100"}`}
    >
      <Plus size={20} strokeWidth={2.4} aria-hidden="true" />
    </button>
  );
};
