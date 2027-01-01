// node --experimental-strip-types --test lib/hubs.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aggregateHubs, filterHubs, sortHubs, normalizeMacroRegion } from './hubs.ts';
import type { OfficeRow } from './hubs.ts';
import type { CompanyState } from './types.ts';

const co = (id: string, name: string, elo: number, games = 50): CompanyState => ({
  id,
  name,
  tagline: `${name} tagline`,
  sectors: ['ai'],
  elo,
  startingElo: 1500,
  votes: games * 2,
  wins: games,
  losses: games,
  logoUrl: null,
  websiteUrl: null,
  games,
  delta24h: 0,
  rankPrev: null,
  rank: games > 0 ? 1 : null,
  stage: 'Late',
  workPolicy: 'Hybrid',
});

const companies: Record<string, CompanyState> = Object.fromEntries(
  [
    co('openai', 'OpenAI', 1920, 200),
    co('anthropic', 'Anthropic', 1900, 180),
    co('stripe', 'Stripe', 1820, 150),
    co('deepmind', 'Google DeepMind', 1780, 120),
    co('vercel', 'Vercel', 1650, 90),
    co('unranked-co', 'Stealth Lab', 1500, 0),
    co('tokyo-co', 'Sakura AI', 1700, 80),
    co('latam-co', 'Andes Tech', 1600, 40),
  ].map(c => [c.id, c]),
);

test('normalizeMacroRegion defaults null and unknown values to Other', () => {
  assert.equal(normalizeMacroRegion('North America'), 'North America');
  assert.equal(normalizeMacroRegion('  Europe  '), 'Europe');
  assert.equal(normalizeMacroRegion('Asia-Pacific'), 'Asia-Pacific');
  assert.equal(normalizeMacroRegion('Other'), 'Other');
  assert.equal(normalizeMacroRegion(null), 'Other');
  assert.equal(normalizeMacroRegion(undefined), 'Other');
  assert.equal(normalizeMacroRegion('Antarctica'), 'Other');
});

test('aggregateHubs groups normalized cities, deduplicates (company_id, city), and preserves is_hq', () => {
  const offices: OfficeRow[] = [
    // Duplicate rows for OpenAI in San Francisco: non-HQ then HQ, extra whitespace
    { company_id: 'openai', city: '  San   Francisco ', country: 'US', macro_region: 'North America', is_hq: false },
    { company_id: 'openai', city: 'San Francisco', country: 'US', macro_region: 'North America', is_hq: true },
    { company_id: 'anthropic', city: 'San Francisco', country: 'US', macro_region: 'North America', is_hq: true },
    { company_id: 'stripe', city: 'San Francisco', country: 'US', macro_region: 'North America', is_hq: false },
    { company_id: 'vercel', city: 'San Francisco', country: 'US', macro_region: 'North America', is_hq: true },
    { company_id: 'unranked-co', city: 'San Francisco', country: 'US', macro_region: 'North America', is_hq: false },
    // Unknown company should be ignored
    { company_id: 'ghost-co', city: 'San Francisco', country: 'US', macro_region: 'North America', is_hq: true },
    // Europe hub
    { company_id: 'deepmind', city: 'London', country: 'UK', macro_region: 'Europe', is_hq: true },
    { company_id: 'openai', city: 'London', country: 'UK', macro_region: 'Europe', is_hq: false },
    // Null macro_region -> Other
    { company_id: 'latam-co', city: 'Sao Paulo', country: 'BR', macro_region: null, is_hq: true },
  ];

  const hubs = aggregateHubs(offices, companies);
  assert.equal(hubs.length, 3);

  const sf = hubs.find(h => h.city === 'San Francisco');
  assert.ok(sf);
  assert.equal(sf.country, 'US');
  assert.equal(sf.macroRegion, 'North America');
  // 5 unique companies (openai deduped, ghost-co ignored)
  assert.equal(sf.totalCompanies, 5);
  // openai (preserved true), anthropic, vercel
  assert.equal(sf.hqCount, 3);
  // avgAura excludes unranked-co (games === 0): (1920 + 1900 + 1820 + 1650) / 4 = 1822.5
  assert.equal(sf.avgAura, 1822.5);
  // topCompanies capped at 4 and sorted by Aura descending
  assert.deepEqual(
    sf.topCompanies.map(c => c.id),
    ['openai', 'anthropic', 'stripe', 'vercel'],
  );
  // entries sorted by Aura with unranked last, and openai has isHq === true
  const openaiEntry = sf.entries.find(e => e.company.id === 'openai');
  assert.equal(openaiEntry?.isHq, true);
  assert.equal(sf.entries[sf.entries.length - 1].company.id, 'unranked-co');

  const sp = hubs.find(h => h.city === 'Sao Paulo');
  assert.ok(sp);
  assert.equal(sp.macroRegion, 'Other');
});

