import type { CompanyStage, CompanyState, EmployeeBand, WorkPolicy } from './types';
import type { Tier } from './tier';

export type ExportTier = 'S' | 'A' | 'B' | 'C' | 'D';

export const EXPORT_TIERS: readonly ExportTier[] = ['S', 'A', 'B', 'C', 'D'];

export const EXPORT_STAGES: readonly CompanyStage[] = [
  'Public',
  'Late',
  'Growth',
  'Early',
  'Private',
  'Subsidiary',
];

export const EXPORT_WORK_POLICIES: readonly WorkPolicy[] = [
  'Remote',
  'Hybrid',
  'In-Office',
];

export type ExportColumnId =
  | 'rank'
  | 'tier'
  | 'id'
  | 'name'
  | 'elo'
  | 'se'
  | 'delta24h'
  | 'games'
  | 'wins'
  | 'losses'
  | 'winPct'
  | 'stage'
  | 'hqCity'
  | 'foundedYear'
  | 'employeeBand'
  | 'employeeCount'
  | 'workPolicy'
  | 'valuation'
  | 'sectors'
  | 'website';

export type SortDir = 'asc' | 'desc';

export type ExportCellValue = string | number | string[] | null;

export interface ExportRow {
  rank: number | null;
  tier: Tier | null;
  id: string;
  name: string;
  elo: number;
  se: number | null;
  delta24h: number;
  games: number;
  wins: number;
  losses: number;
  winPct: number | null;
  stage: CompanyStage | null;
  hqCity: string | null;
  foundedYear: number | null;
  employeeBand: EmployeeBand | null;
  employeeCount: number | null;
  workPolicy: WorkPolicy | null;
  valuation: string | null;
  sectors: string[];
  website: string | null;
  logoUrl: string | null;
  tagline: string;
}

export interface ExportColumnDef {
  id: ExportColumnId;
  label: string;
  align: 'left' | 'right';
  defaultSelected: boolean;
  value: (row: ExportRow) => ExportCellValue;
}

export const EXPORT_COLUMNS: readonly ExportColumnDef[] = [
  { id: 'rank',          label: 'Rank',        align: 'right', defaultSelected: true,  value: r => r.rank },
  { id: 'tier',          label: 'Tier',        align: 'left',  defaultSelected: true,  value: r => r.tier },
  { id: 'id',            label: 'ID',          align: 'left',  defaultSelected: false, value: r => r.id },
  { id: 'name',          label: 'Company',     align: 'left',  defaultSelected: true,  value: r => r.name },
  { id: 'elo',           label: 'Aura',        align: 'right', defaultSelected: true,  value: r => r.elo },
  { id: 'se',            label: 'SE',          align: 'right', defaultSelected: false, value: r => r.se },
  { id: 'delta24h',      label: '24h',         align: 'right', defaultSelected: true,  value: r => r.delta24h },
  { id: 'games',         label: 'Games',       align: 'right', defaultSelected: false, value: r => r.games },
  { id: 'wins',          label: 'Wins',        align: 'right', defaultSelected: false, value: r => r.wins },
  { id: 'losses',        label: 'Losses',      align: 'right', defaultSelected: false, value: r => r.losses },
  { id: 'winPct',        label: 'Win %',       align: 'right', defaultSelected: false, value: r => r.winPct },
  { id: 'stage',         label: 'Stage',       align: 'left',  defaultSelected: true,  value: r => r.stage },
  { id: 'hqCity',        label: 'HQ',          align: 'left',  defaultSelected: true,  value: r => r.hqCity },
  { id: 'foundedYear',   label: 'Founded',     align: 'right', defaultSelected: false, value: r => r.foundedYear },
  { id: 'employeeBand',  label: 'Team',        align: 'left',  defaultSelected: false, value: r => r.employeeBand },
  { id: 'employeeCount', label: 'Employees',   align: 'right', defaultSelected: false, value: r => r.employeeCount },
  { id: 'workPolicy',    label: 'Work Policy', align: 'left',  defaultSelected: false, value: r => r.workPolicy },
  { id: 'valuation',     label: 'Valuation',   align: 'left',  defaultSelected: false, value: r => r.valuation },
  { id: 'sectors',       label: 'Sectors',     align: 'left',  defaultSelected: true,  value: r => r.sectors },
  { id: 'website',       label: 'Website',     align: 'left',  defaultSelected: false, value: r => r.website },
] as const;

const COLUMN_BY_ID = new Map<ExportColumnId, ExportColumnDef>(
  EXPORT_COLUMNS.map(col => [col.id, col]),
);

