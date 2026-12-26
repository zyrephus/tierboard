// node --test lib/gauntlet.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advanceGauntlet, skipGauntlet, STREAK_CAP } from './gauntlet.ts';
import type { GauntletState } from './gauntlet.ts';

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
