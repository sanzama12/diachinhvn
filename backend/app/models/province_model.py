"""34 Post-2025 Provinces & Official Provenance Data Source Domain Models."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class ProvinceEntity:
    province_code: str
    name_vi: str
    short_name: str
    admin_type: str
    region: str
    central_meridian_deg: float
    zone_width_deg: int
    centroid_lat: float
    centroid_lng: float
    official_portal_url: str
    national_portal_url: str


@dataclass(frozen=True)
class DataSourceEntity:
    source_id: str
    province_code: str | None
    source_name: str
    source_type: str
    data_domain: str
    source_agency: str
    legal_document: str
    official_url: str
    effective_date: str | None = None
    service_endpoint: str | None = None
    wms_layers: str | None = None
    is_active: bool = True
    is_verified_official: bool = True
