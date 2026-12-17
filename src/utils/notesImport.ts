import type {
  Bill,
  BillType,
  CustomWallet,
  Expense,
  ExpenseCategory,
  Receivable,
  ReceivableFrequency,
  UnifiedFinanceData,
} from "../types/finance";
import { isValidDateKey } from "./dateHelpers";
import { isBudgetMonth } from "./budgeting";
import { expenseCents, makeExpenseChange, validExpenseRevisions } from "./expenseChanges";
import {
  applyWalletTransaction,
  getSafeWalletBalance,
  hasSufficientWalletBalance,
} from "./financeHelpers";
import { generateId } from "./idHelpers";
import { isValidFinanceData } from "./validationHelpers";
import { enabledSavingsWalletIds } from "./walletSavings";

export const NOTE_EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  "Food & Dining",
  "Transport",
  "Utilities",
  "Laundry & Home",
  "Shopping",
  "Other",
];

const NEW_WALLET_COLORS = [
  "text-emerald-400",
  "text-blue-400",
  "text-cyan-400",
  "text-purple-400",
  "text-amber-400",
  "text-indigo-400",
  "text-rose-400",
];

export interface ParsedNoteWallet {
  id: string;
  selected: boolean;
  label: string;
  balance: number;
  matchedWalletId: string | null;
  useForSavings: boolean;
}

export interface ParsedNoteExpense {
  id: string;
  selected: boolean;
  merchant: string;
  amount: number;
  category: ExpenseCategory;
  walletRef: string;
  date: string;
}

export interface ParsedNoteBill {
  id: string;
  selected: boolean;
  name: string;
  amount: number;
  dueDay: string;
  type: BillType;
  walletRef: string;
  startMonth?: string;
  endMonth?: string;
}

export type ReviewItemKind = "bill" | "expense" | "wallet" | "inflow";

export interface ReviewQueueItem {
  id: string;
  kind: ReviewItemKind;
  status: "pending" | "kept" | "removed";
  name: string;
  amount: number;
  walletRef: string;
  // Wallet fields
  matchedWalletId: string | null;
  useForSavings: boolean;
  // Commitment / Bill fields
  dueDay: string;
  billType: BillType;
  startMonth: string;
  endMonth: string;
  // Expense fields
  category: ExpenseCategory;
  date: string;
  // Inflow fields
  frequency: ReceivableFrequency;
}

export interface AiParsedNoteItem {
  kind: ReviewItemKind;
  name: string;
  amount: number;
  walletHint?: string;
  billType?: BillType;
  dueDay?: number;
  startMonth?: string;
  endMonth?: string;
  category?: ExpenseCategory;
  date?: string;
  frequency?: ReceivableFrequency;
  useForSavings?: boolean;
}

export interface ParsedNoteInflow {
  id: string;
  selected: boolean;
  name: string;
  amount: number;
  frequency: ReceivableFrequency;
  date?: string;
  walletRef: string;
}

export interface NotesParseResult {
  wallets: ParsedNoteWallet[];
  expenses: ParsedNoteExpense[];
  bills: ParsedNoteBill[];
  inflows: ParsedNoteInflow[];
  skippedLines: string[];
}

export interface NotesImportOptions {
  /** When true, logs expenses with deductedAmount: 0 so current wallet balances are not double-deducted. */
  alreadyInWalletBalances: boolean;
  /** Mark onboarding complete when imported during first setup. */
  markOnboardingComplete?: boolean;
}

export interface NotesImportSummary {
  walletsUpdated: number;
  walletsCreated: number;
  expensesAdded: number;
  billsAdded: number;
  inflowsAdded: number;
}

export type NotesImportResult =
  | { ok: true; data: UnifiedFinanceData; summary: NotesImportSummary }
  | { ok: false; data: UnifiedFinanceData; error: string };

export type NotesImportMode = "auto" | "bills" | "expenses" | "wallets" | "inflows";
type SectionKind = NotesImportMode;

const MONTH_ABBR: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const WALLET_HINT_PATTERN = /\b(gcash|maya|paymaya|bpi|bdo|unionbank|ub|metrobank|maribank|seabank|gotyme|cimb|tonik|landbank|rcbc|security bank|eastwest|pnb|chinabank|china bank|grabpay|shopeepay|cash|wallet|bank|savings|vault|checking|payroll|mp2|ownbank|netbank|komo)\b/i;
const SAVINGS_HINT_PATTERN = /\b(saving|savings|vault|emergency|stash|reserve|mp2)\b/i;
const BILL_HINT_PATTERN = /\b(rent|upa|dorm|boarding|meralco|maynilad|kuryente|tubig|electric|electricity|water bill|internet|wifi|pldt|converge|globe|smart|dito|postpaid|netflix|spotify|icloud|youtube|disney|gym|subscription|loan|installment|spaylater|sloan|gcredit|ggives|atome|lazpaylater|maya credit|revi|tala|billease|home credit|mortgage|credit card|cc|tuition|insurance|hmo|sss|pag-?ibig|philhealth|assoc|condo|hulog|utang|bayarin|car loan|motor|due\s+\d{1,2})\b/i;
const SUBSCRIPTION_HINT_PATTERN = /\b(netflix|spotify|icloud|youtube|disney|apple one|canva|chatgpt|google one|gym|prime|hbo|subscription|adobe|figma)\b/i;
const LOAN_HINT_PATTERN = /\b(loan|installment|spaylater|sloan|gcredit|ggives|atome|lazpaylater|maya credit|revi|tala|billease|home credit|mortgage|credit card|cc|car loan|hulog|utang|payoff|amortization)\b/i;
const INFLOW_HINT_PATTERN = /\b(salary|payday|sweldo|sahod|income|allowance|freelance|client|invoice|shoot|retainer|receivable|owed|commission|bonus|refund|reimbursement|payout|gig)\b/i;

