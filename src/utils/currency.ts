export interface CurrencyConfig {
  code: string;
  symbol: string;
  locale: string;
  label: string;
}

export const SUPPORTED_CURRENCIES: readonly CurrencyConfig[] = [
  { code: "PHP", symbol: "₱", locale: "en-PH", label: "PHP (₱) — Philippine Peso" },
  { code: "USD", symbol: "$", locale: "en-US", label: "USD ($) — US Dollar" },
  { code: "EUR", symbol: "€", locale: "en-IE", label: "EUR (€) — Euro" },
  { code: "GBP", symbol: "£", locale: "en-GB", label: "GBP (£) — British Pound" },
  { code: "JPY", symbol: "¥", locale: "ja-JP", label: "JPY (¥) — Japanese Yen" },
  { code: "SGD", symbol: "S$", locale: "en-SG", label: "SGD (S$) — Singapore Dollar" },
  { code: "AUD", symbol: "A$", locale: "en-AU", label: "AUD (A$) — Australian Dollar" },
  { code: "CAD", symbol: "C$", locale: "en-CA", label: "CAD (C$) — Canadian Dollar" },
  { code: "KRW", symbol: "₩", locale: "ko-KR", label: "KRW (₩) — South Korean Won" },
  { code: "INR", symbol: "₹", locale: "en-IN", label: "INR (₹) — Indian Rupee" },
];

export const DEFAULT_CURRENCY_CODE = "PHP";

const DEFAULT_CURRENCY: CurrencyConfig = SUPPORTED_CURRENCIES[0];

let activeCurrency: CurrencyConfig = DEFAULT_CURRENCY;

export function isSupportedCurrencyCode(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const upper = value.trim().toUpperCase();
  return SUPPORTED_CURRENCIES.some(c => c.code === upper);
}

export function resolveCurrencyConfig(code?: string, locale?: string): CurrencyConfig {
  const upper = typeof code === "string" ? code.trim().toUpperCase() : "";
  const matched = SUPPORTED_CURRENCIES.find(c => c.code === upper) ?? DEFAULT_CURRENCY;
  const trimmedLocale = typeof locale === "string" ? locale.trim() : "";
  return trimmedLocale ? { ...matched, locale: trimmedLocale } : matched;
}

export function setActiveCurrency(code?: string, locale?: string): CurrencyConfig {
  activeCurrency = resolveCurrencyConfig(code, locale);
  return activeCurrency;
}

export function getActiveCurrency(): CurrencyConfig {
  return activeCurrency;
}

export function getCurrencySymbol(code?: string): string {
  if (code) return resolveCurrencyConfig(code).symbol;
  return activeCurrency.symbol;
}

export const formatMoney = (
  amount: number,
  options?: {
    showSign?: boolean;
    decimals?: number;
    currency?: string;
    locale?: string;
  }
): string => {
  const decimals = options?.decimals ?? 2;
  const showSign = options?.showSign ?? false;
  const config =
    options?.currency || options?.locale
      ? resolveCurrencyConfig(options.currency ?? activeCurrency.code, options.locale)
      : activeCurrency;

  const sign = amount < 0 ? "-" : showSign && amount > 0 ? "+" : "";
  const absoluteAmount = Math.abs(amount);

  return `${sign}${config.symbol}${absoluteAmount.toLocaleString(config.locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
};

/**
 * Formats an amount using the user's active currency & locale (defaults to PHP / ₱).
 * Kept as `formatPHP` for seamless compatibility across existing callers.
 */
export const formatPHP = (
  amount: number,
  options?: {
    showSign?: boolean;
    decimals?: number;
  }
): string => formatMoney(amount, options);

/**
 * Formats an amount using the active currency symbol and locale without forcing trailing decimals.
 */
export const formatCompactMoney = (
  amount: number,
  options?: {
    showSign?: boolean;
    currency?: string;
    locale?: string;
  }
): string => {
  const showSign = options?.showSign ?? false;
  const config =
    options?.currency || options?.locale
      ? resolveCurrencyConfig(options.currency ?? activeCurrency.code, options.locale)
      : activeCurrency;
  const sign = amount < 0 ? "-" : showSign && amount > 0 ? "+" : "";
  return `${sign}${config.symbol}${Math.abs(amount).toLocaleString(config.locale)}`;
};

export const roundMoney = (val: number): number => {
  return Math.round((Number(val) || 0) * 100) / 100;
};
