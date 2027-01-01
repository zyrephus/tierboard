// node --experimental-strip-types --test lib/datasetExport.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_EXPORT_COLUMNS,
  DEFAULT_EXPORT_COLUMNS,
  DEFAULT_SORT_BY,
  DEFAULT_SORT_DIR,
  EXPORT_COLUMNS,
  decodeExportParams,
  encodeExportParams,
  estimateBytes,
  filterAndSortRows,
  formatBytes,
  toCsv,
  toJson,
  toMarkdownTable,
  toNdjson,
  toTsv,
} from './datasetExport.ts';
import { tierFor } from './tier.ts';
import type { CompanyState } from './types.ts';

function makeCompany(overrides: Partial<CompanyState> & { id: string; name: string }): CompanyState {
  return {
    tagline: 'Tech company',
    sectors: ['ai'],
    elo: 1700,
    startingElo: 1500,
    votes: 1000,
    wins: 600,
    losses: 400,
    delta24h: 5,
    logoUrl: null,
    websiteUrl: 'https://example.com',
    games: 500,
    indexSe: 7.2,
    stage: 'Late',
    hqCity: 'San Francisco',
    foundedYear: 2018,
    employeeCount: 1200,
    employeeBand: '1k–10k',
    valuation: '$10B',
    workPolicy: 'Hybrid',
    rank: null,
    rankPrev: null,
    ...overrides,
  };
}

const SAMPLE_COMPANIES: CompanyState[] = [
  makeCompany({
    id: 'openai',
    name: 'OpenAI',
    elo: 1920,
    delta24h: 14,
    games: 2410,
    wins: 3120,
    losses: 1700,
    sectors: ['ai'],
    stage: 'Late',
    hqCity: 'San Francisco, CA',
    foundedYear: 2015,
    employeeCount: 3500,
    employeeBand: '1k–10k',
    workPolicy: 'In-Office',
    valuation: '$300B',
    websiteUrl: 'https://openai.com',
  }),
  makeCompany({
    id: 'stripe',
    name: 'Stripe',
    elo: 1810,
    delta24h: 8,
    games: 1990,
    wins: 2290,
    losses: 1690,
    sectors: ['fintech', 'unicorn'],
    stage: 'Late',
    hqCity: 'South San Francisco, CA',
    foundedYear: 2010,
    employeeCount: 8000,
    employeeBand: '1k–10k',
    workPolicy: 'Remote',
    valuation: '$91.5B',
    websiteUrl: 'https://stripe.com',
  }),
  makeCompany({
    id: 'linear',
    name: 'Linear',
    elo: 1610,
    delta24h: 9,
    games: 1075,
    wins: 980,
    losses: 1170,
    sectors: ['devtools', 'startup'],
    stage: 'Early',
    hqCity: null,
    foundedYear: null,
    employeeCount: null,
    employeeBand: '50–250',
    workPolicy: 'Remote',
    valuation: null,
    websiteUrl: null,
  }),
  makeCompany({
    id: 'alpha-tie',
    name: 'Alpha Tie',
    elo: 1750,
    delta24h: -2,
    games: 400,
    wins: 200,
    losses: 200,
    sectors: ['quant'],
    stage: 'Private',
    hqCity: 'New York',
    foundedYear: 2005,
    employeeCount: 450,
    employeeBand: '250–1k',
    workPolicy: 'In-Office',
    valuation: 'Private',
  }),
  makeCompany({
    id: 'beta-tie',
    name: 'Beta Tie',
    elo: 1750,
    delta24h: -2,
    games: 400,
    wins: 200,
    losses: 200,
    sectors: ['quant'],
    stage: 'Private',
    hqCity: 'Chicago',
    foundedYear: 2005,
    employeeCount: 450,
    employeeBand: '250–1k',
    workPolicy: 'Hybrid',
    valuation: 'Private',
  }),
  makeCompany({
    id: 'unranked-co',
    name: 'Unranked Labs',
    elo: 1500,
    delta24h: 0,
    games: 0,
    wins: 0,
    losses: 0,
    sectors: ['ai'],
    stage: 'Early',
    hqCity: 'Austin',
    foundedYear: 2025,
    employeeCount: 12,
    employeeBand: '<50',
    workPolicy: 'Remote',
    valuation: null,
    indexSe: undefined,
  }),
];

