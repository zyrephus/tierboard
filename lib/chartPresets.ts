import type { RangeKey, SeriesPoint } from './chart';
import type { CompanyState } from './types';

export const PRESET_MAX_LINES = 6;
const VALID_RANGES: readonly RangeKey[] = ['1D', '1W', '3M', '1Y', 'ALL'];

export interface ChartPreset {
  id: string;
  label: string;
  sectorId?: string;
  limit: number;
  resolve: (companies: Record<string, CompanyState>) => string[];
}

function byAuraDesc(a: CompanyState, b: CompanyState): number {
  return b.elo - a.elo || a.id.localeCompare(b.id);
}

function resolveTopCompanies(
  companies: Record<string, CompanyState>,
  limit: number,
  sectorId?: string,
): string[] {
  const cap = Math.min(limit, PRESET_MAX_LINES);
  const all = Object.values(companies);
  const pool = sectorId ? all.filter(c => c.sectors.includes(sectorId)) : all;
  const ranked = pool.filter(c => c.games > 0).sort(byAuraDesc);
  if (ranked.length > 0) {
    return ranked.slice(0, cap).map(c => c.id);
  }
  // Graceful fallback when a sector has no ranked companies yet.
  return pool.slice().sort(byAuraDesc).slice(0, cap).map(c => c.id);
}

export const CHART_PRESETS: readonly ChartPreset[] = [
  {
    id: 'top-5',
    label: 'Top 5',
    limit: 5,
    resolve: companies => resolveTopCompanies(companies, 5),
  },
  {
    id: 'ai-frontier',
    label: 'AI Frontier',
    sectorId: 'ai',
    limit: PRESET_MAX_LINES,
    resolve: companies => resolveTopCompanies(companies, PRESET_MAX_LINES, 'ai'),
  },
  {
    id: 'quant',
    label: 'Quant',
    sectorId: 'quant',
    limit: PRESET_MAX_LINES,
    resolve: companies => resolveTopCompanies(companies, PRESET_MAX_LINES, 'quant'),
  },
  {
    id: 'big-tech',
    label: 'Big Tech',
    sectorId: 'bigtech',
    limit: PRESET_MAX_LINES,
    resolve: companies => resolveTopCompanies(companies, PRESET_MAX_LINES, 'bigtech'),
  },
  {
    id: 'dev-tools',
    label: 'Dev Tools',
    sectorId: 'devtools',
    limit: PRESET_MAX_LINES,
    resolve: companies => resolveTopCompanies(companies, PRESET_MAX_LINES, 'devtools'),
  },
  {
    id: 'fintech',
    label: 'Fintech',
    sectorId: 'fintech',
    limit: PRESET_MAX_LINES,
    resolve: companies => resolveTopCompanies(companies, PRESET_MAX_LINES, 'fintech'),
  },
];

export function findActivePresetId(
  selectedIds: readonly string[],
  companies: Record<string, CompanyState>,
): string | null {
  if (selectedIds.length === 0) return null;
  const selectedSet = new Set(selectedIds);
  for (const preset of CHART_PRESETS) {
    const resolved = preset.resolve(companies);
    if (resolved.length === 0 || resolved.length !== selectedSet.size) continue;
    if (resolved.every(id => selectedSet.has(id))) return preset.id;
  }
  return null;
}

export function computeWindowDelta(
  points: readonly SeriesPoint[],
  startTs: number,
): number | null {
  const inWindow = points
    .filter(p => p.t >= startTs)
    .sort((a, b) => a.t - b.t);
  if (inWindow.length < 2) return null;
  return inWindow[inWindow.length - 1].elo - inWindow[0].elo;
}

export function parseChartRange(param: string | null | undefined): RangeKey | null {
  if (!param) return null;
  const normalized = param.trim().toUpperCase();
  return (VALID_RANGES as readonly string[]).includes(normalized)
    ? (normalized as RangeKey)
    : null;
}

function buildChartQuery(ids: readonly string[], range: RangeKey): string {
  const cleanIds = Array.from(new Set(ids.map(id => id.trim()).filter(Boolean))).slice(
    0,
    PRESET_MAX_LINES,
  );
  const parts: string[] = [];
  if (cleanIds.length > 0) {
    parts.push(`company=${cleanIds.map(encodeURIComponent).join(',')}`);
  }
  parts.push(`range=${encodeURIComponent(range)}`);
  return parts.join('&');
}

export function buildChartRelativeUrl(ids: readonly string[], range: RangeKey): string {
  return `/chart?${buildChartQuery(ids, range)}`;
}

export function buildChartShareUrl(
  origin: string,
  ids: readonly string[],
  range: RangeKey,
): string {
  const base = origin.replace(/\/+$/, '');
  return `${base}${buildChartRelativeUrl(ids, range)}`;
}
