"""
Strict Zero-Hallucination Official Planning Lookup & Field Context Service.

GOLDEN RULE ("QUY HOẠCH CHUẨN — TUYỆT ĐỐI KHÔNG CHẾ"):
1. Official Zoning (`primary_zone`, `is_official_public_data=True`, map TT08 zoning polygons) is
   returned **EXCLUSIVELY** from verified official government sources:
   - Source 1 (`OFFICIAL_DB_RAM`): Admin-imported verified `zoning_polygons` with Decision No. (`QĐ-.../QĐ-UBND`).
   - Source 2 (`HCM_STNMT_GEOSERVER`): Live Official GeoServer WMS `GetFeatureInfo` from
     Sở Tài nguyên & Môi trường TP. Hồ Chí Minh (`geodata-stnmt.tphcm.gov.vn/geoserver/ows`).
   - Official Live Raster Overlay Registry: Verified `.gov.vn` MapServer/WMS planning overlays
     (e.g., `gis.dongnai.gov.vn` — UBND Tỉnh Đồng Nai `SuDungDat/ThongTinQuyHoachSDD_Cache/MapServer`).
2. OpenStreetMap, Nominatim & Sentinel-2 10m Satellite are **NEVER** converted into fake Thông tư 08/2024
   zoning polygons or fake `primary_zone` planning decisions!
   They are returned strictly inside `field_context` clearly labeled as
   *"Hiện trạng thực địa tham khảo (KHÔNG phải Quy hoạch sử dụng đất)"* (street name, distance to road,
   ward name, nearby streets, real satellite land-cover observation).
3. Whenever no official government zoning polygon covers `(lat, lng)`, the engine strictly returns:
   - `is_official_public_data = False`
   - `primary_zone = None`
   - `alert_level = "UNPUBLISHED_ALERT"`
   - Clear notice + direct official Provincial Planning Portal & Ministry of Construction links.
"""

from __future__ import annotations

import asyncio
import math
import time
from typing import Any

import httpx

from diachinh_gis.enterprise_gis import compute_polylabel, point_to_polyline_distance_m
from diachinh_gis.provinces_34 import detect_province_for_point, get_province_by_code

from ..config.cache import spatial_cache
from .fast_planning_service import decode_land_use_code, fast_planning_index

HCM_GEOSERVER_OWS = "https://geodata-stnmt.tphcm.gov.vn/geoserver/ows"
OSM_MAP_API_URL = "https://api.openstreetmap.org/api/0.6/map.json"
NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"
SENTINEL2_IDENTIFY_URL = (
    "https://ic.imagery1.arcgis.com/arcgis/rest/services/Sentinel2_10m_LandCover/ImageServer/identify"
)

# Verified LIVE Official `.gov.vn` transparent raster planning tile services (tested 200 OK image/png!)
OFFICIAL_GOV_RASTER_OVERLAYS: dict[str, dict[str, Any]] = {
    "VN-DNA": {
        "layer_id": "gov-dongnai-qhsdd",
        "name": "Bản đồ Quy hoạch SDĐ Chính thức (gis.dongnai.gov.vn)",
        "source_agency": "Sở Xây dựng & Sở NN&MT Tỉnh Đồng Nai",
        "legal_document": "Cổng GIS Công khai Tỉnh Đồng Nai (SuDungDat/ThongTinQuyHoachSDD_Cache)",
        "official_url": "https://gis.dongnai.gov.vn/arcgis/rest/services/SuDungDat/ThongTinQuyHoachSDD_Cache/MapServer",
        "tile_url": (
            "https://gis.dongnai.gov.vn/arcgis/rest/services/SuDungDat/ThongTinQuyHoachSDD_Cache/MapServer/export"
            "?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&f=image"
        ),
        "bounds": [106.40, 11.30, 107.43, 12.30],
    }
}

_HTTP_HEADERS = {
    "User-Agent": "DiaChinhVN-Pro/2.1 (Vietnam Strict Official GIS Platform)",
    "Accept": "application/json",
}

# Sentinel-2 10m Land Cover (STRICTLY physical surface observation — NEVER a legal planning code!)
_SENTINEL2_SURFACE_VI: dict[int, tuple[str, str]] = {
    1: ("Mặt nước (Sông, hồ, kênh, biển)", "Ảnh vệ tinh Sentinel-2 10m ghi nhận bề mặt nước."),
    2: ("Thảm cây tán dày / Rừng / Vườn cây", "Ảnh vệ tinh Sentinel-2 10m ghi nhận thực vật thân gỗ tán dày."),
    4: ("Vùng ngập nước / Đầm phá / Thủy sản", "Ảnh vệ tinh Sentinel-2 10m ghi nhận vùng ngập nước."),
    5: ("Đất canh tác nông nghiệp (Lúa & Hoa màu)", "Ảnh vệ tinh Sentinel-2 10m ghi nhận vùng đang canh tác."),
    7: ("Khu vực có công trình xây dựng / Dân cư hiện hữu", "Ảnh vệ tinh Sentinel-2 10m ghi nhận bề mặt đã xây dựng."),
    8: ("Đất trống / Bề mặt san lấp", "Ảnh vệ tinh Sentinel-2 10m ghi nhận đất trống hoặc đang san lấp."),
    11: ("Cây bụi / Cỏ tự nhiên / Vườn thưa", "Ảnh vệ tinh Sentinel-2 10m ghi nhận cây bụi hoặc thảm cỏ."),
}


