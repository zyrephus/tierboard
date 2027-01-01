import type { CompanyState, MacroRegion } from './types';

export const MACRO_REGIONS: readonly MacroRegion[] = [
  'North America',
  'Europe',
  'Asia-Pacific',
  'Other',
];

export type HubRegionFilter = 'All' | MacroRegion;
export type HubSortBy = 'companies' | 'hqs' | 'avgAura';

export interface OfficeRow {
  company_id: string;
  city: string | null;
  region?: string | null;
  macro_region?: string | null;
  country?: string | null;
  lat?: number | null;
  lng?: number | null;
  is_hq?: boolean | null;
}

export interface HubEntry {
  company: CompanyState;
  isHq: boolean;
}

export interface HubSummary {
  key: string;
  city: string;
  country: string;
  macroRegion: MacroRegion;
  totalCompanies: number;
  hqCount: number;
  avgAura: number | null;
  topCompanies: CompanyState[];
  entries: HubEntry[];
}

export interface HubFilterOptions {
  region?: HubRegionFilter;
  query?: string;
  hqOnly?: boolean;
}

const VALID_MACRO_REGIONS = new Set<string>(MACRO_REGIONS);

function normalizeLabel(value: string | null | undefined): string {
  return (value ?? '').trim().replace(/\s+/g, ' ');
}

export function normalizeMacroRegion(value: string | null | undefined): MacroRegion {
  const cleaned = normalizeLabel(value);
  if (VALID_MACRO_REGIONS.has(cleaned)) {
    return cleaned as MacroRegion;
  }
  return 'Other';
}

function compareEntriesByAura(a: HubEntry, b: HubEntry): number {
  const aRanked = a.company.games > 0;
  const bRanked = b.company.games > 0;
  if (aRanked !== bRanked) return aRanked ? -1 : 1;
  if (b.company.elo !== a.company.elo) return b.company.elo - a.company.elo;
  if (a.isHq !== b.isHq) return a.isHq ? -1 : 1;
  const nameCmp = a.company.name.localeCompare(b.company.name);
  if (nameCmp !== 0) return nameCmp;
  return a.company.id.localeCompare(b.company.id);
}

/**
 * Aggregates raw `company_offices` rows + `companies` lookup into normalized
 * city/country/macroRegion hub summaries.
 *
 * - Deduplicates duplicate office rows for the same `(company_id, city)` within
 *   a hub, preserving `isHq = true` if any matching row has `is_hq = true`.
 * - Defaults null/unknown `macro_region` to `'Other'`.
 * - Computes `avgAura` over ranked companies (`games > 0`), or `null` if none.
 */
