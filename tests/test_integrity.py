"""
Automated Verification, Unit & Integration Test Suite for speed-limit-eta
Covers:
- #1 (v0.1): Route + segment speed table for Morocco
- #2 (v0.2): ETA with confidence and breakdown
- #3 (v0.3): Community speed-sign reports & OSM maxspeed export
- #4 (v0.4): Fleet / driving-school compliance mode
- #8 (v0.1 kinematics): Realistic acceleration, grade resistance & mountain descent engine braking
- #9 (v0.2 turns): Intersection delay (stop sign, light, merge, toll) & roundabout traversal penalty
- #10 (v0.3 morocco): Regulatory presets for Autoroutes du Maroc (ADM) & National Roads (Law 52-05)
- #11 (v0.4 export): GPX track & color-coded GeoJSON speed visualizer for Leaflet/Mapbox
Author: @Bosaj
"""

import os
import sys
import unittest
import xml.etree.ElementTree as ET

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SRC_PATH = os.path.join(PROJECT_ROOT, "src")
if SRC_PATH not in sys.path:
    sys.path.insert(0, SRC_PATH)

from speed_limit_eta import (  # noqa: E402
    MOROCCO_LEGAL_LIMITS_KMH,
    CommunitySpeedReport,
    CommunitySpeedSignRegistry,
    GPXSpeedVisualizer,
    IntersectionEvent,
    KinematicsCalculator,
    LegalSpeedEtaEngine,
    RoadSegment,
    TurnPenaltyEstimator,
    VEHICLE_PROFILES,
)


class TestRepositoryIntegrity(unittest.TestCase):
    """Validates repository structure, documentation, and configuration."""

    def test_project_root_exists(self):
        self.assertTrue(os.path.isdir(PROJECT_ROOT), "Project root directory must exist")

    def test_readme_present_and_non_empty(self):
        rpath = os.path.join(PROJECT_ROOT, "README.md")
        self.assertTrue(os.path.isfile(rpath))
        self.assertGreater(os.path.getsize(rpath), 0)

    def test_codeowners_or_governance(self):
        codeowners = os.path.join(PROJECT_ROOT, ".github", "CODEOWNERS")
        if os.path.isfile(codeowners):
            with open(codeowners, "r", encoding="utf-8") as f:
                content = f.read()
            self.assertIn("@Bosaj", content)


