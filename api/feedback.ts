import { createHash, randomUUID } from "node:crypto";
import { Redis } from "@upstash/redis";
import { readFinanceSession, usesFinanceSession } from "../server/financeSession.js";
import {
  FEEDBACK_LIST_KEY,
  MAX_FEEDBACK_ITEMS,
  deleteListItemById,
  hashFeedbackSub,
  isOwnerEmail,
  sanitizeDiagnostics,
  type SafeDiagnostics,
} from "../server/feedbackStore.js";
import type { VercelApiRequest, VercelApiResponse } from "./notion.js";

export const config = { api: { bodyParser: { sizeLimit: "16kb" } } };

export type FeedbackKind = "suggestion" | "bug" | "question";
export type FeedbackStatus = "new" | "planned" | "done";
export type FeedbackDiagnostics = SafeDiagnostics;

export interface FeedbackItem {
  id: string;
  kind: FeedbackKind;
  area: string;
  title: string;
  details: string;
  status: FeedbackStatus;
  createdAt: string;
  submittedBy?: {
    mode: "signed-in" | "local";
    subHash?: string;
    name?: string;
    email?: string;
  };
  diagnostics?: FeedbackDiagnostics;
}

const RATE_LIMIT_WINDOW_SECONDS = 60 * 60;
const RATE_LIMIT_MAX_PER_HOUR = 5;

const VALID_KINDS = new Set<FeedbackKind>(["suggestion", "bug", "question"]);
const VALID_STATUSES = new Set<FeedbackStatus>(["new", "planned", "done"]);
const VALID_AREAS = new Set([
  "Dashboard",
  "Wallets",
  "Bills & Income",
  "Expenses",
  "Budget & Goals",
  "Sync / Sign-In",
  "Other",
]);

let cachedRedis: Redis | undefined;
function getRedis(): Redis | null {
  const { KV_REST_API_URL, KV_REST_API_TOKEN } = process.env;
  if (!KV_REST_API_URL || !KV_REST_API_TOKEN) return null;
  return cachedRedis ??= new Redis({ url: KV_REST_API_URL, token: KV_REST_API_TOKEN });
}

function toPublicFeedbackItem(item: FeedbackItem): FeedbackItem {
  if (!item.submittedBy?.subHash) return item;
  const { subHash: _subHash, ...publicSubmitter } = item.submittedBy;
  return { ...item, submittedBy: publicSubmitter };
}

function parseStoredItem(raw: unknown): FeedbackItem | null {
  if (!raw) return null;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && typeof parsed.id === "string"
        ? (parsed as FeedbackItem)
        : null;
    } catch {
      return null;
    }
  }
  if (typeof raw === "object" && typeof (raw as FeedbackItem).id === "string") {
    return raw as FeedbackItem;
  }
  return null;
}

function clientRateKey(req: VercelApiRequest, sub?: string): string {
  if (sub) return `ft_feedback_rl_v1:sub:${sub}`;
  const fwd = req.headers["x-forwarded-for"];
  const rawIp =
    typeof fwd === "string"
      ? fwd.split(",")[0].trim()
      : Array.isArray(fwd) && fwd[0]
        ? fwd[0].split(",")[0].trim()
        : "unknown";
  const hash = createHash("sha256").update(rawIp).digest("hex").slice(0, 24);
  return `ft_feedback_rl_v1:ip:${hash}`;
}

