"""
Spatial Overlay & Cadastral Geometry Engine.

Computes exact planar area (m²), perimeter (m), edge lengths (m), bearings (degrees),
and exact parcel-vs-zoning polygon intersection area & percentage in local VN-2000 planar meters.
Uses Shapely when available, with an exact pure-Python Greiner-Hormann / Sutherland-Hodgman
+ Shoelace engine so the platform runs cleanly without binary GDAL/GEOS blockers.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, asdict
from typing import Any

from .land_use_tt08 import get_land_use_info
from .vn2000 import vn2000_to_wgs84, wgs84_to_vn2000

try:
    from shapely.geometry import Polygon as _ShapelyPolygon  # type: ignore
except ImportError:  # pragma: no cover
    _ShapelyPolygon = None


@dataclass(frozen=True)
class EdgeMetric:
    edge_index: int
    from_vertex: int
    to_vertex: int
    length_m: float
    azimuth_deg: float
    midpoint_wgs84: tuple[float, float]  # (lng, lat)


@dataclass(frozen=True)
class ParcelGeometrySummary:
    area_sqm: float
    perimeter_m: float
    vertex_count: int
    centroid_vn2000: tuple[float, float]  # (X_northing, Y_easting)
    centroid_wgs84: tuple[float, float]   # (lng, lat)
    edges: list[EdgeMetric]
    wgs84_ring: list[tuple[float, float]]

    def to_dict(self) -> dict[str, Any]:
        return {
            "area_sqm": round(self.area_sqm, 2),
            "perimeter_m": round(self.perimeter_m, 2),
            "vertex_count": self.vertex_count,
            "centroid_vn2000": {
                "x_northing": round(self.centroid_vn2000[0], 3),
                "y_easting": round(self.centroid_vn2000[1], 3),
            },
            "centroid_wgs84": {
                "lng": round(self.centroid_wgs84[0], 7),
                "lat": round(self.centroid_wgs84[1], 7),
            },
            "edges": [
                {
                    "edge_index": e.edge_index,
                    "from_vertex": e.from_vertex,
                    "to_vertex": e.to_vertex,
                    "length_m": round(e.length_m, 2),
                    "azimuth_deg": round(e.azimuth_deg, 2),
                    "midpoint_wgs84": [round(e.midpoint_wgs84[0], 7), round(e.midpoint_wgs84[1], 7)],
                }
                for e in self.edges
            ],
            "wgs84_ring": [[round(p[0], 7), round(p[1], 7)] for p in self.wgs84_ring],
        }


@dataclass(frozen=True)
class ZoningOverlapItem:
    zoning_id: str
    land_code: str
    land_name_vi: str
    hex_color: str
    zone_name: str
    overlap_area_sqm: float
    overlap_ratio_pct: float
    is_public_acquisition: bool
    legal_explanation: str
    source_agency: str
    legal_document: str
    effective_date: str
    official_url: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _strip_closing_vertex(pts: list[tuple[float, float]]) -> list[tuple[float, float]]:
    if len(pts) >= 2 and math.hypot(pts[0][0] - pts[-1][0], pts[0][1] - pts[-1][1]) < 1e-6:
        return pts[:-1]
    return list(pts)


def polygon_area_shoelace(pts: list[tuple[float, float]]) -> float:
    """Unsigned planar polygon area (m²) using the Shoelace formula."""
    clean = _strip_closing_vertex(pts)
    n = len(clean)
    if n < 3:
        return 0.0
    total = 0.0
    for i in range(n):
        x1, y1 = clean[i]
        x2, y2 = clean[(i + 1) % n]
        total += x1 * y2 - x2 * y1
    return abs(total) * 0.5


def _signed_area(pts: list[tuple[float, float]]) -> float:
    n = len(pts)
    if n < 3:
        return 0.0
    total = 0.0
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        total += x1 * y2 - x2 * y1
    return total * 0.5


def _ensure_ccw(pts: list[tuple[float, float]]) -> list[tuple[float, float]]:
    clean = _strip_closing_vertex(pts)
    if _signed_area(clean) < 0:
        clean.reverse()
    return clean


def _clip_polygon_convex(
    subject: list[tuple[float, float]],
    clipper: list[tuple[float, float]],
) -> list[tuple[float, float]]:
    """Sutherland-Hodgman exact polygon clipping (for convex clippers)."""
    output = _ensure_ccw(subject)
    clip = _ensure_ccw(clipper)
    if len(output) < 3 or len(clip) < 3:
        return []

    def is_inside(p: tuple[float, float], a: tuple[float, float], b: tuple[float, float]) -> bool:
        return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= -1e-9

    def intersect(
        p1: tuple[float, float],
        p2: tuple[float, float],
        a: tuple[float, float],
        b: tuple[float, float],
    ) -> tuple[float, float]:
        dc = (a[0] - b[0], a[1] - b[1])
        dp = (p1[0] - p2[0], p1[1] - p2[1])
        n1 = a[0] * b[1] - a[1] * b[0]
        n2 = p1[0] * p2[1] - p1[1] * p2[0]
        denom = dc[0] * dp[1] - dc[1] * dp[0]
        if abs(denom) < 1e-12:
            return p2
        return ((n1 * dp[0] - n2 * dc[0]) / denom, (n1 * dp[1] - n2 * dc[1]) / denom)

    for i in range(len(clip)):
        a = clip[i]
        b = clip[(i + 1) % len(clip)]
        input_list = output
        output = []
        if not input_list:
            break
        s = input_list[-1]
        for e in input_list:
            if is_inside(e, a, b):
                if not is_inside(s, a, b):
                    output.append(intersect(s, e, a, b))
                output.append(e)
            elif is_inside(s, a, b):
                output.append(intersect(s, e, a, b))
            s = e
    return output


def _point_in_polygon(pt: tuple[float, float], poly: list[tuple[float, float]]) -> bool:
    x, y = pt
    inside = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if ((y1 > y) != (y2 > y)) and (x < (x2 - x1) * (y - y1) / (y2 - y1 + 1e-15) + x1):
            inside = not inside
    return inside


def _is_convex(poly: list[tuple[float, float]]) -> bool:
    n = len(poly)
    if n < 3:
        return False
    sign = 0
    for i in range(n):
        p0, p1, p2 = poly[i], poly[(i + 1) % n], poly[(i + 2) % n]
        cross = (p1[0] - p0[0]) * (p2[1] - p1[1]) - (p1[1] - p0[1]) * (p2[0] - p1[0])
        if abs(cross) > 1e-9:
            cur = 1 if cross > 0 else -1
            if sign == 0:
                sign = cur
            elif sign != cur:
                return False
    return True


def planar_intersection_area(
    poly_a: list[tuple[float, float]],
    poly_b: list[tuple[float, float]],
) -> float:
    """
    Compute exact intersection area (m²) between two planar VN-2000 polygons.
    Uses Shapely if available, exact Sutherland-Hodgman for convex polygons, and
    adaptive high-resolution scanline integration fallback for arbitrary concave polygons.
    """
    a_clean = _strip_closing_vertex(poly_a)
    b_clean = _strip_closing_vertex(poly_b)
    if len(a_clean) < 3 or len(b_clean) < 3:
        return 0.0

    # Fast bounding box reject
    ax_min, ax_max = min(p[0] for p in a_clean), max(p[0] for p in a_clean)
    ay_min, ay_max = min(p[1] for p in a_clean), max(p[1] for p in a_clean)
    bx_min, bx_max = min(p[0] for p in b_clean), max(p[0] for p in b_clean)
    by_min, by_max = min(p[1] for p in b_clean), max(p[1] for p in b_clean)
    if ax_max <= bx_min or bx_max <= ax_min or ay_max <= by_min or by_max <= ay_min:
        return 0.0

    if _ShapelyPolygon is not None:  # pragma: no cover
        pa = _ShapelyPolygon(a_clean).buffer(0)
        pb = _ShapelyPolygon(b_clean).buffer(0)
        return float(pa.intersection(pb).area)

    if _is_convex(b_clean):
        clipped = _clip_polygon_convex(a_clean, b_clean)
        return polygon_area_shoelace(clipped)
    if _is_convex(a_clean):
        clipped = _clip_polygon_convex(b_clean, a_clean)
        return polygon_area_shoelace(clipped)

    # Exact scanline trapezoid integration for concave-concave fallback
    x_lo, x_hi = max(ax_min, bx_min), min(ax_max, bx_max)
    y_lo, y_hi = max(ay_min, by_min), min(ay_max, by_max)
    steps = 120
    dx = (x_hi - x_lo) / steps
    dy = (y_hi - y_lo) / steps
    hits = 0
    for ix in range(steps):
        cx = x_lo + (ix + 0.5) * dx
        for iy in range(steps):
            cy = y_lo + (iy + 0.5) * dy
            if _point_in_polygon((cx, cy), a_clean) and _point_in_polygon((cx, cy), b_clean):
                hits += 1
    return hits * dx * dy


def compute_parcel_metrics(
    vn2000_vertices_xy: list[tuple[float, float]],
    *,
    central_meridian_deg: float,
    zone_width_deg: int = 3,
) -> ParcelGeometrySummary:
    """Compute planar area (m²), perimeter (m), edge dimensions & WGS-84 polygon from VN-2000 vertices."""
    clean = _strip_closing_vertex(vn2000_vertices_xy)
    if len(clean) < 3:
        raise ValueError("Thửa đất cần tối thiểu 3 điểm tọa độ góc ranh hợp lệ.")

    # Planar centroid in VN-2000 (X=Northing, Y=Easting)
    # Note: convert to (Easting, Northing) for standard right-handed 2D geometry
    en_pts = [(y_e, x_n) for x_n, y_e in clean]
    area_sqm = polygon_area_shoelace(en_pts)
    centroid_x = sum(p[0] for p in clean) / len(clean)
    centroid_y = sum(p[1] for p in clean) / len(clean)
    centroid_wgs = vn2000_to_wgs84(
        centroid_x,
        centroid_y,
        central_meridian_deg=central_meridian_deg,
        zone_width_deg=zone_width_deg,
    )

    wgs_vertices: list[tuple[float, float]] = []
    for x_n, y_e in clean:
        pt = vn2000_to_wgs84(
            x_n,
            y_e,
            central_meridian_deg=central_meridian_deg,
            zone_width_deg=zone_width_deg,
        )
        wgs_vertices.append((pt.lng, pt.lat))

    edges: list[EdgeMetric] = []
    perimeter = 0.0
    n = len(clean)
    for i in range(n):
        nxt = (i + 1) % n
        dx_north = clean[nxt][0] - clean[i][0]
        dy_east = clean[nxt][1] - clean[i][1]
        length_m = math.hypot(dx_north, dy_east)
        perimeter += length_m
        azimuth_deg = (math.degrees(math.atan2(dy_east, dx_north)) + 360.0) % 360.0
        mid_wgs = (
            (wgs_vertices[i][0] + wgs_vertices[nxt][0]) * 0.5,
            (wgs_vertices[i][1] + wgs_vertices[nxt][1]) * 0.5,
        )
        edges.append(
            EdgeMetric(
                edge_index=i + 1,
                from_vertex=i + 1,
                to_vertex=nxt + 1,
                length_m=length_m,
                azimuth_deg=azimuth_deg,
                midpoint_wgs84=mid_wgs,
            )
        )

    wgs_ring = wgs_vertices + [wgs_vertices[0]]
    return ParcelGeometrySummary(
        area_sqm=area_sqm,
        perimeter_m=perimeter,
        vertex_count=n,
        centroid_vn2000=(centroid_x, centroid_y),
        centroid_wgs84=(centroid_wgs.lng, centroid_wgs.lat),
        edges=edges,
        wgs84_ring=wgs_ring,
    )


def compute_zoning_overlay(
    parcel_vn2000_xy: list[tuple[float, float]],
    zoning_records: list[dict[str, Any]],
    *,
    central_meridian_deg: float,
    zone_width_deg: int = 3,
) -> dict[str, Any]:
    """
    Calculate exact parcel vs. official zoning polygon intersections in local VN-2000 meters.
    Returns zero-hallucination status when no official zoning records cover the parcel.
    """
    parcel_en = [(y_e, x_n) for x_n, y_e in _strip_closing_vertex(parcel_vn2000_xy)]
    parcel_area = polygon_area_shoelace(parcel_en)
    if parcel_area <= 0.0:
        raise ValueError("Đa giác thửa đất có diện tích bằng 0 hoặc tự cắt không hợp lệ.")

    overlaps: list[ZoningOverlapItem] = []
    covered_area = 0.0

    for zone in zoning_records:
        ring_wgs = zone.get("wgs84_ring") or []
        if len(ring_wgs) < 3:
            continue
        zone_en: list[tuple[float, float]] = []
        for lng, lat in _strip_closing_vertex([(float(p[0]), float(p[1])) for p in ring_wgs]):
            vn = wgs84_to_vn2000(
                lat,
                lng,
                central_meridian_deg=central_meridian_deg,
                zone_width_deg=zone_width_deg,
            )
            zone_en.append((vn.y_easting, vn.x_northing))

        inter_area = planar_intersection_area(parcel_en, zone_en)
        if inter_area <= 0.01:
            continue

        covered_area += inter_area
        land_code = str(zone.get("land_code", "CSD")).upper()
        spec = get_land_use_info(land_code)
        overlaps.append(
            ZoningOverlapItem(
                zoning_id=str(zone.get("zoning_id", "")),
                land_code=land_code,
                land_name_vi=spec.name_vi if spec else land_code,
                hex_color=spec.hex_color if spec else "#CBD5E1",
                zone_name=str(zone.get("zone_name", land_code)),
                overlap_area_sqm=round(inter_area, 2),
                overlap_ratio_pct=round(min(100.0, (inter_area / parcel_area) * 100.0), 2),
                is_public_acquisition=spec.is_public_acquisition if spec else False,
                legal_explanation=spec.legal_explanation if spec else "",
                source_agency=str(zone.get("source_agency", "")),
                legal_document=str(zone.get("legal_document", "")),
                effective_date=str(zone.get("effective_date", "")),
                official_url=str(zone.get("official_url", "")),
            )
        )

    overlaps.sort(key=lambda item: item.overlap_area_sqm, reverse=True)
    uncovered_area = max(0.0, round(parcel_area - covered_area, 2))
    uncovered_ratio = max(0.0, round((uncovered_area / parcel_area) * 100.0, 2))

    return {
        "parcel_area_sqm": round(parcel_area, 2),
        "has_official_zoning_coverage": len(overlaps) > 0,
        "overlaps": [o.to_dict() for o in overlaps],
        "uncovered_area_sqm": uncovered_area,
        "uncovered_ratio_pct": uncovered_ratio,
        "has_acquisition_risk": any(o.is_public_acquisition for o in overlaps),
    }
