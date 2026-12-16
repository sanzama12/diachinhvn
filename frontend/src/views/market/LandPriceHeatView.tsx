"use client";

import React, { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  BarChart3,
  Building2,
  ExternalLink,
  Flame,
  Home,
  Landmark,
  Loader2,
  MapPin,
  Scale,
  Search,
  ShieldCheck,
  Tag,
  TrendingUp,
} from "lucide-react";

import {
  DisclaimerBanner,
  LoadingSkeleton,
  LockedFeatureCard,
  NoOfficialSourceCard,
} from "@/views/shared/PrimitivesView";
import { diachinhApi } from "@/controllers/api.controller";
import { PROVINCES_34, getProvinceByCode } from "@/models/province.model";
import { formatVnd } from "@/controllers/gis-math.controller";
import { useAuthStore } from "@/models/auth.store";
import { useMapStore } from "@/models/map.store";

function formatShortBillion(vnd: number): string {
  if (vnd >= 1_000_000_000) return `${(vnd / 1_000_000_000).toFixed(2).replace(/\.00$/, "")} tỷ`;
  return `${Math.round(vnd / 1_000_000)} triệu`;
}

export function LandPriceHeatView() {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const selectedProvinceCode = useMapStore((s) => s.selectedProvinceCode);
  const setActiveTab = useMapStore((s) => s.setActiveTab);

  const [subTab, setSubTab] = useState<"prices" | "heat">("prices");
  const [provinceFilter, setProvinceFilter] = useState<string>(selectedProvinceCode || "VN-HN");
  const [districtCodeFilter, setDistrictCodeFilter] = useState<number | null>(null);
  const [wardNameFilter, setWardNameFilter] = useState<string>("");
  const [landFilter, setLandFilter] = useState<string>("ALL");
  const [propertyType, setPropertyType] = useState<"ALL" | "LAND" | "HOUSE" | "APARTMENT">("ALL");
  const [searchText, setSearchText] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchText.trim()), 250);
    return () => clearTimeout(t);
  }, [searchText]);

  const { data: divisions } = useQuery({
    queryKey: ["province-divisions", provinceFilter],
    queryFn: () => diachinhApi.getProvinceDivisions(provinceFilter),
    enabled: provinceFilter !== "ALL",
    staleTime: 1000 * 60 * 60,
  });

  const { data: districtWards } = useQuery({
    queryKey: ["district-wards", districtCodeFilter],
    queryFn: () => diachinhApi.getDistrictWards(districtCodeFilter!),
    enabled: Boolean(districtCodeFilter),
    staleTime: 1000 * 60 * 60,
  });

  const canPrice = hasPermission("perm_state_price");
  const canHeat = hasPermission("perm_heat_index");

  const activeProvinceObj =
    provinceFilter !== "ALL" ? getProvinceByCode(provinceFilter) : getProvinceByCode(selectedProvinceCode);

  const selectedDistrictObj = useMemo(
    () => (divisions?.legacy_districts || []).find((d) => d.code === districtCodeFilter) || null,
    [divisions, districtCodeFilter]
  );

  const effectiveSearch =
    (debouncedSearch ||
      wardNameFilter.replace(/^(Phường|Xã|Thị trấn)\s+/i, "").trim() ||
      selectedDistrictObj?.name.replace(/^(Quận|Huyện|Thị xã|Thành phố)\s+/i, "").trim()) ||
    undefined;

  // Pillar 1: Official State Land Prices (QĐ UBND Tỉnh)
  const { data: priceData, isLoading: loadingPrices } = useQuery({
    queryKey: ["state-prices", provinceFilter, landFilter, effectiveSearch],
    queryFn: () =>
      diachinhApi.listStatePrices({
        province_code: provinceFilter === "ALL" ? undefined : provinceFilter,
        land_code: landFilter === "ALL" ? undefined : landFilter,
        q: effectiveSearch,
      }),
    enabled: canPrice && subTab === "prices",
    placeholderData: keepPreviousData,
  });

  // Pillar 2 + Decision Comparison: Live Area Seller-Listing Average vs Official State Decisions
  const { data: benchmarkData, isLoading: loadingBenchmark } = useQuery({
    queryKey: ["area-price-benchmark", provinceFilter, effectiveSearch, propertyType, landFilter],
    queryFn: () =>
      diachinhApi.getAreaPriceBenchmark({
        province_code: provinceFilter === "ALL" ? undefined : provinceFilter,
        q: effectiveSearch,
        property_type: propertyType,
        land_code: landFilter === "ALL" ? undefined : landFilter,
      }),
    enabled: canPrice && subTab === "prices",
    staleTime: 1000 * 60 * 5,
    placeholderData: keepPreviousData,
  });

  const { data: heatData, isLoading: loadingHeat } = useQuery({
    queryKey: ["heat-index-view", provinceFilter],
    queryFn: () => diachinhApi.listHeatIndex(provinceFilter === "ALL" ? undefined : provinceFilter),
    enabled: canHeat && subTab === "heat",
  });

  // Dual-Price Comparison Bar Chart (State VT1 vs Live Seller Area Average in Triệu VNĐ/m²)
  const dualChartData = useMemo(() => {
    const mkt = benchmarkData?.market_seller_average;
    const state = benchmarkData?.official_state_price;
    const rows: Array<{ name: string; "Giá rao bán TB": number; "Giá Nhà nước (VT1)": number }> = [];

    if (mkt?.avg_vnd_sqm || state?.avg_vt1_vnd_sqm) {
      rows.push({
        name: "Trung bình khu vực",
        "Giá rao bán TB": mkt?.avg_vnd_sqm ? Number((mkt.avg_vnd_sqm / 1_000_000).toFixed(1)) : 0,
        "Giá Nhà nước (VT1)": state?.avg_vt1_vnd_sqm ? Number((state.avg_vt1_vnd_sqm / 1_000_000).toFixed(1)) : 0,
      });
    }
    if (mkt?.land_avg_vnd_sqm) {
      rows.push({
        name: "Đất nền / Thổ cư",
        "Giá rao bán TB": Number((mkt.land_avg_vnd_sqm / 1_000_000).toFixed(1)),
        "Giá Nhà nước (VT1)": state?.avg_vt1_vnd_sqm ? Number((state.avg_vt1_vnd_sqm / 1_000_000).toFixed(1)) : 0,
      });
    }
    if (mkt?.house_avg_vnd_sqm) {
      rows.push({
        name: "Nhà phố / Nhà ở",
        "Giá rao bán TB": Number((mkt.house_avg_vnd_sqm / 1_000_000).toFixed(1)),
        "Giá Nhà nước (VT1)": state?.avg_vt1_vnd_sqm ? Number((state.avg_vt1_vnd_sqm / 1_000_000).toFixed(1)) : 0,
      });
    }
    if (mkt?.apartment_avg_vnd_sqm) {
      rows.push({
        name: "Căn hộ / Chung cư",
        "Giá rao bán TB": Number((mkt.apartment_avg_vnd_sqm / 1_000_000).toFixed(1)),
        "Giá Nhà nước (VT1)": 0,
      });
    }
    return rows;
  }, [benchmarkData]);

  // Official State Route Comparison Chart
  const comparisonChartData = useMemo(() => {
    const items = priceData?.items || [];
    return items.slice(0, 6).map((item) => ({
      name: `${item.street_name.replace(/^(Phố|Đường)\s+/i, "")} (${item.province_code.replace("VN-", "")})`,
      VT1: Number((item.vt1_vnd_sqm / 1_000_000).toFixed(1)),
      "Kỳ trước": item.previous_vt1_vnd_sqm ? Number((item.previous_vt1_vnd_sqm / 1_000_000).toFixed(1)) : 0,
    }));
  }, [priceData]);

  const mkt = benchmarkData?.market_seller_average;
  const stSummary = benchmarkData?.official_state_price;
  const cmp = benchmarkData?.decision_comparison;

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5">
      {/* Header & Sub-tab Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0284C7]">
            <BarChart3 className="w-4 h-4" />
            Đối chiếu Song song: Giá Rao Bán Thực Tế vs Quyết Định Bảng Giá Đất Nhà Nước
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#0D2542] mt-0.5">
            Giá Trung Bình Khu Vực (Người Bán) &amp; Giá Chính Thống Nhà Nước
          </h1>
        </div>

        <div className="inline-grid grid-cols-2 p-1 rounded-full bg-white border-[1.5px] border-[#0D2542]">
          <button
            type="button"
            onClick={() => setSubTab("prices")}
            className={`min-h-[38px] px-4 rounded-full text-xs font-extrabold transition-colors cursor-pointer ${
              subTab === "prices" ? "bg-[#0D2542] text-[#FFF6BC]" : "text-[#0D2542] hover:bg-[#EFF8FF]"
            }`}
          >
            Giá Nhà nước &amp; Thị trường
          </button>
          <button
            type="button"
            onClick={() => setSubTab("heat")}
            className={`min-h-[38px] px-4 rounded-full text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              subTab === "heat" ? "bg-[#0D2542] text-[#FFF6BC]" : "text-[#0D2542] hover:bg-[#EFF8FF]"
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            Chỉ số Độ Hot (0–100)
          </button>
        </div>
      </div>

      {/* Filter Bar (34 Provinces -> District & Ward Cascading + Property Type + Street Search) */}
      <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-white shadow-[0_3px_0_rgba(13,37,66,0.12)] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div>
          <label className="block text-[11px] font-bold text-[#0D2542] mb-1">1. Chọn 34 Tỉnh / TP</label>
          <select
            value={provinceFilter}
            onChange={(e) => {
              setProvinceFilter(e.target.value);
              setDistrictCodeFilter(null);
              setWardNameFilter("");
            }}
            className="w-full min-h-[40px] px-3 rounded-xl border border-[#B8DCF4] bg-[#F8FCFF] text-xs font-bold text-[#0D2542]"
          >
            <option value="ALL">Tất cả 34 Tỉnh/TP</option>
            {PROVINCES_34.map((p) => (
              <option key={p.province_code} value={p.province_code}>
                {p.name_vi} {p.price_sync_status === "OFFICIAL_SYNCED" ? "★ (Có QĐ)" : ""}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#0D2542] mb-1">
            2. Quận / Huyện ({divisions?.counts.legacy_districts_total ?? 0})
          </label>
          <select
            disabled={provinceFilter === "ALL"}
            value={districtCodeFilter ?? ""}
            onChange={(e) => {
              const v = e.target.value ? Number(e.target.value) : null;
              setDistrictCodeFilter(v);
              setWardNameFilter("");
            }}
            className="w-full min-h-[40px] px-3 rounded-xl border border-[#B8DCF4] bg-[#F8FCFF] disabled:opacity-50 text-xs text-[#0D2542]"
          >
            <option value="">{provinceFilter === "ALL" ? "Chọn tỉnh trước..." : "Tất cả Quận / Huyện"}</option>
            {(divisions?.legacy_districts || []).map((d) => (
              <option key={d.code} value={d.code}>
                {d.name}
                {d.legacy_province_name ? ` (${d.legacy_province_name.replace(/^(Tỉnh|Thành phố)\s+/i, "")})` : ""}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#0D2542] mb-1">
            3. Xã / Phường ({districtCodeFilter ? districtWards?.wards.length ?? 0 : divisions?.counts.new_wards_total ?? 0})
          </label>
          <select
            disabled={provinceFilter === "ALL"}
            value={wardNameFilter}
            onChange={(e) => setWardNameFilter(e.target.value)}
            className="w-full min-h-[40px] px-3 rounded-xl border border-[#B8DCF4] bg-[#F8FCFF] disabled:opacity-50 text-xs text-[#0D2542]"
          >
            <option value="">{provinceFilter === "ALL" ? "Chọn tỉnh trước..." : "Tất cả Xã / Phường"}</option>
            {(districtCodeFilter ? districtWards?.wards || [] : divisions?.new_wards || []).map((w) => (
              <option key={w.code} value={w.name}>
                {w.name}
              </option>
            ))}
          </select>
        </div>

        {subTab === "prices" && (
          <>
            <div>
              <label className="block text-[11px] font-bold text-[#0D2542] mb-1">4. Loại tin người bán</label>
              <select
                value={propertyType}
                onChange={(e) => setPropertyType(e.target.value as "ALL" | "LAND" | "HOUSE" | "APARTMENT")}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#B8DCF4] bg-[#F8FCFF] text-xs font-semibold text-[#0D2542]"
              >
                <option value="ALL">Tất cả Nhà &amp; Đất</option>
                <option value="LAND">Đất nền / Đất thổ cư</option>
                <option value="HOUSE">Nhà ở / Nhà phố</option>
                <option value="APARTMENT">Căn hộ / Chung cư</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#0D2542] mb-1">5. Loại đất NN (TT08)</label>
              <select
                value={landFilter}
                onChange={(e) => setLandFilter(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#B8DCF4] bg-[#F8FCFF] text-xs text-[#0D2542]"
              >
                <option value="ALL">Tất cả loại đất</option>
                <option value="ODT">ODT — Đất ở đô thị</option>
                <option value="ONT">ONT — Đất ở nông thôn</option>
                <option value="TMD">TMD — Thương mại, DV</option>
                <option value="SKC">SKC — Sản xuất phi NN</option>
                <option value="CLN">CLN — Cây lâu năm</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#0D2542] mb-1">6. Tìm tuyến đường / khu vực</label>
              <div className="relative">
                <Search className="w-4 h-4 text-[#52A4E0] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Thống Nhất, Tân Hải, Bạch Đằng..."
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-[#B8DCF4] bg-[#F8FCFF] text-xs text-[#0D2542]"
                />
              </div>
            </div>
          </>
        )}
      </div>

      {/* SUB-TAB 1: DUAL-PRICE DECISION ENGINE (OFFICIAL STATE PRICE + LIVE SELLER LISTING AVERAGE) */}
      {subTab === "prices" && (
        <>
          {!canPrice ? (
            <LockedFeatureCard
              featureTitle="Tra cứu Giá Trung Bình Người Đăng Bán & Bảng Giá Đất Nhà Nước"
              flagKey="perm_state_price"
              description="So sánh trực tiếp giá trung bình khu vực từ tin người bán đang đăng thực tế với Bảng giá đất chính thống theo Quyết định UBND tỉnh."
            />
          ) : (
            <div className="space-y-5">
              {/* ========================================================================
                  DUAL-PILLAR COMPARISON KPI DASHBOARD (SELLER AVERAGE vs OFFICIAL STATE)
                 ======================================================================== */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* PILLAR 1: LIVE AREA AVERAGE FROM REAL SELLERS */}
                <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-white shadow-[0_3px_0_rgba(13,37,66,0.14)] overflow-hidden flex flex-col">
                  <div className="px-4 py-2.5 bg-[#FFFBE0] border-b border-[#0D2542]/20 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold text-[#0D2542] uppercase inline-flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-[#D97706]" />
                      GIÁ TRUNG BÌNH NGƯỜI ĐĂNG BÁN (LIVE)
                    </span>
                    {loadingBenchmark ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0284C7]" />
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-[#0D2542] text-[#FFF6BC] font-mono text-[10px] font-bold">
                        {mkt?.sample_count ?? 0} tin chuẩn
                      </span>
                    )}
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                    {loadingBenchmark ? (
                      <div className="py-6 text-center text-xs text-[#475569] flex flex-col items-center gap-2">
                        <Loader2 className="w-5 h-5 animate-spin text-[#0284C7]" />
                        Đang tổng hợp tin rao bán thực tế khu vực...
                      </div>
                    ) : mkt && mkt.avg_vnd_sqm ? (
                      <>
                        <div>
                          <div className="text-[11px] text-[#475569]">{mkt.scope_label_vi}</div>
                          <div className="text-2xl font-black text-[#0D2542] font-mono tabular-data mt-1">
                            {formatVnd(mkt.avg_vnd_sqm)}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#475569] font-mono tabular-data">
                            <span>
                              Trung vị: <strong className="text-[#0D2542]">{formatVnd(mkt.median_vnd_sqm)}</strong>
                            </span>
                            <span>
                              Phổ biến: <strong>{formatVnd(mkt.p25_vnd_sqm)}</strong> –{" "}
                              <strong>{formatVnd(mkt.p75_vnd_sqm)}</strong>
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-1.5 text-[10.5px] tabular-data">
                          <div className="rounded-xl bg-[#EFF8FF] border border-[#BAE6FD] p-2">
                            <div className="text-[#475569] inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-[#0284C7]" /> Đất nền
                            </div>
                            <div className="font-mono font-extrabold text-[#0D2542] mt-0.5">
                              {mkt.land_avg_vnd_sqm ? `${(mkt.land_avg_vnd_sqm / 1e6).toFixed(1)} tr` : "—"}
                            </div>
                          </div>
                          <div className="rounded-xl bg-[#EFF8FF] border border-[#BAE6FD] p-2">
                            <div className="text-[#475569] inline-flex items-center gap-1">
                              <Home className="w-3 h-3 text-[#0284C7]" /> Nhà phố
                            </div>
                            <div className="font-mono font-extrabold text-[#0D2542] mt-0.5">
                              {mkt.house_avg_vnd_sqm ? `${(mkt.house_avg_vnd_sqm / 1e6).toFixed(1)} tr` : "—"}
                            </div>
                          </div>
                          <div className="rounded-xl bg-[#EFF8FF] border border-[#BAE6FD] p-2">
                            <div className="text-[#475569] inline-flex items-center gap-1">
                              <Building2 className="w-3 h-3 text-[#0284C7]" /> Chung cư
                            </div>
                            <div className="font-mono font-extrabold text-[#0D2542] mt-0.5">
                              {mkt.apartment_avg_vnd_sqm ? `${(mkt.apartment_avg_vnd_sqm / 1e6).toFixed(1)} tr` : "—"}
                            </div>
                          </div>
                        </div>

                        <div className="text-[10px] text-[#64748B] pt-2 border-t border-[#EBF5FB] flex items-center justify-between gap-2">
                          <span>Nguồn: {mkt.source_name} ({mkt.total_active_listings.toLocaleString("vi-VN")} tin sàn)</span>
                          <a
                            href={mkt.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#0284C7] font-bold hover:underline inline-flex items-center gap-0.5 shrink-0"
                          >
                            Sàn gốc <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </>
                    ) : (
                      <div className="py-4 text-xs text-[#475569]">
                        Chưa có đủ tin người bán khớp từ khóa lọc này. Thử bỏ bớt bộ lọc tên đường/phường để xem toàn tỉnh.
                      </div>
                    )}
                  </div>
                </div>

                {/* PILLAR 2: OFFICIAL GOVERNMENT LAND PRICE DECISION */}
                <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-white shadow-[0_3px_0_rgba(13,37,66,0.14)] overflow-hidden flex flex-col">
                  <div className="px-4 py-2.5 bg-[#E7F5FE] border-b border-[#0D2542]/20 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold text-[#0D2542] uppercase inline-flex items-center gap-1.5">
                      <Landmark className="w-3.5 h-3.5 text-[#059669]" />
                      GIÁ CHÍNH THỐNG NHÀ NƯỚC (QĐ UBND)
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        stSummary?.sync_status === "OFFICIAL_SYNCED"
                          ? "bg-emerald-100 text-[#047857] border border-emerald-400"
                          : "bg-amber-100 text-[#92400E] border border-amber-300"
                      }`}
                    >
                      {stSummary?.sync_status === "OFFICIAL_SYNCED" ? "Đã xác thực QĐ" : "Chưa nạp QĐ"}
                    </span>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                    {stSummary && stSummary.sync_status === "OFFICIAL_SYNCED" && stSummary.avg_vt1_vnd_sqm ? (
                      <>
                        <div>
                          <div className="text-[11px] text-[#475569]">
                            {stSummary.match_scope === "EXACT_ROUTE_OR_WARD"
                              ? `Khớp trực tiếp tuyến/khu vực (${stSummary.record_count} bản ghi QĐ)`
                              : `Trung bình VT1 các tuyến đã nạp tại ${benchmarkData?.province_name} (${stSummary.record_count} tuyến)`}
                          </div>
                          <div className="text-2xl font-black text-[#047857] font-mono tabular-data mt-1">
                            {formatVnd(stSummary.avg_vt1_vnd_sqm)}
                          </div>
                          <div className="mt-1 text-[11px] text-[#475569] font-mono tabular-data">
                            Biên độ VT1 QĐ:{" "}
                            <strong className="text-[#0D2542]">{formatVnd(stSummary.min_vt1_vnd_sqm)}</strong> –{" "}
                            <strong className="text-[#0D2542]">{formatVnd(stSummary.max_vt1_vnd_sqm)}</strong>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          {stSummary.decisions.slice(0, 2).map((dec) => (
                            <div
                              key={dec.legal_document}
                              className="rounded-xl bg-emerald-50/70 border border-emerald-200 px-2.5 py-1.5 text-[11px]"
                            >
                              <div className="font-bold text-[#065F46] inline-flex items-center gap-1">
                                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                {dec.legal_document}
                              </div>
                              <div className="text-[10px] text-[#047857] flex items-center justify-between gap-2 mt-0.5">
                                <span>
                                  {dec.source_agency} · Hiệu lực {dec.effective_date}
                                </span>
                                <a
                                  href={dec.official_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="underline font-bold inline-flex items-center gap-0.5 shrink-0"
                                >
                                  Văn bản <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs text-[#78350F] leading-relaxed">
                          <strong>Chưa đồng bộ Quyết định Bảng giá đất UBND tỉnh</strong> cho{" "}
                          <strong>{activeProvinceObj.name_vi}</strong>. Hệ thống tuân thủ nguyên tắc{" "}
                          <strong>tuyệt đối không tự chế giá Nhà nước</strong>.
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <a
                            href={activeProvinceObj.official_portal_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-full bg-white hover:bg-[#EFF8FF] border border-[#0D2542] text-[11px] font-bold text-[#0D2542] inline-flex items-center gap-1"
                          >
                            Cổng {activeProvinceObj.short_name} <ExternalLink className="w-3 h-3 text-[#0284C7]" />
                          </a>
                          <button
                            type="button"
                            onClick={() => setActiveTab("admin")}
                            className="px-3 py-1.5 rounded-full bg-[#FFF6BC] hover:bg-[#FCEB8A] border border-[#0D2542] text-[11px] font-extrabold text-[#0D2542] cursor-pointer"
                          >
                            Nạp QĐ bảng giá (Admin)
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* PILLAR 3: DECISION RATIO (MARKET vs STATE) */}
                <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-gradient-to-br from-[#EFF8FF] via-white to-[#FFFBE0] shadow-[0_3px_0_rgba(13,37,66,0.14)] p-4 flex flex-col justify-between space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold text-[#0D2542] uppercase inline-flex items-center gap-1.5">
                      <Scale className="w-3.5 h-3.5 text-[#0284C7]" />
                      ĐỐI CHIẾU RA QUYẾT ĐỊNH
                    </span>
                    {benchmarkData && (
                      <span className="font-mono text-[10px] text-[#64748B] tabular-data">
                        {benchmarkData.latency_ms.toFixed(0)}ms
                      </span>
                    )}
                  </div>

                  {cmp?.has_both_benchmarks && cmp.market_to_state_ratio !== null ? (
                    <div className="space-y-2">
                      <div className="flex items-baseline gap-2">
                        <span className="text-3xl font-black text-[#0D2542] font-mono tabular-data">
                          {cmp.market_to_state_ratio}×
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-extrabold font-mono ${
                            (cmp.market_vs_state_diff_pct ?? 0) >= 0
                              ? "bg-amber-100 text-[#B45309]"
                              : "bg-emerald-100 text-[#047857]"
                          }`}
                        >
                          {(cmp.market_vs_state_diff_pct ?? 0) >= 0 ? "+" : ""}
                          {cmp.market_vs_state_diff_pct}% so với VT1 NN
                        </span>
                      </div>
                      <p className="text-xs text-[#334155] leading-relaxed">{cmp.interpretation_vi}</p>
                    </div>
                  ) : (
                    <p className="text-xs text-[#334155] leading-relaxed">
                      {cmp?.interpretation_vi ||
                        "Chọn tỉnh/phường hoặc nhập tên đường để đối chiếu tức thì giữa giá người dân đang đăng bán thực tế và giá Nhà nước ban hành."}
                    </p>
                  )}

                  <div className="rounded-xl bg-white/90 border border-[#B8DCF4] p-2.5 text-[10.5px] text-[#475569] leading-relaxed">
                    <strong>Phương pháp tính:</strong> {mkt?.methodology_vi || "Trung bình cắt nhiễu 10% (Trimmed Mean) + Trung vị (Median) từ tin đăng công khai có giá & diện tích hợp lệ."}
                  </div>
                </div>
              </div>

              {/* Dual-Price Comparison Bar Chart */}
              {dualChartData.length > 0 && (
                <div className="rounded-2xl border border-[#B8DCF4] bg-white p-5">
                  <div className="mb-3">
                    <h2 className="text-sm font-extrabold text-[#0D2542] inline-flex items-center gap-1.5">
                      <TrendingUp className="w-4 h-4 text-[#0284C7]" />
                      Biểu đồ So sánh Giá Rao Bán Trung Bình vs Giá Nhà Nước VT1 (Triệu VNĐ/m²)
                    </h2>
                    <p className="text-[11px] text-[#475569]">
                      Phân tách theo loại hình BĐS người bán đang rao tại {benchmarkData?.province_name}
                      {effectiveSearch ? ` · Bộ lọc "${effectiveSearch}"` : ""}
                    </p>
                  </div>
                  <div className="h-[240px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={dualChartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#EBF5FB" />
                        <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#0D2542" }} />
                        <YAxis tick={{ fontSize: 11, fill: "#475569" }} unit=" tr" />
                        <Tooltip
                          formatter={(val: unknown) => [`${val} triệu ₫/m²`, ""]}
                          contentStyle={{ borderRadius: 12, borderColor: "#0D2542", fontSize: 12 }}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="Giá rao bán TB" fill="#0284C7" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="Giá Nhà nước (VT1)" fill="#10B981" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* ========================================================================
                  REAL SELLER LISTINGS TABLE (100% VERIFIABLE CLICKABLE LINKS TO SOURCE!)
                 ======================================================================== */}
              {mkt && mkt.sample_listings.length > 0 && (
                <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-white overflow-hidden">
                  <div className="px-4 py-3 bg-[#FFFBE0] border-b border-[#0D2542]/20 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-extrabold text-[#0D2542]">
                        Tin Người Dân / Môi Giới Đang Rao Bán Thực Tế ({mkt.sample_listings.length} mẫu gần nhất)
                      </h2>
                      <p className="text-[11px] text-[#475569]">
                        Bấm vào từng tin để kiểm chứng trực tiếp tin gốc đang đăng bán trên Nhà Tốt / Chợ Tốt
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-white border border-[#0D2542] text-[11px] font-mono font-extrabold text-[#0D2542] tabular-data">
                      TB khu vực: {formatVnd(mkt.avg_vnd_sqm)}
                    </span>
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-[#F4F9FD] border-b border-[#D4E6F1] text-[#0D2542]">
                        <tr>
                          <th className="py-2.5 px-4 text-left font-bold">Tin rao bán &amp; Địa chỉ thực tế</th>
                          <th className="py-2.5 px-3 text-left font-bold">Loại hình</th>
                          <th className="py-2.5 px-3 text-right font-bold">Diện tích</th>
                          <th className="py-2.5 px-3 text-right font-bold">Tổng giá rao</th>
                          <th className="py-2.5 px-3 text-right font-bold">Đơn giá / m²</th>
                          <th className="py-2.5 px-4 text-right font-bold">Kiểm chứng</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EBF5FB]">
                        {mkt.sample_listings.map((ad) => (
                          <tr key={ad.list_id} className="hover:bg-[#F8FCFF]">
                            <td className="py-2.5 px-4 max-w-[340px]">
                              <div className="font-bold text-[#0D2542] truncate" title={ad.subject}>
                                {ad.subject}
                              </div>
                              <div className="text-[11px] text-[#475569] truncate">
                                {[ad.street_name, ad.ward_name, ad.area_name, ad.region_name]
                                  .filter(Boolean)
                                  .join(", ")}
                              </div>
                              <div className="text-[10px] text-[#64748B] mt-0.5 flex items-center gap-2">
                                {ad.is_owner_direct && (
                                  <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-[#047857] font-bold">
                                    Cá nhân đăng
                                  </span>
                                )}
                                {ad.posted_date && <span>{ad.posted_date}</span>}
                                {ad.seller_name && <span>· {ad.seller_name}</span>}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded-full bg-[#EFF8FF] border border-[#BAE6FD] text-[10.5px] font-bold text-[#0D2542]">
                                {ad.category_vi}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-data whitespace-nowrap">
                              {ad.size_sqm} m²
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-[#334155] tabular-data whitespace-nowrap">
                              {formatShortBillion(ad.price_vnd)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-extrabold text-[#0284C7] tabular-data whitespace-nowrap">
                              {formatVnd(ad.price_vnd_sqm)}
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <a
                                href={ad.listing_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FFF6BC] hover:bg-[#FCEB8A] border border-[#0D2542] text-[10.5px] font-extrabold text-[#0D2542]"
                              >
                                Xem tin <ExternalLink className="w-3 h-3" />
                              </a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Card List */}
                  <div className="md:hidden divide-y divide-[#EBF5FB]">
                    {mkt.sample_listings.map((ad) => (
                      <div key={ad.list_id} className="p-3.5 space-y-2 text-xs">
                        <div className="font-bold text-[#0D2542] leading-snug">{ad.subject}</div>
                        <div className="text-[11px] text-[#475569]">
                          {[ad.street_name, ad.ward_name, ad.area_name].filter(Boolean).join(", ")}
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <div className="font-mono tabular-data">
                            <span className="font-extrabold text-[#0284C7]">{formatVnd(ad.price_vnd_sqm)}</span>
                            <span className="text-[11px] text-[#64748B] ml-2">
                              ({formatShortBillion(ad.price_vnd)} · {ad.size_sqm} m²)
                            </span>
                          </div>
                          <a
                            href={ad.listing_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded-full bg-[#FFF6BC] border border-[#0D2542] text-[10.5px] font-extrabold text-[#0D2542] inline-flex items-center gap-1 shrink-0"
                          >
                            Tin gốc <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ========================================================================
                  OFFICIAL STATE LAND PRICE DECISIONS TABLE (VT1–VT4, QĐ UBND TỈNH)
                 ======================================================================== */}
              {loadingPrices ? (
                <LoadingSkeleton rows={3} />
              ) : !priceData || priceData.items.length === 0 ? (
                <NoOfficialSourceCard
                  title={`Chưa có danh mục tuyến đường Bảng giá đất UBND tỉnh (${activeProvinceObj.short_name})`}
                  message={priceData?.no_official_source_message || undefined}
                  province={activeProvinceObj}
                  onUploadAction={() => setActiveTab("admin")}
                  uploadLabel="Nạp Quyết định Bảng giá đất trong Admin Portal"
                />
              ) : (
                <div className="space-y-4">
                  {/* Comparison Chart (Official VT1 New vs Previous) */}
                  {comparisonChartData.length >= 2 && (
                    <div className="rounded-2xl border border-[#D4E6F1] bg-white p-5">
                      <div className="mb-3">
                        <h2 className="text-sm font-bold text-[#1B4965] inline-flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                          Biến động Bảng giá đất chính thống Nhà nước (VT1 Mới vs Kỳ trước — Triệu VNĐ/m²)
                        </h2>
                        <p className="text-[11px] text-[#475569]">
                          Trích nguyên văn Quyết định UBND cấp tỉnh: QĐ 71/2024 (Hà Nội), QĐ 79/2024 (TP.HCM), QĐ 59/2024 (Đà Nẵng)
                        </p>
                      </div>
                      <div className="h-[230px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={comparisonChartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#EBF5FB" />
                            <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#475569" }} />
                            <YAxis tick={{ fontSize: 11, fill: "#475569" }} unit=" tr" />
                            <Tooltip
                              formatter={(val: unknown) => [`${val} triệu ₫/m²`, ""]}
                              contentStyle={{ borderRadius: 12, borderColor: "#D4E6F1", fontSize: 12 }}
                            />
                            <Legend wrapperStyle={{ fontSize: 12 }} />
                            <Bar dataKey="VT1" name="VT1 Hiện hành (Nhà nước)" fill="#10B981" radius={[6, 6, 0, 0]} />
                            <Bar dataKey="Kỳ trước" name="VT1 Kỳ trước" fill="#CBD5E1" radius={[6, 6, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}

                  {/* Official State Land Price Table */}
                  <div className="hidden md:block rounded-2xl border border-[#D4E6F1] bg-white overflow-hidden">
                    <div className="px-4 py-3 bg-[#E7F5FE] border-b border-[#D4E6F1] flex items-center justify-between">
                      <h2 className="text-sm font-extrabold text-[#0D2542] inline-flex items-center gap-1.5">
                        <Landmark className="w-4 h-4 text-[#059669]" />
                        Chi tiết Bảng giá đất Chính thống Nhà nước (VT1–VT4)
                      </h2>
                      <span className="text-[11px] font-bold text-[#047857]">
                        {priceData.items.length} tuyến đã xác minh Quyết định
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-[#F4F9FD] border-b border-[#D4E6F1] text-[#1B4965]">
                          <tr>
                            <th className="py-3 px-4 text-left font-bold">Tuyến đường / Đoạn đường</th>
                            <th className="py-3 px-3 text-left font-bold">Loại đất</th>
                            <th className="py-3 px-3 text-right font-bold">VT1 (Mặt tiền)</th>
                            <th className="py-3 px-3 text-right font-bold">VT2</th>
                            <th className="py-3 px-3 text-right font-bold">VT3</th>
                            <th className="py-3 px-3 text-right font-bold">VT4</th>
                            <th className="py-3 px-4 text-left font-bold">Quyết định UBND gốc</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EBF5FB]">
                          {priceData.items.map((item) => (
                            <tr key={item.price_id} className="hover:bg-[#F8FBFE]">
                              <td className="py-3 px-4">
                                <div className="font-bold text-[#1B4965]">{item.street_name}</div>
                                <div className="text-[11px] text-[#475569]">
                                  {item.ward_or_area_name} · Đoạn: {item.segment_from} – {item.segment_to}
                                </div>
                              </td>
                              <td className="py-3 px-3">
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#F4F9FD] border border-[#D4E6F1] font-mono font-bold text-[#1B4965]">
                                  <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: item.hex_color }} />
                                  {item.land_code}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-right font-mono font-bold text-[#047857] tabular-data whitespace-nowrap">
                                {formatVnd(item.vt1_vnd_sqm)}
                                {item.yoy_adjustment_pct !== null && (
                                  <div className="text-[10px] font-semibold text-[#10B981]">
                                    +{item.yoy_adjustment_pct}% vs kỳ cũ
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-[#334155] tabular-data whitespace-nowrap">
                                {formatVnd(item.vt2_vnd_sqm)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-[#334155] tabular-data whitespace-nowrap">
                                {formatVnd(item.vt3_vnd_sqm)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-[#334155] tabular-data whitespace-nowrap">
                                {formatVnd(item.vt4_vnd_sqm)}
                              </td>
                              <td className="py-3 px-4">
                                <div className="font-semibold text-[#0F172A] inline-flex items-center gap-1">
                                  <ShieldCheck className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                                  {item.legal_document}
                                </div>
                                <div className="text-[11px] text-[#475569] flex items-center gap-2 mt-0.5">
                                  <span>{item.source_agency}</span>
                                  <a
                                    href={item.official_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[#3D8BBE] hover:underline inline-flex items-center gap-0.5"
                                  >
                                    Nguồn <ExternalLink className="w-3 h-3" />
                                  </a>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Mobile Cards */}
                  <div className="md:hidden space-y-3">
                    {priceData.items.map((item) => (
                      <div key={item.price_id} className="rounded-2xl border border-[#D4E6F1] bg-white p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-[#1B4965]">{item.street_name}</div>
                            <div className="text-[11px] text-[#475569]">
                              {item.ward_or_area_name} · {item.segment_from} – {item.segment_to}
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F4F9FD] border border-[#D4E6F1] text-[11px] font-mono font-bold text-[#1B4965]">
                            <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: item.hex_color }} />
                            {item.land_code}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs tabular-data font-mono">
                          <div className="rounded-xl bg-emerald-50 p-2.5">
                            <div className="font-sans text-[10px] text-[#047857]">VT1 (Nhà nước)</div>
                            <div className="font-bold text-[#065F46] mt-0.5">{formatVnd(item.vt1_vnd_sqm)}</div>
                          </div>
                          <div className="rounded-xl bg-[#F8FBFE] border border-[#D4E6F1] p-2.5">
                            <div className="font-sans text-[10px] text-[#475569]">VT2</div>
                            <div className="font-semibold text-[#334155] mt-0.5">{formatVnd(item.vt2_vnd_sqm)}</div>
                          </div>
                        </div>
                        <div className="pt-2 border-t border-[#EBF5FB] flex items-center justify-between text-[11px] text-[#475569]">
                          <span>{item.legal_document}</span>
                          <a
                            href={item.official_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#3D8BBE] font-semibold inline-flex items-center gap-1"
                          >
                            Cổng gốc <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* SUB-TAB 2: HEAT INDEX (0-100) */}
      {subTab === "heat" && (
        <>
          {!canHeat ? (
            <LockedFeatureCard
              featureTitle="Bản đồ nhiệt Độ Hot khu vực (Thang 0–100)"
              flagKey="perm_heat_index"
              description="Đánh giá sức nóng khu vực theo mô hình trọng số minh bạch: Biến động giá 25%, Sức cầu tra cứu 30%, Động lực hạ tầng/quy hoạch 30%, Giao dịch/đấu giá 15%."
            />
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#D4E6F1] bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#1B4965]">
                    Công thức Trọng số Minh bạch Chỉ số Độ Hot (0–100)
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-3 h-3 rounded-full bg-[#60A5FA]" /> Lạnh (0–29)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-3 h-3 rounded-full bg-[#34D399]" /> Ổn định (30–54)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-3 h-3 rounded-full bg-[#FBBF24]" /> Tăng nhiệt (55–77)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-3 h-3 rounded-full bg-[#F87171]" /> Sốt cục bộ (78–100)
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs tabular-data">
                  {[
                    { label: "Biến động giá", weight: "25%", desc: "Chênh lệch Bảng giá & giao dịch công khai" },
                    { label: "Sức cầu tra cứu", weight: "30%", desc: "Lưu lượng tra cứu tọa độ/quy hoạch thực tế" },
                    { label: "Động lực hạ tầng / QH", weight: "30%", desc: "Đồ án phân khu, mở đường, hạ tầng trọng điểm" },
                    { label: "Giao dịch / Đấu giá", weight: "15%", desc: "Kết quả đấu giá QSDĐ công khai của địa phương" },
                  ].map((f) => (
                    <div key={f.label} className="rounded-xl bg-[#F4F9FD] border border-[#D4E6F1] p-3">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#1B4965]">{f.label}</span>
                        <span className="font-mono font-bold text-[#3D8BBE]">{f.weight}</span>
                      </div>
                      <p className="text-[11px] text-[#475569] mt-1">{f.desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              {loadingHeat ? (
                <LoadingSkeleton rows={3} />
              ) : !heatData || heatData.items.length === 0 ? (
                <NoOfficialSourceCard
                  title="Chưa đồng bộ đủ dữ liệu nguồn chính thức để tính Độ Hot"
                  message={heatData?.no_official_source_message || undefined}
                  province={activeProvinceObj}
                  onUploadAction={() => setActiveTab("admin")}
                  uploadLabel="Nạp bộ chỉ số nguồn xác minh trong Admin Portal"
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {heatData.items.map((m) => (
                    <div key={m.metric_id} className="rounded-2xl border border-[#D4E6F1] bg-white p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-sm font-bold text-[#1B4965]">{m.area_label}</div>
                          <div className="text-[11px] text-[#475569] font-mono">H3: {m.h3_index}</div>
                        </div>
                        <div
                          className="px-3 py-1.5 rounded-xl font-mono font-bold text-white text-sm tabular-data"
                          style={{ backgroundColor: m.heat_color_hex }}
                        >
                          {m.composite_heat_score}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[11px] tabular-data text-[#475569]">
                        <div>Giá (25%): <strong className="text-[#0F172A]">{m.price_momentum_score}</strong></div>
                        <div>Cầu (30%): <strong className="text-[#0F172A]">{m.search_demand_score}</strong></div>
                        <div>Hạ tầng (30%): <strong className="text-[#0F172A]">{m.infra_planning_score}</strong></div>
                        <div>Đấu giá (15%): <strong className="text-[#0F172A]">{m.auction_tx_score}</strong></div>
                      </div>
                      <div className="text-[10px] text-[#64748B] pt-2 border-t border-[#EBF5FB]">
                        Nguồn: {m.source_agency} · {m.legal_document}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      <DisclaimerBanner />
    </div>
  );
}
