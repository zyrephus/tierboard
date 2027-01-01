// node --experimental-strip-types --test lib/company.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  winProbability,
  sectorStandings,
  closestPeers,
  expectedWinRate,
  expectedWinRates,
  similarCompanies,
  matchupIntelligence,
  buildDataBrief,
  groupOfficesByMacroRegion,
  resolveOfficeMacroRegion,
  computeHistoryStats,
} from './company.ts';
import type { CompanyState } from './types.ts';

const co = (
  id: string,
  elo: number,
  sectors: string[],
  games = 50,
  overrides: Partial<CompanyState> = {},
): CompanyState => ({
  id,
  name: id,
  tagline: '',
  sectors,
  elo,
  startingElo: 1500,
  votes: games,
  wins: 0,
  losses: 0,
  logoUrl: null,
  websiteUrl: null,
  games,
  delta24h: 0,
  rankPrev: null,
  rank: null,
  ...overrides,
});

const world = Object.fromEntries(
  [
    co('jane', 1800, ['quant'], 100, {
      name: 'Jane Street',
      delta24h: 6.4,
      stage: 'Private',
      hqCity: 'New York',
      foundedYear: 2000,
      employeeBand: '1k–10k',
    }),
    co('citadel', 1796, ['quant'], 90, { name: 'Citadel', delta24h: -3.2 }),
    co('hrt', 1792, ['quant'], 80, { name: 'HRT' }),
    co('drw', 1600, ['quant'], 70, { name: 'DRW' }),
    co('newco', 1500, ['quant'], 0, { name: 'NewCo' }), // unranked: no games yet
    co('openai', 1900, ['ai'], 200, {
      name: 'OpenAI',
      delta24h: 14,
      stage: 'Late',
      hqCity: 'San Francisco',
      foundedYear: 2015,
      employeeBand: '1k–10k',
    }),
    co('anthropic', 1894, ['ai'], 180, { name: 'Anthropic', delta24h: 10 }),
    co('deepmind', 1750, ['ai'], 120, { name: 'DeepMind' }),
  ].map(c => [c.id, c]),
);

const sectorLabel = (sid: string) =>
  ({ quant: 'Quant', ai: 'AI Lab' } as Record<string, string>)[sid] ?? sid;

test('equal index is a coin flip', () => {
  assert.equal(winProbability(1500, 1500), 0.5);
});

test('one scale step is 10:1, not the chess 400 curve', () => {
  // +120 index = 10x strength = 10/11 win probability.
  assert.ok(Math.abs(winProbability(1620, 1500) - 10 / 11) < 1e-9);
});

test('win probability is symmetric', () => {
  assert.ok(Math.abs(winProbability(1800, 1740) + winProbability(1740, 1800) - 1) < 1e-12);
});

test('sector standing counts only ranked peers', () => {
  const [quant] = sectorStandings(world.citadel, world);
  assert.deepEqual(quant, { sectorId: 'quant', rank: 2, total: 4 }); // newco excluded
});

test('peers exclude self and the unranked', () => {
  const ids = closestPeers(world.jane, world, 3).map(c => c.id);
  assert.ok(!ids.includes('jane'));
  assert.ok(!ids.includes('newco'));
  assert.equal(ids[0], 'citadel'); // nearest by index
});

test('expectedWinRate averages Bradley-Terry probability against ranked opponents', () => {
  const rate = expectedWinRate(world.openai, Object.values(world));
  assert.ok(rate != null);
  assert.ok(rate > 0.7 && rate < 1);
  // Excluding self and unranked
  const manualOpponents = Object.values(world).filter(c => c.id !== 'openai' && c.games > 0);
  const manual =
    manualOpponents.reduce((acc, o) => acc + winProbability(world.openai.elo, o.elo), 0) /
    manualOpponents.length;
  assert.ok(Math.abs(rate - manual) < 1e-12);
  assert.equal(expectedWinRate(world.openai, [world.openai, world.newco]), null);
});

test('expectedWinRates returns field, primary sector, rank, and topPercent', () => {
  const stats = expectedWinRates(world.openai, world);
  assert.equal(stats.overallRank, 1);
  assert.equal(stats.rankedTotal, 7);
  assert.equal(stats.topPercent, Math.ceil((1 / 7) * 100));
  assert.equal(stats.primarySectorId, 'ai');
  assert.ok(stats.vsField != null && stats.vsPrimarySector != null);

  const unranked = expectedWinRates(world.newco, world);
  assert.equal(unranked.overallRank, null);
  assert.equal(unranked.vsField, null);
  assert.equal(unranked.topPercent, null);
});

