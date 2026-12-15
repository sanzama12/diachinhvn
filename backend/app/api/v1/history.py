"""Per-User Persistent Search, Jump & Inspection History Endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from diachinh_gis.provinces_34 import detect_province_for_point, get_province_by_code
from diachinh_gis.vn2000 import wgs84_to_vn2000

from ...core.security import require_approved_user
from ...db.repository import repo
from ...schemas.api_models import SaveLocationHistoryRequest, UpdateLocationHistoryRequest

router = APIRouter(prefix="/history", tags=["Location History & Saved Bookmarks"])


@router.get("")
def list_my_history(
    pinned_only: bool = Query(default=False),
    q: str | None = Query(default=None),
    limit: int = Query(default=60, ge=1, le=200),
    user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    items = repo.list_location_history(user["user_id"], pinned_only=pinned_only, q=q, limit=limit)
    return {"success": True, "data": items, "meta": {"total": len(items)}}


@router.post("", status_code=status.HTTP_201_CREATED)
def save_to_history(
    payload: SaveLocationHistoryRequest,
    user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    try:
        prov = get_province_by_code(payload.province_code)
    except KeyError:
        prov = detect_province_for_point(payload.lat, payload.lng)

    vn_x = payload.vn2000_x
    vn_y = payload.vn2000_y
    meridian = payload.central_meridian_deg or prov.central_meridian_deg
    if vn_x is None or vn_y is None:
        vn = wgs84_to_vn2000(payload.lat, payload.lng, province_code=prov.province_code)
        vn_x = round(vn.x_northing, 2)
        vn_y = round(vn.y_easting, 2)

    data = payload.model_dump()
    data["province_code"] = prov.province_code
    data["province_name"] = payload.province_name or prov.name_vi
    data["vn2000_x"] = vn_x
    data["vn2000_y"] = vn_y
    data["central_meridian_deg"] = meridian

    saved = repo.save_location_history(user["user_id"], data)
    return {"success": True, "data": saved}


@router.patch("/{history_id}")
def update_history_item(
    history_id: str,
    payload: UpdateLocationHistoryRequest,
    user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    updated = repo.update_location_history(
        user["user_id"],
        history_id,
        is_pinned=payload.is_pinned,
        note=payload.note,
    )
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "HISTORY_NOT_FOUND", "message": "Không tìm thấy mục lịch sử."},
        )
    return {"success": True, "data": updated}


@router.delete("/{history_id}")
def delete_history_item(
    history_id: str,
    user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    ok = repo.delete_location_history(user["user_id"], history_id)
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "HISTORY_NOT_FOUND", "message": "Không tìm thấy mục lịch sử."},
        )
    return {"success": True, "data": {"deleted": True, "history_id": history_id}}


@router.delete("")
def clear_my_history(
    include_pinned: bool = Query(default=False),
    user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    deleted = repo.clear_location_history(user["user_id"], include_pinned=include_pinned)
    return {"success": True, "data": {"deleted_count": deleted}}
