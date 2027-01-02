import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Redis } from "@upstash/redis";
import { readFinanceSession } from "../server/financeSession.js";
import { accountEpochKey } from "../server/accountLifecycle.js";
import type { VercelApiRequest, VercelApiResponse } from "./notion.js";

export const config = { api: { bodyParser: { sizeLimit: "4kb" } } };
export const CONNECTION_TTL = 90 * 24 * 60 * 60;
const PREFIX = "ft_shortcut_v1:";
const OWNER = "ft_shortcut_owner_v1:";
const categories = ["Food & Dining", "Transport", "Utilities", "Laundry & Home", "Shopping", "Other"];
let store: Redis | undefined;
const db = () => store ??= new Redis({ url: process.env.KV_REST_API_URL!, token: process.env.KV_REST_API_TOKEN!, automaticDeserialization: false });
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const decode = (value: unknown) => typeof value === "string" ? JSON.parse(value) : value;
const object = (value: unknown): value is Record<string, any> => !!value && typeof value === "object" && !Array.isArray(value);
interface Connection { id: string; sub: string; walletId: string; walletLabel: string; walletIds?: string[]; expiresAt: number; }

function finance(raw: unknown) {
  const stored = decode(raw);
  if (!object(stored)) return null;
  const envelope = "data" in stored || "revision" in stored;
  const data = envelope ? stored.data : stored;
  const revision = envelope ? stored.revision : 0;
  if (!Number.isSafeInteger(revision) || revision < 0 || !object(data) || !object(data.wallets) ||
      !object(data.library) || !Array.isArray(data.library.bills) || !Array.isArray(data.library.receivables) ||
      !Array.isArray(data.library.shoots) || !object(data.settings) || !object(data.logs) ||
      (data.library.expenses !== undefined && !Array.isArray(data.library.expenses)) ||
      (data.library.manualTransactions !== undefined && !Array.isArray(data.library.manualTransactions)) ||
      (data.library.creditCards !== undefined && !Array.isArray(data.library.creditCards))) return null;
  return { data, revision };
}
function usableWallet(data: Record<string, any>, id: string) {
  return Number.isFinite(data.wallets[id]) && !data.settings.archivedWallets?.some((wallet: { id: string }) => wallet.id === id);
}
function findActiveCreditCard(data: Record<string, any>, id: string) {
  if (!Array.isArray(data.library?.creditCards)) return undefined;
  const card = data.library.creditCards.find((entry: Record<string, any>) => object(entry) && entry.id === id && !entry.archived);
  if (!card) return undefined;
  const owed = exactBalanceCents(card.balanceOwed);
  return owed !== null && owed >= 0 ? card : undefined;
}
function usableAccount(data: Record<string, any>, id: string) {
  return usableWallet(data, id) || Boolean(findActiveCreditCard(data, id));
}
function activeAccountIds(data: Record<string, any>): string[] {
  const cashIds = Object.keys(data.wallets).filter(id => usableWallet(data, id));
  const cardIds = Array.isArray(data.library?.creditCards)
    ? data.library.creditCards
        .filter((card: Record<string, any>) => object(card) && typeof card.id === "string" && Boolean(findActiveCreditCard(data, card.id)))
        .map((card: Record<string, any>) => card.id as string)
    : [];
  return [...cashIds, ...cardIds];
}
function label(data: Record<string, any>, id: string) {
  return String(
    data.settings.customWallets?.find((wallet: { id: string }) => wallet.id === id)?.label ??
    data.library?.creditCards?.find((card: { id: string }) => card.id === id)?.label ??
    data.settings.walletLabels?.[id] ??
    id
  ).slice(0, 120);
}
function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function validRequestId(value: unknown): value is string {
  return typeof value === "string" && /^(?:[a-f0-9]{64}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(value);
}
function validMoney(value: unknown, allowZero = false): boolean {
  const text = String(value);
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return false;
  const amount = Number(text);
  return (allowZero ? amount >= 0 : amount > 0) && amount <= 10_000_000;
}
function validWalletId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128;
}
function validOptionalTitle(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && value.trim().length <= 120);
}
function exactBalanceCents(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) && Math.abs(value * 100 - cents) <= 0.000001 ? cents : null;
}
function validExpense(body: Record<string, any>) {
  if (Object.keys(body).some(key => !["action", "requestId", "amount", "merchant", "category", "date", "walletId"].includes(key))) return false;
  if (body.walletId !== undefined && !validWalletId(body.walletId)) return false;
  return validRequestId(body.requestId) &&
    typeof body.merchant === "string" && Boolean(body.merchant.trim()) && body.merchant.trim().length <= 120 &&
    categories.includes(body.category) && validDate(body.date) && validMoney(body.amount);
}
function validTransfer(body: Record<string, any>) {
  if (Object.keys(body).some(key => !["action", "requestId", "amount", "fromWalletId", "toWalletId", "transferFee", "title", "date"].includes(key))) return false;
  const feeEmpty = body.transferFee === undefined || body.transferFee === null || String(body.transferFee).trim() === "";
  return validRequestId(body.requestId) && validWalletId(body.fromWalletId) && validWalletId(body.toWalletId) &&
    body.fromWalletId !== body.toWalletId && validDate(body.date) && validMoney(body.amount) &&
    (feeEmpty || validMoney(body.transferFee, true)) && validOptionalTitle(body.title);
}
function validIncome(body: Record<string, any>) {
  if (Object.keys(body).some(key => !["action", "requestId", "amount", "walletId", "title", "date"].includes(key))) return false;
  if (body.walletId !== undefined && !validWalletId(body.walletId)) return false;
  return validRequestId(body.requestId) && validDate(body.date) && validMoney(body.amount) && validOptionalTitle(body.title);
}

