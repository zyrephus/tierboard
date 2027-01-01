// node --experimental-strip-types --test lib/sectors.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  quantile,
  computeSectorReport,
  sortSectorStats,
  pickSectorHighlights,
} from './sectors.ts';
import { winProbability } from './company.ts';
import type { CompanyState, Sector } from './types.ts';

const TEST_SECTORS: Sector[] = [
  { id: 'ai', label: 'AI Lab', tint: 'oklch(0.95 0.04 290)', fg: 'oklch(0.4 0.15 290)' },
  { id: 'quant', label: 'Quant', tint: 'oklch(0.95 0.04 145)', fg: 'oklch(0.4 0.15 145)' },
  { id: 'devtools', label: 'Dev Tools', tint: 'oklch(0.95 0.03 275)', fg: 'oklch(0.4 0.15 275)' },
  { id: 'crypto', label: 'Crypto', tint: 'oklch(0.95 0.04 80)', fg: 'oklch(0.45 0.15 80)' },
];

const co = (
  id: string,
  elo: number,
  sectors: string[],
  overrides: Partial<CompanyState> = {},
): CompanyState => ({
  id,
  name: id,
  tagline: `${id} tagline`,
  sectors,
  elo,
  startingElo: 1500,
  votes: 100,
  wins: 60,
  losses: 40,
  logoUrl: null,
  websiteUrl: null,
  games: 50,
  delta24h: 0,
  rankPrev: null,
  rank: null,
  stage: null,
  workPolicy: null,
  hqCity: null,
  ...overrides,
});

test('quantile handles empty, singleton, and linear interpolation deterministically', () => {
  assert.equal(quantile([], 0.5), null);
  assert.equal(quantile([1700], 0.25), 1700);
  assert.equal(quantile([1700], 0.75), 1700);

  // Even-length sorted array: [1500, 1600, 1700, 1900]
  const arr = [1500, 1600, 1700, 1900];
  assert.equal(quantile(arr, 0), 1500);
  assert.equal(quantile(arr, 0.25), 1575);
  assert.equal(quantile(arr, 0.5), 1650);
  assert.equal(quantile(arr, 0.75), 1750);
  assert.equal(quantile(arr, 1), 1900);

  // Clamping out-of-range quantiles
  assert.equal(quantile(arr, -0.5), 1500);
  assert.equal(quantile(arr, 1.5), 1900);
});

test('computeSectorReport excludes unranked (games === 0) companies from Aura & momentum stats', () => {
  const companies = [
    co('openai', 1920, ['ai'], { delta24h: 12, stage: 'Late', workPolicy: 'In-Office' }),
    co('anthropic', 1880, ['ai'], { delta24h: 6, stage: 'Late', workPolicy: 'Hybrid' }),
    co('deepmind', 1800, ['ai'], { delta24h: 0.5, stage: 'Subsidiary', workPolicy: 'Hybrid' }),
    co('stealth-ai', 1500, ['ai'], { games: 0, delta24h: -50, stage: 'Early', workPolicy: 'Remote' }),
    co('jane-street', 1900, ['quant'], { delta24h: -4, stage: 'Private', workPolicy: 'In-Office' }),
    co('citadel', 1820, ['quant'], { delta24h: -0.5, stage: 'Private', workPolicy: 'In-Office' }),
    co('vercel', 1640, ['devtools'], { delta24h: 3, stage: 'Growth', workPolicy: 'Remote' }),
  ];

  const report = computeSectorReport(companies, TEST_SECTORS);
  assert.equal(report.totalRankedCompanies, 6);
  assert.equal(report.globalMinElo, 1640);
  assert.equal(report.globalMaxElo, 1920);
  assert.equal(report.indexedSectorCount, 3);
  assert.equal(report.totalSectorCount, 4);

  const ai = report.rows.find(r => r.sector.id === 'ai')!;
  assert.equal(ai.totalCount, 4);
  assert.equal(ai.rankedCount, 3);
  assert.equal(ai.lowSample, false);
  assert.ok(Math.abs((ai.avgElo ?? 0) - (1920 + 1880 + 1800) / 3) < 1e-9);
  assert.equal(ai.medianElo, 1880);
  assert.equal(ai.p25, 1840);
  assert.equal(ai.p75, 1900);
  assert.equal(ai.minElo, 1800);
  assert.equal(ai.maxElo, 1920);
  assert.equal(ai.spread, 120);
  assert.deepEqual(ai.top3.map(c => c.id), ['openai', 'anthropic', 'deepmind']);

  // ±0.5 cutoff: +12 rising, +6 rising, +0.5 flat
  assert.equal(ai.risingCount, 2);
  assert.equal(ai.fallingCount, 0);
  assert.equal(ai.flatCount, 1);
  assert.ok(Math.abs((ai.avgDelta24h ?? 0) - (12 + 6 + 0.5) / 3) < 1e-9);

  // Stage and policy breakdowns exclude stealth-ai (unranked)
  assert.equal(ai.stageBreakdown.Late, 2);
  assert.equal(ai.stageBreakdown.Subsidiary, 1);
  assert.equal(ai.stageBreakdown.Early, 0);
  assert.equal(ai.policyBreakdown['In-Office'], 1);
  assert.equal(ai.policyBreakdown.Hybrid, 2);
  assert.equal(ai.policyBreakdown.Remote, 0);

  // vsFieldWinProb matches winProbability(sector.medianElo, globalMedianElo)
  const expectedWinProb = winProbability(ai.medianElo!, report.globalMedianElo!);
  assert.ok(Math.abs((ai.vsFieldWinProb ?? 0) - expectedWinProb) < 1e-12);

  // Quant has 2 ranked companies => lowSample === true; -0.5 is flat, -4 is falling
  const quant = report.rows.find(r => r.sector.id === 'quant')!;
  assert.equal(quant.rankedCount, 2);
  assert.equal(quant.lowSample, true);
  assert.equal(quant.fallingCount, 1);
  assert.equal(quant.flatCount, 1);
  assert.equal(quant.risingCount, 0);

  // Empty sector has null metrics
  const crypto = report.rows.find(r => r.sector.id === 'crypto')!;
  assert.equal(crypto.rankedCount, 0);
  assert.equal(crypto.avgElo, null);
  assert.equal(crypto.medianElo, null);
  assert.equal(crypto.vsFieldWinProb, null);
  assert.equal(crypto.lowSample, true);
});

