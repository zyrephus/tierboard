import type { CompanyState, Sector } from './types';
import type { Tier } from './tier';

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export interface CardTheme {
  hue: number;
  secondaryHue: number;
  accentRgb: [number, number, number];
  secondaryRgb: [number, number, number];
  backingPrimary: string;
  backingSecondary: string;
  backingBorder: string;
  accentCss: string;
  accentSoftCss: string;
  accentBorderCss: string;
  glowCss: string;
  /** Dark-toned CSS surface stops matching lib/cardShader.ts for zero-flash CSS<->WebGL parity. */
  surfacePrimaryCss: string;
  surfaceSecondaryCss: string;
  surfaceCornerCss: string;
}

export interface CardMetaRow {
  label: string;
  value: string;
  mono?: boolean;
}

export interface CardBoxStat {
  label: string;
  value: string;
}

// Primary OKLCH hue per sector (aligned with lib/data.ts)
const SECTOR_HUE: Record<string, number> = {
  ai: 290,
  quant: 145,
  bigtech: 250,
  unicorn: 60,
  startup: 25,
  public: 235,
  hardware: 200,
  crypto: 80,
  gaming: 175,
  media: 12,
  fintech: 152,
  defense: 220,
  devtools: 275,
  security: 215,
  social: 350,
  creative: 70,
  commerce: 132,
  travel: 232,
  education: 305,
};

// Primary OKLCH hue per tier (aligned with components/TierEmblem.tsx)
const TIER_HUE: Record<Tier, number> = {
  S: 18,   // rose-gold / coral
  A: 70,   // warm amber gold
  B: 265,  // royal indigo
  C: 160,  // emerald
  D: 245,  // cool slate
  F: 240,  // graphite
};

/**
 * Convert HSL (h in [0, 360], s in [0, 1], l in [0, 1]) to normalized RGB [0..1].
 * Used for deterministic shader accent uniforms without needing DOM color parsing.
 */
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = (((h % 360) + 360) % 360) / 360;
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [hue2rgb(hue + 1 / 3), hue2rgb(hue), hue2rgb(hue - 1 / 3)];
}

function mixShaderRgbCss(
  base: [number, number, number],
  tint: [number, number, number],
  tintScale: number,
  amount: number,
): string {
  const ch = (i: number) =>
    Math.round(Math.min(1, Math.max(0, base[i] * (1 - amount) + tint[i] * tintScale * amount)) * 255);
  return `rgb(${ch(0)} ${ch(1)} ${ch(2)})`;
}

/**
 * Resolve a collectible card's visual theme (backing card colors + WebGL foil RGB uniforms).
 * When `showTier` is false (e.g. on /vote), this strictly uses sector identity and NEVER
 * inspects rank/tier so pairwise voting stays completely unbiased.
 */
