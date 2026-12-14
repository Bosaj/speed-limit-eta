"""Writes tests/fixtures/eta_cases.json: Python ETAs that the web engine must match."""

import json
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(ROOT, "src"))

from speed_limit_eta.core import (  # noqa: E402
    VEHICLE_PROFILES,
    IntersectionEvent,
    LegalSpeedEtaEngine,
    RoadSegment,
)

ROUTES = {
    "mixed": [
        {"roadClass": "urban_arterial", "lengthKm": 4.0, "intersections": [
            {"kind": "traffic_light", "count": 3, "trafficDensity": 0.5},
            {"kind": "roundabout", "count": 2, "trafficDensity": 0.5}]},
        {"roadClass": "autoroute_adm", "lengthKm": 180.0, "intersections": [
            {"kind": "toll_plaza", "count": 2, "trafficDensity": 0.2}]},
        {"roadClass": "route_nationale", "lengthKm": 35.0, "postedLimitKmh": 80, "gradePct": 6.5},
        {"roadClass": "route_regionale", "lengthKm": 22.0, "gradePct": -7.0, "surfaceQuality": 0.85},
        {"roadClass": "piste_rural", "lengthKm": 6.0, "surfaceQuality": 0.7},
        {"roadClass": "urban_school_zone", "lengthKm": 0.4, "intersections": [
            {"kind": "stop_sign", "count": 1, "trafficDensity": 0.8}]},
    ],
    "short": [
        {"roadClass": "voie_express", "lengthKm": 0.3},
        {"roadClass": "urban_arterial", "lengthKm": 2.0, "postedLimitKmh": 80},
    ],
}


def to_segments(route):
    out = []
    for i, s in enumerate(route):
        out.append(RoadSegment(
            segment_id=f"s{i}", name=f"s{i}", road_class=s["roadClass"], length_km=s["lengthKm"],
            start_coord=(0.0, 0.0), end_coord=(0.0, 0.0),
            grade_pct=s.get("gradePct", 0.0), osm_maxspeed_kmh=s.get("postedLimitKmh"),
            surface_quality=s.get("surfaceQuality", 1.0),
            intersections=tuple(IntersectionEvent(kind=e["kind"], count=e["count"],
                                                  traffic_density=e["trafficDensity"])
                                for e in s.get("intersections", [])),
        ))
    return out


def main():
    engine = LegalSpeedEtaEngine()
    cases = []
    for name, route in ROUTES.items():
        for vid in VEHICLE_PROFILES:
            eta = engine.calculate_eta(name, to_segments(route), vid)
            cases.append({
                "route": name, "vehicle": vid, "segments": route,
                "totalSec": eta.total_duration_sec,
                "optimisticSec": eta.optimistic_duration_sec,
                "conservativeSec": eta.conservative_duration_sec,
                "limits": [d.legal_limit_kmh for d in eta.segments],
                "targets": [d.effective_target_kmh for d in eta.segments],
            })
    path = os.path.join(ROOT, "tests", "fixtures", "eta_cases.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(cases, fh, indent=1)
    print(f"wrote {len(cases)} cases to {path}")


if __name__ == "__main__":
    main()
