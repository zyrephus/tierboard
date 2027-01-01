// node --experimental-strip-types --test lib/chartPresets.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHART_PRESETS,
  PRESET_MAX_LINES,
  buildChartRelativeUrl,
  buildChartShareUrl,
  computeWindowDelta,
  findActivePresetId,
  parseChartRange,
} from './chartPresets.ts';
import type { CompanyState } from './types.ts';

const co = (id: string, elo: number, sectors: string[], games = 50): CompanyState => ({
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
});

const sampleCompanies: Record<string, CompanyState> = Object.fromEntries(
  [
    co('openai', 1920, ['ai']),
    co('anthropic', 1905, ['ai']),
    co('jane-street', 1890, ['quant']),
    co('citadel', 1855, ['quant']),
    co('stripe', 1810, ['fintech']),
    co('nvidia', 1795, ['hardware', 'ai']),
    co('deepmind', 1780, ['ai', 'bigtech']),
    co('meta', 1720, ['bigtech']),
    co('google', 1705, ['bigtech']),
    co('vercel', 1650, ['devtools']),
    co('figma', 1630, ['devtools']),
    co('linear', 1610, ['devtools']),
    co('xai', 1760, ['ai']),
    co('mistral', 1740, ['ai']),
    co('cohere', 1700, ['ai']),
    co('perplexity', 1690, ['ai']),
    co('unranked-ai', 2000, ['ai'], 0),
    co('unranked-fintech', 1500, ['fintech'], 0),
  ].map(c => [c.id, c]),
);

test('CHART_PRESETS exports all six expected presets in order', () => {
  assert.deepEqual(
    CHART_PRESETS.map(p => p.label),
    ['Top 5', 'AI Frontier', 'Quant', 'Big Tech', 'Dev Tools', 'Fintech'],
  );
});

test('Top 5 resolves top 5 highest-Aura ranked companies and excludes unranked', () => {
  const top5 = CHART_PRESETS.find(p => p.label === 'Top 5')!;
  assert.deepEqual(top5.resolve(sampleCompanies), [
    'openai',
    'anthropic',
    'jane-street',
    'citadel',
    'stripe',
  ]);
});

test('sector preset caps at MAX_LINES (6) highest-Aura ranked companies', () => {
  const ai = CHART_PRESETS.find(p => p.label === 'AI Frontier')!;
  const resolved = ai.resolve(sampleCompanies);
  assert.equal(resolved.length, PRESET_MAX_LINES);
  assert.deepEqual(resolved, ['openai', 'anthropic', 'nvidia', 'deepmind', 'xai', 'mistral']);
  assert.ok(!resolved.includes('unranked-ai'));
});

test('sector preset handles fewer ranked companies gracefully without crashing', () => {
  const fintech = CHART_PRESETS.find(p => p.label === 'Fintech')!;
  assert.deepEqual(fintech.resolve(sampleCompanies), ['stripe']);

  // Falls back to unranked companies in the sector if none are ranked yet.
  const onlyUnranked = { 'unranked-fintech': co('unranked-fintech', 1520, ['fintech'], 0) };
  assert.deepEqual(fintech.resolve(onlyUnranked), ['unranked-fintech']);

  // Returns empty array when sector has no companies at all.
  assert.deepEqual(fintech.resolve({}), []);
});

test('findActivePresetId matches regardless of selection order', () => {
  assert.equal(findActivePresetId(['citadel', 'jane-street'], sampleCompanies), 'quant');
  assert.equal(findActivePresetId(['openai', 'stripe'], sampleCompanies), null);
  assert.equal(findActivePresetId([], sampleCompanies), null);
});

test('computeWindowDelta computes last - first within active window', () => {
  const pts = [
    { t: 1000, elo: 1700 },
    { t: 3000, elo: 1750 },
    { t: 2000, elo: 1720 },
    { t: 500, elo: 1600 },
  ];
  assert.equal(computeWindowDelta(pts, 1000), 50);
  assert.equal(computeWindowDelta(pts, 1500), 30);
  assert.equal(computeWindowDelta(pts, 2500), null); // only 1 point in window
  assert.equal(computeWindowDelta([], 0), null);
});

test('parseChartRange validates against RANGES case-insensitively', () => {
  assert.equal(parseChartRange('1D'), '1D');
  assert.equal(parseChartRange('3m'), '3M');
  assert.equal(parseChartRange(' all '), 'ALL');
  assert.equal(parseChartRange('2W'), null);
  assert.equal(parseChartRange(''), null);
  assert.equal(parseChartRange(null), null);
});

test('buildChartShareUrl and buildChartRelativeUrl format clean shareable URLs', () => {
  assert.equal(
    buildChartShareUrl('https://tierboard.com/', ['openai', 'anthropic', 'openai'], '3M'),
    'https://tierboard.com/chart?company=openai,anthropic&range=3M',
  );
  assert.equal(
    buildChartShareUrl('https://tierboard.com', [], '1W'),
    'https://tierboard.com/chart?range=1W',
  );
  assert.equal(
    buildChartRelativeUrl(['stripe', 'figma'], 'ALL'),
    '/chart?company=stripe,figma&range=ALL',
  );
});
