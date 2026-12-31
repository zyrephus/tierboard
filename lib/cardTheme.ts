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
  glowCss: string;
}

export interface CardMetaRow {
  label: string;
  value: string;
  mono?: boolean;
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
}): CardTheme {
  const primarySector = options.sectors[0];
  const sectorHue =
    (primarySector && SECTOR_HUE[primarySector] !== undefined
      ? SECTOR_HUE[primarySector]
      : hashStr(options.companyId) % 360);

  const useTierFinish = Boolean(options.showTier && options.tier);
  const hue = useTierFinish && options.tier ? TIER_HUE[options.tier] : sectorHue;

  const secondarySector = options.sectors[1];
  const secondaryHue = useTierFinish
    ? sectorHue
    : secondarySector && SECTOR_HUE[secondarySector] !== undefined
      ? SECTOR_HUE[secondarySector]
      : (hue + 48) % 360;

  const isMutedTier = useTierFinish && (options.tier === 'D' || options.tier === 'F');
  const chromaScale = isMutedTier ? 0.35 : 1;

  // Approximate OKLCH hue -> HSL hue for Three.js WebGL RGB uniforms
  const sat = isMutedTier ? 0.16 : 0.72;
  const accentRgb = hslToRgb(hue, sat, 0.62);
  const secondaryRgb = hslToRgb(secondaryHue, isMutedTier ? 0.22 : 0.68, 0.58);

  return {
    hue,
    secondaryHue,
    accentRgb,
    secondaryRgb,
    backingPrimary: `oklch(0.76 ${(0.11 * chromaScale).toFixed(3)} ${hue})`,
    backingSecondary: `oklch(0.84 ${(0.075 * chromaScale).toFixed(3)} ${secondaryHue})`,
    backingBorder: `oklch(0.62 ${(0.12 * chromaScale).toFixed(3)} ${hue} / 0.55)`,
    accentCss: `oklch(0.78 ${(0.14 * chromaScale).toFixed(3)} ${hue})`,
    accentSoftCss: `oklch(0.65 ${(0.13 * chromaScale).toFixed(3)} ${hue} / 0.18)`,
    glowCss: `oklch(0.58 ${(0.16 * chromaScale).toFixed(3)} ${hue} / 0.26)`,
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