export const DEFAULT_EXPORT_COLUMNS: ExportColumnId[] = EXPORT_COLUMNS
  .filter(col => col.defaultSelected)
  .map(col => col.id);

export const MINIMAL_EXPORT_COLUMNS: ExportColumnId[] = ['rank', 'tier', 'name', 'elo'];

export const ALL_EXPORT_COLUMNS: ExportColumnId[] = EXPORT_COLUMNS.map(col => col.id);

export const DEFAULT_SORT_BY: ExportColumnId = 'elo';
export const DEFAULT_SORT_DIR: SortDir = 'desc';

export interface ExportFilterOptions {
  tiers?: ExportTier[];
  sectors?: string[];
  stages?: CompanyStage[];
  workPolicies?: WorkPolicy[];
  minGames?: number;
  query?: string;
  sortBy?: ExportColumnId;
  sortDir?: SortDir;
  /** Optional override (defaults to TierBoard's canonical tierFor cutoffs). */
  tierForFn?: (rank: number) => Tier;
}

export interface ExportUrlState {
  tiers: ExportTier[];
  sectors: string[];
  stages: CompanyStage[];
  workPolicies: WorkPolicy[];
  minGames: number;
  query: string;
  cols: ExportColumnId[];
  sortBy: ExportColumnId;
  sortDir: SortDir;
}

// Mirrors lib/tier.ts `tierFor` cutoffs so this pure module runs cleanly under
// both Node `--experimental-strip-types` and Next.js bundler without runtime
// `.ts` extension conflicts. Callers in React can also inject `tierFor` directly.
function defaultTierFor(rank: number): Tier {
  if (rank <= 20) return 'S';
  if (rank <= 50) return 'A';
  if (rank <= 100) return 'B';
  if (rank <= 200) return 'C';
  return 'D';
}

const TIER_ORDER: Record<Tier, number> = {
  S: 0,
  A: 1,
  B: 2,
  C: 3,
  D: 4,
  F: 5,
};

const EMPLOYEE_BAND_ORDER: Record<EmployeeBand, number> = {
  '<50': 0,
  '50–250': 1,
  '250–1k': 2,
  '1k–10k': 3,
  '10k+': 4,
};

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function resolveExportColumns(colIds: readonly ExportColumnId[]): ExportColumnDef[] {
  const seen = new Set<ExportColumnId>();
  const resolved: ExportColumnDef[] = [];
  for (const id of colIds) {
    if (seen.has(id)) continue;
    const def = COLUMN_BY_ID.get(id);
    if (def) {
      seen.add(id);
      resolved.push(def);
    }
  }
  return resolved;
}

/**
 * Filter and stably sort TierBoard companies into export-ready rows.
 * Canonical Aura ranks & tiers are computed across all ranked companies (`games > 0`)
 * before applying facet filters so each company retains its true board standing.
 */
