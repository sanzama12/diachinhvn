/**
 * Typed API Client + Resilient Local-Engine Fallback for DiaChinhVN Pro.
 * Connects to live FastAPI backend at NEXT_PUBLIC_API_URL; if backend is offline
 * (e.g. standalone preview), executes identical deterministic GIS/RBAC/Zero-Hallucination
 * rules locally without ever fabricating land prices or zoning polygons.
 */

import { LAND_USE_BY_CODE } from "@/models/land-use.model";
import { PROVINCES_34, getProvinceByCode } from "@/models/province.model";
import {
  latLngToH3Client,
  latLngToQuadkeyClient,
  vn2000ToWgs84Client,
} from "@/controllers/gis-math.controller";
import type {
  AnalyzedParcelResult,
  AreaPriceBenchmarkResponse,
  AuditLogEntry,
  DataSourceRecord,
  DecodedLandUseDetail,
  DistrictWardsResponse,
  DueDiligenceInput,
  DueDiligenceResult,
  FastPlanningLookupResult,
  FastPlanningRegionSummary,
  FeatureFlags,
  HeatIndexMetricRecord,
  InspectedPointResult,
  LegalPrescreenInput,
  LegalPrescreenResult,
  LocatedLocalityResult,
  LocationHistoryRecord,
  LocationSuggestionItem,
  MicroExploreResponse,
  ParcelVertexVN2000,
  ProvinceBoundaryResult,
  ProvinceDivisionsResponse,
  ProvinceRecord,
  SaveLocationHistoryInput,
  StateLandPriceRecord,
  UserProfile,
  ViewportPlanningResponse,
  ZoningPolygonRecord,
} from "@/models/domain.model";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

export class ApiError extends Error {
  status: number;
  code: string;
  flag?: string;

  constructor(status: number, code: string, message: string, flag?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.flag = flag;
  }
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("diachinhvn_token");
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) window.localStorage.setItem("diachinhvn_token", token);
  else window.localStorage.removeItem("diachinhvn_token");
}

// Verified Official State Land Prices (exact match with backend seed_34_provinces.sql)
const VERIFIED_PRICES_SEED: StateLandPriceRecord[] = [
  {
    price_id: "p-hn-hangngang-odt",
    province_code: "VN-HN",
    source_id: "src-hn-qd71-2024",
    ward_or_area_name: "Phường Hoàn Kiếm (Phố cổ)",
    street_name: "Phố Hàng Ngang",
    segment_from: "Đầu đường",
    segment_to: "Cuối đường",
    land_code: "ODT",
    land_name_vi: "Đất ở tại đô thị",
    hex_color: "#FFA0FF",
    vt1_vnd_sqm: 695304000,
    vt2_vnd_sqm: 312887000,
    vt3_vnd_sqm: 226913000,
    vt4_vnd_sqm: 194497000,
    verified_market_min_vnd_sqm: null,
    verified_market_max_vnd_sqm: null,
    previous_vt1_vnd_sqm: 187920000,
    yoy_adjustment_pct: 270.0,
    source_agency: "UBND Thành phố Hà Nội",
    legal_document: "Quyết định 71/2024/QĐ-UBND",
    effective_date: "2024-12-20",
    official_url: "https://qhkhsdd.hanoi.gov.vn",
  },
  {
    price_id: "p-hn-hangdao-odt",
    province_code: "VN-HN",
    source_id: "src-hn-qd71-2024",
    ward_or_area_name: "Phường Hoàn Kiếm (Phố cổ)",
    street_name: "Phố Hàng Đào",
    segment_from: "Đầu đường",
    segment_to: "Cuối đường",
    land_code: "ODT",
    land_name_vi: "Đất ở tại đô thị",
    hex_color: "#FFA0FF",
    vt1_vnd_sqm: 695304000,
    vt2_vnd_sqm: 312887000,
    vt3_vnd_sqm: 226913000,
    vt4_vnd_sqm: 194497000,
    verified_market_min_vnd_sqm: null,
    verified_market_max_vnd_sqm: null,
    previous_vt1_vnd_sqm: 187920000,
    yoy_adjustment_pct: 270.0,
    source_agency: "UBND Thành phố Hà Nội",
    legal_document: "Quyết định 71/2024/QĐ-UBND",
    effective_date: "2024-12-20",
    official_url: "https://qhkhsdd.hanoi.gov.vn",
  },
  {
    price_id: "p-hn-lethaito-odt",
    province_code: "VN-HN",
    source_id: "src-hn-qd71-2024",
    ward_or_area_name: "Phường Hoàn Kiếm (Hồ Hoàn Kiếm)",
    street_name: "Phố Lê Thái Tổ",
    segment_from: "Đầu đường",
    segment_to: "Cuối đường",
    land_code: "ODT",
    land_name_vi: "Đất ở tại đô thị",
    hex_color: "#FFA0FF",
    vt1_vnd_sqm: 695304000,
    vt2_vnd_sqm: 312887000,
    vt3_vnd_sqm: 226913000,
    vt4_vnd_sqm: 194497000,
    verified_market_min_vnd_sqm: null,
    verified_market_max_vnd_sqm: null,
    previous_vt1_vnd_sqm: 187920000,
    yoy_adjustment_pct: 270.0,
    source_agency: "UBND Thành phố Hà Nội",
    legal_document: "Quyết định 71/2024/QĐ-UBND",
    effective_date: "2024-12-20",
    official_url: "https://qhkhsdd.hanoi.gov.vn",
  },
  {
    price_id: "p-hn-hangngang-tmd",
    province_code: "VN-HN",
    source_id: "src-hn-qd71-2024",
    ward_or_area_name: "Phường Hoàn Kiếm (Phố cổ)",
    street_name: "Phố Hàng Ngang",
    segment_from: "Đầu đường",
    segment_to: "Cuối đường",
    land_code: "TMD",
    land_name_vi: "Đất thương mại, dịch vụ",
    hex_color: "#FFAAA0",
    vt1_vnd_sqm: 244296000,
    vt2_vnd_sqm: 109933000,
    vt3_vnd_sqm: 76953000,
    vt4_vnd_sqm: 65960000,
    verified_market_min_vnd_sqm: null,
    verified_market_max_vnd_sqm: null,
    previous_vt1_vnd_sqm: null,
    yoy_adjustment_pct: null,
    source_agency: "UBND Thành phố Hà Nội",
    legal_document: "Quyết định 71/2024/QĐ-UBND",
    effective_date: "2024-12-20",
    official_url: "https://qhkhsdd.hanoi.gov.vn",
  },
  {
    price_id: "p-hcm-dongkhoi-odt",
    province_code: "VN-HCM",
    source_id: "src-hcm-qd79-2024",
    ward_or_area_name: "Phường Sài Gòn / Bến Nghé",
    street_name: "Đường Đồng Khởi",
    segment_from: "Trọn tuyến",
    segment_to: "Trọn tuyến",
    land_code: "ODT",
    land_name_vi: "Đất ở tại đô thị",
    hex_color: "#FFA0FF",
    vt1_vnd_sqm: 687200000,
    vt2_vnd_sqm: null,
    vt3_vnd_sqm: null,
    vt4_vnd_sqm: null,
    verified_market_min_vnd_sqm: null,
    verified_market_max_vnd_sqm: null,
    previous_vt1_vnd_sqm: 162000000,
    yoy_adjustment_pct: 324.2,
    source_agency: "UBND Thành phố Hồ Chí Minh",
    legal_document: "Quyết định 79/2024/QĐ-UBND",
    effective_date: "2024-10-31",
    official_url: "https://thongtinquyhoach.hochiminhcity.gov.vn",
  },
  {
    price_id: "p-hcm-nguyenhue-odt",
    province_code: "VN-HCM",
    source_id: "src-hcm-qd79-2024",
    ward_or_area_name: "Phường Sài Gòn / Bến Nghé",
    street_name: "Đường Nguyễn Huệ",
    segment_from: "Trọn tuyến",
    segment_to: "Trọn tuyến",
    land_code: "ODT",
    land_name_vi: "Đất ở tại đô thị",
    hex_color: "#FFA0FF",
    vt1_vnd_sqm: 687200000,
    vt2_vnd_sqm: null,
    vt3_vnd_sqm: null,
    vt4_vnd_sqm: null,
    verified_market_min_vnd_sqm: null,
    verified_market_max_vnd_sqm: null,
    previous_vt1_vnd_sqm: 162000000,
    yoy_adjustment_pct: 324.2,
    source_agency: "UBND Thành phố Hồ Chí Minh",
    legal_document: "Quyết định 79/2024/QĐ-UBND",
    effective_date: "2024-10-31",
    official_url: "https://thongtinquyhoach.hochiminhcity.gov.vn",
  },
  {
    price_id: "p-dn-bachdang1-odt",
    province_code: "VN-DN",
    source_id: "src-dn-qd59-2024",
    ward_or_area_name: "Phường Hải Châu",
    street_name: "Đường Bạch Đằng",
    segment_from: "Lê Duẩn",
    segment_to: "Nguyễn Văn Linh",
    land_code: "ODT",
    land_name_vi: "Đất ở tại đô thị",
    hex_color: "#FFA0FF",
    vt1_vnd_sqm: 286500000,
    vt2_vnd_sqm: null,
    vt3_vnd_sqm: null,
    vt4_vnd_sqm: null,
    verified_market_min_vnd_sqm: null,
    verified_market_max_vnd_sqm: null,
    previous_vt1_vnd_sqm: 98800000,
    yoy_adjustment_pct: 190.0,
    source_agency: "UBND Thành phố Đà Nẵng",
    legal_document: "Quyết định 59/2024/QĐ-UBND",
    effective_date: "2025-01-01",
    official_url: "https://gis.danang.gov.vn",
  },
  {
    price_id: "p-dn-nvlinh-odt",
    province_code: "VN-DN",
    source_id: "src-dn-qd59-2024",
    ward_or_area_name: "Phường Hải Châu",
    street_name: "Đường Nguyễn Văn Linh",
    segment_from: "Phan Thanh",
    segment_to: "Bạch Đằng",
    land_code: "ODT",
    land_name_vi: "Đất ở tại đô thị",
    hex_color: "#FFA0FF",
    vt1_vnd_sqm: 177000000,
    vt2_vnd_sqm: null,
    vt3_vnd_sqm: null,
    vt4_vnd_sqm: null,
    verified_market_min_vnd_sqm: null,
    verified_market_max_vnd_sqm: null,
    previous_vt1_vnd_sqm: null,
    yoy_adjustment_pct: null,
    source_agency: "UBND Thành phố Đà Nẵng",
    legal_document: "Quyết định 59/2024/QĐ-UBND",
    effective_date: "2025-01-01",
    official_url: "https://gis.danang.gov.vn",
  },
];

