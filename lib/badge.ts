// Pure, zero-dependency SVG prestige badge generator for TierBoard.
// Strictly uses calibrated sRGB hex colors (no oklch()) for universal
// compatibility across GitHub's camo proxy, librsvg, and all browsers.

export type BadgeTier = 'S' | 'A' | 'B' | 'C' | 'D' | 'F';
export type BadgeStyle = 'editorial' | 'flat' | 'compact';
export type BadgeTheme = 'light' | 'dark';
export type BadgeShow = 'full' | 'rank' | 'aura' | 'tier';

export interface BadgeCompanyData {
  id: string;
  name: string;
  elo: number;
  rank: number | null;
  delta24h?: number | null;
}

export interface BadgeOptions {
  style?: BadgeStyle;
  theme?: BadgeTheme;
  show?: BadgeShow;
  delta?: boolean;
}

export interface ResolvedBadgeOptions {
  style: BadgeStyle;
  theme: BadgeTheme;
  show: BadgeShow;
  delta: boolean;
}

export const DEFAULT_SITE_ORIGIN = 'https://tierboard.xyz';
export const COMPANY_ID_PATTERN = /^[a-z0-9_-]{1,80}$/;

const SANS_FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const MONO_FONT =
  "ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,'Liberation Mono',monospace";

interface TierFinishHex {
  top: string;
  bottom: string;
  fg: string;
  accent: string;
}

// Calibrated sRGB hex equivalents of TierEmblem OKLCH finishes.
export const TIER_FINISH_HEX: Record<BadgeTier, TierFinishHex> = {
  S: { top: '#fde4e4', bottom: '#f0a2a2', fg: '#6b2326', accent: '#d9575c' },
  A: { top: '#fdeccb', bottom: '#e9b766', fg: '#5e3d06', accent: '#d18a1f' },
  B: { top: '#e4e6fd', bottom: '#9ea6ea', fg: '#262c6b', accent: '#5a63d8' },
  C: { top: '#dcf1e6', bottom: '#85c7a6', fg: '#14462e', accent: '#2c8c61' },
  D: { top: '#e9edf1', bottom: '#b3bcc6', fg: '#2f3a45', accent: '#627080' },
  F: { top: '#ececec', bottom: '#b5b5b5', fg: '#333333', accent: '#595959' },
};

interface ChromePalette {
  bg: string;
  bgSoft: string;
  border: string;
  divider: string;
  text: string;
  textMuted: string;
  textDim: string;
  brandBg: string;
  brandFg: string;
  brandMarkBg: string;
  brandMarkFg: string;
  unrankedTop: string;
  unrankedBottom: string;
  unrankedFg: string;
  deltaUp: string;
  deltaDown: string;
}

export const CHROME_PALETTE: Record<BadgeTheme, ChromePalette> = {
  light: {
    bg: '#ffffff',
    bgSoft: '#f6f6fa',
    border: '#d8d8e4',
    divider: '#e5e5ee',
    text: '#1b1a23',
    textMuted: '#575566',
    textDim: '#7f7d8f',
    brandBg: '#1b1a23',
    brandFg: '#ffffff',
    brandMarkBg: '#ffffff',
    brandMarkFg: '#1b1a23',
    unrankedTop: '#f0f0f5',
    unrankedBottom: '#d8d8e2',
    unrankedFg: '#575566',
    deltaUp: '#168045',
    deltaDown: '#c93838',
  },
  dark: {
    bg: '#14171f',
    bgSoft: '#1c212c',
    border: '#303848',
    divider: '#2c3342',
    text: '#f3f4f8',
    textMuted: '#a7b0c2',
    textDim: '#7c8599',
    brandBg: '#232938',
    brandFg: '#f3f4f8',
    brandMarkBg: '#f3f4f8',
    brandMarkFg: '#14171f',
    unrankedTop: '#2b3240',
    unrankedBottom: '#1e2430',
    unrankedFg: '#a7b0c2',
    deltaUp: '#3fd17d',
    deltaDown: '#f87171',
  },
};

export function isValidCompanyId(id: string): boolean {
  return COMPANY_ID_PATTERN.test(id);
}

