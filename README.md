# Finance Tracker

A personal finance, budgeting, and freelance production management web app built with React, TypeScript, Tailwind CSS, and Vercel Serverless Functions. Designed for both **regular paydays** and **irregular/freelance income**, with mobile-first UX, Light/Dark/System themes, multi-currency formatting, cloud sync, and an iPhone Quick Actions Apple Shortcut.

---

## Key Features

### Money & Cash Tracking
- **Wallets & Savings Reserves** — Track bank accounts, e-wallets, and cash on hand in one place. Mark any wallet for **Savings** to set aside planning reserves (reducing Safe to Spend and Budget Plan cash without locking real spending or faking transfers).
- **Expenses & AI Receipt Scanner** — Log daily spending manually, reuse frequent expenses, or scan receipts/screenshots with Gemini AI (`POST /api/scan`) with duplicate detection and explicit review before deducting.
- **Historical Ledger & Transaction History** — Unified searchable history across expenses, paid bills, received inflows, transfers, and transfer fees, with month and exact date-range filtering, CSV export, and Undo/Redo payment history.
- **Multi-Currency & Locale Support** — Switch display currency across **10 currencies** (`PHP`, `USD`, `EUR`, `GBP`, `JPY`, `SGD`, `AUD`, `CAD`, `KRW`, `INR`) in **Settings → General**. Formatting updates across every screen, summary, notification, and export without altering or converting saved balances.

### Planning, Bills & Income
- **Bills & Income (`Commitments`, `Inflows`, `Gigs & Tasks`)** — Track recurring bills, subscriptions, loan/installment payoff progress, pay-ahead settlements, partial or full inflow receipts, final-month recurring endings, and freelance gigs/tasks.
- **Cash-Based Budget Plan & Auto-Distribute** — Build a budget directly from available cash after Savings (no fixed salary required), get daily spending guidance with optional monthly rollover, run a **Financial Checkup** with an optional **Emergency Fund** goal, and allocate income or existing cash with **Auto-Distribute**.
- **Multiple Goals & Sinking Funds** — Create multiple savings goals with optional sub-goal checklists, pin your featured goal to the Dashboard, and track progress from a wallet balance, Savings reserve, linked Sinking Fund commitments, or manual deposits.
- **Runway & Yearly Overview** — Inspect Safe to Spend, 6-month Cashflow Momentum, Debt Runway, Goal Projections, and full-year scheduled vs. actual totals.

### Fast Capture, Import & Sync
- **3-in-1 iPhone Apple Shortcut** — Log an **Expense**, **Transfer**, or **Add Money** directly from iPhone Back Tap, Action Button, or Control Center using a private 90-day shortcut key (`POST /api/quick-expense`) with built-in renewal and update notifications.
- **Import & Export Notes (AI + Offline)** — Paste commitments, inflows, gigs/tasks, expenses, or wallet balances from Apple Notes / Google Keep and review each item step by step before saving (`POST /api/parse-notes` with full offline parser fallback). Export your data back to clean plain-text Notes anytime.
- **Guided First Setup & Interactive Tours** — 6-step onboarding with work presets, real starting wallet balances, optional commitments, contextual first-visit guides across 22 areas, an interactive spotlight tour, and a **What's New** feature spotlight.
- **Cloud Sync, JSON Backups & Privacy Mode** — Google Sign-In with revision-guarded Upstash Redis cloud sync, conflict resolution, one-tap **Copy Summary**, encrypted JSON backup export/import with a 30-day backup reminder, Privacy Mode balance blur (`P`), and installable PWA guidance.
- **Optional Calendar Sync** — Export bills/paydays to `.ics`, or connect per-user **Apple Calendar (iCloud)** via CalDAV with encrypted app-specific credentials.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS 3, Lucide React |
| **Backend** | Vercel Serverless Functions (`api/`), Upstash Redis (`@upstash/redis`) |
| **Auth & Integrations** | Google Identity Services (`@react-oauth/google`, `google-auth-library`), Google Gemini API, Apple iCloud CalDAV (`tsdav`, `ical.js`) |
| **Quality & Testing** | TypeScript (`tsc`), Oxlint, Vitest + React Testing Library, Playwright (Chromium), Disposable Redis Sync Suite |

