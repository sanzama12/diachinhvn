"""
Live Area Seller-Listing Market Average & Official State Price Comparison Service.

STRICT ZERO-HALLUCINATION DUAL-PRICE ARCHITECTURE:
1. **Official State Price (Giá chính thống của Nhà nước):**
   - Strictly queried from verified `state_land_prices` records with full legal provenance
     (`source_agency`, `legal_document`, `effective_date`, `official_url`, VT1–VT4).
   - NEVER fabricates official UBND land prices for provinces/streets not yet synced!
2. **Real Area Seller-Listing Average (Giá trung bình khu vực của người đăng bán):**
   - Queries live, public, real seller listings across ALL 34 post-2025 provinces of Vietnam
     via the open public Nhà Tốt / Chợ Tốt listing API (`gateway.chotot.com/v1/public/ad-listing`).
   - Maps all 34 post-2025 provinces (including merged legacy provinces) automatically via the
     official 63-region directory (`gateway.chotot.com/v2/public/chapy-pro/regions`).
   - Applies strict sanity filtering + 10% trimmed mean & median (IQR-resistant) so fake 1 VNĐ
     or typo listings never skew the area average!
   - Returns exact clickable original listing URLs (`https://www.nhatot.com/{list_id}.htm`)
     for 100% transparent user verification.
"""

from __future__ import annotations

import asyncio
import math
import re
import time
from typing import Any

import httpx

from diachinh_gis.enterprise_gis import trigram_similarity, viet_normalize
from diachinh_gis.provinces_34 import detect_province_for_point, get_province_by_code

from ..config.cache import spatial_cache
from ..config.http_client import borrow_http_client
from ..repositories import repo

CHOTOT_REGIONS_URL = "https://gateway.chotot.com/v2/public/chapy-pro/regions"
CHOTOT_LISTING_URL = "https://gateway.chotot.com/v1/public/ad-listing"

_HTTP_HEADERS = {
    "User-Agent": "DiaChinhVN-Pro/2.1 (Vietnam PropTech Dual-Price Intelligence)",
    "Accept": "application/json",
}

_CATEGORY_CODE_MAP: dict[str, tuple[str, str]] = {
    "ALL": ("1000", "Tất cả Nhà & Đất"),
    "LAND": ("1040", "Đất nền / Đất thổ cư"),
    "HOUSE": ("1020", "Nhà ở / Nhà phố"),
    "APARTMENT": ("1010", "Căn hộ / Chung cư"),
}

_AD_CATEGORY_VI: dict[int, str] = {
    1010: "Chung cư / Căn hộ",
    1020: "Nhà ở / Nhà phố",
    1030: "Văn phòng / Mặt bằng",
    1040: "Đất nền / Đất thổ cư",
}

_ADMIN_PREFIX_RE = re.compile(
    r"^(?:thành phố|tp\.?|tỉnh|quận|huyện|thị xã|phường|xã|thị trấn|đường|phố|đại lộ|quốc lộ)\s+",
    re.IGNORECASE,
)


def _strip_admin_prefix(text: str) -> str:
    return _ADMIN_PREFIX_RE.sub("", text.strip()).strip()


def _haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return sorted_vals[0]
    pos = (len(sorted_vals) - 1) * pct
    lo = int(math.floor(pos))
    hi = int(math.ceil(pos))
    if lo == hi:
        return sorted_vals[lo]
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (pos - lo)


def _trimmed_mean(sorted_vals: list[float], trim_ratio: float = 0.10) -> float:
    n = len(sorted_vals)
    if n == 0:
        return 0.0
    if n < 5:
        return sum(sorted_vals) / n
    k = max(1, int(n * trim_ratio))
    trimmed = sorted_vals[k : n - k] or sorted_vals
    return sum(trimmed) / len(trimmed)


