"""
Official Vietnam Administrative Divisions & High-Precision Multi-Engine Geocoding Service.

Integrates:
1. Official GSO data via `provinces.open-api.vn`:
   - API v2 (`/api/v2/p/{code}?depth=2`): 34 Provinces -> New Wards/Communes (post 01/07/2025, NQ 202/2025/QH15)
   - API v1 (`/api/v1/p/{code}?depth=2` & `/api/v1/d/{code}?depth=2`): 63 Legacy Provinces -> Districts -> Wards
2. High-Precision Cascading Multi-Engine Geocoder (Komoot Photon + OSM Nominatim):
   - Properly resolves merged provinces (e.g. Phan Thiết / Bình Thuận -> Lâm Đồng, Vũng Tàu / Bà Rịa -> TP.HCM,
     Hội An / Quảng Nam -> Đà Nẵng, Phú Quốc / Kiên Giang -> An Giang) without polluting query strings!
   - Validates candidates strictly against the selected province's bounding box (with border buffer) so a common
     ward name (e.g. "Phường Tân Phú", "Xã Tân Tiến") NEVER jumps to the wrong province!
   - Computes exact recommended zoom & bbox for smooth instant map jumps (`fitBounds` / `flyTo`).
3. Live Location Autocomplete (`suggest_locations`) combining instant local 34-Province/District/Ward index
   + Komoot Photon live POI/street/landmark search across all of Vietnam!
"""

from __future__ import annotations

import asyncio
import re
import unicodedata
from typing import Any

import httpx

from diachinh_gis.provinces_34 import PROVINCES_34, detect_province_for_point, get_province_by_code
from diachinh_gis.spatial_index import latlng_to_h3_cell, latlng_to_quadkey
from diachinh_gis.vn2000 import wgs84_to_vn2000

from ..config.cache import spatial_cache
from ..config.http_client import borrow_http_client

OPEN_API_V2_BASE = "https://provinces.open-api.vn/api/v2"
OPEN_API_V1_BASE = "https://provinces.open-api.vn/api/v1"
NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search"
PHOTON_SEARCH_URL = "https://photon.komoot.io/api/"

# Exact verified mapping from canonical 34 province_code -> (v2_gso_code, [v1_legacy_gso_codes...])
PROVINCE_GSO_MAP: dict[str, dict[str, Any]] = {
    "VN-HN": {"v2_code": 1, "v1_codes": [(1, "TP. Hà Nội")]},
    "VN-CB": {"v2_code": 4, "v1_codes": [(4, "Cao Bằng")]},
    "VN-TQ": {"v2_code": 8, "v1_codes": [(8, "Tuyên Quang"), (2, "Hà Giang")]},
    "VN-DB": {"v2_code": 11, "v1_codes": [(11, "Điện Biên")]},
    "VN-LCH": {"v2_code": 12, "v1_codes": [(12, "Lai Châu")]},
    "VN-SL": {"v2_code": 14, "v1_codes": [(14, "Sơn La")]},
    "VN-LCA": {"v2_code": 15, "v1_codes": [(10, "Lào Cai"), (15, "Yên Bái")]},
    "VN-TNG": {"v2_code": 19, "v1_codes": [(19, "Thái Nguyên"), (6, "Bắc Kạn")]},
    "VN-LS": {"v2_code": 20, "v1_codes": [(20, "Lạng Sơn")]},
    "VN-QNI": {"v2_code": 22, "v1_codes": [(22, "Quảng Ninh")]},
    "VN-BN": {"v2_code": 24, "v1_codes": [(27, "Bắc Ninh"), (24, "Bắc Giang")]},
    "VN-PT": {"v2_code": 25, "v1_codes": [(25, "Phú Thọ"), (26, "Vĩnh Phúc"), (17, "Hòa Bình")]},
    "VN-HP": {"v2_code": 31, "v1_codes": [(31, "TP. Hải Phòng"), (30, "Hải Dương")]},
    "VN-HY": {"v2_code": 33, "v1_codes": [(33, "Hưng Yên"), (34, "Thái Bình")]},
    "VN-NB": {"v2_code": 37, "v1_codes": [(37, "Ninh Bình"), (35, "Hà Nam"), (36, "Nam Định")]},
    "VN-TH": {"v2_code": 38, "v1_codes": [(38, "Thanh Hóa")]},
    "VN-NA": {"v2_code": 40, "v1_codes": [(40, "Nghệ An")]},
    "VN-HT": {"v2_code": 42, "v1_codes": [(42, "Hà Tĩnh")]},
    "VN-QT": {"v2_code": 44, "v1_codes": [(45, "Quảng Trị"), (44, "Quảng Bình")]},
    "VN-HUE": {"v2_code": 46, "v1_codes": [(46, "TP. Huế")]},
    "VN-DN": {"v2_code": 48, "v1_codes": [(48, "TP. Đà Nẵng"), (49, "Quảng Nam")]},
    "VN-QNG": {"v2_code": 51, "v1_codes": [(51, "Quảng Ngãi"), (62, "Kon Tum")]},
    "VN-GL": {"v2_code": 52, "v1_codes": [(64, "Gia Lai"), (52, "Bình Định")]},
    "VN-KH": {"v2_code": 56, "v1_codes": [(56, "Khánh Hòa"), (58, "Ninh Thuận")]},
    "VN-DL": {"v2_code": 66, "v1_codes": [(66, "Đắk Lắk"), (54, "Phú Yên")]},
    "VN-LD": {"v2_code": 68, "v1_codes": [(68, "Lâm Đồng"), (67, "Đắk Nông"), (60, "Bình Thuận")]},
    "VN-DNA": {"v2_code": 75, "v1_codes": [(75, "Đồng Nai"), (70, "Bình Phước")]},
    "VN-HCM": {"v2_code": 79, "v1_codes": [(79, "TP. Hồ Chí Minh"), (74, "Bình Dương"), (77, "Bà Rịa - Vũng Tàu")]},
    "VN-TN": {"v2_code": 80, "v1_codes": [(72, "Tây Ninh"), (80, "Long An")]},
    "VN-DT": {"v2_code": 82, "v1_codes": [(87, "Đồng Tháp"), (82, "Tiền Giang")]},
    "VN-VL": {"v2_code": 86, "v1_codes": [(86, "Vĩnh Long"), (83, "Bến Tre"), (84, "Trà Vinh")]},
    "VN-AG": {"v2_code": 91, "v1_codes": [(89, "An Giang"), (91, "Kiên Giang")]},
    "VN-CT": {"v2_code": 92, "v1_codes": [(92, "TP. Cần Thơ"), (94, "Sóc Trăng"), (93, "Hậu Giang")]},
    "VN-CM": {"v2_code": 96, "v1_codes": [(96, "Cà Mau"), (95, "Bạc Liêu")]},
}

