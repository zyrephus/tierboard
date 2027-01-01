// node --experimental-strip-types --test lib/career.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tierFor } from './tier.ts';
import {
  CAREER_PRESETS,
  MAX_CAREER_STOPS,
  computeCareerScore,
  decodeCareerPath,
  encodeCareerPath,
  evaluateNextOffer,
  formatCareerSummary,
  resolveCareerPreset,
  topPercentFor,
} from './career.ts';
import type { CareerStop } from './career.ts';
import type { CompanyState } from './types.ts';

function makeCompany(
  id: string,
  name: string,
  elo: number,
  sectors: string[],
  opts: { games?: number; hqCity?: string | null } = {},
): CompanyState {
  const games = opts.games ?? 100;
  return {
    id,
    name,
    tagline: `${name} tagline`,
    sectors,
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
    rank: null,
    hqCity: opts.hqCity ?? 'San Francisco',
  };
}

function buildLargeBoard(): Record<string, CompanyState> {
  const list: CompanyState[] = [
    makeCompany('openai', 'OpenAI', 1920, ['ai'], { hqCity: 'San Francisco' }),
    makeCompany('anthropic', 'Anthropic', 1905, ['ai'], { hqCity: 'San Francisco' }),
    makeCompany('jane-street', 'Jane Street', 1890, ['quant'], { hqCity: 'New York' }),
    makeCompany('citadel', 'Citadel', 1855, ['quant'], { hqCity: 'Miami' }),
    makeCompany('stripe', 'Stripe', 1810, ['fintech', 'unicorn'], { hqCity: 'South San Francisco, CA' }),
    makeCompany('nvidia', 'NVIDIA', 1795, ['hardware', 'ai'], { hqCity: 'Santa Clara' }),
    makeCompany('hudson-river', 'Hudson River Trading', 1755, ['quant'], { hqCity: 'New York' }),
    makeCompany('google', 'Google', 1705, ['bigtech'], { hqCity: 'Mountain View' }),
    makeCompany('figma', 'Figma', 1630, ['devtools', 'unicorn'], { hqCity: 'San Francisco' }),
    makeCompany('vercel', 'Vercel', 1650, ['devtools', 'startup'], { hqCity: 'San Francisco' }),
    makeCompany('linear', 'Linear', 1610, ['devtools', 'startup'], { hqCity: 'San Francisco' }),
    makeCompany('unranked-co', 'Unranked Co', 1500, ['startup'], { games: 0, hqCity: 'Austin' }),
  ];

  // Fill out 240 ranked companies total so S/A/B/C/D tier boundaries are all exercisable
  for (let i = 0; i < 229; i++) {
    const id = `bench-${String(i + 1).padStart(3, '0')}`;
    const elo = 1600 - i * 2;
    list.push(makeCompany(id, `Bench ${i + 1}`, elo, ['startup'], { hqCity: 'Austin' }));
  }

  return Object.fromEntries(list.map(c => [c.id, c]));
}

test('computeCareerScore calculates tenure-weighted aura, peak stop, climb, and breadth accurately', () => {
  const board = buildLargeBoard();
  const stops: CareerStop[] = [
    { companyId: 'google', years: 2, stage: 'newgrad' },   // 1705 * 2 = 3410
    { companyId: 'stripe', years: 2, stage: 'mid' },       // 1810 * 2 = 3620
    { companyId: 'openai', years: 1, stage: 'senior' },    // 1920 * 1 = 1920
  ];

  const score = computeCareerScore(stops, board);

  // (3410 + 3620 + 1920) / 5 = 1790
  assert.equal(score.weightedAura, 1790);
  assert.equal(score.peakAura, 1920);
  assert.equal(score.peakStop?.companyId, 'openai');
  assert.equal(score.netDelta, 1920 - 1705);
  assert.equal(score.totalYears, 5);
  assert.equal(score.rankedStopCount, 3);
  assert.equal(score.tier, 'S');
  assert.deepEqual(score.uniqueStages, ['newgrad', 'mid', 'senior']);
  assert.deepEqual(score.uniqueHqCities, ['Mountain View', 'South San Francisco, CA', 'San Francisco']);
  assert.deepEqual(
    score.trajectoryPoints.map(pt => pt.stepDelta),
    [null, 105, 110],
  );
  assert.ok(score.sectorIds.includes('ai'));
  assert.ok(score.sectorIds.includes('fintech'));
  assert.ok(score.sectorIds.includes('bigtech'));
});

