"use client";

import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  ExternalLink,
  Loader2,
  MapPin,
  Radar,
  Route,
  ScanLine,
  Search,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Zap,
} from "lucide-react";

import {
  DisclaimerBanner,
  LockedFeatureCard,
  NoOfficialSourceCard,
  ProvenanceCard,
} from "@/components/ui/primitives";
import { diachinhApi } from "@/lib/api-client";
import { LAND_USE_TT08 } from "@/lib/land-use-tt08";
import { formatMeridianDMS } from "@/lib/provinces-34";
import { formatVnd } from "@/lib/vn2000-client";
import { useAuthStore } from "@/store/useAuthStore";
import { useMapStore } from "@/store/useMapStore";
import type { DecodedLandUseDetail, ZoningPolygonRecord } from "@/types/domain";

function foldVi(s: string): string {
  return s
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function ParcelInspector({ zoningPolygons }: { zoningPolygons: ZoningPolygonRecord[] }) {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const {
    inspectorTab,
    setInspectorTab,
    selectedProvince,
    mapCenter,
    microExplore,
    setMicroExplore,
    isScanningMicro,
    setIsScanningMicro,
    selectedStreet,
    setSelectedStreet,
    selectedFootprint,
    setSelectedFootprint,
    inspectedPoint,
    isInspectingPoint,
    fastPlanningResult,
    setFastPlanningResult,
    isCheckingPlanning,
    setIsCheckingPlanning,
    activeParcel,
    selectedLandCode,
    setSelectedLandCode,
    sendFootprintToDigitizer,
    setActiveTab,
  } = useMapStore();

  const [exploreListMode, setExploreListMode] = useState<"streets" | "footprints">("streets");
  const [filterText, setFilterText] = useState("");
  const [symbolQuery, setSymbolQuery] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const canPlanning = hasPermission("perm_planning_map");

  const { data: decodedLegend } = useQuery({
    queryKey: ["planning-decoded-legend"],
    queryFn: () => diachinhApi.getPlanningLegend(),
    staleTime: 1000 * 60 * 60,
  });

  const fullDecodedSymbols: DecodedLandUseDetail[] = useMemo(() => {
    if (decodedLegend && decodedLegend.length > 0) return decodedLegend;
    return LAND_USE_TT08.map((s) => ({
      ...s,
      short_meaning: `Quy hoạch ${s.name_vi}`,
      action_summary: s.legal_explanation,
      risk_badge: s.is_public_acquisition
        ? "ĐẤT CÔNG / THU HỒI"
        : s.is_buildable
          ? "AN TOÀN XÂY DỰNG"
          : "THEO QUY HOẠCH",
    }));
  }, [decodedLegend]);

  const filteredSymbols = useMemo(() => {
    const q = foldVi(symbolQuery.trim());
    if (!q) return fullDecodedSymbols;
    return fullDecodedSymbols.filter((s) =>
      foldVi(`${s.land_code} ${s.name_vi} ${s.short_meaning} ${s.risk_badge} ${s.action_summary}`).includes(q)
    );
  }, [fullDecodedSymbols, symbolQuery]);

  const activeDecodedSymbol = useMemo(() => {
    if (!selectedLandCode) return fullDecodedSymbols[0] || null;
    return (
      fullDecodedSymbols.find((s) => s.land_code === selectedLandCode.land_code) ||
      fullDecodedSymbols[0] ||
      null
    );
  }, [fullDecodedSymbols, selectedLandCode]);

  async function runFastPlanningCheckAtCenter() {
    if (!canPlanning) return;
    setIsCheckingPlanning(true);
    try {
      const res = await diachinhApi.fastPlanningLookup(
        mapCenter.lat,
        mapCenter.lng,
        selectedProvince.province_code
      );
      setFastPlanningResult(res);
    } finally {
      setIsCheckingPlanning(false);
    }
  }

  const filteredStreets = useMemo(() => {
    const list = microExplore?.streets || [];
    const q = foldVi(filterText.trim());
    if (!q) return list;
    return list.filter((s) => foldVi(`${s.name} ${s.road_class_vi}`).includes(q));
  }, [microExplore, filterText]);

  const filteredFootprints = useMemo(() => {
    const list = microExplore?.footprints || [];
    const q = foldVi(filterText.trim());
    if (!q) return list;
    return list.filter((f) => foldVi(`${f.label} ${f.nearest_street_name || ""} ${f.auto_vt_position.tier}`).includes(q));
  }, [microExplore, filterText]);

  async function scanAt(lat: number, lng: number) {
    setIsScanningMicro(true);
    try {
      const res = await diachinhApi.microExploreArea({
        lat,
        lng,
        provinceCode: selectedProvince.province_code,
        radiusM: 450,
        includeFootprints: true,
        zoom: Math.max(16, mapCenter.zoom),
      });
      setMicroExplore(res);
      setInspectorTab("explore");
    } finally {
      setIsScanningMicro(false);
    }
  }

  function copyText(text: string, key: string) {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  }

  return (
    <div className="flex flex-col h-full bg-[#F7FBFF]">
      {/* Soft Light Cabin 3-Tab Switcher with Signature Cream Header Bar */}
      <div className="shrink-0 px-3 py-2.5 bg-[#E7F5FE] border-b-[1.5px] border-[#0D2542]">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-white border-[1.5px] border-[#0D2542]">
          <button
            type="button"
            onClick={() => setInspectorTab("explore")}
            className={`h-[32px] rounded-full text-xs font-bold transition-colors cursor-pointer ${
              inspectorTab === "explore"
                ? "bg-[#0D2542] text-[#FFF6BC]"
                : "text-[#0D2542] hover:bg-[#EFF8FF]"
            }`}
          >
            Đường &amp; Lô
          </button>
          <button
            type="button"
            onClick={() => setInspectorTab("detail")}
            className={`h-[32px] rounded-full text-xs font-bold transition-colors cursor-pointer ${
              inspectorTab === "detail"
                ? "bg-[#0D2542] text-[#FFF6BC]"
                : "text-[#0D2542] hover:bg-[#EFF8FF]"
            }`}
          >
            Chi tiết
          </button>
          <button
            type="button"
            onClick={() => setInspectorTab("planning")}
            className={`relative h-[32px] rounded-full text-xs font-bold transition-colors cursor-pointer inline-flex items-center justify-center gap-1 ${
              inspectorTab === "planning"
                ? "bg-[#0D2542] text-[#FFF6BC]"
                : "text-[#0D2542] hover:bg-[#EFF8FF]"
            }`}
          >
            <span>Quy hoạch</span>
            {fastPlanningResult && (
              <span
                className={`w-2 h-2 rounded-full ${
                  fastPlanningResult.alert_level === "ACQUISITION_RISK_ALERT"
                    ? "bg-red-500 animate-pulse"
                    : fastPlanningResult.alert_level === "UNPUBLISHED_ALERT"
                      ? "bg-amber-400 animate-pulse"
                      : "bg-emerald-400"
                }`}
              />
            )}
          </button>
        </div>
      </div>

      {/* Single Clean Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* ============================================================
            TAB 1: ENTERPRISE MICRO-AREA STREET & FOOTPRINT EXPLORER
           ============================================================ */}
        {inspectorTab === "explore" && (
          <>
            {/* Signature Framed Cabin Window Banner */}
            <div className="rounded-2xl border-[1.5px] border-[#0D2542] shadow-[0_3px_0_rgba(13,37,66,0.14)] overflow-hidden bg-white">
              <div className="px-3.5 py-2 bg-[#FFFBE0] border-b border-[#0D2542]/20 flex items-center justify-between">
                <span className="text-[10.5px] font-extrabold tracking-wide text-[#0D2542] uppercase">
                  TRA CỨU ĐƯỜNG, HẺM &amp; LÔ NHỎ
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-3 h-1.5 rounded-full bg-[#0D2542]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#6CB7EC]" />
                </span>
              </div>
              <div className="p-3.5 space-y-2.5">
                <p className="text-[11.5px] text-[#415D78] leading-relaxed">
                  Chọn <strong className="text-[#0D2542]">Tỉnh → Huyện → Xã</strong> ở thanh trên hoặc kéo bản đồ rồi bấm quét để xem toàn bộ tuyến đường &amp; từng lô thực tế.
                </p>
                <button
                  type="button"
                  onClick={() => scanAt(mapCenter.lat, mapCenter.lng)}
                  disabled={isScanningMicro}
                  className="cabin-btn-sky w-full h-[38px] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isScanningMicro ? <Loader2 className="w-4 h-4 animate-spin" /> : <Radar className="w-4 h-4" />}
                  {isScanningMicro ? "Đang quét bản đồ khu vực..." : "Quét Đường & Lô vùng đang xem"}
                </button>
              </div>
            </div>

            {microExplore ? (
              <div className="space-y-3">
                {/* Streets vs Footprints Pill Toggle + Filter */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setExploreListMode("streets")}
                    className={`h-[36px] rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      exploreListMode === "streets"
                        ? "bg-[#0C4A6E] text-white border-[#0C4A6E]"
                        : "bg-white text-[#0C4A6E] border-[#BAE6FD] hover:bg-[#F0F9FF]"
                    }`}
                  >
                    <Route className="w-3.5 h-3.5" />
                    Đường &amp; Hẻm ({microExplore.counts.streets})
                  </button>
                  <button
                    type="button"
                    onClick={() => setExploreListMode("footprints")}
                    className={`h-[36px] rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      exploreListMode === "footprints"
                        ? "bg-[#0C4A6E] text-white border-[#0C4A6E]"
                        : "bg-white text-[#0C4A6E] border-[#BAE6FD] hover:bg-[#F0F9FF]"
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    Lô / Công trình ({microExplore.counts.footprints})
                  </button>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#0284C7] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={filterText}
                    onChange={(e) => setFilterText(e.target.value)}
                    placeholder={
                      exploreListMode === "streets"
                        ? "Lọc tên đường, phố, ngõ, kiệt..."
                        : "Lọc theo đường gần nhất, VT1/VT2..."
                    }
                    className="w-full h-[38px] pl-8 pr-3 rounded-xl border border-[#BAE6FD] bg-[#F8FCFF] text-xs focus:bg-white focus:border-[#0EA5E9]"
                  />
                </div>

                {!microExplore.overpass_available && microExplore.message && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    {microExplore.message}
                  </div>
                )}

                {/* List of Real Streets & Alleys */}
                {exploreListMode === "streets" ? (
                  <div className="space-y-2">
                    {filteredStreets.length === 0 ? (
                      <div className="text-xs text-[#64748B] text-center py-6">
                        Không có tuyến đường khớp bộ lọc. Hãy thử kéo bản đồ vào khu dân cư và bấm Quét lại.
                      </div>
                    ) : (
                      filteredStreets.map((st) => {
                        const isSelected = selectedStreet?.street_id === st.street_id;
                        return (
                          <button
                            key={st.street_id}
                            type="button"
                            onClick={() => setSelectedStreet(st)}
                            className={`w-full text-left rounded-xl border p-3 transition-all cursor-pointer ${
                              isSelected
                                ? "border-[#0EA5E9] bg-[#F0F9FF] ring-1 ring-[#0EA5E9]"
                                : "border-[#E0F2FE] bg-white hover:border-[#7DD3FC] hover:bg-[#F8FCFF]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="font-bold text-xs text-[#0C4A6E]">{st.name}</div>
                              <span
                                className={`shrink-0 px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                                  st.road_class === "ALLEY"
                                    ? "bg-amber-50 text-amber-800"
                                    : "bg-[#E0F2FE] text-[#0369A1]"
                                }`}
                              >
                                {st.road_class_vi}
                              </span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#475569] tabular-data font-mono">
                              <span>Rộng ~{st.estimated_width_m}m</span>
                              <span>Dài {st.total_length_m}m</span>
                              {st.matched_state_price && (
                                <span className="font-sans font-bold text-[#059669] bg-emerald-50 px-1.5 py-0.5 rounded">
                                  VT1: {formatVnd(st.matched_state_price.vt1_vnd_sqm)}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                ) : (
                  /* List of Real Building / Micro-Lot Footprints */
                  <div className="space-y-2">
                    {filteredFootprints.length === 0 ? (
                      <div className="text-xs text-[#64748B] text-center py-6">
                        Khu vực này chưa có dữ liệu đa giác lô/công trình trên OpenStreetMap. Bạn có thể click bất kỳ điểm nào trên vệ tinh để lấy tọa độ VN-2000!
                      </div>
                    ) : (
                      filteredFootprints.map((fp) => {
                        const isSelected = selectedFootprint?.footprint_id === fp.footprint_id;
                        return (
                          <button
                            key={fp.footprint_id}
                            type="button"
                            onClick={() => setSelectedFootprint(fp)}
                            className={`w-full text-left rounded-xl border p-3 transition-all cursor-pointer ${
                              isSelected
                                ? "border-[#0EA5E9] bg-[#F0F9FF] ring-1 ring-[#0EA5E9]"
                                : "border-[#E0F2FE] bg-white hover:border-[#7DD3FC] hover:bg-[#F8FCFF]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="font-bold text-xs text-[#0C4A6E] truncate">{fp.label}</div>
                              <span className="shrink-0 px-2 py-0.5 rounded-md bg-[#E0F2FE] text-[#0369A1] text-[10px] font-mono font-bold tabular-data">
                                {fp.area_sqm} m²
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#475569]">
                              {fp.nearest_street_name && (
                                <span className="truncate">
                                  Gần: <strong className="text-[#0F172A]">{fp.nearest_street_name}</strong>
                                  {fp.distance_to_street_m !== null ? ` (${fp.distance_to_street_m}m)` : ""}
                                </span>
                              )}
                              <span className="px-1.5 py-0.5 rounded bg-[#F0F9FF] border border-[#BAE6FD] text-[10px] font-mono font-bold text-[#0C4A6E]">
                                {fp.auto_vt_position.tier}
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}

                {microExplore.source_notice && (
                  <p className="text-[10.5px] text-[#64748B] leading-relaxed bg-[#F8FCFF] border border-[#E0F2FE] rounded-xl p-2.5">
                    {microExplore.source_notice}
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-[#7DD3FC] bg-white p-5 text-center space-y-2">
                <MapPin className="w-7 h-7 text-[#0EA5E9] mx-auto" />
                <div className="text-xs font-bold text-[#0C4A6E]">Chưa quét tuyến đường &amp; lô nhỏ</div>
                <p className="text-[11px] text-[#475569] leading-relaxed">
                  Hãy chọn <strong>Quận/Huyện → Xã/Phường</strong> trên thanh xanh biển phía trên, hoặc nhấp trực tiếp vào bất kỳ vị trí nào trên ảnh vệ tinh để soi tọa độ VN-2000 tức thì!
                </p>
              </div>
            )}
          </>
        )}

        {/* ============================================================
            TAB 2: FOCUSED DETAIL INSPECTOR (LOT / STREET / CLICKED POINT / PARCEL)
           ============================================================ */}
        {inspectorTab === "detail" && (
          <div className="space-y-4">
            {isInspectingPoint && (
              <div className="rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] p-3 flex items-center gap-2 text-xs text-[#0C4A6E]">
                <Loader2 className="w-4 h-4 animate-spin text-[#0EA5E9]" />
                Đang đọc tọa độ VN-2000 &amp; tên đường tại điểm vừa nhấp...
              </div>
            )}

            {/* A. Selected Micro-Footprint (Individual Lot / Building with Full VN-2000 Vertices & Polylabel!) */}
            {selectedFootprint && (
              <div className="rounded-2xl border border-[#0EA5E9] bg-white p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#E0F2FE] text-[#0369A1] text-[10px] font-bold">
                      {selectedFootprint.auto_vt_position.tier} · {selectedFootprint.auto_vt_position.label_vi}
                    </span>
                    <h3 className="text-sm font-bold text-[#0C4A6E] mt-1">{selectedFootprint.label}</h3>
                    {selectedFootprint.nearest_street_name && (
                      <p className="text-[11px] text-[#475569]">
                        Đường gần nhất: <strong>{selectedFootprint.nearest_street_name}</strong> (cách{" "}
                        {selectedFootprint.distance_to_street_m ?? "?"} m)
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 tabular-data text-center">
                  <div className="rounded-xl bg-[#F0F9FF] p-2">
                    <div className="text-[10px] text-[#475569]">Diện tích</div>
                    <div className="text-xs font-bold text-[#0C4A6E]">{selectedFootprint.area_sqm} m²</div>
                  </div>
                  <div className="rounded-xl bg-[#F0F9FF] p-2">
                    <div className="text-[10px] text-[#475569]">Chu vi</div>
                    <div className="text-xs font-bold text-[#0C4A6E]">{selectedFootprint.perimeter_m} m</div>
                  </div>
                  <div className="rounded-xl bg-[#F0F9FF] p-2">
                    <div className="text-[10px] text-[#475569]">Bán kính nội tiếp</div>
                    <div className="text-xs font-bold text-[#0C4A6E]">{selectedFootprint.inscribed_radius_m} m</div>
                  </div>
                </div>

                {/* Edges */}
                <div className="text-[11px] text-[#334155]">
                  <span className="font-semibold text-[#0C4A6E]">Kích thước các cạnh (m): </span>
                  <span className="font-mono tabular-data">{selectedFootprint.edges_m.join(" × ")} m</span>
                </div>

                {/* Exact VN-2000 Corners Table */}
                <div className="border border-[#BAE6FD] rounded-xl overflow-hidden">
                  <div className="px-3 py-1.5 bg-[#F0F9FF] text-[11px] font-bold text-[#0C4A6E] flex justify-between">
                    <span>Tọa độ góc ranh VN-2000 ({selectedFootprint.vn2000_center.central_meridian_deg}°)</span>
                    <span>{selectedFootprint.vertex_count} đỉnh</span>
                  </div>
                  <div className="max-h-[160px] overflow-y-auto">
                    <table className="w-full text-[11px] font-mono tabular-data">
                      <thead className="bg-[#F8FCFF] text-[#475569]">
                        <tr>
                          <th className="py-1 px-2 text-left">#</th>
                          <th className="py-1 px-2 text-right">X (Bắc)</th>
                          <th className="py-1 px-2 text-right">Y (Đông)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E0F2FE]">
                        {selectedFootprint.vn2000_vertices.map((v) => (
                          <tr key={v.index}>
                            <td className="py-1 px-2 text-[#0284C7] font-bold">{v.index}</td>
                            <td className="py-1 px-2 text-right">{v.x_northing.toFixed(2)}</td>
                            <td className="py-1 px-2 text-right">{v.y_easting.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Matched Official State Land Price (Zero Hallucination) */}
                {selectedFootprint.matched_state_price ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs space-y-1">
                    <div className="font-bold text-[#065F46] inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                      Giá đất Nhà nước tham chiếu ({selectedFootprint.matched_state_price.legal_document})
                    </div>
                    <div className="font-mono font-bold text-[#0C4A6E] tabular-data">
                      VT1: {formatVnd(selectedFootprint.matched_state_price.vt1_vnd_sqm)}
                    </div>
                    <div className="text-[10.5px] text-[#047857]">
                      Đoạn: {selectedFootprint.matched_state_price.segment}
                    </div>
                  </div>
                ) : (
                  <NoOfficialSourceCard
                    title="Đường này chưa có bản ghi Quyết định Bảng giá đất"
                    province={selectedProvince}
                  />
                )}

                <button
                  type="button"
                  onClick={() => sendFootprintToDigitizer(selectedFootprint)}
                  className="w-full h-[40px] rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ScanLine className="w-4 h-4" />
                  Đưa tọa độ này sang Công cụ Định vị VN-2000
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* B. Selected Street Card */}
            {selectedStreet && !selectedFootprint && (
              <div className="rounded-2xl border border-[#0EA5E9] bg-white p-4 space-y-3">
                <div>
                  <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#E0F2FE] text-[#0369A1] text-[10px] font-bold">
                    {selectedStreet.road_class_vi}
                  </span>
                  <h3 className="text-base font-bold text-[#0C4A6E] mt-1">{selectedStreet.name}</h3>
                </div>

                <div className="grid grid-cols-2 gap-2 tabular-data text-xs">
                  <div className="rounded-xl bg-[#F0F9FF] p-2.5">
                    <div className="text-[10px] text-[#475569]">Độ rộng ước tính</div>
                    <div className="font-bold text-[#0C4A6E] font-mono">~{selectedStreet.estimated_width_m} m</div>
                  </div>
                  <div className="rounded-xl bg-[#F0F9FF] p-2.5">
                    <div className="text-[10px] text-[#475569]">Chiều dài đoạn quét</div>
                    <div className="font-bold text-[#0C4A6E] font-mono">{selectedStreet.total_length_m} m</div>
                  </div>
                </div>

                <div className="rounded-xl bg-[#F8FCFF] border border-[#BAE6FD] p-3 text-[11px] font-mono tabular-data space-y-1">
                  <div>
                    <strong className="text-[#0C4A6E]">Tâm VN-2000 ({selectedStreet.vn2000_center.central_meridian_deg}°):</strong>{" "}
                    X {selectedStreet.vn2000_center.x_northing} · Y {selectedStreet.vn2000_center.y_easting}
                  </div>
                  <div>
                    <strong className="text-[#0C4A6E]">WGS-84:</strong> {selectedStreet.center_lat},{" "}
                    {selectedStreet.center_lng}
                  </div>
                </div>

                {selectedStreet.matched_state_price ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs space-y-1.5">
                    <div className="font-bold text-[#065F46] inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                      Khớp Bảng giá đất Nhà nước ({selectedStreet.matched_state_price.land_code})
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 font-mono tabular-data text-[11px]">
                      <div>VT1: <strong>{formatVnd(selectedStreet.matched_state_price.vt1_vnd_sqm)}</strong></div>
                      <div>VT2: <strong>{formatVnd(selectedStreet.matched_state_price.vt2_vnd_sqm)}</strong></div>
                      <div>VT3: <strong>{formatVnd(selectedStreet.matched_state_price.vt3_vnd_sqm)}</strong></div>
                      <div>VT4: <strong>{formatVnd(selectedStreet.matched_state_price.vt4_vnd_sqm)}</strong></div>
                    </div>
                    <ProvenanceCard source={selectedStreet.matched_state_price} />
                  </div>
                ) : (
                  <NoOfficialSourceCard
                    title={`Chưa đồng bộ giá Nhà nước cho ${selectedStreet.name}`}
                    province={selectedProvince}
                  />
                )}
              </div>
            )}

            {/* C. Clicked Anywhere Point Inspector */}
            {inspectedPoint && !selectedFootprint && !selectedStreet && (
              <div className="rounded-2xl border border-[#0EA5E9] bg-white p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#E0F2FE] text-[#0369A1] text-[10px] font-bold">
                      Điểm vừa nhấp trên vệ tinh
                    </span>
                    <h3 className="text-sm font-bold text-[#0C4A6E] mt-1">
                      {inspectedPoint.address.road || inspectedPoint.address.ward_or_suburb || inspectedPoint.province_name}
                    </h3>
                    <p className="text-[11px] text-[#475569] leading-relaxed mt-0.5">
                      {inspectedPoint.address.display_name}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] p-3 text-xs space-y-1.5 font-mono tabular-data">
                  <div className="flex items-center justify-between">
                    <span className="text-[#0C4A6E] font-bold">
                      VN-2000 ({inspectedPoint.vn2000.central_meridian_deg}°)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          `${inspectedPoint.vn2000.x_northing.toFixed(2)} ${inspectedPoint.vn2000.y_easting.toFixed(2)}`,
                          "vn"
                        )
                      }
                      className="inline-flex items-center gap-1 text-[10px] font-sans font-semibold text-[#0284C7] hover:underline cursor-pointer"
                    >
                      {copiedKey === "vn" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedKey === "vn" ? "Đã chép" : "Chép X, Y"}
                    </button>
                  </div>
                  <div className="text-[#0F172A] font-semibold">
                    X (Bắc): {inspectedPoint.vn2000.x_northing.toFixed(3)} · Y (Đông):{" "}
                    {inspectedPoint.vn2000.y_easting.toFixed(3)}
                  </div>
                  <div className="text-[11px] text-[#475569]">
                    WGS-84: {inspectedPoint.wgs84.lat}, {inspectedPoint.wgs84.lng}
                  </div>
                  <div className="text-[10.5px] text-[#64748B]">
                    H3: {inspectedPoint.spatial_index.h3_res10} · QK: {inspectedPoint.spatial_index.quadkey_l18}
                  </div>
                </div>

                {inspectedPoint.matched_state_price ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs space-y-1">
                    <div className="font-bold text-[#065F46]">
                      Giá đất Nhà nước: {formatVnd(inspectedPoint.matched_state_price.vt1_vnd_sqm)} (VT1)
                    </div>
                    <ProvenanceCard source={inspectedPoint.matched_state_price} />
                  </div>
                ) : (
                  <NoOfficialSourceCard
                    title="Chưa đồng bộ Quyết định giá/quy hoạch tại tọa độ này"
                    province={selectedProvince}
                  />
                )}

                <button
                  type="button"
                  onClick={() => scanAt(inspectedPoint.wgs84.lat, inspectedPoint.wgs84.lng)}
                  disabled={isScanningMicro}
                  className="w-full h-[38px] rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Radar className="w-4 h-4" />
                  Quét tất cả Đường &amp; Lô quanh điểm này
                </button>
              </div>
            )}

            {/* D. Active Digitized VN-2000 Parcel */}
            {activeParcel && (
              <div className="rounded-2xl border border-[#0284C7] bg-[#F8FCFF] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Compass className="w-4 h-4 text-[#0284C7]" />
                    <div className="text-xs font-bold text-[#0C4A6E]">
                      Thửa đã định vị · Tờ {activeParcel.map_sheet_no} / Thửa {activeParcel.parcel_no}
                    </div>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#0C4A6E] tabular-data">
                    {activeParcel.geometry.area_sqm.toLocaleString("vi-VN")} m²
                  </span>
                </div>
                {activeParcel.zoning_overlay.has_official_zoning_coverage ? (
                  activeParcel.zoning_overlay.overlaps.map((ov) => (
                    <div key={ov.zoning_id} className="rounded-xl bg-white border border-[#BAE6FD] p-2.5 text-xs space-y-1">
                      <div className="flex justify-between font-bold text-[#0C4A6E]">
                        <span>
                          {ov.land_code} — {ov.land_name_vi}
                        </span>
                        <span className="font-mono tabular-data">
                          {ov.overlap_area_sqm} m² ({ov.overlap_ratio_pct}%)
                        </span>
                      </div>
                      <ProvenanceCard source={ov} />
                    </div>
                  ))
                ) : (
                  <p className="text-[11px] text-[#475569]">
                    Chu vi: <strong>{activeParcel.geometry.perimeter_m} m</strong> · Chưa có lớp quy hoạch vector nguồn chính thức phủ tọa độ này.
                  </p>
                )}
              </div>
            )}

            {!selectedFootprint && !selectedStreet && !inspectedPoint && !activeParcel && (
              <div className="rounded-2xl border border-dashed border-[#7DD3FC] bg-white p-6 text-center space-y-2">
                <Compass className="w-8 h-8 text-[#0EA5E9] mx-auto" />
                <div className="text-xs font-bold text-[#0C4A6E]">Nhấp vào bất kỳ điểm, đường hoặc lô đất nào</div>
                <p className="text-[11px] text-[#475569] leading-relaxed">
                  Click trực tiếp lên ảnh vệ tinh để xem tọa độ VN-2000, tên đường gần nhất, diện tích từng lô và giá đất Nhà nước (nếu đã đồng bộ).
                </p>
              </div>
            )}
          </div>
        )}

        {/* ============================================================
            TAB 3: ULTRA-FAST PLANNING ALERT ENGINE & TT 08/2024 DECODER
           ============================================================ */}
        {inspectorTab === "planning" && (
          <div className="space-y-4">
            {/* Soft Light Cabin Framed Header Card: Fast RAM Planning Engine */}
            <div className="rounded-2xl border-[1.5px] border-[#0D2542] shadow-[0_3px_0_rgba(13,37,66,0.14)] overflow-hidden bg-white">
              <div className="px-3.5 py-2 bg-[#FFFBE0] border-b border-[#0D2542]/20 flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-extrabold tracking-wide text-[#0D2542] uppercase inline-flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-[#D97706]" />
                  TRA CỨU QUY HOẠCH SIÊU TỐC (RAM O(1))
                </span>
                <a
                  href={selectedProvince.official_portal_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[10.5px] font-bold text-[#0284C7] hover:underline inline-flex items-center gap-1"
                >
                  Cổng {selectedProvince.short_name} <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <div className="p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-extrabold text-[#0D2542]">{selectedProvince.name_vi}</div>
                    <div className="text-[10.5px] text-[#415D78] font-mono tabular-data">
                      VN-2000: {formatMeridianDMS(selectedProvince.central_meridian_deg)} (3°) ·{" "}
                      {zoningPolygons.length > 0 ? `${zoningPolygons.length} vùng vector` : "Chưa có vector công khai"}
                    </div>
                  </div>
                </div>

                {canPlanning && (
                  <button
                    type="button"
                    onClick={runFastPlanningCheckAtCenter}
                    disabled={isCheckingPlanning}
                    className="cabin-btn-sky w-full h-[38px] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isCheckingPlanning ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Zap className="w-4 h-4" />
                    )}
                    {isCheckingPlanning
                      ? "Đang bắn API RAM kiểm tra..."
                      : "Bắn API soi Quy hoạch tâm bản đồ (<5ms)"}
                  </button>
                )}
              </div>
            </div>

            {!canPlanning ? (
              <LockedFeatureCard
                featureTitle="Bản đồ Quy hoạch & Giải mã Thông tư 08/2024"
                flagKey="perm_planning_map"
                description="Liên hệ Admin để mở quyền xem lớp quy hoạch công khai, cảnh báo quy hoạch chưa công khai và giải mã ký hiệu đất."
              />
            ) : (
              <>
                {/* Live 3-Tier Planning Lookup Result Card */}
                {fastPlanningResult && (
                  <div
                    className={`rounded-2xl border-2 p-3.5 space-y-2.5 text-xs ${
                      fastPlanningResult.alert_level === "ACQUISITION_RISK_ALERT"
                        ? "border-[#DC2626] bg-[#FEF2F2]"
                        : fastPlanningResult.alert_level === "UNPUBLISHED_ALERT"
                          ? "border-[#D97706] bg-[#FFFBEB]"
                          : "border-[#059669] bg-[#ECFDF5]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 font-extrabold text-[11px] uppercase ${
                          fastPlanningResult.alert_level === "ACQUISITION_RISK_ALERT"
                            ? "text-[#B91C1C]"
                            : fastPlanningResult.alert_level === "UNPUBLISHED_ALERT"
                              ? "text-[#B45309]"
                              : "text-[#047857]"
                        }`}
                      >
                        {fastPlanningResult.alert_level === "ACQUISITION_RISK_ALERT" ? (
                          <Siren className="w-4 h-4 animate-pulse" />
                        ) : fastPlanningResult.alert_level === "UNPUBLISHED_ALERT" ? (
                          <AlertTriangle className="w-4 h-4 animate-pulse" />
                        ) : (
                          <ShieldCheck className="w-4 h-4" />
                        )}
                        {fastPlanningResult.alert_level === "ACQUISITION_RISK_ALERT"
                          ? "BÁO ĐỘNG ĐẤT CÔNG / THU HỒI"
                          : fastPlanningResult.alert_level === "UNPUBLISHED_ALERT"
                            ? "BÁO ĐỘNG CHƯA CÔNG KHAI"
                            : "ĐÃ ĐỐI CHIẾU CÔNG KHAI"}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[#0D2542] text-[#FFF6BC] font-mono text-[10px] font-bold tabular-data">
                        ⚡ {fastPlanningResult.latency_ms.toFixed(1)}ms
                      </span>
                    </div>

                    {fastPlanningResult.primary_zone ? (
                      <div className="space-y-2.5">
                        <div className="flex items-start gap-2.5 bg-white rounded-xl border border-[#0D2542]/20 p-2.5">
                          <div
                            className="shrink-0 w-11 h-11 rounded-lg border-[1.5px] border-[#0D2542] flex items-center justify-center font-mono font-black text-xs text-[#0D2542]"
                            style={{ backgroundColor: fastPlanningResult.primary_zone.land_use.hex_color }}
                          >
                            {fastPlanningResult.primary_zone.land_use.land_code}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="font-extrabold text-[#0D2542]">
                              {fastPlanningResult.primary_zone.land_use.short_meaning}
                            </div>
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                fastPlanningResult.primary_zone.land_use.is_public_acquisition
                                  ? "bg-red-100 text-[#B91C1C]"
                                  : "bg-emerald-100 text-[#047857]"
                              }`}
                            >
                              {fastPlanningResult.primary_zone.land_use.risk_badge}
                            </span>
                            <p className="text-[11px] text-[#334155] leading-relaxed">
                              {fastPlanningResult.primary_zone.land_use.action_summary}
                            </p>
                          </div>
                        </div>

                        {fastPlanningResult.all_matched_zones.length > 1 && (
                          <div className="space-y-1">
                            <div className="text-[10.5px] font-bold text-[#0D2542]">
                              Chồng lấn {fastPlanningResult.all_matched_zones.length} lớp quy hoạch tại điểm này:
                            </div>
                            {fastPlanningResult.all_matched_zones.map((mz) => (
                              <div
                                key={mz.zoning_id}
                                className="flex items-center gap-2 bg-white/80 rounded-lg px-2 py-1 border border-black/10 text-[11px]"
                              >
                                <span
                                  className="w-3 h-3 rounded-xs border border-black/20 shrink-0"
                                  style={{ backgroundColor: mz.land_use.hex_color }}
                                />
                                <span className="font-mono font-bold text-[#0D2542]">{mz.land_use.land_code}</span>
                                <span className="truncate text-[#334155]">{mz.zone_name}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        <ProvenanceCard source={fastPlanningResult.primary_zone} />
                      </div>
                    ) : (
                      fastPlanningResult.unpublished_alert && (
                        <div className="space-y-2">
                          <p className="font-semibold text-[#78350F] leading-relaxed">
                            {fastPlanningResult.unpublished_alert.summary_vi}
                          </p>
                          <ul className="space-y-1 text-[11px] text-[#78350F] list-disc pl-4">
                            {fastPlanningResult.unpublished_alert.possible_reasons_vi.map((reason, idx) => (
                              <li key={idx} className="leading-snug">
                                {reason}
                              </li>
                            ))}
                          </ul>
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {fastPlanningResult.unpublished_alert.recommended_actions.map((act) => (
                              <a
                                key={act.url}
                                href={act.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white hover:bg-[#FFF6BC] border border-[#0D2542] text-[10.5px] font-bold text-[#0D2542]"
                              >
                                <ExternalLink className="w-3 h-3 text-[#B45309]" />
                                {act.label}
                              </a>
                            ))}
                          </div>
                        </div>
                      )
                    )}
                  </div>
                )}

                {/* Complete 21-Code Thông tư 08/2024 Live Symbol Decoder */}
                <div className="rounded-2xl border-[1.5px] border-[#0D2542]/25 bg-white p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-extrabold text-[#0D2542]">
                      Giải mã 21 Ký hiệu Quy hoạch (TT 08/2024)
                    </h4>
                    <span className="text-[10px] font-bold text-[#0D2542] bg-[#FFF6BC] border border-[#0D2542]/30 px-2 py-0.5 rounded-full">
                      Phụ lục II &amp; V
                    </span>
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#52A4E0] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={symbolQuery}
                      onChange={(e) => setSymbolQuery(e.target.value)}
                      placeholder="Gõ ký hiệu: ODT, DGT, CQP, CLN, mở đường, thu hồi..."
                      className="w-full h-[36px] pl-8 pr-3 rounded-full border border-[#B8DCF4] bg-[#F8FCFF] text-xs focus:bg-white focus:border-[#0D2542] outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-4 gap-1.5 max-h-[168px] overflow-y-auto pr-0.5">
                    {filteredSymbols.map((item) => {
                      const active = activeDecodedSymbol?.land_code === item.land_code;
                      return (
                        <button
                          key={item.land_code}
                          type="button"
                          onClick={() => setSelectedLandCode(item)}
                          className={`px-2 py-1.5 rounded-lg border text-left transition-all cursor-pointer ${
                            active
                              ? "border-[#0D2542] bg-[#FFFBE0] ring-1 ring-[#0D2542]"
                              : item.is_public_acquisition
                                ? "border-red-200 bg-red-50/40 hover:bg-red-50"
                                : "border-[#E0F2FE] bg-[#F8FCFF] hover:bg-[#E0F2FE]"
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-3 h-3 rounded-xs border border-black/20 shrink-0"
                              style={{ backgroundColor: item.hex_color }}
                            />
                            <span className="text-[11px] font-mono font-extrabold text-[#0D2542]">
                              {item.land_code}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {activeDecodedSymbol && (
                    <div
                      className={`rounded-xl border p-3 text-xs space-y-2 ${
                        activeDecodedSymbol.is_public_acquisition
                          ? "border-red-300 bg-[#FEF2F2]"
                          : "border-[#B8DCF4] bg-[#EFF8FF]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-7 h-7 rounded-lg border-[1.5px] border-[#0D2542] flex items-center justify-center font-mono font-black text-[10px] text-[#0D2542] shrink-0"
                            style={{ backgroundColor: activeDecodedSymbol.hex_color }}
                          >
                            {activeDecodedSymbol.land_code}
                          </span>
                          <div>
                            <div className="font-extrabold text-[#0D2542] leading-tight">
                              {activeDecodedSymbol.short_meaning}
                            </div>
                            <div className="text-[10px] text-[#475569] font-mono">
                              RGB({activeDecodedSymbol.rgb.join(",")}) · {activeDecodedSymbol.land_group}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            activeDecodedSymbol.is_public_acquisition
                              ? "bg-red-100 text-[#B91C1C]"
                              : activeDecodedSymbol.is_buildable
                                ? "bg-emerald-100 text-[#047857]"
                                : "bg-amber-100 text-[#B45309]"
                          }`}
                        >
                          {activeDecodedSymbol.is_public_acquisition ? (
                            <ShieldAlert className="w-3 h-3" />
                          ) : activeDecodedSymbol.is_buildable ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          {activeDecodedSymbol.risk_badge}
                        </span>
                        {activeDecodedSymbol.is_convertible && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-white border border-[#B8DCF4] text-[#0D2542] text-[10px] font-semibold">
                            Có thể xem xét chuyển mục đích
                          </span>
                        )}
                      </div>

                      <p className="text-[11.5px] font-medium text-[#0D2542] leading-relaxed">
                        {activeDecodedSymbol.action_summary}
                      </p>
                      <p className="text-[11px] text-[#475569] leading-relaxed">
                        {activeDecodedSymbol.legal_explanation}
                      </p>
                    </div>
                  )}
                </div>

                {zoningPolygons.length === 0 && !fastPlanningResult && (
                  <NoOfficialSourceCard
                    province={selectedProvince}
                    onUploadAction={() => setActiveTab("digitizer")}
                    uploadLabel="Nhập tọa độ VN-2000 thực tế"
                  />
                )}
              </>
            )}

            <DisclaimerBanner compact />
          </div>
        )}
      </div>
    </div>
  );
}