test('sortSectorStats sorts by every comparator and sinks empty sectors to the bottom', () => {
  const companies = [
    co('a1', 1900, ['ai'], { delta24h: 10 }),
    co('a2', 1700, ['ai'], { delta24h: 2 }),
    co('a3', 1600, ['ai'], { delta24h: 0 }),
    co('q1', 1860, ['quant'], { delta24h: -2 }),
    co('q2', 1840, ['quant'], { delta24h: -4 }),
    co('d1', 1950, ['devtools'], { delta24h: 15 }),
  ];

  const report = computeSectorReport(companies, TEST_SECTORS);

  // avgElo desc: devtools (1950), quant (1850), ai (1733.3), crypto (null)
  assert.deepEqual(
    sortSectorStats(report.rows, 'avgElo', 'desc').map(r => r.sector.id),
    ['devtools', 'quant', 'ai', 'crypto'],
  );

  // avgElo asc: ai (1733.3), quant (1850), devtools (1950), crypto (null STILL last)
  assert.deepEqual(
    sortSectorStats(report.rows, 'avgElo', 'asc').map(r => r.sector.id),
    ['ai', 'quant', 'devtools', 'crypto'],
  );

  // medianElo desc: devtools (1950), quant (1850), ai (1700), crypto (null)
  assert.deepEqual(
    sortSectorStats(report.rows, 'medianElo', 'desc').map(r => r.sector.id),
    ['devtools', 'quant', 'ai', 'crypto'],
  );

  // topLeader desc: devtools (1950), ai (1900), quant (1860), crypto (null)
  assert.deepEqual(
    sortSectorStats(report.rows, 'topLeader', 'desc').map(r => r.sector.id),
    ['devtools', 'ai', 'quant', 'crypto'],
  );

  // avgDelta24h desc: devtools (+15), ai (+4), quant (-3), crypto (null)
  assert.deepEqual(
    sortSectorStats(report.rows, 'avgDelta24h', 'desc').map(r => r.sector.id),
    ['devtools', 'ai', 'quant', 'crypto'],
  );

  // rankedCount desc: ai (3), quant (2), devtools (1), crypto (0)
  assert.deepEqual(
    sortSectorStats(report.rows, 'rankedCount', 'desc').map(r => r.sector.id),
    ['ai', 'quant', 'devtools', 'crypto'],
  );

  // Highlights: highestAvg=devtools, fastestMomentum=devtools, widestSpread=ai (300)
  const highlights = pickSectorHighlights(report.rows);
  assert.equal(highlights.highestAvg?.sector.id, 'devtools');
  assert.equal(highlights.fastestMomentum?.sector.id, 'devtools');
  assert.equal(highlights.widestSpread?.sector.id, 'ai');
});
