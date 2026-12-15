"""Provinces (34 NQ 202/2025/QH15) & Official Data Source Registry endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from ...core.cache import spatial_cache
from ...core.security import require_approved_user
from ...db.repository import repo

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