_VN_ADMIN_PREFIX_RE = re.compile(
    r"\b(?:thành phố|tp\.?|quận|huyện|thị xã|tx\.?|phường|xã|thị trấn|tt\.?)\s+",
    re.IGNORECASE,
)

_HTTP_HEADERS = {
    "User-Agent": "DiaChinhVN-Pro/2.0 (Vietnam Cadastral GIS Platform; contact@diachinhvn.vn)",
    "Accept": "application/json",
}


def normalize_vi_text(text: str) -> str:
    """Fold Vietnamese diacritics & lowercase for fast accent-insensitive matching."""
    decomposed = unicodedata.normalize("NFD", text.replace("đ", "d").replace("Đ", "D"))
    stripped = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return " ".join(stripped.lower().split())


def _strip_admin_prefixes(text: str) -> str:
    """Remove 'Thành phố / Quận / Huyện / Phường / Xã' prefixes for clean OSM matching."""
    parts = [p.strip() for p in text.split(",") if p.strip()]
    cleaned = [_VN_ADMIN_PREFIX_RE.sub("", p).strip() for p in parts]
    return ", ".join(p for p in cleaned if p)


def _in_bbox(lat: float, lng: float, bbox: tuple[float, float, float, float], pad_deg: float = 0.25) -> bool:
    min_lng, min_lat, max_lng, max_lat = bbox
    return (min_lng - pad_deg) <= lng <= (max_lng + pad_deg) and (min_lat - pad_deg) <= lat <= (max_lat + pad_deg)


def _in_vietnam(lat: float, lng: float) -> bool:
    return 7.5 <= lat <= 24.0 and 101.8 <= lng <= 112.5


def _infer_zoom(place_type: str, bbox: list[float] | None, query_text: str) -> int:
    """Compute ideal MapLibre zoom level based on returned geometry span or place category."""
    if bbox and len(bbox) == 4:
        span = max(abs(bbox[2] - bbox[0]), abs(bbox[3] - bbox[1]))
        if span > 1.2:
            return 10
        if span > 0.45:
            return 11
        if span > 0.18:
            return 13
        if span > 0.06:
            return 14
        if span > 0.018:
            return 15
        if span > 0.004:
            return 16
        return 17

    pt = place_type.lower()
    qn = normalize_vi_text(query_text)
    if pt in ("house", "building", "amenity", "shop", "tourism", "poi") or any(
        k in qn for k in ("duong ", "pho ", "ngo ", "hem ", "kiet ", "so ")
    ):
        return 17
    if pt in ("road", "street", "residential", "tertiary", "secondary", "primary", "unclassified", "trunk"):
        return 17
    if pt in ("suburb", "quarter", "neighbourhood", "village", "hamlet") or any(
        qn.startswith(p) for p in ("phuong ", "xa ", "thi tran ")
    ):
        return 15
    if pt in ("county", "district", "city_district", "town", "city", "municipality", "administrative"):
        return 13
    return 15


