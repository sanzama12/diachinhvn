"""Skinny State Land Prices, Heat Index & Legal RAG Controller."""

from __future__ import annotations

from typing import Any

from ..dtos.market_legal_dto import LegalPrescreenRequest
from ..services.market_legal_service import MarketLegalService
from ..views.json_view import JsonView


class MarketLegalController:
    @staticmethod
    def list_state_prices(
        province_code: str | None,
        land_code: str | None,
        q: str | None,
    ) -> dict[str, Any]:
        data = MarketLegalService.list_state_prices(
            province_code=province_code, land_code=land_code, search=q
        )
        return JsonView.ok(data, meta={"total": len(data["items"])})

    @staticmethod
    def list_heat_index(province_code: str | None) -> dict[str, Any]:
        data = MarketLegalService.list_heat_index(province_code=province_code)
        return JsonView.ok(data, meta={"total": len(data["items"])})

    @staticmethod
    def legal_prescreen(payload: LegalPrescreenRequest) -> dict[str, Any]:
        return JsonView.ok(MarketLegalService.prescreen_legal(payload))
