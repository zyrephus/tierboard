// node --experimental-strip-types --test lib/arena.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ARENA_STATS_KEY,
  UPSET_THRESHOLD,
  arenaVotePenalty,
  computeAchievedStreak,
  evaluateVoteOutcome,
  findArenaMode,
  getArenaModeStats,
  getArenaModes,
  getArenaPool,
  getFeaturedArenaModes,
  isEditableEventTarget,
  pickArenaChallenger,
  pickArenaFreshPair,
  readArenaStats,
  recordArenaVoteStat,
  type StorageLike,
} from './arena.ts';
import { SECTORS } from './data.ts';
import { tierFor } from './tier.ts';
import { winProbability } from './company.ts';
import { advanceGauntlet, skipGauntlet, STREAK_CAP } from './gauntlet.ts';
import type { CompanyStage, CompanyState } from './types.ts';

function makeCompany(
  id: string,
  elo: number,
  sectors: string[],
  opts: { games?: number; votes?: number; stage?: CompanyStage | null } = {},
): CompanyState {
  const games = opts.games ?? 50;
  return {
    id,
    name: id.toUpperCase(),
    tagline: `${id} tagline`,
    sectors,
    elo,
    startingElo: 1500,
    votes: opts.votes ?? games * 2,
    wins: games,
    losses: games,
    logoUrl: null,
    websiteUrl: null,
    games,
    stage: opts.stage ?? null,
    delta24h: 0,
    rankPrev: null,
    rank: null,
  };
}

function makeMemoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem(key: string) {
      return data.has(key) ? data.get(key)! : null;
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
  };
}

test('getArenaModes registers all 3 curated modes plus every sector from SECTORS', () => {
  const modes = getArenaModes(SECTORS);
  const ids = modes.map(m => m.id);

  assert.equal(ids[0], 'top-30');
  assert.equal(ids[1], 's-tier');
  assert.equal(ids[2], 'startups');

  for (const sector of SECTORS) {
    assert.ok(ids.includes(sector.id), `expected sector arena for ${sector.id}`);
  }
  assert.equal(modes.length, 3 + SECTORS.length);

  const featured = getFeaturedArenaModes(SECTORS);
  assert.deepEqual(
    featured.map(m => m.id),
    ['top-30', 's-tier', 'startups', 'ai', 'quant', 'bigtech'],
  );
});

test('findArenaMode resolves curated and sector modes case-insensitively and rejects unknown modes', () => {
  assert.equal(findArenaMode('top-30', SECTORS)?.title, 'Top 30 Showdown');
  assert.equal(findArenaMode('S-TIER', SECTORS)?.id, 's-tier');
  assert.equal(findArenaMode('  quant ', SECTORS)?.sectorId, 'quant');
  assert.equal(findArenaMode('does-not-exist', SECTORS), null);
  assert.equal(findArenaMode('', SECTORS), null);
});

test('getArenaPool scopes top-30, s-tier (using tierFor), startups, and sectors accurately', () => {
  const list: CompanyState[] = [];
  for (let i = 1; i <= 35; i++) {
    list.push(
      makeCompany(`co-${String(i).padStart(2, '0')}`, 2000 - i * 10, [i % 2 === 0 ? 'ai' : 'quant'], {
        games: 40,
        stage: i === 35 ? 'Early' : 'Late',
      }),
    );
  }
  // Unranked company with very high elo must NOT enter top-30 or s-tier, but DOES enter sector/startups.
  list.push(makeCompany('unranked-startup', 2500, ['startup'], { games: 0, stage: 'Growth' }));
  // Single company in defense sector.
  list.push(makeCompany('anduril', 1700, ['defense'], { games: 20, stage: 'Late' }));

  const companies = Object.fromEntries(list.map(c => [c.id, c]));

  const top30 = getArenaPool(findArenaMode('top-30', SECTORS)!, companies, tierFor);
  assert.equal(top30.length, 30);
  assert.equal(top30[0].id, 'co-01');
  assert.ok(!top30.some(c => c.id === 'unranked-startup'));

  const sTier = getArenaPool(findArenaMode('s-tier', SECTORS)!, companies, tierFor);
  assert.equal(sTier.length, 20); // tierFor(1..20) === 'S'
  assert.equal(sTier[0].id, 'co-01');
  assert.equal(sTier[19].id, 'co-20');
  assert.ok(!sTier.some(c => c.id === 'co-21'));
  assert.ok(!sTier.some(c => c.id === 'unranked-startup'));

  const startups = getArenaPool(findArenaMode('startups', SECTORS)!, companies, tierFor);
  assert.deepEqual(
    startups.map(c => c.id),
    ['unranked-startup', 'co-35'],
  );

  const defense = getArenaPool(findArenaMode('defense', SECTORS)!, companies, tierFor);
  assert.deepEqual(
    defense.map(c => c.id),
    ['anduril'],
  );
});

