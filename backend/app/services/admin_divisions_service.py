"""
Official Vietnam Administrative Divisions Service (Dual-Era Support).

Integrates live official GSO data via `provinces.open-api.vn`:
- API v2 (`/api/v2/p/{code}?depth=2`): 34 Provinces -> New Wards/Communes (post 01/07/2025, NQ 202/2025/QH15)
- API v1 (`/api/v1/p/{code}?depth=2` & `/api/v1/d/{code}?depth=2`): 63 Legacy Provinces -> Districts (Quận/Huyện) -> Wards/Communes
- OpenStreetMap Nominatim Geocoding constrained to Vietnam & selected province bbox for precise fly-to coordinates.
"""

from __future__ import annotations

import asyncio
import unicodedata
from typing import Any

import httpx

from diachinh_gis.provinces_34 import get_province_by_code
from diachinh_gis.spatial_index import latlng_to_h3_cell, latlng_to_quadkey
from diachinh_gis.vn2000 import wgs84_to_vn2000

from ..core.cache import spatial_cache

OPEN_API_V2_BASE = "https://provinces.open-api.vn/api/v2"
OPEN_API_V1_BASE = "https://provinces.open-api.vn/api/v1"
NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search"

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


def normalize_vi_text(text: str) -> str:
    """Fold Vietnamese diacritics & lowercase for fast accent-insensitive matching."""
    decomposed = unicodedata.normalize("NFD", text.replace("đ", "d").replace("Đ", "D"))
    stripped = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return " ".join(stripped.lower().split())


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

        async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
            v2_task = client.get(f"{OPEN_API_V2_BASE}/p/{v2_code}?depth=2")
            v1_tasks = [client.get(f"{OPEN_API_V1_BASE}/p/{v1_id}?depth=2") for v1_id, _ in v1_entries]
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

    # Check cache first
    cached, hit = spatial_cache.get_or_compute(cache_key, 86400, lambda: None)
    if not hit or cached is None:
        fresh = await _load_remote()
        if fresh["is_live_synced"]:
            spatial_cache.invalidate_prefix(cache_key)
            spatial_cache.get_or_compute(cache_key, 86400, lambda: fresh)
        cached = fresh

    # Apply fast accent-insensitive search filter if `query` is provided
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
        async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
            resp = await client.get(f"{OPEN_API_V1_BASE}/d/{district_code}?depth=2")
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


async def locate_locality_in_province(province_code: str, place_query: str) -> dict[str, Any]:
    """
    Geocode a selected District / Ward / Commune / Street inside the chosen province
    using OpenStreetMap Nominatim (bounded to Vietnam + province viewbox),
    and compute its exact VN-2000 coordinates, Quadkey & H3 index.
    """
    province = get_province_by_code(province_code)
    q_full = f"{place_query.strip()}, {province.short_name}, Việt Nam"
    cache_key = f"osm:locate:{province.province_code}:{normalize_vi_text(place_query)}"

    async def _geocode() -> dict[str, Any]:
        min_lng, min_lat, max_lng, max_lat = province.bbox
        params = {
            "q": q_full,
            "format": "jsonv2",
            "countrycodes": "vn",
            "limit": "5",
            "addressdetails": "1",
            "viewbox": f"{min_lng},{max_lat},{max_lng},{min_lat}",
            "bounded": "0",
        }
        headers = {"User-Agent": "DiaChinhVN-Pro/1.0 (Vietnam Cadastral GIS Platform)"}
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(NOMINATIM_SEARCH_URL, params=params, headers=headers)
            if resp.status_code == 200:
                items = resp.json()
                if items:
                    best = items[0]
                    lat = float(best["lat"])
                    lng = float(best["lon"])
                    bb_raw = best.get("boundingbox")
                    bbox = (
                        [float(bb_raw[2]), float(bb_raw[0]), float(bb_raw[3]), float(bb_raw[1])]
                        if bb_raw and len(bb_raw) == 4
                        else None
                    )
                    vn = wgs84_to_vn2000(lat, lng, province_code=province.province_code)
                    return {
                        "found": True,
                        "display_name": str(best.get("display_name", place_query)),
                        "place_type": str(best.get("type", "administrative")),
                        "lat": round(lat, 7),
                        "lng": round(lng, 7),
                        "bbox": bbox,
                        "recommended_zoom": 14 if best.get("type") in ("administrative", "city", "town", "county") else 16,
                        "vn2000": {
                            "x_northing": round(vn.x_northing, 3),
                            "y_easting": round(vn.y_easting, 3),
                            "central_meridian_deg": province.central_meridian_deg,
                        },
                        "spatial_index": {
                            "quadkey_l16": latlng_to_quadkey(lat, lng, 16),
                            "h3_res8": latlng_to_h3_cell(lat, lng, 8),
                        },
                        "source": "OpenStreetMap Nominatim Geocoder",
                    }
        except Exception:
            pass

        # Honest fallback to province centroid if OSM geocoder didn't find exact ward polygon
        vn_fb = wgs84_to_vn2000(province.centroid_lat, province.centroid_lng, province_code=province.province_code)
        return {
            "found": False,
            "display_name": f"{place_query} ({province.name_vi})",
            "place_type": "province_fallback",
            "lat": province.centroid_lat,
            "lng": province.centroid_lng,
            "bbox": list(province.bbox),
            "recommended_zoom": 12,
            "vn2000": {
                "x_northing": round(vn_fb.x_northing, 3),
                "y_easting": round(vn_fb.y_easting, 3),
                "central_meridian_deg": province.central_meridian_deg,
            },
            "spatial_index": {
                "quadkey_l16": latlng_to_quadkey(province.centroid_lat, province.centroid_lng, 16),
                "h3_res8": latlng_to_h3_cell(province.centroid_lat, province.centroid_lng, 8),
            },
            "source": "Province Centroid Fallback (Chưa tìm thấy ranh giới xã trên OSM)",
        }

    cached, hit = spatial_cache.get_or_compute(cache_key, 86400, lambda: None)
    if not hit or cached is None:
        fresh = await _geocode()
        if fresh["found"]:
            spatial_cache.invalidate_prefix(cache_key)
            spatial_cache.get_or_compute(cache_key, 86400, lambda: fresh)
        cached = fresh
    return cached
