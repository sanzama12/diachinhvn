"use client";

import React, { useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  History,
  Loader2,
  MapPin,
  Radar,
  Route,
  Scale,
  ScanLine,
  Search,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Star,
  Trash2,
  Zap,
} from "lucide-react";

import {
  DisclaimerBanner,
  LockedFeatureCard,
  NoOfficialSourceCard,
  ProvenanceCard,
} from "@/views/shared/PrimitivesView";
import { diachinhApi } from "@/controllers/api.controller";
import { LAND_USE_TT08 } from "@/models/land-use.model";
import { formatMeridianDMS } from "@/models/province.model";
import { formatVnd } from "@/controllers/gis-math.controller";
import { useAuthStore } from "@/models/auth.store";
import { useMapStore } from "@/models/map.store";
import type {
  DecodedLandUseDetail,
  HistoryPlaceType,
  LocationHistoryRecord,
  MicroFootprintItem,
  MicroStreetItem,
  ZoningPolygonRecord,
} from "@/models/domain.model";

function foldVi(s: string): string {
  return s
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function formatHistoryTime(iso: string): string {
  try {
    const dt = new Date(iso);
    return dt.toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
    });
  } catch {
    return iso.slice(0, 16);
  }
}

const PLACE_TYPE_LABELS: Record<string, string> = {
  PROVINCE: "Tỉnh/TP 2025",
  WARD_2025: "Phường/Xã 2025",
  DISTRICT: "Quận/Huyện",
  STREET: "Tuyến đường",
  FOOTPRINT: "Lô / Công trình",
  POINT: "Điểm bản đồ",
  PARCEL: "Thửa VN-2000",
  LOCATION: "Địa điểm",
};

