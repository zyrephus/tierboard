// node --experimental-strip-types --test lib/api-v1.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  API_V1_INDEX_SCALE,
  API_V1_MODEL,
  API_V1_RECENCY_HALF_LIFE_DAYS,
  API_V1_VERSION,
  buildCompanyDetail,
  buildRankedDataset,
  generateWeakEtag,
  isNotModified,
  isValidCompanyId,
  parseRankingsQuery,
  queryRankings,
  toPublicCompanyDto,
  toPublicOfficeDto,
  type RawCompanyRow,
  type RawOfficeRow,
} from './api-v1.ts';

const SAMPLE_ROWS: RawCompanyRow[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    tagline: 'Frontier AI research lab.',
    elo: 1920,
    starting_elo: 1840,
    strength: 3162.27766, // internal DB field — must NEVER appear in DTO
    internal_secret_flag: true,
    votes: 4820,
    wins: 3120,
    losses: 1700,
    delta_24h: 14,
    games: 2410,
    index_se: 6.234,
    logo_url: 'https://cdn.example.com/openai.png',
    website_url: 'https://openai.com',
    stage: 'Late',
    hq_city: 'San Francisco',
    founded_year: 2015,
    employee_count: 3500, // internal DB field — excluded from allowlist
    employee_band: '1k–10k',
    valuation: '$300B',
    work_policy: 'Hybrid',
    core_focus: ['Frontier LLMs', 'Reasoning'],
    description: 'AI research and deployment company.',
    funding_summary: '$40B+ raised',
    company_sectors: [{ sector_id: 'ai' }],
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    tagline: 'AI safety and Claude models.',
    elo: 1905,
    strength: 2371.3737,
    votes: 4510,
    wins: 2890,
    losses: 1620,
    delta_24h: 19,
    games: 2255,
    index_se: 6.5,
    stage: 'Late',
    hq_city: 'San Francisco',
    founded_year: 2021,
    employee_band: '1k–10k',
    valuation: '$61.5B',
    work_policy: 'Hybrid',
    company_sectors: [{ sector_id: 'ai' }],
  },
  {
    id: 'jane-street',
    name: 'Jane Street',
    tagline: 'Quantitative trading firm built on OCaml.',
    elo: 1890,
    strength: 1778.2794,
    votes: 5120,
    wins: 3340,
    losses: 1780,
    delta_24h: 6,
    games: 2560,
    index_se: 5.9,
    stage: 'Private',
    hq_city: 'New York',
    founded_year: 2000,
    employee_band: '1k–10k',
    valuation: 'Private',
    work_policy: 'In-Office',
    company_sectors: [{ sector_id: 'quant' }],
  },
  {
    id: 'stripe',
    name: 'Stripe',
    tagline: 'Financial infrastructure for the internet.',
    elo: 1810,
    votes: 3980,
    wins: 2290,
    losses: 1690,
    delta_24h: 8,
    games: 1990,
    index_se: 7.0,
    stage: 'Late',
    hq_city: 'South San Francisco',
    founded_year: 2010,
    employee_band: '1k–10k',
    valuation: '$91.5B',
    work_policy: 'Remote',
    company_sectors: [{ sector_id: 'fintech' }, { sector_id: 'unicorn' }],
  },
  {
    id: 'nvidia',
    name: 'NVIDIA',
    tagline: 'Accelerated computing and GPUs.',
    elo: 1795,
    votes: 4450,
    wins: 2510,
    losses: 1940,
    delta_24h: 11,
    games: 2225,
    index_se: 6.7,
    stage: 'Public',
    hq_city: 'Santa Clara',
    founded_year: 1993,
    employee_band: '10k+',
    valuation: '$3.2T',
    work_policy: 'In-Office',
    company_sectors: [{ sector_id: 'hardware' }, { sector_id: 'ai' }],
  },
  {
    id: 'deepmind',
    name: 'Google DeepMind',
    tagline: 'AI research laboratory.',
    elo: 1780,
    votes: 3650,
    wins: 2040,
    losses: 1610,
    delta_24h: -3,
    games: 1825,
    index_se: 7.4,
    stage: 'Subsidiary',
    hq_city: 'London',
    founded_year: 2010,
    work_policy: 'Hybrid',
    company_sectors: [{ sector_id: 'ai' }],
  },
  {
    id: 'stealth-newco',
    name: 'Stealth NewCo',
    tagline: 'Brand new unranked startup.',
    elo: 1500,
    votes: 0,
    wins: 0,
    losses: 0,
    delta_24h: 0,
    games: 0,
    index_se: null,
    stage: 'Early',
    hq_city: 'San Francisco',
    founded_year: 2026,
    work_policy: 'In-Office',
    company_sectors: [{ sector_id: 'ai' }],
  },
];

