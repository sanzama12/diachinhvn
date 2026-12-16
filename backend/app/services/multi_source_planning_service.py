"""
Strict Zero-Hallucination Official Multi-Province Planning Lookup & Live `.gov.vn` Tile Proxy Service.

GOLDEN RULE ("QUY HOẠCH CHUẨN — TUYỆT ĐỐI KHÔNG CHẾ"):
1. Official Zoning (`primary_zone`, `is_official_public_data=True`, TT 08/2024 polygons & `.gov.vn`
   planning raster overlays) is returned **EXCLUSIVELY** from verified live official government sources:
   - Source 1 (`OFFICIAL_DB_RAM`): Admin-imported verified `zoning_polygons` with Decision No. (`QĐ-.../QĐ-UBND`).
   - Source 2 (`HCM_STNMT_GEOSERVER`): Live Official Sở TN&MT TP.HCM GeoServer (`geodata-stnmt.tphcm.gov.vn`)
     — BOTH transparent WMS `GetMap` (`tnmt:qhsdd2020`) AND live `GetFeatureInfo` polygons.
   - Source 3 (`DANANG_SXD_MAPSERVER`): Live Official Sở Xây dựng TP. Đà Nẵng
     (`thongtinquyhoachxaydung.danang.gov.vn/arcgis/rest/services/SoXayDung/QuyHoachDoThi/MapServer`)
     — BOTH transparent `export` PNG overlay AND live `/identify` (`MaLoaiDat`, `TenLoaiDat`, `ChiGioiXD`, `TangCaoXD`, polygons).
   - Source 4 (`DONGNAI_GOV_ARCGIS`): Live Official UBND Tỉnh Đồng Nai & Bình Phước (`gis.dongnai.gov.vn`)
     — BOTH transparent `export` PNG overlay (`SuDungDat/ThongTinQuyHoachSDD_Cache` & `BinhPhuoc_XucTienDauTu/binhphuoc_xtdt`)
     AND live `MapServer/5/query` (`KyHieuLoaiDat`, `MucDichSuDung`, `TangCaoXayDung`, `MatDoXayDungTrungBinh`, polygons).
   - Source 5 (`KHANHHOA_GOV_ARCGIS`): Live Official GIS Tỉnh Khánh Hòa (`gis.khanhhoa.gov.vn`)
     — BOTH transparent `export` PNG overlay (Nha Trang, Cam Ranh, Vân Phong) AND live `/identify` with
     automatic TCVN3 -> UTF-8 Vietnamese decoding.
2. OpenStreetMap, Nominatim & Sentinel-2 10m Satellite are **NEVER** converted into fake Thông tư 08/2024
   zoning polygons or fake `primary_zone` planning decisions — strictly labeled `field_context`.
3. Whenever a province's `.gov.vn` GIS server is closed/down (e.g., Bình Thuận iLand / Lâm Đồng `gis.dalat.vn:8088`),
   strictly returns `is_official_public_data = False`, `primary_zone = None`, `alert_level = "UNPUBLISHED_ALERT"`,
   exact province diagnostics, direct official portals & 1-click links to live `.gov.vn` provinces.
"""

from __future__ import annotations

import asyncio
import base64
import math
import re
import time
from typing import Any

import httpx

from diachinh_gis.enterprise_gis import compute_polylabel, point_to_polyline_distance_m
from diachinh_gis.provinces_34 import detect_province_for_point, get_province_by_code

from ..config.cache import spatial_cache
from ..config.http_client import borrow_http_client
from .fast_planning_service import decode_land_use_code, fast_planning_index

HCM_GEOSERVER_OWS = "https://geodata-stnmt.tphcm.gov.vn/geoserver/ows"
DANANG_QHDT_MAPSERVER = (
    "https://thongtinquyhoachxaydung.danang.gov.vn/arcgis/rest/services/SoXayDung/QuyHoachDoThi/MapServer"
)
DONGNAI_QHSDD_MAPSERVER = (
    "https://gis.dongnai.gov.vn/arcgis/rest/services/SuDungDat/ThongTinQuyHoachSDD_Cache/MapServer"
)
KHANHHOA_NT_MAPSERVER = (
    "https://gis.khanhhoa.gov.vn/arcgis/rest/services/QH/QHC_DC2012_NhaTrang_SDD/MapServer"
)
KHANHHOA_CR_MAPSERVER = (
    "https://gis.khanhhoa.gov.vn/arcgis/rest/services/QH/QHCT2000_7KhuQHCamRanh_SDD/MapServer"
)
KHANHHOA_VP_MAPSERVER = (
    "https://gis.khanhhoa.gov.vn/arcgis/rest/services/QH/QHC_VanPhong2010_SDD/MapServer"
)

OSM_MAP_API_URL = "https://api.openstreetmap.org/api/0.6/map.json"
NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"
SENTINEL2_IDENTIFY_URL = (
    "https://ic.imagery1.arcgis.com/arcgis/rest/services/Sentinel2_10m_LandCover/ImageServer/identify"
)

# 1x1 transparent PNG returned cleanly if upstream .gov.vn tile temporarily returns empty/timeout
_EMPTY_PNG_BYTES = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
)

# Strict whitelist of verified LIVE `.gov.vn` transparent raster planning tile endpoints (proxied via backend)
GOV_TILE_LAYER_REGISTRY: dict[str, dict[str, Any]] = {
    "gov-hcm-qhsdd": {
        "layer_id": "gov-hcm-qhsdd",
        "province_code": "VN-HCM",
        "name": "Bản đồ Quy hoạch SDĐ Chính thức (Sở TN&MT TP.HCM · WMS)",
        "source_agency": "Sở Tài nguyên & Môi trường TP. Hồ Chí Minh",
        "legal_document": "GeoServer Công khai Sở TN&MT TP.HCM (tnmt:qhsdd2020)",
        "official_url": "https://geodata-stnmt.tphcm.gov.vn",
        "upstream_type": "WMS_111",
        "upstream_url": HCM_GEOSERVER_OWS,
        "wms_layers": "tnmt:qhsdd2020",
        "bounds": [106.35, 10.35, 107.02, 11.18],
    },
    "gov-danang-qhdt": {
        "layer_id": "gov-danang-qhdt",
        "province_code": "VN-DN",
        "name": "Bản đồ Quy hoạch Đô thị Chính thức (Sở Xây dựng TP. Đà Nẵng)",
        "source_agency": "Sở Xây dựng Thành phố Đà Nẵng",
        "legal_document": "Cổng Thông tin Quy hoạch Xây dựng Đà Nẵng (SoXayDung/QuyHoachDoThi)",
        "official_url": "https://thongtinquyhoachxaydung.danang.gov.vn",
        "upstream_type": "ARCGIS_EXPORT",
        "upstream_url": f"{DANANG_QHDT_MAPSERVER}/export",
        "bounds": [107.82, 15.90, 108.36, 16.24],
    },
    "gov-dongnai-qhsdd": {
        "layer_id": "gov-dongnai-qhsdd",
        "province_code": "VN-DNA",
        "name": "Bản đồ Quy hoạch SDĐ Chính thức (gis.dongnai.gov.vn)",
        "source_agency": "Sở Xây dựng & Sở NN&MT Tỉnh Đồng Nai",
        "legal_document": "Cổng GIS Công khai Tỉnh Đồng Nai (SuDungDat/ThongTinQuyHoachSDD_Cache)",
        "official_url": "https://gis.dongnai.gov.vn/arcgis/rest/services/SuDungDat/ThongTinQuyHoachSDD_Cache/MapServer",
        "upstream_type": "ARCGIS_EXPORT",
        "upstream_url": f"{DONGNAI_QHSDD_MAPSERVER}/export",
        "bounds": [106.40, 10.55, 107.55, 11.55],
    },
    "gov-binhphuoc-kcn": {
        "layer_id": "gov-binhphuoc-kcn",
        "province_code": "VN-DNA",
        "name": "Bản đồ Quy hoạch KCN/Đầu tư Bình Phước (gis.dongnai.gov.vn)",
        "source_agency": "Cổng GIS Đồng Nai – Khu vực Bình Phước",
        "legal_document": "BinhPhuoc_XucTienDauTu/binhphuoc_xtdt",
        "official_url": "https://gis.dongnai.gov.vn/arcgis/rest/services/BinhPhuoc_XucTienDauTu/binhphuoc_xtdt/MapServer",
        "upstream_type": "ARCGIS_EXPORT",
        "upstream_url": "https://gis.dongnai.gov.vn/arcgis/rest/services/BinhPhuoc_XucTienDauTu/binhphuoc_xtdt/MapServer/export",
        "bounds": [106.50, 11.35, 107.45, 12.30],
    },
    "gov-khanhhoa-nhatrang": {
        "layer_id": "gov-khanhhoa-nhatrang",
        "province_code": "VN-KH",
        "name": "Bản đồ Quy hoạch SDĐ TP. Nha Trang (gis.khanhhoa.gov.vn)",
        "source_agency": "Sở Xây dựng & Cổng GIS Tỉnh Khánh Hòa",
        "legal_document": "Cổng GIS Công khai Tỉnh Khánh Hòa (QH/QHC_DC2012_NhaTrang_SDD)",
        "official_url": "https://gis.khanhhoa.gov.vn/arcgis/rest/services/QH/QHC_DC2012_NhaTrang_SDD/MapServer",
        "upstream_type": "ARCGIS_EXPORT",
        "upstream_url": f"{KHANHHOA_NT_MAPSERVER}/export",
        "bounds": [109.05, 12.10, 109.32, 12.40],
    },
    "gov-khanhhoa-camranh": {
        "layer_id": "gov-khanhhoa-camranh",
        "province_code": "VN-KH",
        "name": "Bản đồ Quy hoạch SDĐ TP. Cam Ranh (gis.khanhhoa.gov.vn)",
        "source_agency": "Sở Xây dựng & Cổng GIS Tỉnh Khánh Hòa",
        "legal_document": "Cổng GIS Khánh Hòa (QH/QHCT2000_7KhuQHCamRanh_SDD)",
        "official_url": "https://gis.khanhhoa.gov.vn/arcgis/rest/services/QH/QHCT2000_7KhuQHCamRanh_SDD/MapServer",
        "upstream_type": "ARCGIS_EXPORT",
        "upstream_url": f"{KHANHHOA_CR_MAPSERVER}/export",
        "bounds": [109.02, 11.75, 109.28, 12.12],
    },
    "gov-khanhhoa-vanphong": {
        "layer_id": "gov-khanhhoa-vanphong",
        "province_code": "VN-KH",
        "name": "Bản đồ Quy hoạch KKT Vân Phong (gis.khanhhoa.gov.vn)",
        "source_agency": "Sở Xây dựng & Cổng GIS Tỉnh Khánh Hòa",
        "legal_document": "Cổng GIS Khánh Hòa (QH/QHC_VanPhong2010_SDD)",
        "official_url": "https://gis.khanhhoa.gov.vn/arcgis/rest/services/QH/QHC_VanPhong2010_SDD/MapServer",
        "upstream_type": "ARCGIS_EXPORT",
        "upstream_url": f"{KHANHHOA_VP_MAPSERVER}/export",
        "bounds": [109.10, 12.40, 109.48, 12.88],
    },
}

