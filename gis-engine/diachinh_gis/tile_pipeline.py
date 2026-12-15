"""
Vector Tile Pipeline (Tippecanoe + Martin + PostGIS MVT) helpers.
Generates reproducible CLI commands and PostGIS ST_AsMVT queries for provincial zoning
and parcel layers without loading multi-megabyte GeoJSON directly into the browser.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class TileLayerConfig:
    layer_id: str
    min_zoom: int
    max_zoom: int
    source_table: str
    geometry_column: str
    simplify_at_z12: bool


TILE_LAYERS: dict[str, TileLayerConfig] = {
    "zoning_polygons": TileLayerConfig(
        layer_id="zoning_polygons",
        min_zoom=10,
        max_zoom=18,
        source_table="zoning_polygons",
        geometry_column="geom",
        simplify_at_z12=True,
    ),
    "parcels": TileLayerConfig(
        layer_id="parcels",
        min_zoom=15,
        max_zoom=22,
        source_table="parcels",
        geometry_column="geom",
        simplify_at_z12=False,
    ),
}


def build_tippecanoe_command(
    input_geojson_path: str,
    output_pmtiles_path: str,
    layer_name: str = "zoning_polygons",
    min_zoom: int = 10,
    max_zoom: int = 18,
) -> list[str]:
    """Return a production Tippecanoe command to compile provincial GeoJSON into vector tiles."""
    return [
        "tippecanoe",
        "-o",
        output_pmtiles_path,
        "-l",
        layer_name,
        f"-Z{min_zoom}",
        f"-z{max_zoom}",
        "--drop-densest-as-needed",
        "--extend-zooms-if-still-dropping",
        "--coalesce-densest-as-needed",
        "--detect-shared-borders",
        "--force",
        input_geojson_path,
    ]


def build_postgis_mvt_sql(layer_id: str) -> str:
    """Return parameterized PostGIS ST_AsMVT query for zoom-tiered tile streaming."""
    if layer_id == "zoning_polygons":
        return """
        WITH bounds AS (
            SELECT ST_TileEnvelope($1, $2, $3) AS geom_3857,
                   ST_Transform(ST_TileEnvelope($1, $2, $3), 4326) AS geom_4326
        ),
        mvtgeom AS (
            SELECT
                z.zoning_id::text,
                z.province_code,
                z.land_code,
                l.hex_color,
                z.zone_name,
                z.planning_period,
                z.source_agency,
                z.legal_document,
                ST_AsMVTGeom(
                    ST_Transform(
                        CASE WHEN $1 <= 14 AND z.geom_simplified_z12 IS NOT NULL
                             THEN z.geom_simplified_z12
                             ELSE z.geom
                        END,
                        3857
                    ),
                    bounds.geom_3857,
                    4096,
                    64,
                    TRUE
                ) AS geom
            FROM zoning_polygons z
            INNER JOIN land_use_codes_tt08 l ON l.land_code = z.land_code
            CROSS JOIN bounds
            WHERE z.geom && bounds.geom_4326
        )
        SELECT ST_AsMVT(mvtgeom.*, 'zoning_polygons', 4096, 'geom') FROM mvtgeom;
        """.strip()

    return """
    WITH bounds AS (
        SELECT ST_TileEnvelope($1, $2, $3) AS geom_3857,
               ST_Transform(ST_TileEnvelope($1, $2, $3), 4326) AS geom_4326
    ),
    mvtgeom AS (
        SELECT
            p.parcel_id::text,
            p.province_code,
            p.map_sheet_no,
            p.parcel_no,
            p.land_code,
            p.area_sqm,
            ST_AsMVTGeom(ST_Transform(p.geom, 3857), bounds.geom_3857, 4096, 64, TRUE) AS geom
        FROM parcels p
        CROSS JOIN bounds
        WHERE $1 >= 15 AND p.geom && bounds.geom_4326
    )
    SELECT ST_AsMVT(mvtgeom.*, 'parcels', 4096, 'geom') FROM mvtgeom;
    """.strip()
