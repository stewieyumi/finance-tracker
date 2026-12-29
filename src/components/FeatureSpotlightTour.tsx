import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Sparkles, ArrowLeft, ArrowRight, CheckCircle2 } from "lucide-react";
import { Modal } from "./ui/Modal";
import type { TabType } from "./BottomNav";
import type { ReleaseUpdate } from "../constants/releaseUpdates";

interface FeatureSpotlightTourProps {
  release: ReleaseUpdate;
  onNavigate?: (tab: TabType, opsTab?: "bills" | "inflows" | "gigs") => void;
  onClose: () => void;
}

interface SpotlightLayout {
  highlight?: { left: number; top: number; width: number; height: number };
  left: number;
  top: number;
  width: number;
  maxHeight: number;
}

export const FeatureSpotlightTour: React.FC<FeatureSpotlightTourProps> = ({
  release,
  onNavigate,
  onClose,
}) => {
  const [index, setIndex] = useState(0);
  const [layout, setLayout] = useState<SpotlightLayout>();
  const panelRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const observerRef = useRef<ResizeObserver | undefined>(undefined);
  const rafRef = useRef<number>(0);
  const retryTimerRef = useRef<number>(0);

  const features = release.features;
  const feature = features[index];
  const isLast = index === features.length - 1;

  // Switch tab/sub-tab so the target element is mounted before measuring
  useEffect(() => {
    if (feature?.tab && onNavigate) {
      onNavigate(feature.tab, feature.opsTab);
    }
  }, [feature?.id, feature?.tab, feature?.opsTab, onNavigate]);

  useLayoutEffect(() => {
    if (!feature) return;

    const findTarget = () =>
      document.querySelector<HTMLElement>(feature.targetSelector);

    const position = () => {
      const target = findTarget();
      const viewport = window.visualViewport;
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const cardWidth = Math.min(360, width - 32);
      const cardHeight = Math.min(panelRef.current?.offsetHeight || 280, height - 32);
      const rect = target?.getBoundingClientRect();
      const visible = Boolean(
        rect && rect.width > 0 && rect.height > 0 && rect.bottom > y && rect.top < y + height
      );
      const highlight = visible && rect
        ? { left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 }
        : undefined;
      const top = visible && rect
        ? (rect.top - cardHeight - 20 >= y + 16 ? rect.top - cardHeight - 20 : rect.bottom + 20)
        : y + (height - cardHeight) / 2;

      setLayout({
        highlight,
        left: Math.max(
          x + 16,
          Math.min(
            (rect && visible ? rect.left + rect.width / 2 : x + width / 2) - cardWidth / 2,
            x + width - cardWidth - 16
          )
        ),
        top: Math.max(y + 16, Math.min(top, y + height - cardHeight - 16)),
        width: cardWidth,
        maxHeight: height - 32,
      });

      return Boolean(target && visible);
    };

    const locate = (attempt: number) => {
      const target = findTarget();
      if (target) {
        target.scrollIntoView?.({ block: "nearest", behavior: "instant" });
      }
      const found = position();
      if (typeof ResizeObserver !== "undefined") {
        observerRef.current?.disconnect();
        const nextObserver = new ResizeObserver(position);
        observerRef.current = nextObserver;
        if (panelRef.current) nextObserver.observe(panelRef.current);
        if (target) nextObserver.observe(target);
      }
      if (!found && attempt < 10) {
        retryTimerRef.current = window.setTimeout(() => {
          rafRef.current = requestAnimationFrame(() => locate(attempt + 1));
        }, 80);
      }
    };

    rafRef.current = requestAnimationFrame(() => locate(0));
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    window.visualViewport?.addEventListener("resize", position);
    window.visualViewport?.addEventListener("scroll", position);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.clearTimeout(retryTimerRef.current);
      observerRef.current?.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      window.visualViewport?.removeEventListener("resize", position);
      window.visualViewport?.removeEventListener("scroll", position);
    };
  }, [feature]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => headingRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [index]);

  if (!feature) return null;

  return (
    <Modal
      isOpen
      onClose={onClose}
      ariaLabel={`What's new: ${release.title}`}
      manageFocus
      initialFocusRef={headingRef}
      closeOnBackdropClick={false}
      closeOnEscape={false}
      className="!block !overflow-hidden !bg-transparent !p-0 !backdrop-blur-none"
    >
      <div
        className="absolute inset-0"
        onKeyDown={event => {
          if (event.key === "Escape") {
            event.stopPropagation();
            onClose();
          } else if (event.key !== "Tab") {
            event.stopPropagation();
          }
        }}
      >
        {layout?.highlight ? (
          <div
            data-testid="feature-spotlight"
            data-feature-id={feature.id}
            aria-hidden="true"
            className="pointer-events-none fixed rounded-2xl border-2 border-blue-400 transition-all duration-200"
            style={{ ...layout.highlight, boxShadow: "0 0 0 9999px rgba(0,0,0,0.55)" }}
          />
        ) : (
          <div aria-hidden="true" className="absolute inset-0 bg-black/55" />
        )}

        <div
          ref={panelRef}
          style={
            layout
              ? {
                  position: "fixed",
                  left: layout.left,
                  top: layout.top,
                  width: layout.width,
                  maxHeight: layout.maxHeight,
                }
              : { position: "fixed", left: 16, top: 16, width: "calc(100% - 32px)", maxWidth: 360 }
          }
          className="relative overflow-y-auto rounded-3xl border border-subtle bg-surface-modal p-5 text-primary shadow-2xl motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400">
              <Sparkles size={14} aria-hidden="true" />
              What’s New · {index + 1} of {features.length}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 rounded-xl px-2.5 text-xs font-medium text-muted hover:bg-fill"
            >
              Close
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {feature.badge && (
              <span className="rounded-full border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-400">
                {feature.badge}
              </span>
            )}
            <span className="text-[11px] text-faint">{release.date}</span>
          </div>

          <h2 ref={headingRef} tabIndex={-1} className="mt-1.5 text-lg font-bold text-strong outline-none">
            {feature.title}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">{feature.summary}</p>
          {feature.details && (
            <p className="mt-2.5 rounded-2xl border border-subtle bg-surface-sunken p-3 text-xs leading-relaxed text-secondary">
              {feature.details}
            </p>
          )}

          <div className="mt-5 flex gap-2">
            {index > 0 && (
              <button
                type="button"
                onClick={() => setIndex(prev => prev - 1)}
                className="inline-flex min-h-11 items-center justify-center gap-1 rounded-xl bg-fill px-3.5 text-sm font-semibold hover:bg-fill-strong"
              >
                <ArrowLeft size={14} aria-hidden="true" /> Back
              </button>
            )}
            <button
              type="button"
              onClick={isLast ? onClose : () => setIndex(prev => prev + 1)}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-500"
            >
              {isLast ? (
                <>
                  <CheckCircle2 size={15} aria-hidden="true" /> Got it
                </>
              ) : (
                <>
                  Next <ArrowRight size={14} aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