def _flip_latlng_coords(obj: Any) -> Any:
    """Normalize GeoServer EPSG:4326 [lat, lng] coordinates to RFC 7946 [lng, lat] for MapLibre."""
    if isinstance(obj, list):
        if len(obj) >= 2 and isinstance(obj[0], (int, float)) and isinstance(obj[1], (int, float)):
            a, b = float(obj[0]), float(obj[1])
            if 5.0 <= a <= 26.0 and 98.0 <= b <= 116.0:
                return [round(b, 7), round(a, 7)]
            return [round(a, 7), round(b, 7)]
        return [_flip_latlng_coords(item) for item in obj]
    return obj


def _normalize_geojson_geometry(geom: dict[str, Any] | None) -> dict[str, Any] | None:
    if not isinstance(geom, dict):
        return None
    gtype = geom.get("type")
    if gtype not in ("Polygon", "MultiPolygon"):
        return None
    return {"type": gtype, "coordinates": _flip_latlng_coords(geom.get("coordinates", []))}


def _is_in_hcm_geoserver_bounds(lat: float, lng: float) -> bool:
    return 10.35 <= lat <= 11.18 and 106.35 <= lng <= 107.02


async def _query_hcm_stnmt_geoserver(client: httpx.AsyncClient, lat: float, lng: float) -> dict[str, Any]:
    """
    LIVE OFFICIAL Source: Sở Tài nguyên & Môi trường TP.HCM GeoServer WMS GetFeatureInfo.
    Returns genuine official state planning code (`masdd`/`kyhieu`), Vietnamese label, area & MultiPolygon.
    """
    t0 = time.perf_counter()
    if not _is_in_hcm_geoserver_bounds(lat, lng):
        return {
            "source_id": "hcm_stnmt_geoserver",
            "source_name": "GeoServer Sở TN&MT TP.HCM (QHSDĐ 2020–2030)",
            "tier": "OFFICIAL_STATE_PUBLISHED",
            "status": "OUT_OF_COVERAGE",
            "latency_ms": 0.0,
            "land_code": None,
            "label_vi": "Ngoài phạm vi GeoServer Sở TN&MT TP.HCM",
            "detail_vi": "Chỉ áp dụng cho địa bàn TP.HCM cũ (Q1–Q12, TP. Thủ Đức, Bình Chánh, Củ Chi, Hóc Môn, Nhà Bè, Cần Giờ).",
            "official_url": "https://geodata-stnmt.tphcm.gov.vn",
            "matched_feature": None,
        }

    layers_to_try = [
        ("tnmt:Ranhthua_Quyhoach", "Sở TN&MT TP.HCM · Ranh thửa & Quy hoạch sử dụng đất"),
        ("tnmt:qhsdd2020", "Sở TN&MT TP.HCM · Quy hoạch sử dụng đất điều chỉnh"),
    ]
    if lat > 10.92 and lng < 106.66:
        layers_to_try.insert(0, ("thuthap20242025:quyhoachsddhuyen_cuchi_poly", "Sở TN&MT TP.HCM · QHSDĐ Củ Chi đến 2030"))
    elif lat < 10.72 and lng < 106.68:
        layers_to_try.insert(0, ("thuthap20242025:quyhoachsddhuyen_binhchanh_polygon", "Sở TN&MT TP.HCM · QHSDĐ Bình Chánh đến 2030"))
    elif lat < 10.70 and 106.68 <= lng <= 106.82:
        layers_to_try.insert(0, ("thuthap20242025:quyhoachsddhuyen_nhabe_poly", "Sở TN&MT TP.HCM · QHSDĐ Nhà Bè đến 2030"))
    elif lat < 10.65 and lng > 106.76:
        layers_to_try.insert(0, ("thuthap20242025:quyhoachsddhuyen_cangio_poly", "Sở TN&MT TP.HCM · QHSDĐ Cần Giờ đến 2030"))
    elif 10.82 <= lat <= 10.95 and 106.54 <= lng <= 106.66:
        layers_to_try.insert(0, ("thuthap20242025:quyhoachsddhuyen_hocmon_poly", "Sở TN&MT TP.HCM · QHSDĐ Hóc Môn đến 2030"))
    elif lng >= 106.72 and 10.74 <= lat <= 10.92:
        layers_to_try.insert(0, ("thuthap20242025:thanhphothuduc_kehoachsddhuyen2024_polygon", "Sở TN&MT TP.HCM · Kế hoạch SDĐ TP. Thủ Đức 2024"))

    async def _fetch_layer(layer_name: str, layer_title: str) -> dict[str, Any] | None:
        try:
            r = await client.get(
                HCM_GEOSERVER_OWS,
                params={
                    "service": "WMS",
                    "version": "1.1.1",
                    "request": "GetFeatureInfo",
                    "layers": layer_name,
                    "query_layers": layer_name,
                    "info_format": "application/json",
                    "srs": "EPSG:4326",
                    "bbox": f"{lng - 0.00035:.6f},{lat - 0.00035:.6f},{lng + 0.00035:.6f},{lat + 0.00035:.6f}",
                    "width": "101",
                    "height": "101",
                    "x": "50",
                    "y": "50",
                    "feature_count": "5",
                },
                headers=_HTTP_HEADERS,
                timeout=4.0,
            )
            if r.status_code != 200 or "json" not in r.headers.get("content-type", "").lower():
                return None
            data = r.json()
            for feat in data.get("features", []):
                props = feat.get("properties") or {}
                raw_code = (
                    props.get("masdd")
                    or props.get("kyhieu")
                    or props.get("maloaidat")
                    or props.get("mdsd")
                    or props.get("kh_loaidat")
                    or ""
                )
                code = str(raw_code).strip().upper()
                if not code or code == "NULL":
                    continue
                label = str(
                    props.get("tenloaidat")
                    or props.get("loaidat")
                    or props.get("mucdichsud")
                    or code
                ).strip()
                area = props.get("dientich") or props.get("shape_area")
                note = props.get("ghichu")
                return {
                    "layer_name": layer_name,
                    "layer_title": layer_title,
                    "land_code": code,
                    "label_vi": label,
                    "area_sqm": round(float(area), 2) if area else None,
                    "note": str(note).strip() if note else None,
                    "hex_color": props.get("color") or props.get("mamauhex"),
                    "geometry": _normalize_geojson_geometry(feat.get("geometry")),
                }
        except Exception:
            return None
        return None

    hits = await asyncio.gather(*(_fetch_layer(ln, lt) for ln, lt in layers_to_try[:3]), return_exceptions=True)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)

    valid = [h for h in hits if isinstance(h, dict)]
    if valid:
        best = valid[0]
        decoded = decode_land_use_code(best["land_code"])
        area_txt = f" · Diện tích ô QH: {best['area_sqm']:,.0f} m²" if best.get("area_sqm") else ""
        return {
            "source_id": "hcm_stnmt_geoserver",
            "source_name": best["layer_title"],
            "tier": "OFFICIAL_STATE_PUBLISHED",
            "status": "MATCHED",
            "latency_ms": elapsed_ms,
            "land_code": decoded["land_code"],
            "raw_land_code": best["land_code"],
            "label_vi": best["label_vi"],
            "detail_vi": f"Ký hiệu gốc Sở TN&MT: {best['land_code']} ({best['label_vi']}){area_txt}"
            + (f" · {best['note']}" if best.get("note") else ""),
            "official_url": "https://geodata-stnmt.tphcm.gov.vn",
            "legal_document": f"Cổng GeoServer Công khai Sở TN&MT TP.HCM ({best['layer_name']})",
            "source_agency": "Sở Tài nguyên & Môi trường TP. Hồ Chí Minh",
            "matched_feature": best,
        }

    return {
        "source_id": "hcm_stnmt_geoserver",
        "source_name": "GeoServer Sở TN&MT TP.HCM",
        "tier": "OFFICIAL_STATE_PUBLISHED",
        "status": "NO_COVERAGE",
        "latency_ms": elapsed_ms,
        "land_code": None,
        "label_vi": "Không khớp khoanh quy hoạch trên GeoServer Sở TN&MT TP.HCM",
        "detail_vi": "Tọa độ nằm ngoài ranh giới các lớp đã công khai GetFeatureInfo của Sở TN&MT TP.HCM.",
        "official_url": "https://geodata-stnmt.tphcm.gov.vn",
        "matched_feature": None,
    }


