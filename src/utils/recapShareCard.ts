import type { MonthlyRecap } from "./monthlyRecap";
import { formatMoney } from "./currency";

export type StoryCardThemeId = "midnight" | "sunset" | "emerald";

export interface StoryCardOptions {
  theme: StoryCardThemeId;
  hideAmounts: boolean;
  appUrl?: string;
}

export interface StoryThemePalette {
  id: StoryCardThemeId;
  label: string;
  swatch: string;
  bgTop: string;
  bgMid: string;
  bgBottom: string;
  orb1: string;
  orb2: string;
  orb3: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  titleGradStart: string;
  titleGradEnd: string;
  barStart: string;
  barEnd: string;
}

export const STORY_THEMES: readonly StoryThemePalette[] = [
  {
    id: "midnight",
    label: "Midnight",
    swatch: "from-indigo-500 via-violet-500 to-amber-400",
    bgTop: "#060814",
    bgMid: "#11102d",
    bgBottom: "#170e26",
    orb1: "rgba(99, 102, 241, 0.42)",
    orb2: "rgba(245, 158, 11, 0.28)",
    orb3: "rgba(168, 85, 247, 0.30)",
    accent: "#fbbf24",
    accentSoft: "rgba(251, 191, 36, 0.16)",
    accentText: "#fde68a",
    titleGradStart: "#ffffff",
    titleGradEnd: "#fde68a",
    barStart: "#818cf8",
    barEnd: "#f59e0b",
  },
  {
    id: "sunset",
    label: "Sunset",
    swatch: "from-rose-500 via-pink-500 to-amber-400",
    bgTop: "#130712",
    bgMid: "#290d22",
    bgBottom: "#1c0b16",
    orb1: "rgba(244, 63, 94, 0.40)",
    orb2: "rgba(251, 146, 60, 0.32)",
    orb3: "rgba(217, 70, 239, 0.25)",
    accent: "#fb7185",
    accentSoft: "rgba(251, 113, 133, 0.18)",
    accentText: "#fecdd3",
    titleGradStart: "#ffffff",
    titleGradEnd: "#fda4af",
    barStart: "#fb7185",
    barEnd: "#fbbf24",
  },
  {
    id: "emerald",
    label: "Emerald",
    swatch: "from-emerald-400 via-teal-400 to-cyan-400",
    bgTop: "#031210",
    bgMid: "#072622",
    bgBottom: "#061923",
    orb1: "rgba(16, 185, 129, 0.38)",
    orb2: "rgba(6, 182, 212, 0.30)",
    orb3: "rgba(52, 211, 153, 0.24)",
    accent: "#34d399",
    accentSoft: "rgba(52, 211, 153, 0.16)",
    accentText: "#a7f3d0",
    titleGradStart: "#ffffff",
    titleGradEnd: "#6ee7b7",
    barStart: "#34d399",
    barEnd: "#22d3ee",
  },
];

export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;

const SANS_FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif';
const MONO_FONT = '"SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