// Mirrors lib/tier.ts without runtime imports.
export function badgeTierFor(rank: number): BadgeTier {
  if (rank <= 20) return 'S';
  if (rank <= 50) return 'A';
  if (rank <= 100) return 'B';
  if (rank <= 200) return 'C';
  return 'D';
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function parseBadgeStyle(raw?: string | null): BadgeStyle {
  if (raw === 'flat' || raw === 'compact' || raw === 'editorial') return raw;
  return 'editorial';
}

export function parseBadgeTheme(raw?: string | null): BadgeTheme {
  if (raw === 'dark' || raw === 'light') return raw;
  return 'light';
}

export function parseBadgeShow(raw?: string | null): BadgeShow {
  if (raw === 'full' || raw === 'rank' || raw === 'aura' || raw === 'tier') return raw;
  return 'full';
}

export function parseBadgeDelta(raw?: string | null): boolean {
  return raw === '1' || raw === 'true';
}

export function resolveBadgeOptions(options?: BadgeOptions): ResolvedBadgeOptions {
  return {
    style: options?.style ?? 'editorial',
    theme: options?.theme ?? 'light',
    show: options?.show ?? 'full',
    delta: Boolean(options?.delta),
  };
}

export function parseBadgeOptions(
  params: URLSearchParams | Record<string, string | null | undefined>,
): ResolvedBadgeOptions {
  const get = (key: string): string | null | undefined =>
    params instanceof URLSearchParams ? params.get(key) : params[key];
  return {
    style: parseBadgeStyle(get('style')),
    theme: parseBadgeTheme(get('theme')),
    show: parseBadgeShow(get('show')),
    delta: parseBadgeDelta(get('delta')),
  };
}

/**
 * Deterministic text-width estimator calibrated for system sans & monospace fonts
 * across GitHub's camo proxy and librsvg. Returns a pixel-tight integer width
 * with a small safety margin so labels never clip.
 */
export function estimateTextWidth(
  text: string,
  fontSize: number,
  options?: { weight?: 'regular' | 'medium' | 'bold'; mono?: boolean },
): number {
  const mono = options?.mono ?? false;
  const weight = options?.weight ?? 'regular';
  const weightFactor = weight === 'bold' ? 1.055 : weight === 'medium' ? 1.02 : 1.0;

  let units = 0;
  for (const ch of text) {
    if (mono) {
      if (ch === '▲' || ch === '▼') {
        units += 0.82;
      } else if (ch === ' ') {
        units += 0.52;
      } else {
        units += 0.62;
      }
      continue;
    }

    if (ch === ' ') {
      units += 0.32;
    } else if ('iIl1|!.,:;\'`·'.includes(ch)) {
      units += 0.34;
    } else if ('ftjr()[]{}'.includes(ch)) {
      units += 0.42;
    } else if ('MWQO@%'.includes(ch)) {
      units += 0.88;
    } else if ('mw'.includes(ch)) {
      units += 0.82;
    } else if (ch === '▲' || ch === '▼') {
      units += 0.8;
    } else if (ch === '#') {
      units += 0.66;
    } else if (ch === '+' || ch === '-' || ch === '–' || ch === '—') {
      units += 0.58;
    } else if (ch >= '0' && ch <= '9') {
      units += 0.61;
    } else if (ch >= 'A' && ch <= 'Z') {
      units += 0.69;
    } else if (ch >= 'a' && ch <= 'z') {
      units += 0.56;
    } else {
      units += 0.64;
    }
  }

  return Math.ceil(units * fontSize * weightFactor) + 2;
}

interface FormattedDelta {
  text: string;
  direction: 'up' | 'down';
}

export function formatBadgeDelta(delta24h?: number | null): FormattedDelta | null {
  if (typeof delta24h !== 'number' || !Number.isFinite(delta24h)) return null;
  if (Math.abs(delta24h) <= 0.5) return null;
  const rounded = Math.round(delta24h);
  if (rounded === 0) return null;
  if (rounded > 0) {
    return { text: `▲ +${rounded}`, direction: 'up' };
  }
  return { text: `▼ -${Math.abs(rounded)}`, direction: 'down' };
}

function buildMetricSummary(
  data: BadgeCompanyData,
  show: BadgeShow,
  includeTierInText: boolean,
): string {
  if (data.rank === null) {
    return 'Unranked';
  }
  const tier = badgeTierFor(data.rank);
  const aura = Math.round(data.elo);
  switch (show) {
    case 'rank':
      return `#${data.rank}`;
    case 'aura':
      return `${aura} Aura`;
    case 'tier':
      return `${tier} Tier`;
    case 'full':
    default:
      return includeTierInText
        ? `${tier} · #${data.rank} · ${aura} Aura`
        : `#${data.rank} · ${aura} Aura`;
  }
}

function buildAriaLabel(
  data: BadgeCompanyData,
  opts: ResolvedBadgeOptions,
  delta: FormattedDelta | null,
): string {
  const name = data.name.trim() || 'Company';
  if (data.rank === null) {
    return `TierBoard: ${name} — Unranked`;
  }
  const metric = buildMetricSummary(data, opts.show, true);
  const deltaSuffix = delta ? ` (${delta.text})` : '';
  return `TierBoard: ${name} — ${metric}${deltaSuffix}`;
}

function renderEditorialBadge(
  data: BadgeCompanyData,
  opts: ResolvedBadgeOptions,
): string {
  const chrome = CHROME_PALETTE[opts.theme];
  const isRanked = data.rank !== null;
  const tier = isRanked ? badgeTierFor(data.rank!) : null;
  const finish = tier ? TIER_FINISH_HEX[tier] : null;
  const delta = opts.delta && isRanked ? formatBadgeDelta(data.delta24h) : null;

  const nameText = data.name.trim() || 'Company';
  const metricText = buildMetricSummary(data, opts.show, false);

  const height = 28;
  const chipX = 5;
  const chipY = 5;
  const chipSize = 18;

  const nameX = chipX + chipSize + 8;
  const nameWidth = estimateTextWidth(nameText, 12, { weight: 'bold' });

  const dividerX = nameX + nameWidth + 8;
  const metricX = dividerX + 9;
  const metricWidth = estimateTextWidth(metricText, 11.5, { weight: 'medium', mono: true });

  let cursorX = metricX + metricWidth;
  let deltaX = 0;
  if (delta) {
    deltaX = cursorX + 7;
    cursorX = deltaX + estimateTextWidth(delta.text, 10.5, { weight: 'bold', mono: true });
  }

  const width = Math.ceil(cursorX + 10);
  const aria = buildAriaLabel(data, opts, delta);

  const gradTop = finish ? finish.top : chrome.unrankedTop;
  const gradBottom = finish ? finish.bottom : chrome.unrankedBottom;
  const chipFg = finish ? finish.fg : chrome.unrankedFg;
  const chipGlyph = tier ?? '–';

  const deltaEl = delta
    ? `<text x="${deltaX}" y="18" fill="${delta.direction === 'up' ? chrome.deltaUp : chrome.deltaDown}" font-family="${MONO_FONT}" font-size="10.5" font-weight="600">${escapeXml(delta.text)}</text>`
    : '';

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(aria)}">`,
    `<title>${escapeXml(aria)}</title>`,
    `<defs>`,
    `<linearGradient id="tb-tier" x1="0" y1="0" x2="0" y2="1">`,
    `<stop offset="0%" stop-color="${gradTop}"/>`,
    `<stop offset="100%" stop-color="${gradBottom}"/>`,
    `</linearGradient>`,
    `</defs>`,
    `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="6" fill="${chrome.bg}" stroke="${chrome.border}"/>`,
    `<rect x="${chipX}" y="${chipY}" width="${chipSize}" height="${chipSize}" rx="4.5" fill="url(#tb-tier)"/>`,
    `<text x="${chipX + chipSize / 2}" y="17.8" text-anchor="middle" fill="${chipFg}" font-family="${MONO_FONT}" font-size="11" font-weight="700">${escapeXml(chipGlyph)}</text>`,
    `<text x="${nameX}" y="18" fill="${chrome.text}" font-family="${SANS_FONT}" font-size="12" font-weight="600">${escapeXml(nameText)}</text>`,
    `<line x1="${dividerX}" y1="6.5" x2="${dividerX}" y2="21.5" stroke="${chrome.divider}" stroke-width="1"/>`,
    `<text x="${metricX}" y="18" fill="${isRanked ? chrome.textMuted : chrome.textDim}" font-family="${MONO_FONT}" font-size="11.5" font-weight="500">${escapeXml(metricText)}</text>`,
    deltaEl,
    `</svg>`,
  ].join('');
}