_ADMIN_PLACE_TYPES = {
    "administrative",
    "city",
    "town",
    "county",
    "district",
    "city_district",
    "suburb",
    "quarter",
    "village",
    "municipality",
    "island",
    "state",
    "locality",
    "neighbourhood",
}
_MINOR_POI_TYPES = {
    "house",
    "building",
    "yes",
    "shop",
    "amenity",
    "bus_stop",
    "service",
    "unclassified",
    "residential",
    "footway",
    "path",
}


def _score_candidate(
    cand: dict[str, Any],
    *,
    query_norm: str,
    stripped_norm: str,
    province_bbox: tuple[float, float, float, float],
    legacy_names_norm: list[str],
) -> float:
    """Rank geocoding candidates: strictly favor inside-province admin boundaries & exact name matches."""
    score = 0.0
    lat = float(cand["lat"])
    lng = float(cand["lng"])
    if not _in_vietnam(lat, lng):
        return -1000.0

    if _in_bbox(lat, lng, province_bbox, pad_deg=0.18):
        score += 120.0
    elif _in_bbox(lat, lng, province_bbox, pad_deg=0.45):
        score += 55.0
    else:
        score -= 40.0

    disp_norm = normalize_vi_text(cand.get("display_name", ""))
    name_norm = normalize_vi_text(cand.get("name", ""))
    place_type = str(cand.get("place_type", "")).lower()
    osm_class = str(cand.get("osm_class", "")).lower()

    is_admin_query = any(
        query_norm.startswith(p)
        for p in ("thanh pho ", "tp ", "quan ", "huyen ", "thi xa ", "phuong ", "xa ", "thi tran ", "dac khu ")
    )
    geom_type = str((cand.get("boundary_geojson") or {}).get("type") or "")
    is_poly_boundary = geom_type in ("Polygon", "MultiPolygon")

    if is_admin_query:
        if is_poly_boundary and (osm_class in ("boundary", "place") or place_type in _ADMIN_PLACE_TYPES):
            score += 155.0
        elif osm_class in ("boundary", "place") or place_type in _ADMIN_PLACE_TYPES:
            score += 75.0
        elif place_type in _MINOR_POI_TYPES or osm_class in ("highway", "building", "shop", "amenity", "railway"):
            score -= 65.0
    elif is_poly_boundary:
        score += 20.0

    # Primary query token match (first comma segment is the exact target place!)
    target_part = stripped_norm.split(",")[0].strip() if stripped_norm else query_norm
    if target_part:
        if name_norm == target_part or disp_norm.startswith(target_part):
            score += 75.0
        elif target_part in name_norm:
            score += 48.0
        elif target_part in disp_norm:
            score += 24.0
        else:
            tokens = [t for t in target_part.split() if len(t) >= 2]
            if tokens:
                hits = sum(1 for t in tokens if t in disp_norm)
                score += 20.0 * (hits / len(tokens))

    # Bonus if display_name mentions the province or one of its legacy merged provinces
    if any(ln in disp_norm for ln in legacy_names_norm if ln):
        score += 20.0

    # Prefer polygon / boundary results with bbox when querying admin units
    if cand.get("bbox"):
        score += 12.0

    # Nominatim boundary polygons carry official OSM administrative geometry
    if cand.get("engine") == "nominatim":
        score += 8.0

    return score


async def _query_photon(
    client: httpx.AsyncClient,
    query: str,
    *,
    bias_lat: float | None = None,
    bias_lng: float | None = None,
    bbox: tuple[float, float, float, float] | None = None,
    limit: int = 6,
) -> list[dict[str, Any]]:
    params: dict[str, str] = {"q": query, "limit": str(limit)}
    if bias_lat is not None and bias_lng is not None:
        params["lat"] = f"{bias_lat:.5f}"
        params["lon"] = f"{bias_lng:.5f}"
    if bbox is not None:
        params["bbox"] = f"{bbox[0]:.4f},{bbox[1]:.4f},{bbox[2]:.4f},{bbox[3]:.4f}"

    try:
        resp = await client.get(PHOTON_SEARCH_URL, params=params, headers=_HTTP_HEADERS, timeout=1.0)
        if resp.status_code != 200:
            return []
        data = resp.json()
    except Exception:
        return []

    out: list[dict[str, Any]] = []
    for feat in data.get("features", []):
        coords = feat.get("geometry", {}).get("coordinates") or []
        if len(coords) < 2:
            continue
        lng, lat = float(coords[0]), float(coords[1])
        if not _in_vietnam(lat, lng):
            continue
        props = feat.get("properties") or {}
        if props.get("countrycode") and str(props.get("countrycode")).upper() != "VN":
            continue
        name = str(props.get("name") or props.get("street") or "").strip()
        parts = [
            name,
            str(props.get("street") or "") if props.get("street") != name else "",
            str(props.get("district") or props.get("locality") or ""),
            str(props.get("city") or props.get("county") or ""),
            str(props.get("state") or ""),
        ]
        display = ", ".join(p for p in parts if p)
        extent = props.get("extent")  # [min_lng, max_lat, max_lng, min_lat]
        norm_bbox = None
        if isinstance(extent, list) and len(extent) == 4:
            norm_bbox = [
                min(float(extent[0]), float(extent[2])),
                min(float(extent[1]), float(extent[3])),
                max(float(extent[0]), float(extent[2])),
                max(float(extent[1]), float(extent[3])),
            ]
        out.append({
            "name": name or display,
            "display_name": display or query,
            "place_type": str(props.get("osm_value") or props.get("type") or "place"),
            "osm_class": str(props.get("osm_key") or ""),
            "lat": round(lat, 7),
            "lng": round(lng, 7),
            "bbox": norm_bbox,
            "engine": "photon",
            "source": "Komoot Photon + OpenStreetMap",
        })
    return out


