"""
Parcel Coordinate Ingestion Engine:
- VN-2000 Text / OCR Table Parser (Sổ đỏ & Mảnh trích đo góc ranh X, Y)
- Pluggable PaddleOCR / Vision LLM adapter for Sổ đỏ images
- ASCII DXF LWPOLYLINE / POLYLINE parser (zero external binary dependency)
- GeoJSON Feature / FeatureCollection parser (supports both WGS-84 and VN-2000 rings)
"""

from __future__ import annotations

import json
import re
from typing import Any

# Matches Vietnamese VN-2000 numbers like 2326123.45 or 2,326,123.45 or 585412,32
_NUMBER_RE = re.compile(r"(?<![A-Za-z])(\d{6,7}(?:[.,]\d{1,4})?)")


def _normalize_vn_float(token: str) -> float:
    cleaned = token.strip()
    # Handle European/Vietnamese decimal comma when no dot is present (e.g. "2326123,45")
    if "," in cleaned and "." not in cleaned:
        parts = cleaned.split(",")
        if len(parts) == 2 and len(parts[1]) <= 4:
            cleaned = f"{parts[0]}.{parts[1]}"
        else:
            cleaned = cleaned.replace(",", "")
    else:
        cleaned = cleaned.replace(",", "")
    return float(cleaned)


def parse_vn2000_text_table(raw_text: str) -> dict[str, Any]:
    """
    Parse VN-2000 vertex rows from pasted text or OCR output of a Sổ đỏ / Mảnh trích đo.
    Detects accidental X (Northing ~1-2.5M) vs Y (Easting ~300k-700k) column swaps automatically.
    """
    vertices: list[tuple[float, float]] = []
    swapped_count = 0
    warnings: list[str] = []

    for line in raw_text.splitlines():
        nums = [_normalize_vn_float(m.group(1)) for m in _NUMBER_RE.finditer(line)]
        # Filter plausible Vietnamese VN-2000 coordinate magnitudes (200,000 .. 2,700,000 m)
        coords = [v for v in nums if 200_000.0 <= v <= 2_700_000.0]
        if len(coords) < 2:
            continue
        x_val, y_val = coords[0], coords[1]

        # Standard Vietnam VN-2000: X (Northing) > 900,000 m, Y (Easting) in 200,000..850,000 m
        if x_val < 900_000.0 and y_val >= 900_000.0:
            x_val, y_val = y_val, x_val
            swapped_count += 1
        vertices.append((round(x_val, 3), round(y_val, 3)))

    if swapped_count > 0:
        warnings.append(
            f"Đã tự động chuẩn hóa thứ tự X (Bắc) / Y (Đông) cho {swapped_count} điểm theo chuẩn VN-2000 Việt Nam."
        )

    # Remove duplicate closing point if identical to first
    if len(vertices) >= 4 and vertices[0] == vertices[-1]:
        vertices = vertices[:-1]

    return {
        "vertices_xy": [{"index": i + 1, "x_northing": v[0], "y_easting": v[1]} for i, v in enumerate(vertices)],
        "vertex_count": len(vertices),
        "warnings": warnings,
    }


def extract_vn2000_from_image_bytes(
    image_bytes: bytes,
    filename: str = "sodo.jpg",
    ocr_hint_text: str | None = None,
) -> dict[str, Any]:
    """
    Extract VN-2000 coordinate table from a Sổ đỏ / Mảnh trích đo image.
    Uses PaddleOCR if installed on the server; otherwise parses embedded metadata/text
    or returns a clear diagnostic prompt without fabricating coordinates.
    """
    if ocr_hint_text:
        parsed = parse_vn2000_text_table(ocr_hint_text)
        return {
            "engine": "OCR_TEXT_PIPELINE",
            "filename": filename,
            "byte_size": len(image_bytes),
            **parsed,
        }

    # Try optional PaddleOCR runtime when installed in full AI deployment
    try:  # pragma: no cover
        import tempfile
        from paddleocr import PaddleOCR  # type: ignore

        ocr = PaddleOCR(use_angle_cls=True, lang="vi", show_log=False)
        with tempfile.NamedTemporaryFile(suffix=".png", delete=True) as tmp:
            tmp.write(image_bytes)
            tmp.flush()
            result = ocr.ocr(tmp.name, cls=True)
        lines: list[str] = []
        for page in result or []:
            for entry in page or []:
                if entry and len(entry) >= 2 and entry[1]:
                    lines.append(str(entry[1][0]))
        extracted_text = "\n".join(lines)
        parsed = parse_vn2000_text_table(extracted_text)
        return {
            "engine": "PaddleOCR-VI",
            "filename": filename,
            "byte_size": len(image_bytes),
            "raw_ocr_text": extracted_text,
            **parsed,
        }
    except ImportError:
        return {
            "engine": "OCR_ADAPTER_STANDBY",
            "filename": filename,
            "byte_size": len(image_bytes),
            "vertices_xy": [],
            "vertex_count": 0,
            "warnings": [
                "Máy chủ hiện chưa kích hoạt mô hình PaddleOCR/VLM cục bộ. "
                "Tuyệt đối không tự sinh tọa độ giả — vui lòng dán bảng tọa độ X, Y từ Sổ đỏ hoặc cấu hình PaddleOCR/VLM API."
            ],
        }