async def _query_nominatim_address(client: httpx.AsyncClient, lat: float, lng: float) -> dict[str, Any]:
    """Field-only context: reverse geocode real Vietnamese road name, house number & ward (NOT zoning!)."""
    t0 = time.perf_counter()
    try:
        r = await client.get(
            NOMINATIM_REVERSE_URL,
            params={
                "lat": f"{lat:.7f}",
                "lon": f"{lng:.7f}",
                "format": "jsonv2",
                "zoom": "18",
                "addressdetails": "1",
            },
            headers=_HTTP_HEADERS,
            timeout=2.5,
        )
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
        if r.status_code != 200:
            raise ValueError(f"HTTP {r.status_code}")
        data = r.json()
        addr = data.get("address") or {}
        return {
            "status": "MATCHED",
            "latency_ms": elapsed_ms,
            "road_name": addr.get("road") or addr.get("pedestrian") or addr.get("footway"),
            "house_number": addr.get("house_number"),
            "ward_name": addr.get("suburb") or addr.get("quarter") or addr.get("village") or addr.get("town"),
            "display_name": str(data.get("display_name") or "")[:200],
        }
    except Exception:
        return {
            "status": "UNAVAILABLE",
            "latency_ms": round((time.perf_counter() - t0) * 1000.0, 1),
            "road_name": None,
            "house_number": None,
            "ward_name": None,
            "display_name": "",
        }


