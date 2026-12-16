"""
5-Pillar Multi-Source Land Dispute, Tax Compliance & Legal Risk Intelligence Engine.

Combines 100% live, open, legal public APIs with deterministic Vietnamese statutory formulas
and statistical anomaly detection (STRICT ZERO-HALLUCINATION — never fabricates private UCHI/Tax records!):

1. PILLAR 1 — TAX ENTITY & STATUTORY ARREARS ENGINE (25%):
   - Live Business/Developer Tax ID verification via `https://api.vietqr.io/v2/business/{tax_code}`
     (aggregated from General Department of Taxation / Tổng cục Thuế): verifies active vs ceased/abandoned status.
   - Non-Agricultural Land Use Tax (Luật Thuế SDĐPNN 48/2010/QH12: 0.03% / 0.07% / 0.15% progressive tiers).
   - Statutory Late Payment Penalty (Điều 59 Luật Quản lý thuế 38/2019/QH14: 0.03%/day = 10.95%/year).
   - Page-4 Red-Book Land-Use-Levy Debt Block check (NĐ 101/2024 & NĐ 103/2024).

2. PILLAR 2 — PRECISION VIETNAMESE DISPUTE / SEIZURE / TAX-DEBT OSINT (25%):
   - Concurrent live Vietnamese press/legal RSS scanning (`news.google.com/rss/search?hl=vi&gl=VN`)
     with strict diacritic-preserving entity matching (zero false positives like "La Gi" vs "là gì"),
     trusted journalism weighting, recency decay, and clickable original article URLs.

3. PILLAR 3 — MARKET LEGAL RED-FLAG SCANNER & MODIFIED IQR PRICE-TRAP ALGORITHM (20%):
   - Scans live real area seller listings (Nhà Tốt / Chợ Tốt public API) for high-risk legal terms
     ("vi bằng", "giấy tay", "sổ chung", "đồng sở hữu", "chưa sổ", "phát mãi", "ngân hàng thanh lý").
   - Modified IQR / Median Price-Trap Anomaly Detector: flags abnormally cheap asking prices
     (< 65% of area median) as a prime hidden-dispute/setback/debt trap!

4. PILLAR 4 — LIVE OFFICIAL `.gov.vn` PLANNING ENCUMBRANCE CHECK (20%):
   - When coordinates `(lat, lng)` are provided, queries `lookup_multi_source_planning` live to detect
     public acquisition / road setback / blocked zoning codes directly from `.gov.vn` servers.

5. PILLAR 5 — DOCUMENT COMPLETENESS & OFFICIAL STATE REGISTRY VERIFICATION GUIDE (10%):
   - Transparently lists what only UCHI / VPĐKĐĐ / Chi cục Thuế hold confidentially, with 1-click links
     and ready-to-copy search phrases for TAND Tối cao (`congbobanan.toaan.gov.vn`), Tổng cục Thuế
     (`tracuunnt.gdt.gov.vn`), Đấu giá Bộ Tư pháp (`dgts.moj.gov.vn`), Thi hành án (`thads.moj.gov.vn`),
     and Giao dịch Bảo đảm (`dktructuyen.moj.gov.vn`).
"""

from __future__ import annotations

import asyncio
import email.utils
import re
import time
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Any

import httpx

from diachinh_gis.enterprise_gis import viet_normalize
from diachinh_gis.provinces_34 import detect_province_for_point, get_province_by_code

from ..config.cache import spatial_cache
from ..config.http_client import borrow_http_client
from .market_listings_service import fetch_area_price_benchmark
from .multi_source_planning_service import lookup_multi_source_planning

VIETQR_BUSINESS_API = "https://api.vietqr.io/v2/business"
GNEWS_RSS_URL = "https://news.google.com/rss/search"

_HTTP_HEADERS = {
    "User-Agent": "DiaChinhVN-Pro/2.3 (Vietnam Land Due-Diligence & Risk Intelligence)",
    "Accept": "application/json, application/xml, text/xml;q=0.9, */*;q=0.8",
}

_TRUSTED_VN_SOURCES = (
    "vnexpress", "tuổi trẻ", "thanh niên", "lao động", "dân trí", "vietnamnet",
    "tiền phong", "người lao động", "pháp luật", "chính phủ", "cafef", "cafeland",
    "vtv", "vov", "ttxvn", "nhân dân", "công an", "báo bình thuận", "báo lâm đồng",
    "báo đồng nai", "báo đà nẵng", "báo khánh hòa", "sài gòn giải phóng", "kinh tế đô thị",
)

_GUIDE_NOISE_PATTERNS = (
    "cách tra cứu", "hướng dẫn tra cứu", "là gì", "quy định mới nhất", "thủ tục như thế nào",
    "mẫu đơn", "cần biết khi", "cẩm nang",
)

_DISPUTE_KEYWORDS: list[tuple[str, str, str]] = [
    ("hủy sổ đỏ", "CRITICAL", "DISPUTE"),
    ("hủy giấy chứng nhận", "CRITICAL", "DISPUTE"),
    ("lừa đảo phân lô", "CRITICAL", "FRAUD"),
    ("lừa đảo bán đất", "CRITICAL", "FRAUD"),
    ("khởi tố", "CRITICAL", "FRAUD"),
    ("cưỡng chế tháo dỡ", "CRITICAL", "SEIZURE"),
    ("kê biên tài sản", "CRITICAL", "SEIZURE"),
    ("kê biên quyền sử dụng đất", "CRITICAL", "SEIZURE"),
    ("bán đất không có sổ", "HIGH", "FRAUD"),
    ("tranh chấp đất", "HIGH", "DISPUTE"),
    ("bản án", "HIGH", "DISPUTE"),
    ("cưỡng chế thuế", "CRITICAL", "TAX_DEBT"),
    ("nợ thuế", "HIGH", "TAX_DEBT"),
    ("cấm xuất cảnh", "HIGH", "TAX_DEBT"),
    ("phát mãi", "HIGH", "SEIZURE"),
    ("đấu giá quyền sử dụng đất", "MEDIUM", "SEIZURE"),
    ("thi hành án", "HIGH", "SEIZURE"),
    ("dự án treo", "HIGH", "PLANNING"),
    ("thu hồi đất", "HIGH", "PLANNING"),
    ("sai phạm đất", "HIGH", "DISPUTE"),
    ("lấn chiếm đất", "HIGH", "DISPUTE"),
    ("chậm cấp sổ", "MEDIUM", "DISPUTE"),
]