function renderFlatBadge(
  data: BadgeCompanyData,
  opts: ResolvedBadgeOptions,
): string {
  const chrome = CHROME_PALETTE[opts.theme];
  const isRanked = data.rank !== null;
  const tier = isRanked ? badgeTierFor(data.rank!) : null;
  const finish = tier ? TIER_FINISH_HEX[tier] : null;
  const delta = opts.delta && isRanked ? formatBadgeDelta(data.delta24h) : null;

  const height = 20;
  const leftLabel = 'TierBoard';
  const leftTextWidth = estimateTextWidth(leftLabel, 11, { weight: 'bold' });
  const leftWidth = 8 + 7 + 5 + leftTextWidth + 6; // pad + diamond + gap + label + pad

  const nameText = data.name.trim() || 'Company';
  const metricText = buildMetricSummary(data, opts.show, true);
  const rightCore = `${nameText} · ${metricText}`;
  const rightCoreX = leftWidth + 8;
  const rightCoreWidth = estimateTextWidth(rightCore, 11, { weight: 'medium' });

  let rightEnd = rightCoreX + rightCoreWidth;
  let deltaX = 0;
  if (delta) {
    deltaX = rightEnd + 6;
    rightEnd = deltaX + estimateTextWidth(delta.text, 10, { weight: 'bold', mono: true });
  }

  const width = Math.ceil(rightEnd + 8);
  const rightWidth = width - leftWidth;
  const aria = buildAriaLabel(data, opts, delta);

  const accentStrip = finish
    ? `<rect x="${leftWidth}" y="0" width="2.5" height="${height}" fill="${finish.accent}"/>`
    : '';

  const deltaEl = delta
    ? `<text x="${deltaX}" y="13.8" fill="${delta.direction === 'up' ? chrome.deltaUp : chrome.deltaDown}" font-family="${MONO_FONT}" font-size="10" font-weight="600">${escapeXml(delta.text)}</text>`
    : '';

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(aria)}">`,
    `<title>${escapeXml(aria)}</title>`,
    `<defs>`,
    `<clipPath id="tb-flat-clip"><rect width="${width}" height="${height}" rx="3"/></clipPath>`,
    `</defs>`,
    `<g clip-path="url(#tb-flat-clip)">`,
    `<rect x="0" y="0" width="${leftWidth}" height="${height}" fill="${chrome.brandBg}"/>`,
    `<rect x="${leftWidth}" y="0" width="${rightWidth}" height="${height}" fill="${chrome.bgSoft}"/>`,
    accentStrip,
    `</g>`,
    `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="3" fill="none" stroke="${chrome.border}"/>`,
    `<rect x="8.5" y="7" width="5.6" height="5.6" rx="1" transform="rotate(45 11.3 9.8)" fill="${chrome.brandMarkBg}"/>`,
    `<text x="19" y="13.8" fill="${chrome.brandFg}" font-family="${SANS_FONT}" font-size="11" font-weight="600">${leftLabel}</text>`,
    `<text x="${rightCoreX}" y="13.8" fill="${isRanked ? chrome.text : chrome.textDim}" font-family="${SANS_FONT}" font-size="11" font-weight="500">${escapeXml(rightCore)}</text>`,
    deltaEl,
    `</svg>`,
  ].join('');
}