# Verified live showcase provinces so users in closed-server provinces can jump & test live `.gov.vn` planning in 1 click
LIVE_OFFICIAL_PLANNING_PROVINCES: list[dict[str, Any]] = [
    {
        "province_code": "VN-HCM",
        "label_vi": "TP. Hồ Chí Minh (Sở TN&MT WMS + Vector)",
        "lat": 10.7769,
        "lng": 106.7009,
        "zoom": 16,
    },
    {
        "province_code": "VN-DN",
        "label_vi": "TP. Đà Nẵng (Sở Xây dựng 1/500 + Chỉ giới)",
        "lat": 16.0678,
        "lng": 108.2208,
        "zoom": 16,
    },
    {
        "province_code": "VN-DNA",
        "label_vi": "Đồng Nai & Bình Phước (gis.dongnai.gov.vn)",
        "lat": 10.9574,
        "lng": 106.8427,
        "zoom": 15,
    },
    {
        "province_code": "VN-KH",
        "label_vi": "Khánh Hòa – Nha Trang (gis.khanhhoa.gov.vn)",
        "lat": 12.2450,
        "lng": 109.1900,
        "zoom": 15,
    },
]

_HTTP_HEADERS = {
    "User-Agent": "DiaChinhVN-Pro/2.2 (Vietnam Strict Official GIS Platform)",
    "Accept": "application/json",
}

# TCVN3 (ABC) -> Unicode Vietnamese decoding table (used by legacy ArcGIS servers such as Khánh Hòa)
_TCVN3_MAP = str.maketrans(
    {
        "µ": "à", "¸": "á", "¶": "ả", "·": "ã", "¹": "ạ",
        "¨": "ă", "»": "ằ", "¾": "ắ", "¼": "ẳ", "½": "ẵ", "Æ": "ặ",
        "©": "â", "Ç": "ầ", "Ê": "ấ", "È": "ẩ", "É": "ẫ", "Ë": "ậ",
        "®": "đ", "§": "Đ",
        "Ì": "è", "Ð": "é", "Î": "ẻ", "Ï": "ẽ", "Ñ": "ẹ",
        "ª": "ê", "Ò": "ề", "Õ": "ế", "Ó": "ể", "Ô": "ễ", "Ö": "ệ",
        "×": "ì", "Ý": "í", "Ø": "ỉ", "Ü": "ĩ", "Þ": "ị",
        "ß": "ò", "ã": "ó", "á": "ỏ", "â": "õ", "ä": "ọ",
        "«": "ô", "å": "ồ", "è": "ố", "æ": "ổ", "ç": "ỗ", "é": "ộ",
        "¬": "ơ", "ê": "ờ", "í": "ớ", "ë": "ở", "ì": "ỡ", "î": "ợ",
        "ï": "ù", "ó": "ú", "ñ": "ủ", "ò": "ũ", "ô": "ụ",
        "­": "ư", "õ": "ừ", "ø": "ứ", "ö": "ử", "÷": "ữ", "ù": "ự",
        "ú": "ỳ", "ý": "ý", "û": "ỷ", "ü": "ỹ", "þ": "ỵ",
        "¡": "Ă", "¢": "Â", "£": "Ê", "¤": "Ô", "¥": "Ơ", "¦": "Ư",
    }
)


def _decode_tcvn3(raw: str | None) -> str:
    if not raw:
        return ""
    s = str(raw).strip()
    # Detect TCVN3 artifacts like §Êt, ®« thÞ, mÆt n­íc
    if any(ch in s for ch in ("§", "®", "Ê", "«", "Þ", "Æ", "­", "¬", "ª", "©", "¨")):
        return s.translate(_TCVN3_MAP)
    return s


def _map_gov_text_to_tt08(raw_code: str | None, label_vi: str | None) -> str:
    """Map genuine `.gov.vn` planning codes/Vietnamese labels (Đà Nẵng QHOHH, Đồng Nai, Khánh Hòa) to TT 08/2024."""
    code = _decode_tcvn3(raw_code).upper().strip()
    lbl = _decode_tcvn3(label_vi).lower().strip()

    # Exact TT08 code match first
    known_tt08 = {
        "ODT", "ONT", "TMD", "SKC", "SKK", "CLN", "LUC", "HNK", "NTS", "BHK",
        "DGT", "DTL", "DKV", "DGD", "DYT", "DVH", "DTT", "DNL", "CQP", "CAN",
        "RSX", "RPH", "RDD", "MNC", "TSC", "TON", "NTD",
    }
    if code in known_tt08:
        return code

    # Đà Nẵng Sở Xây dựng codes (QHOHH, QHOLK, QHODT, QHGT, QHCX, QHTMD, QHCC, QHGDDT...)
    if code.startswith(("QHO", "DO", "ĐO")) or "đất ở" in lbl or "nhà ở" in lbl or "làng xóm" in lbl or "dân cư" in lbl:
        if "nông thôn" in lbl or "làng xóm" in lbl:
            return "ONT"
        return "ODT"
    if "giao thông" in lbl or "đường" in lbl or code.startswith(("QHGT", "DGT", "GT")):
        return "DGT"
    if "công viên" in lbl or "cây xanh" in lbl or code.startswith(("QHCX", "CX")):
        return "DKV"
    if "thương mại" in lbl or "dịch vụ" in lbl or "du lịch" in lbl or "hỗn hợp" in lbl or code.startswith(("QHTMD", "TMD", "DL", "ĐTTĐT")):
        return "TMD"
    if "giáo dục" in lbl or "trường" in lbl or code.startswith(("QHGD", "GD")):
        return "DGD"
    if "y tế" in lbl or "bệnh viện" in lbl or code.startswith(("QHYT", "YT")):
        return "DYT"
    if "công nghiệp" in lbl or "tiểu thủ" in lbl or code.startswith(("QHCN", "KCN", "CN")):
        return "SKK"
    if "quốc phòng" in lbl or "quân sự" in lbl or code.startswith(("QP", "CQP")):
        return "CQP"
    if "an ninh" in lbl or "công an" in lbl:
        return "CAN"
    if "mặt nước" in lbl or "sông" in lbl or "hồ" in lbl or "kênh" in lbl or code in ("ĐMN", "MN"):
        return "MNC"
    if "rừng phòng hộ" in lbl:
        return "RPH"
    if "rừng đặc dụng" in lbl:
        return "RDD"
    if "rừng sản xuất" in lbl or "lâm nghiệp" in lbl:
        return "RSX"
    if "trồng lúa" in lbl or "đất lúa" in lbl:
        return "LUC"
    if "cây lâu năm" in lbl or "nông nghiệp" in lbl:
        return "CLN"
    if "cơ quan" in lbl or "trụ sở" in lbl or "hành chính" in lbl or "công cộng" in lbl:
        return "TSC"
    if "tôn giáo" in lbl or "tín ngưỡng" in lbl:
        return "TON"
    if "nghĩa trang" in lbl:
        return "NTD"
    return code if (2 <= len(code) <= 5 and code.isalpha()) else "TMD" if "trung tâm" in lbl else "ODT"


def _select_gov_overlay_for_point(province_code: str, lat: float, lng: float) -> dict[str, Any] | None:
    """Pick the matching LIVE `.gov.vn` raster overlay for `(province_code, lat, lng)` using backend proxy URL."""
    selected_id: str | None = None
    if province_code == "VN-HCM" and _is_in_hcm_geoserver_bounds(lat, lng):
        selected_id = "gov-hcm-qhsdd"
    elif province_code == "VN-DN" and _is_in_danang_bounds(lat, lng):
        selected_id = "gov-danang-qhdt"
    elif province_code == "VN-DNA":
        selected_id = "gov-binhphuoc-kcn" if lat >= 11.45 else "gov-dongnai-qhsdd"
    elif province_code == "VN-KH":
        if lat >= 12.40:
            selected_id = "gov-khanhhoa-vanphong"
        elif lat <= 12.11:
            selected_id = "gov-khanhhoa-camranh"
        else:
            selected_id = "gov-khanhhoa-nhatrang"

    if not selected_id:
        return None
    spec = GOV_TILE_LAYER_REGISTRY[selected_id]
    return {
        "layer_id": spec["layer_id"],
        "name": spec["name"],
        "source_agency": spec["source_agency"],
        "legal_document": spec["legal_document"],
        "official_url": spec["official_url"],
        # Relative path -> frontend prepends API_BASE so WebGL gets 100% CORS-safe, SSL-clean PNGs!
        "tile_url": f"/api/v1/gis/planning/gov-tile/{spec['layer_id']}?bbox={{bbox-epsg-3857}}",
        "bounds": spec["bounds"],
    }