class TestMoroccoRegulatoryAndEta(unittest.TestCase):
    """Tests #1, #2, #4, #10: Moroccan Law 52-05 presets, ETA breakdown, and fleet modes."""

    def setUp(self):
        self.sample_route = [
            RoadSegment(
                segment_id="adm-a1-rabat-kenitra",
                name="Autoroute A1 Rabat - Kenitra",
                road_class="autoroute_adm",
                length_km=40.0,
                start_coord=(34.0209, -6.8416),
                end_coord=(34.2610, -6.5802),
                intersections=(
                    IntersectionEvent(kind="highway_merge", count=1, traffic_density=0.3),
                    IntersectionEvent(kind="toll_plaza", count=1, traffic_density=0.4),
                ),
            ),
            RoadSegment(
                segment_id="rn4-sidi-kacem",
                name="Route Nationale RN4",
                road_class="route_nationale",
                length_km=25.0,
                start_coord=(34.2610, -6.5802),
                end_coord=(34.2214, -5.7077),
                osm_maxspeed_kmh=90,
                intersections=(IntersectionEvent(kind="roundabout", count=2, traffic_density=0.5),),
            ),
            RoadSegment(
                segment_id="meknes-urban-entry",
                name="Avenue Mohammed V Meknes",
                road_class="urban_arterial",
                length_km=5.0,
                start_coord=(33.8935, -5.5473),
                end_coord=(33.8800, -5.5400),
                intersections=(
                    IntersectionEvent(kind="traffic_light", count=4, traffic_density=0.6),
                    IntersectionEvent(kind="stop_sign", count=2, traffic_density=0.4),
                ),
            ),
        ]

    def test_morocco_legal_presets_match_law_52_05(self):
        self.assertEqual(MOROCCO_LEGAL_LIMITS_KMH["autoroute_adm"], 120)  # art. 18
        self.assertEqual(MOROCCO_LEGAL_LIMITS_KMH["route_nationale"], 100)  # art. 17
        self.assertEqual(MOROCCO_LEGAL_LIMITS_KMH["voie_express"], 100)  # art. 17
        self.assertEqual(MOROCCO_LEGAL_LIMITS_KMH["urban_arterial"], 60)  # art. 15
        self.assertEqual(MOROCCO_LEGAL_LIMITS_KMH["piste_rural"], 30)  # art. 23

    def test_vehicle_caps_follow_decree_articles_16_to_18(self):
        caps = {
            pid: (VEHICLE_PROFILES[pid].rural_cap_kmh, VEHICLE_PROFILES[pid].autoroute_cap_kmh)
            for pid in VEHICLE_PROFILES
        }
        self.assertEqual(caps["passenger"], (100, 120))
        self.assertEqual(caps["probationary_90"], (90, 90))
        self.assertEqual(caps["goods_3_5_to_12t"], (90, 100))
        self.assertEqual(caps["goods_12_to_19t"], (80, 90))
        self.assertEqual(caps["goods_over_19t"], (70, 80))
        self.assertEqual(caps["bus_3_5_to_10t"], (90, 100))
        self.assertTrue(VEHICLE_PROFILES["driving_school"].policy_only)
        self.assertFalse(VEHICLE_PROFILES["passenger"].policy_only)

    def test_voie_express_uses_outside_built_up_caps_and_urban_posted_80_is_kept(self):
        engine = LegalSpeedEtaEngine()
        route = [
            RoadSegment(
                segment_id="ve", name="Voie express", road_class="voie_express", length_km=10.0,
                start_coord=(0.0, 0.0), end_coord=(0.0, 0.1),
            ),
            RoadSegment(
                segment_id="ub", name="Main avenue posted 80", road_class="urban_arterial", length_km=3.0,
                start_coord=(0.0, 0.1), end_coord=(0.0, 0.12), osm_maxspeed_kmh=80,
            ),
        ]
        truck = engine.calculate_eta("t", route, "goods_over_19t")
        car = engine.calculate_eta("c", route, "passenger")
        self.assertEqual(truck.segments[0].legal_limit_kmh, 70)
        self.assertEqual(car.segments[0].legal_limit_kmh, 100)
        self.assertEqual(car.segments[1].legal_limit_kmh, 80)

    def test_passenger_vs_driving_school_and_hgv_compliance(self):
        engine = LegalSpeedEtaEngine()
        pax_eta = engine.calculate_eta("Rabat -> Meknes", self.sample_route, "passenger")
        school_eta = engine.calculate_eta("Rabat -> Meknes", self.sample_route, "driving_school")
        truck_eta = engine.calculate_eta("Rabat -> Meknes", self.sample_route, "goods_12_to_19t")

        self.assertEqual(pax_eta.segments[0].legal_limit_kmh, 120)
        self.assertEqual(school_eta.segments[0].legal_limit_kmh, 90)
        self.assertEqual(truck_eta.segments[0].legal_limit_kmh, 90)
        self.assertEqual(school_eta.segments[1].legal_limit_kmh, 80)  # driving school rural cap < OSM 90
        self.assertGreater(school_eta.total_duration_sec, pax_eta.total_duration_sec)
        self.assertGreater(truck_eta.total_duration_sec, school_eta.total_duration_sec)
        self.assertLessEqual(pax_eta.optimistic_duration_sec, pax_eta.total_duration_sec)
        self.assertGreaterEqual(pax_eta.conservative_duration_sec, pax_eta.total_duration_sec)

        summary = pax_eta.to_summary_dict()
        self.assertEqual(len(summary["segments"]), 3)


