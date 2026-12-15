"""
Enterprise GIS Algorithms implemented from `docs/ENTERPRISE_GIS_ALGORITHMS_AND_PARCEL_DEEPDIVE.md`:
1. Polylabel (Pole of Inaccessibility via Quadtree Branch & Bound) for clean parcel label placement.
2. Vietnamese Dual-Era Fuzzy Address / Street Normalization (`viet_normalize` + Trigram Dice similarity).
3. Parcel-to-Street Frontage Matching & Automated VT1-VT4 Tier Classification.
4. Tile-Grid Quantization key generator (for >98% spatial cache hit rate).
5. OCR Geometric Closure Validator (detects misread VN-2000 digits by cross-checking Shoelace area & edge lengths).
"""

from __future__ import annotations

import heapq
import math
import unicodedata
from dataclasses import dataclass
from typing import Any

from .overlay import polygon_area_shoelace
from .spatial_index import latlng_to_quadkey

# Vietnamese address abbreviation expansion dictionary
_VIET_SYNONYMS: dict[str, str] = {
    "d.": "duong",
    "đ.": "duong",
    "p.": "phuong",
    "x.": "xa",
    "q.": "quan",
    "h.": "huyen",
    "tp.": "thanh pho",
    "tx.": "thi xa",
    "tt.": "thi tran",
    "kp": "khu pho",
    "tdp": "to dan pho",
    "kdc": "khu dan cu",
    "kcn": "khu cong nghiep",
    "ql": "quoc lo",
    "dt": "duong tinh",
    "tl": "tinh lo",
}


def viet_normalize(text: str) -> str:
    """Fold Vietnamese diacritics, lowercase, and expand common address abbreviations."""
    cleaned = text.strip().replace("đ", "d").replace("Đ", "D")
    decomposed = unicodedata.normalize("NFD", cleaned)
    ascii_str = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn").lower()
    tokens: list[str] = []
    for raw_tok in ascii_str.replace(",", " ").replace("-", " ").split():
        tokens.append(_VIET_SYNONYMS.get(raw_tok, raw_tok))
    return " ".join(tokens)


def trigram_similarity(a: str, b: str) -> float:
    """Dice coefficient over character trigrams (PostgreSQL pg_trgm equivalent in pure Python)."""
    na = f"  {viet_normalize(a)} "
    nb = f"  {viet_normalize(b)} "
    if len(na) < 3 or len(nb) < 3:
        return 1.0 if na == nb else 0.0
    ga = {na[i : i + 3] for i in range(len(na) - 2)}
    gb = {nb[i : i + 3] for i in range(len(nb) - 2)}
    inter = len(ga & gb)
    return (2.0 * inter) / (len(ga) + len(gb)) if (ga or gb) else 0.0


# ---------------------------------------------------------------------------
# 1. Polylabel (Pole of Inaccessibility — Mapbox Branch & Bound Quadtree)
# ---------------------------------------------------------------------------
def _point_to_segment_dist_sq(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    dx = bx - ax
    dy = by - ay
    if dx != 0.0 or dy != 0.0:
        t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)
        if t > 1.0:
            ax, ay = bx, by
        elif t > 0.0:
            ax += dx * t
            ay += dy * t
    return (px - ax) ** 2 + (py - ay) ** 2


def _signed_point_to_polygon_dist(x: float, y: float, ring: list[tuple[float, float]]) -> float:
    inside = False
    min_dist_sq = float("inf")
    n = len(ring)
    for i in range(n):
        ax, ay = ring[i]
        bx, by = ring[(i + 1) % n]
        if ((ay > y) != (by > y)) and (x < (bx - ax) * (y - ay) / (by - ay + 1e-15) + ax):
            inside = not inside
        d_sq = _point_to_segment_dist_sq(x, y, ax, ay, bx, by)
        if d_sq < min_dist_sq:
            min_dist_sq = d_sq
    dist = math.sqrt(min_dist_sq)
    return dist if inside else -dist


@dataclass(frozen=True)
class PolylabelResult:
    x: float
    y: float
    inscribed_radius: float
    min_label_zoom: int


