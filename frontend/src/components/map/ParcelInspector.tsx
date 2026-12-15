"use client";

import React, { useMemo, useState } from "react";
import {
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
import type { ZoningPolygonRecord } from "@/types/domain";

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
    activeParcel,
    selectedLandCode,
    setSelectedLandCode,
    sendFootprintToDigitizer,
    setActiveTab,
  } = useMapStore();

  const [exploreListMode, setExploreListMode] = useState<"streets" | "footprints">("streets");
  const [filterText, setFilterText] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const canPlanning = hasPermission("perm_planning_map");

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
            className={`h-[32px] rounded-full text-xs font-bold transition-colors cursor-pointer ${
              inspectorTab === "planning"
                ? "bg-[#0D2542] text-[#FFF6BC]"
                : "text-[#0D2542] hover:bg-[#EFF8FF]"
            }`}
          >
            Quy hoạch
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
            TAB 3: PROVINCE OVERVIEW & THÔNG TƯ 08/2024 LAND-USE DECODER
           ============================================================ */}
        {inspectorTab === "planning" && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#BAE6FD] bg-[#F0F9FF] p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold text-[#0369A1] bg-white px-2 py-0.5 rounded border border-[#BAE6FD]">
                    {selectedProvince.admin_type} · {selectedProvince.province_code}
                  </span>
                  <h3 className="text-base font-bold text-[#0C4A6E] mt-1">{selectedProvince.name_vi}</h3>
                  <p className="text-[11px] text-[#475569]">
                    {selectedProvince.is_merged
                      ? `Hợp nhất từ: ${selectedProvince.merged_from.join(", ")}`
                      : selectedProvince.region}
                  </p>
                </div>
                <a
                  href={selectedProvince.official_portal_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 w-9 h-9 rounded-xl bg-white hover:bg-[#E0F2FE] border border-[#BAE6FD] flex items-center justify-center text-[#0284C7]"
                  title="Mở Cổng Quy hoạch Tỉnh"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs tabular-data">
                <div className="rounded-xl bg-white p-2.5 border border-[#BAE6FD]">
                  <div className="text-[10px] text-[#64748B]">Kinh tuyến trục VN-2000</div>
                  <div className="font-mono font-bold text-[#0C4A6E]">
                    {formatMeridianDMS(selectedProvince.central_meridian_deg)} (3°)
                  </div>
                </div>
                <div className="rounded-xl bg-white p-2.5 border border-[#BAE6FD]">
                  <div className="text-[10px] text-[#64748B]">Lớp quy hoạch vector</div>
                  <div className="font-bold text-[#0C4A6E]">
                    {zoningPolygons.length > 0 ? `${zoningPolygons.length} vùng` : "Chưa đồng bộ"}
                  </div>
                </div>
              </div>
            </div>

            {!canPlanning ? (
              <LockedFeatureCard
                featureTitle="Bản đồ Quy hoạch & Giải mã Thông tư 08/2024"
                flagKey="perm_planning_map"
                description="Liên hệ Admin để mở quyền xem lớp quy hoạch công khai và bảng giải mã ký hiệu đất."
              />
            ) : (
              <>
                <div className="rounded-2xl border border-[#BAE6FD] bg-white p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-[#0C4A6E]">Giải mã Ký hiệu Đất (TT 08/2024/TT-BTNMT)</h4>
                    <span className="text-[10px] font-semibold text-[#0369A1] bg-[#E0F2FE] px-2 py-0.5 rounded-full">
                      Phụ lục II &amp; V
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {LAND_USE_TT08.slice(0, 16).map((item) => {
                      const active = selectedLandCode?.land_code === item.land_code;
                      return (
                        <button
                          key={item.land_code}
                          type="button"
                          onClick={() => setSelectedLandCode(item)}
                          className={`px-2 py-1.5 rounded-lg border text-left transition-all cursor-pointer ${
                            active
                              ? "border-[#0C4A6E] bg-[#E0F2FE] ring-1 ring-[#0EA5E9]"
                              : "border-[#E0F2FE] bg-[#F8FCFF] hover:bg-[#E0F2FE]"
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-3 h-3 rounded-xs border border-black/15 shrink-0"
                              style={{ backgroundColor: item.hex_color }}
                            />
                            <span className="text-[11px] font-mono font-bold text-[#0C4A6E]">{item.land_code}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {selectedLandCode && (
                    <div className="rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] p-3 text-xs space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="font-bold text-[#0C4A6E]">
                          {selectedLandCode.land_code} — {selectedLandCode.name_vi}
                        </div>
                        <span className="font-mono text-[10px] text-[#475569]">
                          RGB({selectedLandCode.rgb.join(",")})
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedLandCode.is_buildable && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-[#059669] text-[10.5px] font-semibold">
                            <CheckCircle2 className="w-3 h-3" /> Cho phép xây dựng
                          </span>
                        )}
                        {selectedLandCode.is_public_acquisition && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 text-[#DC2626] text-[10.5px] font-semibold">
                            <ShieldAlert className="w-3 h-3" /> Đất công / Thu hồi
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#334155] leading-relaxed">{selectedLandCode.legal_explanation}</p>
                    </div>
                  )}
                </div>

                {zoningPolygons.length === 0 && (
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