async def _get_chotot_region_lookup(client: httpx.AsyncClient) -> dict[str, str]:
    """Fetch & cache (24h) normalized Vietnamese province name -> Chợ Tốt `region_v2` ID."""
    cached, hit = spatial_cache.get_or_compute("chotot:regions:v1", 86400, lambda: None)
    if hit and isinstance(cached, dict) and cached:
        return cached

    mapping: dict[str, str] = {}
    try:
        r = await client.get(CHOTOT_REGIONS_URL, headers=_HTTP_HEADERS, timeout=6.0)
        if r.status_code == 200:
            for entry in r.json().get("regions", []):
                if not isinstance(entry, dict):
                    continue
                for reg_id, meta in entry.items():
                    if isinstance(meta, dict) and meta.get("name"):
                        norm = viet_normalize(_strip_admin_prefix(str(meta["name"])))
                        mapping[norm] = str(reg_id)
    except Exception:
        pass

    if mapping:
        spatial_cache.invalidate_prefix("chotot:regions:v1")
        spatial_cache.get_or_compute("chotot:regions:v1", 86400, lambda: mapping)
    return mapping


def _resolve_region_ids_for_province(province_code: str, region_map: dict[str, str]) -> list[str]:
    """Resolve ALL matching Chợ Tốt `region_v2` IDs for any of the 34 post-2025 provinces (incl. merged ones)."""
    prov = get_province_by_code(province_code)
    candidates = [prov.short_name, prov.name_vi, *prov.merged_from]
    ids: list[str] = []
    for cand in candidates:
        norm = viet_normalize(_strip_admin_prefix(cand))
        if norm in region_map and region_map[norm] not in ids:
            ids.append(region_map[norm])
            continue
        # Handle slight spelling differences (e.g., "ba ria vung tau" vs "ba ria - vung tau")
        for r_norm, r_id in region_map.items():
            if (norm in r_norm or r_norm in norm) and r_id not in ids:
                ids.append(r_id)
                break
    return ids


async def _fetch_chotot_ads(
    client: httpx.AsyncClient,
    *,
    cg: str,
    region_v2: str | None = None,
    q: str | None = None,
    limit: int = 40,
) -> tuple[list[dict[str, Any]], int]:
    params: dict[str, str] = {
        "cg": cg,
        "st": "s,k",  # Strictly FOR SALE listings (cần bán), never rentals!
        "limit": str(max(10, min(50, limit))),
    }
    if region_v2:
        params["region_v2"] = region_v2
    if q:
        params["q"] = q
    try:
        r = await client.get(CHOTOT_LISTING_URL, params=params, headers=_HTTP_HEADERS, timeout=5.5)
        if r.status_code == 200:
            data = r.json()
            return (list(data.get("ads") or []), int(data.get("total") or 0))
    except Exception:
        pass
    return ([], 0)