test('EXPORT_COLUMNS exposes all 20 expected columns with valid metadata', () => {
  assert.equal(EXPORT_COLUMNS.length, 20);
  const expectedIds = [
    'rank', 'tier', 'id', 'name', 'elo', 'se', 'delta24h', 'games', 'wins', 'losses',
    'winPct', 'stage', 'hqCity', 'foundedYear', 'employeeBand', 'employeeCount',
    'workPolicy', 'valuation', 'sectors', 'website',
  ];
  assert.deepEqual(ALL_EXPORT_COLUMNS, expectedIds);
  assert.ok(DEFAULT_EXPORT_COLUMNS.length >= 4);
});

test('ranking & tier computation matches lib/tier.ts tierFor(rank) and leaves games=0 unranked', () => {
  // Build 210 ranked companies + 1 unranked company to test every tier boundary (S/A/B/C/D).
  const many: CompanyState[] = [];
  for (let i = 1; i <= 210; i++) {
    many.push(
      makeCompany({
        id: `co-${String(i).padStart(3, '0')}`,
        name: `Company ${i}`,
        elo: 2500 - i,
        games: 100,
      }),
    );
  }
  many.push(makeCompany({ id: 'co-unranked', name: 'NewCo', elo: 2600, games: 0 }));

  const rows = filterAndSortRows(many, { sortBy: 'rank', sortDir: 'asc' });
  const boundaryRanks = [1, 20, 21, 50, 51, 100, 101, 200, 201, 210];
  for (const r of boundaryRanks) {
    const row = rows[r - 1];
    assert.equal(row.rank, r);
    assert.equal(row.tier, tierFor(r));
  }

  // Unranked company has rank=null, tier=null and is pushed last when sorting by rank.
  const last = rows[rows.length - 1];
  assert.equal(last.id, 'co-unranked');
  assert.equal(last.rank, null);
  assert.equal(last.tier, null);
});

test('multi-facet filtering (tiers, sectors, stages, workPolicies, minGames, query)', () => {
  const remoteOnly = filterAndSortRows(SAMPLE_COMPANIES, { workPolicies: ['Remote'] });
  assert.deepEqual(
    remoteOnly.map(r => r.id),
    ['stripe', 'linear', 'unranked-co'],
  );

  const remoteRankedTierS = filterAndSortRows(SAMPLE_COMPANIES, {
    tiers: ['S'],
    workPolicies: ['Remote'],
  });
  assert.deepEqual(remoteRankedTierS.map(r => r.id), ['stripe', 'linear']);

  const sectorAndMinGames = filterAndSortRows(SAMPLE_COMPANIES, {
    sectors: ['ai', 'fintech'],
    minGames: 1500,
  });
  assert.deepEqual(sectorAndMinGames.map(r => r.id), ['openai', 'stripe']);

  const stageFilter = filterAndSortRows(SAMPLE_COMPANIES, { stages: ['Private'] });
  assert.deepEqual(stageFilter.map(r => r.id), ['alpha-tie', 'beta-tie']);

  const queryFilter = filterAndSortRows(SAMPLE_COMPANIES, { query: 'chicago' });
  assert.deepEqual(queryFilter.map(r => r.id), ['beta-tie']);
});