// Only compare raw strings in Lua: financial JSON is serialized in JS to preserve empty arrays.
export const SAVE_SHORTCUT_EXPENSE = `
  if redis.call('GET', KEYS[2]) ~= ARGV[1] or redis.call('GET', KEYS[3]) ~= ARGV[2] then return 'revoked' end
  local receipt = redis.call('GET', KEYS[4])
  if receipt then return receipt end
  if redis.call('GET', KEYS[1]) ~= ARGV[3] then return 'conflict' end
  redis.call('SET', KEYS[1], ARGV[4])
  if KEYS[5] and KEYS[5] ~= '' and ARGV[7] and ARGV[7] ~= '' then
    redis.call('SET', KEYS[5], ARGV[7])
  end
  redis.call('SET', KEYS[4], ARGV[5], 'EX', ARGV[6])
  return ARGV[5]
`;
const REPLACE_CONNECTION = `
  if (redis.call('GET', KEYS[3]) or '') ~= ARGV[5] then return 'revoked' end
  local previous = redis.call('GET', KEYS[1])
  if previous then redis.call('DEL', ARGV[1] .. previous) end
  redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[4])
  redis.call('SET', KEYS[2], ARGV[3], 'EX', ARGV[4])
  return 1
`;
const REFRESH_CONNECTION = `
  if (redis.call('GET', KEYS[3]) or '') ~= ARGV[4] then return 'revoked' end
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 'missing' end
  if not redis.call('GET', KEYS[2]) then return 'missing' end
  redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[3])
  redis.call('SET', KEYS[2], ARGV[2], 'EX', ARGV[3])
  return 1
`;
const REVOKE_CONNECTION = `
  if (redis.call('GET', KEYS[2]) or '') ~= ARGV[2] then return 'revoked' end
  local previous = redis.call('GET', KEYS[1])
  if previous then redis.call('DEL', ARGV[1] .. previous) end
  redis.call('DEL', KEYS[1])
  return 1
`;