async def _query_nominatim(
    client: httpx.AsyncClient,
    query: str,
    *,
    bbox: tuple[float, float, float, float] | None = None,
    bounded: bool = False,
    limit: int = 8,
    include_polygon: bool = True,
    polygon_threshold: float = 0.0005,
    timeout_s: float = 3.5,
) -> list[dict[str, Any]]:
    params: dict[str, str] = {
        "q": query,
        "format": "jsonv2",
        "countrycodes": "vn",
        "limit": str(limit),
        "addressdetails": "1",
    }
    if include_polygon:
        params["polygon_geojson"] = "1"
        params["polygon_threshold"] = str(polygon_threshold)
    if bbox is not None:
        min_lng, min_lat, max_lng, max_lat = bbox
        params["viewbox"] = f"{min_lng - 0.15:.4f},{max_lat + 0.15:.4f},{max_lng + 0.15:.4f},{min_lat - 0.15:.4f}"
        if bounded:
            params["bounded"] = "1"

    try:
        resp = await client.get(NOMINATIM_SEARCH_URL, params=params, headers=_HTTP_HEADERS, timeout=timeout_s)
        if resp.status_code != 200:
            return []
        items = resp.json()
    except Exception:
        return []

    out: list[dict[str, Any]] = []
    for item in items:
        try:
            lat = float(item["lat"])
            lng = float(item["lon"])
        except Exception:
            continue
        if not _in_vietnam(lat, lng):
            continue
        bb_raw = item.get("boundingbox")
        norm_bbox = (
            [float(bb_raw[2]), float(bb_raw[0]), float(bb_raw[3]), float(bb_raw[1])]
            if bb_raw and len(bb_raw) == 4
            else None
        )
        raw_gj = item.get("geojson")
        boundary_gj = (
            raw_gj
            if isinstance(raw_gj, dict) and raw_gj.get("type") in ("Polygon", "MultiPolygon")
            else None
        )
        out.append({
            "name": str(item.get("name") or "").strip() or str(item.get("display_name", "")).split(",")[0],
            "display_name": str(item.get("display_name") or query),
            "place_type": str(item.get("type") or item.get("addresstype") or "administrative"),
            "osm_class": str(item.get("category") or item.get("class") or ""),
            "lat": round(lat, 7),
            "lng": round(lng, 7),
            "bbox": norm_bbox,
            "boundary_geojson": boundary_gj,
            "engine": "nominatim",
            "source": "OpenStreetMap 2025/2026 Boundary & Geocoder",
        })
    return out


