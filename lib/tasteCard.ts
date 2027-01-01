import type { PersonalTier } from './voteHistory';

export const TASTE_CARD_WIDTH = 1200;
export const TASTE_CARD_HEIGHT = 675;

export interface TasteCardPick {
  rank: number;
  name: string;
  tier: PersonalTier;
  wins: number;
  losses: number;
  sectorLabel?: string | null;
}

export interface TasteCardInput {
  totalVotes: number;
  uniqueCompanies: number;
  crowdAgreementPct: number | null;
  upsetCount: number;
  topSectorLabel: string | null;
  topSectorWinRate: number | null;
  topPicks: TasteCardPick[];
  tierCounts: Record<PersonalTier, number>;
}

const TIER_ORDER: PersonalTier[] = ['S', 'A', 'B', 'C', 'D'];

const TIER_PALETTE: Record<PersonalTier, { top: string; bottom: string; fg: string }> = {
  S: { top: '#fce0db', bottom: '#e89c91', fg: '#6b221a' },
  A: { top: '#fae9cc', bottom: '#e4ba70', fg: '#5b3c08' },
  B: { top: '#e4e0fb', bottom: '#a9a2ec', fg: '#2b2370' },
  C: { top: '#d5f1e4', bottom: '#86c9ac', fg: '#144933' },
  D: { top: '#e7e9f0', bottom: '#bcc2cf', fg: '#39404f' },
};

const COLORS = {
  bg: '#fcfcfd',
  grid: '#efedf4',
  elev: '#ffffff',
  soft: '#f6f5fa',
  border: '#e5e3ec',
  borderStrong: '#d1ceda',
  text: '#1d1b24',
  textMuted: '#63606e',
  textDim: '#8b8896',
  accent: '#6c49f6',
  accentBg: '#f3efff',
  accentText: '#4c2ec7',
  green: '#1e8a52',
  greenBg: '#eaf8f0',
  amber: '#c47a14',
};

