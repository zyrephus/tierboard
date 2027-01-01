// node --experimental-strip-types --test lib/posterWall.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tierFor } from './tier.ts';
import { SECTORS } from './data.ts';
import {
  POSTER_ASPECTS,
  DEFAULT_WALL_STATE,
  applyWallLens,
  buildPosterSvg,
  decodeWallParams,
  encodeWallParams,
  escapeXml,
  groupCompaniesByTier,
  matchesWallFilter,
  wallTierForRank,
} from './posterWall.ts';
import type { CompanyStage, CompanyState, WorkPolicy } from './types.ts';

function makeCompany(
  id: string,
  elo: number,
  overrides: Partial<CompanyState> = {},
): CompanyState {
  return {
    id,
    name: overrides.name ?? id,
    tagline: overrides.tagline ?? `${id} tagline`,
    sectors: overrides.sectors ?? ['ai'],
    elo,
    startingElo: 1500,
    votes: overrides.votes ?? 100,
    wins: overrides.wins ?? 50,
    losses: overrides.losses ?? 50,
    logoUrl: null,
    websiteUrl: null,
    games: overrides.games ?? 50,
    delta24h: 0,
    rankPrev: null,
    rank: null,
    stage: overrides.stage ?? 'Late',
    hqCity: overrides.hqCity ?? 'San Francisco',
    workPolicy: overrides.workPolicy ?? 'Hybrid',
  };
}

test('tier cutoffs match tierFor() across all boundaries S/A/B/C/D', () => {
  const boundaries = [1, 20, 21, 50, 51, 100, 101, 200, 201, 250];
  for (const rank of boundaries) {
    assert.equal(wallTierForRank(rank), tierFor(rank), `mismatch at rank ${rank}`);
  }

  // Generate 215 ranked companies so all 5 tiers are populated with exact counts:
  // S: 20 (1..20), A: 30 (21..50), B: 50 (51..100), C: 100 (101..200), D: 15 (201..215)
  const companies: CompanyState[] = [];
  for (let i = 1; i <= 215; i++) {
    companies.push(makeCompany(`co-${String(i).padStart(3, '0')}`, 2000 - i));
  }
  const groups = groupCompaniesByTier(companies, tierFor);
  assert.deepEqual(
    groups.map(g => [g.tier, g.companies.length]),
    [
      ['S', 20],
      ['A', 30],
      ['B', 50],
      ['C', 100],
      ['D', 15],
    ],
  );
  assert.equal(groups[0].maxAura, 1999);
  assert.equal(groups[0].minAura, 1980);
  assert.equal(groups[4].maxAura, 1799);
  assert.equal(groups[4].minAura, 1785);
});

test('excludes unranked (games === 0) companies and applies deterministic id tie-break', () => {
  const companies: CompanyState[] = [
    makeCompany('zeta', 1800, { games: 10 }),
    makeCompany('alpha', 1800, { games: 10 }),
    makeCompany('unranked-top', 2200, { games: 0 }),
    makeCompany('beta', 1750, { games: 12 }),
  ];

  const groups = groupCompaniesByTier(companies, tierFor);
  const sIds = groups[0].companies.map(c => c.id);
  assert.deepEqual(sIds, ['alpha', 'zeta', 'beta']);
  assert.deepEqual(
    groups[0].companies.map(c => c.wallRank),
    [1, 2, 3],
  );
});

test('matchesWallFilter handles sector, stage, workPolicy, and query filters', () => {
  const company = makeCompany('jane-street', 1890, {
    name: 'Jane Street',
    sectors: ['quant'],
    stage: 'Private' as CompanyStage,
    workPolicy: 'In-Office' as WorkPolicy,
    hqCity: 'New York',
    tagline: 'Quantitative trading firm',
  });

  assert.equal(matchesWallFilter(company, { sector: 'quant' }), true);
  assert.equal(matchesWallFilter(company, { sector: 'ai' }), false);
  assert.equal(matchesWallFilter(company, { stage: 'Private' }), true);
  assert.equal(matchesWallFilter(company, { stage: 'Public' }), false);
  assert.equal(matchesWallFilter(company, { workPolicy: 'In-Office' }), true);
  assert.equal(matchesWallFilter(company, { workPolicy: 'Remote' }), false);
  assert.equal(matchesWallFilter(company, { query: 'new york' }), true);
  assert.equal(matchesWallFilter(company, { query: 'san francisco' }), false);
});

