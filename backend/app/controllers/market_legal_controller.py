"""Skinny State Land Prices, Heat Index & Legal RAG Controller."""

from __future__ import annotations

from typing import Any

from fastapi import Response

from ..dtos.market_legal_dto import DueDiligenceRequest, LegalPrescreenRequest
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
    async def get_area_price_benchmark(
        response: Response,
        province_code: str | None,
        q: str | None,
        lat: float | None,
        lng: float | None,
        property_type: str,
        land_code: str | None,
        radius_km: float,
    ) -> dict[str, Any]:
        data = await MarketLegalService.get_area_price_benchmark(
            province_code=province_code,
            q=q,
            lat=lat,
            lng=lng,
            property_type=property_type,
            land_code=land_code,
            radius_km=radius_km,
        )
        JsonView.attach_planning_headers(
            response,
            metric_name="market-benchmark",
            latency_ms=data["latency_ms"],
            cache_control="public, s-maxage=120, stale-while-revalidate=300",
        )
        return JsonView.ok(data)

    @staticmethod
    def list_heat_index(province_code: str | None) -> dict[str, Any]:
        data = MarketLegalService.list_heat_index(province_code=province_code)
        return JsonView.ok(data, meta={"total": len(data["items"])})

    @staticmethod
    def legal_prescreen(payload: LegalPrescreenRequest) -> dict[str, Any]:
        return JsonView.ok(MarketLegalService.prescreen_legal(payload))

    @staticmethod
    async def run_due_diligence(response: Response, payload: DueDiligenceRequest) -> dict[str, Any]:
        data = await MarketLegalService.run_due_diligence(payload)
        JsonView.attach_planning_headers(
            response,
            metric_name="due-diligence",
            latency_ms=data["latency_ms"],
            cache_control="no-store",
        )
        return JsonView.ok(data)
