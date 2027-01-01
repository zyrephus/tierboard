import { createHash } from 'node:crypto';
import type {
  CompanyStage,
  EmployeeBand,
  MacroRegion,
  WorkPolicy,
} from './types';

export const API_V1_VERSION = 'v1' as const;
export const API_V1_HEADER_VERSION = '1' as const;
export const API_V1_MODEL = 'bradley-terry' as const;
export const API_V1_INDEX_SCALE = 120;
export const API_V1_RECENCY_HALF_LIFE_DAYS = 30;
export const API_V1_DEFAULT_LIMIT = 50;
export const API_V1_MIN_LIMIT = 1;
export const API_V1_MAX_LIMIT = 500;
export const API_V1_CACHE_CONTROL = 'public, s-maxage=60, stale-while-revalidate=300';

export const API_V1_CORS_HEADERS: Readonly<Record<string, string>> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, If-None-Match',
  'X-TierBoard-API-Version': API_V1_HEADER_VERSION,
};

export const VALID_TIERS = ['S', 'A', 'B', 'C', 'D'] as const;
export type ApiTier = (typeof VALID_TIERS)[number];

export const VALID_SORTS = ['rank', 'aura', 'delta24h', 'votes', 'name'] as const;
export type RankingsSort = (typeof VALID_SORTS)[number];

export const VALID_STAGES: readonly CompanyStage[] = [
  'Public',
  'Late',
  'Growth',
  'Early',
  'Private',
  'Subsidiary',
];

export const VALID_POLICIES: readonly WorkPolicy[] = [
  'In-Office',
  'Hybrid',
  'Remote',
];

export const COMPANY_ID_REGEX = /^[a-z0-9_-]{1,80}$/;
const SECTOR_SLUG_REGEX = /^[a-z0-9_-]{1,40}$/;
const SITE_ORIGIN = 'https://tierboard.xyz';

/**
 * Raw Supabase row shape for `companies`.
 * Extra internal fields (e.g. raw `strength`, `starting_elo`) may exist in DB
 * rows but are intentionally excluded from the allowlisted public DTO.
 */
export interface RawCompanyRow {
  id: string;
  name: string;
  tagline: string;
  elo: number | string;
  votes: number | string;
  wins: number | string;
  losses: number | string;
  delta_24h: number | string;
  games: number | string | null;
  index_se?: number | string | null;
  logo_url?: string | null;
  website_url?: string | null;
  stage?: CompanyStage | null;
  hq_city?: string | null;
  founded_year?: number | null;
  employee_band?: EmployeeBand | null;
  valuation?: string | null;
  work_policy?: WorkPolicy | null;
  core_focus?: string[] | null;
  description?: string | null;
  funding_summary?: string | null;
  company_sectors?: { sector_id: string }[] | null;
  // Explicitly tolerated as unknown so callers passing wider DB objects never leak them
  [key: string]: unknown;
}

export interface RawOfficeRow {
  city: string;
  region?: string | null;
  macro_region?: MacroRegion | null;
  country?: string | null;
  is_hq?: boolean | null;
  [key: string]: unknown;
}

export interface PublicCompanyDto {
  id: string;
  name: string;
  tagline: string;
  rank: number | null;
  tier: ApiTier | null;
  aura: number;
  indexSe: number | null;
  delta24h: number;
  votes: number;
  wins: number;
  losses: number;
  games: number;
  ranked: boolean;
  sectors: string[];
  stage: CompanyStage | null;
  hqCity: string | null;
  foundedYear: number | null;
  employeeBand: EmployeeBand | null;
  valuation: string | null;
  workPolicy: WorkPolicy | null;
  coreFocus: string[];
  description: string | null;
  fundingSummary: string | null;
  logoUrl: string | null;
  websiteUrl: string | null;
  url: string;
}

export interface PublicOfficeDto {
  city: string;
  region: string | null;
  macroRegion: MacroRegion | null;
  country: string | null;
  isHq: boolean;
}

export interface PublicSectorStandingDto {
  sectorId: string;
  rank: number;
  total: number;
}

export interface PublicPeerDto {
  id: string;
  name: string;
  rank: number | null;
  tier: ApiTier | null;
  aura: number;
  winProbability: number;
}

