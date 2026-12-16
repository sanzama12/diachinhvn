"""Declarative 34-Province & Administrative Divisions Routes (/api/v1/provinces/*)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query, Response

from ...controllers.province_controller import ProvinceController
from ...middlewares.auth_middleware import require_approved_user

router = APIRouter(prefix="/provinces", tags=["34 Provinces & Administrative Tree"])


@router.get("")
def list_provinces(
    response: Response,
    q: str | None = Query(default=None, description="Tìm theo tên tỉnh mới hoặc tỉnh cũ trước sáp nhập"),
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "private, max-age=120, stale-while-revalidate=600"
    return ProvinceController.list_provinces(q)


@router.get("/suggest")
async def suggest_vietnam_locations(
    q: str = Query(..., min_length=2, description="Tên đường, địa danh, phường/xã, quận/huyện hoặc tỉnh tại Việt Nam"),
    province_code: str | None = Query(default=None, description="Ưu tiên gợi ý gần tỉnh đang xem"),
    limit: int = Query(default=8, ge=1, le=15),
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    return await ProvinceController.suggest_locations(q, province_code, limit)


@router.get("/districts/{district_code}/wards")
async def list_wards_in_district(
    district_code: int,
    q: str | None = Query(default=None, description="Lọc nhanh tên Xã / Phường / Thị trấn (không dấu)"),
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    return await ProvinceController.list_district_wards(district_code, q)


@router.get("/{province_code}")
def get_province_detail(
    province_code: str,
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    return ProvinceController.get_province_detail(province_code)


@router.get("/{province_code}/divisions")
async def get_province_divisions(
    province_code: str,
    response: Response,
    q: str | None = Query(default=None, description="Lọc nhanh Xã/Phường mới hoặc Quận/Huyện cũ (hỗ trợ không dấu)"),
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "private, max-age=1800, stale-while-revalidate=86400"
    return await ProvinceController.get_divisions(province_code, q)


@router.get("/{province_code}/boundary")
async def get_province_boundary(
    province_code: str,
    response: Response,
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "private, max-age=86400, stale-while-revalidate=604800"
    return await ProvinceController.get_boundary(province_code)


@router.get("/{province_code}/locate")
async def locate_place_in_province(
    province_code: str,
    q: str = Query(..., min_length=2, description="Tên Xã/Phường, Quận/Huyện hoặc tên đường trong tỉnh"),
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    return await ProvinceController.locate_place(province_code, q)
