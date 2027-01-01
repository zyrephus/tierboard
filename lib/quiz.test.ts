// node --experimental-strip-types --test lib/quiz.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  QUIZ_STATS_KEY,
  buildCompareSlug,
  computeRankedOrder,
  countEligibleQuizPairs,
  defaultQuizStats,
  evaluateQuizPick,
  formatQuizShareText,
  getDifficultyForStreak,
  getQuizTitle,
  getUtcDateKey,
  isQuizRanked,
  loadQuizStats,
  pickQuizPair,
  pushRecentIds,
  quizWinProbability,
  recordQuizRoundStat,
  saveQuizStats,
} from './quiz.ts';
import { isRanked, winProbability } from './company.ts';
import type { CompanyState } from './types.ts';

function co(
  id: string,
  elo: number,
  sectors: string[],
  games = 100,
  rank: number | null = null,
): CompanyState {
  return {
    id,
    name: id.toUpperCase(),
    tagline: `${id} tagline`,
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
    rankPrev: rank,
    rank,
  };
}

function makeRng(seed = 42): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const POOL: CompanyState[] = [
  co('openai', 1920, ['ai']),
  co('anthropic', 1905, ['ai']),
  co('jane-street', 1890, ['quant']),
  co('citadel', 1855, ['quant']),
  co('stripe', 1810, ['fintech', 'unicorn']),
  co('nvidia', 1795, ['hardware', 'ai']),
  co('deepmind', 1780, ['ai', 'bigtech']),
  co('hrt', 1755, ['quant']),
  co('meta', 1720, ['bigtech']),
  co('google', 1705, ['bigtech']),
  co('anduril', 1680, ['defense', 'unicorn']),
  co('vercel', 1650, ['devtools', 'startup']),
  co('figma', 1630, ['devtools', 'unicorn']),
  co('linear', 1610, ['devtools', 'startup']),
  co('unranked-newco', 1500, ['ai', 'startup'], 0),
];

test('isQuizRanked and quizWinProbability match lib/company.ts exactly', () => {
  for (const c of POOL) {
    assert.equal(isQuizRanked(c), isRanked(c));
  }
  assert.equal(quizWinProbability(1800, 1680), winProbability(1800, 1680));
  assert.equal(quizWinProbability(1500, 1500), winProbability(1500, 1500));
});

test('never selects unranked companies or equal-Aura ties', () => {
  const tiedPool = [
    co('tie-a', 1700, ['ai'], 50),
    co('tie-b', 1700, ['ai'], 50),
    co('unranked', 1950, ['ai'], 0),
  ];
  assert.equal(pickQuizPair(tiedPool, { streak: 0, rng: makeRng(1) }), null);

  // Add one distinct ranked company -> only pairs with unequal Elo are allowed
  tiedPool.push(co('distinct', 1820, ['ai'], 50));
  const rng = makeRng(7);
  for (let i = 0; i < 40; i++) {
    const pair = pickQuizPair(tiedPool, { streak: i % 8, rng });
    assert.ok(pair !== null);
    assert.notEqual(pair[0].elo, pair[1].elo);
    assert.ok(isRanked(pair[0]) && isRanked(pair[1]));
  }
});

test('progressive difficulty bands follow streak thresholds', () => {
  assert.equal(getDifficultyForStreak(0).band, 'easy');
  assert.equal(getDifficultyForStreak(1).band, 'easy');
  assert.equal(getDifficultyForStreak(2).band, 'medium');
  assert.equal(getDifficultyForStreak(4).band, 'medium');
  assert.equal(getDifficultyForStreak(5).band, 'brutal');
  assert.equal(getDifficultyForStreak(15).band, 'brutal');

  const rng = makeRng(99);
  for (let i = 0; i < 30; i++) {
    const easy = pickQuizPair(POOL, { streak: 0, rng })!;
    const easyGap = Math.abs(easy[0].elo - easy[1].elo);
    assert.ok(easyGap >= 100 && easyGap <= 260, `easy gap ${easyGap} out of [100, 260]`);

    const medium = pickQuizPair(POOL, { streak: 3, rng })!;
    const medGap = Math.abs(medium[0].elo - medium[1].elo);
    assert.ok(medGap >= 45 && medGap <= 130, `medium gap ${medGap} out of [45, 130]`);

    const brutal = pickQuizPair(POOL, { streak: 6, rng })!;
    const brutalGap = Math.abs(brutal[0].elo - brutal[1].elo);
    assert.ok(brutalGap >= 10 && brutalGap <= 65, `brutal gap ${brutalGap} out of [10, 65]`);
  }
});