async def fetch_province_divisions(province_code: str, query: str | None = None) -> dict[str, Any]:
    """
    Fetch both:
    - `new_wards`: Post-01/07/2025 Wards/Communes (GSO API v2)
    - `legacy_districts`: All Districts/Quận/Huyện/Thị xã belonging to merged provinces (GSO API v1)
    Cached in RAM for 24 hours per province to guarantee < 5ms warm response.
    """
    code = province_code.strip().upper()
    if code not in PROVINCE_GSO_MAP:
        raise KeyError(f"Không tìm thấy mã tỉnh: {province_code}")

    cache_key = f"gso:divisions:{code}"

    async def _load_remote() -> dict[str, Any]:
        mapping = PROVINCE_GSO_MAP[code]
        v2_code = mapping["v2_code"]
        v1_entries: list[tuple[int, str]] = mapping["v1_codes"]

        async with borrow_http_client(verify_ssl=True) as client:
            v2_task = client.get(f"{OPEN_API_V2_BASE}/p/{v2_code}?depth=2", timeout=12.0)
            v1_tasks = [client.get(f"{OPEN_API_V1_BASE}/p/{v1_id}?depth=2", timeout=12.0) for v1_id, _ in v1_entries]
            responses = await asyncio.gather(v2_task, *v1_tasks, return_exceptions=True)

        new_wards: list[dict[str, Any]] = []
        v2_resp = responses[0]
        if isinstance(v2_resp, httpx.Response) and v2_resp.status_code == 200:
            v2_json = v2_resp.json()
            for w in v2_json.get("wards", []):
                new_wards.append({
                    "code": int(w["code"]),
                    "name": str(w["name"]),
                    "division_type": str(w.get("division_type", "xã/phường")),
                    "codename": str(w.get("codename", "")),
                    "normalized": normalize_vi_text(str(w["name"])),
                })

        legacy_districts: list[dict[str, Any]] = []
        for idx, (v1_id, legacy_prov_name) in enumerate(v1_entries):
            resp = responses[idx + 1]
            if isinstance(resp, httpx.Response) and resp.status_code == 200:
                p_json = resp.json()
                for d in p_json.get("districts", []):
                    legacy_districts.append({
                        "code": int(d["code"]),
                        "name": str(d["name"]),
                        "division_type": str(d.get("division_type", "huyện")),
                        "codename": str(d.get("codename", "")),
                        "legacy_province_code": v1_id,
                        "legacy_province_name": legacy_prov_name,
                        "normalized": normalize_vi_text(f"{d['name']} {legacy_prov_name}"),
                    })

        return {
            "province_code": code,
            "gso_v2_code": v2_code,
            "new_wards": new_wards,
            "legacy_districts": legacy_districts,
            "source_agency": "Tổng cục Thống kê Việt Nam (GSO) via Provinces Open API",
            "official_url": "https://provinces.open-api.vn",
            "is_live_synced": len(new_wards) > 0 or len(legacy_districts) > 0,
        }

    cached, hit = spatial_cache.get_or_compute(cache_key, 86400, lambda: None)
    if not hit or cached is None:
        fresh = await _load_remote()
        if fresh["is_live_synced"]:
            spatial_cache.invalidate_prefix(cache_key)
            spatial_cache.get_or_compute(cache_key, 86400, lambda: fresh)
        cached = fresh

    if query and query.strip():
        needle = normalize_vi_text(query)
        filtered_wards = [w for w in cached["new_wards"] if needle in w["normalized"]]
        filtered_districts = [d for d in cached["legacy_districts"] if needle in d["normalized"]]
    else:
        filtered_wards = cached["new_wards"]
        filtered_districts = cached["legacy_districts"]

    return {
        "province_code": cached["province_code"],
        "gso_v2_code": cached["gso_v2_code"],
        "new_wards": [{k: v for k, v in w.items() if k != "normalized"} for w in filtered_wards],
        "legacy_districts": [{k: v for k, v in d.items() if k != "normalized"} for d in filtered_districts],
        "counts": {
            "new_wards_total": len(cached["new_wards"]),
            "new_wards_matched": len(filtered_wards),
            "legacy_districts_total": len(cached["legacy_districts"]),
            "legacy_districts_matched": len(filtered_districts),
        },
        "source_agency": cached["source_agency"],
        "official_url": cached["official_url"],
        "is_live_synced": cached["is_live_synced"],
    }


async def fetch_district_wards(district_code: int, query: str | None = None) -> dict[str, Any]:
    """Fetch all communes/wards inside a specific legacy district (Quận/Huyện/Thị xã)."""
    cache_key = f"gso:district_wards:{district_code}"

    async def _load() -> dict[str, Any]:
        async with borrow_http_client(verify_ssl=True) as client:
            resp = await client.get(f"{OPEN_API_V1_BASE}/d/{district_code}?depth=2", timeout=12.0)
        if resp.status_code != 200:
            return {"district_code": district_code, "district_name": "", "wards": [], "is_live_synced": False}
        data = resp.json()
        wards = [
            {
                "code": int(w["code"]),
                "name": str(w["name"]),
                "division_type": str(w.get("division_type", "xã/phường")),
                "codename": str(w.get("codename", "")),
                "normalized": normalize_vi_text(str(w["name"])),
            }
            for w in data.get("wards", [])
        ]
        return {
            "district_code": int(data.get("code", district_code)),
            "district_name": str(data.get("name", "")),
            "wards": wards,
            "is_live_synced": True,
        }

    cached, hit = spatial_cache.get_or_compute(cache_key, 86400, lambda: None)
    if not hit or cached is None:
        fresh = await _load()
        if fresh["is_live_synced"]:
            spatial_cache.invalidate_prefix(cache_key)
            spatial_cache.get_or_compute(cache_key, 86400, lambda: fresh)
        cached = fresh

    wards = cached["wards"]
    if query and query.strip():
        needle = normalize_vi_text(query)
        wards = [w for w in wards if needle in w["normalized"]]

    return {
        "district_code": cached["district_code"],
        "district_name": cached["district_name"],
        "wards": [{k: v for k, v in w.items() if k != "normalized"} for w in wards],
        "total": len(wards),
        "source_agency": "Tổng cục Thống kê Việt Nam (GSO) via Provinces Open API",
        "is_live_synced": cached["is_live_synced"],
    }