// Local state store used ONLY if FastAPI backend is unreachable
let localUsers: UserProfile[] = [
  {
    user_id: "00000000-0000-4000-8000-000000000001",
    email: "admin@diachinhvn.vn",
    phone: "0901000001",
    full_name: "Quản trị viên Hệ thống",
    organization: "Trung tâm Dữ liệu DiaChinhVN Pro",
    role: "ADMIN",
    status: "APPROVED",
    created_at: "2026-01-01T00:00:00Z",
    feature_flags: {
      perm_state_price: true,
      perm_planning_map: true,
      perm_heat_index: true,
      perm_parcel_vn2000: true,
      perm_legal_prescreen: true,
    },
  },
  {
    user_id: "00000000-0000-4000-8000-000000000002",
    email: "chuyenvien@diachinhvn.vn",
    phone: "0902000002",
    full_name: "Nguyễn Minh Khôi (Chuyên viên Địa chính)",
    organization: "Văn phòng Tư vấn Quy hoạch Hà Nội",
    role: "USER",
    status: "APPROVED",
    created_at: "2026-01-05T08:00:00Z",
    feature_flags: {
      perm_state_price: true,
      perm_planning_map: true,
      perm_heat_index: false,
      perm_parcel_vn2000: true,
      perm_legal_prescreen: false,
    },
  },
  {
    user_id: "00000000-0000-4000-8000-000000000003",
    email: "moi@diachinhvn.vn",
    phone: "0903000003",
    full_name: "Trần Thảo Vy (Tài khoản chờ duyệt)",
    organization: "Công ty BĐS Nam Bộ",
    role: "USER",
    status: "PENDING_APPROVAL",
    created_at: "2026-01-12T10:30:00Z",
    feature_flags: {
      perm_state_price: false,
      perm_planning_map: false,
      perm_heat_index: false,
      perm_parcel_vn2000: false,
      perm_legal_prescreen: false,
    },
  },
];

