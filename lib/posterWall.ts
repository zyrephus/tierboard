import type { Tier } from './tier';
import type { CompanyStage, CompanyState, Sector, WorkPolicy } from './types';

export const WALL_TIERS = ['S', 'A', 'B', 'C', 'D'] as const;
export type WallTier = (typeof WALL_TIERS)[number];

export type WallMode = 'spotlight' | 'filter';
export type WallDensity = 'compact' | 'balanced' | 'editorial';
export type PosterAspect = '16x9' | 'social' | 'print';
export type PosterTheme = 'grid' | 'paper';

export const COMPANY_STAGES: readonly CompanyStage[] = [
  'Public',
  'Late',
  'Growth',
  'Early',
  'Private',
  'Subsidiary',
] as const;

export const WORK_POLICIES: readonly WorkPolicy[] = [
  'In-Office',
  'Hybrid',
  'Remote',
] as const;

export interface WallFilter {
  sector: string;
  stage: string;
  workPolicy: string;
  query: string;
}

export interface WallViewState extends WallFilter {
  mode: WallMode;
  density: WallDensity;
  aspect: PosterAspect;
  theme: PosterTheme;
  showAura: boolean;
  showRanks: boolean;
}

export const DEFAULT_WALL_FILTER: WallFilter = {
  sector: 'all',
  stage: 'all',
  workPolicy: 'all',
  query: '',
};

export const DEFAULT_WALL_STATE: WallViewState = {
  ...DEFAULT_WALL_FILTER,
  mode: 'spotlight',
  density: 'balanced',
  aspect: '16x9',
  theme: 'grid',
  showAura: true,
  showRanks: true,
};

export interface PosterAspectSpec {
  id: PosterAspect;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
}

export const POSTER_ASPECTS: Record<PosterAspect, PosterAspectSpec> = {
  '16x9': {
    id: '16x9',
    label: '16:9 Widescreen',
    shortLabel: '16:9',
    width: 1920,
    height: 1080,
  },
  social: {
    id: 'social',
    label: 'Social Card',
    shortLabel: 'Social',
    width: 1200,
    height: 675,
  },
  print: {
    id: 'print',
    label: 'Editorial Print',
    shortLabel: 'Print',
    width: 1080,
    height: 1350,
  },
};

export interface TierMeta {
  tier: WallTier;
  label: string;
  rangeLabel: string;
  // Calibrated sRGB hex palette for exported SVG and Canvas 2D (no oklch()).
  gradStart: string;
  gradEnd: string;
  ink: string;
  subtleInk: string;
  rowTint: string;
  bandBorder: string;
}

export const TIER_META: Record<WallTier, TierMeta> = {
  S: {
    tier: 'S',
    label: 'Top 20',
    rangeLabel: '#1–20',
    gradStart: '#FDE3DF',
    gradEnd: '#F2998E',
    ink: '#6B1D17',
    subtleInk: '#8A332C',
    rowTint: '#FFF9F8',
    bandBorder: '#F3C4BE',
  },
  A: {
    tier: 'A',
    label: 'Ranks 21–50',
    rangeLabel: '#21–50',
    gradStart: '#FAF0D3',
    gradEnd: '#E5B769',
    ink: '#593A09',
    subtleInk: '#785216',
    rowTint: '#FFFDF7',
    bandBorder: '#ECDBAE',
  },
  B: {
    tier: 'B',
    label: 'Ranks 51–100',
    rangeLabel: '#51–100',
    gradStart: '#E4E8FA',
    gradEnd: '#9EB1F2',
    ink: '#1E2E6E',
    subtleInk: '#3A4B8A',
    rowTint: '#F9FAFF',
    bandBorder: '#CBD4F6',
  },
  C: {
    tier: 'C',
    label: 'Ranks 101–200',
    rangeLabel: '#101–200',
    gradStart: '#DCF3EA',
    gradEnd: '#87CEB3',
    ink: '#134A37',
    subtleInk: '#2D6652',
    rowTint: '#F7FCFA',
    bandBorder: '#BCE4D5',
  },
  D: {
    tier: 'D',
    label: 'Ranks 201+',
    rangeLabel: '#201+',
    gradStart: '#E8ECF0',
    gradEnd: '#BCC4CE',
    ink: '#343D48',
    subtleInk: '#525C68',
    rowTint: '#FAFBFD',
    bandBorder: '#D5DBE3',
  },
};

export const POSTER_PALETTE = {
  gridBg: '#FCFBFE',
  gridLine: '#F1EFF5',
  paperBg: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceSoft: '#F8F7FA',
  border: '#E6E4EB',
  borderStrong: '#D2CFD9',
  text: '#26242C',
  textMuted: '#6B6875',
  textDim: '#928F9C',
  accent: '#6E46C8',
  accentBg: '#F6F2FE',
  accentText: '#51319A',
  accentSoft: '#CFC2EE',
} as const;

export interface RankedWallCompany extends CompanyState {
  wallRank: number;
  wallTier: WallTier;
}

export interface TierGroup {
  tier: WallTier;
  label: string;
  rangeLabel: string;
  companies: RankedWallCompany[];
  minAura: number | null;
  maxAura: number | null;
}

export interface LensCompany {
  company: RankedWallCompany;
  matched: boolean;
  dimmed: boolean;
}

export interface LensTierGroup {
  tier: WallTier;
  label: string;
  rangeLabel: string;
  items: LensCompany[];
  totalInTier: number;
  matchedInTier: number;
  minAura: number | null;
  maxAura: number | null;
}

