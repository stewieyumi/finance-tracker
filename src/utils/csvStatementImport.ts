import type {
  Expense,
  ExpenseCategory,
  ManualTransaction,
  UnifiedFinanceData,
} from "../types/finance";
import { formatMoney, roundMoney } from "./currency";
import { isValidDateKey } from "./dateHelpers";
import { expenseCents, makeExpenseChange, validExpenseRevisions } from "./expenseChanges";
import {
  applyWalletTransaction,
  getSafeWalletBalance,
  hasSufficientWalletBalance,
} from "./financeHelpers";
import { generateId } from "./idHelpers";
import { guessExpenseCategory, NOTE_EXPENSE_CATEGORIES } from "./notesImport";

export type CsvRowKind = "expense" | "income";

export interface CsvColumnMapping {
  dateCol: number;
  descriptionCol: number;
  amountCol: number | null;
  debitCol: number | null;
  creditCol: number | null;
  typeCol: number | null;
  categoryCol: number | null;
}

export interface ParsedCsvDocument {
  delimiter: string;
  headerRowIndex: number;
  headers: string[];
  dataRows: string[][];
  suggestedMapping: CsvColumnMapping;
}

export interface CsvImportRow {
  id: string;
  selected: boolean;
  date: string;
  description: string;
  amount: number;
  kind: CsvRowKind;
  category: ExpenseCategory;
  isDuplicate: boolean;
  rawRowIndex: number;
}

export interface CsvBuildResult {
  rows: CsvImportRow[];
  skippedCount: number;
  duplicateCount: number;
}

export interface CsvImportOptions {
  walletId: string;
  alreadyInWalletBalances: boolean;
  now?: number;
}

export interface CsvImportSummary {
  expensesAdded: number;
  incomeAdded: number;
  totalExpenseAmount: number;
  totalIncomeAmount: number;
}

export type CsvImportResult =
  | { ok: true; data: UnifiedFinanceData; summary: CsvImportSummary }
  | { ok: false; data: UnifiedFinanceData; error: string };

const MAX_CSV_ROWS = 2000;

const MONTH_NAME_MAP: Record<string, number> = {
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

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Detects the most likely column delimiter from the first few non-empty lines.
 */
export function detectCsvDelimiter(rawText: string): string {
  const sampleLines = rawText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .slice(0, 10);

  if (sampleLines.length === 0) return ",";

  const candidates = [",", ";", "\t"];
  let best = ",";
  let bestScore = -1;

  for (const delim of candidates) {
    let inQuotes = false;
    let totalCount = 0;
    const perLineCounts: number[] = [];

    for (const line of sampleLines) {
      inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') i++;
          else inQuotes = !inQuotes;
        } else if (!inQuotes && ch === delim) {
          count++;
        }
      }
      perLineCounts.push(count);
      totalCount += count;
    }

    const nonZeroLines = perLineCounts.filter(c => c > 0).length;
    const score = totalCount > 0 ? nonZeroLines * 100 + totalCount : 0;
    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }

  return best;
}

/**
 * RFC 4180 compliant CSV/TSV parser supporting quoted fields, escaped quotes,
 * embedded newlines, and UTF-8 BOM.
 */
export function parseCsvRows(rawText: string, delimiter = detectCsvDelimiter(rawText)): string[][] {
  const text = rawText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field.trim());
      if (row.some(cell => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some(cell => cell.length > 0)) {
    rows.push(row);
  }

  return rows;
}

const DATE_HEADER_RE = /^(transaction\s*date|posting\s*date|post\s*date|value\s*date|date|date\s*&?\s*time|datetime|timestamp|time)$/i;
const DESC_HEADER_RE = /^(description|merchant|details|particulars|narrative|memo|title|payee|remarks|transaction(\s*details|\s*description|\s*name)?|reference)$/i;
const AMOUNT_HEADER_RE = /^(amount(\s*\([^)]*\))?|total(\s*amount)?|value|net\s*amount|php|usd)$/i;
const DEBIT_HEADER_RE = /^(debit(\s*amount)?|withdrawal(s)?|cash\s*out|money\s*out|outflow|out|dr|expense|spent|charge(s)?)$/i;
const CREDIT_HEADER_RE = /^(credit(\s*amount)?|deposit(s)?|cash\s*in|money\s*in|inflow|in|cr|income|received)$/i;
const TYPE_HEADER_RE = /^(type|kind|transaction\s*type|dr\s*\/?\s*cr|direction|flow)$/i;
const CATEGORY_HEADER_RE = /^(category|tag|group)$/i;

