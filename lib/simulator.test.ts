// node --experimental-strip-types --test lib/simulator.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SIM_TEAMS,
  LEAGUE_PRESETS,
  recencyWeight,
  solveBradleyTerry,
  runSequentialElo,
  compareOrderStability,
  impliedOdds,
  strengthToAura,
} from './simulator.ts';

const TEAM_IDS = SIM_TEAMS.map(t => t.id);

test('recencyWeight follows 30-day half-life with 0.05 floor', () => {
  assert.equal(recencyWeight(0), 1);
  assert.equal(recencyWeight(30), 0.5);
  assert.equal(recencyWeight(60), 0.25);
  assert.equal(recencyWeight(200), 0.05);
  assert.equal(recencyWeight(-10), 1);
});

test('converged Bradley-Terry anchors geometric mean of p to 1 and mean Aura to 1500 ± 0.01', () => {
  for (const preset of Object.values(LEAGUE_PRESETS)) {
    const res = solveBradleyTerry(TEAM_IDS, preset.matches);
    assert.ok(res.converged, `${preset.key} should converge within maxIter`);
    assert.ok(res.maxDelta < 1e-6, `${preset.key} maxDelta should be < 1e-6`);

    const pValues = TEAM_IDS.map(id => res.strengths[id]);
    const geoMeanP = Math.exp(
      pValues.reduce((sum, p) => sum + Math.log(p), 0) / pValues.length,
    );
    assert.ok(Math.abs(geoMeanP - 1) < 1e-6, `${preset.key} geometric mean of p should be 1`);
    assert.ok(
      Math.abs(strengthToAura(geoMeanP) - 1500) < 0.01,
      `${preset.key} Aura of geometric mean strength should be 1500 ± 0.01`,
    );

    const auraValues = TEAM_IDS.map(id => res.auras[id]);
    const meanAura = auraValues.reduce((sum, a) => sum + a, 0) / auraValues.length;
    assert.ok(
      Math.abs(meanAura - 1500) < 0.01,
      `${preset.key} mean Aura should be 1500 ± 0.01, got ${meanAura}`,
    );
  }
});

test('Bayesian virtual prior prevents undefeated and disconnected teams from diverging', () => {
  const ids = ['titan', 'rival', 'unplayed'];
  const matches = Array.from({ length: 15 }, () => ({ winner: 'titan', loser: 'rival' }));
  const res = solveBradleyTerry(ids, matches);

  assert.ok(res.converged);
  assert.ok(Number.isFinite(res.auras.titan));
  assert.ok(Number.isFinite(res.auras.rival));
  assert.ok(Number.isFinite(res.auras.unplayed));
  assert.ok(res.auras.titan > res.auras.unplayed);
  assert.ok(res.auras.unplayed > res.auras.rival);
});

test('Bradley-Terry is order-independent (0 drift) while sequential Elo churns across 20 shuffles', () => {
  for (const key of ['balanced', 'cycle', 'upset', 'topHeavy'] as const) {
    const preset = LEAGUE_PRESETS[key];
    const proof = compareOrderStability(TEAM_IDS, preset.matches, 20, 42);
    assert.equal(proof.btMaxRankDrift, 0, `${key} BT max rank drift must be 0`);
    assert.ok(
      proof.eloMaxRankDrift > 0,
      `${key} sequential Elo max rank drift should be > 0, got ${proof.eloMaxRankDrift}`,
    );
  }
});

test('cycle preset converges to near-equal Auras (spread < 1)', () => {
  const res = solveBradleyTerry(TEAM_IDS, LEAGUE_PRESETS.cycle.matches);
  const auras = TEAM_IDS.map(id => res.auras[id]);
  const spread = Math.max(...auras) - Math.min(...auras);
  assert.ok(spread < 1, `cycle spread should be < 1, got ${spread}`);
});

test('compareOrderStability is deterministic for the same seed', () => {
  const a = compareOrderStability(TEAM_IDS, LEAGUE_PRESETS.upset.matches, 20, 1337);
  const b = compareOrderStability(TEAM_IDS, LEAGUE_PRESETS.upset.matches, 20, 1337);
  assert.deepEqual(a, b);
});

test('runSequentialElo updates ratings and preserves zero-sum mean of 1500', () => {
  const res = runSequentialElo(TEAM_IDS, LEAGUE_PRESETS.balanced.matches, 32);
  const vals = Object.values(res.ratings);
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  assert.ok(Math.abs(mean - 1500) < 1e-9);
});

test('impliedOdds formats crisp favorite, even, and underdog ratios', () => {
  assert.equal(impliedOdds(0.5), '1 : 1.0');
  assert.equal(impliedOdds(3.4 / 4.4), '3.4 : 1');
  assert.equal(impliedOdds(1 / 4.4), '1 : 3.4');
});