test('computeCareerScore ignores empty paths, unknown IDs, and unranked (games === 0) companies without dividing by zero', () => {
  const board = buildLargeBoard();

  const empty = computeCareerScore([], board);
  assert.equal(empty.weightedAura, 0);
  assert.equal(empty.peakAura, 0);
  assert.equal(empty.peakStop, null);
  assert.equal(empty.percentile, 0);
  assert.equal(empty.tier, 'D');
  assert.equal(empty.netDelta, 0);
  assert.equal(empty.rankedStopCount, 0);

  const onlyInvalid = computeCareerScore(
    [
      { companyId: 'does-not-exist', years: 3, stage: 'mid' },
      { companyId: 'unranked-co', years: 2, stage: 'senior' },
    ],
    board,
  );
  assert.equal(onlyInvalid.weightedAura, 0);
  assert.equal(onlyInvalid.rankedStopCount, 0);
  assert.equal(onlyInvalid.trajectoryPoints.length, 0);

  const mixed = computeCareerScore(
    [
      { companyId: 'unranked-co', years: 4, stage: 'intern' },
      { companyId: 'stripe', years: 2, stage: 'mid' },
      { companyId: 'ghost', years: 2, stage: 'staff' },
    ],
    board,
  );
  assert.equal(mixed.weightedAura, 1810);
  assert.equal(mixed.rankedStopCount, 1);
  assert.equal(mixed.totalYears, 2);
  assert.equal(mixed.netDelta, 0);
});

test('computeCareerScore respects tier and percentile boundaries across top, mid, and bottom of the board', () => {
  const board = buildLargeBoard();

  // #1 on board -> S tier, 99th percentile (Top 1%)
  const top = computeCareerScore([{ companyId: 'openai', years: 2, stage: 'senior' }], board);
  assert.equal(top.tier, 'S');
  assert.equal(top.percentile, 99);
  assert.equal(topPercentFor(top.percentile), 1);

  // Mid-upper (rank ~35) -> A tier
  const aTier = computeCareerScore([{ companyId: 'bench-024', years: 2, stage: 'mid' }], board);
  assert.equal(aTier.tier, 'A');
  assert.ok(aTier.percentile > 75 && aTier.percentile < 95);

  // Rank ~75 -> B tier
  const bTier = computeCareerScore([{ companyId: 'bench-065', years: 2, stage: 'mid' }], board);
  assert.equal(bTier.tier, 'B');

  // Rank ~150 -> C tier
  const cTier = computeCareerScore([{ companyId: 'bench-140', years: 2, stage: 'mid' }], board);
  assert.equal(cTier.tier, 'C');

  // Bottom of 240-company board -> D tier, 1st percentile (Top 99%)
  const bottom = computeCareerScore([{ companyId: 'bench-229', years: 2, stage: 'mid' }], board);
  assert.equal(bottom.tier, 'D');
  assert.equal(bottom.percentile, 1);
  assert.equal(topPercentFor(bottom.percentile), 99);

  // Verify exact parity with lib/tier.ts tierFor(rank) across every tier band
  for (const [id, expectedRank] of [
    ['openai', 1],
    ['bench-024', 35],
    ['bench-065', 76],
    ['bench-140', 151],
    ['bench-229', 240],
  ] as const) {
    const s = computeCareerScore([{ companyId: id, years: 1, stage: 'mid' }], board);
    assert.equal(s.tier, tierFor(expectedRank));
  }
});