test('easy mode falls back to widest available gap when pool has no 100-260 gap', () => {
  const tightPool = [
    co('a', 1500, ['ai']),
    co('b', 1525, ['ai']),
    co('c', 1570, ['ai']),
  ];
  // Widest available gap is a vs c = 70
  const pair = pickQuizPair(tightPool, { streak: 0, rng: makeRng(3) })!;
  assert.equal(Math.abs(pair[0].elo - pair[1].elo), 70);
});

test('brutal mode falls back to tightest available gap when pool only has huge gaps', () => {
  const widePool = [
    co('a', 1400, ['ai']),
    co('b', 1520, ['ai']),
    co('c', 1800, ['ai']),
  ];
  // Tightest available gap is a vs b = 120
  const pair = pickQuizPair(widePool, { streak: 7, rng: makeRng(5) })!;
  assert.equal(Math.abs(pair[0].elo - pair[1].elo), 120);
});

test('avoids repeating companies from last 10 rounds when pool allows, with safe fallback on small pools', () => {
  // Large 26-company pool: 10 consecutive rounds should have 20 completely distinct companies
  const largePool: CompanyState[] = Array.from({ length: 26 }, (_, i) =>
    co(`co-${i}`, 1500 + i * 20, ['ai']),
  );
  const rng = makeRng(123);
  let recent: string[] = [];
  const seen = new Set<string>();
  for (let r = 0; r < 10; r++) {
    const pair = pickQuizPair(largePool, { streak: r, recentIds: recent, rng })!;
    assert.ok(!seen.has(pair[0].id), `repeated ${pair[0].id} in round ${r}`);
    assert.ok(!seen.has(pair[1].id), `repeated ${pair[1].id} in round ${r}`);
    seen.add(pair[0].id);
    seen.add(pair[1].id);
    recent = pushRecentIds(recent, [pair[0].id, pair[1].id], 10);
  }
  assert.equal(seen.size, 20);

  // Small 4-company pool: never returns null or repeats the exact previous pair back-to-back
  const smallPool = POOL.slice(0, 4);
  let smallRecent: string[] = [];
  let prevKey = '';
  for (let r = 0; r < 15; r++) {
    const pair = pickQuizPair(smallPool, { streak: r, recentIds: smallRecent, rng })!;
    assert.ok(pair !== null);
    const key = [pair[0].id, pair[1].id].sort().join(':');
    assert.notEqual(key, prevKey);
    prevKey = key;
    smallRecent = pushRecentIds(smallRecent, [pair[0].id, pair[1].id], 10);
  }
});

test('same-sector hard mode only emits pairs sharing >= 1 sector', () => {
  const rng = makeRng(77);
  assert.ok(countEligibleQuizPairs(POOL, true) > 0);

  for (let i = 0; i < 40; i++) {
    const pair = pickQuizPair(POOL, { streak: i % 7, sameSectorOnly: true, rng })!;
    assert.ok(pair !== null);
    const shared = pair[0].sectors.filter(s => pair[1].sectors.includes(s));
    assert.ok(shared.length >= 1, `expected shared sector between ${pair[0].id} and ${pair[1].id}`);
    assert.notEqual(pair[0].elo, pair[1].elo);
  }

  const disjointPool = [co('only-ai', 1800, ['ai']), co('only-quant', 1700, ['quant'])];
  assert.equal(pickQuizPair(disjointPool, { streak: 0, sameSectorOnly: true, rng }), null);
});

test('rank titles map accurately across all streak brackets', () => {
  assert.equal(getQuizTitle(0), 'Intern');
  assert.equal(getQuizTitle(1), 'Intern');
  assert.equal(getQuizTitle(2), 'Observer');
  assert.equal(getQuizTitle(4), 'Observer');
  assert.equal(getQuizTitle(5), 'Recruiter');
  assert.equal(getQuizTitle(7), 'Recruiter');
  assert.equal(getQuizTitle(8), 'Staff Calibrator');
  assert.equal(getQuizTitle(11), 'Staff Calibrator');
  assert.equal(getQuizTitle(12), 'Prestige Oracle');
  assert.equal(getQuizTitle(25), 'Prestige Oracle');
});