/**
 * Matches `tierFor(rank)` in `lib/tier.ts`:
 * S <= 20, A 21–50, B 51–100, C 101–200, D 201+.
 */
export function wallTierForRank(rank: number): WallTier {
  if (rank <= 20) return 'S';
  if (rank <= 50) return 'A';
  if (rank <= 100) return 'B';
  if (rank <= 200) return 'C';
  return 'D';
}

function normalizeToWallTier(tier: Tier): WallTier {
  return tier === 'F' ? 'D' : tier;
}

/**
 * Groups ranked companies (`games > 0`) into ordered S–D tiers sorted by Aura descending
 * with deterministic `id` tie-break. Unranked companies (`games === 0`) are excluded.
 */
export function groupCompaniesByTier(
  companies: readonly CompanyState[] | Record<string, CompanyState>,
  tierResolver: (rank: number) => Tier = wallTierForRank,
): TierGroup[] {
  const list = Array.isArray(companies) ? companies : Object.values(companies);
  const ranked = list
    .filter(c => c.games > 0)
    .sort((a, b) => {
      if (b.elo !== a.elo) return b.elo - a.elo;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

  const buckets: Record<WallTier, RankedWallCompany[]> = {
    S: [],
    A: [],
    B: [],
    C: [],
    D: [],
  };

  ranked.forEach((company, idx) => {
    const wallRank = idx + 1;
    const wallTier = normalizeToWallTier(tierResolver(wallRank));
    buckets[wallTier].push({
      ...company,
      rank: wallRank,
      wallRank,
      wallTier,
    });
  });

  return WALL_TIERS.map(tier => {
    const items = buckets[tier];
    const meta = TIER_META[tier];
    const maxAura = items.length > 0 ? Math.round(items[0].elo) : null;
    const minAura = items.length > 0 ? Math.round(items[items.length - 1].elo) : null;
    return {
      tier,
      label: meta.label,
      rangeLabel: meta.rangeLabel,
      companies: items,
      minAura,
      maxAura,
    };
  });
}

export function hasActiveWallFilter(filter: Partial<WallFilter> | undefined): boolean {
  if (!filter) return false;
  const sector = (filter.sector ?? 'all').trim();
  const stage = (filter.stage ?? 'all').trim();
  const workPolicy = (filter.workPolicy ?? 'all').trim();
  const query = (filter.query ?? '').trim();
  return (
    (sector !== '' && sector !== 'all') ||
    (stage !== '' && stage !== 'all') ||
    (workPolicy !== '' && workPolicy !== 'all') ||
    query.length > 0
  );
}

export function matchesWallFilter(
  company: Pick<CompanyState, 'id' | 'name' | 'tagline' | 'sectors' | 'stage' | 'workPolicy' | 'hqCity'>,
  filter: Partial<WallFilter>,
): boolean {
  const sector = (filter.sector ?? 'all').trim();
  if (sector && sector !== 'all' && !company.sectors.includes(sector)) {
    return false;
  }

  const stage = (filter.stage ?? 'all').trim();
  if (stage && stage !== 'all' && company.stage !== stage) {
    return false;
  }

  const workPolicy = (filter.workPolicy ?? 'all').trim();
  if (workPolicy && workPolicy !== 'all' && company.workPolicy !== workPolicy) {
    return false;
  }

  const query = (filter.query ?? '').trim().toLowerCase();
  if (query.length > 0) {
    const haystack = [
      company.name,
      company.id,
      company.tagline,
      company.hqCity ?? '',
    ]
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(query)) {
      return false;
    }
  }

  return true;
}

export function applyWallLens(
  groups: readonly TierGroup[],
  filter: Partial<WallFilter>,
  mode: WallMode,
): {
  groups: LensTierGroup[];
  totalRanked: number;
  matchedCount: number;
  visibleCount: number;
  dimmedCount: number;
  activeFilter: boolean;
} {
  const activeFilter = hasActiveWallFilter(filter);
  let totalRanked = 0;
  let matchedCount = 0;
  let visibleCount = 0;
  let dimmedCount = 0;

  const lensGroups: LensTierGroup[] = groups.map(group => {
    totalRanked += group.companies.length;
    const allItems: LensCompany[] = group.companies.map(company => {
      const matched = activeFilter ? matchesWallFilter(company, filter) : true;
      const dimmed = activeFilter && mode === 'spotlight' && !matched;
      if (matched) matchedCount += 1;
      if (dimmed) dimmedCount += 1;
      return { company, matched, dimmed };
    });

    const items =
      activeFilter && mode === 'filter'
        ? allItems.filter(item => item.matched)
        : allItems;

    visibleCount += items.length;

    const matchedInTier = allItems.reduce((acc, item) => acc + (item.matched ? 1 : 0), 0);
    const auraSource = activeFilter && mode === 'filter' ? items.map(i => i.company) : group.companies;
    const maxAura = auraSource.length > 0 ? Math.round(auraSource[0].elo) : null;
    const minAura = auraSource.length > 0 ? Math.round(auraSource[auraSource.length - 1].elo) : null;

    return {
      tier: group.tier,
      label: group.label,
      rangeLabel: group.rangeLabel,
      items,
      totalInTier: group.companies.length,
      matchedInTier,
      minAura,
      maxAura,
    };
  });

  return {
    groups: lensGroups,
    totalRanked,
    matchedCount,
    visibleCount,
    dimmedCount,
    activeFilter,
  };
}

export function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function hashCompanyId(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function posterMonogram(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9 ]/g, '').trim();
  if (!cleaned) return name.slice(0, 2).toUpperCase() || '?';
  const parts = cleaned.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = (((h % 360) + 360) % 360) / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const toChannel = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    let val = p;
    if (tt < 1 / 6) val = p + (q - p) * 6 * tt;
    else if (tt < 1 / 2) val = q;
    else if (tt < 2 / 3) val = p + (q - p) * (2 / 3 - tt) * 6;
    return Math.round(Math.max(0, Math.min(255, val * 255)))
      .toString(16)
      .padStart(2, '0');
  };
  return `#${toChannel(hue + 1 / 3)}${toChannel(hue)}${toChannel(hue - 1 / 3)}`;
}

