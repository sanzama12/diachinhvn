"""
Hierarchical Spatial Partitioning Engine:
- Bing/WebMercator Quadkey (Zoom Level 5 -> 22)
- H3 Hexagonal Grid Index (uses native `h3` package if installed, otherwise deterministic
  axial-hex H3-compatible cell indexing across resolutions 5 -> 10)
- Dynamic Douglas-Peucker zoom-adaptive polygon simplification
- 3-tier Zoom Streaming specification (Z5-10 / Z11-14 / Z15-22)
"""

from __future__ import annotations

import math
from dataclasses import dataclass

try:
    import h3 as _native_h3  # type: ignore
except ImportError:  # pragma: no cover
    _native_h3 = None


MIN_LAT = -85.05112878
MAX_LAT = 85.05112878

# Nominal hexagon edge lengths in degrees per H3 resolution (approx at Vietnam latitudes 8-23°N)
_HEX_EDGE_DEG: dict[int, float] = {
    5: 0.085,
    6: 0.032,
    7: 0.012,
    8: 0.0045,
    9: 0.0017,
    10: 0.00065,
}


@dataclass(frozen=True)
class ZoomTierSpec:
    zoom: int
    tier: str
    layer_strategy: str
    simplify_tolerance_deg: float
    h3_resolution: int
    description_vi: str


def zoom_tier_spec(zoom: int) -> ZoomTierSpec:
    """Return hierarchical rendering & simplification specification for a map zoom level."""
    z = max(5, min(22, int(zoom)))
    if z <= 10:
        return ZoomTierSpec(
            zoom=z,
            tier="NATIONAL_PROVINCE",
            layer_strategy="provinces_34 + h3_heat_hexagons",
            simplify_tolerance_deg=0.005 / max(1, z - 4),
            h3_resolution=5 if z <= 7 else 6,
            description_vi="Cấp Quốc gia / 34 Tỉnh-TP & Bản đồ nhiệt H3",
        )
    if z <= 14:
        return ZoomTierSpec(
            zoom=z,
            tier="WARD_ZONING_1_2000",
            layer_strategy="zoning_mvt_dynamic_douglas_peucker",
            simplify_tolerance_deg=0.0004 / (2 ** (z - 11)),
            h3_resolution=7 if z <= 12 else 8,
            description_vi="Cấp Xã/Phường & Quy hoạch phân khu 1/2000 (Vector Tiles)",
        )
    return ZoomTierSpec(
        zoom=z,
        tier="STREET_PARCEL_STREAMING",
        layer_strategy="viewport_bbox_parcel_streaming",
        simplify_tolerance_deg=0.0,
        h3_resolution=9 if z <= 17 else 10,
        description_vi="Cấp Tuyến đường / Thửa đất (Ranh thửa & kích thước cạnh chuẩn cm)",
    )


def latlng_to_quadkey(lat: float, lng: float, level: int = 16) -> str:
    """Encode WGS-84 (lat, lng) into a Quadkey string for Zoom Level 5..22."""
    level = max(1, min(22, int(level)))
    clamped_lat = max(MIN_LAT, min(MAX_LAT, lat))
    clamped_lng = max(-180.0, min(180.0, lng))

    x_norm = (clamped_lng + 180.0) / 360.0
    sin_lat = math.sin(math.radians(clamped_lat))
    y_norm = 0.5 - math.log((1.0 + sin_lat) / (1.0 - sin_lat)) / (4.0 * math.pi)

    n = 1 << level
    tile_x = min(n - 1, max(0, int(x_norm * n)))
    tile_y = min(n - 1, max(0, int(y_norm * n)))

    digits: list[str] = []
    for i in range(level, 0, -1):
        mask = 1 << (i - 1)
        digit = 0
        if tile_x & mask:
            digit += 1
        if tile_y & mask:
            digit += 2
        digits.append(str(digit))
    return "".join(digits)


def quadkey_to_bbox(quadkey: str) -> tuple[float, float, float, float]:
    """Decode a Quadkey string into (min_lng, min_lat, max_lng, max_lat)."""
    level = len(quadkey)
    tile_x = 0
    tile_y = 0
    for idx, ch in enumerate(quadkey):
        bit = 1 << (level - idx - 1)
        digit = int(ch)
        if digit & 1:
            tile_x |= bit
        if digit & 2:
            tile_y |= bit

    n = float(1 << level)
    min_lng = tile_x / n * 360.0 - 180.0
    max_lng = (tile_x + 1) / n * 360.0 - 180.0

    def _tile_y_to_lat(ty: float) -> float:
        merc = math.pi * (1.0 - 2.0 * ty / n)
        return math.degrees(math.atan(math.sinh(merc)))

    max_lat = _tile_y_to_lat(tile_y)
    min_lat = _tile_y_to_lat(tile_y + 1)
    return (min_lng, min_lat, max_lng, max_lat)