_MARKET_CRITICAL_FLAGS = [
    ("vi bằng", "Rao bán bằng Vi bằng (KHÔNG sang tên được sổ đỏ)"),
    ("giấy tay", "Rao bán giấy viết tay (nguy cơ vô hiệu Điều 45)"),
    ("sổ chung", "Đất sổ chung / đồng sở hữu (rủi ro tranh chấp chữ ký)"),
    ("đồng sở hữu", "Đất đồng sở hữu (phải đủ 100% chữ ký khi giao dịch)"),
    ("sổ tổng", "Đất sổ tổng chưa tách thửa"),
    ("chưa có sổ", "Đất chưa có Sổ đỏ"),
    ("chưa sổ", "Đất chưa có Sổ đỏ"),
]

_MARKET_HIGH_FLAGS = [
    ("phát mãi", "Tài sản ngân hàng phát mãi / xử lý nợ"),
    ("ngân hàng thanh lý", "Rao mác ngân hàng thanh lý (cần xác minh thực hư)"),
    ("chờ sổ", "Đất đang chờ cấp sổ (rủi ro chậm/vướng pháp lý)"),
    ("dính quy hoạch", "Người bán ghi nhận dính quy hoạch"),
    ("dính lộ giới", "Ghi nhận dính lộ giới"),
    ("bán gấp trả nợ", "Bán gấp áp lực nợ (cần kiểm tra kê biên/thế chấp)"),
]

_INACTIVE_TAX_TOKENS = (
    "ngừng hoạt động",
    "ngung hoat dong",
    "không hoạt động tại địa chỉ",
    "khong hoat dong tai dia chi",
    "bỏ địa chỉ",
    "giải thể",
    "giai the",
    "tạm ngừng",
    "tam ngung",
    "đã đóng",
    "da dong",
    "cưỡng chế",
    "cuong che",
    "chấm dứt hiệu lực",
    "cham dut hieu luc",
)


def _fmt_vnd(amount: int | float | None) -> str:
    if amount is None:
        return "—"
    v = int(round(amount))
    if v >= 1_000_000_000:
        return f"{v / 1_000_000_000:,.2f} tỷ ₫".replace(",", ".")
    if v >= 1_000_000:
        return f"{v / 1_000_000:,.1f} triệu ₫".replace(",", ".")
    return f"{v:,} ₫".replace(",", ".")


async def _lookup_tax_entity_live(client: httpx.AsyncClient, tax_code_raw: str | None) -> dict[str, Any]:
    """
    Live official-aggregated Tax ID lookup via VietQR Business API (General Dept. of Taxation data).
    Verifies whether a real estate developer / corporate seller is active or ceased/abandoned/tax-enforced.
    """
    if not tax_code_raw or not tax_code_raw.strip():
        return {
            "queried": False,
            "status": "NOT_PROVIDED",
            "tax_code": None,
            "is_active": None,
            "risk_level": "NONE",
            "message_vi": "Chưa nhập Mã số thuế (MST) Chủ đầu tư / Doanh nghiệp bán đất (chỉ cần nhập nếu mua từ công ty/dự án hoặc muốn kiểm tra MST đối tác).",
            "entity": None,
        }

    cleaned = re.sub(r"[^0-9-]", "", tax_code_raw.strip())
    digits_only = cleaned.replace("-", "")
    if len(digits_only) not in (10, 13):
        return {
            "queried": False,
            "status": "INVALID_FORMAT",
            "tax_code": cleaned,
            "is_active": None,
            "risk_level": "MEDIUM",
            "message_vi": f"Mã số thuế '{cleaned}' chưa đúng chuẩn 10 hoặc 13 chữ số của Tổng cục Thuế Việt Nam.",
            "entity": None,
        }

    cache_key = f"dd:mst:v1:{cleaned}"
    cached, hit = spatial_cache.get_or_compute(cache_key, 3600, lambda: None)
    if hit and isinstance(cached, dict):
        return {**cached, "cache": "HIT_RAM"}

    t0 = time.perf_counter()
    try:
        r = await client.get(f"{VIETQR_BUSINESS_API}/{cleaned}", headers=_HTTP_HEADERS, timeout=5.5)
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
        if r.status_code == 200:
            payload = r.json()
            data = payload.get("data")
            if payload.get("code") == "00" and isinstance(data, dict) and data.get("name"):
                raw_status = str(data.get("status") or "Không rõ trạng thái").strip()
                st_low = raw_status.lower()
                is_inactive = any(tok in st_low for tok in _INACTIVE_TAX_TOKENS)
                is_active = ("đang hoạt động" in st_low or "dang hoat dong" in st_low) and not is_inactive
                result = {
                    "queried": True,
                    "status": "FOUND",
                    "latency_ms": elapsed_ms,
                    "tax_code": str(data.get("id") or cleaned),
                    "is_active": is_active,
                    "risk_level": "CRITICAL" if is_inactive else ("LOW" if is_active else "MEDIUM"),
                    "message_vi": (
                        f"BÁO ĐỘNG ĐỎ: Pháp nhân '{data['name']}' có trạng thái thuế '{raw_status}' — nguy cơ nợ thuế, cưỡng chế hóa đơn hoặc đã bỏ địa chỉ kinh doanh!"
                        if is_inactive
                        else f"Xác minh LIVE thành công: '{data['name']}' — Trạng thái Tổng cục Thuế: {raw_status}."
                    ),
                    "entity": {
                        "tax_code": str(data.get("id") or cleaned),
                        "name": str(data.get("name") or ""),
                        "international_name": str(data.get("internationalName") or ""),
                        "short_name": str(data.get("shortName") or ""),
                        "address": str(data.get("address") or ""),
                        "tax_status": raw_status,
                    },
                    "source_label": "API Mã số thuế Doanh nghiệp Việt Nam (dữ liệu Tổng cục Thuế)",
                    "official_verify_url": "https://tracuunnt.gdt.gov.vn/tcnnt/mstdn.jsp",
                }
                spatial_cache.invalidate_prefix(cache_key)
                spatial_cache.get_or_compute(cache_key, 3600, lambda: result)
                return result
            return {
                "queried": True,
                "status": "NOT_FOUND",
                "latency_ms": elapsed_ms,
                "tax_code": cleaned,
                "is_active": False,
                "risk_level": "HIGH",
                "message_vi": f"Không tìm thấy Mã số thuế doanh nghiệp '{cleaned}' trên kho dữ liệu công khai (có thể là MST cá nhân, MST nhập sai hoặc MST đã bị khóa/hủy). Hãy kiểm tra lại trực tiếp trên Cổng Tổng cục Thuế.",
                "entity": None,
                "source_label": "API Mã số thuế Doanh nghiệp Việt Nam",
                "official_verify_url": "https://tracuunnt.gdt.gov.vn/tcnnt/mstdn.jsp",
            }
    except Exception:
        pass

    return {
        "queried": True,
        "status": "UPSTREAM_UNAVAILABLE",
        "tax_code": cleaned,
        "is_active": None,
        "risk_level": "MEDIUM",
        "message_vi": "Máy chủ tra cứu MST tạm thời không phản hồi — vui lòng tra trực tiếp tại Cổng Tổng cục Thuế (tracuunnt.gdt.gov.vn).",
        "entity": None,
        "official_verify_url": "https://tracuunnt.gdt.gov.vn/tcnnt/mstdn.jsp",
    }


