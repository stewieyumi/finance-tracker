export interface ServiceWorkerEnv {
  isProd: boolean;
  protocol?: string;
  hostname?: string;
  hasServiceWorker: boolean;
}

export function shouldRegisterServiceWorker(env: ServiceWorkerEnv): boolean {
  if (!env.isProd || !env.hasServiceWorker) return false;
  if (env.protocol === "https:") return true;
  if (env.hostname === "localhost" || env.hostname === "127.0.0.1") return true;
  return false;
}

/**
 * Registers the static app-shell service worker after initial load in production.
 * Never throws or triggers unexpected reloads while a user is editing data.
 */
export function registerServiceWorker(
  isProd = Boolean(import.meta.env?.PROD)
): void {
  if (typeof window === "undefined" || typeof navigator === "undefined") return;

  const canRegister = shouldRegisterServiceWorker({
    isProd,
    protocol: window.location?.protocol,
    hostname: window.location?.hostname,
    hasServiceWorker: "serviceWorker" in navigator,
  });

  if (!canRegister) return;

  const register = () => {
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .catch(() => {
        // Ignore SW registration failures (e.g. strict private browsing or blocked storage)
      });
  };

  if (document.readyState === "complete") {
    register();
  } else {
    window.addEventListener("load", register, { once: true });
  }
}
