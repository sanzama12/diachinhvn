-- ============================================================================
-- DiaChinhVN Pro - PostgreSQL 16 + PostGIS 3.4 Production Spatial Schema
-- Tiêu chuẩn:
--   - Nghị quyết 202/2025/QH15 (34 Tỉnh/Thành phố trực thuộc Trung ương)
--   - Quyết định 05/2007/QĐ-BTNMT (Hệ tọa độ VN-2000 Helmert 7 tham số)
--   - Thông tư 08/2024/TT-BTNMT (Phụ lục II & V - Mã loại đất & Mã màu RGB)
--   - Luật Đất đai 2024 (31/2024/QH15) & Nghị định 101/2024/NĐ-CP
--   - Zero-Hallucination Data Integrity Policy (Source Provenance Mandatory)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ----------------------------------------------------------------------------
-- 0. ENUM TYPES
-- ----------------------------------------------------------------------------
DO $$ BEGIN
    CREATE TYPE user_role_enum AS ENUM ('USER', 'ADMIN', 'DATA_STEWARD');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE account_status_enum AS ENUM ('PENDING_APPROVAL', 'APPROVED', 'SUSPENDED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE data_sync_status_enum AS ENUM ('OFFICIAL_SYNCED', 'PARTIAL_SYNCED', 'UNSYNCED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE source_type_enum AS ENUM ('WMS', 'XYZ', 'MVT', 'GEOJSON', 'PDF_DECISION', 'PORTAL_WEB', 'SENTINEL_STAC');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE legal_readiness_enum AS ENUM ('GREEN', 'AMBER', 'RED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ----------------------------------------------------------------------------
-- 1. CÂY HÀNH CHÍNH 34 TỈNH/THÀNH PHỐ SAU SẮP XẾP (NGHỊ QUYẾT 202/2025/QH15)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS provinces_34 (
    province_code        VARCHAR(12) PRIMARY KEY,            -- VD: VN-HN, VN-HCM, VN-DN, VN-LD
    name_vi              VARCHAR(120) NOT NULL UNIQUE,       -- Tên chính thức sau sáp nhập
    short_name           VARCHAR(80) NOT NULL,
    admin_type           VARCHAR(40) NOT NULL,               -- 'Thành phố trực thuộc TW' | 'Tỉnh'
    region               VARCHAR(60) NOT NULL,               -- Vùng kinh tế - xã hội
    capital_name         VARCHAR(120) NOT NULL,              -- Trung tâm hành chính
    merged_from          JSONB NOT NULL DEFAULT '[]'::jsonb, -- Danh sách tỉnh/TP cũ hợp nhất
    is_merged            BOOLEAN NOT NULL DEFAULT FALSE,

    -- Thông số hệ tọa độ VN-2000 (QĐ 05/2007/QĐ-BTNMT & Quy chuẩn sau 01/07/2025)
    central_meridian_deg DOUBLE PRECISION NOT NULL,          -- Kinh tuyến trục chuẩn (độ thập phân, VD: 105.0, 105.75)
    zone_width_deg       SMALLINT NOT NULL DEFAULT 3 CHECK (zone_width_deg IN (3, 6)),
    scale_factor         DOUBLE PRECISION NOT NULL DEFAULT 0.9999,
    epsg_vn2000          INTEGER,                            -- Mã EPSG tương ứng (nếu có)
    legacy_meridians     JSONB NOT NULL DEFAULT '[]'::jsonb, -- Kinh tuyến trục hồ sơ cũ trước 01/07/2025

    -- Tâm & hộp bao không gian (WGS-84 EPSG:4326)
    centroid_lat         DOUBLE PRECISION NOT NULL,
    centroid_lng         DOUBLE PRECISION NOT NULL,
    bbox_min_lng         DOUBLE PRECISION NOT NULL,
    bbox_min_lat         DOUBLE PRECISION NOT NULL,
    bbox_max_lng         DOUBLE PRECISION NOT NULL,
    bbox_max_lat         DOUBLE PRECISION NOT NULL,
    geom                 GEOMETRY(MultiPolygon, 4326),

    -- Cổng thông tin quy hoạch công khai chính thống & trạng thái đồng bộ
    official_portal_url  TEXT NOT NULL,
    national_portal_url  TEXT NOT NULL DEFAULT 'https://quyhoach.xaydung.gov.vn',
    planning_sync_status data_sync_status_enum NOT NULL DEFAULT 'UNSYNCED',
    price_sync_status    data_sync_status_enum NOT NULL DEFAULT 'UNSYNCED',
    heat_sync_status     data_sync_status_enum NOT NULL DEFAULT 'UNSYNCED',

    -- Chỉ mục không gian phân cấp
    h3_res5              VARCHAR(20),
    quadkey_l8           VARCHAR(16),

    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_provinces_34_geom ON provinces_34 USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_provinces_34_h3 ON provinces_34 (h3_res5);
CREATE INDEX IF NOT EXISTS idx_provinces_34_quadkey ON provinces_34 (quadkey_l8);
CREATE INDEX IF NOT EXISTS idx_provinces_34_name_trgm ON provinces_34 USING GIN (name_vi gin_trgm_ops);

-- ----------------------------------------------------------------------------
-- 2. ĐƠN VỊ HÀNH CHÍNH CẤP XÃ / PHƯỜNG / TUYẾN ĐƯỜNG (CÂY HÀNH CHÍNH CHUẨN HÓA)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS admin_units (
    unit_id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    province_code        VARCHAR(12) NOT NULL REFERENCES provinces_34(province_code) ON DELETE CASCADE,
    parent_unit_id       UUID REFERENCES admin_units(unit_id) ON DELETE CASCADE,
    unit_code            VARCHAR(32) NOT NULL UNIQUE,
    unit_level           VARCHAR(24) NOT NULL CHECK (unit_level IN ('WARD_COMMUNE', 'DISTRICT_LEGACY', 'STREET_SEGMENT')),
    name_vi              VARCHAR(180) NOT NULL,
    normalized_name      TEXT GENERATED ALWAYS AS (LOWER(name_vi)) STORED,
    centroid_lat         DOUBLE PRECISION,
    centroid_lng         DOUBLE PRECISION,
    geom                 GEOMETRY(Geometry, 4326),
    h3_res8              VARCHAR(20),
    quadkey_l13          VARCHAR(20),
    sync_status          data_sync_status_enum NOT NULL DEFAULT 'UNSYNCED',
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_units_province_level ON admin_units (province_code, unit_level);
CREATE INDEX IF NOT EXISTS idx_admin_units_parent ON admin_units (parent_unit_id);
CREATE INDEX IF NOT EXISTS idx_admin_units_geom ON admin_units USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_admin_units_h3 ON admin_units (h3_res8);
CREATE INDEX IF NOT EXISTS idx_admin_units_quadkey ON admin_units (quadkey_l13);
CREATE INDEX IF NOT EXISTS idx_admin_units_name_trgm ON admin_units USING GIN (normalized_name gin_trgm_ops);

-- ----------------------------------------------------------------------------
-- 3. DANH MỤC NGUỒN DỮ LIỆU CÔNG KHAI CHÍNH THỐNG (ZERO-HALLUCINATION PROVENANCE)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS data_sources (
    source_id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    province_code        VARCHAR(12) REFERENCES provinces_34(province_code) ON DELETE SET NULL,
    source_name          VARCHAR(220) NOT NULL,
    source_type          source_type_enum NOT NULL,
    data_domain          VARCHAR(40) NOT NULL CHECK (data_domain IN ('PLANNING_MAP', 'STATE_LAND_PRICE', 'CADASTRE_PARCEL', 'AUCTION_MARKET', 'SATELLITE_IMAGERY')),
    source_agency        VARCHAR(200) NOT NULL,              -- VD: UBND TP. Hà Nội, Sở NN&MT
    legal_document       VARCHAR(240) NOT NULL,              -- VD: Quyết định 71/2024/QĐ-UBND
    effective_date       DATE,
    expiry_date          DATE,
    official_url         TEXT NOT NULL,
    service_endpoint     TEXT,                               -- WMS/XYZ/MVT URL thực tế (nếu có)
    wms_layers           VARCHAR(200),
    is_active            BOOLEAN NOT NULL DEFAULT TRUE,
    is_verified_official BOOLEAN NOT NULL DEFAULT TRUE,
    last_synced_at       TIMESTAMPTZ,
    notes                TEXT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_data_sources_province_domain ON data_sources (province_code, data_domain, is_active);

-- ----------------------------------------------------------------------------
-- 4. BẢNG MÃ LOẠI ĐẤT CHUẨN THÔNG TƯ 08/2024/TT-BTNMT (PHỤ LỤC II & V)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS land_use_codes_tt08 (
    land_code            VARCHAR(12) PRIMARY KEY,            -- ODT, ONT, LUC, CLN, TMD, SKC, DGT, DTL, CQP, RSX...
    name_vi              VARCHAR(180) NOT NULL,
    land_group           VARCHAR(80) NOT NULL,               -- Nhóm đất nông nghiệp / Phi nông nghiệp / Chưa sử dụng
    color_number         SMALLINT,                           -- Số màu theo Phụ lục V Thông tư 08/2024
    rgb_r                SMALLINT NOT NULL,
    rgb_g                SMALLINT NOT NULL,
    rgb_b                SMALLINT NOT NULL,
    hex_color            CHAR(7) NOT NULL,
    is_buildable         BOOLEAN NOT NULL DEFAULT FALSE,
    is_convertible       BOOLEAN NOT NULL DEFAULT FALSE,
    is_public_acquisition BOOLEAN NOT NULL DEFAULT FALSE,
    legal_explanation    TEXT NOT NULL,
    reference_clause     VARCHAR(160) NOT NULL DEFAULT 'Phụ lục II & V - Thông tư 08/2024/TT-BTNMT'
);

-- ----------------------------------------------------------------------------
-- 5. LỚP QUY HOẠCH SỬ DỤNG ĐẤT / QUY HOẠCH PHÂN KHU 1/2000 (ZONING POLYGONS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS zoning_polygons (
    zoning_id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    province_code        VARCHAR(12) NOT NULL REFERENCES provinces_34(province_code) ON DELETE CASCADE,
    admin_unit_id        UUID REFERENCES admin_units(unit_id) ON DELETE SET NULL,
    source_id            UUID NOT NULL REFERENCES data_sources(source_id) ON DELETE RESTRICT,
    land_code            VARCHAR(12) NOT NULL REFERENCES land_use_codes_tt08(land_code),
    zone_name            VARCHAR(220) NOT NULL,
    planning_period      VARCHAR(40) NOT NULL DEFAULT '2021-2030',
    plan_scale           VARCHAR(20) NOT NULL DEFAULT '1/2000', -- 1/500, 1/2000, 1/5000, 1/25000
    max_density_pct      NUMERIC(5, 2),
    max_floors           SMALLINT,
    road_setback_m       NUMERIC(6, 2),                      -- Hành lang lộ giới (m)
    area_sqm             DOUBLE PRECISION NOT NULL,
    geom                 GEOMETRY(MultiPolygon, 4326) NOT NULL,
    geom_simplified_z12  GEOMETRY(MultiPolygon, 4326),       -- Douglas-Peucker cho Zoom 11-14
    h3_res7              VARCHAR(20) NOT NULL,
    quadkey_l14          VARCHAR(20) NOT NULL,

    -- Provenance bắt buộc (denormalized cho truy vấn <10ms)
    source_agency        VARCHAR(200) NOT NULL,
    legal_document       VARCHAR(240) NOT NULL,
    effective_date       DATE NOT NULL,
    official_url         TEXT NOT NULL,

    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_zoning_geom ON zoning_polygons USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_zoning_geom_z12 ON zoning_polygons USING GIST (geom_simplified_z12);
CREATE INDEX IF NOT EXISTS idx_zoning_province_code ON zoning_polygons (province_code, land_code);
CREATE INDEX IF NOT EXISTS idx_zoning_h3 ON zoning_polygons (h3_res7);
CREATE INDEX IF NOT EXISTS idx_zoning_quadkey ON zoning_polygons (quadkey_l14);

-- ----------------------------------------------------------------------------
-- 6. RANH GIỚI THỬA ĐẤT ĐỊA CHÍNH (PARCELS - STREAMING ZOOM 15-22)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS parcels (
    parcel_id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    province_code        VARCHAR(12) NOT NULL REFERENCES provinces_34(province_code) ON DELETE CASCADE,
    admin_unit_id        UUID REFERENCES admin_units(unit_id) ON DELETE SET NULL,
    source_id            UUID REFERENCES data_sources(source_id) ON DELETE SET NULL,
    map_sheet_no         INTEGER NOT NULL,                   -- Số tờ bản đồ
    parcel_no            INTEGER NOT NULL,                   -- Số thửa
    land_code            VARCHAR(12) REFERENCES land_use_codes_tt08(land_code),
    area_sqm             DOUBLE PRECISION NOT NULL,
    perimeter_m          DOUBLE PRECISION,
    central_meridian_deg DOUBLE PRECISION NOT NULL,          -- Kinh tuyến trục gốc khi đo đạc
    vn2000_vertices      JSONB NOT NULL,                     -- Mảng [{index, x_northing, y_easting, edge_length_m}]
    geom                 GEOMETRY(Polygon, 4326) NOT NULL,
    centroid_geom        GEOMETRY(Point, 4326) GENERATED ALWAYS AS (ST_Centroid(geom)) STORED,
    h3_res10             VARCHAR(20) NOT NULL,
    quadkey_l18          VARCHAR(24) NOT NULL,

    -- Trạng thái nguồn (Chính thống hay Do người dùng/Admin nạp từ trích đo)
    origin_type          VARCHAR(32) NOT NULL DEFAULT 'USER_SURVEY' CHECK (origin_type IN ('OFFICIAL_CADASTRE', 'USER_SURVEY', 'BENCHMARK_TEST')),
    source_agency        VARCHAR(200) NOT NULL,
    legal_document       VARCHAR(240) NOT NULL,
    effective_date       DATE,
    official_url         TEXT,
    created_by_user_id   UUID,

    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (province_code, admin_unit_id, map_sheet_no, parcel_no)
);

CREATE INDEX IF NOT EXISTS idx_parcels_geom ON parcels USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_parcels_centroid ON parcels USING GIST (centroid_geom);
CREATE INDEX IF NOT EXISTS idx_parcels_lookup ON parcels (province_code, map_sheet_no, parcel_no);
CREATE INDEX IF NOT EXISTS idx_parcels_h3 ON parcels (h3_res10);
CREATE INDEX IF NOT EXISTS idx_parcels_quadkey ON parcels (quadkey_l18);

-- ----------------------------------------------------------------------------
-- 7. BẢNG GIÁ ĐẤT NHÀ NƯỚC CHUẨN VT1-VT4 (STATE LAND PRICES)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS state_land_prices (
    price_id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    province_code        VARCHAR(12) NOT NULL REFERENCES provinces_34(province_code) ON DELETE CASCADE,
    admin_unit_id        UUID REFERENCES admin_units(unit_id) ON DELETE SET NULL,
    source_id            UUID NOT NULL REFERENCES data_sources(source_id) ON DELETE RESTRICT,
    ward_or_area_name    VARCHAR(180) NOT NULL,
    street_name          VARCHAR(220) NOT NULL,
    segment_from         VARCHAR(180) NOT NULL DEFAULT 'Đầu đường',
    segment_to           VARCHAR(180) NOT NULL DEFAULT 'Cuối đường',
    land_code            VARCHAR(12) NOT NULL REFERENCES land_use_codes_tt08(land_code),

    -- Đơn giá Nhà nước (VNĐ/m²) - NULL nếu văn bản tỉnh quy định theo hệ số chưa bóc tách
    vt1_vnd_sqm          BIGINT NOT NULL CHECK (vt1_vnd_sqm > 0),
    vt2_vnd_sqm          BIGINT CHECK (vt2_vnd_sqm IS NULL OR vt2_vnd_sqm > 0),
    vt3_vnd_sqm          BIGINT CHECK (vt3_vnd_sqm IS NULL OR vt3_vnd_sqm > 0),
    vt4_vnd_sqm          BIGINT CHECK (vt4_vnd_sqm IS NULL OR vt4_vnd_sqm > 0),

    -- Biên độ tham khảo giao dịch công khai/đấu giá (chỉ lưu khi có nguồn, tuyệt đối không bịa)
    verified_market_min_vnd_sqm BIGINT,
    verified_market_max_vnd_sqm BIGINT,
    previous_vt1_vnd_sqm        BIGINT,                      -- Giá kỳ trước (để tính % biến động thực tế)

    -- Metadata nguồn gốc pháp lý bắt buộc
    source_agency        VARCHAR(200) NOT NULL,
    legal_document       VARCHAR(240) NOT NULL,
    effective_date       DATE NOT NULL,
    official_url         TEXT NOT NULL,
    search_text          TEXT GENERATED ALWAYS AS (LOWER(ward_or_area_name || ' ' || street_name || ' ' || segment_from || ' ' || segment_to)) STORED,

    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_state_prices_province_land ON state_land_prices (province_code, land_code, vt1_vnd_sqm DESC);
CREATE INDEX IF NOT EXISTS idx_state_prices_search_trgm ON state_land_prices USING GIN (search_text gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_state_prices_effective ON state_land_prices (effective_date DESC);

-- ----------------------------------------------------------------------------
-- 8. CHỈ SỐ ĐỘ HOT KHU VỰC (HEAT INDEX 0-100 THEO H3 HEXAGON)
-- Trọng số: Biến động giá 25% + Sức cầu tra cứu 30% + Động lực hạ tầng/QH 30% + Giao dịch/Đấu giá 15%
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS heat_index_metrics (
    metric_id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    province_code        VARCHAR(12) NOT NULL REFERENCES provinces_34(province_code) ON DELETE CASCADE,
    admin_unit_id        UUID REFERENCES admin_units(unit_id) ON DELETE SET NULL,
    source_id            UUID NOT NULL REFERENCES data_sources(source_id) ON DELETE RESTRICT,
    area_label           VARCHAR(180) NOT NULL,
    period_month         DATE NOT NULL,                      -- Ngày đầu tháng kỳ thống kê (YYYY-MM-01)
    h3_index             VARCHAR(20) NOT NULL,
    quadkey_l12          VARCHAR(20) NOT NULL,
    centroid_lat         DOUBLE PRECISION NOT NULL,
    centroid_lng         DOUBLE PRECISION NOT NULL,
    geom                 GEOMETRY(Polygon, 4326),

    -- 4 Thành phần chuẩn hóa 0-100
    price_momentum_score NUMERIC(5, 2) NOT NULL CHECK (price_momentum_score BETWEEN 0 AND 100), -- 25%
    search_demand_score  NUMERIC(5, 2) NOT NULL CHECK (search_demand_score BETWEEN 0 AND 100),  -- 30%
    infra_planning_score NUMERIC(5, 2) NOT NULL CHECK (infra_planning_score BETWEEN 0 AND 100), -- 30%
    auction_tx_score     NUMERIC(5, 2) NOT NULL CHECK (auction_tx_score BETWEEN 0 AND 100),     -- 15%

    -- Chỉ số tổng hợp tính tự động bằng công thức chuẩn
    composite_heat_score NUMERIC(5, 2) GENERATED ALWAYS AS (
        ROUND(
            price_momentum_score * 0.25 +
            search_demand_score  * 0.30 +
            infra_planning_score * 0.30 +
            auction_tx_score     * 0.15,
            2
        )
    ) STORED,

    -- Provenance nguồn gốc minh bạch
    source_agency        VARCHAR(200) NOT NULL,
    legal_document       VARCHAR(240) NOT NULL,
    effective_date       DATE NOT NULL,
    official_url         TEXT NOT NULL,

    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (province_code, h3_index, period_month)
);

CREATE INDEX IF NOT EXISTS idx_heat_metrics_province_period ON heat_index_metrics (province_code, period_month DESC, composite_heat_score DESC);
CREATE INDEX IF NOT EXISTS idx_heat_metrics_h3 ON heat_index_metrics (h3_index);
CREATE INDEX IF NOT EXISTS idx_heat_metrics_quadkey ON heat_index_metrics (quadkey_l12);
CREATE INDEX IF NOT EXISTS idx_heat_metrics_geom ON heat_index_metrics USING GIST (geom);

-- ----------------------------------------------------------------------------
-- 9. NGƯỜI DÙNG & PHÂN QUYỀN TẬP TRUNG (RBAC + 5 FEATURE FLAGS ĐỘC LẬP)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    user_id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email                VARCHAR(160) UNIQUE,
    phone                VARCHAR(24) UNIQUE,
    full_name            VARCHAR(140) NOT NULL,
    organization         VARCHAR(180),
    password_hash        TEXT NOT NULL,
    role                 user_role_enum NOT NULL DEFAULT 'USER',
    status               account_status_enum NOT NULL DEFAULT 'PENDING_APPROVAL',
    approved_by          UUID REFERENCES users(user_id) ON DELETE SET NULL,
    approved_at          TIMESTAMPTZ,
    last_login_at        TIMESTAMPTZ,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_email_or_phone CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_users_status_role ON users (status, role);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users (created_at DESC);

CREATE TABLE IF NOT EXISTS user_feature_flags (
    user_id              UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    perm_state_price     BOOLEAN NOT NULL DEFAULT FALSE,     -- 1. Tra cứu & Thống kê Bảng giá đất chuẩn Nhà nước (VT1-VT4)
    perm_planning_map    BOOLEAN NOT NULL DEFAULT FALSE,     -- 2. Xem lớp Bản đồ Quy hoạch công khai & Giải mã loại đất
    perm_heat_index      BOOLEAN NOT NULL DEFAULT FALSE,     -- 3. Xem Bản đồ nhiệt Độ Hot khu vực (0-100)
    perm_parcel_vn2000   BOOLEAN NOT NULL DEFAULT FALSE,     -- 4. Định vị thửa đất VN-2000, OCR Sổ đỏ, vẽ ranh & tính chồng lấn
    perm_legal_prescreen BOOLEAN NOT NULL DEFAULT FALSE,     -- 5. Sàng lọc khả năng cấp sổ đỏ (Luật Đất đai 2024 & NĐ 101/2024)
    updated_by           UUID REFERENCES users(user_id) ON DELETE SET NULL,
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Nhật ký thao tác Admin & cập nhật dữ liệu nguồn chính thức
CREATE TABLE IF NOT EXISTS admin_audit_logs (
    log_id               BIGSERIAL PRIMARY KEY,
    actor_user_id        UUID REFERENCES users(user_id) ON DELETE SET NULL,
    action_type          VARCHAR(64) NOT NULL,               -- APPROVE_USER, TOGGLE_FLAG, UPSERT_SOURCE, IMPORT_ZONING, IMPORT_PRICE
    target_entity        VARCHAR(64) NOT NULL,
    target_id            VARCHAR(120) NOT NULL,
    payload              JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON admin_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON admin_audit_logs (actor_user_id, created_at DESC);

-- Lịch sử tra cứu & Vị trí đã ghim của từng người dùng
CREATE TABLE IF NOT EXISTS location_history (
    history_id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id              UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    province_code        VARCHAR(12) NOT NULL REFERENCES provinces_34(province_code),
    province_name        VARCHAR(120) NOT NULL,
    place_title          VARCHAR(240) NOT NULL,
    place_subtitle       TEXT,
    place_type           VARCHAR(24) NOT NULL DEFAULT 'LOCATION',
    lat                  DOUBLE PRECISION NOT NULL,
    lng                  DOUBLE PRECISION NOT NULL,
    zoom                 SMALLINT NOT NULL DEFAULT 15,
    bbox_json            JSONB,
    boundary_geojson     JSONB,
    vn2000_x             DOUBLE PRECISION,
    vn2000_y             DOUBLE PRECISION,
    central_meridian_deg DOUBLE PRECISION,
    planning_alert_level VARCHAR(32),
    planning_land_code   VARCHAR(12),
    is_pinned            BOOLEAN NOT NULL DEFAULT FALSE,
    note                 TEXT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_location_history_user_updated
    ON location_history (user_id, is_pinned DESC, updated_at DESC);

-- ----------------------------------------------------------------------------
-- 10. HÀM KHÔNG GIAN POSTGIS: CHỒNG LẤN QUY HOẠCH (SPATIAL OVERLAY ENGINE)
-- Tính diện tích (m²) & tỷ lệ (%) chính xác trên hệ chiếu phẳng cục bộ
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_calculate_parcel_zoning_overlay(
    p_parcel_wkt TEXT,
    p_province_code VARCHAR(12),
    p_local_srid INTEGER DEFAULT 3405 -- UTM Zone 48N / VN-2000 local planar projection
)
RETURNS TABLE (
    zoning_id UUID,
    land_code VARCHAR(12),
    land_name_vi VARCHAR(180),
    hex_color CHAR(7),
    zone_name VARCHAR(220),
    overlap_area_sqm DOUBLE PRECISION,
    overlap_ratio_pct DOUBLE PRECISION,
    source_agency VARCHAR(200),
    legal_document VARCHAR(240),
    effective_date DATE,
    official_url TEXT
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_parcel_geom GEOMETRY(Polygon, 4326);
    v_parcel_area_sqm DOUBLE PRECISION;
BEGIN
    v_parcel_geom := ST_SetSRID(ST_GeomFromText(p_parcel_wkt), 4326);
    v_parcel_area_sqm := ST_Area(ST_Transform(v_parcel_geom, p_local_srid));

    IF v_parcel_area_sqm <= 0 THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        z.zoning_id,
        z.land_code,
        l.name_vi AS land_name_vi,
        l.hex_color,
        z.zone_name,
        ROUND(ST_Area(ST_Transform(ST_Intersection(v_parcel_geom, z.geom), p_local_srid))::numeric, 2)::DOUBLE PRECISION AS overlap_area_sqm,
        ROUND(((ST_Area(ST_Transform(ST_Intersection(v_parcel_geom, z.geom), p_local_srid)) / v_parcel_area_sqm) * 100.0)::numeric, 2)::DOUBLE PRECISION AS overlap_ratio_pct,
        z.source_agency,
        z.legal_document,
        z.effective_date,
        z.official_url
    FROM zoning_polygons z
    INNER JOIN land_use_codes_tt08 l ON l.land_code = z.land_code
    WHERE z.province_code = p_province_code
      AND ST_Intersects(v_parcel_geom, z.geom)
    ORDER BY overlap_area_sqm DESC;
END;
$$;