export function filterAndSortRows(
  companies: Record<string, CompanyState> | readonly CompanyState[],
  options: ExportFilterOptions = {},
): ExportRow[] {
  const list = Array.isArray(companies) ? companies : Object.values(companies);
  const tierFn = options.tierForFn ?? defaultTierFor;

  // 1. Assign canonical rank & tier among ranked companies (games > 0).
  const rankedSorted = list
    .filter(c => c.games > 0)
    .sort((a, b) => {
      if (b.elo !== a.elo) return b.elo - a.elo;
      return compareIds(a.id, b.id);
    });

  const rankMap = new Map<string, { rank: number; tier: Tier }>();
  rankedSorted.forEach((c, idx) => {
    const rank = idx + 1;
    rankMap.set(c.id, { rank, tier: tierFn(rank) });
  });

  // 2. Materialize normalized ExportRow records.
  let rows: ExportRow[] = list.map(c => {
    const standing = rankMap.get(c.id);
    const decided = (c.wins ?? 0) + (c.losses ?? 0);
    const winPct = decided > 0 ? round1(((c.wins ?? 0) / decided) * 100) : null;
    const se = c.indexSe != null && Number.isFinite(c.indexSe) ? round1(c.indexSe) : null;

    return {
      rank: standing ? standing.rank : null,
      tier: standing ? standing.tier : null,
      id: c.id,
      name: c.name,
      elo: round1(c.elo),
      se,
      delta24h: round1(c.delta24h ?? 0),
      games: c.games ?? 0,
      wins: c.wins ?? 0,
      losses: c.losses ?? 0,
      winPct,
      stage: c.stage ?? null,
      hqCity: c.hqCity ?? null,
      foundedYear: c.foundedYear ?? null,
      employeeBand: c.employeeBand ?? null,
      employeeCount: c.employeeCount ?? null,
      workPolicy: c.workPolicy ?? null,
      valuation: c.valuation ?? null,
      sectors: [...(c.sectors ?? [])],
      website: c.websiteUrl ?? null,
      logoUrl: c.logoUrl ?? null,
      tagline: c.tagline ?? '',
    };
  });

  // 3. Apply multi-facet filters.
  const tiers = options.tiers ?? [];
  if (tiers.length > 0) {
    const tierSet = new Set<string>(tiers);
    rows = rows.filter(r => r.tier !== null && tierSet.has(r.tier));
  }

  const sectors = options.sectors ?? [];
  if (sectors.length > 0) {
    const sectorSet = new Set<string>(sectors);
    rows = rows.filter(r => r.sectors.some(s => sectorSet.has(s)));
  }

  const stages = options.stages ?? [];
  if (stages.length > 0) {
    const stageSet = new Set<CompanyStage>(stages);
    rows = rows.filter(r => r.stage !== null && stageSet.has(r.stage));
  }

  const workPolicies = options.workPolicies ?? [];
  if (workPolicies.length > 0) {
    const policySet = new Set<WorkPolicy>(workPolicies);
    rows = rows.filter(r => r.workPolicy !== null && policySet.has(r.workPolicy));
  }

  const minGames = options.minGames ?? 0;
  if (minGames > 0) {
    rows = rows.filter(r => r.games >= minGames);
  }

  const trimmedQuery = (options.query ?? '').trim().toLowerCase();
  if (trimmedQuery.length > 0) {
    rows = rows.filter(r => {
      if (r.name.toLowerCase().includes(trimmedQuery)) return true;
      if (r.id.toLowerCase().includes(trimmedQuery)) return true;
      if (r.tagline.toLowerCase().includes(trimmedQuery)) return true;
      if (r.hqCity && r.hqCity.toLowerCase().includes(trimmedQuery)) return true;
      if (r.stage && r.stage.toLowerCase().includes(trimmedQuery)) return true;
      if (r.valuation && r.valuation.toLowerCase().includes(trimmedQuery)) return true;
      if (r.sectors.some(s => s.toLowerCase().includes(trimmedQuery))) return true;
      return false;
    });
  }

  // 4. Stable sort pushing nulls last with deterministic id tie-break.
  const sortBy = options.sortBy && COLUMN_BY_ID.has(options.sortBy)
    ? options.sortBy
    : DEFAULT_SORT_BY;
  const sortDir: SortDir = options.sortDir ?? DEFAULT_SORT_DIR;
  const col = COLUMN_BY_ID.get(sortBy)!;
  const dirMult = sortDir === 'asc' ? 1 : -1;

  rows.sort((a, b) => {
    const av = col.value(a);
    const bv = col.value(b);
    const aNull = isNullLike(av);
    const bNull = isNullLike(bv);

    if (aNull && bNull) return compareIds(a.id, b.id);
    if (aNull) return 1;
    if (bNull) return -1;

    let cmp = 0;
    if (sortBy === 'tier') {
      cmp = (TIER_ORDER[av as Tier] ?? 99) - (TIER_ORDER[bv as Tier] ?? 99);
    } else if (sortBy === 'employeeBand') {
      cmp =
        (EMPLOYEE_BAND_ORDER[av as EmployeeBand] ?? 99) -
        (EMPLOYEE_BAND_ORDER[bv as EmployeeBand] ?? 99);
    } else if (typeof av === 'number' && typeof bv === 'number') {
      cmp = av - bv;
    } else if (Array.isArray(av) && Array.isArray(bv)) {
      const sa = av.join(', ').toLowerCase();
      const sb = bv.join(', ').toLowerCase();
      cmp = sa < sb ? -1 : sa > sb ? 1 : 0;
    } else {
      const sa = String(av).toLowerCase();
      const sb = String(bv).toLowerCase();
      cmp = sa < sb ? -1 : sa > sb ? 1 : 0;
    }

    if (cmp !== 0) return cmp * dirMult;
    return compareIds(a.id, b.id);
  });

  return rows;
}

function isNullLike(val: ExportCellValue): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'number' && Number.isNaN(val)) return true;
  if (Array.isArray(val) && val.length === 0) return true;
  return false;
}

function cellToPlainText(val: ExportCellValue, emptyFallback: string): string {
  if (isNullLike(val)) return emptyFallback;
  if (Array.isArray(val)) return val.join(', ');
  return String(val);
}

function quoteCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Strict RFC 4180 CSV serializer (CRLF line endings, quotes fields containing
 * commas, double quotes, or CR/LF, and doubles embedded double quotes).
 */
export function toCsv(rows: readonly ExportRow[], colIds: readonly ExportColumnId[]): string {
  const cols = resolveExportColumns(colIds);
  if (cols.length === 0) return '';
  const header = cols.map(c => quoteCsvField(c.label)).join(',');
  if (rows.length === 0) return header;
  const lines = rows.map(row =>
    cols.map(c => quoteCsvField(cellToPlainText(c.value(row), ''))).join(','),
  );
  return [header, ...lines].join('\r\n');
}

function sanitizeTsvField(value: string): string {
  return value.replace(/[\t\r\n]+/g, ' ');
}

/**
 * Tab-separated serializer with embedded tabs and newlines flattened to spaces
 * for clean paste directly into Google Sheets or Excel.
 */
export function toTsv(rows: readonly ExportRow[], colIds: readonly ExportColumnId[]): string {
  const cols = resolveExportColumns(colIds);
  if (cols.length === 0) return '';
  const header = cols.map(c => sanitizeTsvField(c.label)).join('\t');
  if (rows.length === 0) return header;
  const lines = rows.map(row =>
    cols.map(c => sanitizeTsvField(cellToPlainText(c.value(row), ''))).join('\t'),
  );
  return [header, ...lines].join('\n');
}

function escapeMarkdownCell(value: string): string {
  return value.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
}

/**
 * GitHub-Flavored Markdown table serializer.
 * Escapes `|` as `\|`, renders null/empty cells as `—`, and right-aligns
 * numeric columns with `---:`.
 */
export function toMarkdownTable(
  rows: readonly ExportRow[],
  colIds: readonly ExportColumnId[],
): string {
  const cols = resolveExportColumns(colIds);
  if (cols.length === 0) return '';
  const header = `| ${cols.map(c => escapeMarkdownCell(c.label)).join(' | ')} |`;
  const divider = `| ${cols.map(c => (c.align === 'right' ? '---:' : '---')).join(' | ')} |`;
  if (rows.length === 0) return `${header}\n${divider}`;
  const body = rows.map(row =>
    `| ${cols.map(c => escapeMarkdownCell(cellToPlainText(c.value(row), '—'))).join(' | ')} |`,
  );
  return [header, divider, ...body].join('\n');
}

function pickRowObject(
  row: ExportRow,
  cols: readonly ExportColumnDef[],
): Record<string, ExportCellValue> {
  const obj: Record<string, ExportCellValue> = {};
  for (const col of cols) {
    const v = col.value(row);
    obj[col.id] = Array.isArray(v) ? [...v] : v;
  }
  return obj;
}

/**
 * Pretty-printed JSON array containing only the selected columns in order.
 */
export function toJson(rows: readonly ExportRow[], colIds: readonly ExportColumnId[]): string {
  const cols = resolveExportColumns(colIds);
  const data = rows.map(row => pickRowObject(row, cols));
  return JSON.stringify(data, null, 2);
}

/**
 * Newline-delimited JSON (NDJSON) containing one typed JSON object per row.
 */
export function toNdjson(rows: readonly ExportRow[], colIds: readonly ExportColumnId[]): string {
  if (rows.length === 0) return '';
  const cols = resolveExportColumns(colIds);
  return rows.map(row => JSON.stringify(pickRowObject(row, cols))).join('\n');
}

/**
 * Exact UTF-8 byte length of a string using TextEncoder.
 */
export function estimateBytes(str: string): number {
  return new TextEncoder().encode(str).byteLength;
}

/**
 * Human-readable byte size string (e.g. `420 B`, `1.8 KB`, `1.24 MB`).
 */
