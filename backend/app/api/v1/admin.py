"""Centralized Admin Portal APIs: User Approval, Real-time Feature Flags, Official Data Ingestion & Audit Logs."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from ...core.cache import spatial_cache
from ...core.security import require_admin
from ...db.repository import repo
from ...services.fast_planning_service import fast_planning_index
from ...schemas.api_models import (
    CreateDataSourceRequest,
    FeatureFlagsUpdateRequest,
    ImportHeatMetricRequest,
    ImportStatePriceRequest,
    ImportZoningPolygonRequest,
    UserStatusUpdateRequest,
)

router = APIRouter(prefix="/admin", tags=["Admin Portal (RBAC & Data Stewardship)"])


@router.get("/users")
def list_all_users(_admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    users = repo.list_users()
    return {"success": True, "data": users, "meta": {"total": len(users)}}


@router.patch("/users/{user_id}/status")
def set_user_status(
    user_id: str,
    payload: UserStatusUpdateRequest,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    updated = repo.update_user_status(user_id, payload.status, admin["user_id"], admin["full_name"])
    if not updated:
        raise HTTPException(status_code=404, detail={"code": "USER_NOT_FOUND", "message": "Không tìm thấy tài khoản."})
    return {"success": True, "data": updated}


@router.patch("/users/{user_id}/flags")
def set_user_flags(
    user_id: str,
    payload: FeatureFlagsUpdateRequest,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    flag_updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    if not flag_updates:
        raise HTTPException(status_code=400, detail={"code": "EMPTY_UPDATE", "message": "Không có quyền nào được thay đổi."})
    updated = repo.update_user_feature_flags(user_id, flag_updates, admin["user_id"], admin["full_name"])
    if not updated:
        raise HTTPException(status_code=404, detail={"code": "USER_NOT_FOUND", "message": "Không tìm thấy tài khoản."})
    return {"success": True, "data": updated}


@router.get("/sources")
def list_official_sources(
    province_code: str | None = Query(default=None),
    _admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    sources = repo.list_data_sources(province_code=province_code)
    return {"success": True, "data": sources, "meta": {"total": len(sources)}}


@router.post("/sources", status_code=status.HTTP_201_CREATED)
def add_official_source(
    payload: CreateDataSourceRequest,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    created = repo.create_data_source(payload.model_dump(), admin["user_id"], admin["full_name"])
    spatial_cache.invalidate_prefix("provinces:")
    fast_planning_index.invalidate()
    return {"success": True, "data": created}


@router.post("/import/prices", status_code=status.HTTP_201_CREATED)
def import_official_state_price(
    payload: ImportStatePriceRequest,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    created = repo.import_state_price(payload.model_dump(), admin["user_id"], admin["full_name"])
    spatial_cache.invalidate_prefix("provinces:")
    return {"success": True, "data": created}


@router.post("/import/zoning", status_code=status.HTTP_201_CREATED)
def import_official_zoning(
    payload: ImportZoningPolygonRequest,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    created = repo.import_zoning_polygon(payload.model_dump(), admin["user_id"], admin["full_name"])
    spatial_cache.invalidate_prefix("provinces:")
    fast_planning_index.invalidate()
    return {"success": True, "data": created}


@router.post("/import/heat-metrics", status_code=status.HTTP_201_CREATED)
def import_verified_heat_metric(
    payload: ImportHeatMetricRequest,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    created = repo.upsert_heat_metric(payload.model_dump(), admin["user_id"], admin["full_name"])
    spatial_cache.invalidate_prefix("provinces:")
    return {"success": True, "data": created}


@router.get("/audit-logs")
def get_audit_logs(
    limit: int = Query(default=40, ge=1, le=200),
    _admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    logs = repo.list_audit_logs(limit=limit)
    return {"success": True, "data": logs}