/**
 * Deterministic sRGB hex monogram colors (CORS-safe, zero oklch()).
 */
export function posterMonogramPalette(id: string): {
  bg: string;
  fg: string;
  border: string;
} {
  const hue = hashCompanyId(id) % 360;
  return {
    bg: hslToHex(hue, 0.34, 0.92),
    fg: hslToHex(hue, 0.44, 0.3),
    border: hslToHex(hue, 0.28, 0.83),
  };
}

export function truncateLabel(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  if (maxChars <= 1) return text.slice(0, maxChars);
  return `${text.slice(0, maxChars - 1).trimEnd()}…`;
}

export interface PosterBuildOptions {
  aspect?: PosterAspect;
  theme?: PosterTheme;
  density?: WallDensity;
  mode?: WallMode;
  filter?: Partial<WallFilter>;
  showAura?: boolean;
  showRanks?: boolean;
  totalVotes?: number;
  sectors?: readonly Pick<Sector, 'id' | 'label'>[];
  title?: string;
  stamp?: string;
}

export interface PosterTileLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  company: RankedWallCompany;
  monogram: string;
  monogramColors: { bg: string; fg: string; border: string };
  matched: boolean;
  dimmed: boolean;
  highlighted: boolean;
  displayName: string;
  metaLine: string | null;
  secondaryLine: string | null;
}

export interface PosterBandLayout {
  tier: WallTier;
  meta: TierMeta;
  x: number;
  y: number;
  w: number;
  h: number;
  spineW: number;
  countLabel: string;
  auraRangeLabel: string;
  tiles: PosterTileLayout[];
  overflowCount: number;
  overflowBox: { x: number; y: number; w: number; h: number } | null;
  emptyLabel: string | null;
}

export interface PosterLayout {
  width: number;
  height: number;
  aspect: PosterAspectSpec;
  theme: PosterTheme;
  density: WallDensity;
  mode: WallMode;
  title: string;
  subtitle: string;
  lensBadge: string | null;
  statsText: string;
  stamp: string;
  headerHeight: number;
  footerY: number;
  padX: number;
  padY: number;
  bands: PosterBandLayout[];
}

export function describeActiveLens(
  filter: Partial<WallFilter> | undefined,
  mode: WallMode,
  sectors?: readonly Pick<Sector, 'id' | 'label'>[],
): string | null {
  if (!hasActiveWallFilter(filter)) return null;
  const parts: string[] = [];
  if (filter?.sector && filter.sector !== 'all') {
    const label = sectors?.find(s => s.id === filter.sector)?.label ?? filter.sector;
    parts.push(label);
  }
  if (filter?.stage && filter.stage !== 'all') {
    parts.push(filter.stage);
  }
  if (filter?.workPolicy && filter.workPolicy !== 'all') {
    parts.push(filter.workPolicy);
  }
  if (filter?.query && filter.query.trim().length > 0) {
    parts.push(`"${filter.query.trim()}"`);
  }
  const prefix = mode === 'spotlight' ? 'SPOTLIGHT' : 'FILTER';
  return `${prefix}: ${parts.join(' · ')}`;
}

/**
 * Pure deterministic layout engine shared by both `buildPosterSvg()` and Canvas 2D PNG export.
 */
