/* Finance Tracker App-Shell Service Worker
 * Security & financial safety guarantees:
 * - Never intercepts or caches /api/*, cross-origin requests, or non-GET methods.
 * - Never intercepts /?t=... update checks used by useAppUpdate().
 * - Only caches static app shell HTML, manifest, icons, and content-hashed /assets/*.
 */

const SHELL_CACHE = "ft-shell-v1";
const ASSETS_CACHE = "ft-assets-v1";
const MAX_ASSET_ENTRIES = 150;
const NAV_NETWORK_TIMEOUT_MS = 3000;

const PRECACHE_URLS = [
  "/",
  "/manifest.json",
  "/icon-192.png",
  "/icon-512.png",
];

function isBypassedRequest(request, url, origin) {
  if (request.method !== "GET") return true;
  if (url.origin !== origin) return true;
  if (url.pathname.startsWith("/api/")) return true;
  if (url.pathname.startsWith("/shortcuts/")) return true;
  if (url.pathname === "/sw.js") return true;
  // Always let useAppUpdate's /?t=<timestamp> probe hit the live network.
  if (url.pathname === "/" && url.searchParams.has("t")) return true;
  return false;
}

function isHashedAssetPath(pathname) {
  return pathname.startsWith("/assets/");
}

function isStaticShellPath(pathname) {
  return (
    pathname === "/manifest.json" ||
    pathname === "/icon-192.png" ||
    pathname === "/icon-512.png"
  );
}

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  const excess = keys.length - maxEntries;
  await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
}

function fetchWithTimeout(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Network timeout")), timeoutMs);
    fetch(request)
      .then((response) => {
        clearTimeout(timer);
        resolve(response);
      })
      .catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

async function handleNavigation(request, url) {
  const cache = await caches.open(SHELL_CACHE);
  const isForcedUpdateReload = url.searchParams.has("_u");

  try {
    const networkResponse = isForcedUpdateReload
      ? await fetch(request, { cache: "no-store" })
      : await fetchWithTimeout(request, NAV_NETWORK_TIMEOUT_MS);

    if (networkResponse && networkResponse.ok && networkResponse.type === "basic") {
      cache.put("/", networkResponse.clone()).catch(() => {});
    }
    return networkResponse;
  } catch {
    const cachedShell = await cache.match("/");
    if (cachedShell) return cachedShell;
    throw new Error("Offline and no cached app shell available");
  }
}

async function handleHashedAsset(request) {
  const cache = await caches.open(ASSETS_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;

  const networkResponse = await fetch(request);
  if (networkResponse && networkResponse.ok && networkResponse.type === "basic") {
    cache
      .put(request, networkResponse.clone())
      .then(() => trimCache(ASSETS_CACHE, MAX_ASSET_ENTRIES))
      .catch(() => {});
  }
  return networkResponse;
}

async function handleStaticShell(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request);
  const networkPromise = fetch(request)
    .then((response) => {
      if (response && response.ok && response.type === "basic") {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    })
    .catch(() => null);

  if (cached) return cached;
  const fresh = await networkPromise;
  if (fresh) return fresh;
  return fetch(request);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  const activeCaches = new Set([SHELL_CACHE, ASSETS_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith("ft-") && !activeCaches.has(name))
            .map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (isBypassedRequest(request, url, self.location.origin)) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(handleNavigation(request, url));
    return;
  }

  if (isHashedAssetPath(url.pathname)) {
    event.respondWith(handleHashedAsset(request));
    return;
  }

  if (isStaticShellPath(url.pathname)) {
    event.respondWith(handleStaticShell(request));
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification && event.notification.data && event.notification.data.url) ||
    "/#bills";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url && client.url.startsWith(self.location.origin) && "focus" in client) {
            return client.focus().then(() => {
              if ("navigate" in client) {
                return client.navigate(targetUrl).catch(() => undefined);
              }
              return undefined;
            });
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
      .catch(() => undefined)
  );
});
