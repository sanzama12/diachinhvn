"""Admin Portal, RBAC Feature Flag & Official Data Stewardship Business Service."""

from __future__ import annotations

from typing import Any

from ..config.cache import spatial_cache
from ..dtos.admin_dto import (
    CreateDataSourceRequest,
    FeatureFlagsUpdateRequest,
    ImportHeatMetricRequest,
    ImportStatePriceRequest,
    ImportZoningPolygonRequest,
    UserStatusUpdateRequest,
)
from ..repositories import repo
from ..utils.errors import BadRequestError, NotFoundError
from .fast_planning_service import fast_planning_index


class AdminService:
    @staticmethod
    def list_users() -> list[dict[str, Any]]:
        return repo.list_users()

    @staticmethod
    def set_user_status(user_id: str, payload: UserStatusUpdateRequest, admin: dict[str, Any]) -> dict[str, Any]:
        updated = repo.update_user_status(user_id, payload.status, admin["user_id"], admin["full_name"])
        if not updated:
            raise NotFoundError("Không tìm thấy tài khoản.", code="USER_NOT_FOUND")
        return updated

    @staticmethod
    def set_user_flags(user_id: str, payload: FeatureFlagsUpdateRequest, admin: dict[str, Any]) -> dict[str, Any]:
        flag_updates = {k: v for k, v in payload.model_dump().items() if v is not None}
        if not flag_updates:
            raise BadRequestError("Không có quyền nào được thay đổi.", code="EMPTY_UPDATE")
        updated = repo.update_user_feature_flags(user_id, flag_updates, admin["user_id"], admin["full_name"])
        if not updated:
            raise NotFoundError("Không tìm thấy tài khoản.", code="USER_NOT_FOUND")
        return updated

    @staticmethod
    def list_sources(province_code: str | None = None) -> list[dict[str, Any]]:
        return repo.list_data_sources(province_code=province_code)

    @staticmethod
    def add_source(payload: CreateDataSourceRequest, admin: dict[str, Any]) -> dict[str, Any]:
        created = repo.create_data_source(payload.model_dump(), admin["user_id"], admin["full_name"])
        spatial_cache.invalidate_prefix("provinces:")
        fast_planning_index.invalidate()
        return created

    @staticmethod
    def import_state_price(payload: ImportStatePriceRequest, admin: dict[str, Any]) -> dict[str, Any]:
        created = repo.import_state_price(payload.model_dump(), admin["user_id"], admin["full_name"])
        spatial_cache.invalidate_prefix("provinces:")
        return created

    @staticmethod
    def import_zoning(payload: ImportZoningPolygonRequest, admin: dict[str, Any]) -> dict[str, Any]:
        created = repo.import_zoning_polygon(payload.model_dump(), admin["user_id"], admin["full_name"])
        spatial_cache.invalidate_prefix("provinces:")
        fast_planning_index.invalidate()
        return created

    @staticmethod
    def import_heat_metric(payload: ImportHeatMetricRequest, admin: dict[str, Any]) -> dict[str, Any]:
        created = repo.upsert_heat_metric(payload.model_dump(), admin["user_id"], admin["full_name"])
        spatial_cache.invalidate_prefix("provinces:")
        return created

    @staticmethod
    def list_audit_logs(limit: int = 40) -> list[dict[str, Any]]:
        return repo.list_audit_logs(limit=limit)