export interface PublicCompanyDetailDto extends PublicCompanyDto {
  sectorStandings: PublicSectorStandingDto[];
  expectedWinVsField: number | null;
  closestPeers: PublicPeerDto[];
  offices: PublicOfficeDto[];
}

export interface ApiV1ErrorBody {
  error: {
    code: string;
    parameter?: string;
    message: string;
  };
}

export interface RankingsQuery {
  sector: string | null;
  stage: CompanyStage | null;
  policy: WorkPolicy | null;
  tier: ApiTier | null;
  ranked: boolean;
  q: string | null;
  sort: RankingsSort;
  limit: number;
  offset: number;
}

export type ParseQueryResult =
  | { ok: true; query: RankingsQuery }
  | { ok: false; status: 400; body: ApiV1ErrorBody };

export interface RankingsMeta {
  version: typeof API_V1_VERSION;
  model: typeof API_V1_MODEL;
  indexScale: number;
  recencyHalfLifeDays: number;
  total: number;
  returned: number;
  limit: number;
  offset: number;
  rankedCount: number;
  updatedAt: string | null;
}

export interface RankingsEnvelope {
  meta: RankingsMeta;
  data: PublicCompanyDto[];
}

export interface CompanyDetailMeta {
  version: typeof API_V1_VERSION;
  model: typeof API_V1_MODEL;
  indexScale: number;
  recencyHalfLifeDays: number;
  updatedAt: string | null;
}

export interface CompanyDetailEnvelope {
  meta: CompanyDetailMeta;
  data: PublicCompanyDetailDto;
}

export interface RankedDataset {
  items: PublicCompanyDto[];
  rankedCount: number;
  byId: Map<string, PublicCompanyDto>;
}

export function tierForRank(rank: number): ApiTier {
  if (rank <= 20) return 'S';
  if (rank <= 50) return 'A';
  if (rank <= 100) return 'B';
  if (rank <= 200) return 'C';
  return 'D';
}

export function btWinProbability(auraA: number, auraB: number): number {
  return 1 / (1 + Math.pow(10, -(auraA - auraB) / API_V1_INDEX_SCALE));
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function isValidCompanyId(id: string): boolean {
  return COMPANY_ID_REGEX.test(id);
}

export function apiErrorBody(
  code: string,
  message: string,
  parameter?: string,
): ApiV1ErrorBody {
  return {
    error: parameter ? { code, parameter, message } : { code, message },
  };
}

function matchEnum<T extends string>(
  raw: string,
  allowed: readonly T[],
): T | null {
  const lower = raw.trim().toLowerCase();
  for (const item of allowed) {
    if (item.toLowerCase() === lower) return item;
  }
  return null;
}

function parseIntegerParam(
  raw: string,
  parameter: string,
): { ok: true; value: number } | { ok: false; status: 400; body: ApiV1ErrorBody } {
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    return {
      ok: false,
      status: 400,
      body: apiErrorBody(
        'invalid_parameter',
        `Parameter '${parameter}' must be an integer.`,
        parameter,
      ),
    };
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed)) {
    return {
      ok: false,
      status: 400,
      body: apiErrorBody(
        'invalid_parameter',
        `Parameter '${parameter}' is out of range.`,
        parameter,
      ),
    };
  }
  return { ok: true, value: parsed };
}