export function formatBytes(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1024) return `${Math.round(safe)} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  return `${(safe / (1024 * 1024)).toFixed(2)} MB`;
}

function arraysEqual<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function uniqueValid<T extends string>(
  raw: string | null,
  allowed: readonly T[],
): T[] {
  if (!raw) return [];
  const allowedSet = new Set<string>(allowed);
  const out: T[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed || seen.has(trimmed) || !allowedSet.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed as T);
  }
  return out;
}

function uniqueStrings(raw: string | null): string[] {
  if (!raw) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

/**
 * Encode Dataset Studio state into a compact, readable URL query string
 * (without leading `?`). Defaults are omitted for clean permalinks.
 *
 * Example: `tier=S,A&sector=ai&policy=Remote&cols=rank,tier,name,elo,stage,hqCity&sort=elo:desc`
 */
export function encodeExportParams(state: Partial<ExportUrlState>): string {
  const parts: string[] = [];

  const tiers = (state.tiers ?? []).filter((t): t is ExportTier =>
    (EXPORT_TIERS as readonly string[]).includes(t),
  );
  if (tiers.length > 0) {
    parts.push(`tier=${Array.from(new Set(tiers)).map(encodeURIComponent).join(',')}`);
  }

  const sectors = (state.sectors ?? []).map(s => s.trim()).filter(Boolean);
  if (sectors.length > 0) {
    parts.push(`sector=${Array.from(new Set(sectors)).map(encodeURIComponent).join(',')}`);
  }

  const stages = (state.stages ?? []).filter((s): s is CompanyStage =>
    (EXPORT_STAGES as readonly string[]).includes(s),
  );
  if (stages.length > 0) {
    parts.push(`stage=${Array.from(new Set(stages)).map(encodeURIComponent).join(',')}`);
  }

  const policies = (state.workPolicies ?? []).filter((p): p is WorkPolicy =>
    (EXPORT_WORK_POLICIES as readonly string[]).includes(p),
  );
  if (policies.length > 0) {
    parts.push(`policy=${Array.from(new Set(policies)).map(encodeURIComponent).join(',')}`);
  }

  const minGames = Math.max(0, Math.floor(state.minGames ?? 0));
  if (minGames > 0) {
    parts.push(`minGames=${minGames}`);
  }

  const query = (state.query ?? '').trim();
  if (query.length > 0) {
    parts.push(`q=${encodeURIComponent(query)}`);
  }

  const cols = state.cols ? resolveExportColumns(state.cols).map(c => c.id) : DEFAULT_EXPORT_COLUMNS;
  if (cols.length > 0 && !arraysEqual(cols, DEFAULT_EXPORT_COLUMNS)) {
    parts.push(`cols=${cols.join(',')}`);
  }

  const sortBy = state.sortBy && COLUMN_BY_ID.has(state.sortBy)
    ? state.sortBy
    : DEFAULT_SORT_BY;
  const sortDir: SortDir = state.sortDir === 'asc' || state.sortDir === 'desc'
    ? state.sortDir
    : DEFAULT_SORT_DIR;
  if (sortBy !== DEFAULT_SORT_BY || sortDir !== DEFAULT_SORT_DIR) {
    parts.push(`sort=${sortBy}:${sortDir}`);
  }

  return parts.join('&');
}

/**
 * Decode a URL query string (with or without leading `?`) or URLSearchParams
 * back into a validated Dataset Studio state object.
 */
export function decodeExportParams(input: string | URLSearchParams): ExportUrlState {
  const params = typeof input === 'string'
    ? new URLSearchParams(input.startsWith('?') ? input.slice(1) : input)
    : input;

  const tiers = uniqueValid(params.get('tier'), EXPORT_TIERS);
  const sectors = uniqueStrings(params.get('sector'));
  const stages = uniqueValid(params.get('stage'), EXPORT_STAGES);
  const workPolicies = uniqueValid(params.get('policy'), EXPORT_WORK_POLICIES);

  const rawMinGames = params.get('minGames');
  const parsedMinGames = rawMinGames != null ? Number.parseInt(rawMinGames, 10) : 0;
  const minGames = Number.isFinite(parsedMinGames) && parsedMinGames > 0 ? parsedMinGames : 0;

  const query = (params.get('q') ?? '').trim();

  const validColIds = EXPORT_COLUMNS.map(c => c.id);
  const parsedCols = uniqueValid(params.get('cols'), validColIds);
  const cols = parsedCols.length > 0 ? parsedCols : [...DEFAULT_EXPORT_COLUMNS];

  let sortBy: ExportColumnId = DEFAULT_SORT_BY;
  let sortDir: SortDir = DEFAULT_SORT_DIR;
  const rawSort = params.get('sort');
  if (rawSort) {
    const [colPart, dirPart] = rawSort.split(':');
    if (colPart && COLUMN_BY_ID.has(colPart as ExportColumnId)) {
      sortBy = colPart as ExportColumnId;
      if (dirPart === 'asc' || dirPart === 'desc') {
        sortDir = dirPart;
      }
    }
  }

  return {
    tiers,
    sectors,
    stages,
    workPolicies,
    minGames,
    query,
    cols,
    sortBy,
    sortDir,
  };
}
