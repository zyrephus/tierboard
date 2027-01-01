'use client';

import { useEffect, useRef, useState } from 'react';
import { hashStr, monogram } from '@/lib/logo';
import {
  formatCareerSummary,
  formatYears,
  stageLabel,
  topPercentFor,
} from '@/lib/career';
import type { CareerScore } from '@/lib/career';
import type { Sector } from '@/lib/types';
import type { Tier } from '@/lib/tier';
import styles from './career.module.css';

export const PASSPORT_WIDTH = 1200;
export const PASSPORT_HEIGHT = 630;
export const PASSPORT_FILENAME = 'tierboard-career-passport.png';

// Strictly calibrated sRGB palette for Canvas 2D (NEVER oklch() or CSS vars)
const PALETTE = {
  bg: '#FAF9FC',
  grid: '#ECEAF2',
  surface: '#FFFFFF',
  surfaceSoft: '#F5F4F8',
  border: '#E4E1EC',
  borderStrong: '#D2CEE0',
  ink: '#1C1B22',
  inkMuted: '#636070',
  inkDim: '#8B8899',
  accent: '#6D4AFF',
  accentSoft: '#EDE8FF',
  accentText: '#4C2EDB',
  accentArea: 'rgba(109, 74, 255, 0.10)',
  green: '#1E8A4C',
  greenBg: '#EBF8F0',
  red: '#C83E31',
  redBg: '#FDEEEC',
} as const;

const TIER_SRGB: Record<Tier, { top: string; bottom: string; ink: string }> = {
  S: { top: '#FDE3E0', bottom: '#EA9A95', ink: '#6B1C19' },
  A: { top: '#FCF0D4', bottom: '#E7B76A', ink: '#5F3D09' },
  B: { top: '#E8E3FA', bottom: '#A89BE8', ink: '#2B1F68' },
  C: { top: '#DCF3EA', bottom: '#8BC8B1', ink: '#144B38' },
  D: { top: '#EAEBF0', bottom: '#C3C7D1', ink: '#333845' },
  F: { top: '#ECECEE', bottom: '#C9C9CC', ink: '#38383C' },
};

const SECTOR_SRGB: Record<string, { bg: string; fg: string }> = {
  ai: { bg: '#F2ECFE', fg: '#5334C2' },
  quant: { bg: '#EAF8EE', fg: '#1F6D42' },
  bigtech: { bg: '#ECF2FD', fg: '#2C539E' },
  unicorn: { bg: '#FDF4E3', fg: '#7A5410' },
  startup: { bg: '#FCEEEB', fg: '#963923' },
  public: { bg: '#F1F1F4', fg: '#4B4A54' },
  hardware: { bg: '#E9F5F8', fg: '#1E6378' },
  crypto: { bg: '#FBF5E2', fg: '#7B600D' },
  gaming: { bg: '#E8F7F3', fg: '#1B6B5A' },
  media: { bg: '#FCECEF', fg: '#9B2B3F' },
  fintech: { bg: '#EAF7F0', fg: '#1C6B46' },
  defense: { bg: '#EEF1F4', fg: '#3E4D5C' },
  devtools: { bg: '#EFEBFD', fg: '#4B32B3' },
  security: { bg: '#ECF3F9', fg: '#275980' },
  social: { bg: '#FCECF2', fg: '#992A54' },
  creative: { bg: '#FCF3E5', fg: '#7D5112' },
  commerce: { bg: '#EDF8EB', fg: '#2A6D22' },
  travel: { bg: '#EBF3FC', fg: '#245896' },
  education: { bg: '#F5ECFC', fg: '#6831A6' },
};

