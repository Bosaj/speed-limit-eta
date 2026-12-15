// OpenStreetMap helpers for the speed limit map, and the map page texts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROAD_LIMITS, decodeRoute, encodeRoute } from '../web/engine.js';
import { LANGS, MAP_UI, initialLang } from '../web/map-i18n.js';
import { bboxKey, colorFor, editUrl, lengthKm, limitFor, overpassQuery, parseMaxspeed, roadClassFor, roadsFromOverpass, segmentFor, snappedBbox, wayUrl } from '../web/osm.js';

test('reads OSM maxspeed values', () => {
  assert.deepEqual(parseMaxspeed('60'), { kmh: 60, kind: 'posted' });
  assert.deepEqual(parseMaxspeed('40;60'), { kmh: 40, kind: 'posted' });
  assert.deepEqual(parseMaxspeed('30 mph'), { kmh: 48, kind: 'posted' });
  assert.deepEqual(parseMaxspeed('MA:urban'), { kmh: ROAD_LIMITS.urban_arterial, kind: 'implicit' });
  assert.deepEqual(parseMaxspeed('MA:motorway'), { kmh: 120, kind: 'implicit' });
  for (const v of ['none', 'walk', 'signals', '', null, undefined, '0', '900']) assert.equal(parseMaxspeed(v), null, String(v));
});

test('maps OSM road types to decree classes', () => {
  assert.equal(roadClassFor({ highway: 'motorway' }), 'autoroute_adm');
  assert.equal(roadClassFor({ highway: 'motorway_link' }), 'autoroute_adm');
  assert.equal(roadClassFor({ highway: 'trunk', motorroad: 'yes' }), 'voie_express');
  assert.equal(roadClassFor({ highway: 'primary' }), 'route_nationale');
  assert.equal(roadClassFor({ highway: 'residential' }), 'urban_arterial');
  assert.equal(roadClassFor({ highway: 'track' }), 'piste_rural');
});

test('a sign wins; otherwise the legal default, as a range where towns are possible', () => {
  assert.deepEqual(limitFor({ highway: 'primary', maxspeed: '80' }), { kmh: 80, source: 'sign', roadClass: 'route_nationale' });
  assert.deepEqual(limitFor({ highway: 'primary', 'maxspeed:type': 'MA:urban' }), { kmh: 60, source: 'implicit', roadClass: 'route_nationale' });
  assert.deepEqual(limitFor({ highway: 'motorway' }), { kmh: 120, source: 'default', roadClass: 'autoroute_adm' });
  assert.deepEqual(limitFor({ highway: 'residential' }), { kmh: 60, source: 'default', roadClass: 'urban_arterial' });
  assert.deepEqual(limitFor({ highway: 'secondary' }), { kmh: null, range: [60, 100], source: 'default', roadClass: 'route_regionale' });
});

test('builds a bounded Overpass query and snaps the box for caching', () => {
  const q = overpassQuery({ south: 34.68, west: -1.92, north: 34.69, east: -1.9 });
  assert.match(q, /^\[out:json\]\[timeout:25\];way\["highway"~"\^\(motorway\|/);
  assert.match(q, /\(34\.68000,-1\.92000,34\.69000,-1\.90000\);out tags geom 2000;$/);
  const a = bboxKey({ south: 34.6812, west: -1.9133, north: 34.6888, east: -1.9011 });
  const b = bboxKey({ south: 34.6809, west: -1.9101, north: 34.6871, east: -1.9002 });
  assert.equal(a, b);
  assert.deepEqual(snappedBbox({ south: 34.6812, west: -1.9133, north: 34.6888, east: -1.9011 }), { south: 34.68, west: -1.92, north: 34.69, east: -1.9 });
});

test('turns an Overpass answer into roads and calculator segments', () => {
  const json = { elements: [
    { type: 'way', id: 7, tags: { highway: 'primary', name: 'Bd Mohammed V', maxspeed: '60' }, geometry: [{ lat: 34.68, lon: -1.91 }, { lat: 34.69, lon: -1.91 }] },
    { type: 'way', id: 8, tags: { highway: 'residential' }, geometry: [{ lat: 34.68, lon: -1.91 }] },
    { type: 'node', id: 9 },
  ] };
  const roads = roadsFromOverpass(json);
  assert.equal(roads.length, 1);
  assert.ok(Math.abs(roads[0].km - 1.112) < 0.002, String(roads[0].km));
  const seg = segmentFor(roads[0]);
  assert.deepEqual(seg, { c: 'route_nationale', k: String(roads[0].km), p: 60, n: 'Bd Mohammed V' });
  assert.deepEqual(decodeRoute(encodeRoute({ v: 'passenger', d: 0.5, s: [seg] })).s[0], seg);
  assert.equal(lengthKm([]), 0);
});

test('colours, links', () => {
  assert.notEqual(colorFor(50), colorFor(120));
  assert.equal(colorFor(null), '#8a8f87');
  assert.equal(editUrl(34.68141, -1.90861, 17), 'https://www.openstreetmap.org/edit#map=17/34.68141/-1.90861');
  assert.equal(wayUrl('12'), 'https://www.openstreetmap.org/way/12');
});

test('map texts exist in Arabic, French and English', () => {
  const keys = (o) => Object.keys(o).sort();
  for (const l of LANGS) {
    assert.deepEqual(keys(MAP_UI[l]), keys(MAP_UI.fr), l);
    assert.deepEqual(keys(MAP_UI[l].cities), keys(MAP_UI.fr.cities), `${l} cities`);
    assert.match(MAP_UI[l].range(60, 100), /60.*100/);
  }
  assert.equal(initialLang(null, 'ar-MA'), 'ar');
  assert.equal(initialLang({ getItem: () => 'en' }, 'ar'), 'en');
  assert.equal(initialLang({ getItem() { throw new Error('x'); } }, 'de'), 'fr');
});
