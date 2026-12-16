"""Declarative Admin Portal & Data Stewardship Routes (/api/v1/admin/*)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query, status

from ...controllers.admin_controller import AdminController
from ...dtos.admin_dto import (
    CreateDataSourceRequest,
    FeatureFlagsUpdateRequest,
    ImportHeatMetricRequest,
    ImportStatePriceRequest,
    ImportZoningPolygonRequest,
    UserStatusUpdateRequest,
)
from ...middlewares.auth_middleware import require_admin

router = APIRouter(prefix="/admin", tags=["Admin Portal (RBAC & Data Stewardship)"])


@router.get("/users")
def list_all_users(_admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    return AdminController.list_users()


@router.patch("/users/{user_id}/status")
def set_user_status(
    user_id: str,
    payload: UserStatusUpdateRequest,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    return AdminController.set_user_status(user_id, payload, admin)


@router.patch("/users/{user_id}/flags")
def set_user_flags(
    user_id: str,
    payload: FeatureFlagsUpdateRequest,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    return AdminController.set_user_flags(user_id, payload, admin)


@router.get("/sources")
def list_official_sources(
    province_code: str | None = Query(default=None),
    _admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    return AdminController.list_sources(province_code)


@router.post("/sources", status_code=status.HTTP_201_CREATED)
def add_official_source(
    payload: CreateDataSourceRequest,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    return AdminController.add_source(payload, admin)


@router.post("/import/prices", status_code=status.HTTP_201_CREATED)
def import_official_state_price(
    payload: ImportStatePriceRequest,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    return AdminController.import_state_price(payload, admin)


@router.post("/import/zoning", status_code=status.HTTP_201_CREATED)
def import_official_zoning(
    payload: ImportZoningPolygonRequest,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    return AdminController.import_zoning(payload, admin)


@router.post("/import/heat-metrics", status_code=status.HTTP_201_CREATED)
def import_verified_heat_metric(
    payload: ImportHeatMetricRequest,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    return AdminController.import_heat_metric(payload, admin)


@router.get("/audit-logs")
def get_audit_logs(
    limit: int = Query(default=40, ge=1, le=200),
    _admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    return AdminController.list_audit_logs(limit)