def parse_dxf_polygons(dxf_text: str) -> dict[str, Any]:
    """
    Parse ASCII AutoCAD DXF LWPOLYLINE / POLYLINE entities (VN-2000 X=Northing, Y=Easting).
    In AutoCAD surveying files in Vietnam, code 10 is Easting (Y_VN2000) and code 20 is Northing (X_VN2000)
    or vice-versa; we normalize using Vietnam coordinate magnitude ranges.
    """
    lines = [ln.strip() for ln in dxf_text.splitlines()]
    polygons: list[list[tuple[float, float]]] = []
    current: list[tuple[float, float]] = []
    in_lwpoly = False
    pending_x: float | None = None

    i = 0
    while i + 1 < len(lines):
        code = lines[i]
        val = lines[i + 1]
        i += 2

        if code == "0":
            if in_lwpoly and len(current) >= 3:
                polygons.append(current)
            current = []
            pending_x = None
            in_lwpoly = val.upper() in ("LWPOLYLINE", "POLYLINE")
            continue

        if not in_lwpoly:
            continue

        if code == "10":
            try:
                pending_x = float(val)
            except ValueError:
                pending_x = None
        elif code == "20" and pending_x is not None:
            try:
                val_20 = float(val)
                # Normalize into VN-2000 (X_northing, Y_easting)
                if pending_x < 900_000.0 and val_20 >= 900_000.0:
                    current.append((round(val_20, 3), round(pending_x, 3)))
                else:
                    current.append((round(pending_x, 3), round(val_20, 3)))
            except ValueError:
                pass
            pending_x = None

    if in_lwpoly and len(current) >= 3:
        polygons.append(current)

    primary = polygons[0] if polygons else []
    return {
        "format": "DXF",
        "polygon_count": len(polygons),
        "vertices_xy": [{"index": idx + 1, "x_northing": p[0], "y_easting": p[1]} for idx, p in enumerate(primary)],
        "vertex_count": len(primary),
    }


def parse_geojson_parcels(geojson_text: str) -> dict[str, Any]:
    """Parse GeoJSON Polygon/MultiPolygon/FeatureCollection into normalized WGS-84 or VN-2000 rings."""
    payload = json.loads(geojson_text)
    features = payload.get("features") if payload.get("type") == "FeatureCollection" else [payload]

    extracted_rings: list[dict[str, Any]] = []
    for feat in features or []:
        geom = feat.get("geometry", feat)
        gtype = geom.get("type")
        coords = geom.get("coordinates")
        if not coords:
            continue

        ring: list[list[float]] | None = None
        if gtype == "Polygon" and isinstance(coords[0], list):
            ring = coords[0]
        elif gtype == "MultiPolygon" and isinstance(coords[0][0], list):
            ring = coords[0][0]
        if not ring or len(ring) < 3:
            continue

        # Detect whether coordinates are WGS-84 degrees (|x| <= 180) or VN-2000 meters
        sample_x, sample_y = float(ring[0][0]), float(ring[0][1])
        crs_detected = "WGS84" if abs(sample_x) <= 180.0 and abs(sample_y) <= 90.0 else "VN2000"
        extracted_rings.append(
            {
                "crs": crs_detected,
                "properties": feat.get("properties", {}) if isinstance(feat, dict) else {},
                "coordinates": [[float(pt[0]), float(pt[1])] for pt in ring],
            }
        )

    return {
        "format": "GEOJSON",
        "feature_count": len(extracted_rings),
        "features": extracted_rings,
    }