function findHeaderRowIndex(rows: string[][]): number {
  const maxScan = Math.min(rows.length, 15);
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < maxScan; i++) {
    const cells = rows[i];
    if (cells.length < 2) continue;

    let score = 0;
    for (const raw of cells) {
      const cell = raw.trim();
      if (!cell) continue;
      if (DATE_HEADER_RE.test(cell)) score += 4;
      else if (DESC_HEADER_RE.test(cell)) score += 4;
      else if (AMOUNT_HEADER_RE.test(cell) || DEBIT_HEADER_RE.test(cell) || CREDIT_HEADER_RE.test(cell)) score += 4;
      else if (TYPE_HEADER_RE.test(cell) || CATEGORY_HEADER_RE.test(cell)) score += 2;
      else if (/date|desc|merchant|amount|debit|credit|balance|particular/i.test(cell)) score += 1;
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestScore >= 4 ? bestIdx : 0;
}

export function detectCsvColumns(headers: string[]): CsvColumnMapping {
  const findCol = (exact: RegExp, loose: RegExp, exclude = new Set<number>()): number | null => {
    for (let i = 0; i < headers.length; i++) {
      if (!exclude.has(i) && exact.test(headers[i].trim())) return i;
    }
    for (let i = 0; i < headers.length; i++) {
      if (!exclude.has(i) && loose.test(headers[i].trim())) return i;
    }
    return null;
  };

  const used = new Set<number>();
  const dateCol = findCol(DATE_HEADER_RE, /date|time/i, used) ?? 0;
  used.add(dateCol);

  const descriptionCol =
    findCol(DESC_HEADER_RE, /desc|merchant|detail|particular|memo|payee|title|remark|narr/i, used) ??
    (headers.length > 1 ? (dateCol === 0 ? 1 : 0) : 0);
  used.add(descriptionCol);

  const debitCol = findCol(DEBIT_HEADER_RE, /debit|withdraw|cash\s*out|money\s*out|outflow/i, used);
  if (debitCol !== null) used.add(debitCol);

  const creditCol = findCol(CREDIT_HEADER_RE, /credit|deposit|cash\s*in|money\s*in|inflow/i, used);
  if (creditCol !== null) used.add(creditCol);

  const amountCol =
    debitCol === null && creditCol === null
      ? findCol(AMOUNT_HEADER_RE, /amount|total|value|sum/i, used)
      : null;
  if (amountCol !== null) used.add(amountCol);

  const typeCol = findCol(TYPE_HEADER_RE, /\btype\b|dr\/?cr|direction/i, used);
  if (typeCol !== null) used.add(typeCol);

  const categoryCol = findCol(CATEGORY_HEADER_RE, /category/i, used);

  return {
    dateCol,
    descriptionCol,
    amountCol,
    debitCol,
    creditCol,
    typeCol,
    categoryCol,
  };
}

export function parseCsvDocument(rawText: string): ParsedCsvDocument | null {
  const delimiter = detectCsvDelimiter(rawText);
  const allRows = parseCsvRows(rawText, delimiter);
  if (allRows.length < 2) return null;

  const headerRowIndex = findHeaderRowIndex(allRows);
  const rawHeaders = allRows[headerRowIndex];
  const headers = rawHeaders.map((h, i) => h.trim() || `Column ${i + 1}`);
  const dataRows = allRows.slice(headerRowIndex + 1, headerRowIndex + 1 + MAX_CSV_ROWS);
  if (dataRows.length === 0) return null;

  return {
    delimiter,
    headerRowIndex,
    headers,
    dataRows,
    suggestedMapping: detectCsvColumns(headers),
  };
}

/**
 * Parses common bank statement date formats into YYYY-MM-DD.
 */
export function parseStatementDate(raw: string): string | null {
  const cleaned = raw.trim().replace(/^['"]+|['"]+$/g, "");
  if (!cleaned) return null;

  const pad = (n: number) => String(n).padStart(2, "0");
  const buildIfValid = (y: number, m: number, d: number): string | null => {
    const year = y < 100 ? 2000 + y : y;
    if (year < 1990 || year > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const candidate = `${year}-${pad(m)}-${pad(d)}`;
    return isValidDateKey(candidate) ? candidate : null;
  };

  // ISO date or ISO timestamp: 2026-12-15 or 2026-12-15T10:30:00Z or 2026/12/15
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(cleaned);
  if (iso) {
    return buildIfValid(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  }

  // Named month: "Dec 15, 2026", "December 15 2026", "15 Dec 2026", "15-Dec-26"
  const mdyNamed = /^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{2,4})(?:\s+.*)?$/.exec(cleaned);
  if (mdyNamed) {
    const m = MONTH_NAME_MAP[mdyNamed[1].toLowerCase()];
    if (m) return buildIfValid(Number(mdyNamed[3]), m, Number(mdyNamed[2]));
  }
  const dmyNamed = /^(\d{1,2})[\s-]+([A-Za-z]+)\.?[\s-,]+(\d{2,4})(?:\s+.*)?$/.exec(cleaned);
  if (dmyNamed) {
    const m = MONTH_NAME_MAP[dmyNamed[2].toLowerCase()];
    if (m) return buildIfValid(Number(dmyNamed[3]), m, Number(dmyNamed[1]));
  }

  // Numeric slash/dash: MM/DD/YYYY or DD/MM/YYYY (disambiguates when first > 12)
  const numeric = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:[T\s].*)?$/.exec(cleaned);
  if (numeric) {
    const a = Number(numeric[1]);
    const b = Number(numeric[2]);
    const y = Number(numeric[3]);
    if (a > 12 && b <= 12) {
      return buildIfValid(y, b, a);
    }
    return buildIfValid(y, a, b) ?? buildIfValid(y, b, a);
  }

  return null;
}

/**
 * Parses a money cell into a signed number (negative = outflow/expense).
 */
export function parseStatementAmount(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-" || trimmed === "--" || /^n\/?a$/i.test(trimmed)) return null;

  let negative = false;
  let working = trimmed;

  if (/^\(.*\)$/.test(working)) {
    negative = true;
    working = working.slice(1, -1).trim();
  }
  if (/\bDR\b/i.test(working)) {
    negative = true;
    working = working.replace(/\bDR\b/gi, "");
  } else if (/\bCR\b/i.test(working)) {
    working = working.replace(/\bCR\b/gi, "");
  }

  // Strip currency symbols/codes and spaces
  working = working.replace(/[₱$€£¥₹₩,\s]/g, "").replace(/^(PHP|USD|EUR|GBP|JPY|SGD|AUD|CAD|KRW|INR)/i, "");
  if (!working) return null;

  if (working.startsWith("-")) {
    negative = true;
    working = working.slice(1);
  } else if (working.startsWith("+")) {
    working = working.slice(1);
  }

  if (!/^\d+(?:\.\d+)?$/.test(working)) return null;
  const parsed = Number(working);
  if (!Number.isFinite(parsed) || parsed === 0) return null;

  const rounded = roundMoney(parsed);
  return negative ? -rounded : rounded;
}

function matchCategory(raw: string | undefined, description: string): ExpenseCategory {
  if (raw) {
    const norm = normalizeText(raw);
    const exact = NOTE_EXPENSE_CATEGORIES.find(cat => normalizeText(cat) === norm);
    if (exact) return exact;
    const partial = NOTE_EXPENSE_CATEGORIES.find(
      cat => norm.length >= 3 && (normalizeText(cat).includes(norm) || norm.includes(normalizeText(cat)))
    );
    if (partial) return partial;
  }
  return guessExpenseCategory(description);
}

function buildDuplicateSet(existingData: UnifiedFinanceData): Set<string> {
  const keys = new Set<string>();
  const addKey = (date: string, amount: number, title: string) => {
    const day = date.slice(0, 10);
    const cents = Math.round(Math.abs(amount) * 100);
    const normTitle = normalizeText(title).slice(0, 24);
    if (day && cents > 0 && normTitle) {
      keys.add(`${day}|${cents}|${normTitle}`);
    }
  };

  for (const exp of existingData.library?.expenses ?? []) {
    addKey(exp.date, exp.amount, exp.merchant);
  }
  for (const tx of existingData.library?.manualTransactions ?? []) {
    if (tx.type === "expense" || tx.type === "income") {
      addKey(tx.date, tx.amount, tx.title);
    }
  }
  return keys;
}

export function buildCsvImportRows(
  doc: ParsedCsvDocument,
  mapping: CsvColumnMapping,
  existingData: UnifiedFinanceData
): CsvBuildResult {
  const existingKeys = buildDuplicateSet(existingData);
  const seenInBatch = new Set<string>();
  const rows: CsvImportRow[] = [];
  let skippedCount = 0;
  let duplicateCount = 0;

  doc.dataRows.forEach((cells, idx) => {
    const dateRaw = cells[mapping.dateCol] ?? "";
    const date = parseStatementDate(dateRaw);
    const description = (cells[mapping.descriptionCol] ?? "")
      .replace(/^'(?=[=+@-])/, "")
      .trim();

    if (!date || !description) {
      skippedCount++;
      return;
    }

    let amount: number | null = null;
    let kind: CsvRowKind = "expense";

    if (mapping.debitCol !== null || mapping.creditCol !== null) {
      const debitVal = mapping.debitCol !== null ? parseStatementAmount(cells[mapping.debitCol] ?? "") : null;
      const creditVal = mapping.creditCol !== null ? parseStatementAmount(cells[mapping.creditCol] ?? "") : null;

      if (debitVal !== null && Math.abs(debitVal) > 0) {
        amount = Math.abs(debitVal);
        kind = "expense";
      } else if (creditVal !== null && Math.abs(creditVal) > 0) {
        amount = Math.abs(creditVal);
        kind = "income";
      }
    } else if (mapping.amountCol !== null) {
      const rawAmt = parseStatementAmount(cells[mapping.amountCol] ?? "");
      if (rawAmt !== null) {
        amount = Math.abs(rawAmt);
        const typeRaw = mapping.typeCol !== null ? (cells[mapping.typeCol] ?? "").trim().toLowerCase() : "";

        if (/\b(transfer|internal)\b/i.test(typeRaw)) {
          skippedCount++;
          return;
        }
        if (/^(income|inflow|credit|cr|deposit|cash\s*in|money\s*in|received)$/i.test(typeRaw)) {
          kind = "income";
        } else if (/^(expense|bill|debit|dr|withdrawal|cash\s*out|money\s*out|outflow|spent)$/i.test(typeRaw)) {
          kind = "expense";
        } else {
          // Single-column convention: negative numbers are outflows, positive are inflows
          // UNLESS all rows in the statement are positive expenses (handled below if needed —
          // here negative = expense, positive = income if any negative exists, else expense).
          kind = rawAmt < 0 ? "expense" : "income";
        }
      }
    }

    if (amount === null || amount <= 0 || expenseCents(amount) === null) {
      skippedCount++;
      return;
    }

    const rawCategory = mapping.categoryCol !== null ? cells[mapping.categoryCol] : undefined;
    const category = matchCategory(rawCategory, description);

    const dupKey = `${date}|${Math.round(amount * 100)}|${normalizeText(description).slice(0, 24)}`;
    const isDuplicate = existingKeys.has(dupKey) || seenInBatch.has(dupKey);
    seenInBatch.add(dupKey);
    if (isDuplicate) duplicateCount++;

    rows.push({
      id: `csv_${idx + 1}`,
      selected: !isDuplicate,
      date,
      description,
      amount: roundMoney(amount),
      kind,
      category,
      isDuplicate,
      rawRowIndex: idx + doc.headerRowIndex + 2,
    });
  });

  // If using a single Amount column with NO Type column and EVERY single parsed value was positive,
  // treat them as expenses (e.g., credit-card CSVs where charges are positive numbers).
  if (
    mapping.amountCol !== null &&
    mapping.debitCol === null &&
    mapping.creditCol === null &&
    mapping.typeCol === null &&
    rows.length > 0 &&
    rows.every(r => r.kind === "income")
  ) {
    const hasExplicitNegative = doc.dataRows.some(cells => {
      const v = parseStatementAmount(cells[mapping.amountCol!] ?? "");
      return v !== null && v < 0;
    });
    if (!hasExplicitNegative) {
      for (const row of rows) {
        row.kind = "expense";
      }
    }
  }

  return { rows, skippedCount, duplicateCount };
}

/**
 * Atomically imports selected CSV rows into expenses and/or manual income transactions.
 * When `alreadyInWalletBalances` is true (recommended default for bank statements),
 * wallet balances are preserved unchanged (`deductedAmount: 0` / `postingMode: "history-only"`).
 */
export function applyCsvStatementImport(
  prev: UnifiedFinanceData,
  rows: CsvImportRow[],
  options: CsvImportOptions
): CsvImportResult {
  const reject = (error: string): CsvImportResult => ({ ok: false, data: prev, error });

  if (!validExpenseRevisions(prev)) {
    return reject("Expense history needs review before importing transactions.");
  }

  const selected = rows.filter(r => r.selected);
  if (selected.length === 0) {
    return reject("Select at least one transaction to import.");
  }

  const activeWallets = prev.settings?.customWallets ?? [];
  const targetWallet = activeWallets.find(w => w.id === options.walletId);
  if (!targetWallet) {
    return reject("Choose an active wallet for this import.");
  }

  const nextWallets = { ...prev.wallets };
  const nextExpenseRevisions: Record<string, string> = { ...prev.expenseRevisions };
  const newExpenses: Expense[] = [];
  const newManualTxs: ManualTransaction[] = [];
  const now = options.now ?? Date.now();
  const loggedAt = new Date(now).toISOString();

  let totalExpenseAmount = 0;
  let totalIncomeAmount = 0;

  for (const row of selected) {
    const description = row.description.trim();
    const cents = expenseCents(row.amount);
    if (!description || cents === null || cents <= 0) {
      return reject(`Enter a valid description and amount for row ${row.rawRowIndex}.`);
    }
    if (!isValidDateKey(row.date)) {
      return reject(`Invalid date "${row.date}" on "${description}".`);
    }
    const amount = cents / 100;

    if (row.kind === "expense") {
      if (!options.alreadyInWalletBalances) {
        const currentBal = getSafeWalletBalance(nextWallets[targetWallet.id], 0);
        if (!hasSufficientWalletBalance(currentBal, amount)) {
          return reject(
            `Insufficient balance in ${targetWallet.label} for "${description}" (${formatMoney(amount)}). Keep "Already included in wallet balance" turned on for past bank statements.`
          );
        }
        nextWallets[targetWallet.id] = applyWalletTransaction(nextWallets[targetWallet.id], -amount);
      }

      const expense: Expense = {
        id: generateId("exp"),
        merchant: description,
        amount,
        deductedAmount: options.alreadyInWalletBalances ? 0 : amount,
        category: NOTE_EXPENSE_CATEGORIES.includes(row.category) ? row.category : "Other",
        wallet: targetWallet.id,
        date: row.date,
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
      totalExpenseAmount = roundMoney(totalExpenseAmount + amount);
    } else {
      if (!options.alreadyInWalletBalances) {
        nextWallets[targetWallet.id] = applyWalletTransaction(nextWallets[targetWallet.id], amount);
      }

      const tx: ManualTransaction = {
        id: generateId("mt"),
        title: description,
        amount,
        type: "income",
        date: row.date,
        wallet: targetWallet.id,
        category: "Bank Import",
        createdAt: now + newManualTxs.length,
        postingMode: options.alreadyInWalletBalances ? "history-only" : "wallet",
      };
      newManualTxs.push(tx);
      totalIncomeAmount = roundMoney(totalIncomeAmount + amount);
    }
  }

  return {
    ok: true,
    data: {
      ...prev,
      wallets: nextWallets,
      expenseRevisions: nextExpenseRevisions,
      library: {
        ...prev.library,
        expenses: [...newExpenses, ...(prev.library?.expenses ?? [])],
        manualTransactions: [...newManualTxs, ...(prev.library?.manualTransactions ?? [])],
      },
      updatedAt: Math.max(now, (Number.isFinite(prev.updatedAt) ? prev.updatedAt! : 0) + 1),
    },
    summary: {
      expensesAdded: newExpenses.length,
      incomeAdded: newManualTxs.length,
      totalExpenseAmount,
      totalIncomeAmount,
    },
  };
}
