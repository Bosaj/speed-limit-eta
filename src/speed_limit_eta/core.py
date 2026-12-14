"""
Core engine for speed-limit-eta (Morocco Code de la route, Law 52-05).

Implements:
- #1 / #10 (v0.1 / v0.3): Moroccan regulatory presets for Autoroutes du Maroc (ADM),
  Voies Express, National/Regional/Provincial roads (RN/RR/RP), and urban zones,
  citing Dahir n° 1-10-07 (Loi n° 52-05 portant Code de la route) & Decree n° 2-10-420.
- #8 (v0.1 kinematics): Realistic acceleration, grade resistance, and heavy vehicle
  engine-braking speed caps on mountain descents (e.g., Tizi n'Tichka / High Atlas).
- #9 (v0.2 turns): Intersection delay (stop signs, traffic signals, highway merges)
  and roundabout traversal penalty estimator.
- #2 (v0.2): Transparent legal-speed ETA breakdown with confidence interval scoring.
- #3 (v0.3): Community speed-sign reports with moderation & OSM maxspeed tag export.
- #4 (v0.4): Fleet & driving-school (Auto-École) compliance mode with probationary
  and HGV statutory caps.
- #11 (v0.4): GPX track + color-coded GeoJSON speed-segment exporter for Leaflet/Mapbox.
"""

from __future__ import annotations

import math
import xml.etree.ElementTree as ET
from dataclasses import asdict, dataclass, field
from typing import Dict, List, Optional, Sequence, Tuple


# Default speed limits (km/h) by road class, from Decree n° 2-10-420 of 29 September 2010
# (application of Law n° 52-05, Code de la route), as checked on 2026-12-14:
# - Art. 15: built-up areas (agglomérations) 60 km/h; a joint order may raise it to 80 km/h
#   on some main roads, which shows as a posted limit.
# - Art. 17: outside built-up areas (incl. voies express): 100 km/h for vehicles up to 3.5 t.
# - Art. 18: autoroutes 120 km/h for vehicles up to 3.5 t (minimum 60 km/h in normal traffic).
# - Art. 23: unpaved/gravel roads and signed residential zones: 30 km/h.
# School zones have no figure in the decree (Art. 12 asks drivers to slow down); 30 km/h here
# is the usual posted limit and must be checked against the signs.
MOROCCO_LEGAL_LIMITS_KMH: Dict[str, int] = {
    "autoroute_adm": 120,
    "voie_express": 100,
    "route_nationale": 100,
    "route_regionale": 100,
    "route_provinciale": 100,
    "urban_arterial": 60,
    "urban_school_zone": 30,
    "piste_rural": 30,
}

# Where each road-class default comes from (shown to users next to the limit).
ROAD_CLASS_LEGAL_BASIS: Dict[str, str] = {
    "autoroute_adm": "Decree 2-10-420, art. 18",
    "voie_express": "Decree 2-10-420, art. 17",
    "route_nationale": "Decree 2-10-420, art. 17",
    "route_regionale": "Decree 2-10-420, art. 17",
    "route_provinciale": "Decree 2-10-420, art. 17",
    "urban_arterial": "Decree 2-10-420, art. 15",
    "urban_school_zone": "Posted limit (usual value; check the signs)",
    "piste_rural": "Decree 2-10-420, art. 23",
}

URBAN_CLASSES = ("urban_arterial", "urban_school_zone")

COMMUNITY_REPORT_STATUSES = ("pending", "verified", "rejected")


@dataclass(frozen=True)
class VehicleProfile:
    """
    Vehicle profile with its speed caps by road type (Decree n° 2-10-420):
    - `autoroute_cap_kmh`: Art. 18 cap on autoroutes.
    - `rural_cap_kmh`: Art. 17 cap outside built-up areas (national, regional, provincial
      roads and voies express).
    - `urban_cap_kmh`: highest urban limit the vehicle may use. Art. 15 sets 60 km/h and lets
      an order raise it to 80 km/h, so ordinary vehicles carry 80 here and the road's own
      limit decides.
    Profiles with `policy_only=True` add caps that are an operator's choice, not the law.
    """

    profile_id: str
    label: str
    mass_kg: float
    max_legal_speed_kmh: int
    autoroute_cap_kmh: int
    rural_cap_kmh: int
    urban_cap_kmh: int
    accel_mps2: float
    decel_mps2: float
    engine_brake_descent_cap_kmh: int
    legal_basis: str = ""
    policy_only: bool = False