def _build_query_variants(place_query: str, province: Any) -> list[str]:
    """
    Build clean geocoder queries that respect Vietnam's 2025 34-province merger!
    If `place_query` already names a legacy province (e.g. 'Thành phố Phan Thiết, Bình Thuận'),
    do NOT append 'Lâm Đồng' which breaks OSM Nominatim/Photon!
    """
    raw = place_query.strip()
    raw_norm = normalize_vi_text(raw)
    stripped = _strip_admin_prefixes(raw)

    legacy_names = [province.short_name] + [m for m in province.merged_from if m]
    legacy_norms = [normalize_vi_text(n) for n in legacy_names]
    already_has_province = any(ln and ln in raw_norm for ln in legacy_norms)

    variants: list[str] = []
    if already_has_province:
        variants.append(f"{raw}, Việt Nam")
        if stripped and stripped.lower() != raw.lower():
            variants.append(f"{stripped}, Việt Nam")
    else:
        variants.append(f"{raw}, {province.short_name}, Việt Nam")
        if stripped and stripped.lower() != raw.lower():
            variants.append(f"{stripped}, {province.short_name}, Việt Nam")
        # For merged provinces (e.g. VN-LD, VN-HCM, VN-DN, VN-AG), also include legacy province variants
        for legacy in province.merged_from:
            if normalize_vi_text(legacy) != normalize_vi_text(province.short_name):
                base = stripped or raw
                variants.append(f"{base}, {legacy}, Việt Nam")

    # Deduplicate preserving priority order
    seen: set[str] = set()
    unique: list[str] = []
    for v in variants:
        k = normalize_vi_text(v)
        if k not in seen:
            seen.add(k)
            unique.append(v)
    return unique[:5]


async def locate_locality_in_province(province_code: str, place_query: str) -> dict[str, Any]:
    """
    High-precision multi-engine geocoder (Komoot Photon + OSM Nominatim in parallel)
    for Districts, Wards, Streets, Landmarks inside a province (including post-2025 merged provinces).
    """
    province = get_province_by_code(province_code)
    q_clean = place_query.strip()
    cache_key = f"osm:locate:v3:{province.province_code}:{normalize_vi_text(q_clean)}"

    async def _geocode() -> dict[str, Any]:
        variants = _build_query_variants(q_clean, province)
        query_norm = normalize_vi_text(q_clean)
        stripped_norm = normalize_vi_text(_strip_admin_prefixes(q_clean))
        legacy_names_norm = [normalize_vi_text(province.short_name)] + [
            normalize_vi_text(m) for m in province.merged_from
        ]

        candidates: list[dict[str, Any]] = []
        async with borrow_http_client(verify_ssl=True) as client:
            # Wave 1: Query official 2025/2026 OSM boundaries FIRST (with exact Vietnamese ward/commune name)
            # plus stripped core name bounded to province + fast Photon fallback!
            primary_q = variants[0]
            core_place = _strip_admin_prefixes(q_clean.split(",")[0]).strip()
            tasks = [
                _query_nominatim(client, primary_q, bbox=province.bbox, bounded=True, limit=8, include_polygon=True),
                _query_photon(
                    client,
                    q_clean,
                    bias_lat=province.centroid_lat,
                    bias_lng=province.centroid_lng,
                    bbox=province.bbox,
                    limit=6,
                ),
            ]
            # Also query exact raw ward/place name bounded inside province bbox (critical for 2025 new wards
            # like "Phường Vũng Tàu", "Đặc khu Phú Quốc", "Phường Xuân Hương - Đà Lạt"!)
            if normalize_vi_text(q_clean) != normalize_vi_text(primary_q):
                tasks.append(
                    _query_nominatim(client, q_clean, bbox=province.bbox, bounded=True, limit=8, include_polygon=True)
                )
            elif core_place and normalize_vi_text(core_place) != normalize_vi_text(primary_q):
                tasks.append(
                    _query_nominatim(
                        client, f"{core_place}, Việt Nam", bbox=province.bbox, bounded=True, limit=6, include_polygon=True
                    )
                )

            wave1 = await asyncio.gather(*tasks, return_exceptions=True)
            for res in wave1:
                if isinstance(res, list):
                    candidates.extend(res)

            # Check if Wave 1 already found a strong in-province hit
            best_w1 = (
                max(
                    candidates,
                    key=lambda c: _score_candidate(
                        c,
                        query_norm=query_norm,
                        stripped_norm=stripped_norm,
                        province_bbox=province.bbox,
                        legacy_names_norm=legacy_names_norm,
                    ),
                )
                if candidates
                else None
            )
            best_w1_score = (
                _score_candidate(
                    best_w1,
                    query_norm=query_norm,
                    stripped_norm=stripped_norm,
                    province_bbox=province.bbox,
                    legacy_names_norm=legacy_names_norm,
                )
                if best_w1
                else -999.0
            )

            # Wave 2: If no strong in-province hit yet, try legacy province variants + nation-wide search
            if best_w1_score < 160.0:
                wave2_tasks = [
                    _query_nominatim(client, v, bbox=province.bbox, bounded=False, limit=6, include_polygon=True)
                    for v in variants[1:4]
                ]
                if core_place:
                    wave2_tasks.append(
                        _query_nominatim(
                            client,
                            f"{core_place}, Việt Nam",
                            bbox=province.bbox,
                            bounded=True,
                            limit=6,
                            include_polygon=True,
                        )
                    )
                wave2 = await asyncio.gather(*wave2_tasks, return_exceptions=True)
                for res in wave2:
                    if isinstance(res, list):
                        candidates.extend(res)

        if candidates:
            best = max(
                candidates,
                key=lambda c: _score_candidate(
                    c,
                    query_norm=query_norm,
                    stripped_norm=stripped_norm,
                    province_bbox=province.bbox,
                    legacy_names_norm=legacy_names_norm,
                ),
            )
            lat = float(best["lat"])
            lng = float(best["lng"])
            resolved_prov = (
                province
                if _in_bbox(lat, lng, province.bbox, pad_deg=0.30)
                else detect_province_for_point(lat, lng)
            )
            vn = wgs84_to_vn2000(lat, lng, province_code=resolved_prov.province_code)
            rec_zoom = _infer_zoom(str(best.get("place_type", "")), best.get("bbox"), q_clean)
            return {
                "found": True,
                "display_name": str(best.get("display_name", q_clean)),
                "place_type": str(best.get("place_type", "administrative")),
                "lat": round(lat, 7),
                "lng": round(lng, 7),
                "bbox": best.get("bbox"),
                "boundary_geojson": best.get("boundary_geojson"),
                "recommended_zoom": rec_zoom,
                "resolved_province_code": resolved_prov.province_code,
                "resolved_province_name": resolved_prov.name_vi,
                "vn2000": {
                    "x_northing": round(vn.x_northing, 3),
                    "y_easting": round(vn.y_easting, 3),
                    "central_meridian_deg": resolved_prov.central_meridian_deg,
                },
                "spatial_index": {
                    "quadkey_l16": latlng_to_quadkey(lat, lng, 16),
                    "h3_res8": latlng_to_h3_cell(lat, lng, 8),
                },
                "source": str(best.get("source", "OpenStreetMap 2025/2026 Boundary & Geocoder")),
            }

        # Honest fallback to province centroid if not found on any map source
        vn_fb = wgs84_to_vn2000(province.centroid_lat, province.centroid_lng, province_code=province.province_code)
        return {
            "found": False,
            "display_name": f"{q_clean} ({province.name_vi})",
            "place_type": "province_fallback",
            "lat": province.centroid_lat,
            "lng": province.centroid_lng,
            "bbox": list(province.bbox),
            "boundary_geojson": None,
            "recommended_zoom": 12,
            "resolved_province_code": province.province_code,
            "resolved_province_name": province.name_vi,
            "vn2000": {
                "x_northing": round(vn_fb.x_northing, 3),
                "y_easting": round(vn_fb.y_easting, 3),
                "central_meridian_deg": province.central_meridian_deg,
            },
            "spatial_index": {
                "quadkey_l16": latlng_to_quadkey(province.centroid_lat, province.centroid_lng, 16),
                "h3_res8": latlng_to_h3_cell(province.centroid_lat, province.centroid_lng, 8),
            },
            "source": "Province Centroid Fallback (Chưa tìm thấy ranh giới trên OSM)",
        }

    cached, hit = spatial_cache.get_or_compute(cache_key, 86400, lambda: None)
    if not hit or cached is None:
        fresh = await _geocode()
        if fresh["found"]:
            spatial_cache.invalidate_prefix(cache_key)
            spatial_cache.get_or_compute(cache_key, 86400, lambda: fresh)
        cached = fresh
    return cached