export function computePosterLayout(
  groups: readonly TierGroup[],
  options: PosterBuildOptions = {},
): PosterLayout {
  const aspectId: PosterAspect = options.aspect ?? '16x9';
  const aspect = POSTER_ASPECTS[aspectId] ?? POSTER_ASPECTS['16x9'];
  const theme: PosterTheme = options.theme ?? 'grid';
  const density: WallDensity = options.density ?? 'balanced';
  const mode: WallMode = options.mode ?? 'spotlight';
  const filter: Partial<WallFilter> = options.filter ?? DEFAULT_WALL_FILTER;
  const showAura = options.showAura ?? true;
  const showRanks = options.showRanks ?? true;
  const totalVotes = options.totalVotes ?? 0;
  const title = options.title ?? 'Tier Poster Wall';
  const stamp = options.stamp ?? 'tierboard.xyz/wall';

  const sectorLabels = new Map((options.sectors ?? []).map(s => [s.id, s.label]));
  const lens = applyWallLens(groups, filter, mode);

  const width = aspect.width;
  const height = aspect.height;
  const scale = width / 1920;
  const padX = Math.round(48 * Math.max(0.66, scale));
  const padY = Math.round(36 * Math.max(0.7, scale));
  const headerHeight = Math.round(86 * Math.max(0.78, scale));
  const footerHeight = Math.round(40 * Math.max(0.8, scale));
  const bandGap = Math.round(12 * Math.max(0.75, scale));

  const contentW = width - padX * 2;
  const contentTop = padY + headerHeight;
  const contentBottom = height - padY - footerHeight;
  const availableH = Math.max(240, contentBottom - contentTop);
  const spineW = Math.round(aspectId === 'social' ? 116 : aspectId === 'print' ? 112 : 148);

  // Tile geometry calibrated per density & aspect
  const baseTileW =
    density === 'compact'
      ? aspectId === '16x9'
        ? 148
        : aspectId === 'social'
          ? 112
          : 128
      : density === 'editorial'
        ? aspectId === '16x9'
          ? 226
          : aspectId === 'social'
            ? 172
            : 198
        : aspectId === '16x9'
          ? 182
          : aspectId === 'social'
            ? 138
            : 158;

  const tileH =
    density === 'compact'
      ? Math.round(32 * Math.max(0.8, scale))
      : density === 'editorial'
        ? Math.round(54 * Math.max(0.8, scale))
        : Math.round(40 * Math.max(0.8, scale));

  const tileGapX = Math.round(8 * Math.max(0.75, scale));
  const tileGapY = Math.round(7 * Math.max(0.75, scale));
  const bandPadX = Math.round(14 * Math.max(0.75, scale));
  const bandPadY = Math.round(10 * Math.max(0.75, scale));

  const tileAreaW = Math.max(120, contentW - spineW - bandPadX * 2);
  const cols = Math.max(2, Math.floor((tileAreaW + tileGapX) / (baseTileW + tileGapX)));
  const tileW = Math.floor((tileAreaW - tileGapX * (cols - 1)) / cols);

  // Allocate vertical budget proportionally across the 5 bands while guaranteeing
  // empty bands stay compact and populated bands get generous room.
  const emptyMinH = Math.round(48 * Math.max(0.78, scale));
  const populatedMinH = Math.max(
    Math.round(72 * Math.max(0.78, scale)),
    tileH + bandPadY * 2,
  );
  const totalGaps = bandGap * (lens.groups.length - 1);
  const usableH = Math.max(200, availableH - totalGaps);

  const desiredHeights = lens.groups.map(g => {
    if (g.items.length === 0) return emptyMinH;
    const rowsNeeded = Math.ceil(g.items.length / cols);
    return Math.max(populatedMinH, rowsNeeded * tileH + Math.max(0, rowsNeeded - 1) * tileGapY + bandPadY * 2);
  });

  const populatedIndices = lens.groups
    .map((g, idx) => (g.items.length > 0 ? idx : -1))
    .filter(idx => idx >= 0);

  const bandHeights = new Array<number>(lens.groups.length).fill(emptyMinH);
  const emptyReserved = (lens.groups.length - populatedIndices.length) * emptyMinH;
  const remainingForPopulated = Math.max(
    populatedIndices.length * populatedMinH,
    usableH - emptyReserved,
  );

  if (populatedIndices.length === 0) {
    const even = Math.floor(usableH / lens.groups.length);
    for (let i = 0; i < lens.groups.length; i++) bandHeights[i] = even;
  } else {
    const desiredPopSum = populatedIndices.reduce((acc, idx) => acc + desiredHeights[idx], 0);
    let allocated = 0;
    populatedIndices.forEach((idx, pos) => {
      if (pos === populatedIndices.length - 1) {
        bandHeights[idx] = Math.max(populatedMinH, remainingForPopulated - allocated);
      } else {
        const share = Math.max(
          populatedMinH,
          Math.floor((desiredHeights[idx] / Math.max(1, desiredPopSum)) * remainingForPopulated),
        );
        bandHeights[idx] = share;
        allocated += share;
      }
    });
    // Normalize if rounding pushed sum past usableH
    const sum = bandHeights.reduce((a, b) => a + b, 0);
    if (sum > usableH && populatedIndices.length > 0) {
      let excess = sum - usableH;
      for (let i = populatedIndices.length - 1; i >= 0 && excess > 0; i--) {
        const idx = populatedIndices[i];
        const canTrim = Math.max(0, bandHeights[idx] - populatedMinH);
        const trim = Math.min(canTrim, excess);
        bandHeights[idx] -= trim;
        excess -= trim;
      }
    }
  }

  let cursorY = contentTop;
  const bands: PosterBandLayout[] = lens.groups.map((group, idx) => {
    const h = bandHeights[idx];
    const y = cursorY;
    cursorY += h + bandGap;

    const meta = TIER_META[group.tier];
    const auraRangeLabel =
      group.minAura !== null && group.maxAura !== null
        ? group.minAura === group.maxAura
          ? `${group.maxAura}`
          : `${group.minAura}–${group.maxAura}`
        : '—';

    const countLabel =
      lens.activeFilter && mode === 'spotlight'
        ? `${group.matchedInTier}/${group.totalInTier}`
        : `${group.items.length}`;

    const maxRows = Math.max(1, Math.floor((h - bandPadY * 2 + tileGapY) / (tileH + tileGapY)));
    const capacity = maxRows * cols;
    const hasOverflow = group.items.length > capacity;
    const renderCount = hasOverflow ? Math.max(0, capacity - 1) : group.items.length;
    const overflowCount = hasOverflow ? group.items.length - renderCount : 0;

    const maxNameChars =
      density === 'compact'
        ? aspectId === 'social'
          ? 12
          : 15
        : density === 'editorial'
          ? aspectId === 'social'
            ? 16
            : 21
          : aspectId === 'social'
            ? 14
            : 18;

    const tiles: PosterTileLayout[] = [];
    for (let i = 0; i < renderCount; i++) {
      const item = group.items[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const tx = padX + spineW + bandPadX + col * (tileW + tileGapX);
      const ty = y + bandPadY + row * (tileH + tileGapY);

      const metaParts: string[] = [];
      if (density !== 'compact') {
        if (showRanks) metaParts.push(`#${item.company.wallRank}`);
        if (showAura) metaParts.push(`${Math.round(item.company.elo)}`);
      }
      const metaLine = metaParts.length > 0 ? metaParts.join(' · ') : null;

      let secondaryLine: string | null = null;
      if (density === 'editorial') {
        const secId = item.company.sectors[0];
        const secLabel = secId ? sectorLabels.get(secId) ?? secId : null;
        const hq = item.company.hqCity ? truncateLabel(item.company.hqCity, 16) : null;
        const secParts = [secLabel, hq].filter(Boolean);
        secondaryLine = secParts.length > 0 ? secParts.join(' · ') : null;
      }

      tiles.push({
        x: tx,
        y: ty,
        w: tileW,
        h: tileH,
        company: item.company,
        monogram: posterMonogram(item.company.name),
        monogramColors: posterMonogramPalette(item.company.id),
        matched: item.matched,
        dimmed: item.dimmed,
        highlighted: lens.activeFilter && mode === 'spotlight' && item.matched,
        displayName: truncateLabel(item.company.name, maxNameChars),
        metaLine,
        secondaryLine,
      });
    }

    let overflowBox: { x: number; y: number; w: number; h: number } | null = null;
    if (hasOverflow) {
      const slot = renderCount;
      const col = slot % cols;
      const row = Math.floor(slot / cols);
      overflowBox = {
        x: padX + spineW + bandPadX + col * (tileW + tileGapX),
        y: y + bandPadY + row * (tileH + tileGapY),
        w: tileW,
        h: tileH,
      };
    }

    const emptyLabel =
      group.items.length === 0
        ? lens.activeFilter && mode === 'filter'
          ? 'No matching companies in tier'
          : `Unpopulated tier (${meta.rangeLabel})`
        : null;

    return {
      tier: group.tier,
      meta,
      x: padX,
      y,
      w: contentW,
      h,
      spineW,
      countLabel,
      auraRangeLabel,
      tiles,
      overflowCount,
      overflowBox,
      emptyLabel,
    };
  });

  const lensBadge = describeActiveLens(filter, mode, options.sectors);
  const subtitle = lens.activeFilter
    ? `${lens.matchedCount} matching of ${lens.totalRanked} ranked companies`
    : `${lens.totalRanked} ranked companies · S–D prestige bands`;
  const statsText = `${lens.totalRanked.toLocaleString('en-US')} RANKED · ${Math.round(totalVotes).toLocaleString('en-US')} VOTES`;

  return {
    width,
    height,
    aspect,
    theme,
    density,
    mode,
    title,
    subtitle,
    lensBadge,
    statsText,
    stamp,
    headerHeight,
    footerY: height - padY - Math.round(12 * Math.max(0.8, scale)),
    padX,
    padY,
    bands,
  };
}

/**
 * Generates a valid standalone XML/SVG poster string with calibrated sRGB hex colors
 * (zero oklch()) and XML-escaped text content.
 */
export function buildPosterSvg(
  groups: readonly TierGroup[],
  options: PosterBuildOptions = {},
): string {
  const layout = computePosterLayout(groups, options);
  const { width, height, theme, padX, padY } = layout;
  const scale = Math.max(0.68, width / 1920);
  const sansFont = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  const monoFont = "'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

  const bgColor = theme === 'grid' ? POSTER_PALETTE.gridBg : POSTER_PALETTE.paperBg;
  const gridStep = Math.round(48 * scale);

  const defsParts: string[] = [];
  if (theme === 'grid') {
    defsParts.push(
      `<pattern id="poster-grid" width="${gridStep}" height="${gridStep}" patternUnits="userSpaceOnUse">` +
        `<path d="M ${gridStep} 0 L 0 0 0 ${gridStep}" fill="none" stroke="${POSTER_PALETTE.gridLine}" stroke-width="1"/>` +
        `</pattern>`,
    );
  }
  for (const tier of WALL_TIERS) {
    const meta = TIER_META[tier];
    defsParts.push(
      `<linearGradient id="tier-grad-${tier}" x1="0" y1="0" x2="0" y2="1">` +
        `<stop offset="0%" stop-color="${meta.gradStart}"/>` +
        `<stop offset="100%" stop-color="${meta.gradEnd}"/>` +
        `</linearGradient>`,
    );
  }

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(layout.title)}">`,
  );
  parts.push(`<defs>${defsParts.join('')}</defs>`);

  // Canvas background
  parts.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="${bgColor}"/>`);
  if (theme === 'grid') {
    parts.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="url(#poster-grid)"/>`);
  }

  // Subtle outer archival frame border
  parts.push(
    `<rect x="12" y="12" width="${width - 24}" height="${height - 24}" rx="12" fill="none" stroke="${POSTER_PALETTE.border}" stroke-width="1"/>`,
  );

  // Header masthead
  const markSize = Math.round(28 * scale);
  const markY = padY + 4;
  parts.push(
    `<rect x="${padX}" y="${markY}" width="${markSize}" height="${markSize}" rx="6" fill="${POSTER_PALETTE.text}"/>`,
  );
  const diamondCenterX = padX + markSize / 2;
  const diamondCenterY = markY + markSize / 2;
  const diamondHalf = Math.round(markSize * 0.24);
  parts.push(
    `<polygon points="${diamondCenterX},${diamondCenterY - diamondHalf} ${diamondCenterX + diamondHalf},${diamondCenterY} ${diamondCenterX},${diamondCenterY + diamondHalf} ${diamondCenterX - diamondHalf},${diamondCenterY}" fill="${POSTER_PALETTE.gridBg}"/>`,
  );

  const titleX = padX + markSize + Math.round(14 * scale);
  const titleSize = Math.round(28 * scale);
  const subtitleSize = Math.round(13 * scale);
  parts.push(
    `<text x="${titleX}" y="${markY + Math.round(22 * scale)}" font-family="${sansFont}" font-size="${titleSize}" font-weight="600" fill="${POSTER_PALETTE.text}" letter-spacing="-0.02em">${escapeXml(layout.title)}</text>`,
  );
  parts.push(
    `<text x="${titleX}" y="${markY + Math.round(44 * scale)}" font-family="${monoFont}" font-size="${subtitleSize}" fill="${POSTER_PALETTE.textMuted}">${escapeXml(layout.subtitle)}</text>`,
  );

  // Right-side header stats + optional active lens badge
  const rightX = width - padX;
  parts.push(
    `<text x="${rightX}" y="${markY + Math.round(18 * scale)}" text-anchor="end" font-family="${monoFont}" font-size="${Math.round(12 * scale)}" font-weight="600" fill="${POSTER_PALETTE.text}" letter-spacing="0.06em">${escapeXml(layout.statsText)}</text>`,
  );
  if (layout.lensBadge) {
    const badgeFontSize = Math.round(11 * scale);
    const badgeText = layout.lensBadge;
    const estWidth = Math.min(440, Math.max(120, Math.round(badgeText.length * badgeFontSize * 0.65 + 24)));
    const badgeH = Math.round(24 * scale);
    const badgeX = rightX - estWidth;
    const badgeY = markY + Math.round(28 * scale);
    parts.push(
      `<rect x="${badgeX}" y="${badgeY}" width="${estWidth}" height="${badgeH}" rx="5" fill="${POSTER_PALETTE.accentBg}" stroke="${POSTER_PALETTE.accentSoft}" stroke-width="1"/>`,
    );
    parts.push(
      `<text x="${badgeX + estWidth / 2}" y="${badgeY + Math.round(badgeH * 0.68)}" text-anchor="middle" font-family="${monoFont}" font-size="${badgeFontSize}" font-weight="600" fill="${POSTER_PALETTE.accentText}">${escapeXml(badgeText)}</text>`,
    );
  } else {
    parts.push(
      `<text x="${rightX}" y="${markY + Math.round(42 * scale)}" text-anchor="end" font-family="${monoFont}" font-size="${Math.round(11 * scale)}" fill="${POSTER_PALETTE.textDim}">${escapeXml(`${layout.aspect.shortLabel} · ${layout.density.toUpperCase()}`)}</text>`,
    );
  }

  // Header divider
  const dividerY = padY + layout.headerHeight - Math.round(12 * scale);
  parts.push(
    `<line x1="${padX}" y1="${dividerY}" x2="${width - padX}" y2="${dividerY}" stroke="${POSTER_PALETTE.border}" stroke-width="1"/>`,
  );

  // Tier Bands
  for (const band of layout.bands) {
    const radius = 10;
    // Band container
    parts.push(
      `<rect x="${band.x}" y="${band.y}" width="${band.w}" height="${band.h}" rx="${radius}" fill="${POSTER_PALETTE.surface}" stroke="${POSTER_PALETTE.border}" stroke-width="1"/>`,
    );

    // Left-edge borderless gradient spine (rounded left corners)
    parts.push(
      `<path d="M ${band.x + radius} ${band.y} L ${band.x + band.spineW} ${band.y} L ${band.x + band.spineW} ${band.y + band.h} L ${band.x + radius} ${band.y + band.h} Q ${band.x} ${band.y + band.h} ${band.x} ${band.y + band.h - radius} L ${band.x} ${band.y + radius} Q ${band.x} ${band.y} ${band.x + radius} ${band.y} Z" fill="url(#tier-grad-${band.tier})"/>`,
    );

    const spineCenterX = band.x + band.spineW / 2;
    const compactSpine = band.h < 68;
    if (compactSpine) {
      parts.push(
        `<text x="${band.x + 18}" y="${band.y + Math.round(band.h * 0.64)}" font-family="${monoFont}" font-size="${Math.round(22 * scale)}" font-weight="700" fill="${band.meta.ink}">${band.tier}</text>`,
      );
      parts.push(
        `<text x="${band.x + band.spineW - 12}" y="${band.y + Math.round(band.h * 0.58)}" text-anchor="end" font-family="${monoFont}" font-size="${Math.round(10 * scale)}" font-weight="600" fill="${band.meta.subtleInk}">${escapeXml(band.countLabel)}</text>`,
      );
    } else {
      const midY = band.y + band.h / 2;
      const tierFontSize = Math.round(30 * scale);
      parts.push(
        `<text x="${spineCenterX}" y="${midY - Math.round(4 * scale)}" text-anchor="middle" font-family="${monoFont}" font-size="${tierFontSize}" font-weight="700" fill="${band.meta.ink}">${band.tier}</text>`,
      );
      parts.push(
        `<text x="${spineCenterX}" y="${midY + Math.round(15 * scale)}" text-anchor="middle" font-family="${monoFont}" font-size="${Math.round(10 * scale)}" font-weight="600" fill="${band.meta.subtleInk}">${escapeXml(`${band.countLabel} · ${band.meta.rangeLabel}`)}</text>`,
      );
      if (band.auraRangeLabel !== '—') {
        parts.push(
          `<text x="${spineCenterX}" y="${midY + Math.round(30 * scale)}" text-anchor="middle" font-family="${monoFont}" font-size="${Math.round(10 * scale)}" fill="${band.meta.subtleInk}">${escapeXml(band.auraRangeLabel)}</text>`,
        );
      }
    }

    // Empty tier text
    if (band.emptyLabel) {
      parts.push(
        `<text x="${band.x + band.spineW + 20}" y="${band.y + Math.round(band.h * 0.57)}" font-family="${monoFont}" font-size="${Math.round(11 * scale)}" fill="${POSTER_PALETTE.textDim}">${escapeXml(band.emptyLabel)}</text>`,
      );
    }

    // Company tiles
    for (const tile of band.tiles) {
      const opacityAttr = tile.dimmed ? ' opacity="0.18"' : '';
      const tileStroke = tile.highlighted ? POSTER_PALETTE.accent : POSTER_PALETTE.border;
      const tileStrokeW = tile.highlighted ? '1.5' : '1';
      const tileFill = tile.highlighted ? POSTER_PALETTE.accentBg : POSTER_PALETTE.surface;

      parts.push(`<g${opacityAttr}>`);
      parts.push(
        `<rect x="${tile.x}" y="${tile.y}" width="${tile.w}" height="${tile.h}" rx="7" fill="${tileFill}" stroke="${tileStroke}" stroke-width="${tileStrokeW}"/>`,
      );

      // Monogram chip
      const monoSize = Math.min(tile.h - 10, Math.round((layout.density === 'compact' ? 20 : 24) * scale));
      const monoX = tile.x + 7;
      const monoY = tile.y + Math.round((tile.h - monoSize) / 2);
      parts.push(
        `<rect x="${monoX}" y="${monoY}" width="${monoSize}" height="${monoSize}" rx="4" fill="${tile.monogramColors.bg}" stroke="${tile.monogramColors.border}" stroke-width="1"/>`,
      );
      parts.push(
        `<text x="${monoX + monoSize / 2}" y="${monoY + Math.round(monoSize * 0.68)}" text-anchor="middle" font-family="${monoFont}" font-size="${Math.max(8, Math.round(monoSize * 0.44))}" font-weight="600" fill="${tile.monogramColors.fg}">${escapeXml(tile.monogram)}</text>`,
      );

      const textX = monoX + monoSize + 7;
      const nameFontSize = Math.max(9, Math.round((layout.density === 'compact' ? 11.5 : 12.5) * scale));
      const metaFontSize = Math.max(8, Math.round(10 * scale));

      if (layout.density === 'compact') {
        parts.push(
          `<text x="${textX}" y="${tile.y + Math.round(tile.h * 0.63)}" font-family="${sansFont}" font-size="${nameFontSize}" font-weight="500" fill="${POSTER_PALETTE.text}">${escapeXml(tile.displayName)}</text>`,
        );
      } else if (layout.density === 'editorial') {
        const line1Y = tile.y + Math.round(tile.h * 0.37);
        const line2Y = tile.y + Math.round(tile.h * 0.62);
        const line3Y = tile.y + Math.round(tile.h * 0.85);
        parts.push(
          `<text x="${textX}" y="${line1Y}" font-family="${sansFont}" font-size="${nameFontSize}" font-weight="600" fill="${POSTER_PALETTE.text}">${escapeXml(tile.displayName)}</text>`,
        );
        if (tile.metaLine) {
          parts.push(
            `<text x="${textX}" y="${line2Y}" font-family="${monoFont}" font-size="${metaFontSize}" fill="${POSTER_PALETTE.textMuted}">${escapeXml(tile.metaLine)}</text>`,
          );
        }
        if (tile.secondaryLine) {
          parts.push(
            `<text x="${textX}" y="${line3Y}" font-family="${monoFont}" font-size="${Math.max(8, metaFontSize - 1)}" fill="${POSTER_PALETTE.textDim}">${escapeXml(tile.secondaryLine)}</text>`,
          );
        }
      } else {
        // Balanced
        const hasMeta = Boolean(tile.metaLine);
        const line1Y = hasMeta ? tile.y + Math.round(tile.h * 0.44) : tile.y + Math.round(tile.h * 0.62);
        parts.push(
          `<text x="${textX}" y="${line1Y}" font-family="${sansFont}" font-size="${nameFontSize}" font-weight="500" fill="${POSTER_PALETTE.text}">${escapeXml(tile.displayName)}</text>`,
        );
        if (tile.metaLine) {
          parts.push(
            `<text x="${textX}" y="${tile.y + Math.round(tile.h * 0.78)}" font-family="${monoFont}" font-size="${metaFontSize}" fill="${POSTER_PALETTE.textMuted}">${escapeXml(tile.metaLine)}</text>`,
          );
        }
      }

      parts.push('</g>');
    }

    // Overflow pill
    if (band.overflowCount > 0 && band.overflowBox) {
      const ob = band.overflowBox;
      parts.push(
        `<rect x="${ob.x}" y="${ob.y}" width="${ob.w}" height="${ob.h}" rx="7" fill="${POSTER_PALETTE.surfaceSoft}" stroke="${POSTER_PALETTE.borderStrong}" stroke-dasharray="3 3" stroke-width="1"/>`,
      );
      parts.push(
        `<text x="${ob.x + ob.w / 2}" y="${ob.y + Math.round(ob.h * 0.61)}" text-anchor="middle" font-family="${monoFont}" font-size="${Math.max(9, Math.round(11 * scale))}" font-weight="600" fill="${POSTER_PALETTE.textMuted}">${escapeXml(`+${band.overflowCount} more`)}</text>`,
      );
    }
  }

  // Footer stamp
  parts.push(
    `<text x="${padX}" y="${layout.footerY}" font-family="${monoFont}" font-size="${Math.round(12 * scale)}" font-weight="600" fill="${POSTER_PALETTE.text}">${escapeXml(layout.stamp)}</text>`,
  );
  parts.push(
    `<text x="${width - padX}" y="${layout.footerY}" text-anchor="end" font-family="${monoFont}" font-size="${Math.round(11 * scale)}" fill="${POSTER_PALETTE.textDim}">${escapeXml('Community Bradley-Terry Prestige Index · S <= 20 · A 21–50 · B 51–100 · C 101–200 · D 201+')}</text>`,
  );

  parts.push('</svg>');
  return parts.join('');
}

