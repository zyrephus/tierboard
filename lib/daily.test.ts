// node --experimental-strip-types --test lib/daily.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLOSE_ELO_THRESHOLD,
  DAILY_STORAGE_KEY,
  dailyNumber,
  defaultDailyState,
  formatCountdown,
  formatDailyShareText,
  hashStr,
  loadDailyState,
  msUntilNextUtcMidnight,
  pickDailyRivalry,
  saveDailyState,
  updateDailyStreak,
  utcDayKey,
} from './daily.ts';
import type { CompanyState } from './types.ts';

const co = (id: string, elo: number, games = 50): CompanyState => ({
  id,
  name: id.toUpperCase(),
  tagline: `${id} tagline`,
  sectors: ['ai'],
  elo,
  startingElo: 1500,
  votes: games,
  wins: Math.floor(games / 2),
  losses: Math.ceil(games / 2),
  logoUrl: null,
  websiteUrl: null,
  games,
  delta24h: 0,
  rankPrev: null,
  rank: null,
});

test('utcDayKey formats UTC date as YYYY-MM-DD', () => {
  assert.equal(utcDayKey(new Date('2026-01-01T00:00:00.000Z')), '2026-01-01');
  assert.equal(utcDayKey(new Date('2026-07-09T23:59:59.999Z')), '2026-07-09');
  assert.equal(utcDayKey(new Date('2027-12-31T05:30:00.000Z')), '2027-12-31');
});

test('dailyNumber is 1-indexed since 2026-01-01 UTC', () => {
  assert.equal(dailyNumber(new Date('2026-01-01T00:00:00.000Z')), 1);
  assert.equal(dailyNumber(new Date('2026-01-01T23:59:59.000Z')), 1);
  assert.equal(dailyNumber(new Date('2026-01-02T00:00:00.000Z')), 2);
  assert.equal(dailyNumber(new Date('2026-01-31T12:00:00.000Z')), 31);
  assert.equal(dailyNumber(new Date('2027-01-01T00:00:00.000Z')), 366);
});

test('countdown helpers compute and format time until 00:00 UTC', () => {
  const now = new Date('2026-05-10T21:15:30.000Z');
  const ms = msUntilNextUtcMidnight(now);
  assert.equal(formatCountdown(ms), '02:44:30');
  assert.equal(formatCountdown(0), '00:00:00');
  assert.equal(formatCountdown(-500), '00:00:00');
});

test('hashStr is deterministic and separates adjacent day keys', () => {
  assert.equal(hashStr('2026-05-01'), hashStr('2026-05-01'));
  assert.notEqual(hashStr('2026-05-01'), hashStr('2026-05-02'));
});

test('pickDailyRivalry is deterministic and independent of input order', () => {
  const companies = [
    co('openai', 1920),
    co('anthropic', 1905),
    co('jane-street', 1885),
    co('stripe', 1810),
    co('nvidia', 1795),
    co('meta', 1720),
  ];

  const first = pickDailyRivalry(companies, '2026-06-15');
  const reversed = pickDailyRivalry(companies.slice().reverse(), '2026-06-15');
  assert.ok(first);
  assert.ok(reversed);
  assert.equal(first[0].id, reversed[0].id);
  assert.equal(first[1].id, reversed[1].id);
  assert.notEqual(first[0].id, first[1].id);
});

test('pickDailyRivalry prefers ranked companies and falls back when fewer than 2 ranked', () => {
  const mixed = [
    co('ranked-a', 1800, 100),
    co('ranked-b', 1780, 90),
    co('unranked-c', 1790, 0),
    co('unranked-d', 1795, 0),
  ];

  for (const day of ['2026-02-01', '2026-02-02', '2026-02-03', '2026-02-04']) {
    const pair = pickDailyRivalry(mixed, day);
    assert.ok(pair);
    assert.ok(pair[0].games > 0 && pair[1].games > 0);
  }

  const onlyOneRanked = [co('ranked-a', 1800, 10), co('unranked-b', 1500, 0)];
  const fallback = pickDailyRivalry(onlyOneRanked, '2026-02-01');
  assert.ok(fallback);
  assert.notEqual(fallback[0].id, fallback[1].id);

  assert.equal(pickDailyRivalry([co('solo', 1500, 10)], '2026-02-01'), null);
});

