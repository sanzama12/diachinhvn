"""
Unified Repository Layer for DiaChinhVN Pro.

Mirrors the exact PostgreSQL 16 + PostGIS schema (`database/schema.sql`) in an embedded
SQLite WAL datastore for instant zero-Docker startup & automated integration tests,
while maintaining identical domain models, provenance metadata, and zero-hallucination rules.
"""

from __future__ import annotations

import json
import sqlite3
import sys
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# Ensure gis-engine is importable
_WORKSPACE_ROOT = Path(__file__).resolve().parents[3]
_GIS_ENGINE_DIR = _WORKSPACE_ROOT / "gis-engine"
if str(_GIS_ENGINE_DIR) not in sys.path:
    sys.path.insert(0, str(_GIS_ENGINE_DIR))

from diachinh_gis.land_use_tt08 import LAND_USE_TT08
from diachinh_gis.provinces_34 import PROVINCES_34
from diachinh_gis.spatial_index import latlng_to_h3_cell, latlng_to_quadkey

from ..config.settings import settings


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class DiaChinhRepository:
    def __init__(self, db_path: str | None = None) -> None:
        self.db_path = db_path or settings.sqlite_path
        self._local = threading.local()
        self._cache_lock = threading.Lock()
        self._provinces_cache: list[dict[str, Any]] | None = None
        self._provinces_by_code: dict[str, dict[str, Any]] | None = None
        # Ensure WAL mode is initialized once cleanly on startup thread
        init_conn = self._connect()
        init_conn.execute("PRAGMA journal_mode = WAL;")
        self._init_schema()
        self._seed_canonical_data()
        self._invalidate_provinces_cache()

    def _connect(self) -> sqlite3.Connection:
        """
        Return a persistent thread-local tuned SQLite connection.
        Eliminates per-query connection open/close & repeated PRAGMA overhead while
        keeping Python's `with conn:` automatic transaction commit/rollback semantics intact.
        """
        conn: sqlite3.Connection | None = getattr(self._local, "conn", None)
        if conn is None:
            conn = sqlite3.connect(self.db_path, timeout=5.0, check_same_thread=False)
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys = ON;")
            conn.execute("PRAGMA synchronous = NORMAL;")
            conn.execute("PRAGMA temp_store = MEMORY;")
            conn.execute("PRAGMA mmap_size = 268435456;")
            conn.execute("PRAGMA cache_size = -64000;")
            conn.execute("PRAGMA busy_timeout = 5000;")
            self._local.conn = conn
        return conn

    def _invalidate_provinces_cache(self) -> None:
        with self._cache_lock:
            self._provinces_cache = None
            self._provinces_by_code = None

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS provinces_34 (
                    province_code TEXT PRIMARY KEY,
                    name_vi TEXT NOT NULL UNIQUE,
                    short_name TEXT NOT NULL,
                    admin_type TEXT NOT NULL,
                    region TEXT NOT NULL,
                    capital_name TEXT NOT NULL,
                    merged_from_json TEXT NOT NULL,
                    is_merged INTEGER NOT NULL DEFAULT 0,
                    central_meridian_deg REAL NOT NULL,
                    zone_width_deg INTEGER NOT NULL DEFAULT 3,
                    scale_factor REAL NOT NULL DEFAULT 0.9999,
                    legacy_meridians_json TEXT NOT NULL,
                    centroid_lat REAL NOT NULL,
                    centroid_lng REAL NOT NULL,
                    bbox_json TEXT NOT NULL,
                    official_portal_url TEXT NOT NULL,
                    national_portal_url TEXT NOT NULL,
                    planning_sync_status TEXT NOT NULL DEFAULT 'UNSYNCED',
                    price_sync_status TEXT NOT NULL DEFAULT 'UNSYNCED',
                    heat_sync_status TEXT NOT NULL DEFAULT 'UNSYNCED',
                    h3_res5 TEXT NOT NULL,
                    quadkey_l8 TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS data_sources (
                    source_id TEXT PRIMARY KEY,
                    province_code TEXT,
                    source_name TEXT NOT NULL,
                    source_type TEXT NOT NULL,
                    data_domain TEXT NOT NULL,
                    source_agency TEXT NOT NULL,
                    legal_document TEXT NOT NULL,
                    effective_date TEXT,
                    official_url TEXT NOT NULL,
                    service_endpoint TEXT,
                    wms_layers TEXT,
                    is_active INTEGER NOT NULL DEFAULT 1,
                    is_verified_official INTEGER NOT NULL DEFAULT 1,
                    last_synced_at TEXT,
                    notes TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS state_land_prices (
                    price_id TEXT PRIMARY KEY,
                    province_code TEXT NOT NULL,
                    source_id TEXT NOT NULL,
                    ward_or_area_name TEXT NOT NULL,
                    street_name TEXT NOT NULL,
                    segment_from TEXT NOT NULL,
                    segment_to TEXT NOT NULL,
                    land_code TEXT NOT NULL,
                    vt1_vnd_sqm INTEGER NOT NULL,
                    vt2_vnd_sqm INTEGER,
                    vt3_vnd_sqm INTEGER,
                    vt4_vnd_sqm INTEGER,
                    verified_market_min_vnd_sqm INTEGER,
                    verified_market_max_vnd_sqm INTEGER,
                    previous_vt1_vnd_sqm INTEGER,
                    source_agency TEXT NOT NULL,
                    legal_document TEXT NOT NULL,
                    effective_date TEXT NOT NULL,
                    official_url TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS zoning_polygons (
                    zoning_id TEXT PRIMARY KEY,
                    province_code TEXT NOT NULL,
                    source_id TEXT NOT NULL,
                    land_code TEXT NOT NULL,
                    zone_name TEXT NOT NULL,
                    planning_period TEXT NOT NULL,
                    plan_scale TEXT NOT NULL,
                    max_density_pct REAL,
                    max_floors INTEGER,
                    road_setback_m REAL,
                    area_sqm REAL NOT NULL,
                    wgs84_ring_json TEXT NOT NULL,
                    bbox_json TEXT NOT NULL,
                    h3_res7 TEXT NOT NULL,
                    quadkey_l14 TEXT NOT NULL,
                    source_agency TEXT NOT NULL,
                    legal_document TEXT NOT NULL,
                    effective_date TEXT NOT NULL,
                    official_url TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS parcels (
                    parcel_id TEXT PRIMARY KEY,
                    province_code TEXT NOT NULL,
                    map_sheet_no INTEGER NOT NULL,
                    parcel_no INTEGER NOT NULL,
                    land_code TEXT,
                    area_sqm REAL NOT NULL,
                    perimeter_m REAL NOT NULL,
                    central_meridian_deg REAL NOT NULL,
                    vn2000_vertices_json TEXT NOT NULL,
                    wgs84_ring_json TEXT NOT NULL,
                    centroid_lat REAL NOT NULL,
                    centroid_lng REAL NOT NULL,
                    h3_res10 TEXT NOT NULL,
                    quadkey_l18 TEXT NOT NULL,
                    origin_type TEXT NOT NULL DEFAULT 'USER_SURVEY',
                    source_agency TEXT NOT NULL,
                    legal_document TEXT NOT NULL,
                    official_url TEXT,
                    created_by_user_id TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS heat_index_metrics (
                    metric_id TEXT PRIMARY KEY,
                    province_code TEXT NOT NULL,
                    source_id TEXT NOT NULL,
                    area_label TEXT NOT NULL,
                    period_month TEXT NOT NULL,
                    h3_index TEXT NOT NULL,
                    quadkey_l12 TEXT NOT NULL,
                    centroid_lat REAL NOT NULL,
                    centroid_lng REAL NOT NULL,
                    price_momentum_score REAL NOT NULL,
                    search_demand_score REAL NOT NULL,
                    infra_planning_score REAL NOT NULL,
                    auction_tx_score REAL NOT NULL,
                    composite_heat_score REAL NOT NULL,
                    search_hits INTEGER NOT NULL DEFAULT 0,
                    source_agency TEXT NOT NULL,
                    legal_document TEXT NOT NULL,
                    effective_date TEXT NOT NULL,
                    official_url TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS users (
                    user_id TEXT PRIMARY KEY,
                    email TEXT UNIQUE,
                    phone TEXT UNIQUE,
                    full_name TEXT NOT NULL,
                    organization TEXT,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'USER',
                    status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
                    approved_by TEXT,
                    approved_at TEXT,
                    last_login_at TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS user_feature_flags (
                    user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
                    perm_state_price INTEGER NOT NULL DEFAULT 0,
                    perm_planning_map INTEGER NOT NULL DEFAULT 0,
                    perm_heat_index INTEGER NOT NULL DEFAULT 0,
                    perm_parcel_vn2000 INTEGER NOT NULL DEFAULT 0,
                    perm_legal_prescreen INTEGER NOT NULL DEFAULT 0,
                    updated_by TEXT,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS admin_audit_logs (
                    log_id INTEGER PRIMARY KEY AUTOINCREMENT,
                    actor_user_id TEXT,
                    actor_name TEXT,
                    action_type TEXT NOT NULL,
                    target_entity TEXT NOT NULL,
                    target_id TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS location_history (
                    history_id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    province_code TEXT NOT NULL,
                    province_name TEXT NOT NULL,
                    place_title TEXT NOT NULL,
                    place_subtitle TEXT,
                    place_type TEXT NOT NULL DEFAULT 'LOCATION',
                    lat REAL NOT NULL,
                    lng REAL NOT NULL,
                    zoom INTEGER NOT NULL DEFAULT 15,
                    bbox_json TEXT,
                    boundary_geojson_json TEXT,
                    vn2000_x REAL,
                    vn2000_y REAL,
                    central_meridian_deg REAL,
                    planning_alert_level TEXT,
                    planning_land_code TEXT,
                    is_pinned INTEGER NOT NULL DEFAULT 0,
                    note TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_location_history_user_updated
                    ON location_history (user_id, is_pinned DESC, updated_at DESC);

                CREATE INDEX IF NOT EXISTS idx_state_prices_prov_land_vt1
                    ON state_land_prices (province_code, land_code, vt1_vnd_sqm DESC);

                CREATE INDEX IF NOT EXISTS idx_state_prices_vt1
                    ON state_land_prices (vt1_vnd_sqm DESC);

                CREATE INDEX IF NOT EXISTS idx_zoning_prov_land
                    ON zoning_polygons (province_code, land_code);

                CREATE INDEX IF NOT EXISTS idx_parcels_prov_centroid
                    ON parcels (province_code, centroid_lat, centroid_lng);

                CREATE INDEX IF NOT EXISTS idx_parcels_created
                    ON parcels (created_at DESC);

                CREATE INDEX IF NOT EXISTS idx_heat_prov_score
                    ON heat_index_metrics (province_code, composite_heat_score DESC);

                CREATE INDEX IF NOT EXISTS idx_data_sources_prov_created
                    ON data_sources (province_code, created_at DESC);

                CREATE INDEX IF NOT EXISTS idx_audit_logs_log_id
                    ON admin_audit_logs (log_id DESC);
                """
            )

    def _seed_canonical_data(self) -> None:
        from ..utils.hashing import hash_password

        now = _utc_now()
        with self._connect() as conn:
            # 1. Seed all 34 provinces (NQ 202/2025/QH15)
            for p in PROVINCES_34:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO provinces_34 (
                        province_code, name_vi, short_name, admin_type, region, capital_name,
                        merged_from_json, is_merged, central_meridian_deg, zone_width_deg,
                        scale_factor, legacy_meridians_json, centroid_lat, centroid_lng, bbox_json,
                        official_portal_url, national_portal_url, planning_sync_status,
                        price_sync_status, heat_sync_status, h3_res5, quadkey_l8
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        p.province_code,
                        p.name_vi,
                        p.short_name,
                        p.admin_type,
                        p.region,
                        p.capital_name,
                        json.dumps(list(p.merged_from), ensure_ascii=False),
                        1 if p.is_merged else 0,
                        p.central_meridian_deg,
                        p.zone_width_deg,
                        p.scale_factor,
                        json.dumps(
                            [{"label": m.label, "meridian_deg": m.meridian_deg} for m in p.legacy_meridians],
                            ensure_ascii=False,
                        ),
                        p.centroid_lat,
                        p.centroid_lng,
                        json.dumps(list(p.bbox)),
                        p.official_portal_url,
                        p.national_portal_url,
                        p.planning_sync_status,
                        p.price_sync_status,
                        p.heat_sync_status,
                        latlng_to_h3_cell(p.centroid_lat, p.centroid_lng, 5),
                        latlng_to_quadkey(p.centroid_lat, p.centroid_lng, 8),
                    ),
                )

            # 2. Seed verified official Data Sources (Zero-Hallucination)
            official_sources = [
                (
                    "src-hn-qd71-2024", "VN-HN",
                    "Bảng giá đất điều chỉnh TP. Hà Nội (QĐ 71/2024/QĐ-UBND)",
                    "PDF_DECISION", "STATE_LAND_PRICE",
                    "UBND Thành phố Hà Nội",
                    "Quyết định 71/2024/QĐ-UBND (sửa đổi QĐ 30/2019/QĐ-UBND)",
                    "2024-12-20", "https://qhkhsdd.hanoi.gov.vn", None, None,
                    "Dữ liệu đã đối chiếu Phụ lục giá đất ở & TMD tại khu vực lõi trung tâm.",
                ),
                (
                    "src-hcm-qd79-2024", "VN-HCM",
                    "Bảng giá đất điều chỉnh TP. Hồ Chí Minh (QĐ 79/2024/QĐ-UBND)",
                    "PDF_DECISION", "STATE_LAND_PRICE",
                    "UBND Thành phố Hồ Chí Minh",
                    "Quyết định 79/2024/QĐ-UBND (sửa đổi QĐ 02/2020/QĐ-UBND)",
                    "2024-10-31", "https://thongtinquyhoach.hochiminhcity.gov.vn", None, None,
                    "Giá VT1 chuẩn theo QĐ 79/2024; VT2–VT4 áp dụng hệ số hẻm tại văn bản gốc.",
                ),
                (
                    "src-dn-qd59-2024", "VN-DN",
                    "Bảng giá đất điều chỉnh TP. Đà Nẵng (QĐ 59/2024/QĐ-UBND)",
                    "PDF_DECISION", "STATE_LAND_PRICE",
                    "UBND Thành phố Đà Nẵng",
                    "Quyết định 59/2024/QĐ-UBND",
                    "2025-01-01", "https://thongtinquyhoachxaydung.danang.gov.vn", None, None,
                    "Các đoạn đường trọng điểm Quận Hải Châu theo QĐ 59/2024/QĐ-UBND.",
                ),
                (
                    "src-ld-qd34-2024", "VN-LD",
                    "Bảng giá đất điều chỉnh Tỉnh Lâm Đồng (QĐ 34/2024/QĐ-UBND)",
                    "PDF_DECISION", "STATE_LAND_PRICE",
                    "UBND Tỉnh Lâm Đồng",
                    "Quyết định 34/2024/QĐ-UBND (sửa đổi QĐ 02/2020/QĐ-UBND)",
                    "2024-10-17", "https://quyhoach.lamdong.gov.vn", None, None,
                    "Giá đất đô thị trung tâm TP. Đà Lạt theo QĐ 34/2024/QĐ-UBND.",
                ),
                (
                    "src-bt-qd68-2024", "VN-LD",
                    "Bảng giá đất khu vực Bình Thuận – Thị xã La Gi (QĐ 37/2019 & QĐ 68/2024/QĐ-UBND)",
                    "PDF_DECISION", "STATE_LAND_PRICE",
                    "UBND Tỉnh Bình Thuận (nay thuộc Tỉnh Lâm Đồng)",
                    "Quyết định 37/2019/QĐ-UBND & QĐ 68/2024/QĐ-UBND (Phụ lục 9 TX. La Gi)",
                    "2025-01-01", "https://quyhoach.lamdong.gov.vn", None, None,
                    "Các tuyến đường chính nội thị Thị xã La Gi & Xã Tân Hải theo Phụ lục 9.",
                ),
                (
                    "src-dna-qd86-2024", "VN-DNA",
                    "Bảng giá đất điều chỉnh Tỉnh Đồng Nai (QĐ 86/2024/QĐ-UBND)",
                    "PDF_DECISION", "STATE_LAND_PRICE",
                    "UBND Tỉnh Đồng Nai",
                    "Quyết định 86/2024/QĐ-UBND (sửa đổi QĐ 56/2022/QĐ-UBND)",
                    "2025-01-01", "https://gis.dongnai.gov.vn", None, None,
                    "Các tuyến trục trung tâm TP. Biên Hòa theo QĐ 86/2024/QĐ-UBND.",
                ),
                (
                    "src-kh-banggia-2025", "VN-KH",
                    "Bảng giá đất Tỉnh Khánh Hòa (TP. Nha Trang)",
                    "PDF_DECISION", "STATE_LAND_PRICE",
                    "UBND / HĐND Tỉnh Khánh Hòa",
                    "Bảng giá đất Tỉnh Khánh Hòa áp dụng 2025",
                    "2025-01-01", "https://gis.khanhhoa.gov.vn", None, None,
                    "Tuyến đường ven biển Trần Phú, TP. Nha Trang.",
                ),
                (
                    "src-nat-bxd-portal", None,
                    "Cổng thông tin Quy hoạch Xây dựng & Đô thị Quốc gia",
                    "PORTAL_WEB", "PLANNING_MAP",
                    "Bộ Xây dựng",
                    "Cổng công khai đồ án quy hoạch xây dựng toàn quốc",
                    "2024-01-01", "https://quyhoach.xaydung.gov.vn", None, None,
                    "Nguồn liên kết trực tiếp để kiểm chứng quy hoạch phân khu & quy hoạch chung 34 tỉnh/TP.",
                ),
            ]
            for s in official_sources:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO data_sources (
                        source_id, province_code, source_name, source_type, data_domain,
                        source_agency, legal_document, effective_date, official_url,
                        service_endpoint, wms_layers, is_active, is_verified_official,
                        last_synced_at, notes, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)
                    """,
                    (*s[:11], now, s[11], now),
                )

            # 3. Seed strictly verified State Land Prices (QĐ 71/2024 HN, QĐ 79/2024 HCM, QĐ 59/2024 DN)
            verified_prices = [
                ("p-hn-hangngang-odt", "VN-HN", "src-hn-qd71-2024", "Phường Hoàn Kiếm (Phố cổ)", "Phố Hàng Ngang", "Đầu đường", "Cuối đường", "ODT", 695304000, 312887000, 226913000, 194497000, None, None, 187920000, "UBND Thành phố Hà Nội", "Quyết định 71/2024/QĐ-UBND", "2024-12-20", "https://qhkhsdd.hanoi.gov.vn"),
                ("p-hn-hangdao-odt", "VN-HN", "src-hn-qd71-2024", "Phường Hoàn Kiếm (Phố cổ)", "Phố Hàng Đào", "Đầu đường", "Cuối đường", "ODT", 695304000, 312887000, 226913000, 194497000, None, None, 187920000, "UBND Thành phố Hà Nội", "Quyết định 71/2024/QĐ-UBND", "2024-12-20", "https://qhkhsdd.hanoi.gov.vn"),
                ("p-hn-lethaito-odt", "VN-HN", "src-hn-qd71-2024", "Phường Hoàn Kiếm (Hồ Hoàn Kiếm)", "Phố Lê Thái Tổ", "Đầu đường", "Cuối đường", "ODT", 695304000, 312887000, 226913000, 194497000, None, None, 187920000, "UBND Thành phố Hà Nội", "Quyết định 71/2024/QĐ-UBND", "2024-12-20", "https://qhkhsdd.hanoi.gov.vn"),
                ("p-hn-hangngang-tmd", "VN-HN", "src-hn-qd71-2024", "Phường Hoàn Kiếm (Phố cổ)", "Phố Hàng Ngang", "Đầu đường", "Cuối đường", "TMD", 244296000, 109933000, 76953000, 65960000, None, None, None, "UBND Thành phố Hà Nội", "Quyết định 71/2024/QĐ-UBND", "2024-12-20", "https://qhkhsdd.hanoi.gov.vn"),
                ("p-hcm-dongkhoi-odt", "VN-HCM", "src-hcm-qd79-2024", "Phường Sài Gòn / Bến Nghé", "Đường Đồng Khởi", "Trọn tuyến", "Trọn tuyến", "ODT", 687200000, None, None, None, None, None, 162000000, "UBND Thành phố Hồ Chí Minh", "Quyết định 79/2024/QĐ-UBND", "2024-10-31", "https://thongtinquyhoach.hochiminhcity.gov.vn"),
                ("p-hcm-nguyenhue-odt", "VN-HCM", "src-hcm-qd79-2024", "Phường Sài Gòn / Bến Nghé", "Đường Nguyễn Huệ", "Trọn tuyến", "Trọn tuyến", "ODT", 687200000, None, None, None, None, None, 162000000, "UBND Thành phố Hồ Chí Minh", "Quyết định 79/2024/QĐ-UBND", "2024-10-31", "https://thongtinquyhoach.hochiminhcity.gov.vn"),
                ("p-hcm-leloi-odt", "VN-HCM", "src-hcm-qd79-2024", "Phường Bến Thành", "Đường Lê Lợi", "Trọn tuyến", "Trọn tuyến", "ODT", 687200000, None, None, None, None, None, 162000000, "UBND Thành phố Hồ Chí Minh", "Quyết định 79/2024/QĐ-UBND", "2024-10-31", "https://thongtinquyhoach.hochiminhcity.gov.vn"),
                ("p-dn-bachdang1-odt", "VN-DN", "src-dn-qd59-2024", "Phường Hải Châu", "Đường Bạch Đằng", "Lê Duẩn", "Nguyễn Văn Linh", "ODT", 286500000, None, None, None, None, None, 98800000, "UBND Thành phố Đà Nẵng", "Quyết định 59/2024/QĐ-UBND", "2025-01-01", "https://gis.danang.gov.vn"),
                ("p-dn-bachdang2-odt", "VN-DN", "src-dn-qd59-2024", "Phường Hải Châu", "Đường Bạch Đằng", "Nguyễn Du", "Lê Duẩn", "ODT", 266700000, None, None, None, None, None, None, "UBND Thành phố Đà Nẵng", "Quyết định 59/2024/QĐ-UBND", "2025-01-01", "https://gis.danang.gov.vn"),
                ("p-dn-bachdang3-odt", "VN-DN", "src-dn-qd59-2024", "Phường Hải Châu", "Đường Bạch Đằng", "Đống Đa", "Nguyễn Du", "ODT", 207400000, None, None, None, None, None, None, "UBND Thành phố Đà Nẵng", "Quyết định 59/2024/QĐ-UBND", "2025-01-01", "https://gis.danang.gov.vn"),
                ("p-dn-nvlinh-odt", "VN-DN", "src-dn-qd59-2024", "Phường Hải Châu", "Đường Nguyễn Văn Linh", "Phan Thanh", "Bạch Đằng", "ODT", 177000000, None, None, None, None, None, None, "UBND Thành phố Đà Nẵng", "Quyết định 59/2024/QĐ-UBND", "2025-01-01", "https://thongtinquyhoachxaydung.danang.gov.vn"),
                # Lâm Đồng (TP. Đà Lạt - QĐ 34/2024/QĐ-UBND) & Bình Thuận cũ / Thị xã La Gi – Xã Tân Hải (QĐ 37/2019 & QĐ 68/2024/QĐ-UBND)
                ("p-ld-hoabinh-odt", "VN-LD", "src-ld-qd34-2024", "Phường 1, TP. Đà Lạt", "Khu vực Hòa Bình & Đường Nguyễn Thị Minh Khai", "Trọn tuyến", "Trọn tuyến", "ODT", 72800000, None, None, None, None, None, 56000000, "UBND Tỉnh Lâm Đồng", "Quyết định 34/2024/QĐ-UBND", "2024-10-17", "https://quyhoach.lamdong.gov.vn"),
                ("p-ld-lagi-thongnhat1-odt", "VN-LD", "src-bt-qd68-2024", "Thị xã La Gi (Bình Thuận)", "Đường Thống Nhất", "Chùa Quảng Đức", "Hết số nhà 127 và 01", "ODT", 24000000, 7200000, 4800000, 2400000, None, None, None, "UBND Tỉnh Bình Thuận (nay thuộc Lâm Đồng)", "QĐ 37/2019 & QĐ 68/2024/QĐ-UBND", "2025-01-01", "https://quyhoach.lamdong.gov.vn"),
                ("p-ld-lagi-thongnhat2-odt", "VN-LD", "src-bt-qd68-2024", "Thị xã La Gi (Bình Thuận)", "Đường Thống Nhất", "Số nhà 129 (Mắt kính Thiên Quang)", "Bưu điện La Gi", "ODT", 18000000, 5400000, 3600000, 1800000, None, None, None, "UBND Tỉnh Bình Thuận (nay thuộc Lâm Đồng)", "QĐ 37/2019 & QĐ 68/2024/QĐ-UBND", "2025-01-01", "https://quyhoach.lamdong.gov.vn"),
                ("p-ld-lagi-thongnhat3-odt", "VN-LD", "src-bt-qd68-2024", "Thị xã La Gi (Bình Thuận)", "Đường Thống Nhất", "Số nhà 481 & 390", "Đài tưởng niệm TX. La Gi", "ODT", 16000000, 4800000, 3200000, 1600000, None, None, None, "UBND Tỉnh Bình Thuận (nay thuộc Lâm Đồng)", "QĐ 37/2019 & QĐ 68/2024/QĐ-UBND", "2025-01-01", "https://quyhoach.lamdong.gov.vn"),
                ("p-ld-lagi-ntto-odt", "VN-LD", "src-bt-qd68-2024", "Thị xã La Gi (Bình Thuận)", "Đường Nguyễn Trường Tộ", "Đường Thống Nhất", "Xưởng nước đá Nhơn Tân", "ODT", 11000000, 3300000, 2200000, 1100000, None, None, None, "UBND Tỉnh Bình Thuận (nay thuộc Lâm Đồng)", "QĐ 37/2019 & QĐ 68/2024/QĐ-UBND", "2025-01-01", "https://quyhoach.lamdong.gov.vn"),
                ("p-ld-lagi-leloi-odt", "VN-LD", "src-bt-qd68-2024", "Phường Phước Hội, Thị xã La Gi", "Khu dân cư Lê Lợi (đường nội bộ)", "Trọn khu", "Trọn khu", "ODT", 5600000, None, None, None, None, None, None, "UBND Tỉnh Bình Thuận (nay thuộc Lâm Đồng)", "QĐ 37/2019 & QĐ 68/2024/QĐ-UBND", "2025-01-01", "https://quyhoach.lamdong.gov.vn"),
                ("p-ld-tanhai-ont", "VN-LD", "src-bt-qd68-2024", "Xã Tân Hải, Thị xã La Gi (Bình Thuận)", "Trục đường chính Xã Tân Hải / ĐT719B – KDC Ba Đăng", "Khu dân cư ven trục chính", "Khu dân cư nông thôn Tân Hải", "ONT", 1900000, None, None, 560000, None, None, None, "UBND Tỉnh Bình Thuận (nay thuộc Lâm Đồng)", "QĐ 37/2019 & QĐ 68/2024/QĐ-UBND", "2025-01-01", "https://quyhoach.lamdong.gov.vn"),
                ("p-ld-tanhai-cln", "VN-LD", "src-bt-qd68-2024", "Xã Tân Hải, Thị xã La Gi (Bình Thuận)", "Đất trồng cây lâu năm Xã Tân Hải (trục đường chính)", "Mặt tiền trục chính xã", "Khu vực nông nghiệp Tân Hải", "CLN", 300000, None, None, 130000, None, None, None, "UBND Tỉnh Bình Thuận (nay thuộc Lâm Đồng)", "QĐ 37/2019 & QĐ 68/2024/QĐ-UBND", "2025-01-01", "https://quyhoach.lamdong.gov.vn"),
                # Đồng Nai (TP. Biên Hòa - QĐ 86/2024/QĐ-UBND)
                ("p-dna-304-odt", "VN-DNA", "src-dna-qd86-2024", "Phường Trung Dũng, TP. Biên Hòa", "Đường 30/4", "Trục trung tâm Biên Hòa", "Trọn đoạn lõi", "ODT", 40000000, 16000000, 12000000, 9000000, None, None, None, "UBND Tỉnh Đồng Nai", "Quyết định 86/2024/QĐ-UBND", "2025-01-01", "https://gis.dongnai.gov.vn"),
                # Khánh Hòa (TP. Nha Trang - Bảng giá đất Tỉnh Khánh Hòa)
                ("p-kh-tranphu-odt", "VN-KH", "src-kh-banggia-2025", "TP. Nha Trang", "Đường Trần Phú", "Phan Chu Trinh", "Hoàng Diệu", "ODT", 147420000, None, None, None, None, None, None, "UBND / HĐND Tỉnh Khánh Hòa", "Bảng giá đất Tỉnh Khánh Hòa 2025", "2025-01-01", "https://gis.khanhhoa.gov.vn"),
            ]
            for vp in verified_prices:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO state_land_prices (
                        price_id, province_code, source_id, ward_or_area_name, street_name,
                        segment_from, segment_to, land_code, vt1_vnd_sqm, vt2_vnd_sqm,
                        vt3_vnd_sqm, vt4_vnd_sqm, verified_market_min_vnd_sqm,
                        verified_market_max_vnd_sqm, previous_vt1_vnd_sqm, source_agency,
                        legal_document, effective_date, official_url, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (*vp, now),
                )
            # Sync live official status flags for provinces with newly verified official QĐ prices & live .gov.vn servers
            conn.execute(
                "UPDATE provinces_34 SET price_sync_status = 'OFFICIAL_SYNCED' WHERE province_code IN ('VN-HN','VN-HCM','VN-DN','VN-LD','VN-DNA','VN-KH')"
            )
            conn.execute(
                "UPDATE provinces_34 SET planning_sync_status = 'OFFICIAL_SYNCED' WHERE province_code IN ('VN-HCM','VN-DN','VN-DNA','VN-KH')"
            )

            # 4. Seed default accounts (Admin, Approved partial-flag User, Pending User)
            existing_users = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
            if existing_users == 0:
                admin_id = "00000000-0000-4000-8000-000000000001"
                pro_user_id = "00000000-0000-4000-8000-000000000002"
                pending_user_id = "00000000-0000-4000-8000-000000000003"

                conn.execute(
                    """
                    INSERT INTO users (
                        user_id, email, phone, full_name, organization, password_hash,
                        role, status, approved_by, approved_at, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        admin_id, "admin@diachinhvn.vn", "0901000001",
                        "Quản trị viên Hệ thống", "Trung tâm Dữ liệu DiaChinhVN Pro",
                        hash_password("Admin@2026"), "ADMIN", "APPROVED",
                        admin_id, now, now, now,
                    ),
                )
                conn.execute(
                    """
                    INSERT INTO user_feature_flags (
                        user_id, perm_state_price, perm_planning_map, perm_heat_index,
                        perm_parcel_vn2000, perm_legal_prescreen, updated_by, updated_at
                    ) VALUES (?, 1, 1, 1, 1, 1, ?, ?)
                    """,
                    (admin_id, admin_id, now),
                )

                conn.execute(
                    """
                    INSERT INTO users (
                        user_id, email, phone, full_name, organization, password_hash,
                        role, status, approved_by, approved_at, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        pro_user_id, "chuyenvien@diachinhvn.vn", "0902000002",
                        "Nguyễn Minh Khôi (Chuyên viên Địa chính)", "Văn phòng Tư vấn Quy hoạch Hà Nội",
                        hash_password("User@2026"), "USER", "APPROVED",
                        admin_id, now, now, now,
                    ),
                )
                conn.execute(
                    """
                    INSERT INTO user_feature_flags (
                        user_id, perm_state_price, perm_planning_map, perm_heat_index,
                        perm_parcel_vn2000, perm_legal_prescreen, updated_by, updated_at
                    ) VALUES (?, 1, 1, 0, 1, 0, ?, ?)
                    """,
                    (pro_user_id, admin_id, now),
                )

                conn.execute(
                    """
                    INSERT INTO users (
                        user_id, email, phone, full_name, organization, password_hash,
                        role, status, approved_by, approved_at, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        pending_user_id, "moi@diachinhvn.vn", "0903000003",
                        "Trần Thảo Vy (Tài khoản chờ duyệt)", "Công ty BĐS Nam Bộ",
                        hash_password("Pending@2026"), "USER", "PENDING_APPROVAL",
                        None, None, now, now,
                    ),
                )
                conn.execute(
                    """
                    INSERT INTO user_feature_flags (
                        user_id, perm_state_price, perm_planning_map, perm_heat_index,
                        perm_parcel_vn2000, perm_legal_prescreen, updated_by, updated_at
                    ) VALUES (?, 0, 0, 0, 0, 0, NULL, ?)
                    """,
                    (pending_user_id, now),
                )

    # ------------------------------------------------------------------
    # Users & RBAC Feature Flags
    # ------------------------------------------------------------------
    def _hydrate_user(self, row: sqlite3.Row | None, conn: sqlite3.Connection) -> dict[str, Any] | None:
        if row is None:
            return None
        flag_row = conn.execute(
            "SELECT * FROM user_feature_flags WHERE user_id = ?",
            (row["user_id"],),
        ).fetchone()
        flags = {
            "perm_state_price": bool(flag_row["perm_state_price"]) if flag_row else False,
            "perm_planning_map": bool(flag_row["perm_planning_map"]) if flag_row else False,
            "perm_heat_index": bool(flag_row["perm_heat_index"]) if flag_row else False,
            "perm_parcel_vn2000": bool(flag_row["perm_parcel_vn2000"]) if flag_row else False,
            "perm_legal_prescreen": bool(flag_row["perm_legal_prescreen"]) if flag_row else False,
        }
        return {
            "user_id": row["user_id"],
            "email": row["email"],
            "phone": row["phone"],
            "full_name": row["full_name"],
            "organization": row["organization"],
            "password_hash": row["password_hash"],
            "role": row["role"],
            "status": row["status"],
            "approved_by": row["approved_by"],
            "approved_at": row["approved_at"],
            "last_login_at": row["last_login_at"],
            "created_at": row["created_at"],
            "feature_flags": flags,
        }

    def get_user_by_id(self, user_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
            return self._hydrate_user(row, conn)

    def get_user_by_identifier(self, identifier: str) -> dict[str, Any] | None:
        ident = identifier.strip().lower()
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM users WHERE LOWER(email) = ? OR phone = ?",
                (ident, identifier.strip()),
            ).fetchone()
            return self._hydrate_user(row, conn)

    def create_user(
        self,
        *,
        email: str | None,
        phone: str | None,
        full_name: str,
        organization: str | None,
        password_hash: str,
    ) -> dict[str, Any]:
        user_id = str(uuid.uuid4())
        now = _utc_now()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO users (
                    user_id, email, phone, full_name, organization, password_hash,
                    role, status, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, 'USER', 'PENDING_APPROVAL', ?, ?)
                """,
                (
                    user_id,
                    email.strip().lower() if email else None,
                    phone.strip() if phone else None,
                    full_name.strip(),
                    organization.strip() if organization else None,
                    password_hash,
                    now,
                    now,
                ),
            )
            conn.execute(
                """
                INSERT INTO user_feature_flags (
                    user_id, perm_state_price, perm_planning_map, perm_heat_index,
                    perm_parcel_vn2000, perm_legal_prescreen, updated_at
                ) VALUES (?, 0, 0, 0, 0, 0, ?)
                """,
                (user_id, now),
            )
            row = conn.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
            return self._hydrate_user(row, conn)  # type: ignore

    def record_login(self, user_id: str) -> None:
        with self._connect() as conn:
            conn.execute("UPDATE users SET last_login_at = ? WHERE user_id = ?", (_utc_now(), user_id))

    def list_users(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM users ORDER BY created_at DESC").fetchall()
            result: list[dict[str, Any]] = []
            for r in rows:
                hydrated = self._hydrate_user(r, conn)
                if hydrated:
                    hydrated.pop("password_hash", None)
                    result.append(hydrated)
            return result

    def update_user_status(self, user_id: str, new_status: str, actor_id: str, actor_name: str) -> dict[str, Any] | None:
        now = _utc_now()
        with self._connect() as conn:
            if new_status == "APPROVED":
                conn.execute(
                    "UPDATE users SET status = ?, approved_by = ?, approved_at = ?, updated_at = ? WHERE user_id = ?",
                    (new_status, actor_id, now, now, user_id),
                )
            else:
                conn.execute(
                    "UPDATE users SET status = ?, updated_at = ? WHERE user_id = ?",
                    (new_status, now, user_id),
                )
            self._log_audit(conn, actor_id, actor_name, f"SET_STATUS_{new_status}", "users", user_id, {"status": new_status})
            row = conn.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
            hydrated = self._hydrate_user(row, conn)
            if hydrated:
                hydrated.pop("password_hash", None)
            return hydrated

    def update_user_feature_flags(
        self,
        user_id: str,
        flags: dict[str, bool],
        actor_id: str,
        actor_name: str,
    ) -> dict[str, Any] | None:
        now = _utc_now()
        with self._connect() as conn:
            existing = conn.execute("SELECT * FROM user_feature_flags WHERE user_id = ?", (user_id,)).fetchone()
            if not existing:
                return None
            merged = {
                "perm_state_price": int(flags.get("perm_state_price", bool(existing["perm_state_price"]))),
                "perm_planning_map": int(flags.get("perm_planning_map", bool(existing["perm_planning_map"]))),
                "perm_heat_index": int(flags.get("perm_heat_index", bool(existing["perm_heat_index"]))),
                "perm_parcel_vn2000": int(flags.get("perm_parcel_vn2000", bool(existing["perm_parcel_vn2000"]))),
                "perm_legal_prescreen": int(flags.get("perm_legal_prescreen", bool(existing["perm_legal_prescreen"]))),
            }
            conn.execute(
                """
                UPDATE user_feature_flags
                SET perm_state_price = ?, perm_planning_map = ?, perm_heat_index = ?,
                    perm_parcel_vn2000 = ?, perm_legal_prescreen = ?, updated_by = ?, updated_at = ?
                WHERE user_id = ?
                """,
                (
                    merged["perm_state_price"],
                    merged["perm_planning_map"],
                    merged["perm_heat_index"],
                    merged["perm_parcel_vn2000"],
                    merged["perm_legal_prescreen"],
                    actor_id,
                    now,
                    user_id,
                ),
            )
            self._log_audit(conn, actor_id, actor_name, "UPDATE_FEATURE_FLAGS", "user_feature_flags", user_id, flags)
            row = conn.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
            hydrated = self._hydrate_user(row, conn)
            if hydrated:
                hydrated.pop("password_hash", None)
            return hydrated

    # ------------------------------------------------------------------
    # Provinces, Sources, Prices, Zoning, Parcels, Heat Index
    # ------------------------------------------------------------------
    def _load_provinces_cached(self) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]]]:
        with self._cache_lock:
            if self._provinces_cache is not None and self._provinces_by_code is not None:
                return self._provinces_cache, self._provinces_by_code
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM provinces_34 ORDER BY name_vi ASC").fetchall()
            provinces = [self._row_to_province(r) for r in rows]
            by_code = {p["province_code"]: p for p in provinces}
        with self._cache_lock:
            self._provinces_cache = provinces
            self._provinces_by_code = by_code
        return provinces, by_code

    def list_provinces(self, search: str | None = None) -> list[dict[str, Any]]:
        provinces, _ = self._load_provinces_cached()
        if search:
            q = search.strip().lower()
            return [
                p for p in provinces
                if q in p["name_vi"].lower()
                or q in p["province_code"].lower()
                or any(q in old.lower() for old in p["merged_from"])
            ]
        return list(provinces)

    def get_province(self, province_code: str) -> dict[str, Any] | None:
        _, by_code = self._load_provinces_cached()
        return by_code.get(province_code.strip().upper())

    def _row_to_province(self, r: sqlite3.Row) -> dict[str, Any]:
        return {
            "province_code": r["province_code"],
            "name_vi": r["name_vi"],
            "short_name": r["short_name"],
            "admin_type": r["admin_type"],
            "region": r["region"],
            "capital_name": r["capital_name"],
            "merged_from": json.loads(r["merged_from_json"]),
            "is_merged": bool(r["is_merged"]),
            "central_meridian_deg": r["central_meridian_deg"],
            "zone_width_deg": r["zone_width_deg"],
            "scale_factor": r["scale_factor"],
            "legacy_meridians": json.loads(r["legacy_meridians_json"]),
            "centroid_lat": r["centroid_lat"],
            "centroid_lng": r["centroid_lng"],
            "bbox": json.loads(r["bbox_json"]),
            "official_portal_url": r["official_portal_url"],
            "national_portal_url": r["national_portal_url"],
            "planning_sync_status": r["planning_sync_status"],
            "price_sync_status": r["price_sync_status"],
            "heat_sync_status": r["heat_sync_status"],
            "h3_res5": r["h3_res5"],
            "quadkey_l8": r["quadkey_l8"],
        }

    def list_data_sources(self, province_code: str | None = None) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if province_code:
                rows = conn.execute(
                    "SELECT * FROM data_sources WHERE province_code = ? OR province_code IS NULL ORDER BY created_at DESC",
                    (province_code.strip().upper(),),
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM data_sources ORDER BY created_at DESC").fetchall()
            return [dict(r) for r in rows]

    def create_data_source(self, payload: dict[str, Any], actor_id: str, actor_name: str) -> dict[str, Any]:
        source_id = str(uuid.uuid4())
        now = _utc_now()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO data_sources (
                    source_id, province_code, source_name, source_type, data_domain,
                    source_agency, legal_document, effective_date, official_url,
                    service_endpoint, wms_layers, is_active, is_verified_official,
                    last_synced_at, notes, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)
                """,
                (
                    source_id,
                    payload.get("province_code"),
                    payload["source_name"],
                    payload["source_type"],
                    payload["data_domain"],
                    payload["source_agency"],
                    payload["legal_document"],
                    payload.get("effective_date"),
                    payload["official_url"],
                    payload.get("service_endpoint"),
                    payload.get("wms_layers"),
                    now,
                    payload.get("notes"),
                    now,
                ),
            )
            if payload.get("province_code"):
                col_map = {
                    "PLANNING_MAP": "planning_sync_status",
                    "STATE_LAND_PRICE": "price_sync_status",
                    "AUCTION_MARKET": "heat_sync_status",
                }
                sync_col = col_map.get(payload["data_domain"])
                if sync_col:
                    conn.execute(
                        f"UPDATE provinces_34 SET {sync_col} = 'OFFICIAL_SYNCED' WHERE province_code = ?",
                        (payload["province_code"],),
                    )
            self._log_audit(conn, actor_id, actor_name, "CREATE_DATA_SOURCE", "data_sources", source_id, payload)
            row = conn.execute("SELECT * FROM data_sources WHERE source_id = ?", (source_id,)).fetchone()
        self._invalidate_provinces_cache()
        return dict(row)

    def list_state_prices(
        self,
        *,
        province_code: str | None = None,
        land_code: str | None = None,
        search: str | None = None,
    ) -> list[dict[str, Any]]:
        clauses = ["1=1"]
        params: list[Any] = []
        if province_code:
            clauses.append("province_code = ?")
            params.append(province_code.strip().upper())
        if land_code:
            clauses.append("land_code = ?")
            params.append(land_code.strip().upper())
        if search:
            clauses.append("(LOWER(street_name) LIKE ? OR LOWER(ward_or_area_name) LIKE ?)")
            like = f"%{search.strip().lower()}%"
            params.extend([like, like])

        sql = f"SELECT * FROM state_land_prices WHERE {' AND '.join(clauses)} ORDER BY vt1_vnd_sqm DESC"
        with self._connect() as conn:
            rows = conn.execute(sql, params).fetchall()
            results: list[dict[str, Any]] = []
            for r in rows:
                d = dict(r)
                spec = LAND_USE_TT08.get(d["land_code"])
                d["land_name_vi"] = spec.name_vi if spec else d["land_code"]
                d["hex_color"] = spec.hex_color if spec else "#CBD5E1"
                if d.get("previous_vt1_vnd_sqm") and d["previous_vt1_vnd_sqm"] > 0:
                    d["yoy_adjustment_pct"] = round(
                        ((d["vt1_vnd_sqm"] - d["previous_vt1_vnd_sqm"]) / d["previous_vt1_vnd_sqm"]) * 100.0,
                        1,
                    )
                else:
                    d["yoy_adjustment_pct"] = None
                results.append(d)
            return results

    def import_state_price(self, payload: dict[str, Any], actor_id: str, actor_name: str) -> dict[str, Any]:
        price_id = str(uuid.uuid4())
        now = _utc_now()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO state_land_prices (
                    price_id, province_code, source_id, ward_or_area_name, street_name,
                    segment_from, segment_to, land_code, vt1_vnd_sqm, vt2_vnd_sqm,
                    vt3_vnd_sqm, vt4_vnd_sqm, verified_market_min_vnd_sqm,
                    verified_market_max_vnd_sqm, previous_vt1_vnd_sqm, source_agency,
                    legal_document, effective_date, official_url, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    price_id,
                    payload["province_code"].upper(),
                    payload["source_id"],
                    payload["ward_or_area_name"],
                    payload["street_name"],
                    payload.get("segment_from", "Đầu đường"),
                    payload.get("segment_to", "Cuối đường"),
                    payload["land_code"].upper(),
                    int(payload["vt1_vnd_sqm"]),
                    payload.get("vt2_vnd_sqm"),
                    payload.get("vt3_vnd_sqm"),
                    payload.get("vt4_vnd_sqm"),
                    payload.get("verified_market_min_vnd_sqm"),
                    payload.get("verified_market_max_vnd_sqm"),
                    payload.get("previous_vt1_vnd_sqm"),
                    payload["source_agency"],
                    payload["legal_document"],
                    payload["effective_date"],
                    payload["official_url"],
                    now,
                ),
            )
            conn.execute(
                "UPDATE provinces_34 SET price_sync_status = 'OFFICIAL_SYNCED' WHERE province_code = ?",
                (payload["province_code"].upper(),),
            )
            self._log_audit(conn, actor_id, actor_name, "IMPORT_STATE_PRICE", "state_land_prices", price_id, payload)
            row = conn.execute("SELECT * FROM state_land_prices WHERE price_id = ?", (price_id,)).fetchone()
        self._invalidate_provinces_cache()
        return dict(row)

    def list_zoning_polygons(
        self,
        *,
        province_code: str | None = None,
        bbox: tuple[float, float, float, float] | None = None,
    ) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if province_code:
                rows = conn.execute(
                    "SELECT * FROM zoning_polygons WHERE province_code = ?",
                    (province_code.strip().upper(),),
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM zoning_polygons").fetchall()

            results: list[dict[str, Any]] = []
            for r in rows:
                z_bbox = json.loads(r["bbox_json"])
                if bbox:
                    min_lng, min_lat, max_lng, max_lat = bbox
                    if z_bbox[2] < min_lng or z_bbox[0] > max_lng or z_bbox[3] < min_lat or z_bbox[1] > max_lat:
                        continue
                spec = LAND_USE_TT08.get(r["land_code"])
                results.append(
                    {
                        "zoning_id": r["zoning_id"],
                        "province_code": r["province_code"],
                        "source_id": r["source_id"],
                        "land_code": r["land_code"],
                        "land_name_vi": spec.name_vi if spec else r["land_code"],
                        "hex_color": spec.hex_color if spec else "#CBD5E1",
                        "legal_explanation": spec.legal_explanation if spec else "",
                        "is_buildable": spec.is_buildable if spec else False,
                        "is_public_acquisition": spec.is_public_acquisition if spec else False,
                        "zone_name": r["zone_name"],
                        "planning_period": r["planning_period"],
                        "plan_scale": r["plan_scale"],
                        "area_sqm": r["area_sqm"],
                        "wgs84_ring": json.loads(r["wgs84_ring_json"]),
                        "bbox": z_bbox,
                        "h3_res7": r["h3_res7"],
                        "quadkey_l14": r["quadkey_l14"],
                        "source_agency": r["source_agency"],
                        "legal_document": r["legal_document"],
                        "effective_date": r["effective_date"],
                        "official_url": r["official_url"],
                    }
                )
            return results

    def import_zoning_polygon(self, payload: dict[str, Any], actor_id: str, actor_name: str) -> dict[str, Any]:
        zoning_id = str(uuid.uuid4())
        now = _utc_now()
        ring = payload["wgs84_ring"]
        lngs = [float(p[0]) for p in ring]
        lats = [float(p[1]) for p in ring]
        bbox = [min(lngs), min(lats), max(lngs), max(lats)]
        c_lat = sum(lats) / len(lats)
        c_lng = sum(lngs) / len(lngs)

        # Auto-compute approximate planar area_sqm from WGS84 ring when not explicitly provided
        area_sqm = float(payload.get("area_sqm") or 0.0)
        if area_sqm <= 0.0 and len(ring) >= 3:
            import math
            cos_lat = math.cos(math.radians(c_lat))
            m_per_deg_lat = 111_132.92
            m_per_deg_lng = 111_319.49 * cos_lat
            pts = [(float(p[0]) * m_per_deg_lng, float(p[1]) * m_per_deg_lat) for p in ring]
            shoelace = 0.0
            for idx in range(len(pts)):
                x1, y1 = pts[idx]
                x2, y2 = pts[(idx + 1) % len(pts)]
                shoelace += x1 * y2 - x2 * y1
            area_sqm = round(abs(shoelace) * 0.5, 2)

        with self._connect() as conn:
            resolved_source_id = (payload.get("source_id") or "").strip()
            if not resolved_source_id:
                src_row = conn.execute(
                    "SELECT source_id FROM data_sources WHERE province_code = ? AND data_domain = 'PLANNING_MAP' LIMIT 1",
                    (payload["province_code"].upper(),),
                ).fetchone()
                resolved_source_id = src_row["source_id"] if src_row else "src-moc-national"

            conn.execute(
                """
                INSERT INTO zoning_polygons (
                    zoning_id, province_code, source_id, land_code, zone_name, planning_period,
                    plan_scale, max_density_pct, max_floors, road_setback_m, area_sqm,
                    wgs84_ring_json, bbox_json, h3_res7, quadkey_l14, source_agency,
                    legal_document, effective_date, official_url, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    zoning_id,
                    payload["province_code"].upper(),
                    resolved_source_id,
                    payload["land_code"].upper(),
                    payload["zone_name"],
                    payload.get("planning_period", "2021-2030"),
                    payload.get("plan_scale", "1/2000"),
                    payload.get("max_density_pct"),
                    payload.get("max_floors"),
                    payload.get("road_setback_m"),
                    area_sqm,
                    json.dumps(ring),
                    json.dumps(bbox),
                    latlng_to_h3_cell(c_lat, c_lng, 7),
                    latlng_to_quadkey(c_lat, c_lng, 14),
                    payload["source_agency"],
                    payload["legal_document"],
                    payload["effective_date"],
                    payload["official_url"],
                    now,
                ),
            )
            conn.execute(
                "UPDATE provinces_34 SET planning_sync_status = 'OFFICIAL_SYNCED' WHERE province_code = ?",
                (payload["province_code"].upper(),),
            )
            self._log_audit(conn, actor_id, actor_name, "IMPORT_ZONING_POLYGON", "zoning_polygons", zoning_id, {
                "province_code": payload["province_code"],
                "land_code": payload["land_code"],
                "zone_name": payload["zone_name"],
                "area_sqm": area_sqm,
            })
        self._invalidate_provinces_cache()
        return {"zoning_id": zoning_id, "bbox": bbox, "area_sqm": area_sqm}

    def save_parcel(self, payload: dict[str, Any], user_id: str | None) -> dict[str, Any]:
        parcel_id = str(uuid.uuid4())
        now = _utc_now()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO parcels (
                    parcel_id, province_code, map_sheet_no, parcel_no, land_code,
                    area_sqm, perimeter_m, central_meridian_deg, vn2000_vertices_json,
                    wgs84_ring_json, centroid_lat, centroid_lng, h3_res10, quadkey_l18,
                    origin_type, source_agency, legal_document, official_url,
                    created_by_user_id, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    parcel_id,
                    payload["province_code"].upper(),
                    int(payload.get("map_sheet_no", 1)),
                    int(payload.get("parcel_no", 1)),
                    payload.get("land_code"),
                    float(payload["area_sqm"]),
                    float(payload["perimeter_m"]),
                    float(payload["central_meridian_deg"]),
                    json.dumps(payload["vn2000_vertices"]),
                    json.dumps(payload["wgs84_ring"]),
                    float(payload["centroid_lat"]),
                    float(payload["centroid_lng"]),
                    latlng_to_h3_cell(float(payload["centroid_lat"]), float(payload["centroid_lng"]), 10),
                    latlng_to_quadkey(float(payload["centroid_lat"]), float(payload["centroid_lng"]), 18),
                    payload.get("origin_type", "USER_SURVEY"),
                    payload.get("source_agency", "Trích đo người dùng nạp thực tế"),
                    payload.get("legal_document", "Hồ sơ tọa độ VN-2000 người dùng"),
                    payload.get("official_url"),
                    user_id,
                    now,
                ),
            )
        return {"parcel_id": parcel_id, "created_at": now}

    def list_parcels_in_bbox(
        self,
        min_lng: float,
        min_lat: float,
        max_lng: float,
        max_lat: float,
        province_code: str | None = None,
    ) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if province_code:
                rows = conn.execute(
                    """
                    SELECT * FROM parcels
                    WHERE province_code = ?
                      AND centroid_lng BETWEEN ? AND ?
                      AND centroid_lat BETWEEN ? AND ?
                    LIMIT 300
                    """,
                    (province_code.upper(), min_lng, max_lng, min_lat, max_lat),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT * FROM parcels
                    WHERE centroid_lng BETWEEN ? AND ?
                      AND centroid_lat BETWEEN ? AND ?
                    LIMIT 300
                    """,
                    (min_lng, max_lng, min_lat, max_lat),
                ).fetchall()
            return [
                {
                    "parcel_id": r["parcel_id"],
                    "province_code": r["province_code"],
                    "map_sheet_no": r["map_sheet_no"],
                    "parcel_no": r["parcel_no"],
                    "land_code": r["land_code"],
                    "area_sqm": r["area_sqm"],
                    "perimeter_m": r["perimeter_m"],
                    "central_meridian_deg": r["central_meridian_deg"],
                    "vn2000_vertices": json.loads(r["vn2000_vertices_json"]),
                    "wgs84_ring": json.loads(r["wgs84_ring_json"]),
                    "centroid_lat": r["centroid_lat"],
                    "centroid_lng": r["centroid_lng"],
                    "h3_res10": r["h3_res10"],
                    "quadkey_l18": r["quadkey_l18"],
                    "origin_type": r["origin_type"],
                    "source_agency": r["source_agency"],
                    "legal_document": r["legal_document"],
                }
                for r in rows
            ]

    def list_heat_metrics(self, province_code: str | None = None) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if province_code:
                rows = conn.execute(
                    "SELECT * FROM heat_index_metrics WHERE province_code = ? ORDER BY composite_heat_score DESC",
                    (province_code.upper(),),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM heat_index_metrics ORDER BY composite_heat_score DESC"
                ).fetchall()
            return [dict(r) for r in rows]

    def upsert_heat_metric(self, payload: dict[str, Any], actor_id: str, actor_name: str) -> dict[str, Any]:
        metric_id = str(uuid.uuid4())
        now = _utc_now()
        p_score = float(payload["price_momentum_score"])
        s_score = float(payload["search_demand_score"])
        i_score = float(payload["infra_planning_score"])
        a_score = float(payload["auction_tx_score"])
        composite = round(p_score * 0.25 + s_score * 0.30 + i_score * 0.30 + a_score * 0.15, 2)
        c_lat = float(payload["centroid_lat"])
        c_lng = float(payload["centroid_lng"])
        h3_idx = latlng_to_h3_cell(c_lat, c_lng, 6)
        qk = latlng_to_quadkey(c_lat, c_lng, 12)

        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO heat_index_metrics (
                    metric_id, province_code, source_id, area_label, period_month,
                    h3_index, quadkey_l12, centroid_lat, centroid_lng,
                    price_momentum_score, search_demand_score, infra_planning_score,
                    auction_tx_score, composite_heat_score, search_hits,
                    source_agency, legal_document, effective_date, official_url, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
                """,
                (
                    metric_id,
                    payload["province_code"].upper(),
                    payload["source_id"],
                    payload["area_label"],
                    payload.get("period_month", now[:7] + "-01"),
                    h3_idx,
                    qk,
                    c_lat,
                    c_lng,
                    p_score,
                    s_score,
                    i_score,
                    a_score,
                    composite,
                    payload["source_agency"],
                    payload["legal_document"],
                    payload["effective_date"],
                    payload["official_url"],
                    now,
                ),
            )
            conn.execute(
                "UPDATE provinces_34 SET heat_sync_status = 'OFFICIAL_SYNCED' WHERE province_code = ?",
                (payload["province_code"].upper(),),
            )
            self._log_audit(conn, actor_id, actor_name, "UPSERT_HEAT_METRIC", "heat_index_metrics", metric_id, payload)
            row = conn.execute("SELECT * FROM heat_index_metrics WHERE metric_id = ?", (metric_id,)).fetchone()
        self._invalidate_provinces_cache()
        return dict(row)

    def list_audit_logs(self, limit: int = 50) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM admin_audit_logs ORDER BY log_id DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [
                {
                    "log_id": r["log_id"],
                    "actor_user_id": r["actor_user_id"],
                    "actor_name": r["actor_name"],
                    "action_type": r["action_type"],
                    "target_entity": r["target_entity"],
                    "target_id": r["target_id"],
                    "payload": json.loads(r["payload_json"]),
                    "created_at": r["created_at"],
                }
                for r in rows
            ]

    # ------------------------------------------------------------------
    # Persistent Per-User Location & Inspection History
    # ------------------------------------------------------------------
    def _row_to_history(self, r: sqlite3.Row) -> dict[str, Any]:
        return {
            "history_id": r["history_id"],
            "user_id": r["user_id"],
            "province_code": r["province_code"],
            "province_name": r["province_name"],
            "place_title": r["place_title"],
            "place_subtitle": r["place_subtitle"],
            "place_type": r["place_type"],
            "lat": float(r["lat"]),
            "lng": float(r["lng"]),
            "zoom": int(r["zoom"]),
            "bbox": json.loads(r["bbox_json"]) if r["bbox_json"] else None,
            "boundary_geojson": json.loads(r["boundary_geojson_json"]) if r["boundary_geojson_json"] else None,
            "vn2000_x": float(r["vn2000_x"]) if r["vn2000_x"] is not None else None,
            "vn2000_y": float(r["vn2000_y"]) if r["vn2000_y"] is not None else None,
            "central_meridian_deg": float(r["central_meridian_deg"]) if r["central_meridian_deg"] is not None else None,
            "planning_alert_level": r["planning_alert_level"],
            "planning_land_code": r["planning_land_code"],
            "is_pinned": bool(r["is_pinned"]),
            "note": r["note"],
            "created_at": r["created_at"],
            "updated_at": r["updated_at"],
        }

    def list_location_history(
        self,
        user_id: str,
        *,
        pinned_only: bool = False,
        q: str | None = None,
        limit: int = 60,
    ) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if pinned_only:
                rows = conn.execute(
                    """
                    SELECT * FROM location_history
                    WHERE user_id = ? AND is_pinned = 1
                    ORDER BY updated_at DESC
                    LIMIT ?
                    """,
                    (user_id, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT * FROM location_history
                    WHERE user_id = ?
                    ORDER BY is_pinned DESC, updated_at DESC
                    LIMIT ?
                    """,
                    (user_id, limit),
                ).fetchall()
            items = [self._row_to_history(r) for r in rows]
            if q and q.strip():
                needle = q.strip().lower()
                items = [
                    it
                    for it in items
                    if needle in (it["place_title"] or "").lower()
                    or needle in (it["place_subtitle"] or "").lower()
                    or needle in (it["province_name"] or "").lower()
                    or needle in (it["note"] or "").lower()
                ]
            return items

    def save_location_history(self, user_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        now = _utc_now()
        lat = round(float(payload["lat"]), 7)
        lng = round(float(payload["lng"]), 7)
        title = str(payload["place_title"]).strip()

        with self._connect() as conn:
            # Smart dedup: if user already saved this same place (within ~60m + same title), bump it to top!
            existing = conn.execute(
                """
                SELECT * FROM location_history
                WHERE user_id = ?
                  AND LOWER(place_title) = LOWER(?)
                  AND ABS(lat - ?) < 0.0006
                  AND ABS(lng - ?) < 0.0006
                LIMIT 1
                """,
                (user_id, title, lat, lng),
            ).fetchone()

            if existing:
                new_pinned = 1 if (payload.get("is_pinned") or existing["is_pinned"]) else 0
                new_note = payload["note"] if payload.get("note") is not None else existing["note"]
                new_alert = payload.get("planning_alert_level") or existing["planning_alert_level"]
                new_code = payload.get("planning_land_code") or existing["planning_land_code"]
                new_bbox_json = json.dumps(payload["bbox"]) if payload.get("bbox") else existing["bbox_json"]
                new_boundary_json = (
                    json.dumps(payload["boundary_geojson"])
                    if payload.get("boundary_geojson")
                    else existing["boundary_geojson_json"]
                )
                conn.execute(
                    """
                    UPDATE location_history
                    SET place_subtitle = ?, zoom = ?, bbox_json = ?, boundary_geojson_json = ?,
                        planning_alert_level = ?, planning_land_code = ?,
                        is_pinned = ?, note = ?, updated_at = ?
                    WHERE history_id = ?
                    """,
                    (
                        payload.get("place_subtitle") or existing["place_subtitle"],
                        int(payload.get("zoom") or existing["zoom"]),
                        new_bbox_json,
                        new_boundary_json,
                        new_alert,
                        new_code,
                        new_pinned,
                        new_note,
                        now,
                        existing["history_id"],
                    ),
                )
                row = conn.execute(
                    "SELECT * FROM location_history WHERE history_id = ?",
                    (existing["history_id"],),
                ).fetchone()
                return self._row_to_history(row)

            history_id = str(uuid.uuid4())
            conn.execute(
                """
                INSERT INTO location_history (
                    history_id, user_id, province_code, province_name, place_title, place_subtitle,
                    place_type, lat, lng, zoom, bbox_json, boundary_geojson_json,
                    vn2000_x, vn2000_y, central_meridian_deg,
                    planning_alert_level, planning_land_code, is_pinned, note, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    history_id,
                    user_id,
                    str(payload["province_code"]).upper(),
                    str(payload["province_name"]),
                    title,
                    payload.get("place_subtitle"),
                    str(payload.get("place_type", "LOCATION")).upper(),
                    lat,
                    lng,
                    int(payload.get("zoom", 15)),
                    json.dumps(payload["bbox"]) if payload.get("bbox") else None,
                    json.dumps(payload["boundary_geojson"]) if payload.get("boundary_geojson") else None,
                    payload.get("vn2000_x"),
                    payload.get("vn2000_y"),
                    payload.get("central_meridian_deg"),
                    payload.get("planning_alert_level"),
                    payload.get("planning_land_code"),
                    1 if payload.get("is_pinned") else 0,
                    payload.get("note"),
                    now,
                    now,
                ),
            )
            # Keep history table tidy per user (cap unpinned items to 120 newest)
            conn.execute(
                """
                DELETE FROM location_history
                WHERE user_id = ? AND is_pinned = 0 AND history_id NOT IN (
                    SELECT history_id FROM location_history
                    WHERE user_id = ? AND is_pinned = 0
                    ORDER BY updated_at DESC LIMIT 120
                )
                """,
                (user_id, user_id),
            )
            row = conn.execute(
                "SELECT * FROM location_history WHERE history_id = ?",
                (history_id,),
            ).fetchone()
            return self._row_to_history(row)

    def update_location_history(
        self,
        user_id: str,
        history_id: str,
        *,
        is_pinned: bool | None = None,
        note: str | None = None,
    ) -> dict[str, Any] | None:
        now = _utc_now()
        with self._connect() as conn:
            existing = conn.execute(
                "SELECT * FROM location_history WHERE history_id = ? AND user_id = ?",
                (history_id, user_id),
            ).fetchone()
            if not existing:
                return None
            conn.execute(
                """
                UPDATE location_history
                SET is_pinned = ?, note = ?, updated_at = ?
                WHERE history_id = ? AND user_id = ?
                """,
                (
                    int(is_pinned) if is_pinned is not None else int(existing["is_pinned"]),
                    note if note is not None else existing["note"],
                    now,
                    history_id,
                    user_id,
                ),
            )
            row = conn.execute(
                "SELECT * FROM location_history WHERE history_id = ?",
                (history_id,),
            ).fetchone()
            return self._row_to_history(row)

    def delete_location_history(self, user_id: str, history_id: str) -> bool:
        with self._connect() as conn:
            cur = conn.execute(
                "DELETE FROM location_history WHERE history_id = ? AND user_id = ?",
                (history_id, user_id),
            )
            return cur.rowcount > 0

    def clear_location_history(self, user_id: str, *, include_pinned: bool = False) -> int:
        with self._connect() as conn:
            if include_pinned:
                cur = conn.execute("DELETE FROM location_history WHERE user_id = ?", (user_id,))
            else:
                cur = conn.execute(
                    "DELETE FROM location_history WHERE user_id = ? AND is_pinned = 0",
                    (user_id,),
                )
            return cur.rowcount

    def _log_audit(
        self,
        conn: sqlite3.Connection,
        actor_id: str | None,
        actor_name: str,
        action_type: str,
        target_entity: str,
        target_id: str,
        payload: dict[str, Any],
    ) -> None:
        conn.execute(
            """
            INSERT INTO admin_audit_logs (
                actor_user_id, actor_name, action_type, target_entity, target_id, payload_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (actor_id, actor_name, action_type, target_entity, target_id, json.dumps(payload, ensure_ascii=False), _utc_now()),
        )


repo = DiaChinhRepository()