test('evaluateQuizPick identifies winner, consensus percentages, and round metadata', () => {
  const a = co('openai', 1920, ['ai']);
  const b = co('stripe', 1800, ['fintech']);

  const hit = evaluateQuizPick([a, b], 'openai', 1, 0);
  assert.equal(hit.correct, true);
  assert.equal(hit.winnerId, 'openai');
  assert.equal(hit.eloGap, 120);
  assert.equal(hit.pctA + hit.pctB, 100);
  // +120 Elo => 10/11 ~= 91%
  assert.equal(hit.pctA, 91);
  assert.equal(hit.pctB, 9);
  assert.equal(hit.band, 'easy');

  const miss = evaluateQuizPick([a, b], 'stripe', 2, 5);
  assert.equal(miss.correct, false);
  assert.equal(miss.winnerId, 'openai');
  assert.equal(miss.band, 'brutal');
});

test('localStorage persistence handles load, save, UTC daily rollover, and errors safely', () => {
  const backing = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => { backing.set(k, v); },
  };

  const day1 = new Date('2027-01-01T12:00:00Z');
  const day2 = new Date('2027-01-02T01:00:00Z');
  assert.equal(getUtcDateKey(day1), '2027-01-01');

  let stats = loadQuizStats(mockStorage, day1);
  assert.deepEqual(stats, defaultQuizStats('2027-01-01'));

  stats = recordQuizRoundStat(stats, true, 1, day1);
  stats = recordQuizRoundStat(stats, true, 2, day1);
  stats = recordQuizRoundStat(stats, false, 0, day1);
  saveQuizStats(stats, mockStorage);

  const reloadedSameDay = loadQuizStats(mockStorage, day1);
  assert.deepEqual(reloadedSameDay, {
    bestStreak: 2,
    totalCorrect: 2,
    totalPlayed: 3,
    dailyBest: 2,
    dailyDate: '2027-01-01',
  });
  assert.ok(backing.has(QUIZ_STATS_KEY));

  // Next UTC day resets dailyBest while preserving all-time stats
  const reloadedNextDay = loadQuizStats(mockStorage, day2);
  assert.deepEqual(reloadedNextDay, {
    bestStreak: 2,
    totalCorrect: 2,
    totalPlayed: 3,
    dailyBest: 0,
    dailyDate: '2027-01-02',
  });

  // Throwing / private-mode storage never throws
  const brokenStorage = {
    getItem: () => { throw new Error('SecurityError'); },
    setItem: () => { throw new Error('QuotaExceededError'); },
  };
  assert.deepEqual(loadQuizStats(brokenStorage, day1), defaultQuizStats('2027-01-01'));
  assert.doesNotThrow(() => saveQuizStats(stats, brokenStorage));

  // Corrupt JSON falls back cleanly
  backing.set(QUIZ_STATS_KEY, '{not-json');
  assert.deepEqual(loadQuizStats(mockStorage, day1), defaultQuizStats('2027-01-01'));
});

test('formatQuizShareText outputs compact Wordle-style trail, stats, title, and URL', () => {
  const text = formatQuizShareText({
    streak: 5,
    bestStreak: 9,
    rounds: [
      { correct: true },
      { correct: true },
      { correct: true },
      { correct: true },
      { correct: true },
      { correct: false },
    ],
    sameSectorOnly: true,
  });

  assert.equal(
    text,
    [
      'TierBoard Higher or Lower [Same-Sector] — Streak 5',
      'Title: Recruiter · Best: 9',
      '🟩🟩🟩🟩🟩🟥',
      'tierboard.xyz/quiz',
    ].join('\n'),
  );

  const standard = formatQuizShareText({
    streak: 0,
    bestStreak: 4,
    rounds: [{ correct: false }],
  });
  assert.ok(standard.includes('Title: Intern · Best: 4'));
  assert.ok(standard.includes('🟥'));
  assert.ok(standard.includes('tierboard.xyz/quiz'));
  assert.ok(!standard.includes('[Same-Sector]'));
});

test('computeRankedOrder and buildCompareSlug are deterministic', () => {
  const ranks = computeRankedOrder(POOL);
  assert.equal(ranks['openai'], 1);
  assert.equal(ranks['anthropic'], 2);
  assert.equal(ranks['unranked-newco'], undefined);
  assert.equal(buildCompareSlug('openai', 'anthropic'), 'openai-vs-anthropic');
});
