"""Skinny GIS, VN-2000, Parcel Digitizer & Micro-Explorer Controller."""

from __future__ import annotations

from typing import Any

from fastapi import UploadFile

from ..dtos.gis_dto import (
    ParcelAnalyzeRequest,
    TextParseRequest,
    VN2000TransformRequest,
    WGS84TransformRequest,
)
from ..services.gis_service import GisService
from ..views.json_view import JsonView


class GisController:
    @staticmethod
    def list_land_use_codes() -> dict[str, Any]:
        return JsonView.ok(
            GisService.list_land_use_codes(),
            meta={"standard": "Thông tư 08/2024/TT-BTNMT (Phụ lục II & Phụ lục V)"},
        )

    @staticmethod
    def convert_vn2000_to_wgs84(payload: VN2000TransformRequest) -> dict[str, Any]:
        return JsonView.ok(GisService.convert_vn2000_to_wgs84(payload))

    @staticmethod
    def convert_wgs84_to_vn2000(payload: WGS84TransformRequest) -> dict[str, Any]:
        return JsonView.ok(GisService.convert_wgs84_to_vn2000(payload))

    @staticmethod
    def analyze_parcel(payload: ParcelAnalyzeRequest, user: dict[str, Any]) -> dict[str, Any]:
        return JsonView.ok(GisService.analyze_parcel(payload, user_id=user["user_id"]))

    @staticmethod
    def parse_parcel_text(payload: TextParseRequest) -> dict[str, Any]:
        return JsonView.ok(GisService.parse_parcel_text(payload.raw_text))

    @staticmethod
    async def parse_parcel_file(file: UploadFile) -> dict[str, Any]:
        raw_bytes = await file.read()
        return JsonView.ok(GisService.parse_parcel_file(file.filename or "", raw_bytes))

    @staticmethod
    async def ocr_parcel_image(file: UploadFile, ocr_hint_text: str | None) -> dict[str, Any]:
        img_bytes = await file.read()
        return JsonView.ok(
            GisService.ocr_parcel_image(
                img_bytes,
                filename=file.filename or "sodo.jpg",
                ocr_hint_text=ocr_hint_text,
            )
        )

    @staticmethod
    def get_zoning_polygons(
        province_code: str,
        zoom: int,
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
        return JsonView.ok(GisService.get_zoning_polygons(province_code=province_code, zoom=zoom, bbox=bbox))

    @staticmethod
    def stream_viewport_parcels(
        min_lng: float,
        min_lat: float,
        max_lng: float,
        max_lat: float,
        zoom: int,
        province_code: str | None,
    ) -> dict[str, Any]:
        parcels, meta = GisService.stream_viewport_parcels(
            min_lng=min_lng,
            min_lat=min_lat,
            max_lng=max_lng,
            max_lat=max_lat,
            zoom=zoom,
            province_code=province_code,
        )
        return JsonView.ok(parcels, meta=meta)

    @staticmethod
    async def micro_explore(
        lat: float,
        lng: float,
        province_code: str,
        radius_m: int,
        include_footprints: bool,
        zoom: int,
    ) -> dict[str, Any]:
        return JsonView.ok(
            await GisService.explore_area(
                lat=lat,
                lng=lng,
                province_code=province_code,
                radius_m=radius_m,
                include_footprints=include_footprints,
                zoom=zoom,
            )
        )

    @staticmethod
    async def inspect_point(lat: float, lng: float, province_code: str | None) -> dict[str, Any]:
        return JsonView.ok(await GisService.inspect_point(lat=lat, lng=lng, province_code=province_code))