test('numeric vs alpha sorting pushes nulls last in both asc and desc with deterministic id tie-break', () => {
  // Tie-break on equal elo (1750): alpha-tie always precedes beta-tie.
  const byEloDesc = filterAndSortRows(SAMPLE_COMPANIES, { sortBy: 'elo', sortDir: 'desc' });
  assert.deepEqual(
    byEloDesc.map(r => r.id),
    ['openai', 'stripe', 'alpha-tie', 'beta-tie', 'linear', 'unranked-co'],
  );

  const byEloAsc = filterAndSortRows(SAMPLE_COMPANIES, { sortBy: 'elo', sortDir: 'asc' });
  assert.deepEqual(
    byEloAsc.map(r => r.id),
    ['unranked-co', 'linear', 'alpha-tie', 'beta-tie', 'stripe', 'openai'],
  );

  // Numeric column with nulls (`foundedYear`): linear (null) MUST be last in BOTH asc and desc.
  const byFoundedAsc = filterAndSortRows(SAMPLE_COMPANIES, { sortBy: 'foundedYear', sortDir: 'asc' });
  assert.equal(byFoundedAsc[0].id, 'alpha-tie');
  assert.equal(byFoundedAsc[1].id, 'beta-tie');
  assert.equal(byFoundedAsc[byFoundedAsc.length - 1].id, 'linear');

  const byFoundedDesc = filterAndSortRows(SAMPLE_COMPANIES, { sortBy: 'foundedYear', sortDir: 'desc' });
  assert.equal(byFoundedDesc[0].id, 'unranked-co');
  assert.equal(byFoundedDesc[byFoundedDesc.length - 1].id, 'linear');

  // Alpha column with nulls (`hqCity`): linear (null) MUST be last in BOTH asc and desc.
  const byHqAsc = filterAndSortRows(SAMPLE_COMPANIES, { sortBy: 'hqCity', sortDir: 'asc' });
  assert.deepEqual(
    byHqAsc.map(r => r.id),
    ['unranked-co', 'beta-tie', 'alpha-tie', 'openai', 'stripe', 'linear'],
  );

  const byHqDesc = filterAndSortRows(SAMPLE_COMPANIES, { sortBy: 'hqCity', sortDir: 'desc' });
  assert.deepEqual(
    byHqDesc.map(r => r.id),
    ['stripe', 'openai', 'alpha-tie', 'beta-tie', 'unranked-co', 'linear'],
  );
});

test('toCsv follows strict RFC 4180 quoting for commas, quotes, and newlines', () => {
  const tricky = filterAndSortRows([
    makeCompany({
      id: 'tricky',
      name: 'Acme "Quantum", Inc.',
      hqCity: 'Line 1\nLine 2',
      valuation: '$1,200M',
      sectors: ['ai', 'hardware'],
      websiteUrl: null,
    }),
  ]);

  const csv = toCsv(tricky, ['name', 'hqCity', 'valuation', 'sectors', 'website']);
  const lines = csv.split('\r\n');
  assert.equal(lines[0], 'Company,HQ,Valuation,Sectors,Website');
  assert.equal(
    lines.slice(1).join('\r\n'),
    '"Acme ""Quantum"", Inc.","Line 1\nLine 2","$1,200M","ai, hardware",',
  );
});

test('toTsv replaces tabs, CR, and LF with spaces and preserves column order', () => {
  const tricky = filterAndSortRows([
    makeCompany({
      id: 'sheet-co',
      name: 'Tab\tCorp',
      hqCity: 'New\r\nYork\nCity',
      valuation: null,
    }),
  ]);

  const tsv = toTsv(tricky, ['hqCity', 'name', 'valuation']);
  const lines = tsv.split('\n');
  assert.equal(lines.length, 2);
  assert.equal(lines[0], 'HQ\tCompany\tValuation');
  assert.equal(lines[1], 'New York City\tTab Corp\t');
});

test('toMarkdownTable escapes pipes, renders nulls as em-dash, and right-aligns numeric columns', () => {
  const tricky = filterAndSortRows([
    makeCompany({
      id: 'pipe-co',
      name: 'Alpha | Beta',
      elo: 1850,
      hqCity: null,
      foundedYear: 2020,
    }),
  ]);

  const md = toMarkdownTable(tricky, ['rank', 'name', 'elo', 'hqCity', 'foundedYear']);
  const lines = md.split('\n');
  assert.equal(lines[0], '| Rank | Company | Aura | HQ | Founded |');
  assert.equal(lines[1], '| ---: | --- | ---: | --- | ---: |');
  assert.equal(lines[2], '| 1 | Alpha \\| Beta | 1850 | — | 2020 |');
});