def _calculate_tax_obligations_and_arrears(
    *,
    area_sqm: float,
    quota_sqm: float,
    state_price_vnd_sqm: int | None,
    has_red_book_tax_debt_note: bool,
    unpaid_tax_amount_vnd: int | None,
    overdue_days: int,
) -> dict[str, Any]:
    """
    Deterministic Statutory Tax Compliance Engine:
    - Annual Non-Agricultural Land Use Tax (Luật 48/2010/QH12: 0.03% / 0.07% / 0.15%)
    - Statutory Late Payment Interest (Điều 59 Luật Quản lý thuế 38/2019/QH14: 0.03%/day)
    """
    annual_tax_vnd: int | None = None
    annual_tax_formula = "Cần nhập Đơn giá đất ở theo Bảng giá UBND tỉnh để tính thuế SDĐ phi nông nghiệp hằng năm."
    if state_price_vnd_sqm and state_price_vnd_sqm > 0:
        tier1_area = min(area_sqm, quota_sqm)
        tier2_area = max(0.0, min(area_sqm - quota_sqm, quota_sqm * 3.0))
        tier3_area = max(0.0, area_sqm - quota_sqm * 4.0)
        annual_tax_vnd = int(
            round((tier1_area * 0.0003 + tier2_area * 0.0007 + tier3_area * 0.0015) * state_price_vnd_sqm)
        )
        annual_tax_formula = (
            f"Trong HM ({tier1_area:g} m² × 0,03%)"
            + (f" + Vượt ≤3×HM ({tier2_area:g} m² × 0,07%)" if tier2_area > 0 else "")
            + (f" + Vượt >3×HM ({tier3_area:g} m² × 0,15%)" if tier3_area > 0 else "")
            + f" × {_fmt_vnd(state_price_vnd_sqm)}/m²"
        )

    late_penalty_vnd: int | None = None
    total_arrears_due_vnd: int | None = None
    if unpaid_tax_amount_vnd and unpaid_tax_amount_vnd > 0 and overdue_days > 0:
        late_penalty_vnd = int(round(unpaid_tax_amount_vnd * 0.0003 * overdue_days))
        total_arrears_due_vnd = unpaid_tax_amount_vnd + late_penalty_vnd

    return {
        "annual_non_agri_land_tax_vnd": annual_tax_vnd,
        "annual_non_agri_land_tax_vi": _fmt_vnd(annual_tax_vnd) + "/năm" if annual_tax_vnd is not None else "Chưa nhập Bảng giá NN",
        "annual_tax_formula_vi": annual_tax_formula,
        "annual_tax_legal_basis": "Điều 7 Luật Thuế sử dụng đất phi nông nghiệp 48/2010/QH12",
        "has_red_book_tax_debt_note": has_red_book_tax_debt_note,
        "unpaid_tax_amount_vnd": unpaid_tax_amount_vnd,
        "overdue_days": overdue_days,
        "late_payment_penalty_vnd": late_penalty_vnd,
        "late_payment_penalty_vi": _fmt_vnd(late_penalty_vnd) if late_penalty_vnd is not None else None,
        "total_arrears_due_vnd": total_arrears_due_vnd,
        "total_arrears_due_vi": _fmt_vnd(total_arrears_due_vnd) if total_arrears_due_vnd is not None else None,
        "late_penalty_formula_vi": "Tiền chậm nộp = Số tiền nợ thuế × 0,03%/ngày × Số ngày chậm nộp (Điều 59 Luật Quản lý thuế 38/2019/QH14)",
    }


def _parse_pub_year(pub_date: str) -> int | None:
    if not pub_date:
        return None
    try:
        dt = email.utils.parsedate_to_datetime(pub_date)
        return dt.year
    except Exception:
        m = re.search(r"20\d{2}", pub_date)
        return int(m.group(0)) if m else None