VEHICLE_PROFILES: Dict[str, VehicleProfile] = {
    "passenger": VehicleProfile(
        profile_id="passenger",
        label="Car, motorcycle or vehicle up to 3.5 t (incl. taxis cat. 1-2)",
        mass_kg=1450.0,
        max_legal_speed_kmh=120,
        autoroute_cap_kmh=120,
        rural_cap_kmh=100,
        urban_cap_kmh=80,
        accel_mps2=1.9,
        decel_mps2=3.0,
        engine_brake_descent_cap_kmh=85,
        legal_basis="Decree 2-10-420, art. 15, 17, 18",
    ),
    "probationary_90": VehicleProfile(
        profile_id="probationary_90",
        label="Driver in the probationary period (90 km/h max)",
        mass_kg=1450.0,
        max_legal_speed_kmh=90,
        autoroute_cap_kmh=90,
        rural_cap_kmh=90,
        urban_cap_kmh=80,
        accel_mps2=1.6,
        decel_mps2=2.8,
        engine_brake_descent_cap_kmh=75,
        legal_basis="Decree 2-10-420, art. 16",
    ),
    "goods_3_5_to_12t": VehicleProfile(
        profile_id="goods_3_5_to_12t",
        label="Goods vehicle 3.5 t to 12 t",
        mass_kg=9000.0,
        max_legal_speed_kmh=100,
        autoroute_cap_kmh=100,
        rural_cap_kmh=90,
        urban_cap_kmh=80,
        accel_mps2=0.9,
        decel_mps2=2.0,
        engine_brake_descent_cap_kmh=60,
        legal_basis="Decree 2-10-420, art. 17, 18",
    ),
    "goods_12_to_19t": VehicleProfile(
        profile_id="goods_12_to_19t",
        label="Goods vehicle 12 t to 19 t",
        mass_kg=16000.0,
        max_legal_speed_kmh=90,
        autoroute_cap_kmh=90,
        rural_cap_kmh=80,
        urban_cap_kmh=80,
        accel_mps2=0.7,
        decel_mps2=1.8,
        engine_brake_descent_cap_kmh=50,
        legal_basis="Decree 2-10-420, art. 17, 18",
    ),
    "goods_over_19t": VehicleProfile(
        profile_id="goods_over_19t",
        label="Goods vehicle over 19 t",
        mass_kg=26000.0,
        max_legal_speed_kmh=80,
        autoroute_cap_kmh=80,
        rural_cap_kmh=70,
        urban_cap_kmh=80,
        accel_mps2=0.55,
        decel_mps2=1.6,
        engine_brake_descent_cap_kmh=45,
        legal_basis="Decree 2-10-420, art. 17, 18",
    ),
    "bus_3_5_to_10t": VehicleProfile(
        profile_id="bus_3_5_to_10t",
        label="Bus or coach 3.5 t to 10 t",
        mass_kg=9000.0,
        max_legal_speed_kmh=100,
        autoroute_cap_kmh=100,
        rural_cap_kmh=90,
        urban_cap_kmh=80,
        accel_mps2=0.9,
        decel_mps2=2.0,
        engine_brake_descent_cap_kmh=60,
        legal_basis="Decree 2-10-420, art. 17, 18",
    ),
    "driving_school": VehicleProfile(
        profile_id="driving_school",
        label="Driving-school lesson (instructor's caps, not a legal limit)",
        mass_kg=1400.0,
        max_legal_speed_kmh=90,
        autoroute_cap_kmh=90,
        rural_cap_kmh=80,
        urban_cap_kmh=50,
        accel_mps2=1.4,
        decel_mps2=2.5,
        engine_brake_descent_cap_kmh=65,
        legal_basis="Operator policy",
        policy_only=True,
    ),
    "fleet_van": VehicleProfile(
        profile_id="fleet_van",
        label="Van up to 3.5 t with a 110 km/h company limiter",
        mass_kg=3200.0,
        max_legal_speed_kmh=110,
        autoroute_cap_kmh=110,
        rural_cap_kmh=100,
        urban_cap_kmh=80,
        accel_mps2=1.3,
        decel_mps2=2.4,
        engine_brake_descent_cap_kmh=70,
        legal_basis="Decree 2-10-420, art. 15, 17, 18 + company limiter",
        policy_only=True,
    ),
}