export default async function handler(req: VercelApiRequest, res: VercelApiResponse) {
  res.setHeader("Cache-Control", "no-store");
  const fail = (status: number, message: string) => res.status(status).json({ success: false, message: `Not saved: ${message}` });
  if (req.method !== "GET" && req.method !== "POST") return fail(405, "Method not allowed.");
  if (!process.env.KV_REST_API_URL || !process.env.KV_REST_API_TOKEN) return fail(503, "Service unavailable. Try again later.");
  try {
    const body = req.method === "POST" ? decode(req.body) : {};
    if (!object(body) || JSON.stringify(body).length > 4096) return fail(400, "Invalid request.");
    const redis = db();
    if (req.method === "GET" || body.action === "connect" || body.action === "refresh" || body.action === "disconnect") {
      const fetchSite = req.headers["sec-fetch-site"];
      if (req.headers["x-finance-shortcut"] !== "1" || (fetchSite && fetchSite !== "same-origin")) return fail(403, "Request origin not allowed.");
      const profile = await readFinanceSession(req);
      if (!profile) return fail(401, "Sign in again to manage your shortcut.");
      const ownerKey = OWNER + profile.sub;
      if (body.action === "disconnect") {
        if (await redis.eval(REVOKE_CONNECTION, [ownerKey, accountEpochKey(profile.sub)], [PREFIX, profile.accountEpoch ?? ""]) === "revoked") return fail(401, "Account changed. Reconnect in the app.");
        return res.status(200).json({ connected: false });
      }
      if (body.action === "refresh") {
        const digest = await redis.get<string>(ownerKey);
        const existing = digest ? decode(await redis.get(PREFIX + digest)) as Connection | null : null;
        if (!digest || !existing || existing.expiresAt <= Date.now()) return fail(409, "Create a shortcut connection first.");
        const record = finance(await redis.get(`finance_data_g_${profile.sub}`));
        if (!record) return fail(409, "Sync your app before refreshing a shortcut.");
        const activeIds = activeAccountIds(record.data);
        const preferredWalletId = typeof body.walletId === "string" && usableAccount(record.data, body.walletId)
          ? body.walletId
          : usableAccount(record.data, existing.walletId) ? existing.walletId : activeIds[0];
        if (!preferredWalletId) return fail(400, "Choose an active, synced wallet.");
        const updated: Connection = {
          id: existing.id,
          sub: profile.sub,
          walletId: preferredWalletId,
          walletLabel: label(record.data, preferredWalletId),
          expiresAt: Date.now() + CONNECTION_TTL * 1000,
          ...(existing.walletIds || body.walletSelection === "each-run" ? { walletIds: activeIds } : {}),
        };
        const refreshed = await redis.eval(REFRESH_CONNECTION, [ownerKey, PREFIX + digest, accountEpochKey(profile.sub)], [digest, JSON.stringify(updated), CONNECTION_TTL, profile.accountEpoch ?? ""]);
        if (refreshed === "revoked") return fail(401, "Account changed. Reconnect in the app.");
        if (refreshed === "missing") return fail(409, "Shortcut connection changed. Create a new connection.");
        return res.status(200).json({ connected: true, walletId: updated.walletId, walletLabel: updated.walletLabel, walletSelection: updated.walletIds ? "each-run" : "fixed", expiresAt: updated.expiresAt });
      }
      if (body.action === "connect") {
        const record = finance(await redis.get(`finance_data_g_${profile.sub}`));
        if (!record) return fail(409, "Sync your app before connecting a shortcut.");
        if (typeof body.walletId !== "string" || !usableAccount(record.data, body.walletId)) return fail(400, "Choose an active, synced wallet.");
        const token = "ftqe_" + randomBytes(32).toString("hex");
        const digest = hash(token);
        const connection: Connection = { id: randomUUID(), sub: profile.sub, walletId: body.walletId, walletLabel: label(record.data, body.walletId), expiresAt: Date.now() + CONNECTION_TTL * 1000,
          ...(body.walletSelection === "each-run" ? { walletIds: activeAccountIds(record.data) } : {}) };
        if (await redis.eval(REPLACE_CONNECTION, [ownerKey, PREFIX + digest, accountEpochKey(profile.sub)], [PREFIX, digest, JSON.stringify(connection), CONNECTION_TTL, profile.accountEpoch ?? ""]) === "revoked") return fail(401, "Account changed. Reconnect in the app.");
        return res.status(200).json({ connected: true, token, walletId: connection.walletId, walletLabel: connection.walletLabel, walletSelection: connection.walletIds ? "each-run" : "fixed", expiresAt: connection.expiresAt });
      }
      const digest = await redis.get<string>(ownerKey);
      const connection = digest ? decode(await redis.get(PREFIX + digest)) as Connection | null : null;
      return res.status(200).json(connection && connection.expiresAt > Date.now()
        ? { connected: true, walletId: connection.walletId, walletLabel: connection.walletLabel, walletSelection: connection.walletIds ? "each-run" : "fixed", expiresAt: connection.expiresAt }
        : { connected: false });
    }

    const action = body.action;
    if (action === "wallets") {
      if (Object.keys(body).some(key => key !== "action")) return fail(400, "Invalid wallet request.");
    } else if (action === "expense") {
      if (!validExpense(body)) return fail(400, "Check the amount, merchant, category, date, and request ID.");
    } else if (action === "transfer") {
      if (!validTransfer(body)) return fail(400, "Check the transfer amount, wallets, optional fee, date, and request ID.");
    } else if (action === "income") {
      if (!validIncome(body)) return fail(400, "Check the amount, wallet, note, date, and request ID.");
    } else {
      return fail(400, "Check the amount, merchant, category, date, and request ID.");
    }
    const authorization = req.headers.authorization;
    const token = typeof authorization === "string" ? authorization.replace(/^Bearer /i, "") : "";
    if (!/^ftqe_[a-f0-9]{64}$/.test(token)) return fail(401, "Connect this shortcut in Finance Tracker Settings.");
    const digest = hash(token);
    const connectionKey = PREFIX + digest;
    const rawConnection = await redis.get<string>(connectionKey);
    const connection = decode(rawConnection) as Connection | null;
    if (!connection || connection.expiresAt <= Date.now() || await redis.get(OWNER + connection.sub) !== digest) return fail(401, "This shortcut connection expired or was disconnected.");
    const allowedWallets = connection.walletIds ?? [connection.walletId];
    if (action === "wallets") {
      const record = finance(await redis.get(`finance_data_g_${connection.sub}`));
      if (!record) return fail(409, "Sync your app before choosing a wallet.");
      const ids = [connection.walletId, ...allowedWallets.filter(id => id !== connection.walletId)].filter(id => allowedWallets.includes(id) && usableAccount(record.data, id));
      if (!ids.length) return fail(409, "No connected wallets are available. Replace the connection in Settings.");
      const walletChoices = new Map<string, string>();
      for (const id of ids) {
        const name = label(record.data, id).trim() || "Wallet";
        let choice = name;
        let suffix = 2;
        while (walletChoices.has(choice)) choice = `${name} · ${suffix++}`;
        walletChoices.set(choice, id);
      }
      return res.status(200).json({ success: true, walletChoices: Object.fromEntries(walletChoices) });
    }

    const requestId = body.requestId.toLowerCase();
    const receiptKey = `ft_shortcut_receipt_v1:${connection.id}:${requestId}`;
    const financeKey = `finance_data_g_${connection.sub}`;
    const metaKey = `finance_meta_g_${connection.sub}`;

    if (action === "transfer") {
      const fromWalletId = body.fromWalletId as string;
      const toWalletId = body.toWalletId as string;
      if (!allowedWallets.includes(fromWalletId) || !allowedWallets.includes(toWalletId)) {
        return fail(400, "Choose wallets authorized by this connection. Refresh or replace the connection in Settings to include new wallets.");
      }
      const amount = Number(String(body.amount).trim());
      const feeText = body.transferFee === undefined || body.transferFee === null ? "" : String(body.transferFee).trim();
      const transferFee = feeText ? Number(feeText) : 0;
      const rawTitle = typeof body.title === "string" ? body.title.trim() : "";
      const txId = `shortcut_tx_${connection.id}_${requestId}`;
      const fingerprint = hash(JSON.stringify({ action: "transfer", amount, transferFee, fromWalletId, toWalletId, title: rawTitle, date: body.date }));
      const reply = (receipt: string) => {
        const value = decode(receipt);
        if (value.fingerprint !== fingerprint) return fail(409, "This request ID was already used for different details.");
        return res.status(200).json({ success: true, message: value.message, id: txId, revision: value.revision });
      };
      const previous = await redis.get<string>(receiptKey);
      if (previous) return reply(previous);
      for (let attempt = 0; attempt < 5; attempt++) {
        const raw = await redis.get<string>(financeKey);
        const record = finance(raw);
        if (!record || typeof raw !== "string") return fail(409, "Sync your app before saving shortcut transfers.");
        const { data, revision } = record;
        if (revision >= Number.MAX_SAFE_INTEGER) return fail(503, "Sync needs attention. Open Finance Tracker.");
        if (!usableWallet(data, fromWalletId)) return fail(409, "Transfers must start from an active cash wallet.");
        const targetCard = findActiveCreditCard(data, toWalletId);
        if (!targetCard && !usableWallet(data, toWalletId)) return fail(409, "A selected wallet is missing or archived. Refresh your connection in Settings.");
        if (data.library.manualTransactions?.some((entry: { id: string }) => entry.id === txId)) return fail(409, "This transfer is already recorded. Check History before trying again.");
        const amountCents = Math.round(amount * 100);
        const feeCents = Math.round(transferFee * 100);
        const fromBalanceCents = exactBalanceCents(data.wallets[fromWalletId]);
        if (fromBalanceCents === null) return fail(409, "A connected wallet balance needs review in the app.");
        if (fromBalanceCents < amountCents + feeCents) return fail(409, "Insufficient balance in the source wallet.");
        const fromLabel = label(data, fromWalletId);
        const toLabel = label(data, toWalletId);
        let next: Record<string, any>;
        let message: string;
        if (targetCard) {
          const owedCents = exactBalanceCents(targetCard.balanceOwed);
          if (owedCents === null || owedCents < 0) return fail(409, "The selected card balance needs review in the app.");
          if (owedCents === 0) return fail(409, `${toLabel} already has a zero balance.`);
          if (amountCents > owedCents) return fail(409, `Payment cannot exceed the current balance owed on ${toLabel}.`);
          const rawNonReserved = targetCard.nonReservedBalance === undefined ? 0 : (exactBalanceCents(targetCard.nonReservedBalance) ?? 0);
          const currentNonReservedCents = Math.min(owedCents, Math.max(0, rawNonReserved));
          const currentReservedCents = Math.max(0, owedCents - currentNonReservedCents);
          const paidReservedCents = Math.min(amountCents, currentReservedCents);
          const nonReservedDeltaCents = amountCents - paidReservedCents;
          const nextNonReservedCents = Math.max(0, currentNonReservedCents - nonReservedDeltaCents);
          const updatedCard: Record<string, any> = {
            ...targetCard,
            balanceOwed: (owedCents - amountCents) / 100,
          };
          if (nextNonReservedCents > 0) updatedCard.nonReservedBalance = nextNonReservedCents / 100;
          else delete updatedCard.nonReservedBalance;
          const tx = {
            id: txId,
            title: rawTitle || `Card Payment · ${toLabel}`,
            amount,
            ...(transferFee > 0 ? { transferFee } : {}),
            type: "transfer",
            wallet: fromWalletId,
            destinationWallet: toWalletId,
            destinationCreditCardId: targetCard.id,
            ...(nonReservedDeltaCents > 0 ? { cardNonReservedDelta: nonReservedDeltaCents / 100 } : {}),
            category: "Card Payment",
            date: body.date,
            createdAt: Date.now(),
            postingMode: "wallet",
          };
          next = {
            ...data,
            wallets: { ...data.wallets, [fromWalletId]: (fromBalanceCents - amountCents - feeCents) / 100 },
            library: {
              ...data.library,
              creditCards: data.library.creditCards.map((entry: Record<string, any>) => entry.id === targetCard.id ? updatedCard : entry),
              manualTransactions: [tx, ...(data.library.manualTransactions ?? [])],
            },
            updatedAt: Math.max(Date.now(), Number(data.updatedAt) || 0),
          };
          message = `Paid ₱${amount.toFixed(2)} toward ${toLabel} from ${fromLabel}${transferFee > 0 ? ` (₱${transferFee.toFixed(2)} fee)` : ""}.`;
        } else {
          const toBalanceCents = exactBalanceCents(data.wallets[toWalletId]);
          if (toBalanceCents === null) return fail(409, "A connected wallet balance needs review in the app.");
          const nextToCents = toBalanceCents + amountCents;
          if (!Number.isSafeInteger(nextToCents)) return fail(409, "The destination wallet balance would be out of range.");
          const tx = {
            id: txId,
            title: rawTitle || `Transfer: ${fromLabel} → ${toLabel}`,
            amount,
            ...(transferFee > 0 ? { transferFee } : {}),
            type: "transfer",
            wallet: fromWalletId,
            destinationWallet: toWalletId,
            category: "Transfer",
            date: body.date,
            createdAt: Date.now(),
            postingMode: "wallet",
          };
          next = {
            ...data,
            wallets: { ...data.wallets, [fromWalletId]: (fromBalanceCents - amountCents - feeCents) / 100, [toWalletId]: nextToCents / 100 },
            library: { ...data.library, manualTransactions: [tx, ...(data.library.manualTransactions ?? [])] },
            updatedAt: Math.max(Date.now(), Number(data.updatedAt) || 0),
          };
          message = `Transferred ₱${amount.toFixed(2)} from ${fromLabel} to ${toLabel}${transferFee > 0 ? ` (₱${transferFee.toFixed(2)} fee)` : ""}.`;
        }
        const receipt = JSON.stringify({ fingerprint, revision: revision + 1, message });
        const meta = JSON.stringify({ revision: revision + 1, updatedAt: next.updatedAt });
        const result = await redis.eval(SAVE_SHORTCUT_EXPENSE, [financeKey, connectionKey, OWNER + connection.sub, receiptKey, metaKey], [rawConnection!, digest, raw, JSON.stringify({ data: next, revision: revision + 1 }), receipt, CONNECTION_TTL, meta]);
        if (result === "revoked") return fail(401, "This shortcut was disconnected. Reconnect in Settings.");
        if (result === "conflict") continue;
        return reply(String(result));
      }
      return fail(409, "Another device is syncing. Retry the same request shortly.");
    }

    if (action === "income") {
      const selectedWallet = body.walletId ?? (connection.walletIds ? undefined : connection.walletId);
      if (typeof selectedWallet !== "string" || !allowedWallets.includes(selectedWallet)) {
        return fail(400, "Choose a wallet authorized by this connection. Refresh or replace the connection in Settings to include new wallets.");
      }
      const amount = Number(String(body.amount).trim());
      const resolvedTitle = typeof body.title === "string" && body.title.trim() ? body.title.trim() : "Quick Add Money";
      const txId = `shortcut_inc_${connection.id}_${requestId}`;
      const fingerprint = hash(JSON.stringify({ action: "income", amount, wallet: selectedWallet, title: resolvedTitle, date: body.date }));
      const reply = (receipt: string) => {
        const value = decode(receipt);
        if (value.fingerprint !== fingerprint) return fail(409, "This request ID was already used for different details.");
        return res.status(200).json({ success: true, message: value.message, id: txId, revision: value.revision });
      };
      const previous = await redis.get<string>(receiptKey);
      if (previous) return reply(previous);
      for (let attempt = 0; attempt < 5; attempt++) {
        const raw = await redis.get<string>(financeKey);
        const record = finance(raw);
        if (!record || typeof raw !== "string") return fail(409, "Sync your app before adding money via shortcut.");
        const { data, revision } = record;
        if (revision >= Number.MAX_SAFE_INTEGER) return fail(503, "Sync needs attention. Open Finance Tracker.");
        if (!usableWallet(data, selectedWallet)) {
          return fail(
            409,
            findActiveCreditCard(data, selectedWallet)
              ? "Choose a cash wallet to add money."
              : "The connected wallet is missing or archived. Refresh your connection in Settings."
          );
        }
        if (data.library.manualTransactions?.some((entry: { id: string }) => entry.id === txId)) return fail(409, "This entry is already recorded. Check History before trying again.");
        const amountCents = Math.round(amount * 100);
        const balanceCents = exactBalanceCents(data.wallets[selectedWallet]);
        if (balanceCents === null) return fail(409, "The connected wallet balance needs review in the app.");
        const nextBalanceCents = balanceCents + amountCents;
        if (!Number.isSafeInteger(nextBalanceCents)) return fail(409, "The new wallet balance would be out of range.");
        const tx = {
          id: txId,
          title: resolvedTitle,
          amount,
          type: "income",
          wallet: selectedWallet,
          category: "Income",
          date: body.date,
          createdAt: Date.now(),
          postingMode: "wallet",
        };
        const next = {
          ...data,
          wallets: { ...data.wallets, [selectedWallet]: nextBalanceCents / 100 },
          library: { ...data.library, manualTransactions: [tx, ...(data.library.manualTransactions ?? [])] },
          updatedAt: Math.max(Date.now(), Number(data.updatedAt) || 0),
        };
        const receipt = JSON.stringify({ fingerprint, revision: revision + 1, message: `Added ₱${amount.toFixed(2)} to ${label(data, selectedWallet)}.` });
        const meta = JSON.stringify({ revision: revision + 1, updatedAt: next.updatedAt });
        const result = await redis.eval(SAVE_SHORTCUT_EXPENSE, [financeKey, connectionKey, OWNER + connection.sub, receiptKey, metaKey], [rawConnection!, digest, raw, JSON.stringify({ data: next, revision: revision + 1 }), receipt, CONNECTION_TTL, meta]);
        if (result === "revoked") return fail(401, "This shortcut was disconnected. Reconnect in Settings.");
        if (result === "conflict") continue;
        return reply(String(result));
      }
      return fail(409, "Another device is syncing. Retry the same request shortly.");
    }

    const selectedWallet = body.walletId ?? (connection.walletIds ? undefined : connection.walletId);
    if (typeof selectedWallet !== "string" || !allowedWallets.includes(selectedWallet)) return fail(400, "Choose a wallet authorized by this connection. Replace the connection in Settings to include new wallets.");
    const expense = { id: `shortcut_${connection.id}_${requestId}`, merchant: body.merchant.trim(), amount: Number(body.amount), deductedAmount: Number(body.amount), category: body.category, wallet: selectedWallet, date: body.date, loggedAt: new Date().toISOString() };
    const fingerprint = hash(JSON.stringify({ merchant: expense.merchant, amount: expense.amount, category: expense.category, date: expense.date, ...(connection.walletIds ? { wallet: expense.wallet } : {}) }));
    const reply = (receipt: string) => {
      const value = decode(receipt);
      if (value.fingerprint !== fingerprint) return fail(409, "This request ID was already used for different details.");
      return res.status(200).json({ success: true, message: value.message, id: expense.id, revision: value.revision });
    };
    // Retries reuse requestId. One CAS writes the debit and receipt; the expense ID is a second replay guard.
    const previous = await redis.get<string>(receiptKey);
    if (previous) return reply(previous);
    for (let attempt = 0; attempt < 5; attempt++) {
      const raw = await redis.get<string>(financeKey);
      const record = finance(raw);
      if (!record || typeof raw !== "string") return fail(409, "Sync your app before saving shortcut expenses.");
      const { data, revision } = record;
      if (revision >= Number.MAX_SAFE_INTEGER) return fail(503, "Sync needs attention. Open Finance Tracker.");
      const targetCard = findActiveCreditCard(data, expense.wallet);
      if (!targetCard && !usableWallet(data, expense.wallet)) return fail(409, "The connected wallet is missing or archived. Reconnect in Settings.");
      // Keep deduplication even if a receipt cache is missing, or a later owner reversal removed the receipt's expense.
      if (data.library.expenses?.some((entry: { id: string }) => entry.id === expense.id)) return fail(409, "This expense is already recorded. Check History before trying again.");
      const cents = Math.round(expense.amount * 100);
      let next: Record<string, any>;
      let message: string;
      if (targetCard) {
        const owedCents = exactBalanceCents(targetCard.balanceOwed);
        if (owedCents === null || owedCents < 0) return fail(409, "The connected card balance needs review in the app.");
        const nextOwedCents = owedCents + cents;
        if (!Number.isSafeInteger(nextOwedCents)) return fail(409, "The updated card balance would be out of range.");
        const cardExpense = {
          ...expense,
          deductedAmount: 0,
          creditCardId: targetCard.id,
          creditChargedAmount: expense.amount,
        };
        next = {
          ...data,
          library: {
            ...data.library,
            creditCards: data.library.creditCards.map((entry: Record<string, any>) =>
              entry.id === targetCard.id ? { ...entry, balanceOwed: nextOwedCents / 100 } : entry
            ),
            expenses: [cardExpense, ...(data.library.expenses ?? [])],
          },
          updatedAt: Math.max(Date.now(), Number(data.updatedAt) || 0),
        };
        message = `Saved ₱${expense.amount.toFixed(2)} on ${label(data, targetCard.id)}.`;
      } else {
        const balanceCents = exactBalanceCents(data.wallets[expense.wallet]);
        if (balanceCents === null) return fail(409, "The connected wallet balance needs review in the app.");
        if (balanceCents < cents || data.wallets[expense.wallet] < expense.amount) return fail(409, "Insufficient balance in the connected wallet.");
        next = { ...data, wallets: { ...data.wallets, [expense.wallet]: (balanceCents - cents) / 100 }, library: { ...data.library, expenses: [expense, ...(data.library.expenses ?? [])] }, updatedAt: Math.max(Date.now(), Number(data.updatedAt) || 0) };
        message = `Saved ₱${expense.amount.toFixed(2)} to ${label(data, expense.wallet)}.`;
      }
      const receipt = JSON.stringify({ fingerprint, revision: revision + 1, message });
      const meta = JSON.stringify({ revision: revision + 1, updatedAt: next.updatedAt });
      const result = await redis.eval(SAVE_SHORTCUT_EXPENSE, [financeKey, connectionKey, OWNER + connection.sub, receiptKey, metaKey], [rawConnection!, digest, raw, JSON.stringify({ data: next, revision: revision + 1 }), receipt, CONNECTION_TTL, meta]);
      if (result === "revoked") return fail(401, "This shortcut was disconnected. Reconnect in Settings.");
      if (result === "conflict") continue;
      return reply(String(result));
    }
    return fail(409, "Another device is syncing. Retry the same request shortly.");
  } catch {
    return res.status(503).json({ success: false, message: "Save status unknown. Check History before starting a new expense; retry the same request to check its result." });
  }
}