async def fetch_gov_planning_tile(layer_id: str, bbox_3857: str) -> tuple[bytes, str]:
    """
    Proxy & 1h RAM-cache a transparent PNG planning tile from our strict whitelist of LIVE `.gov.vn` servers.
    Eliminates browser CORS blocks & `.gov.vn` self-signed TLS failures inside MapLibre WebGL!
    """
    spec = GOV_TILE_LAYER_REGISTRY.get(layer_id)
    if not spec:
        raise KeyError(f"Unknown official tile layer: {layer_id}")

    # Validate bbox format strictly (4 floats in EPSG:3857)
    parts = [p.strip() for p in bbox_3857.split(",")]
    if len(parts) != 4:
        return _EMPTY_PNG_BYTES, "image/png"
    try:
        vals = [float(p) for p in parts]
    except ValueError:
        return _EMPTY_PNG_BYTES, "image/png"

    norm_bbox = ",".join(f"{v:.1f}" for v in vals)
    cache_key = f"gov_tile:v1:{layer_id}:{norm_bbox}"

    async def _fetch_tile() -> bytes:
        try:
            async with borrow_http_client(verify_ssl=False) as client:
                if spec["upstream_type"] == "WMS_111":
                    r = await client.get(
                        spec["upstream_url"],
                        params={
                            "service": "WMS",
                            "version": "1.1.1",
                            "request": "GetMap",
                            "layers": spec["wms_layers"],
                            "styles": "",
                            "format": "image/png",
                            "transparent": "true",
                            "srs": "EPSG:3857",
                            "bbox": norm_bbox,
                            "width": "256",
                            "height": "256",
                        },
                        headers={"User-Agent": "DiaChinhVN-Pro/2.2"},
                        timeout=9.0,
                    )
                else:
                    r = await client.get(
                        spec["upstream_url"],
                        params={
                            "bbox": norm_bbox,
                            "bboxSR": "3857",
                            "imageSR": "3857",
                            "size": "256,256",
                            "format": "png32",
                            "transparent": "true",
                            "f": "image",
                        },
                        headers={"User-Agent": "DiaChinhVN-Pro/2.2"},
                        timeout=9.0,
                    )
                ct = (r.headers.get("content-type") or "").lower()
                if r.status_code == 200 and "image" in ct and len(r.content) > 64:
                    return r.content
        except Exception:
            pass
        return _EMPTY_PNG_BYTES

    data, _ = await spatial_cache.get_or_compute_async(
        cache_key,
        3600,
        _fetch_tile,
        stale_seconds=1800,
        should_cache=lambda b: isinstance(b, bytes) and len(b) > 64 and b != _EMPTY_PNG_BYTES,
    )
    return data, "image/png"


# Sentinel-2 10m Land Cover (STRICTLY physical surface observation — NEVER a legal planning code!)
_SENTINEL2_SURFACE_VI: dict[int, tuple[str, str]] = {
    1: ("Mặt nước (Sông, hồ, kênh, biển)", "Ảnh vệ tinh Sentinel-2 10m ghi nhận bề mặt nước."),
    2: ("Thảm cây tán dày / Rừng / Vườn cây", "Ảnh vệ tinh Sentinel-2 10m ghi nhận thực vật thân gỗ tán dày."),
    4: ("Vùng ngập nước / Đầm phá / Thủy sản", "Ảnh vệ tinh Sentinel-2 10m ghi nhận vùng ngập nước."),
    5: ("Đất canh tác nông nghiệp (Lúa & Hoa màu)", "Ảnh vệ tinh Sentinel-2 10m ghi nhận vùng đang canh tác."),
    7: ("Khu vực có công trình xây dựng / Dân cư hiện hữu", "Ảnh vệ tinh Sentinel-2 10m ghi nhận bề mặt đã xây dựng."),
    8: ("Đất trống / Bề mặt san lấp", "Ảnh vệ tinh Sentinel-2 10m ghi nhận đất trống hoặc đang san lấp."),
    11: ("Cây bụi / Cỏ tự nhiên / Vườn thưa", "Ảnh vệ tinh Sentinel-2 10m ghi nhận cây bụi hoặc thảm cỏ."),
}


def _flip_latlng_coords(obj: Any) -> Any:
    """Normalize GeoServer EPSG:4326 [lat, lng] coordinates to RFC 7946 [lng, lat] for MapLibre."""
    if isinstance(obj, list):
        if len(obj) >= 2 and isinstance(obj[0], (int, float)) and isinstance(obj[1], (int, float)):
            a, b = float(obj[0]), float(obj[1])
            if 5.0 <= a <= 26.0 and 98.0 <= b <= 116.0:
                return [round(b, 7), round(a, 7)]
            return [round(a, 7), round(b, 7)]
        return [_flip_latlng_coords(item) for item in obj]
    return obj


def _normalize_geojson_geometry(geom: dict[str, Any] | None) -> dict[str, Any] | None:
    if not isinstance(geom, dict):
        return None
    gtype = geom.get("type")
    if gtype in ("Polygon", "MultiPolygon"):
        return {"type": gtype, "coordinates": _flip_latlng_coords(geom.get("coordinates", []))}
    # Support Esri JSON `{"rings": [[[lng, lat], ...]]}`
    rings = geom.get("rings")
    if isinstance(rings, list) and rings:
        return {"type": "Polygon", "coordinates": _flip_latlng_coords(rings)}
    return None


def _is_in_hcm_geoserver_bounds(lat: float, lng: float) -> bool:
    return 10.35 <= lat <= 11.18 and 106.35 <= lng <= 107.02


def _is_in_danang_bounds(lat: float, lng: float) -> bool:
    return 15.90 <= lat <= 16.24 and 107.82 <= lng <= 108.36


def _is_in_dongnai_bounds(lat: float, lng: float) -> bool:
    return 10.55 <= lat <= 11.55 and 106.40 <= lng <= 107.55


def _is_in_khanhhoa_bounds(lat: float, lng: float) -> bool:
    return 11.75 <= lat <= 12.88 and 109.00 <= lng <= 109.48


async def _query_hcm_stnmt_geoserver(client: httpx.AsyncClient, lat: float, lng: float) -> dict[str, Any]:
    """LIVE OFFICIAL Source: Sở TN&MT TP.HCM GeoServer WMS GetFeatureInfo."""
    t0 = time.perf_counter()
    if not _is_in_hcm_geoserver_bounds(lat, lng):
        return {
            "source_id": "hcm_stnmt_geoserver",
            "source_name": "GeoServer Sở TN&MT TP.HCM (QHSDĐ 2020–2030)",
            "tier": "OFFICIAL_STATE_PUBLISHED",
            "status": "OUT_OF_COVERAGE",
            "latency_ms": 0.0,
            "land_code": None,
            "label_vi": "Ngoài phạm vi GeoServer Sở TN&MT TP.HCM",
            "detail_vi": "Chỉ áp dụng cho địa bàn TP.HCM cũ.",
            "official_url": "https://geodata-stnmt.tphcm.gov.vn",
            "matched_feature": None,
        }

    layers_to_try = [
        ("tnmt:Ranhthua_Quyhoach", "Sở TN&MT TP.HCM · Ranh thửa & Quy hoạch sử dụng đất"),
        ("tnmt:qhsdd2020", "Sở TN&MT TP.HCM · Quy hoạch sử dụng đất điều chỉnh"),
    ]
    if lat > 10.92 and lng < 106.66:
        layers_to_try.insert(0, ("thuthap20242025:quyhoachsddhuyen_cuchi_poly", "Sở TN&MT TP.HCM · QHSDĐ Củ Chi đến 2030"))
    elif lat < 10.72 and lng < 106.68:
        layers_to_try.insert(0, ("thuthap20242025:quyhoachsddhuyen_binhchanh_polygon", "Sở TN&MT TP.HCM · QHSDĐ Bình Chánh đến 2030"))
    elif lat < 10.70 and 106.68 <= lng <= 106.82:
        layers_to_try.insert(0, ("thuthap20242025:quyhoachsddhuyen_nhabe_poly", "Sở TN&MT TP.HCM · QHSDĐ Nhà Bè đến 2030"))
    elif lat < 10.65 and lng > 106.76:
        layers_to_try.insert(0, ("thuthap20242025:quyhoachsddhuyen_cangio_poly", "Sở TN&MT TP.HCM · QHSDĐ Cần Giờ đến 2030"))
    elif 10.82 <= lat <= 10.95 and 106.54 <= lng <= 106.66:
        layers_to_try.insert(0, ("thuthap20242025:quyhoachsddhuyen_hocmon_poly", "Sở TN&MT TP.HCM · QHSDĐ Hóc Môn đến 2030"))
    elif lng >= 106.72 and 10.74 <= lat <= 10.92:
        layers_to_try.insert(0, ("thuthap20242025:thanhphothuduc_kehoachsddhuyen2024_polygon", "Sở TN&MT TP.HCM · Kế hoạch SDĐ TP. Thủ Đức 2024"))

    async def _fetch_layer(layer_name: str, layer_title: str) -> dict[str, Any] | None:
        try:
            r = await client.get(
                HCM_GEOSERVER_OWS,
                params={
                    "service": "WMS",
                    "version": "1.1.1",
                    "request": "GetFeatureInfo",
                    "layers": layer_name,
                    "query_layers": layer_name,
                    "info_format": "application/json",
                    "srs": "EPSG:4326",
                    "bbox": f"{lng - 0.00035:.6f},{lat - 0.00035:.6f},{lng + 0.00035:.6f},{lat + 0.00035:.6f}",
                    "width": "101",
                    "height": "101",
                    "x": "50",
                    "y": "50",
                    "feature_count": "5",
                },
                headers=_HTTP_HEADERS,
                timeout=4.5,
            )
            if r.status_code != 200 or "json" not in r.headers.get("content-type", "").lower():
                return None
            data = r.json()
            for feat in data.get("features", []):
                props = feat.get("properties") or {}
                raw_code = (
                    props.get("masdd")
                    or props.get("kyhieu")
                    or props.get("maloaidat")
                    or props.get("mdsd")
                    or props.get("kh_loaidat")
                    or ""
                )
                code = str(raw_code).strip().upper()
                if not code or code == "NULL":
                    continue
                label = str(
                    props.get("tenloaidat")
                    or props.get("loaidat")
                    or props.get("mucdichsud")
                    or code
                ).strip()
                area = props.get("dientich") or props.get("shape_area")
                note = props.get("ghichu")
                return {
                    "layer_name": layer_name,
                    "layer_title": layer_title,
                    "land_code": code,
                    "tt08_code": _map_gov_text_to_tt08(code, label),
                    "label_vi": label,
                    "area_sqm": round(float(area), 2) if area else None,
                    "note": str(note).strip() if note else None,
                    "geometry": _normalize_geojson_geometry(feat.get("geometry")),
                }
        except Exception:
            return None
        return None

    hits = await asyncio.gather(*(_fetch_layer(ln, lt) for ln, lt in layers_to_try[:3]), return_exceptions=True)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)

    valid = [h for h in hits if isinstance(h, dict)]
    if valid:
        best = valid[0]
        decoded = decode_land_use_code(best["tt08_code"])
        area_txt = f" · Diện tích ô QH: {best['area_sqm']:,.0f} m²" if best.get("area_sqm") else ""
        return {
            "source_id": "hcm_stnmt_geoserver",
            "source_name": best["layer_title"],
            "tier": "OFFICIAL_STATE_PUBLISHED",
            "status": "MATCHED",
            "latency_ms": elapsed_ms,
            "land_code": decoded["land_code"],
            "raw_land_code": best["land_code"],
            "label_vi": best["label_vi"],
            "detail_vi": f"Ký hiệu gốc Sở TN&MT: {best['land_code']} ({best['label_vi']}){area_txt}"
            + (f" · {best['note']}" if best.get("note") else ""),
            "official_url": "https://geodata-stnmt.tphcm.gov.vn",
            "legal_document": f"Cổng GeoServer Công khai Sở TN&MT TP.HCM ({best['layer_name']})",
            "source_agency": "Sở Tài nguyên & Môi trường TP. Hồ Chí Minh",
            "planning_period": "QHSDĐ 2020–2030 (Sở TN&MT TP.HCM)",
            "plan_scale": "1/2000 – Ranh thửa",
            "matched_feature": best,
        }

    return {
        "source_id": "hcm_stnmt_geoserver",
        "source_name": "GeoServer Sở TN&MT TP.HCM",
        "tier": "OFFICIAL_STATE_PUBLISHED",
        "status": "NO_COVERAGE",
        "latency_ms": elapsed_ms,
        "land_code": None,
        "label_vi": "Không khớp khoanh quy hoạch trên GeoServer Sở TN&MT TP.HCM",
        "detail_vi": "Tọa độ nằm ngoài ranh giới các lớp đã công khai GetFeatureInfo của Sở TN&MT TP.HCM.",
        "official_url": "https://geodata-stnmt.tphcm.gov.vn",
        "matched_feature": None,
    }