@dataclass(frozen=True)
class IntersectionEvent:
    """Represents a junction or traffic control element on a road segment."""

    kind: str  # "stop_sign", "traffic_light", "roundabout", "highway_merge", "toll_plaza"
    count: int = 1
    traffic_density: float = 0.5  # 0.0 (free flow) .. 1.0 (saturated)
    roundabout_radius_m: float = 18.0


@dataclass(frozen=True)
class RoadSegment:
    """Ordered segment along a Moroccan route."""

    segment_id: str
    name: str
    road_class: str
    length_km: float
    start_coord: Tuple[float, float]  # (lat, lon)
    end_coord: Tuple[float, float]  # (lat, lon)
    grade_pct: float = 0.0  # Positive = uphill %, Negative = downhill %
    osm_maxspeed_kmh: Optional[int] = None
    has_community_sign: bool = False
    surface_quality: float = 1.0  # 0.5 (damaged) .. 1.0 (smooth asphalt)
    intersections: Tuple[IntersectionEvent, ...] = ()


@dataclass(frozen=True)
class CommunitySpeedReport:
    """#3 (v0.3): Crowd-sourced speed-sign observation awaiting review/OSM export."""

    report_id: str
    segment_id: str
    latitude: float
    longitude: float
    reported_maxspeed_kmh: int
    reporter_handle: str
    photo_evidence_ref: str
    status: str = "pending"
    reviewer_note: str = ""


@dataclass(frozen=True)
class SegmentEtaDetail:
    """Transparent per-segment speed table and kinematics timing breakdown."""

    segment_id: str
    name: str
    road_class: str
    length_km: float
    legal_limit_kmh: int
    effective_target_kmh: float
    limit_source: str  # "community_verified" | "osm_maxspeed" | "morocco_law_52_05"
    cruise_duration_sec: float
    kinematics_penalty_sec: float
    intersection_delay_sec: float
    total_duration_sec: float
    confidence_score: float  # 0.0 .. 1.0
    grade_pct: float


@dataclass(frozen=True)
class EtaBreakdown:
    """#2 (v0.2): Full legal-speed route ETA breakdown with uncertainty bounds."""

    route_name: str
    vehicle_profile_id: str
    total_distance_km: float
    total_duration_sec: float
    optimistic_duration_sec: float
    conservative_duration_sec: float
    average_legal_speed_kmh: float
    overall_confidence: float
    regulatory_notes: Tuple[str, ...]
    segments: Tuple[SegmentEtaDetail, ...]

    def to_summary_dict(self) -> Dict[str, object]:
        return {
            "route_name": self.route_name,
            "vehicle_profile_id": self.vehicle_profile_id,
            "total_distance_km": round(self.total_distance_km, 3),
            "total_duration_min": round(self.total_duration_sec / 60.0, 2),
            "eta_range_min": [
                round(self.optimistic_duration_sec / 60.0, 2),
                round(self.conservative_duration_sec / 60.0, 2),
            ],
            "average_legal_speed_kmh": round(self.average_legal_speed_kmh, 2),
            "overall_confidence": round(self.overall_confidence, 3),
            "regulatory_notes": list(self.regulatory_notes),
            "segments": [asdict(s) for s in self.segments],
        }


class MoroccoRegulatoryPresets:
    """#1 / #10: Resolves legal speed caps according to Moroccan Law 52-05."""

    @staticmethod
    def resolve_segment_limit(
        segment: RoadSegment,
        vehicle: VehicleProfile,
        verified_community_limit: Optional[int] = None,
    ) -> Tuple[int, str]:
        """
        Determines applicable legal speed limit in priority order:
        1. Verified community speed-sign report (`verified_community_limit`)
        2. Explicit OSM `maxspeed` tag on the way (`segment.osm_maxspeed_kmh`)
        3. Statutory default from Moroccan Law 52-05 by road class
        Then enforces the vehicle profile's cap for that road type (Decree 2-10-420 art. 16-18:
        e.g. 90 km/h in the probationary period, 70/80 km/h for goods vehicles over 19 t).
        """
        if segment.road_class not in MOROCCO_LEGAL_LIMITS_KMH:
            raise ValueError(f"Unsupported Moroccan road class: {segment.road_class}")

        if verified_community_limit is not None and verified_community_limit > 0:
            road_limit = verified_community_limit
            source = "community_verified"
        elif segment.osm_maxspeed_kmh is not None and segment.osm_maxspeed_kmh > 0:
            road_limit = segment.osm_maxspeed_kmh
            source = "osm_maxspeed"
        else:
            road_limit = MOROCCO_LEGAL_LIMITS_KMH[segment.road_class]
            source = "morocco_law_52_05"

        if segment.road_class == "autoroute_adm":
            profile_cap = vehicle.autoroute_cap_kmh
        elif segment.road_class in URBAN_CLASSES:
            profile_cap = vehicle.urban_cap_kmh
        else:
            profile_cap = vehicle.rural_cap_kmh

        effective_limit = min(road_limit, profile_cap, vehicle.max_legal_speed_kmh)
        return effective_limit, source


