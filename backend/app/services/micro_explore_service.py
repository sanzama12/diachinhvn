"""
Live Micro-Area Street, Alley & Building/Lot Footprint Explorer Service.

Implements Enterprise GIS Algorithms:
- Live OpenStreetMap Overpass API ingestion for real named streets, alleys/kiệt & lot footprints
- Tile-Grid Quantization caching (Algorithm 2.8)
- Polylabel optimal label placement (Algorithm 2.3)
- Parcel-to-Street distance & automated VT1-VT4 tier estimation (Algorithm 2.5)
- Vietnamese Fuzzy matching against verified `state_land_prices` (Algorithm 2.4)
- Zero-Hallucination strict source tagging.
"""

from __future__ import annotations

import asyncio
import math
from typing import Any

import httpx

from diachinh_gis.enterprise_gis import (
    classify_vt_position,
    compute_polylabel,
    point_to_polyline_distance_m,
    quantize_viewport_cache_key,
    trigram_similarity,
    viet_normalize,
)
from diachinh_gis.overlay import polygon_area_shoelace
from diachinh_gis.provinces_34 import detect_province_for_point, get_province_by_code
from diachinh_gis.spatial_index import latlng_to_h3_cell, latlng_to_quadkey, zoom_tier_spec
from diachinh_gis.vn2000 import vn2000_to_wgs84, wgs84_to_vn2000

from ..config.cache import spatial_cache
from ..repositories import repo

OSM_MAP_API_URL = "https://api.openstreetmap.org/api/0.6/map.json"
OVERPASS_ENDPOINTS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
)
NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"

HIGHWAY_CLASS_MAP: dict[str, tuple[str, str, float]] = {
    "trunk": ("PRIMARY", "Quốc lộ / Trục chính", 22.0),
    "primary": ("PRIMARY", "Đường trục chính", 18.0),
    "secondary": ("SECONDARY", "Đường chính đô thị", 12.0),
    "tertiary": ("TERTIARY", "Đường liên khu vực", 9.0),
    "residential": ("RESIDENTIAL", "Đường nội khu / phố", 6.0),
    "unclassified": ("RESIDENTIAL", "Đường nhánh khu vực", 5.0),
    "living_street": ("ALLEY", "Đường dân sinh / Ngõ lớn", 3.5),
    "service": ("ALLEY", "Ngõ / Hẻm / Kiệt", 2.8),
    "footway": ("ALLEY", "Hẻm nhỏ / Lối đi", 1.8),
    "path": ("ALLEY", "Lối đi nhỏ", 1.5),
}


def _parse_osm_width(raw: str | None, default_w: float) -> float:
    if not raw:
        return default_w
    cleaned = raw.lower().replace("m", "").replace(",", ".").strip()
    try:
        val = float(cleaned.split()[0])
        return round(max(1.0, min(80.0, val)), 1)
    except Exception:
        return default_w


def _polyline_length_m(coords_lnglat: list[tuple[float, float]]) -> float:
    if len(coords_lnglat) < 2:
        return 0.0
    total = 0.0
    for i in range(len(coords_lnglat) - 1):
        lng1, lat1 = coords_lnglat[i]
        lng2, lat2 = coords_lnglat[i + 1]
        cos_lat = math.cos(math.radians((lat1 + lat2) * 0.5))
        total += math.hypot((lng2 - lng1) * 111_320.0 * cos_lat, (lat2 - lat1) * 111_320.0)
    return total


_INFLIGHT_OSM_RAW: dict[str, asyncio.Task[dict[str, Any] | None]] = {}