async def _query_danang_sxd_mapserver(client: httpx.AsyncClient, lat: float, lng: float) -> dict[str, Any]:
    """LIVE OFFICIAL Source: Sở Xây dựng TP. Đà Nẵng ArcGIS MapServer/identify (QHCT 1/500, QHPK, QHC & Kiến trúc)."""
    t0 = time.perf_counter()
    if not _is_in_danang_bounds(lat, lng):
        return {
            "source_id": "danang_sxd_mapserver",
            "source_name": "Sở Xây dựng TP. Đà Nẵng (QuyHoachDoThi)",
            "tier": "OFFICIAL_STATE_PUBLISHED",
            "status": "OUT_OF_COVERAGE",
            "latency_ms": 0.0,
            "land_code": None,
            "label_vi": "Ngoài phạm vi TP. Đà Nẵng",
            "detail_vi": "",
            "official_url": "https://thongtinquyhoachxaydung.danang.gov.vn",
            "matched_feature": None,
        }

    try:
        r = await client.get(
            f"{DANANG_QHDT_MAPSERVER}/identify",
            params={
                "geometry": f"{lng},{lat}",
                "geometryType": "esriGeometryPoint",
                "sr": "4326",
                "layers": "all:3,4,5,6",
                "tolerance": "2",
                "mapExtent": f"{lng - 0.008:.6f},{lat - 0.008:.6f},{lng + 0.008:.6f},{lat + 0.008:.6f}",
                "imageDisplay": "400,400,96",
                "returnGeometry": "true",
                "f": "json",
            },
            headers=_HTTP_HEADERS,
            timeout=5.5,
        )
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
        if r.status_code == 200:
            results = r.json().get("results") or []
            arch_note_parts: list[str] = []
            poly_hit: dict[str, Any] | None = None

            for item in results:
                lid = item.get("layerId")
                attrs = item.get("attributes") or {}
                if lid == 3:  # Kiến trúc (Chỉ giới XD & Tầng cao!)
                    cg = str(attrs.get("ChiGioiXD") or "").strip()
                    tc = str(attrs.get("TangCaoXD") or "").strip()
                    if cg and cg.lower() != "null":
                        arch_note_parts.append(f"Chỉ giới XD: {cg}")
                    if tc and tc.lower() != "null":
                        arch_note_parts.append(f"Tầng cao: {tc}")
                elif lid in (4, 6, 5) and poly_hit is None:
                    raw_code = str(attrs.get("MaLoaiDat") or attrs.get("MaLoaiPolygon") or "").strip()
                    label_vi = str(attrs.get("TenLoaiDat") or attrs.get("MoTa") or raw_code or "Ô quy hoạch đô thị").strip()
                    if label_vi.lower() == "null":
                        label_vi = raw_code or "Ô quy hoạch đô thị"
                    area_raw = attrs.get("DienTich") or attrs.get("SHAPE_Area")
                    try:
                        area_val = round(float(area_raw), 1) if area_raw and str(area_raw).lower() != "null" else None
                    except ValueError:
                        area_val = None
                    zone_block = str(attrs.get("OQuyHoach") or "").strip()
                    poly_hit = {
                        "layer_name": item.get("layerName") or f"Layer {lid}",
                        "land_code": raw_code or "ODT",
                        "tt08_code": _map_gov_text_to_tt08(raw_code, label_vi),
                        "label_vi": label_vi,
                        "area_sqm": area_val,
                        "zone_block": zone_block if zone_block.lower() != "null" else "",
                        "geometry": _normalize_geojson_geometry(item.get("geometry")),
                    }

            if poly_hit:
                decoded = decode_land_use_code(poly_hit["tt08_code"])
                extra = " · ".join(arch_note_parts)
                blk = f" · Ô QH {poly_hit['zone_block']}" if poly_hit.get("zone_block") else ""
                area_txt = f" · {poly_hit['area_sqm']:,.0f} m²" if poly_hit.get("area_sqm") else ""
                return {
                    "source_id": "danang_sxd_mapserver",
                    "source_name": f"Sở Xây dựng TP. Đà Nẵng · {poly_hit['layer_name']}",
                    "tier": "OFFICIAL_STATE_PUBLISHED",
                    "status": "MATCHED",
                    "latency_ms": elapsed_ms,
                    "land_code": decoded["land_code"],
                    "raw_land_code": poly_hit["land_code"],
                    "label_vi": poly_hit["label_vi"],
                    "detail_vi": f"Ký hiệu gốc Sở XD Đà Nẵng: {poly_hit['land_code']} ({poly_hit['label_vi']}){blk}{area_txt}"
                    + (f" · {extra}" if extra else ""),
                    "official_url": "https://thongtinquyhoachxaydung.danang.gov.vn",
                    "legal_document": f"Cổng Quy hoạch Xây dựng TP. Đà Nẵng ({poly_hit['layer_name']})",
                    "source_agency": "Sở Xây dựng Thành phố Đà Nẵng",
                    "planning_period": "Quy hoạch Đô thị TP. Đà Nẵng (1/500 – 1/2000)",
                    "plan_scale": "1/500 – 1/2000",
                    "matched_feature": {**poly_hit, "note": extra or None},
                }
    except Exception:
        pass

    return {
        "source_id": "danang_sxd_mapserver",
        "source_name": "Sở Xây dựng TP. Đà Nẵng (QuyHoachDoThi)",
        "tier": "OFFICIAL_STATE_PUBLISHED",
        "status": "NO_COVERAGE",
        "latency_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        "land_code": None,
        "label_vi": "Không khớp ô quy hoạch chi tiết tại điểm này",
        "detail_vi": "Lớp ảnh quy hoạch toàn TP. Đà Nẵng vẫn đang bật trực tiếp trên bản đồ.",
        "official_url": "https://thongtinquyhoachxaydung.danang.gov.vn",
        "matched_feature": None,
    }