function resolveFontStacks(): { sans: string; mono: string } {
  const fallbackSans = "'Geist', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  const fallbackMono = "'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { sans: fallbackSans, mono: fallbackMono };
  }
  const style = window.getComputedStyle(document.body);
  const sans = style.getPropertyValue('--font-geist-sans').trim() || style.fontFamily || fallbackSans;
  const mono = style.getPropertyValue('--font-geist-mono').trim() || fallbackMono;
  return {
    sans: `${sans}, ${fallbackSans}`,
    mono: `${mono}, ${fallbackMono}`,
  };
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient,
): void {
  roundedRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  stroke: string,
  lineWidth = 1,
): void {
  roundedRectPath(ctx, x, y, w, h, r);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function drawTierChip(
  ctx: CanvasRenderingContext2D,
  tier: PersonalTier,
  x: number,
  y: number,
  size: number,
  monoFont: string,
): void {
  const palette = TIER_PALETTE[tier];
  const grad = ctx.createLinearGradient(x, y, x, y + size);
  grad.addColorStop(0, palette.top);
  grad.addColorStop(1, palette.bottom);

  fillRoundedRect(ctx, x, y, size, size, Math.round(size * 0.23 * 10) / 10, grad);

  ctx.fillStyle = palette.fg;
  ctx.font = `700 ${Math.round(size * 0.52)}px ${monoFont}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tier, x + size / 2, y + size / 2 + 0.5);
}

function drawCardBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r = 12,
): void {
  ctx.save();
  ctx.shadowColor = 'rgba(20, 18, 32, 0.045)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  fillRoundedRect(ctx, x, y, w, h, r, COLORS.elev);
  ctx.restore();
  strokeRoundedRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, r, COLORS.border, 1);
}

export function renderTasteCardToCanvas(input: TasteCardInput): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = TASTE_CARD_WIDTH;
  canvas.height = TASTE_CARD_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }

  const { sans, mono } = resolveFontStacks();
  const W = TASTE_CARD_WIDTH;
  const H = TASTE_CARD_HEIGHT;

  // 1. Light #fcfcfd base + crisp 60px editorial grid
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = COLORS.grid;
  ctx.lineWidth = 1;
  const gridStep = 60;
  for (let gx = gridStep; gx < W; gx += gridStep) {
    ctx.beginPath();
    ctx.moveTo(gx + 0.5, 0);
    ctx.lineTo(gx + 0.5, H);
    ctx.stroke();
  }
  for (let gy = gridStep; gy < H; gy += gridStep) {
    ctx.beginPath();
    ctx.moveTo(0, gy + 0.5);
    ctx.lineTo(W, gy + 0.5);
    ctx.stroke();
  }

  // Subtle top hairline accent bar
  ctx.fillStyle = COLORS.accent;
  ctx.fillRect(0, 0, W, 3);

  const padX = 48;

  // 2. Top Header
  const brandY = 38;
  // Brand mark (26x26 dark rounded square with rotated white diamond)
  fillRoundedRect(ctx, padX, brandY, 26, 26, 6, COLORS.text);
  ctx.save();
  ctx.translate(padX + 13, brandY + 13);
  ctx.rotate(Math.PI / 4);
  fillRoundedRect(ctx, -5.5, -5.5, 11, 11, 1.5, COLORS.bg);
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLORS.text;
  ctx.font = `600 20px ${sans}`;
  ctx.fillText('TierBoard', padX + 38, brandY + 13);
  const brandWidth = ctx.measureText('TierBoard').width;

  ctx.fillStyle = COLORS.textDim;
  ctx.font = `500 13px ${mono}`;
  ctx.fillText('/ MY TIER LIST', padX + 48 + brandWidth, brandY + 14);

  // Right header pill
  const pillText = `PERSONAL RANKING · ${input.totalVotes} ${input.totalVotes === 1 ? 'VOTE' : 'VOTES'}`;
  ctx.font = `500 11px ${mono}`;
  const pillW = Math.ceil(ctx.measureText(pillText).width) + 28;
  const pillH = 28;
  const pillX = W - padX - pillW;
  const pillY = brandY - 1;
  fillRoundedRect(ctx, pillX, pillY, pillW, pillH, 14, COLORS.elev);
  strokeRoundedRect(ctx, pillX + 0.5, pillY + 0.5, pillW - 1, pillH - 1, 14, COLORS.border, 1);
  ctx.fillStyle = COLORS.textMuted;
  ctx.textAlign = 'center';
  ctx.fillText(pillText, pillX + pillW / 2, pillY + pillH / 2 + 0.5);

  // Header divider hairline
  ctx.strokeStyle = COLORS.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, 88.5);
  ctx.lineTo(W - padX, 88.5);
  ctx.stroke();

  // 3. Section labels
  const colGap = 28;
  const leftX = padX;
  const leftW = 708;
  const rightX = leftX + leftW + colGap;
  const rightW = W - padX - rightX; // 368

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = COLORS.textDim;
  ctx.font = `600 11px ${mono}`;
  ctx.fillText('TOP 5 RANKED PICKS', leftX, 118);

  ctx.textAlign = 'right';
  ctx.font = `500 11px ${mono}`;
  ctx.fillText('PERSONAL W–L RECORD', leftX + leftW, 118);

  ctx.textAlign = 'left';
  ctx.font = `600 11px ${mono}`;
  ctx.fillText('TASTE PROFILE', rightX, 118);

  // 4. Left Card — Top 5 Ranked Picks
  const contentTop = 132;
  const contentH = 446;
  drawCardBox(ctx, leftX, contentTop, leftW, contentH, 12);

  const picks = input.topPicks.slice(0, 5);
  const rowCount = Math.max(picks.length, 1);
  const rowH = contentH / 5;

  picks.forEach((pick, idx) => {
    const ry = contentTop + idx * rowH;
    if (idx > 0) {
      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(leftX + 20, Math.round(ry) + 0.5);
      ctx.lineTo(leftX + leftW - 20, Math.round(ry) + 0.5);
      ctx.stroke();
    }

    const midY = ry + rowH / 2;

    // Rank 01..05
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = idx === 0 ? COLORS.accentText : COLORS.textDim;
    ctx.font = `600 14px ${mono}`;
    ctx.fillText(String(pick.rank).padStart(2, '0'), leftX + 24, midY);

    // Borderless gradient tier chip
    drawTierChip(ctx, pick.tier, leftX + 64, Math.round(midY - 17), 34, mono);

    // Company name + optional sector sublabel
    const nameX = leftX + 116;
    const maxNameW = leftW - 290;
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.text;
    ctx.font = `600 20px ${sans}`;
    const nameText = truncateText(ctx, pick.name, maxNameW);
    if (pick.sectorLabel) {
      ctx.fillText(nameText, nameX, midY - 9);
      ctx.fillStyle = COLORS.textDim;
      ctx.font = `500 11px ${mono}`;
      ctx.fillText(pick.sectorLabel.toUpperCase(), nameX, midY + 14);
    } else {
      ctx.fillText(nameText, nameX, midY);
    }

    // Right side: W–L + win rate pill
    const games = pick.wins + pick.losses;
    const pct = games > 0 ? Math.round((pick.wins / games) * 100) : 0;
    const recordText = `${pick.wins}–${pick.losses}`;

    const badgeW = 58;
    const badgeH = 26;
    const badgeX = leftX + leftW - 24 - badgeW;
    const badgeY = Math.round(midY - badgeH / 2);
    fillRoundedRect(
      ctx,
      badgeX,
      badgeY,
      badgeW,
      badgeH,
      6,
      pct >= 60 ? COLORS.greenBg : COLORS.soft,
    );
    ctx.fillStyle = pct >= 60 ? COLORS.green : COLORS.textMuted;
    ctx.font = `600 12px ${mono}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${pct}%`, badgeX + badgeW / 2, midY + 0.5);

    ctx.textAlign = 'right';
    ctx.fillStyle = COLORS.text;
    ctx.font = `600 16px ${mono}`;
    ctx.fillText(recordText, badgeX - 16, midY + 0.5);
  });

  if (rowCount === 0 || picks.length === 0) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = COLORS.textDim;
    ctx.font = `500 14px ${mono}`;
    ctx.fillText('No ranked picks yet', leftX + leftW / 2, contentTop + contentH / 2);
  }

  // 5. Right Column — Taste Profile KPI Cards
  // Card A: Crowd Agreement
  const kpiGap = 14;
  const agreeH = 118;
  drawCardBox(ctx, rightX, contentTop, rightW, agreeH, 12);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = COLORS.textDim;
  ctx.font = `600 10px ${mono}`;
  ctx.fillText('CROWD AGREEMENT', rightX + 20, contentTop + 26);

  const agreeText =
    input.crowdAgreementPct != null ? `${input.crowdAgreementPct.toFixed(1)}%` : '—';
  ctx.fillStyle = COLORS.text;
  ctx.font = `600 34px ${mono}`;
  ctx.fillText(agreeText, rightX + 20, contentTop + 72);

  // Subtle progress bar inside Crowd Agreement card
  const barX = rightX + 20;
  const barY = contentTop + 92;
  const barW = rightW - 40;
  const barH = 6;
  fillRoundedRect(ctx, barX, barY, barW, barH, 3, COLORS.soft);
  if (input.crowdAgreementPct != null && input.crowdAgreementPct > 0) {
    const fillW = Math.max(8, Math.round((Math.min(100, input.crowdAgreementPct) / 100) * barW));
    fillRoundedRect(ctx, barX, barY, fillW, barH, 3, COLORS.accent);
  }

  // Card B: Hot Takes & Companies Ranked (2-up)
  const row2Y = contentTop + agreeH + kpiGap;
  const row2H = 104;
  const halfW = Math.floor((rightW - kpiGap) / 2);

  drawCardBox(ctx, rightX, row2Y, halfW, row2H, 12);
  ctx.fillStyle = COLORS.textDim;
  ctx.font = `600 10px ${mono}`;
  ctx.fillText('HOT TAKES', rightX + 18, row2Y + 26);
  ctx.fillStyle = input.upsetCount > 0 ? COLORS.amber : COLORS.text;
  ctx.font = `600 30px ${mono}`;
  ctx.fillText(String(input.upsetCount), rightX + 18, row2Y + 66);
  ctx.fillStyle = COLORS.textDim;
  ctx.font = `500 10px ${mono}`;
  ctx.fillText('UPSETS PICKED', rightX + 18, row2Y + 86);

  const rightHalfX = rightX + halfW + kpiGap;
  const rightHalfW = rightW - halfW - kpiGap;
  drawCardBox(ctx, rightHalfX, row2Y, rightHalfW, row2H, 12);
  ctx.fillStyle = COLORS.textDim;
  ctx.font = `600 10px ${mono}`;
  ctx.fillText('COMPANIES', rightHalfX + 18, row2Y + 26);
  ctx.fillStyle = COLORS.text;
  ctx.font = `600 30px ${mono}`;
  ctx.fillText(String(input.uniqueCompanies), rightHalfX + 18, row2Y + 66);
  ctx.fillStyle = COLORS.textDim;
  ctx.font = `500 10px ${mono}`;
  ctx.fillText('RANKED LOCALLY', rightHalfX + 18, row2Y + 86);

  // Card C: Top Sector
  const row3Y = row2Y + row2H + kpiGap;
  const row3H = 96;
  drawCardBox(ctx, rightX, row3Y, rightW, row3H, 12);
  ctx.fillStyle = COLORS.textDim;
  ctx.font = `600 10px ${mono}`;
  ctx.fillText('TOP SECTOR', rightX + 20, row3Y + 26);

  const sectorTitle = input.topSectorLabel ?? '—';
  ctx.fillStyle = COLORS.text;
  ctx.font = `600 22px ${sans}`;
  ctx.fillText(truncateText(ctx, sectorTitle, rightW - 120), rightX + 20, row3Y + 64);

  if (input.topSectorWinRate != null) {
    const pctLabel = `${Math.round(input.topSectorWinRate * 100)}% WIN`;
    ctx.font = `600 11px ${mono}`;
    const sPillW = Math.ceil(ctx.measureText(pctLabel).width) + 18;
    const sPillX = rightX + rightW - 20 - sPillW;
    const sPillY = row3Y + 46;
    fillRoundedRect(ctx, sPillX, sPillY, sPillW, 24, 6, COLORS.accentBg);
    ctx.fillStyle = COLORS.accentText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pctLabel, sPillX + sPillW / 2, sPillY + 12.5);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  // Card D: Tier Distribution Strip
  const row4Y = row3Y + row3H + kpiGap;
  const row4H = contentTop + contentH - row4Y; // 86
  drawCardBox(ctx, rightX, row4Y, rightW, row4H, 12);
  ctx.fillStyle = COLORS.textDim;
  ctx.font = `600 10px ${mono}`;
  ctx.fillText('TIER DISTRIBUTION', rightX + 20, row4Y + 24);

  const slotW = (rightW - 40) / TIER_ORDER.length;
  TIER_ORDER.forEach((tier, i) => {
    const sx = rightX + 20 + i * slotW;
    const chipSize = 24;
    drawTierChip(ctx, tier, Math.round(sx), row4Y + 40, chipSize, mono);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = COLORS.text;
    ctx.font = `600 14px ${mono}`;
    ctx.fillText(String(input.tierCounts[tier] ?? 0), Math.round(sx) + chipSize + 8, row4Y + 53);
  });

  // 6. Footer + tierboard.xyz watermark
  const footerLineY = 606.5;
  ctx.strokeStyle = COLORS.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, footerLineY);
  ctx.lineTo(W - padX, footerLineY);
  ctx.stroke();

  const footerTextY = 640;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLORS.textDim;
  ctx.font = `500 11px ${mono}`;
  ctx.fillText('ANONYMOUS HEAD-TO-HEAD TECH PRESTIGE RANKINGS', padX, footerTextY);

  // Watermark on right
  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.text;
  ctx.font = `600 15px ${mono}`;
  const wmText = 'tierboard.xyz';
  ctx.fillText(wmText, W - padX, footerTextY);
  const wmW = ctx.measureText(wmText).width;
  ctx.beginPath();
  ctx.arc(W - padX - wmW - 12, footerTextY, 4, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.accent;
  ctx.fill();

  return canvas;
}

export async function exportTasteCardPng(
  input: TasteCardInput,
  filename = 'tierboard-my-list.png',
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts if font loading throws.
    }
  }

  const canvas = renderTasteCardToCanvas(input);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(result => {
      if (result) resolve(result);
      else reject(new Error('Failed to encode taste card PNG'));
    }, 'image/png');
  });

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

export function formatTasteSummaryText(
  input: TasteCardInput,
  tiers: Record<PersonalTier, { name: string; wins: number; losses: number }[]>,
): string {
  const lines: string[] = [];
  const metaParts = [`${input.totalVotes} votes`];
  if (input.crowdAgreementPct != null) {
    metaParts.push(`${input.crowdAgreementPct.toFixed(1)}% crowd agreement`);
  }
  if (input.upsetCount > 0) {
    metaParts.push(`${input.upsetCount} ${input.upsetCount === 1 ? 'upset' : 'upsets'}`);
  }
  if (input.topSectorLabel) {
    metaParts.push(`Top sector: ${input.topSectorLabel}`);
  }

  lines.push(`My TierBoard Ranking (${metaParts.join(' · ')})`);
  lines.push('');

  for (const tier of TIER_ORDER) {
    const entries = tiers[tier];
    if (!entries || entries.length === 0) continue;
    const formatted = entries.map(e => `${e.name} (${e.wins}-${e.losses})`).join(', ');
    lines.push(`${tier}: ${formatted}`);
  }

  lines.push('');
  lines.push('tierboard.xyz/my-list');
  return lines.join('\n');
}