async def fetch_osm_map_raw_cached(lat: float, lng: float, radius_m: int) -> dict[str, Any] | None:
    """
    Shared 15-minute RAM-cached + in-flight-deduplicated OpenStreetMap v0.6 REST Map fetcher.
    Allows `viewport-zones` and `micro-explore` running simultaneously on the same map viewport
    to share a SINGLE upstream OSM HTTP call (zero duplicate requests, zero 429 rate-limits).
    """
    eff_r = max(150, min(460, int(radius_m)))
    gx = round(lng * 700) / 700.0
    gy = round(lat * 700) / 700.0
    cache_key = f"osm_raw:v1:{gy:.4f}:{gx:.4f}:{eff_r}"

    cached, hit = spatial_cache.get_or_compute(cache_key, 900, lambda: None)
    if hit and isinstance(cached, dict):
        return cached

    existing = _INFLIGHT_OSM_RAW.get(cache_key)
    if existing is not None and not existing.done():
        return await existing

    async def _do_fetch() -> dict[str, Any] | None:
        headers = {
            "User-Agent": "DiaChinhVN-Pro/2.0 (+https://github.com/sanzama12/diachinhvn)",
            "Accept": "application/json",
        }
        d_lat = eff_r / 111_320.0
        d_lng = eff_r / (111_320.0 * max(0.2, math.cos(math.radians(lat))))
        bbox_str = f"{lng - d_lng:.6f},{lat - d_lat:.6f},{lng + d_lng:.6f},{lat + d_lat:.6f}"
        try:
            async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
                resp = await client.get(OSM_MAP_API_URL, params={"bbox": bbox_str}, headers=headers)
                if resp.status_code == 200 and "json" in resp.headers.get("content-type", "").lower():
                    raw = resp.json()
                    if isinstance(raw, dict) and raw.get("elements"):
                        spatial_cache.invalidate_prefix(cache_key)
                        spatial_cache.get_or_compute(cache_key, 900, lambda: raw)
                        return raw
        except Exception:
            pass
        return None

    task = asyncio.create_task(_do_fetch())
    _INFLIGHT_OSM_RAW[cache_key] = task
    try:
        return await task
    finally:
        if _INFLIGHT_OSM_RAW.get(cache_key) is task:
            _INFLIGHT_OSM_RAW.pop(cache_key, None)


async def _fetch_osm_micro_elements(lat: float, lng: float, radius_m: int) -> dict[str, Any] | None:
    """
    Primary: Shared RAM-cached OpenStreetMap v0.6 REST Map API (`api.openstreetmap.org/api/0.6/map.json`)
    returning real named streets, alleys (kiệt/ngõ/hẻm) & building footprints in ~0.7s (or <1ms cached).
    Hydrates way node IDs into inline `geometry: [{lat, lon}, ...]` matching Overpass shape.
    """
    eff_r = max(150, min(460, int(radius_m)))
    raw = await fetch_osm_map_raw_cached(lat, lng, eff_r)
    if raw is not None:
        node_coords: dict[int, dict[str, float]] = {}
        for el in raw.get("elements", []):
            if el.get("type") == "node" and "lat" in el and "lon" in el:
                node_coords[int(el["id"])] = {"lat": float(el["lat"]), "lon": float(el["lon"])}
        hydrated_ways: list[dict[str, Any]] = []
        for el in raw.get("elements", []):
            if el.get("type") != "way":
                continue
            tags = el.get("tags") or {}
            if "highway" not in tags and "building" not in tags:
                continue
            geom = [node_coords[nid] for nid in el.get("nodes", []) if nid in node_coords]
            if len(geom) >= 2:
                hydrated_ways.append({
                    "type": "way",
                    "id": el["id"],
                    "tags": tags,
                    "geometry": geom,
                })
        return {"elements": hydrated_ways}

    # Fallback: Overpass bbox query
    headers = {
        "User-Agent": "DiaChinhVN-Pro/2.0 (+https://github.com/sanzama12/diachinhvn)",
        "Accept": "*/*",
    }
    d_lat = eff_r / 111_320.0
    d_lng = eff_r / (111_320.0 * max(0.2, math.cos(math.radians(lat))))
    ql = (
        f"[out:json][timeout:10][bbox:{lat - d_lat:.6f},{lng - d_lng:.6f},{lat + d_lat:.6f},{lng + d_lng:.6f}];"
        "(way[highway];way[building];);out geom;"
    )
    async with httpx.AsyncClient(timeout=12.0) as client:
        for url in OVERPASS_ENDPOINTS:
            try:
                resp = await client.post(url, data={"data": ql}, headers=headers)
                if resp.status_code == 200 and "json" in resp.headers.get("content-type", "").lower():
                    return resp.json()
            except Exception:
                continue
    return None


