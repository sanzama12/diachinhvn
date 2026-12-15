"""GIS, VN-2000 Transformation, Parcel Digitizer, Spatial Overlay & Zoning endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status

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

from ...core.security import require_approved_user, require_feature_flag
from ...db.repository import repo
from ...schemas.api_models import (
    FastPlanningBatchRequest,
    ParcelAnalyzeRequest,
    TextParseRequest,
    VN2000TransformRequest,
    WGS84TransformRequest,
)
from ...services.fast_planning_service import (
    decode_land_use_code,
    fast_planning_index,
    list_decoded_legend,
)
from ...services.micro_explore_service import explore_micro_area, inspect_point_micro
from ...services.multi_source_planning_service import (
    fetch_viewport_planning_zones,
    lookup_multi_source_planning,
)

router = APIRouter(prefix="/gis", tags=["GIS Engine & VN-2000"])


@router.get("/land-use-codes")
def list_land_use_codes(_user: dict[str, Any] = Depends(require_approved_user)) -> dict[str, Any]:
    return {
        "success": True,
        "data": [spec.to_dict() for spec in LAND_USE_TT08.values()],
        "meta": {"standard": "Thông tư 08/2024/TT-BTNMT (Phụ lục II & Phụ lục V)"},
    }


@router.post("/vn2000-to-wgs84")
def convert_vn2000_to_wgs84(
    payload: VN2000TransformRequest,
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    try:
        province = get_province_by_code(payload.province_code)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail={"code": "PROVINCE_NOT_FOUND", "message": str(exc)})

    meridian = payload.central_meridian_override or province.central_meridian_deg
    wgs = vn2000_to_wgs84(
        payload.x_northing,
        payload.y_easting,
        central_meridian_deg=meridian,
        zone_width_deg=payload.zone_width_deg,
    )
    return {
        "success": True,
        "data": {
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
        },
    }


@router.post("/wgs84-to-vn2000")
def convert_wgs84_to_vn2000(
    payload: WGS84TransformRequest,
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    province = (
        get_province_by_code(payload.province_code)
        if payload.province_code
        else detect_province_for_point(payload.lat, payload.lng)
    )
    meridian = payload.central_meridian_override or province.central_meridian_deg
    vn = wgs84_to_vn2000(
        payload.lat,
        payload.lng,
        central_meridian_deg=meridian,
        zone_width_deg=payload.zone_width_deg,
    )
    return {
        "success": True,
        "data": {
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
        },
    }


@router.post("/parcel/analyze")
def analyze_parcel_vn2000(
    payload: ParcelAnalyzeRequest,
    user: dict[str, Any] = Depends(require_feature_flag("perm_parcel_vn2000")),
) -> dict[str, Any]:
    try:
        province = get_province_by_code(payload.province_code)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail={"code": "PROVINCE_NOT_FOUND", "message": str(exc)})

    meridian = payload.central_meridian_override or province.central_meridian_deg
    vertices_xy = [(v.x_northing, v.y_easting) for v in payload.vertices]

    try:
        metrics = compute_parcel_metrics(
            vertices_xy,
            central_meridian_deg=meridian,
            zone_width_deg=payload.zone_width_deg,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail={"code": "INVALID_PARCEL_GEOMETRY", "message": str(exc)})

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
            user_id=user["user_id"],
        )
        saved_parcel_id = saved["parcel_id"]

    c_lng, c_lat = metrics.centroid_wgs84
    return {
        "success": True,
        "data": {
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
        },
    }


@router.post("/parcel/parse-text")
def parse_parcel_text(
    payload: TextParseRequest,
    _user: dict[str, Any] = Depends(require_feature_flag("perm_parcel_vn2000")),
) -> dict[str, Any]:
    parsed = parse_vn2000_text_table(payload.raw_text)
    return {"success": True, "data": parsed}


@router.post("/parcel/parse-file")
async def parse_parcel_file(
    file: UploadFile = File(...),
    _user: dict[str, Any] = Depends(require_feature_flag("perm_parcel_vn2000")),
) -> dict[str, Any]:
    raw_bytes = await file.read()
    filename = (file.filename or "").lower()
    text = raw_bytes.decode("utf-8", errors="ignore")

    if filename.endswith(".dxf"):
        return {"success": True, "data": parse_dxf_polygons(text)}
    if filename.endswith(".geojson") or filename.endswith(".json"):
        try:
            return {"success": True, "data": parse_geojson_parcels(text)}
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "INVALID_GEOJSON", "message": f"Tệp GeoJSON không hợp lệ: {exc}"},
            )
    return {"success": True, "data": parse_vn2000_text_table(text)}


@router.post("/parcel/ocr")
async def ocr_parcel_image(
    file: UploadFile = File(...),
    ocr_hint_text: str | None = Form(default=None),
    _user: dict[str, Any] = Depends(require_feature_flag("perm_parcel_vn2000")),
) -> dict[str, Any]:
    img_bytes = await file.read()
    result = extract_vn2000_from_image_bytes(img_bytes, filename=file.filename or "sodo.jpg", ocr_hint_text=ocr_hint_text)
    return {"success": True, "data": result}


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
    province = repo.get_province(province_code)
    if not province:
        raise HTTPException(status_code=404, detail={"code": "PROVINCE_NOT_FOUND", "message": "Mã tỉnh không tồn tại."})

    bbox = (
        (min_lng, min_lat, max_lng, max_lat)
        if None not in (min_lng, min_lat, max_lng, max_lat)
        else None
    )
    zones = repo.list_zoning_polygons(province_code=province["province_code"], bbox=bbox)
    tier = zoom_tier_spec(zoom)
    return {
        "success": True,
        "data": {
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
        },
    }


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
    tier = zoom_tier_spec(zoom)
    if zoom < 15:
        return {
            "success": True,
            "data": [],
            "meta": {
                "zoom_tier": tier.tier,
                "message": "Zoom từ cấp 15 trở lên để nạp phân luồng ranh giới thửa đất chi tiết.",
            },
        }
    parcels = repo.list_parcels_in_bbox(min_lng, min_lat, max_lng, max_lat, province_code=province_code)
    return {
        "success": True,
        "data": parcels,
        "meta": {"zoom_tier": tier.tier, "count": len(parcels)},
    }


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
    """
    Enterprise Micro-Area Explorer: fetches real named streets, alleys & building/lot footprints
    with Polylabel, VN-2000 corners, edge dimensions & automated VT1-VT4 matching.
    """
    try:
        data = await explore_micro_area(
            lat=lat,
            lng=lng,
            province_code=province_code,
            radius_m=radius_m,
            include_footprints=include_footprints,
            zoom=zoom,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail={"code": "PROVINCE_NOT_FOUND", "message": str(exc)})
    return {"success": True, "data": data}


@router.get("/inspect-point")
async def inspect_clicked_point(
    lat: float = Query(..., ge=7.0, le=24.5),
    lng: float = Query(..., ge=101.5, le=115.0),
    province_code: str | None = Query(default=None),
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    """Reverse-inspect any clicked point on the satellite map (VN-2000, road, ward, verified price)."""
    data = await inspect_point_micro(lat=lat, lng=lng, province_code=province_code)
    return {"success": True, "data": data}


# ------------------------------------------------------------------
# Ultra-Fast RAM O(1) Planning Lookup, 3-Tier Alert & TT08 Decoder
# ------------------------------------------------------------------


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
    """
    Ultra-fast Multi-Source Planning & Alert Endpoint across all 34 provinces of Vietnam:
    - `multi_source=true` (default): 5-source parallel aggregator (Admin DB + HCM STNMT GeoServer
      + OSM Live Vector Landuse + Nominatim Z18 + Esri Sentinel-2 10m AI) with <1ms warm RAM cache!
    - `multi_source=false`: Local RAM O(1) Grid Index only (<0.1ms).
    """
    try:
        if multi_source:
            result = await lookup_multi_source_planning(lat=lat, lng=lng, province_code=province_code)
        else:
            result = fast_planning_index.lookup_point(lat=lat, lng=lng, province_code=province_code)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail={"code": "PROVINCE_NOT_FOUND", "message": str(exc)})

    metric_name = "planning-multi" if multi_source else "planning-ram"
    response.headers["Server-Timing"] = f"{metric_name};dur={result['latency_ms']}"
    response.headers["Cache-Control"] = "public, s-maxage=60, stale-while-revalidate=300"
    response.headers["X-Planning-Alert"] = result["alert_level"]
    return {"success": True, "data": result}


@router.get("/planning/multi-source")
async def multi_source_planning_lookup(
    response: Response,
    lat: float = Query(..., ge=7.0, le=24.5),
    lng: float = Query(..., ge=101.5, le=115.0),
    province_code: str | None = Query(default=None),
    _user: dict[str, Any] = Depends(require_feature_flag("perm_planning_map")),
) -> dict[str, Any]:
    """Direct alias for 5-source parallel live planning lookup across all 34 provinces."""
    try:
        result = await lookup_multi_source_planning(lat=lat, lng=lng, province_code=province_code)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail={"code": "PROVINCE_NOT_FOUND", "message": str(exc)})

    response.headers["Server-Timing"] = f"planning-multi;dur={result['latency_ms']}"
    response.headers["X-Planning-Alert"] = result["alert_level"]
    return {"success": True, "data": result}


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
    """
    Auto-load crystal-clear Thông tư 08/2024 planning & land-use polygons with Polylabel code centers
    across the visible viewport (combines Official DB + HCM STNMT GeoServer + OSM Landuse Vector).
    """
    try:
        result = await fetch_viewport_planning_zones(
            lat=lat,
            lng=lng,
            province_code=province_code,
            radius_m=radius_m,
            zoom=zoom,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail={"code": "PROVINCE_NOT_FOUND", "message": str(exc)})

    response.headers["Server-Timing"] = f"planning-vp;dur={result['latency_ms']}"
    response.headers["Cache-Control"] = "public, s-maxage=120, stale-while-revalidate=600"
    return {"success": True, "data": result}


@router.post("/planning/fast-batch")
def fast_planning_batch_lookup(
    payload: FastPlanningBatchRequest,
    response: Response,
    _user: dict[str, Any] = Depends(require_feature_flag("perm_planning_map")),
) -> dict[str, Any]:
    """Evaluate up to 50 coordinates in a single O(1)-grid RAM pass (e.g. parcel corners / road axis)."""
    try:
        result = fast_planning_index.lookup_batch(
            points=[(p.lat, p.lng) for p in payload.points],
            province_code=payload.province_code,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail={"code": "PROVINCE_NOT_FOUND", "message": str(exc)})

    response.headers["Server-Timing"] = f"planning-batch-ram;dur={result['latency_ms']}"
    return {"success": True, "data": result}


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
    """Instant RAM regional summary by province or bounding box with Thông tư 08/2024 breakdown."""
    bbox = (
        (min_lng, min_lat, max_lng, max_lat)
        if None not in (min_lng, min_lat, max_lng, max_lat)
        else None
    )
    try:
        result = fast_planning_index.lookup_region_summary(province_code=province_code, bbox=bbox)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail={"code": "PROVINCE_NOT_FOUND", "message": str(exc)})

    response.headers["Server-Timing"] = f"planning-region-ram;dur={result['latency_ms']}"
    response.headers["Cache-Control"] = "public, s-maxage=60, stale-while-revalidate=300"
    response.headers["X-Planning-Alert"] = result["alert_level"]
    return {"success": True, "data": result}


@router.get("/planning/decode/{land_code}")
def decode_planning_symbol(
    land_code: str,
    response: Response,
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    """Instant O(1) plain-Vietnamese decoder for any Thông tư 08/2024/TT-BTNMT planning symbol."""
    response.headers["Cache-Control"] = "public, max-age=86400"
    return {"success": True, "data": decode_land_use_code(land_code)}


@router.get("/planning/legend")
def get_planning_decoded_legend(
    response: Response,
    _user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    """Full Thông tư 08/2024/TT-BTNMT legend with plain-Vietnamese action guides & risk badges."""
    response.headers["Cache-Control"] = "public, max-age=86400"
    return {
        "success": True,
        "data": list_decoded_legend(),
        "meta": {
            "standard": "Thông tư 08/2024/TT-BTNMT (Phụ lục II & Phụ lục V)",
            "ram_index": fast_planning_index.stats(),
        },
    }
