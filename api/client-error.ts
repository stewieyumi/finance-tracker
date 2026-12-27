import { createHash, randomUUID } from "node:crypto";
import { Redis } from "@upstash/redis";
import { readFinanceSession } from "../server/financeSession.js";
import {
  CLIENT_ERROR_LIST_KEY,
  MAX_CLIENT_ERROR_ITEMS,
  deleteListItemById,
  isOwnerEmail,
  sanitizeDiagnostics,
  sanitizeShortText,
  type SafeDiagnostics,
} from "../server/feedbackStore.js";
import type { VercelApiRequest, VercelApiResponse } from "./notion.js";

export const config = { api: { bodyParser: { sizeLimit: "8kb" } } };

export type ClientErrorSource = "error-boundary" | "window-error" | "unhandled-rejection";

export interface ClientErrorItem {
  id: string;
  source: ClientErrorSource;
  message: string;
  stack?: string;
  route?: string;
  createdAt: string;
  diagnostics?: SafeDiagnostics;
}

const VALID_SOURCES = new Set<ClientErrorSource>([
  "error-boundary",
  "window-error",
  "unhandled-rejection",
]);

const RATE_LIMIT_WINDOW_SECONDS = 60 * 60;
const RATE_LIMIT_MAX_PER_HOUR = 10;

let cachedRedis: Redis | undefined;
function getRedis(): Redis | null {
  const { KV_REST_API_URL, KV_REST_API_TOKEN } = process.env;
  if (!KV_REST_API_URL || !KV_REST_API_TOKEN) return null;
  return cachedRedis ??= new Redis({ url: KV_REST_API_URL, token: KV_REST_API_TOKEN });
}

function scrubSensitive(text: string): string {
  return text
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[redacted-email]")
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [redacted]")
    .replace(/([?&][^=\s]+)=([^&\s]+)/g, "$1=[redacted]");
}

function sanitizeRoute(raw: unknown): string | undefined {
  const clean = sanitizeShortText(raw, 120);
  if (!clean) return undefined;
  const pathOnly = clean.split(/[?#]/)[0].trim().slice(0, 80);
  return pathOnly.startsWith("/") ? pathOnly : undefined;
}

function clientIpRateKey(req: VercelApiRequest): string {
  const fwd = req.headers["x-forwarded-for"];
  const rawIp =
    typeof fwd === "string"
      ? fwd.split(",")[0].trim()
      : Array.isArray(fwd) && fwd[0]
        ? fwd[0].split(",")[0].trim()
        : "unknown";
  const hash = createHash("sha256").update(rawIp).digest("hex").slice(0, 24);
  return `ft_err_rl_v1:ip:${hash}`;
}

function parseStoredError(raw: unknown): ClientErrorItem | null {
  if (!raw) return null;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && typeof parsed.id === "string"
        ? (parsed as ClientErrorItem)
        : null;
    } catch {
      return null;
    }
  }
  if (typeof raw === "object" && typeof (raw as ClientErrorItem).id === "string") {
    return raw as ClientErrorItem;
  }
  return null;
}

export default async function handler(req: VercelApiRequest, res: VercelApiResponse) {
  res.setHeader("Cache-Control", "no-store");

  const fetchSite = req.headers["sec-fetch-site"];
  if (fetchSite && fetchSite !== "same-origin") {
    return res.status(403).json({ error: "Request origin not allowed." });
  }

  const store = getRedis();
  if (!store) {
    return res.status(503).json({ error: "Error telemetry storage is unavailable." });
  }

  // POST: Lightweight, privacy-safe client crash report (strictly rate-limited, zero financial data)
  if (req.method === "POST") {
    if (req.headers["x-finance-telemetry"] !== "1") {
      return res.status(403).json({ error: "Missing telemetry header." });
    }

    const body = req.body ?? {};
    const source = body.source as ClientErrorSource;
    if (!VALID_SOURCES.has(source)) {
      return res.status(400).json({ error: "Invalid error source." });
    }

    const rawMessage = sanitizeShortText(body.message, 300);
    if (!rawMessage) {
      return res.status(400).json({ error: "Error message is required." });
    }
    const message = scrubSensitive(rawMessage);
    const rawStack = sanitizeShortText(body.stack, 1000);
    const stack = rawStack ? scrubSensitive(rawStack) : undefined;
    const route = sanitizeRoute(body.route);
    const diagnostics = sanitizeDiagnostics(body.diagnostics);

    const rlKey = clientIpRateKey(req);
    try {
      const count = await store.incr(rlKey);
      if (count === 1) {
        await store.expire(rlKey, RATE_LIMIT_WINDOW_SECONDS);
      }
      if (count > RATE_LIMIT_MAX_PER_HOUR) {
        return res.status(429).json({ error: "Error report rate limit reached." });
      }
    } catch {
      return res.status(503).json({ error: "Could not verify rate limit." });
    }

    const item: ClientErrorItem = {
      id: `err_${randomUUID().slice(0, 12)}`,
      source,
      message,
      ...(stack ? { stack } : {}),
      ...(route ? { route } : {}),
      createdAt: new Date().toISOString(),
      ...(diagnostics ? { diagnostics } : {}),
    };

    try {
      await store.lpush(CLIENT_ERROR_LIST_KEY, JSON.stringify(item));
      await store.ltrim(CLIENT_ERROR_LIST_KEY, 0, MAX_CLIENT_ERROR_ITEMS - 1);
    } catch {
      return res.status(503).json({ error: "Could not store error report." });
    }

    return res.status(202).json({ ok: true, id: item.id });
  }

  // GET / DELETE: Strictly owner-only crash log viewer
  if (req.method === "GET" || req.method === "DELETE") {
    let profile: Awaited<ReturnType<typeof readFinanceSession>> = null;
    try {
      profile = await readFinanceSession(req);
    } catch {
      return res.status(503).json({ error: "Unable to verify session." });
    }
    if (!profile) {
      return res.status(401).json({ error: "Sign in to access crash logs." });
    }
    if (!isOwnerEmail(profile.email)) {
      return res.status(403).json({ error: "Owner access required." });
    }

    if (req.method === "GET") {
      try {
        const rawList = await store.lrange(CLIENT_ERROR_LIST_KEY, 0, MAX_CLIENT_ERROR_ITEMS - 1);
        const errors = rawList.map(parseStoredError).filter((item): item is ClientErrorItem => item !== null);
        return res.status(200).json({ errors });
      } catch {
        return res.status(503).json({ error: "Could not load crash logs." });
      }
    }

    const body = req.body ?? {};
    if (body.clearAll === true) {
      try {
        await store.del(CLIENT_ERROR_LIST_KEY);
      } catch {
        return res.status(503).json({ error: "Could not clear crash logs." });
      }
      return res.status(200).json({ ok: true, cleared: true });
    }

    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id) {
      return res.status(400).json({ error: "Error report ID is required." });
    }
    try {
      const deleted = await deleteListItemById(store, CLIENT_ERROR_LIST_KEY, id, MAX_CLIENT_ERROR_ITEMS);
      if (!deleted) {
        return res.status(404).json({ error: "Error report not found." });
      }
    } catch {
      return res.status(503).json({ error: "Could not delete error report." });
    }
    return res.status(200).json({ ok: true, id });
  }

  return res.status(405).json({ error: "Method not allowed." });
}
