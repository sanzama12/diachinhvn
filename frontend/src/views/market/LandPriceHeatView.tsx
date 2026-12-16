"use client";

import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
  ExternalLink,
  Flame,
  Search,
  ShieldCheck,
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

export function LandPriceHeatView() {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const { selectedProvinceCode, setActiveTab } = useMapStore();

  const [subTab, setSubTab] = useState<"prices" | "heat">("prices");
  const [provinceFilter, setProvinceFilter] = useState<string>("ALL");
  const [districtCodeFilter, setDistrictCodeFilter] = useState<number | null>(null);
  const [wardNameFilter, setWardNameFilter] = useState<string>("");
  const [landFilter, setLandFilter] = useState<string>("ALL");
  const [searchText, setSearchText] = useState("");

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

  const effectiveSearch = (searchText.trim() || wardNameFilter.replace(/^(Phường|Xã|Thị trấn)\s+/i, "").trim()) || undefined;

  const { data: priceData, isLoading: loadingPrices } = useQuery({
    queryKey: ["state-prices", provinceFilter, landFilter, effectiveSearch],
    queryFn: () =>
      diachinhApi.listStatePrices({
        province_code: provinceFilter === "ALL" ? undefined : provinceFilter,
        land_code: landFilter === "ALL" ? undefined : landFilter,
        q: effectiveSearch,
      }),
    enabled: canPrice && subTab === "prices",
  });

  const { data: heatData, isLoading: loadingHeat } = useQuery({
    queryKey: ["heat-index-view", provinceFilter],
    queryFn: () => diachinhApi.listHeatIndex(provinceFilter === "ALL" ? undefined : provinceFilter),
    enabled: canHeat && subTab === "heat",
  });

  // Top verified routes chart data (converted to Triệu VNĐ/m² for clean comparison)
  const comparisonChartData = useMemo(() => {
    const items = priceData?.items || [];
    return items.slice(0, 6).map((item) => ({
      name: `${item.street_name.replace(/^(Phố|Đường)\s+/i, "")} (${item.province_code.replace("VN-", "")})`,
      VT1: Number((item.vt1_vnd_sqm / 1_000_000).toFixed(1)),
      VT2: item.vt2_vnd_sqm ? Number((item.vt2_vnd_sqm / 1_000_000).toFixed(1)) : 0,
      "Kỳ trước": item.previous_vt1_vnd_sqm ? Number((item.previous_vt1_vnd_sqm / 1_000_000).toFixed(1)) : 0,
    }));
  }, [priceData]);

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5">
      {/* Header & Sub-tab Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3D8BBE]">
            <BarChart3 className="w-4 h-4" />
            Dữ liệu chuẩn Quyết định UBND cấp tỉnh · Zero-Hallucination
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#1B4965] mt-0.5">
            Bảng giá đất Nhà nước &amp; Chỉ số Độ Hot toàn quốc
          </h1>
        </div>

        <div className="inline-grid grid-cols-2 p-1 rounded-xl bg-white border border-[#D4E6F1]">
          <button
            type="button"
            onClick={() => setSubTab("prices")}
            className={`min-h-[42px] px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              subTab === "prices" ? "bg-[#5BA4CF] text-white" : "text-[#475569] hover:text-[#1B4965]"
            }`}
          >
            Bảng giá đất (VT1–VT4)
          </button>
          <button
            type="button"
            onClick={() => setSubTab("heat")}
            className={`min-h-[42px] px-4 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              subTab === "heat" ? "bg-[#5BA4CF] text-white" : "text-[#475569] hover:text-[#1B4965]"
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            Chỉ số Độ Hot (0–100)
          </button>
        </div>
      </div>

      {/* Filter Bar (34 Provinces -> Cascading Districts & Wards + Land Code + Street Search) */}
      <div className="rounded-2xl border border-[#D4E6F1] bg-white p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-[#475569] mb-1">
            1. Chọn 34 Tỉnh / Thành phố
          </label>
          <select
            value={provinceFilter}
            onChange={(e) => {
              setProvinceFilter(e.target.value);
              setDistrictCodeFilter(null);
              setWardNameFilter("");
            }}
            className="w-full min-h-[42px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs font-medium text-[#0F172A]"
          >
            <option value="ALL">Tất cả 34 Tỉnh/TP (đã đồng bộ)</option>
            {PROVINCES_34.map((p) => (
              <option key={p.province_code} value={p.province_code}>
                {p.name_vi} {p.price_sync_status === "OFFICIAL_SYNCED" ? "✓" : ""}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#475569] mb-1">
            2. Gợi ý Quận / Huyện ({divisions?.counts.legacy_districts_total ?? 0})
          </label>
          <select
            disabled={provinceFilter === "ALL"}
            value={districtCodeFilter ? String(districtCodeFilter) : ""}
            onChange={(e) => {
              setDistrictCodeFilter(e.target.value ? Number(e.target.value) : null);
              setWardNameFilter("");
            }}
            className="w-full min-h-[42px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] disabled:opacity-50 text-xs"
          >
            <option value="">{provinceFilter === "ALL" ? "Chọn tỉnh để gợi ý huyện..." : "Tất cả Quận / Huyện"}</option>
            {(divisions?.legacy_districts || []).map((d) => (
              <option key={d.code} value={d.code}>
                {d.name} ({d.legacy_province_name})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#475569] mb-1">
            3. Gợi ý Xã / Phường ({districtCodeFilter ? districtWards?.total ?? "..." : divisions?.counts.new_wards_total ?? 0})
          </label>
          <select
            disabled={provinceFilter === "ALL"}
            value={wardNameFilter}
            onChange={(e) => setWardNameFilter(e.target.value)}
            className="w-full min-h-[42px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] disabled:opacity-50 text-xs"
          >
            <option value="">{provinceFilter === "ALL" ? "Chọn tỉnh để gợi ý xã..." : "Tất cả Xã / Phường"}</option>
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
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Loại đất (TT 08/2024)</label>
              <select
                value={landFilter}
                onChange={(e) => setLandFilter(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs"
              >
                <option value="ALL">Tất cả loại đất</option>
                <option value="ODT">ODT — Đất ở tại đô thị</option>
                <option value="ONT">ONT — Đất ở tại nông thôn</option>
                <option value="TMD">TMD — Đất thương mại, dịch vụ</option>
                <option value="SKC">SKC — Đất SXKD phi nông nghiệp</option>
                <option value="CLN">CLN — Đất trồng cây lâu năm</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Tìm tuyến đường / phường</label>
              <div className="relative">
                <Search className="w-4 h-4 text-[#5BA4CF] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Hàng Ngang, Đồng Khởi, Bạch Đằng..."
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs"
                />
              </div>
            </div>
          </>
        )}
      </div>

      {/* SUB-TAB 1: STATE LAND PRICES */}
      {subTab === "prices" && (
        <>
          {!canPrice ? (
            <LockedFeatureCard
              featureTitle="Tra cứu & Thống kê Bảng giá đất chuẩn Nhà nước (VT1–VT4)"
              flagKey="perm_state_price"
              description="Tra cứu chi tiết đơn giá đất Nhà nước theo Quyết định UBND cấp tỉnh, so sánh biến động giữa các tuyến đường và đối chiếu nguồn pháp lý gốc."
            />
          ) : loadingPrices ? (
            <LoadingSkeleton rows={4} />
          ) : !priceData || priceData.items.length === 0 ? (
            <NoOfficialSourceCard
              title={`Chưa đồng bộ Quyết định Bảng giá đất chính thức (${activeProvinceObj.short_name})`}
              message={priceData?.no_official_source_message || undefined}
              province={activeProvinceObj}
              onUploadAction={() => setActiveTab("admin")}
              uploadLabel="Nạp Quyết định Bảng giá đất trong Admin Portal"
            />
          ) : (
            <div className="space-y-5">
              {/* Comparison Chart (Triệu VNĐ/m²) */}
              {comparisonChartData.length >= 2 && (
                <div className="rounded-2xl border border-[#D4E6F1] bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <div>
                      <h2 className="text-sm font-bold text-[#1B4965] inline-flex items-center gap-1.5">
                        <TrendingUp className="w-4 h-4 text-[#5BA4CF]" />
                        So sánh đơn giá VT1 theo Quyết định mới vs Kỳ trước (Triệu VNĐ/m²)
                      </h2>
                      <p className="text-[11px] text-[#475569]">
                        Chỉ hiển thị các tuyến đường đã xác minh từ QĐ 71/2024 (Hà Nội), QĐ 79/2024 (TP.HCM), QĐ 59/2024 (Đà Nẵng)
                      </p>
                    </div>
                  </div>
                  <div className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={comparisonChartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#EBF5FB" />
                        <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#475569" }} />
                        <YAxis tick={{ fontSize: 11, fill: "#475569" }} unit=" tr" />
                        <Tooltip
                          formatter={(val: unknown) => [`${val} triệu ₫/m²`, ""]}
                          contentStyle={{
                            borderRadius: 12,
                            borderColor: "#D4E6F1",
                            fontSize: 12,
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="VT1" name="VT1 Hiện hành" fill="#5BA4CF" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="Kỳ trước" name="VT1 Kỳ trước" fill="#CBD5E1" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Desktop Table View (>=768px) */}
              <div className="hidden md:block rounded-2xl border border-[#D4E6F1] bg-white overflow-hidden">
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
                        <th className="py-3 px-4 text-left font-bold">Nguồn Quyết định gốc</th>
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
                          <td className="py-3 px-3 text-right font-mono font-bold text-[#1B4965] tabular-data whitespace-nowrap">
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

              {/* Mobile Auto Card List (<768px) */}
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
                      <div className="rounded-xl bg-[#EBF5FB] p-2.5">
                        <div className="font-sans text-[10px] text-[#475569]">VT1 (Mặt tiền)</div>
                        <div className="font-bold text-[#1B4965] mt-0.5">{formatVnd(item.vt1_vnd_sqm)}</div>
                      </div>
                      <div className="rounded-xl bg-[#F8FBFE] border border-[#D4E6F1] p-2.5">
                        <div className="font-sans text-[10px] text-[#475569]">VT2</div>
                        <div className="font-semibold text-[#334155] mt-0.5">{formatVnd(item.vt2_vnd_sqm)}</div>
                      </div>
                      <div className="rounded-xl bg-[#F8FBFE] border border-[#D4E6F1] p-2.5">
                        <div className="font-sans text-[10px] text-[#475569]">VT3</div>
                        <div className="font-semibold text-[#334155] mt-0.5">{formatVnd(item.vt3_vnd_sqm)}</div>
                      </div>
                      <div className="rounded-xl bg-[#F8FBFE] border border-[#D4E6F1] p-2.5">
                        <div className="font-sans text-[10px] text-[#475569]">VT4</div>
                        <div className="font-semibold text-[#334155] mt-0.5">{formatVnd(item.vt4_vnd_sqm)}</div>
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
              {/* Transparent Weighted Formula Card */}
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
