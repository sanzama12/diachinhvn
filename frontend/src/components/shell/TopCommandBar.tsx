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
    setInspectorTab,
    triggerFlyTo,
  } = useMapStore();

  const [streetInput, setStreetInput] = useState("");
  const [locating, setLocating] = useState(false);

  const visibleTabs = NAV_TABS.filter((t) => !t.adminOnly || user?.role === "ADMIN");

  // Live GSO v1 (Quận/Huyện) & v2 (Xã/Phường mới)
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

  async function locateAndScan(placeQuery: string, label: string, autoScan = true) {
    setLocating(true);
    try {
      const loc = await diachinhApi.locateInProvince(selectedProvince.province_code, placeQuery);
      setLocatedLocality({ ...loc, queryLabel: label });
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

    // Direct lat, lng coordinate jump
    const coordMatch = raw.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (coordMatch) {
      const a = parseFloat(coordMatch[1]);
      const b = parseFloat(coordMatch[2]);
      if (a >= 7 && a <= 24.5 && b >= 101 && b <= 115) {
        triggerFlyTo(b, a, 17);
        setActiveTab("map");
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
    <header className="shrink-0 z-40 bg-gradient-to-r from-[#0C4A6E] via-[#135D82] to-[#1D74A0] text-white border-b border-[#38BDF8]/25 shadow-sm">
      {/* Main Row (56px) */}
      <div className="h-[56px] px-3 lg:px-4 flex items-center justify-between gap-2.5">
        {/* Brand */}
        <button
          type="button"
          onClick={() => setActiveTab("map")}
          className="flex items-center gap-2.5 shrink-0 cursor-pointer group"
        >
          <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center group-hover:bg-white/25 transition-colors">
            <Compass className="w-5 h-5 text-[#7DD3FC]" />
          </div>
          <div className="text-left hidden sm:block">
            <div className="text-sm font-bold tracking-tight leading-none text-white">DiaChinhVN Pro</div>
            <div className="text-[10px] text-[#BAE6FD] mt-0.5 font-medium">34 Tỉnh/TP · VN-2000 GIS</div>
          </div>
        </button>

        {/* Desktop Inline Cascading Selector: Tỉnh -> Huyện -> Xã -> Đường (Clean 1-Line!) */}
        {activeTab === "map" && (
          <div className="hidden xl:flex items-center gap-1.5 flex-1 max-w-[760px] bg-white/12 backdrop-blur-md border border-white/20 rounded-xl p-1">
            {/* 1. Province */}
            <select
              aria-label="Chọn Tỉnh/Thành phố"
              value={selectedProvince.province_code}
              onChange={(e) => selectProvince(e.target.value)}
              className="h-[36px] px-2.5 rounded-lg bg-white text-[#0C4A6E] text-xs font-bold border-0 outline-none cursor-pointer max-w-[170px]"
            >
              {PROVINCES_34.map((p) => (
                <option key={p.province_code} value={p.province_code}>
                  {p.short_name}
                </option>
              ))}
            </select>

            <ChevronRight className="w-3.5 h-3.5 text-[#BAE6FD] shrink-0" />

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
              className="h-[36px] px-2.5 rounded-lg bg-white/95 text-[#0F172A] text-xs font-medium border-0 outline-none cursor-pointer max-w-[165px]"
            >
              <option value="">
                Quận / Huyện ({divisions?.counts.legacy_districts_total ?? "..."})
              </option>
              {(divisions?.legacy_districts || []).map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name} {selectedProvince.is_merged ? `(${d.legacy_province_name})` : ""}
                </option>
              ))}
            </select>

            <ChevronRight className="w-3.5 h-3.5 text-[#BAE6FD] shrink-0" />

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
              className="h-[36px] px-2.5 rounded-lg bg-white/95 text-[#0F172A] text-xs font-medium border-0 outline-none cursor-pointer max-w-[165px]"
            >
              <option value="">
                {selectedDistrict
                  ? `Xã / Phường (${districtWards?.total ?? "..."})`
                  : `Xã mới 2025 (${divisions?.counts.new_wards_total ?? "..."})`}
              </option>
              {(selectedDistrict ? districtWards?.wards || [] : divisions?.new_wards || []).map((w) => (
                <option key={w.code} value={w.name}>
                  {w.name}
                </option>
              ))}
            </select>

            {/* 4. Street / Coordinate Search */}
            <form onSubmit={handleQuickSearch} className="flex-1 flex items-center bg-white rounded-lg pl-2.5 pr-1 h-[36px]">
              <Search className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
              <input
                type="text"
                value={streetInput}
                onChange={(e) => setStreetInput(e.target.value)}
                placeholder="Gõ tên đường, hẻm hoặc tọa độ..."
                className="w-full px-2 text-xs text-[#0F172A] placeholder:text-[#64748B] bg-transparent outline-none"
              />
              <button
                type="submit"
                disabled={busy}
                className="h-[28px] px-2.5 rounded-md bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Radar className="w-3 h-3" />}
                Tìm
              </button>
            </form>
          </div>
        )}

        {/* Right: Clean Text Workspace Navigation Pills + Logout */}
        <div className="flex items-center gap-1.5">
          <nav className="hidden md:flex items-center gap-1 bg-white/10 p-1 rounded-xl border border-white/15">
            {visibleTabs.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`h-[34px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? "bg-white text-[#0C4A6E] shadow-xs"
                      : "text-[#E0F2FE] hover:bg-white/15 hover:text-white"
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
            className="h-[38px] px-2.5 rounded-xl bg-white/12 hover:bg-white/22 border border-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span className="hidden lg:inline max-w-[100px] truncate">{user?.full_name.split(" ").slice(-2).join(" ")}</span>
            <LogOut className="w-3.5 h-3.5 text-[#BAE6FD]" />
          </button>
        </div>
      </div>

      {/* Tablet / Mobile Secondary Row for Map Location Bar (Clean, Zero Map Clutter!) */}
      {activeTab === "map" && (
        <div className="xl:hidden px-3 pb-2.5 flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Chọn Tỉnh"
            value={selectedProvince.province_code}
            onChange={(e) => selectProvince(e.target.value)}
            className="h-[38px] px-2.5 rounded-xl bg-white text-[#0C4A6E] text-xs font-bold flex-1 min-w-[115px]"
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
            className="h-[38px] px-2.5 rounded-xl bg-white/95 text-[#0F172A] text-xs font-medium flex-1 min-w-[120px]"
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
            className="h-[38px] px-2.5 rounded-xl bg-white/95 text-[#0F172A] text-xs font-medium flex-1 min-w-[120px]"
          >
            <option value="">Xã/Phường</option>
            {(selectedDistrict ? districtWards?.wards || [] : divisions?.new_wards || []).map((w) => (
              <option key={w.code} value={w.name}>
                {w.name}
              </option>
            ))}
          </select>

          <form onSubmit={handleQuickSearch} className="w-full sm:w-auto sm:flex-1 flex items-center bg-white rounded-xl pl-2.5 pr-1 h-[38px]">
            <Search className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
            <input
              type="text"
              value={streetInput}
              onChange={(e) => setStreetInput(e.target.value)}
              placeholder="Gõ tên đường, hẻm trong khu vực..."
              className="w-full px-2 text-xs text-[#0F172A] bg-transparent outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="h-[30px] px-3 rounded-lg bg-[#0EA5E9] text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              {busy ? "..." : "Tìm"}
            </button>
          </form>
        </div>
      )}
    </header>
  );
}
