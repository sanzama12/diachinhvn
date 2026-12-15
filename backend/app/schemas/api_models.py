"""Pydantic v2 Request/Response Schemas for DiaChinhVN Pro API."""

from __future__ import annotations

from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=140)
    email: str | None = Field(default=None, max_length=160)
    phone: str | None = Field(default=None, max_length=24)
    organization: str | None = Field(default=None, max_length=180)
    password: str = Field(..., min_length=6, max_length=128)


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=3, max_length=160, description="Email hoặc Số điện thoại")
    password: str = Field(..., min_length=1, max_length=128)


class FeatureFlagsUpdateRequest(BaseModel):
    perm_state_price: bool | None = None
    perm_planning_map: bool | None = None
    perm_heat_index: bool | None = None
    perm_parcel_vn2000: bool | None = None
    perm_legal_prescreen: bool | None = None


class UserStatusUpdateRequest(BaseModel):
    status: str = Field(..., pattern="^(APPROVED|PENDING_APPROVAL|SUSPENDED)$")


class VN2000TransformRequest(BaseModel):
    x_northing: float = Field(..., ge=500_000, le=2_800_000)
    y_easting: float = Field(..., ge=100_000, le=900_000)
    province_code: str = Field(..., min_length=4, max_length=12)
    central_meridian_override: float | None = Field(default=None, ge=102.0, le=112.0)
    zone_width_deg: int = Field(default=3, ge=3, le=6)


class WGS84TransformRequest(BaseModel):
    lat: float = Field(..., ge=7.0, le=24.5)
    lng: float = Field(..., ge=101.5, le=115.0)
    province_code: str | None = None
    central_meridian_override: float | None = Field(default=None, ge=102.0, le=112.0)
    zone_width_deg: int = Field(default=3, ge=3, le=6)


class VN2000VertexInput(BaseModel):
    x_northing: float
    y_easting: float


class ParcelAnalyzeRequest(BaseModel):
    province_code: str
    central_meridian_override: float | None = None
    zone_width_deg: int = 3
    map_sheet_no: int = 1
    parcel_no: int = 1
    land_code: str | None = None
    save_to_workspace: bool = False
    vertices: list[VN2000VertexInput] = Field(..., min_length=3)


class TextParseRequest(BaseModel):
    raw_text: str = Field(..., min_length=5)


class LegalPrescreenRequest(BaseModel):
    province_code: str
    zoning_land_code: str = "UNSYNCED"
    public_zoning_overlap_pct: float = Field(default=0.0, ge=0.0, le=100.0)
    has_dispute: bool = False
    has_acquisition_notice: bool = False
    document_status: str = Field(
        default="NO_DOC_STABLE_BEFORE_2014",
        pattern="^(HAS_LEGAL_DOCS_ART137|NO_DOC_STABLE_BEFORE_2014|UNAUTHORIZED_ALLOCATION_ART140|VIOLATION_BEFORE_2014_ART139)$",
    )
    stable_use_since_year: int = Field(default=2010, ge=1950, le=2026)
    commune_confirmed_no_dispute: bool = False
    has_vn2000_survey_map: bool = False
    satellite_continuity_verified: bool = False


class CreateDataSourceRequest(BaseModel):
    province_code: str | None = None
    source_name: str = Field(..., min_length=3, max_length=220)
    source_type: str = Field(..., pattern="^(WMS|XYZ|MVT|GEOJSON|PDF_DECISION|PORTAL_WEB|SENTINEL_STAC)$")
    data_domain: str = Field(..., pattern="^(PLANNING_MAP|STATE_LAND_PRICE|CADASTRE_PARCEL|AUCTION_MARKET|SATELLITE_IMAGERY)$")
    source_agency: str = Field(..., min_length=3, max_length=200)
    legal_document: str = Field(..., min_length=3, max_length=240)
    effective_date: str | None = None
    official_url: str = Field(..., min_length=8)
    service_endpoint: str | None = None
    wms_layers: str | None = None
    notes: str | None = None


class ImportStatePriceRequest(BaseModel):
    province_code: str
    source_id: str
    ward_or_area_name: str
    street_name: str
    segment_from: str = "Đầu đường"
    segment_to: str = "Cuối đường"
    land_code: str = "ODT"
    vt1_vnd_sqm: int = Field(..., gt=0)
    vt2_vnd_sqm: int | None = None
    vt3_vnd_sqm: int | None = None
    vt4_vnd_sqm: int | None = None
    verified_market_min_vnd_sqm: int | None = None
    verified_market_max_vnd_sqm: int | None = None
    previous_vt1_vnd_sqm: int | None = None
    source_agency: str
    legal_document: str
    effective_date: str
    official_url: str


class FastPlanningPoint(BaseModel):
    lat: float = Field(..., ge=7.0, le=24.5)
    lng: float = Field(..., ge=101.5, le=115.0)


class FastPlanningBatchRequest(BaseModel):
    province_code: str | None = None
    points: list[FastPlanningPoint] = Field(..., min_length=1, max_length=50)


class ImportZoningPolygonRequest(BaseModel):
    province_code: str
    source_id: str | None = None
    land_code: str
    zone_name: str
    planning_period: str = "2021-2030"
    plan_scale: str = "1/2000"
    area_sqm: float = Field(default=0.0, ge=0)
    wgs84_ring: list[list[float]] = Field(..., min_length=3)
    source_agency: str
    legal_document: str
    effective_date: str
    official_url: str


class ImportHeatMetricRequest(BaseModel):
    province_code: str
    source_id: str
    area_label: str
    period_month: str | None = None
    centroid_lat: float
    centroid_lng: float
    price_momentum_score: float = Field(..., ge=0, le=100)
    search_demand_score: float = Field(..., ge=0, le=100)
    infra_planning_score: float = Field(..., ge=0, le=100)
    auction_tx_score: float = Field(..., ge=0, le=100)
    source_agency: str
    legal_document: str
    effective_date: str
    official_url: str


class SaveLocationHistoryRequest(BaseModel):
    province_code: str
    province_name: str | None = None
    place_title: str = Field(..., min_length=1, max_length=240)
    place_subtitle: str | None = Field(default=None, max_length=400)
    place_type: str = Field(
        default="LOCATION",
        pattern="^(PROVINCE|WARD_2025|DISTRICT|STREET|FOOTPRINT|POINT|PARCEL|LOCATION)$",
    )
    lat: float = Field(..., ge=7.0, le=24.5)
    lng: float = Field(..., ge=101.5, le=115.0)
    zoom: int = Field(default=15, ge=5, le=22)
    bbox: list[float] | None = None
    boundary_geojson: dict | None = None
    vn2000_x: float | None = None
    vn2000_y: float | None = None
    central_meridian_deg: float | None = None
    planning_alert_level: str | None = None
    planning_land_code: str | None = None
    is_pinned: bool = False
    note: str | None = Field(default=None, max_length=500)


class UpdateLocationHistoryRequest(BaseModel):
    is_pinned: bool | None = None
    note: str | None = Field(default=None, max_length=500)
