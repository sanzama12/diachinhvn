"""Core GIS, VN-2000 Transformation, Parcel Digitizer, Overlay & Micro-Explorer Business Service."""

from __future__ import annotations

from typing import Any

from diachinh_gis.land_use_tt08 import LAND_USE_TT08
from diachinh_gis.ocr_parser import (
    extract_vn2000_from_image_bytes,
    parse_dxf_polygons,
    parse_geojson_parcels,
    parse_vn2000_text_table,
)
from diachinh_gis.overlay import compute_parcel_metrics, compute_zoning_overlay
from diachinh_gis.provinces_34 import detect_province_for_point, get_province_by_code
from diachinh_gis.spatial_index import latlng_to_h3_cell, latlng_to_quadkey, zoom_tier_spec
from diachinh_gis.vn2000 import vn2000_to_wgs84, wgs84_to_vn2000

from ..dtos.gis_dto import (
    FastPlanningBatchRequest,
    ParcelAnalyzeRequest,
    VN2000TransformRequest,
    WGS84TransformRequest,
)
from ..repositories import repo
from ..utils.errors import NotFoundError, UnprocessableError
from .fast_planning_service import decode_land_use_code, fast_planning_index, list_decoded_legend
from .micro_explore_service import explore_micro_area, inspect_point_micro
from .multi_source_planning_service import (
    fetch_gov_planning_tile,
    fetch_viewport_planning_zones,
    lookup_multi_source_planning,
)