---

## Local Setup & Development

### Prerequisites
- **Node.js 26** (matches CI)
- **npm** (lockfile-managed via `npm ci`)

### 1. Install dependencies
```sh
npm ci
```

### 2. Configure `.env.local`
Create `.env.local` in the project root with your **public** Google OAuth web client ID:

```dotenv
VITE_GOOGLE_CLIENT_ID=YOUR_PUBLIC_CLIENT_ID.apps.googleusercontent.com
```

> `npm run build` requires a nonblank `VITE_GOOGLE_CLIENT_ID`. Vite embeds this public value at build time; changing a runtime variable later does not rewrite an already-built bundle. Configure your local origin (for example `http://localhost:5173`) in your Google OAuth client for real local sign-in.

### 3. Run the dev server
```sh
npm run dev
```

---

## Environment Variables

Keep all server secrets out of `VITE_` variables and out of Git.

| Variable | Scope | Required For | Notes |
| --- | --- | --- | --- |
| `VITE_GOOGLE_CLIENT_ID` | Client + Server | Build, Google Sign-In & server token verification | Public OAuth Web Client ID |
| `KV_REST_API_URL` | Server only | Cloud Sync, Sessions, Quick Expense, AI Quotas, Apple Calendar | Upstash Redis REST URL |
| `KV_REST_API_TOKEN` | Server only | Cloud Sync, Sessions, Quick Expense, AI Quotas, Apple Calendar | Upstash Redis REST Token |
| `GEMINI_API_KEY` | Server only | Receipt Scanner (`/api/scan`) & AI Notes Import (`/api/parse-notes`) | Optional; offline Notes import works without it |
| `AI_DAILY_SCAN_LIMIT` | Server only | Receipt Scanner daily quota per user | Optional; defaults to `30` |
| `AI_DAILY_NOTES_LIMIT` | Server only | AI Notes Import daily quota per user | Optional; defaults to `30` |
| `CALENDAR_ENCRYPTION_KEY` | Server only | Per-user Apple Calendar (iCloud) connections | 32 random bytes base64 (`openssl rand -base64 32`); keep stable across redeploys |
| `NOTION_API_SECRET` | Server only | Owner-only Notion Gigs sync (`/api/notion`) | Optional; gated to `ALLOWED_GOOGLE_EMAIL` |
| `NOTION_DATABASE_ID` | Server only | Owner-only Notion Gigs sync (`/api/notion`) | Optional |
| `ALLOWED_GOOGLE_EMAIL` | Server only | Owner-only Notion sync gating | Optional; only this account sees Notion sync controls |

---

## Verification & Testing

### Full verification suite (typecheck, lint, API runtime, unit tests, production build)
To run the same credential-free check CI executes (using a synthetic public client ID fixture):

```sh
VITE_GOOGLE_CLIENT_ID=000000000000-ci-build.apps.googleusercontent.com npm run verify
```

### Browser smoke & responsive suite (Playwright)
```sh
npx playwright install chromium
npm run test:browser
```
Builds the app with a synthetic client ID, serves it on `http://127.0.0.1:5188`, and runs isolated Chromium flows across mobile and desktop viewports in Light and Dark themes (with in-memory stubbed auth/sync and blocked unexpected external calls).