def compute_polylabel(ring: list[tuple[float, float]], precision: float = 0.25) -> PolylabelResult:
    """
    Find the Pole of Inaccessibility (center & radius of maximum inscribed circle)
    inside an arbitrary polygon (including L-shaped / concave lots).
    Works in planar meters (VN-2000) or geographic degrees (adjust `precision`).
    """
    pts = list(ring[:-1]) if len(ring) >= 2 and ring[0] == ring[-1] else list(ring)
    if len(pts) < 3:
        x0, y0 = pts[0] if pts else (0.0, 0.0)
        return PolylabelResult(x=x0, y=y0, inscribed_radius=0.0, min_label_zoom=19)

    min_x = min(p[0] for p in pts)
    max_x = max(p[0] for p in pts)
    min_y = min(p[1] for p in pts)
    max_y = max(p[1] for p in pts)
    width = max_x - min_x
    height = max_y - min_y
    cell_size = min(width, height)
    if cell_size <= 1e-9:
        return PolylabelResult(x=min_x, y=min_y, inscribed_radius=0.0, min_label_zoom=19)

    h = cell_size / 2.0
    sqrt2 = math.sqrt(2.0)

    def _make_cell(cx: float, cy: float, half: float) -> tuple[float, float, float, float, float]:
        d = _signed_point_to_polygon_dist(cx, cy, pts)
        max_d = d + half * sqrt2
        # Min-heap keyed by -max_d
        return (-max_d, d, cx, cy, half)

    # Seed with centroid & bbox center
    cx_avg = sum(p[0] for p in pts) / len(pts)
    cy_avg = sum(p[1] for p in pts) / len(pts)
    best = _make_cell(cx_avg, cy_avg, 0.0)
    bbox_cell = _make_cell(min_x + width / 2.0, min_y + height / 2.0, 0.0)
    if bbox_cell[1] > best[1]:
        best = bbox_cell

    heap: list[tuple[float, float, float, float, float]] = []
    x = min_x
    while x < max_x:
        y = min_y
        while y < max_y:
            heapq.heappush(heap, _make_cell(x + h, y + h, h))
            y += cell_size
        x += cell_size

    iterations = 0
    while heap and iterations < 400:
        iterations += 1
        neg_max_d, d, cx, cy, half = heapq.heappop(heap)
        if d > best[1]:
            best = (neg_max_d, d, cx, cy, half)
        if -neg_max_d - best[1] <= precision:
            continue
        nh = half / 2.0
        heapq.heappush(heap, _make_cell(cx - nh, cy - nh, nh))
        heapq.heappush(heap, _make_cell(cx + nh, cy - nh, nh))
        heapq.heappush(heap, _make_cell(cx - nh, cy + nh, nh))
        heapq.heappush(heap, _make_cell(cx + nh, cy + nh, nh))

    radius = max(0.0, best[1])
    # Zoom threshold based on planar radius (m)
    if radius >= 25.0:
        min_zoom = 16
    elif radius >= 10.0:
        min_zoom = 17
    elif radius >= 4.5:
        min_zoom = 18
    else:
        min_zoom = 19

    return PolylabelResult(x=best[2], y=best[3], inscribed_radius=round(radius, 3), min_label_zoom=min_zoom)


# ---------------------------------------------------------------------------
# 2. Parcel-to-Street Distance & Automated VT1-VT4 Classification
# ---------------------------------------------------------------------------
def point_to_polyline_distance_m(
    lat: float,
    lng: float,
    polyline_lnglat: list[tuple[float, float]],
) -> float:
    """Fast local equirectangular distance (m) from a point to a street LineString."""
    if not polyline_lnglat:
        return float("inf")
    cos_lat = math.cos(math.radians(lat))
    m_per_deg_lat = 111_320.0
    m_per_deg_lng = 111_320.0 * cos_lat

    px = lng * m_per_deg_lng
    py = lat * m_per_deg_lat

    if len(polyline_lnglat) == 1:
        ax = polyline_lnglat[0][0] * m_per_deg_lng
        ay = polyline_lnglat[0][1] * m_per_deg_lat
        return math.hypot(px - ax, py - ay)

    min_sq = float("inf")
    for i in range(len(polyline_lnglat) - 1):
        ax = polyline_lnglat[i][0] * m_per_deg_lng
        ay = polyline_lnglat[i][1] * m_per_deg_lat
        bx = polyline_lnglat[i + 1][0] * m_per_deg_lng
        by = polyline_lnglat[i + 1][1] * m_per_deg_lat
        d_sq = _point_to_segment_dist_sq(px, py, ax, ay, bx, by)
        if d_sq < min_sq:
            min_sq = d_sq
    return math.sqrt(min_sq)