class GisService:
    @staticmethod
    def list_land_use_codes() -> list[dict[str, Any]]:
        return [spec.to_dict() for spec in LAND_USE_TT08.values()]

    @staticmethod
    def convert_vn2000_to_wgs84(payload: VN2000TransformRequest) -> dict[str, Any]:
        try:
            province = get_province_by_code(payload.province_code)
        except KeyError as exc:
            raise NotFoundError(str(exc), code="PROVINCE_NOT_FOUND")

        meridian = payload.central_meridian_override or province.central_meridian_deg
        wgs = vn2000_to_wgs84(
            payload.x_northing,
            payload.y_easting,
            central_meridian_deg=meridian,
            zone_width_deg=payload.zone_width_deg,
        )
        return {
            "wgs84": {"lat": round(wgs.lat, 8), "lng": round(wgs.lng, 8)},
            "vn2000": {
                "x_northing": payload.x_northing,
                "y_easting": payload.y_easting,
                "central_meridian_deg": meridian,
                "zone_width_deg": payload.zone_width_deg,
            },
            "spatial_index": {
                "quadkey_l16": latlng_to_quadkey(wgs.lat, wgs.lng, 16),
                "h3_res9": latlng_to_h3_cell(wgs.lat, wgs.lng, 9),
            },
        }

    @staticmethod
    def convert_wgs84_to_vn2000(payload: WGS84TransformRequest) -> dict[str, Any]:
        try:
            province = (
                get_province_by_code(payload.province_code)
                if payload.province_code
                else detect_province_for_point(payload.lat, payload.lng)
            )
        except KeyError as exc:
            raise NotFoundError(str(exc), code="PROVINCE_NOT_FOUND")

        meridian = payload.central_meridian_override or province.central_meridian_deg
        vn = wgs84_to_vn2000(
            payload.lat,
            payload.lng,
            central_meridian_deg=meridian,
            zone_width_deg=payload.zone_width_deg,
        )
        return {
            "province_code": province.province_code,
            "province_name": province.name_vi,
            "vn2000": {
                "x_northing": round(vn.x_northing, 3),
                "y_easting": round(vn.y_easting, 3),
                "central_meridian_deg": meridian,
                "zone_width_deg": payload.zone_width_deg,
            },
            "spatial_index": {
                "quadkey_l16": latlng_to_quadkey(payload.lat, payload.lng, 16),
                "h3_res9": latlng_to_h3_cell(payload.lat, payload.lng, 9),
            },
        }

    @staticmethod
    def analyze_parcel(payload: ParcelAnalyzeRequest, user_id: str) -> dict[str, Any]:
        try:
            province = get_province_by_code(payload.province_code)
        except KeyError as exc:
            raise NotFoundError(str(exc), code="PROVINCE_NOT_FOUND")

        meridian = payload.central_meridian_override or province.central_meridian_deg
        vertices_xy = [(v.x_northing, v.y_easting) for v in payload.vertices]

        try:
            metrics = compute_parcel_metrics(
                vertices_xy,
                central_meridian_deg=meridian,
                zone_width_deg=payload.zone_width_deg,
            )
        except ValueError as exc:
            raise UnprocessableError(str(exc), code="INVALID_PARCEL_GEOMETRY")

        lngs = [p[0] for p in metrics.wgs84_ring]
        lats = [p[1] for p in metrics.wgs84_ring]
        zoning_candidates = repo.list_zoning_polygons(
            province_code=province.province_code,
            bbox=(min(lngs), min(lats), max(lngs), max(lats)),
        )
        overlay = compute_zoning_overlay(
            vertices_xy,
            zoning_candidates,
            central_meridian_deg=meridian,
            zone_width_deg=payload.zone_width_deg,
        )

        saved_parcel_id: str | None = None
        if payload.save_to_workspace:
            saved = repo.save_parcel(
                {
                    "province_code": province.province_code,
                    "map_sheet_no": payload.map_sheet_no,
                    "parcel_no": payload.parcel_no,
                    "land_code": payload.land_code,
                    "area_sqm": metrics.area_sqm,
                    "perimeter_m": metrics.perimeter_m,
                    "central_meridian_deg": meridian,
                    "vn2000_vertices": [
                        {"index": i + 1, "x_northing": v.x_northing, "y_easting": v.y_easting}
                        for i, v in enumerate(payload.vertices)
                    ],
                    "wgs84_ring": [[p[0], p[1]] for p in metrics.wgs84_ring],
                    "centroid_lat": metrics.centroid_wgs84[1],
                    "centroid_lng": metrics.centroid_wgs84[0],
                },
                user_id=user_id,
            )
            saved_parcel_id = saved["parcel_id"]

        c_lng, c_lat = metrics.centroid_wgs84
        return {
            "parcel_id": saved_parcel_id,
            "province_code": province.province_code,
            "province_name": province.name_vi,
            "central_meridian_deg": meridian,
            "zone_width_deg": payload.zone_width_deg,
            "geometry": metrics.to_dict(),
            "spatial_index": {
                "h3_res10": latlng_to_h3_cell(c_lat, c_lng, 10),
                "quadkey_l18": latlng_to_quadkey(c_lat, c_lng, 18),
            },
            "zoning_overlay": overlay,
            "no_official_zoning_notice": (
                None
                if overlay["has_official_zoning_coverage"]
                else {
                    "status": "NO_OFFICIAL_SOURCE",
                    "message": "Chưa đồng bộ lớp quy hoạch nguồn chính thức tại vị trí thửa đất này.",
                    "official_portal_url": province.official_portal_url,
                    "national_portal_url": province.national_portal_url,
                }
            ),
            "disclaimer": (
                "Tọa độ chuyển đổi chuẩn Helmert 7 tham số (QĐ 05/2007/QĐ-BTNMT). "
                "Diện tích & kết quả đối chiếu quy hoạch phục vụ tham khảo, cần kiểm chứng hồ sơ gốc tại Văn phòng Đăng ký đất đai."
            ),
        }

    @staticmethod
    def parse_parcel_text(raw_text: str) -> dict[str, Any]:
        return parse_vn2000_text_table(raw_text)

    @staticmethod
    def parse_parcel_file(filename: str, raw_bytes: bytes) -> dict[str, Any]:
        lower_name = (filename or "").lower()
        text = raw_bytes.decode("utf-8", errors="ignore")
        if lower_name.endswith(".dxf"):
            return parse_dxf_polygons(text)
        if lower_name.endswith(".geojson") or lower_name.endswith(".json"):
            try:
                return parse_geojson_parcels(text)
            except Exception as exc:
                raise UnprocessableError(f"Tệp GeoJSON không hợp lệ: {exc}", code="INVALID_GEOJSON")
        return parse_vn2000_text_table(text)

    @staticmethod
    def ocr_parcel_image(img_bytes: bytes, *, filename: str, ocr_hint_text: str | None) -> dict[str, Any]:
        return extract_vn2000_from_image_bytes(
            img_bytes,
            filename=filename or "sodo.jpg",
            ocr_hint_text=ocr_hint_text,
        )

    @staticmethod
    def get_zoning_polygons(
        *,
        province_code: str,
        zoom: int,
        bbox: tuple[float, float, float, float] | None,
    ) -> dict[str, Any]:
        province = repo.get_province(province_code)
        if not province:
            raise NotFoundError("Mã tỉnh không tồn tại.", code="PROVINCE_NOT_FOUND")
        zones = repo.list_zoning_polygons(province_code=province["province_code"], bbox=bbox)
        tier = zoom_tier_spec(zoom)
        return {
            "province": province,
            "zoom_tier": {
                "zoom": tier.zoom,
                "tier": tier.tier,
                "layer_strategy": tier.layer_strategy,
                "description_vi": tier.description_vi,
            },
            "sync_status": "OFFICIAL_SYNCED" if len(zones) > 0 else "UNSYNCED",
            "zones": zones,
            "no_official_source_message": (
                None
                if len(zones) > 0
                else "Chưa đồng bộ dữ liệu quy hoạch vector nguồn chính thức tại địa bàn này. Tuyệt đối không tạo vùng quy hoạch giả — vui lòng mở Cổng quy hoạch tỉnh hoặc nạp lớp WMS/GeoJSON chính thức."
            ),
        }

    @staticmethod
    def stream_viewport_parcels(
        *,
        min_lng: float,
        min_lat: float,
        max_lng: float,
        max_lat: float,
        zoom: int,
        province_code: str | None,
    ) -> tuple[list[dict[str, Any]], dict[str, Any]]:
        tier = zoom_tier_spec(zoom)
        if zoom < 15:
            return (
                [],
                {
                    "zoom_tier": tier.tier,
                    "message": "Zoom từ cấp 15 trở lên để nạp phân luồng ranh giới thửa đất chi tiết.",
                },
            )
        parcels = repo.list_parcels_in_bbox(min_lng, min_lat, max_lng, max_lat, province_code=province_code)
        return (parcels, {"zoom_tier": tier.tier, "count": len(parcels)})

    @staticmethod
    async def explore_area(
        *,
        lat: float,
        lng: float,
        province_code: str,
        radius_m: int,
        include_footprints: bool,
        zoom: int,
    ) -> dict[str, Any]:
        try:
            return await explore_micro_area(
                lat=lat,
                lng=lng,
                province_code=province_code,
                radius_m=radius_m,
                include_footprints=include_footprints,
                zoom=zoom,
            )
        except KeyError as exc:
            raise NotFoundError(str(exc), code="PROVINCE_NOT_FOUND")

    @staticmethod
    async def inspect_point(*, lat: float, lng: float, province_code: str | None) -> dict[str, Any]:
        return await inspect_point_micro(lat=lat, lng=lng, province_code=province_code)

    @staticmethod
    async def fast_planning_lookup(
        *,
        lat: float,
        lng: float,
        province_code: str | None,
        multi_source: bool = True,
    ) -> dict[str, Any]:
        try:
            if multi_source:
                return await lookup_multi_source_planning(lat=lat, lng=lng, province_code=province_code)
            return fast_planning_index.lookup_point(lat=lat, lng=lng, province_code=province_code)
        except KeyError as exc:
            raise NotFoundError(str(exc), code="PROVINCE_NOT_FOUND")

    @staticmethod
    async def viewport_planning_zones(
        *,
        lat: float,
        lng: float,
        province_code: str | None,
        radius_m: int,
        zoom: int,
    ) -> dict[str, Any]:
        try:
            return await fetch_viewport_planning_zones(
                lat=lat,
                lng=lng,
                province_code=province_code,
                radius_m=radius_m,
                zoom=zoom,
            )
        except KeyError as exc:
            raise NotFoundError(str(exc), code="PROVINCE_NOT_FOUND")

    @staticmethod
    async def proxy_gov_tile(layer_id: str, bbox: str) -> tuple[bytes, str]:
        try:
            return await fetch_gov_planning_tile(layer_id, bbox)
        except KeyError as exc:
            raise NotFoundError(str(exc), code="GOV_TILE_LAYER_NOT_FOUND")

    @staticmethod
    def fast_planning_batch(payload: FastPlanningBatchRequest) -> dict[str, Any]:
        try:
            return fast_planning_index.lookup_batch(
                points=[(p.lat, p.lng) for p in payload.points],
                province_code=payload.province_code,
            )
        except KeyError as exc:
            raise NotFoundError(str(exc), code="PROVINCE_NOT_FOUND")

    @staticmethod
    def fast_planning_region_summary(
        *,
        province_code: str,
        bbox: tuple[float, float, float, float] | None,
    ) -> dict[str, Any]:
        try:
            return fast_planning_index.lookup_region_summary(province_code=province_code, bbox=bbox)
        except KeyError as exc:
            raise NotFoundError(str(exc), code="PROVINCE_NOT_FOUND")

    @staticmethod
    def decode_symbol(land_code: str) -> dict[str, Any]:
        return decode_land_use_code(land_code)

    @staticmethod
    def get_decoded_legend() -> tuple[list[dict[str, Any]], dict[str, Any]]:
        return (
            list_decoded_legend(),
            {
                "standard": "Thông tư 08/2024/TT-BTNMT (Phụ lục II & Phụ lục V)",
                "ram_index": fast_planning_index.stats(),
            },
        )
