// The web calculator (web/engine.js) must give the same ETAs and limits as the
// Python engine. Fixtures: scripts/make_eta_fixtures.py.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateEta, decodeRoute, encodeRoute, formatDuration, resolveSegmentLimit, VEHICLES } from '../web/engine.js';

const cases = JSON.parse(readFileSync(new URL('./fixtures/eta_cases.json', import.meta.url)));

for (const c of cases) {
  test(`matches Python: ${c.route} / ${c.vehicle}`, () => {
    const eta = calculateEta(c.segments, c.vehicle);
    assert.deepEqual(eta.segments.map((s) => s.legalLimitKmh), c.limits);
    assert.deepEqual(eta.segments.map((s) => s.effectiveTargetKmh), c.targets);
    assert.ok(Math.abs(eta.totalSec - c.totalSec) < 0.05, `${eta.totalSec} vs ${c.totalSec}`);
    assert.ok(Math.abs(eta.optimisticSec - c.optimisticSec) < 0.05);
    assert.ok(Math.abs(eta.conservativeSec - c.conservativeSec) < 0.05);
  });
}

test('decree caps: probationary 90 everywhere outside towns, trucks over 19 t 70/80', () => {
  const p = VEHICLES.probationary_90;
  assert.equal(resolveSegmentLimit({ roadClass: 'autoroute_adm' }, p).limit, 90);
  const t = VEHICLES.goods_over_19t;
  assert.equal(resolveSegmentLimit({ roadClass: 'autoroute_adm' }, t).limit, 80);
  assert.equal(resolveSegmentLimit({ roadClass: 'route_nationale' }, t).limit, 70);
  assert.equal(resolveSegmentLimit({ roadClass: 'urban_arterial' }, t).limit, 60);
  const posted = resolveSegmentLimit({ roadClass: 'route_nationale', postedLimitKmh: 120 }, VEHICLES.passenger);
  assert.equal(posted.limit, 100);
  assert.equal(posted.cappedByVehicle, true);
});

test('route links round-trip and durations format', () => {
  const route = { v: 'passenger', s: [{ c: 'autoroute_adm', k: 12.5, n: 'Rabat → Salé' }] };
  assert.deepEqual(decodeRoute(encodeRoute(route)), route);
  assert.equal(formatDuration(3 * 3600 + 7 * 60), '3 h 07');
  assert.equal(formatDuration(1500), '25 min');
});
