"""Skinny Planning Lookup, Multi-Source Aggregator & TT08 Decoder Controller."""

from __future__ import annotations

from typing import Any

from fastapi import Response
from fastapi.responses import Response as RawResponse

from ..dtos.gis_dto import FastPlanningBatchRequest
from ..services.gis_service import GisService
from ..views.json_view import JsonView


class PlanningController:
    @staticmethod
    async def fast_lookup(
        response: Response,
        lat: float,
        lng: float,
        province_code: str | None,
        multi_source: bool,
    ) -> dict[str, Any]:
        result = await GisService.fast_planning_lookup(
            lat=lat, lng=lng, province_code=province_code, multi_source=multi_source
        )
        JsonView.attach_planning_headers(
            response,
            metric_name="planning-multi" if multi_source else "planning-ram",
            latency_ms=result["latency_ms"],
            alert_level=result["alert_level"],
            cache_control="public, s-maxage=60, stale-while-revalidate=300",
        )
        return JsonView.ok(result)

    @staticmethod
    async def multi_source_lookup(
        response: Response,
        lat: float,
        lng: float,
        province_code: str | None,
    ) -> dict[str, Any]:
        result = await GisService.fast_planning_lookup(
            lat=lat, lng=lng, province_code=province_code, multi_source=True
        )
        JsonView.attach_planning_headers(
            response,
            metric_name="planning-multi",
            latency_ms=result["latency_ms"],
            alert_level=result["alert_level"],
        )
        return JsonView.ok(result)

    @staticmethod
    async def viewport_zones(
        response: Response,
        lat: float,
        lng: float,
        province_code: str | None,
        radius_m: int,
        zoom: int,
    ) -> dict[str, Any]:
        result = await GisService.viewport_planning_zones(
            lat=lat, lng=lng, province_code=province_code, radius_m=radius_m, zoom=zoom
        )
        JsonView.attach_planning_headers(
            response,
            metric_name="planning-vp",
            latency_ms=result["latency_ms"],
            cache_control="public, s-maxage=120, stale-while-revalidate=600",
        )
        return JsonView.ok(result)

    @staticmethod
    async def proxy_gov_tile(layer_id: str, bbox: str) -> RawResponse:
        img_bytes, media_type = await GisService.proxy_gov_tile(layer_id, bbox)
        return RawResponse(
            content=img_bytes,
            media_type=media_type,
            headers={
                "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
                "Access-Control-Allow-Origin": "*",
            },
        )

    @staticmethod
    def fast_batch(payload: FastPlanningBatchRequest, response: Response) -> dict[str, Any]:
        result = GisService.fast_planning_batch(payload)
        JsonView.attach_planning_headers(
            response,
            metric_name="planning-batch-ram",
            latency_ms=result["latency_ms"],
        )
        return JsonView.ok(result)

    @staticmethod
    def region_summary(
        response: Response,
        province_code: str,
        min_lng: float | None,
        min_lat: float | None,
        max_lng: float | None,
        max_lat: float | None,
    ) -> dict[str, Any]:
        bbox = (
            (min_lng, min_lat, max_lng, max_lat)
            if None not in (min_lng, min_lat, max_lng, max_lat)
            else None
        )
        result = GisService.fast_planning_region_summary(province_code=province_code, bbox=bbox)
        JsonView.attach_planning_headers(
            response,
            metric_name="planning-region-ram",
            latency_ms=result["latency_ms"],
            alert_level=result["alert_level"],
            cache_control="public, s-maxage=60, stale-while-revalidate=300",
        )
        return JsonView.ok(result)

    @staticmethod
    def decode_symbol(land_code: str, response: Response) -> dict[str, Any]:
        response.headers["Cache-Control"] = "public, max-age=86400"
        return JsonView.ok(GisService.decode_symbol(land_code))

    @staticmethod
    def get_legend(response: Response) -> dict[str, Any]:
        response.headers["Cache-Control"] = "public, max-age=86400"
        legend, meta = GisService.get_decoded_legend()
        return JsonView.ok(legend, meta=meta)