let localSources: DataSourceRecord[] = [
  {
    source_id: "src-hn-qd71-2024",
    province_code: "VN-HN",
    source_name: "Bảng giá đất điều chỉnh TP. Hà Nội (QĐ 71/2024/QĐ-UBND)",
    source_type: "PDF_DECISION",
    data_domain: "STATE_LAND_PRICE",
    source_agency: "UBND Thành phố Hà Nội",
    legal_document: "Quyết định 71/2024/QĐ-UBND",
    effective_date: "2024-12-20",
    official_url: "https://qhkhsdd.hanoi.gov.vn",
    service_endpoint: null,
    wms_layers: null,
    is_active: true,
    is_verified_official: true,
    last_synced_at: "2026-01-10T00:00:00Z",
    notes: "Phụ lục giá đất ở & TMD đã kiểm chứng.",
  },
  {
    source_id: "src-hcm-qd79-2024",
    province_code: "VN-HCM",
    source_name: "Bảng giá đất điều chỉnh TP. Hồ Chí Minh (QĐ 79/2024/QĐ-UBND)",
    source_type: "PDF_DECISION",
    data_domain: "STATE_LAND_PRICE",
    source_agency: "UBND Thành phố Hồ Chí Minh",
    legal_document: "Quyết định 79/2024/QĐ-UBND",
    effective_date: "2024-10-31",
    official_url: "https://thongtinquyhoach.hochiminhcity.gov.vn",
    service_endpoint: null,
    wms_layers: null,
    is_active: true,
    is_verified_official: true,
    last_synced_at: "2026-01-10T00:00:00Z",
    notes: "Giá VT1 khu trung tâm theo QĐ 79/2024.",
  },
  {
    source_id: "src-dn-qd59-2024",
    province_code: "VN-DN",
    source_name: "Bảng giá đất điều chỉnh TP. Đà Nẵng (QĐ 59/2024/QĐ-UBND)",
    source_type: "PDF_DECISION",
    data_domain: "STATE_LAND_PRICE",
    source_agency: "UBND Thành phố Đà Nẵng",
    legal_document: "Quyết định 59/2024/QĐ-UBND",
    effective_date: "2025-01-01",
    official_url: "https://gis.danang.gov.vn",
    service_endpoint: null,
    wms_layers: null,
    is_active: true,
    is_verified_official: true,
    last_synced_at: "2026-01-10T00:00:00Z",
    notes: "Các tuyến trục chính Hải Châu theo QĐ 59/2024.",
  },
  {
    source_id: "src-nat-bxd-portal",
    province_code: null,
    source_name: "Cổng thông tin Quy hoạch Xây dựng & Đô thị Quốc gia",
    source_type: "PORTAL_WEB",
    data_domain: "PLANNING_MAP",
    source_agency: "Bộ Xây dựng",
    legal_document: "Cổng công khai đồ án quy hoạch quốc gia",
    effective_date: "2024-01-01",
    official_url: "https://quyhoach.xaydung.gov.vn",
    service_endpoint: null,
    wms_layers: null,
    is_active: true,
    is_verified_official: true,
    last_synced_at: "2026-01-10T00:00:00Z",
    notes: "Tra cứu quy hoạch 34 tỉnh/TP toàn quốc.",
  },
];

let localPrices: StateLandPriceRecord[] = [...VERIFIED_PRICES_SEED];
const localHeatMetrics: HeatIndexMetricRecord[] = [];
const localAuditLogs: AuditLogEntry[] = [];

export let backendMode: "LIVE_FASTAPI" | "STANDALONE_LOCAL" = "LIVE_FASTAPI";

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = json.error || {};
    throw new ApiError(
      response.status,
      err.code || "HTTP_ERROR",
      err.message || `Yêu cầu thất bại (${response.status})`,
      err.flag
    );
  }
  backendMode = "LIVE_FASTAPI";
  return json.data as T;
}

