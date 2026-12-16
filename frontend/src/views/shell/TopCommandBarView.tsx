"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  ChevronRight,
  Compass,
  History,
  Loader2,
  LogOut,
  Map as MapIcon,
  MapPin,
  Radar,
  Route,
  Scale,
  ScanLine,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";

import { diachinhApi } from "@/controllers/api.controller";
import { PROVINCES_34, getProvinceByCode } from "@/models/province.model";
import { useAuthStore } from "@/models/auth.store";
import { useMapStore } from "@/models/map.store";
import type { HistoryPlaceType, LocationSuggestionItem, MicroStreetItem, WorkspaceTab } from "@/models/domain.model";

function foldVi(s: string): string {
  return s
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

const NAV_TABS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}> = [
  { id: "map", label: "Bản đồ", icon: MapIcon },
  { id: "digitizer", label: "VN-2000", icon: ScanLine },
  { id: "market", label: "Giá & Hot", icon: BarChart3 },
  { id: "legal", label: "Pháp lý", icon: Scale },
  { id: "admin", label: "Admin", icon: ShieldCheck, adminOnly: true },
];

export function TopCommandBar() {
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const {
    activeTab,
    setActiveTab,
    selectedProvince,
    selectProvince,
    adminEraMode,
    setAdminEraMode,
    setActiveBoundaryGeoJson,
    selectedDistrict,
    setSelectedDistrict,
    selectedWardName,
    setSelectedWardName,
    setLocatedLocality,
    jumpToSuggestion,
    setLocatingLabel,
    microExplore,
    setMicroExplore,
    setSelectedStreet,
    isScanningMicro,
    setIsScanningMicro,
    setFastPlanningResult,
    setIsCheckingPlanning,
    setInspectorTab,
    triggerFlyTo,
  } = useMapStore();

  const [streetInput, setStreetInput] = useState("");
  const [locating, setLocating] = useState(false);
  const [suggestions, setSuggestions] = useState<LocationSuggestionItem[]>([]);
  const [loadingSuggest, setLoadingSuggest] = useState(false);
  const [showSuggest, setShowSuggest] = useState(false);
  const [activeSuggestIdx, setActiveSuggestIdx] = useState(-1);

  const locateSeqRef = useRef(0);
  const desktopSearchRef = useRef<HTMLDivElement | null>(null);
  const mobileSearchRef = useRef<HTMLDivElement | null>(null);

  const visibleTabs = NAV_TABS.filter((t) => !t.adminOnly || user?.role === "ADMIN");

  // 0ms instant local street filtering from already-loaded viewport streets (e.g. "N5", "Nguyễn Thái Học", "Âu Cơ")
  const localStreetMatches = useMemo<MicroStreetItem[]>(() => {
    const raw = streetInput.trim();
    if (!raw || !microExplore?.streets?.length) return [];
    if (/^\s*-?\d+(?:\.\d+)?\s*[,;\s]\s*-?\d+(?:\.\d+)?\s*$/.test(raw)) return [];
    const q = foldVi(raw);
    return microExplore.streets
      .filter((st) => (st.is_named ?? !st.name.startsWith("Ngõ / Hẻm nhánh")) && foldVi(st.name).includes(q))
      .slice(0, 5);
  }, [streetInput, microExplore]);

  const totalSuggestCount = localStreetMatches.length + suggestions.length;

  // Close suggestions when clicking outside
  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      const inDesktop = desktopSearchRef.current?.contains(target);
      const inMobile = mobileSearchRef.current?.contains(target);
      if (!inDesktop && !inMobile) setShowSuggest(false);
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // Debounced live Vietnam location suggestions (200ms)
  useEffect(() => {
    const raw = streetInput.trim();
    if (raw.length < 2) {
      setSuggestions([]);
      setLoadingSuggest(false);
      return;
    }
    // Skip suggestions for pure lat,lng coordinate input
    if (/^\s*-?\d+(?:\.\d+)?\s*[,;\s]\s*-?\d+(?:\.\d+)?\s*$/.test(raw)) {
      setSuggestions([]);
      return;
    }

    let cancelled = false;
    setLoadingSuggest(true);
    const timer = setTimeout(async () => {
      try {
        const items = await diachinhApi.suggestLocations(raw, selectedProvince.province_code, 8);
        if (!cancelled) {
          setSuggestions(items);
          setActiveSuggestIdx(-1);
        }
      } catch {
        if (!cancelled) setSuggestions([]);
      } finally {
        if (!cancelled) setLoadingSuggest(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [streetInput, selectedProvince.province_code]);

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

  function fireFastPlanningCheck(lat: number, lng: number, provinceCode?: string) {
    if (!hasPermission("perm_planning_map")) return;
    setIsCheckingPlanning(true);
    diachinhApi
      .fastPlanningLookup(lat, lng, provinceCode || selectedProvince.province_code)
      .then((res) => setFastPlanningResult(res))
      .catch(() => {
        // Safe fallback if backend unavailable
      })
      .finally(() => setIsCheckingPlanning(false));
  }

  function recordHistory(payload: {
    province_code: string;
    province_name?: string;
    place_title: string;
    place_subtitle?: string | null;
    place_type: HistoryPlaceType;
    lat: number;
    lng: number;
    zoom: number;
    bbox?: [number, number, number, number] | null;
    boundary_geojson?: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
    vn2000_x?: number | null;
    vn2000_y?: number | null;
    central_meridian_deg?: number | null;
  }) {
    diachinhApi
      .saveLocationHistory(payload)
      .then(() => qc.invalidateQueries({ queryKey: ["location-history"] }))
      .catch(() => {});
  }

  function handleSelectProvince(provinceCode: string) {
    const seq = ++locateSeqRef.current;
    setShowSuggest(false);
    selectProvince(provinceCode);
    const prov = getProvinceByCode(provinceCode);
    fireFastPlanningCheck(prov.centroid_lat, prov.centroid_lng, prov.province_code);

    // Fetch & render official 2025/2026 provincial boundary polygon
    diachinhApi
      .getProvinceBoundary(prov.province_code)
      .then((b) => {
        if (locateSeqRef.current !== seq) return;
        if (b.boundary_geojson) {
          setActiveBoundaryGeoJson(b.boundary_geojson);
          triggerFlyTo(prov.centroid_lng, prov.centroid_lat, 11, b.bbox);
        }
        recordHistory({
          province_code: prov.province_code,
          province_name: prov.name_vi,
          place_title: prov.name_vi,
          place_subtitle: prov.is_merged ? `Hợp nhất từ: ${prov.merged_from.join(", ")}` : prov.region,
          place_type: "PROVINCE",
          lat: prov.centroid_lat,
          lng: prov.centroid_lng,
          zoom: 11,
          bbox: b.bbox,
          boundary_geojson: b.boundary_geojson,
        });
      })
      .catch(() => {
        recordHistory({
          province_code: prov.province_code,
          province_name: prov.name_vi,
          place_title: prov.name_vi,
          place_subtitle: prov.region,
          place_type: "PROVINCE",
          lat: prov.centroid_lat,
          lng: prov.centroid_lng,
          zoom: 11,
          bbox: prov.bbox,
        });
      });
  }

  async function scanMicroAt(lat: number, lng: number, provinceCode: string, seq: number, zoom = 16) {
    setIsScanningMicro(true);
    try {
      const explored = await diachinhApi.microExploreArea({
        lat,
        lng,
        provinceCode,
        radiusM: 450,
        includeFootprints: true,
        zoom,
      });
      if (locateSeqRef.current !== seq) return;
      setMicroExplore(explored);
      setInspectorTab("explore");
    } catch {
      // Non-blocking micro explore
    } finally {
      if (locateSeqRef.current === seq) setIsScanningMicro(false);
    }
  }

  function handlePickLocalStreet(st: MicroStreetItem) {
    setShowSuggest(false);
    setStreetInput(st.name);
    setActiveTab("map");
    setSelectedStreet(st);
    fireFastPlanningCheck(st.center_lat, st.center_lng, selectedProvince.province_code);
    recordHistory({
      province_code: selectedProvince.province_code,
      province_name: selectedProvince.name_vi,
      place_title: st.name,
      place_subtitle: `${st.road_class_vi} · Rộng ~${st.estimated_width_m}m · ${selectedProvince.short_name}`,
      place_type: "STREET",
      lat: st.center_lat,
      lng: st.center_lng,
      zoom: 17,
      bbox: st.bbox ?? null,
      vn2000_x: st.vn2000_center.x_northing,
      vn2000_y: st.vn2000_center.y_easting,
      central_meridian_deg: st.vn2000_center.central_meridian_deg,
    });
  }

  async function handlePickSuggestion(item: LocationSuggestionItem) {
    const seq = ++locateSeqRef.current;
    setShowSuggest(false);
    setStreetInput(item.title);
    // 1. ZERO-LATENCY MAP JUMP! (suggestions already hold exact lat, lng, bbox, zoom!)
    jumpToSuggestion(item);
    // 2. Fire < 1ms RAM planning & alert lookup in parallel
    fireFastPlanningCheck(item.lat, item.lng, item.province_code);
    // 3. Auto-save to persistent history
    recordHistory({
      province_code: item.province_code,
      province_name: item.province_name,
      place_title: item.title,
      place_subtitle: item.subtitle,
      place_type: item.category === "province" ? "PROVINCE" : "LOCATION",
      lat: item.lat,
      lng: item.lng,
      zoom: item.recommended_zoom,
      bbox: item.bbox,
    });
    // 4. Auto-scan streets & footprints if zoomed into ward/street/landmark level
    if (item.category !== "province") {
      await scanMicroAt(item.lat, item.lng, item.province_code, seq, Math.max(16, item.recommended_zoom));
    }
  }

  async function locateAndScan(
    placeQuery: string,
    label: string,
    autoScan = true,
    placeType: HistoryPlaceType = "WARD_2025"
  ) {
    const seq = ++locateSeqRef.current;
    setLocating(true);
    setLocatingLabel(label);
    try {
      const loc = await diachinhApi.locateInProvince(selectedProvince.province_code, placeQuery);
      if (locateSeqRef.current !== seq) return;
      setLocatedLocality({ ...loc, queryLabel: label });
      const targetProv = loc.resolved_province_code || selectedProvince.province_code;
      if (loc.found) {
        // Fire ultra-fast RAM O(1) planning & unpublished-alert check immediately in parallel!
        fireFastPlanningCheck(loc.lat, loc.lng, targetProv);
        // Save exact jumped location + 2025 GeoJSON boundary into persistent user history
        recordHistory({
          province_code: targetProv,
          province_name: loc.resolved_province_name || selectedProvince.name_vi,
          place_title: label,
          place_subtitle: loc.display_name,
          place_type: placeType,
          lat: loc.lat,
          lng: loc.lng,
          zoom: loc.recommended_zoom,
          bbox: loc.bbox,
          boundary_geojson: loc.boundary_geojson ?? null,
          vn2000_x: loc.vn2000.x_northing,
          vn2000_y: loc.vn2000.y_easting,
          central_meridian_deg: loc.vn2000.central_meridian_deg,
        });
      }
      if (autoScan && loc.found) {
        await scanMicroAt(loc.lat, loc.lng, targetProv, seq, Math.max(16, loc.recommended_zoom));
      }
    } catch {
      // Keep UI responsive
    } finally {
      if (locateSeqRef.current === seq) {
        setLocating(false);
        setLocatingLabel(null);
      }
    }
  }

  async function handleQuickSearch(e: React.FormEvent) {
    e.preventDefault();
    const raw = streetInput.trim();
    if (!raw) return;

    // If user highlighted a suggestion (local street or remote place) with arrow keys, jump to it immediately!
    if (showSuggest && activeSuggestIdx >= 0) {
      if (activeSuggestIdx < localStreetMatches.length) {
        handlePickLocalStreet(localStreetMatches[activeSuggestIdx]);
        return;
      }
      const remoteItem = suggestions[activeSuggestIdx - localStreetMatches.length];
      if (remoteItem) {
        await handlePickSuggestion(remoteItem);
        return;
      }
    }

    // Direct 0ms jump if user's exact query matches a named street already visible in the active viewport!
    const exactLocal = localStreetMatches.find((st) => foldVi(st.name) === foldVi(raw));
    if (exactLocal) {
      handlePickLocalStreet(exactLocal);
      return;
    }

    setShowSuggest(false);

    // Direct WGS-84 coordinate jump (e.g. "21.0285, 105.8542")
    const coordMatch = raw.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (coordMatch) {
      const a = parseFloat(coordMatch[1]);
      const b = parseFloat(coordMatch[2]);
      if (a >= 7 && a <= 24.5 && b >= 101 && b <= 115) {
        const seq = ++locateSeqRef.current;
        triggerFlyTo(b, a, 17, null);
        setActiveTab("map");
        fireFastPlanningCheck(a, b, selectedProvince.province_code);
        recordHistory({
          province_code: selectedProvince.province_code,
          province_name: selectedProvince.name_vi,
          place_title: `Tọa độ ${a.toFixed(5)}, ${b.toFixed(5)}`,
          place_subtitle: `Tra cứu tọa độ WGS-84 tại ${selectedProvince.name_vi}`,
          place_type: "POINT",
          lat: a,
          lng: b,
          zoom: 17,
        });
        await scanMicroAt(a, b, selectedProvince.province_code, seq, 17);
        return;
      }
    }

    // If we already loaded a top exact suggestion matching what the user typed, jump straight there!
    if (suggestions.length > 0 && !selectedWardName && !selectedDistrict) {
      await handlePickSuggestion(suggestions[0]);
      return;
    }

    const contextQuery = selectedWardName
      ? `${raw}, ${selectedWardName}${selectedDistrict ? `, ${selectedDistrict.name}` : ""}`
      : selectedDistrict
        ? `${raw}, ${selectedDistrict.name}`
        : raw;

    setActiveTab("map");
    await locateAndScan(contextQuery, raw, true, "LOCATION");
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!showSuggest || totalSuggestCount === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveSuggestIdx((i) => (i + 1) % totalSuggestCount);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveSuggestIdx((i) => (i <= 0 ? totalSuggestCount - 1 : i - 1));
    } else if (e.key === "Escape") {
      setShowSuggest(false);
    }
  }

  const busy = locating || isScanningMicro;

  return (
    <header className="shrink-0 z-40 bg-gradient-to-r from-[#CEEBFB] via-[#DCF2FD] to-[#EBF7FE] text-[#0D2542] border-b-[1.5px] border-[#0D2542]">
      {/* Main Row (58px) — Airy Light Cabin Sky Blue with Crisp Navy Ink */}
      <div className="h-[58px] px-3 lg:px-4 flex items-center justify-between gap-2.5">
        {/* Brand */}
        <button
          type="button"
          onClick={() => setActiveTab("map")}
          className="flex items-center gap-2.5 shrink-0 cursor-pointer group"
        >
          <div className="w-9 h-9 rounded-xl bg-[#6CB7EC] border-[1.5px] border-[#0D2542] shadow-[0_2px_0_#0D2542] flex items-center justify-center group-hover:bg-[#55A6E0] transition-colors">
            <Compass className="w-5 h-5 text-white" />
          </div>
          <div className="text-left hidden sm:block">
            <div className="text-sm font-extrabold tracking-tight leading-none text-[#0D2542]">DIACHINHVN</div>
            <div className="text-[10px] text-[#28527A] mt-0.5 font-semibold">ĐỊA CHÍNH 34 TỈNH · CABIN</div>
          </div>
        </button>

        {/* Desktop Inline 2025-First Cabin Search Bar: [2025/Cũ] -> 34 Tỉnh -> Phường/Xã 2025 -> Tìm địa điểm */}
        {activeTab === "map" && (
          <div className="hidden xl:flex items-center gap-1.5 flex-1 max-w-[820px] bg-[#FFFBE0] border-[1.5px] border-[#0D2542] shadow-[0_2px_0_#0D2542] rounded-full px-2 py-1">
            {/* Compact 2025 (2-tier) vs Legacy (3-tier) Pill Toggle */}
            <button
              type="button"
              onClick={() => setAdminEraMode(adminEraMode === "2025" ? "legacy" : "2025")}
              title={
                adminEraMode === "2025"
                  ? "Đang dùng Bản đồ 2 cấp mới 01/07/2025 (34 Tỉnh → Phường/Xã mới). Nhấp để đổi sang tra cứu Huyện cũ."
                  : "Đang hiện Quận/Huyện trước 2025. Nhấp để quay lại chuẩn 2 cấp mới 2025."
              }
              className={`h-[30px] px-2.5 rounded-full text-[10.5px] font-extrabold border border-[#0D2542] shrink-0 cursor-pointer transition-colors ${
                adminEraMode === "2025" ? "bg-[#0D2542] text-[#FFF6BC]" : "bg-white text-[#0D2542]"
              }`}
            >
              {adminEraMode === "2025" ? "Mới 2025" : "Huyện cũ"}
            </button>

            {/* 1. Province (34 Tỉnh/TP 2025) */}
            <select
              aria-label="Chọn 34 Tỉnh/Thành phố (2025)"
              value={selectedProvince.province_code}
              onChange={(e) => handleSelectProvince(e.target.value)}
              className="h-[34px] px-3 rounded-full bg-white text-[#0D2542] text-xs font-bold border border-[#B8DCF4] outline-none cursor-pointer max-w-[162px]"
            >
              {PROVINCES_34.map((p) => (
                <option key={p.province_code} value={p.province_code}>
                  {p.short_name}
                </option>
              ))}
            </select>

            <ChevronRight className="w-3.5 h-3.5 text-[#0D2542]/60 shrink-0" />

            {/* Optional Legacy District (ONLY shown when user switches to 'Huyện cũ') */}
            {adminEraMode === "legacy" && (
              <>
                <select
                  aria-label="Chọn Quận/Huyện cũ"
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
                    locateAndScan(`${found.name}, ${found.legacy_province_name}`, found.name, true, "DISTRICT");
                  }}
                  className="h-[34px] px-2.5 rounded-full bg-white text-[#0D2542] text-xs font-semibold border border-[#B8DCF4] outline-none cursor-pointer max-w-[155px]"
                >
                  <option value="">Huyện cũ ({divisions?.counts.legacy_districts_total ?? "..."})</option>
                  {(divisions?.legacy_districts || []).map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.name} {selectedProvince.is_merged ? `(${d.legacy_province_name})` : ""}
                    </option>
                  ))}
                </select>
                <ChevronRight className="w-3.5 h-3.5 text-[#0D2542]/60 shrink-0" />
              </>
            )}

            {/* 2. Ward / Commune / Special Zone (New 2025 by default!) */}
            <select
              aria-label="Chọn Phường/Xã/Đặc khu mới 2025"
              disabled={adminEraMode === "legacy" && Boolean(selectedDistrict) && loadingWards}
              value={selectedWardName || ""}
              onChange={(e) => {
                const wName = e.target.value;
                if (!wName) {
                  setSelectedWardName(null);
                  return;
                }
                setSelectedWardName(wName);
                const q =
                  adminEraMode === "legacy" && selectedDistrict
                    ? `${wName}, ${selectedDistrict.name}, ${selectedDistrict.legacyProvinceName}`
                    : wName;
                locateAndScan(
                  q,
                  `${wName}${adminEraMode === "legacy" && selectedDistrict ? ` · ${selectedDistrict.name}` : ` · ${selectedProvince.short_name}`}`,
                  true,
                  "WARD_2025"
                );
              }}
              className="h-[34px] px-2.5 rounded-full bg-white text-[#0D2542] text-xs font-semibold border border-[#B8DCF4] outline-none cursor-pointer max-w-[195px]"
            >
              <option value="">
                {adminEraMode === "legacy" && selectedDistrict
                  ? `Xã/Phường (${districtWards?.total ?? "..."})`
                  : `Phường/Xã mới 2025 (${divisions?.counts.new_wards_total ?? "..."})`}
              </option>
              {(adminEraMode === "legacy" && selectedDistrict
                ? districtWards?.wards || []
                : divisions?.new_wards || []
              ).map((w) => (
                <option key={w.code} value={w.name}>
                  {w.name}
                </option>
              ))}
            </select>

            {/* 4. Live Autocomplete Place / Street Search */}
            <div ref={desktopSearchRef} className="relative flex-1">
              <form
                onSubmit={handleQuickSearch}
                className="flex items-center bg-white rounded-full border border-[#B8DCF4] pl-3 pr-1 h-[34px]"
              >
                <Search className="w-3.5 h-3.5 text-[#52A4E0] shrink-0" />
                <input
                  type="text"
                  value={streetInput}
                  onFocus={() => setShowSuggest(true)}
                  onChange={(e) => {
                    setStreetInput(e.target.value);
                    setShowSuggest(true);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Tìm địa điểm, đường, phường, tọa độ..."
                  className="w-full px-2 text-xs text-[#0D2542] placeholder:text-[#64748B] bg-transparent outline-none"
                />
                {streetInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setStreetInput("");
                      setSuggestions([]);
                    }}
                    aria-label="Xóa ô tìm kiếm"
                    className="p-1 text-[#64748B] hover:text-[#0D2542] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="h-[26px] px-3 rounded-full bg-[#6CB7EC] hover:bg-[#52A4E0] border border-[#0D2542] text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Radar className="w-3 h-3" />}
                  TÌM NGAY
                </button>
              </form>

              {showSuggest &&
                streetInput.trim().length >= 1 &&
                (loadingSuggest || localStreetMatches.length > 0 || suggestions.length > 0) && (
                <div className="absolute left-0 right-0 top-[40px] z-50 rounded-2xl border-[1.5px] border-[#0D2542] bg-white shadow-[0_6px_0_rgba(13,37,66,0.16)] overflow-hidden">
                  {loadingSuggest && totalSuggestCount === 0 ? (
                    <div className="px-3.5 py-2.5 text-xs text-[#415D78] flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#52A4E0]" />
                      Đang gợi ý tên đường &amp; địa điểm tại Việt Nam...
                    </div>
                  ) : (
                    <div className="max-h-[300px] overflow-y-auto divide-y divide-[#EBF5FB]">
                      {localStreetMatches.map((st, idx) => (
                        <button
                          key={`local-st-${st.street_id}`}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handlePickLocalStreet(st)}
                          className={`w-full px-3.5 py-2.5 text-left flex items-start gap-2.5 transition-colors cursor-pointer ${
                            idx === activeSuggestIdx ? "bg-[#FFFBE0]" : "bg-[#F8FCFF] hover:bg-[#EFF8FF]"
                          }`}
                        >
                          <Route className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-extrabold text-[#0D2542] truncate">{st.name}</div>
                            <div className="text-[10.5px] text-[#475569] truncate">
                              {st.road_class_vi} · Rộng ~{st.estimated_width_m}m · Dài {st.total_length_m}m
                            </div>
                          </div>
                          <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-[#FFF6BC] border border-[#0D2542]/40 text-[9.5px] font-extrabold text-[#0D2542]">
                            Đường quanh đây
                          </span>
                        </button>
                      ))}
                      {suggestions.map((item, idx) => {
                        const combinedIdx = localStreetMatches.length + idx;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => handlePickSuggestion(item)}
                            className={`w-full px-3.5 py-2.5 text-left flex items-start gap-2.5 transition-colors cursor-pointer ${
                              combinedIdx === activeSuggestIdx ? "bg-[#FFFBE0]" : "hover:bg-[#EFF8FF]"
                            }`}
                          >
                            <MapPin className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-extrabold text-[#0D2542] truncate">{item.title}</div>
                              <div className="text-[10.5px] text-[#475569] truncate">{item.subtitle}</div>
                            </div>
                            <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-[#E7F5FE] border border-[#B8DCF4] text-[9.5px] font-bold text-[#0D2542]">
                              Nhảy tới
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Right: Crisp Pill Navigation + Signature Soft Cream User Pill */}
        <div className="flex items-center gap-2">
          <nav className="hidden md:flex items-center gap-1">
            {visibleTabs.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`h-[34px] px-3 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? "bg-[#0D2542] text-[#FFF6BC] border-[1.5px] border-[#0D2542] shadow-[0_2px_0_rgba(13,37,66,0.25)]"
                      : "text-[#0D2542] hover:bg-white/75 border-[1.5px] border-transparent"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => {
              setActiveTab("map");
              setInspectorTab("history");
            }}
            title="Mở lịch sử vị trí & điểm đã ghim"
            className="h-[34px] px-2.5 rounded-full bg-white hover:bg-[#FFFBE0] border-[1.5px] border-[#0D2542] text-[#0D2542] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <History className="w-3.5 h-3.5 text-[#52A4E0]" />
            <span className="hidden lg:inline">Lịch sử</span>
          </button>

          <button
            type="button"
            onClick={logout}
            title={`Đăng xuất (${user?.full_name})`}
            className="cabin-pill-cream h-[34px] px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span className="hidden lg:inline max-w-[96px] truncate">
              {user?.full_name.split(" ").slice(-2).join(" ")}
            </span>
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Tablet / Mobile Secondary Row for Map Location Bar */}
      {activeTab === "map" && (
        <div className="xl:hidden px-3 pb-2.5 flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Chọn Tỉnh"
            value={selectedProvince.province_code}
            onChange={(e) => handleSelectProvince(e.target.value)}
            className="h-[36px] px-2.5 rounded-full bg-white border-[1.5px] border-[#0D2542] text-[#0D2542] text-xs font-bold flex-1 min-w-[110px]"
          >
            {PROVINCES_34.map((p) => (
              <option key={p.province_code} value={p.province_code}>
                {p.short_name}
              </option>
            ))}
          </select>

          <select
            aria-label="Chọn Phường/Xã mới 2025"
            value={selectedWardName || ""}
            onChange={(e) => {
              const wName = e.target.value;
              if (!wName) {
                setSelectedWardName(null);
                return;
              }
              setSelectedWardName(wName);
              const q =
                adminEraMode === "legacy" && selectedDistrict
                  ? `${wName}, ${selectedDistrict.name}, ${selectedDistrict.legacyProvinceName}`
                  : wName;
              locateAndScan(q, `${wName} · ${selectedProvince.short_name}`, true, "WARD_2025");
            }}
            className="h-[36px] px-2.5 rounded-full bg-white border-[1.5px] border-[#0D2542] text-[#0D2542] text-xs font-semibold flex-1 min-w-[130px]"
          >
            <option value="">Phường/Xã 2025 ({divisions?.counts.new_wards_total ?? "..."})</option>
            {(divisions?.new_wards || []).map((w) => (
              <option key={w.code} value={w.name}>
                {w.name}
              </option>
            ))}
          </select>

          <div ref={mobileSearchRef} className="relative w-full sm:w-auto sm:flex-1">
            <form
              onSubmit={handleQuickSearch}
              className="w-full flex items-center bg-white border-[1.5px] border-[#0D2542] rounded-full pl-3 pr-1 h-[36px]"
            >
              <Search className="w-3.5 h-3.5 text-[#52A4E0] shrink-0" />
              <input
                type="text"
                value={streetInput}
                onFocus={() => setShowSuggest(true)}
                onChange={(e) => {
                  setStreetInput(e.target.value);
                  setShowSuggest(true);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder="Tìm địa điểm, đường, phường..."
                className="w-full px-2 text-xs text-[#0D2542] bg-transparent outline-none"
              />
              <button
                type="submit"
                disabled={busy}
                className="h-[28px] px-3 rounded-full bg-[#6CB7EC] border border-[#0D2542] text-white text-xs font-bold shrink-0 cursor-pointer"
              >
                {busy ? "..." : "Tìm"}
              </button>
            </form>

            {showSuggest &&
              streetInput.trim().length >= 1 &&
              (loadingSuggest || localStreetMatches.length > 0 || suggestions.length > 0) && (
              <div className="absolute left-0 right-0 top-[42px] z-50 rounded-2xl border-[1.5px] border-[#0D2542] bg-white shadow-[0_6px_0_rgba(13,37,66,0.16)] overflow-hidden">
                {loadingSuggest && totalSuggestCount === 0 ? (
                  <div className="px-3.5 py-2.5 text-xs text-[#415D78] flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#52A4E0]" />
                    Đang gợi ý tên đường &amp; địa điểm...
                  </div>
                ) : (
                  <div className="max-h-[260px] overflow-y-auto divide-y divide-[#EBF5FB]">
                    {localStreetMatches.map((st) => (
                      <button
                        key={`m-local-st-${st.street_id}`}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handlePickLocalStreet(st)}
                        className="w-full px-3.5 py-2.5 text-left flex items-start gap-2 bg-[#F8FCFF] hover:bg-[#EFF8FF] cursor-pointer"
                      >
                        <Route className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-extrabold text-[#0D2542] truncate">{st.name}</div>
                          <div className="text-[10.5px] text-[#475569] truncate">
                            {st.road_class_vi} · Đường quanh đây
                          </div>
                        </div>
                      </button>
                    ))}
                    {suggestions.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handlePickSuggestion(item)}
                        className="w-full px-3.5 py-2.5 text-left flex items-start gap-2 hover:bg-[#EFF8FF] cursor-pointer"
                      >
                        <MapPin className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-extrabold text-[#0D2542] truncate">{item.title}</div>
                          <div className="text-[10.5px] text-[#475569] truncate">{item.subtitle}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