test('toPublicCompanyDto allowlists fields and never leaks raw strength or internal columns', () => {
  const dto = toPublicCompanyDto(SAMPLE_ROWS[0], 1);
  assert.equal(dto.id, 'openai');
  assert.equal(dto.rank, 1);
  assert.equal(dto.tier, 'S');
  assert.equal(dto.aura, 1920);
  assert.equal(dto.indexSe, 6.23);
  assert.equal(dto.url, 'https://tierboard.xyz/company/openai');
  assert.equal('strength' in dto, false);
  assert.equal('starting_elo' in dto, false);
  assert.equal('employee_count' in dto, false);
  assert.equal('internal_secret_flag' in dto, false);
});

test('toPublicOfficeDto allowlists city, region, macroRegion, country, isHq only', () => {
  const raw: RawOfficeRow = {
    id: 99,
    company_id: 'openai',
    city: 'San Francisco',
    region: 'sf',
    macro_region: 'North America',
    country: 'US',
    lat: 37.7749,
    lng: -122.4194,
    is_hq: true,
  };
  const dto = toPublicOfficeDto(raw);
  assert.deepEqual(dto, {
    city: 'San Francisco',
    region: 'sf',
    macroRegion: 'North America',
    country: 'US',
    isHq: true,
  });
  assert.equal('lat' in dto, false);
  assert.equal('lng' in dto, false);
  assert.equal('company_id' in dto, false);
});

test('parseRankingsQuery returns sensible defaults and clamps limit/offset', () => {
  const def = parseRankingsQuery(new URLSearchParams());
  assert.equal(def.ok, true);
  if (def.ok) {
    assert.deepEqual(def.query, {
      sector: null,
      stage: null,
      policy: null,
      tier: null,
      ranked: true,
      q: null,
      sort: 'rank',
      limit: 50,
      offset: 0,
    });
  }

  const clamped = parseRankingsQuery(new URLSearchParams('limit=9999&offset=-12'));
  assert.equal(clamped.ok, true);
  if (clamped.ok) {
    assert.equal(clamped.query.limit, 500);
    assert.equal(clamped.query.offset, 0);
  }

  const minClamped = parseRankingsQuery(new URLSearchParams('limit=0'));
  assert.equal(minClamped.ok, true);
  if (minClamped.ok) {
    assert.equal(minClamped.query.limit, 1);
  }
});

test('parseRankingsQuery normalizes valid enums and rejects invalid ones with structured 400', () => {
  const ok = parseRankingsQuery(
    new URLSearchParams('sector=AI&stage=late&policy=in-office&tier=s&ranked=false&sort=delta24h&q=open'),
  );
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.query.sector, 'ai');
    assert.equal(ok.query.stage, 'Late');
    assert.equal(ok.query.policy, 'In-Office');
    assert.equal(ok.query.tier, 'S');
    assert.equal(ok.query.ranked, false);
    assert.equal(ok.query.sort, 'delta24h');
    assert.equal(ok.query.q, 'open');
  }

  const badCases: [string, string][] = [
    ['tier=F', 'tier'],
    ['stage=MegaCorp', 'stage'],
    ['policy=Teleport', 'policy'],
    ['sort=strength', 'sort'],
    ['ranked=yes', 'ranked'],
    ['limit=abc', 'limit'],
    ['offset=1.5', 'offset'],
    ['sector=bad slug!', 'sector'],
  ];

  for (const [qs, expectedParam] of badCases) {
    const res = parseRankingsQuery(new URLSearchParams(qs));
    assert.equal(res.ok, false, `Expected failure for ${qs}`);
    if (!res.ok) {
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'invalid_parameter');
      assert.equal(res.body.error.parameter, expectedParam);
      assert.ok(res.body.error.message.length > 0);
    }
  }
});