export function ParcelInspector({ zoningPolygons }: { zoningPolygons: ZoningPolygonRecord[] }) {
  const qc = useQueryClient();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const {
    inspectorTab,
    setInspectorTab,
    selectedProvince,
    selectProvince,
    mapCenter,
    locatedLocality,
    jumpToHistoryItem,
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
    sendContextToLegal,
    setActiveTab,
    triggerFlyTo,
  } = useMapStore();

  const [exploreListMode, setExploreListMode] = useState<"streets" | "footprints">("streets");
  const [filterText, setFilterText] = useState("");
  const [symbolQuery, setSymbolQuery] = useState("");
  const [historyFilter, setHistoryFilter] = useState("");
  const [historyPinnedOnly, setHistoryPinnedOnly] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const canPlanning = hasPermission("perm_planning_map");
  const canStatePrice = hasPermission("perm_state_price");

  // Active target on the map for Live Dual-Price Benchmark (Seller Average vs Official State Price)
  const activePriceTarget = useMemo(() => {
    if (selectedFootprint) {
      return {
        label: selectedFootprint.nearest_street_name || selectedFootprint.label,
        q: selectedFootprint.nearest_street_name || undefined,
        lat: selectedFootprint.polylabel_wgs84[1],
        lng: selectedFootprint.polylabel_wgs84[0],
        provinceCode: selectedProvince.province_code,
      };
    }
    if (selectedStreet) {
      return {
        label: selectedStreet.name,
        q: selectedStreet.is_named === false ? undefined : selectedStreet.name,
        lat: selectedStreet.center_lat,
        lng: selectedStreet.center_lng,
        provinceCode: selectedProvince.province_code,
      };
    }
    if (inspectedPoint) {
      return {
        label:
          inspectedPoint.address.road ||
          inspectedPoint.address.ward_or_suburb ||
          inspectedPoint.province_name,
        q: inspectedPoint.address.road || inspectedPoint.address.ward_or_suburb || undefined,
        lat: inspectedPoint.wgs84.lat,
        lng: inspectedPoint.wgs84.lng,
        provinceCode: inspectedPoint.province_code,
      };
    }
    if (locatedLocality) {
      return {
        label: locatedLocality.queryLabel,
        q: locatedLocality.queryLabel.split("·")[0]?.trim() || undefined,
        lat: locatedLocality.lat,
        lng: locatedLocality.lng,
        provinceCode: locatedLocality.resolved_province_code || selectedProvince.province_code,
      };
    }
    return null;
  }, [selectedFootprint, selectedStreet, inspectedPoint, locatedLocality, selectedProvince.province_code]);

  const { data: livePriceBenchmark, isLoading: loadingLiveBenchmark } = useQuery({
    queryKey: [
      "inspector-price-benchmark",
      activePriceTarget?.provinceCode,
      activePriceTarget?.q || "",
      activePriceTarget ? activePriceTarget.lat.toFixed(3) : "",
      activePriceTarget ? activePriceTarget.lng.toFixed(3) : "",
    ],
    queryFn: () =>
      diachinhApi.getAreaPriceBenchmark({
        province_code: activePriceTarget!.provinceCode,
        q: activePriceTarget!.q,
        lat: activePriceTarget!.lat,
        lng: activePriceTarget!.lng,
        radius_km: 2.5,
      }),
    enabled: Boolean(canStatePrice && activePriceTarget && inspectorTab === "detail"),
    staleTime: 1000 * 60 * 5,
    placeholderData: keepPreviousData,
  });

  const { data: historyItems = [], isLoading: loadingHistory } = useQuery({
    queryKey: ["location-history"],
    queryFn: () => diachinhApi.listLocationHistory({ limit: 80 }),
    staleTime: 1000 * 60,
    placeholderData: keepPreviousData,
  });

  const pinMut = useMutation({
    mutationFn: ({ id, isPinned }: { id: string; isPinned: boolean }) =>
      diachinhApi.updateLocationHistory(id, { is_pinned: isPinned }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["location-history"] }),
  });

  const noteMut = useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) =>
      diachinhApi.updateLocationHistory(id, { note }),
    onSuccess: () => {
      setEditingNoteId(null);
      qc.invalidateQueries({ queryKey: ["location-history"] });
    },
  });

  const deleteHistoryMut = useMutation({
    mutationFn: (id: string) => diachinhApi.deleteLocationHistory(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["location-history"] }),
  });

  const clearHistoryMut = useMutation({
    mutationFn: () => diachinhApi.clearLocationHistory(false),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["location-history"] }),
  });

  const filteredHistory = useMemo(() => {
    const q = foldVi(historyFilter.trim());
    return historyItems.filter((it) => {
      if (historyPinnedOnly && !it.is_pinned) return false;
      if (!q) return true;
      return foldVi(
        `${it.place_title} ${it.place_subtitle || ""} ${it.province_name} ${it.note || ""} ${it.planning_land_code || ""}`
      ).includes(q);
    });
  }, [historyItems, historyFilter, historyPinnedOnly]);

  function firePlanningCheck(lat: number, lng: number, provinceCode?: string) {
    if (!canPlanning) return;
    setIsCheckingPlanning(true);
    diachinhApi
      .fastPlanningLookup(lat, lng, provinceCode || selectedProvince.province_code)
      .then((res) => setFastPlanningResult(res))
      .catch(() => {})
      .finally(() => setIsCheckingPlanning(false));
  }

  async function saveSpotToHistory(params: {
    key: string;
    provinceCode?: string;
    provinceName?: string;
    title: string;
    subtitle?: string | null;
    placeType: HistoryPlaceType;
    lat: number;
    lng: number;
    zoom: number;
    bbox?: [number, number, number, number] | null;
    boundaryGeoJson?: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
    vnX?: number | null;
    vnY?: number | null;
    meridian?: number | null;
    isPinned?: boolean;
  }) {
    await diachinhApi.saveLocationHistory({
      province_code: params.provinceCode || selectedProvince.province_code,
      province_name: params.provinceName || selectedProvince.name_vi,
      place_title: params.title,
      place_subtitle: params.subtitle ?? null,
      place_type: params.placeType,
      lat: params.lat,
      lng: params.lng,
      zoom: params.zoom,
      bbox: params.bbox ?? null,
      boundary_geojson: params.boundaryGeoJson ?? null,
      vn2000_x: params.vnX ?? null,
      vn2000_y: params.vnY ?? null,
      central_meridian_deg: params.meridian ?? selectedProvince.central_meridian_deg,
      planning_alert_level: fastPlanningResult?.alert_level ?? null,
      planning_land_code: fastPlanningResult?.primary_zone?.land_use.land_code ?? null,
      is_pinned: Boolean(params.isPinned),
    });
    qc.invalidateQueries({ queryKey: ["location-history"] });
    if (params.isPinned) {
      setSavedFeedback(params.key);
      setTimeout(() => setSavedFeedback(null), 1800);
    }
  }

  function handlePickStreet(st: MicroStreetItem) {
    setSelectedStreet(st);
    firePlanningCheck(st.center_lat, st.center_lng, selectedProvince.province_code);
    void saveSpotToHistory({
      key: st.street_id,
      title: st.name,
      subtitle: `${st.road_class_vi} · Rộng ~${st.estimated_width_m}m · ${selectedProvince.short_name}`,
      placeType: "STREET",
      lat: st.center_lat,
      lng: st.center_lng,
      zoom: 17,
      bbox: st.bbox ?? null,
      vnX: st.vn2000_center.x_northing,
      vnY: st.vn2000_center.y_easting,
      meridian: st.vn2000_center.central_meridian_deg,
    });
  }

  function handlePickFootprint(fp: MicroFootprintItem) {
    setSelectedFootprint(fp);
    firePlanningCheck(fp.polylabel_wgs84[1], fp.polylabel_wgs84[0], selectedProvince.province_code);
    void saveSpotToHistory({
      key: fp.footprint_id,
      title: fp.label,
      subtitle: `${fp.area_sqm} m² · ${fp.auto_vt_position.tier}${fp.nearest_street_name ? ` · ${fp.nearest_street_name}` : ""}`,
      placeType: "FOOTPRINT",
      lat: fp.polylabel_wgs84[1],
      lng: fp.polylabel_wgs84[0],
      zoom: 19,
      vnX: fp.vn2000_center.x_northing,
      vnY: fp.vn2000_center.y_easting,
      meridian: fp.vn2000_center.central_meridian_deg,
    });
  }

  function handleRevisitHistory(item: LocationHistoryRecord) {
    jumpToHistoryItem(item);
    firePlanningCheck(item.lat, item.lng, item.province_code);
  }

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
    <div className="flex flex-col h-full min-h-0 bg-[#F7FBFF]">
      {/* Soft Light Cabin 4-Tab Switcher (Đường & Lô | Chi tiết | Quy hoạch | Lịch sử) */}
      <div className="shrink-0 px-2.5 py-2.5 bg-[#E7F5FE] border-b-[1.5px] border-[#0D2542]">
        <div className="grid grid-cols-4 gap-0.5 p-1 rounded-full bg-white border-[1.5px] border-[#0D2542]">
          <button
            type="button"
            onClick={() => setInspectorTab("explore")}
            className={`h-[32px] rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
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
            className={`h-[32px] rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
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
            className={`relative h-[32px] rounded-full text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center justify-center gap-1 ${
              inspectorTab === "planning"
                ? "bg-[#0D2542] text-[#FFF6BC]"
                : "text-[#0D2542] hover:bg-[#EFF8FF]"
            }`}
          >
            <span>Quy hoạch</span>
            {fastPlanningResult && (
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  fastPlanningResult.alert_level === "ACQUISITION_RISK_ALERT"
                    ? "bg-red-500 animate-pulse"
                    : fastPlanningResult.alert_level === "UNPUBLISHED_ALERT"
                      ? "bg-amber-400 animate-pulse"
                      : "bg-emerald-400"
                }`}
              />
            )}
          </button>
          <button
            type="button"
            onClick={() => setInspectorTab("history")}
            className={`h-[32px] rounded-full text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center justify-center gap-1 ${
              inspectorTab === "history"
                ? "bg-[#0D2542] text-[#FFF6BC]"
                : "text-[#0D2542] hover:bg-[#EFF8FF]"
            }`}
          >
            <span>Lịch sử</span>
            {historyItems.length > 0 && (
              <span
                className={`px-1 rounded-full text-[9.5px] font-mono tabular-data ${
                  inspectorTab === "history" ? "bg-[#FFF6BC] text-[#0D2542]" : "bg-[#E7F5FE] text-[#0D2542]"
                }`}
              >
                {historyItems.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Single Clean Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 pt-3.5 pb-6 space-y-3.5">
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
                  Tên đường &amp; hẻm <strong className="text-[#0D2542]">tự động hiển thị trực tiếp trên bản đồ</strong> khi phóng to (Z15+), hoặc bấm quét lại vùng đang xem bất cứ lúc nào.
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
                            onClick={() => handlePickStreet(st)}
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
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#475569] tabular-data font-mono">
                              <span>
                                {st.width_source === "OSM_MEASURED"
                                  ? `Rộng ${st.measured_width_m}m (Đo)`
                                  : `Rộng ~${st.estimated_width_m}m`}
                              </span>
                              <span>Dài {st.total_length_m}m</span>
                              {st.lanes ? <span className="font-sans text-[#0D2542]">{st.lanes} làn</span> : null}
                              {st.intersections && st.intersections.length > 0 && (
                                <span className="font-sans text-[#0284C7] font-semibold">
                                  {st.intersections.length} giao lộ
                                </span>
                              )}
                              {st.address_points && st.address_points.length > 0 && (
                                <span className="font-sans text-[#7C3AED] font-semibold">
                                  {st.address_points.length} địa chỉ
                                </span>
                              )}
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
                            onClick={() => handlePickFootprint(fp)}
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

            {/* A. Selected Micro-Footprint (Individual Lot / Building with Frontage, Depth, Facing Direction & Edge Rulers!) */}
            {selectedFootprint && (
              <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-white p-4 space-y-3 shadow-[0_3px_0_rgba(13,37,66,0.12)]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#E0F2FE] text-[#0369A1] text-[10px] font-bold">
                        {selectedFootprint.auto_vt_position.tier} · {selectedFootprint.auto_vt_position.label_vi}
                      </span>
                      {selectedFootprint.building_type_vi && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#FFFBE0] border border-[#0D2542]/25 text-[#0D2542] text-[10px] font-bold">
                          {selectedFootprint.building_type_vi}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-extrabold text-[#0D2542] mt-1.5">{selectedFootprint.label}</h3>
                    {selectedFootprint.nearest_street_name && (
                      <p className="text-[11px] text-[#475569] mt-0.5">
                        Bám đường: <strong className="text-[#0D2542]">{selectedFootprint.nearest_street_name}</strong>{" "}
                        (cách tim đường{" "}
                        <strong className="font-mono text-[#0284C7]">{selectedFootprint.distance_to_street_m ?? "?"} m</strong>)
                      </p>
                    )}
                    {selectedFootprint.facing_direction_vi && (
                      <p className="text-[11px] text-[#0D2542] mt-0.5 font-semibold">
                        Hướng mặt tiền: <span className="text-[#0284C7] font-extrabold">{selectedFootprint.facing_direction_vi}</span>{" "}
                        <span className="font-mono text-[10px] text-[#64748B]">
                          (góc phương vị {selectedFootprint.facing_azimuth_deg}°)
                        </span>
                      </p>
                    )}
                  </div>
                </div>

                {/* 4-Metric Precision Lot Geometry Grid */}
                <div className="grid grid-cols-2 gap-2 tabular-data">
                  <div className="rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] p-2.5">
                    <div className="text-[10px] text-[#475569]">Diện tích sàn / lô</div>
                    <div className="text-xs font-extrabold text-[#0D2542] font-mono">{selectedFootprint.area_sqm} m²</div>
                  </div>
                  <div className="rounded-xl bg-[#FFFBE0] border border-[#0D2542]/30 p-2.5">
                    <div className="text-[10px] text-[#475569]">Cạnh mặt tiền (MT)</div>
                    <div className="text-xs font-extrabold text-[#0D2542] font-mono">
                      {selectedFootprint.frontage_width_m ? `${selectedFootprint.frontage_width_m.toFixed(2)} m` : "—"}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] p-2.5">
                    <div className="text-[10px] text-[#475569]">Chiều sâu thực tế</div>
                    <div className="text-xs font-extrabold text-[#0D2542] font-mono">
                      {selectedFootprint.depth_m ? `${selectedFootprint.depth_m.toFixed(2)} m` : "—"}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] p-2.5">
                    <div className="text-[10px] text-[#475569]">Chu vi / Quy mô</div>
                    <div className="text-xs font-extrabold text-[#0D2542] font-mono">
                      {selectedFootprint.perimeter_m} m
                      {selectedFootprint.levels ? ` · ${selectedFootprint.levels} tầng` : ""}
                    </div>
                  </div>
                </div>

                {/* Per-Edge Breakdown (matched 1:1 with edge labels drawn on map!) */}
                {selectedFootprint.edge_details && selectedFootprint.edge_details.length > 0 ? (
                  <div className="rounded-xl border border-[#BAE6FD] bg-[#F8FCFF] p-2.5 space-y-1.5">
                    <div className="text-[10.5px] font-extrabold text-[#0D2542]">
                      Kích thước từng cạnh (đang hiển thị trực tiếp trên bản đồ):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedFootprint.edge_details.map((ed) => (
                        <span
                          key={ed.edge_index}
                          className={`px-2 py-0.5 rounded-md font-mono text-[10.5px] tabular-data border ${
                            ed.is_frontage
                              ? "bg-[#FFF6BC] border-[#0D2542] text-[#0D2542] font-extrabold"
                              : "bg-white border-[#BAE6FD] text-[#334155] font-semibold"
                          }`}
                        >
                          {ed.is_frontage ? "★ MT " : `C${ed.from_v}-${ed.to_v}: `}
                          {ed.length_m.toFixed(2)}m
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-[#334155]">
                    <span className="font-semibold text-[#0C4A6E]">Kích thước các cạnh (m): </span>
                    <span className="font-mono tabular-data">{selectedFootprint.edges_m.join(" × ")} m</span>
                  </div>
                )}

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

                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => sendFootprintToDigitizer(selectedFootprint)}
                    className="w-full h-[38px] rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ScanLine className="w-4 h-4" />
                    Đưa tọa độ này sang Công cụ Định vị VN-2000
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      sendContextToLegal({
                        province_code: selectedProvince.province_code,
                        initial_mode: "due_diligence",
                        area_sqm: selectedFootprint.area_sqm,
                        lat: selectedFootprint.polylabel_wgs84[1],
                        lng: selectedFootprint.polylabel_wgs84[0],
                        state_residential_price_vnd_sqm:
                          selectedFootprint.matched_state_price?.vt1_vnd_sqm ??
                          livePriceBenchmark?.official_state_price.avg_vt1_vnd_sqm ??
                          null,
                        location_label: selectedFootprint.nearest_street_name || selectedFootprint.label,
                      })
                    }
                    className="w-full h-[38px] rounded-xl bg-[#FEF2F2] hover:bg-red-100 border-[1.5px] border-[#DC2626] text-[#991B1B] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Siren className="w-4 h-4 text-[#DC2626]" />
                    Quét Tranh chấp, Thuế má &amp; Bẫy giá lô này →
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      sendContextToLegal({
                        province_code: selectedProvince.province_code,
                        initial_mode: "cost_calculator",
                        procedure_type: "CONVERT_TO_RESIDENTIAL",
                        zoning_land_code: fastPlanningResult?.primary_zone?.land_use.land_code || "UNSYNCED",
                        area_sqm: selectedFootprint.area_sqm,
                        frontage_width_m: selectedFootprint.frontage_width_m ?? null,
                        state_residential_price_vnd_sqm:
                          selectedFootprint.matched_state_price?.vt1_vnd_sqm ??
                          livePriceBenchmark?.official_state_price.avg_vt1_vnd_sqm ??
                          null,
                        has_vn2000_survey_map: true,
                        location_label: `${selectedFootprint.label}${
                          selectedFootprint.nearest_street_name ? ` · ${selectedFootprint.nearest_street_name}` : ""
                        }`,
                      })
                    }
                    className="w-full h-[38px] rounded-xl bg-[#FFF6BC] hover:bg-[#FCEB8A] border-[1.5px] border-[#0D2542] text-[#0D2542] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Scale className="w-4 h-4 text-[#0284C7]" />
                    Tính Phí Sổ đỏ, Lên Thổ Cư &amp; Rủi ro lô này →
                  </button>
                </div>
              </div>
            )}

            {/* B. Hyper-Detailed Selected Street Card (Real OSM Specs, Endpoints, Intersections, Alleys & House Numbers!) */}
            {selectedStreet && !selectedFootprint && (
              <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-white p-4 space-y-3 shadow-[0_3px_0_rgba(13,37,66,0.12)]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#E0F2FE] text-[#0369A1] text-[10px] font-bold">
                        {selectedStreet.road_class_vi}
                      </span>
                      {selectedStreet.route_ref && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#FFF6BC] border border-[#0D2542] text-[#0D2542] font-mono text-[10px] font-extrabold">
                          {selectedStreet.route_ref}
                        </span>
                      )}
                      {selectedStreet.is_bridge && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9.5px] font-bold">Cầu</span>
                      )}
                      {selectedStreet.is_tunnel && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 text-[9.5px] font-bold">Hầm</span>
                      )}
                    </div>
                    <h3 className="text-base font-extrabold text-[#0D2542] mt-1">{selectedStreet.name}</h3>
                    {(selectedStreet.old_name || selectedStreet.alt_name) && (
                      <div className="text-[10.5px] text-[#475569]">
                        {selectedStreet.old_name ? `Tên cũ: ${selectedStreet.old_name}` : ""}
                        {selectedStreet.old_name && selectedStreet.alt_name ? " · " : ""}
                        {selectedStreet.alt_name ? `Tên gọi khác: ${selectedStreet.alt_name}` : ""}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      saveSpotToHistory({
                        key: selectedStreet.street_id,
                        title: selectedStreet.name,
                        subtitle: `${selectedStreet.road_class_vi} · ${selectedProvince.name_vi}`,
                        placeType: "STREET",
                        lat: selectedStreet.center_lat,
                        lng: selectedStreet.center_lng,
                        zoom: 17,
                        bbox: selectedStreet.bbox ?? null,
                        vnX: selectedStreet.vn2000_center.x_northing,
                        vnY: selectedStreet.vn2000_center.y_easting,
                        meridian: selectedStreet.vn2000_center.central_meridian_deg,
                        isPinned: true,
                      })
                    }
                    className="shrink-0 h-[30px] px-2.5 rounded-full bg-[#FFF6BC] hover:bg-[#FCEB8A] border border-[#0D2542] text-[10.5px] font-extrabold text-[#0D2542] inline-flex items-center gap-1 cursor-pointer"
                  >
                    {savedFeedback === selectedStreet.street_id ? (
                      <>
                        <BookmarkCheck className="w-3.5 h-3.5 text-[#059669]" /> Đã ghim
                      </>
                    ) : (
                      <>
                        <Bookmark className="w-3.5 h-3.5" /> Ghim lưu
                      </>
                    )}
                  </button>
                </div>

                {/* Real Physical Road Specifications (Zero Fabrication — transparently labels OSM measured vs unknown) */}
                <div className="grid grid-cols-2 gap-2 tabular-data text-xs">
                  <div className="rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] p-2.5">
                    <div className="text-[10px] text-[#475569]">
                      {selectedStreet.width_source === "OSM_MEASURED"
                        ? "Bề rộng (Đo thực tế OSM)"
                        : "Bề rộng (Ước lượng cấp đường)"}
                    </div>
                    <div className="font-extrabold text-[#0D2542] font-mono">
                      {selectedStreet.width_source === "OSM_MEASURED"
                        ? `${selectedStreet.measured_width_m} m`
                        : `~${selectedStreet.estimated_width_m} m`}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] p-2.5">
                    <div className="text-[10px] text-[#475569]">Chiều dài đoạn quét</div>
                    <div className="font-extrabold text-[#0D2542] font-mono">
                      {selectedStreet.total_length_m} m
                      {selectedStreet.segment_count && selectedStreet.segment_count > 1
                        ? ` (${selectedStreet.segment_count} đoạn)`
                        : ""}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F8FCFF] border border-[#E0F2FE] p-2">
                    <div className="text-[10px] text-[#64748B]">Mặt đường &amp; Làn xe</div>
                    <div className="text-[11px] font-bold text-[#0D2542]">
                      {selectedStreet.surface_vi || "Chưa có dữ liệu"}
                      {selectedStreet.lanes ? ` · ${selectedStreet.lanes} làn` : ""}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F8FCFF] border border-[#E0F2FE] p-2">
                    <div className="text-[10px] text-[#64748B]">Lưu thông &amp; Hạ tầng</div>
                    <div className="text-[11px] font-bold text-[#0D2542]">
                      {selectedStreet.oneway_vi || "Chưa ghi nhận"}
                      {selectedStreet.maxspeed ? ` · ${selectedStreet.maxspeed}` : ""}
                      {selectedStreet.sidewalk_vi ? ` · ${selectedStreet.sidewalk_vi}` : ""}
                      {selectedStreet.lit === true ? " · Có đèn" : ""}
                    </div>
                  </div>
                </div>

                {/* Exact VN-2000 Start -> Center -> End Coordinates */}
                <div className="rounded-xl bg-[#F8FCFF] border border-[#BAE6FD] p-3 text-[11px] font-mono tabular-data space-y-1">
                  <div className="flex items-center justify-between">
                    <strong className="text-[#0D2542] font-sans">
                      Tọa độ tuyến VN-2000 ({selectedStreet.vn2000_center.central_meridian_deg}°)
                    </strong>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          `${selectedStreet.vn2000_center.x_northing.toFixed(2)} ${selectedStreet.vn2000_center.y_easting.toFixed(2)}`,
                          "st-vn"
                        )
                      }
                      className="inline-flex items-center gap-1 text-[10px] font-sans font-bold text-[#0284C7] hover:underline cursor-pointer"
                    >
                      {copiedKey === "st-vn" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedKey === "st-vn" ? "Đã chép" : "Chép tâm"}
                    </button>
                  </div>
                  {selectedStreet.start_vn2000 && (
                    <div className="text-[10.5px] text-[#059669]">
                      ● Đầu: X {selectedStreet.start_vn2000.x_northing} · Y {selectedStreet.start_vn2000.y_easting}
                    </div>
                  )}
                  <div className="text-[#0D2542] font-bold">
                    ◆ Giữa: X {selectedStreet.vn2000_center.x_northing} · Y {selectedStreet.vn2000_center.y_easting}
                  </div>
                  {selectedStreet.end_vn2000 && (
                    <div className="text-[10.5px] text-[#DC2626]">
                      ● Cuối: X {selectedStreet.end_vn2000.x_northing} · Y {selectedStreet.end_vn2000.y_easting}
                    </div>
                  )}
                  <div className="text-[10px] text-[#64748B]">
                    WGS-84 tâm: {selectedStreet.center_lat}, {selectedStreet.center_lng}
                    {typeof selectedStreet.lot_count === "number" && selectedStreet.lot_count > 0
                      ? ` · ${selectedStreet.lot_count} công trình bám mặt đường`
                      : ""}
                  </div>
                </div>

                {/* Exact Real Intersections (Ngã tư / Đường cắt ngang) */}
                {selectedStreet.intersections && selectedStreet.intersections.length > 0 && (
                  <div className="rounded-xl border border-[#BAE6FD] bg-white p-2.5 space-y-1.5">
                    <div className="text-[11px] font-extrabold text-[#0D2542]">
                      Giao lộ / Đường cắt ngang ({selectedStreet.intersections.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedStreet.intersections.map((ix) => (
                        <button
                          key={`${ix.street_id}-${ix.lat}`}
                          type="button"
                          onClick={() => {
                            triggerFlyTo(ix.lng, ix.lat, 19, null);
                            firePlanningCheck(ix.lat, ix.lng, selectedProvince.province_code);
                          }}
                          title={`Phóng tới ngã giao với ${ix.street_name} (VN-2000: ${ix.vn2000_x}, ${ix.vn2000_y})`}
                          className="px-2 py-1 rounded-full bg-[#EFF8FF] hover:bg-[#FFF6BC] border border-[#0D2542]/25 text-[10.5px] font-bold text-[#0D2542] cursor-pointer transition-colors"
                        >
                          ✕ {ix.street_name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Connected Alleys (Hẻm / Ngõ rẽ trực tiếp từ tuyến đường này) */}
                {selectedStreet.connected_alleys && selectedStreet.connected_alleys.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-[#FFFDF2] p-2.5 space-y-1.5">
                    <div className="text-[11px] font-extrabold text-[#0D2542]">
                      Hẻm / Ngõ rẽ từ đường này ({selectedStreet.connected_alleys.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedStreet.connected_alleys.map((al) => (
                        <button
                          key={al.street_id}
                          type="button"
                          onClick={() => {
                            const found = microExplore?.streets?.find((s) => s.street_id === al.street_id);
                            if (found) handlePickStreet(found);
                            else triggerFlyTo(al.lng, al.lat, 19, null);
                          }}
                          className="px-2 py-0.5 rounded-full bg-white hover:bg-[#FFF6BC] border border-amber-300 text-[10.5px] font-semibold text-[#78350F] cursor-pointer"
                        >
                          ↳ {al.name} (~{al.estimated_width_m}m)
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Real House Numbers & POIs Along This Exact Street! */}
                {selectedStreet.address_points && selectedStreet.address_points.length > 0 && (
                  <div className="rounded-xl border border-[#BAE6FD] bg-white overflow-hidden">
                    <div className="px-3 py-1.5 bg-[#EFF8FF] border-b border-[#BAE6FD] text-[11px] font-extrabold text-[#0D2542]">
                      Số nhà &amp; Công trình bám đường này ({selectedStreet.address_points.length})
                    </div>
                    <div className="max-h-[190px] overflow-y-auto divide-y divide-[#EBF5FB]">
                      {selectedStreet.address_points.map((ap) => (
                        <button
                          key={ap.id}
                          type="button"
                          onClick={() => {
                            triggerFlyTo(ap.lng, ap.lat, 20, null);
                            firePlanningCheck(ap.lat, ap.lng, selectedProvince.province_code);
                          }}
                          className="w-full px-3 py-2 text-left hover:bg-[#FFFBE0] flex items-center justify-between gap-2 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-[11.5px] font-bold text-[#0D2542] truncate">
                              {ap.house_number ? `Số ${ap.house_number}` : ""}
                              {ap.house_number && ap.name ? " · " : ""}
                              {ap.name || (ap.house_number ? selectedStreet.name : "Điểm địa chỉ")}
                            </div>
                            <div className="text-[10px] text-[#64748B] font-mono tabular-data">
                              {ap.category_vi} · X {ap.vn2000_x} · Y {ap.vn2000_y}
                            </div>
                          </div>
                          <span className="shrink-0 text-[10px] font-bold text-[#0284C7]">Z20 →</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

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

                <button
                  type="button"
                  onClick={() =>
                    sendContextToLegal({
                      province_code: selectedProvince.province_code,
                      procedure_type: "TRANSFER_BUY_SELL",
                      zoning_land_code: fastPlanningResult?.primary_zone?.land_use.land_code || "UNSYNCED",
                      area_sqm: 100,
                      state_residential_price_vnd_sqm:
                        selectedStreet.matched_state_price?.vt1_vnd_sqm ??
                        livePriceBenchmark?.official_state_price.avg_vt1_vnd_sqm ??
                        null,
                      location_label: `${selectedStreet.name} (${selectedProvince.name_vi})`,
                    })
                  }
                  className="w-full h-[38px] rounded-xl bg-[#FFF6BC] hover:bg-[#FCEB8A] border-[1.5px] border-[#0D2542] text-[#0D2542] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Scale className="w-4 h-4 text-[#0284C7]" />
                  Tính Phí Sổ đỏ, Lên Thổ Cư &amp; Rủi ro tuyến này →
                </button>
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
                  <button
                    type="button"
                    onClick={() =>
                      saveSpotToHistory({
                        key: `pt-${inspectedPoint.wgs84.lat}`,
                        provinceCode: inspectedPoint.province_code,
                        provinceName: inspectedPoint.province_name,
                        title:
                          inspectedPoint.address.road ||
                          inspectedPoint.address.ward_or_suburb ||
                          `Điểm ${inspectedPoint.province_name}`,
                        subtitle: inspectedPoint.address.display_name,
                        placeType: "POINT",
                        lat: inspectedPoint.wgs84.lat,
                        lng: inspectedPoint.wgs84.lng,
                        zoom: 17,
                        vnX: inspectedPoint.vn2000.x_northing,
                        vnY: inspectedPoint.vn2000.y_easting,
                        meridian: inspectedPoint.vn2000.central_meridian_deg,
                        isPinned: true,
                      })
                    }
                    className="shrink-0 h-[30px] px-2.5 rounded-full bg-[#FFF6BC] hover:bg-[#FCEB8A] border border-[#0D2542] text-[10.5px] font-extrabold text-[#0D2542] inline-flex items-center gap-1 cursor-pointer"
                  >
                    {savedFeedback === `pt-${inspectedPoint.wgs84.lat}` ? (
                      <>
                        <BookmarkCheck className="w-3.5 h-3.5 text-[#059669]" /> Đã ghim
                      </>
                    ) : (
                      <>
                        <Bookmark className="w-3.5 h-3.5" /> Ghim lưu
                      </>
                    )}
                  </button>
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

                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => scanAt(inspectedPoint.wgs84.lat, inspectedPoint.wgs84.lng)}
                    disabled={isScanningMicro}
                    className="w-full h-[38px] rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Radar className="w-4 h-4" />
                    Quét tất cả Đường &amp; Lô quanh điểm này
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      sendContextToLegal({
                        province_code: inspectedPoint.province_code,
                        procedure_type: "CONVERT_TO_RESIDENTIAL",
                        zoning_land_code: fastPlanningResult?.primary_zone?.land_use.land_code || "UNSYNCED",
                        area_sqm: 100,
                        state_residential_price_vnd_sqm:
                          inspectedPoint.matched_state_price?.vt1_vnd_sqm ??
                          livePriceBenchmark?.official_state_price.avg_vt1_vnd_sqm ??
                          null,
                        location_label:
                          inspectedPoint.address.road ||
                          inspectedPoint.address.ward_or_suburb ||
                          inspectedPoint.province_name,
                      })
                    }
                    className="w-full h-[38px] rounded-xl bg-[#FFF6BC] hover:bg-[#FCEB8A] border-[1.5px] border-[#0D2542] text-[#0D2542] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Scale className="w-4 h-4 text-[#0284C7]" />
                    Kiểm tra Pháp lý, Lên Thổ Cư &amp; Rủi ro vị trí này →
                  </button>
                </div>
              </div>
            )}

            {/* C2. Located 2025 Ward / Landmark Card */}
            {locatedLocality && !selectedFootprint && !selectedStreet && !inspectedPoint && (
              <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-white p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#FFF6BC] border border-[#0D2542]/40 text-[#0D2542] text-[10px] font-extrabold">
                      {locatedLocality.boundary_geojson ? "Ranh giới 2025 đã vẽ lên bản đồ" : "Đã định vị tọa độ"}
                    </span>
                    <h3 className="text-sm font-extrabold text-[#0D2542] mt-1">{locatedLocality.queryLabel}</h3>
                    <p className="text-[11px] text-[#475569] leading-snug mt-0.5">{locatedLocality.display_name}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      saveSpotToHistory({
                        key: `loc-${locatedLocality.lat}`,
                        provinceCode: locatedLocality.resolved_province_code || selectedProvince.province_code,
                        provinceName: locatedLocality.resolved_province_name || selectedProvince.name_vi,
                        title: locatedLocality.queryLabel,
                        subtitle: locatedLocality.display_name,
                        placeType: "WARD_2025",
                        lat: locatedLocality.lat,
                        lng: locatedLocality.lng,
                        zoom: locatedLocality.recommended_zoom,
                        bbox: locatedLocality.bbox,
                        boundaryGeoJson: locatedLocality.boundary_geojson ?? null,
                        vnX: locatedLocality.vn2000.x_northing,
                        vnY: locatedLocality.vn2000.y_easting,
                        meridian: locatedLocality.vn2000.central_meridian_deg,
                        isPinned: true,
                      })
                    }
                    className="shrink-0 h-[30px] px-2.5 rounded-full bg-[#FFF6BC] hover:bg-[#FCEB8A] border border-[#0D2542] text-[10.5px] font-extrabold text-[#0D2542] inline-flex items-center gap-1 cursor-pointer"
                  >
                    {savedFeedback === `loc-${locatedLocality.lat}` ? (
                      <>
                        <BookmarkCheck className="w-3.5 h-3.5 text-[#059669]" /> Đã ghim
                      </>
                    ) : (
                      <>
                        <Bookmark className="w-3.5 h-3.5" /> Ghim lưu
                      </>
                    )}
                  </button>
                </div>

                <div className="rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] p-3 text-xs font-mono tabular-data space-y-1">
                  <div className="text-[#0D2542] font-bold">
                    VN-2000 ({locatedLocality.vn2000.central_meridian_deg}°): X {locatedLocality.vn2000.x_northing.toFixed(2)} · Y{" "}
                    {locatedLocality.vn2000.y_easting.toFixed(2)}
                  </div>
                  <div className="text-[11px] text-[#475569]">
                    WGS-84: {locatedLocality.lat}, {locatedLocality.lng}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => scanAt(locatedLocality.lat, locatedLocality.lng)}
                  disabled={isScanningMicro}
                  className="cabin-btn-sky w-full h-[38px] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Radar className="w-4 h-4" />
                  Quét Đường &amp; Lô quanh vị trí này
                </button>
              </div>
            )}

            {/* D. Active Digitized VN-2000 Sổ đỏ Parcel */}
            {activeParcel && (
              <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-white p-4 space-y-3 shadow-[0_3px_0_rgba(13,37,66,0.14)]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#FFF6BC] border border-[#0D2542]/40 text-[#0D2542] text-[10px] font-extrabold">
                      ★ TỌA ĐỘ SỔ ĐỎ VN-2000 (L₀ {activeParcel.central_meridian_deg}°)
                    </span>
                    <div className="text-sm font-black text-[#0D2542] mt-1">
                      Tờ {activeParcel.map_sheet_no} / Thửa {activeParcel.parcel_no} · {activeParcel.province_name}
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-[#EFF8FF] border border-[#BAE6FD] font-mono text-xs font-black text-[#0D2542] tabular-data shrink-0">
                    {activeParcel.geometry.area_sqm.toLocaleString("vi-VN")} m²
                  </span>
                </div>

                <div className="rounded-xl bg-[#F8FCFF] border border-[#BAE6FD] p-2.5 text-[11px] font-mono tabular-data space-y-1">
                  <div className="text-[#0D2542] font-bold">
                    Tâm VN-2000: X {activeParcel.geometry.centroid_vn2000.x_northing.toFixed(2)} · Y{" "}
                    {activeParcel.geometry.centroid_vn2000.y_easting.toFixed(2)}
                  </div>
                  <div className="text-[#475569]">
                    WGS-84: {activeParcel.geometry.centroid_wgs84.lat.toFixed(6)},{" "}
                    {activeParcel.geometry.centroid_wgs84.lng.toFixed(6)} · Chu vi {activeParcel.geometry.perimeter_m}m
                  </div>
                </div>

                {/* Per-edge dimensions */}
                <div className="flex flex-wrap gap-1.5">
                  {activeParcel.geometry.edges.map((ed) => (
                    <span
                      key={ed.edge_index}
                      className="px-2 py-0.5 rounded-md bg-[#F0F9FF] border border-[#BAE6FD] font-mono text-[10.5px] font-bold text-[#0D2542] tabular-data"
                    >
                      Đ{ed.from_vertex}→Đ{ed.to_vertex}: {ed.length_m.toFixed(2)}m
                    </span>
                  ))}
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
                    Đã vẽ chuẩn {activeParcel.geometry.vertex_count} đỉnh góc ranh lên ảnh vệ tinh. Bấm tab <strong>Quy hoạch</strong> để xem trạng thái nguồn `.gov.vn`.
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const ring = activeParcel.geometry.wgs84_ring;
                      const lngs = ring.map((p) => p[0]);
                      const lats = ring.map((p) => p[1]);
                      const pad = 0.00028;
                      triggerFlyTo(
                        activeParcel.geometry.centroid_wgs84.lng,
                        activeParcel.geometry.centroid_wgs84.lat,
                        19.5,
                        [Math.min(...lngs) - pad, Math.min(...lats) - pad, Math.max(...lngs) + pad, Math.max(...lats) + pad]
                      );
                    }}
                    className="h-[36px] rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[11.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    Phóng sát thửa này
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      saveSpotToHistory({
                        key: `parcel-${activeParcel.map_sheet_no}-${activeParcel.parcel_no}`,
                        provinceCode: activeParcel.province_code,
                        provinceName: activeParcel.province_name,
                        title: `Sổ đỏ · Tờ ${activeParcel.map_sheet_no} / Thửa ${activeParcel.parcel_no} (${activeParcel.geometry.area_sqm} m²)`,
                        subtitle: `VN-2000 (${activeParcel.central_meridian_deg}°): X ${activeParcel.geometry.centroid_vn2000.x_northing.toFixed(1)}, Y ${activeParcel.geometry.centroid_vn2000.y_easting.toFixed(1)}`,
                        placeType: "PARCEL",
                        lat: activeParcel.geometry.centroid_wgs84.lat,
                        lng: activeParcel.geometry.centroid_wgs84.lng,
                        zoom: 19,
                        vnX: activeParcel.geometry.centroid_vn2000.x_northing,
                        vnY: activeParcel.geometry.centroid_vn2000.y_easting,
                        meridian: activeParcel.central_meridian_deg,
                        isPinned: true,
                      })
                    }
                    className="h-[36px] rounded-xl bg-[#EFF8FF] hover:bg-[#E0F2FE] border border-[#0D2542]/25 text-[#0D2542] text-[11.5px] font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {savedFeedback === `parcel-${activeParcel.map_sheet_no}-${activeParcel.parcel_no}` ? (
                      <>
                        <BookmarkCheck className="w-3.5 h-3.5 text-[#059669]" /> Đã ghim lưu
                      </>
                    ) : (
                      <>
                        <Bookmark className="w-3.5 h-3.5" /> Ghim Lịch sử
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      sendContextToLegal({
                        province_code: activeParcel.province_code,
                        initial_mode: "due_diligence",
                        lat: activeParcel.geometry.centroid_wgs84.lat,
                        lng: activeParcel.geometry.centroid_wgs84.lng,
                        map_sheet_no: activeParcel.map_sheet_no,
                        parcel_no: activeParcel.parcel_no,
                        area_sqm: activeParcel.geometry.area_sqm,
                        state_residential_price_vnd_sqm:
                          livePriceBenchmark?.official_state_price.avg_vt1_vnd_sqm ?? null,
                        location_label: `${activeParcel.province_name}`,
                      })
                    }
                    className="w-full h-[38px] rounded-xl bg-[#FEF2F2] hover:bg-red-100 border-[1.5px] border-[#DC2626] text-[#991B1B] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Siren className="w-4 h-4 text-[#DC2626]" />
                    Quét Tranh chấp, Thuế má &amp; Kê biên thửa Sổ đỏ này →
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      sendContextToLegal({
                        province_code: activeParcel.province_code,
                        initial_mode: "cost_calculator",
                        procedure_type: "CONVERT_TO_RESIDENTIAL",
                        zoning_land_code:
                          activeParcel.zoning_overlay.overlaps[0]?.land_code ||
                          fastPlanningResult?.primary_zone?.land_use.land_code ||
                          "UNSYNCED",
                        public_zoning_overlap_pct: activeParcel.zoning_overlay.overlaps
                          .filter((o) => o.is_public_acquisition)
                          .reduce((acc, o) => acc + o.overlap_ratio_pct, 0),
                        area_sqm: activeParcel.geometry.area_sqm,
                        has_vn2000_survey_map: true,
                        state_residential_price_vnd_sqm:
                          livePriceBenchmark?.official_state_price.avg_vt1_vnd_sqm ?? null,
                        location_label: `Tờ ${activeParcel.map_sheet_no} / Thửa ${activeParcel.parcel_no} (${activeParcel.province_name})`,
                      })
                    }
                    className="w-full h-[38px] rounded-xl bg-[#FFF6BC] hover:bg-[#FCEB8A] border-[1.5px] border-[#0D2542] text-[#0D2542] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Scale className="w-4 h-4 text-[#0284C7]" />
                    Tính Phí Sổ đỏ, Lên Thổ Cư &amp; Rủi ro thửa này →
                  </button>
                </div>
              </div>
            )}

            {!selectedFootprint && !selectedStreet && !inspectedPoint && !locatedLocality && !activeParcel && (
              <div className="rounded-2xl border border-dashed border-[#7DD3FC] bg-white p-6 text-center space-y-2">
                <Compass className="w-8 h-8 text-[#0EA5E9] mx-auto" />
                <div className="text-xs font-bold text-[#0C4A6E]">Nhấp vào bất kỳ điểm, đường hoặc lô đất nào</div>
                <p className="text-[11px] text-[#475569] leading-relaxed">
                  Click trực tiếp lên ảnh vệ tinh để xem tọa độ VN-2000, tên đường gần nhất, diện tích từng lô và giá đất Nhà nước (nếu đã đồng bộ).
                </p>
              </div>
            )}

            {/* E. Live Dual-Price Decision Card: Area Seller Average vs Official State Decision */}
            {canStatePrice && activePriceTarget && (
              <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-white overflow-hidden shadow-[0_3px_0_rgba(13,37,66,0.12)]">
                <div className="px-3.5 py-2 bg-[#FFFBE0] border-b border-[#0D2542]/20 flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-extrabold text-[#0D2542] uppercase">
                    GIÁ NGƯỜI BÁN KHU VỰC vs GIÁ NHÀ NƯỚC
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab("market")}
                    className="text-[10px] font-extrabold text-[#0284C7] hover:underline cursor-pointer"
                  >
                    Bảng đầy đủ →
                  </button>
                </div>

                <div className="p-3.5 space-y-2.5 text-xs">
                  {loadingLiveBenchmark ? (
                    <div className="py-3 flex items-center gap-2 text-[#475569] text-[11px]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0284C7]" />
                      Đang tổng hợp tin rao bán thực tế quanh {activePriceTarget.label}...
                    </div>
                  ) : livePriceBenchmark ? (
                    <>
                      <div className="grid grid-cols-2 gap-2 tabular-data">
                        <div className="rounded-xl bg-[#EFF8FF] border border-[#BAE6FD] p-2.5">
                          <div className="text-[10px] font-semibold text-[#475569]">
                            TB Người đăng bán ({livePriceBenchmark.market_seller_average.sample_count} tin)
                          </div>
                          <div className="text-sm font-black text-[#0284C7] font-mono mt-0.5">
                            {livePriceBenchmark.market_seller_average.avg_vnd_sqm
                              ? formatVnd(livePriceBenchmark.market_seller_average.avg_vnd_sqm)
                              : "Chưa đủ tin"}
                          </div>
                          {livePriceBenchmark.market_seller_average.median_vnd_sqm && (
                            <div className="text-[10px] text-[#475569] font-mono mt-0.5">
                              Trung vị: {formatVnd(livePriceBenchmark.market_seller_average.median_vnd_sqm)}
                            </div>
                          )}
                        </div>

                        <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-2.5">
                          <div className="text-[10px] font-semibold text-[#047857]">
                            Giá chính thống NN (VT1)
                          </div>
                          <div className="text-sm font-black text-[#065F46] font-mono mt-0.5">
                            {livePriceBenchmark.official_state_price.avg_vt1_vnd_sqm
                              ? formatVnd(livePriceBenchmark.official_state_price.avg_vt1_vnd_sqm)
                              : "Chưa nạp QĐ"}
                          </div>
                          <div className="text-[10px] text-[#047857] truncate mt-0.5">
                            {livePriceBenchmark.official_state_price.decisions[0]?.legal_document ||
                              "Không tự chế giá NN"}
                          </div>
                        </div>
                      </div>

                      {livePriceBenchmark.decision_comparison.has_both_benchmarks &&
                        livePriceBenchmark.decision_comparison.market_to_state_ratio !== null && (
                          <div className="rounded-xl bg-[#F8FCFF] border border-[#0D2542]/15 px-2.5 py-1.5 text-[11px] text-[#0D2542]">
                            Chênh lệch:{" "}
                            <strong className="font-mono">
                              {livePriceBenchmark.decision_comparison.market_to_state_ratio}×
                            </strong>{" "}
                            <span className="text-[#475569]">
                              ({(livePriceBenchmark.decision_comparison.market_vs_state_diff_pct ?? 0) >= 0 ? "+" : ""}
                              {livePriceBenchmark.decision_comparison.market_vs_state_diff_pct}% so với VT1 Nhà nước)
                            </span>
                          </div>
                        )}

                      {/* 3 Closest Verifiable Real Seller Listings */}
                      {livePriceBenchmark.market_seller_average.sample_listings.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[10.5px] font-extrabold text-[#0D2542]">
                            Tin người dân đang rao quanh đây (bấm kiểm chứng):
                          </div>
                          {livePriceBenchmark.market_seller_average.sample_listings.slice(0, 3).map((ad) => (
                            <a
                              key={ad.list_id}
                              href={ad.listing_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block rounded-xl border border-[#E0F2FE] hover:border-[#0284C7] hover:bg-[#F8FCFF] p-2 transition-colors"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-[11px] font-bold text-[#0D2542] line-clamp-1">{ad.subject}</span>
                                <span className="shrink-0 font-mono text-[10.5px] font-extrabold text-[#0284C7] tabular-data">
                                  {formatVnd(ad.price_vnd_sqm)}
                                </span>
                              </div>
                              <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] text-[#64748B]">
                                <span className="truncate">
                                  {ad.category_vi} · {ad.size_sqm} m²
                                  {ad.distance_m !== null ? ` · cách ${(ad.distance_m / 1000).toFixed(1)}km` : ""}
                                </span>
                                <span className="shrink-0 text-[#0284C7] font-bold inline-flex items-center gap-0.5">
                                  Tin gốc <ExternalLink className="w-2.5 h-2.5" />
                                </span>
                              </div>
                            </a>
                          ))}
                        </div>
                      )}
                    </>
                  ) : null}
                </div>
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
                      ? "Đang kiểm tra nguồn quy hoạch chính thức..."
                      : "Soi Quy hoạch Chính thức (Chuẩn — Không chế) ⚡"}
                  </button>
                )}

                {/* 1-Click Live `.gov.vn` Official Planning Provinces Strip */}
                <div className="pt-1 border-t border-[#E0F2FE] space-y-1.5">
                  <div className="text-[10px] font-extrabold text-[#047857] uppercase">
                    ● 4 địa bàn đang mở máy chủ Quy hoạch .gov.vn LIVE (bấm xem ngay):
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { code: "VN-HCM", label: "TP.HCM (Sở TN&MT)", lat: 10.7769, lng: 106.7009, zoom: 16 },
                      { code: "VN-DN", label: "Đà Nẵng (Sở XD)", lat: 16.0678, lng: 108.2208, zoom: 16 },
                      { code: "VN-DNA", label: "Đồng Nai (GIS)", lat: 10.9574, lng: 106.8427, zoom: 15 },
                      { code: "VN-KH", label: "Nha Trang (GIS)", lat: 12.245, lng: 109.19, zoom: 15 },
                    ].map((live) => (
                      <button
                        key={live.code}
                        type="button"
                        onClick={() => {
                          selectProvince(live.code);
                          setTimeout(() => {
                            triggerFlyTo(live.lng, live.lat, live.zoom, null);
                            firePlanningCheck(live.lat, live.lng, live.code);
                          }, 80);
                        }}
                        className={`px-2 py-1.5 rounded-lg border text-[10.5px] font-bold text-left transition-colors cursor-pointer ${
                          selectedProvince.province_code === live.code
                            ? "bg-[#0D2542] text-[#FFF6BC] border-[#0D2542]"
                            : "bg-emerald-50/70 hover:bg-[#FFF6BC] text-[#065F46] border-emerald-200"
                        }`}
                      >
                        ★ {live.label}
                      </button>
                    ))}
                  </div>
                </div>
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
                {/* Live 4-Tier Multi-Source Planning Lookup Result Card */}
                {fastPlanningResult && (
                  <div
                    className={`rounded-2xl border-2 p-3.5 space-y-2.5 text-xs ${
                      fastPlanningResult.alert_level === "ACQUISITION_RISK_ALERT"
                        ? "border-[#DC2626] bg-[#FEF2F2]"
                        : fastPlanningResult.alert_level === "UNPUBLISHED_ALERT"
                          ? "border-[#D97706] bg-[#FFFBEB]"
                          : fastPlanningResult.alert_level === "MULTI_SOURCE_INFERRED"
                            ? "border-[#0284C7] bg-[#F0F9FF]"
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
                              : fastPlanningResult.alert_level === "MULTI_SOURCE_INFERRED"
                                ? "text-[#0D2542]"
                                : "text-[#047857]"
                        }`}
                      >
                        {fastPlanningResult.alert_level === "ACQUISITION_RISK_ALERT" ? (
                          <Siren className="w-4 h-4 animate-pulse" />
                        ) : fastPlanningResult.alert_level === "UNPUBLISHED_ALERT" ? (
                          <AlertTriangle className="w-4 h-4 animate-pulse" />
                        ) : fastPlanningResult.alert_level === "MULTI_SOURCE_INFERRED" ? (
                          <Zap className="w-4 h-4 text-[#0284C7]" />
                        ) : (
                          <ShieldCheck className="w-4 h-4" />
                        )}
                        {fastPlanningResult.alert_level === "ACQUISITION_RISK_ALERT"
                          ? "BÁO ĐỘNG ĐẤT CÔNG / THU HỒI"
                          : fastPlanningResult.alert_level === "UNPUBLISHED_ALERT"
                            ? "BÁO ĐỘNG CHƯA CÔNG KHAI"
                            : fastPlanningResult.alert_level === "MULTI_SOURCE_INFERRED"
                              ? `ĐA NGUỒN (${fastPlanningResult.matched_source_count ?? 0}/${fastPlanningResult.total_sources_checked ?? 5})`
                              : "QUY HOẠCH CHÍNH THỨC"}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[#0D2542] text-[#FFF6BC] font-mono text-[10px] font-bold tabular-data">
                        ⚡ {fastPlanningResult.latency_ms.toFixed(1)}ms
                      </span>
                    </div>

                    {/* Frontage Street & Nearby Streets Integration */}
                    {(fastPlanningResult.road_name ||
                      fastPlanningResult.ward_name ||
                      (fastPlanningResult.nearby_streets && fastPlanningResult.nearby_streets.length > 0)) && (
                      <div className="rounded-xl bg-white border border-[#0D2542]/15 p-2.5 space-y-1.5">
                        {(fastPlanningResult.road_name || fastPlanningResult.ward_name) && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#0D2542]">
                            <Route className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
                            <span>{fastPlanningResult.road_name || "Điểm địa chính"}</span>
                            {fastPlanningResult.road_name &&
                              fastPlanningResult.road_distance_m !== null &&
                              fastPlanningResult.road_distance_m !== undefined && (
                                <span className="font-mono text-[10px] text-[#475569] tabular-data">
                                  (~{fastPlanningResult.road_distance_m}m)
                                </span>
                              )}
                            {fastPlanningResult.ward_name && (
                              <span className="text-[#475569] font-medium">· {fastPlanningResult.ward_name}</span>
                            )}
                          </div>
                        )}
                        {fastPlanningResult.nearby_streets && fastPlanningResult.nearby_streets.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[10px] font-semibold text-[#64748B] mr-0.5">Đường quanh đây:</span>
                            {fastPlanningResult.nearby_streets.slice(0, 6).map((stName) => {
                              const loadedStreet = microExplore?.streets?.find(
                                (s) => foldVi(s.name) === foldVi(stName)
                              );
                              return (
                                <button
                                  key={stName}
                                  type="button"
                                  onClick={() => {
                                    if (loadedStreet) {
                                      handlePickStreet(loadedStreet);
                                    } else {
                                      setFilterText(stName);
                                      setInspectorTab("explore");
                                    }
                                  }}
                                  title={
                                    loadedStreet
                                      ? `Nhấp để phóng tới ${stName} trên bản đồ`
                                      : `Lọc tuyến ${stName} trong tab Đường & Lô`
                                  }
                                  className="px-2 py-0.5 rounded-full bg-[#EFF8FF] hover:bg-[#FFF6BC] border border-[#B8DCF4] text-[10px] font-bold text-[#0D2542] transition-colors cursor-pointer"
                                >
                                  {stName}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {fastPlanningResult.primary_zone && (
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
                    )}

                    {/* Clearly Separated Field Observation Box (NEVER presented as Official Zoning!) */}
                    {fastPlanningResult.field_context && !fastPlanningResult.is_official_public_data && (
                      <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1 text-[11px]">
                        <div className="font-extrabold text-[#334155]">
                          Hiện trạng thực địa tham khảo (KHÔNG phải Quy hoạch)
                        </div>
                        {fastPlanningResult.field_context.satellite_surface_vi && (
                          <div className="text-[#475569]">
                            Bề mặt vệ tinh 10m:{" "}
                            <strong className="text-[#0D2542]">
                              {fastPlanningResult.field_context.satellite_surface_vi}
                            </strong>
                          </div>
                        )}
                        {fastPlanningResult.field_context.address_display && (
                          <div className="text-[10.5px] text-[#64748B] leading-snug">
                            {fastPlanningResult.field_context.address_display}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Multi-Source Live Cross-Verification Table (All 5 Sources!) */}
                    {fastPlanningResult.sources_checked && fastPlanningResult.sources_checked.length > 0 && (
                      <div className="rounded-xl bg-white border border-[#0D2542]/20 p-2.5 space-y-2">
                        <div className="flex items-center justify-between text-[10.5px] font-extrabold text-[#0D2542]">
                          <span>Đối chiếu trực tiếp {fastPlanningResult.sources_checked.length} nguồn dữ liệu</span>
                          <span className="text-[#0284C7]">
                            {fastPlanningResult.matched_source_count ?? 0}/{fastPlanningResult.sources_checked.length} khớp
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {fastPlanningResult.sources_checked.map((src) => {
                            const matched = src.status === "MATCHED";
                            return (
                              <div
                                key={src.source_id}
                                className={`rounded-lg border px-2.5 py-1.5 text-[11px] space-y-0.5 ${
                                  matched
                                    ? src.tier === "OFFICIAL_STATE_PUBLISHED"
                                      ? "border-emerald-300 bg-emerald-50/70"
                                      : "border-[#BAE6FD] bg-[#F8FCFF]"
                                    : "border-slate-200 bg-slate-50/60 opacity-80"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-[#0D2542] truncate">{src.source_name}</span>
                                  <div className="flex items-center gap-1 shrink-0">
                                    {matched && src.land_code ? (
                                      <span className="px-1.5 py-0.5 rounded bg-[#0D2542] text-[#FFF6BC] font-mono text-[9.5px] font-extrabold">
                                        {src.land_code}
                                      </span>
                                    ) : (
                                      <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[9.5px] font-semibold">
                                        {src.status === "OUT_OF_COVERAGE" ? "Ngoài vùng" : "Chưa có"}
                                      </span>
                                    )}
                                    <span className="font-mono text-[9.5px] text-[#64748B] tabular-data">
                                      {src.latency_ms.toFixed(0)}ms
                                    </span>
                                  </div>
                                </div>
                                <div className="text-[10.5px] text-[#334155] leading-snug">{src.label_vi}</div>
                                {src.detail_vi && (
                                  <div className="text-[10px] text-[#64748B] leading-snug line-clamp-2">
                                    {src.detail_vi}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Transparent Warning when Provincial Official QĐ Layer isn't open via public API yet */}
                    {fastPlanningResult.unpublished_alert && (
                      <div className="rounded-xl border border-amber-300 bg-[#FFFBEB] p-2.5 space-y-1.5">
                        <div className="text-[10.5px] font-extrabold text-[#B45309] flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          {fastPlanningResult.unpublished_alert.title_vi}
                        </div>
                        <p className="text-[11px] text-[#78350F] leading-snug">
                          {fastPlanningResult.unpublished_alert.summary_vi}
                        </p>
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {fastPlanningResult.unpublished_alert.recommended_actions.map((act) => (
                            <a
                              key={act.url}
                              href={act.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white hover:bg-[#FFF6BC] border border-[#0D2542] text-[10px] font-bold text-[#0D2542]"
                            >
                              <ExternalLink className="w-3 h-3 text-[#B45309]" />
                              {act.label}
                            </a>
                          ))}
                        </div>
                      </div>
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

        {/* ============================================================
            TAB 4: PERSISTENT LOCATION & INSPECTION HISTORY
           ============================================================ */}
        {inspectorTab === "history" && (
          <div className="space-y-3.5">
            <div className="rounded-2xl border-[1.5px] border-[#0D2542] shadow-[0_3px_0_rgba(13,37,66,0.12)] overflow-hidden bg-white">
              <div className="px-3.5 py-2 bg-[#FFFBE0] border-b border-[#0D2542]/20 flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-extrabold tracking-wide text-[#0D2542] uppercase inline-flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-[#0D2542]" />
                  LỊCH SỬ TRA CỨU &amp; VỊ TRÍ ĐÃ GHIM
                </span>
                {historyItems.some((i) => !i.is_pinned) && (
                  <button
                    type="button"
                    onClick={() => clearHistoryMut.mutate()}
                    disabled={clearHistoryMut.isPending}
                    className="text-[10px] font-bold text-[#DC2626] hover:underline cursor-pointer"
                  >
                    Xóa chưa ghim
                  </button>
                )}
              </div>

              <div className="p-3 space-y-2.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setHistoryPinnedOnly(false)}
                    className={`h-[32px] rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                      !historyPinnedOnly
                        ? "bg-[#0D2542] text-[#FFF6BC] border-[#0D2542]"
                        : "bg-[#EFF8FF] text-[#0D2542] border-[#B8DCF4]"
                    }`}
                  >
                    Tất cả ({historyItems.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryPinnedOnly(true)}
                    className={`h-[32px] rounded-full text-xs font-bold border inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                      historyPinnedOnly
                        ? "bg-[#0D2542] text-[#FFF6BC] border-[#0D2542]"
                        : "bg-[#EFF8FF] text-[#0D2542] border-[#B8DCF4]"
                    }`}
                  >
                    <Star className="w-3 h-3 fill-current" />
                    Đã ghim ({historyItems.filter((i) => i.is_pinned).length})
                  </button>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#52A4E0] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={historyFilter}
                    onChange={(e) => setHistoryFilter(e.target.value)}
                    placeholder="Tìm trong lịch sử (tên xã, đường, ghi chú)..."
                    className="w-full h-[34px] pl-8 pr-3 rounded-full border border-[#B8DCF4] bg-[#F8FCFF] text-xs outline-none focus:bg-white focus:border-[#0D2542]"
                  />
                </div>
              </div>
            </div>

            {loadingHistory ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#415D78]">
                <Loader2 className="w-4 h-4 animate-spin text-[#52A4E0]" />
                Đang tải lịch sử tra cứu...
              </div>
            ) : filteredHistory.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#6CB7EC] bg-white p-6 text-center space-y-2">
                <History className="w-7 h-7 text-[#52A4E0] mx-auto" />
                <div className="text-xs font-bold text-[#0D2542]">Chưa có lịch sử vị trí nào</div>
                <p className="text-[11px] text-[#415D78] leading-relaxed">
                  Mọi Tỉnh, Phường/Xã 2025, tuyến đường hay điểm bạn nhấp trên bản đồ sẽ tự động lưu tại đây để nhảy lại
                  ngay bằng 1 cú click!
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredHistory.map((item) => {
                  const isEditing = editingNoteId === item.history_id;
                  return (
                    <div
                      key={item.history_id}
                      className={`rounded-2xl border p-3 transition-all space-y-2 ${
                        item.is_pinned
                          ? "border-[#0D2542] bg-[#FFFBE0]/45 shadow-[0_2px_0_rgba(13,37,66,0.1)]"
                          : "border-[#B8DCF4] bg-white hover:border-[#52A4E0]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleRevisitHistory(item)}
                          className="min-w-0 flex-1 text-left cursor-pointer group"
                        >
                          <div className="flex flex-wrap items-center gap-1 mb-0.5">
                            <span className="px-1.5 py-0.5 rounded-md bg-[#E7F5FE] text-[#0D2542] text-[9.5px] font-extrabold">
                              {PLACE_TYPE_LABELS[item.place_type] || item.place_type}
                            </span>
                            <span className="text-[10px] font-semibold text-[#415D78] truncate">
                              {item.province_name}
                            </span>
                            {item.planning_land_code ? (
                              <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-[#047857] font-mono text-[9.5px] font-bold">
                                {item.planning_land_code}
                              </span>
                            ) : item.planning_alert_level === "UNPUBLISHED_ALERT" ? (
                              <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-[#B45309] text-[9.5px] font-bold">
                                Chưa công khai QH
                              </span>
                            ) : null}
                          </div>
                          <div className="text-xs font-extrabold text-[#0D2542] group-hover:text-[#0284C7] leading-snug">
                            {item.place_title}
                          </div>
                          {item.place_subtitle && (
                            <div className="text-[10.5px] text-[#475569] truncate mt-0.5">{item.place_subtitle}</div>
                          )}
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => pinMut.mutate({ id: item.history_id, isPinned: !item.is_pinned })}
                            title={item.is_pinned ? "Bỏ ghim" : "Ghim yêu thích"}
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer ${
                              item.is_pinned
                                ? "bg-[#FFF6BC] border-[#0D2542] text-[#B45309]"
                                : "bg-white border-[#D4E6F1] text-[#64748B] hover:text-[#0D2542]"
                            }`}
                          >
                            <Star className={`w-3.5 h-3.5 ${item.is_pinned ? "fill-current" : ""}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteHistoryMut.mutate(item.history_id)}
                            title="Xóa khỏi lịch sử"
                            className="w-7 h-7 rounded-lg border border-[#D4E6F1] bg-white hover:bg-red-50 hover:border-red-200 text-[#64748B] hover:text-[#DC2626] flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono tabular-data text-[#475569]">
                        <span>
                          {item.vn2000_x && item.vn2000_y
                            ? `VN-2000: X ${item.vn2000_x.toFixed(0)} · Y ${item.vn2000_y.toFixed(0)}`
                            : `${item.lat.toFixed(5)}, ${item.lng.toFixed(5)}`}
                        </span>
                        <span className="inline-flex items-center gap-1 font-sans text-[10px] text-[#64748B]">
                          <Clock className="w-3 h-3" />
                          {formatHistoryTime(item.updated_at)}
                        </span>
                      </div>

                      {/* Note Display / Quick Editor */}
                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            noteMut.mutate({ id: item.history_id, note: noteDraft });
                          }}
                          className="flex gap-1.5 pt-1"
                        >
                          <input
                            type="text"
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="Nhập ghi chú (VD: Lô góc 2 mặt tiền)..."
                            className="flex-1 h-[30px] px-2.5 rounded-lg border border-[#0D2542] bg-white text-[11px] outline-none"
                          />
                          <button
                            type="submit"
                            className="px-2.5 h-[30px] rounded-lg bg-[#0D2542] text-[#FFF6BC] text-[10.5px] font-bold cursor-pointer"
                          >
                            Lưu
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#EBF5FB]">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(item.history_id);
                              setNoteDraft(item.note || "");
                            }}
                            className="text-[10.5px] text-[#415D78] hover:text-[#0D2542] truncate cursor-pointer"
                          >
                            {item.note ? `📝 ${item.note}` : "+ Thêm ghi chú..."}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevisitHistory(item)}
                            className="shrink-0 px-2.5 py-1 rounded-full bg-[#6CB7EC] hover:bg-[#52A4E0] border border-[#0D2542] text-white text-[10px] font-extrabold cursor-pointer"
                          >
                            Nhảy tới vị trí
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