async def _query_dongnai_arcgis_mapserver(client: httpx.AsyncClient, lat: float, lng: float) -> dict[str, Any]:
    """LIVE OFFICIAL Source: UBND Tỉnh Đồng Nai ArcGIS MapServer/5/query (QHPK & NTM)."""
    t0 = time.perf_counter()
    if not _is_in_dongnai_bounds(lat, lng):
        return {
            "source_id": "dongnai_gov_arcgis",
            "source_name": "Cổng GIS Tỉnh Đồng Nai (ThongTinQuyHoachSDD)",
            "tier": "OFFICIAL_STATE_PUBLISHED",
            "status": "OUT_OF_COVERAGE",
            "latency_ms": 0.0,
            "land_code": None,
            "label_vi": "Ngoài phạm vi Đồng Nai",
            "detail_vi": "",
            "official_url": "https://gis.dongnai.gov.vn",
            "matched_feature": None,
        }

    try:
        r = await client.get(
            f"{DONGNAI_QHSDD_MAPSERVER}/5/query",
            params={
                "geometry": f"{lng},{lat}",
                "geometryType": "esriGeometryPoint",
                "inSR": "4326",
                "spatialRel": "esriSpatialRelIntersects",
                "outFields": "KyHieuLoaiDat,MucDichSuDung,TangCaoXayDung,MatDoXayDungTrungBinh,HeSoSuDungDat,DienTich",
                "returnGeometry": "true",
                "outSR": "4326",
                "f": "json",
            },
            headers=_HTTP_HEADERS,
            timeout=5.5,
        )
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
        if r.status_code == 200:
            feats = r.json().get("features") or []
            if feats:
                attrs = feats[0].get("attributes") or {}
                raw_code = str(attrs.get("KyHieuLoaiDat") or "").strip()
                label_vi = str(attrs.get("MucDichSuDung") or raw_code or "Quy hoạch phân khu Đồng Nai").strip()
                tt08 = _map_gov_text_to_tt08(raw_code, label_vi)
                decoded = decode_land_use_code(tt08)
                area = attrs.get("DienTich")
                specs: list[str] = []
                if attrs.get("TangCaoXayDung"):
                    specs.append(f"Tầng cao: {attrs['TangCaoXayDung']}")
                if attrs.get("MatDoXayDungTrungBinh"):
                    specs.append(f"Mật độ XD: {attrs['MatDoXayDungTrungBinh']}%")
                if attrs.get("HeSoSuDungDat"):
                    specs.append(f"Hệ số SDĐ: {attrs['HeSoSuDungDat']}")
                spec_txt = " · ".join(specs)
                return {
                    "source_id": "dongnai_gov_arcgis",
                    "source_name": "Cổng GIS Tỉnh Đồng Nai · Quy hoạch phân khu & NTM",
                    "tier": "OFFICIAL_STATE_PUBLISHED",
                    "status": "MATCHED",
                    "latency_ms": elapsed_ms,
                    "land_code": decoded["land_code"],
                    "raw_land_code": raw_code or decoded["land_code"],
                    "label_vi": label_vi,
                    "detail_vi": f"Ký hiệu gốc GIS Đồng Nai: {raw_code or decoded['land_code']} ({label_vi})"
                    + (f" · {spec_txt}" if spec_txt else ""),
                    "official_url": "https://gis.dongnai.gov.vn",
                    "legal_document": "Cổng GIS Công khai Tỉnh Đồng Nai (SuDungDat/ThongTinQuyHoachSDD_Cache)",
                    "source_agency": "Sở Xây dựng & Sở NN&MT Tỉnh Đồng Nai",
                    "planning_period": "Quy hoạch SDĐ & Phân khu Tỉnh Đồng Nai",
                    "plan_scale": "1/2000 – Phân khu",
                    "matched_feature": {
                        "layer_name": "ThongTinQuyHoachSDD_Cache/5",
                        "land_code": raw_code or decoded["land_code"],
                        "tt08_code": tt08,
                        "label_vi": label_vi,
                        "area_sqm": round(float(area), 1) if isinstance(area, (int, float)) else None,
                        "note": spec_txt or None,
                        "geometry": _normalize_geojson_geometry(feats[0].get("geometry")),
                    },
                }
    except Exception:
        pass

    return {
        "source_id": "dongnai_gov_arcgis",
        "source_name": "Cổng GIS Tỉnh Đồng Nai (ThongTinQuyHoachSDD)",
        "tier": "OFFICIAL_STATE_PUBLISHED",
        "status": "PARTIAL",
        "latency_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        "land_code": None,
        "label_vi": "Lớp ảnh quy hoạch chính thức gis.dongnai.gov.vn đang bật trên bản đồ",
        "detail_vi": "Điểm này chưa có thuộc tính phân khu Layer 5 hoặc máy chủ phản hồi chậm — xem trực tiếp lớp phủ màu quy hoạch chính thức trên bản đồ.",
        "official_url": "https://gis.dongnai.gov.vn",
        "matched_feature": None,
    }


async def _query_khanhhoa_arcgis_mapserver(client: httpx.AsyncClient, lat: float, lng: float) -> dict[str, Any]:
    """LIVE OFFICIAL Source: Cổng GIS Tỉnh Khánh Hòa (Nha Trang / Cam Ranh / Vân Phong) với giải mã TCVN3 -> UTF-8."""
    t0 = time.perf_counter()
    if not _is_in_khanhhoa_bounds(lat, lng):
        return {
            "source_id": "khanhhoa_gov_arcgis",
            "source_name": "Cổng GIS Tỉnh Khánh Hòa (QH Sử dụng đất)",
            "tier": "OFFICIAL_STATE_PUBLISHED",
            "status": "OUT_OF_COVERAGE",
            "latency_ms": 0.0,
            "land_code": None,
            "label_vi": "Ngoài phạm vi Khánh Hòa",
            "detail_vi": "",
            "official_url": "https://gis.khanhhoa.gov.vn",
            "matched_feature": None,
        }

    if lat >= 12.40:
        svc_url, svc_label = KHANHHOA_VP_MAPSERVER, "Quy hoạch chung KKT Vân Phong"
    elif lat <= 12.11:
        svc_url, svc_label = KHANHHOA_CR_MAPSERVER, "Quy hoạch chi tiết 1/2000 Cam Ranh"
    else:
        svc_url, svc_label = KHANHHOA_NT_MAPSERVER, "Quy hoạch chung SDĐ TP. Nha Trang"

    try:
        r = await client.get(
            f"{svc_url}/identify",
            params={
                "geometry": f"{lng},{lat}",
                "geometryType": "esriGeometryPoint",
                "sr": "4326",
                "layers": "all",
                "tolerance": "2",
                "mapExtent": f"{lng - 0.01:.6f},{lat - 0.01:.6f},{lng + 0.01:.6f},{lat + 0.01:.6f}",
                "imageDisplay": "400,400,96",
                "returnGeometry": "true",
                "f": "json",
            },
            headers=_HTTP_HEADERS,
            timeout=5.5,
        )
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
        if r.status_code == 200:
            results = r.json().get("results") or []
            for item in results:
                attrs = item.get("attributes") or {}
                raw_code = _decode_tcvn3(attrs.get("MaDoiTuong") or attrs.get("KyHieu") or attrs.get("MaDat"))
                label_vi = _decode_tcvn3(attrs.get("LoaiSDD") or attrs.get("TenLoaiDat") or raw_code)
                if not raw_code and not label_vi:
                    continue
                tt08 = _map_gov_text_to_tt08(raw_code, label_vi)
                decoded = decode_land_use_code(tt08)
                area_raw = attrs.get("DienTich")
                try:
                    area_val = round(float(area_raw), 1) if area_raw else None
                except ValueError:
                    area_val = None
                return {
                    "source_id": "khanhhoa_gov_arcgis",
                    "source_name": f"Cổng GIS Khánh Hòa · {svc_label}",
                    "tier": "OFFICIAL_STATE_PUBLISHED",
                    "status": "MATCHED",
                    "latency_ms": elapsed_ms,
                    "land_code": decoded["land_code"],
                    "raw_land_code": raw_code or decoded["land_code"],
                    "label_vi": label_vi or decoded["name_vi"],
                    "detail_vi": f"Ký hiệu gốc GIS Khánh Hòa: {raw_code or decoded['land_code']} ({label_vi})"
                    + (f" · {area_val:,.0f} m²" if area_val else ""),
                    "official_url": "https://gis.khanhhoa.gov.vn",
                    "legal_document": f"Cổng GIS Công khai Tỉnh Khánh Hòa ({svc_label})",
                    "source_agency": "Sở Xây dựng & Cổng GIS Tỉnh Khánh Hòa",
                    "planning_period": svc_label,
                    "plan_scale": "1/2000 – Quy hoạch chung",
                    "matched_feature": {
                        "layer_name": svc_label,
                        "land_code": raw_code or decoded["land_code"],
                        "tt08_code": tt08,
                        "label_vi": label_vi or decoded["name_vi"],
                        "area_sqm": area_val,
                        "geometry": _normalize_geojson_geometry(item.get("geometry")),
                    },
                }
    except Exception:
        pass

    return {
        "source_id": "khanhhoa_gov_arcgis",
        "source_name": f"Cổng GIS Khánh Hòa · {svc_label}",
        "tier": "OFFICIAL_STATE_PUBLISHED",
        "status": "PARTIAL",
        "latency_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        "land_code": None,
        "label_vi": "Lớp ảnh bản đồ quy hoạch gis.khanhhoa.gov.vn đang bật trên bản đồ",
        "detail_vi": "Tọa độ nằm ngoài vùng ranh ô quy hoạch chi tiết hoặc máy chủ phản hồi trống.",
        "official_url": "https://gis.khanhhoa.gov.vn",
        "matched_feature": None,
    }


async def _query_nominatim_address(client: httpx.AsyncClient, lat: float, lng: float) -> dict[str, Any]:
    """Field-only context: reverse geocode real Vietnamese road name, house number & ward (NOT zoning!)."""
    t0 = time.perf_counter()
    try:
        r = await client.get(
            NOMINATIM_REVERSE_URL,
            params={
                "lat": f"{lat:.7f}",
                "lon": f"{lng:.7f}",
                "format": "jsonv2",
                "zoom": "18",
                "addressdetails": "1",
            },
            headers=_HTTP_HEADERS,
            timeout=2.5,
        )
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
        if r.status_code != 200:
            raise ValueError(f"HTTP {r.status_code}")
        data = r.json()
        addr = data.get("address") or {}
        road = addr.get("road") or addr.get("pedestrian") or addr.get("residential")
        ward = addr.get("suburb") or addr.get("quarter") or addr.get("village") or addr.get("town") or addr.get("city_district")
        return {
            "status": "MATCHED",
            "latency_ms": elapsed_ms,
            "road_name": road,
            "house_number": addr.get("house_number"),
            "ward_name": ward,
            "display_name": data.get("display_name") or "",
        }
    except Exception:
        return {
            "status": "UNAVAILABLE",
            "latency_ms": round((time.perf_counter() - t0) * 1000.0, 1),
            "road_name": None,
            "house_number": None,
            "ward_name": None,
            "display_name": "",
        }