def _match_verified_price(
    street_name: str,
    province_prices: list[dict[str, Any]],
) -> dict[str, Any] | None:
    if not province_prices or not street_name:
        return None
    norm_target = viet_normalize(street_name)
    best_score = 0.0
    best_price: dict[str, Any] | None = None
    for p in province_prices:
        cand = p["street_name"]
        norm_cand = viet_normalize(cand)
        if norm_target in norm_cand or norm_cand in norm_target:
            score = 0.95
        else:
            score = trigram_similarity(street_name, cand)
        if score > best_score:
            best_score = score
            best_price = p
    if best_price and best_score >= 0.58:
        return {
            "price_id": best_price["price_id"],
            "street_name": best_price["street_name"],
            "segment": f"{best_price['segment_from']} – {best_price['segment_to']}",
            "land_code": best_price["land_code"],
            "vt1_vnd_sqm": best_price["vt1_vnd_sqm"],
            "vt2_vnd_sqm": best_price["vt2_vnd_sqm"],
            "vt3_vnd_sqm": best_price["vt3_vnd_sqm"],
            "vt4_vnd_sqm": best_price["vt4_vnd_sqm"],
            "legal_document": best_price["legal_document"],
            "source_agency": best_price["source_agency"],
            "effective_date": best_price["effective_date"],
            "official_url": best_price["official_url"],
        }
    return None


