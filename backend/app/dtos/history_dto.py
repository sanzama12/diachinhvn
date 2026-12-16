"""Location History & Bookmarks Request DTOs."""

from __future__ import annotations

from pydantic import BaseModel, Field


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