export const SAMPLE_COMMITMENTS_NOTE = `- Dorm / Rent ₱6,500 due 5
- Kuryente ₱3,200 due 18
- Internet ₱1,699 due 15
- SPayLater ₱1,450 due 15
- Netflix ₱549 due 20
- Gym ₱2,000 due 1
- Mom ₱5,000 due 30`;

export const SAMPLE_EXPENSES_NOTE = `Dec 15
- Coffee ₱180
- Groceries ₱1,450
- Grab ride ₱265

Dec 16
- Lunch ₱220
- Laundry ₱195`;

export const SAMPLE_FINANCE_NOTE = `Wallets:
- Main Account: ₱12,500
- Savings: ₱25,000
- GCash: ₱3,450
- Cash On-Hand: ₱1,200

Bills:
- Rent ₱8,500 due 5
- Internet ₱1,699 due 15
- Spotify ₱149 due 20

Expenses:
- Coffee ₱180 (GCash)
- Groceries ₱1,450 (Main Account)
- Grab ride ₱265 (GCash)

Inflows:
- Salary ₱25,000 monthly
- Client shoot ₱8,000`;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function localTodayKey(now: Date): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function normalizeLabel(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function stripLinePrefix(raw: string): string {
  return raw
    .trim()
    .replace(/^[-•*▪◦‣➤→]\s*/, "")
    .replace(/^\[[ xX✓✔]?\]\s*/, "")
    .replace(/^[☐☑✅]\s*/, "")
    .replace(/^\d+[.)]\s+/, "")
    .trim();
}

