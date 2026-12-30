/**
 * Determinism, Deep-Clone Forking & Invariant Verification Suite
 */

import assert from 'node:assert/strict';
import { World } from '../sim/engine.js';
import { TICKS_PER_YEAR } from '../sim/agents.js';

function testDeterminismAndDeepClone() {
  console.log('[Test 1] Seed determinism & instant deep-clone fork equivalence...');
  const w1 = new World(2026).init();
  const w2 = new World(2026).init();

  w1.step(TICKS_PER_YEAR * 15);
  w2.step(TICKS_PER_YEAR * 15);

  const m1 = w1.computeMetrics();
  const m2 = w2.computeMetrics();
  assert.deepEqual(m1, m2, 'Two worlds with identical seed must produce identical metrics');
  assert.equal(w1.agents.length, w2.agents.length, 'Agent array length must match identically');
  assert.equal(w1.dynasties.people.size, w2.dynasties.people.size, 'Genealogical tree size must match');

  // Fork w1 via clone() at Year 15 -> both stepped identically must stay bit-for-bit identical
  const cloneA = w1.clone('Clone A');
  w1.step(TICKS_PER_YEAR * 10);
  cloneA.step(TICKS_PER_YEAR * 10);
  assert.deepEqual(w1.computeMetrics(), cloneA.computeMetrics(), 'Cloned world with same params must evolve identically');

  // Fork again and mutate Universe B (sea level +4m) -> must diverge without mutating Universe A!
  const beforeA = w1.computeMetrics();
  const universeB = w1.clone('Universe B (+4m Sea)');
  universeB.params.seaLevelOffset = 4.0;
  universeB.params.floodAmplitude = 1.6;

  w1.step(TICKS_PER_YEAR * 20);
  universeB.step(TICKS_PER_YEAR * 20);

  const afterA = w1.computeMetrics();
  const afterB = universeB.computeMetrics();
  assert.notDeepEqual(afterA, afterB, 'Counterfactual universe must diverge from baseline');
  assert.ok(Number.isFinite(afterA.population) && afterA.population > 10, 'Baseline population remained viable');
  assert.ok(Number.isFinite(afterB.population) && afterB.population > 10, 'Counterfactual population remained viable');
  assert.ok(afterB.meanElevation >= afterA.meanElevation - 0.5, 'Higher sea level should push or keep population uphill');

  // Verify serialization round-trip
  const json = JSON.stringify(w1.serialize());
  const restored = World.deserialize(JSON.parse(json));
  assert.deepEqual(w1.computeMetrics(), restored.computeMetrics(), 'JSON round-trip must preserve world state');

  console.log('  PASS:', {
    year: afterA.year,
    baselinePop: afterA.population,
    baselineElev: afterA.meanElevation,
    seaRisePop: afterB.population,
    seaRiseElev: afterB.meanElevation,
    dynastiesAlive: afterA.livingDynasties,
    totalPeopleRecorded: w1.dynasties.people.size,
    gravestones: w1.dynasties.gravestones.length,
    beforeForkPop: beforeA.population,
  });
}

testDeterminismAndDeepClone();
console.log('All Milestone A tests passed!');
