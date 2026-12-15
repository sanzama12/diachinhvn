"use client";

import React, { useState } from "react";
import {
  Box,
  Building2,
  Flame,
  Layers,
  Loader2,
  Lock,
  Map as MapIcon,
  Plus,
  Radar,
  Route,
  Ruler,
  Satellite,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";

import { diachinhApi } from "@/lib/api-client";
import { useAuthStore } from "@/store/useAuthStore";
import { useMapStore } from "@/store/useMapStore";
import type { BasemapMode } from "@/types/domain";

export function FloatingMapControls() {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const {
    selectedProvince,
    mapCenter,
    basemapMode,
    setBasemapMode,
    is3DMode,
    setIs3DMode,
    isHdEnhanced,
    setIsHdEnhanced,
    showPlanningLayer,
    setShowPlanningLayer,
    planningOpacity,
    setPlanningOpacity,
    showSentinelCover,
    setShowSentinelCover,
    showMicroStreets,
    setShowMicroStreets,
    showMicroFootprints,
    setShowMicroFootprints,
    showHeatmapLayer,
    setShowHeatmapLayer,
    customOverlays,
    addCustomOverlay,
    toggleCustomOverlay,
    removeCustomOverlay,
    measureMode,
    setMeasureMode,
    clearMeasurePoints,
    isScanningMicro,
    setIsScanningMicro,
    setMicroExplore,
    setInspectorTab,
  } = useMapStore();

  const [layerPanelOpen, setLayerPanelOpen] = useState(false);
  const [wmsModalOpen, setWmsModalOpen] = useState(false);
  const [wmsName, setWmsName] = useState("");
  const [wmsType, setWmsType] = useState<"XYZ" | "WMS">("XYZ");
  const [wmsUrl, setWmsUrl] = useState("");
  const [wmsAgency, setWmsAgency] = useState("");
  const [wmsDoc, setWmsDoc] = useState("");

  const canPlanning = hasPermission("perm_planning_map");
  const canHeat = hasPermission("perm_heat_index");

  async function handleScanCurrentViewport() {
    setIsScanningMicro(true);
    try {
      const explored = await diachinhApi.microExploreArea({
        lat: mapCenter.lat,
        lng: mapCenter.lng,
        provinceCode: selectedProvince.province_code,
        radiusM: mapCenter.zoom >= 17 ? 350 : 500,
        includeFootprints: true,
        zoom: mapCenter.zoom,
      });
      setMicroExplore(explored);
      setInspectorTab("explore");
    } finally {
      setIsScanningMicro(false);
    }
  }

  function handleCycleBasemap() {
    const order: BasemapMode[] = ["hybrid", "satellite", "clarity", "roadmap"];
    const next = order[(order.indexOf(basemapMode) + 1) % order.length];
    setBasemapMode(next);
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

  const basemapLabel =
    basemapMode === "hybrid"
      ? "Hybrid 2026"
      : basemapMode === "satellite"
        ? "Vệ tinh 2026"
        : basemapMode === "clarity"
          ? "Maxar 2026"
          : "OSM Live 2026";

  return (
    <>
      {/* Clean Slim Left Vertical Tool Dock — Light Cabin Sky + Butter Cream + Navy Ink */}
      <div className="absolute top-3 left-3 z-20 flex flex-col gap-2">
        {/* Primary Enterprise Action: Scan Real Streets & Footprints in Current View */}
        <button
          type="button"
          onClick={handleScanCurrentViewport}
          disabled={isScanningMicro}
          title="Quét toàn bộ tên đường, hẻm & lô/công trình trong khu vực đang xem"
          className="cabin-pill-cream h-[40px] px-4 text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer"
        >
          {isScanningMicro ? <Loader2 className="w-4 h-4 animate-spin" /> : <Radar className="w-4 h-4" />}
          <span>{isScanningMicro ? "Đang quét..." : "Quét Đường & Lô"}</span>
        </button>

        {/* Compact Vertical Tool Pill Stack */}
        <div className="flex flex-col gap-1 bg-white/96 backdrop-blur-md p-1.5 rounded-2xl border-[1.5px] border-[#0D2542] shadow-[0_3px_0_rgba(13,37,66,0.16)] w-fit">
          <button
            type="button"
            onClick={handleCycleBasemap}
            title="Đổi nền bản đồ (Hybrid / Vệ tinh / Đường phố)"
            className="h-[36px] px-2.5 rounded-xl hover:bg-[#EFF8FF] text-[#0D2542] text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Satellite className="w-4 h-4 text-[#52A4E0]" />
            <span>{basemapLabel}</span>
          </button>

          <button
            type="button"
            onClick={() => setIs3DMode(!is3DMode)}
            title="Bật/tắt Địa hình 3D (DEM) & Khối công trình 3D"
            className={`h-[36px] px-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              is3DMode ? "bg-[#0D2542] text-[#FFF6BC]" : "hover:bg-[#EFF8FF] text-[#0D2542]"
            }`}
          >
            <Box className="w-4 h-4" />
            <span>{is3DMode ? "3D Đang bật" : "Chế độ 3D"}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsHdEnhanced(!isHdEnhanced)}
            title="Tăng cường độ nét & tương phản ảnh vệ tinh (HD+)"
            className={`h-[36px] px-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              isHdEnhanced ? "bg-[#E7F5FE] text-[#0D2542] border border-[#6CB7EC]" : "hover:bg-[#EFF8FF] text-[#0D2542]"
            }`}
          >
            <Sparkles className="w-4 h-4 text-[#52A4E0]" />
            <span>{isHdEnhanced ? "Siêu nét HD+" : "Nét tiêu chuẩn"}</span>
          </button>

          <button
            type="button"
            onClick={() => setLayerPanelOpen((v) => !v)}
            title="Điều khiển lớp phủ & độ mờ quy hoạch"
            className={`h-[36px] px-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              layerPanelOpen ? "bg-[#0D2542] text-[#FFF6BC]" : "hover:bg-[#EFF8FF] text-[#0D2542]"
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Lớp bản đồ</span>
          </button>

          <div className="h-px bg-[#D5EEFD] mx-1" />

          <button
            type="button"
            onClick={() => setMeasureMode(measureMode === "distance" ? "none" : "distance")}
            title="Đo khoảng cách thực tế trên vệ tinh"
            className={`h-[36px] px-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              measureMode === "distance" ? "bg-[#6CB7EC] text-white" : "hover:bg-[#EFF8FF] text-[#0D2542]"
            }`}
          >
            <Ruler className="w-4 h-4" />
            <span>Đo dài</span>
          </button>

          <button
            type="button"
            onClick={() => setMeasureMode(measureMode === "area" ? "none" : "area")}
            title="Đo diện tích khu đất"
            className={`h-[36px] px-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              measureMode === "area" ? "bg-[#6CB7EC] text-white" : "hover:bg-[#EFF8FF] text-[#0D2542]"
            }`}
          >
            <Square className="w-4 h-4" />
            <span>Đo diện tích</span>
          </button>

          {measureMode !== "none" && (
            <button
              type="button"
              onClick={clearMeasurePoints}
              className="h-[34px] px-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-[#DC2626] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Xóa đo</span>
            </button>
          )}
        </div>
      </div>

      {/* Layer Popover Anchored Cleanly Right of the Left Tool Dock */}
      {layerPanelOpen && (
        <div className="absolute top-[54px] left-[138px] z-30 w-[300px] max-w-[calc(100vw-150px)] rounded-2xl bg-white/98 backdrop-blur-md border border-[#BAE6FD] shadow-xl p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0C4A6E]">
              <SlidersHorizontal className="w-4 h-4 text-[#0EA5E9]" />
              Lớp phủ bản đồ GIS
            </div>
            <button
              type="button"
              onClick={() => setLayerPanelOpen(false)}
              className="w-7 h-7 rounded-lg hover:bg-[#E0F2FE] flex items-center justify-center text-[#475569] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Basemap Pills (2x Retina + Esri Maxar Clarity) */}
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: "hybrid", label: "Hybrid 2026 2x" },
                { id: "satellite", label: "Vệ tinh 2026 2x" },
                { id: "clarity", label: "Maxar Vivid 2026" },
                { id: "roadmap", label: "OSM Live 2026" },
              ] as const
            ).map((bm) => (
              <button
                key={bm.id}
                type="button"
                onClick={() => setBasemapMode(bm.id)}
                className={`h-[34px] rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  basemapMode === bm.id
                    ? "bg-[#0D2542] text-[#FFF6BC] border-[#0D2542]"
                    : "bg-[#EFF8FF] text-[#0D2542] border-[#B8DCF4] hover:bg-[#D5EEFD]"
                }`}
              >
                {bm.label}
              </button>
            ))}
          </div>

          {/* Micro Layers Toggles */}
          <div className="space-y-1.5">
            <label className="flex items-center justify-between px-3 py-2 rounded-xl border border-[#E0F2FE] bg-[#F8FCFF] text-xs cursor-pointer">
              <span className="font-semibold text-[#0C4A6E] inline-flex items-center gap-2">
                <Route className="w-3.5 h-3.5 text-[#0EA5E9]" />
                Tuyến đường &amp; Ngõ hẻm
              </span>
              <input
                type="checkbox"
                checked={showMicroStreets}
                onChange={(e) => setShowMicroStreets(e.target.checked)}
                className="w-4 h-4 accent-[#0EA5E9]"
              />
            </label>

            <label className="flex items-center justify-between px-3 py-2 rounded-xl border border-[#E0F2FE] bg-[#F8FCFF] text-xs cursor-pointer">
              <span className="font-semibold text-[#0C4A6E] inline-flex items-center gap-2">
                <Building2 className="w-3.5 h-3.5 text-[#0EA5E9]" />
                Lô / Công trình nhỏ (Polylabel)
              </span>
              <input
                type="checkbox"
                checked={showMicroFootprints}
                onChange={(e) => setShowMicroFootprints(e.target.checked)}
                className="w-4 h-4 accent-[#0EA5E9]"
              />
            </label>

            <label className="flex items-center justify-between px-3 py-2 rounded-xl border border-[#E0F2FE] bg-[#F8FCFF] text-xs cursor-pointer">
              <span className="font-semibold text-[#0C4A6E] inline-flex items-center gap-2">
                <Satellite className="w-3.5 h-3.5 text-[#059669]" />
                Phủ đất Vệ tinh 10m (34 tỉnh)
              </span>
              <input
                type="checkbox"
                checked={showSentinelCover}
                onChange={(e) => setShowSentinelCover(e.target.checked)}
                className="w-4 h-4 accent-[#059669]"
              />
            </label>

            <label className="flex items-center justify-between px-3 py-2 rounded-xl border border-[#E0F2FE] bg-[#F8FCFF] text-xs cursor-pointer">
              <span className="font-semibold text-[#0C4A6E] inline-flex items-center gap-2">
                <Flame className="w-3.5 h-3.5 text-[#F59E0B]" />
                Bản đồ nhiệt Độ Hot (H3)
              </span>
              {canHeat ? (
                <input
                  type="checkbox"
                  checked={showHeatmapLayer}
                  onChange={(e) => setShowHeatmapLayer(e.target.checked)}
                  className="w-4 h-4 accent-[#0EA5E9]"
                />
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0284C7] bg-[#E0F2FE] px-2 py-0.5 rounded">
                  <Lock className="w-3 h-3" /> Khóa
                </span>
              )}
            </label>
          </div>

          {/* Planning Opacity */}
          <div className="rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#0C4A6E] inline-flex items-center gap-1.5">
                <MapIcon className="w-3.5 h-3.5 text-[#0284C7]" />
                Quy hoạch công khai
              </span>
              {canPlanning ? (
                <input
                  type="checkbox"
                  checked={showPlanningLayer}
                  onChange={(e) => setShowPlanningLayer(e.target.checked)}
                  className="w-4 h-4 accent-[#0EA5E9]"
                />
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0284C7] bg-white px-2 py-0.5 rounded">
                  <Lock className="w-3 h-3" /> Khóa
                </span>
              )}
            </div>
            {canPlanning && (
              <>
                <div className="flex justify-between text-[11px] text-[#475569] tabular-data">
                  <span>Độ mờ lớp quy hoạch</span>
                  <strong className="text-[#0C4A6E]">{planningOpacity}%</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={planningOpacity}
                  onChange={(e) => setPlanningOpacity(Number(e.target.value))}
                  className="w-full accent-[#0EA5E9] cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => setWmsModalOpen(true)}
                  className="w-full h-[34px] rounded-lg border border-dashed border-[#0EA5E9] bg-white hover:bg-[#E0F2FE] text-[#0C4A6E] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#0284C7]" />
                  Nạp nguồn WMS / XYZ tỉnh
                </button>
              </>
            )}
          </div>

          {customOverlays.length > 0 && (
            <div className="space-y-1">
              {customOverlays.map((ov) => (
                <div
                  key={ov.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#F0F9FF] text-xs"
                >
                  <label className="flex items-center gap-2 truncate cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ov.visible}
                      onChange={() => toggleCustomOverlay(ov.id)}
                      className="accent-[#0EA5E9]"
                    />
                    <span className="truncate font-medium text-[#0C4A6E]">{ov.name}</span>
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
        <div className="fixed inset-0 z-50 bg-[#0C4A6E]/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#BAE6FD] shadow-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-[#0C4A6E]">
                Nạp nguồn bản đồ WMS / XYZ ({selectedProvince.short_name})
              </h3>
              <button
                type="button"
                onClick={() => setWmsModalOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-[#E0F2FE] flex items-center justify-center text-[#475569] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddWms} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#0C4A6E] mb-1">Tên lớp quy hoạch *</label>
                <input
                  required
                  value={wmsName}
                  onChange={(e) => setWmsName(e.target.value)}
                  placeholder="VD: Quy hoạch phân khu 1/2000 Đà Nẵng"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#BAE6FD] bg-[#F8FCFF]"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-[#0C4A6E] mb-1">Chuẩn</label>
                  <select
                    value={wmsType}
                    onChange={(e) => setWmsType(e.target.value as "XYZ" | "WMS")}
                    className="w-full min-h-[40px] px-2 rounded-xl border border-[#BAE6FD] bg-[#F8FCFF]"
                  >
                    <option value="XYZ">XYZ Tiles</option>
                    <option value="WMS">WMS Tile</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-[#0C4A6E] mb-1">Cơ quan nguồn</label>
                  <input
                    value={wmsAgency}
                    onChange={(e) => setWmsAgency(e.target.value)}
                    placeholder={`Sở NN&MT ${selectedProvince.short_name}`}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#BAE6FD] bg-[#F8FCFF]"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-[#0C4A6E] mb-1">URL Tile Template *</label>
                <input
                  required
                  value={wmsUrl}
                  onChange={(e) => setWmsUrl(e.target.value)}
                  placeholder="https://tiles.tinh.gov.vn/qh2030/{z}/{x}/{y}.png"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#BAE6FD] bg-[#F8FCFF] font-mono text-[11px]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#0C4A6E] mb-1">Số Quyết định phê duyệt</label>
                <input
                  value={wmsDoc}
                  onChange={(e) => setWmsDoc(e.target.value)}
                  placeholder="VD: QĐ phê duyệt QHSDĐ 2021-2030"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#BAE6FD] bg-[#F8FCFF]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setWmsModalOpen(false)}
                  className="min-h-[40px] px-4 rounded-xl border border-[#BAE6FD] text-[#475569] font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white font-semibold cursor-pointer"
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