async def _query_osm_nearby_streets(client: httpx.AsyncClient, lat: float, lng: float) -> dict[str, Any]:
    """Field-only context: exact distance to nearby named streets & real POIs (NEVER fake planning!)."""
    t0 = time.perf_counter()
    d_lat = 200.0 / 111_320.0
    d_lng = 200.0 / (111_320.0 * max(0.2, math.cos(math.radians(lat))))
    bbox_str = f"{lng - d_lng:.6f},{lat - d_lat:.6f},{lng + d_lng:.6f},{lat + d_lat:.6f}"
    try:
        r = await client.get(OSM_MAP_API_URL, params={"bbox": bbox_str}, headers=_HTTP_HEADERS, timeout=3.0)
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
        if r.status_code != 200 or "json" not in r.headers.get("content-type", "").lower():
            raise ValueError(f"HTTP {r.status_code}")
        raw = r.json()
    except Exception:
        return {
            "status": "UNAVAILABLE",
            "latency_ms": round((time.perf_counter() - t0) * 1000.0, 1),
            "nearest_road_name": None,
            "nearest_road_distance_m": None,
            "nearby_streets": [],
        }

    nodes: dict[int, tuple[float, float]] = {}
    for el in raw.get("elements", []):
        if el.get("type") == "node" and "lat" in el and "lon" in el:
            nodes[int(el["id"])] = (float(el["lon"]), float(el["lat"]))

    named_road_dists: dict[str, float] = {}
    for el in raw.get("elements", []):
        if el.get("type") != "way":
            continue
        tags = el.get("tags") or {}
        if not tags.get("highway"):
            continue
        rname = str(
            tags.get("name")
            or tags.get("official_name")
            or tags.get("alt_name")
            or tags.get("ref")
            or ""
        ).strip()
        if not rname:
            continue
        pts = [nodes[nid] for nid in el.get("nodes", []) if nid in nodes]
        if len(pts) < 2:
            continue
        dist_m = point_to_polyline_distance_m(lat, lng, pts)
        prev = named_road_dists.get(rname)
        if prev is None or dist_m < prev:
            named_road_dists[rname] = round(dist_m, 1)

    sorted_roads = sorted(named_road_dists.items(), key=lambda kv: kv[1])
    return {
        "status": "MATCHED" if sorted_roads else "NO_COVERAGE",
        "latency_ms": elapsed_ms,
        "nearest_road_name": sorted_roads[0][0] if sorted_roads else None,
        "nearest_road_distance_m": sorted_roads[0][1] if sorted_roads else None,
        "nearby_streets": [name for name, _ in sorted_roads[:10]],
    }


async def _query_sentinel2_surface_context(client: httpx.AsyncClient, lat: float, lng: float) -> dict[str, Any]:
    """Physical satellite surface observation ONLY (clearly marked NOT official zoning!)."""
    t0 = time.perf_counter()
    try:
        r = await client.get(
            SENTINEL2_IDENTIFY_URL,
            params={
                "geometry": f'{{"x":{lng:.7f},"y":{lat:.7f},"spatialReference":{{"wkid":4326}}}}',
                "geometryType": "esriGeometryPoint",
                "returnGeometry": "false",
                "returnCatalogItems": "false",
                "f": "json",
            },
            headers=_HTTP_HEADERS,
            timeout=2.6,
        )
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
        if r.status_code == 200:
            raw_val = str(r.json().get("value", "")).strip()
            cls_id = int(raw_val) if raw_val.isdigit() else 0
            if cls_id in _SENTINEL2_SURFACE_VI:
                label_vi, detail_vi = _SENTINEL2_SURFACE_VI[cls_id]
                return {
                    "status": "MATCHED",
                    "latency_ms": elapsed_ms,
                    "surface_label_vi": label_vi,
                    "detail_vi": detail_vi,
                }
    except Exception:
        pass
    return {
        "status": "UNAVAILABLE",
        "latency_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        "surface_label_vi": None,
        "detail_vi": "",
    }