class KinematicsCalculator:
    """
    #8 (v0.1 kinematics): Physics-based travel duration accounting for:
    - Acceleration & braking ramps from `entry_speed_kmh` to target segment speed
    - Uphill grade resistance reducing sustainable equilibrium speed for heavy vehicles
    - Mountain steep-descent engine braking speed caps (Law 52-05 heavy-vehicle safety)
    """

    @staticmethod
    def effective_target_speed_kmh(
        legal_limit_kmh: int,
        grade_pct: float,
        surface_quality: float,
        vehicle: VehicleProfile,
    ) -> float:
        speed = float(legal_limit_kmh)
        if not (0.3 <= surface_quality <= 1.2):
            raise ValueError("surface_quality must be between 0.3 and 1.2.")
        speed *= min(1.0, surface_quality)

        # Steep uphill grade resistance (dominant for commercial vans / HGVs)
        if grade_pct > 2.0:
            mass_factor = min(1.0, vehicle.mass_kg / 26000.0)
            uphill_drop = (grade_pct - 2.0) * (1.5 + 4.0 * mass_factor)
            speed = max(20.0, speed - uphill_drop)

        # Steep downhill engine-braking cap (e.g., Atlas passes >= 5% descent)
        if grade_pct <= -4.5:
            descent_cap = float(vehicle.engine_brake_descent_cap_kmh)
            extra_steep = abs(grade_pct) - 4.5
            descent_cap = max(25.0, descent_cap - extra_steep * 2.5)
            speed = min(speed, descent_cap)

        return round(max(10.0, speed), 2)

    @staticmethod
    def segment_travel_time_sec(
        length_km: float,
        target_speed_kmh: float,
        entry_speed_kmh: float,
        exit_speed_kmh: float,
        vehicle: VehicleProfile,
    ) -> Tuple[float, float]:
        """
        Returns `(cruise_sec, kinematics_penalty_sec)` where total kinematics time
        equals `cruise_sec + kinematics_penalty_sec`.
        """
        if length_km <= 0:
            raise ValueError("Segment length_km must be positive.")
        distance_m = length_km * 1000.0
        v_target = max(1.0, target_speed_kmh / 3.6)
        v_entry = max(0.0, min(v_target, entry_speed_kmh / 3.6))
        v_exit = max(0.0, min(v_target, exit_speed_kmh / 3.6))

        # Acceleration ramp distance & extra time beyond constant-speed cruise
        t_acc = (v_target - v_entry) / max(0.2, vehicle.accel_mps2)
        d_acc = 0.5 * (v_target + v_entry) * t_acc
        # Deceleration ramp
        t_dec = (v_target - v_exit) / max(0.2, vehicle.decel_mps2)
        d_dec = 0.5 * (v_target + v_exit) * t_dec

        base_cruise_sec = distance_m / v_target

        if d_acc + d_dec >= distance_m:
            # Segment too short to reach full target speed: triangular velocity profile
            scale = math.sqrt(distance_m / max(1.0, d_acc + d_dec))
            actual_time = (t_acc + t_dec) * max(0.5, scale)
            penalty = max(0.0, actual_time - base_cruise_sec)
            return round(base_cruise_sec, 3), round(penalty, 3)

        rem_dist = distance_m - d_acc - d_dec
        actual_time = t_acc + (rem_dist / v_target) + t_dec
        penalty = max(0.0, actual_time - base_cruise_sec)
        return round(base_cruise_sec, 3), round(penalty, 3)