function renderCompactBadge(
  data: BadgeCompanyData,
  opts: ResolvedBadgeOptions,
): string {
  const chrome = CHROME_PALETTE[opts.theme];
  const isRanked = data.rank !== null;
  const tier = isRanked ? badgeTierFor(data.rank!) : null;
  const finish = tier ? TIER_FINISH_HEX[tier] : null;
  const delta = opts.delta && isRanked ? formatBadgeDelta(data.delta24h) : null;

  const height = 22;
  const metricText = isRanked
    ? opts.show === 'full'
      ? `#${data.rank} · ${tier} · ${Math.round(data.elo)} Aura`
      : buildMetricSummary(data, opts.show, false)
    : 'Unranked';

  const dotX = 9.5;
  const dotY = height / 2;
  const textX = 18;
  const textWidth = estimateTextWidth(metricText, 11, { weight: 'medium', mono: true });

  let cursorX = textX + textWidth;
  let deltaX = 0;
  if (delta) {
    deltaX = cursorX + 6;
    cursorX = deltaX + estimateTextWidth(delta.text, 10, { weight: 'bold', mono: true });
  }

  const width = Math.ceil(cursorX + 8);
  const aria = buildAriaLabel(data, opts, delta);

  const dotColor = finish ? finish.accent : chrome.textDim;
  const deltaEl = delta
    ? `<text x="${deltaX}" y="14.7" fill="${delta.direction === 'up' ? chrome.deltaUp : chrome.deltaDown}" font-family="${MONO_FONT}" font-size="10" font-weight="600">${escapeXml(delta.text)}</text>`
    : '';

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(aria)}">`,
    `<title>${escapeXml(aria)}</title>`,
    `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="5" fill="${chrome.bg}" stroke="${chrome.border}"/>`,
    `<circle cx="${dotX}" cy="${dotY}" r="3.2" fill="${dotColor}"/>`,
    `<text x="${textX}" y="14.7" fill="${isRanked ? chrome.text : chrome.textDim}" font-family="${MONO_FONT}" font-size="11" font-weight="500">${escapeXml(metricText)}</text>`,
    deltaEl,
    `</svg>`,
  ].join('');
}