async def explore_micro_area(
    *,
    lat: float,
    lng: float,
    province_code: str,
    radius_m: int = 450,
    include_footprints: bool = True,
    zoom: int = 16,
) -> dict[str, Any]:
    """
    Explore real streets, alleys & micro-lot/building footprints in a radius around (lat, lng).
    Uses Tile-Grid Quantization caching + Polylabel + VN-2000 Helmert + Auto VT1-VT4 matching.
    """
    radius = max(150, min(900, int(radius_m)))
    province = get_province_by_code(province_code)
    cache_key = quantize_viewport_cache_key(lat, lng, zoom, radius) + f":{int(include_footprints)}"

    cached, hit = spatial_cache.get_or_compute(cache_key, 3600, lambda: None)
    if hit and cached is not None:
        return {**cached, "cache": "HIT"}

    raw = await _fetch_osm_micro_elements(lat, lng, radius)
    province_prices = repo.list_state_prices(province_code=province.province_code)

    if raw is None:
        return {
            "province_code": province.province_code,
            "province_name": province.name_vi,
            "central_meridian_deg": province.central_meridian_deg,
            "center": {"lat": lat, "lng": lng},
            "radius_m": radius,
            "lod_tier": zoom_tier_spec(zoom).tier,
            "streets": [],
            "footprints": [],
            "counts": {"streets": 0, "footprints": 0},
            "overpass_available": False,
            "cache": "MISS",
            "message": "Máy chủ OpenStreetMap Overpass tạm thời bận. Vui lòng thử bấm 'Quét Đường & Lô vùng này' sau vài giây.",
        }

    # 1. Group road ways by street name
    streets_by_key: dict[str, dict[str, Any]] = {}
    raw_footprints: list[dict[str, Any]] = []
    unnamed_alley_idx = 0

    for el in raw.get("elements", []):
        if el.get("type") != "way":
            continue
        tags = el.get("tags") or {}
        geom_nodes = el.get("geometry") or []
        if len(geom_nodes) < 2:
            continue
        coords: list[tuple[float, float]] = [(float(pt["lon"]), float(pt["lat"])) for pt in geom_nodes]

        if "highway" in tags:
            hw = str(tags.get("highway", "residential"))
            r_class, r_label_vi, default_w = HIGHWAY_CLASS_MAP.get(hw, ("RESIDENTIAL", "Đường nội khu", 5.0))
            name = str(
                tags.get("name")
                or tags.get("official_name")
                or tags.get("alt_name")
                or tags.get("ref")
                or ""
            ).strip()
            is_named = bool(name)
            if not name:
                unnamed_alley_idx += 1
                if unnamed_alley_idx > 25:
                    continue
                name = f"Ngõ / Hẻm nhánh #{unnamed_alley_idx}"
                r_class = "ALLEY"
                r_label_vi = "Ngõ / Hẻm không tên"

            key = viet_normalize(name)
            seg_len = _polyline_length_m(coords)
            width_m = _parse_osm_width(tags.get("width"), default_w)
            if key not in streets_by_key:
                streets_by_key[key] = {
                    "street_id": f"st-{el['id']}",
                    "name": name,
                    "is_named": is_named,
                    "road_class": r_class,
                    "road_class_vi": r_label_vi,
                    "estimated_width_m": width_m,
                    "total_length_m": seg_len,
                    "segments": [[[round(c[0], 6), round(c[1], 6)] for c in coords]],
                    "all_pts": list(coords),
                }
            else:
                entry = streets_by_key[key]
                entry["total_length_m"] += seg_len
                entry["segments"].append([[round(c[0], 6), round(c[1], 6)] for c in coords])
                entry["all_pts"].extend(coords)

        elif "building" in tags and include_footprints and len(coords) >= 4:
            raw_footprints.append({"id": el["id"], "tags": tags, "coords": coords})

    # Finalize streets list with VN-2000 centroid & verified state land price matching
    streets_out: list[dict[str, Any]] = []
    named_polylines: list[tuple[str, str, float, list[tuple[float, float]]]] = []

    for st in streets_by_key.values():
        pts = st["all_pts"]
        # Pick the exact arc-length midpoint of the longest continuous segment so the map centers
        # directly ON the street polyline (never in an empty field between disconnected ways!)
        longest_seg = max(st["segments"], key=lambda seg: _polyline_length_m([(c[0], c[1]) for c in seg]))
        mid = longest_seg[len(longest_seg) // 2]
        all_lngs = [p[0] for p in pts]
        all_lats = [p[1] for p in pts]
        st_bbox = [
            round(min(all_lngs), 6),
            round(min(all_lats), 6),
            round(max(all_lngs), 6),
            round(max(all_lats), 6),
        ]
        vn_mid = wgs84_to_vn2000(mid[1], mid[0], province_code=province.province_code)
        matched_price = _match_verified_price(st["name"], province_prices)
        dist_from_center = point_to_polyline_distance_m(lat, lng, pts)

        streets_out.append(
            {
                "street_id": st["street_id"],
                "name": st["name"],
                "is_named": st["is_named"],
                "road_class": st["road_class"],
                "road_class_vi": st["road_class_vi"],
                "estimated_width_m": st["estimated_width_m"],
                "total_length_m": round(st["total_length_m"], 1),
                "distance_from_center_m": round(dist_from_center, 1),
                "center_lat": round(mid[1], 7),
                "center_lng": round(mid[0], 7),
                "bbox": st_bbox,
                "vn2000_center": {
                    "x_northing": round(vn_mid.x_northing, 2),
                    "y_easting": round(vn_mid.y_easting, 2),
                    "central_meridian_deg": province.central_meridian_deg,
                },
                "segments": st["segments"],
                "matched_state_price": matched_price,
            }
        )
        if st["is_named"]:
            named_polylines.append((st["name"], st["road_class"], st["estimated_width_m"], pts))

    # Sort named main streets & closest streets first
    streets_out.sort(key=lambda s: (not s["is_named"], s["distance_from_center_m"]))
    streets_out = streets_out[:120]

    # 2. Process micro-footprints (buildings / lots) with VN-2000, Polylabel, Edge lengths & VT1-VT4
    footprints_out: list[dict[str, Any]] = []
    for idx, fp in enumerate(raw_footprints[:120]):
        coords = fp["coords"]
        # Strip closing vertex for vertex calculations
        open_coords = coords[:-1] if coords[0] == coords[-1] else coords
        if len(open_coords) < 3:
            continue

        vn_vertices: list[dict[str, Any]] = []
        en_ring: list[tuple[float, float]] = []
        for vi, (v_lng, v_lat) in enumerate(open_coords):
            vn = wgs84_to_vn2000(v_lat, v_lng, province_code=province.province_code)
            vn_vertices.append({
                "index": vi + 1,
                "x_northing": round(vn.x_northing, 2),
                "y_easting": round(vn.y_easting, 2),
            })
            en_ring.append((vn.y_easting, vn.x_northing))

        area_sqm = polygon_area_shoelace(en_ring)
        if area_sqm < 12.0 or area_sqm > 120_000.0:
            continue

        n = len(en_ring)
        edges_m: list[float] = []
        perimeter_m = 0.0
        for i in range(n):
            nxt = (i + 1) % n
            elen = math.hypot(en_ring[nxt][0] - en_ring[i][0], en_ring[nxt][1] - en_ring[i][1])
            edges_m.append(round(elen, 2))
            perimeter_m += elen

        # Polylabel in planar meters -> convert back to WGS-84 for optimal interior label placement!
        poly_res = compute_polylabel(en_ring, precision=0.4)
        label_wgs = vn2000_to_wgs84(
            poly_res.y,  # x_northing
            poly_res.x,  # y_easting
            province_code=province.province_code,
        )

        # Parcel-to-Street Matching (Algorithm 2.5)
        nearest_street = None
        nearest_class = "RESIDENTIAL"
        nearest_width = 5.0
        min_road_dist = float("inf")
        for s_name, s_cls, s_w, s_pts in named_polylines:
            d_m = point_to_polyline_distance_m(label_wgs.lat, label_wgs.lng, s_pts)
            if d_m < min_road_dist:
                min_road_dist = d_m
                nearest_street = s_name
                nearest_class = s_cls
                nearest_width = s_w

        vt_info = (
            classify_vt_position(min_road_dist, nearest_class, nearest_width)
            if nearest_street
            else {"tier": "UNCLASSIFIED", "label_vi": "Chưa xác định vị trí", "estimated_width_m": None}
        )
        tags = fp["tags"]
        house_no = tags.get("addr:housenumber")
        addr_street = tags.get("addr:street") or nearest_street
        label_title = (
            f"Số {house_no} {addr_street}"
            if house_no and addr_street
            else tags.get("name") or f"Lô / Công trình #{idx + 1}"
        )

        # Real OSM height / building:levels for accurate 3D WebGL extrusion
        levels_val: int | None = None
        height_m: float = 9.0
        try:
            if tags.get("height"):
                height_m = max(3.0, min(220.0, float(str(tags["height"]).lower().replace("m", "").strip().split()[0])))
            elif tags.get("building:levels"):
                levels_val = max(1, min(65, int(float(str(tags["building:levels"]).strip()))))
                height_m = round(levels_val * 3.4, 1)
        except Exception:
            height_m = 9.0

        closed_wgs = [[round(c[0], 7), round(c[1], 7)] for c in open_coords]
        closed_wgs.append(closed_wgs[0])

        footprints_out.append(
            {
                "footprint_id": f"osm-{fp['id']}",
                "label": label_title,
                "area_sqm": round(area_sqm, 1),
                "perimeter_m": round(perimeter_m, 1),
                "vertex_count": n,
                "edges_m": edges_m[:12],
                "height_m": height_m,
                "levels": levels_val,
                "polylabel_wgs84": [round(label_wgs.lng, 7), round(label_wgs.lat, 7)],
                "inscribed_radius_m": poly_res.inscribed_radius,
                "min_label_zoom": poly_res.min_label_zoom,
                "vn2000_center": {
                    "x_northing": round(poly_res.y, 2),
                    "y_easting": round(poly_res.x, 2),
                    "central_meridian_deg": province.central_meridian_deg,
                },
                "vn2000_vertices": vn_vertices,
                "wgs84_ring": closed_wgs,
                "nearest_street_name": addr_street,
                "distance_to_street_m": round(min_road_dist, 1) if min_road_dist < 10_000 else None,
                "auto_vt_position": vt_info,
                "matched_state_price": _match_verified_price(addr_street, province_prices) if addr_street else None,
                "h3_res10": latlng_to_h3_cell(label_wgs.lat, label_wgs.lng, 10),
                "quadkey_l18": latlng_to_quadkey(label_wgs.lat, label_wgs.lng, 18),
                "geometry_source": "OpenStreetMap Building/Lot Footprint (Tham khảo hình học — không thay thế Sổ đỏ)",
            }
        )

    result = {
        "province_code": province.province_code,
        "province_name": province.name_vi,
        "central_meridian_deg": province.central_meridian_deg,
        "center": {"lat": round(lat, 7), "lng": round(lng, 7)},
        "radius_m": radius,
        "lod_tier": zoom_tier_spec(zoom).tier,
        "streets": streets_out,
        "footprints": footprints_out,
        "counts": {
            "streets": len(streets_out),
            "named_streets": sum(1 for s in streets_out if s["is_named"]),
            "footprints": len(footprints_out),
        },
        "overpass_available": True,
        "cache": "MISS",
        "source_notice": (
            "Mạng lưới đường, hẻm & hình học công trình trích xuất trực tiếp từ OpenStreetMap Overpass. "
            "Đơn giá đất chỉ hiển thị khi khớp Quyết định UBND đã xác minh; ranh giới pháp lý cần đối chiếu Sổ đỏ/VPĐKĐĐ."
        ),
    }
    spatial_cache.invalidate_prefix(cache_key)
    spatial_cache.get_or_compute(cache_key, 3600, lambda: result)
    return result


async def inspect_point_micro(
    *,
    lat: float,
    lng: float,
    province_code: str | None = None,
) -> dict[str, Any]:
    """
    Click-anywhere micro-inspector: returns exact VN-2000 (X, Y), Quadkey, H3,
    reverse-geocoded street/ward/district (Nominatim), and matched official state land price if verified.
    """
    province = get_province_by_code(province_code) if province_code else detect_province_for_point(lat, lng)
    vn = wgs84_to_vn2000(lat, lng, province_code=province.province_code)
    province_prices = repo.list_state_prices(province_code=province.province_code)

    road_name: str | None = None
    suburb_or_ward: str | None = None
    district_name: str | None = None
    house_number: str | None = None
    display_address = f"{lat:.6f}, {lng:.6f} ({province.name_vi})"

    try:
        headers = {"User-Agent": "DiaChinhVN-Pro/1.0 (Vietnam Enterprise GIS)"}
        params = {"lat": str(lat), "lon": str(lng), "format": "jsonv2", "addressdetails": "1", "zoom": "18"}
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(NOMINATIM_REVERSE_URL, params=params, headers=headers)
        if resp.status_code == 200:
            data = resp.json()
            addr = data.get("address") or {}
            road_name = addr.get("road") or addr.get("pedestrian") or addr.get("footway")
            house_number = addr.get("house_number")
            suburb_or_ward = addr.get("suburb") or addr.get("quarter") or addr.get("village") or addr.get("town")
            district_name = addr.get("city_district") or addr.get("county") or addr.get("district")
            if data.get("display_name"):
                display_address = str(data["display_name"])
    except Exception:
        pass

    matched_price = _match_verified_price(road_name, province_prices) if road_name else None

    return {
        "province_code": province.province_code,
        "province_name": province.name_vi,
        "official_portal_url": province.official_portal_url,
        "wgs84": {"lat": round(lat, 7), "lng": round(lng, 7)},
        "vn2000": {
            "x_northing": round(vn.x_northing, 3),
            "y_easting": round(vn.y_easting, 3),
            "central_meridian_deg": province.central_meridian_deg,
            "zone_width_deg": province.zone_width_deg,
        },
        "spatial_index": {
            "quadkey_l18": latlng_to_quadkey(lat, lng, 18),
            "h3_res10": latlng_to_h3_cell(lat, lng, 10),
        },
        "address": {
            "house_number": house_number,
            "road": road_name,
            "ward_or_suburb": suburb_or_ward,
            "district": district_name,
            "display_name": display_address,
        },
        "matched_state_price": matched_price,
        "price_sync_status": "OFFICIAL_SYNCED" if matched_price else "UNSYNCED",
    }