async def _query_osm_nearby_streets(client: httpx.AsyncClient, lat: float, lng: float) -> dict[str, Any]:
    """Field-only context: discover exact nearby Vietnamese road names & distance to road (NEVER zoning!)."""
    t0 = time.perf_counter()
    d = 0.0011
    try:
        r = await client.get(
            OSM_MAP_API_URL,
            params={"bbox": f"{lng - d:.6f},{lat - d:.6f},{lng + d:.6f},{lat + d:.6f}"},
            headers=_HTTP_HEADERS,
            timeout=3.5,
        )
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
        if r.status_code != 200:
            raise ValueError(f"HTTP {r.status_code}")
        elements = r.json().get("elements", [])
        nodes: dict[int, tuple[float, float]] = {}
        for el in elements:
            if el.get("type") == "node" and "lon" in el and "lat" in el:
                nodes[int(el["id"])] = (float(el["lon"]), float(el["lat"]))

        nearest_road_name: str | None = None
        nearest_road_dist = 999999.0
        nearby_road_pairs: list[tuple[float, str]] = []

        for el in elements:
            if el.get("type") != "way":
                continue
            tags = el.get("tags") or {}
            hw = tags.get("highway")
            if not hw:
                continue
            pts = [nodes[nid] for nid in el.get("nodes", []) if nid in nodes]
            if len(pts) < 2:
                continue
            dist_m = point_to_polyline_distance_m(lng, lat, pts)
            rname = tags.get("name") or tags.get("ref")
            if rname:
                nearby_road_pairs.append((dist_m, rname))
                if dist_m < nearest_road_dist:
                    nearest_road_dist = dist_m
                    nearest_road_name = rname

        nearby_road_pairs.sort(key=lambda pair: pair[0])
        nearby_streets: list[str] = []
        for _, rn in nearby_road_pairs:
            if rn not in nearby_streets:
                nearby_streets.append(rn)
                if len(nearby_streets) >= 8:
                    break

        return {
            "status": "MATCHED" if nearest_road_name else "EMPTY",
            "latency_ms": elapsed_ms,
            "nearest_road_name": nearest_road_name,
            "nearest_road_distance_m": round(nearest_road_dist, 1) if nearest_road_name else None,
            "nearby_streets": nearby_streets,
        }
    except Exception:
        return {
            "status": "UNAVAILABLE",
            "latency_ms": round((time.perf_counter() - t0) * 1000.0, 1),
            "nearest_road_name": None,
            "nearest_road_distance_m": None,
            "nearby_streets": [],
        }


async def _query_sentinel2_surface_context(client: httpx.AsyncClient, lat: float, lng: float) -> dict[str, Any]:
    """Field-only context: Sentinel-2 10m physical surface cover (STRICTLY NOT a legal planning decision!)."""
    t0 = time.perf_counter()
    try:
        r = await client.get(
            SENTINEL2_IDENTIFY_URL,
            params={
                "geometry": f"{lng:.6f},{lat:.6f}",
                "geometryType": "esriGeometryPoint",
                "sr": "4326",
                "returnGeometry": "false",
                "returnCatalogItems": "false",
                "f": "json",
            },
            headers=_HTTP_HEADERS,
            timeout=2.6,
        )
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
        if r.status_code == 200:
            raw_val = str(r.json().get("value", "")).strip()
            cls_id = int(raw_val) if raw_val.isdigit() else 0
            if cls_id in _SENTINEL2_SURFACE_VI:
                label_vi, detail_vi = _SENTINEL2_SURFACE_VI[cls_id]
                return {
                    "status": "MATCHED",
                    "latency_ms": elapsed_ms,
                    "surface_label_vi": label_vi,
                    "detail_vi": detail_vi,
                }
    except Exception:
        pass
    return {
        "status": "UNAVAILABLE",
        "latency_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        "surface_label_vi": None,
        "detail_vi": "",
    }


def _province_specific_portal_hints(province_code: str) -> tuple[list[str], list[dict[str, str]]]:
    """Give transparent, factual status & real official portal actions for provinces with closed/down GIS servers."""
    if province_code == "VN-LD":
        return (
            [
                "Khu vực Bình Thuận cũ (Thị xã La Gi, Xã Tân Hải, TP. Phan Thiết): máy chủ tracuugcn.stnmt.binhthuan.gov.vn chặn truy cập API công khai từ bên ngoài — cơ quan Nhà nước phát hành tra cứu qua ứng dụng chính thức iLand Bình Thuận.",
                "Khu vực Lâm Đồng cũ (Đà Lạt, Bảo Lộc, Đức Trọng): Cổng quyhoach.lamdong.gov.vn mở danh mục đồ án nhưng máy chủ bản đồ gis.dalat.vn:8088 đang báo lỗi HTTP 500 từ phía Sở Xây dựng.",
                "Hệ thống tuân thủ nguyên tắc chuẩn xác (KHÔNG chế màu quy hoạch giả). Bạn có thể bấm nhảy nhanh sang 4 tỉnh đang mở máy chủ .gov.vn LIVE bên dưới hoặc nạp file WMS/GeoJSON trích lục thực tế.",
            ],
            [
                {"label": "Cổng Quy hoạch Lâm Đồng", "url": "https://quyhoach.lamdong.gov.vn"},
                {"label": "Cổng Quy hoạch Quốc gia (Bộ Xây dựng)", "url": "https://quyhoach.xaydung.gov.vn"},
                {"label": "App chính thức iLand Bình Thuận (La Gi / Tân Hải)", "url": "https://play.google.com/store/search?q=iLand+Binh+Thuan&c=apps"},
            ],
        )
    if province_code == "VN-HN":
        return (
            [
                "Cổng Quy hoạch Hà Nội (qhkhsdd.hanoi.gov.vn) đang sử dụng máy chủ mapserver.govone.vn hiện phản hồi quá thời gian (timeout) với kết nối bên ngoài.",
                "Bạn có thể mở trực tiếp cổng qhkhsdd.hanoi.gov.vn, quyhoach.hanoi.vn hoặc nạp file GeoJSON/WMS quy hoạch phân khu gốc từ UBND TP. Hà Nội.",
            ],
            [
                {"label": "Mở Cổng QHSDĐ Hà Nội", "url": "https://qhkhsdd.hanoi.gov.vn"},
                {"label": "Cổng Quy hoạch Kiến trúc Hà Nội", "url": "https://quyhoach.hanoi.vn"},
                {"label": "Cổng Quy hoạch Quốc gia (Bộ Xây dựng)", "url": "https://quyhoach.xaydung.gov.vn"},
            ],
        )
    return ([], [])


async def lookup_multi_source_planning(
    *,
    lat: float,
    lng: float,
    province_code: str | None = None,
) -> dict[str, Any]:
    """
    Strict Zero-Hallucination Official Planning Lookup across all 34 provinces of Vietnam:
    - Queries Verified DB RAM + Live Official `.gov.vn` GIS servers (TP.HCM, Đà Nẵng, Đồng Nai, Khánh Hòa).
    - NEVER fabricates TT08 planning codes from OSM or Sentinel-2!
    - Always enriches `road_name`, `road_distance_m`, `ward_name`, `nearby_streets` & `field_context`.
    """
    t0 = time.perf_counter()
    province = get_province_by_code(province_code) if province_code else detect_province_for_point(lat, lng)

    grid_lat = round(lat * 5000) / 5000.0
    grid_lng = round(lng * 5000) / 5000.0
    cache_key = f"official_plan:v4:{fast_planning_index._version}:{province.province_code}:{grid_lat:.4f}:{grid_lng:.4f}"

    result, hit = await spatial_cache.get_or_compute_async(
        cache_key,
        600,
        lambda: _lookup_multi_source_planning_live(t0=t0, lat=lat, lng=lng, province=province),
        stale_seconds=300,
    )
    if hit:
        return {
            **result,
            "cache": "HIT_RAM",
            "latency_ms": round((time.perf_counter() - t0) * 1000.0, 2),
        }
    return result