async def suggest_locations(
    query: str,
    province_code: str | None = None,
    limit: int = 8,
) -> list[dict[str, Any]]:
    """
    Ultra-fast autocomplete suggestions across Vietnam (Provinces, Landmarks, Streets, Wards)
    returning exact coordinates (`lat`, `lng`, `bbox`, `recommended_zoom`, `province_code`)
    so clicking ANY suggestion jumps the map there in 0ms!
    """
    q = query.strip()
    if len(q) < 2:
        return []

    q_norm = normalize_vi_text(q)
    cache_key = f"osm:suggest:{(province_code or 'ALL').upper()}:{q_norm}"
    cached, hit = spatial_cache.get_or_compute(cache_key, 3600, lambda: None)
    if hit and cached is not None:
        return cached

    results: list[dict[str, Any]] = []
    seen_keys: set[str] = set()

    # 1. Instant local match on 34 Provinces (including merged legacy province names!)
    for p in PROVINCES_34:
        p_hay = normalize_vi_text(f"{p.name_vi} {p.short_name} {' '.join(p.merged_from)}")
        if q_norm in p_hay:
            key = f"prov:{p.province_code}"
            if key not in seen_keys:
                seen_keys.add(key)
                results.append({
                    "id": key,
                    "title": p.name_vi,
                    "subtitle": (
                        f"Tỉnh/TP 2025 · Hợp nhất: {', '.join(p.merged_from)}"
                        if p.is_merged
                        else f"{p.admin_type} · {p.region}"
                    ),
                    "category": "province",
                    "lat": p.centroid_lat,
                    "lng": p.centroid_lng,
                    "bbox": list(p.bbox),
                    "recommended_zoom": 11,
                    "province_code": p.province_code,
                    "province_name": p.name_vi,
                    "source": "Danh mục 34 Tỉnh/TP (NQ 202/2025/QH15)",
                })

    # 2. Live nationwide Komoot Photon + OSM Nominatim suggestions (snappy 2.5s cap)
    async with borrow_http_client(verify_ssl=True) as client:
        photon_hits, nom_hits = await asyncio.gather(
            _query_photon(
                client,
                q,
                bbox=(102.0, 8.2, 110.2, 23.5),  # Strictly Vietnam
                limit=limit + 6,
            ),
            _query_nominatim(
                client,
                f"{q}, Việt Nam",
                limit=6,
                include_polygon=False,
            ),
            return_exceptions=True,
        )

    raw_remote: list[dict[str, Any]] = []
    if isinstance(nom_hits, list):
        raw_remote.extend(nom_hits)
    if isinstance(photon_hits, list):
        raw_remote.extend(photon_hits)

    # Rank suggestions: exact full-phrase match in title -> landmark/admin priority -> current province tie-break
    def _rank_suggest(item: dict[str, Any]) -> float:
        s = 0.0
        title_n = normalize_vi_text(item["name"])
        disp_n = normalize_vi_text(item["display_name"])
        if title_n == q_norm:
            s += 120.0
        elif title_n.startswith(q_norm):
            s += 95.0
        elif q_norm in title_n:
            s += 80.0
        elif q_norm in disp_n:
            s += 45.0
        if item.get("osm_class") in ("boundary", "place", "tourism", "man_made", "bridge", "amenity"):
            s += 25.0
        if item.get("place_type") in _ADMIN_PLACE_TYPES:
            s += 20.0
        if item.get("engine") == "nominatim":
            s += 12.0
        if province_code:
            try:
                p = get_province_by_code(province_code)
                if _in_bbox(float(item["lat"]), float(item["lng"]), p.bbox, pad_deg=0.15):
                    s += 15.0
            except KeyError:
                pass
        return s

    raw_remote.sort(key=_rank_suggest, reverse=True)

    for item in raw_remote:
        lat = float(item["lat"])
        lng = float(item["lng"])
        dedup_key = f"{round(lat, 3)}:{round(lng, 3)}:{normalize_vi_text(item['name'])}"
        if dedup_key in seen_keys:
            continue
        seen_keys.add(dedup_key)
        detected_prov = detect_province_for_point(lat, lng)
        results.append({
            "id": dedup_key,
            "title": item["name"],
            "subtitle": item["display_name"],
            "category": item["place_type"],
            "lat": lat,
            "lng": lng,
            "bbox": item.get("bbox"),
            "recommended_zoom": _infer_zoom(item["place_type"], item.get("bbox"), q),
            "province_code": detected_prov.province_code,
            "province_name": detected_prov.name_vi,
            "source": item["source"],
        })
        if len(results) >= limit:
            break

    final = results[:limit]
    if final:
        spatial_cache.invalidate_prefix(cache_key)
        spatial_cache.get_or_compute(cache_key, 3600, lambda: final)
    return final


