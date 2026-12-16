"""Declarative State Land Prices, Heat Index & Legal RAG Routes (/api/v1/prices, /heat-index, /legal/*)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query

from ...controllers.market_legal_controller import MarketLegalController
from ...dtos.market_legal_dto import LegalPrescreenRequest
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
