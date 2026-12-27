import { createHash } from "node:crypto";
import type { Redis } from "@upstash/redis";

export const FEEDBACK_LIST_KEY = "ft_feedback_v1";
export const MAX_FEEDBACK_ITEMS = 200;
export const CLIENT_ERROR_LIST_KEY = "ft_client_errors_v1";
export const MAX_CLIENT_ERROR_ITEMS = 100;

export interface SafeDiagnostics {
  theme?: string;
  currency?: string;
  mode?: "signed-in" | "local";
  displayMode?: "pwa" | "browser";
  viewport?: string;
  platform?: string;
}

export function getOwnerEmail(): string {
  return (
    process.env.FEEDBACK_ADMIN_EMAIL ||
    process.env.ALLOWED_GOOGLE_EMAIL ||
    ""
  )
    .trim()
    .toLowerCase();
}

export function isOwnerEmail(email?: string): boolean {
  const expected = getOwnerEmail();
  return Boolean(expected && email && email.trim().toLowerCase() === expected);
}

export function hashFeedbackSub(sub: string): string {
  return createHash("sha256").update(sub).digest("hex").slice(0, 32);
}

export function sanitizeShortText(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().slice(0, maxLen);
  return trimmed || undefined;
}

export function sanitizeDiagnostics(raw: unknown): SafeDiagnostics | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const input = raw as Record<string, unknown>;
  const out: SafeDiagnostics = {};
  const theme = sanitizeShortText(input.theme, 20);
  if (theme) out.theme = theme;
  const currency = sanitizeShortText(input.currency, 12);
  if (currency) out.currency = currency;
  if (input.mode === "signed-in" || input.mode === "local") out.mode = input.mode;
  if (input.displayMode === "pwa" || input.displayMode === "browser") out.displayMode = input.displayMode;
  const viewport = sanitizeShortText(input.viewport, 24);
  if (viewport) out.viewport = viewport;
  const platform = sanitizeShortText(input.platform, 48);
  if (platform) out.platform = platform;
  return Object.keys(out).length > 0 ? out : undefined;
}

// Atomically removes a single JSON list entry by its `id` without clobbering concurrent LPUSHes.
export const LREM_BY_ID_LUA = `
  local items = redis.call('LRANGE', KEYS[1], 0, tonumber(ARGV[2]) - 1)
  for _, raw in ipairs(items) do
    local ok, parsed = pcall(cjson.decode, raw)
    if ok and type(parsed) == 'table' and parsed.id == ARGV[1] then
      redis.call('LREM', KEYS[1], 1, raw)
      return 1
    end
  end
  return 0
`;

// Atomically removes every feedback entry matching either the user's subHash or normalized email,
// and cleans up the user's feedback rate-limit counter.
export const PURGE_FEEDBACK_FOR_USER_LUA = `
  local items = redis.call('LRANGE', KEYS[1], 0, tonumber(ARGV[3]) - 1)
  local removed = 0
  local targetSubHash = ARGV[1]
  local targetEmail = ARGV[2]
  for _, raw in ipairs(items) do
    local ok, parsed = pcall(cjson.decode, raw)
    if ok and type(parsed) == 'table' and type(parsed.submittedBy) == 'table' then
      local subMatch = targetSubHash ~= '' and parsed.submittedBy.subHash == targetSubHash
      local email = type(parsed.submittedBy.email) == 'string' and string.lower(parsed.submittedBy.email) or ''
      local emailMatch = targetEmail ~= '' and email == targetEmail
      if subMatch or emailMatch then
        removed = removed + redis.call('LREM', KEYS[1], 0, raw)
      end
    end
  end
  if KEYS[2] and KEYS[2] ~= '' then
    redis.call('DEL', KEYS[2])
  end
  return removed
`;

export async function deleteListItemById(
  redis: Pick<Redis, "eval">,
  listKey: string,
  id: string,
  maxItems: number
): Promise<boolean> {
  const removed = await redis.eval(LREM_BY_ID_LUA, [listKey], [id, String(maxItems)]);
  return Number(removed) > 0;
}

export async function purgeFeedbackForAccount(
  redis: Pick<Redis, "eval">,
  account: { sub: string; email?: string }
): Promise<number> {
  const subHash = account.sub ? hashFeedbackSub(account.sub) : "";
  const normalizedEmail = (account.email || "").trim().toLowerCase();
  const rlKey = account.sub ? `ft_feedback_rl_v1:sub:${account.sub}` : "";
  const removed = await redis.eval(
    PURGE_FEEDBACK_FOR_USER_LUA,
    [FEEDBACK_LIST_KEY, rlKey],
    [subHash, normalizedEmail, String(MAX_FEEDBACK_ITEMS)]
  );
  return Number(removed) || 0;
}