export function renderPrestigeBadge(
  data: BadgeCompanyData,
  options?: BadgeOptions,
): string {
  const opts = resolveBadgeOptions(options);
  switch (opts.style) {
    case 'flat':
      return renderFlatBadge(data, opts);
    case 'compact':
      return renderCompactBadge(data, opts);
    case 'editorial':
    default:
      return renderEditorialBadge(data, opts);
  }
}

export function renderNotFoundBadge(options?: BadgeOptions): string {
  const opts = resolveBadgeOptions(options);
  const chrome = CHROME_PALETTE[opts.theme];
  const height = 20;
  const leftLabel = 'TierBoard';
  const rightLabel = 'not found';
  const leftWidth = 8 + 7 + 5 + estimateTextWidth(leftLabel, 11, { weight: 'bold' }) + 6;
  const rightWidth = 8 + estimateTextWidth(rightLabel, 11, { weight: 'medium', mono: true }) + 8;
  const width = leftWidth + rightWidth;
  const aria = 'TierBoard: company not found';

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(aria)}">`,
    `<title>${escapeXml(aria)}</title>`,
    `<defs>`,
    `<clipPath id="tb-404-clip"><rect width="${width}" height="${height}" rx="3"/></clipPath>`,
    `</defs>`,
    `<g clip-path="url(#tb-404-clip)">`,
    `<rect x="0" y="0" width="${leftWidth}" height="${height}" fill="${chrome.brandBg}"/>`,
    `<rect x="${leftWidth}" y="0" width="${rightWidth}" height="${height}" fill="${chrome.bgSoft}"/>`,
    `</g>`,
    `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="3" fill="none" stroke="${chrome.border}"/>`,
    `<rect x="8.5" y="7" width="5.6" height="5.6" rx="1" transform="rotate(45 11.3 9.8)" fill="${chrome.brandMarkBg}"/>`,
    `<text x="19" y="13.8" fill="${chrome.brandFg}" font-family="${SANS_FONT}" font-size="11" font-weight="600">${leftLabel}</text>`,
    `<text x="${leftWidth + 8}" y="13.8" fill="${chrome.textDim}" font-family="${MONO_FONT}" font-size="11" font-weight="500">${rightLabel}</text>`,
    `</svg>`,
  ].join('');
}

function normalizeOrigin(origin: string): string {
  return origin.replace(/\/+$/, '');
}

export function buildBadgeUrl(
  id: string,
  options?: BadgeOptions,
  origin: string = DEFAULT_SITE_ORIGIN,
): string {
  const opts = resolveBadgeOptions(options);
  const params = new URLSearchParams();
  if (opts.style !== 'editorial') params.set('style', opts.style);
  if (opts.theme !== 'light') params.set('theme', opts.theme);
  if (opts.show !== 'full') params.set('show', opts.show);
  if (opts.delta) params.set('delta', '1');
  const query = params.toString();
  const base = `${normalizeOrigin(origin)}/api/badge/${encodeURIComponent(id)}`;
  return query ? `${base}?${query}` : base;
}

export function buildCompanyUrl(
  id: string,
  origin: string = DEFAULT_SITE_ORIGIN,
): string {
  return `${normalizeOrigin(origin)}/company/${encodeURIComponent(id)}`;
}

export function buildMarkdownSnippet(
  company: { id: string; name: string },
  options?: BadgeOptions,
  origin: string = DEFAULT_SITE_ORIGIN,
): string {
  const badgeUrl = buildBadgeUrl(company.id, options, origin);
  const companyUrl = buildCompanyUrl(company.id, origin);
  const safeAlt = `${company.name} on TierBoard`.replace(/\[/g, '\\[').replace(/\]/g, '\\]');
  return `[![${safeAlt}](${badgeUrl})](${companyUrl})`;
}

export function buildHtmlSnippet(
  company: { id: string; name: string },
  options?: BadgeOptions,
  origin: string = DEFAULT_SITE_ORIGIN,
): string {
  const badgeUrl = buildBadgeUrl(company.id, options, origin);
  const companyUrl = buildCompanyUrl(company.id, origin);
  const alt = `${company.name} on TierBoard`;
  return `<a href="${escapeXml(companyUrl)}" target="_blank" rel="noopener noreferrer"><img src="${escapeXml(badgeUrl)}" alt="${escapeXml(alt)}" /></a>`;
}
