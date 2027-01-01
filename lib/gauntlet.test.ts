// node --test lib/gauntlet.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceGauntlet,
  skipGauntlet,
  STREAK_CAP,
  DECK_QUEUE_SIZE,
  createVoteDeck,
  createSeededVoteDeck,
  getDeckVisibleIds,
  promoteVoteDeckOnPick,
  promoteVoteDeckOnSkip,
} from './gauntlet.ts';
import type { DeckPickers, GauntletState, VoteDeck } from './gauntlet.ts';

test('fresh matchup crowns winner with streak 1 and random source', () => {
  const initial: GauntletState = { championId: null, streak: 0 };

  assert.deepEqual(advanceGauntlet(initial, 'openai', ['openai', 'anthropic']), {
    champion: 'openai',
    streak: 1,
    excludeId: null,
    source: 'random',
  });

  // Works identically when the winner is on the right side of the pair.
  assert.deepEqual(advanceGauntlet(initial, 'anthropic', ['openai', 'anthropic']), {
    champion: 'anthropic',
    streak: 1,
    excludeId: null,
    source: 'random',
  });
});

test('reigning champion win increments streak and records gauntlet source', () => {
  const state: GauntletState = { championId: 'jane', streak: 2 };
  assert.deepEqual(advanceGauntlet(state, 'jane', ['jane', 'citadel']), {
    champion: 'jane',
    streak: 3,
    excludeId: null,
    source: 'gauntlet',
  });
});

test('challenger upset resets streak to 1 while preserving pre-vote gauntlet source', () => {
  const state: GauntletState = { championId: 'jane', streak: 4 };
  assert.deepEqual(advanceGauntlet(state, 'citadel', ['jane', 'citadel']), {
    champion: 'citadel',
    streak: 1,
    excludeId: null,
    source: 'gauntlet',
  });
});

test('champion stays active at STREAK_CAP - 1 and retires at STREAK_CAP', () => {
  const beforeCap = advanceGauntlet(
    { championId: 'stripe', streak: STREAK_CAP - 2 },
    'stripe',
    ['stripe', 'figma'],
  );
  assert.deepEqual(beforeCap, {
    champion: 'stripe',
    streak: STREAK_CAP - 1,
    excludeId: null,
    source: 'gauntlet',
  });

  const atCap = advanceGauntlet(
    { championId: beforeCap.champion, streak: beforeCap.streak },
    'stripe',
    ['stripe', 'linear'],
  );
  assert.deepEqual(atCap, {
    champion: null,
    streak: 0,
    excludeId: 'stripe',
    source: 'gauntlet',
  });
});

test('full gauntlet run retires champion on STREAK_CAPth win and resets next draw to random', () => {
  let state: GauntletState = { championId: null, streak: 0 };

  for (let round = 1; round <= STREAK_CAP; round++) {
    const t = advanceGauntlet(state, 'openai', ['openai', `challenger-${round}`]);
    assert.equal(t.source, round === 1 ? 'random' : 'gauntlet');

    if (round < STREAK_CAP) {
      assert.equal(t.champion, 'openai');
      assert.equal(t.streak, round);
      assert.equal(t.excludeId, null);
    } else {
      assert.equal(t.champion, null);
      assert.equal(t.streak, 0);
      assert.equal(t.excludeId, 'openai');
    }

    state = { championId: t.champion, streak: t.streak };
  }

  // First matchup after retirement is a fresh random draw again.
  const next = advanceGauntlet(state, 'anthropic', ['anthropic', 'deepmind']);
  assert.deepEqual(next, {
    champion: 'anthropic',
    streak: 1,
    excludeId: null,
    source: 'random',
  });
});

test('skipGauntlet clears champion and streak without excluding any company', () => {
  assert.deepEqual(skipGauntlet(), {
    champion: null,
    streak: 0,
    excludeId: null,
    source: 'random',
  });
});

test('advanceGauntlet does not mutate its input state or pair', () => {
  const state: GauntletState = { championId: 'jane', streak: 3 };
  const pair: [string, string] = ['jane', 'citadel'];

  advanceGauntlet(state, 'jane', pair);

  assert.deepEqual(state, { championId: 'jane', streak: 3 });
  assert.deepEqual(pair, ['jane', 'citadel']);
});

// ── Pre-queued 2-card VoteDeck tests ─────────────────────────────────────────