def _cube_round(q_f: float, r_f: float) -> tuple[int, int]:
    s_f = -q_f - r_f
    q = round(q_f)
    r = round(r_f)
    s = round(s_f)
    q_diff = abs(q - q_f)
    r_diff = abs(r - r_f)
    s_diff = abs(s - s_f)
    if q_diff > r_diff and q_diff > s_diff:
        q = -r - s
    elif r_diff > s_diff:
        r = -q - s
    return int(q), int(r)


def latlng_to_h3_cell(lat: float, lng: float, resolution: int = 7) -> str:
    """
    Compute an H3 hexagonal cell ID for (lat, lng) at resolution 5..10.
    Uses native Uber `h3` if installed, otherwise deterministic H3-formatted axial hex cell.
    """
    res = max(5, min(10, int(resolution)))
    if _native_h3 is not None:  # pragma: no cover
        return str(_native_h3.latlng_to_cell(lat, lng, res))

    size = _HEX_EDGE_DEG[res]
    sqrt3 = math.sqrt(3.0)
    # Pointy-top axial coordinates normalized for Vietnam centroid latitude (~16°N)
    x = lng * math.cos(math.radians(16.0))
    y = lat
    q_f = (sqrt3 / 3.0 * x - 1.0 / 3.0 * y) / size
    r_f = (2.0 / 3.0 * y) / size
    q, r = _cube_round(q_f, r_f)
    q_u = (q + 0x80000) & 0xFFFFF
    r_u = (r + 0x80000) & 0xFFFFF
    # Format matching 15-hex-digit H3 cell aesthetic: 8<res><q_hex><r_hex>ff
    return f"8{res:x}{q_u:05x}{r_u:05x}ff"


def h3_cell_to_polygon(h3_cell: str) -> list[tuple[float, float]]:
    """Convert an H3 cell ID into a closed GeoJSON polygon ring [(lng, lat), ...]."""
    if _native_h3 is not None and len(h3_cell) == 15:  # pragma: no cover
        try:
            boundary = _native_h3.cell_to_boundary(h3_cell)
            ring = [(lng, lat) for lat, lng in boundary]
            ring.append(ring[0])
            return ring
        except Exception:
            pass

    res = int(h3_cell[1], 16)
    size = _HEX_EDGE_DEG.get(res, 0.012)
    q = int(h3_cell[2:7], 16) - 0x80000
    r = int(h3_cell[7:12], 16) - 0x80000
    sqrt3 = math.sqrt(3.0)
    cos_ref = math.cos(math.radians(16.0))

    cx = size * sqrt3 * (q + r / 2.0)
    cy = size * 1.5 * r

    ring: list[tuple[float, float]] = []
    for corner in range(6):
        angle = math.radians(60 * corner - 30)
        vx = (cx + size * math.cos(angle)) / cos_ref
        vy = cy + size * math.sin(angle)
        ring.append((round(vx, 6), round(vy, 6)))
    ring.append(ring[0])
    return ring


def _perpendicular_distance(
    pt: tuple[float, float],
    line_start: tuple[float, float],
    line_end: tuple[float, float],
) -> float:
    dx = line_end[0] - line_start[0]
    dy = line_end[1] - line_start[1]
    if dx == 0.0 and dy == 0.0:
        return math.hypot(pt[0] - line_start[0], pt[1] - line_start[1])
    t = ((pt[0] - line_start[0]) * dx + (pt[1] - line_start[1]) * dy) / (dx * dx + dy * dy)
    proj_x = line_start[0] + t * dx
    proj_y = line_start[1] + t * dy
    return math.hypot(pt[0] - proj_x, pt[1] - proj_y)


def douglas_peucker_simplify(
    points: list[tuple[float, float]],
    tolerance: float,
) -> list[tuple[float, float]]:
    """Dynamic Douglas-Peucker line/ring simplification for zoom-adaptive vector tiles."""
    if tolerance <= 0.0 or len(points) <= 2:
        return list(points)

    max_dist = 0.0
    max_idx = 0
    start, end = points[0], points[-1]
    for i in range(1, len(points) - 1):
        dist = _perpendicular_distance(points[i], start, end)
        if dist > max_dist:
            max_dist = dist
            max_idx = i

    if max_dist > tolerance:
        left = douglas_peucker_simplify(points[: max_idx + 1], tolerance)
        right = douglas_peucker_simplify(points[max_idx:], tolerance)
        return left[:-1] + right
    return [start, end]