async def lookup_multi_source_planning(
    *,
    lat: float,
    lng: float,
    province_code: str | None = None,
) -> dict[str, Any]:
    """
    Strict Zero-Hallucination Official Planning Lookup across all 34 provinces of Vietnam:
    - Returns official `primary_zone` ONLY from verified State DB (`QĐ-...`) or live `.gov.vn` GeoServer.
    - NEVER fabricates TT08 planning codes from OSM or Sentinel-2!
    - Always enriches `road_name`, `road_distance_m`, `ward_name`, `nearby_streets` & `field_context`.
    """
    t0 = time.perf_counter()
    province = get_province_by_code(province_code) if province_code else detect_province_for_point(lat, lng)

    grid_lat = round(lat * 5000) / 5000.0
    grid_lng = round(lng * 5000) / 5000.0
    cache_key = f"official_plan:v3:{fast_planning_index._version}:{province.province_code}:{grid_lat:.4f}:{grid_lng:.4f}"
    cached, hit = spatial_cache.get_or_compute(cache_key, 600, lambda: None)
    if hit and cached is not None:
        return {
            **cached,
            "cache": "HIT_RAM",
            "latency_ms": round((time.perf_counter() - t0) * 1000.0, 2),
        }

    # Official Source 1: Verified Admin DB in RAM O(1) (< 0.1ms)
    local_ram = fast_planning_index.lookup_point(lat=lat, lng=lng, province_code=province.province_code)
    s1_entry = {
        "source_id": "official_db_ram",
        "source_name": "Kho Quyết định Quy hoạch UBND (RAM O(1))",
        "tier": "OFFICIAL_STATE_PUBLISHED",
        "status": "MATCHED" if local_ram["is_official_public_data"] else "NO_COVERAGE",
        "latency_ms": local_ram["latency_ms"],
        "land_code": local_ram["primary_zone"]["land_use"]["land_code"] if local_ram["primary_zone"] else None,
        "label_vi": local_ram["primary_zone"]["zone_name"] if local_ram["primary_zone"] else "Chưa nạp đa giác QĐ tỉnh tại tọa độ này",
        "detail_vi": (
            local_ram["primary_zone"]["legal_document"]
            if local_ram["primary_zone"]
            else "Kiểm tra tiếp Cổng GeoServer Nhà nước công khai."
        ),
        "official_url": province.official_portal_url,
    }

    # Query Official Live Government GeoServer + Real Street/Field Context in parallel
    async with httpx.AsyncClient(follow_redirects=True, verify=False) as client:
        hcm_res, nom_res, osm_road_res, s2_res = await asyncio.gather(
            _query_hcm_stnmt_geoserver(client, lat, lng),
            _query_nominatim_address(client, lat, lng),
            _query_osm_nearby_streets(client, lat, lng),
            _query_sentinel2_surface_context(client, lat, lng),
        )

    gov_overlay = OFFICIAL_GOV_RASTER_OVERLAYS.get(province.province_code)
    s_dongnai_entry = (
        {
            "source_id": "dongnai_gov_arcgis",
            "source_name": gov_overlay["name"],
            "tier": "OFFICIAL_STATE_PUBLISHED",
            "status": "PARTIAL",
            "latency_ms": 0.0,
            "land_code": None,
            "label_vi": "Lớp ảnh bản đồ quy hoạch chính thức gis.dongnai.gov.vn đang bật trên bản đồ",
            "detail_vi": gov_overlay["legal_document"],
            "official_url": gov_overlay["official_url"],
        }
        if gov_overlay
        else None
    )

    sources_checked: list[dict[str, Any]] = [
        s1_entry,
        {k: v for k, v in hcm_res.items() if k != "matched_feature"},
    ]
    if s_dongnai_entry:
        sources_checked.append(s_dongnai_entry)

    # Resolve exact real street name + nearby streets for location context
    osm_road = osm_road_res.get("nearest_road_name")
    osm_road_dist = osm_road_res.get("nearest_road_distance_m")
    nom_road = nom_res.get("road_name")
    resolved_road_name = (
        osm_road
        if (osm_road and osm_road_dist is not None and osm_road_dist <= 100.0)
        else (nom_road or osm_road)
    )
    resolved_road_dist = osm_road_dist if (resolved_road_name and resolved_road_name == osm_road) else None
    resolved_ward_name = nom_res.get("ward_name")
    nearby_streets_merged: list[str] = []
    for cand in [resolved_road_name, nom_road, *(osm_road_res.get("nearby_streets") or [])]:
        if cand and cand not in nearby_streets_merged:
            nearby_streets_merged.append(cand)
    nearby_streets_merged = nearby_streets_merged[:10]

    field_context = {
        "is_official_planning": False,
        "notice_vi": "Thông tin hiện trạng thực địa bên dưới chỉ phục vụ định vị — KHÔNG PHẢI quy hoạch sử dụng đất Nhà nước.",
        "road_name": resolved_road_name,
        "road_distance_m": resolved_road_dist,
        "house_number": nom_res.get("house_number"),
        "ward_name": resolved_ward_name,
        "address_display": nom_res.get("display_name") or None,
        "satellite_surface_vi": s2_res.get("surface_label_vi"),
    }

    # ------------------------------------------------------------------
    # STRICT ZERO-HALLUCINATION AUTHORITY CHECK (NO FAKE ZONING EVER!)
    # ------------------------------------------------------------------
    primary_zone: dict[str, Any] | None = None
    matched_geojson: dict[str, Any] | None = None
    is_official_public_data = False
    alert_level = "UNPUBLISHED_ALERT"
    alert_headline_vi = f"CHƯA CÓ DỮ LIỆU QUY HOẠCH CHÍNH THỨC — KHÔNG TỰ CHẾ ({province.short_name})"
    unpublished_alert = local_ram["unpublished_alert"]

    # Priority 1: Verified Official Admin DB Polygon
    if local_ram["is_official_public_data"] and local_ram["primary_zone"]:
        primary_zone = local_ram["primary_zone"]
        is_official_public_data = True
        alert_level = local_ram["alert_level"]
        alert_headline_vi = local_ram["alert_headline_vi"]
        unpublished_alert = None

    # Priority 2: LIVE OFFICIAL Sở TN&MT TP.HCM GeoServer!
    elif hcm_res["status"] == "MATCHED" and hcm_res.get("matched_feature"):
        feat = hcm_res["matched_feature"]
        decoded = decode_land_use_code(feat["land_code"])
        matched_geojson = feat.get("geometry")
        is_official_public_data = True
        is_acq = bool(decoded["is_public_acquisition"])
        alert_level = "ACQUISITION_RISK_ALERT" if is_acq else "OFFICIAL_VERIFIED"
        alert_headline_vi = (
            f"BÁO ĐỘNG ĐẤT CÔNG / THU HỒI (Sở TN&MT TP.HCM): {decoded['land_code']} — {feat['label_vi']}"
            if is_acq
            else f"QUY HOẠCH CHÍNH THỨC (Sở TN&MT TP.HCM): {decoded['land_code']} — {feat['label_vi']}"
        )
        primary_zone = {
            "zoning_id": f"hcm-wms-{feat['layer_name']}",
            "zone_name": f"{feat['label_vi']}" + (f" ({feat['area_sqm']:,.0f} m²)" if feat.get("area_sqm") else ""),
            "planning_period": "QHSDĐ 2020–2030 (Sở TN&MT TP.HCM)",
            "plan_scale": "1/2000 – Ranh thửa",
            "land_use": decoded,
            "source_agency": hcm_res["source_agency"],
            "legal_document": hcm_res["legal_document"],
            "effective_date": "2024-2030",
            "official_url": hcm_res["official_url"],
        }
        unpublished_alert = None

    # Otherwise: STRICTLY DO NOT FABRICATE ZONING!
    else:
        location_note = (
            f"tại {resolved_road_name}" + (f", {resolved_ward_name}" if resolved_ward_name else "")
            if resolved_road_name
            else f"tại tọa độ VN-2000 ({local_ram['vn2000']['x_northing']:.1f}, {local_ram['vn2000']['y_easting']:.1f})"
        )
        unpublished_alert = {
            "is_alert": True,
            "alert_code": "NO_OFFICIAL_STATE_PLANNING_API",
            "severity": "HIGH_WARNING",
            "title_vi": "CHƯA CÓ DỮ LIỆU QUY HOẠCH CHÍNH THỨC — HỆ THỐNG TUYỆT ĐỐI KHÔNG TỰ CHẾ",
            "summary_vi": (
                f"Hệ thống không ghi nhận đồ án quy hoạch công khai dạng API/Vector của Nhà nước {location_note} "
                f"({province.name_vi}). Để đảm bảo chuẩn xác pháp lý, DiaChinhVN Pro KHÔNG tự suy đoán hay tô màu "
                "quy hoạch giả từ dữ liệu hiện trạng OSM/vệ tinh."
            ),
            "possible_reasons_vi": [
                f"{province.name_vi} hiện chỉ công bố đồ án quy hoạch trên cổng web riêng, chưa mở API truy vấn tọa độ công khai.",
                "Bạn có thể mở trực tiếp Cổng Quy hoạch chính thức của tỉnh hoặc nạp file GeoJSON / WMS quy hoạch gốc từ UBND tỉnh vào bản đồ.",
                "Mọi quyết định mua bán / xây dựng cần đối chiếu trích lục quy hoạch gốc tại Văn phòng Đăng ký đất đai.",
            ],
            "recommended_actions": [
                {"label": f"Mở Cổng Quy hoạch {province.short_name}", "url": province.official_portal_url},
                {"label": "Cổng Quy hoạch Quốc gia (Bộ Xây dựng)", "url": province.national_portal_url},
            ],
        }

    matched_source_count = sum(1 for s in sources_checked if s["status"] == "MATCHED")
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    result = {
        "lookup_mode": "STRICT_OFFICIAL_GOVERNMENT_ONLY",
        "cache": "MISS_LIVE",
        "latency_ms": elapsed_ms,
        "index_version": fast_planning_index._version,
        "province_code": province.province_code,
        "province_name": province.name_vi,
        "road_name": resolved_road_name,
        "road_distance_m": resolved_road_dist,
        "ward_name": resolved_ward_name,
        "nearby_streets": nearby_streets_merged,
        "field_context": field_context,
        "wgs84": local_ram["wgs84"],
        "vn2000": local_ram["vn2000"],
        "spatial_index": local_ram["spatial_index"],
        "is_official_public_data": is_official_public_data,
        "alert_level": alert_level,
        "alert_headline_vi": alert_headline_vi,
        "primary_zone": primary_zone,
        "all_matched_zones": local_ram["all_matched_zones"],
        "matched_geojson": matched_geojson,
        # STRICT ZERO-HALLUCINATION: NEVER return OSM shapes as fake surrounding planning zones!
        "surrounding_zones": [],
        "official_raster_overlay": gov_overlay,
        "sources_checked": sources_checked,
        "matched_source_count": matched_source_count,
        "total_sources_checked": len(sources_checked),
        "unpublished_alert": unpublished_alert,
        "official_portal_url": province.official_portal_url,
        "national_portal_url": province.national_portal_url,
        "available_sources": local_ram["available_sources"],
    }

    spatial_cache.invalidate_prefix(cache_key)
    spatial_cache.get_or_compute(cache_key, 600, lambda: result)
    return result