### Real Redis sync integration suite
Requires local `redis-server` and `redis-cli` binaries ([Redis install docs](https://redis.io/docs/latest/operate/oss_and_stack/install/install-redis/); override paths with `REDIS_SERVER_BIN` / `REDIS_CLI_BIN` if needed):

```sh
npm run test:sync-redis
```
Spins up a temporary private Unix-socket Redis instance with persistence disabled to verify optimistic concurrency, stale-revision rejection, conflict recovery, account isolation, and atomic account deletion.

### Dependency audit
```sh
npm audit
npm audit --omit=dev
```

---

## Project Structure

```text
├── api/                 # 8 Vercel serverless endpoints + _*.test.ts tests
│   ├── account.ts       # Atomic account & connection deletion (DELETE /api/account)
│   ├── apple-calendar.ts# Per-user encrypted iCloud CalDAV sync
│   ├── notion.ts        # Owner-only Notion gigs sync
│   ├── parse-notes.ts   # Gemini AI notes parser (with daily quota)
│   ├── quick-expense.ts # iPhone Apple Shortcut connection & 3-in-1 logging
│   ├── scan.ts          # Gemini AI receipt scanner (with daily quota)
│   ├── session.ts       # Bound app session creation, validation & capabilities
│   └── sync.ts          # Revision-guarded Redis financial snapshot sync
├── server/              # Shared server modules (sessions, AI quotas, Apple Calendar, account lifecycle)
├── src/
│   ├── components/      # Tabs, modals, onboarding, guided tour, shortcut setup, legal docs
│   ├── constants/       # Initial data, work presets, release updates, config
│   ├── hooks/           # Cloud sync, financial calculations, action hooks, notifications, theme
│   ├── types/           # Core TypeScript domain types
│   └── utils/           # Budgeting, currency/locale, debt, goals, notes import/export, summaries, validation
├── tests/browser/       # Playwright end-to-end & responsive-fit specs (*.pw.ts)
├── public/shortcuts/    # Downloadable .shortcut fallback for iPhone Quick Actions
└── vercel.json          # Production HTTP security headers (CSP, HSTS, COOP, frame-ancestors)
```

> **Vercel Packaging Note:** Test files inside `api/` use the `_*.test.ts` prefix so Vercel excludes them from serverless function discovery. `npm run test:api-runtime` enforces this rule and verifies all 8 API routes load cleanly.

---

## Security & Data Safety

- **Per-User Data Isolation** — Every cloud snapshot, session, shortcut token, AI quota counter, and encrypted iCloud credential is scoped strictly to the verified Google account subject (`sub`).
- **Optimistic Concurrency & Conflict Protection** — Cloud sync (`api/sync.ts`) uses atomic Lua revision checks in Redis so stale tabs or devices cannot silently overwrite newer balances; conflicts present a side-by-side local vs. cloud choice.
- **Encrypted Calendar Credentials** — Per-user Apple Calendar app-specific passwords are encrypted with AES-256-GCM using `CALENDAR_ENCRYPTION_KEY`, bound to the user's Google subject, and stored separately from financial snapshots and backups.
- **Security Headers & AI Quotas** — `vercel.json` enforces Content-Security-Policy, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `HSTS`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `COOP: same-origin-allow-popups`. AI endpoints enforce Redis-backed per-user daily caps.
- **Account Deletion** — **Settings → Account** supports full JSON export and atomic account deletion (`DELETE /api/account`), revoking active sessions, removing stored finance records, encrypted calendar credentials, and shortcut keys, and writing a generation marker to prevent stale devices from reviving deleted data.
- **Financial Accuracy Invariants** — Planning tools (Budget Plan, Wallet Savings, Goals, Emergency Fund, Copy Summary) never mutate real wallet balances; all monetary inputs validate to cent precision; backups and sync payloads pass strict schema validation before load.

---

## iPhone Apple Shortcut & App Installation

- **Quick Expense Shortcut** — Open **Settings → General → Quick Expense** (or tap the prompt in the **Expenses** tab) to create a private 90-day key and install the 3-in-1 Apple Shortcut (**Expense**, **Transfer**, and **Add Money**). Keys can be renewed before expiry without editing Apple Shortcuts, and users on older shortcut versions are automatically notified to update.
- **Install as an App (PWA)** — Use the Dashboard install helper or **Account → Install app** for native Chrome/Edge installation or step-by-step iPhone/iPad/Mac Safari Home Screen instructions. (Cloud sync, receipt scanning, and automatic Shortcut saving require an active internet connection.)