function hslToHex(h: number, s: number, l: number): string {
  const hue = (((h % 360) + 360) % 360) / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const toHex = (v: number) =>
    Math.round(Math.max(0, Math.min(255, v * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(channel(hue + 1 / 3))}${toHex(channel(hue))}${toHex(channel(hue - 1 / 3))}`;
}

function monogramPalette(companyId: string): { bg: string; fg: string; border: string } {
  const hue = hashStr(companyId) % 360;
  return {
    bg: hslToHex(hue, 0.36, 0.93),
    fg: hslToHex(hue, 0.45, 0.30),
    border: hslToHex(hue, 0.32, 0.83),
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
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

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

function drawTierBadge(
  ctx: CanvasRenderingContext2D,
  tier: Tier,
  x: number,
  y: number,
  size: number,
) {
  const colors = TIER_SRGB[tier] ?? TIER_SRGB.D;
  const grad = ctx.createLinearGradient(x, y, x, y + size);
  grad.addColorStop(0, colors.top);
  grad.addColorStop(1, colors.bottom);

  drawRoundedRect(ctx, x, y, size, size, Math.round(size * 0.23));
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.fillStyle = colors.ink;
  ctx.font = `700 ${Math.round(size * 0.54)}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tier, x + size / 2, y + size / 2 + 1);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function drawMonogramTile(
  ctx: CanvasRenderingContext2D,
  companyId: string,
  companyName: string,
  x: number,
  y: number,
  size: number,
) {
  const pal = monogramPalette(companyId);
  drawRoundedRect(ctx, x, y, size, size, Math.max(5, Math.round(size * 0.2)));
  ctx.fillStyle = pal.bg;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = pal.fg;
  ctx.font = `700 ${size <= 28 ? 11 : 13}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(monogram(companyName), x + size / 2, y + size / 2 + 0.5);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

export function drawCareerPassportCanvas(
  canvas: HTMLCanvasElement,
  score: CareerScore,
  sectors: readonly Sector[],
): void {
  canvas.width = PASSPORT_WIDTH;
  canvas.height = PASSPORT_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

  // 1. Light grid backdrop
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, PASSPORT_WIDTH, PASSPORT_HEIGHT);

  ctx.strokeStyle = PALETTE.grid;
  ctx.lineWidth = 1;
  const gridStep = 48;
  ctx.beginPath();
  for (let gx = gridStep; gx < PASSPORT_WIDTH; gx += gridStep) {
    ctx.moveTo(gx + 0.5, 0);
    ctx.lineTo(gx + 0.5, PASSPORT_HEIGHT);
  }
  for (let gy = gridStep; gy < PASSPORT_HEIGHT; gy += gridStep) {
    ctx.moveTo(0, gy + 0.5);
    ctx.lineTo(PASSPORT_WIDTH, gy + 0.5);
  }
  ctx.stroke();

  // 2. Top violet accent line
  ctx.fillStyle = PALETTE.accent;
  ctx.fillRect(0, 0, PASSPORT_WIDTH, 5);

  const padX = 48;

  // 3. Header: Brand mark + TierBoard / CAREER PASSPORT + tenure pill
  const headerY = 34;
  drawRoundedRect(ctx, padX, headerY, 26, 26, 6);
  ctx.fillStyle = PALETTE.ink;
  ctx.fill();

  ctx.save();
  ctx.translate(padX + 13, headerY + 13);
  ctx.rotate(Math.PI / 4);
  drawRoundedRect(ctx, -5.5, -5.5, 11, 11, 2);
  ctx.fillStyle = PALETTE.bg;
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = PALETTE.ink;
  ctx.font = `700 19px ${SANS}`;
  ctx.fillText('TierBoard', padX + 36, headerY + 19);

  ctx.fillStyle = PALETTE.inkDim;
  ctx.font = `600 13px ${MONO}`;
  ctx.fillText('/ CAREER PASSPORT', padX + 134, headerY + 19);

  // Right header summary pill
  const pillLabel =
    score.rankedStopCount > 0
      ? `${score.rankedStopCount} ${score.rankedStopCount === 1 ? 'STOP' : 'STOPS'} · ${formatYears(score.totalYears).toUpperCase()}`
      : 'UNGRADED PATH';
  ctx.font = `600 12px ${MONO}`;
  const pillW = ctx.measureText(pillLabel).width + 26;
  const pillX = PASSPORT_WIDTH - padX - pillW;
  drawRoundedRect(ctx, pillX, headerY, pillW, 28, 7);
  ctx.fillStyle = PALETTE.surface;
  ctx.fill();
  ctx.strokeStyle = PALETTE.borderStrong;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = PALETTE.inkMuted;
  ctx.fillText(pillLabel, pillX + 13, headerY + 18);

  // 4. Hero Grade Strip
  const heroY = 82;
  const heroH = 114;
  const contentW = PASSPORT_WIDTH - padX * 2;
  drawRoundedRect(ctx, padX, heroY, contentW, heroH, 12);
  ctx.fillStyle = PALETTE.surface;
  ctx.fill();
  ctx.strokeStyle = PALETTE.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  const hasScore = score.rankedStopCount > 0;

  // Tier Badge + Career Aura
  drawTierBadge(ctx, hasScore ? score.tier : 'D', padX + 24, heroY + 24, 66);

  ctx.fillStyle = PALETTE.inkDim;
  ctx.font = `600 11px ${MONO}`;
  ctx.fillText('CAREER AURA', padX + 108, heroY + 38);

  ctx.fillStyle = PALETTE.ink;
  ctx.font = `700 44px ${MONO}`;
  ctx.fillText(hasScore ? String(score.weightedAura) : '—', padX + 106, heroY + 86);

  // Vertical dividers + 3 secondary KPIs
  const kpiStartX = padX + 340;
  const kpiWidth = (contentW - 340) / 3;
  const topPct = hasScore ? topPercentFor(score.percentile) : null;
  const netStr =
    score.trajectoryPoints.length >= 2
      ? score.netDelta > 0
        ? `+${score.netDelta}`
        : score.netDelta < 0
          ? `−${Math.abs(score.netDelta)}`
          : '0'
      : '—';
  const netColor =
    score.trajectoryPoints.length >= 2
      ? score.netDelta > 0
        ? PALETTE.green
        : score.netDelta < 0
          ? PALETTE.red
          : PALETTE.inkMuted
      : PALETTE.inkDim;

  const kpis = [
    {
      label: 'GLOBAL PERCENTILE',
      value: topPct != null ? `Top ${topPct}%` : '—',
      sub: hasScore ? `${score.percentile}th percentile` : 'Add ranked stops',
      color: PALETTE.ink,
    },
    {
      label: 'PEAK STOP',
      value: score.peakStop ? String(score.peakAura) : '—',
      sub: score.peakStop ? score.peakStop.companyName : 'No peak yet',
      color: PALETTE.ink,
    },
    {
      label: 'NET CLIMB',
      value: netStr,
      sub:
        score.trajectoryPoints.length >= 2
          ? `${score.trajectoryPoints[0].companyName} → ${score.trajectoryPoints[score.trajectoryPoints.length - 1].companyName}`
          : '2+ stops for delta',
      color: netColor,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = kpiStartX + idx * kpiWidth;
    ctx.strokeStyle = PALETTE.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 0.5, heroY + 22);
    ctx.lineTo(x + 0.5, heroY + heroH - 22);
    ctx.stroke();

    const tx = x + 24;
    const maxW = kpiWidth - 36;
    ctx.fillStyle = PALETTE.inkDim;
    ctx.font = `600 11px ${MONO}`;
    ctx.fillText(kpi.label, tx, heroY + 38);

    ctx.fillStyle = kpi.color;
    ctx.font = `700 28px ${MONO}`;
    ctx.fillText(truncateText(ctx, kpi.value, maxW), tx, heroY + 72);

    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = `500 12px ${SANS}`;
    ctx.fillText(truncateText(ctx, kpi.sub, maxW), tx, heroY + 94);
  });

  // 5. Middle Row: Chronological Timeline (left) + Trajectory Sparkline (right)
  const midY = 214;
  const midH = 330;
  const gap = 20;
  const leftW = 684;
  const rightW = contentW - leftW - gap;

  // Left card: Chronological Timeline
  drawRoundedRect(ctx, padX, midY, leftW, midH, 12);
  ctx.fillStyle = PALETTE.surface;
  ctx.fill();
  ctx.strokeStyle = PALETTE.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = PALETTE.inkMuted;
  ctx.font = `600 11px ${MONO}`;
  ctx.fillText('CHRONOLOGICAL TIMELINE', padX + 22, midY + 30);

  ctx.fillStyle = PALETTE.inkDim;
  ctx.font = `500 11px ${MONO}`;
  ctx.textAlign = 'right';
  ctx.fillText('EARLY → CURRENT', padX + leftW - 22, midY + 30);
  ctx.textAlign = 'left';

  const pts = score.trajectoryPoints;
  if (pts.length === 0) {
    ctx.fillStyle = PALETTE.inkDim;
    ctx.font = `500 14px ${SANS}`;
    ctx.fillText('Add companies on tierboard.xyz/career to generate your passport.', padX + 22, midY + 165);
  } else {
    const twoCol = pts.length > 4;
    const innerX = padX + 22;
    const innerY = midY + 48;
    const innerW = leftW - 44;
    const innerH = midH - 66;

    if (!twoCol) {
      const rowGap = 10;
      const rowH = Math.min(62, Math.floor((innerH - rowGap * (pts.length - 1)) / Math.max(1, pts.length)));

      pts.forEach((pt, idx) => {
        const ry = innerY + idx * (rowH + rowGap);
        drawRoundedRect(ctx, innerX, ry, innerW, rowH, 8);
        ctx.fillStyle = PALETTE.surfaceSoft;
        ctx.fill();
        ctx.strokeStyle = PALETTE.border;
        ctx.lineWidth = 1;
        ctx.stroke();

        // Index
        ctx.fillStyle = PALETTE.inkDim;
        ctx.font = `600 11px ${MONO}`;
        ctx.fillText(String(idx + 1).padStart(2, '0'), innerX + 14, ry + rowH / 2 + 4);

        // Monogram tile
        const tileSize = 34;
        drawMonogramTile(ctx, pt.companyId, pt.companyName, innerX + 42, ry + (rowH - tileSize) / 2, tileSize);

        // Company Name & Meta
        const textX = innerX + 88;
        const nameMaxW = innerW - 255;
        ctx.fillStyle = PALETTE.ink;
        ctx.font = `600 15px ${SANS}`;
        ctx.fillText(truncateText(ctx, pt.companyName, nameMaxW), textX, ry + rowH / 2 - 2);

        ctx.fillStyle = PALETTE.inkMuted;
        ctx.font = `500 11.5px ${MONO}`;
        ctx.fillText(
          `${formatYears(pt.years)} · ${stageLabel(pt.stage)} · #${pt.rank}`,
          textX,
          ry + rowH / 2 + 15,
        );

        // Step delta pill (if present)
        if (pt.stepDelta !== null) {
          const deltaText =
            pt.stepDelta > 0
              ? `+${pt.stepDelta}`
              : pt.stepDelta < 0
                ? `−${Math.abs(pt.stepDelta)}`
                : '0';
          ctx.font = `600 11px ${MONO}`;
          const dw = ctx.measureText(deltaText).width + 14;
          const dx = innerX + innerW - 118 - dw;
          const dy = ry + (rowH - 22) / 2;
          drawRoundedRect(ctx, dx, dy, dw, 22, 5);
          ctx.fillStyle =
            pt.stepDelta > 0
              ? PALETTE.greenBg
              : pt.stepDelta < 0
                ? PALETTE.redBg
                : PALETTE.surface;
          ctx.fill();
          ctx.fillStyle =
            pt.stepDelta > 0
              ? PALETTE.green
              : pt.stepDelta < 0
                ? PALETTE.red
                : PALETTE.inkDim;
          ctx.fillText(deltaText, dx + 7, dy + 15);
        }

        // Aura + Tier badge
        ctx.fillStyle = PALETTE.ink;
        ctx.font = `700 16px ${MONO}`;
        ctx.textAlign = 'right';
        ctx.fillText(String(pt.elo), innerX + innerW - 50, ry + rowH / 2 + 5);
        ctx.textAlign = 'left';

        drawTierBadge(ctx, pt.tier, innerX + innerW - 38, ry + (rowH - 24) / 2, 24);
      });
    } else {
      // 5..8 stops: crisp 2-column numbered grid
      const colGap = 12;
      const rowGap = 10;
      const colW = Math.floor((innerW - colGap) / 2);
      const rows = Math.ceil(pts.length / 2);
      const rowH = Math.min(60, Math.floor((innerH - rowGap * (rows - 1)) / rows));

      pts.forEach((pt, idx) => {
        const col = Math.floor(idx / rows);
        const row = idx % rows;
        const cx = innerX + col * (colW + colGap);
        const cy = innerY + row * (rowH + rowGap);

        drawRoundedRect(ctx, cx, cy, colW, rowH, 8);
        ctx.fillStyle = PALETTE.surfaceSoft;
        ctx.fill();
        ctx.strokeStyle = PALETTE.border;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = PALETTE.inkDim;
        ctx.font = `600 10px ${MONO}`;
        ctx.fillText(String(idx + 1).padStart(2, '0'), cx + 10, cy + rowH / 2 + 4);

        const tileSize = 28;
        drawMonogramTile(ctx, pt.companyId, pt.companyName, cx + 30, cy + (rowH - tileSize) / 2, tileSize);

        const tx = cx + 66;
        const maxNameW = colW - 148;
        ctx.fillStyle = PALETTE.ink;
        ctx.font = `600 13px ${SANS}`;
        ctx.fillText(truncateText(ctx, pt.companyName, maxNameW), tx, cy + rowH / 2 - 2);

        ctx.fillStyle = PALETTE.inkMuted;
        ctx.font = `500 10.5px ${MONO}`;
        ctx.fillText(`${formatYears(pt.years)} · ${stageLabel(pt.stage)}`, tx, cy + rowH / 2 + 13);

        ctx.fillStyle = PALETTE.ink;
        ctx.font = `700 13.5px ${MONO}`;
        ctx.textAlign = 'right';
        ctx.fillText(String(pt.elo), cx + colW - 38, cy + rowH / 2 + 4);
        ctx.textAlign = 'left';

        drawTierBadge(ctx, pt.tier, cx + colW - 30, cy + (rowH - 20) / 2, 20);
      });
    }
  }

  // Right card: Trajectory Sparkline
  const rightX = padX + leftW + gap;
  drawRoundedRect(ctx, rightX, midY, rightW, midH, 12);
  ctx.fillStyle = PALETTE.surface;
  ctx.fill();
  ctx.strokeStyle = PALETTE.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = PALETTE.inkMuted;
  ctx.font = `600 11px ${MONO}`;
  ctx.fillText('AURA TRAJECTORY', rightX + 20, midY + 30);

  if (score.trajectoryPoints.length >= 2) {
    const badgeLabel =
      score.netDelta > 0
        ? `+${score.netDelta} CLIMB`
        : score.netDelta < 0
          ? `−${Math.abs(score.netDelta)} SHIFT`
          : 'STEADY';
    ctx.font = `600 10.5px ${MONO}`;
    const bw = ctx.measureText(badgeLabel).width + 14;
    const bx = rightX + rightW - 20 - bw;
    drawRoundedRect(ctx, bx, midY + 14, bw, 22, 5);
    ctx.fillStyle =
      score.netDelta > 0
        ? PALETTE.greenBg
        : score.netDelta < 0
          ? PALETTE.redBg
          : PALETTE.surfaceSoft;
    ctx.fill();
    ctx.fillStyle =
      score.netDelta > 0
        ? PALETTE.green
        : score.netDelta < 0
          ? PALETTE.red
          : PALETTE.inkMuted;
    ctx.fillText(badgeLabel, bx + 7, midY + 29);
  }

  const plotX = rightX + 54;
  const plotY = midY + 62;
  const plotW = rightW - 86;
  const plotH = midH - 114;

  // Plot frame gridlines
  const elos = pts.map(p => p.elo);
  const minRaw = elos.length > 0 ? Math.min(...elos) : 1400;
  const maxRaw = elos.length > 0 ? Math.max(...elos) : 1900;
  const spread = Math.max(80, maxRaw - minRaw);
  const yMin = Math.floor((minRaw - spread * 0.22) / 10) * 10;
  const yMax = Math.ceil((maxRaw + spread * 0.22) / 10) * 10;
  const ySpan = Math.max(40, yMax - yMin);

  const gridTicks = 3;
  for (let i = 0; i <= gridTicks; i++) {
    const frac = i / gridTicks;
    const gy = plotY + frac * plotH;
    const val = Math.round(yMax - frac * ySpan);
    ctx.strokeStyle = PALETTE.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotX, gy + 0.5);
    ctx.lineTo(plotX + plotW, gy + 0.5);
    ctx.stroke();

    ctx.fillStyle = PALETTE.inkDim;
    ctx.font = `500 10px ${MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText(String(val), plotX - 8, gy + 3.5);
    ctx.textAlign = 'left';
  }

  if (pts.length >= 1) {
    const coords = pts.map((pt, idx) => {
      const cx =
        pts.length === 1
          ? plotX + plotW / 2
          : plotX + (idx / (pts.length - 1)) * plotW;
      const cy = plotY + ((yMax - pt.elo) / ySpan) * plotH;
      return { x: cx, y: cy, pt };
    });

    if (coords.length >= 2) {
      // Soft area under curve
      ctx.beginPath();
      ctx.moveTo(coords[0].x, plotY + plotH);
      for (const c of coords) ctx.lineTo(c.x, c.y);
      ctx.lineTo(coords[coords.length - 1].x, plotY + plotH);
      ctx.closePath();
      ctx.fillStyle = PALETTE.accentArea;
      ctx.fill();

      // Main trajectory line
      ctx.beginPath();
      coords.forEach((c, idx) => {
        if (idx === 0) ctx.moveTo(c.x, c.y);
        else ctx.lineTo(c.x, c.y);
      });
      ctx.strokeStyle = PALETTE.accent;
      ctx.lineWidth = 2.75;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    } else {
      // Single stop horizontal benchmark line
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = PALETTE.borderStrong;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(plotX, coords[0].y);
      ctx.lineTo(plotX + plotW, coords[0].y);
      ctx.stroke();
      ctx.restore();
    }

    // Weighted average reference line
    const avgY = plotY + ((yMax - score.weightedAura) / ySpan) * plotH;
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = PALETTE.inkDim;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotX, avgY);
    ctx.lineTo(plotX + plotW, avgY);
    ctx.stroke();
    ctx.restore();

    // Points + crisp labels
    coords.forEach((c, idx) => {
      ctx.beginPath();
      ctx.arc(c.x, c.y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.surface;
      ctx.fill();
      ctx.strokeStyle = PALETTE.accent;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // X-axis stop index label
      ctx.fillStyle = PALETTE.inkDim;
      ctx.font = `600 10px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(`S${idx + 1}`, c.x, plotY + plotH + 18);

      // Value callout on first, last, and peak (deduped)
      const isKeyPoint =
        idx === 0 ||
        idx === coords.length - 1 ||
        (score.peakStop && c.pt.index === score.peakStop.index);
      if (isKeyPoint && coords.length <= 6) {
        ctx.fillStyle = PALETTE.ink;
        ctx.font = `600 10.5px ${MONO}`;
        const labelY = c.y > plotY + 22 ? c.y - 11 : c.y + 18;
        ctx.textAlign =
          idx === 0 && coords.length > 1
            ? 'left'
            : idx === coords.length - 1 && coords.length > 1
              ? 'right'
              : 'center';
        ctx.fillText(String(c.pt.elo), c.x, labelY);
        ctx.textAlign = 'center';
      }
    });
    ctx.textAlign = 'left';

    // Footer caption inside sparkline card
    ctx.fillStyle = PALETTE.inkDim;
    ctx.font = `500 10.5px ${MONO}`;
    ctx.fillText(
      `Dashed line = weighted aura (${score.weightedAura})`,
      rightX + 20,
      midY + midH - 16,
    );
  }

  // 6. Bottom Footer Strip: Breadth tags + Watermark
  const footY = 566;
  const sectorLabelMap = new Map(sectors.map(s => [s.id, s.label]));
  let tagX = padX;
  const maxTagRight = PASSPORT_WIDTH - padX - 210;

  const drawTag = (text: string, bg: string, fg: string, borderColor?: string) => {
    ctx.font = `600 11px ${MONO}`;
    const label = text.toUpperCase();
    const tw = ctx.measureText(label).width + 18;
    if (tagX + tw > maxTagRight) return false;
    drawRoundedRect(ctx, tagX, footY, tw, 26, 6);
    ctx.fillStyle = bg;
    ctx.fill();
    if (borderColor) {
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.fillStyle = fg;
    ctx.fillText(label, tagX + 9, footY + 17);
    tagX += tw + 8;
    return true;
  };

  for (const sectorId of score.sectorIds.slice(0, 4)) {
    const label = sectorLabelMap.get(sectorId) ?? sectorId;
    const tone = SECTOR_SRGB[sectorId] ?? { bg: PALETTE.surfaceSoft, fg: PALETTE.inkMuted };
    drawTag(label, tone.bg, tone.fg);
  }
  if (score.uniqueStages.length > 0) {
    drawTag(
      `${score.uniqueStages.length} ${score.uniqueStages.length === 1 ? 'STAGE' : 'STAGES'}`,
      PALETTE.surface,
      PALETTE.inkMuted,
      PALETTE.borderStrong,
    );
  }
  if (score.uniqueHqCities.length > 0) {
    drawTag(
      `${score.uniqueHqCities.length} ${score.uniqueHqCities.length === 1 ? 'HUB' : 'HUBS'}`,
      PALETTE.surface,
      PALETTE.inkMuted,
      PALETTE.borderStrong,
    );
  }

  // Watermark on right (dynamically positioned dot)
  const watermarkText = 'tierboard.xyz/career';
  ctx.font = `600 13px ${MONO}`;
  const watermarkW = ctx.measureText(watermarkText).width;
  ctx.beginPath();
  ctx.arc(PASSPORT_WIDTH - padX - watermarkW - 12, footY + 13, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.accent;
  ctx.fill();

  ctx.fillStyle = PALETTE.inkMuted;
  ctx.textAlign = 'right';
  ctx.fillText(watermarkText, PASSPORT_WIDTH - padX, footY + 17);
  ctx.textAlign = 'left';
}

export interface CareerPassportCardProps {
  score: CareerScore;
  sectors: readonly Sector[];
  sharePath: string;
  onReset: () => void;
}

export function CareerPassportCard({
  score,
  sectors,
  sharePath,
  onReset,
}: CareerPassportCardProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const flash = (msg: string) => {
    setFeedback(msg);
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setFeedback(null), 2600);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!canvasRef.current) return;
    drawCareerPassportCanvas(canvasRef.current, score, sectors);
  }, [score, sectors]);

  const hasScore = score.rankedStopCount > 0;

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasScore) return;
    // Re-render right before export to ensure pixel-fresh output
    drawCareerPassportCanvas(canvas, score, sectors);

    const triggerDownload = (href: string, revoke: boolean) => {
      const a = document.createElement('a');
      a.href = href;
      a.download = PASSPORT_FILENAME;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (revoke) {
        window.setTimeout(() => URL.revokeObjectURL(href), 1500);
      }
      flash('Downloaded 1200×630 PNG passport.');
    };

    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob(blob => {
        if (blob) {
          triggerDownload(URL.createObjectURL(blob), true);
        } else {
          triggerDownload(canvas.toDataURL('image/png'), false);
        }
      }, 'image/png');
    } else {
      triggerDownload(canvas.toDataURL('image/png'), false);
    }
  };

  const handleCopyLink = async () => {
    if (typeof window === 'undefined') return;
    const url = new URL('/career', window.location.origin);
    if (sharePath) url.searchParams.set('path', sharePath);
    try {
      await navigator.clipboard.writeText(url.toString());
      flash('Share link copied to clipboard.');
    } catch {
      flash(url.toString());
    }
  };

  const handleCopySummary = async () => {
    const sectorNames = Object.fromEntries(sectors.map(s => [s.id, s.label]));
    const summary = formatCareerSummary(score, sectorNames);
    try {
      await navigator.clipboard.writeText(summary);
      flash('Plain-text summary copied.');
    } catch {
      flash('Summary ready to share.');
    }
  };

  return (
    <section className={styles.panel} aria-label="Shareable Career Passport">
      <div className={styles.panelHead}>
        <h2 className={styles.panelTitle}>Shareable Passport</h2>
        <span className={styles.panelMeta}>1200 × 630 PNG</span>
      </div>

      <div className={styles.passportPreviewWrap}>
        <canvas
          ref={canvasRef}
          width={PASSPORT_WIDTH}
          height={PASSPORT_HEIGHT}
          className={styles.passportCanvas}
          aria-label={
            hasScore
              ? `Career Passport preview: Tier ${score.tier}, Aura ${score.weightedAura}`
              : 'Empty Career Passport preview'
          }
        />
      </div>

      <div className={styles.shareBar}>
        <button
          type="button"
          className={styles.btnPrimary}
          onClick={handleDownloadPng}
          disabled={!hasScore}
        >
          Download PNG Passport
        </button>
        <button
          type="button"
          className={styles.btnSecondary}
          onClick={handleCopyLink}
          disabled={!hasScore}
        >
          Copy Link
        </button>
        <button
          type="button"
          className={styles.btnSecondary}
          onClick={handleCopySummary}
          disabled={!hasScore}
        >
          Copy Summary
        </button>
        <button
          type="button"
          className={styles.btnGhost}
          onClick={onReset}
          disabled={!hasScore}
        >
          Reset
        </button>
      </div>

      {feedback && (
        <p className={styles.shareStatus} role="status" aria-live="polite">
          {feedback}
        </p>
      )}
    </section>
  );
}