export const diachinhApi = {
  async login(identifier: string, password: string): Promise<{ access_token: string; user: UserProfile }> {
    try {
      const data = await apiFetch<{ access_token: string; user: UserProfile }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ identifier, password }),
      });
      setStoredToken(data.access_token);
      return data;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      // Offline standalone fallback
      backendMode = "STANDALONE_LOCAL";
      const found = localUsers.find(
        (u) => u.email?.toLowerCase() === identifier.trim().toLowerCase() || u.phone === identifier.trim()
      );
      if (!found || password.length < 4) {
        throw new ApiError(401, "INVALID_CREDENTIALS", "Email/SĐT hoặc mật khẩu không chính xác.");
      }
      const token = `local-token:${found.user_id}`;
      setStoredToken(token);
      return { access_token: token, user: found };
    }
  },

  async register(payload: {
    full_name: string;
    email?: string;
    phone?: string;
    organization?: string;
    password: string;
  }): Promise<{ access_token: string; user: UserProfile; message: string }> {
    try {
      const data = await apiFetch<{ access_token: string; user: UserProfile; message: string }>("/auth/register", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setStoredToken(data.access_token);
      return data;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      backendMode = "STANDALONE_LOCAL";
      const created: UserProfile = {
        user_id: crypto.randomUUID(),
        email: payload.email || null,
        phone: payload.phone || null,
        full_name: payload.full_name,
        organization: payload.organization || null,
        role: "USER",
        status: "PENDING_APPROVAL",
        created_at: new Date().toISOString(),
        feature_flags: {
          perm_state_price: false,
          perm_planning_map: false,
          perm_heat_index: false,
          perm_parcel_vn2000: false,
          perm_legal_prescreen: false,
        },
      };
      localUsers = [created, ...localUsers];
      const token = `local-token:${created.user_id}`;
      setStoredToken(token);
      return {
        access_token: token,
        user: created,
        message: "Đăng ký thành công. Tài khoản hiện ở trạng thái Chờ Admin phê duyệt.",
      };
    }
  },

  async me(): Promise<UserProfile> {
    try {
      return await apiFetch<UserProfile>("/auth/me");
    } catch (err) {
      if (err instanceof ApiError) throw err;
      backendMode = "STANDALONE_LOCAL";
      const token = getStoredToken();
      const uid = token?.replace("local-token:", "");
      const found = localUsers.find((u) => u.user_id === uid);
      if (!found) throw new ApiError(401, "AUTH_REQUIRED", "Chưa đăng nhập.");
      return found;
    }
  },

  async listProvinces(q?: string): Promise<ProvinceRecord[]> {
    try {
      const qs = q ? `?q=${encodeURIComponent(q)}` : "";
      return await apiFetch<ProvinceRecord[]>(`/provinces${qs}`);
    } catch {
      backendMode = "STANDALONE_LOCAL";
      if (!q) return PROVINCES_34;
      const needle = q.toLowerCase();
      return PROVINCES_34.filter(
        (p) =>
          p.name_vi.toLowerCase().includes(needle) ||
          p.province_code.toLowerCase().includes(needle) ||
          p.merged_from.some((old) => old.toLowerCase().includes(needle))
      );
    }
  },

  async listStatePrices(params: {
    province_code?: string;
    land_code?: string;
    q?: string;
  }): Promise<{
    items: StateLandPriceRecord[];
    province: ProvinceRecord | null;
    sync_status: string;
    no_official_source_message: string | null;
    disclaimer: string;
  }> {
    const qs = new URLSearchParams();
    if (params.province_code) qs.set("province_code", params.province_code);
    if (params.land_code) qs.set("land_code", params.land_code);
    if (params.q) qs.set("q", params.q);
    try {
      return await apiFetch(`/prices?${qs.toString()}`);
    } catch (err) {
      if (err instanceof ApiError) throw err;
      backendMode = "STANDALONE_LOCAL";
      let items = [...localPrices];
      if (params.province_code) items = items.filter((i) => i.province_code === params.province_code);
      if (params.land_code) items = items.filter((i) => i.land_code === params.land_code);
      if (params.q) {
        const s = params.q.toLowerCase();
        items = items.filter(
          (i) => i.street_name.toLowerCase().includes(s) || i.ward_or_area_name.toLowerCase().includes(s)
        );
      }
      return {
        items,
        province: params.province_code ? getProvinceByCode(params.province_code) : null,
        sync_status: items.length > 0 ? "OFFICIAL_SYNCED" : "UNSYNCED",
        no_official_source_message:
          items.length > 0
            ? null
            : "Chưa đồng bộ dữ liệu Quyết định Bảng giá đất nguồn chính thức tại địa bàn này. Hệ thống tuân thủ nguyên tắc tuyệt đối không bịa giá đất.",
        disclaimer:
          "Bảng giá đất Nhà nước trích từ Quyết định UBND cấp tỉnh công khai. Mọi giao dịch cần đối chiếu hồ sơ gốc tại cơ quan Thuế & Văn phòng Đăng ký đất đai.",
      };
    }
  },

  async listHeatIndex(provinceCode?: string): Promise<{
    formula: Record<string, number>;
    province: ProvinceRecord | null;
    sync_status: string;
    items: HeatIndexMetricRecord[];
    no_official_source_message: string | null;
  }> {
    const qs = provinceCode ? `?province_code=${encodeURIComponent(provinceCode)}` : "";
    try {
      return await apiFetch(`/heat-index${qs}`);
    } catch (err) {
      if (err instanceof ApiError) throw err;
      backendMode = "STANDALONE_LOCAL";
      const items = provinceCode
        ? localHeatMetrics.filter((m) => m.province_code === provinceCode)
        : localHeatMetrics;
      return {
        formula: {
          price_momentum_weight: 0.25,
          search_demand_weight: 0.3,
          infra_planning_weight: 0.3,
          auction_tx_weight: 0.15,
        },
        province: provinceCode ? getProvinceByCode(provinceCode) : null,
        sync_status: items.length > 0 ? "OFFICIAL_SYNCED" : "UNSYNCED",
        items,
        no_official_source_message:
          items.length > 0
            ? null
            : "Chưa đồng bộ đủ dữ liệu nguồn chính thức (giá, hạ tầng, đấu giá) để tính Chỉ số Độ Hot tại địa bàn này.",
      };
    }
  },

  async getZoning(provinceCode: string, zoom = 13): Promise<{
    province: ProvinceRecord;
    sync_status: string;
    zones: ZoningPolygonRecord[];
    no_official_source_message: string | null;
  }> {
    try {
      return await apiFetch(`/gis/zoning?province_code=${encodeURIComponent(provinceCode)}&zoom=${zoom}`);
    } catch (err) {
      if (err instanceof ApiError) throw err;
      backendMode = "STANDALONE_LOCAL";
      const province = getProvinceByCode(provinceCode);
      return {
        province,
        sync_status: "UNSYNCED",
        zones: [],
        no_official_source_message:
          "Chưa đồng bộ dữ liệu quy hoạch vector nguồn chính thức tại địa bàn này. Tuyệt đối không tạo vùng quy hoạch giả — vui lòng mở Cổng quy hoạch tỉnh hoặc nạp lớp WMS/XYZ chính thức.",
      };
    }
  },

  async analyzeParcel(payload: {
    province_code: string;
    central_meridian_override?: number | null;
    zone_width_deg: 3 | 6;
    map_sheet_no: number;
    parcel_no: number;
    land_code?: string | null;
    save_to_workspace: boolean;
    vertices: Array<{ x_northing: number; y_easting: number }>;
  }): Promise<AnalyzedParcelResult> {
    try {
      const res = await apiFetch<Omit<AnalyzedParcelResult, "map_sheet_no" | "parcel_no" | "land_code" | "vertices_vn2000">>(
        "/gis/parcel/analyze",
        {
          method: "POST",
          body: JSON.stringify(payload),
        }
      );
      return {
        ...res,
        map_sheet_no: payload.map_sheet_no,
        parcel_no: payload.parcel_no,
        land_code: payload.land_code || null,
        vertices_vn2000: payload.vertices.map((v, idx) => ({
          index: idx + 1,
          x_northing: v.x_northing,
          y_easting: v.y_easting,
        })),
      };
    } catch (err) {
      if (err instanceof ApiError) throw err;
      backendMode = "STANDALONE_LOCAL";
      const province = getProvinceByCode(payload.province_code);
      const meridian = payload.central_meridian_override ?? province.central_meridian_deg;
      const pts = payload.vertices;
      let area = 0;
      let perimeter = 0;
      const wgsPts: [number, number][] = pts.map((v) => {
        const w = vn2000ToWgs84Client(v.x_northing, v.y_easting, meridian, payload.zone_width_deg);
        return [Number(w.lng.toFixed(7)), Number(w.lat.toFixed(7))];
      });
      const edges = pts.map((v, i) => {
        const nxt = pts[(i + 1) % pts.length];
        area += v.y_easting * nxt.x_northing - nxt.y_easting * v.x_northing;
        const dxN = nxt.x_northing - v.x_northing;
        const dyE = nxt.y_easting - v.y_easting;
        const len = Math.hypot(dxN, dyE);
        perimeter += len;
        const azimuth = ((Math.atan2(dyE, dxN) * 180) / Math.PI + 360) % 360;
        const p1 = wgsPts[i];
        const p2 = wgsPts[(i + 1) % pts.length];
        return {
          edge_index: i + 1,
          from_vertex: i + 1,
          to_vertex: ((i + 1) % pts.length) + 1,
          length_m: Number(len.toFixed(2)),
          azimuth_deg: Number(azimuth.toFixed(2)),
          midpoint_wgs84: [Number(((p1[0] + p2[0]) / 2).toFixed(7)), Number(((p1[1] + p2[1]) / 2).toFixed(7))] as [
            number,
            number,
          ],
        };
      });
      const absArea = Number((Math.abs(area) * 0.5).toFixed(2));
      const cx = pts.reduce((acc, p) => acc + p.x_northing, 0) / pts.length;
      const cy = pts.reduce((acc, p) => acc + p.y_easting, 0) / pts.length;
      const cw = vn2000ToWgs84Client(cx, cy, meridian, payload.zone_width_deg);
      const ring: [number, number][] = [...wgsPts, wgsPts[0]];

      return {
        parcel_id: null,
        province_code: province.province_code,
        province_name: province.name_vi,
        central_meridian_deg: meridian,
        zone_width_deg: payload.zone_width_deg,
        map_sheet_no: payload.map_sheet_no,
        parcel_no: payload.parcel_no,
        land_code: payload.land_code || null,
        vertices_vn2000: pts.map((v, idx) => ({ index: idx + 1, ...v })),
        geometry: {
          area_sqm: absArea,
          perimeter_m: Number(perimeter.toFixed(2)),
          vertex_count: pts.length,
          centroid_vn2000: { x_northing: Number(cx.toFixed(3)), y_easting: Number(cy.toFixed(3)) },
          centroid_wgs84: { lng: Number(cw.lng.toFixed(7)), lat: Number(cw.lat.toFixed(7)) },
          edges,
          wgs84_ring: ring,
        },
        spatial_index: {
          h3_res10: latLngToH3Client(cw.lat, cw.lng, 10),
          quadkey_l18: latLngToQuadkeyClient(cw.lat, cw.lng, 18),
        },
        zoning_overlay: {
          parcel_area_sqm: absArea,
          has_official_zoning_coverage: false,
          overlaps: [],
          uncovered_area_sqm: absArea,
          uncovered_ratio_pct: 100,
          has_acquisition_risk: false,
        },
        no_official_zoning_notice: {
          status: "NO_OFFICIAL_SOURCE",
          message: "Chưa đồng bộ lớp quy hoạch nguồn chính thức tại vị trí thửa đất này.",
          official_portal_url: province.official_portal_url,
          national_portal_url: province.national_portal_url,
        },
        disclaimer:
          "Tọa độ chuyển đổi chuẩn Helmert 7 tham số (QĐ 05/2007/QĐ-BTNMT). Diện tích phục vụ tham khảo, cần đối chiếu hồ sơ gốc tại Văn phòng Đăng ký đất đai.",
      };
    }
  },

  async parseVn2000Text(rawText: string): Promise<{ vertices_xy: ParcelVertexVN2000[]; warnings: string[] }> {
    try {
      return await apiFetch("/gis/parcel/parse-text", {
        method: "POST",
        body: JSON.stringify({ raw_text: rawText }),
      });
    } catch (err) {
      if (err instanceof ApiError) throw err;
      const vertices: ParcelVertexVN2000[] = [];
      const warnings: string[] = [];
      let swapped = 0;
      const re = /(?<![A-Za-z])(\d{6,7}(?:[.,]\d{1,4})?)/g;
      for (const line of rawText.split(/\r?\n/)) {
        const matches = [...line.matchAll(re)].map((m) => {
          const s = m[1];
          if (s.includes(",") && !s.includes(".")) return parseFloat(s.replace(",", "."));
          return parseFloat(s.replace(/,/g, ""));
        });
        const coords = matches.filter((v) => v >= 200000 && v <= 2700000);
        if (coords.length < 2) continue;
        let [x, y] = coords;
        if (x < 900000 && y >= 900000) {
          [x, y] = [y, x];
          swapped++;
        }
        vertices.push({ index: vertices.length + 1, x_northing: Number(x.toFixed(3)), y_easting: Number(y.toFixed(3)) });
      }
      if (swapped > 0) {
        warnings.push(`Đã tự động chuẩn hóa cột X (Bắc) / Y (Đông) cho ${swapped} điểm theo chuẩn VN-2000.`);
      }
      return { vertices_xy: vertices, warnings };
    }
  },

  async uploadParcelFile(file: File): Promise<{
    format?: string;
    vertices_xy?: ParcelVertexVN2000[];
    features?: Array<{ crs: string; coordinates: [number, number][] }>;
    warnings?: string[];
  }> {
    try {
      const fd = new FormData();
      fd.append("file", file);
      return await apiFetch("/gis/parcel/parse-file", { method: "POST", body: fd });
    } catch (err) {
      if (err instanceof ApiError) throw err;
      const text = await file.text();
      if (file.name.toLowerCase().endsWith(".geojson") || file.name.toLowerCase().endsWith(".json")) {
        const gj = JSON.parse(text);
        const feats = gj.type === "FeatureCollection" ? gj.features : [gj];
        const firstRing = feats?.[0]?.geometry?.coordinates?.[0] ?? [];
        return { format: "GEOJSON", features: [{ crs: "WGS84", coordinates: firstRing }] };
      }
      return this.parseVn2000Text(text);
    }
  },

  async ocrParcelImage(file: File): Promise<{
    engine: string;
    vertices_xy: ParcelVertexVN2000[];
    warnings: string[];
  }> {
    try {
      const fd = new FormData();
      fd.append("file", file);
      return await apiFetch("/gis/parcel/ocr", { method: "POST", body: fd });
    } catch (err) {
      if (err instanceof ApiError) throw err;
      return {
        engine: "OCR_ADAPTER_STANDBY",
        vertices_xy: [],
        warnings: [
          "Máy chủ OCR/VLM cục bộ chưa kết nối. Tuyệt đối không tự sinh tọa độ giả — hãy dán bảng tọa độ X, Y từ ảnh Sổ đỏ hoặc bật FastAPI + PaddleOCR.",
        ],
      };
    }
  },

  async legalPrescreen(payload: LegalPrescreenInput): Promise<LegalPrescreenResult> {
    try {
      return await apiFetch<LegalPrescreenResult>("/legal/prescreen", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    } catch (err) {
      if (err instanceof ApiError) throw err;
      // Offline fallback matching backend LegalPrescreenResult shape
      const blockedCodes = new Set(["DGT", "DTL", "CQP", "CAN", "RPH", "RDD", "DGD", "DYT", "DKV", "MNC"]);
      const procedureType = payload.procedure_type ?? "FIRST_CERTIFICATE";
      const areaSqm = payload.area_sqm ?? 100;
      let score = 100;
      let hardBlock = false;
      const checks: LegalPrescreenResult["checks"] = [];
      const missing: string[] = [];
      const risks: LegalPrescreenResult["risk_alerts"] = [];

      if (payload.has_dispute) {
        hardBlock = true;
        score -= 55;
        checks.push({
          criterion: "Tình trạng tranh chấp đất đai",
          status: "FAIL",
          detail: "Đang có tranh chấp chưa giải quyết dứt điểm — không đủ điều kiện thực hiện thủ tục.",
          clause: "Điều 45, 137, 138 Luật Đất đai 2024",
        });
        risks.push({
          severity: "CRITICAL",
          code: "DISPUTE_BLOCK",
          title_vi: "Đất đang tranh chấp — Nguy cơ đóng băng giao dịch",
          impact_vi: "VPĐKĐĐ từ chối hồ sơ cho tới khi tranh chấp được giải quyết dứt điểm.",
          mitigation_vi: "Không đặt cọc trước khi có văn bản xác nhận không tranh chấp của UBND cấp xã.",
          legal_basis: "Điều 45, 137, 138 Luật Đất đai 2024",
        });
      } else {
        checks.push({
          criterion: "Tình trạng tranh chấp đất đai",
          status: "PASS",
          detail: "Không ghi nhận tranh chấp tại thời điểm sàng lọc.",
          clause: "Điều 45, 137, 138 Luật Đất đai 2024",
        });
      }

      if (payload.has_acquisition_notice || blockedCodes.has(payload.zoning_land_code) || payload.public_zoning_overlap_pct >= 50) {
        hardBlock = true;
        score -= 50;
        checks.push({
          criterion: "Đối chiếu Quy hoạch & Thu hồi đất",
          status: "FAIL",
          detail: "Thuộc diện thu hồi hoặc vướng quy hoạch công cộng/quốc phòng theo Điều 151.",
          clause: "Điều 151 Luật Đất đai 2024",
        });
        risks.push({
          severity: "CRITICAL",
          code: "PUBLIC_ZONING_CONFLICT",
          title_vi: "Vướng quy hoạch đất công / thông báo thu hồi đất",
          impact_vi: "Không đủ điều kiện lên thổ cư, cấp sổ đất ở hoặc xây dựng kiên cố.",
          mitigation_vi: "Xin trích lục quy hoạch có dấu đỏ tại VPĐKĐĐ trước khi giao dịch.",
          legal_basis: "Điều 151 Luật Đất đai 2024",
        });
      } else if (payload.public_zoning_overlap_pct > 0 || payload.zoning_land_code === "UNSYNCED") {
        score -= 18;
        checks.push({
          criterion: "Đối chiếu Quy hoạch sử dụng đất",
          status: "WARN",
          detail: "Cần xác minh ranh quy hoạch chính thức tại Văn phòng Đăng ký đất đai.",
          clause: "Nghị định 101/2024/NĐ-CP",
        });
        missing.push("Văn bản xác nhận thông tin quy hoạch từ cơ quan có thẩm quyền.");
      } else {
        checks.push({
          criterion: "Đối chiếu Quy hoạch sử dụng đất",
          status: "PASS",
          detail: `Phù hợp quy hoạch (${payload.zoning_land_code}).`,
          clause: "Thông tư 08/2024/TT-BTNMT",
        });
      }

      if (!payload.has_vn2000_survey_map) {
        score -= 10;
        missing.push("Mảnh trích đo địa chính hệ tọa độ VN-2000.");
      }
      if (payload.document_status === "NO_DOC_STABLE_BEFORE_2014" && !payload.commune_confirmed_no_dispute) {
        score -= 12;
        missing.push("Giấy xác nhận UBND cấp xã về sử dụng đất ổn định, không tranh chấp & niêm yết 15 ngày.");
      }

      const finalScore = Math.max(0, Math.min(100, score));
      const readiness_level = hardBlock || finalScore < 45 ? "RED" : finalScore < 78 || missing.length > 0 ? "AMBER" : "GREEN";
      return {
        procedure_type: procedureType,
        procedure_label_vi: "Sàng lọc Pháp lý, Chi phí & Rủi ro (Chế độ ngoại tuyến)",
        estimated_sla_vi: "10 – 23 ngày làm việc tùy thủ tục (NĐ 101/2024/NĐ-CP)",
        readiness_level,
        readiness_label_vi:
          readiness_level === "RED"
            ? "Rủi ro cao / Vướng quy hoạch hoặc điều kiện pháp lý"
            : readiness_level === "AMBER"
              ? "Có khả năng thực hiện — Cần bổ sung hồ sơ & xác minh"
              : "Đạt chuẩn sàng lọc pháp lý sơ bộ",
        readiness_score: finalScore,
        executive_summary_vi:
          "Đang dùng chế độ dự phòng cục bộ do máy chủ FastAPI tạm ngắt kết nối. Kết nối lại Backend để tính đủ bảng dự toán thuế chi tiết theo NĐ 103/2024.",
        risk_summary: {
          total_alerts: risks.length,
          critical_count: risks.filter((r) => r.severity === "CRITICAL").length,
          high_count: risks.filter((r) => r.severity === "HIGH").length,
          medium_count: risks.filter((r) => r.severity === "MEDIUM").length,
        },
        risk_alerts: risks,
        cost_estimation: {
          currency: "VND",
          has_price_basis: false,
          price_basis_note_vi: "Kết nối máy chủ FastAPI để tính chi tiết nghĩa vụ tài chính theo NĐ 103/2024.",
          area_sqm: areaSqm,
          state_residential_price_used: payload.state_residential_price_vnd_sqm ?? null,
          state_agri_price_used: payload.state_agri_price_vnd_sqm ?? null,
          contract_price_used: payload.contract_price_vnd ?? null,
          total_min_vnd: null,
          total_max_vnd: null,
          total_estimated_vnd: null,
          total_summary_vi: "Kết nối Backend để nhận bảng dự toán VNĐ chi tiết",
          items: [],
          province_reference_prices: [],
        },
        roadmap_steps: [],
        checks,
        missing_documents: missing,
        statutory_citations: [
          {
            article: "Điều 137 & Điều 138",
            document: "Luật Đất đai 31/2024/QH15",
            summary: "Điều kiện cấp GCN QSDĐ có giấy tờ hoặc sử dụng ổn định không giấy tờ trước 01/07/2014.",
          },
          {
            article: "Điều 8 – Điều 12",
            document: "Nghị định 103/2024/NĐ-CP",
            summary: "Công thức tính tiền sử dụng đất khi lên thổ cư và cấp sổ đỏ lần đầu.",
          },
        ],
        disclaimer:
          "Kết quả sàng lọc tự động theo Luật Đất đai 2024 & Nghị định 101/2024/NĐ-CP chỉ mang tính tham khảo; cần đối chiếu hồ sơ gốc tại Văn phòng Đăng ký đất đai.",
      };
    }
  },

  async runDueDiligence(payload: DueDiligenceInput): Promise<DueDiligenceResult> {
    return apiFetch<DueDiligenceResult>("/legal/due-diligence", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  // --- Admin Portal APIs ---
  async adminListUsers(): Promise<UserProfile[]> {
    try {
      return await apiFetch<UserProfile[]>("/admin/users");
    } catch (err) {
      if (err instanceof ApiError) throw err;
      return localUsers;
    }
  },

  async adminSetUserStatus(userId: string, status: "APPROVED" | "PENDING_APPROVAL" | "SUSPENDED"): Promise<UserProfile> {
    try {
      return await apiFetch<UserProfile>(`/admin/users/${userId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
    } catch (err) {
      if (err instanceof ApiError) throw err;
      localUsers = localUsers.map((u) => (u.user_id === userId ? { ...u, status } : u));
      localAuditLogs.unshift({
        log_id: Date.now(),
        actor_user_id: "admin",
        actor_name: "Quản trị viên Hệ thống",
        action_type: `SET_STATUS_${status}`,
        target_entity: "users",
        target_id: userId,
        payload: { status },
        created_at: new Date().toISOString(),
      });
      return localUsers.find((u) => u.user_id === userId)!;
    }
  },

  async adminUpdateFlags(userId: string, flags: Partial<FeatureFlags>): Promise<UserProfile> {
    try {
      return await apiFetch<UserProfile>(`/admin/users/${userId}/flags`, {
        method: "PATCH",
        body: JSON.stringify(flags),
      });
    } catch (err) {
      if (err instanceof ApiError) throw err;
      localUsers = localUsers.map((u) =>
        u.user_id === userId ? { ...u, feature_flags: { ...u.feature_flags, ...flags } } : u
      );
      localAuditLogs.unshift({
        log_id: Date.now(),
        actor_user_id: "admin",
        actor_name: "Quản trị viên Hệ thống",
        action_type: "UPDATE_FEATURE_FLAGS",
        target_entity: "user_feature_flags",
        target_id: userId,
        payload: flags as Record<string, unknown>,
        created_at: new Date().toISOString(),
      });
      return localUsers.find((u) => u.user_id === userId)!;
    }
  },

  async adminListSources(): Promise<DataSourceRecord[]> {
    try {
      return await apiFetch<DataSourceRecord[]>("/admin/sources");
    } catch (err) {
      if (err instanceof ApiError) throw err;
      return localSources;
    }
  },

  async adminCreateSource(payload: Omit<DataSourceRecord, "source_id" | "is_active" | "is_verified_official" | "last_synced_at">): Promise<DataSourceRecord> {
    try {
      return await apiFetch<DataSourceRecord>("/admin/sources", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    } catch (err) {
      if (err instanceof ApiError) throw err;
      const created: DataSourceRecord = {
        ...payload,
        source_id: crypto.randomUUID(),
        is_active: true,
        is_verified_official: true,
        last_synced_at: new Date().toISOString(),
      };
      localSources = [created, ...localSources];
      localAuditLogs.unshift({
        log_id: Date.now(),
        actor_user_id: "admin",
        actor_name: "Quản trị viên Hệ thống",
        action_type: "CREATE_DATA_SOURCE",
        target_entity: "data_sources",
        target_id: created.source_id,
        payload: payload as unknown as Record<string, unknown>,
        created_at: new Date().toISOString(),
      });
      return created;
    }
  },

  async adminImportStatePrice(payload: {
    province_code: string;
    source_id: string;
    ward_or_area_name: string;
    street_name: string;
    segment_from: string;
    segment_to: string;
    land_code: string;
    vt1_vnd_sqm: number;
    vt2_vnd_sqm?: number | null;
    vt3_vnd_sqm?: number | null;
    vt4_vnd_sqm?: number | null;
    source_agency: string;
    legal_document: string;
    effective_date: string;
    official_url: string;
  }): Promise<StateLandPriceRecord> {
    try {
      return await apiFetch<StateLandPriceRecord>("/admin/import/prices", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    } catch (err) {
      if (err instanceof ApiError) throw err;
      const spec = LAND_USE_BY_CODE[payload.land_code];
      const rec: StateLandPriceRecord = {
        price_id: crypto.randomUUID(),
        ...payload,
        land_name_vi: spec?.name_vi || payload.land_code,
        hex_color: spec?.hex_color || "#CBD5E1",
        vt2_vnd_sqm: payload.vt2_vnd_sqm ?? null,
        vt3_vnd_sqm: payload.vt3_vnd_sqm ?? null,
        vt4_vnd_sqm: payload.vt4_vnd_sqm ?? null,
        verified_market_min_vnd_sqm: null,
        verified_market_max_vnd_sqm: null,
        previous_vt1_vnd_sqm: null,
        yoy_adjustment_pct: null,
      };
      localPrices = [rec, ...localPrices];
      return rec;
    }
  },

  async adminAuditLogs(): Promise<AuditLogEntry[]> {
    try {
      return await apiFetch<AuditLogEntry[]>("/admin/audit-logs");
    } catch (err) {
      if (err instanceof ApiError) throw err;
      return localAuditLogs;
    }
  },

  async getProvinceDivisions(provinceCode: string, q?: string): Promise<ProvinceDivisionsResponse> {
    const qs = q && q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
    return apiFetch<ProvinceDivisionsResponse>(`/provinces/${encodeURIComponent(provinceCode)}/divisions${qs}`);
  },

  async getDistrictWards(districtCode: number, q?: string): Promise<DistrictWardsResponse> {
    const qs = q && q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
    return apiFetch<DistrictWardsResponse>(`/provinces/districts/${districtCode}/wards${qs}`);
  },

  async locateInProvince(provinceCode: string, q: string): Promise<LocatedLocalityResult> {
    return apiFetch<LocatedLocalityResult>(
      `/provinces/${encodeURIComponent(provinceCode)}/locate?q=${encodeURIComponent(q)}`
    );
  },

  async suggestLocations(q: string, provinceCode?: string, limit = 8): Promise<LocationSuggestionItem[]> {
    const qs = new URLSearchParams({ q: q.trim(), limit: String(limit) });
    if (provinceCode) qs.set("province_code", provinceCode);
    return apiFetch<LocationSuggestionItem[]>(`/provinces/suggest?${qs.toString()}`);
  },

  async getProvinceBoundary(provinceCode: string): Promise<ProvinceBoundaryResult> {
    return apiFetch<ProvinceBoundaryResult>(`/provinces/${encodeURIComponent(provinceCode)}/boundary`);
  },

  async listLocationHistory(params?: {
    pinned_only?: boolean;
    q?: string;
    limit?: number;
  }): Promise<LocationHistoryRecord[]> {
    const qs = new URLSearchParams();
    if (params?.pinned_only) qs.set("pinned_only", "true");
    if (params?.q) qs.set("q", params.q);
    if (params?.limit) qs.set("limit", String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    try {
      const items = await apiFetch<LocationHistoryRecord[]>(`/history${suffix}`);
      if (typeof window !== "undefined" && !params?.q && !params?.pinned_only) {
        window.localStorage.setItem("diachinhvn_location_history", JSON.stringify(items.slice(0, 60)));
      }
      return items;
    } catch {
      if (typeof window === "undefined") return [];
      try {
        const raw = window.localStorage.getItem("diachinhvn_location_history");
        const parsed: LocationHistoryRecord[] = raw ? JSON.parse(raw) : [];
        return params?.pinned_only ? parsed.filter((i) => i.is_pinned) : parsed;
      } catch {
        return [];
      }
    }
  },

  async saveLocationHistory(payload: SaveLocationHistoryInput): Promise<LocationHistoryRecord> {
    try {
      return await apiFetch<LocationHistoryRecord>("/history", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    } catch {
      const prov = getProvinceByCode(payload.province_code);
      const now = new Date().toISOString();
      const rec: LocationHistoryRecord = {
        history_id: crypto.randomUUID(),
        user_id: "local",
        province_code: prov.province_code,
        province_name: payload.province_name || prov.name_vi,
        place_title: payload.place_title,
        place_subtitle: payload.place_subtitle ?? null,
        place_type: payload.place_type || "LOCATION",
        lat: payload.lat,
        lng: payload.lng,
        zoom: payload.zoom ?? 15,
        bbox: payload.bbox ?? null,
        boundary_geojson: payload.boundary_geojson ?? null,
        vn2000_x: payload.vn2000_x ?? null,
        vn2000_y: payload.vn2000_y ?? null,
        central_meridian_deg: payload.central_meridian_deg ?? prov.central_meridian_deg,
        planning_alert_level: payload.planning_alert_level ?? null,
        planning_land_code: payload.planning_land_code ?? null,
        is_pinned: Boolean(payload.is_pinned),
        note: payload.note ?? null,
        created_at: now,
        updated_at: now,
      };
      if (typeof window !== "undefined") {
        try {
          const raw = window.localStorage.getItem("diachinhvn_location_history");
          const list: LocationHistoryRecord[] = raw ? JSON.parse(raw) : [];
          const next = [rec, ...list.filter((i) => i.place_title !== rec.place_title)].slice(0, 60);
          window.localStorage.setItem("diachinhvn_location_history", JSON.stringify(next));
        } catch {
          // ignore
        }
      }
      return rec;
    }
  },

  async updateLocationHistory(
    historyId: string,
    updates: { is_pinned?: boolean; note?: string }
  ): Promise<LocationHistoryRecord> {
    return apiFetch<LocationHistoryRecord>(`/history/${encodeURIComponent(historyId)}`, {
      method: "PATCH",
      body: JSON.stringify(updates),
    });
  },

  async deleteLocationHistory(historyId: string): Promise<{ deleted: boolean }> {
    return apiFetch<{ deleted: boolean }>(`/history/${encodeURIComponent(historyId)}`, {
      method: "DELETE",
    });
  },

  async clearLocationHistory(includePinned = false): Promise<{ deleted_count: number }> {
    return apiFetch<{ deleted_count: number }>(`/history?include_pinned=${String(includePinned)}`, {
      method: "DELETE",
    });
  },

  async microExploreArea(params: {
    lat: number;
    lng: number;
    provinceCode: string;
    radiusM?: number;
    includeFootprints?: boolean;
    zoom?: number;
  }): Promise<MicroExploreResponse> {
    const qs = new URLSearchParams({
      lat: String(params.lat),
      lng: String(params.lng),
      province_code: params.provinceCode,
      radius_m: String(params.radiusM ?? 450),
      include_footprints: String(params.includeFootprints ?? true),
      zoom: String(params.zoom ?? 16),
    });
    return apiFetch<MicroExploreResponse>(`/gis/micro-explore?${qs.toString()}`);
  },

  async inspectPoint(lat: number, lng: number, provinceCode?: string): Promise<InspectedPointResult> {
    const qs = new URLSearchParams({ lat: String(lat), lng: String(lng) });
    if (provinceCode) qs.set("province_code", provinceCode);
    return apiFetch<InspectedPointResult>(`/gis/inspect-point?${qs.toString()}`);
  },

  async fastPlanningLookup(lat: number, lng: number, provinceCode?: string): Promise<FastPlanningLookupResult> {
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    const qs = new URLSearchParams({ lat: String(lat), lng: String(lng) });
    if (provinceCode) qs.set("province_code", provinceCode);
    const data = await apiFetch<FastPlanningLookupResult>(`/gis/planning/fast-lookup?${qs.toString()}`);
    const rtt = Number(((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0).toFixed(1));
    return { ...data, client_rtt_ms: rtt };
  },

  async fastPlanningRegionSummary(provinceCode: string): Promise<FastPlanningRegionSummary> {
    return apiFetch<FastPlanningRegionSummary>(
      `/gis/planning/region-summary?province_code=${encodeURIComponent(provinceCode)}`
    );
  },

  async getViewportPlanningZones(params: {
    lat: number;
    lng: number;
    provinceCode?: string;
    radiusM?: number;
    zoom?: number;
  }): Promise<ViewportPlanningResponse> {
    const qs = new URLSearchParams({
      lat: String(params.lat),
      lng: String(params.lng),
      radius_m: String(params.radiusM ?? 420),
      zoom: String(params.zoom ?? 16),
    });
    if (params.provinceCode) qs.set("province_code", params.provinceCode);
    return apiFetch<ViewportPlanningResponse>(`/gis/planning/viewport-zones?${qs.toString()}`);
  },

  async getPlanningLegend(): Promise<DecodedLandUseDetail[]> {
    return apiFetch<DecodedLandUseDetail[]>("/gis/planning/legend");
  },

  async decodePlanningSymbol(landCode: string): Promise<DecodedLandUseDetail> {
    return apiFetch<DecodedLandUseDetail>(`/gis/planning/decode/${encodeURIComponent(landCode)}`);
  },

  async getAreaPriceBenchmark(params: {
    province_code?: string;
    q?: string;
    lat?: number;
    lng?: number;
    property_type?: "ALL" | "LAND" | "HOUSE" | "APARTMENT";
    land_code?: string;
    radius_km?: number;
  }): Promise<AreaPriceBenchmarkResponse> {
    const qs = new URLSearchParams();
    if (params.province_code) qs.set("province_code", params.province_code);
    if (params.q && params.q.trim()) qs.set("q", params.q.trim());
    if (typeof params.lat === "number") qs.set("lat", String(params.lat));
    if (typeof params.lng === "number") qs.set("lng", String(params.lng));
    if (params.property_type) qs.set("property_type", params.property_type);
    if (params.land_code) qs.set("land_code", params.land_code);
    if (typeof params.radius_km === "number") qs.set("radius_km", String(params.radius_km));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiFetch<AreaPriceBenchmarkResponse>(`/prices/area-benchmark${suffix}`);
  },

  async adminImportZoning(payload: {
    province_code: string;
    source_id?: string | null;
    land_code: string;
    zone_name: string;
    planning_period?: string;
    plan_scale?: string;
    area_sqm?: number;
    wgs84_ring: [number, number][];
    source_agency: string;
    legal_document: string;
    effective_date: string;
    official_url: string;
  }): Promise<{ zoning_id: string; bbox: number[]; area_sqm: number }> {
    return apiFetch<{ zoning_id: string; bbox: number[]; area_sqm: number }>("/admin/import/zoning", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};