test('toJson and toNdjson round-trip cleanly with selected keys only in exact order', () => {
  const rows = filterAndSortRows(SAMPLE_COMPANIES.slice(0, 3), {
    sortBy: 'elo',
    sortDir: 'desc',
  });
  const cols = ['hqCity', 'name', 'elo', 'sectors'] as const;

  const jsonStr = toJson(rows, cols);
  const parsedJson = JSON.parse(jsonStr);
  assert.equal(parsedJson.length, 3);
  assert.deepEqual(Object.keys(parsedJson[0]), ['hqCity', 'name', 'elo', 'sectors']);
  assert.equal(parsedJson[0].name, 'OpenAI');
  assert.equal(parsedJson[0].elo, 1920);
  assert.deepEqual(parsedJson[1].sectors, ['fintech', 'unicorn']);
  assert.equal(parsedJson[2].hqCity, null);

  const ndjsonStr = toNdjson(rows, cols);
  const ndLines = ndjsonStr.split('\n');
  assert.equal(ndLines.length, 3);
  const parsedNd = ndLines.map(line => JSON.parse(line));
  assert.deepEqual(parsedNd, parsedJson);
});

test('empty result sets produce valid headers or empty collections across all serializers', () => {
  const cols = ['rank', 'name', 'elo'] as const;
  assert.equal(toCsv([], cols), 'Rank,Company,Aura');
  assert.equal(toTsv([], cols), 'Rank\tCompany\tAura');
  assert.equal(toMarkdownTable([], cols), '| Rank | Company | Aura |\n| ---: | --- | ---: |');
  assert.equal(toJson([], cols), '[]');
  assert.deepEqual(JSON.parse(toJson([], cols)), []);
  assert.equal(toNdjson([], cols), '');
});

test('estimateBytes and formatBytes handle ASCII and multi-byte UTF-8 accurately', () => {
  assert.equal(estimateBytes('abc'), 3);
  assert.equal(estimateBytes('—'), 3); // U+2014 em-dash is 3 bytes in UTF-8
  assert.equal(estimateBytes('1k–10k'), 8); // en-dash is 3 bytes
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1843), '1.8 KB');
  assert.equal(formatBytes(1024 * 1024 * 1.5), '1.50 MB');
});

test('encodeExportParams and decodeExportParams round-trip cleanly and sanitize invalid inputs', () => {
  const state = {
    tiers: ['S', 'A'] as ('S' | 'A')[],
    sectors: ['ai', 'quant'],
    stages: ['Public', 'Late'] as ('Public' | 'Late')[],
    workPolicies: ['Remote'] as ('Remote')[],
    minGames: 500,
    query: 'open ai',
    cols: ['rank', 'tier', 'name', 'elo', 'stage', 'hqCity'] as const,
    sortBy: 'name' as const,
    sortDir: 'asc' as const,
  };

  const encoded = encodeExportParams({
    ...state,
    cols: [...state.cols],
  });
  assert.equal(
    encoded,
    'tier=S,A&sector=ai,quant&stage=Public,Late&policy=Remote&minGames=500&q=open%20ai&cols=rank,tier,name,elo,stage,hqCity&sort=name:asc',
  );

  const decoded = decodeExportParams(`?${encoded}`);
  assert.deepEqual(decoded, {
    ...state,
    cols: [...state.cols],
  });

  // Default state encodes to empty string.
  const defaultEncoded = encodeExportParams({
    tiers: [],
    sectors: [],
    stages: [],
    workPolicies: [],
    minGames: 0,
    query: '',
    cols: [...DEFAULT_EXPORT_COLUMNS],
    sortBy: DEFAULT_SORT_BY,
    sortDir: DEFAULT_SORT_DIR,
  });
  assert.equal(defaultEncoded, '');

  // Invalid / malformed tokens fall back safely.
  const sanitized = decodeExportParams('?tier=S,Z,S&stage=Bogus&policy=Moon&minGames=-5&cols=bogus&sort=nope:sideways');
  assert.deepEqual(sanitized, {
    tiers: ['S'],
    sectors: [],
    stages: [],
    workPolicies: [],
    minGames: 0,
    query: '',
    cols: [...DEFAULT_EXPORT_COLUMNS],
    sortBy: DEFAULT_SORT_BY,
    sortDir: DEFAULT_SORT_DIR,
  });
});
