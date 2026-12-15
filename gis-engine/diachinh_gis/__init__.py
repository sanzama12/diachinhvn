"""DiaChinhVN Pro Core GIS Engine."""

from .vn2000 import (
    HELMERT_VN2000_TO_WGS84,
    VN2000Point,
    WGS84Point,
    vn2000_to_wgs84,
    wgs84_to_vn2000,
    vn2000_polygon_to_wgs84,
    geodesic_distance_m,
)
from .provinces_34 import PROVINCES_34, PROVINCE_BY_CODE, get_province_by_code, detect_province_for_point
from .land_use_tt08 import LAND_USE_TT08, get_land_use_info
from .spatial_index import (
    latlng_to_quadkey,
    quadkey_to_bbox,
    latlng_to_h3_cell,
    h3_cell_to_polygon,
    douglas_peucker_simplify,
    zoom_tier_spec,
)
from .overlay import compute_parcel_metrics, compute_zoning_overlay
from .ocr_parser import parse_vn2000_text_table, parse_dxf_polygons, parse_geojson_parcels

__all__ = [
    "HELMERT_VN2000_TO_WGS84",
    "VN2000Point",
    "WGS84Point",
    "vn2000_to_wgs84",
    "wgs84_to_vn2000",
    "vn2000_polygon_to_wgs84",
    "geodesic_distance_m",
    "PROVINCES_34",
    "PROVINCE_BY_CODE",
    "get_province_by_code",
    "detect_province_for_point",
    "LAND_USE_TT08",
    "get_land_use_info",
    "latlng_to_quadkey",
    "quadkey_to_bbox",
    "latlng_to_h3_cell",
    "h3_cell_to_polygon",
    "douglas_peucker_simplify",
    "zoom_tier_spec",
    "compute_parcel_metrics",
    "compute_zoning_overlay",
    "parse_vn2000_text_table",
    "parse_dxf_polygons",
    "parse_geojson_parcels",
]
