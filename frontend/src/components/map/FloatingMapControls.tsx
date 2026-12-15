"use client";

import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronDown,
  Flame,
  Globe2,
  Layers,
  Loader2,
  Lock,
  Map as MapIcon,
  MapPin,
  Plus,
  Ruler,
  Search,
  SlidersHorizontal,
  Square,
  Trash2,
  X,
} from "lucide-react";

import { diachinhApi } from "@/lib/api-client";
import { PROVINCES_34, formatMeridianDMS } from "@/lib/provinces-34";
import { useAuthStore } from "@/store/useAuthStore";
import { useMapStore } from "@/store/useMapStore";
import type { BasemapMode } from "@/types/domain";

export function FloatingMapControls() {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const {
    selectedProvince,
    selectProvince,
    selectedDistrict,
    setSelectedDistrict,
    selectedWardName,
    setSelectedWardName,
    setLocatedLocality,
    basemapMode,
    setBasemapMode,
    showPlanningLayer,
    setShowPlanningLayer,
    planningOpacity,
    setPlanningOpacity,
    showParcelLayer,
    setShowParcelLayer,
    showHeatmapLayer,
    setShowHeatmapLayer,
    customOverlays,
    addCustomOverlay,
    toggleCustomOverlay,
    removeCustomOverlay,
    measureMode,
    setMeasureMode,
    clearMeasurePoints,
    triggerFlyTo,
  } = useMapStore();

  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [divisionPickerOpen, setDivisionPickerOpen] = useState(false);
  const [locatingBusy, setLocatingBusy] = useState(false);
  const [layerPanelOpen, setLayerPanelOpen] = useState(false);
  const [wmsModalOpen, setWmsModalOpen] = useState(false);

  const { data: divisions } = useQuery({
    queryKey: ["province-divisions", selectedProvince.province_code],
    queryFn: () => diachinhApi.getProvinceDivisions(selectedProvince.province_code),
    staleTime: 1000 * 60 * 60,
  });

  const { data: districtWards, isLoading: loadingWards } = useQuery({
    queryKey: ["district-wards", selectedDistrict?.code],
    queryFn: () => diachinhApi.getDistrictWards(selectedDistrict!.code),
    enabled: Boolean(selectedDistrict?.code),
    staleTime: 1000 * 60 * 60,
  });

  async function jumpToPlace(placeQuery: string, label: string) {
    setLocatingBusy(true);
    try {
      const res = await diachinhApi.locateInProvince(selectedProvince.province_code, placeQuery);
      setLocatedLocality({ ...res, queryLabel: label });
    } finally {
      setLocatingBusy(false);
    }
  }

  // WMS/XYZ form fields
  const [wmsName, setWmsName] = useState("");
  const [wmsType, setWmsType] = useState<"XYZ" | "WMS">("XYZ");
  const [wmsUrl, setWmsUrl] = useState("");
  const [wmsAgency, setWmsAgency] = useState("");
  const [wmsDoc, setWmsDoc] = useState("");

  const canPlanning = hasPermission("perm_planning_map");
  const canHeat = hasPermission("perm_heat_index");

  const filteredProvinces = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PROVINCES_34.slice(0, 8);
    return PROVINCES_34.filter(
      (p) =>
        p.name_vi.toLowerCase().includes(q) ||
        p.province_code.toLowerCase().includes(q) ||
        p.merged_from.some((old) => old.toLowerCase().includes(q))
    ).slice(0, 10);
  }, [query]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const raw = query.trim();
    // Allow direct "lat, lng" coordinate jump!
    const coordMatch = raw.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (coordMatch) {
      const a = parseFloat(coordMatch[1]);
      const b = parseFloat(coordMatch[2]);
      if (a >= 7 && a <= 24.5 && b >= 101 && b <= 115) {
        triggerFlyTo(b, a, 17);
        setSearchFocused(false);
        return;
      }
    }
    if (filteredProvinces.length > 0) {
      selectProvince(filteredProvinces[0].province_code);
      setQuery("");
      setSearchFocused(false);
    }
  }

  function handleAddWms(e: React.FormEvent) {
    e.preventDefault();
    if (!wmsName.trim() || !wmsUrl.trim()) return;
    addCustomOverlay({
      id: crypto.randomUUID(),
      name: wmsName.trim(),
      type: wmsType,
      tileUrl: wmsUrl.trim(),
      sourceAgency: wmsAgency.trim() || `Cổng GIS ${selectedProvince.short_name}`,
      legalDocument: wmsDoc.trim() || "Lớp bản đồ công khai người dùng nạp",
      officialUrl: selectedProvince.official_portal_url,
      visible: true,
    });
    setWmsName("");
    setWmsUrl("");
    setWmsAgency("");
    setWmsDoc("");
    setWmsModalOpen(false);
  }

  return (
    <>
      {/* Floating Search & Quick Tools Top Bar */}
      <div className="absolute top-3 left-3 right-3 xl:right-[416px] z-20 flex flex-wrap items-start gap-2 pointer-events-none">
        {/* Search Box */}
        <div className="relative flex-1 min-w-[240px] max-w-[440px] pointer-events-auto">
          <form
            onSubmit={handleSearchSubmit}
            className="flex items-center bg-white/95 backdrop-blur-md border border-[#D4E6F1] rounded-xl shadow-xs focus-within:border-[#5BA4CF]"
          >
            <Search className="w-4 h-4 text-[#5BA4CF] ml-3 shrink-0" />
            <input
              type="text"
              value={query}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Tìm 34 tỉnh/TP (hoặc tỉnh cũ, lat,lng) · Đang xem: ${selectedProvince.short_name}`}
              className="w-full min-h-[44px] px-2.5 text-xs sm:text-sm text-[#0F172A] placeholder:text-[#64748B] bg-transparent outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="p-2 text-[#64748B] hover:text-[#1B4965] cursor-pointer"
                aria-label="Xóa tìm kiếm"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </form>

          {/* Search Autocomplete Dropdown */}
          {searchFocused && (
            <div className="absolute top-[50px] left-0 right-0 rounded-xl bg-white border border-[#D4E6F1] shadow-lg overflow-hidden max-h-[340px] overflow-y-auto z-30">
              <div className="px-3 py-1.5 bg-[#F4F9FD] border-b border-[#EBF5FB] text-[11px] font-semibold text-[#1B4965]">
                34 Tỉnh/Thành phố (Nghị quyết 202/2025/QH15) · Hỗ trợ tìm theo tên tỉnh cũ
              </div>
              {filteredProvinces.length === 0 ? (
                <div className="p-3 text-xs text-[#475569]">
                  Không khớp tên tỉnh. Nhấn Enter nếu bạn đang nhập tọa độ WGS-84 (VD: 21.0285, 105.8542).
                </div>
              ) : (
                filteredProvinces.map((p) => (
                  <button
                    key={p.province_code}
                    type="button"
                    onMouseDown={() => {
                      selectProvince(p.province_code);
                      setQuery("");
                      setSearchFocused(false);
                    }}
                    className={`w-full px-3 py-2.5 flex items-center justify-between text-left hover:bg-[#EBF5FB] border-b border-[#F4F9FD] last:border-0 cursor-pointer ${
                      p.province_code === selectedProvince.province_code ? "bg-[#F4F9FD]" : ""
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#1B4965] truncate">{p.name_vi}</div>
                      <div className="text-[11px] text-[#475569] truncate">
                        {p.is_merged ? `Hợp nhất: ${p.merged_from.join(", ")}` : p.region}
                      </div>
                    </div>
                    <span className="ml-2 shrink-0 px-2 py-0.5 rounded bg-[#EBF5FB] text-[10px] font-mono font-semibold text-[#1B4965] tabular-data">
                      L₀ {formatMeridianDMS(p.central_meridian_deg)}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Floating Map Tools (Quick District/Ward Picker, Layers, Measure Distance, Measure Area) */}
        <div className="relative flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            onClick={() => setDivisionPickerOpen((v) => !v)}
            className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-md transition-colors cursor-pointer max-w-[210px] ${
              divisionPickerOpen
                ? "bg-[#5BA4CF] border-[#3D8BBE] text-white"
                : "bg-white/95 border-[#D4E6F1] text-[#1B4965] hover:bg-[#EBF5FB]"
            }`}
          >
            {locatingBusy ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <MapPin className="w-4 h-4 shrink-0" />}
            <span className="truncate">
              {selectedWardName || selectedDistrict?.name || `Huyện / Xã (${selectedProvince.short_name})`}
            </span>
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          </button>

          {divisionPickerOpen && (
            <div className="absolute top-[50px] left-0 w-[300px] sm:w-[340px] rounded-2xl bg-white/98 backdrop-blur-md border border-[#D4E6F1] shadow-xl p-3.5 space-y-2.5 z-40">
              <div className="flex items-center justify-between text-xs font-bold text-[#1B4965]">
                <span>Gợi ý Huyện &amp; Xã · {selectedProvince.short_name}</span>
                <button
                  type="button"
                  onClick={() => setDivisionPickerOpen(false)}
                  className="p-1 rounded hover:bg-[#EBF5FB] text-[#475569] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div>
                <label className="block text-[10.5px] font-semibold text-[#475569] mb-1">
                  1. Chọn Quận / Huyện / Thị xã ({divisions?.counts.legacy_districts_total ?? 0})
                </label>
                <select
                  value={selectedDistrict ? String(selectedDistrict.code) : ""}
                  onChange={(e) => {
                    const code = Number(e.target.value);
                    const found = divisions?.legacy_districts.find((d) => d.code === code);
                    if (!found) {
                      setSelectedDistrict(null);
                      return;
                    }
                    setSelectedDistrict({
                      code: found.code,
                      name: found.name,
                      legacyProvinceName: found.legacy_province_name,
                    });
                    jumpToPlace(`${found.name}, ${found.legacy_province_name}`, `${found.name} (${found.legacy_province_name})`);
                  }}
                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs"
                >
                  <option value="">-- Chọn Quận / Huyện gợi ý --</option>
                  {(divisions?.legacy_districts || []).map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.name} {selectedProvince.is_merged ? `(${d.legacy_province_name})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10.5px] font-semibold text-[#475569] mb-1">
                  2. Chọn Xã / Phường ({selectedDistrict ? districtWards?.total ?? "..." : divisions?.counts.new_wards_total ?? 0})
                </label>
                <select
                  disabled={Boolean(selectedDistrict) && loadingWards}
                  value={selectedWardName || ""}
                  onChange={(e) => {
                    const wName = e.target.value;
                    if (!wName) return;
                    setSelectedWardName(wName);
                    const qStr = selectedDistrict
                      ? `${wName}, ${selectedDistrict.name}, ${selectedDistrict.legacyProvinceName}`
                      : wName;
                    jumpToPlace(qStr, `${wName}${selectedDistrict ? ` · ${selectedDistrict.name}` : ""}`);
                    setDivisionPickerOpen(false);
                  }}
                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs"
                >
                  <option value="">
                    {selectedDistrict
                      ? `-- Chọn Xã/Phường trong ${selectedDistrict.name} --`
                      : `-- Hoặc chọn thẳng Xã/Phường mới (2025) --`}
                  </option>
                  {(selectedDistrict ? districtWards?.wards || [] : divisions?.new_wards || []).map((w) => (
                    <option key={w.code} value={w.name}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setLayerPanelOpen((v) => !v)}
            className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-md transition-colors cursor-pointer ${
              layerPanelOpen
                ? "bg-[#5BA4CF] border-[#3D8BBE] text-white"
                : "bg-white/95 border-[#D4E6F1] text-[#1B4965] hover:bg-[#EBF5FB]"
            }`}
          >
            <Layers className="w-4 h-4" />
            <span className="hidden sm:inline">Lớp bản đồ</span>
          </button>

          <button
            type="button"
            onClick={() => setMeasureMode(measureMode === "distance" ? "none" : "distance")}
            title="Đo khoảng cách"
            className={`min-h-[44px] min-w-[44px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 backdrop-blur-md transition-colors cursor-pointer ${
              measureMode === "distance"
                ? "bg-[#5BA4CF] border-[#3D8BBE] text-white"
                : "bg-white/95 border-[#D4E6F1] text-[#1B4965] hover:bg-[#EBF5FB]"
            }`}
          >
            <Ruler className="w-4 h-4" />
            <span className="hidden md:inline">Đo dài</span>
          </button>

          <button
            type="button"
            onClick={() => setMeasureMode(measureMode === "area" ? "none" : "area")}
            title="Đo diện tích"
            className={`min-h-[44px] min-w-[44px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 backdrop-blur-md transition-colors cursor-pointer ${
              measureMode === "area"
                ? "bg-[#5BA4CF] border-[#3D8BBE] text-white"
                : "bg-white/95 border-[#D4E6F1] text-[#1B4965] hover:bg-[#EBF5FB]"
            }`}
          >
            <Square className="w-4 h-4" />
            <span className="hidden md:inline">Đo S</span>
          </button>

          {measureMode !== "none" && (
            <button
              type="button"
              onClick={clearMeasurePoints}
              title="Xóa điểm đo"
              className="min-h-[44px] min-w-[44px] rounded-xl border border-red-200 bg-white/95 text-[#EF4444] hover:bg-red-50 flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Floating Layer & Opacity Popover */}
      {layerPanelOpen && (
        <div className="absolute top-[64px] left-3 sm:left-auto sm:right-3 xl:right-[416px] z-30 w-[calc(100vw-24px)] sm:w-[320px] rounded-2xl bg-white/96 backdrop-blur-md border border-[#D4E6F1] shadow-lg p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-[#1B4965]">
              <SlidersHorizontal className="w-4 h-4 text-[#5BA4CF]" />
              Điều khiển Nền &amp; Lớp Phủ GIS
            </div>
            <button
              type="button"
              onClick={() => setLayerPanelOpen(false)}
              className="w-7 h-7 rounded-lg hover:bg-[#EBF5FB] flex items-center justify-center text-[#475569] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Basemap Switcher */}
          <div>
            <div className="text-[11px] font-semibold text-[#475569] mb-1.5">Nền bản đồ Google Maps</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "satellite", label: "Vệ tinh" },
                  { id: "hybrid", label: "Hybrid" },
                  { id: "roadmap", label: "Đường phố" },
                ] as const
              ).map((bm) => (
                <button
                  key={bm.id}
                  type="button"
                  onClick={() => setBasemapMode(bm.id as BasemapMode)}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    basemapMode === bm.id
                      ? "bg-[#5BA4CF] text-white border-[#3D8BBE]"
                      : "bg-[#F8FBFE] text-[#1B4965] border-[#D4E6F1] hover:bg-[#EBF5FB]"
                  }`}
                >
                  {bm.label}
                </button>
              ))}
            </div>
          </div>

          {/* Planning Overlay Opacity (Gated by perm_planning_map) */}
          <div className="rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#1B4965] inline-flex items-center gap-1.5">
                <MapIcon className="w-3.5 h-3.5 text-[#5BA4CF]" />
                Lớp Quy hoạch công khai
              </span>
              {canPlanning ? (
                <input
                  type="checkbox"
                  checked={showPlanningLayer}
                  onChange={(e) => setShowPlanningLayer(e.target.checked)}
                  className="w-4 h-4 accent-[#5BA4CF] cursor-pointer"
                />
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#3D8BBE] bg-[#EBF5FB] px-2 py-0.5 rounded">
                  <Lock className="w-3 h-3" /> Khóa bởi Admin
                </span>
              )}
            </div>

            {canPlanning && (
              <>
                <div>
                  <div className="flex justify-between text-[11px] text-[#475569] mb-1 tabular-data">
                    <span>Độ mờ lớp quy hoạch</span>
                    <strong className="text-[#1B4965]">{planningOpacity}%</strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={planningOpacity}
                    onChange={(e) => setPlanningOpacity(Number(e.target.value))}
                    className="w-full accent-[#5BA4CF] cursor-pointer"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setWmsModalOpen(true)}
                  className="w-full min-h-[36px] rounded-lg border border-dashed border-[#5BA4CF] bg-white hover:bg-[#EBF5FB] text-[#1B4965] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#5BA4CF]" />
                  Nạp nguồn WMS / XYZ công khai của tỉnh
                </button>
              </>
            )}
          </div>

          {/* Parcel & H3 Heatmap Toggles */}
          <div className="space-y-2">
            <label className="flex items-center justify-between px-3 py-2 rounded-xl border border-[#D4E6F1] bg-white text-xs cursor-pointer">
              <span className="font-semibold text-[#1B4965] inline-flex items-center gap-1.5">
                <Globe2 className="w-3.5 h-3.5 text-[#5BA4CF]" />
                Lớp Ranh thửa &amp; Kích thước cạnh
              </span>
              <input
                type="checkbox"
                checked={showParcelLayer}
                onChange={(e) => setShowParcelLayer(e.target.checked)}
                className="w-4 h-4 accent-[#5BA4CF]"
              />
            </label>

            <label className="flex items-center justify-between px-3 py-2 rounded-xl border border-[#D4E6F1] bg-white text-xs cursor-pointer">
              <span className="font-semibold text-[#1B4965] inline-flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-[#FBBF24]" />
                Bản đồ nhiệt Độ Hot (H3)
              </span>
              {canHeat ? (
                <input
                  type="checkbox"
                  checked={showHeatmapLayer}
                  onChange={(e) => setShowHeatmapLayer(e.target.checked)}
                  className="w-4 h-4 accent-[#5BA4CF]"
                />
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#3D8BBE] bg-[#EBF5FB] px-2 py-0.5 rounded">
                  <Lock className="w-3 h-3" /> Khóa
                </span>
              )}
            </label>
          </div>

          {/* Active Custom WMS/XYZ Overlays */}
          {customOverlays.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-[#EBF5FB]">
              <div className="text-[11px] font-semibold text-[#475569]">Lớp WMS/XYZ đã nạp:</div>
              {customOverlays.map((ov) => (
                <div
                  key={ov.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#F4F9FD] border border-[#D4E6F1] text-xs"
                >
                  <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ov.visible}
                      onChange={() => toggleCustomOverlay(ov.id)}
                      className="accent-[#5BA4CF]"
                    />
                    <span className="truncate font-medium text-[#1B4965]">{ov.name}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => removeCustomOverlay(ov.id)}
                    className="text-[#64748B] hover:text-[#EF4444] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal: Add Official WMS/XYZ Layer */}
      {wmsModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#D4E6F1] shadow-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-[#1B4965]">
                Nạp nguồn bản đồ WMS / XYZ công khai ({selectedProvince.short_name})
              </h3>
              <button
                type="button"
                onClick={() => setWmsModalOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-[#EBF5FB] flex items-center justify-center text-[#475569] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddWms} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#1B4965] mb-1">Tên lớp quy hoạch *</label>
                <input
                  required
                  value={wmsName}
                  onChange={(e) => setWmsName(e.target.value)}
                  placeholder="VD: Quy hoạch phân khu 1/2000 TP.HCM"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE]"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-[#1B4965] mb-1">Chuẩn</label>
                  <select
                    value={wmsType}
                    onChange={(e) => setWmsType(e.target.value as "XYZ" | "WMS")}
                    className="w-full min-h-[40px] px-2 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE]"
                  >
                    <option value="XYZ">XYZ Tiles</option>
                    <option value="WMS">WMS Tile</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-[#1B4965] mb-1">Cơ quan nguồn</label>
                  <input
                    value={wmsAgency}
                    onChange={(e) => setWmsAgency(e.target.value)}
                    placeholder={`Sở NN&MT ${selectedProvince.short_name}`}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE]"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-[#1B4965] mb-1">URL Tile Template (`&#123;z&#125;/&#123;x&#125;/&#123;y&#125;`) *</label>
                <input
                  required
                  value={wmsUrl}
                  onChange={(e) => setWmsUrl(e.target.value)}
                  placeholder="https://tiles.tinh.gov.vn/qh2030/{z}/{x}/{y}.png"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] font-mono text-[11px]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#1B4965] mb-1">Số Quyết định phê duyệt</label>
                <input
                  value={wmsDoc}
                  onChange={(e) => setWmsDoc(e.target.value)}
                  placeholder="VD: QĐ phê duyệt QHSDĐ kỳ 2021-2030"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setWmsModalOpen(false)}
                  className="min-h-[40px] px-4 rounded-xl border border-[#D4E6F1] text-[#475569] font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 rounded-xl bg-[#5BA4CF] hover:bg-[#3D8BBE] text-white font-semibold cursor-pointer"
                >
                  Nạp lên bản đồ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