test('queryRankings filters, sorts, paginates, and builds complete v1 envelope', () => {
  const dataset = buildRankedDataset(SAMPLE_ROWS);
  assert.equal(dataset.rankedCount, 6);

  const parsed = parseRankingsQuery(new URLSearchParams('sector=ai&sort=delta24h&limit=2&offset=1'));
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  const env = queryRankings(dataset, parsed.query, '2026-12-31T16:00:00.000Z');
  assert.deepEqual(env.meta, {
    version: API_V1_VERSION,
    model: API_V1_MODEL,
    indexScale: API_V1_INDEX_SCALE,
    recencyHalfLifeDays: API_V1_RECENCY_HALF_LIFE_DAYS,
    total: 4, // openai, anthropic, nvidia, deepmind (stealth-newco excluded because ranked=true)
    returned: 2,
    limit: 2,
    offset: 1,
    rankedCount: 6,
    updatedAt: '2026-12-31T16:00:00.000Z',
  });
  // Sorted by delta24h desc: anthropic (19), openai (14), nvidia (11), deepmind (-3)
  assert.deepEqual(
    env.data.map((c) => c.id),
    ['openai', 'nvidia'],
  );

  // ranked=false includes unranked companies
  const includeUnranked = parseRankingsQuery(new URLSearchParams('sector=ai&ranked=false'));
  assert.equal(includeUnranked.ok, true);
  if (includeUnranked.ok) {
    const allAi = queryRankings(dataset, includeUnranked.query, null);
    assert.equal(allAi.meta.total, 5);
    assert.equal(allAi.data.at(-1)?.id, 'stealth-newco');
    assert.equal(allAi.data.at(-1)?.rank, null);
    assert.equal(allAi.data.at(-1)?.tier, null);
  }
});

test('buildCompanyDetail computes sectorStandings, expectedWinVsField, closestPeers, and offices', () => {
  const dataset = buildRankedDataset(SAMPLE_ROWS);
  const offices: RawOfficeRow[] = [
    { city: 'London', region: 'london', macro_region: 'Europe', country: 'UK', is_hq: false },
    { city: 'San Francisco', region: 'sf', macro_region: 'North America', country: 'US', is_hq: true },
  ];
  const env = buildCompanyDetail('openai', dataset, offices, '2026-12-31T16:00:00.000Z');
  assert.ok(env);
  assert.equal(env.data.rank, 1);
  assert.equal(env.data.tier, 'S');
  assert.deepEqual(env.data.sectorStandings, [{ sectorId: 'ai', rank: 1, total: 4 }]);
  assert.ok(env.data.expectedWinVsField !== null && env.data.expectedWinVsField > 0.7 && env.data.expectedWinVsField < 1);
  assert.equal(env.data.closestPeers.length, 5);
  assert.equal(env.data.closestPeers[0].id, 'anthropic');
  assert.ok(env.data.closestPeers[0].winProbability > 0.5);
  // HQ sorted first
  assert.equal(env.data.offices[0].city, 'San Francisco');
  assert.equal(env.data.offices[0].isHq, true);

  assert.equal(buildCompanyDetail('nonexistent', dataset, [], null), null);
});

test('isValidCompanyId enforces slug allowlist', () => {
  assert.equal(isValidCompanyId('openai'), true);
  assert.equal(isValidCompanyId('jane-street_2'), true);
  assert.equal(isValidCompanyId(''), false);
  assert.equal(isValidCompanyId('OpenAI'), false);
  assert.equal(isValidCompanyId('../etc/passwd'), false);
  assert.equal(isValidCompanyId('a'.repeat(81)), false);
});

test('generateWeakEtag is deterministic and isNotModified handles weak/strong/list/wildcard', () => {
  const payloadA = { meta: { version: 'v1' }, data: [{ id: 'openai', aura: 1920 }] };
  const payloadB = { meta: { version: 'v1' }, data: [{ id: 'openai', aura: 1921 }] };

  const etagA1 = generateWeakEtag(payloadA);
  const etagA2 = generateWeakEtag(payloadA);
  const etagB = generateWeakEtag(payloadB);

  assert.match(etagA1, /^W\/"[0-9a-f]{16}"$/);
  assert.equal(etagA1, etagA2);
  assert.notEqual(etagA1, etagB);

  assert.equal(isNotModified(etagA1, etagA1), true);
  assert.equal(isNotModified(etagA1.replace(/^W\//, ''), etagA1), true);
  assert.equal(isNotModified(`W/"0000000000000000", ${etagA1}`, etagA1), true);
  assert.equal(isNotModified('*', etagA1), true);
  assert.equal(isNotModified(etagB, etagA1), false);
  assert.equal(isNotModified(null, etagA1), false);
});