test('pickArenaFreshPair returns null for sparse pools (< 2) and stays strictly inside pool', () => {
  assert.equal(pickArenaFreshPair([]), null);
  assert.equal(pickArenaFreshPair([makeCompany('solo', 1700, ['defense'])]), null);

  const quantPool = [
    makeCompany('jane', 1890, ['quant']),
    makeCompany('citadel', 1855, ['quant']),
    makeCompany('hrt', 1755, ['quant']),
  ];
  const validIds = new Set(quantPool.map(c => c.id));

  for (let i = 0; i < 30; i++) {
    const pair = pickArenaFreshPair(quantPool);
    assert.ok(pair !== null);
    assert.notEqual(pair[0], pair[1]);
    assert.ok(validIds.has(pair[0]));
    assert.ok(validIds.has(pair[1]));
  }
});

test('pickArenaFreshPair relaxes exclusions gracefully so small pools are never stranded', () => {
  const twoPool = [
    makeCompany('vercel', 1650, ['startup']),
    makeCompany('linear', 1610, ['startup']),
  ];

  // Excluding one or both companies in a 2-company pool still returns a valid pair.
  const pair1 = pickArenaFreshPair(twoPool, ['vercel']);
  assert.ok(pair1 !== null);
  assert.deepEqual([...pair1].sort(), ['linear', 'vercel']);

  const pair2 = pickArenaFreshPair(twoPool, ['vercel', 'linear']);
  assert.ok(pair2 !== null);
  assert.deepEqual([...pair2].sort(), ['linear', 'vercel']);

  // Excluding 1 of 3 companies honors the exclusion.
  const threePool = [...twoPool, makeCompany('raycast', 1600, ['startup'])];
  for (let i = 0; i < 20; i++) {
    const pair = pickArenaFreshPair(threePool, ['vercel']);
    assert.ok(pair !== null);
    assert.ok(!pair.includes('vercel'));
    assert.deepEqual([...pair].sort(), ['linear', 'raycast']);
  }
});

test('pickArenaChallenger never returns champion, respects pool & relaxes exclusions', () => {
  const solo = [makeCompany('solo', 1700, ['defense'])];
  assert.equal(pickArenaChallenger('solo', solo), null);

  const pool = [
    makeCompany('jane', 1890, ['quant']),
    makeCompany('citadel', 1855, ['quant']),
    makeCompany('hrt', 1755, ['quant']),
  ];

  // Unknown champion returns null
  assert.equal(pickArenaChallenger('openai', pool), null);

  // Honors exclusion when at least 1 unexcluded challenger remains
  for (let i = 0; i < 20; i++) {
    const ch = pickArenaChallenger('jane', pool, ['citadel']);
    assert.equal(ch, 'hrt');
  }

  // Relaxes exclusion when all non-champion companies are excluded, still never returns champion
  for (let i = 0; i < 20; i++) {
    const ch = pickArenaChallenger('jane', pool, ['citadel', 'hrt']);
    assert.ok(ch === 'citadel' || ch === 'hrt');
    assert.notEqual(ch, 'jane');
  }
});

test('arenaVotePenalty is bounded and increases logarithmically with votes', () => {
  assert.equal(arenaVotePenalty(0), 0);
  assert.ok(arenaVotePenalty(100) > arenaVotePenalty(5));
  assert.equal(arenaVotePenalty(1_000_000), 60);
});

