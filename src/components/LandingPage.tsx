import React, { useState } from 'react';
import { GoogleLogin } from '@react-oauth/google';
import { ShieldCheck, Cloud, UserMinus, Wallet, Calendar, Target, HardDrive } from 'lucide-react';
import { LegalDocsModal, type LegalDocTab } from './LegalDocsModal';

interface LandingPageProps {
  onGoogleSuccess: (res: { credential?: string }) => void;
  onContinueAsGuest?: () => void;
  hasExistingGuestData?: boolean;
  signInError?: string;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onGoogleSuccess,
  onContinueAsGuest,
  hasExistingGuestData = false,
  signInError,
}) => {
  const [lastProfile, setLastProfile] = useState<any>(() => {
    try {
      const saved = window.localStorage?.getItem('ft_last_profile');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [legalTab, setLegalTab] = useState<LegalDocTab | null>(null);

  const handleSwitchAccount = () => {
    localStorage.removeItem('ft_last_profile');
    setLastProfile(null);
  };

  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center overflow-x-hidden bg-shell px-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-[calc(env(safe-area-inset-top)+1.5rem)] font-sans text-text-secondary">
      {/* Background Glow */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-96 h-96 bg-blue-600/20 blur-[120px] rounded-full" />
      </div>

      <div className="z-10 my-auto flex w-full max-w-md flex-col items-center">
        {lastProfile ? (
          // META-STYLE "WELCOME BACK" UI
          <div className="w-full flex flex-col items-center animate-in fade-in zoom-in-95 duration-500">
            <div className="relative mb-5">
              <img src={lastProfile.picture || "/icon-192.png"} alt="Profile" className="w-24 h-24 rounded-full border border-inverse/[0.1] shadow-2xl shadow-blue-900/30 object-cover bg-fill" />
              <div className="absolute bottom-1 right-1 w-5 h-5 bg-emerald-500 border-[2.5px] border-shell rounded-full shadow-sm"></div>
            </div>
            <h1 className="text-2xl font-bold text-strong mb-1 tracking-tight">Welcome back,</h1>
            <h2 className="text-xl font-semibold text-primary mb-8">{typeof lastProfile.name === 'string' && lastProfile.name.trim() ? lastProfile.name.trim().split(' ')[0] : 'there'}</h2>

            <div className="w-full bg-surface-elevated/80 backdrop-blur-xl border border-inverse/[0.08] p-6 rounded-3xl shadow-2xl flex flex-col items-center gap-5">
              <div className="google-sign-in-frame">
                <GoogleLogin onSuccess={onGoogleSuccess} onError={() => alert('Google Sign-In Failed')} theme="filled_black" shape="pill" size="large" text="continue_with" />
              </div>
              
              <div className="w-full h-[1px] bg-inverse/[0.05]" />
              
              <button onClick={handleSwitchAccount} className="flex items-center gap-2 text-xs text-faint hover:text-strong transition font-medium py-1">
                <UserMinus size={14} /> Log into another account
              </button>
              {onContinueAsGuest && (
                <button
                  type="button"
                  onClick={onContinueAsGuest}
                  className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-subtle bg-fill px-4 text-xs font-semibold text-primary transition hover:bg-fill-strong"
                >
                  <HardDrive size={14} aria-hidden="true" className="text-blue-400" />
                  {hasExistingGuestData ? 'Continue in local mode' : 'Try without signing in'}
                </button>
              )}
            </div>
          </div>
        ) : (
          // GENERIC NEW USER UI
          <div className="w-full flex flex-col items-center animate-in fade-in zoom-in-95 duration-500">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-emerald-500 p-[1px] mb-4 shadow-2xl shadow-blue-900/20">
              <div className="w-full h-full bg-surface-sunken rounded-2xl flex items-center justify-center">
                <img src="/icon-192.png" alt="Finance Tracker Logo" className="w-8 h-8 object-contain drop-shadow-lg" />
              </div>
            </div>

            <h1 className="text-2xl font-bold text-strong mb-1.5 tracking-tight">Finance Tracker</h1>
            <p className="text-muted text-xs sm:text-sm text-center mb-5 max-w-xs leading-relaxed">
              Track wallets, bills, income, gigs, and goals in one calm workspace.
            </p>

            {/* Primary Sign-in Card above the fold */}
            <div className="w-full bg-surface-elevated/85 backdrop-blur-xl border border-inverse/[0.08] p-5 sm:p-6 rounded-3xl shadow-2xl flex flex-col items-center gap-4">
              <div className="google-sign-in-frame">
                <GoogleLogin onSuccess={onGoogleSuccess} onError={() => alert('Google Sign-In Failed')} theme="filled_black" shape="pill" size="large" text="continue_with" />
              </div>

              {onContinueAsGuest && (
                <div className="w-full space-y-1.5 text-center">
                  <button
                    type="button"
                    onClick={onContinueAsGuest}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-subtle bg-fill px-4 text-xs font-semibold text-primary transition hover:bg-fill-strong"
                  >
                    <HardDrive size={15} aria-hidden="true" className="text-blue-400" />
                    {hasExistingGuestData ? 'Continue in local mode' : 'Try without signing in'}
                  </button>
                  <p className="text-[11px] text-muted">
                    Saves privately on this device. Sign in with Google anytime to sync.
                  </p>
                </div>
              )}

              <div className="w-full h-[1px] bg-inverse/[0.06]" />

              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-muted">
                <span className="inline-flex items-center gap-1.5"><Cloud size={13} className="text-blue-400 shrink-0" aria-hidden="true" /> Cross-device sync</span>
                <span className="inline-flex items-center gap-1.5"><ShieldCheck size={13} className="text-emerald-400 shrink-0" aria-hidden="true" /> Private &amp; isolated</span>
              </div>
            </div>

            {/* Compact Feature Strip below sign-in */}
            <div className="mt-4 w-full grid grid-cols-3 gap-2">
              <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-subtle bg-surface-elevated/60 px-2.5 py-3 text-center">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-500/15 text-emerald-400">
                  <Wallet size={14} aria-hidden="true" />
                </span>
                <span className="text-[11px] font-semibold leading-tight text-primary">Wallets &amp; Safe to Spend</span>
              </div>
              <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-subtle bg-surface-elevated/60 px-2.5 py-3 text-center">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-500/15 text-blue-400">
                  <Calendar size={14} aria-hidden="true" />
                </span>
                <span className="text-[11px] font-semibold leading-tight text-primary">Bills, Inflows &amp; Notes</span>
              </div>
              <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-subtle bg-surface-elevated/60 px-2.5 py-3 text-center">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-purple-500/15 text-purple-400">
                  <Target size={14} aria-hidden="true" />
                </span>
                <span className="text-[11px] font-semibold leading-tight text-primary">Goals &amp; Payday Pace</span>
              </div>
            </div>
          </div>
        )}
        {signInError && <p role="alert" className="warning-material mt-4 w-full rounded-xl p-3 text-sm">{signInError}</p>}
        <div className="mt-6 flex items-center justify-center gap-3 text-xs text-muted">
          <button
            type="button"
            onClick={() => setLegalTab("privacy")}
            className="min-h-9 rounded-lg px-2 underline-offset-4 transition hover:text-strong hover:underline"
          >
            Privacy Policy
          </button>
          <span aria-hidden="true" className="text-faint">·</span>
          <button
            type="button"
            onClick={() => setLegalTab("terms")}
            className="min-h-9 rounded-lg px-2 underline-offset-4 transition hover:text-strong hover:underline"
          >
            Terms of Service
          </button>
        </div>
      </div>
      <LegalDocsModal
        isOpen={legalTab !== null}
        initialTab={legalTab ?? "privacy"}
        onClose={() => setLegalTab(null)}
      />
    </div>
  );
};
