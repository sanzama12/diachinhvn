"""Market & Legal Prescreening Request DTOs."""

from __future__ import annotations

from pydantic import BaseModel, Field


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
