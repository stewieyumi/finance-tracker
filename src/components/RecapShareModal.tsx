import React, { useEffect, useRef, useState } from "react";
import { X, Share2, Download, Link2, Check, EyeOff, Eye, Sparkles } from "lucide-react";
import type { MonthlyRecap } from "../utils/monthlyRecap";
import {
  STORY_THEMES,
  type StoryCardThemeId,
  buildRecapShareFilename,
  copyAppLinkToClipboard,
  generateRecapStoryBlob,
  renderRecapStoryToCanvas,
  resolveAppShareUrl,
  shareRecapToStory,
  triggerBlobDownload,
} from "../utils/recapShareCard";
import { Modal } from "./ui/Modal";

interface RecapShareModalProps {
  isOpen: boolean;
  recap: MonthlyRecap | null;
  onClose: () => void;
}

export const RecapShareModal: React.FC<RecapShareModalProps> = ({
  isOpen,
  recap,
  onClose,
}) => {
  const [theme, setTheme] = useState<StoryCardThemeId>("midnight");
  const [hideAmounts, setHideAmounts] = useState(true);
  const [busyAction, setBusyAction] = useState<"share" | "save" | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [linkCopied, setLinkCopied] = useState(false);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!isOpen || !recap || !previewCanvasRef.current) return;
    renderRecapStoryToCanvas(previewCanvasRef.current, recap, { theme, hideAmounts });
  }, [isOpen, recap, theme, hideAmounts]);

  if (!isOpen || !recap) return null;

  const { displayHost } = resolveAppShareUrl();
  const isYear = recap.scope === "year";
  const heading = isYear
    ? recap.isYearToDate
      ? `Share ${recap.month} Recap`
      : `Share ${recap.month} Wrapped`
    : `Share ${recap.month} Recap`;

  const handleShare = async () => {
    setBusyAction("share");
    setStatusMessage("");
    try {
      const outcome = await shareRecapToStory(recap, { theme, hideAmounts });
      if (outcome === "shared") {
        setStatusMessage("Ready to post to Stories!");
      } else if (outcome === "downloaded") {
        setStatusMessage("Story PNG saved & app link copied — add it to Instagram or Facebook Stories.");
      }
    } catch {
      setStatusMessage("Could not generate the story image. Please try again.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSave = async () => {
    setBusyAction("save");
    setStatusMessage("");
    try {
      const blob = await generateRecapStoryBlob(recap, { theme, hideAmounts });
      triggerBlobDownload(blob, buildRecapShareFilename(recap));
      setStatusMessage("Saved 9:16 Story PNG to your device.");
    } catch {
      setStatusMessage("Could not save the image. Please try again.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyLink = async () => {
    const ok = await copyAppLinkToClipboard();
    if (ok) {
      setLinkCopied(true);
      setStatusMessage(`Copied ${displayHost} — paste into a Story Link Sticker.`);
      window.setTimeout(() => setLinkCopied(false), 2000);
    } else {
      setStatusMessage(`Share link: ${displayHost}`);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      variant="floating"
      ariaLabel={heading}
      manageFocus
    >
      <div className="bg-surface-elevated border border-subtle rounded-3xl w-full max-w-md mx-auto shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden">
        {/* Header */}
        <header className="shrink-0 flex items-center justify-between gap-3 px-5 py-3.5 border-b border-subtle">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-amber-500/15 text-amber-400">
              <Sparkles size={15} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-strong truncate">{heading}</h3>
              <p className="text-[11px] text-muted">9:16 Instagram &amp; Facebook Story</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share story modal"
            className="grid min-h-9 min-w-9 place-items-center rounded-full text-faint hover:bg-fill hover:text-strong transition"
          >
            <X size={17} />
          </button>
        </header>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Live 9:16 Story Preview */}
          <div className="flex justify-center">
            <div className="relative w-[220px] sm:w-[240px] aspect-[9/16] rounded-2xl overflow-hidden border border-inverse/15 shadow-xl bg-slate-950">
              <canvas
                ref={previewCanvasRef}
                aria-label={`${recap.month} story card preview`}
                className="h-full w-full object-contain block"
              />
            </div>
          </div>

          {/* Theme Swatches + Privacy Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-subtle bg-surface p-3">
            <div className="flex items-center gap-1.5" role="group" aria-label="Story card theme">
              {STORY_THEMES.map(item => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={theme === item.id}
                  onClick={() => setTheme(item.id)}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition ${
                    theme === item.id
                      ? "border-blue-500/50 bg-blue-500/15 text-strong"
                      : "border-transparent bg-fill text-muted hover:text-primary"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-3 w-3 rounded-full bg-gradient-to-br ${item.swatch}`}
                  />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              aria-pressed={hideAmounts}
              onClick={() => setHideAmounts(prev => !prev)}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition ${
                hideAmounts
                  ? "border-emerald-500/35 bg-emerald-500/15 text-positive"
                  : "border-subtle bg-fill text-muted hover:text-primary"
              }`}
            >
              {hideAmounts ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
              <span>{hideAmounts ? "Amounts hidden" : "Amounts shown"}</span>
            </button>
          </div>

          {statusMessage && (
            <p role="status" className="rounded-xl border border-subtle bg-surface-sunken px-3 py-2 text-center text-xs text-primary">
              {statusMessage}
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <footer className="shrink-0 border-t border-subtle px-5 py-3.5 space-y-2 bg-surface-elevated">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleShare()}
            className="w-full min-h-11 rounded-xl bg-gradient-to-r from-indigo-600 via-purple-600 to-amber-500 hover:brightness-110 text-white text-xs font-bold shadow-lg transition flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Share2 size={14} aria-hidden="true" />
            <span>{busyAction === "share" ? "Preparing Story..." : "Share to Story"}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleSave()}
              className="min-h-10 rounded-xl bg-fill hover:bg-fill-strong text-primary text-xs font-semibold transition flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              <Download size={13} aria-hidden="true" />
              <span>{busyAction === "save" ? "Saving..." : "Save PNG"}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="min-h-10 rounded-xl bg-fill hover:bg-fill-strong text-primary text-xs font-semibold transition flex items-center justify-center gap-1.5"
            >
              {linkCopied ? <Check size={13} className="text-positive" aria-hidden="true" /> : <Link2 size={13} aria-hidden="true" />}
              <span>{linkCopied ? "Link Copied" : "Copy App Link"}</span>
            </button>
          </div>
        </footer>
      </div>
    </Modal>
  );
};
