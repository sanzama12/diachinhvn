"""Market & Legal Prescreening, Statutory Cost & Risk Assessment Request DTOs."""

from __future__ import annotations

from pydantic import BaseModel, Field


class LegalPrescreenRequest(BaseModel):
    province_code: str
    # Procedure selector (defaults to FIRST_CERTIFICATE for 100% backward compatibility)
    procedure_type: str = Field(
        default="FIRST_CERTIFICATE",
        pattern="^(FIRST_CERTIFICATE|CONVERT_TO_RESIDENTIAL|TRANSFER_BUY_SELL|SPLIT_PARCEL|CONSTRUCTION_PERMIT)$",
    )
    # Current land status & planning status (Thông tư 08/2024/TT-BTNMT)
    current_land_code: str = "CLN"
    zoning_land_code: str = "UNSYNCED"
    public_zoning_overlap_pct: float = Field(default=0.0, ge=0.0, le=100.0)
    # Physical dimensions & parcel characteristics
    area_sqm: float = Field(default=100.0, gt=0.0, le=500000.0)
    residential_quota_sqm: float = Field(default=150.0, gt=0.0, le=5000.0)
    frontage_width_m: float | None = Field(default=None, ge=0.0, le=5000.0)
    split_count: int = Field(default=2, ge=2, le=50)
    # Transparent price inputs (NEVER fabricated — optional, auto-checked against synced official QĐ if omitted)
    state_residential_price_vnd_sqm: int | None = Field(default=None, ge=0, le=2_000_000_000)
    state_agri_price_vnd_sqm: int | None = Field(default=None, ge=0, le=500_000_000)
    contract_price_vnd: int | None = Field(default=None, ge=0, le=10_000_000_000_000)
    # Legal status, encumbrances & risk flags
    has_existing_certificate: bool = False
    is_mortgaged: bool = False
    is_co_owned: bool = False
    has_public_road_access: bool = True
    land_expiry_expired: bool = False
    has_construction_violation: bool = False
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
    # Optional context label passed from Map Inspector (street/lot name)
    location_label: str | None = None


class DueDiligenceRequest(BaseModel):
    province_code: str
    location_query: str = ""
    project_or_owner_name: str | None = None
    tax_code: str | None = None
    map_sheet_no: int | None = Field(default=None, ge=1, le=99999)
    parcel_no: int | None = Field(default=None, ge=1, le=999999)
    lat: float | None = Field(default=None, ge=7.0, le=24.5)
    lng: float | None = Field(default=None, ge=101.5, le=115.0)
    area_sqm: float = Field(default=100.0, gt=0.0, le=500000.0)
    residential_quota_sqm: float = Field(default=150.0, gt=0.0, le=5000.0)
    asking_price_vnd_sqm: int | None = Field(default=None, ge=0, le=2_500_000_000)
    state_price_vnd_sqm: int | None = Field(default=None, ge=0, le=2_000_000_000)
    has_red_book_tax_debt_note: bool = False
    unpaid_tax_amount_vnd: int | None = Field(default=None, ge=0, le=5_000_000_000_000)
    overdue_days: int = Field(default=0, ge=0, le=36500)