test('encodeCareerPath and decodeCareerPath round-trip cleanly, clamp years, cap at 8, and skip malformed segments', () => {
  const original: CareerStop[] = [
    { companyId: 'google', years: 2, stage: 'newgrad' },
    { companyId: 'stripe', years: 1.5, stage: 'mid' },
    { companyId: 'openai', years: 1, stage: 'senior' },
  ];

  const encoded = encodeCareerPath(original);
  assert.equal(encoded, 'google:2:newgrad,stripe:1.5:mid,openai:1:senior');
  assert.deepEqual(decodeCareerPath(encoded), original);

  // Clamping years (0.1 -> 0.25, 45 -> 20) & ignoring malformed segments
  const messy = [
    'google:0.1:intern',
    'badsegment',
    'stripe:45:staff',
    'missing-stage:2',
    'bad-years:abc:mid',
    'neg-years:-3:mid',
    'zero-years:0:mid',
    'bad-stage:2:ceo',
    'bad$id:2:mid',
    'openai:2:senior',
  ].join(',');

  const decoded = decodeCareerPath(messy);
  assert.deepEqual(decoded, [
    { companyId: 'google', years: 0.25, stage: 'intern' },
    { companyId: 'stripe', years: 20, stage: 'staff' },
    { companyId: 'openai', years: 2, stage: 'senior' },
  ]);

  // Capped at MAX_CAREER_STOPS (8)
  const twelve = Array.from({ length: 12 }, (_, i) => `co-${i}:1:mid`).join(',');
  const capped = decodeCareerPath(twelve);
  assert.equal(capped.length, MAX_CAREER_STOPS);
  assert.equal(capped[0].companyId, 'co-0');
  assert.equal(capped[7].companyId, 'co-7');

  assert.deepEqual(decodeCareerPath(''), []);
  assert.deepEqual(decodeCareerPath(null), []);
});

test('evaluateNextOffer produces positive delta, negative delta, tier shift, and null for unranked/unknown', () => {
  const board = buildLargeBoard();
  const baseStops: CareerStop[] = [
    { companyId: 'bench-030', years: 2, stage: 'newgrad' }, // ~rank 41, A tier, elo 1542
  ];

  const upgrade = evaluateNextOffer(baseStops, 'openai', board, 2);
  assert.ok(upgrade);
  assert.equal(upgrade.candidateAura, 1920);
  assert.ok(upgrade.auraDelta > 0);
  assert.ok(upgrade.percentileDelta > 0);
  assert.equal(upgrade.newTier, 'S');
  assert.equal(upgrade.tierChanged, true);

  const downgrade = evaluateNextOffer(baseStops, 'bench-220', board, 2);
  assert.ok(downgrade);
  assert.ok(downgrade.auraDelta < 0);
  assert.ok(downgrade.percentileDelta < 0);
  assert.notEqual(downgrade.newTier, 'A');
  assert.equal(downgrade.tierChanged, true);

  assert.equal(evaluateNextOffer(baseStops, 'unranked-co', board), null);
  assert.equal(evaluateNextOffer(baseStops, 'nonexistent', board), null);
});

test('CAREER_PRESETS resolve dynamically and formatCareerSummary produces readable share text', () => {
  const board = buildLargeBoard();
  for (const preset of CAREER_PRESETS) {
    const stops = resolveCareerPreset(preset, board);
    assert.ok(stops.length >= 2, `Preset ${preset.id} should resolve at least 2 stops`);
    const score = computeCareerScore(stops, board);
    assert.ok(score.weightedAura > 0);
    const summary = formatCareerSummary(score, { ai: 'AI Lab', quant: 'Quant' });
    assert.ok(summary.includes('TierBoard Career Passport'));
    assert.ok(summary.includes('tierboard.xyz/career'));
  }
});