type ParamInput =
  | string
  | URLSearchParams
  | Readonly<Record<string, string | string[] | undefined>>;

function toSearchParams(input: ParamInput): URLSearchParams {
  if (input instanceof URLSearchParams) return input;
  if (typeof input === 'string') {
    const clean = input.startsWith('?') ? input.slice(1) : input;
    return new URLSearchParams(clean);
  }
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(input)) {
    if (typeof value === 'string') params.set(key, value);
    else if (Array.isArray(value) && typeof value[0] === 'string') params.set(key, value[0]);
  }
  return params;
}

function parseBoolParam(raw: string | null, fallback: boolean): boolean {
  if (raw === null) return fallback;
  const v = raw.toLowerCase();
  if (v === '0' || v === 'false' || v === 'no') return false;
  if (v === '1' || v === 'true' || v === 'yes') return true;
  return fallback;
}

export function encodeWallParams(state: Partial<WallViewState>): string {
  const merged: WallViewState = { ...DEFAULT_WALL_STATE, ...state };
  const params = new URLSearchParams();

  const hasFilter = hasActiveWallFilter(merged);
  if (merged.sector && merged.sector !== 'all') params.set('sector', merged.sector);
  if (merged.stage && merged.stage !== 'all') params.set('stage', merged.stage);
  if (merged.workPolicy && merged.workPolicy !== 'all') params.set('policy', merged.workPolicy);
  if (merged.query.trim()) params.set('q', merged.query.trim());

  if (hasFilter || merged.mode !== DEFAULT_WALL_STATE.mode) {
    params.set('mode', merged.mode);
  }
  if (merged.density !== DEFAULT_WALL_STATE.density) {
    params.set('density', merged.density);
  }
  if (merged.aspect !== DEFAULT_WALL_STATE.aspect) {
    params.set('aspect', merged.aspect);
  }
  if (merged.theme !== DEFAULT_WALL_STATE.theme) {
    params.set('theme', merged.theme);
  }
  if (merged.showAura !== DEFAULT_WALL_STATE.showAura) {
    params.set('aura', merged.showAura ? '1' : '0');
  }
  if (merged.showRanks !== DEFAULT_WALL_STATE.showRanks) {
    params.set('ranks', merged.showRanks ? '1' : '0');
  }

  return params.toString();
}

