// node --experimental-strip-types --test lib/pulse.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPulseDigest,
  buildDigestHeadline,
  formatPulseBrief,
} from './pulse.ts';
import { winProbability } from './company.ts';
import type { CompanyState, Sector } from './types.ts';

function makeCompany(overrides: Partial<CompanyState> & { id: string }): CompanyState {
  return {
    name: overrides.name ?? overrides.id,
    tagline: 'Test company tagline',
    sectors: ['ai'],
    elo: 1600,
    startingElo: 1500,
    votes: 200,
    wins: 60,
    losses: 40,
    logoUrl: null,
    websiteUrl: null,
    games: 100,
    indexSe: 7.0,
    stage: 'Growth',
    hqCity: 'San Francisco',
    delta24h: 0,
    rankPrev: null,
    rank: null,
    ...overrides,
  };
}

const SECTORS: Sector[] = [
  { id: 'ai', label: 'AI Lab', tint: 'oklch(0.95 0.04 290)', fg: 'oklch(0.4 0.15 290)' },
  { id: 'quant', label: 'Quant', tint: 'oklch(0.95 0.04 145)', fg: 'oklch(0.4 0.15 145)' },
  { id: 'bigtech', label: 'Big Tech', tint: 'oklch(0.95 0.03 250)', fg: 'oklch(0.4 0.12 250)' },
  { id: 'defense', label: 'Defense', tint: 'oklch(0.95 0.01 220)', fg: 'oklch(0.4 0.05 220)' },
  { id: 'devtools', label: 'Dev Tools', tint: 'oklch(0.95 0.03 275)', fg: 'oklch(0.4 0.15 275)' },
];

const SAMPLE_COMPANIES: CompanyState[] = [
  makeCompany({ id: 'openai', name: 'OpenAI', elo: 1920, delta24h: 14, votes: 4820, wins: 3120, losses: 1700, games: 2410, indexSe: 6.2, sectors: ['ai'] }),
  makeCompany({ id: 'anthropic', name: 'Anthropic', elo: 1905, delta24h: 19, votes: 4510, wins: 2890, losses: 1620, games: 2255, indexSe: 6.5, sectors: ['ai'] }),
  makeCompany({ id: 'jane-street', name: 'Jane Street', elo: 1898, delta24h: 6, votes: 5120, wins: 3340, losses: 1780, games: 2560, indexSe: 5.9, sectors: ['quant'] }),
  makeCompany({ id: 'citadel', name: 'Citadel', elo: 1855, delta24h: -4, votes: 4100, wins: 2480, losses: 1620, games: 2050, indexSe: 6.8, sectors: ['quant'] }),
  makeCompany({ id: 'meta', name: 'Meta', elo: 1720, delta24h: -7, votes: 4320, wins: 2180, losses: 2140, games: 2160, indexSe: 6.9, sectors: ['bigtech'] }),
  makeCompany({ id: 'google', name: 'Google', elo: 1708, delta24h: -3, votes: 4610, wins: 2290, losses: 2320, games: 2305, indexSe: 6.6, sectors: ['bigtech'] }),
  makeCompany({ id: 'anduril', name: 'Anduril', elo: 1680, delta24h: 12, votes: 2890, wins: 1410, losses: 1480, games: 1445, indexSe: 8.1, sectors: ['defense'] }),
  makeCompany({ id: 'linear', name: 'Linear', elo: 1610, delta24h: 0.4, votes: 2150, wins: 980, losses: 1170, games: 1075, indexSe: 8.9, sectors: ['devtools'] }),
  makeCompany({ id: 'new-lab', name: 'New Lab', elo: 1500, delta24h: 0, votes: 0, wins: 0, losses: 0, games: 0, indexSe: 18.0, sectors: ['ai'] }),
];

test('topRisers and topFallers filter by |delta24h| > 0.5 with stable tie-breaking', () => {
  const tied = [
    makeCompany({ id: 'beta', name: 'Beta', elo: 1700, delta24h: 10 }),
    makeCompany({ id: 'alpha', name: 'Alpha', elo: 1700, delta24h: 10 }),
    makeCompany({ id: 'gamma', name: 'Gamma', elo: 1750, delta24h: 10 }),
    makeCompany({ id: 'flat-pos', name: 'FlatPos', elo: 1650, delta24h: 0.5 }),
    makeCompany({ id: 'flat-neg', name: 'FlatNeg', elo: 1640, delta24h: -0.5 }),
    makeCompany({ id: 'drop-b', name: 'DropB', elo: 1620, delta24h: -8 }),
    makeCompany({ id: 'drop-a', name: 'DropA', elo: 1620, delta24h: -8 }),
    makeCompany({ id: 'drop-deep', name: 'DropDeep', elo: 1610, delta24h: -12 }),
  ];

  const digest = buildPulseDigest(tied, SECTORS);
  assert.deepEqual(
    digest.topRisers.map(c => c.id),
    ['gamma', 'alpha', 'beta'],
  );
  assert.deepEqual(
    digest.topFallers.map(c => c.id),
    ['drop-deep', 'drop-a', 'drop-b'],
  );
});

