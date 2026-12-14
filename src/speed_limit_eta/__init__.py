"""
speed-limit-eta: Transparent Legal-Speed ETA Engine for Morocco,
Kinematics & Grade-Resistance Calculator, Intersection/Roundabout Delay Estimator,
Community Speed-Sign Registry, Fleet/Driving-School Compliance, and GPX/GeoJSON Export.
"""

from .core import (
    COMMUNITY_REPORT_STATUSES,
    MOROCCO_LEGAL_LIMITS_KMH,
    ROAD_CLASS_LEGAL_BASIS,
    VEHICLE_PROFILES,
    CommunitySpeedReport,
    CommunitySpeedSignRegistry,
    EtaBreakdown,
    GPXSpeedVisualizer,
    IntersectionEvent,
    KinematicsCalculator,
    LegalSpeedEtaEngine,
    MoroccoRegulatoryPresets,
    RoadSegment,
    SegmentEtaDetail,
    TurnPenaltyEstimator,
    VehicleProfile,
)

__all__ = [
    "MOROCCO_LEGAL_LIMITS_KMH",
    "ROAD_CLASS_LEGAL_BASIS",
    "VEHICLE_PROFILES",
    "COMMUNITY_REPORT_STATUSES",
    "VehicleProfile",
    "RoadSegment",
    "IntersectionEvent",
    "SegmentEtaDetail",
    "EtaBreakdown",
    "CommunitySpeedReport",
    "MoroccoRegulatoryPresets",
    "KinematicsCalculator",
    "TurnPenaltyEstimator",
    "LegalSpeedEtaEngine",
    "CommunitySpeedSignRegistry",
    "GPXSpeedVisualizer",
]

__version__ = "0.4.0"
