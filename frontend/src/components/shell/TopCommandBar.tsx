"use client";

import React, { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  ChevronRight,
  Compass,
  Loader2,
  LogOut,
  Map as MapIcon,
  MapPin,
  Radar,
  Scale,
  ScanLine,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";

import { diachinhApi } from "@/lib/api-client";
import { PROVINCES_34, getProvinceByCode } from "@/lib/provinces-34";
import { useAuthStore } from "@/store/useAuthStore";
import { useMapStore } from "@/store/useMapStore";
import type { LocationSuggestionItem, WorkspaceTab } from "@/types/domain";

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
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const {
    activeTab,
    setActiveTab,
    selectedProvince,
    selectProvince,
    selectedDistrict,
    setSelectedDistrict,
    selectedWardName,
    setSelectedWardName,
    setLocatedLocality,
    jumpToSuggestion,
    setLocatingLabel,
    setMicroExplore,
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

  function handleSelectProvince(provinceCode: string) {
    locateSeqRef.current += 1;
    setShowSuggest(false);
    selectProvince(provinceCode);
    const prov = getProvinceByCode(provinceCode);
    fireFastPlanningCheck(prov.centroid_lat, prov.centroid_lng, prov.province_code);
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

  async function handlePickSuggestion(item: LocationSuggestionItem) {
    const seq = ++locateSeqRef.current;
    setShowSuggest(false);
    setStreetInput(item.title);
    // 1. ZERO-LATENCY MAP JUMP! (suggestions already hold exact lat, lng, bbox, zoom!)
    jumpToSuggestion(item);
    // 2. Fire < 1ms RAM planning & alert lookup in parallel
    fireFastPlanningCheck(item.lat, item.lng, item.province_code);
    // 3. Auto-scan streets & footprints if zoomed into ward/street/landmark level
    if (item.category !== "province") {
      await scanMicroAt(item.lat, item.lng, item.province_code, seq, Math.max(16, item.recommended_zoom));
    }
  }

  async function locateAndScan(placeQuery: string, label: string, autoScan = true) {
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

    // If user highlighted a suggestion with arrow keys, jump to it immediately!
    if (showSuggest && activeSuggestIdx >= 0 && suggestions[activeSuggestIdx]) {
      await handlePickSuggestion(suggestions[activeSuggestIdx]);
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
    await locateAndScan(contextQuery, raw, true);
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!showSuggest || suggestions.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveSuggestIdx((i) => (i + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveSuggestIdx((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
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

        {/* Desktop Inline Cascading Cabin Search Bar: Tỉnh -> Huyện -> Xã -> Đường */}
        {activeTab === "map" && (
          <div className="hidden xl:flex items-center gap-1.5 flex-1 max-w-[760px] bg-[#FFFBE0] border-[1.5px] border-[#0D2542] shadow-[0_2px_0_#0D2542] rounded-full px-2 py-1">
            {/* 1. Province */}
            <select
              aria-label="Chọn Tỉnh/Thành phố"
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

            {/* 2. District */}
            <select
              aria-label="Chọn Quận/Huyện"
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
                locateAndScan(`${found.name}, ${found.legacy_province_name}`, found.name, true);
              }}
              className="h-[34px] px-2.5 rounded-full bg-white text-[#0D2542] text-xs font-semibold border border-[#B8DCF4] outline-none cursor-pointer max-w-[160px]"
            >
              <option value="">Huyện ({divisions?.counts.legacy_districts_total ?? "..."})</option>
              {(divisions?.legacy_districts || []).map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name} {selectedProvince.is_merged ? `(${d.legacy_province_name})` : ""}
                </option>
              ))}
            </select>

            <ChevronRight className="w-3.5 h-3.5 text-[#0D2542]/60 shrink-0" />

            {/* 3. Ward */}
            <select
              aria-label="Chọn Xã/Phường"
              disabled={Boolean(selectedDistrict) && loadingWards}
              value={selectedWardName || ""}
              onChange={(e) => {
                const wName = e.target.value;
                if (!wName) {
                  setSelectedWardName(null);
                  return;
                }
                setSelectedWardName(wName);
                const q = selectedDistrict
                  ? `${wName}, ${selectedDistrict.name}, ${selectedDistrict.legacyProvinceName}`
                  : wName;
                locateAndScan(q, `${wName}${selectedDistrict ? ` · ${selectedDistrict.name}` : ""}`, true);
              }}
              className="h-[34px] px-2.5 rounded-full bg-white text-[#0D2542] text-xs font-semibold border border-[#B8DCF4] outline-none cursor-pointer max-w-[160px]"
            >
              <option value="">
                {selectedDistrict
                  ? `Xã (${districtWards?.total ?? "..."})`
                  : `Xã 2025 (${divisions?.counts.new_wards_total ?? "..."})`}
              </option>
              {(selectedDistrict ? districtWards?.wards || [] : divisions?.new_wards || []).map((w) => (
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

              {showSuggest && streetInput.trim().length >= 2 && (loadingSuggest || suggestions.length > 0) && (
                <div className="absolute left-0 right-0 top-[40px] z-50 rounded-2xl border-[1.5px] border-[#0D2542] bg-white shadow-[0_6px_0_rgba(13,37,66,0.16)] overflow-hidden">
                  {loadingSuggest && suggestions.length === 0 ? (
                    <div className="px-3.5 py-2.5 text-xs text-[#415D78] flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#52A4E0]" />
                      Đang gợi ý địa điểm tại Việt Nam...
                    </div>
                  ) : (
                    <div className="max-h-[280px] overflow-y-auto divide-y divide-[#EBF5FB]">
                      {suggestions.map((item, idx) => (
                        <button
                          key={item.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handlePickSuggestion(item)}
                          className={`w-full px-3.5 py-2.5 text-left flex items-start gap-2.5 transition-colors cursor-pointer ${
                            idx === activeSuggestIdx ? "bg-[#FFFBE0]" : "hover:bg-[#EFF8FF]"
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
                      ))}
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
            aria-label="Chọn Huyện"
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
              locateAndScan(`${found.name}, ${found.legacy_province_name}`, found.name, true);
            }}
            className="h-[36px] px-2.5 rounded-full bg-white border-[1.5px] border-[#0D2542] text-[#0D2542] text-xs font-semibold flex-1 min-w-[115px]"
          >
            <option value="">Huyện ({divisions?.counts.legacy_districts_total ?? "..."})</option>
            {(divisions?.legacy_districts || []).map((d) => (
              <option key={d.code} value={d.code}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Chọn Xã"
            value={selectedWardName || ""}
            onChange={(e) => {
              const wName = e.target.value;
              if (!wName) {
                setSelectedWardName(null);
                return;
              }
              setSelectedWardName(wName);
              const q = selectedDistrict
                ? `${wName}, ${selectedDistrict.name}, ${selectedDistrict.legacyProvinceName}`
                : wName;
              locateAndScan(q, wName, true);
            }}
            className="h-[36px] px-2.5 rounded-full bg-white border-[1.5px] border-[#0D2542] text-[#0D2542] text-xs font-semibold flex-1 min-w-[115px]"
          >
            <option value="">Xã/Phường</option>
            {(selectedDistrict ? districtWards?.wards || [] : divisions?.new_wards || []).map((w) => (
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

            {showSuggest && streetInput.trim().length >= 2 && (loadingSuggest || suggestions.length > 0) && (
              <div className="absolute left-0 right-0 top-[42px] z-50 rounded-2xl border-[1.5px] border-[#0D2542] bg-white shadow-[0_6px_0_rgba(13,37,66,0.16)] overflow-hidden">
                {loadingSuggest && suggestions.length === 0 ? (
                  <div className="px-3.5 py-2.5 text-xs text-[#415D78] flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#52A4E0]" />
                    Đang gợi ý địa điểm...
                  </div>
                ) : (
                  <div className="max-h-[240px] overflow-y-auto divide-y divide-[#EBF5FB]">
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