def _normalize_ad(
    ad: dict[str, Any],
    *,
    ref_lat: float | None = None,
    ref_lng: float | None = None,
) -> dict[str, Any] | None:
    """Validate & normalize a real seller listing (strict outlier/sanity filter)."""
    list_id = ad.get("list_id")
    price = ad.get("price")
    size = ad.get("size")
    p_mil = ad.get("price_million_per_m2")

    if not list_id or not isinstance(price, (int, float)) or price < 100_000_000:
        return None
    if not isinstance(size, (int, float)) or size < 12.0 or size > 100_000.0:
        return None

    if isinstance(p_mil, (int, float)) and p_mil > 0:
        price_vnd_sqm = round(float(p_mil) * 1_000_000.0)
    else:
        price_vnd_sqm = round(float(price) / float(size))

    # Reject obvious typo/spam listings (< 400k/m² or > 2.5 tỷ/m²)
    if price_vnd_sqm < 400_000 or price_vnd_sqm > 2_500_000_000:
        return None

    ad_lat = ad.get("latitude")
    ad_lng = ad.get("longitude")
    dist_m: float | None = None
    if (
        ref_lat is not None
        and ref_lng is not None
        and isinstance(ad_lat, (int, float))
        and isinstance(ad_lng, (int, float))
        and 7.0 <= float(ad_lat) <= 24.5
        and 101.0 <= float(ad_lng) <= 115.0
    ):
        dist_m = round(_haversine_m(ref_lat, ref_lng, float(ad_lat), float(ad_lng)), 0)

    cat_id = int(ad.get("category") or 1000)
    return {
        "list_id": int(list_id),
        "subject": str(ad.get("subject") or "Tin rao bán BĐS").strip(),
        "price_vnd": int(price),
        "size_sqm": round(float(size), 1),
        "price_vnd_sqm": int(price_vnd_sqm),
        "category_id": cat_id,
        "category_vi": _AD_CATEGORY_VI.get(cat_id, "Nhà đất"),
        "street_name": str(ad.get("street_name") or "").strip() or None,
        "ward_name": str(ad.get("ward_name") or "").strip() or None,
        "area_name": str(ad.get("area_name") or "").strip() or None,
        "region_name": str(ad.get("region_name") or "").strip() or None,
        "lat": round(float(ad_lat), 6) if isinstance(ad_lat, (int, float)) else None,
        "lng": round(float(ad_lng), 6) if isinstance(ad_lng, (int, float)) else None,
        "distance_m": dist_m,
        "posted_date": str(ad.get("date") or "").strip() or None,
        "seller_name": str(ad.get("account_name") or "").strip() or None,
        "is_owner_direct": not bool(ad.get("company_ad")),
        "listing_url": f"https://www.nhatot.com/{list_id}.htm",
    }


def _compute_stats(listings: list[dict[str, Any]]) -> dict[str, Any]:
    if not listings:
        return {
            "sample_count": 0,
            "avg_vnd_sqm": None,
            "median_vnd_sqm": None,
            "p25_vnd_sqm": None,
            "p75_vnd_sqm": None,
            "min_vnd_sqm": None,
            "max_vnd_sqm": None,
            "land_avg_vnd_sqm": None,
            "land_sample_count": 0,
            "house_avg_vnd_sqm": None,
            "house_sample_count": 0,
            "apartment_avg_vnd_sqm": None,
            "apartment_sample_count": 0,
        }

    all_vals = sorted(float(x["price_vnd_sqm"]) for x in listings)
    land_vals = sorted(float(x["price_vnd_sqm"]) for x in listings if x["category_id"] == 1040)
    house_vals = sorted(float(x["price_vnd_sqm"]) for x in listings if x["category_id"] == 1020)
    apt_vals = sorted(float(x["price_vnd_sqm"]) for x in listings if x["category_id"] == 1010)

    return {
        "sample_count": len(all_vals),
        "avg_vnd_sqm": round(_trimmed_mean(all_vals, 0.10)),
        "median_vnd_sqm": round(_percentile(all_vals, 0.50)),
        "p25_vnd_sqm": round(_percentile(all_vals, 0.25)),
        "p75_vnd_sqm": round(_percentile(all_vals, 0.75)),
        "min_vnd_sqm": round(all_vals[0]),
        "max_vnd_sqm": round(all_vals[-1]),
        "land_avg_vnd_sqm": round(_trimmed_mean(land_vals, 0.10)) if land_vals else None,
        "land_sample_count": len(land_vals),
        "house_avg_vnd_sqm": round(_trimmed_mean(house_vals, 0.10)) if house_vals else None,
        "house_sample_count": len(house_vals),
        "apartment_avg_vnd_sqm": round(_trimmed_mean(apt_vals, 0.10)) if apt_vals else None,
        "apartment_sample_count": len(apt_vals),
    }


