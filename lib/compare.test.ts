// node --experimental-strip-types --test lib/compare.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { winProbability } from './company.ts';
import {
  buildCompareSlug,
  parseCompareSlug,
  computeCompareSummary,
  getPopularRivalries,
  formatTeamSize,
} from './compare.ts';
import type { CompanyState } from './types.ts';

function makeCompany(
  id: string,
  overrides: Partial<CompanyState> = {},
): CompanyState {
  return {
    id,
    name: overrides.name ?? id,
    tagline: overrides.tagline ?? `${id} tagline`,
    sectors: overrides.sectors ?? ['ai'],
    elo: overrides.elo ?? 1700,
    startingElo: overrides.startingElo ?? 1650,
    votes: overrides.votes ?? 1000,
    wins: overrides.wins ?? 600,
    losses: overrides.losses ?? 400,
    logoUrl: null,
    websiteUrl: null,
    games: overrides.games ?? 500,
    delta24h: overrides.delta24h ?? 0,
    rankPrev: overrides.rankPrev ?? null,
    rank: overrides.rank ?? null,
    stage: 'stage' in overrides ? overrides.stage : 'Late',
    hqCity: 'hqCity' in overrides ? overrides.hqCity : 'San Francisco',
    foundedYear: 'foundedYear' in overrides ? overrides.foundedYear : 2018,
    employeeBand: 'employeeBand' in overrides ? overrides.employeeBand : '1k–10k',
    employeeCount: 'employeeCount' in overrides ? overrides.employeeCount : null,
    valuation: 'valuation' in overrides ? overrides.valuation : '$10B',
    workPolicy: 'workPolicy' in overrides ? overrides.workPolicy : 'Hybrid',
    coreFocus: overrides.coreFocus ?? null,
    description: overrides.description ?? null,
    fundingSummary: overrides.fundingSummary ?? null,
  };
}

test('buildCompareSlug produces canonical a-vs-b slugs', () => {
  assert.equal(buildCompareSlug('openai', 'anthropic'), 'openai-vs-anthropic');
  assert.equal(buildCompareSlug('jane-street', 'hudson-river'), 'jane-street-vs-hudson-river');
  assert.equal(buildCompareSlug(' safe_superintelligence ', 'openai '), 'safe_superintelligence-vs-openai');
});

test('parseCompareSlug handles simple, hyphenated, and underscored IDs with dictionary', () => {
  const knownIds = [
    'openai',
    'anthropic',
    'jane-street',
    'hudson-river',
    'safe_superintelligence',
    'citadel',
  ];

  assert.deepEqual(parseCompareSlug('openai-vs-anthropic', knownIds), {
    aId: 'openai',
    bId: 'anthropic',
  });
  assert.deepEqual(parseCompareSlug('jane-street-vs-hudson-river', knownIds), {
    aId: 'jane-street',
    bId: 'hudson-river',
  });
  assert.deepEqual(parseCompareSlug('safe_superintelligence-vs-openai', knownIds), {
    aId: 'safe_superintelligence',
    bId: 'openai',
  });
  // Case-insensitive match returns canonical IDs
  assert.deepEqual(parseCompareSlug('OpenAI-vs-Jane-Street', knownIds), {
    aId: 'openai',
    bId: 'jane-street',
  });
});

test('parseCompareSlug falls back to standard -vs- split when companyIds is empty', () => {
  assert.deepEqual(parseCompareSlug('jane-street-vs-hudson-river', []), {
    aId: 'jane-street',
    bId: 'hudson-river',
  });
  assert.equal(parseCompareSlug('no-separator-here', []), null);
  assert.equal(parseCompareSlug('openai-vs-openai', []), null);
  assert.equal(parseCompareSlug('openai-vs-', []), null);
  assert.equal(parseCompareSlug('-vs-openai', []), null);
  assert.equal(parseCompareSlug('a-vs-b-vs-c', []), null);
});

test('parseCompareSlug resolves ambiguous -vs- inside an ID using companyIds dictionary', () => {
  const knownIds = ['alpha-vs-beta', 'gamma'];
  assert.deepEqual(parseCompareSlug('alpha-vs-beta-vs-gamma', knownIds), {
    aId: 'alpha-vs-beta',
    bId: 'gamma',
  });
});

test('parseCompareSlug rejects unknown IDs and self-comparisons when dictionary is given', () => {
  const knownIds = ['openai', 'anthropic'];
  assert.equal(parseCompareSlug('openai-vs-openai', knownIds), null);
  assert.equal(parseCompareSlug('openai-vs-unknown', knownIds), null);
  assert.equal(parseCompareSlug('unknown-vs-anthropic', knownIds), null);
  assert.equal(parseCompareSlug('', knownIds), null);
});