async function notifyWebhook(item: FeedbackItem): Promise<void> {
  const url = process.env.FEEDBACK_WEBHOOK_URL?.trim();
  if (!url || !url.startsWith("https://")) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const label = item.kind === "bug" ? "Bug Report" : item.kind === "suggestion" ? "Feature Suggestion" : "Feedback";
    const text = `[Finance Tracker · ${label}] (${item.area}) ${item.title}\n${item.details.slice(0, 400)}`;
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: text, text }),
      signal: controller.signal,
    });
  } catch {
    // Non-blocking optional notification
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req: VercelApiRequest, res: VercelApiResponse) {
  res.setHeader("Cache-Control", "no-store");

  const fetchSite = req.headers["sec-fetch-site"];
  if (fetchSite && fetchSite !== "same-origin") {
    return res.status(403).json({ error: "Request origin not allowed." });
  }

  const store = getRedis();
  if (!store) {
    return res.status(503).json({ error: "Feedback storage is temporarily unavailable." });
  }

  // POST: Any signed-in or local-mode user can submit feedback (rate-limited)
  if (req.method === "POST") {
    if (req.headers["x-finance-feedback"] !== "1") {
      return res.status(403).json({ error: "Missing feedback request header." });
    }

    const body = req.body ?? {};
    const kind = body.kind as FeedbackKind;
    if (!VALID_KINDS.has(kind)) {
      return res.status(400).json({ error: "Choose whether this is a suggestion, bug report, or question." });
    }

    const area = typeof body.area === "string" && VALID_AREAS.has(body.area) ? body.area : "Other";
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const details = typeof body.details === "string" ? body.details.trim() : "";

    if (title.length < 3 || title.length > 120) {
      return res.status(400).json({ error: "Enter a short summary between 3 and 120 characters." });
    }
    if (details.length < 5 || details.length > 1500) {
      return res.status(400).json({ error: "Enter details between 5 and 1,500 characters." });
    }

    let profile: Awaited<ReturnType<typeof readFinanceSession>> = null;
    if (usesFinanceSession(req)) {
      try {
        profile = await readFinanceSession(req);
      } catch {
        profile = null;
      }
    }

    const rlKey = clientRateKey(req, profile?.sub);
    try {
      const count = await store.incr(rlKey);
      if (count === 1) {
        await store.expire(rlKey, RATE_LIMIT_WINDOW_SECONDS);
      }
      if (count > RATE_LIMIT_MAX_PER_HOUR) {
        return res.status(429).json({
          error: "Too many submissions in the last hour. Please try again later.",
        });
      }
    } catch {
      return res.status(503).json({ error: "Could not verify rate limit. Please try again." });
    }

    const item: FeedbackItem = {
      id: `fb_${randomUUID().slice(0, 12)}`,
      kind,
      area,
      title,
      details,
      status: "new",
      createdAt: new Date().toISOString(),
      submittedBy: profile
        ? {
            mode: "signed-in",
            subHash: hashFeedbackSub(profile.sub),
            ...(profile.name ? { name: profile.name.slice(0, 80) } : {}),
            ...(profile.email ? { email: profile.email.slice(0, 120) } : {}),
          }
        : { mode: "local" },
      ...(sanitizeDiagnostics(body.diagnostics)
        ? { diagnostics: sanitizeDiagnostics(body.diagnostics) }
        : {}),
    };

    try {
      await store.lpush(FEEDBACK_LIST_KEY, JSON.stringify(item));
      await store.ltrim(FEEDBACK_LIST_KEY, 0, MAX_FEEDBACK_ITEMS - 1);
    } catch {
      return res.status(503).json({ error: "Could not save feedback right now. Please try again." });
    }

    await notifyWebhook(item);
    return res.status(201).json({ ok: true, id: item.id });
  }

  // GET / PATCH / DELETE: Strictly owner-only inbox management
  if (req.method === "GET" || req.method === "PATCH" || req.method === "DELETE") {
    let profile: Awaited<ReturnType<typeof readFinanceSession>> = null;
    try {
      profile = await readFinanceSession(req);
    } catch {
      return res.status(503).json({ error: "Unable to verify session." });
    }
    if (!profile) {
      return res.status(401).json({ error: "Sign in to access the feedback inbox." });
    }
    if (!isOwnerEmail(profile.email)) {
      return res.status(403).json({ error: "Owner access required." });
    }

    if (req.method === "DELETE") {
      const body = req.body ?? {};
      const id = typeof body.id === "string" ? body.id.trim() : "";
      if (!id) {
        return res.status(400).json({ error: "Feedback item ID is required." });
      }
      try {
        const deleted = await deleteListItemById(store, FEEDBACK_LIST_KEY, id, MAX_FEEDBACK_ITEMS);
        if (!deleted) {
          return res.status(404).json({ error: "Feedback item not found." });
        }
      } catch {
        return res.status(503).json({ error: "Could not delete feedback item." });
      }
      return res.status(200).json({ ok: true, id });
    }

    let rawList: unknown[] = [];
    try {
      rawList = await store.lrange(FEEDBACK_LIST_KEY, 0, MAX_FEEDBACK_ITEMS - 1);
    } catch {
      return res.status(503).json({ error: "Could not load feedback inbox." });
    }
    const items = rawList.map(parseStoredItem).filter((item): item is FeedbackItem => item !== null);

    if (req.method === "GET") {
      return res.status(200).json({ items: items.map(toPublicFeedbackItem) });
    }

    const body = req.body ?? {};
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id) {
      return res.status(400).json({ error: "Feedback item ID is required." });
    }

    const index = items.findIndex(item => item.id === id);
    if (index === -1) {
      return res.status(404).json({ error: "Feedback item not found." });
    }

    const nextStatus = body.status as FeedbackStatus;
    if (!VALID_STATUSES.has(nextStatus)) {
      return res.status(400).json({ error: "Invalid feedback status." });
    }
    const updated: FeedbackItem = { ...items[index], status: nextStatus };
    try {
      await store.lset(FEEDBACK_LIST_KEY, index, JSON.stringify(updated));
    } catch {
      return res.status(503).json({ error: "Could not update feedback status." });
    }
    return res.status(200).json({ ok: true, item: toPublicFeedbackItem(updated) });
  }

  return res.status(405).json({ error: "Method not allowed." });
}
