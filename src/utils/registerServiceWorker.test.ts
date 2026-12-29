import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  registerServiceWorker,
  shouldRegisterServiceWorker,
} from "./registerServiceWorker";

describe("shouldRegisterServiceWorker & registerServiceWorker", () => {
  it("registers only in production on HTTPS or localhost when supported", () => {
    expect(
      shouldRegisterServiceWorker({
        isProd: false,
        protocol: "https:",
        hostname: "example.com",
        hasServiceWorker: true,
      })
    ).toBe(false);

    expect(
      shouldRegisterServiceWorker({
        isProd: true,
        protocol: "https:",
        hostname: "example.com",
        hasServiceWorker: false,
      })
    ).toBe(false);

    expect(
      shouldRegisterServiceWorker({
        isProd: true,
        protocol: "http:",
        hostname: "example.com",
        hasServiceWorker: true,
      })
    ).toBe(false);

    expect(
      shouldRegisterServiceWorker({
        isProd: true,
        protocol: "https:",
        hostname: "finance.example.com",
        hasServiceWorker: true,
      })
    ).toBe(true);

    expect(
      shouldRegisterServiceWorker({
        isProd: true,
        protocol: "http:",
        hostname: "127.0.0.1",
        hasServiceWorker: true,
      })
    ).toBe(true);
  });

  it("registers /sw.js cleanly in production and ignores registration errors", () => {
    const register = vi.fn().mockRejectedValue(new Error("blocked"));
    const originalSw = navigator.serviceWorker;
    Object.defineProperty(navigator, "serviceWorker", {
      value: { register },
      configurable: true,
    });

    try {
      registerServiceWorker(true);
      expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/" });
    } finally {
      Object.defineProperty(navigator, "serviceWorker", {
        value: originalSw,
        configurable: true,
      });
    }
  });
});