test('similarCompanies prioritizes same-sector peers nearest in Aura and backfills when needed', () => {
  const rivals = similarCompanies(world.openai, world, 4);
  assert.equal(rivals.length, 4);
  // First two are AI peers nearest to OpenAI (anthropic, deepmind)
  assert.equal(rivals[0].company.id, 'anthropic');
  assert.equal(rivals[0].sameSector, true);
  assert.equal(rivals[1].company.id, 'deepmind');
  assert.equal(rivals[1].sameSector, true);
  // Remaining slots filled by nearest-Aura board peers (jane, citadel)
  assert.equal(rivals[2].company.id, 'jane');
  assert.equal(rivals[2].sameSector, false);
  assert.equal(rivals[3].company.id, 'citadel');
});

test('matchupIntelligence finds exact 45-55% toss-ups, favored, and toughest matchups', () => {
  const intel = matchupIntelligence(world.jane, world);
  assert.equal(intel.tossUpsExact, true);
  const tossIds = intel.tossUps.map(m => m.company.id);
  assert.ok(tossIds.includes('citadel'));
  assert.ok(tossIds.includes('hrt'));
  for (const t of intel.tossUps) {
    assert.ok(t.winProb >= 0.45 && t.winProb <= 0.55);
  }
  assert.equal(intel.toughest[0].company.id, 'openai');
  assert.ok(intel.favored.some(m => m.company.id === 'drw'));
  // Favored sorted descending by winProb
  for (let i = 1; i < intel.favored.length; i++) {
    assert.ok(intel.favored[i - 1].winProb >= intel.favored[i].winProb);
  }
});

test('buildDataBrief generates 3 factual bullets and omits missing metadata gracefully', () => {
  const fullBrief = buildDataBrief(world.openai, world, sectorLabel);
  assert.equal(fullBrief.length, 3);
  assert.match(fullBrief[0], /Ranked #1 of 7 companies overall and #1 of 3 in AI Lab at 1,900 Aura, up \+14\.0 over the last 24h\./);
  assert.match(fullBrief[1], /Late-stage company headquartered in San Francisco, founded in 2015 with 1k–10k employees\./);
  assert.match(fullBrief[2], /Projects an? \d+% expected win rate against the full ranked field \(\d+% within AI Lab\), placing in the top \d+% of ranked companies\./);

  const sparseCompany = co('sparse', 1700, ['quant'], 40, {
    name: 'SparseCo',
    hqCity: 'Chicago',
    foundedYear: null,
    stage: null,
    employeeBand: null,
  });
  const sparseWorld = { ...world, sparse: sparseCompany };
  const sparseBrief = buildDataBrief(sparseCompany, sparseWorld, sectorLabel);
  assert.equal(sparseBrief[1], 'Headquartered in Chicago.');
  assert.ok(!sparseBrief[1].includes('null'));
  assert.ok(!sparseBrief[1].includes('undefined'));
});

test('groupOfficesByMacroRegion groups in canonical order with HQ first and infers missing macro_region', () => {
  assert.equal(resolveOfficeMacroRegion({ macro_region: null, country: 'UK' }), 'Europe');
  assert.equal(resolveOfficeMacroRegion({ macro_region: null, country: 'JP' }), 'Asia-Pacific');
  assert.equal(resolveOfficeMacroRegion({ macro_region: null, country: 'BR' }), 'Other');

  const grouped = groupOfficesByMacroRegion([
    { city: 'Tokyo', region: null, macro_region: 'Asia-Pacific', country: 'JP', is_hq: false },
    { city: 'New York', region: 'NY', macro_region: 'North America', country: 'US', is_hq: false },
    { city: 'London', region: null, macro_region: null, country: 'UK', is_hq: false },
    { city: 'San Francisco', region: 'CA', macro_region: 'North America', country: 'US', is_hq: true },
    { city: 'Sao Paulo', region: null, macro_region: 'Other', country: 'BR', is_hq: false },
  ]);

  assert.deepEqual(
    grouped.map(g => g.region),
    ['North America', 'Europe', 'Asia-Pacific', 'Other'],
  );
  assert.deepEqual(
    grouped[0].offices.map(o => o.city),
    ['San Francisco', 'New York'], // HQ sorted first
  );
});

test('computeHistoryStats calculates peak, low, period change, and 30d momentum', () => {
  const now = Date.now();
  const day = 86_400_000;
  const active = [
    { t: now - 7 * day, elo: 1850 },
    { t: now - 3 * day, elo: 1930 },
    { t: now, elo: 1920 },
  ];
  const longSeries = [
    { t: now - 60 * day, elo: 1780 },
    { t: now - 30 * day, elo: 1840 },
    { t: now - 15 * day, elo: 1880 },
    { t: now, elo: 1920 },
  ];
  const stats = computeHistoryStats(active, longSeries);
  assert.equal(stats.peak, 1930);
  assert.equal(stats.low, 1850);
  assert.equal(stats.periodChange, 70);
  assert.equal(stats.momentum30d, 80);
});
