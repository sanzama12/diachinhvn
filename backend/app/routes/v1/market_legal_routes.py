"""Declarative State Land Prices, Heat Index & Legal RAG Routes (/api/v1/prices, /heat-index, /legal/*)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query, Response

from ...controllers.market_legal_controller import MarketLegalController
from ...dtos.market_legal_dto import DueDiligenceRequest, LegalPrescreenRequest
from ...middlewares.auth_middleware import require_feature_flag

router = APIRouter(tags=["State Prices, Heat Index & Legal RAG"])


@router.get("/prices")
def list_state_land_prices(
    province_code: str | None = Query(default=None),
    land_code: str | None = Query(default=None),
    q: str | None = Query(default=None),
    _user: dict[str, Any] = Depends(require_feature_flag("perm_state_price")),
) -> dict[str, Any]:
    return MarketLegalController.list_state_prices(province_code, land_code, q)


@router.get("/prices/area-benchmark")
async def get_area_price_benchmark(
    response: Response,
    province_code: str | None = Query(default=None),
    q: str | None = Query(default=None, description="Tên đường, phường/xã hoặc khu vực"),
    lat: float | None = Query(default=None, ge=7.0, le=24.5),
    lng: float | None = Query(default=None, ge=101.5, le=115.0),
    property_type: str = Query(default="ALL", pattern="^(ALL|LAND|HOUSE|APARTMENT)$"),
    land_code: str | None = Query(default=None),
    radius_km: float = Query(default=3.0, ge=0.5, le=25.0),
    _user: dict[str, Any] = Depends(require_feature_flag("perm_state_price")),
) -> dict[str, Any]:
    return await MarketLegalController.get_area_price_benchmark(
        response, province_code, q, lat, lng, property_type, land_code, radius_km
    )


@router.get("/heat-index")
def list_heat_index(
    province_code: str | None = Query(default=None),
    _user: dict[str, Any] = Depends(require_feature_flag("perm_heat_index")),
) -> dict[str, Any]:
    return MarketLegalController.list_heat_index(province_code)


@router.post("/legal/prescreen")
def legal_prescreen(
    payload: LegalPrescreenRequest,
    _user: dict[str, Any] = Depends(require_feature_flag("perm_legal_prescreen")),
) -> dict[str, Any]:
    return MarketLegalController.legal_prescreen(payload)


@router.post("/legal/due-diligence")
async def legal_due_diligence_scan(
    response: Response,
    payload: DueDiligenceRequest,
    _user: dict[str, Any] = Depends(require_feature_flag("perm_legal_prescreen")),
) -> dict[str, Any]:
    return await MarketLegalController.run_due_diligence(response, payload)
