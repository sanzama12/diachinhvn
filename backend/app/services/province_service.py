"""34 Post-2025 Provinces, Administrative Tree & Geocoding Business Service."""

from __future__ import annotations

from typing import Any

from ..config.cache import spatial_cache
from ..repositories import repo
from ..utils.errors import NotFoundError
from .admin_divisions_service import (
    fetch_district_wards,
    fetch_province_boundary,
    fetch_province_divisions,
    locate_locality_in_province,
    suggest_locations,
)


class ProvinceService:
    @staticmethod
    def list_provinces(search: str | None = None) -> tuple[list[dict[str, Any]], bool]:
        cache_key = f"provinces:list:{(search or '').strip().lower()}"
        return spatial_cache.get_or_compute(cache_key, 300, lambda: repo.list_provinces(search=search))

    @staticmethod
    def get_province_detail(province_code: str) -> dict[str, Any]:
        province = repo.get_province(province_code)
        if not province:
            raise NotFoundError(f"Không tìm thấy tỉnh/thành: {province_code}", code="PROVINCE_NOT_FOUND")
        sources = repo.list_data_sources(province_code=province["province_code"])
        return {"province": province, "official_sources": sources}

    @staticmethod
    async def suggest(q: str, *, province_code: str | None = None, limit: int = 8) -> list[dict[str, Any]]:
        return await suggest_locations(q, province_code=province_code, limit=limit)

    @staticmethod
    async def list_district_wards(district_code: int, query: str | None = None) -> dict[str, Any]:
        return await fetch_district_wards(district_code, query=query)

    @staticmethod
    async def get_divisions(province_code: str, query: str | None = None) -> dict[str, Any]:
        try:
            return await fetch_province_divisions(province_code, query=query)
        except KeyError as exc:
            raise NotFoundError(str(exc), code="PROVINCE_NOT_FOUND")

    @staticmethod
    async def get_boundary(province_code: str) -> dict[str, Any]:
        try:
            return await fetch_province_boundary(province_code)
        except KeyError as exc:
            raise NotFoundError(str(exc), code="PROVINCE_NOT_FOUND")

    @staticmethod
    async def locate_place(province_code: str, query: str) -> dict[str, Any]:
        try:
            return await locate_locality_in_province(province_code, query)
        except KeyError as exc:
            raise NotFoundError(str(exc), code="PROVINCE_NOT_FOUND")
