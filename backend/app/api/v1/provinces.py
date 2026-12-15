"""Provinces (34 NQ 202/2025/QH15), Cascading District/Ward Suggestions & Geocoding endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from ...core.cache import spatial_cache
from ...core.security import require_approved_user
from ...db.repository import repo
from ...services.admin_divisions_service import (
    fetch_district_wards,
    fetch_province_boundary,
    fetch_province_divisions,
    locate_locality_in_province,
    suggest_locations,
)

router = APIRouter(prefix="/provinces", tags=["34 Provinces & Administrative Tree"])


@router.get("")
def list_provinces(
    q: str | None = Query(default=None, description="Tìm theo tên tỉnh mới hoặc tỉnh cũ trước sáp nhập"),
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    cache_key = f"provinces:list:{(q or '').strip().lower()}"
    provinces, hit = spatial_cache.get_or_compute(cache_key, 300, lambda: repo.list_provinces(search=q))
    return {
        "success": True,
        "data": provinces,
        "meta": {
            "total": len(provinces),
            "legal_basis": "Nghị quyết 202/2025/QH15 (34 đơn vị hành chính cấp tỉnh, hiệu lực 01/07/2025)",
            "cache": "HIT" if hit else "MISS",
        },
    }


@router.get("/suggest")
async def suggest_vietnam_locations(
    q: str = Query(..., min_length=2, description="Tên đường, địa danh, phường/xã, quận/huyện hoặc tỉnh tại Việt Nam"),
    province_code: str | None = Query(default=None, description="Ưu tiên gợi ý gần tỉnh đang xem"),
    limit: int = Query(default=8, ge=1, le=15),
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    """Instant location autocomplete returning exact WGS-84 coordinates & bbox for 0ms map jump."""
    items = await suggest_locations(q, province_code=province_code, limit=limit)
    return {"success": True, "data": items, "meta": {"total": len(items)}}


@router.get("/districts/{district_code}/wards")
async def list_wards_in_district(
    district_code: int,
    q: str | None = Query(default=None, description="Lọc nhanh tên Xã / Phường / Thị trấn (không dấu)"),
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    data = await fetch_district_wards(district_code, query=q)
    return {"success": True, "data": data}


@router.get("/{province_code}")
def get_province_detail(
    province_code: str,
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    province = repo.get_province(province_code)
    if not province:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "PROVINCE_NOT_FOUND", "message": f"Không tìm thấy tỉnh/thành: {province_code}"},
        )
    sources = repo.list_data_sources(province_code=province["province_code"])
    return {
        "success": True,
        "data": {
            "province": province,
            "official_sources": sources,
        },
    }


@router.get("/{province_code}/divisions")
async def get_province_divisions(
    province_code: str,
    q: str | None = Query(default=None, description="Lọc nhanh Xã/Phường mới hoặc Quận/Huyện cũ (hỗ trợ không dấu)"),
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    try:
        data = await fetch_province_divisions(province_code, query=q)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail={"code": "PROVINCE_NOT_FOUND", "message": str(exc)})
    return {"success": True, "data": data}


@router.get("/{province_code}/boundary")
async def get_province_boundary(
    province_code: str,
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    """Return the official 2025/2026 administrative GeoJSON boundary polygon for one of the 34 provinces."""
    try:
        data = await fetch_province_boundary(province_code)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail={"code": "PROVINCE_NOT_FOUND", "message": str(exc)})
    return {"success": True, "data": data}


@router.get("/{province_code}/locate")
async def locate_place_in_province(
    province_code: str,
    q: str = Query(..., min_length=2, description="Tên Xã/Phường, Quận/Huyện hoặc tên đường trong tỉnh"),
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    try:
        data = await locate_locality_in_province(province_code, q)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail={"code": "PROVINCE_NOT_FOUND", "message": str(exc)})
    return {"success": True, "data": data}