describe("public/sw.js caching and bypass rules", () => {
  const createSwHarness = () => {
    const swSource = readFileSync(resolve(process.cwd(), "public/sw.js"), "utf8");
    const listeners = new Map<string, (event: any) => void>();
    const cacheMap = new Map<string, Map<string, any>>();

    const makeCache = (name: string) => {
      if (!cacheMap.has(name)) cacheMap.set(name, new Map());
      const store = cacheMap.get(name)!;
      const keyOf = (req: any) => (typeof req === "string" ? req : req.url);
      return {
        addAll: vi.fn(async (urls: string[]) => {
          for (const u of urls) store.set(u, { body: `precached:${u}`, ok: true, type: "basic", clone() { return { ...this }; } });
        }),
        match: vi.fn(async (req: any) => store.get(keyOf(req)) ?? undefined),
        put: vi.fn(async (req: any, res: any) => {
          store.set(keyOf(req), res);
        }),
        keys: vi.fn(async () => Array.from(store.keys()).map((url) => ({ url }))),
        delete: vi.fn(async (req: any) => store.delete(keyOf(req))),
      };
    };

    const cachesMock = {
      open: vi.fn(async (name: string) => makeCache(name)),
      keys: vi.fn(async () => Array.from(cacheMap.keys())),
      delete: vi.fn(async (name: string) => cacheMap.delete(name)),
    };

    const fetchMock = vi.fn();
    const selfMock = {
      location: { origin: "https://app.example.com" },
      addEventListener: (type: string, handler: (event: any) => void) => {
        listeners.set(type, handler);
      },
      skipWaiting: vi.fn().mockResolvedValue(undefined),
      clients: { claim: vi.fn().mockResolvedValue(undefined) },
    };

    const runner = new Function("self", "caches", "fetch", swSource);
    runner(selfMock, cachesMock, fetchMock);

    return { listeners, cacheMap, cachesMock, fetchMock, selfMock };
  };

  it("never intercepts /api/*, POST, cross-origin, /sw.js, /shortcuts/*, or /?t= update probes", () => {
    const { listeners } = createSwHarness();
    const onFetch = listeners.get("fetch")!;

    const bypassed = [
      { method: "GET", url: "https://app.example.com/api/sync", mode: "cors" },
      { method: "POST", url: "https://app.example.com/api/sync", mode: "cors" },
      { method: "GET", url: "https://app.example.com/?t=1700000000000", mode: "cors" },
      { method: "GET", url: "https://app.example.com/sw.js", mode: "same-origin" },
      { method: "GET", url: "https://app.example.com/shortcuts/quick-expense.shortcut", mode: "navigate" },
      { method: "GET", url: "https://accounts.google.com/gsi/client", mode: "no-cors" },
    ];

    for (const request of bypassed) {
      const respondWith = vi.fn();
      onFetch({ request, respondWith });
      expect(respondWith).not.toHaveBeenCalled();
    }
  });

  it("serves hashed /assets/* cache-first after initial network load", async () => {
    const { listeners, fetchMock } = createSwHarness();
    const onFetch = listeners.get("fetch")!;
    const assetRes = {
      ok: true,
      type: "basic",
      body: "js-bundle",
      clone() {
        return { ...this };
      },
    };
    fetchMock.mockResolvedValueOnce(assetRes);

    const req = { method: "GET", url: "https://app.example.com/assets/index-abc123.js", mode: "cors" };
    let firstPromise!: Promise<any>;
    onFetch({ request: req, respondWith: (p: Promise<any>) => { firstPromise = p; } });
    expect((await firstPromise).body).toBe("js-bundle");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    let secondPromise!: Promise<any>;
    onFetch({ request: req, respondWith: (p: Promise<any>) => { secondPromise = p; } });
    expect((await secondPromise).body).toBe("js-bundle");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("falls back to cached app shell when offline and forces no-store on ?_u= update reloads", async () => {
    const { listeners, fetchMock } = createSwHarness();
    const onInstall = listeners.get("install")!;
    const onFetch = listeners.get("fetch")!;

    let installWait!: Promise<any>;
    onInstall({ waitUntil: (p: Promise<any>) => { installWait = p; } });
    await installWait;

    // Offline navigation falls back to precached "/"
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    let offlinePromise!: Promise<any>;
    onFetch({
      request: { method: "GET", url: "https://app.example.com/", mode: "navigate" },
      respondWith: (p: Promise<any>) => { offlinePromise = p; },
    });
    expect((await offlinePromise).body).toBe("precached:/");

    // Forced ?_u= update reload bypasses browser cache with no-store
    const freshHtml = {
      ok: true,
      type: "basic",
      body: "fresh-index",
      clone() {
        return { ...this };
      },
    };
    fetchMock.mockResolvedValueOnce(freshHtml);
    let updatePromise!: Promise<any>;
    onFetch({
      request: { method: "GET", url: "https://app.example.com/?_u=999", mode: "navigate" },
      respondWith: (p: Promise<any>) => { updatePromise = p; },
    });
    expect((await updatePromise).body).toBe("fresh-index");
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: "https://app.example.com/?_u=999" }),
      { cache: "no-store" }
    );
  });

  it("cleans up obsolete ft-* caches on activate without deleting unrelated caches", async () => {
    const { listeners, cacheMap, cachesMock } = createSwHarness();
    cacheMap.set("ft-shell-v0", new Map());
    cacheMap.set("ft-shell-v1", new Map());
    cacheMap.set("other-app-cache", new Map());

    const onActivate = listeners.get("activate")!;
    let activateWait!: Promise<any>;
    onActivate({ waitUntil: (p: Promise<any>) => { activateWait = p; } });
    await activateWait;

    expect(cachesMock.delete).toHaveBeenCalledWith("ft-shell-v0");
    expect(cacheMap.has("ft-shell-v1")).toBe(true);
    expect(cacheMap.has("other-app-cache")).toBe(true);
  });

  it("focuses an existing app window on notificationclick", async () => {
    const { listeners, selfMock } = createSwHarness();
    const focus = vi.fn().mockResolvedValue(undefined);
    const navigate = vi.fn().mockResolvedValue(undefined);
    (selfMock.clients as any).matchAll = vi.fn().mockResolvedValue([
      { url: "https://app.example.com/", focus, navigate },
    ]);
    const close = vi.fn();

    const onClick = listeners.get("notificationclick")!;
    let waitPromise!: Promise<any>;
    onClick({
      notification: { close, data: { url: "/#bills" } },
      waitUntil: (p: Promise<any>) => { waitPromise = p; },
    });
    await waitPromise;

    expect(close).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith("/#bills");
  });
});
