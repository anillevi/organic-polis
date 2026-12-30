/**
 * Determinism, Desire-Path, Zero-Grid Architecture & Deep-Clone Forking Test Suite
 */

import assert from 'node:assert/strict';
import { World, TICKS_PER_YEAR } from '../sim/index.js';

function testDeterminismAndDeepClone() {
  console.log('[Test 1] Seed determinism, deep-clone equivalence & JSON round-trip...');
  const w1 = new World(2026).init();
  const w2 = new World(2026).init();

  w1.step(TICKS_PER_YEAR * 25);
  w2.step(TICKS_PER_YEAR * 25);

  assert.deepEqual(w1.computeMetrics(), w2.computeMetrics(), 'Identical seeds must match identically');

  const clone = w1.clone('Clone');
  w1.step(TICKS_PER_YEAR * 15);
  clone.step(TICKS_PER_YEAR * 15);
  assert.deepEqual(w1.computeMetrics(), clone.computeMetrics(), 'Cloned universe with identical params must stay identical');

  const restored = World.deserialize(JSON.parse(JSON.stringify(w1.serialize())));
  assert.deepEqual(w1.computeMetrics(), restored.computeMetrics(), 'JSON serialization round-trip must be exact');
  console.log('  PASS: Determinism & deep-clone verified at Year', w1.year);
}

function testDesirePathsAndOrganicArchitecture() {
  console.log('[Test 2] Desire-path road erosion, zero-grid angles & ruin cycles...');
  const w = new World(4242, { taxPolicy: 'georgist' }).init();
  w.step(TICKS_PER_YEAR * 65);

  const m = w.computeMetrics();
  assert.ok(m.roadMileage > 3.0, `Expected emergent road mileage > 3, got ${m.roadMileage}`);
  assert.ok(m.active > 25, `Expected > 25 active organic buildings, got ${m.active}`);

  // Verify road tiers emerged organically (not all 0)
  let maxTier = 0;
  for (let i = 0; i < w.roads.roadTier.length; i++) {
    if (w.roads.roadTier[i] > maxTier) maxTier = w.roads.roadTier[i];
  }
  assert.ok(maxTier >= 3, `Expected road tiers to upgrade to at least Gravel (3), got ${maxTier}`);

  // Verify zero-grid continuous angles (buildings are NOT snapped to 0/90/180 degrees)
  const nonOrthogonal = w.buildings.list.filter((b) => {
    const deg = ((b.angle * 180) / Math.PI + 360) % 90;
    return deg > 4 && deg < 86;
  });
  assert.ok(
    nonOrthogonal.length > w.buildings.list.length * 0.5,
    `Expected organic non-grid orientations, got ${nonOrthogonal.length}/${w.buildings.list.length}`
  );

  // Fork and flood Universe B (+4.2m sea rise) -> verify sunken ruins & uphill shift
  const wB = w.clone('Universe B (+4.2m Sea)');
  wB.params.seaLevelOffset = 4.2;
  wB.params.floodAmplitude = 1.8;

  w.step(TICKS_PER_YEAR * 40);
  wB.step(TICKS_PER_YEAR * 40);

  const mA = w.computeMetrics();
  const mB = wB.computeMetrics();
  assert.ok(mB.meanElevation > mA.meanElevation + 0.5, `Expected uphill shift in Sea Rise: A=${mA.meanElevation}, B=${mB.meanElevation}`);
  assert.ok(mB.sunken > 0 || mB.ruins > mA.ruins, `Expected flood ruins in Universe B: sunken=${mB.sunken}, ruinsA=${mA.ruins}, ruinsB=${mB.ruins}`);

  console.log('  PASS:', {
    maxRoadTier: maxTier,
    baseline: { pop: mA.population, elev: mA.meanElevation, roads: mA.roadMileage, active: mA.active, bridges: mA.bridges, piers: mA.piers },
    seaRise: { pop: mB.population, elev: mB.meanElevation, sunken: mB.sunken, seawalls: mB.seawalls, ruins: mB.ruins },
  });
}

testDeterminismAndDeepClone();
testDesirePathsAndOrganicArchitecture();
console.log('All Milestone B tests passed!');
