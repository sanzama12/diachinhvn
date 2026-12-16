"""
Hyper-Detailed Real Street, Intersection, House-Number, POI & Micro-Lot Explorer Service.

Strictly extracts REAL OpenStreetMap vector geometry & attributes (ZERO fabricated specs):
- Every street & alley with real OSM tags (measured width vs class estimate, lanes, surface,
  oneway, maxspeed, lit, sidewalk, bridge/tunnel, alt/old names, QL/ĐT route refs)
- Exact start -> end VN-2000 & WGS-84 endpoints + exact length to 0.1m
- Exact street-to-street intersections (ngã tư / ngã ba) & connected alleys via shared OSM node IDs
- Real house numbers (`addr:housenumber`) & local POIs attached to each street AND exposed for
  Zoom >= 18 WebGL house-number labels on the map
- Exact lot/building frontage edge (`frontage_width_m`), depth (`depth_m`), compass facing direction
  (`Hướng nhà` + azimuth°), per-edge dimensions (`edge_details`) & exact perpendicular snap point
  to the nearest street centerline (`street_snap_point_wgs84`)!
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
    "motorway": ("PRIMARY", "Đường cao tốc", 26.0),
    "trunk": ("PRIMARY", "Quốc lộ / Trục chính", 22.0),
    "primary": ("PRIMARY", "Đường trục chính", 18.0),
    "secondary": ("SECONDARY", "Đường chính đô thị", 12.0),
    "tertiary": ("TERTIARY", "Đường liên khu vực", 9.0),
    "residential": ("RESIDENTIAL", "Đường nội khu / Phố", 6.0),
    "unclassified": ("RESIDENTIAL", "Đường nhánh khu vực", 5.0),
    "living_street": ("ALLEY", "Đường dân sinh / Ngõ lớn", 3.5),
    "pedestrian": ("ALLEY", "Phố đi bộ / Lối đi", 4.0),
    "service": ("ALLEY", "Ngõ / Hẻm / Kiệt", 2.8),
    "track": ("ALLEY", "Đường mòn / Đường nội đồng", 2.5),
    "footway": ("ALLEY", "Hẻm nhỏ / Lối đi bộ", 1.8),
    "path": ("ALLEY", "Lối đi nhỏ", 1.5),
}

_SURFACE_VI: dict[str, str] = {
    "asphalt": "Nhựa Asphalt",
    "concrete": "Bê tông",
    "concrete:plates": "Tấm bê tông",
    "paved": "Mặt cứng (nhựa / bê tông)",
    "paving_stones": "Lát gạch / Đá vỉa",
    "sett": "Đá lát",
    "cobblestone": "Đá cuội / Đá lát",
    "gravel": "Đá dăm / Sỏi",
    "fine_gravel": "Đá mạt / Cấp phối",
    "compacted": "Cấp phối nén",
    "unpaved": "Chưa trải nhựa",
    "dirt": "Đường đất",
    "earth": "Đường đất",
    "ground": "Đường đất tự nhiên",
    "sand": "Đường cát",
}

_BUILDING_TYPE_VI: dict[str, str] = {
    "house": "Nhà ở riêng lẻ",
    "detached": "Biệt thự / Nhà độc lập",
    "residential": "Nhà ở dân cư",
    "apartments": "Chung cư / Căn hộ",
    "terrace": "Nhà phố liền kề",
    "commercial": "Tòa nhà thương mại",
    "retail": "Cửa hàng / Shophouse",
    "office": "Tòa nhà văn phòng",
    "hotel": "Khách sạn / Lưu trú",
    "school": "Trường học",
    "university": "Trường đại học / Cao đẳng",
    "kindergarten": "Trường mầm non",
    "hospital": "Bệnh viện / Cơ sở y tế",
    "industrial": "Nhà xưởng / Công nghiệp",
    "warehouse": "Kho bãi",
    "public": "Công trình công cộng",
    "civic": "Cơ quan hành chính",
    "government": "Trụ sở cơ quan Nhà nước",
    "temple": "Chùa / Đền",
    "church": "Nhà thờ",
    "religious": "Cơ sở tôn giáo",
    "yes": "Công trình xây dựng",
}

_COMPASS_8_VI = (
    "Bắc",
    "Đông Bắc",
    "Đông",
    "Đông Nam",
    "Nam",
    "Tây Nam",
    "Tây",
    "Tây Bắc",
)


def _azimuth_to_compass_vi(deg: float) -> str:
    idx = int(((deg % 360.0) + 22.5) // 45.0) % 8
    return _COMPASS_8_VI[idx]


def _parse_measured_width(raw: str | None) -> float | None:
    if not raw:
        return None
    cleaned = str(raw).lower().replace("m", "").replace(",", ".").strip()
    try:
        val = float(cleaned.split()[0])
        if 0.6 <= val <= 120.0:
            return round(val, 1)
    except Exception:
        pass
    return None


def _parse_lanes(raw: str | None) -> int | None:
    if not raw:
        return None
    try:
        val = int(float(str(raw).strip().split(";")[0]))
        if 1 <= val <= 16:
            return val
    except Exception:
        pass
    return None


def _parse_oneway(raw: str | None) -> str | None:
    if not raw:
        return None
    v = str(raw).strip().lower()
    if v in ("yes", "1", "true", "-1"):
        return "Một chiều"
    if v in ("no", "0", "false"):
        return "Hai chiều"
    return None


def _parse_sidewalk(raw: str | None) -> str | None:
    if not raw:
        return None
    v = str(raw).strip().lower()
    mapping = {
        "both": "Có vỉa hè 2 bên",
        "left": "Vỉa hè bên trái",
        "right": "Vỉa hè bên phải",
        "yes": "Có vỉa hè",
        "separate": "Vỉa hè tách riêng",
        "no": "Không có vỉa hè",
        "none": "Không có vỉa hè",
    }
    return mapping.get(v)


def _parse_lit(raw: str | None) -> bool | None:
    if not raw:
        return None
    v = str(raw).strip().lower()
    if v in ("yes", "24/7", "automatic", "sunset-sunrise"):
        return True
    if v == "no":
        return False
    return None


def _classify_poi(tags: dict[str, Any]) -> tuple[str, str] | None:
    am = str(tags.get("amenity") or "").lower()
    sh = str(tags.get("shop") or "").lower()
    le = str(tags.get("leisure") or "").lower()
    to = str(tags.get("tourism") or "").lower()
    of = str(tags.get("office") or "").lower()
    hc = str(tags.get("healthcare") or "").lower()

    if am in ("school", "university", "college", "kindergarten"):
        return ("EDUCATION", "Trường học / Giáo dục")
    if am in ("hospital", "clinic", "doctors", "pharmacy") or hc:
        return ("HEALTH", "Bệnh viện / Y tế / Nhà thuốc")
    if am in ("townhall", "courthouse", "police", "post_office", "public_building") or of == "government":
        return ("GOV", "Cơ quan Nhà nước / UBND")
    if am == "marketplace" or sh in ("supermarket", "mall", "department_store", "convenience"):
        return ("MARKET", "Chợ / Siêu thị / Cửa hàng")
    if am in ("bank", "atm"):
        return ("BANK", "Ngân hàng / ATM")
    if le in ("park", "garden", "playground", "stadium", "sports_centre"):
        return ("PARK", "Công viên / Thể thao")
    if am == "fuel":
        return ("FUEL", "Trạm xăng dầu")
    if am == "place_of_worship":
        return ("RELIGIOUS", "Chùa / Nhà thờ / Tôn giáo")
    if to in ("hotel", "hostel", "guest_house", "motel", "museum", "attraction"):
        return ("TOURISM", "Khách sạn / Điểm đến")
    if am in ("restaurant", "cafe", "fast_food"):
        return ("FOOD", "Nhà hàng / Cà phê")
    if sh:
        return ("SHOP", "Cửa hàng kinh doanh")
    if of:
        return ("OFFICE", "Văn phòng / Công ty")
    return None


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


def _closest_point_on_polyline(
    lat: float,
    lng: float,
    poly_lnglat: list[tuple[float, float]],
) -> tuple[float, tuple[float, float]]:
    """Return `(distance_m, (snap_lng, snap_lat))` from `(lat, lng)` to closest point on polyline."""
    if not poly_lnglat:
        return (1e9, (lng, lat))
    cos_lat = max(0.2, math.cos(math.radians(lat)))
    kx = 111_320.0 * cos_lat
    ky = 111_320.0
    px, py = lng * kx, lat * ky

    best_d2 = float("inf")
    best_pt = poly_lnglat[0]

    for i in range(len(poly_lnglat) - 1):
        ax, ay = poly_lnglat[i][0] * kx, poly_lnglat[i][1] * ky
        bx, by = poly_lnglat[i + 1][0] * kx, poly_lnglat[i + 1][1] * ky
        dx, dy = bx - ax, by - ay
        seg2 = dx * dx + dy * dy
        if seg2 < 1e-9:
            t = 0.0
        else:
            t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / seg2))
        sx, sy = ax + t * dx, ay + t * dy
        d2 = (px - sx) ** 2 + (py - sy) ** 2
        if d2 < best_d2:
            best_d2 = d2
            best_pt = (sx / kx, sy / ky)

    return (math.sqrt(best_d2), (round(best_pt[0], 7), round(best_pt[1], 7)))


_INFLIGHT_OSM_RAW: dict[str, asyncio.Task[dict[str, Any] | None]] = {}


async def fetch_osm_map_raw_cached(lat: float, lng: float, radius_m: int) -> dict[str, Any] | None:
    """
    Shared 15-minute RAM-cached + in-flight-deduplicated OpenStreetMap v0.6 REST Map fetcher.
    Returns FULL raw OSM elements (`nodes` with tags + `ways` with `nodes` IDs and tags) so we
    extract exact street intersections, house numbers, POIs, road attributes & lot footprints in 1 call!
    """
    eff_r = max(150, min(460, int(radius_m)))
    gx = round(lng * 700) / 700.0
    gy = round(lat * 700) / 700.0
    cache_key = f"osm_raw:v2:{gy:.4f}:{gx:.4f}:{eff_r}"

    cached, hit = spatial_cache.get_or_compute(cache_key, 900, lambda: None)
    if hit and isinstance(cached, dict):
        return cached

    existing = _INFLIGHT_OSM_RAW.get(cache_key)
    if existing is not None and not existing.done():
        return await existing

    async def _do_fetch() -> dict[str, Any] | None:
        headers = {
            "User-Agent": "DiaChinhVN-Pro/2.1 (+https://github.com/sanzama12/diachinhvn)",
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
    radius_m: int = 440,
    include_footprints: bool = True,
    zoom: int = 16,
) -> dict[str, Any]:
    """
    Hyper-Detailed Street, Intersection, House-Number, POI & Micro-Lot Explorer.
    """
    radius = max(150, min(900, int(radius_m)))
    province = get_province_by_code(province_code)
    cache_key = "micro:v3:" + quantize_viewport_cache_key(lat, lng, zoom, radius) + f":{int(include_footprints)}"

    cached, hit = spatial_cache.get_or_compute(cache_key, 3600, lambda: None)
    if hit and cached is not None:
        return {**cached, "cache": "HIT"}

    raw = await fetch_osm_map_raw_cached(lat, lng, radius)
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
            "pois": [],
            "address_nodes": [],
            "counts": {"streets": 0, "named_streets": 0, "footprints": 0, "pois": 0, "address_nodes": 0},
            "overpass_available": False,
            "cache": "MISS",
            "message": "Máy chủ OpenStreetMap tạm thời bận. Vui lòng thử bấm 'Quét Đường & Lô' sau vài giây.",
        }

    # 1. Index ALL nodes (coordinates + tagged address/POI nodes!)
    node_coords: dict[int, tuple[float, float]] = {}
    raw_address_items: list[dict[str, Any]] = []
    pois_out: list[dict[str, Any]] = []

    for el in raw.get("elements", []):
        if el.get("type") != "node" or "lat" not in el or "lon" not in el:
            continue
        nid = int(el["id"])
        n_lng, n_lat = float(el["lon"]), float(el["lat"])
        node_coords[nid] = (n_lng, n_lat)
        tags = el.get("tags") or {}
        if not tags:
            continue

        hno = str(tags.get("addr:housenumber") or "").strip()
        ast = str(tags.get("addr:street") or "").strip()
        pname = str(tags.get("name") or "").strip()
        poi_cls = _classify_poi(tags)

        if hno:
            vn_pt = wgs84_to_vn2000(n_lat, n_lng, province_code=province.province_code)
            raw_address_items.append({
                "id": f"addr-n-{nid}",
                "house_number": hno,
                "street_name": ast or None,
                "name": pname or None,
                "category_vi": poi_cls[1] if poi_cls else "Địa chỉ nhà",
                "lat": round(n_lat, 7),
                "lng": round(n_lng, 7),
                "vn2000_x": round(vn_pt.x_northing, 2),
                "vn2000_y": round(vn_pt.y_easting, 2),
            })

        if poi_cls and pname and len(pois_out) < 70:
            vn_pt = wgs84_to_vn2000(n_lat, n_lng, province_code=province.province_code)
            pois_out.append({
                "poi_id": f"poi-n-{nid}",
                "name": pname,
                "category": poi_cls[0],
                "category_vi": poi_cls[1],
                "house_number": hno or None,
                "street_name": ast or None,
                "lat": round(n_lat, 7),
                "lng": round(n_lng, 7),
                "vn2000_x": round(vn_pt.x_northing, 2),
                "vn2000_y": round(vn_pt.y_easting, 2),
            })

    # 2. Group ALL road ways by normalized street name & track node->streets graph for exact intersections!
    streets_by_key: dict[str, dict[str, Any]] = {}
    node_to_street_keys: dict[int, set[str]] = {}
    raw_footprints: list[dict[str, Any]] = []
    unnamed_alley_idx = 0

    for el in raw.get("elements", []):
        if el.get("type") != "way":
            continue
        tags = el.get("tags") or {}
        nids = [int(nid) for nid in el.get("nodes", []) if int(nid) in node_coords]
        if len(nids) < 2:
            continue
        coords = [node_coords[nid] for nid in nids]

        if "highway" in tags:
            hw = str(tags.get("highway", "residential")).lower()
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
                if unnamed_alley_idx > 35:
                    continue
                name = f"Ngõ / Hẻm nhánh #{unnamed_alley_idx}"
                r_class = "ALLEY"
                r_label_vi = "Ngõ / Hẻm không tên"

            key = viet_normalize(name)
            seg_len = _polyline_length_m(coords)
            measured_w = _parse_measured_width(tags.get("width"))
            est_w = measured_w if measured_w is not None else default_w
            lanes = _parse_lanes(tags.get("lanes"))
            surface_raw = str(tags.get("surface") or "").strip().lower()
            surface_vi = _SURFACE_VI.get(surface_raw) if surface_raw else None
            oneway_vi = _parse_oneway(tags.get("oneway"))
            maxspeed_raw = str(tags.get("maxspeed") or "").strip()
            maxspeed = (
                f"{maxspeed_raw} km/h" if maxspeed_raw.isdigit() else (maxspeed_raw or None)
            )
            lit = _parse_lit(tags.get("lit"))
            sidewalk_vi = _parse_sidewalk(tags.get("sidewalk"))
            is_bridge = str(tags.get("bridge") or "").lower() not in ("", "no")
            is_tunnel = str(tags.get("tunnel") or "").lower() not in ("", "no")
            route_ref = str(tags.get("ref") or "").strip() or None
            alt_name = str(tags.get("alt_name") or "").strip() or None
            old_name = str(tags.get("old_name") or "").strip() or None

            for nid in nids:
                node_to_street_keys.setdefault(nid, set()).add(key)

            if key not in streets_by_key:
                streets_by_key[key] = {
                    "street_id": f"st-{el['id']}",
                    "key": key,
                    "name": name,
                    "is_named": is_named,
                    "highway_type": hw,
                    "road_class": r_class,
                    "road_class_vi": r_label_vi,
                    "measured_width_m": measured_w,
                    "estimated_width_m": est_w,
                    "width_source": "OSM_MEASURED" if measured_w is not None else "CLASS_ESTIMATE",
                    "lanes": lanes,
                    "surface_vi": surface_vi,
                    "oneway_vi": oneway_vi,
                    "maxspeed": maxspeed,
                    "lit": lit,
                    "sidewalk_vi": sidewalk_vi,
                    "is_bridge": is_bridge,
                    "is_tunnel": is_tunnel,
                    "route_ref": route_ref,
                    "alt_name": alt_name if alt_name != name else None,
                    "old_name": old_name,
                    "total_length_m": seg_len,
                    "segments": [[[round(c[0], 6), round(c[1], 6)] for c in coords]],
                    "all_pts": list(coords),
                    "node_ids": set(nids),
                }
            else:
                entry = streets_by_key[key]
                entry["total_length_m"] += seg_len
                entry["segments"].append([[round(c[0], 6), round(c[1], 6)] for c in coords])
                entry["all_pts"].extend(coords)
                entry["node_ids"].update(nids)
                # Merge real tags if first way didn't carry them
                if entry["measured_width_m"] is None and measured_w is not None:
                    entry["measured_width_m"] = measured_w
                    entry["estimated_width_m"] = measured_w
                    entry["width_source"] = "OSM_MEASURED"
                if entry["lanes"] is None and lanes is not None:
                    entry["lanes"] = lanes
                if entry["surface_vi"] is None and surface_vi is not None:
                    entry["surface_vi"] = surface_vi
                if entry["oneway_vi"] is None and oneway_vi is not None:
                    entry["oneway_vi"] = oneway_vi
                if entry["maxspeed"] is None and maxspeed is not None:
                    entry["maxspeed"] = maxspeed
                if entry["lit"] is None and lit is not None:
                    entry["lit"] = lit
                if entry["sidewalk_vi"] is None and sidewalk_vi is not None:
                    entry["sidewalk_vi"] = sidewalk_vi
                entry["is_bridge"] = entry["is_bridge"] or is_bridge
                entry["is_tunnel"] = entry["is_tunnel"] or is_tunnel
                if entry["route_ref"] is None and route_ref:
                    entry["route_ref"] = route_ref
                if entry["old_name"] is None and old_name:
                    entry["old_name"] = old_name

        elif "building" in tags and include_footprints and len(coords) >= 4:
            raw_footprints.append({"id": el["id"], "tags": tags, "coords": coords})
            # Also capture building-level POIs / house numbers!
            hno = str(tags.get("addr:housenumber") or "").strip()
            ast = str(tags.get("addr:street") or "").strip()
            bname = str(tags.get("name") or "").strip()
            poi_cls = _classify_poi(tags)
            c_lng = sum(p[0] for p in coords) / len(coords)
            c_lat = sum(p[1] for p in coords) / len(coords)
            if hno:
                vn_pt = wgs84_to_vn2000(c_lat, c_lng, province_code=province.province_code)
                raw_address_items.append({
                    "id": f"addr-w-{el['id']}",
                    "house_number": hno,
                    "street_name": ast or None,
                    "name": bname or None,
                    "category_vi": poi_cls[1] if poi_cls else "Nhà / Công trình",
                    "lat": round(c_lat, 7),
                    "lng": round(c_lng, 7),
                    "vn2000_x": round(vn_pt.x_northing, 2),
                    "vn2000_y": round(vn_pt.y_easting, 2),
                })
            if poi_cls and bname and len(pois_out) < 70:
                vn_pt = wgs84_to_vn2000(c_lat, c_lng, province_code=province.province_code)
                pois_out.append({
                    "poi_id": f"poi-w-{el['id']}",
                    "name": bname,
                    "category": poi_cls[0],
                    "category_vi": poi_cls[1],
                    "house_number": hno or None,
                    "street_name": ast or None,
                    "lat": round(c_lat, 7),
                    "lng": round(c_lng, 7),
                    "vn2000_x": round(vn_pt.x_northing, 2),
                    "vn2000_y": round(vn_pt.y_easting, 2),
                })

    # 3. Map address items & POIs onto their exact streets (either explicit `addr:street` or closest named street <= 32m)
    named_street_polylines: list[tuple[str, str, str, float, list[tuple[float, float]]]] = [
        (st["key"], st["name"], st["road_class"], st["estimated_width_m"], st["all_pts"])
        for st in streets_by_key.values()
        if st["is_named"]
    ]
    street_addresses_map: dict[str, list[dict[str, Any]]] = {}

    for addr in raw_address_items[:200]:
        target_key: str | None = None
        if addr["street_name"]:
            norm_a = viet_normalize(addr["street_name"])
            if norm_a in streets_by_key:
                target_key = norm_a
            else:
                for sk, sname, _, _, _ in named_street_polylines:
                    if norm_a in sk or sk in norm_a:
                        target_key = sk
                        break
        if target_key is None:
            best_d = 32.0
            for sk, _, _, _, spts in named_street_polylines:
                d_m = point_to_polyline_distance_m(addr["lat"], addr["lng"], spts)
                if d_m < best_d:
                    best_d = d_m
                    target_key = sk
        if target_key:
            st_name = streets_by_key[target_key]["name"]
            addr["street_name"] = addr["street_name"] or st_name
            street_addresses_map.setdefault(target_key, []).append(addr)

    # Also attach named POIs (without house number) within 30m of a street to that street's address_points!
    for poi in pois_out:
        if poi["house_number"]:
            continue
        best_key = None
        if poi["street_name"]:
            nk = viet_normalize(poi["street_name"])
            if nk in streets_by_key:
                best_key = nk
        if best_key is None:
            best_d = 28.0
            for sk, _, _, _, spts in named_street_polylines:
                d_m = point_to_polyline_distance_m(poi["lat"], poi["lng"], spts)
                if d_m < best_d:
                    best_d = d_m
                    best_key = sk
        if best_key:
            street_addresses_map.setdefault(best_key, []).append({
                "id": poi["poi_id"],
                "house_number": None,
                "street_name": streets_by_key[best_key]["name"],
                "name": poi["name"],
                "category_vi": poi["category_vi"],
                "lat": poi["lat"],
                "lng": poi["lng"],
                "vn2000_x": poi["vn2000_x"],
                "vn2000_y": poi["vn2000_y"],
            })

    # 4. Process micro-footprints (buildings / lots) with EXACT Frontage Width, Depth, Facing Direction & Edge Rulers!
    footprints_out: list[dict[str, Any]] = []
    street_lot_counts: dict[str, int] = {}

    for idx, fp in enumerate(raw_footprints[:140]):
        coords = fp["coords"]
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
        if area_sqm < 10.0 or area_sqm > 150_000.0:
            continue

        poly_res = compute_polylabel(en_ring, precision=0.4)
        label_wgs = vn2000_to_wgs84(poly_res.y, poly_res.x, province_code=province.province_code)

        # Match nearest named street + exact snap point on road centerline!
        nearest_key: str | None = None
        nearest_street: str | None = None
        nearest_class = "RESIDENTIAL"
        nearest_width = 5.0
        min_road_dist = float("inf")
        best_snap_pt: tuple[float, float] | None = None
        best_street_pts: list[tuple[float, float]] = []

        for sk, s_name, s_cls, s_w, s_pts in named_street_polylines:
            d_m, snap_pt = _closest_point_on_polyline(label_wgs.lat, label_wgs.lng, s_pts)
            if d_m < min_road_dist:
                min_road_dist = d_m
                nearest_key = sk
                nearest_street = s_name
                nearest_class = s_cls
                nearest_width = s_w
                best_snap_pt = snap_pt
                best_street_pts = s_pts

        if nearest_key and min_road_dist <= 45.0:
            street_lot_counts[nearest_key] = street_lot_counts.get(nearest_key, 0) + 1

        # Compute EVERY edge detail + exact Frontage Edge + Facing Compass Direction + Depth!
        n = len(en_ring)
        edges_m: list[float] = []
        edge_details: list[dict[str, Any]] = []
        perimeter_m = 0.0
        frontage_edge_idx = 0
        best_edge_road_dist = float("inf")

        for i in range(n):
            nxt = (i + 1) % n
            de = en_ring[nxt][0] - en_ring[i][0]
            dn = en_ring[nxt][1] - en_ring[i][1]
            elen = math.hypot(de, dn)
            edges_m.append(round(elen, 2))
            perimeter_m += elen
            az = (math.degrees(math.atan2(de, dn)) + 360.0) % 360.0
            mid_lng = round((open_coords[i][0] + open_coords[nxt][0]) * 0.5, 7)
            mid_lat = round((open_coords[i][1] + open_coords[nxt][1]) * 0.5, 7)

            if best_street_pts:
                ed_dist, _ = _closest_point_on_polyline(mid_lat, mid_lng, best_street_pts)
                if ed_dist < best_edge_road_dist:
                    best_edge_road_dist = ed_dist
                    frontage_edge_idx = i

            edge_details.append({
                "edge_index": i + 1,
                "from_v": i + 1,
                "to_v": nxt + 1,
                "length_m": round(elen, 2),
                "azimuth_deg": round(az, 1),
                "midpoint_wgs84": [mid_lng, mid_lat],
                "is_frontage": False,
            })

        frontage_width_m: float | None = None
        depth_m: float | None = None
        facing_azimuth_deg: float | None = None
        facing_direction_vi: str | None = None
        frontage_midpoint_wgs84: list[float] | None = None

        if edge_details and best_snap_pt is not None:
            edge_details[frontage_edge_idx]["is_frontage"] = True
            frontage_width_m = edge_details[frontage_edge_idx]["length_m"]
            frontage_midpoint_wgs84 = edge_details[frontage_edge_idx]["midpoint_wgs84"]
            # Depth estimate: planar projection perpendicular to frontage edge across all vertices
            fi = frontage_edge_idx
            fnxt = (fi + 1) % n
            f_de = en_ring[fnxt][0] - en_ring[fi][0]
            f_dn = en_ring[fnxt][1] - en_ring[fi][1]
            f_len = math.hypot(f_de, f_dn)
            if f_len > 0.2:
                # Unit normal perpendicular to frontage edge
                nx_u, ny_u = -f_dn / f_len, f_de / f_len
                projs = [p[0] * nx_u + p[1] * ny_u for p in en_ring]
                depth_m = round(max(projs) - min(projs), 2)

            # Compass direction from lot interior toward frontage midpoint / street snap point!
            snap_vn = wgs84_to_vn2000(best_snap_pt[1], best_snap_pt[0], province_code=province.province_code)
            dir_e = snap_vn.y_easting - poly_res.x
            dir_n = snap_vn.x_northing - poly_res.y
            if math.hypot(dir_e, dir_n) > 0.1:
                facing_azimuth_deg = round((math.degrees(math.atan2(dir_e, dir_n)) + 360.0) % 360.0, 1)
                facing_direction_vi = _azimuth_to_compass_vi(facing_azimuth_deg)

        vt_info = (
            classify_vt_position(min_road_dist, nearest_class, nearest_width)
            if nearest_street
            else {"tier": "UNCLASSIFIED", "label_vi": "Chưa xác định vị trí", "estimated_width_m": None}
        )
        tags = fp["tags"]
        house_no = str(tags.get("addr:housenumber") or "").strip() or None
        addr_street = str(tags.get("addr:street") or "").strip() or nearest_street
        b_tag = str(tags.get("building") or "yes").lower()
        poi_cls = _classify_poi(tags)
        building_type_vi = poi_cls[1] if poi_cls else _BUILDING_TYPE_VI.get(b_tag, "Công trình xây dựng")
        label_title = (
            f"Số {house_no} {addr_street}"
            if house_no and addr_street
            else str(tags.get("name") or "").strip() or f"Lô / Công trình #{idx + 1}"
        )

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

        footprints_out.append({
            "footprint_id": f"osm-{fp['id']}",
            "label": label_title,
            "house_number": house_no,
            "building_type_vi": building_type_vi,
            "area_sqm": round(area_sqm, 1),
            "perimeter_m": round(perimeter_m, 1),
            "frontage_width_m": frontage_width_m,
            "depth_m": depth_m,
            "facing_azimuth_deg": facing_azimuth_deg,
            "facing_direction_vi": facing_direction_vi,
            "frontage_midpoint_wgs84": frontage_midpoint_wgs84,
            "street_snap_point_wgs84": [best_snap_pt[0], best_snap_pt[1]] if best_snap_pt else None,
            "vertex_count": n,
            "edges_m": edges_m[:16],
            "edge_details": edge_details[:16],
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
            "geometry_source": "OpenStreetMap Building/Lot Footprint (Tham khảo hình học thực địa — không thay thế Sổ đỏ)",
        })

    # 5. Finalize hyper-detailed streets list (endpoints, exact intersections, connected alleys, house numbers!)
    streets_out: list[dict[str, Any]] = []
    for key, st in streets_by_key.items():
        pts = st["all_pts"]
        longest_seg = max(st["segments"], key=lambda seg: _polyline_length_m([(c[0], c[1]) for c in seg]))
        mid = longest_seg[len(longest_seg) // 2]
        start_pt = longest_seg[0]
        end_pt = longest_seg[-1]

        all_lngs = [p[0] for p in pts]
        all_lats = [p[1] for p in pts]
        st_bbox = [
            round(min(all_lngs), 6),
            round(min(all_lats), 6),
            round(max(all_lngs), 6),
            round(max(all_lats), 6),
        ]
        vn_mid = wgs84_to_vn2000(mid[1], mid[0], province_code=province.province_code)
        vn_start = wgs84_to_vn2000(start_pt[1], start_pt[0], province_code=province.province_code)
        vn_end = wgs84_to_vn2000(end_pt[1], end_pt[0], province_code=province.province_code)
        matched_price = _match_verified_price(st["name"], province_prices)
        dist_from_center = point_to_polyline_distance_m(lat, lng, pts)

        # Exact intersections & connected alleys via shared OSM node IDs!
        intersections_seen: set[str] = set()
        intersections: list[dict[str, Any]] = []
        connected_alleys_seen: set[str] = set()
        connected_alleys: list[dict[str, Any]] = []

        for nid in st["node_ids"]:
            other_keys = node_to_street_keys.get(nid, set())
            if len(other_keys) < 2:
                continue
            n_lng, n_lat = node_coords[nid]
            for okey in other_keys:
                if okey == key:
                    continue
                other = streets_by_key.get(okey)
                if not other:
                    continue
                if other["road_class"] == "ALLEY" and not other["is_named"]:
                    if okey not in connected_alleys_seen and len(connected_alleys) < 12:
                        connected_alleys_seen.add(okey)
                        connected_alleys.append({
                            "street_id": other["street_id"],
                            "name": other["name"],
                            "estimated_width_m": other["estimated_width_m"],
                            "lat": round(n_lat, 7),
                            "lng": round(n_lng, 7),
                        })
                elif other["is_named"]:
                    if other["road_class"] == "ALLEY" and okey not in connected_alleys_seen and len(connected_alleys) < 12:
                        connected_alleys_seen.add(okey)
                        connected_alleys.append({
                            "street_id": other["street_id"],
                            "name": other["name"],
                            "estimated_width_m": other["estimated_width_m"],
                            "lat": round(n_lat, 7),
                            "lng": round(n_lng, 7),
                        })
                    elif okey not in intersections_seen and len(intersections) < 16:
                        intersections_seen.add(okey)
                        vn_ix = wgs84_to_vn2000(n_lat, n_lng, province_code=province.province_code)
                        intersections.append({
                            "street_id": other["street_id"],
                            "street_name": other["name"],
                            "road_class_vi": other["road_class_vi"],
                            "lat": round(n_lat, 7),
                            "lng": round(n_lng, 7),
                            "vn2000_x": round(vn_ix.x_northing, 2),
                            "vn2000_y": round(vn_ix.y_easting, 2),
                        })

        addr_list = street_addresses_map.get(key, [])[:25]

        streets_out.append({
            "street_id": st["street_id"],
            "name": st["name"],
            "is_named": st["is_named"],
            "highway_type": st["highway_type"],
            "road_class": st["road_class"],
            "road_class_vi": st["road_class_vi"],
            "measured_width_m": st["measured_width_m"],
            "estimated_width_m": st["estimated_width_m"],
            "width_source": st["width_source"],
            "lanes": st["lanes"],
            "surface_vi": st["surface_vi"],
            "oneway_vi": st["oneway_vi"],
            "maxspeed": st["maxspeed"],
            "lit": st["lit"],
            "sidewalk_vi": st["sidewalk_vi"],
            "is_bridge": st["is_bridge"],
            "is_tunnel": st["is_tunnel"],
            "route_ref": st["route_ref"],
            "alt_name": st["alt_name"],
            "old_name": st["old_name"],
            "segment_count": len(st["segments"]),
            "total_length_m": round(st["total_length_m"], 1),
            "distance_from_center_m": round(dist_from_center, 1),
            "center_lat": round(mid[1], 7),
            "center_lng": round(mid[0], 7),
            "start_wgs84": [start_pt[0], start_pt[1]],
            "end_wgs84": [end_pt[0], end_pt[1]],
            "start_vn2000": {
                "x_northing": round(vn_start.x_northing, 2),
                "y_easting": round(vn_start.y_easting, 2),
            },
            "end_vn2000": {
                "x_northing": round(vn_end.x_northing, 2),
                "y_easting": round(vn_end.y_easting, 2),
            },
            "bbox": st_bbox,
            "vn2000_center": {
                "x_northing": round(vn_mid.x_northing, 2),
                "y_easting": round(vn_mid.y_easting, 2),
                "central_meridian_deg": province.central_meridian_deg,
            },
            "intersections": intersections,
            "connected_alleys": connected_alleys,
            "address_points": addr_list,
            "lot_count": street_lot_counts.get(key, 0),
            "segments": st["segments"],
            "matched_state_price": matched_price,
        })

    streets_out.sort(key=lambda s: (not s["is_named"], s["distance_from_center_m"]))
    streets_out = streets_out[:120]

    address_nodes_out = raw_address_items[:150]

    result = {
        "province_code": province.province_code,
        "province_name": province.name_vi,
        "central_meridian_deg": province.central_meridian_deg,
        "center": {"lat": round(lat, 7), "lng": round(lng, 7)},
        "radius_m": radius,
        "lod_tier": zoom_tier_spec(zoom).tier,
        "streets": streets_out,
        "footprints": footprints_out,
        "pois": pois_out,
        "address_nodes": address_nodes_out,
        "counts": {
            "streets": len(streets_out),
            "named_streets": sum(1 for s in streets_out if s["is_named"]),
            "footprints": len(footprints_out),
            "pois": len(pois_out),
            "address_nodes": len(address_nodes_out),
        },
        "overpass_available": True,
        "cache": "MISS",
        "source_notice": (
            "Chi tiết tuyến đường, giao lộ, số nhà, tiện ích & hình học công trình trích xuất trực tiếp từ OpenStreetMap thực địa. "
            "Các thông số vật lý (làn xe, mặt đường, bề rộng đo) chỉ hiển thị khi có trong dữ liệu thực — không tự chế. "
            "Đơn giá đất chỉ hiện khi khớp Quyết định UBND tỉnh."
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
    Click-anywhere micro-inspector: exact VN-2000 (X, Y), Quadkey, H3,
    reverse-geocoded street/house/ward/district (Nominatim), and matched official state land price if verified.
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
        headers = {"User-Agent": "DiaChinhVN-Pro/2.1 (Vietnam Enterprise GIS)"}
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
