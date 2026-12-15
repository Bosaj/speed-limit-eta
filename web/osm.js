// OpenStreetMap helpers for the speed limit map. Pure functions, no DOM, so they are
// tested in Node (tests/web_osm.test.mjs).
//
// Volunteers tag roads with `maxspeed` from the real signs. Where a road has no tag,
// the map falls back to the legal default from Decree 2-10-420 (ROAD_LIMITS in
// limits.js) and marks it as a default, not a sign.
import { ROAD_LIMITS } from './engine.js';

export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
export const MIN_ZOOM = 14;

const ROAD_TYPES = [
  'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link',
  'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified',
  'residential', 'living_street', 'track',
];

// Overpass QL for the roads in a bounding box, with their tags and shapes.
export function overpassQuery({ south, west, north, east }) {
  const bbox = [south, west, north, east].map((v) => Number(v).toFixed(5)).join(',');
  return `[out:json][timeout:25];way["highway"~"^(${ROAD_TYPES.join('|')})$"](${bbox});out tags geom 2000;`;
}

// Implicit values used in OpenStreetMap for Morocco ("MA:urban" and the like).
const IMPLICIT = { urban: ROAD_LIMITS.urban_arterial, rural: ROAD_LIMITS.route_nationale, motorway: ROAD_LIMITS.autoroute_adm };

// Reads an OSM maxspeed value. Returns { kmh, kind } or null when it gives no number.
export function parseMaxspeed(raw) {
  if (raw == null) return null;
  const value = String(raw).trim().split(';')[0].trim();
  const implicit = /^MA:(urban|rural|motorway)$/i.exec(value);
  if (implicit) return { kmh: IMPLICIT[implicit[1].toLowerCase()], kind: 'implicit' };
  const m = /^(\d+(?:\.\d+)?)\s*(mph|km\/h|kmh)?$/i.exec(value);
  if (!m) return null; // "none", "walk", "signals", "variable"...
  const n = Number(m[1]);
  const kmh = m[2] && m[2].toLowerCase() === 'mph' ? Math.round(n * 1.609344) : Math.round(n);
  return kmh > 0 && kmh <= 200 ? { kmh, kind: 'posted' } : null;
}

// The decree's road class for an OSM road, used for the calculator and the defaults.
export function roadClassFor(tags = {}) {
  const hw = String(tags.highway || '').replace(/_link$/, '');
  if (hw === 'motorway') return 'autoroute_adm';
  if (hw === 'trunk') return tags.motorroad === 'yes' ? 'voie_express' : 'route_nationale';
  if (hw === 'primary') return 'route_nationale';
  if (hw === 'secondary') return 'route_regionale';
  if (hw === 'tertiary' || hw === 'unclassified') return 'route_provinciale';
  if (hw === 'residential' || hw === 'living_street') return 'urban_arterial';
  if (hw === 'track') return 'piste_rural';
  return 'route_provinciale';
}

// What the map shows for a road: the signed limit when OSM has one, else the default.
// Roads that can run through towns or open country get a range, because OSM tags do
// not say whether a stretch is inside a built-up area.
export function limitFor(tags = {}) {
  const signed = parseMaxspeed(tags.maxspeed);
  if (signed) return { kmh: signed.kmh, source: signed.kind === 'posted' ? 'sign' : 'implicit', roadClass: roadClassFor(tags) };
  const type = parseMaxspeed(tags['maxspeed:type'] || tags['source:maxspeed']);
  if (type) return { kmh: type.kmh, source: 'implicit', roadClass: roadClassFor(tags) };
  const roadClass = roadClassFor(tags);
  const rural = ROAD_LIMITS[roadClass];
  const urban = ROAD_LIMITS.urban_arterial;
  const canBeInTown = !['autoroute_adm', 'urban_arterial', 'piste_rural'].includes(roadClass);
  return canBeInTown
    ? { kmh: null, range: [urban, rural], source: 'default', roadClass }
    : { kmh: rural, source: 'default', roadClass };
}

// Colour for a speed in km/h (signed or default).
export function colorFor(kmh) {
  if (kmh == null) return '#8a8f87';
  if (kmh <= 30) return '#7b2cbf';
  if (kmh <= 50) return '#c1272d';
  if (kmh <= 60) return '#e85d04';
  if (kmh <= 80) return '#f4a100';
  if (kmh <= 100) return '#2a9d8f';
  return '#0f6b3a';
}

export const LEGEND = [30, 50, 60, 80, 100, 120];

// Great-circle length of a way's geometry, in km.
export function lengthKm(geometry = []) {
  const R = 6371.0088;
  let total = 0;
  for (let i = 1; i < geometry.length; i++) {
    const a = geometry[i - 1];
    const b = geometry[i];
    const dLat = ((b.lat - a.lat) * Math.PI) / 180;
    const dLon = ((b.lon - a.lon) * Math.PI) / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
    total += 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  return Math.round(total * 1000) / 1000;
}

// Turns an Overpass JSON answer into roads the map can draw.
export function roadsFromOverpass(json) {
  return (json?.elements || [])
    .filter((e) => e.type === 'way' && Array.isArray(e.geometry) && e.geometry.length > 1)
    .map((e) => ({
      id: e.id,
      name: e.tags?.name || e.tags?.['name:fr'] || e.tags?.['name:ar'] || e.tags?.ref || '',
      names: { ar: e.tags?.['name:ar'] || '', fr: e.tags?.['name:fr'] || '', en: e.tags?.['name:en'] || '' },
      ref: e.tags?.ref || '',
      tags: e.tags || {},
      points: e.geometry.map((g) => [g.lat, g.lon]),
      km: lengthKm(e.geometry),
      limit: limitFor(e.tags || {}),
    }));
}

// A calculator segment ({ c, k, p, n }) for a road picked on the map.
export function segmentFor(road) {
  const seg = { c: road.limit.roadClass, k: String(road.km) };
  if (road.limit.source === 'sign') seg.p = road.limit.kmh;
  if (road.name) seg.n = road.name;
  return seg;
}

// Cache key: the bounding box snapped to a grid, so small pans reuse the last answer.
export function bboxKey({ south, west, north, east }, step = 0.01) {
  const snap = (v, f) => (f(v / step) * step).toFixed(2);
  return [snap(south, Math.floor), snap(west, Math.floor), snap(north, Math.ceil), snap(east, Math.ceil)].join(',');
}

export function snappedBbox(b, step = 0.01) {
  const [south, west, north, east] = bboxKey(b, step).split(',').map(Number);
  return { south, west, north, east };
}

// Link to edit the map at this place on openstreetmap.org (the community part).
export function editUrl(lat, lon, zoom) {
  return `https://www.openstreetmap.org/edit#map=${Math.round(zoom)}/${Number(lat).toFixed(5)}/${Number(lon).toFixed(5)}`;
}

export function wayUrl(id) {
  return `https://www.openstreetmap.org/way/${Number(id)}`;
}