export function resolveAppShareUrl(overrideUrl?: string): { url: string; displayHost: string } {
  if (overrideUrl && overrideUrl.trim()) {
    const clean = overrideUrl.trim().replace(/\/+$/, "");
    const displayHost = clean.replace(/^https?:\/\//i, "");
    return { url: clean, displayHost };
  }
  if (typeof window !== "undefined" && window.location?.origin && /^https?:\/\//i.test(window.location.origin)) {
    const url = window.location.origin.replace(/\/+$/, "");
    const displayHost = (window.location.host || url.replace(/^https?:\/\//i, "")).replace(/\/+$/, "");
    return { url, displayHost };
  }
  return { url: "https://finance-tracker.app", displayHost: "finance-tracker.app" };
}

export function buildRecapShareFilename(recap: MonthlyRecap): string {
  const slug = recap.month.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const suffix = recap.scope === "year" ? (recap.isYearToDate ? "recap-so-far" : "wrapped") : "recap";
  return `finance-tracker-${slug}-${suffix}.png`;
}

export function buildRecapShareCopy(recap: MonthlyRecap, appUrl?: string): { title: string; text: string; url: string } {
  const { url } = resolveAppShareUrl(appUrl);
  const label =
    recap.scope === "year"
      ? recap.isYearToDate
        ? `${recap.month} Recap (So Far)`
        : `${recap.month} Wrapped`
      : `${recap.month} Recap`;
  const title = `My ${label} · Finance Tracker`;
  const highlights: string[] = [];
  if (recap.savingsRate !== null && recap.savingsRate > 0) {
    highlights.push(`${recap.savingsRate}% saved`);
  }
  if (recap.topCategory) {
    highlights.push(`Top: ${recap.topCategory.name}`);
  }
  if (recap.billsSettled > 0) {
    highlights.push(`${recap.billsSettled} ${recap.billsSettled === 1 ? "bill" : "bills"} paid`);
  }
  const detail = highlights.length > 0 ? ` (${highlights.join(" · ")})` : "";
  const text = `My ${label}${detail} — tracked with Finance Tracker ${url}`;
  return { title, text, url };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillGlassCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r = 36
) {
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.stroke();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

function drawOrb(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string
) {
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  grad.addColorStop(0, color);
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
}

export function renderRecapStoryToCanvas(
  canvas: HTMLCanvasElement,
  recap: MonthlyRecap,
  options: StoryCardOptions
): void {
  canvas.width = STORY_WIDTH;
  canvas.height = STORY_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const palette = STORY_THEMES.find(t => t.id === options.theme) ?? STORY_THEMES[0];
  const { displayHost } = resolveAppShareUrl(options.appUrl);
  const padX = 76;
  const cardW = STORY_WIDTH - padX * 2;
  const isYear = recap.scope === "year";
  const isYtd = Boolean(isYear && recap.isYearToDate);

  // 1. Deep multi-stop background + soft aurora orbs
  const bg = ctx.createLinearGradient(0, 0, STORY_WIDTH, STORY_HEIGHT);
  bg.addColorStop(0, palette.bgTop);
  bg.addColorStop(0.52, palette.bgMid);
  bg.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

  drawOrb(ctx, 180, 320, 560, palette.orb1);
  drawOrb(ctx, 940, 680, 520, palette.orb2);
  drawOrb(ctx, 320, 1480, 580, palette.orb3);

  // Subtle ambient dot grid for editorial texture
  ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
  for (let gx = 48; gx < STORY_WIDTH; gx += 48) {
    for (let gy = 48; gy < STORY_HEIGHT; gy += 48) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 2. Top Safe-Zone Badge (below IG profile chrome)
  let cursorY = 148;
  const badgeText = isYear
    ? isYtd
      ? "✦  FINANCE TRACKER  ·  YEAR SO FAR"
      : "✦  FINANCE TRACKER  ·  YEAR WRAPPED"
    : "✦  FINANCE TRACKER  ·  MONTHLY RECAP";
  ctx.font = `700 24px ${SANS_FONT}`;
  const badgeW = Math.min(cardW, ctx.measureText(badgeText).width + 64);
  const badgeX = (STORY_WIDTH - badgeW) / 2;
  drawRoundedRect(ctx, badgeX, cursorY, badgeW, 56, 28);
  ctx.fillStyle = palette.accentSoft;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
  ctx.stroke();
  ctx.fillStyle = palette.accentText;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(badgeText, STORY_WIDTH / 2, cursorY + 29);

  // 3. Giant Display Title
  cursorY += 108;
  const titleGrad = ctx.createLinearGradient(0, cursorY, 0, cursorY + 150);
  titleGrad.addColorStop(0, palette.titleGradStart);
  titleGrad.addColorStop(1, palette.titleGradEnd);
  ctx.fillStyle = titleGrad;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  if (isYear) {
    ctx.font = `900 156px ${SANS_FONT}`;
    ctx.fillText(recap.month, STORY_WIDTH / 2, cursorY);
    cursorY += 168;
    ctx.font = `600 34px ${SANS_FONT}`;
    ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
    ctx.fillText(isYtd ? "My money story so far" : "My money story, wrapped", STORY_WIDTH / 2, cursorY);
    cursorY += 68;
  } else {
    const parts = recap.month.split(" ");
    const monthName = parts[0] ?? recap.month;
    const yearPart = parts[1] ?? "";
    ctx.font = `900 116px ${SANS_FONT}`;
    ctx.fillText(fitText(ctx, monthName, cardW), STORY_WIDTH / 2, cursorY);
    cursorY += 126;
    ctx.font = `700 38px ${SANS_FONT}`;
    ctx.fillStyle = palette.accentText;
    ctx.fillText(`${yearPart} Recap`.trim(), STORY_WIDTH / 2, cursorY);
    cursorY += 72;
  }

  // 4. Hero Snapshot Card (Privacy-aware!)
  const heroH = options.hideAmounts ? 250 : 284;
  fillGlassCard(ctx, padX, cursorY, cardW, heroH, 40);

  if (options.hideAmounts) {
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const headline =
      recap.savingsRate !== null
        ? recap.savingsRate >= 0
          ? `${recap.savingsRate}% SAVED`
          : `${Math.abs(recap.savingsRate)}% OVER`
        : recap.spendingDeltaPercent !== null
          ? `${recap.spendingDeltaPercent > 0 ? "+" : ""}${recap.spendingDeltaPercent}% VS ${recap.priorMonth.split(" ")[0].toUpperCase()}`
          : `${recap.expenseCount} LOGGED`;

    ctx.font = `700 24px ${SANS_FONT}`;
    ctx.fillStyle = "rgba(255, 255, 255, 0.62)";
    ctx.fillText(
      recap.savingsRate !== null ? "SAVINGS RATE" : "ACTIVITY SNAPSHOT",
      STORY_WIDTH / 2,
      cursorY + 38
    );

    ctx.font = `900 84px ${SANS_FONT}`;
    ctx.fillStyle = palette.titleGradEnd;
    ctx.fillText(fitText(ctx, headline, cardW - 80), STORY_WIDTH / 2, cursorY + 78);

    const pills = [
      `${recap.expenseCount} ${recap.expenseCount === 1 ? "expense" : "expenses"}`,
      `${recap.billsSettled} ${recap.billsSettled === 1 ? "bill" : "bills"} paid`,
      ...(recap.gigsCompleted > 0
        ? [`${recap.gigsCompleted} ${recap.gigsCompleted === 1 ? "gig" : "gigs"} done`]
        : []),
    ].join("   ·   ");
    ctx.font = `600 26px ${SANS_FONT}`;
    ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
    ctx.fillText(fitText(ctx, pills, cardW - 80), STORY_WIDTH / 2, cursorY + 190);
  } else {
    const colW = cardW / 3;
    const cols = [
      { label: "INCOME", value: formatMoney(recap.incomeReceived, { decimals: 0 }), color: "#6ee7b7" },
      { label: "SPENT", value: formatMoney(recap.totalSpent, { decimals: 0 }), color: "#ffffff" },
      {
        label: "NET",
        value: `${recap.netFlow >= 0 ? "+" : "−"}${formatMoney(Math.abs(recap.netFlow), { decimals: 0 })}`,
        color: recap.netFlow >= 0 ? "#6ee7b7" : "#fda4af",
      },
    ];
    cols.forEach((col, i) => {
      const cx = padX + colW * i + colW / 2;
      if (i > 0) {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(padX + colW * i, cursorY + 46);
        ctx.lineTo(padX + colW * i, cursorY + 178);
        ctx.stroke();
      }
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.font = `700 22px ${SANS_FONT}`;
      ctx.fillStyle = "rgba(255, 255, 255, 0.62)";
      ctx.fillText(col.label, cx, cursorY + 52);

      ctx.font = `800 42px ${MONO_FONT}`;
      ctx.fillStyle = col.color;
      ctx.fillText(fitText(ctx, col.value, colW - 32), cx, cursorY + 96);
    });

    const subText = [
      recap.savingsRate !== null
        ? recap.savingsRate >= 0
          ? `${recap.savingsRate}% saved`
          : `${Math.abs(recap.savingsRate)}% over`
        : null,
      `${formatMoney(recap.dailyAverageSpent, { decimals: 0 })}/day avg`,
      `${recap.billsSettled} ${recap.billsSettled === 1 ? "bill" : "bills"} paid`,
    ]
      .filter(Boolean)
      .join("   ·   ");
    ctx.textAlign = "center";
    ctx.font = `600 25px ${SANS_FONT}`;
    ctx.fillStyle = palette.accentText;
    ctx.fillText(fitText(ctx, subText, cardW - 80), STORY_WIDTH / 2, cursorY + 212);
  }

  cursorY += heroH + 34;

  // 5. Top Categories Visual Bar Card
  const topCats = recap.categories.slice(0, 4);
  if (topCats.length > 0) {
    const catCardH = 112 + topCats.length * 80;
    fillGlassCard(ctx, padX, cursorY, cardW, catCardH, 38);

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = `700 24px ${SANS_FONT}`;
    ctx.fillStyle = palette.accentText;
    ctx.fillText("TOP SPENDING CATEGORIES", padX + 44, cursorY + 38);

    let rowY = cursorY + 94;
    const barMaxW = cardW - 88;
    const barGrad = ctx.createLinearGradient(padX + 44, 0, padX + 44 + barMaxW, 0);
    barGrad.addColorStop(0, palette.barStart);
    barGrad.addColorStop(1, palette.barEnd);

    for (const cat of topCats) {
      ctx.textAlign = "left";
      ctx.font = `700 28px ${SANS_FONT}`;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(fitText(ctx, cat.name, barMaxW * 0.62), padX + 44, rowY);

      ctx.textAlign = "right";
      ctx.font = `700 26px ${MONO_FONT}`;
      ctx.fillStyle = "rgba(255, 255, 255, 0.84)";
      const rightLabel = options.hideAmounts
        ? `${cat.percent}%`
        : `${formatMoney(cat.amount, { decimals: 0 })} · ${cat.percent}%`;
      ctx.fillText(rightLabel, padX + cardW - 44, rowY + 2);

      // Progress track
      drawRoundedRect(ctx, padX + 44, rowY + 42, barMaxW, 14, 7);
      ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
      ctx.fill();

      const fillW = Math.max(24, (barMaxW * Math.min(100, cat.percent)) / 100);
      drawRoundedRect(ctx, padX + 44, rowY + 42, fillW, 14, 7);
      ctx.fillStyle = barGrad;
      ctx.fill();

      rowY += 80;
    }

    cursorY += catCardH + 34;
  }

  // 6. 2x2 Highlights Bento Grid
  const topWallet = recap.walletOutflows[0] ?? null;
  const bentoItems: Array<{ label: string; value: string; sub: string }> = [];

  if (recap.mostFrequentMerchant) {
    bentoItems.push({
      label: "GO-TO SPOT",
      value: recap.mostFrequentMerchant.name,
      sub: options.hideAmounts
        ? `${recap.mostFrequentMerchant.count} visits`
        : `${recap.mostFrequentMerchant.count}× · ${formatMoney(recap.mostFrequentMerchant.total, { decimals: 0 })}`,
    });
  } else if (recap.topCategory) {
    bentoItems.push({
      label: "#1 CATEGORY",
      value: recap.topCategory.name,
      sub: options.hideAmounts
        ? `${recap.categories[0]?.percent ?? 0}% of spending`
        : formatMoney(recap.topCategory.amount, { decimals: 0 }),
    });
  }

  if (recap.busiestDay) {
    bentoItems.push({
      label: "PEAK SPENDING DAY",
      value: recap.busiestDay.label,
      sub: options.hideAmounts
        ? "Highest activity"
        : formatMoney(recap.busiestDay.amount, { decimals: 0 }),
    });
  }

  if (topWallet) {
    bentoItems.push({
      label: "MOST USED WALLET",
      value: topWallet.label,
      sub: options.hideAmounts
        ? `${topWallet.percent}% share`
        : `${topWallet.percent}% · ${formatMoney(topWallet.amount, { decimals: 0 })}`,
    });
  }

  if (recap.gigsCompleted > 0) {
    bentoItems.push({
      label: "GIGS & TASKS DONE",
      value: `${recap.gigsCompleted} completed`,
      sub: recap.completedGigTitles[0] ?? "Completed work",
    });
  } else if (recap.billsSettled > 0) {
    bentoItems.push({
      label: "BILLS SETTLED",
      value: `${recap.billsSettled} paid`,
      sub: options.hideAmounts
        ? "On-time tracking"
        : formatMoney(recap.billsSettledTotal, { decimals: 0 }),
    });
  }

  const visibleBento = bentoItems.slice(0, 4);
  if (visibleBento.length > 0) {
    const gap = 26;
    const tileW = (cardW - gap) / 2;
    const tileH = 176;
    visibleBento.forEach((item, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const tx = padX + col * (tileW + gap);
      const ty = cursorY + row * (tileH + gap);
      fillGlassCard(ctx, tx, ty, tileW, tileH, 32);

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = `700 20px ${SANS_FONT}`;
      ctx.fillStyle = palette.accentText;
      ctx.fillText(item.label, tx + 32, ty + 30);

      ctx.font = `800 36px ${SANS_FONT}`;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(fitText(ctx, item.value, tileW - 64), tx + 32, ty + 68);

      ctx.font = `600 24px ${SANS_FONT}`;
      ctx.fillStyle = "rgba(255, 255, 255, 0.70)";
      ctx.fillText(fitText(ctx, item.sub, tileW - 64), tx + 32, ty + 122);
    });
    const rows = Math.ceil(visibleBento.length / 2);
    cursorY += rows * tileH + (rows - 1) * gap + 34;
  }

  // 7. Mini 12-Month Sparkline (for Year Recap if room fits cleanly above footer)
  if (
    isYear &&
    recap.monthlyTrend &&
    recap.monthlyTrend.some(m => m.spent > 0 || m.income > 0) &&
    cursorY + 185 < 1670
  ) {
    const trendH = 178;
    fillGlassCard(ctx, padX, cursorY, cardW, trendH, 32);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = `700 20px ${SANS_FONT}`;
    ctx.fillStyle = palette.accentText;
    ctx.fillText("MONTH BY MONTH", padX + 36, cursorY + 26);

    const chartLeft = padX + 36;
    const chartW = cardW - 72;
    const colSpan = chartW / 12;
    const chartBottom = cursorY + 136;
    const chartMaxH = 72;
    const maxVal = Math.max(...recap.monthlyTrend.map(m => Math.max(m.income, m.spent)), 1);

    recap.monthlyTrend.forEach((m, idx) => {
      const cx = chartLeft + colSpan * idx + colSpan / 2;
      const incH = m.income > 0 ? Math.max(8, (m.income / maxVal) * chartMaxH) : 0;
      const spH = m.spent > 0 ? Math.max(8, (m.spent / maxVal) * chartMaxH) : 0;

      if (incH > 0) {
        drawRoundedRect(ctx, cx - 13, chartBottom - incH, 11, incH, 5);
        ctx.fillStyle = "#34d399";
        ctx.fill();
      }
      if (spH > 0) {
        drawRoundedRect(ctx, cx + 2, chartBottom - spH, 11, spH, 5);
        ctx.fillStyle = palette.accent;
        ctx.fill();
      }
      if (incH === 0 && spH === 0) {
        drawRoundedRect(ctx, cx - 5, chartBottom - 6, 10, 6, 3);
        ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
        ctx.fill();
      }

      ctx.textAlign = "center";
      ctx.font = `600 18px ${MONO_FONT}`;
      ctx.fillStyle = "rgba(255, 255, 255, 0.60)";
      ctx.fillText(m.monthShort.slice(0, 1), cx, chartBottom + 10);
    });
  }

  // 8. Safe-Zone Brand & Web App Link Footer (above IG reply bar)
  const footerY = 1712;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, footerY - 26);
  ctx.lineTo(STORY_WIDTH - padX, footerY - 26);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.font = `700 28px ${SANS_FONT}`;
  ctx.fillStyle = "rgba(255, 255, 255, 0.90)";
  ctx.fillText("Track your money with Finance Tracker", STORY_WIDTH / 2, footerY);

  const linkText = `🔗  ${displayHost}`;
  ctx.font = `700 26px ${MONO_FONT}`;
  const pillW = Math.min(cardW, ctx.measureText(linkText).width + 72);
  const pillX = (STORY_WIDTH - pillW) / 2;
  drawRoundedRect(ctx, pillX, footerY + 48, pillW, 56, 28);
  ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  ctx.fillText(fitText(ctx, linkText, pillW - 36), STORY_WIDTH / 2, footerY + 76);
}

export async function generateRecapStoryBlob(
  recap: MonthlyRecap,
  options: StoryCardOptions
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  renderRecapStoryToCanvas(canvas, recap, options);
  return new Promise<Blob>((resolve, reject) => {
    if (typeof canvas.toBlob === "function") {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error("Could not generate story image."));
      }, "image/png");
      return;
    }
    try {
      const dataUrl = canvas.toDataURL("image/png");
      const binary = atob(dataUrl.split(",")[1] ?? "");
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      resolve(new Blob([bytes], { type: "image/png" }));
    } catch (err) {
      reject(err instanceof Error ? err : new Error("Could not generate story image."));
    }
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export async function copyAppLinkToClipboard(appUrl?: string): Promise<boolean> {
  const { url } = resolveAppShareUrl(appUrl);
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // Fallback below
  }
  return false;
}

export type ShareStoryOutcome = "shared" | "downloaded" | "cancelled";

export async function shareRecapToStory(
  recap: MonthlyRecap,
  options: StoryCardOptions
): Promise<ShareStoryOutcome> {
  const blob = await generateRecapStoryBlob(recap, options);
  const filename = buildRecapShareFilename(recap);
  const { title, text, url } = buildRecapShareCopy(recap, options.appUrl);

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      const file = new File([blob], filename, { type: "image/png" });
      if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title, text, url });
        return "shared";
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return "cancelled";
      }
      // Fall through to clean image download + link copy if OS share rejected
    }
  }

  triggerBlobDownload(blob, filename);
  await copyAppLinkToClipboard(options.appUrl);
  return "downloaded";
}