class TurnPenaltyEstimator:
    """
    #9 (v0.2 turns): Models intersection delays (stop signs, traffic lights,
    highway merges, toll plazas) and roundabout traversal penalties.
    """

    BASE_CONTROL_DELAY_SEC: Dict[str, float] = {
        "stop_sign": 14.0,
        "traffic_light": 26.0,
        "highway_merge": 9.0,
        "toll_plaza": 38.0,
    }

    @classmethod
    def estimate_event_delay_sec(
        cls, event: IntersectionEvent, vehicle: VehicleProfile
    ) -> float:
        if event.count < 0:
            raise ValueError("Intersection count cannot be negative.")
        if event.count == 0:
            return 0.0
        density = max(0.0, min(1.0, event.traffic_density))
        mass_penalty = 1.0 + min(0.8, (vehicle.mass_kg - 1400.0) / 30000.0)

        if event.kind == "roundabout":
            # Circulating speed governed by lateral centripetal comfort (~0.25g)
            # v_max = sqrt(0.25 * 9.81 * radius)
            v_circ_mps = max(4.0, min(11.0, math.sqrt(2.45 * max(8.0, event.roundabout_radius_m))))
            arc_distance_m = math.pi * max(8.0, event.roundabout_radius_m) * 0.75
            traversal_sec = arc_distance_m / v_circ_mps
            yield_wait_sec = 4.0 + 14.0 * density
            per_event = (traversal_sec + yield_wait_sec) * mass_penalty
        elif event.kind in cls.BASE_CONTROL_DELAY_SEC:
            base = cls.BASE_CONTROL_DELAY_SEC[event.kind]
            per_event = base * (0.65 + 0.85 * density) * mass_penalty
        else:
            raise ValueError(f"Unsupported intersection kind: {event.kind}")

        return round(per_event * event.count, 3)

    @classmethod
    def total_segment_delay_sec(
        cls, intersections: Sequence[IntersectionEvent], vehicle: VehicleProfile
    ) -> float:
        return round(
            sum(cls.estimate_event_delay_sec(ev, vehicle) for ev in intersections), 3
        )


class CommunitySpeedSignRegistry:
    """#3 (v0.3): Manages crowd-sourced speed-sign reports and OSM maxspeed exports."""

    def __init__(self) -> None:
        self._reports: Dict[str, CommunitySpeedReport] = {}

    def submit_report(self, report: CommunitySpeedReport) -> CommunitySpeedReport:
        if report.reported_maxspeed_kmh not in range(10, 141):
            raise ValueError("reported_maxspeed_kmh must be between 10 and 140 km/h.")
        if report.status not in COMMUNITY_REPORT_STATUSES:
            raise ValueError(f"Invalid report status: {report.status}")
        if not report.photo_evidence_ref.strip():
            raise ValueError("Community sign reports require photo_evidence_ref.")
        self._reports[report.report_id] = report
        return report

    def review_report(
        self, report_id: str, approve: bool, reviewer_note: str = ""
    ) -> CommunitySpeedReport:
        if report_id not in self._reports:
            raise KeyError(f"Unknown report_id: {report_id}")
        old = self._reports[report_id]
        updated = CommunitySpeedReport(
            report_id=old.report_id,
            segment_id=old.segment_id,
            latitude=old.latitude,
            longitude=old.longitude,
            reported_maxspeed_kmh=old.reported_maxspeed_kmh,
            reporter_handle=old.reporter_handle,
            photo_evidence_ref=old.photo_evidence_ref,
            status="verified" if approve else "rejected",
            reviewer_note=reviewer_note,
        )
        self._reports[report_id] = updated
        return updated

    def get_verified_limit(self, segment_id: str) -> Optional[int]:
        for rep in self._reports.values():
            if rep.segment_id == segment_id and rep.status == "verified":
                return rep.reported_maxspeed_kmh
        return None

    def export_osm_tags(self) -> List[Dict[str, object]]:
        """Exports verified community reports in OSM `Key:maxspeed` review format."""
        exports: List[Dict[str, object]] = []
        for rep in self._reports.values():
            if rep.status == "verified":
                exports.append(
                    {
                        "report_id": rep.report_id,
                        "segment_id": rep.segment_id,
                        "lat": rep.latitude,
                        "lon": rep.longitude,
                        "tags": {
                            "maxspeed": str(rep.reported_maxspeed_kmh),
                            "source:maxspeed": "MA:survey_photo",
                            "survey:ref": rep.photo_evidence_ref,
                        },
                    }
                )
        return exports


