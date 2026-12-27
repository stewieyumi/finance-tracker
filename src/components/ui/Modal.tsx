import React, { useEffect, useRef } from "react";

// Reference-counted body scroll lock so nested/overlapping modals never leave
// document.body.style.overflow stuck at "hidden" when they unmount together.
let activeScrollLockCount = 0;
let unlockedBodyOverflow = "";

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  variant?: "floating" | "sheet";
  ariaLabel?: string;
  ariaLabelledBy?: string;
  role?: string;
  closeOnBackdropClick?: boolean;
  closeOnEscape?: boolean;
  manageFocus?: boolean;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  className?: string;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  children,
  variant = "floating",
  ariaLabel,
  ariaLabelledBy,
  role = "dialog",
  closeOnBackdropClick = true,
  closeOnEscape = true,
  manageFocus = false,
  initialFocusRef,
  className = "",
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen || !manageFocus || !dialog) return;

    const previousFocus = document.activeElement;
    const target = initialFocusRef?.current;
    if (target && dialog.contains(target)) target.focus();
    else dialog.focus();

    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, [isOpen, manageFocus, initialFocusRef]);

  const handleTab = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!manageFocus || event.key !== "Tab") return;

    const dialog = event.currentTarget;
    const controls = Array.from(dialog.querySelectorAll<HTMLElement>(
      'button, a[href], input, select, textarea, [tabindex]'
    )).filter(element =>
      element.tabIndex >= 0 && !element.matches(":disabled") && element.getClientRects().length > 0
    );
    const first = controls[0];
    const last = controls.at(-1);
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  // Reference-counted body scroll lock with exact original overflow restoration
  useEffect(() => {
    if (!isOpen) return;

    if (activeScrollLockCount === 0) {
      unlockedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    activeScrollLockCount += 1;

    return () => {
      activeScrollLockCount = Math.max(0, activeScrollLockCount - 1);
      if (activeScrollLockCount === 0) {
        document.body.style.overflow = unlockedBodyOverflow;
      }
    };
  }, [isOpen]);

  // Escape key handling
  useEffect(() => {
    if (!isOpen || !closeOnEscape) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, closeOnEscape, onClose]);

  if (!isOpen) return null;

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (closeOnBackdropClick && e.target === e.currentTarget) {
      onClose();
    }
  };

  const variantClasses =
    variant === "sheet"
      ? "flex flex-col justify-end sm:justify-center p-0 sm:p-4 pt-[calc(env(safe-area-inset-top)+0.5rem)] sm:pt-4 overflow-y-auto"
      : "flex items-center justify-center [align-items:safe_center] p-4 sm:p-6 pt-[calc(env(safe-area-inset-top)+1rem)] sm:pt-6 overflow-y-auto";

  return (
    <div
      ref={dialogRef}
      tabIndex={manageFocus ? -1 : undefined}
      onKeyDown={handleTab}
      role={role}
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      onClick={handleBackdropClick}
      className={`fixed inset-0 !m-0 z-[100] bg-[var(--bg-modal-scrim)] backdrop-blur-md animate-in fade-in duration-200 ${variantClasses} ${className}`.trim()}
    >
      {children}
    </div>
  );
};