def classify_vt_position(
    distance_to_main_road_m: float,
    road_class: str,
    estimated_width_m: float | None = None,
) -> dict[str, Any]:
    """
    Automated VT1-VT4 position tier estimator aligned with Vietnamese Land Price rules
    (e.g. QĐ 71/2024/QĐ-UBND: VT1 frontage, VT2 alley >= 3.5m, VT3 2-3.5m, VT4 < 2m).
    """
    width = estimated_width_m
    if width is None:
        width = {
            "PRIMARY": 16.0,
            "SECONDARY": 10.5,
            "TERTIARY": 8.0,
            "RESIDENTIAL": 5.5,
            "ALLEY": 2.8,
            "SERVICE": 2.2,
        }.get(road_class.upper(), 4.0)

    if road_class.upper() in ("PRIMARY", "SECONDARY", "TERTIARY", "RESIDENTIAL") and distance_to_main_road_m <= 18.0:
        return {
            "tier": "VT1",
            "label_vi": "Vị trí 1 (Mặt tiền đường chính)",
            "estimated_width_m": round(width, 1),
            "confidence": "PRELIMINARY_GEOMETRIC",
        }
    if width >= 3.5:
        return {
            "tier": "VT2",
            "label_vi": "Vị trí 2 (Ngõ / đường nhánh ≥ 3.5m)",
            "estimated_width_m": round(width, 1),
            "confidence": "PRELIMINARY_GEOMETRIC",
        }
    if width >= 2.0:
        return {
            "tier": "VT3",
            "label_vi": "Vị trí 3 (Ngõ / hẻm từ 2.0m đến dưới 3.5m)",
            "estimated_width_m": round(width, 1),
            "confidence": "PRELIMINARY_GEOMETRIC",
        }
    return {
        "tier": "VT4",
        "label_vi": "Vị trí 4 (Ngõ / hẻm nhỏ < 2.0m)",
        "estimated_width_m": round(width, 1),
        "confidence": "PRELIMINARY_GEOMETRIC",
    }


# ---------------------------------------------------------------------------
# 3. Viewport Tile-Grid Quantization Key (Algorithm 2.8)
# ---------------------------------------------------------------------------
def quantize_viewport_cache_key(
    center_lat: float,
    center_lng: float,
    zoom: int,
    radius_m: int,
) -> str:
    """Snap arbitrary user map viewports to a shared Quadkey tile grid for high cache hit rate."""
    tile_level = 15 if radius_m <= 500 else 14 if radius_m <= 1200 else 13
    qk = latlng_to_quadkey(center_lat, center_lng, tile_level)
    return f"micro:{qk}:z{min(18, max(12, zoom))}:r{round(radius_m / 100) * 100}"


# ---------------------------------------------------------------------------
# 4. OCR Geometric Closure Validator (Algorithm 2.9)
# ---------------------------------------------------------------------------
def validate_parcel_closure(
    vertices_xy: list[tuple[float, float]],
    printed_area_sqm: float | None = None,
    printed_edge_lengths_m: list[float] | None = None,
) -> dict[str, Any]:
    """
    Cross-check VN-2000 coordinates against printed Sổ đỏ area and edge dimensions
    to flag OCR digit misreads (e.g. 3 <-> 8 or 5 <-> 6).
    """
    if len(vertices_xy) < 3:
        return {"is_valid": False, "anomalies": ["Cần tối thiểu 3 đỉnh tọa độ góc ranh."]}

    en_pts = [(y_e, x_n) for x_n, y_e in vertices_xy]
    calc_area = polygon_area_shoelace(en_pts)
    n = len(vertices_xy)
    calc_edges = [
        math.hypot(
            vertices_xy[(i + 1) % n][0] - vertices_xy[i][0],
            vertices_xy[(i + 1) % n][1] - vertices_xy[i][1],
        )
        for i in range(n)
    ]

    anomalies: list[str] = []
    flagged_vertices: list[int] = []

    if printed_area_sqm and printed_area_sqm > 0:
        rel_err = abs(calc_area - printed_area_sqm) / printed_area_sqm * 100.0
        if rel_err > 1.0:
            anomalies.append(
                f"Diện tích tính từ tọa độ ({calc_area:.2f} m²) lệch {rel_err:.2f}% so với diện tích ghi trên Sổ đỏ ({printed_area_sqm:.2f} m²)."
            )

    if printed_edge_lengths_m:
        for i in range(min(n, len(printed_edge_lengths_m))):
            diff = abs(calc_edges[i] - printed_edge_lengths_m[i])
            if diff > 0.25:
                flagged_vertices.extend([i + 1, ((i + 1) % n) + 1])
                anomalies.append(
                    f"Cạnh {i + 1}→{((i + 1) % n) + 1}: tính được {calc_edges[i]:.2f}m nhưng hồ sơ ghi {printed_edge_lengths_m[i]:.2f}m (lệch {diff:.2f}m)."
                )

    return {
        "is_valid": len(anomalies) == 0,
        "computed_area_sqm": round(calc_area, 2),
        "computed_edges_m": [round(e, 2) for e in calc_edges],
        "flagged_vertices": sorted(set(flagged_vertices)),
        "anomalies": anomalies,
    }