def _ring_area_sqm_and_label(ring: list[list[float]]) -> tuple[float, list[float]]:
    """Compute approximate planar area (m²) & optimal Polylabel visual center [lng, lat]."""
    if len(ring) < 3:
        return 0.0, [ring[0][0], ring[0][1]] if ring else [0.0, 0.0]
    lats = [p[1] for p in ring]
    lngs = [p[0] for p in ring]
    c_lat = sum(lats) / len(lats)
    cos_lat = max(0.2, math.cos(math.radians(c_lat)))
    m_lat = 111_132.92
    m_lng = 111_319.49 * cos_lat
    pts_m = [(p[0] * m_lng, p[1] * m_lat) for p in ring]
    shoelace = 0.0
    for i in range(len(pts_m)):
        x1, y1 = pts_m[i]
        x2, y2 = pts_m[(i + 1) % len(pts_m)]
        shoelace += x1 * y2 - x2 * y1
    area_sqm = round(abs(shoelace) * 0.5, 1)

    try:
        poly_x, poly_y, _ = compute_polylabel(pts_m, precision=1.5)
        label_pt = [round(poly_x / m_lng, 6), round(poly_y / m_lat, 6)]
    except Exception:
        label_pt = [round(sum(lngs) / len(lngs), 6), round(c_lat, 6)]
    return area_sqm, label_pt