def _match_official_state_prices(
    *,
    province_code: str | None,
    query_text: str | None,
    land_code: str | None = None,
) -> list[dict[str, Any]]:
    """Retrieve strictly verified Official State Land Price records matching the province/street/ward."""
    all_prov_prices = repo.list_state_prices(province_code=province_code, land_code=land_code)
    if not query_text or not all_prov_prices:
        return all_prov_prices

    clean_q = _strip_admin_prefix(query_text)
    norm_q = viet_normalize(clean_q)
    if not norm_q:
        return all_prov_prices

    exact_street_hits: list[tuple[float, dict[str, Any]]] = []
    ward_hits: list[dict[str, Any]] = []
    for p in all_prov_prices:
        st_norm = viet_normalize(_strip_admin_prefix(p["street_name"]))
        if norm_q == st_norm or norm_q in st_norm or st_norm in norm_q:
            exact_street_hits.append((0.99 if norm_q == st_norm else 0.95, p))
            continue
        sc = trigram_similarity(clean_q, p["street_name"])
        if sc >= 0.58:
            exact_street_hits.append((sc, p))
            continue
        ward_norm = viet_normalize(p["ward_or_area_name"])
        if norm_q in ward_norm:
            ward_hits.append(p)

    if exact_street_hits:
        exact_street_hits.sort(key=lambda pair: -pair[0])
        return [p for _, p in exact_street_hits]
    if ward_hits:
        return ward_hits

    # Return empty when specifically searching an unsynced street, while caller also gets province overview
    return []


async def fetch_area_price_benchmark(
    *,
    province_code: str | None = None,
    q: str | None = None,
    lat: float | None = None,
    lng: float | None = None,
    property_type: str = "ALL",
    land_code: str | None = None,
    radius_km: float = 3.0,
) -> dict[str, Any]:
    """
    Dual-Price Decision Benchmark combining:
    1. Live Area Seller-Listing Average (Chợ Tốt / Nhà Tốt real public listings with outlier trimming)
    2. Official State Land Price Decisions (Verified QĐ UBND tỉnh VT1–VT4 with legal provenance)
    3. Automatic Market-to-State comparison ratio when both sources exist!
    """
    t0 = time.perf_counter()
    prop_key = property_type.upper() if property_type.upper() in _CATEGORY_CODE_MAP else "ALL"
    cg_code, prop_label_vi = _CATEGORY_CODE_MAP[prop_key]

    resolved_province = None
    if province_code:
        resolved_province = get_province_by_code(province_code)
    elif lat is not None and lng is not None:
        resolved_province = detect_province_for_point(lat, lng)

    pcode = resolved_province.province_code if resolved_province else None
    clean_q = _strip_admin_prefix(q) if q and q.strip() else None

    # 5-minute RAM cache keyed by province + normalized query + quantized coord + property_type
    g_lat = round(lat * 200) / 200.0 if lat is not None else 0.0
    g_lng = round(lng * 200) / 200.0 if lng is not None else 0.0
    cache_key = f"price_bench:v2:{pcode or 'ALL'}:{viet_normalize(clean_q or '')}:{g_lat:.3f}:{g_lng:.3f}:{prop_key}:{land_code or 'ALL'}"

    async def _compute_benchmark() -> dict[str, Any]:
        return await _compute_area_price_benchmark_live(
            t0=t0,
            prop_key=prop_key,
            cg_code=cg_code,
            prop_label_vi=prop_label_vi,
            resolved_province=resolved_province,
            pcode=pcode,
            clean_q=clean_q,
            lat=lat,
            lng=lng,
            land_code=land_code,
            radius_km=radius_km,
        )

    result, hit = await spatial_cache.get_or_compute_async(
        cache_key,
        300,
        _compute_benchmark,
        stale_seconds=300,
        should_cache=lambda d: bool(
            isinstance(d, dict)
            and (
                (d.get("market_seller_average") or {}).get("sample_count", 0) > 0
                or (d.get("official_state_price") or {}).get("sample_count", 0) > 0
            )
        ),
    )
    if hit:
        return {**result, "cache": "HIT_RAM", "latency_ms": round((time.perf_counter() - t0) * 1000.0, 2)}
    return result