async def _scan_vietnamese_legal_osint(
    client: httpx.AsyncClient,
    *,
    entity_terms: list[str],
    province_short: str,
    legacy_names: list[str],
) -> dict[str, Any]:
    """
    Precision Live Vietnamese Legal & Dispute OSINT Scanner (Google News Vietnam RSS).
    Uses strict diacritic-preserving entity verification so "La Gi" NEVER matches "là gì"!
    """
    clean_terms = [t.strip() for t in entity_terms if t and len(t.strip()) >= 3]
    if not clean_terms:
        clean_terms = [province_short]

    primary_target = clean_terms[0]
    geo_context = " OR ".join(f'"{g}"' for g in dict.fromkeys([province_short, *legacy_names]) if g)
    # Require geographic anchor when primary_target is short to kill diacritic collisions ("La Gi" vs "là gì")
    anchored_subject = (
        f'"{primary_target}" ({geo_context})'
        if len(primary_target) <= 10 and primary_target.lower() != province_short.lower()
        else f'"{primary_target}"'
    )

    q_dispute = f'{anchored_subject} ("tranh chấp đất" OR "kê biên" OR "cưỡng chế" OR "bản án" OR "hủy sổ đỏ" OR "lừa đảo" OR "sai phạm đất")'
    q_tax_auction = f'{anchored_subject} ("nợ thuế" OR "cưỡng chế thuế" OR "phát mãi" OR "đấu giá quyền sử dụng đất" OR "thi hành án")'

    cache_key = f"dd:osint:v1:{viet_normalize(primary_target)}:{viet_normalize(province_short)}"
    cached, hit = spatial_cache.get_or_compute(cache_key, 900, lambda: None)
    if hit and isinstance(cached, dict):
        return {**cached, "cache": "HIT_RAM"}

    t0 = time.perf_counter()

    async def _fetch_rss(query: str, bucket: str) -> list[dict[str, Any]]:
        try:
            url = f"{GNEWS_RSS_URL}?q={urllib.parse.quote(query)}&hl=vi&gl=VN&ceid=VN:vi"
            r = await client.get(url, headers=_HTTP_HEADERS, timeout=6.5)
            if r.status_code != 200 or "<rss" not in r.text[:300]:
                return []
            root = ET.fromstring(r.text)
            out: list[dict[str, Any]] = []
            for it in root.findall("./channel/item")[:25]:
                title = (it.findtext("title") or "").strip()
                link = (it.findtext("link") or "").strip()
                pub = (it.findtext("pubDate") or "").strip()
                src_el = it.find("source")
                source = (src_el.text or "").strip() if src_el is not None else "Báo chí VN"
                if title and link:
                    out.append({"title": title, "link": link, "pub_date": pub, "source": source, "bucket": bucket})
            return out
        except Exception:
            return []

    res_a, res_b = await asyncio.gather(
        _fetch_rss(q_dispute, "DISPUTE_LITIGATION"),
        _fetch_rss(q_tax_auction, "TAX_AUCTION"),
    )

    # Strict Diacritic-Aware Precision Filtering & Scoring
    # Note: we preserve exact Vietnamese diacritics in `title_low` so "là gì" NEVER matches "la gi"!
    exact_entity_lows = [t.lower().strip() for t in clean_terms if len(t.strip()) >= 3]
    # Also include stripped-prefix variants (e.g. "Xã Tân Hải" -> "tân hải", "Thị xã La Gi" -> "la gi")
    for t in list(exact_entity_lows):
        stripped = re.sub(r"^(thành phố|tp\.?|tỉnh|quận|huyện|thị xã|phường|xã|thị trấn|đường|phố|dự án)\s+", "", t).strip()
        if len(stripped) >= 3 and stripped not in exact_entity_lows:
            exact_entity_lows.append(stripped)

    now_year = datetime.now(timezone.utc).year
    seen_titles: set[str] = set()
    verified_hits: list[dict[str, Any]] = []

    for item in [*res_a, *res_b]:
        title_low = item["title"].lower()
        tkey = viet_normalize(item["title"])[:70]
        if tkey in seen_titles:
            continue
        # Reject generic how-to/SEO guide noise
        if any(noise in title_low for noise in _GUIDE_NOISE_PATTERNS):
            continue
        # STRICT diacritic-preserving entity match!
        if not any(ent in title_low for ent in exact_entity_lows):
            continue

        # Match legal trigger keyword & severity
        matched_kw = None
        severity = "MEDIUM"
        category = "DISPUTE"
        for kw, sev, cat in _DISPUTE_KEYWORDS:
            if kw in title_low:
                matched_kw = kw
                severity = sev
                category = cat
                break
        if not matched_kw:
            continue

        seen_titles.add(tkey)
        pub_year = _parse_pub_year(item["pub_date"])
        recency_w = 1.0 if (pub_year and pub_year >= now_year - 2) else (0.7 if (pub_year and pub_year >= now_year - 5) else 0.45)
        src_low = item["source"].lower()
        is_trusted = any(ts in src_low for ts in _TRUSTED_VN_SOURCES)
        sev_weight = {"CRITICAL": 3.0, "HIGH": 2.0, "MEDIUM": 1.0}.get(severity, 1.0)
        rank_score = round(sev_weight * recency_w * (1.3 if is_trusted else 0.85), 2)

        verified_hits.append({
            "title": item["title"],
            "url": item["link"],
            "source": item["source"],
            "is_trusted_source": is_trusted,
            "pub_date": item["pub_date"],
            "pub_year": pub_year,
            "category": category,
            "severity": severity,
            "matched_keyword": matched_kw,
            "rank_score": rank_score,
        })

    verified_hits.sort(key=lambda x: (-x["rank_score"], -(x["pub_year"] or 0)))
    top_hits = verified_hits[:10]

    result = {
        "queried_target": primary_target,
        "total_scanned_raw": len(res_a) + len(res_b),
        "relevant_hit_count": len(top_hits),
        "critical_hit_count": sum(1 for h in top_hits if h["severity"] == "CRITICAL"),
        "high_hit_count": sum(1 for h in top_hits if h["severity"] == "HIGH"),
        "articles": top_hits,
        "latency_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        "source_label": "Quét báo chí pháp luật & vụ việc công khai Việt Nam (Google News VN RSS · Lọc dấu chuẩn xác)",
    }
    spatial_cache.invalidate_prefix(cache_key)
    spatial_cache.get_or_compute(cache_key, 900, lambda: result)
    return result


def _analyze_market_legal_signals(
    benchmark: dict[str, Any] | None,
    asking_price_vnd_sqm: int | None,
) -> dict[str, Any]:
    """
    Analyze live area seller listings for:
    1. Area prevalence of risky legal forms (vi bằng, giấy tay, sổ chung, đồng sở hữu, phát mãi).
    2. Statistical Price-Trap Anomaly Detection (Modified Median / IQR score vs asking price).
    """
    if not benchmark or not isinstance(benchmark.get("market_seller_average"), dict):
        return {
            "sample_count": 0,
            "area_avg_vnd_sqm": None,
            "area_median_vnd_sqm": None,
            "area_p25_vnd_sqm": None,
            "area_p75_vnd_sqm": None,
            "red_flag_listing_count": 0,
            "red_flag_ratio_pct": 0.0,
            "flagged_samples": [],
            "price_anomaly": None,
        }

    mkt = benchmark["market_seller_average"]
    listings = mkt.get("sample_listings") or []
    sample_count = int(mkt.get("sample_count") or 0)
    median = mkt.get("median_vnd_sqm")
    p25 = mkt.get("p25_vnd_sqm")
    p75 = mkt.get("p75_vnd_sqm")

    flagged_samples: list[dict[str, Any]] = []
    for ad in listings:
        subj_low = str(ad.get("subject") or "").lower()
        hit_reason = None
        hit_sev = None
        for kw, desc in _MARKET_CRITICAL_FLAGS:
            if kw in subj_low:
                hit_reason = desc
                hit_sev = "CRITICAL"
                break
        if not hit_reason:
            for kw, desc in _MARKET_HIGH_FLAGS:
                if kw in subj_low:
                    hit_reason = desc
                    hit_sev = "HIGH"
                    break
        if hit_reason:
            flagged_samples.append({
                "list_id": ad["list_id"],
                "subject": ad["subject"],
                "price_vnd_sqm": ad["price_vnd_sqm"],
                "severity": hit_sev,
                "reason_vi": hit_reason,
                "listing_url": ad["listing_url"],
            })

    scanned_n = max(1, len(listings))
    red_flag_ratio = round((len(flagged_samples) / scanned_n) * 100.0, 1) if listings else 0.0

    # Modified Median / IQR Price-Trap Anomaly Detector
    price_anomaly: dict[str, Any] | None = None
    if asking_price_vnd_sqm and asking_price_vnd_sqm > 0 and median and median > 0 and sample_count >= 3:
        ratio = asking_price_vnd_sqm / float(median)
        iqr = max(float(median) * 0.25, float((p75 or median) - (p25 or median)))
        mod_z = round((asking_price_vnd_sqm - float(median)) / (iqr * 0.7413), 2)
        diff_pct = round((ratio - 1.0) * 100.0, 1)

        if ratio < 0.65:
            status = "PRICE_TRAP_EXTREME"
            verdict_vi = (
                f"CẢNH BÁO BẪY GIÁ RẺ BẤT THƯỜNG: Giá chào {_fmt_vnd(asking_price_vnd_sqm)}/m² thấp hơn "
                f"{abs(diff_pct):.0f}% so với trung vị khu vực ({_fmt_vnd(median)}/m², Z={mod_z}). "
                "Xác suất rất cao đất đang dính tranh chấp, quy hoạch treo/lộ giới, sổ chung/vi bằng hoặc kẹt nợ xấu!"
            )
        elif ratio < 0.80:
            status = "BELOW_MARKET_VERIFY"
            verdict_vi = (
                f"Giá chào thấp hơn {abs(diff_pct):.0f}% so với trung vị khu vực ({_fmt_vnd(median)}/m²) — "
                "có thể là hàng cắt lỗ/ngộp, nhưng bắt buộc kiểm tra kỹ ranh giới thực địa, lộ giới & tình trạng thế chấp."
            )
        elif ratio > 1.55:
            status = "OVERPRICED_BUBBLE"
            verdict_vi = (
                f"Giá chào cao hơn +{diff_pct:.0f}% so với trung vị khu vực ({_fmt_vnd(median)}/m², Z=+{mod_z}) — "
                "cần thương lượng lại hoặc kiểm tra tính thanh khoản thực tế."
            )
        else:
            status = "NORMAL_RANGE"
            verdict_vi = (
                f"Giá chào {_fmt_vnd(asking_price_vnd_sqm)}/m² nằm trong biên độ hợp lý so với trung vị khu vực ({_fmt_vnd(median)}/m²)."
            )

        price_anomaly = {
            "status": status,
            "asking_price_vnd_sqm": asking_price_vnd_sqm,
            "area_median_vnd_sqm": median,
            "ratio_vs_median": round(ratio, 2),
            "diff_vs_median_pct": diff_pct,
            "modified_z_iqr": mod_z,
            "verdict_vi": verdict_vi,
        }

    return {
        "sample_count": sample_count,
        "area_avg_vnd_sqm": mkt.get("avg_vnd_sqm"),
        "area_median_vnd_sqm": median,
        "area_p25_vnd_sqm": p25,
        "area_p75_vnd_sqm": p75,
        "red_flag_listing_count": len(flagged_samples),
        "red_flag_ratio_pct": red_flag_ratio,
        "flagged_samples": flagged_samples[:6],
        "price_anomaly": price_anomaly,
    }