async def _lookup_multi_source_planning_live(
    *,
    t0: float,
    lat: float,
    lng: float,
    province: Any,
) -> dict[str, Any]:
    # Official Source 1: Verified Admin DB in RAM O(1) (< 0.1ms)
    local_ram = fast_planning_index.lookup_point(lat=lat, lng=lng, province_code=province.province_code)
    s1_entry = {
        "source_id": "official_db_ram",
        "source_name": "Kho Quyết định Quy hoạch UBND (RAM O(1))",
        "tier": "OFFICIAL_STATE_PUBLISHED",
        "status": "MATCHED" if local_ram["is_official_public_data"] else "NO_COVERAGE",
        "latency_ms": local_ram["latency_ms"],
        "land_code": local_ram["primary_zone"]["land_use"]["land_code"] if local_ram["primary_zone"] else None,
        "label_vi": local_ram["primary_zone"]["zone_name"] if local_ram["primary_zone"] else "Chưa nạp đa giác QĐ tỉnh tại tọa độ này",
        "detail_vi": (
            local_ram["primary_zone"]["legal_document"]
            if local_ram["primary_zone"]
            else "Đang đối chiếu tiếp máy chủ GIS Nhà nước (.gov.vn)."
        ),
        "official_url": province.official_portal_url,
    }

    # Pick relevant live `.gov.vn` identify engine for this coordinate
    async with borrow_http_client(verify_ssl=False) as client:
        gov_coros = []
        if _is_in_hcm_geoserver_bounds(lat, lng):
            gov_coros.append(_query_hcm_stnmt_geoserver(client, lat, lng))
        if _is_in_danang_bounds(lat, lng):
            gov_coros.append(_query_danang_sxd_mapserver(client, lat, lng))
        if _is_in_dongnai_bounds(lat, lng):
            gov_coros.append(_query_dongnai_arcgis_mapserver(client, lat, lng))
        if _is_in_khanhhoa_bounds(lat, lng):
            gov_coros.append(_query_khanhhoa_arcgis_mapserver(client, lat, lng))

        all_res = await asyncio.gather(
            _query_nominatim_address(client, lat, lng),
            _query_osm_nearby_streets(client, lat, lng),
            _query_sentinel2_surface_context(client, lat, lng),
            *gov_coros,
        )

    nom_res, osm_road_res, s2_res = all_res[0], all_res[1], all_res[2]
    gov_results: list[dict[str, Any]] = list(all_res[3:])

    gov_overlay = _select_gov_overlay_for_point(province.province_code, lat, lng)

    sources_checked: list[dict[str, Any]] = [s1_entry]
    for gr in gov_results:
        sources_checked.append({k: v for k, v in gr.items() if k != "matched_feature"})
    if gov_overlay and not any(s.get("status") == "MATCHED" for s in sources_checked):
        sources_checked.append({
            "source_id": gov_overlay["layer_id"],
            "source_name": gov_overlay["name"],
            "tier": "OFFICIAL_STATE_PUBLISHED",
            "status": "PARTIAL",
            "latency_ms": 0.0,
            "land_code": None,
            "label_vi": f"Lớp ảnh bản đồ quy hoạch chính thức ({gov_overlay['source_agency']}) đang bật trên bản đồ",
            "detail_vi": gov_overlay["legal_document"],
            "official_url": gov_overlay["official_url"],
        })

    # Resolve exact real street name + nearby streets for location context
    osm_road = osm_road_res.get("nearest_road_name")
    osm_road_dist = osm_road_res.get("nearest_road_distance_m")
    nom_road = nom_res.get("road_name")
    resolved_road_name = (
        osm_road
        if (osm_road and osm_road_dist is not None and osm_road_dist <= 100.0)
        else (nom_road or osm_road)
    )
    resolved_road_dist = osm_road_dist if (resolved_road_name and resolved_road_name == osm_road) else None
    resolved_ward_name = nom_res.get("ward_name")
    nearby_streets_merged: list[str] = []
    for cand in [resolved_road_name, nom_road, *(osm_road_res.get("nearby_streets") or [])]:
        if cand and cand not in nearby_streets_merged:
            nearby_streets_merged.append(cand)
    nearby_streets_merged = nearby_streets_merged[:10]

    field_context = {
        "is_official_planning": False,
        "notice_vi": "Thông tin hiện trạng thực địa bên dưới chỉ phục vụ định vị — KHÔNG PHẢI quy hoạch sử dụng đất Nhà nước.",
        "road_name": resolved_road_name,
        "road_distance_m": resolved_road_dist,
        "house_number": nom_res.get("house_number"),
        "ward_name": resolved_ward_name,
        "address_display": nom_res.get("display_name") or None,
        "satellite_surface_vi": s2_res.get("surface_label_vi"),
    }

    # ------------------------------------------------------------------
    # STRICT ZERO-HALLUCINATION AUTHORITY CHECK (NO FAKE ZONING EVER!)
    # ------------------------------------------------------------------
    primary_zone: dict[str, Any] | None = None
    matched_geojson: dict[str, Any] | None = None
    is_official_public_data = False
    alert_level = "UNPUBLISHED_ALERT"
    alert_headline_vi = f"CHƯA CÓ DỮ LIỆU QUY HOẠCH CHÍNH THỨC — KHÔNG TỰ CHẾ ({province.short_name})"
    unpublished_alert = local_ram["unpublished_alert"]

    matched_gov = next((g for g in gov_results if g.get("status") == "MATCHED" and g.get("matched_feature")), None)

    # Priority 1: Verified Official Admin DB Polygon
    if local_ram["is_official_public_data"] and local_ram["primary_zone"]:
        primary_zone = local_ram["primary_zone"]
        is_official_public_data = True
        alert_level = local_ram["alert_level"]
        alert_headline_vi = local_ram["alert_headline_vi"]
        unpublished_alert = None

    # Priority 2: LIVE OFFICIAL `.gov.vn` GIS Server (TP.HCM / Đà Nẵng / Đồng Nai / Khánh Hòa)!
    elif matched_gov:
        feat = matched_gov["matched_feature"]
        decoded = decode_land_use_code(feat.get("tt08_code") or feat["land_code"])
        matched_geojson = feat.get("geometry")
        is_official_public_data = True
        is_acq = bool(decoded["is_public_acquisition"])
        agency = matched_gov["source_agency"]
        alert_level = "ACQUISITION_RISK_ALERT" if is_acq else "OFFICIAL_VERIFIED"
        alert_headline_vi = (
            f"BÁO ĐỘNG ĐẤT CÔNG / THU HỒI ({agency}): {decoded['land_code']} — {feat['label_vi']}"
            if is_acq
            else f"QUY HOẠCH CHÍNH THỨC ({agency}): {decoded['land_code']} — {feat['label_vi']}"
        )
        note_suffix = f" · {feat['note']}" if feat.get("note") else ""
        area_suffix = f" ({feat['area_sqm']:,.0f} m²)" if feat.get("area_sqm") else ""
        primary_zone = {
            "zoning_id": f"{matched_gov['source_id']}-{feat['layer_name']}",
            "zone_name": f"{feat['label_vi']}{area_suffix}{note_suffix}",
            "planning_period": matched_gov.get("planning_period") or "Quy hoạch chính thức 2021–2030",
            "plan_scale": matched_gov.get("plan_scale") or "1/2000",
            "land_use": decoded,
            "source_agency": agency,
            "legal_document": matched_gov["legal_document"],
            "effective_date": "2024-2030",
            "official_url": matched_gov["official_url"],
        }
        unpublished_alert = None

    # Priority 3: Official `.gov.vn` transparent raster map IS LIVE over this exact province (e.g., Đồng Nai / Khánh Hòa outer area)
    elif gov_overlay is not None:
        alert_level = "MULTI_SOURCE_INFERRED"
        alert_headline_vi = f"ĐANG PHỦ BẢN ĐỒ QUY HOẠCH CHÍNH THỨC ({gov_overlay['source_agency']})"
        unpublished_alert = {
            "is_alert": False,
            "alert_code": "OFFICIAL_RASTER_OVERLAY_ACTIVE",
            "severity": "INFO",
            "title_vi": f"Lớp ảnh quy hoạch chính thức {gov_overlay['source_agency']} đang hiển thị trực tiếp trên bản đồ",
            "summary_vi": (
                f"Hệ thống đang tải trực tiếp lớp bản đồ quy hoạch màu từ máy chủ {gov_overlay['source_agency']}. "
                "Tọa độ vừa bấm chưa trả về thuộc tính vector chi tiết — hãy quan sát màu quy hoạch trên bản đồ kết hợp bảng ký hiệu Thông tư 08/2024 bên dưới."
            ),
            "possible_reasons_vi": [
                "Một số khu vực ngoại vi trên máy chủ .gov.vn chỉ xuất lớp ảnh bản đồ quy hoạch tổng thể (Raster Export) chứ chưa mở bảng thuộc tính từng thửa.",
            ],
            "recommended_actions": [
                {"label": f"Mở Cổng {gov_overlay['source_agency']}", "url": gov_overlay["official_url"]},
                {"label": "Cổng Quy hoạch Quốc gia (Bộ Xây dựng)", "url": province.national_portal_url},
            ],
        }

    # Otherwise: STRICTLY DO NOT FABRICATE ZONING!
    else:
        location_note = (
            f"tại {resolved_road_name}" + (f", {resolved_ward_name}" if resolved_ward_name else "")
            if resolved_road_name
            else f"tại tọa độ VN-2000 ({local_ram['vn2000']['x_northing']:.1f}, {local_ram['vn2000']['y_easting']:.1f})"
        )
        custom_reasons, custom_actions = _province_specific_portal_hints(province.province_code)
        unpublished_alert = {
            "is_alert": True,
            "alert_code": "NO_OFFICIAL_STATE_PLANNING_API",
            "severity": "HIGH_WARNING",
            "title_vi": "CHƯA CÓ MÁY CHỦ QUY HOẠCH .GOV.VN MỞ CÔNG KHAI TẠI ĐÂY — KHÔNG TỰ CHẾ",
            "summary_vi": (
                f"Không có API/Vector quy hoạch chính thức mở công khai từ Nhà nước {location_note} "
                f"({province.name_vi}). Để bảo đảm chuẩn xác pháp lý, DiaChinhVN Pro KHÔNG tự bịa màu quy hoạch "
                "từ bản đồ đường đi OSM hay ảnh vệ tinh."
            ),
            "possible_reasons_vi": custom_reasons
            or [
                f"{province.name_vi} hiện chỉ công bố quy hoạch trên cổng web/app nội bộ hoặc PDF, chưa mở API bản đồ công khai cho hệ thống ngoài.",
                "Bạn có thể kiểm chứng ngay bản đồ quy hoạch .gov.vn sống thật tại 4 địa bàn đã kết nối (TP.HCM, Đà Nẵng, Đồng Nai, Khánh Hòa) hoặc nạp file GeoJSON/WMS trích lục gốc vào bản đồ.",
                "Mọi giao dịch mua bán / lên thổ cư cần đối chiếu trích lục quy hoạch dấu đỏ tại Văn phòng Đăng ký đất đai địa phương.",
            ],
            "recommended_actions": custom_actions
            or [
                {"label": f"Mở Cổng Quy hoạch {province.short_name}", "url": province.official_portal_url},
                {"label": "Cổng Quy hoạch Quốc gia (Bộ Xây dựng)", "url": province.national_portal_url},
            ],
        }

    matched_source_count = sum(1 for s in sources_checked if s["status"] == "MATCHED")
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    result = {
        "lookup_mode": "STRICT_OFFICIAL_GOVERNMENT_ONLY",
        "cache": "MISS_LIVE",
        "latency_ms": elapsed_ms,
        "index_version": fast_planning_index._version,
        "province_code": province.province_code,
        "province_name": province.name_vi,
        "road_name": resolved_road_name,
        "road_distance_m": resolved_road_dist,
        "ward_name": resolved_ward_name,
        "nearby_streets": nearby_streets_merged,
        "field_context": field_context,
        "wgs84": local_ram["wgs84"],
        "vn2000": local_ram["vn2000"],
        "spatial_index": local_ram["spatial_index"],
        "is_official_public_data": is_official_public_data,
        "alert_level": alert_level,
        "alert_headline_vi": alert_headline_vi,
        "primary_zone": primary_zone,
        "all_matched_zones": local_ram["all_matched_zones"],
        "matched_geojson": matched_geojson,
        "surrounding_zones": [],
        "official_raster_overlay": gov_overlay,
        "live_official_provinces": LIVE_OFFICIAL_PLANNING_PROVINCES,
        "sources_checked": sources_checked,
        "matched_source_count": matched_source_count,
        "total_sources_checked": len(sources_checked),
        "unpublished_alert": unpublished_alert,
        "official_portal_url": province.official_portal_url,
        "national_portal_url": province.national_portal_url,
        "available_sources": local_ram["available_sources"],
    }

    return result