async def _compute_area_price_benchmark_live(
    *,
    t0: float,
    prop_key: str,
    cg_code: str,
    prop_label_vi: str,
    resolved_province: Any,
    pcode: str | None,
    clean_q: str | None,
    lat: float | None,
    lng: float | None,
    land_code: str | None,
    radius_km: float,
) -> dict[str, Any]:
    # 1. Official State Land Price Decisions (Strictly Zero-Hallucination!)
    matched_state_items = _match_official_state_prices(
        province_code=pcode,
        query_text=clean_q,
        land_code=land_code,
    )
    province_state_items = repo.list_state_prices(province_code=pcode, land_code=land_code) if pcode else matched_state_items
    is_exact_street_state_match = bool(clean_q and len(matched_state_items) > 0)
    state_scope_items = matched_state_items if matched_state_items else province_state_items

    state_vt1_vals = [float(x["vt1_vnd_sqm"]) for x in state_scope_items if x.get("vt1_vnd_sqm")]
    state_decisions: list[dict[str, str]] = []
    seen_docs: set[str] = set()
    for item in state_scope_items:
        doc = item["legal_document"]
        if doc not in seen_docs:
            seen_docs.add(doc)
            state_decisions.append({
                "legal_document": doc,
                "source_agency": item["source_agency"],
                "effective_date": item["effective_date"],
                "official_url": item["official_url"],
            })

    official_state_summary = {
        "sync_status": "OFFICIAL_SYNCED" if len(state_scope_items) > 0 else "UNSYNCED",
        "match_scope": (
            "EXACT_ROUTE_OR_WARD"
            if is_exact_street_state_match
            else ("PROVINCE_VERIFIED_ROUTES" if len(state_scope_items) > 0 else "UNSYNCED")
        ),
        "record_count": len(state_scope_items),
        "avg_vt1_vnd_sqm": round(sum(state_vt1_vals) / len(state_vt1_vals)) if state_vt1_vals else None,
        "min_vt1_vnd_sqm": round(min(state_vt1_vals)) if state_vt1_vals else None,
        "max_vt1_vnd_sqm": round(max(state_vt1_vals)) if state_vt1_vals else None,
        "top_routes": state_scope_items[:8],
        "decisions": state_decisions,
        "no_official_source_message": (
            None
            if is_exact_street_state_match or (not clean_q and len(state_scope_items) > 0)
            else (
                f"Tuyến/khu vực '{clean_q}' chưa được nạp bản ghi riêng trong Quyết định bảng giá đất tỉnh — "
                f"đang hiển thị các tuyến đã xác minh khác thuộc {resolved_province.short_name} để tham khảo."
                if clean_q and len(state_scope_items) > 0
                else (
                    f"Chưa đồng bộ Quyết định Bảng giá đất UBND chính thức tại "
                    f"{resolved_province.name_vi if resolved_province else 'khu vực này'}. "
                    "Hệ thống tuyệt đối KHÔNG tự chế giá Nhà nước."
                )
            )
        ),
    }

    # 2. Live Seller Listings Average from Nhà Tốt / Chợ Tốt (ALL 34 PROVINCES!)
    raw_ads_pool: list[dict[str, Any]] = []
    total_available = 0
    scope_label_vi = ""

    async with borrow_http_client(verify_ssl=True) as client:
        region_map = await _get_chotot_region_lookup(client)
        region_ids = _resolve_region_ids_for_province(pcode, region_map) if pcode else []
        primary_reg = region_ids[0] if region_ids else None

        tasks: list[Any] = []
        if clean_q:
            # Query ALL legacy regions inside a merged 2025 province (e.g., VN-LD = Lâm Đồng + Đắk Nông + Bình Thuận!)
            for rid in (region_ids if region_ids else [None]):
                tasks.append(_fetch_chotot_ads(client, cg=cg_code, region_v2=rid, q=clean_q, limit=45))
            scope_label_vi = f"Tin đăng thực tế khu vực '{clean_q}'" + (
                f" ({resolved_province.short_name})" if resolved_province else ""
            )
        else:
            # Province-wide real listings across ALL legacy merged regions
            if prop_key == "ALL":
                for rid in (region_ids if region_ids else [None]):
                    tasks.append(_fetch_chotot_ads(client, cg="1040", region_v2=rid, limit=25))
                    tasks.append(_fetch_chotot_ads(client, cg="1020", region_v2=rid, limit=25))
            else:
                for rid in (region_ids if region_ids else [None]):
                    tasks.append(_fetch_chotot_ads(client, cg=cg_code, region_v2=rid, limit=40))
            scope_label_vi = (
                f"Tin đăng thực tế toàn {resolved_province.name_vi}"
                if resolved_province
                else "Tin đăng thực tế toàn quốc Việt Nam"
            )

        results = await asyncio.gather(*tasks, return_exceptions=True)
        for res in results:
            if isinstance(res, tuple):
                ads, tot = res
                raw_ads_pool.extend(ads)
                total_available += tot

        normalized_first: list[dict[str, Any]] = []
        seen_ids: set[int] = set()
        for ad in raw_ads_pool:
            norm = _normalize_ad(ad, ref_lat=lat, ref_lng=lng)
            if norm and norm["list_id"] not in seen_ids:
                seen_ids.add(norm["list_id"])
                normalized_first.append(norm)

        # When searching a specific district/ward/street (e.g. "La Gi", "Tân Hải"), keep strictly matching ads first!
        if clean_q and normalized_first:
            norm_q = viet_normalize(clean_q)
            tokens = [t for t in norm_q.split() if len(t) >= 2]
            strict_matches = []
            for item in normalized_first:
                haystack = viet_normalize(
                    " ".join(
                        filter(
                            None,
                            [
                                item.get("ward_name"),
                                item.get("area_name"),
                                item.get("street_name"),
                                item.get("region_name"),
                                item.get("subject"),
                            ],
                        )
                    )
                )
                if norm_q in haystack or (len(tokens) >= 2 and all(t in haystack for t in tokens)):
                    strict_matches.append(item)
            if len(strict_matches) >= 3:
                normalized_first = strict_matches

        if clean_q and len(normalized_first) < 4 and region_ids:
            broader_tasks = [
                _fetch_chotot_ads(client, cg=cg_code if prop_key != "ALL" else "1040", region_v2=rid, limit=25)
                for rid in region_ids
            ]
            broader_res = await asyncio.gather(*broader_tasks, return_exceptions=True)
            for res in broader_res:
                if isinstance(res, tuple):
                    ads, tot = res
                    total_available = max(total_available, tot)
                    for ad in ads:
                        norm = _normalize_ad(ad, ref_lat=lat, ref_lng=lng)
                        if norm and norm["list_id"] not in seen_ids:
                            seen_ids.add(norm["list_id"])
                            normalized_first.append(norm)
            if len(normalized_first) > 0:
                scope_label_vi = (
                    f"Tin rao bán quanh '{clean_q}' & lân cận ({resolved_province.short_name})"
                    if resolved_province
                    else f"Tin rao bán quanh '{clean_q}'"
                )

    # Sort listings: closest to clicked/selected coordinate first, else latest/most relevant
    if lat is not None and lng is not None:
        # Prefer listings within radius_km if at least 4 exist nearby
        max_dist_m = max(500.0, min(25_000.0, radius_km * 1000.0))
        nearby_only = [x for x in normalized_first if x["distance_m"] is not None and x["distance_m"] <= max_dist_m]
        if len(nearby_only) >= 4:
            working_listings = sorted(nearby_only, key=lambda x: x["distance_m"] or 1e9)
            scope_label_vi = f"Tin rao bán trong bán kính {radius_km:.1f} km quanh vị trí đang xem"
        else:
            working_listings = sorted(
                normalized_first,
                key=lambda x: (x["distance_m"] if x["distance_m"] is not None else 1e9),
            )
    else:
        working_listings = normalized_first

    market_stats = _compute_stats(working_listings)

    # 3. Decision Comparison (STRICT APPLE-TO-APPLE: only compute ratio when route/ward directly matches official QĐ!)
    market_avg = market_stats["avg_vnd_sqm"]
    state_vt1 = official_state_summary["avg_vt1_vnd_sqm"]
    is_same_scope = official_state_summary["match_scope"] == "EXACT_ROUTE_OR_WARD"
    ratio: float | None = None
    diff_pct: float | None = None
    if market_avg and state_vt1 and state_vt1 > 0 and is_same_scope:
        ratio = round(market_avg / state_vt1, 2)
        diff_pct = round(((market_avg - state_vt1) / state_vt1) * 100.0, 1)

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    payload = {
        "province_code": pcode,
        "province_name": resolved_province.name_vi if resolved_province else "Toàn quốc (34 Tỉnh/TP)",
        "query": clean_q,
        "property_type": prop_key,
        "property_type_vi": prop_label_vi,
        "official_state_price": official_state_summary,
        "market_seller_average": {
            **market_stats,
            "total_active_listings": total_available,
            "scope_label_vi": scope_label_vi,
            "source_name": "Nhà Tốt / Chợ Tốt (Tin rao bán thực tế công khai)",
            "source_url": "https://www.nhatot.com",
            "methodology_vi": "Trung bình cắt đầu/đuôi 10% (Trimmed Mean) + Trung vị (Median) từ tin rao bán có giá & diện tích hợp lệ nhằm loại tin ảo/nhập nhầm.",
            "sample_listings": working_listings[:16],
        },
        "decision_comparison": {
            "has_both_benchmarks": bool(ratio is not None),
            "market_avg_vnd_sqm": market_avg,
            "state_avg_vt1_vnd_sqm": state_vt1 if is_same_scope else None,
            "market_to_state_ratio": ratio,
            "market_vs_state_diff_pct": diff_pct,
            "interpretation_vi": (
                f"Trên cùng tuyến/khu vực '{clean_q}', giá rao bán trung bình bằng {ratio}× ({'+' if (diff_pct or 0) >= 0 else ''}{diff_pct}%) so với đơn giá VT1 Bảng giá đất Nhà nước."
                if ratio is not None
                else (
                    f"Đã có giá rao bán trung bình thực tế từ {market_stats['sample_count']} tin đăng. "
                    f"Không tính hệ số chia chéo vì tuyến/khu vực này chưa khớp trực tiếp 1-1 với bản ghi QĐ Bảng giá đất Nhà nước (tránh sai lệch giữa tuyến trung tâm và ngoại thành)."
                    if market_avg and state_vt1
                    else (
                        "Đã có giá rao bán trung bình thực tế từ người bán; chưa có Quyết định Bảng giá đất UBND tương ứng để so hệ số."
                        if market_avg
                        else "Chưa đủ tin rao bán hợp lệ trong phạm vi lọc hiện tại — vui lòng mở rộng khu vực hoặc bỏ lọc từ khóa."
                    )
                )
            ),
        },
        "disclaimer": (
            "Giá thị trường tính từ tin người dân/môi giới đang rao bán công khai (giá chào, có thể thương lượng). "
            "Giá Nhà nước trích nguyên văn từ Quyết định UBND cấp tỉnh — phục vụ tham khảo, cần đối chiếu bản gốc khi làm thủ tục thuế/chuyển nhượng."
        ),
        "cache": "MISS_LIVE",
        "latency_ms": elapsed_ms,
    }

    return payload