class TestKinematicsAndIntersections(unittest.TestCase):
    """Tests #8 and #9: Acceleration/grade resistance, mountain descents, and turn penalties."""

    def test_heavy_vehicle_descent_engine_braking_and_uphill_grade(self):
        hgv = VEHICLE_PROFILES["goods_over_19t"]
        uphill_speed = KinematicsCalculator.effective_target_speed_kmh(
            80, grade_pct=7.0, surface_quality=1.0, vehicle=hgv
        )
        flat_speed = KinematicsCalculator.effective_target_speed_kmh(
            80, grade_pct=0.0, surface_quality=1.0, vehicle=hgv
        )
        steep_descent_speed = KinematicsCalculator.effective_target_speed_kmh(
            80, grade_pct=-6.5, surface_quality=1.0, vehicle=hgv
        )
        self.assertLess(uphill_speed, flat_speed)
        self.assertLessEqual(steep_descent_speed, 40.0)

        cruise_s, penalty_s = KinematicsCalculator.segment_travel_time_sec(
            length_km=2.0,
            target_speed_kmh=80.0,
            entry_speed_kmh=0.0,
            exit_speed_kmh=0.0,
            vehicle=hgv,
        )
        self.assertGreater(cruise_s, 0.0)
        self.assertGreater(penalty_s, 0.0)

    def test_intersection_and_roundabout_delays(self):
        pax = VEHICLE_PROFILES["passenger"]
        events = [
            IntersectionEvent(kind="stop_sign", count=2, traffic_density=0.5),
            IntersectionEvent(kind="traffic_light", count=1, traffic_density=0.8),
            IntersectionEvent(kind="roundabout", count=1, traffic_density=0.5, roundabout_radius_m=22.0),
        ]
        delay = TurnPenaltyEstimator.total_segment_delay_sec(events, pax)
        self.assertGreater(delay, 50.0)

        with self.assertRaises(ValueError):
            TurnPenaltyEstimator.estimate_event_delay_sec(
                IntersectionEvent(kind="unknown_junction", count=1), pax
            )


class TestCommunityReportsAndGpxExport(unittest.TestCase):
    """Tests #3 and #11: Community speed-sign verification + OSM & GPX/GeoJSON export."""

    def test_community_report_moderation_overrides_default_limit(self):
        registry = CommunitySpeedSignRegistry()
        seg = RoadSegment(
            segment_id="rn9-tichka-42",
            name="RN9 Tizi n'Tichka Km 42",
            road_class="route_nationale",
            length_km=12.0,
            start_coord=(31.2925, -7.3812),
            end_coord=(31.2600, -7.3600),
            grade_pct=-6.0,
        )
        rep = CommunitySpeedReport(
            report_id="rep-001",
            segment_id="rn9-tichka-42",
            latitude=31.2925,
            longitude=-7.3812,
            reported_maxspeed_kmh=40,
            reporter_handle="@Bosaj",
            photo_evidence_ref="img://tichka-sign-40.jpg",
        )
        registry.submit_report(rep)
        registry.review_report("rep-001", approve=True, reviewer_note="Clear 40 km/h sign")

        engine = LegalSpeedEtaEngine(registry=registry)
        breakdown = engine.calculate_eta("Atlas Descent", [seg], "passenger")
        self.assertEqual(breakdown.segments[0].legal_limit_kmh, 40)
        self.assertEqual(breakdown.segments[0].limit_source, "community_verified")

        osm_exports = registry.export_osm_tags()
        self.assertEqual(len(osm_exports), 1)
        self.assertEqual(osm_exports[0]["tags"]["maxspeed"], "40")

    def test_gpx_and_color_coded_geojson_export(self):
        engine = LegalSpeedEtaEngine()
        segments = [
            RoadSegment(
                segment_id="seg-adm",
                name="ADM Stretch",
                road_class="autoroute_adm",
                length_km=30.0,
                start_coord=(33.5731, -7.5898),
                end_coord=(33.9716, -6.8498),
            ),
            RoadSegment(
                segment_id="seg-school",
                name="School Zone",
                road_class="urban_school_zone",
                length_km=1.2,
                start_coord=(33.9716, -6.8498),
                end_coord=(33.9800, -6.8400),
            ),
        ]
        breakdown = engine.calculate_eta("Casa -> Rabat", segments, "passenger")

        geojson = GPXSpeedVisualizer.to_geojson(segments, breakdown)
        self.assertEqual(geojson["type"], "FeatureCollection")
        self.assertEqual(len(geojson["features"]), 2)
        self.assertEqual(geojson["features"][0]["properties"]["stroke"], "#16a34a")
        self.assertEqual(geojson["features"][1]["properties"]["stroke"], "#dc2626")

        gpx_xml = GPXSpeedVisualizer.to_gpx(segments, breakdown)
        root = ET.fromstring(gpx_xml)
        self.assertTrue(root.tag.endswith("gpx"))
        self.assertIn("#16a34a", gpx_xml)
        self.assertIn("#dc2626", gpx_xml)


if __name__ == "__main__":
    unittest.main()
