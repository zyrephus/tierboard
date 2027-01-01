// node --experimental-strip-types --test lib/voteHistory.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearVoteHistory,
  computePersonalStats,
  loadVoteHistory,
  MAX_VOTE_HISTORY,
  saveVoteHistory,
  VOTE_HISTORY_KEY,
} from './voteHistory.ts';
import type { VoteRecord } from './voteHistory.ts';
import type { CompanyState } from './types.ts';

function makeCompany(id: string, elo: number, sectors: string[]): CompanyState {
  return {
    id,
    name: id,
    tagline: '',
    sectors,
    elo,
    startingElo: 1500,
    votes: 100,
    wins: 50,
    losses: 50,
    logoUrl: null,
    websiteUrl: null,
    games: 50,
    delta24h: 0,
    rankPrev: null,
    rank: null,
  };
}

function withMockStorage(
  storage: Partial<Storage> | undefined,
  fn: () => void,
) {
  const prev = (globalThis as { localStorage?: Storage }).localStorage;
  if (storage === undefined) {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  } else {
    (globalThis as { localStorage?: Storage }).localStorage = storage as Storage;
  }
  try {
    fn();
  } finally {
    if (prev === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prev;
    }
  }
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

test('storage helpers handle SSR (missing localStorage) safely', () => {
  withMockStorage(undefined, () => {
    assert.deepEqual(loadVoteHistory(), []);
    assert.doesNotThrow(() =>
      saveVoteHistory([{ winner: 'a', loser: 'b', delta: 0, ts: 1 }]),
    );
    assert.doesNotThrow(() => clearVoteHistory());
  });
});

test('storage helpers handle private browsing / throwing localStorage safely', () => {
  const throwingStorage: Partial<Storage> = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
    removeItem() {
      throw new Error('SecurityError');
    },
  };

  withMockStorage(throwingStorage, () => {
    assert.deepEqual(loadVoteHistory(), []);
    assert.doesNotThrow(() =>
      saveVoteHistory([{ winner: 'a', loser: 'b', delta: 0, ts: 1 }]),
    );
    assert.doesNotThrow(() => clearVoteHistory());
  });
});

test('storage helpers save, load, cap at 500, filter corrupt entries, and clear', () => {
  const storage = createMemoryStorage();
  withMockStorage(storage, () => {
    // Corrupt JSON returns []
    storage.setItem(VOTE_HISTORY_KEY, '{not valid json');
    assert.deepEqual(loadVoteHistory(), []);

    // Non-array JSON returns []
    storage.setItem(VOTE_HISTORY_KEY, JSON.stringify({ winner: 'a' }));
    assert.deepEqual(loadVoteHistory(), []);

    // Filters malformed entries
    storage.setItem(
      VOTE_HISTORY_KEY,
      JSON.stringify([
        { winner: 'openai', loser: 'anthropic', delta: 0, ts: 100 },
        { winner: '', loser: 'anthropic', delta: 0, ts: 101 },
        { winner: 'stripe', loser: 'vercel', delta: 'bad', ts: 102 },
        null,
      ]),
    );
    assert.deepEqual(loadVoteHistory(), [
      { winner: 'openai', loser: 'anthropic', delta: 0, ts: 100 },
    ]);

    // Capped at MAX_VOTE_HISTORY (500)
    const many: VoteRecord[] = Array.from({ length: MAX_VOTE_HISTORY + 40 }, (_, i) => ({
      winner: `w-${i}`,
      loser: `l-${i}`,
      delta: 0,
      ts: 1000 + i,
    }));
    saveVoteHistory(many);
    const loaded = loadVoteHistory();
    assert.equal(loaded.length, MAX_VOTE_HISTORY);
    assert.equal(loaded[0].winner, 'w-0');
    assert.equal(loaded[MAX_VOTE_HISTORY - 1].winner, `w-${MAX_VOTE_HISTORY - 1}`);

    // Clear removes key
    clearVoteHistory();
    assert.equal(storage.getItem(VOTE_HISTORY_KEY), null);
    assert.deepEqual(loadVoteHistory(), []);
  });
});

test('computePersonalStats returns empty stats for empty history', () => {
  const stats = computePersonalStats([], {});
  assert.deepEqual(stats, {
    totalVotes: 0,
    uniqueCompanies: 0,
    records: {},
    rankedCompanies: [],
    tiers: { S: [], A: [], B: [], C: [], D: [] },
    crowdAgreementPct: null,
    upsetCount: 0,
    sectorAffinity: [],
  });
});