test('spotlight keeps all ranked firms while dimming non-matches; filter hides non-matches', () => {
  const companies = [
    makeCompany('openai', 1920, { sectors: ['ai'] }),
    makeCompany('jane-street', 1890, { sectors: ['quant'] }),
    makeCompany('citadel', 1855, { sectors: ['quant'] }),
    makeCompany('stripe', 1810, { sectors: ['fintech'] }),
  ];
  const groups = groupCompaniesByTier(companies, tierFor);

  const spotlight = applyWallLens(groups, { sector: 'quant' }, 'spotlight');
  assert.equal(spotlight.totalRanked, 4);
  assert.equal(spotlight.matchedCount, 2);
  assert.equal(spotlight.visibleCount, 4);
  assert.equal(spotlight.dimmedCount, 2);
  assert.deepEqual(
    spotlight.groups[0].items.map(i => [i.company.id, i.dimmed]),
    [
      ['openai', true],
      ['jane-street', false],
      ['citadel', false],
      ['stripe', true],
    ],
  );

  const filtered = applyWallLens(groups, { sector: 'quant' }, 'filter');
  assert.equal(filtered.totalRanked, 4);
  assert.equal(filtered.matchedCount, 2);
  assert.equal(filtered.visibleCount, 2);
  assert.equal(filtered.dimmedCount, 0);
  assert.deepEqual(
    filtered.groups[0].items.map(i => i.company.id),
    ['jane-street', 'citadel'],
  );
});

test('escapeXml escapes &, <, >, ", and \' cleanly', () => {
  const raw = `A&B <Corp> "Alpha" 'Beta'`;
  assert.equal(escapeXml(raw), 'A&amp;B &lt;Corp&gt; &quot;Alpha&quot; &apos;Beta&apos;');
});

test('buildPosterSvg produces valid standalone sRGB SVG across all 3 aspect presets and escapes XML', () => {
  const companies = [
    makeCompany('ab-corp', 1920, { name: `A&B<C>"D"'E'`, sectors: ['ai'] }),
    makeCompany('jane-street', 1890, { name: 'Jane Street', sectors: ['quant'] }),
  ];
  const groups = groupCompaniesByTier(companies, tierFor);

  for (const [aspectKey, spec] of Object.entries(POSTER_ASPECTS) as [
    keyof typeof POSTER_ASPECTS,
    (typeof POSTER_ASPECTS)[keyof typeof POSTER_ASPECTS],
  ][]) {
    const svg = buildPosterSvg(groups, {
      aspect: aspectKey,
      theme: aspectKey === 'print' ? 'paper' : 'grid',
      density: 'balanced',
      mode: 'spotlight',
      filter: { sector: 'quant' },
      totalVotes: 12345,
      sectors: SECTORS,
    });

    assert.ok(svg.startsWith('<svg '), `expected <svg start for ${aspectKey}`);
    assert.ok(svg.endsWith('</svg>'), `expected </svg> end for ${aspectKey}`);
    assert.ok(svg.includes(`width="${spec.width}"`), `width mismatch for ${aspectKey}`);
    assert.ok(svg.includes(`height="${spec.height}"`), `height mismatch for ${aspectKey}`);
    assert.ok(svg.includes(`viewBox="0 0 ${spec.width} ${spec.height}"`), `viewBox mismatch for ${aspectKey}`);
    assert.ok(svg.includes('tierboard.xyz/wall'), `missing stamp for ${aspectKey}`);
    assert.ok(svg.includes('12,345 VOTES'), `missing vote count for ${aspectKey}`);
    assert.ok(svg.includes('opacity="0.18"'), `missing spotlight dimming for ${aspectKey}`);
    assert.ok(
      svg.includes('A&amp;B&lt;C&gt;&quot;D&quot;&apos;E&apos;'),
      `company name was not XML-escaped in ${aspectKey}`,
    );
    assert.ok(!svg.includes('<C>'), `raw unescaped tag leaked in ${aspectKey}`);
    assert.ok(!svg.includes('oklch('), `oklch() must not appear in exported SVG (${aspectKey})`);
  }
});

test('encodeWallParams and decodeWallParams parse and round-trip URL parameters', () => {
  const decoded = decodeWallParams(
    '?sector=quant&mode=spotlight&density=compact&aspect=print&theme=paper&stage=Private&policy=In-Office&aura=0&ranks=0&q=jane',
  );
  assert.deepEqual(decoded, {
    sector: 'quant',
    stage: 'Private',
    workPolicy: 'In-Office',
    query: 'jane',
    mode: 'spotlight',
    density: 'compact',
    aspect: 'print',
    theme: 'paper',
    showAura: false,
    showRanks: false,
  });

  const encoded = encodeWallParams(decoded);
  assert.deepEqual(decodeWallParams(encoded), decoded);

  // Invalid / unknown enum values fall back safely to defaults
  const fallback = decodeWallParams('?mode=bogus&density=huge&aspect=4x3&theme=neon&stage=Alien');
  assert.deepEqual(fallback, DEFAULT_WALL_STATE);

  // Default state encodes to an empty query string
  assert.equal(encodeWallParams(DEFAULT_WALL_STATE), '');
});