export function decodeWallParams(input: ParamInput): WallViewState {
  const params = toSearchParams(input);

  const sectorRaw = params.get('sector')?.trim();
  const stageRaw = params.get('stage')?.trim();
  const policyRaw = (params.get('policy') ?? params.get('workPolicy'))?.trim();
  const queryRaw = (params.get('q') ?? params.get('query'))?.trim() ?? '';

  const modeRaw = params.get('mode');
  const mode: WallMode = modeRaw === 'filter' || modeRaw === 'spotlight' ? modeRaw : DEFAULT_WALL_STATE.mode;

  const densityRaw = params.get('density');
  const density: WallDensity =
    densityRaw === 'compact' || densityRaw === 'balanced' || densityRaw === 'editorial'
      ? densityRaw
      : DEFAULT_WALL_STATE.density;

  const aspectRaw = params.get('aspect');
  const aspect: PosterAspect =
    aspectRaw === '16x9' || aspectRaw === 'social' || aspectRaw === 'print'
      ? aspectRaw
      : DEFAULT_WALL_STATE.aspect;

  const themeRaw = params.get('theme');
  const theme: PosterTheme =
    themeRaw === 'grid' || themeRaw === 'paper' ? themeRaw : DEFAULT_WALL_STATE.theme;

  const stage =
    stageRaw && (COMPANY_STAGES as readonly string[]).includes(stageRaw)
      ? stageRaw
      : DEFAULT_WALL_STATE.stage;

  const workPolicy =
    policyRaw && (WORK_POLICIES as readonly string[]).includes(policyRaw)
      ? policyRaw
      : DEFAULT_WALL_STATE.workPolicy;

  const showAura = parseBoolParam(params.get('aura') ?? params.get('showAura'), DEFAULT_WALL_STATE.showAura);
  const showRanks = parseBoolParam(params.get('ranks') ?? params.get('showRanks'), DEFAULT_WALL_STATE.showRanks);

  return {
    sector: sectorRaw || DEFAULT_WALL_STATE.sector,
    stage,
    workPolicy,
    query: queryRaw,
    mode,
    density,
    aspect,
    theme,
    showAura,
    showRanks,
  };
}