test('aggregateHubs sets avgAura to null when hub has only unranked companies', () => {
  const offices: OfficeRow[] = [
    { company_id: 'unranked-co', city: 'Austin', country: 'US', macro_region: 'North America', is_hq: true },
  ];
  const hubs = aggregateHubs(offices, companies);
  assert.equal(hubs.length, 1);
  assert.equal(hubs[0].avgAura, null);
  assert.equal(hubs[0].totalCompanies, 1);
  assert.equal(hubs[0].hqCount, 1);
});

test('filterHubs filters by region, query, and hqOnly', () => {
  const offices: OfficeRow[] = [
    { company_id: 'openai', city: 'San Francisco', country: 'United States', macro_region: 'North America', is_hq: true },
    { company_id: 'deepmind', city: 'London', country: 'United Kingdom', macro_region: 'Europe', is_hq: false },
    { company_id: 'tokyo-co', city: 'Tokyo', country: 'Japan', macro_region: 'Asia-Pacific', is_hq: true },
    { company_id: 'latam-co', city: 'Sao Paulo', country: 'Brazil', macro_region: null, is_hq: false },
  ];
  const hubs = aggregateHubs(offices, companies);

  assert.equal(filterHubs(hubs, { region: 'Europe' }).length, 1);
  assert.equal(filterHubs(hubs, { region: 'Europe' })[0].city, 'London');

  assert.equal(filterHubs(hubs, { region: 'Other' }).length, 1);
  assert.equal(filterHubs(hubs, { region: 'Other' })[0].city, 'Sao Paulo');

  assert.deepEqual(
    filterHubs(hubs, { hqOnly: true }).map(h => h.city).sort(),
    ['San Francisco', 'Tokyo'],
  );

  assert.deepEqual(
    filterHubs(hubs, { query: 'japan' }).map(h => h.city),
    ['Tokyo'],
  );

  assert.deepEqual(
    filterHubs(hubs, { region: 'North America', query: 'francisco', hqOnly: true }).map(h => h.city),
    ['San Francisco'],
  );
});

test('sortHubs sorts by companies, hqs, and avgAura (with nulls last)', () => {
  const offices: OfficeRow[] = [
    // Hub A: 3 companies, 1 HQ, avgAura = (1920+1900+1650)/3 = 1823.33
    { company_id: 'openai', city: 'New York', country: 'US', macro_region: 'North America', is_hq: false },
    { company_id: 'anthropic', city: 'New York', country: 'US', macro_region: 'North America', is_hq: false },
    { company_id: 'vercel', city: 'New York', country: 'US', macro_region: 'North America', is_hq: true },
    // Hub B: 2 companies, 2 HQs, avgAura = (1920+1900)/2 = 1910
    { company_id: 'openai', city: 'San Francisco', country: 'US', macro_region: 'North America', is_hq: true },
    { company_id: 'anthropic', city: 'San Francisco', country: 'US', macro_region: 'North America', is_hq: true },
    // Hub C: 1 unranked company, 0 HQs, avgAura = null
    { company_id: 'unranked-co', city: 'Zurich', country: 'CH', macro_region: 'Europe', is_hq: false },
  ];

  const hubs = aggregateHubs(offices, companies);

  assert.deepEqual(
    sortHubs(hubs, 'companies').map(h => h.city),
    ['New York', 'San Francisco', 'Zurich'],
  );
  assert.deepEqual(
    sortHubs(hubs, 'hqs').map(h => h.city),
    ['San Francisco', 'New York', 'Zurich'],
  );
  assert.deepEqual(
    sortHubs(hubs, 'avgAura').map(h => h.city),
    ['San Francisco', 'New York', 'Zurich'],
  );
});