test('computeCompareSummary calculates Bradley-Terry win prob, gaps, shared sectors, and offices', () => {
  const openai = makeCompany('openai', {
    name: 'OpenAI',
    elo: 1920,
    rank: 1,
    foundedYear: 2015,
    sectors: ['ai', 'unicorn'],
  });
  const anthropic = makeCompany('anthropic', {
    name: 'Anthropic',
    elo: 1800,
    rank: 4,
    foundedYear: 2021,
    sectors: ['ai', 'startup'],
  });

  const officesA = [
    { city: 'San Francisco', is_hq: true },
    { city: 'New York', is_hq: false },
    { city: 'London', is_hq: false },
    { city: 'Dublin', is_hq: false },
  ];
  const officesB = [
    { city: 'san francisco', is_hq: true },
    { city: 'London', is_hq: false },
    { city: 'Seattle', is_hq: false },
  ];

  const summary = computeCompareSummary(openai, anthropic, officesA, officesB);

  // +120 Elo = 10/11 ~= 90.909% and matches lib/company.ts winProbability exactly
  assert.equal(summary.winProbA, winProbability(openai.elo, anthropic.elo));
  assert.ok(Math.abs(summary.winProbA - 10 / 11) < 1e-9);
  assert.ok(Math.abs(summary.winProbA + summary.winProbB - 1) < 1e-12);
  assert.equal(summary.winPctA, 91);
  assert.equal(summary.winPctB, 9);
  assert.equal(summary.winPctA + summary.winPctB, 100);
  assert.equal(summary.favoriteId, 'openai');
  assert.equal(summary.eloGap, 120);
  assert.equal(summary.absEloGap, 120);
  assert.equal(summary.rankGap, 3);
  assert.equal(summary.foundedDiff, 6);
  assert.deepEqual(summary.sharedSectors, ['ai']);
  assert.deepEqual(summary.sharedOfficeCities, ['San Francisco', 'London']);
  assert.deepEqual(summary.uniqueOfficesA, ['New York', 'Dublin']);
  assert.deepEqual(summary.uniqueOfficesB, ['Seattle']);
});

test('computeCompareSummary handles ties and missing optional fields gracefully', () => {
  const a = makeCompany('a', { elo: 1700, rank: null, foundedYear: null, sectors: ['quant'] });
  const b = makeCompany('b', { elo: 1700, rank: 2, foundedYear: 2010, sectors: ['ai'] });

  const summary = computeCompareSummary(a, b, [], []);
  assert.equal(summary.winProbA, 0.5);
  assert.equal(summary.winPctA, 50);
  assert.equal(summary.winPctB, 50);
  assert.equal(summary.favoriteId, null);
  assert.equal(summary.eloGap, 0);
  assert.equal(summary.rankGap, null);
  assert.equal(summary.foundedDiff, null);
  assert.deepEqual(summary.sharedSectors, []);
  assert.deepEqual(summary.sharedOfficeCities, []);
});

test('getPopularRivalries filters to present companies for both mock and live ID sets', () => {
  const mockIds = [
    'openai', 'anthropic', 'jane-street', 'citadel', 'stripe', 'nvidia',
    'deepmind', 'hudson-river', 'meta', 'google', 'anduril', 'vercel', 'figma', 'linear',
  ];
  const mockMap = Object.fromEntries(mockIds.map((id, i) => [id, makeCompany(id, { elo: 1920 - i * 15, rank: i + 1 })]));
  const mockRivalries = getPopularRivalries(mockMap);
  assert.equal(mockRivalries.length, 6);
  assert.equal(mockRivalries[0].slug, 'openai-vs-anthropic');
  assert.ok(mockRivalries.some(r => r.slug === 'jane-street-vs-citadel'));
  assert.ok(mockRivalries.every(r => r.winPctA + r.winPctB === 100));

  const liveSubsetIds = ['openai', 'anthropic', 'jane_street', 'citadel', 'google', 'meta', 'hrt', 'deepmind', 'figma', 'linear'];
  const liveMap = Object.fromEntries(liveSubsetIds.map((id, i) => [id, makeCompany(id, { elo: 1920 - i * 15, rank: i + 1 })]));
  const liveRivalries = getPopularRivalries(liveMap);
  assert.equal(liveRivalries.length, 6);
  assert.ok(liveRivalries.some(r => r.slug === 'jane_street-vs-citadel'));
  assert.ok(liveRivalries.some(r => r.slug === 'jane_street-vs-hrt'));

  // Sparse dataset returns only available rivalries
  const sparse = {
    openai: makeCompany('openai'),
    anthropic: makeCompany('anthropic'),
  };
  const sparseRivalries = getPopularRivalries(sparse);
  assert.equal(sparseRivalries.length, 1);
  assert.equal(sparseRivalries[0].slug, 'openai-vs-anthropic');
});

test('formatTeamSize formats band, count, or fallback dash', () => {
  assert.equal(formatTeamSize({ employeeBand: '1k–10k', employeeCount: 3500 }), '1k–10k (~3,500)');
  assert.equal(formatTeamSize({ employeeBand: '250–1k', employeeCount: null }), '250–1k');
  assert.equal(formatTeamSize({ employeeBand: null, employeeCount: 420 }), '420');
  assert.equal(formatTeamSize({ employeeBand: null, employeeCount: null }), '—');
});
