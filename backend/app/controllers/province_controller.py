"""Skinny 34-Province & Administrative Divisions Controller."""

from __future__ import annotations

from typing import Any

from ..services.province_service import ProvinceService
from ..views.json_view import JsonView


class ProvinceController:
    @staticmethod
    def list_provinces(q: str | None) -> dict[str, Any]:
        provinces, hit = ProvinceService.list_provinces(search=q)
        return JsonView.ok(
            provinces,
            meta={
                "total": len(provinces),
                "legal_basis": "Nghị quyết 202/2025/QH15 (34 đơn vị hành chính cấp tỉnh, hiệu lực 01/07/2025)",
                "cache": "HIT" if hit else "MISS",
            },
        )

    @staticmethod
    async def suggest_locations(q: str, province_code: str | None, limit: int) -> dict[str, Any]:
        items = await ProvinceService.suggest(q, province_code=province_code, limit=limit)
        return JsonView.ok(items, meta={"total": len(items)})

    @staticmethod
    async def list_district_wards(district_code: int, q: str | None) -> dict[str, Any]:
        return JsonView.ok(await ProvinceService.list_district_wards(district_code, query=q))

    @staticmethod
    def get_province_detail(province_code: str) -> dict[str, Any]:
        return JsonView.ok(ProvinceService.get_province_detail(province_code))

    @staticmethod
    async def get_divisions(province_code: str, q: str | None) -> dict[str, Any]:
        return JsonView.ok(await ProvinceService.get_divisions(province_code, query=q))

    @staticmethod
    async def get_boundary(province_code: str) -> dict[str, Any]:
        return JsonView.ok(await ProvinceService.get_boundary(province_code))

    @staticmethod
    async def locate_place(province_code: str, q: str) -> dict[str, Any]:
        return JsonView.ok(await ProvinceService.locate_place(province_code, q))