test('computePersonalStats computes records, tier buckets, crowd agreement, upsets (INDEX_SCALE=120), and sector affinity', () => {
  const companies: Record<string, CompanyState> = {
    openai: makeCompany('openai', 1900, ['ai']),
    anthropic: makeCompany('anthropic', 1880, ['ai']),
    stripe: makeCompany('stripe', 1800, ['fintech', 'unicorn']),
    vercel: makeCompany('vercel', 1778, ['devtools']),
    linear: makeCompany('linear', 1700, ['devtools']),
    acme: makeCompany('acme', 1700, ['security']), // single appearance only
  };

  // Check INDEX_SCALE = 120 upset boundary:
  // winProbability(1778, 1800) = 1 / (1 + 10^(22/120)) = 0.3959 < 0.4 -> upset!
  // (Under chess 400 scale, delta -22 would be 0.468 >= 0.4 and NOT an upset.)
  // winProbability(1880, 1900) = 1 / (1 + 10^(20/120)) = 0.4055 >= 0.4 -> NOT an upset, but < 0.5 -> disagrees with crowd.
  const history: VoteRecord[] = [
    // Favorite wins (1900 vs 1800 -> p > 0.5): agrees
    { winner: 'openai', loser: 'stripe', delta: 0, ts: 1 },
    // Favorite wins (1900 vs 1700 -> p > 0.5): agrees
    { winner: 'openai', loser: 'linear', delta: 0, ts: 2 },
    // Mild underdog wins (1880 vs 1900 -> p = 0.4055): disagrees, NOT upset
    { winner: 'anthropic', loser: 'openai', delta: 0, ts: 3 },
    // Upset (1778 vs 1800 -> p = 0.3959 < 0.4): disagrees, IS upset
    { winner: 'vercel', loser: 'stripe', delta: 0, ts: 4 },
    // Equal elo (1700 vs 1700 -> p = 0.5 >= 0.5): agrees
    { winner: 'linear', loser: 'acme', delta: 0, ts: 5 },
    // Favorite wins (1880 vs 1778 -> p > 0.5): agrees
    { winner: 'anthropic', loser: 'vercel', delta: 0, ts: 6 },
    // Favorite wins (1800 vs 1700 -> p > 0.5): agrees
    { winner: 'stripe', loser: 'linear', delta: 0, ts: 7 },
  ];

  const stats = computePersonalStats(history, companies);

  assert.equal(stats.totalVotes, 7);
  assert.equal(stats.uniqueCompanies, 6);

  // Records:
  // anthropic: 2-0 (net +2, 1.00) -> S
  // openai:    2-1 (net +1, 0.667) -> A
  // vercel:    1-1 (net  0, 0.50) -> B
  // stripe:    1-2 (net -1, 0.333) -> C
  // linear:    1-2 (net -1, 0.333) -> C
  // acme:      0-1 (net -1, 0.00) -> D
  assert.equal(stats.records.anthropic.wins, 2);
  assert.equal(stats.records.anthropic.losses, 0);
  assert.equal(stats.records.anthropic.tier, 'S');
  assert.equal(stats.records.openai.tier, 'A');
  assert.equal(stats.records.vercel.tier, 'B');
  assert.equal(stats.records.stripe.tier, 'C');
  assert.equal(stats.records.linear.tier, 'C');
  assert.equal(stats.records.acme.tier, 'D');

  // Ranked order: netWins desc, then winRate desc, then wins desc, then id asc
  assert.deepEqual(
    stats.rankedCompanies.map(c => c.companyId),
    ['anthropic', 'openai', 'vercel', 'linear', 'stripe', 'acme'],
  );

  // Tier buckets
  assert.deepEqual(stats.tiers.S.map(c => c.companyId), ['anthropic']);
  assert.deepEqual(stats.tiers.A.map(c => c.companyId), ['openai']);
  assert.deepEqual(stats.tiers.B.map(c => c.companyId), ['vercel']);
  assert.deepEqual(stats.tiers.C.map(c => c.companyId), ['linear', 'stripe']);
  assert.deepEqual(stats.tiers.D.map(c => c.companyId), ['acme']);

  // Crowd agreement: 5 of 7 agreed -> 71.4%
  assert.equal(stats.crowdAgreementPct, 71.4);
  // Upsets: only vercel over stripe (p = 0.3959 < 0.4)
  assert.equal(stats.upsetCount, 1);

  // Sector affinity (only sectors with >= 2 appearances; 'security' has 1 so excluded)
  // ai: openai (2W, 1L) + anthropic (2W, 0L) = 4W, 1L, 5 apps -> 0.8
  // devtools: vercel (1W, 1L) + linear (1W, 2L) = 2W, 3L, 5 apps -> 0.4
  // fintech: stripe (1W, 2L) = 1W, 2L, 3 apps -> 0.333...
  // unicorn: stripe (1W, 2L) = 1W, 2L, 3 apps -> 0.333...
  assert.deepEqual(
    stats.sectorAffinity.map(s => s.sectorId),
    ['ai', 'devtools', 'fintech', 'unicorn'],
  );
  assert.equal(stats.sectorAffinity[0].wins, 4);
  assert.equal(stats.sectorAffinity[0].losses, 1);
  assert.equal(stats.sectorAffinity[0].appearances, 5);
  assert.ok(Math.abs(stats.sectorAffinity[0].winRate - 0.8) < 1e-12);
});