class LegalSpeedEtaEngine:
    """
    #1 / #2 / #4: Computes full legal-speed ETA breakdown across Moroccan road segments
    with confidence scoring and fleet / driving-school statutory compliance.
    """

    def __init__(self, registry: Optional[CommunitySpeedSignRegistry] = None) -> None:
        self.registry = registry or CommunitySpeedSignRegistry()

    @staticmethod
    def _segment_confidence(segment: RoadSegment, limit_source: str) -> float:
        base = {
            "community_verified": 0.96,
            "osm_maxspeed": 0.90,
            "morocco_law_52_05": 0.72,
        }[limit_source]
        if segment.road_class == "piste_rural":
            base -= 0.14
        if abs(segment.grade_pct) >= 6.0:
            base -= 0.05
        return round(max(0.35, min(0.99, base)), 3)

    def calculate_eta(
        self,
        route_name: str,
        segments: Sequence[RoadSegment],
        vehicle_profile_id: str = "passenger",
    ) -> EtaBreakdown:
        if not segments:
            raise ValueError("Route must contain at least one RoadSegment.")
        if vehicle_profile_id not in VEHICLE_PROFILES:
            raise ValueError(f"Unknown vehicle_profile_id: {vehicle_profile_id}")

        vehicle = VEHICLE_PROFILES[vehicle_profile_id]
        details: List[SegmentEtaDetail] = []
        notes: List[str] = [
            "Regulatory baseline: Morocco Law n° 52-05 (Code de la route) & Decree n° 2-10-420.",
            "Posted signs always win: enter a posted limit where it differs from the default.",
        ]
        if vehicle_profile_id != "passenger":
            notes.append(
                f"Vehicle caps: {vehicle.label}, max {vehicle.max_legal_speed_kmh} km/h ({vehicle.legal_basis})."
            )
        if vehicle.policy_only:
            notes.append("Some caps in this profile are an operator's choice, not a legal limit.")

        prev_exit_speed_kmh = 0.0
        for idx, seg in enumerate(segments):
            verified_limit = self.registry.get_verified_limit(seg.segment_id)
            legal_limit, source = MoroccoRegulatoryPresets.resolve_segment_limit(
                seg, vehicle, verified_community_limit=verified_limit
            )
            eff_speed = KinematicsCalculator.effective_target_speed_kmh(
                legal_limit, seg.grade_pct, seg.surface_quality, vehicle
            )
            is_last = idx == len(segments) - 1
            exit_speed = 0.0 if (is_last or seg.intersections) else eff_speed * 0.85

            cruise_sec, kin_penalty = KinematicsCalculator.segment_travel_time_sec(
                seg.length_km, eff_speed, prev_exit_speed_kmh, exit_speed, vehicle
            )
            intersection_delay = TurnPenaltyEstimator.total_segment_delay_sec(
                seg.intersections, vehicle
            )
            total_sec = round(cruise_sec + kin_penalty + intersection_delay, 3)
            conf = self._segment_confidence(seg, source)

            details.append(
                SegmentEtaDetail(
                    segment_id=seg.segment_id,
                    name=seg.name,
                    road_class=seg.road_class,
                    length_km=seg.length_km,
                    legal_limit_kmh=legal_limit,
                    effective_target_kmh=eff_speed,
                    limit_source=source,
                    cruise_duration_sec=cruise_sec,
                    kinematics_penalty_sec=kin_penalty,
                    intersection_delay_sec=intersection_delay,
                    total_duration_sec=total_sec,
                    confidence_score=conf,
                    grade_pct=seg.grade_pct,
                )
            )
            prev_exit_speed_kmh = 0.0 if seg.intersections else exit_speed * 0.8

        total_dist = sum(s.length_km for s in segments)
        total_sec = sum(d.total_duration_sec for d in details)
        weighted_conf = sum(d.confidence_score * d.length_km for d in details) / max(0.001, total_dist)
        uncertainty_band = max(0.03, (1.0 - weighted_conf) * 0.45)

        optimistic_sec = round(total_sec * (1.0 - uncertainty_band * 0.6), 3)
        conservative_sec = round(total_sec * (1.0 + uncertainty_band * 1.4), 3)
        avg_speed = (total_dist / (total_sec / 3600.0)) if total_sec > 0 else 0.0

        return EtaBreakdown(
            route_name=route_name,
            vehicle_profile_id=vehicle_profile_id,
            total_distance_km=round(total_dist, 3),
            total_duration_sec=round(total_sec, 3),
            optimistic_duration_sec=optimistic_sec,
            conservative_duration_sec=conservative_sec,
            average_legal_speed_kmh=round(avg_speed, 2),
            overall_confidence=round(weighted_conf, 3),
            regulatory_notes=tuple(notes),
            segments=tuple(details),
        )