export function resolveCardTheme(options: {
  companyId: string;
  sectors: string[];
  showTier?: boolean;
  tier?: Tier | null;
  logoHue?: number | null;
  logoSecondaryHue?: number | null;
}): CardTheme {
  const primarySector = options.sectors[0];
  const sectorHue =
    (primarySector && SECTOR_HUE[primarySector] !== undefined
      ? SECTOR_HUE[primarySector]
      : hashStr(options.companyId) % 360);

  const useTierFinish = Boolean(options.showTier && options.tier);
  const baseHue = useTierFinish && options.tier ? TIER_HUE[options.tier] : sectorHue;
  const hasLogoHue = typeof options.logoHue === 'number' && Number.isFinite(options.logoHue);
  const hue = hasLogoHue ? ((options.logoHue! % 360) + 360) % 360 : baseHue;

  const secondarySector = options.sectors[1];
  const hasLogoSecondary =
    typeof options.logoSecondaryHue === 'number' && Number.isFinite(options.logoSecondaryHue);
  const secondaryHue = hasLogoSecondary
    ? ((options.logoSecondaryHue! % 360) + 360) % 360
    : hasLogoHue
      ? useTierFinish && options.tier
        ? TIER_HUE[options.tier]
        : (hue + 42) % 360
      : useTierFinish
        ? sectorHue
        : secondarySector && SECTOR_HUE[secondarySector] !== undefined
          ? SECTOR_HUE[secondarySector]
          : (hue + 48) % 360;

  const isMutedTier = !hasLogoHue && useTierFinish && (options.tier === 'D' || options.tier === 'F');
  const chromaScale = isMutedTier ? 0.35 : 1;

  // Approximate OKLCH hue -> HSL hue for Three.js WebGL pearl-foil RGB uniforms
  const sat = isMutedTier ? 0.18 : 0.68;
  const accentRgb = hslToRgb(hue, sat, 0.62);
  const secondaryRgb = hslToRgb(secondaryHue, isMutedTier ? 0.2 : 0.64, 0.66);

  return {
    hue,
    secondaryHue,
    accentRgb,
    secondaryRgb,
    // Restrained OKLCH pastel cardstock backing layers matching TierBoard's sector pills
    backingPrimary: `oklch(0.932 ${(0.046 * chromaScale).toFixed(3)} ${hue})`,
    backingSecondary: `oklch(0.958 ${(0.03 * chromaScale).toFixed(3)} ${secondaryHue})`,
    backingBorder: `oklch(0.82 ${(0.062 * chromaScale).toFixed(3)} ${hue} / 0.78)`,
    // Editorial light-mode ink & pastel surface tokens
    accentCss: `oklch(0.42 ${(0.145 * chromaScale).toFixed(3)} ${hue})`,
    accentSoftCss: `oklch(0.955 ${(0.038 * chromaScale).toFixed(3)} ${hue})`,
    accentBorderCss: `oklch(0.84 ${(0.068 * chromaScale).toFixed(3)} ${hue} / 0.85)`,
    glowCss: `oklch(0.64 ${(0.095 * chromaScale).toFixed(3)} ${hue} / 0.16)`,
    // Exact linear RGB parity with lib/cardShader.ts darkPrimary / darkSecondary / darkCorner
    surfacePrimaryCss: mixShaderRgbCss([0.09, 0.11, 0.16], accentRgb, 0.62, 0.78),
    surfaceSecondaryCss: mixShaderRgbCss([0.05, 0.07, 0.11], secondaryRgb, 0.44, 0.72),
    surfaceCornerCss: mixShaderRgbCss([0.04, 0.05, 0.09], accentRgb, 0.34, 0.68),
  };
}

/**
 * Format the 6 collectible spec rows shown on every company card:
 * Sector, Stage, Based, Founded, Employees, Valuation.
 */
export function buildCardMetadataRows(
  company: Pick<
    CompanyState,
    'sectors' | 'stage' | 'hqCity' | 'foundedYear' | 'employeeBand' | 'employeeCount' | 'valuation'
  >,
  sectors: Sector[],
): CardMetaRow[] {
  const sectorMap = new Map(sectors.map(s => [s.id, s.label]));
  const sectorLabels = company.sectors
    .map(id => sectorMap.get(id) ?? id)
    .filter(Boolean)
    .slice(0, 2);

  const employees =
    company.employeeBand ??
    (company.employeeCount != null ? company.employeeCount.toLocaleString('en-US') : '—');

  return [
    { label: 'Sector', value: sectorLabels.length > 0 ? sectorLabels.join(' · ') : '—' },
    { label: 'Stage', value: company.stage ?? '—' },
    { label: 'Based', value: company.hqCity ?? '—' },
    { label: 'Founded', value: company.foundedYear != null ? String(company.foundedYear) : '—', mono: true },
    { label: 'Employees', value: employees, mono: true },
    { label: 'Valuation', value: company.valuation ?? '—', mono: true },
  ];
}

/**
 * Compact 3-column trading-card box score (Valuation, Team, Stage).
 * Pairs with the artwork caption plate (HQ · Est. Year) and header badge (Sector or Tier)
 * so every company fact appears cleanly once with zero duplication.
 */
export function buildCardBoxScore(
  company: Pick<
    CompanyState,
    'valuation' | 'employeeBand' | 'employeeCount' | 'stage'
  >,
): CardBoxStat[] {
  const team =
    company.employeeBand ??
    (company.employeeCount != null ? company.employeeCount.toLocaleString('en-US') : '—');

  return [
    { label: 'Valuation', value: company.valuation ?? '—' },
    { label: 'Team', value: team },
    { label: 'Stage', value: company.stage ?? '—' },
  ];
}

/**
 * Single-line collector plate shown along the bottom edge of the holographic artwork window
 * (e.g. "SAN FRANCISCO · EST. 2015").
 */
export function buildCardOriginPlate(
  company: Pick<CompanyState, 'hqCity' | 'foundedYear'>,
): string {
  const parts: string[] = [];
  if (company.hqCity) parts.push(company.hqCity);
  if (company.foundedYear != null) parts.push(`Est. ${company.foundedYear}`);
  return parts.length > 0 ? parts.join(' · ') : 'Tech Index';
}