export function parseRankingsQuery(searchParams: URLSearchParams): ParseQueryResult {
  let sector: string | null = null;
  const rawSector = searchParams.get('sector');
  if (rawSector !== null && rawSector.trim() !== '') {
    const normalized = rawSector.trim().toLowerCase();
    if (!SECTOR_SLUG_REGEX.test(normalized)) {
      return {
        ok: false,
        status: 400,
        body: apiErrorBody(
          'invalid_parameter',
          "Parameter 'sector' must be a valid slug (lowercase letters, digits, hyphens, or underscores).",
          'sector',
        ),
      };
    }
    sector = normalized;
  }

  let stage: CompanyStage | null = null;
  const rawStage = searchParams.get('stage');
  if (rawStage !== null && rawStage.trim() !== '') {
    const matched = matchEnum(rawStage, VALID_STAGES);
    if (!matched) {
      return {
        ok: false,
        status: 400,
        body: apiErrorBody(
          'invalid_parameter',
          `Parameter 'stage' must be one of: ${VALID_STAGES.join(', ')}.`,
          'stage',
        ),
      };
    }
    stage = matched;
  }

  let policy: WorkPolicy | null = null;
  const rawPolicy = searchParams.get('policy');
  if (rawPolicy !== null && rawPolicy.trim() !== '') {
    const matched = matchEnum(rawPolicy, VALID_POLICIES);
    if (!matched) {
      return {
        ok: false,
        status: 400,
        body: apiErrorBody(
          'invalid_parameter',
          `Parameter 'policy' must be one of: ${VALID_POLICIES.join(', ')}.`,
          'policy',
        ),
      };
    }
    policy = matched;
  }

  let tier: ApiTier | null = null;
  const rawTier = searchParams.get('tier');
  if (rawTier !== null && rawTier.trim() !== '') {
    const matched = matchEnum(rawTier, VALID_TIERS);
    if (!matched) {
      return {
        ok: false,
        status: 400,
        body: apiErrorBody(
          'invalid_parameter',
          `Parameter 'tier' must be one of: ${VALID_TIERS.join(', ')}.`,
          'tier',
        ),
      };
    }
    tier = matched;
  }

  let ranked = true;
  const rawRanked = searchParams.get('ranked');
  if (rawRanked !== null && rawRanked.trim() !== '') {
    const normalized = rawRanked.trim().toLowerCase();
    if (normalized === 'true') {
      ranked = true;
    } else if (normalized === 'false') {
      ranked = false;
    } else {
      return {
        ok: false,
        status: 400,
        body: apiErrorBody(
          'invalid_parameter',
          "Parameter 'ranked' must be 'true' or 'false'.",
          'ranked',
        ),
      };
    }
  }

  const rawQ = searchParams.get('q');
  const q = rawQ !== null && rawQ.trim() !== '' ? rawQ.trim().slice(0, 100) : null;

  let sort: RankingsSort = 'rank';
  const rawSort = searchParams.get('sort');
  if (rawSort !== null && rawSort.trim() !== '') {
    const matched = matchEnum(rawSort, VALID_SORTS);
    if (!matched) {
      return {
        ok: false,
        status: 400,
        body: apiErrorBody(
          'invalid_parameter',
          `Parameter 'sort' must be one of: ${VALID_SORTS.join(', ')}.`,
          'sort',
        ),
      };
    }
    sort = matched;
  }

  let limit = API_V1_DEFAULT_LIMIT;
  const rawLimit = searchParams.get('limit');
  if (rawLimit !== null && rawLimit.trim() !== '') {
    const parsed = parseIntegerParam(rawLimit, 'limit');
    if (!parsed.ok) return parsed;
    limit = Math.min(API_V1_MAX_LIMIT, Math.max(API_V1_MIN_LIMIT, parsed.value));
  }

  let offset = 0;
  const rawOffset = searchParams.get('offset');
  if (rawOffset !== null && rawOffset.trim() !== '') {
    const parsed = parseIntegerParam(rawOffset, 'offset');
    if (!parsed.ok) return parsed;
    offset = Math.max(0, parsed.value);
  }

  return {
    ok: true,
    query: { sector, stage, policy, tier, ranked, q, sort, limit, offset },
  };
}