test('neckAndNeckBattles finds adjacent ranked pairs within maxGap and matches winProbability', () => {
  const digest = buildPulseDigest(SAMPLE_COMPANIES, SECTORS, {
    maxGap: 15,
    winProbabilityFn: winProbability,
  });

  // Adjacent pairs within 15:
  // #2 Anthropic (1905) vs #3 Jane Street (1898) -> gap 7
  // #5 Meta (1720) vs #6 Google (1708) -> gap 12
  // #1 OpenAI (1920) vs #2 Anthropic (1905) -> gap 15
  assert.equal(digest.neckAndNeckBattles.length, 3);
  assert.equal(digest.neckAndNeckBattles[0].higher.id, 'anthropic');
  assert.equal(digest.neckAndNeckBattles[0].lower.id, 'jane-street');
  assert.equal(digest.neckAndNeckBattles[0].gap, 7);
  assert.equal(
    digest.neckAndNeckBattles[0].compareHref,
    '/compare/anthropic-vs-jane-street',
  );
  assert.ok(
    Math.abs(
      digest.neckAndNeckBattles[0].winProbHigher - winProbability(1905, 1898),
    ) < 1e-12,
  );
  assert.ok(
    Math.abs(
      digest.neckAndNeckBattles[0].winProbHigher +
        digest.neckAndNeckBattles[0].winProbLower -
        1,
    ) < 1e-12,
  );

  // Tighter configurable maxGap = 10 leaves only the 7-Aura gap battle
  const tight = buildPulseDigest(SAMPLE_COMPANIES, SECTORS, { maxGap: 10 });
  assert.equal(tight.neckAndNeckBattles.length, 1);
  assert.equal(tight.neckAndNeckBattles[0].higher.id, 'anthropic');
});

test('mostDivided sorts by closeness to 50/50 and falls back to games >= 1 on small pools', () => {
  const digest = buildPulseDigest(SAMPLE_COMPANIES, SECTORS);
  // Google: 2290 / 4610 = 0.496746 (dist 0.00325)
  // Meta:   2180 / 4320 = 0.504630 (dist 0.00463)
  assert.equal(digest.mostDivided[0].company.id, 'google');
  assert.equal(digest.mostDivided[1].company.id, 'meta');
  assert.ok(digest.mostDivided[0].splitDistance < digest.mostDivided[1].splitDistance);

  // Small pool fallback when no company has >= 20 games
  const smallPool = [
    makeCompany({ id: 'small-even', games: 6, wins: 3, losses: 3 }),
    makeCompany({ id: 'small-skew', games: 8, wins: 7, losses: 1 }),
  ];
  const smallDigest = buildPulseDigest(smallPool, SECTORS);
  assert.equal(smallDigest.mostDivided.length, 2);
  assert.equal(smallDigest.mostDivided[0].company.id, 'small-even');
  assert.equal(smallDigest.mostDivided[0].winRate, 0.5);
});

test('sectorHeat identifies top surging and cooling sectors', () => {
  const digest = buildPulseDigest(SAMPLE_COMPANIES, SECTORS);
  // AI avg: (14 + 19) / 2 = 16.5 (new-lab excluded because games=0)
  // Defense avg: 12.0
  // Quant avg: (6 - 4) / 2 = 1.0
  // Big Tech avg: (-7 - 3) / 2 = -5.0
  assert.deepEqual(
    digest.sectorHeat.surging.map(s => s.sectorId),
    ['ai', 'defense', 'quant'],
  );
  assert.equal(digest.sectorHeat.surging[0].avgDelta24h, 16.5);
  assert.deepEqual(
    digest.sectorHeat.cooling.map(s => s.sectorId),
    ['bigtech'],
  );
  assert.equal(digest.sectorHeat.cooling[0].avgDelta24h, -5);
});

test('calibratingOrNew surfaces lowest-games entrants first', () => {
  const digest = buildPulseDigest(SAMPLE_COMPANIES, SECTORS, { calibratingLimit: 3 });
  assert.equal(digest.calibratingOrNew[0].company.id, 'new-lab');
  assert.equal(digest.calibratingOrNew[0].status, 'new');
  assert.equal(digest.calibratingOrNew[0].rank, null);
  assert.equal(digest.calibratingOrNew[1].company.id, 'linear');
  assert.equal(digest.calibratingOrNew[1].status, 'calibrating');
});

test('buildDigestHeadline and formatPulseBrief produce deterministic wire output', () => {
  const digest = buildPulseDigest(SAMPLE_COMPANIES, SECTORS);
  const headline = buildDigestHeadline(digest);

  assert.equal(digest.headline, headline);
  assert.match(headline, /Anthropic leads 24h momentum \(\+19\.0 Aura/);
  assert.match(headline, /Meta slides -7\.0/);
  assert.match(headline, /#2 Anthropic and #3 Jane Street by 7\.0 Aura/);
  assert.match(headline, /consensus odds at \d+%–\d+%/);

  const brief = formatPulseBrief(digest);
  assert.ok(brief.startsWith('TIERBOARD PRESTIGE PULSE'));
  assert.ok(brief.includes('▲ Risers:'));
  assert.ok(brief.includes('▼ Fallers:'));
  assert.ok(brief.includes('⚔ Closest Rivalry:'));
  assert.ok(brief.includes('⚖ Most Divided:'));
  assert.ok(brief.endsWith('tierboard.xyz/pulse'));
});

test('handles empty company pool gracefully without throwing', () => {
  const digest = buildPulseDigest({}, SECTORS);
  assert.equal(digest.indexedCount, 0);
  assert.equal(digest.rankedCount, 0);
  assert.equal(digest.topRisers.length, 0);
  assert.equal(digest.topFallers.length, 0);
  assert.equal(digest.neckAndNeckBattles.length, 0);
  assert.equal(digest.mostDivided.length, 0);
  assert.ok(digest.headline.length > 0);
  assert.ok(formatPulseBrief(digest).endsWith('tierboard.xyz/pulse'));
});
