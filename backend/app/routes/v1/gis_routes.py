"""Declarative GIS, VN-2000, Micro-Explorer & Multi-Source Planning Routes (/api/v1/gis/*)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile

from ...controllers.gis_controller import GisController
from ...controllers.planning_controller import PlanningController
from ...dtos.gis_dto import (
    FastPlanningBatchRequest,
    ParcelAnalyzeRequest,
    TextParseRequest,
    VN2000TransformRequest,
    WGS84TransformRequest,
)
from ...middlewares.auth_middleware import require_approved_user, require_feature_flag

router = APIRouter(prefix="/gis", tags=["GIS Engine, VN-2000 & Planning"])


@router.get("/land-use-codes")
def list_land_use_codes(
    response: Response,
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "public, max-age=86400, stale-while-revalidate=604800"
    return GisController.list_land_use_codes()


@router.post("/vn2000-to-wgs84")
def convert_vn2000_to_wgs84(
    payload: VN2000TransformRequest,
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    return GisController.convert_vn2000_to_wgs84(payload)


@router.post("/wgs84-to-vn2000")
def convert_wgs84_to_vn2000(
    payload: WGS84TransformRequest,
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    return GisController.convert_wgs84_to_vn2000(payload)


@router.post("/parcel/analyze")
def analyze_parcel_vn2000(
    payload: ParcelAnalyzeRequest,
    user: dict[str, Any] = Depends(require_feature_flag("perm_parcel_vn2000")),
) -> dict[str, Any]:
    return GisController.analyze_parcel(payload, user)


@router.post("/parcel/parse-text")
def parse_parcel_text(
    payload: TextParseRequest,
    _user: dict[str, Any] = Depends(require_feature_flag("perm_parcel_vn2000")),
) -> dict[str, Any]:
    return GisController.parse_parcel_text(payload)


@router.post("/parcel/parse-file")
async def parse_parcel_file(
    file: UploadFile = File(...),
    _user: dict[str, Any] = Depends(require_feature_flag("perm_parcel_vn2000")),
) -> dict[str, Any]:
    return await GisController.parse_parcel_file(file)


@router.post("/parcel/ocr")
async def ocr_parcel_image(
    file: UploadFile = File(...),
    ocr_hint_text: str | None = Form(default=None),
    _user: dict[str, Any] = Depends(require_feature_flag("perm_parcel_vn2000")),
) -> dict[str, Any]:
    return await GisController.ocr_parcel_image(file, ocr_hint_text)


@router.get("/zoning")
def get_zoning_polygons(
    province_code: str = Query(...),
    zoom: int = Query(default=13, ge=5, le=22),
    min_lng: float | None = Query(default=None),
    min_lat: float | None = Query(default=None),
    max_lng: float | None = Query(default=None),
    max_lat: float | None = Query(default=None),
    _user: dict[str, Any] = Depends(require_feature_flag("perm_planning_map")),
) -> dict[str, Any]:
    return GisController.get_zoning_polygons(province_code, zoom, min_lng, min_lat, max_lng, max_lat)


@router.get("/viewport-parcels")
def stream_viewport_parcels(
    min_lng: float = Query(...),
    min_lat: float = Query(...),
    max_lng: float = Query(...),
    max_lat: float = Query(...),
    zoom: int = Query(default=16, ge=5, le=22),
    province_code: str | None = Query(default=None),
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    return GisController.stream_viewport_parcels(min_lng, min_lat, max_lng, max_lat, zoom, province_code)


@router.get("/micro-explore")
async def micro_explore_area(
    lat: float = Query(..., ge=7.0, le=24.5),
    lng: float = Query(..., ge=101.5, le=115.0),
    province_code: str = Query(...),
    radius_m: int = Query(default=450, ge=150, le=900),
    include_footprints: bool = Query(default=True),
    zoom: int = Query(default=16, ge=5, le=22),
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    return await GisController.micro_explore(lat, lng, province_code, radius_m, include_footprints, zoom)


@router.get("/inspect-point")
async def inspect_clicked_point(
    lat: float = Query(..., ge=7.0, le=24.5),
    lng: float = Query(..., ge=101.5, le=115.0),
    province_code: str | None = Query(default=None),
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    return await GisController.inspect_point(lat, lng, province_code)


@router.get("/planning/fast-lookup")
async def fast_planning_lookup(
    response: Response,
    lat: float = Query(..., ge=7.0, le=24.5),
    lng: float = Query(..., ge=101.5, le=115.0),
    province_code: str | None = Query(default=None),
    multi_source: bool = Query(
        default=True,
        description="Truy vấn đồng thời 5 nguồn (DB QĐ + GeoServer Sở TN&MT + OSM Vector + Nominatim + Sentinel-2 10m)",
    ),
    _user: dict[str, Any] = Depends(require_feature_flag("perm_planning_map")),
) -> dict[str, Any]:
    return await PlanningController.fast_lookup(response, lat, lng, province_code, multi_source)


@router.get("/planning/multi-source")
async def multi_source_planning_lookup(
    response: Response,
    lat: float = Query(..., ge=7.0, le=24.5),
    lng: float = Query(..., ge=101.5, le=115.0),
    province_code: str | None = Query(default=None),
    _user: dict[str, Any] = Depends(require_feature_flag("perm_planning_map")),
) -> dict[str, Any]:
    return await PlanningController.multi_source_lookup(response, lat, lng, province_code)


@router.get("/planning/viewport-zones")
async def get_viewport_planning_zones(
    response: Response,
    lat: float = Query(..., ge=7.0, le=24.5),
    lng: float = Query(..., ge=101.5, le=115.0),
    province_code: str | None = Query(default=None),
    radius_m: int = Query(default=420, ge=180, le=480),
    zoom: int = Query(default=16, ge=5, le=22),
    _user: dict[str, Any] = Depends(require_feature_flag("perm_planning_map")),
) -> dict[str, Any]:
    return await PlanningController.viewport_zones(response, lat, lng, province_code, radius_m, zoom)


@router.get("/planning/gov-tile/{layer_id}")
async def proxy_official_gov_planning_tile(
    layer_id: str,
    bbox: str = Query(..., description="EPSG:3857 bounding box: minx,miny,maxx,maxy"),
) -> Response:
    return await PlanningController.proxy_gov_tile(layer_id, bbox)


@router.post("/planning/fast-batch")
def fast_planning_batch_lookup(
    payload: FastPlanningBatchRequest,
    response: Response,
    _user: dict[str, Any] = Depends(require_feature_flag("perm_planning_map")),
) -> dict[str, Any]:
    return PlanningController.fast_batch(payload, response)


@router.get("/planning/region-summary")
def fast_planning_region_summary(
    response: Response,
    province_code: str = Query(...),
    min_lng: float | None = Query(default=None),
    min_lat: float | None = Query(default=None),
    max_lng: float | None = Query(default=None),
    max_lat: float | None = Query(default=None),
    _user: dict[str, Any] = Depends(require_feature_flag("perm_planning_map")),
) -> dict[str, Any]:
    return PlanningController.region_summary(response, province_code, min_lng, min_lat, max_lng, max_lat)


@router.get("/planning/decode/{land_code}")
def decode_planning_symbol(
    land_code: str,
    response: Response,
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    return PlanningController.decode_symbol(land_code, response)


@router.get("/planning/legend")
def get_planning_decoded_legend(
    response: Response,
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    return PlanningController.get_legend(response)