async def run_comprehensive_due_diligence(payload: dict[str, Any]) -> dict[str, Any]:
    """
    Execute all 5 Due-Diligence Pillars concurrently and return a transparent, deterministic
    Land Dispute, Tax Compliance & Legal Risk Intelligence Report.
    """
    t0 = time.perf_counter()

    province_code = str(payload.get("province_code") or "VN-HN")
    lat = payload.get("lat")
    lng = payload.get("lng")
    province = (
        get_province_by_code(province_code)
        if province_code
        else (detect_province_for_point(float(lat), float(lng)) if lat is not None and lng is not None else get_province_by_code("VN-HN"))
    )

    location_query = str(payload.get("location_query") or "").strip()
    project_or_owner = str(payload.get("project_or_owner_name") or "").strip()
    tax_code = str(payload.get("tax_code") or "").strip() or None
    map_sheet_no = payload.get("map_sheet_no")
    parcel_no = payload.get("parcel_no")
    area_sqm = float(payload.get("area_sqm") or 100.0)
    quota_sqm = float(payload.get("residential_quota_sqm") or 150.0)
    asking_price = payload.get("asking_price_vnd_sqm")
    asking_price = int(asking_price) if asking_price is not None else None
    state_price = payload.get("state_price_vnd_sqm")
    state_price = int(state_price) if state_price is not None else None
    has_tax_debt_note = bool(payload.get("has_red_book_tax_debt_note", False))
    unpaid_tax_amount = payload.get("unpaid_tax_amount_vnd")
    unpaid_tax_amount = int(unpaid_tax_amount) if unpaid_tax_amount is not None else None
    overdue_days = int(payload.get("overdue_days") or 0)

    # Build entity search terms for OSINT scanner
    entity_terms: list[str] = []
    if project_or_owner:
        entity_terms.append(project_or_owner)
    if location_query:
        entity_terms.append(location_query)
        # Also add comma-separated sub-parts (e.g. "Xã Tân Hải, Thị xã La Gi" -> ["Xã Tân Hải", "Thị xã La Gi"])
        for part in location_query.split(","):
            p = part.strip()
            if len(p) >= 3 and p not in entity_terms:
                entity_terms.append(p)

    # Execute LIVE concurrent API calls across all external & internal sources!
    async with borrow_http_client(verify_ssl=False) as client:
        tax_coro = _lookup_tax_entity_live(client, tax_code)
        osint_coro = _scan_vietnamese_legal_osint(
            client,
            entity_terms=entity_terms,
            province_short=province.short_name,
            legacy_names=list(province.merged_from),
        )
        market_coro = fetch_area_price_benchmark(
            province_code=province.province_code,
            q=location_query or None,
            lat=float(lat) if lat is not None else None,
            lng=float(lng) if lng is not None else None,
            property_type="ALL",
        )
        planning_coro = (
            lookup_multi_source_planning(lat=float(lat), lng=float(lng), province_code=province.province_code)
            if (lat is not None and lng is not None)
            else None
        )

        if planning_coro is not None:
            tax_entity, osint_res, market_bench, planning_res = await asyncio.gather(
                tax_coro, osint_coro, market_coro, planning_coro, return_exceptions=True
            )
        else:
            tax_entity, osint_res, market_bench = await asyncio.gather(
                tax_coro, osint_coro, market_coro, return_exceptions=True
            )
            planning_res = None

    if isinstance(tax_entity, Exception):
        tax_entity = {"queried": False, "status": "ERROR", "risk_level": "MEDIUM", "message_vi": "Lỗi kết nối API MST."}
    if isinstance(osint_res, Exception):
        osint_res = {"relevant_hit_count": 0, "critical_hit_count": 0, "high_hit_count": 0, "articles": []}
    if isinstance(market_bench, Exception):
        market_bench = None
    if isinstance(planning_res, Exception):
        planning_res = None

    # Auto-borrow verified official province VT1 if user didn't pass state_price
    effective_state_price = state_price
    if effective_state_price is None and isinstance(market_bench, dict):
        effective_state_price = market_bench.get("official_state_price", {}).get("avg_vt1_vnd_sqm")

    tax_calc = _calculate_tax_obligations_and_arrears(
        area_sqm=area_sqm,
        quota_sqm=quota_sqm,
        state_price_vnd_sqm=effective_state_price,
        has_red_book_tax_debt_note=has_tax_debt_note,
        unpaid_tax_amount_vnd=unpaid_tax_amount,
        overdue_days=overdue_days,
    )
    market_signals = _analyze_market_legal_signals(market_bench, asking_price)

    # =========================================================================
    # 5-PILLAR WEIGHTED RISK SCORING ALGORITHM + HARD-VETO SAFETY ENGINE
    # =========================================================================
    alerts: list[dict[str, str]] = []
    has_critical_veto = False

    def push_alert(severity: str, pillar: str, code: str, title_vi: str, detail_vi: str, action_vi: str) -> None:
        nonlocal has_critical_veto
        if severity == "CRITICAL":
            has_critical_veto = True
        alerts.append({
            "severity": severity,
            "pillar": pillar,
            "code": code,
            "title_vi": title_vi,
            "detail_vi": detail_vi,
            "action_vi": action_vi,
        })

    # Pillar 1: Tax Compliance & Corporate Entity (0–100)
    p1_score = 92
    if tax_entity.get("risk_level") == "CRITICAL":
        p1_score -= 75
        push_alert(
            "CRITICAL",
            "TAX_COMPLIANCE",
            "TAX_ENTITY_INACTIVE",
            "BÁO ĐỘNG ĐỎ: Pháp nhân / Chủ đầu tư NGỪNG HOẠT ĐỘNG hoặc BỎ ĐỊA CHỈ!",
            tax_entity.get("message_vi", ""),
            "DỪNG giao dịch ngay lập tức! Doanh nghiệp bị đóng/cưỡng chế MST không thể xuất hóa đơn hợp lệ, có nguy cơ nợ thuế nhà nước kéo theo dự án không ra được Sổ đỏ.",
        )
    elif tax_entity.get("risk_level") == "HIGH":
        p1_score -= 32
        push_alert(
            "HIGH",
            "TAX_COMPLIANCE",
            "TAX_ENTITY_NOT_FOUND",
            "Không tìm thấy MST pháp nhân trên kho dữ liệu công khai",
            tax_entity.get("message_vi", ""),
            "Yêu cầu bên bán cung cấp Giấy ĐKKD/CCCD gốc và tra trực tiếp tại Cổng Tổng cục Thuế (tracuunnt.gdt.gov.vn).",
        )
    if has_tax_debt_note:
        p1_score -= 60
        push_alert(
            "CRITICAL",
            "TAX_COMPLIANCE",
            "PAGE4_LAND_LEVY_DEBT",
            "BÁO ĐỘNG ĐỎ: Trang 4 Sổ đỏ có ghi 'Nợ tiền sử dụng đất' — BỊ CHẶN SANG TÊN!",
            "Theo Nghị định 101/2024 & NĐ 103/2024/NĐ-CP, hộ gia đình/cá nhân đang ghi nợ tiền sử dụng đất KHÔNG ĐƯỢC chuyển nhượng, tặng cho, thế chấp cho tới khi nộp đủ số tiền nợ (tính lại theo Bảng giá đất tại thời điểm trả nợ nếu đã quá hạn 5 năm!).",
            "Yêu cầu chủ đất mang Sổ đỏ lên Chi cục Thuế tính chính xác số tiền xóa nợ & làm thủ tục xóa dòng ghi nợ trên Trang 4 trước khi công chứng.",
        )
    if tax_calc.get("late_payment_penalty_vnd") and tax_calc["late_payment_penalty_vnd"] > 0:
        p1_score -= 22
        push_alert(
            "HIGH",
            "TAX_COMPLIANCE",
            "TAX_LATE_PAYMENT_ARREARS",
            f"Phát sinh tiền phạt chậm nộp thuế ước tính {tax_calc['late_payment_penalty_vi']} ({overdue_days} ngày)",
            f"Tổng số tiền phải tất toán gồm gốc {_fmt_vnd(unpaid_tax_amount)} + lãi chậm nộp 0,03%/ngày = {tax_calc['total_arrears_due_vi']}.",
            "Yêu cầu bên bán nộp sạch nợ thuế & xuất trình Giấy nộp tiền vào Ngân sách Nhà nước trước khi giải ngân.",
        )
    p1_score = max(0, min(100, p1_score))

    # Pillar 2: Dispute & Litigation OSINT (0–100)
    p2_score = 94
    crit_hits = int(osint_res.get("critical_hit_count") or 0)
    high_hits = int(osint_res.get("high_hit_count") or 0)
    rel_hits = int(osint_res.get("relevant_hit_count") or 0)
    if crit_hits > 0:
        p2_score -= min(70, 38 + crit_hits * 16)
        top_art = osint_res["articles"][0]
        push_alert(
            "CRITICAL",
            "DISPUTE_LITIGATION",
            "OSINT_CRITICAL_CASE",
            f"Phát hiện {crit_hits} bài báo pháp luật cảnh báo ĐỎ (tranh chấp/kê biên/cưỡng chế/lừa đảo) trùng địa bàn/dự án!",
            f"Nổi bật [{top_art['source']}]: \"{top_art['title']}\".",
            "Đọc kỹ danh sách bài báo gốc bên dưới, đối chiếu số tờ/số thửa tại UBND xã và tra Bản án trên congbobanan.toaan.gov.vn trước khi đặt cọc.",
        )
    elif high_hits > 0:
        p2_score -= min(45, 18 + high_hits * 10)
        top_art = osint_res["articles"][0]
        push_alert(
            "HIGH",
            "DISPUTE_LITIGATION",
            "OSINT_HIGH_CASE",
            f"Ghi nhận {rel_hits} tin cảnh báo tranh chấp / nợ thuế / thi hành án liên quan địa bàn hoặc dự án",
            f"Tiêu biểu [{top_art['source']}]: \"{top_art['title']}\".",
            "Kiểm tra xem thửa đất cụ thể của bạn có nằm trong khu vực/dự án bị nêu tên hay không và xin xác nhận không tranh chấp tại UBND xã.",
        )
    p2_score = max(0, min(100, p2_score))

    # Pillar 3: Market Legal Signals & Price-Trap Anomaly (0–100)
    p3_score = 92
    pa = market_signals.get("price_anomaly")
    if pa and pa["status"] == "PRICE_TRAP_EXTREME":
        p3_score -= 48
        push_alert(
            "HIGH",
            "MARKET_LEGAL_SIGNALS",
            "PRICE_TRAP_EXTREME",
            f"CẢNH BÁO BẪY GIÁ RẺ BẤT THƯỜNG ({pa['diff_vs_median_pct']:+.0f}% so với khu vực)",
            pa["verdict_vi"],
            "Tuyệt đối không đặt cọc vội vì giá rẻ! Kiểm tra ngay: (1) Sổ đỏ thật hay vi bằng/sổ chung, (2) Dính lộ giới/quy hoạch công, (3) Đang tranh chấp/kê biên.",
        )
    elif pa and pa["status"] == "BELOW_MARKET_VERIFY":
        p3_score -= 18
        push_alert(
            "MEDIUM",
            "MARKET_LEGAL_SIGNALS",
            "BELOW_MARKET_VERIFY",
            f"Giá chào thấp hơn thị trường ({pa['diff_vs_median_pct']:+.0f}%)",
            pa["verdict_vi"],
            "Kiểm tra ranh giới thực địa, lịch sử tranh chấp hàng xóm và tình trạng thế chấp ngân hàng.",
        )
    elif pa and pa["status"] == "OVERPRICED_BUBBLE":
        p3_score -= 12
        push_alert(
            "MEDIUM",
            "MARKET_LEGAL_SIGNALS",
            "OVERPRICED_BUBBLE",
            f"Giá chào cao bất thường ({pa['diff_vs_median_pct']:+.0f}% so với trung vị khu vực)",
            pa["verdict_vi"],
            "Tham khảo thêm tin rao thật trong khu vực tại tab 'Giá & Hot' để đàm phán về giá trị thực.",
        )

    rf_pct = float(market_signals.get("red_flag_ratio_pct") or 0.0)
    if rf_pct >= 20.0:
        p3_score -= 30
        push_alert(
            "HIGH",
            "MARKET_LEGAL_SIGNALS",
            "AREA_HANDWRITTEN_HOTSPOT",
            f"Khu vực có tỷ lệ rao đất rủi ro pháp lý cao ({rf_pct:.0f}% tin ghi vi bằng / sổ chung / chưa sổ / phát mãi)",
            f"Quét {market_signals['sample_count']} tin khu vực phát hiện {market_signals['red_flag_listing_count']} tin có dấu hiệu giấy tờ rủi ro.",
            "Bắt buộc xem Sổ đỏ bản gốc đứng tên cá nhân (không mua sổ chung, vi bằng hay ủy quyền công chứng thay mua bán).",
        )
    elif market_signals["red_flag_listing_count"] > 0:
        p3_score -= 10
    p3_score = max(0, min(100, p3_score))

    # Pillar 4: Official `.gov.vn` Planning Encumbrance (0–100)
    p4_score = 75  # Neutral-cautious when no exact coordinates provided yet
    planning_summary_vi = "Chưa truyền tọa độ (Lat, Lng) để đối chiếu tự động lớp Quy hoạch .gov.vn — hãy kiểm tra từ Bản đồ hoặc nhập tọa độ Sổ đỏ."
    if isinstance(planning_res, dict):
        al = planning_res.get("alert_level")
        if al == "ACQUISITION_RISK_ALERT":
            p4_score = 15
            planning_summary_vi = planning_res.get("alert_headline_vi") or "Báo động đất công / thu hồi!"
            push_alert(
                "CRITICAL",
                "PLANNING_ENCUMBRANCE",
                "GOV_PLANNING_ACQUISITION",
                "BÁO ĐỘNG ĐỎ: Tọa độ rơi vào Quy hoạch Đất công / Lộ giới / Thu hồi (.gov.vn)!",
                planning_summary_vi,
                "Không đủ điều kiện lên thổ cư hoặc xây dựng kiên cố; phải xin trích lục quy hoạch dấu đỏ tại VPĐKĐĐ.",
            )
        elif al == "OFFICIAL_VERIFIED":
            p4_score = 96
            planning_summary_vi = planning_res.get("alert_headline_vi") or "Đã xác minh phù hợp quy hoạch chính thức .gov.vn."
        else:
            p4_score = 68
            planning_summary_vi = planning_res.get("alert_headline_vi") or "Địa phương chưa mở API quy hoạch công khai — cần đối chiếu trích lục gốc."

    # Pillar 5: Parcel Identity & Confidential State Registry Reminder (0–100)
    p5_score = 65 + (15 if (map_sheet_no and parcel_no) else 0) + (15 if (lat is not None and lng is not None) else 0)
    p5_score = min(95, p5_score)

    # Always attach the mandatory Confidential UCHI/Tax transparency note (Zero Hallucination!)
    push_alert(
        "MEDIUM",
        "CONFIDENTIAL_REGISTRY",
        "UCHI_AND_TAX_MANDATORY_CHECK",
        "Lưu ý bắt buộc về kho Ngăn chặn UCHI & Nợ thuế cá nhân (dữ liệu bảo mật Nhà nước)",
        "Không có bất kỳ hệ thống tư nhân nào được phép tự động đọc kho ngăn chặn kê biên/thế chấp nội bộ (UCHI) hay số dư nợ thuế cá nhân theo CCCD. Trước khi ký cọc, bắt buộc kiểm tra xác thực tại Văn phòng Công chứng (tra UCHI miễn phí theo số Sổ đỏ) và UBND xã/Chi cục Thuế.",
        "Mang bản chụp Sổ đỏ đến Phòng Công chứng tra hệ thống UCHI (mất 5 phút) + tra 5 cổng chính thống của Nhà nước ngay bên dưới.",
    )

    weighted_score = round(
        p1_score * 0.25 + p2_score * 0.25 + p3_score * 0.20 + p4_score * 0.20 + p5_score * 0.10
    )
    if has_critical_veto:
        weighted_score = min(weighted_score, 38)

    if has_critical_veto or weighted_score < 45:
        risk_tier = "CRITICAL_DO_NOT_DEPOSIT"
        risk_label_vi = "BÁO ĐỘNG ĐỎ · RỦI RO NGHIÊM TRỌNG — TUYỆT ĐỐI CHƯA ĐẶT CỌC"
    elif weighted_score < 68:
        risk_tier = "HIGH_RISK_INVESTIGATE"
        risk_label_vi = "RỦI RO CAO · PHẢI XÁC MINH THỰC ĐỊA & CƠ QUAN CHỨC NĂNG"
    elif weighted_score < 84:
        risk_tier = "MODERATE_CAUTION"
        risk_label_vi = "MỨC THẬN TRỌNG · ĐỐI CHIẾU UCHI & HỒ SƠ GỐC TRƯỚC KHI KÝ"
    else:
        risk_tier = "SAFE_LOW_RISK"
        risk_label_vi = "KHẢ QUAN QUA SÀNG LỌC CÔNG KHAI · VẪN KIỂM TRA UCHI KHI CÔNG CHỨNG"

    # Sort alerts: CRITICAL -> HIGH -> MEDIUM -> LOW
    sev_rank = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3}
    alerts.sort(key=lambda a: sev_rank.get(a["severity"], 9))

    copy_query = " ".join(
        filter(
            None,
            [
                project_or_owner,
                location_query,
                f"Tờ {map_sheet_no} Thửa {parcel_no}" if (map_sheet_no and parcel_no) else "",
                province.short_name,
            ],
        )
    ).strip()

    official_registries = [
        {
            "id": "toaan",
            "name_vi": "Cổng Công bố Bản án — Tòa án Nhân dân Tối cao",
            "purpose_vi": "Tra cứu bản án tranh chấp đất đai, hủy sổ đỏ, thừa kế theo tên chủ đất / địa chỉ / dự án",
            "url": "https://congbobanan.toaan.gov.vn/",
            "suggested_keyword": project_or_owner or location_query or province.short_name,
        },
        {
            "id": "gdt",
            "name_vi": "Cổng Tổng cục Thuế — Tra cứu Người nộp thuế & Nợ thuế",
            "purpose_vi": "Kiểm tra tình trạng MST doanh nghiệp/cá nhân, nợ thuế cưỡng chế, bỏ địa chỉ kinh doanh",
            "url": "https://tracuunnt.gdt.gov.vn/tcnnt/mstdn.jsp",
            "suggested_keyword": tax_code or project_or_owner or "Nhập MST hoặc CCCD bên bán",
        },
        {
            "id": "dgts",
            "name_vi": "Cổng Đấu giá Tài sản Quốc gia — Bộ Tư pháp",
            "purpose_vi": "Kiểm tra xem thửa đất (theo số tờ/số thửa/địa chỉ) có đang bị ngân hàng phát mãi hoặc kê biên đấu giá hay không",
            "url": "https://dgts.moj.gov.vn/",
            "suggested_keyword": location_query or province.short_name,
        },
        {
            "id": "thads",
            "name_vi": "Cổng Thi hành án Dân sự — Bộ Tư pháp",
            "purpose_vi": "Tra cứu danh sách đối tượng phải thi hành án, quyết định cưỡng chế kê biên tài sản",
            "url": "https://thads.moj.gov.vn/",
            "suggested_keyword": project_or_owner or location_query or province.short_name,
        },
        {
            "id": "dktructuyen",
            "name_vi": "Cục Đăng ký Quốc gia Giao dịch Bảo đảm — Bộ Tư pháp",
            "purpose_vi": "Tra cứu thông tin đăng ký thế chấp/bảo đảm tài sản gắn liền dự án",
            "url": "https://dktructuyen.moj.gov.vn/",
            "suggested_keyword": tax_code or project_or_owner or location_query or province.short_name,
        },
    ]

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)

    return {
        "latency_ms": elapsed_ms,
        "province_code": province.province_code,
        "province_name": province.name_vi,
        "location_query": location_query or province.name_vi,
        "safety_score": weighted_score,
        "risk_tier": risk_tier,
        "risk_label_vi": risk_label_vi,
        "has_critical_veto": has_critical_veto,
        "copy_search_query": copy_query,
        "pillars": [
            {
                "id": "TAX_COMPLIANCE",
                "name_vi": "Thuế & Trạng thái Pháp nhân (Tổng cục Thuế / VietQR)",
                "weight_pct": 25,
                "score": p1_score,
                "summary_vi": tax_entity.get("message_vi") or "Đã tính nghĩa vụ thuế theo Luật 48/2010 & Luật Quản lý thuế 38/2019.",
            },
            {
                "id": "DISPUTE_LITIGATION",
                "name_vi": "Tranh chấp, Bản án & Kê biên (Quét OSINT Báo chí VN)",
                "weight_pct": 25,
                "score": p2_score,
                "summary_vi": (
                    f"Phát hiện {rel_hits} bài báo cảnh báo pháp luật trùng địa bàn/dự án ({crit_hits} nghiêm trọng)."
                    if rel_hits > 0
                    else f"Không phát hiện bài báo tranh chấp/kê biên nổi bật trùng '{osint_res.get('queried_target', province.short_name)}' (quét {osint_res.get('total_scanned_raw', 0)} nguồn)."
                ),
            },
            {
                "id": "MARKET_LEGAL_SIGNALS",
                "name_vi": "Bẫy giá rẻ (Modified IQR) & Tỷ lệ Vi bằng/Sổ chung",
                "weight_pct": 20,
                "score": p3_score,
                "summary_vi": (
                    pa["verdict_vi"]
                    if pa
                    else f"Quét {market_signals['sample_count']} tin khu vực: phát hiện {market_signals['red_flag_listing_count']} tin có dấu hiệu vi bằng/sổ chung/phát mãi ({rf_pct:.0f}%)."
                ),
            },
            {
                "id": "PLANNING_ENCUMBRANCE",
                "name_vi": "Quy hoạch & Đất công / Thu hồi (.gov.vn)",
                "weight_pct": 20,
                "score": p4_score,
                "summary_vi": planning_summary_vi,
            },
            {
                "id": "DOCUMENT_VERIFICATION",
                "name_vi": "Định danh Tờ/Thửa & Đối chiếu Kho mật UCHI",
                "weight_pct": 10,
                "score": p5_score,
                "summary_vi": (
                    f"Đã định danh Tờ {map_sheet_no} / Thửa {parcel_no} — mang Sổ đỏ gốc tra UCHI tại Phòng Công chứng."
                    if (map_sheet_no and parcel_no)
                    else "Chưa nhập Số tờ / Số thửa cụ thể — hãy bổ sung để đối chiếu chính xác tại VPĐKĐĐ."
                ),
            },
        ],
        "alerts": alerts,
        "tax_entity": tax_entity,
        "tax_calculations": tax_calc,
        "osint_disputes": osint_res,
        "market_signals": market_signals,
        "planning_check": (
            {
                "alert_level": planning_res.get("alert_level"),
                "alert_headline_vi": planning_res.get("alert_headline_vi"),
                "is_official_public_data": planning_res.get("is_official_public_data"),
            }
            if isinstance(planning_res, dict)
            else None
        ),
        "official_registries": official_registries,
        "disclaimer": (
            "Hệ thống tổng hợp tự động từ các API công khai hợp pháp (VietQR/Tổng cục Thuế, Báo chí pháp luật VN, Dữ liệu rao bán Nhà Tốt, Cổng GIS .gov.vn) "
            "và công thức Luật Quản lý thuế 38/2019/QH14. Thông tin phong tỏa/thế chấp/nợ thuế cá nhân theo từng thửa đất thuộc dữ liệu mật do Văn phòng Công chứng (UCHI), "
            "Chi cục Thuế và Văn phòng Đăng ký đất đai xác nhận trực tiếp."
        ),
    }
