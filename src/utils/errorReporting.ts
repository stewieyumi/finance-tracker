export type ClientErrorSource = "error-boundary" | "window-error" | "unhandled-rejection";

const MAX_REPORTS_PER_SESSION = 5;
const IGNORED_PATTERNS = [
  /ResizeObserver loop/i,
  /^Script error\.?$/i,
  /Non-Error promise rejection captured/i,
  /Load failed/i,
  /Failed to fetch/i,
  /NetworkError when attempting to fetch/i,
];

let reportsSentThisSession = 0;
const seenSignatures = new Set<string>();
let globalListenersInstalled = false;

function extractMessage(error: unknown): string {
  if (error instanceof Error) {
    return `${error.name ? `${error.name}: ` : ""}${error.message || "Unknown error"}`.slice(0, 300);
  }
  if (typeof error === "string") {
    return error.slice(0, 300);
  }
  if (error && typeof error === "object" && "message" in error && typeof (error as { message?: unknown }).message === "string") {
    return String((error as { message: string }).message).slice(0, 300);
  }
  return "Unknown client error";
}

function extractStack(error: unknown, componentStack?: string): string | undefined {
  const parts: string[] = [];
  if (error instanceof Error && typeof error.stack === "string" && error.stack.trim()) {
    parts.push(error.stack.trim().split("\n").slice(0, 8).join("\n"));
  }
  if (componentStack && componentStack.trim()) {
    parts.push(componentStack.trim().split("\n").slice(0, 6).join("\n"));
  }
  const combined = parts.join("\n---\n").trim();
  return combined ? combined.slice(0, 1000) : undefined;
}

function shouldIgnore(message: string): boolean {
  if (!message.trim()) return true;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  return IGNORED_PATTERNS.some(pattern => pattern.test(message));
}

function collectSafeDiagnostics() {
  if (typeof window === "undefined") return undefined;
  const theme = document.documentElement.classList.contains("dark") ? "dark" : "light";
  const isPwa =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;
  return {
    theme,
    displayMode: isPwa ? ("pwa" as const) : ("browser" as const),
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    platform: typeof navigator !== "undefined" ? navigator.platform?.slice(0, 48) : undefined,
  };
}

export function reportClientError(params: {
  source: ClientErrorSource;
  error: unknown;
  componentStack?: string;
}): void {
  if (typeof window === "undefined" || typeof fetch !== "function") return;
  if (import.meta.env.MODE === "test") return;
  if (reportsSentThisSession >= MAX_REPORTS_PER_SESSION) return;

  const message = extractMessage(params.error);
  if (shouldIgnore(message)) return;

  const signature = `${params.source}:${message}`;
  if (seenSignatures.has(signature)) return;
  seenSignatures.add(signature);
  reportsSentThisSession += 1;

  const payload = {
    source: params.source,
    message,
    stack: extractStack(params.error, params.componentStack),
    route: window.location?.pathname || "/",
    diagnostics: collectSafeDiagnostics(),
  };

  try {
    void fetch("/api/client-error", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Finance-Telemetry": "1",
      },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {
      // Never throw or surface network errors from telemetry.
    });
  } catch {
    // Ignore synchronous fetch restrictions in sandboxed contexts.
  }
}

export function installGlobalErrorReporting(): void {
  if (globalListenersInstalled || typeof window === "undefined") return;
  globalListenersInstalled = true;

  window.addEventListener("error", event => {
    reportClientError({
      source: "window-error",
      error: event.error ?? event.message,
    });
  });

  window.addEventListener("unhandledrejection", event => {
    reportClientError({
      source: "unhandled-rejection",
      error: event.reason,
    });
  });
}

export function __resetErrorReportingForTests(): void {
  reportsSentThisSession = 0;
  seenSignatures.clear();
  globalListenersInstalled = false;
}