def _extract_outer_ring(geom: dict[str, Any] | None) -> list[list[float]] | None:
    if not isinstance(geom, dict):
        return None
    gtype = geom.get("type")
    coords = geom.get("coordinates") or []
    if gtype == "Polygon" and coords and isinstance(coords[0], list) and len(coords[0]) >= 3:
        return coords[0]
    if gtype == "MultiPolygon" and coords and coords[0] and isinstance(coords[0][0], list) and len(coords[0][0]) >= 3:
        return coords[0][0]
    return None


async def fetch_viewport_planning_zones(
    *,
    lat: float,
    lng: float,
    province_code: str | None = None,
    radius_m: int = 420,
    zoom: int = 16,
) -> dict[str, Any]:
    """
    STRICT ZERO-HALLUCINATION Viewport Official Planning Loader.

    Returns ONLY 100% VERIFIED OFFICIAL GOVERNMENT PLANNING POLYGONS & OFFICIAL `.gov.vn` RASTER OVERLAYS:
    1. Official Verified DB `zoning_polygons` (imported with Decision No. `QĐ-.../QĐ-UBND`).
    2. Live Official Sở TN&MT TP.HCM GeoServer MultiPolygons (9-point 3x3 cross-grid sample across viewport).
    3. Verified Live Official `.gov.vn` Raster Planning Overlay metadata (e.g., `gis.dongnai.gov.vn`).

    NEVER paints OSM buildings/landuse or Sentinel-2 guesses as fake Thông tư 08/2024 planning polygons!
    """
    t0 = time.perf_counter()
    province = get_province_by_code(province_code) if province_code else detect_province_for_point(lat, lng)
    eff_r = max(180, min(480, int(radius_m)))

    gx = round(lng * 700) / 700.0
    gy = round(lat * 700) / 700.0
    cache_key = f"vp_official_plan:v3:{fast_planning_index._version}:{province.province_code}:{gy:.4f}:{gx:.4f}:{eff_r}"
    cached, hit = spatial_cache.get_or_compute(cache_key, 900, lambda: None)
    if hit and cached is not None:
        return {**cached, "cache": "HIT_RAM", "latency_ms": round((time.perf_counter() - t0) * 1000.0, 2)}

    d_lat = eff_r / 111_320.0
    d_lng = eff_r / (111_320.0 * max(0.2, math.cos(math.radians(lat))))
    min_lng, min_lat, max_lng, max_lat = lng - d_lng, lat - d_lat, lng + d_lng, lat + d_lat

    zones_out: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    # 1. Local Official Verified DB polygons intersecting viewport
    fast_planning_index._ensure_built()
    for z in fast_planning_index._zones_by_province.get(province.province_code, []):
        zb = z["bbox"]
        if zb[2] < min_lng or zb[0] > max_lng or zb[3] < min_lat or zb[1] > max_lat:
            continue
        decoded = decode_land_use_code(z["land_code"])
        ring = z["wgs84_ring"]
        area_sqm, label_pt = _ring_area_sqm_and_label(ring)
        zid = f"db-{z['zoning_id']}"
        seen_ids.add(zid)
        zones_out.append({
            "zone_id": zid,
            "land_code": decoded["land_code"],
            "land_name_vi": decoded["name_vi"],
            "short_meaning": decoded["short_meaning"],
            "zone_name": z["zone_name"],
            "hex_color": decoded["hex_color"],
            "is_public_acquisition": decoded["is_public_acquisition"],
            "is_official_state": True,
            "source_label": z["legal_document"],
            "area_sqm": z.get("area_sqm") or area_sqm,
            "label_point": label_pt,
            "geometry": {"type": "Polygon", "coordinates": [ring]},
        })

    # 2. Live Official Sở TN&MT TP.HCM GeoServer 3x3 grid sampling (ONLY inside HCM official bounds)
    if _is_in_hcm_geoserver_bounds(lat, lng):
        sample_pts = [
            (lat, lng),
            (lat + d_lat * 0.45, lng),
            (lat - d_lat * 0.45, lng),
            (lat, lng + d_lng * 0.45),
            (lat, lng - d_lng * 0.45),
            (lat + d_lat * 0.45, lng + d_lng * 0.45),
            (lat + d_lat * 0.45, lng - d_lng * 0.45),
            (lat - d_lat * 0.45, lng + d_lng * 0.45),
            (lat - d_lat * 0.45, lng - d_lng * 0.45),
        ]
        async with httpx.AsyncClient(follow_redirects=True, verify=False) as client:
            gathered = await asyncio.gather(
                *(_query_hcm_stnmt_geoserver(client, slat, slng) for slat, slng in sample_pts),
                return_exceptions=True,
            )

        for hs in gathered:
            if not isinstance(hs, dict) or hs.get("status") != "MATCHED":
                continue
            feat = hs.get("matched_feature") or {}
            geom = feat.get("geometry")
            outer = _extract_outer_ring(geom)
            if not geom or not outer:
                continue
            decoded = decode_land_use_code(feat["land_code"])
            area_sqm, label_pt = _ring_area_sqm_and_label(outer)
            dedup_key = f"hcm-{decoded['land_code']}-{label_pt[0]:.4f}-{label_pt[1]:.4f}"
            if dedup_key in seen_ids:
                continue
            seen_ids.add(dedup_key)
            zones_out.append({
                "zone_id": dedup_key,
                "land_code": decoded["land_code"],
                "land_name_vi": decoded["name_vi"],
                "short_meaning": decoded["short_meaning"],
                "zone_name": feat.get("label_vi") or decoded["name_vi"],
                "hex_color": decoded["hex_color"],
                "is_public_acquisition": decoded["is_public_acquisition"],
                "is_official_state": True,
                "source_label": hs.get("source_name") or "Sở TN&MT TP.HCM",
                "area_sqm": feat.get("area_sqm") or area_sqm,
                "label_point": label_pt,
                "geometry": geom,
            })

    gov_overlay = OFFICIAL_GOV_RASTER_OVERLAYS.get(province.province_code)

    legend_map: dict[str, dict[str, Any]] = {}
    for z in zones_out:
        c = z["land_code"]
        entry = legend_map.setdefault(
            c,
            {
                "land_code": c,
                "name_vi": z["land_name_vi"],
                "hex_color": z["hex_color"],
                "is_public_acquisition": z["is_public_acquisition"],
                "count": 0,
            },
        )
        entry["count"] += 1

    legend_codes = sorted(
        legend_map.values(),
        key=lambda item: (0 if item["is_public_acquisition"] else 1, -item["count"]),
    )

    has_official = len(zones_out) > 0 or gov_overlay is not None
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    payload = {
        "province_code": province.province_code,
        "province_name": province.name_vi,
        "center": {"lat": round(lat, 6), "lng": round(lng, 6)},
        "radius_m": eff_r,
        "has_official_coverage": has_official,
        "zone_count": len(zones_out),
        "official_zone_count": len(zones_out),
        "zones": zones_out,
        "official_raster_overlay": gov_overlay,
        "legend_codes": legend_codes,
        "official_portal_url": province.official_portal_url,
        "no_official_notice_vi": (
            None
            if has_official
            else (
                f"Chưa có lớp bản đồ quy hoạch công khai dạng API/Vector của Nhà nước tại vùng này ({province.short_name}). "
                "Hệ thống tuyệt đối KHÔNG tự chế màu quy hoạch từ OSM/vệ tinh."
            )
        ),
        "cache": "MISS_LIVE",
        "latency_ms": elapsed_ms,
    }

    spatial_cache.invalidate_prefix(cache_key)
    spatial_cache.get_or_compute(cache_key, 900, lambda: payload)
    return payload
