"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  ChevronRight,
  Compass,
  Loader2,
  LogOut,
  Map as MapIcon,
  Radar,
  Scale,
  ScanLine,
  Search,
  ShieldCheck,
} from "lucide-react";

import { diachinhApi } from "@/lib/api-client";
import { PROVINCES_34 } from "@/lib/provinces-34";
import { useAuthStore } from "@/store/useAuthStore";
import { useMapStore } from "@/store/useMapStore";
import type { WorkspaceTab } from "@/types/domain";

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

  const visibleTabs = NAV_TABS.filter((t) => !t.adminOnly || user?.role === "ADMIN");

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

  function fireFastPlanningCheck(lat: number, lng: number) {
    if (!hasPermission("perm_planning_map")) return;
    setIsCheckingPlanning(true);
    diachinhApi
      .fastPlanningLookup(lat, lng, selectedProvince.province_code)
      .then((res) => setFastPlanningResult(res))
      .catch(() => {
        // Safe fallback if backend unavailable
      })
      .finally(() => setIsCheckingPlanning(false));
  }

  async function locateAndScan(placeQuery: string, label: string, autoScan = true) {
    setLocating(true);
    try {
      const loc = await diachinhApi.locateInProvince(selectedProvince.province_code, placeQuery);
      setLocatedLocality({ ...loc, queryLabel: label });
      if (loc.found) {
        // Fire ultra-fast RAM O(1) planning & unpublished-alert check immediately in parallel!
        fireFastPlanningCheck(loc.lat, loc.lng);
      }
      if (autoScan && loc.found) {
        setIsScanningMicro(true);
        try {
          const explored = await diachinhApi.microExploreArea({
            lat: loc.lat,
            lng: loc.lng,
            provinceCode: selectedProvince.province_code,
            radiusM: 450,
            includeFootprints: true,
            zoom: 16,
          });
          setMicroExplore(explored);
          setInspectorTab("explore");
        } finally {
          setIsScanningMicro(false);
        }
      }
    } finally {
      setLocating(false);
    }
  }

  async function handleQuickSearch(e: React.FormEvent) {
    e.preventDefault();
    const raw = streetInput.trim();
    if (!raw) return;

    const coordMatch = raw.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (coordMatch) {
      const a = parseFloat(coordMatch[1]);
      const b = parseFloat(coordMatch[2]);
      if (a >= 7 && a <= 24.5 && b >= 101 && b <= 115) {
        triggerFlyTo(b, a, 17);
        setActiveTab("map");
        fireFastPlanningCheck(a, b);
        setIsScanningMicro(true);
        try {
          const explored = await diachinhApi.microExploreArea({
            lat: a,
            lng: b,
            provinceCode: selectedProvince.province_code,
            radiusM: 400,
            includeFootprints: true,
            zoom: 17,
          });
          setMicroExplore(explored);
          setInspectorTab("explore");
        } finally {
          setIsScanningMicro(false);
        }
        return;
      }
    }

    const contextQuery = selectedWardName
      ? `${raw}, ${selectedWardName}${selectedDistrict ? `, ${selectedDistrict.name}` : ""}`
      : selectedDistrict
        ? `${raw}, ${selectedDistrict.name}`
        : raw;

    setActiveTab("map");
    await locateAndScan(contextQuery, raw, true);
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
              onChange={(e) => selectProvince(e.target.value)}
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

            {/* 4. Street Search */}
            <form
              onSubmit={handleQuickSearch}
              className="flex-1 flex items-center bg-white rounded-full border border-[#B8DCF4] pl-3 pr-1 h-[34px]"
            >
              <Search className="w-3.5 h-3.5 text-[#52A4E0] shrink-0" />
              <input
                type="text"
                value={streetInput}
                onChange={(e) => setStreetInput(e.target.value)}
                placeholder="Nhập tên đường, hẻm, tọa độ..."
                className="w-full px-2 text-xs text-[#0D2542] placeholder:text-[#64748B] bg-transparent outline-none"
              />
              <button
                type="submit"
                disabled={busy}
                className="h-[26px] px-3 rounded-full bg-[#6CB7EC] hover:bg-[#52A4E0] border border-[#0D2542] text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Radar className="w-3 h-3" />}
                TÌM NGAY
              </button>
            </form>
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
            onChange={(e) => selectProvince(e.target.value)}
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

          <form
            onSubmit={handleQuickSearch}
            className="w-full sm:w-auto sm:flex-1 flex items-center bg-white border-[1.5px] border-[#0D2542] rounded-full pl-3 pr-1 h-[36px]"
          >
            <Search className="w-3.5 h-3.5 text-[#52A4E0] shrink-0" />
            <input
              type="text"
              value={streetInput}
              onChange={(e) => setStreetInput(e.target.value)}
              placeholder="Gõ tên đường, hẻm trong khu vực..."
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
        </div>
      )}
    </header>
  );
}
