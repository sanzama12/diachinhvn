"""GIS, VN-2000 Transformation, Parcel & Fast Planning Request DTOs."""

from __future__ import annotations

from pydantic import BaseModel, Field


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


class FastPlanningPoint(BaseModel):
    lat: float = Field(..., ge=7.0, le=24.5)
    lng: float = Field(..., ge=101.5, le=115.0)


class FastPlanningBatchRequest(BaseModel):
    province_code: str | None = None
    points: list[FastPlanningPoint] = Field(..., min_length=1, max_length=50)