test('pickDailyRivalry prefers close-Aura rivals (|delta| <= 140) when available', () => {
  const companies = [
    co('titan-a', 1950, 100),
    co('titan-b', 1910, 100), // close to titan-a (40)
    co('mid-a', 1500, 100),
    co('low-a', 1200, 100),
  ];

  for (let d = 1; d <= 15; d++) {
    const dayKey = `2026-03-${String(d).padStart(2, '0')}`;
    const pair = pickDailyRivalry(companies, dayKey);
    assert.ok(pair);
    assert.ok(Math.abs(pair[0].elo - pair[1].elo) <= CLOSE_ELO_THRESHOLD);
  }

  // Fallback when no pair is within 140 Aura
  const wide = [co('high', 1900, 100), co('low', 1400, 100)];
  const widePair = pickDailyRivalry(wide, '2026-03-01');
  assert.ok(widePair);
  assert.notEqual(widePair[0].id, widePair[1].id);
});

test('updateDailyStreak increments on consecutive UTC days, resets on gap, and is idempotent', () => {
  let state = defaultDailyState();

  // First answer
  state = updateDailyStreak(state, '2026-05-01', 'openai');
  assert.equal(state.streak, 1);
  assert.equal(state.lastDayKey, '2026-05-01');
  assert.equal(state.lastPickId, 'openai');

  // Idempotent on same day (even if a different pick is passed)
  const sameDay = updateDailyStreak(state, '2026-05-01', 'anthropic');
  assert.equal(sameDay, state);
  assert.equal(sameDay.streak, 1);
  assert.equal(sameDay.lastPickId, 'openai');

  // Consecutive day -> streak 2
  state = updateDailyStreak(state, '2026-05-02', 'anthropic');
  assert.equal(state.streak, 2);
  assert.equal(state.lastDayKey, '2026-05-02');

  // Month boundary consecutive day
  const monthEnd = updateDailyStreak(
    { lastDayKey: '2026-05-31', lastPickId: 'stripe', streak: 4, answeredDays: { '2026-05-31': 'stripe' } },
    '2026-06-01',
    'nvidia',
  );
  assert.equal(monthEnd.streak, 5);

  // Gap > 1 day -> resets to 1
  const afterGap = updateDailyStreak(state, '2026-05-05', 'stripe');
  assert.equal(afterGap.streak, 1);
  assert.equal(afterGap.lastDayKey, '2026-05-05');
});

test('loadDailyState and saveDailyState handle SSR safely and persist via localStorage', () => {
  // In Node (no window), both are safe no-ops
  assert.deepEqual(loadDailyState(), defaultDailyState());
  saveDailyState(defaultDailyState());

  // Mock browser localStorage
  const store = new Map<string, string>();
  const mockWindow = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
    },
  };
  const g = globalThis as unknown as { window?: unknown };
  const prevWindow = g.window;
  g.window = mockWindow;
  try {
    const saved = updateDailyStreak(defaultDailyState(), '2026-08-10', 'openai');
    saveDailyState(saved);
    assert.ok(store.has(DAILY_STORAGE_KEY));
    assert.deepEqual(loadDailyState(), saved);

    // Corrupted JSON falls back cleanly
    store.set(DAILY_STORAGE_KEY, '{bad json');
    assert.deepEqual(loadDailyState(), defaultDailyState());
  } finally {
    if (prevWindow === undefined) delete g.window;
    else g.window = prevWindow;
  }
});

test('formatDailyShareText formats crisp snippet ending with tierboard.xyz/daily', () => {
  const favorite = formatDailyShareText({
    num: 42,
    picked: { name: 'OpenAI' },
    other: { name: 'Anthropic' },
    modelPct: 74.2,
    streak: 5,
  });
  assert.equal(
    favorite,
    'TierBoard Daily #42\nOpenAI > Anthropic (74% model favorite · 5-day streak)\ntierboard.xyz/daily',
  );

  const hotTake = formatDailyShareText({
    num: 7,
    picked: { name: 'Linear' },
    other: { name: 'Google' },
    modelPct: 26,
    streak: 1,
  });
  assert.equal(
    hotTake,
    'TierBoard Daily #7\nLinear > Google (26% hot take)\ntierboard.xyz/daily',
  );
});
