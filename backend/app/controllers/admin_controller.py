"""Skinny Admin Portal & Data Stewardship Controller."""

from __future__ import annotations

from typing import Any

from ..dtos.admin_dto import (
    CreateDataSourceRequest,
    FeatureFlagsUpdateRequest,
    ImportHeatMetricRequest,
    ImportStatePriceRequest,
    ImportZoningPolygonRequest,
    UserStatusUpdateRequest,
)
from ..services.admin_service import AdminService
from ..views.json_view import JsonView


class AdminController:
    @staticmethod
    def list_users() -> dict[str, Any]:
        users = AdminService.list_users()
        return JsonView.ok(users, meta={"total": len(users)})

    @staticmethod
    def set_user_status(user_id: str, payload: UserStatusUpdateRequest, admin: dict[str, Any]) -> dict[str, Any]:
        return JsonView.ok(AdminService.set_user_status(user_id, payload, admin))

    @staticmethod
    def set_user_flags(user_id: str, payload: FeatureFlagsUpdateRequest, admin: dict[str, Any]) -> dict[str, Any]:
        return JsonView.ok(AdminService.set_user_flags(user_id, payload, admin))

    @staticmethod
    def list_sources(province_code: str | None) -> dict[str, Any]:
        sources = AdminService.list_sources(province_code=province_code)
        return JsonView.ok(sources, meta={"total": len(sources)})

    @staticmethod
    def add_source(payload: CreateDataSourceRequest, admin: dict[str, Any]) -> dict[str, Any]:
        return JsonView.ok(AdminService.add_source(payload, admin))

    @staticmethod
    def import_state_price(payload: ImportStatePriceRequest, admin: dict[str, Any]) -> dict[str, Any]:
        return JsonView.ok(AdminService.import_state_price(payload, admin))

    @staticmethod
    def import_zoning(payload: ImportZoningPolygonRequest, admin: dict[str, Any]) -> dict[str, Any]:
        return JsonView.ok(AdminService.import_zoning(payload, admin))

    @staticmethod
    def import_heat_metric(payload: ImportHeatMetricRequest, admin: dict[str, Any]) -> dict[str, Any]:
        return JsonView.ok(AdminService.import_heat_metric(payload, admin))

    @staticmethod
    def list_audit_logs(limit: int) -> dict[str, Any]:
        return JsonView.ok(AdminService.list_audit_logs(limit=limit))