function detectSectionHeader(line: string): SectionKind | null {
  const cleaned = line
    .trim()
    .replace(/^#+\s*/, "")
    .replace(/^[*_~]+|[*_~]+$/g, "")
    .replace(/:+$/, "")
    .trim();
  if (!cleaned || /\d/.test(cleaned)) return null;
  if (/^(wallets?|accounts?|balances?|banks?|cash\s+on\s+hand|my\s+money|money|funds?)$/i.test(cleaned)) {
    return "wallets";
  }
  if (/^(expenses?|spending|spent|purchases?|transactions?|daily\s+expenses?|food|outflows?)$/i.test(cleaned)) {
    return "expenses";
  }
  if (/^(bills?|commitments?|subscriptions?|utilities|loans?|debts?|due|recurring|monthly\s+bills?)$/i.test(cleaned)) {
    return "bills";
  }
  if (/^(inflows?|income|receivables?|salary|earnings?|expected|collectibles?|owed\s+to\s+me|payments?\s+expected|clients?)$/i.test(cleaned)) {
    return "inflows";
  }
  return null;
}

function tryParseDateHeader(line: string, defaultYear: number): string | null {
  const trimmed = line.trim().replace(/^#+\s*/, "").replace(/:+$/, "").trim();
  if (!trimmed) return null;

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (iso) {
    const candidate = `${iso[1]}-${pad2(Number(iso[2]))}-${pad2(Number(iso[3]))}`;
    return isValidDateKey(candidate) ? candidate : null;
  }

  const monthFirst = /^([a-zA-Z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?$/.exec(trimmed);
  if (monthFirst) {
    const month = MONTH_ABBR[monthFirst[1].toLowerCase()];
    if (month) {
      const year = monthFirst[3] ? Number(monthFirst[3]) : defaultYear;
      const candidate = `${year}-${pad2(month)}-${pad2(Number(monthFirst[2]))}`;
      return isValidDateKey(candidate) ? candidate : null;
    }
  }

  const dayFirst = /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-zA-Z]+)\.?(?:,?\s*(\d{4}))?$/.exec(trimmed);
  if (dayFirst) {
    const month = MONTH_ABBR[dayFirst[2].toLowerCase()];
    if (month) {
      const year = dayFirst[3] ? Number(dayFirst[3]) : defaultYear;
      const candidate = `${year}-${pad2(month)}-${pad2(Number(dayFirst[1]))}`;
      return isValidDateKey(candidate) ? candidate : null;
    }
  }

  const slash = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(trimmed);
  if (slash) {
    const yearRaw = slash[3] ? Number(slash[3]) : defaultYear;
    const year = yearRaw < 100 ? 2000 + yearRaw : yearRaw;
    const candidate = `${year}-${pad2(Number(slash[1]))}-${pad2(Number(slash[2]))}`;
    return isValidDateKey(candidate) ? candidate : null;
  }

  return null;
}

function extractInlineDate(text: string, defaultYear: number): { date: string | null; rest: string } {
  // ISO YYYY-MM-DD
  const isoMatch = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text);
  if (isoMatch && isValidDateKey(isoMatch[1])) {
    return { date: isoMatch[1], rest: text.replace(isoMatch[0], " ").trim() };
  }

  // Month name + day, e.g. "Dec 15", "Dec 15, 2026"
  const monthRegex = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?\b/i;
  const monthMatch = monthRegex.exec(text);
  if (monthMatch) {
    const month = MONTH_ABBR[monthMatch[1].toLowerCase()];
    if (month) {
      const year = monthMatch[3] ? Number(monthMatch[3]) : defaultYear;
      const candidate = `${year}-${pad2(month)}-${pad2(Number(monthMatch[2]))}`;
      if (isValidDateKey(candidate)) {
        return { date: candidate, rest: text.replace(monthMatch[0], " ").trim() };
      }
    }
  }

  // MM/DD or MM/DD/YYYY at start or end
  const slashMatch = /(?:^|\s)(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=\s|$|[-:])/.exec(text);
  if (slashMatch) {
    const yearRaw = slashMatch[3] ? Number(slashMatch[3]) : defaultYear;
    const year = yearRaw < 100 ? 2000 + yearRaw : yearRaw;
    const candidate = `${year}-${pad2(Number(slashMatch[1]))}-${pad2(Number(slashMatch[2]))}`;
    if (isValidDateKey(candidate)) {
      return { date: candidate, rest: text.replace(slashMatch[0], " ").trim() };
    }
  }

  return { date: null, rest: text };
}

function extractDueDay(text: string): { dueDay: string | null; rest: string } {
  const match = /\b(?:due(?:\s+(?:on|every))?|every)\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/i.exec(text);
  if (!match) return { dueDay: null, rest: text };
  const day = Number(match[1]);
  if (!Number.isInteger(day) || day < 1 || day > 31) return { dueDay: null, rest: text };
  return { dueDay: String(day), rest: text.replace(match[0], " ").trim() };
}

interface ExtractedAmount {
  amount: number;
  sign: "+" | "-" | null;
  rest: string;
}

function extractAmount(text: string): ExtractedAmount | null {
  // Match currency-prefixed or standalone numbers, supporting commas, decimals, and k suffix (e.g., ₱1,250.50, PHP 500, P300, 12.5k, -250, +5,000)
  const regex = /(?:^|[\s:=(\[-])([+-])?\s*(?:₱|php\.?\s*|p(?=\d))?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(k)?(?=$|[\s,)\].;-])/gi;
  const candidates: Array<{
    full: string;
    index: number;
    amount: number;
    sign: "+" | "-" | null;
    hasCurrencyOrK: boolean;
    tokenStart: number;
    tokenLength: number;
  }> = [];

  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const full = match[0];
    const sign = (match[1] as "+" | "-" | undefined) ?? null;
    const intPart = match[2].replace(/,/g, "");
    const decPart = match[3] ? `.${match[3]}` : "";
    const hasK = Boolean(match[4]);
    const numeric = Number(`${intPart}${decPart}`) * (hasK ? 1000 : 1);
    if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100_000_000) continue;
    const rounded = Math.round(numeric * 100) / 100;
    const hasCurrencyOrK = /₱|php|p\d|k$/i.test(full);
    const leadingSep = /^[\s:=(\[-]/.test(full) ? 1 : 0;
    candidates.push({
      full,
      index: match.index,
      amount: rounded,
      sign,
      hasCurrencyOrK,
      tokenStart: match.index + leadingSep,
      tokenLength: full.length - leadingSep,
    });
  }

  if (candidates.length === 0) return null;

  // Prefer the last currency/k-tagged amount, else the last amount in the line
  const chosen = [...candidates].reverse().find(c => c.hasCurrencyOrK) ?? candidates[candidates.length - 1];
  const before = text.slice(0, chosen.tokenStart);
  const after = text.slice(chosen.tokenStart + chosen.tokenLength);
  const rest = `${before} ${after}`.replace(/\s+/g, " ").trim();
  return { amount: chosen.amount, sign: chosen.sign, rest };
}

function guessExpenseCategory(text: string): ExpenseCategory {
  const lower = text.toLowerCase();
  if (/\b(coffee|cafe|starbucks|lunch|dinner|breakfast|brunch|food|meal|snack|jollibee|mcdo|mcdonalds|kfc|grabfood|foodpanda|milktea|milk tea|grocer|groceries|supermarket|market|bakery|restaurant|resto|samgyup|ramen|pizza|burger|chicken|rice|water|drinks|merienda|eating|dining)\b/.test(lower)) {
    return "Food & Dining";
  }
  if (/\b(grab|angkas|joyride|moveit|lrt|mrt|jeep|jeepney|bus|taxi|uber|gas|fuel|petrol|parking|toll|autosweep|easytrip|commute|fare|transpo|transport|tricycle|uv|flight|airfare)\b/.test(lower)) {
    return "Transport";
  }
  if (/\b(meralco|maynilad|electric|electricity|water bill|internet|wifi|pldt|converge|globe|smart|dito|load|prepaid|postpaid|data|phone bill|mobile plan|utilities)\b/.test(lower)) {
    return "Utilities";
  }
  if (/\b(laundry|detergent|soap|cleaning|tissue|toiletries|shampoo|home|hardware|repair|rent|condo|assoc|furniture|kitchen|bedding)\b/.test(lower)) {
    return "Laundry & Home";
  }
  if (/\b(shopee|lazada|tiktok shop|uniqlo|clothes|shirt|pants|shoes|mall|amazon|gadget|tech|gift|shopping|makeup|skincare|bag|watch|book|accessories)\b/.test(lower)) {
    return "Shopping";
  }
  return "Other";
}

function detectBillType(text: string): BillType {
  if (LOAN_HINT_PATTERN.test(text)) return "Loan / Installment";
  if (SUBSCRIPTION_HINT_PATTERN.test(text)) return "Subscription";
  return "Bill";
}

function detectInflowFrequency(text: string, hasDate: boolean): ReceivableFrequency {
  if (/\b(bi-?monthly|twice\s+a\s+month|15\s*[&/,]\s*30|every\s+15\s+and\s+30)\b/i.test(text)) {
    return "Bi-monthly";
  }
  if (/\b(monthly|every\s+month|per\s+month|\/mo)\b/i.test(text)) {
    return "Monthly";
  }
  if (hasDate) return "By Date";
  return "No Specific Date";
}

function cleanTitle(raw: string): string {
  return raw
    .replace(/\(\s*\)/g, " ")
    .replace(/\b(monthly|bi-?monthly|every\s+month|per\s+month)\b/gi, " ")
    .replace(/^[\s\-–—:=•·|/(),]+/, "")
    .replace(/[\s\-–—:=•·|/(),]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

interface WalletCandidate {
  ref: string;
  label: string;
  normalized: string;
}

function extractWalletHint(
  text: string,
  candidates: WalletCandidate[]
): { walletRef: string | null; rest: string } {
  // Check parenthetical or trailing "via/from/using/in <Wallet>"
  const parenMatch = /\(([^()]{1,40})\)/.exec(text);
  if (parenMatch) {
    const inside = normalizeLabel(parenMatch[1]);
    const hit = candidates.find(c => c.normalized === inside || (inside.length >= 3 && (c.normalized.includes(inside) || inside.includes(c.normalized))));
    if (hit) {
      return { walletRef: hit.ref, rest: text.replace(parenMatch[0], " ").trim() };
    }
  }

  const viaMatch = /\b(?:via|from|using|on|in|paid\s+with)\s+([a-zA-Z0-9][a-zA-Z0-9\s-]{1,28})$/i.exec(text);
  if (viaMatch) {
    const candidateNorm = normalizeLabel(viaMatch[1]);
    const hit = candidates.find(c => c.normalized === candidateNorm || (candidateNorm.length >= 3 && (c.normalized.includes(candidateNorm) || candidateNorm.includes(c.normalized))));
    if (hit) {
      return { walletRef: hit.ref, rest: text.replace(viaMatch[0], " ").trim() };
    }
  }

  return { walletRef: null, rest: text };
}

/**
 * Pure offline parser for pasted Apple Notes / Google Keep financial notes.
 * Recognizes optional section headings, date headings, wallet balances, expenses, bills, and inflows.
 */
export function parseFinanceNotes(
  rawText: string,
  existingData: Pick<UnifiedFinanceData, "settings" | "wallets">,
  now: Date = new Date(),
  mode: NotesImportMode = "auto"
): NotesParseResult {
  const existingWallets = existingData.settings?.customWallets ?? [];
  const enabledSavings = new Set(enabledSavingsWalletIds(existingData.settings));
  const defaultWalletId =
    existingWallets.find(w => w.id === existingData.settings?.defaultWallet)?.id ??
    existingWallets[0]?.id ??
    "main";
  const todayKey = localTodayKey(now);
  const currentYear = now.getFullYear();

  const wallets: ParsedNoteWallet[] = [];
  const expenses: ParsedNoteExpense[] = [];
  const bills: ParsedNoteBill[] = [];
  const inflows: ParsedNoteInflow[] = [];
  const skippedLines: string[] = [];

  const walletCandidates: WalletCandidate[] = existingWallets.map(w => ({
    ref: w.id,
    label: w.label,
    normalized: normalizeLabel(w.label),
  }));

  const findExistingWallet = (label: string): CustomWallet | undefined => {
    const norm = normalizeLabel(label);
    if (!norm) return undefined;
    const exact = existingWallets.find(w => normalizeLabel(w.label) === norm || normalizeLabel(w.id) === norm);
    if (exact) return exact;
    // Allow "Savings (MariBank)" to match "MariBank" or "Savings" cleanly if exact token matches
    return existingWallets.find(w => {
      const wn = normalizeLabel(w.label);
      return wn.length >= 4 && norm.includes(wn);
    });
  };

  let activeSection: SectionKind = mode;
  let activeDate: string = todayKey;
  let seq = 0;
  const nextDraftId = (prefix: string) => `${prefix}_${++seq}`;

  const lines = rawText.split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // 1. Check section headers (e.g. "Wallets:", "Bills", "Expenses:")
    const header = detectSectionHeader(trimmed);
    if (header) {
      activeSection = header;
      continue;
    }

    // 2. Check date-only headers (e.g. "Dec 15", "2026-12-15")
    const dateHeader = tryParseDateHeader(trimmed, currentYear);
    if (dateHeader) {
      activeDate = dateHeader;
      if (activeSection === "auto") activeSection = "expenses";
      continue;
    }

    const stripped = stripLinePrefix(trimmed);
    if (!stripped) continue;

    // 3. Extract due day, inline date, and amount
    const dueInfo = extractDueDay(stripped);
    const dateInfo = extractInlineDate(dueInfo.rest, currentYear);
    const amountInfo = extractAmount(dateInfo.rest);

    if (!amountInfo) {
      skippedLines.push(trimmed);
      continue;
    }

    const rowDate = dateInfo.date ?? activeDate;
    const walletHint = extractWalletHint(amountInfo.rest, walletCandidates);
    const title = cleanTitle(walletHint.rest);

    if (!title) {
      skippedLines.push(trimmed);
      continue;
    }

    // 4. Determine item classification
    let targetKind: Exclude<SectionKind, "auto">;
    if (activeSection !== "auto") {
      targetKind = activeSection;
    } else if (dueInfo.dueDay || BILL_HINT_PATTERN.test(stripped)) {
      targetKind = "bills";
    } else if (amountInfo.sign === "+" || INFLOW_HINT_PATTERN.test(stripped)) {
      targetKind = "inflows";
    } else if (
      amountInfo.sign !== "-" &&
      !walletHint.walletRef &&
      (Boolean(findExistingWallet(title)) || WALLET_HINT_PATTERN.test(title))
    ) {
      targetKind = "wallets";
    } else {
      targetKind = "expenses";
    }

    const resolvedWalletRef = walletHint.walletRef ?? defaultWalletId;

    if (targetKind === "wallets") {
      const matched = findExistingWallet(title);
      const draftId = nextDraftId("nw");
      const label = matched ? matched.label : title;
      const useForSavings = matched
        ? enabledSavings.has(matched.id) || SAVINGS_HINT_PATTERN.test(title)
        : SAVINGS_HINT_PATTERN.test(title);
      wallets.push({
        id: draftId,
        selected: true,
        label,
        balance: amountInfo.amount,
        matchedWalletId: matched?.id ?? null,
        useForSavings,
      });
      // Allow later expense/bill/inflow lines in the same note to reference this newly parsed wallet
      const ref = matched ? matched.id : `new:${draftId}`;
      const norm = normalizeLabel(title);
      if (norm && !walletCandidates.some(c => c.normalized === norm)) {
        walletCandidates.push({ ref, label, normalized: norm });
      }
      const labelNorm = normalizeLabel(label);
      if (labelNorm && !walletCandidates.some(c => c.normalized === labelNorm)) {
        walletCandidates.push({ ref, label, normalized: labelNorm });
      }
      continue;
    }

    if (amountInfo.amount <= 0) {
      skippedLines.push(trimmed);
      continue;
    }

    if (targetKind === "bills") {
      bills.push({
        id: nextDraftId("nb"),
        selected: true,
        name: title,
        amount: amountInfo.amount,
        dueDay: dueInfo.dueDay ?? "1",
        type: detectBillType(stripped),
        walletRef: resolvedWalletRef,
      });
      continue;
    }

    if (targetKind === "inflows") {
      const frequency = detectInflowFrequency(stripped, Boolean(dateInfo.date));
      inflows.push({
        id: nextDraftId("ni"),
        selected: true,
        name: title,
        amount: amountInfo.amount,
        frequency,
        ...(frequency === "By Date" && dateInfo.date ? { date: dateInfo.date } : {}),
        walletRef: resolvedWalletRef,
      });
      continue;
    }

    expenses.push({
      id: nextDraftId("ne"),
      selected: true,
      merchant: title,
      amount: amountInfo.amount,
      category: guessExpenseCategory(title),
      walletRef: resolvedWalletRef,
      date: rowDate,
    });
  }

  return { wallets, expenses, bills, inflows, skippedLines };
}

/**
 * Atomically applies the reviewed Notes import draft to UnifiedFinanceData.
 * Preserves all financial safety invariants (cent rounding, expense revisions, valid active wallets, and isValidFinanceData).
 */
export function applyNotesImport(
  prev: UnifiedFinanceData,
  draft: Pick<NotesParseResult, "wallets" | "expenses" | "bills" | "inflows">,
  options: NotesImportOptions,
  now: number = Date.now()
): NotesImportResult {
  const reject = (error: string): NotesImportResult => ({ ok: false, data: prev, error });

  if (!validExpenseRevisions(prev)) {
    return reject("Expense history needs review before importing notes.");
  }

  const selectedWallets = draft.wallets.filter(w => w.selected);
  const selectedExpenses = draft.expenses.filter(e => e.selected);
  const selectedBills = draft.bills.filter(b => b.selected);
  const selectedInflows = draft.inflows.filter(i => i.selected);

  if (
    selectedWallets.length === 0 &&
    selectedExpenses.length === 0 &&
    selectedBills.length === 0 &&
    selectedInflows.length === 0
  ) {
    return reject("Select at least one item to import.");
  }

  const nextCustomWallets: CustomWallet[] = [...(prev.settings?.customWallets ?? [])];
  const nextWallets: Record<string, number> = { ...(prev.wallets ?? {}) };
  const reservedSavingsIds = Object.entries(prev.settings?.walletSavings ?? {})
    .filter(([, amount]) => typeof amount === "number" && amount > 0)
    .map(([id]) => id);
  const nextSavingsIds = new Set<string>([
    ...enabledSavingsWalletIds(prev.settings),
    ...reservedSavingsIds,
  ]);
  let savingsIdsTouched = false;

  const draftWalletToFinalId = new Map<string, string>();
  let walletsUpdated = 0;
  let walletsCreated = 0;

  for (const item of selectedWallets) {
    const label = item.label.trim();
    if (!label) return reject("Each selected wallet needs a name.");
    const cents = expenseCents(item.balance);
    if (cents === null) return reject(`Enter a valid non-negative balance for "${label}".`);
    const balance = cents / 100;

    const existingById = item.matchedWalletId
      ? nextCustomWallets.find(w => w.id === item.matchedWalletId)
      : undefined;
    const existingByName = existingById ?? nextCustomWallets.find(
      w => normalizeLabel(w.label) === normalizeLabel(label)
    );

    if (existingByName) {
      nextWallets[existingByName.id] = balance;
      draftWalletToFinalId.set(item.id, existingByName.id);
      if (item.useForSavings && !nextSavingsIds.has(existingByName.id)) {
        nextSavingsIds.add(existingByName.id);
        savingsIdsTouched = true;
      }
      walletsUpdated++;
    } else {
      let newId = generateId("cw");
      while (
        nextCustomWallets.some(w => w.id === newId) ||
        prev.settings?.archivedWallets?.some(w => w.id === newId) ||
        Object.prototype.hasOwnProperty.call(nextWallets, newId)
      ) {
        newId = generateId("cw");
      }
      const color = NEW_WALLET_COLORS[nextCustomWallets.length % NEW_WALLET_COLORS.length];
      nextCustomWallets.push({ id: newId, label, color });
      nextWallets[newId] = balance;
      draftWalletToFinalId.set(item.id, newId);
      if (item.useForSavings) {
        nextSavingsIds.add(newId);
        savingsIdsTouched = true;
      }
      walletsCreated++;
    }
  }

  const fallbackWalletId =
    nextCustomWallets.find(w => w.id === prev.settings?.defaultWallet)?.id ??
    nextCustomWallets[0]?.id ??
    "main";

  const resolveWallet = (walletRef: string): string => {
    if (walletRef.startsWith("new:")) {
      const mapped = draftWalletToFinalId.get(walletRef.slice(4));
      if (mapped) return mapped;
    }
    if (nextCustomWallets.some(w => w.id === walletRef)) {
      return walletRef;
    }
    return fallbackWalletId;
  };

  const walletLabelFor = (id: string) =>
    nextCustomWallets.find(w => w.id === id)?.label || id;

  const newExpenses: Expense[] = [];
  const nextExpenseRevisions: Record<string, string> = { ...(prev.expenseRevisions ?? {}) };
  const loggedAt = new Date(now).toISOString();

  for (const item of selectedExpenses) {
    const merchant = item.merchant.trim();
    const cents = expenseCents(item.amount);
    if (!merchant || cents === null || cents <= 0) {
      return reject(`Enter a valid merchant and amount for expense "${merchant || "Untitled"}".`);
    }
    if (!isValidDateKey(item.date)) {
      return reject(`Choose a valid date for expense "${merchant}".`);
    }
    const amount = cents / 100;
    const walletId = resolveWallet(item.walletRef);

    if (!options.alreadyInWalletBalances) {
      const currentBal = getSafeWalletBalance(nextWallets[walletId], 0);
      if (!hasSufficientWalletBalance(currentBal, amount)) {
        return reject(
          `Insufficient balance in ${walletLabelFor(walletId)} for "${merchant}" (₱${amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}). Turn on "Already included in my current wallet balances" or pick another wallet.`
        );
      }
      nextWallets[walletId] = applyWalletTransaction(nextWallets[walletId], -amount);
    }

    const expense: Expense = {
      id: generateId("exp"),
      merchant,
      amount,
      deductedAmount: options.alreadyInWalletBalances ? 0 : amount,
      category: NOTE_EXPENSE_CATEGORIES.includes(item.category) ? item.category : "Other",
      wallet: walletId,
      date: item.date,
      loggedAt,
    };
    const change = makeExpenseChange(
      { ...prev, expenseRevisions: nextExpenseRevisions },
      undefined,
      expense,
      0
    );
    nextExpenseRevisions[expense.id] = change.id;
    newExpenses.push(expense);
  }

  const newBills: Bill[] = [];
  for (const item of selectedBills) {
    const name = item.name.trim();
    const cents = expenseCents(item.amount);
    const dayNum = Number(item.dueDay);
    if (!name || cents === null || cents <= 0) {
      return reject(`Enter a valid name and amount for bill "${name || "Untitled"}".`);
    }
    if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 31) {
      return reject(`Enter a due day between 1 and 31 for bill "${name}".`);
    }
    newBills.push({
      id: generateId("bill"),
      name,
      amount: cents / 100,
      dueDay: String(dayNum),
      type: item.type,
      wallet: resolveWallet(item.walletRef),
      ...(item.startMonth && isBudgetMonth(item.startMonth) ? { startMonth: item.startMonth } : {}),
      ...(item.endMonth && isBudgetMonth(item.endMonth) ? { endMonth: item.endMonth } : {}),
    });
  }

  const newInflows: Receivable[] = [];
  for (const item of selectedInflows) {
    const name = item.name.trim();
    const cents = expenseCents(item.amount);
    if (!name || cents === null || cents <= 0) {
      return reject(`Enter a valid name and amount for inflow "${name || "Untitled"}".`);
    }
    const inflow: Receivable = {
      id: generateId("rec"),
      name,
      amount: cents / 100,
      frequency: item.frequency,
      wallet: resolveWallet(item.walletRef),
      ...(item.frequency === "By Date" && item.date && isValidDateKey(item.date)
        ? { date: item.date }
        : {}),
    };
    newInflows.push(inflow);
  }

  const nextSettings = {
    ...(prev.settings ?? {}),
    customWallets: nextCustomWallets,
    ...(savingsIdsTouched || prev.settings?.savingsWalletIds !== undefined
      ? { savingsWalletIds: [...nextSavingsIds] }
      : {}),
    ...(options.markOnboardingComplete
      ? { hasCompletedOnboarding: true, hasMigratedBaseWallets: true }
      : {}),
  };

  const nextData: UnifiedFinanceData = {
    ...prev,
    wallets: nextWallets,
    settings: nextSettings,
    expenseRevisions: nextExpenseRevisions,
    library: {
      ...prev.library,
      expenses: [...newExpenses, ...(prev.library.expenses ?? [])],
      bills: [...(prev.library.bills ?? []), ...newBills],
      receivables: [...(prev.library.receivables ?? []), ...newInflows],
    },
    updatedAt: Math.max(now, (Number.isFinite(prev.updatedAt) ? prev.updatedAt! : 0) + 1),
  };

  if (!isValidFinanceData(nextData)) {
    return reject("Imported notes could not pass financial validation. Review the amounts and try again.");
  }

  return {
    ok: true,
    data: nextData,
    summary: {
      walletsUpdated,
      walletsCreated,
      expensesAdded: newExpenses.length,
      billsAdded: newBills.length,
      inflowsAdded: newInflows.length,
    },
  };
}

export function normalizeAiNoteItems(
  items: AiParsedNoteItem[],
  existingData: Pick<UnifiedFinanceData, "settings" | "wallets">,
  now: Date = new Date()
): NotesParseResult {
  const existingWallets = existingData.settings?.customWallets ?? [];
  const enabledSavings = new Set(enabledSavingsWalletIds(existingData.settings));
  const defaultWalletId =
    existingWallets.find(w => w.id === existingData.settings?.defaultWallet)?.id ??
    existingWallets[0]?.id ??
    "main";
  const todayKey = localTodayKey(now);

  const wallets: ParsedNoteWallet[] = [];
  const expenses: ParsedNoteExpense[] = [];
  const bills: ParsedNoteBill[] = [];
  const inflows: ParsedNoteInflow[] = [];

  const walletCandidates: WalletCandidate[] = existingWallets.map(w => ({
    ref: w.id,
    label: w.label,
    normalized: normalizeLabel(w.label),
  }));

  const matchWalletByName = (hint?: string): string | null => {
    const norm = normalizeLabel(hint ?? "");
    if (!norm) return null;
    const exact = walletCandidates.find(c => c.normalized === norm);
    if (exact) return exact.ref;
    const partial = walletCandidates.find(
      c => norm.length >= 3 && (c.normalized.includes(norm) || norm.includes(c.normalized))
    );
    return partial?.ref ?? null;
  };

  let seq = 0;
  const nextId = (prefix: string) => `${prefix}_${++seq}`;

  // Pass 1: register wallets first so expenses/bills/inflows can reference new wallets
  for (const item of items) {
    if (item.kind !== "wallet") continue;
    const name = item.name.trim();
    if (!name) continue;
    const matchedRef = matchWalletByName(name);
    const matchedExisting = matchedRef && !matchedRef.startsWith("new:")
      ? existingWallets.find(w => w.id === matchedRef)
      : undefined;
    const draftId = nextId("nw");
    const label = matchedExisting ? matchedExisting.label : name;
    wallets.push({
      id: draftId,
      selected: true,
      label,
      balance: Math.max(0, Math.round(item.amount * 100) / 100),
      matchedWalletId: matchedExisting?.id ?? null,
      useForSavings: Boolean(
        item.useForSavings ||
        (matchedExisting && enabledSavings.has(matchedExisting.id)) ||
        SAVINGS_HINT_PATTERN.test(name)
      ),
    });
    const ref = matchedExisting ? matchedExisting.id : `new:${draftId}`;
    const norm = normalizeLabel(name);
    if (norm && !walletCandidates.some(c => c.normalized === norm)) {
      walletCandidates.push({ ref, label, normalized: norm });
    }
  }

  // Pass 2: bills, expenses, inflows
  for (const item of items) {
    if (item.kind === "wallet") continue;
    const name = item.name.trim();
    const amount = Math.round(item.amount * 100) / 100;
    if (!name || amount <= 0) continue;
    const walletRef = matchWalletByName(item.walletHint) ?? defaultWalletId;

    if (item.kind === "bill") {
      bills.push({
        id: nextId("nb"),
        selected: true,
        name,
        amount,
        dueDay: item.dueDay && item.dueDay >= 1 && item.dueDay <= 31 ? String(item.dueDay) : "1",
        type: item.billType ?? detectBillType(name),
        walletRef,
        ...(item.startMonth && isBudgetMonth(item.startMonth) ? { startMonth: item.startMonth } : {}),
        ...(item.endMonth && isBudgetMonth(item.endMonth) ? { endMonth: item.endMonth } : {}),
      });
    } else if (item.kind === "expense") {
      expenses.push({
        id: nextId("ne"),
        selected: true,
        merchant: name,
        amount,
        category: item.category && NOTE_EXPENSE_CATEGORIES.includes(item.category)
          ? item.category
          : guessExpenseCategory(name),
        walletRef,
        date: item.date && isValidDateKey(item.date) ? item.date : todayKey,
      });
    } else if (item.kind === "inflow") {
      const freq = item.frequency ?? "No Specific Date";
      inflows.push({
        id: nextId("ni"),
        selected: true,
        name,
        amount,
        frequency: freq,
        ...(freq === "By Date" && item.date && isValidDateKey(item.date) ? { date: item.date } : {}),
        walletRef,
      });
    }
  }

  return { wallets, expenses, bills, inflows, skippedLines: [] };
}

export function buildReviewQueue(
  parsed: NotesParseResult,
  defaultWalletId: string,
  todayKey: string
): ReviewQueueItem[] {
  const queue: ReviewQueueItem[] = [];

  for (const w of parsed.wallets) {
    queue.push({
      id: w.id,
      kind: "wallet",
      status: w.selected ? "pending" : "removed",
      name: w.label,
      amount: w.balance,
      walletRef: w.matchedWalletId ?? defaultWalletId,
      matchedWalletId: w.matchedWalletId,
      useForSavings: w.useForSavings,
      dueDay: "1",
      billType: "Bill",
      startMonth: "",
      endMonth: "",
      category: "Other",
      date: todayKey,
      frequency: "No Specific Date",
    });
  }

  for (const b of parsed.bills) {
    queue.push({
      id: b.id,
      kind: "bill",
      status: b.selected ? "pending" : "removed",
      name: b.name,
      amount: b.amount,
      walletRef: b.walletRef || defaultWalletId,
      matchedWalletId: null,
      useForSavings: false,
      dueDay: b.dueDay || "1",
      billType: b.type,
      startMonth: b.startMonth ?? "",
      endMonth: b.endMonth ?? "",
      category: "Other",
      date: todayKey,
      frequency: "No Specific Date",
    });
  }

  for (const e of parsed.expenses) {
    queue.push({
      id: e.id,
      kind: "expense",
      status: e.selected ? "pending" : "removed",
      name: e.merchant,
      amount: e.amount,
      walletRef: e.walletRef || defaultWalletId,
      matchedWalletId: null,
      useForSavings: false,
      dueDay: "1",
      billType: "Bill",
      startMonth: "",
      endMonth: "",
      category: e.category,
      date: e.date || todayKey,
      frequency: "No Specific Date",
    });
  }

  for (const i of parsed.inflows) {
    queue.push({
      id: i.id,
      kind: "inflow",
      status: i.selected ? "pending" : "removed",
      name: i.name,
      amount: i.amount,
      walletRef: i.walletRef || defaultWalletId,
      matchedWalletId: null,
      useForSavings: false,
      dueDay: "1",
      billType: "Bill",
      startMonth: "",
      endMonth: "",
      category: "Other",
      date: i.date || todayKey,
      frequency: i.frequency,
    });
  }

  return queue;
}

export function queueToDraft(
  queue: ReviewQueueItem[]
): Pick<NotesParseResult, "wallets" | "expenses" | "bills" | "inflows"> {
  const wallets: ParsedNoteWallet[] = [];
  const expenses: ParsedNoteExpense[] = [];
  const bills: ParsedNoteBill[] = [];
  const inflows: ParsedNoteInflow[] = [];

  for (const item of queue) {
    const selected = item.status !== "removed";
    if (item.kind === "wallet") {
      wallets.push({
        id: item.id,
        selected,
        label: item.name,
        balance: item.amount,
        matchedWalletId: item.matchedWalletId,
        useForSavings: item.useForSavings,
      });
    } else if (item.kind === "bill") {
      bills.push({
        id: item.id,
        selected,
        name: item.name,
        amount: item.amount,
        dueDay: item.dueDay,
        type: item.billType,
        walletRef: item.walletRef,
        ...(item.startMonth ? { startMonth: item.startMonth } : {}),
        ...(item.endMonth ? { endMonth: item.endMonth } : {}),
      });
    } else if (item.kind === "expense") {
      expenses.push({
        id: item.id,
        selected,
        merchant: item.name,
        amount: item.amount,
        category: item.category,
        walletRef: item.walletRef,
        date: item.date,
      });
    } else {
      inflows.push({
        id: item.id,
        selected,
        name: item.name,
        amount: item.amount,
        frequency: item.frequency,
        ...(item.frequency === "By Date" && item.date ? { date: item.date } : {}),
        walletRef: item.walletRef,
      });
    }
  }

  return { wallets, expenses, bills, inflows };
}