function toFiniteNumber(value: number | string | null | undefined, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Strictly allowlist public company fields. Never copies unknown DB columns
 * (such as raw Bradley-Terry `strength` or `starting_elo`).
 */
export function toPublicCompanyDto(
  row: RawCompanyRow,
  rank: number | null,
): PublicCompanyDto {
  const games = Math.max(0, Math.round(toFiniteNumber(row.games, 0)));
  const ranked = games > 0 && rank !== null;
  const aura = Math.round(toFiniteNumber(row.elo, 1500));
  const indexSeRaw = row.index_se != null ? Number(row.index_se) : null;
  const indexSe =
    indexSeRaw !== null && Number.isFinite(indexSeRaw)
      ? Math.round(indexSeRaw * 100) / 100
      : null;

  const sectors = Array.isArray(row.company_sectors)
    ? Array.from(
        new Set(
          row.company_sectors
            .map((s) => (s && typeof s.sector_id === 'string' ? s.sector_id : null))
            .filter((s): s is string => Boolean(s)),
        ),
      )
    : [];

  return {
    id: row.id,
    name: row.name,
    tagline: row.tagline ?? '',
    rank: ranked ? rank : null,
    tier: ranked && rank !== null ? tierForRank(rank) : null,
    aura,
    indexSe,
    delta24h: Math.round(toFiniteNumber(row.delta_24h, 0)),
    votes: Math.max(0, Math.round(toFiniteNumber(row.votes, 0))),
    wins: Math.max(0, Math.round(toFiniteNumber(row.wins, 0))),
    losses: Math.max(0, Math.round(toFiniteNumber(row.losses, 0))),
    games,
    ranked,
    sectors,
    stage: row.stage ?? null,
    hqCity: row.hq_city ?? null,
    foundedYear: typeof row.founded_year === 'number' ? row.founded_year : null,
    employeeBand: row.employee_band ?? null,
    valuation: row.valuation ?? null,
    workPolicy: row.work_policy ?? null,
    coreFocus: Array.isArray(row.core_focus)
      ? row.core_focus.filter((item): item is string => typeof item === 'string')
      : [],
    description: row.description ?? null,
    fundingSummary: row.funding_summary ?? null,
    logoUrl: row.logo_url ?? null,
    websiteUrl: row.website_url ?? null,
    url: `${SITE_ORIGIN}/company/${encodeURIComponent(row.id)}`,
  };
}

export function toPublicOfficeDto(row: RawOfficeRow): PublicOfficeDto {
  return {
    city: row.city,
    region: row.region ?? null,
    macroRegion: row.macro_region ?? null,
    country: row.country ?? null,
    isHq: Boolean(row.is_hq),
  };
}

export function buildRankedDataset(rows: RawCompanyRow[]): RankedDataset {
  const rankedRows = rows
    .filter((r) => toFiniteNumber(r.games, 0) > 0)
    .sort((a, b) => {
      const auraDiff = toFiniteNumber(b.elo, 1500) - toFiniteNumber(a.elo, 1500);
      if (auraDiff !== 0) return auraDiff;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

  const rankById = new Map<string, number>();
  rankedRows.forEach((row, index) => {
    rankById.set(row.id, index + 1);
  });

  const items: PublicCompanyDto[] = rows.map((row) =>
    toPublicCompanyDto(row, rankById.get(row.id) ?? null),
  );

  // Default canonical order: ranked by rank asc, then unranked by aura desc, id asc
  items.sort((a, b) => {
    if (a.rank !== null && b.rank !== null) return a.rank - b.rank;
    if (a.rank !== null) return -1;
    if (b.rank !== null) return 1;
    if (b.aura !== a.aura) return b.aura - a.aura;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const byId = new Map<string, PublicCompanyDto>();
  for (const item of items) {
    byId.set(item.id, item);
  }

  return {
    items,
    rankedCount: rankedRows.length,
    byId,
  };
}

function compareBySort(a: PublicCompanyDto, b: PublicCompanyDto, sort: RankingsSort): number {
  switch (sort) {
    case 'rank': {
      if (a.rank !== null && b.rank !== null) return a.rank - b.rank;
      if (a.rank !== null) return -1;
      if (b.rank !== null) return 1;
      if (b.aura !== a.aura) return b.aura - a.aura;
      return a.id.localeCompare(b.id);
    }
    case 'aura': {
      if (b.aura !== a.aura) return b.aura - a.aura;
      return a.id.localeCompare(b.id);
    }
    case 'delta24h': {
      if (b.delta24h !== a.delta24h) return b.delta24h - a.delta24h;
      if (b.aura !== a.aura) return b.aura - a.aura;
      return a.id.localeCompare(b.id);
    }
    case 'votes': {
      if (b.votes !== a.votes) return b.votes - a.votes;
      if (b.aura !== a.aura) return b.aura - a.aura;
      return a.id.localeCompare(b.id);
    }
    case 'name': {
      const cmp = a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
      return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
    }
  }
}

export function queryRankings(
  dataset: RankedDataset,
  query: RankingsQuery,
  updatedAt: string | null,
): RankingsEnvelope {
  const qLower = query.q ? query.q.toLowerCase() : null;

  const filtered = dataset.items.filter((company) => {
    if (query.ranked && !company.ranked) return false;
    if (query.sector && !company.sectors.includes(query.sector)) return false;
    if (query.stage && company.stage !== query.stage) return false;
    if (query.policy && company.workPolicy !== query.policy) return false;
    if (query.tier && company.tier !== query.tier) return false;
    if (qLower) {
      const haystack = `${company.name} ${company.id} ${company.tagline} ${company.hqCity ?? ''}`.toLowerCase();
      if (!haystack.includes(qLower)) return false;
    }
    return true;
  });

  const sorted = [...filtered].sort((a, b) => compareBySort(a, b, query.sort));
  const paged = sorted.slice(query.offset, query.offset + query.limit);

  return {
    meta: {
      version: API_V1_VERSION,
      model: API_V1_MODEL,
      indexScale: API_V1_INDEX_SCALE,
      recencyHalfLifeDays: API_V1_RECENCY_HALF_LIFE_DAYS,
      total: sorted.length,
      returned: paged.length,
      limit: query.limit,
      offset: query.offset,
      rankedCount: dataset.rankedCount,
      updatedAt,
    },
    data: paged,
  };
}

export function buildCompanyDetail(
  id: string,
  dataset: RankedDataset,
  officeRows: RawOfficeRow[],
  updatedAt: string | null,
): CompanyDetailEnvelope | null {
  const company = dataset.byId.get(id);
  if (!company) return null;

  const rankedItems = dataset.items.filter((c) => c.ranked);

  const standings: PublicSectorStandingDto[] = company.ranked
    ? company.sectors.map((sectorId) => {
        const peers = rankedItems
          .filter((c) => c.sectors.includes(sectorId))
          .sort((a, b) => b.aura - a.aura || (a.id < b.id ? -1 : 1));
        return {
          sectorId,
          rank: peers.findIndex((c) => c.id === company.id) + 1,
          total: peers.length,
        };
      })
    : [];

  const otherRanked = rankedItems.filter((c) => c.id !== company.id);
  let expectedWinVsField: number | null = null;
  if (company.ranked && otherRanked.length > 0) {
    const sum = otherRanked.reduce(
      (acc, peer) => acc + btWinProbability(company.aura, peer.aura),
      0,
    );
    expectedWinVsField = round4(sum / otherRanked.length);
  }

  const sharedPeers = otherRanked.filter((c) =>
    c.sectors.some((s) => company.sectors.includes(s)),
  );
  const peerPool = sharedPeers.length >= 5 ? sharedPeers : otherRanked;
  const closestPeers: PublicPeerDto[] = [...peerPool]
    .sort((a, b) => {
      const diff = Math.abs(a.aura - company.aura) - Math.abs(b.aura - company.aura);
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    })
    .slice(0, 5)
    .map((peer) => ({
      id: peer.id,
      name: peer.name,
      rank: peer.rank,
      tier: peer.tier,
      aura: peer.aura,
      winProbability: round4(btWinProbability(company.aura, peer.aura)),
    }));

  const offices = [...officeRows]
    .map(toPublicOfficeDto)
    .sort((a, b) => Number(b.isHq) - Number(a.isHq) || a.city.localeCompare(b.city));

  return {
    meta: {
      version: API_V1_VERSION,
      model: API_V1_MODEL,
      indexScale: API_V1_INDEX_SCALE,
      recencyHalfLifeDays: API_V1_RECENCY_HALF_LIFE_DAYS,
      updatedAt,
    },
    data: {
      ...company,
      sectorStandings: standings,
      expectedWinVsField,
      closestPeers,
      offices,
    },
  };
}

/**
 * Deterministic weak ETag generator over canonical JSON payload.
 */
export function generateWeakEtag(payload: unknown): string {
  const hash = createHash('sha256')
    .update(JSON.stringify(payload))
    .digest('hex')
    .slice(0, 16);
  return `W/"${hash}"`;
}

function normalizeEtagToken(token: string): string {
  const trimmed = token.trim();
  return trimmed.startsWith('W/') ? trimmed.slice(2) : trimmed;
}

/**
 * RFC 9110 weak ETag comparison for `If-None-Match` headers.
 */
export function isNotModified(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch) return false;
  const trimmed = ifNoneMatch.trim();
  if (trimmed === '*') return true;
  const target = normalizeEtagToken(etag);
  return trimmed
    .split(',')
    .map(normalizeEtagToken)
    .some((candidate) => candidate === target);
}