function makeDeterministicPickers(pool: string[]): DeckPickers {
  let cursor = 0;
  const pickFrom = (exclude: ReadonlySet<string>): string | null => {
    for (let i = 0; i < pool.length; i++) {
      const id = pool[(cursor + i) % pool.length];
      if (!exclude.has(id)) {
        cursor = (cursor + i + 1) % pool.length;
        return id;
      }
    }
    return null;
  };

  return {
    pickPair: (hardExclude) => {
      const a = pickFrom(hardExclude);
      if (!a) return null;
      const nextEx = new Set(hardExclude);
      nextEx.add(a);
      const b = pickFrom(nextEx);
      if (!b) return null;
      return [a, b];
    },
    pickOne: (_anchorId, hardExclude) => pickFrom(hardExclude),
  };
}

function assertDeckNoDuplicates(deck: VoteDeck, expectedQueueLen = DECK_QUEUE_SIZE) {
  assert.equal(deck.leftQueue.length, expectedQueueLen);
  assert.equal(deck.rightQueue.length, expectedQueueLen);
  const all = [deck.active[0], deck.active[1], ...deck.leftQueue, ...deck.rightQueue];
  assert.equal(new Set(all).size, all.length, `Duplicate company in deck: ${JSON.stringify(all)}`);
  assert.equal(getDeckVisibleIds(deck).size, all.length);
}

test('createVoteDeck builds an active pair plus 2 unique pre-queued cards per side', () => {
  const pool = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'];
  const pickers = makeDeterministicPickers(pool);

  const deck = createVoteDeck(pickers, { initialPair: ['c1', 'c2'] });
  assert.ok(deck);
  assert.deepEqual(deck.active, ['c1', 'c2']);
  assertDeckNoDuplicates(deck);
});

test('promoteVoteDeckOnPick keeps left champion, promotes right queue[0], and replenishes cleanly', () => {
  const pool = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'c10'];
  const pickers = makeDeterministicPickers(pool);
  const initial = createVoteDeck(pickers, { initialPair: ['c1', 'c2'] })!;
  const snapshot = structuredClone(initial);

  const { deck, transition, replacedSides } = promoteVoteDeckOnPick(
    initial,
    { championId: null, streak: 0 },
    'c1',
    pickers,
  );

  // Input deck is never mutated
  assert.deepEqual(initial, snapshot);

  assert.equal(transition.champion, 'c1');
  assert.equal(transition.streak, 1);
  assert.deepEqual(replacedSides, ['right']);

  // Champion stays on the left with its pre-queued stack intact
  assert.equal(deck.active[0], 'c1');
  assert.deepEqual(deck.leftQueue, initial.leftQueue);

  // Loser's side promotes top queued card forward and shifts depth 2 -> depth 1
  assert.equal(deck.active[1], initial.rightQueue[0]);
  assert.equal(deck.rightQueue[0], initial.rightQueue[1]);
  assert.notEqual(deck.rightQueue[1], 'c2'); // just-beaten loser avoided when pool has fresh cards
  assertDeckNoDuplicates(deck);
});

test('promoteVoteDeckOnPick keeps right champion on upset and promotes left queue[0]', () => {
  const pool = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'c10'];
  const pickers = makeDeterministicPickers(pool);
  const initial = createVoteDeck(pickers, { initialPair: ['c1', 'c2'] })!;

  const { deck, transition, replacedSides } = promoteVoteDeckOnPick(
    initial,
    { championId: 'c1', streak: 3 },
    'c2',
    pickers,
  );

  assert.equal(transition.champion, 'c2');
  assert.equal(transition.streak, 1);
  assert.equal(transition.source, 'gauntlet');
  assert.deepEqual(replacedSides, ['left']);

  // New right champion stays on the right with its queue intact
  assert.equal(deck.active[1], 'c2');
  assert.deepEqual(deck.rightQueue, initial.rightQueue);

  // Left side promotes its top queued card forward
  assert.equal(deck.active[0], initial.leftQueue[0]);
  assert.equal(deck.leftQueue[0], initial.leftQueue[1]);
  assert.notEqual(deck.leftQueue[1], 'c1');
  assertDeckNoDuplicates(deck);
});

