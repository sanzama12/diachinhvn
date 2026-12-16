"""GIS, Parcel & Planning Zoning Domain Models."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

PlanningAlertLevel = Literal[
    "OFFICIAL_VERIFIED",
    "ACQUISITION_RISK_ALERT",
    "MULTI_SOURCE_INFERRED",
    "UNPUBLISHED_ALERT",
]


@dataclass(frozen=True)
class ZoningPolygonEntity:
    zoning_id: str
    province_code: str
    land_code: str
    zone_name: str
    planning_period: str
    plan_scale: str
    area_sqm: float
    source_agency: str
    legal_document: str
    effective_date: str
    official_url: str


@dataclass(frozen=True)
class ParcelEntity:
    parcel_id: str
    province_code: str
    map_sheet_no: int
    parcel_no: int
    area_sqm: float
    perimeter_m: float
    central_meridian_deg: float
    land_code: str | None = None
