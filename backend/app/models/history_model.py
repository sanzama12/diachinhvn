"""Per-User Location History & Saved Bookmarks Domain Model."""

from __future__ import annotations

from dataclasses import dataclass

HISTORY_PLACE_TYPES: tuple[str, ...] = (
    "PROVINCE",
    "WARD_2025",
    "DISTRICT",
    "STREET",
    "FOOTPRINT",
    "POINT",
    "PARCEL",
    "LOCATION",
)


@dataclass(frozen=True)
class LocationHistoryEntity:
    history_id: str
    user_id: str
    province_code: str
    province_name: str
    place_title: str
    place_type: str
    lat: float
    lng: float
    zoom: int
    is_pinned: bool = False
    note: str | None = None