export function aggregateHubs(
  offices: readonly OfficeRow[],
  companies: Record<string, CompanyState>,
): HubSummary[] {
  // First deduplicate duplicate rows for the same (company_id, normalized city),
  // preserving is_hq = true if any row is HQ and preferring non-empty country /
  // non-Other macro_region metadata when merging duplicates.
  interface DedupedOffice {
    companyId: string;
    city: string;
    country: string;
    macroRegion: MacroRegion;
    isHq: boolean;
  }

  const deduped = new Map<string, DedupedOffice>();

  for (const row of offices) {
    const company = companies[row.company_id];
    if (!company) continue;

    const city = normalizeLabel(row.city);
    if (!city) continue;

    const country = normalizeLabel(row.country);
    const macroRegion = normalizeMacroRegion(row.macro_region);
    const isHq = Boolean(row.is_hq);

    const dedupeKey = `${row.company_id}::${city.toLowerCase()}::${country.toLowerCase()}`;
    const existing = deduped.get(dedupeKey);
    if (!existing) {
      deduped.set(dedupeKey, {
        companyId: row.company_id,
        city,
        country,
        macroRegion,
        isHq,
      });
    } else {
      existing.isHq = existing.isHq || isHq;
      if (existing.macroRegion === 'Other' && macroRegion !== 'Other') {
        existing.macroRegion = macroRegion;
      }
    }
  }

  // Group into hubs by normalized (city, country, macroRegion).
  interface HubBucket {
    key: string;
    city: string;
    country: string;
    macroRegion: MacroRegion;
    entriesByCompany: Map<string, HubEntry>;
  }

  const buckets = new Map<string, HubBucket>();

  for (const office of deduped.values()) {
    const company = companies[office.companyId];
    if (!company) continue;

    const key = `${office.city.toLowerCase()}|${office.country.toLowerCase()}|${office.macroRegion}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        key,
        city: office.city,
        country: office.country,
        macroRegion: office.macroRegion,
        entriesByCompany: new Map(),
      };
      buckets.set(key, bucket);
    }

    const prev = bucket.entriesByCompany.get(company.id);
    if (!prev) {
      bucket.entriesByCompany.set(company.id, { company, isHq: office.isHq });
    } else if (office.isHq) {
      prev.isHq = true;
    }
  }

  const summaries: HubSummary[] = [];

  for (const bucket of buckets.values()) {
    const entries = Array.from(bucket.entriesByCompany.values()).sort(compareEntriesByAura);
    const totalCompanies = entries.length;
    const hqCount = entries.reduce((acc, e) => acc + (e.isHq ? 1 : 0), 0);

    let auraSum = 0;
    let rankedCount = 0;
    for (const entry of entries) {
      if (entry.company.games > 0) {
        auraSum += entry.company.elo;
        rankedCount += 1;
      }
    }

    const avgAura = rankedCount > 0 ? auraSum / rankedCount : null;
    const topCompanies = entries.slice(0, 4).map(e => e.company);

    summaries.push({
      key: bucket.key,
      city: bucket.city,
      country: bucket.country,
      macroRegion: bucket.macroRegion,
      totalCompanies,
      hqCount,
      avgAura,
      topCompanies,
      entries,
    });
  }

  return sortHubs(summaries, 'companies');
}

export function filterHubs(
  hubs: readonly HubSummary[],
  options: HubFilterOptions,
): HubSummary[] {
  const { region = 'All', query = '', hqOnly = false } = options;
  const q = query.trim().toLowerCase();

  return hubs.filter(hub => {
    if (region !== 'All' && hub.macroRegion !== region) {
      return false;
    }
    if (hqOnly && hub.hqCount === 0) {
      return false;
    }
    if (q) {
      const matchesCity = hub.city.toLowerCase().includes(q);
      const matchesCountry = hub.country.toLowerCase().includes(q);
      const matchesRegion = hub.macroRegion.toLowerCase().includes(q);
      if (!matchesCity && !matchesCountry && !matchesRegion) {
        return false;
      }
    }
    return true;
  });
}

export function sortHubs(
  hubs: readonly HubSummary[],
  sortBy: HubSortBy,
): HubSummary[] {
  const copy = [...hubs];
  copy.sort((a, b) => {
    if (sortBy === 'companies') {
      if (b.totalCompanies !== a.totalCompanies) return b.totalCompanies - a.totalCompanies;
      if (b.hqCount !== a.hqCount) return b.hqCount - a.hqCount;
      const aAura = a.avgAura ?? -Infinity;
      const bAura = b.avgAura ?? -Infinity;
      if (bAura !== aAura) return bAura - aAura;
      return a.city.localeCompare(b.city);
    }

    if (sortBy === 'hqs') {
      if (b.hqCount !== a.hqCount) return b.hqCount - a.hqCount;
      if (b.totalCompanies !== a.totalCompanies) return b.totalCompanies - a.totalCompanies;
      const aAura = a.avgAura ?? -Infinity;
      const bAura = b.avgAura ?? -Infinity;
      if (bAura !== aAura) return bAura - aAura;
      return a.city.localeCompare(b.city);
    }

    // sortBy === 'avgAura' — unranked hubs (null) always sort last
    const aHas = a.avgAura !== null;
    const bHas = b.avgAura !== null;
    if (aHas !== bHas) return aHas ? -1 : 1;
    if (a.avgAura !== null && b.avgAura !== null && b.avgAura !== a.avgAura) {
      return b.avgAura - a.avgAura;
    }
    if (b.totalCompanies !== a.totalCompanies) return b.totalCompanies - a.totalCompanies;
    if (b.hqCount !== a.hqCount) return b.hqCount - a.hqCount;
    return a.city.localeCompare(b.city);
  });
  return copy;
}