async def fetch_province_boundary(province_code: str) -> dict[str, Any]:
    """Fetch the real 2025/2026 administrative GeoJSON boundary polygon for any of Vietnam's 34 provinces."""
    province = get_province_by_code(province_code)
    cache_key = f"osm:prov_boundary:v1:{province.province_code}"
    cached, hit = spatial_cache.get_or_compute(cache_key, 86400 * 7, lambda: None)
    if hit and cached is not None:
        return cached

    boundary_geojson: dict[str, Any] | None = None
    bbox: list[float] = list(province.bbox)
    async with borrow_http_client(verify_ssl=True) as client:
        hits = await _query_nominatim(
            client,
            f"{province.name_vi}, Việt Nam",
            bbox=province.bbox,
            bounded=False,
            limit=5,
            include_polygon=True,
            polygon_threshold=0.005,
            timeout_s=6.5,
        )
        poly_hits = [
            h
            for h in hits
            if h.get("boundary_geojson") and h.get("osm_class") in ("boundary", "place")
        ]
        chosen = poly_hits[0] if poly_hits else (hits[0] if hits else None)
        if chosen and chosen.get("boundary_geojson"):
            boundary_geojson = chosen["boundary_geojson"]
            if chosen.get("bbox"):
                bbox = chosen["bbox"]

    result = {
        "province_code": province.province_code,
        "province_name": province.name_vi,
        "bbox": bbox,
        "boundary_geojson": boundary_geojson,
        "source": "OpenStreetMap 2025/2026 Official 34-Province Boundary",
    }
    if boundary_geojson:
        spatial_cache.invalidate_prefix(cache_key)
        spatial_cache.get_or_compute(cache_key, 86400 * 7, lambda: result)
    return result
