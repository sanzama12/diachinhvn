"use client";

import React, { useState } from "react";
import {
  Box,
  Building2,
  ChevronDown,
  ChevronUp,
  Eye,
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
  ScanLine,
  SlidersHorizontal,
  Sparkles,
  Square,
  Tag,
  Trash2,
  X,
} from "lucide-react";

import { useWorkspaceController } from "@/controllers/workspace.controller";
import { RedBookCoordinateModal } from "@/views/map/RedBookCoordinateModalView";
import { LAND_USE_BY_CODE, LAND_USE_TT08 } from "@/models/land-use.model";
import { useAuthStore } from "@/models/auth.store";
import { useMapStore } from "@/models/map.store";
import type { BasemapMode } from "@/models/domain.model";

export function FloatingMapControls() {
  const { scanMicroAreaAt } = useWorkspaceController();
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
    showRoadOverlay,
    setShowRoadOverlay,
    showPlanningLabels,
    setShowPlanningLabels,
    showSentinelCover,
    setShowSentinelCover,
    viewportPlanning,
    isLoadingViewportPlanning,
    setSelectedLandCode,
    showMicroStreets,
    setShowMicroStreets,
    showStreetLabels,
    setShowStreetLabels,
    showMicroDetails,
    setShowMicroDetails,
    showMicroFootprints,
    setShowMicroFootprints,
    microExplore,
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
  } = useMapStore();

  const [layerPanelOpen, setLayerPanelOpen] = useState(false);
  const [coordModalOpen, setCoordModalOpen] = useState(false);
  const [legendExpanded, setLegendExpanded] = useState(true);
  const [wmsModalOpen, setWmsModalOpen] = useState(false);
  const [wmsName, setWmsName] = useState("");
  const [wmsType, setWmsType] = useState<"XYZ" | "WMS">("XYZ");
  const [wmsUrl, setWmsUrl] = useState("");
  const [wmsAgency, setWmsAgency] = useState("");
  const [wmsDoc, setWmsDoc] = useState("");

  const canPlanning = hasPermission("perm_planning_map");
  const canHeat = hasPermission("perm_heat_index");

  async function handleScanCurrentViewport() {
    await scanMicroAreaAt({
      lat: mapCenter.lat,
      lng: mapCenter.lng,
      provinceCode: selectedProvince.province_code,
      radiusM: mapCenter.zoom >= 17 ? 350 : 440,
      zoom: mapCenter.zoom,
      switchToExploreTab: true,
    });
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
    basemapMode === "roadmap"
      ? "Đường chuẩn 2x"
      : basemapMode === "hybrid"
        ? "Vệ tinh + Đường"
        : basemapMode === "clarity"
          ? "Maxar 2026"
          : "Vệ tinh 2x";

  const quickLegendItems =
    viewportPlanning?.legend_codes && viewportPlanning.legend_codes.length > 0
      ? viewportPlanning.legend_codes.slice(0, 10)
      : LAND_USE_TT08.slice(0, 8).map((c) => ({
          land_code: c.land_code,
          name_vi: c.name_vi,
          hex_color: c.hex_color,
          is_public_acquisition: c.is_public_acquisition,
          count: 0,
        }));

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

        {/* Direct On-Map Sổ đỏ VN-2000 / WGS-84 Coordinate Jump Button */}
        <button
          type="button"
          onClick={() => {
            setLayerPanelOpen(false);
            setCoordModalOpen((v) => !v);
          }}
          title="Nhập tọa độ góc ranh Sổ đỏ VN-2000 hoặc GPS để vẽ & bay thẳng tới đúng vị trí"
          className={`h-[38px] px-3.5 rounded-full border-[1.5px] border-[#0D2542] text-xs font-extrabold inline-flex items-center gap-2 shadow-[0_2px_0_#0D2542] transition-colors cursor-pointer ${
            coordModalOpen
              ? "bg-[#0D2542] text-[#FFF6BC]"
              : "bg-white hover:bg-[#EFF8FF] text-[#0D2542]"
          }`}
        >
          <ScanLine className="w-4 h-4 text-[#0284C7]" />
          <span>Nhập tọa độ Sổ đỏ</span>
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

      {/* Direct On-Map Sổ đỏ VN-2000 / WGS-84 Floating Coordinate Drawer */}
      <RedBookCoordinateModal open={coordModalOpen} onClose={() => setCoordModalOpen(false)} />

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
                { id: "roadmap", label: "Đường chuẩn 2x" },
                { id: "hybrid", label: "Vệ tinh + Đường" },
                { id: "clarity", label: "Maxar Vivid 2026" },
                { id: "satellite", label: "Vệ tinh thuần 2x" },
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
                <Tag className="w-3.5 h-3.5 text-[#0284C7]" />
                Tên đường trực tiếp trên bản đồ (WebGL)
              </span>
              <input
                type="checkbox"
                checked={showStreetLabels}
                onChange={(e) => setShowStreetLabels(e.target.checked)}
                className="w-4 h-4 accent-[#0284C7]"
              />
            </label>

            <label className="flex items-center justify-between px-3 py-2 rounded-xl border border-[#E0F2FE] bg-[#F8FCFF] text-xs cursor-pointer">
              <span className="font-semibold text-[#0C4A6E] inline-flex items-center gap-2">
                <MapIcon className="w-3.5 h-3.5 text-[#7C3AED]" />
                Số nhà (Z18+) &amp; Tiện ích quanh đường
              </span>
              <input
                type="checkbox"
                checked={showMicroDetails}
                onChange={(e) => setShowMicroDetails(e.target.checked)}
                className="w-4 h-4 accent-[#7C3AED]"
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
                <Eye className="w-3.5 h-3.5 text-[#0284C7]" />
                Đường &amp; Tên phố nổi trên QH
              </span>
              <input
                type="checkbox"
                checked={showRoadOverlay}
                onChange={(e) => setShowRoadOverlay(e.target.checked)}
                className="w-4 h-4 accent-[#0284C7]"
              />
            </label>

            <label className="flex items-center justify-between px-3 py-2 rounded-xl border border-[#E0F2FE] bg-[#F8FCFF] text-xs cursor-pointer">
              <span className="font-semibold text-[#0C4A6E] inline-flex items-center gap-2">
                <Tag className="w-3.5 h-3.5 text-[#0D2542]" />
                Nhãn mã đất trên vùng QH
              </span>
              <input
                type="checkbox"
                checked={showPlanningLabels}
                onChange={(e) => setShowPlanningLabels(e.target.checked)}
                className="w-4 h-4 accent-[#0D2542]"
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

      {/* Floating Bottom-Left: Crisp Road Switcher + Planning Opacity + Live TT 08/2024 Legend */}
      <div className="hidden md:flex flex-col gap-2 absolute bottom-10 left-3 z-20 max-w-[300px]">
        {/* 1-Click Quick Map Mode Bar: Đường chuẩn 2x | Vệ tinh + Đường | Maxar */}
        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-white/96 backdrop-blur-md border-[1.5px] border-[#0D2542] shadow-[0_2px_0_rgba(13,37,66,0.16)] w-fit">
          {(
            [
              { id: "roadmap", label: "Đường chuẩn" },
              { id: "hybrid", label: "Vệ tinh + Đường" },
              { id: "clarity", label: "Maxar" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setBasemapMode(m.id)}
              className={`h-[28px] px-2.5 rounded-full text-[11px] font-extrabold transition-colors cursor-pointer ${
                basemapMode === m.id
                  ? "bg-[#0D2542] text-[#FFF6BC]"
                  : "text-[#0D2542] hover:bg-[#EFF8FF]"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Floating Compact Planning Clarity & TT 08/2024 Color Legend */}
        {canPlanning && (
          <div className="rounded-2xl bg-white/96 backdrop-blur-md border-[1.5px] border-[#0D2542] shadow-[0_3px_0_rgba(13,37,66,0.16)] overflow-hidden">
            <button
              type="button"
              onClick={() => setLegendExpanded((v) => !v)}
              className="w-full px-3 py-1.5 bg-[#FFFBE0] border-b border-[#0D2542]/15 flex items-center justify-between gap-2 text-[10.5px] font-extrabold text-[#0D2542] cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                {isLoadingViewportPlanning ? (
                  <Loader2 className="w-3 h-3 animate-spin text-[#0284C7]" />
                ) : viewportPlanning?.has_official_coverage ? (
                  <span className="w-2 h-2 rounded-full bg-[#059669]" />
                ) : (
                  <span className="w-2 h-2 rounded-full bg-[#D97706]" />
                )}
                {viewportPlanning?.has_official_coverage
                  ? `QH CHÍNH THỨC (${planningOpacity}%)`
                  : "QUY HOẠCH CHUẨN (KHÔNG CHẾ)"}
                {viewportPlanning && viewportPlanning.zone_count > 0 && (
                  <span className="font-mono text-[9.5px] text-[#059669]">· {viewportPlanning.zone_count} ô NN</span>
                )}
              </span>
              {legendExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>

            {legendExpanded && (
              <div className="p-2.5 space-y-2">
                {/* Inline Planning Opacity Slider + Road-On-Top Quick Toggle */}
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    aria-label="Độ rõ lớp quy hoạch"
                    min={0}
                    max={100}
                    value={showPlanningLayer ? planningOpacity : 0}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (v > 0 && !showPlanningLayer) setShowPlanningLayer(true);
                      setPlanningOpacity(v);
                    }}
                    className="flex-1 h-1.5 accent-[#0D2542] cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRoadOverlay(!showRoadOverlay)}
                    title="Giữ đường đi và tên đường nổi sắc nét trên màu quy hoạch"
                    className={`px-2 py-0.5 rounded-full text-[9.5px] font-extrabold border cursor-pointer shrink-0 ${
                      showRoadOverlay
                        ? "bg-[#0D2542] text-[#FFF6BC] border-[#0D2542]"
                        : "bg-white text-[#475569] border-[#B8DCF4]"
                    }`}
                  >
                    Đường nổi
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowStreetLabels(!showStreetLabels)}
                    title="Hiển thị nhãn tên đường tiếng Việt sắc nét dọc theo mọi tuyến đường & hẻm"
                    className={`px-2 py-0.5 rounded-full text-[9.5px] font-extrabold border cursor-pointer shrink-0 ${
                      showStreetLabels
                        ? "bg-[#6CB7EC] text-[#0D2542] border-[#0D2542]"
                        : "bg-white text-[#475569] border-[#B8DCF4]"
                    }`}
                  >
                    Tên đường
                    {microExplore?.counts?.named_streets
                      ? ` (${microExplore.counts.named_streets})`
                      : microExplore?.counts?.streets
                        ? ` (${microExplore.counts.streets})`
                        : ""}
                  </button>
                </div>

                {/* Strict Zero-Hallucination Official Coverage Banner */}
                {viewportPlanning?.official_raster_overlay ? (
                  <div className="rounded-lg bg-emerald-50 border border-emerald-300 px-2 py-1 text-[10px] font-bold text-[#065F46] leading-snug">
                    ✓ Đang phủ bản đồ chính thức: {viewportPlanning.official_raster_overlay.source_agency}
                  </div>
                ) : viewportPlanning && !viewportPlanning.has_official_coverage ? (
                  <div className="rounded-lg bg-amber-50 border border-amber-300 px-2 py-1 text-[10px] font-semibold text-[#92400E] leading-snug">
                    Chưa có API quy hoạch gốc Nhà nước tại vùng này — hệ thống không tô màu giả.{" "}
                    <a
                      href={viewportPlanning.official_portal_url || selectedProvince.official_portal_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline font-extrabold text-[#0D2542]"
                    >
                      Mở Cổng {selectedProvince.short_name}
                    </a>
                  </div>
                ) : null}

                {/* Live Thông tư 08/2024 Swatches */}
                <div className="flex flex-wrap gap-1">
                  {quickLegendItems.map((item) => (
                    <button
                      key={item.land_code}
                      type="button"
                      onClick={() => {
                        const spec = LAND_USE_BY_CODE[item.land_code];
                        if (spec) setSelectedLandCode(spec);
                      }}
                      title={`${item.land_code}: ${item.name_vi}`}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-[#0D2542]/25 bg-[#F8FCFF] hover:bg-[#FFFBE0] text-[10px] cursor-pointer"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-xs border border-black/25 shrink-0"
                        style={{ backgroundColor: item.hex_color }}
                      />
                      <span className="font-mono font-extrabold text-[#0D2542]">{item.land_code}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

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
