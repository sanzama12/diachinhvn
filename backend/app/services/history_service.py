"""Per-User Persistent Location History & Bookmarks Business Service."""

from __future__ import annotations

from typing import Any

from diachinh_gis.provinces_34 import detect_province_for_point, get_province_by_code
from diachinh_gis.vn2000 import wgs84_to_vn2000

from ..dtos.history_dto import SaveLocationHistoryRequest, UpdateLocationHistoryRequest
from ..repositories import repo
from ..utils.errors import NotFoundError


class HistoryService:
    @staticmethod
    def list_history(
        user_id: str,
        *,
        pinned_only: bool = False,
        q: str | None = None,
        limit: int = 60,
    ) -> list[dict[str, Any]]:
        return repo.list_location_history(user_id, pinned_only=pinned_only, q=q, limit=limit)

    @staticmethod
    def save_history(user_id: str, payload: SaveLocationHistoryRequest) -> dict[str, Any]:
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
        return repo.save_location_history(user_id, data)

    @staticmethod
    def update_history(
        user_id: str,
        history_id: str,
        payload: UpdateLocationHistoryRequest,
    ) -> dict[str, Any]:
        updated = repo.update_location_history(
            user_id,
            history_id,
            is_pinned=payload.is_pinned,
            note=payload.note,
        )
        if not updated:
            raise NotFoundError("Không tìm thấy mục lịch sử.", code="HISTORY_NOT_FOUND")
        return updated

    @staticmethod
    def delete_history(user_id: str, history_id: str) -> dict[str, Any]:
        ok = repo.delete_location_history(user_id, history_id)
        if not ok:
            raise NotFoundError("Không tìm thấy mục lịch sử.", code="HISTORY_NOT_FOUND")
        return {"deleted": True, "history_id": history_id}

    @staticmethod
    def clear_history(user_id: str, *, include_pinned: bool = False) -> dict[str, Any]:
        deleted = repo.clear_location_history(user_id, include_pinned=include_pinned)
        return {"deleted_count": deleted}