class GPXSpeedVisualizer:
    """
    #11 (v0.4): Exports route + speed breakdown to standard GPX 1.1 XML and
    color-coded GeoJSON FeatureCollection compatible with Leaflet/Mapbox GL.
    """

    @staticmethod
    def color_for_speed_kmh(speed_kmh: float) -> str:
        """Maps effective speed to hex color for Leaflet/Mapbox stroke styling."""
        if speed_kmh >= 100.0:
            return "#16a34a"  # Emerald — smooth ADM highway / RN cruise
        if speed_kmh >= 70.0:
            return "#2563eb"  # Cobalt — regional flow
        if speed_kmh >= 45.0:
            return "#f59e0b"  # Amber — urban / hill grade slowdown
        return "#dc2626"  # Crimson — congested / severe grade / school zone

    @classmethod
    def to_geojson(
        cls, segments: Sequence[RoadSegment], breakdown: EtaBreakdown
    ) -> Dict[str, object]:
        """Generates a Leaflet/Mapbox color-coded GeoJSON FeatureCollection."""
        if len(segments) != len(breakdown.segments):
            raise ValueError("Segments count must match breakdown details.")
        features: List[Dict[str, object]] = []
        for seg, det in zip(segments, breakdown.segments):
            lat1, lon1 = seg.start_coord
            lat2, lon2 = seg.end_coord
            features.append(
                {
                    "type": "Feature",
                    "geometry": {
                        "type": "LineString",
                        "coordinates": [[lon1, lat1], [lon2, lat2]],
                    },
                    "properties": {
                        "segment_id": det.segment_id,
                        "name": det.name,
                        "road_class": det.road_class,
                        "legal_limit_kmh": det.legal_limit_kmh,
                        "effective_target_kmh": det.effective_target_kmh,
                        "duration_sec": det.total_duration_sec,
                        "confidence": det.confidence_score,
                        "stroke": cls.color_for_speed_kmh(det.effective_target_kmh),
                    },
                }
            )
        return {
            "type": "FeatureCollection",
            "properties": {
                "route_name": breakdown.route_name,
                "vehicle_profile_id": breakdown.vehicle_profile_id,
                "total_duration_sec": breakdown.total_duration_sec,
            },
            "features": features,
        }

    @classmethod
    def to_gpx(cls, segments: Sequence[RoadSegment], breakdown: EtaBreakdown) -> str:
        """Generates valid GPX 1.1 XML with per-segment speed & color extensions."""
        if len(segments) != len(breakdown.segments):
            raise ValueError("Segments count must match breakdown details.")
        gpx = ET.Element(
            "gpx",
            {
                "version": "1.1",
                "creator": "speed-limit-eta (@Bosaj)",
                "xmlns": "http://www.topografix.com/GPX/1/1",
            },
        )
        trk = ET.SubElement(gpx, "trk")
        name_el = ET.SubElement(trk, "name")
        name_el.text = breakdown.route_name

        for seg, det in zip(segments, breakdown.segments):
            trkseg = ET.SubElement(trk, "trkseg")
            ext = ET.SubElement(trkseg, "extensions")
            ET.SubElement(ext, "segment_id").text = det.segment_id
            ET.SubElement(ext, "legal_limit_kmh").text = str(det.legal_limit_kmh)
            ET.SubElement(ext, "effective_target_kmh").text = str(det.effective_target_kmh)
            ET.SubElement(ext, "color").text = cls.color_for_speed_kmh(det.effective_target_kmh)
            for lat, lon in (seg.start_coord, seg.end_coord):
                ET.SubElement(trkseg, "trkpt", {"lat": f"{lat:.6f}", "lon": f"{lon:.6f}"})

        return ET.tostring(gpx, encoding="unicode")