test('gauntlet integration: evaluateVoteOutcome uses INDEX_SCALE=120 winProbability & 0.40 upset threshold', () => {
  // Underdog winning against a +60 Elo favorite (~24% win prob) is an upset (< 0.40).
  const upsetProb = winProbability(1700, 1760);
  assert.ok(upsetProb < UPSET_THRESHOLD);
  const upset = evaluateVoteOutcome(upsetProb);
  assert.equal(upset.isUpset, true);
  assert.equal(upset.kind, 'upset');
  assert.equal(upset.winnerPct, Math.round(upsetProb * 100));

  // Even matchup (50%) is a coinflip, not an upset.
  const even = evaluateVoteOutcome(winProbability(1800, 1800));
  assert.equal(even.isUpset, false);
  assert.equal(even.kind, 'coinflip');
  assert.equal(even.winnerPct, 50);

  // Strong favorite winning (+120 Elo => ~91%) is consensus.
  const fav = evaluateVoteOutcome(winProbability(1920, 1800));
  assert.equal(fav.isUpset, false);
  assert.equal(fav.kind, 'consensus');
  assert.equal(fav.winnerPct, 91);

  // Full STREAK_CAP run tracks achievedStreak accurately even on retirement win.
  let state = { championId: null as string | null, streak: 0 };
  for (let i = 1; i <= STREAK_CAP; i++) {
    const achieved = computeAchievedStreak(state, 'jane');
    assert.equal(achieved, i);
    const transition = advanceGauntlet(state, 'jane', ['jane', `challenger-${i}`]);
    state = { championId: transition.champion, streak: transition.streak };
  }
  assert.deepEqual(state, { championId: null, streak: 0 });
  assert.equal(skipGauntlet().source, 'random');
});

test('arena session stats persist safely to storage and survive malformed payloads', () => {
  const mem = makeMemoryStorage();
  assert.deepEqual(readArenaStats(mem), {});
  assert.deepEqual(getArenaModeStats(readArenaStats(mem), 'quant'), { votes: 0, bestStreak: 0 });

  let stats = recordArenaVoteStat('quant', 1, mem);
  assert.deepEqual(stats.quant, { votes: 1, bestStreak: 1 });

  stats = recordArenaVoteStat('quant', 3, mem);
  assert.deepEqual(stats.quant, { votes: 2, bestStreak: 3 });

  // Lower streak does not overwrite bestStreak
  stats = recordArenaVoteStat('quant', 1, mem);
  assert.deepEqual(stats.quant, { votes: 3, bestStreak: 3 });

  // Stored under ARENA_STATS_KEY
  assert.ok(mem.data.has(ARENA_STATS_KEY));
  assert.deepEqual(readArenaStats(mem).quant, { votes: 3, bestStreak: 3 });

  // Corrupted JSON recovers cleanly
  mem.setItem(ARENA_STATS_KEY, '{not-valid-json');
  assert.deepEqual(readArenaStats(mem), {});

  // Throwing storage never crashes
  const brokenStorage: StorageLike = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('quota');
    },
  };
  assert.deepEqual(readArenaStats(brokenStorage), {});
  const next = recordArenaVoteStat('ai', 2, brokenStorage);
  assert.deepEqual(next.ai, { votes: 1, bestStreak: 2 });
});

test('isEditableEventTarget ignores input/textarea/select/contentEditable elements', () => {
  assert.equal(isEditableEventTarget({ tagName: 'INPUT' } as unknown as EventTarget), true);
  assert.equal(isEditableEventTarget({ tagName: 'textarea' } as unknown as EventTarget), true);
  assert.equal(isEditableEventTarget({ tagName: 'SELECT' } as unknown as EventTarget), true);
  assert.equal(isEditableEventTarget({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget), true);
  assert.equal(isEditableEventTarget({ tagName: 'BUTTON', isContentEditable: false } as unknown as EventTarget), false);
  assert.equal(isEditableEventTarget(null), false);
});