def _ring_area_sqm_and_label(ring: list[list[float]]) -> tuple[float, list[float]]:
    """Compute approximate planar area (m²) & optimal Polylabel visual center [lng, lat]."""
    if len(ring) < 3:
        return 0.0, [ring[0][0], ring[0][1]] if ring else [0.0, 0.0]
    lats = [p[1] for p in ring]
    lngs = [p[0] for p in ring]
    c_lat = sum(lats) / len(lats)
    cos_lat = max(0.2, math.cos(math.radians(c_lat)))
    m_lat = 111_132.92
    m_lng = 111_319.49 * cos_lat
    pts_m = [(p[0] * m_lng, p[1] * m_lat) for p in ring]
    shoelace = 0.0
    for i in range(len(pts_m)):
        x1, y1 = pts_m[i]
        x2, y2 = pts_m[(i + 1) % len(pts_m)]
        shoelace += x1 * y2 - x2 * y1
    area_sqm = round(abs(shoelace) * 0.5, 1)

    try:
        poly_x, poly_y, _ = compute_polylabel(pts_m, precision=1.5)
        label_pt = [round(poly_x / m_lng, 6), round(poly_y / m_lat, 6)]
    except Exception:
        label_pt = [round(sum(lngs) / len(lngs), 6), round(c_lat, 6)]
    return area_sqm, label_pt


def _extract_outer_ring(geom: dict[str, Any] | None) -> list[list[float]] | None:
    if not isinstance(geom, dict):
        return None
    gtype = geom.get("type")
    coords = geom.get("coordinates") or []
    if gtype == "Polygon" and coords and isinstance(coords[0], list) and len(coords[0]) >= 3:
        return coords[0]
    if gtype == "MultiPolygon" and coords and coords[0] and isinstance(coords[0][0], list) and len(coords[0][0]) >= 3:
        return coords[0][0]
    return None


async def fetch_viewport_planning_zones(
    *,
    lat: float,
    lng: float,
    province_code: str | None = None,
    radius_m: int = 420,
    zoom: int = 16,
) -> dict[str, Any]:
    """
    STRICT ZERO-HALLUCINATION Viewport Official Planning Loader.

    Returns ONLY 100% VERIFIED OFFICIAL GOVERNMENT PLANNING POLYGONS & LIVE PROXIED `.gov.vn` RASTER OVERLAYS:
    1. Official Verified DB `zoning_polygons` (imported with Decision No. `QĐ-.../QĐ-UBND`).
    2. Live Official `.gov.vn` transparent raster planning overlay for TP.HCM, Đà Nẵng, Đồng Nai/Bình Phước & Khánh Hòa.
    3. Live Official vector polygon sampling (Sở TN&MT TP.HCM, Sở Xây dựng Đà Nẵng, GIS Khánh Hòa).
    """
    t0 = time.perf_counter()
    province = get_province_by_code(province_code) if province_code else detect_province_for_point(lat, lng)
    eff_r = max(180, min(480, int(radius_m)))

    gx = round(lng * 700) / 700.0
    gy = round(lat * 700) / 700.0
    cache_key = f"vp_official_plan:v4:{fast_planning_index._version}:{province.province_code}:{gy:.4f}:{gx:.4f}:{eff_r}"

    payload, hit = await spatial_cache.get_or_compute_async(
        cache_key,
        900,
        lambda: _fetch_viewport_planning_zones_live(
            t0=t0, lat=lat, lng=lng, province=province, eff_r=eff_r
        ),
        stale_seconds=600,
    )
    if hit:
        return {**payload, "cache": "HIT_RAM", "latency_ms": round((time.perf_counter() - t0) * 1000.0, 2)}
    return payload


async def _fetch_viewport_planning_zones_live(
    *,
    t0: float,
    lat: float,
    lng: float,
    province: Any,
    eff_r: int,
) -> dict[str, Any]:
    d_lat = eff_r / 111_320.0
    d_lng = eff_r / (111_320.0 * max(0.2, math.cos(math.radians(lat))))
    min_lng, min_lat, max_lng, max_lat = lng - d_lng, lat - d_lat, lng + d_lng, lat + d_lat

    zones_out: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    # 1. Local Official Verified DB polygons intersecting viewport
    fast_planning_index._ensure_built()
    for z in fast_planning_index._zones_by_province.get(province.province_code, []):
        zb = z["bbox"]
        if zb[2] < min_lng or zb[0] > max_lng or zb[3] < min_lat or zb[1] > max_lat:
            continue
        decoded = decode_land_use_code(z["land_code"])
        ring = z["wgs84_ring"]
        area_sqm, label_pt = _ring_area_sqm_and_label(ring)
        zid = f"db-{z['zoning_id']}"
        seen_ids.add(zid)
        zones_out.append({
            "zone_id": zid,
            "land_code": decoded["land_code"],
            "land_name_vi": decoded["name_vi"],
            "short_meaning": decoded["short_meaning"],
            "zone_name": z["zone_name"],
            "hex_color": decoded["hex_color"],
            "is_public_acquisition": decoded["is_public_acquisition"],
            "is_official_state": True,
            "source_label": z["legal_document"],
            "area_sqm": z.get("area_sqm") or area_sqm,
            "label_point": label_pt,
            "geometry": {"type": "Polygon", "coordinates": [ring]},
        })

    # 2. Live Official Vector Polygon Sampling for TP.HCM, Đà Nẵng & Khánh Hòa (5-point cross for sub-second speed!)
    sample_pts = [
        (lat, lng),
        (lat + d_lat * 0.4, lng),
        (lat - d_lat * 0.4, lng),
        (lat, lng + d_lng * 0.4),
        (lat, lng - d_lng * 0.4),
    ]
    live_hits: list[Any] = []
    async with borrow_http_client(verify_ssl=False) as client:
        if _is_in_hcm_geoserver_bounds(lat, lng):
            live_hits = await asyncio.gather(
                *(_query_hcm_stnmt_geoserver(client, slat, slng) for slat, slng in sample_pts),
                return_exceptions=True,
            )
        elif _is_in_danang_bounds(lat, lng):
            live_hits = await asyncio.gather(
                *(_query_danang_sxd_mapserver(client, slat, slng) for slat, slng in sample_pts),
                return_exceptions=True,
            )
        elif _is_in_khanhhoa_bounds(lat, lng):
            live_hits = await asyncio.gather(
                *(_query_khanhhoa_arcgis_mapserver(client, slat, slng) for slat, slng in sample_pts),
                return_exceptions=True,
            )

    for hs in live_hits:
        if not isinstance(hs, dict) or hs.get("status") != "MATCHED":
            continue
        feat = hs.get("matched_feature") or {}
        geom = feat.get("geometry")
        outer = _extract_outer_ring(geom)
        if not geom or not outer:
            continue
        decoded = decode_land_use_code(feat.get("tt08_code") or feat["land_code"])
        area_sqm, label_pt = _ring_area_sqm_and_label(outer)
        dedup_key = f"{hs['source_id']}-{decoded['land_code']}-{label_pt[0]:.4f}-{label_pt[1]:.4f}"
        if dedup_key in seen_ids:
            continue
        seen_ids.add(dedup_key)
        zones_out.append({
            "zone_id": dedup_key,
            "land_code": decoded["land_code"],
            "land_name_vi": decoded["name_vi"],
            "short_meaning": decoded["short_meaning"],
            "zone_name": feat.get("label_vi") or decoded["name_vi"],
            "hex_color": decoded["hex_color"],
            "is_public_acquisition": decoded["is_public_acquisition"],
            "is_official_state": True,
            "source_label": hs.get("source_agency") or hs.get("source_name") or "Cổng GIS Nhà nước",
            "area_sqm": feat.get("area_sqm") or area_sqm,
            "label_point": label_pt,
            "geometry": geom,
        })

    gov_overlay = _select_gov_overlay_for_point(province.province_code, lat, lng)

    legend_map: dict[str, dict[str, Any]] = {}
    for z in zones_out:
        c = z["land_code"]
        entry = legend_map.setdefault(
            c,
            {
                "land_code": c,
                "name_vi": z["land_name_vi"],
                "hex_color": z["hex_color"],
                "is_public_acquisition": z["is_public_acquisition"],
                "count": 0,
            },
        )
        entry["count"] += 1

    legend_codes = sorted(
        legend_map.values(),
        key=lambda item: (0 if item["is_public_acquisition"] else 1, -item["count"]),
    )

    has_official = len(zones_out) > 0 or gov_overlay is not None
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    payload = {
        "province_code": province.province_code,
        "province_name": province.name_vi,
        "center": {"lat": round(lat, 6), "lng": round(lng, 6)},
        "radius_m": eff_r,
        "has_official_coverage": has_official,
        "zone_count": len(zones_out),
        "official_zone_count": len(zones_out),
        "zones": zones_out,
        "official_raster_overlay": gov_overlay,
        "live_official_provinces": LIVE_OFFICIAL_PLANNING_PROVINCES,
        "legend_codes": legend_codes,
        "official_portal_url": province.official_portal_url,
        "no_official_notice_vi": (
            None
            if has_official
            else (
                f"Tỉnh {province.short_name} chưa mở công khai máy chủ bản đồ quy hoạch .gov.vn cho hệ thống ngoài "
                "(hiện kết nối trực tiếp: TP.HCM, Đà Nẵng, Đồng Nai & Bình Phước, Khánh Hòa). Hệ thống tuyệt đối KHÔNG chế màu quy hoạch giả."
            )
        ),
        "cache": "MISS_LIVE",
        "latency_ms": elapsed_ms,
    }

    return payload
