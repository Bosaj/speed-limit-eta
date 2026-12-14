// Browser port of LegalSpeedEtaEngine (src/speed_limit_eta/core.py).
// Data (limits, vehicle caps, delays) comes from limits.js, generated from Python.
import DATA from './limits.js';

const r = (v, n = 3) => {
  const f = 10 ** n;
  return Math.round(v * f) / f;
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const URBAN = ['urban_arterial', 'urban_school_zone'];

export const ROAD_CLASSES = Object.keys(DATA.roadLimits);
export const VEHICLES = DATA.vehicles;
export const ROAD_LIMITS = DATA.roadLimits;
export const ROAD_BASIS = DATA.roadBasis;

// segment: { roadClass, lengthKm, postedLimitKmh?, gradePct?, surfaceQuality?, intersections?: [{kind, count, trafficDensity, roundaboutRadiusM}] }
export function resolveSegmentLimit(segment, vehicle) {
  if (!(segment.roadClass in DATA.roadLimits)) throw new Error(`Unsupported Moroccan road class: ${segment.roadClass}`);
  let roadLimit;
  let source;
  if (segment.postedLimitKmh > 0) {
    roadLimit = segment.postedLimitKmh;
    source = 'posted';
  } else {
    roadLimit = DATA.roadLimits[segment.roadClass];
    source = 'law';
  }
  let cap;
  if (segment.roadClass === 'autoroute_adm') cap = vehicle.autoroute_cap_kmh;
  else if (URBAN.includes(segment.roadClass)) cap = vehicle.urban_cap_kmh;
  else cap = vehicle.rural_cap_kmh;
  const limit = Math.min(roadLimit, cap, vehicle.max_legal_speed_kmh);
  return { limit, source, cappedByVehicle: limit < roadLimit };
}

export function effectiveTargetSpeedKmh(legalLimit, gradePct, surfaceQuality, vehicle) {
  let speed = legalLimit;
  if (!(surfaceQuality >= 0.3 && surfaceQuality <= 1.2)) throw new Error('surface_quality must be between 0.3 and 1.2.');
  speed *= Math.min(1, surfaceQuality);
  if (gradePct > 2) {
    const massFactor = Math.min(1, vehicle.mass_kg / 26000);
    speed = Math.max(20, speed - (gradePct - 2) * (1.5 + 4 * massFactor));
  }
  if (gradePct <= -4.5) {
    const cap = Math.max(25, vehicle.engine_brake_descent_cap_kmh - (Math.abs(gradePct) - 4.5) * 2.5);
    speed = Math.min(speed, cap);
  }
  return r(Math.max(10, speed), 2);
}

export function segmentTravelTimeSec(lengthKm, targetKmh, entryKmh, exitKmh, vehicle) {
  if (!(lengthKm > 0)) throw new Error('Segment length_km must be positive.');
  const d = lengthKm * 1000;
  const vt = Math.max(1, targetKmh / 3.6);
  const ve = Math.max(0, Math.min(vt, entryKmh / 3.6));
  const vx = Math.max(0, Math.min(vt, exitKmh / 3.6));
  const tAcc = (vt - ve) / Math.max(0.2, vehicle.accel_mps2);
  const dAcc = 0.5 * (vt + ve) * tAcc;
  const tDec = (vt - vx) / Math.max(0.2, vehicle.decel_mps2);
  const dDec = 0.5 * (vt + vx) * tDec;
  const base = d / vt;
  if (dAcc + dDec >= d) {
    const scale = Math.sqrt(d / Math.max(1, dAcc + dDec));
    const actual = (tAcc + tDec) * Math.max(0.5, scale);
    return [r(base), r(Math.max(0, actual - base))];
  }
  const actual = tAcc + (d - dAcc - dDec) / vt + tDec;
  return [r(base), r(Math.max(0, actual - base))];
}

export function eventDelaySec(ev, vehicle) {
  const count = ev.count ?? 1;
  if (count < 0) throw new Error('Intersection count cannot be negative.');
  if (count === 0) return 0;
  const density = clamp(ev.trafficDensity ?? 0.5, 0, 1);
  const massPenalty = 1 + Math.min(0.8, (vehicle.mass_kg - 1400) / 30000);
  let per;
  if (ev.kind === 'roundabout') {
    const radius = Math.max(8, ev.roundaboutRadiusM ?? 18);
    const vCirc = Math.max(4, Math.min(11, Math.sqrt(2.45 * radius)));
    const arc = Math.PI * radius * 0.75;
    per = (arc / vCirc + 4 + 14 * density) * massPenalty;
  } else if (ev.kind in DATA.controlDelaySec) {
    per = DATA.controlDelaySec[ev.kind] * (0.65 + 0.85 * density) * massPenalty;
  } else {
    throw new Error(`Unsupported intersection kind: ${ev.kind}`);
  }
  return r(per * count);
}

function confidence(segment, source) {
  let base = source === 'posted' ? 0.9 : 0.72;
  if (segment.roadClass === 'piste_rural') base -= 0.14;
  if (Math.abs(segment.gradePct || 0) >= 6) base -= 0.05;
  return r(clamp(base, 0.35, 0.99));
}

export function calculateEta(segments, vehicleId = 'passenger') {
  if (!segments.length) throw new Error('Route must contain at least one segment.');
  const vehicle = DATA.vehicles[vehicleId];
  if (!vehicle) throw new Error(`Unknown vehicle profile: ${vehicleId}`);
  const details = [];
  let prevExit = 0;
  segments.forEach((seg, idx) => {
    const ints = seg.intersections || [];
    const { limit, source, cappedByVehicle } = resolveSegmentLimit(seg, vehicle);
    const eff = effectiveTargetSpeedKmh(limit, seg.gradePct || 0, seg.surfaceQuality ?? 1, vehicle);
    const isLast = idx === segments.length - 1;
    const exit = isLast || ints.length ? 0 : eff * 0.85;
    const [cruise, kin] = segmentTravelTimeSec(seg.lengthKm, eff, prevExit, exit, vehicle);
    const delay = r(ints.reduce((s, e) => s + eventDelaySec(e, vehicle), 0));
    details.push({
      name: seg.name || '',
      roadClass: seg.roadClass,
      lengthKm: seg.lengthKm,
      legalLimitKmh: limit,
      limitSource: source,
      cappedByVehicle,
      basis: source === 'posted' ? 'posted' : DATA.roadBasis[seg.roadClass],
      effectiveTargetKmh: eff,
      cruiseSec: cruise,
      kinematicsPenaltySec: kin,
      intersectionDelaySec: delay,
      totalSec: r(cruise + kin + delay),
      confidence: confidence(seg, source),
    });
    prevExit = ints.length ? 0 : exit * 0.8;
  });
  const dist = segments.reduce((s, x) => s + x.lengthKm, 0);
  const total = details.reduce((s, x) => s + x.totalSec, 0);
  const conf = details.reduce((s, x) => s + x.confidence * x.lengthKm, 0) / Math.max(0.001, dist);
  const band = Math.max(0.03, (1 - conf) * 0.45);
  return {
    vehicleId,
    vehicle,
    totalDistanceKm: r(dist),
    totalSec: r(total),
    optimisticSec: r(total * (1 - band * 0.6)),
    conservativeSec: r(total * (1 + band * 1.4)),
    averageKmh: total > 0 ? r(dist / (total / 3600), 2) : 0,
    confidence: r(conf),
    segments: details,
  };
}

export function formatDuration(sec) {
  const m = Math.round(sec / 60);
  const h = Math.floor(m / 60);
  return h ? `${h} h ${String(m % 60).padStart(2, '0')}` : `${m} min`;
}

// Route <-> compact URL hash (base64url JSON).
export function encodeRoute(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeRoute(token) {
  const b64 = token.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
}