test('promoteVoteDeckOnPick retires champion at STREAK_CAP and promotes both sides', () => {
  const pool = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'c10'];
  const pickers = makeDeterministicPickers(pool);
  const initial = createVoteDeck(pickers, { initialPair: ['c1', 'c2'] })!;

  const { deck, transition, replacedSides } = promoteVoteDeckOnPick(
    initial,
    { championId: 'c1', streak: STREAK_CAP - 1 },
    'c1',
    pickers,
  );

  assert.deepEqual(transition, {
    champion: null,
    streak: 0,
    excludeId: 'c1',
    source: 'gauntlet',
  });
  assert.deepEqual(replacedSides, ['left', 'right']);

  // Both sides promote their top queued cards forward and shift slot 2 -> slot 1
  assert.equal(deck.active[0], initial.leftQueue[0]);
  assert.equal(deck.active[1], initial.rightQueue[0]);
  assert.equal(deck.leftQueue[0], initial.leftQueue[1]);
  assert.equal(deck.rightQueue[0], initial.rightQueue[1]);

  // Retired champion must not appear anywhere in the immediately following deck
  assert.ok(!getDeckVisibleIds(deck).has('c1'));
  assertDeckNoDuplicates(deck);
});

test('promoteVoteDeckOnSkip clears gauntlet and promotes both sides without duplicates', () => {
  const pool = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'c10'];
  const pickers = makeDeterministicPickers(pool);
  const initial = createVoteDeck(pickers, { initialPair: ['c1', 'c2'] })!;

  const { deck, transition, replacedSides } = promoteVoteDeckOnSkip(initial, pickers);

  assert.deepEqual(transition, { champion: null, streak: 0, excludeId: null, source: 'random' });
  assert.deepEqual(replacedSides, ['left', 'right']);
  assert.equal(deck.active[0], initial.leftQueue[0]);
  assert.equal(deck.active[1], initial.rightQueue[0]);
  assert.equal(deck.leftQueue[0], initial.leftQueue[1]);
  assert.equal(deck.rightQueue[0], initial.rightQueue[1]);
  assertDeckNoDuplicates(deck);
});

test('multi-round gauntlet + skip sequence never produces duplicate visible cards', () => {
  const pool = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'c10'];
  const pickers = makeDeterministicPickers(pool);
  let deck = createVoteDeck(pickers)!;
  let gauntlet: GauntletState = { championId: null, streak: 0 };

  assertDeckNoDuplicates(deck);

  for (let step = 0; step < 24; step++) {
    if (step % 7 === 6) {
      const prevLeftTop = deck.leftQueue[0];
      const prevRightTop = deck.rightQueue[0];
      const res = promoteVoteDeckOnSkip(deck, pickers);
      deck = res.deck;
      gauntlet = { championId: res.transition.champion, streak: res.transition.streak };
      assert.equal(deck.active[0], prevLeftTop);
      assert.equal(deck.active[1], prevRightTop);
    } else {
      const pickLeft = step % 3 !== 2;
      const winnerId = pickLeft ? deck.active[0] : deck.active[1];
      const res = promoteVoteDeckOnPick(deck, gauntlet, winnerId, pickers);
      deck = res.deck;
      gauntlet = { championId: res.transition.champion, streak: res.transition.streak };
      if (gauntlet.championId) {
        assert.equal(deck.active[pickLeft ? 0 : 1], winnerId);
      }
    }
    assertDeckNoDuplicates(deck);
  }
});

test('small company pool degrades queue depth gracefully without duplicating visible cards', () => {
  const pool = ['a', 'b', 'c', 'd'];
  const pickers = makeDeterministicPickers(pool);
  const deck = createVoteDeck(pickers, { initialPair: ['a', 'b'] })!;

  assert.deepEqual(deck.active, ['a', 'b']);
  assert.equal(deck.leftQueue.length, 1);
  assert.equal(deck.rightQueue.length, 1);
  assertDeckNoDuplicates(deck, 1);
});

test('createSeededVoteDeck places requested company on the left with a distinct challenger and 6 unique visible IDs', () => {
  const pool = ['openai', 'anthropic', 'stripe', 'nvidia', 'meta', 'google', 'figma', 'linear'];
  const pickers = makeDeterministicPickers(pool);

  const deck = createSeededVoteDeck('stripe', pickers);
  assert.ok(deck);
  assert.equal(deck.active[0], 'stripe');
  assert.notEqual(deck.active[1], 'stripe');
  assertDeckNoDuplicates(deck);
});

test('createSeededVoteDeck returns null when no opponent is available', () => {
  const pickers = makeDeterministicPickers(['stripe']);
  assert.equal(createSeededVoteDeck('stripe', pickers), null);
});
