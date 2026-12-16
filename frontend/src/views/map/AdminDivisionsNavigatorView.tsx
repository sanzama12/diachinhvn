"use client";

import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronRight,
  Compass,
  Loader2,
  MapPin,
  Navigation,
  Search,
} from "lucide-react";

import { diachinhApi } from "@/controllers/api.controller";
import { useMapStore } from "@/models/map.store";
import type { LegacyDistrictItem } from "@/models/domain.model";

function foldVietnamese(text: string): string {
  return text
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function AdminDivisionsNavigator() {
  const {
    selectedProvince,
    selectedDistrict,
    setSelectedDistrict,
    selectedWardName,
    setSelectedWardName,
    locatedLocality,
    setLocatedLocality,
  } = useMapStore();

  const [mode, setMode] = useState<"districts" | "new_wards">("districts");
  const [filterText, setFilterText] = useState("");
  const [streetQuery, setStreetQuery] = useState("");
  const [locatingLabel, setLocatingLabel] = useState<string | null>(null);

  // Fetch all Districts (v1) & New Wards (v2) immediately when Province changes
  const { data: divisions, isLoading: loadingDivisions } = useQuery({
    queryKey: ["province-divisions", selectedProvince.province_code],
    queryFn: () => diachinhApi.getProvinceDivisions(selectedProvince.province_code),
    staleTime: 1000 * 60 * 60,
  });

  // Fetch Wards inside the selected District
  const { data: districtWards, isLoading: loadingDistrictWards } = useQuery({
    queryKey: ["district-wards", selectedDistrict?.code],
    queryFn: () => diachinhApi.getDistrictWards(selectedDistrict!.code),
    enabled: Boolean(selectedDistrict?.code),
    staleTime: 1000 * 60 * 60,
  });

  const filteredDistricts = useMemo(() => {
    const list = divisions?.legacy_districts || [];
    const q = foldVietnamese(filterText.trim());
    if (!q) return list;
    return list.filter((d) => foldVietnamese(`${d.name} ${d.legacy_province_name}`).includes(q));
  }, [divisions, filterText]);

  const filteredDistrictWards = useMemo(() => {
    const list = districtWards?.wards || [];
    const q = foldVietnamese(filterText.trim());
    if (!q) return list;
    return list.filter((w) => foldVietnamese(w.name).includes(q));
  }, [districtWards, filterText]);

  const filteredNewWards = useMemo(() => {
    const list = divisions?.new_wards || [];
    const q = foldVietnamese(filterText.trim());
    if (!q) return list;
    return list.filter((w) => foldVietnamese(w.name).includes(q));
  }, [divisions, filterText]);

  async function flyToQuery(query: string, displayLabel: string) {
    setLocatingLabel(displayLabel);
    try {
      const located = await diachinhApi.locateInProvince(selectedProvince.province_code, query);
      setLocatedLocality({ ...located, queryLabel: displayLabel });
    } finally {
      setLocatingLabel(null);
    }
  }

  async function handleSelectDistrict(d: LegacyDistrictItem) {
    setSelectedDistrict({
      code: d.code,
      name: d.name,
      legacyProvinceName: d.legacy_province_name,
    });
    setFilterText("");
    await flyToQuery(`${d.name}, ${d.legacy_province_name}`, `${d.name} (${d.legacy_province_name})`);
  }

  async function handleSelectWardInDistrict(wardName: string) {
    setSelectedWardName(wardName);
    const districtPart = selectedDistrict ? `, ${selectedDistrict.name}, ${selectedDistrict.legacyProvinceName}` : "";
    await flyToQuery(`${wardName}${districtPart}`, `${wardName}${selectedDistrict ? ` · ${selectedDistrict.name}` : ""}`);
  }

  async function handleSelectNewWard(wardName: string) {
    setSelectedWardName(wardName);
    await flyToQuery(wardName, `${wardName} · ${selectedProvince.short_name}`);
  }

  async function handleStreetSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!streetQuery.trim()) return;
    const context = selectedWardName
      ? `${streetQuery.trim()}, ${selectedWardName}${selectedDistrict ? `, ${selectedDistrict.name}` : ""}`
      : selectedDistrict
        ? `${streetQuery.trim()}, ${selectedDistrict.name}`
        : streetQuery.trim();
    await flyToQuery(context, context);
  }

  return (
    <div className="rounded-2xl border border-[#D4E6F1] bg-white p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-[#1B4965] inline-flex items-center gap-1.5">
            <Navigation className="w-3.5 h-3.5 text-[#5BA4CF]" />
            Gợi ý Quận/Huyện &amp; Xã/Phường ({selectedProvince.short_name})
          </h4>
          {divisions && (
            <p className="text-[10.5px] text-[#475569] tabular-data mt-0.5">
              {divisions.counts.legacy_districts_total} Quận/Huyện · {divisions.counts.new_wards_total} Phường/Xã mới (GSO)
            </p>
          )}
        </div>
        {locatingLabel && <Loader2 className="w-4 h-4 text-[#5BA4CF] animate-spin shrink-0" />}
      </div>

      {/* Mode Switcher: Quận/Huyện -> Xã (3-tier) vs Xã/Phường mới 2025 (2-tier) */}
      <div className="grid grid-cols-2 p-0.5 rounded-xl bg-[#F4F9FD] border border-[#D4E6F1] text-[11px]">
        <button
          type="button"
          onClick={() => {
            setMode("districts");
            setFilterText("");
          }}
          className={`min-h-[34px] rounded-lg font-semibold transition-colors cursor-pointer ${
            mode === "districts" ? "bg-white text-[#1B4965] shadow-2xs border border-[#D4E6F1]" : "text-[#475569]"
          }`}
        >
          Quận/Huyện → Xã
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("new_wards");
            setFilterText("");
          }}
          className={`min-h-[34px] rounded-lg font-semibold transition-colors cursor-pointer ${
            mode === "new_wards" ? "bg-white text-[#1B4965] shadow-2xs border border-[#D4E6F1]" : "text-[#475569]"
          }`}
        >
          Xã/Phường mới (2025)
        </button>
      </div>

      {/* Quick Filter Input */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-[#5BA4CF] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder={
            mode === "new_wards"
              ? `Lọc nhanh xã/phường mới trong ${selectedProvince.short_name}...`
              : selectedDistrict
                ? `Lọc xã/phường trong ${selectedDistrict.name}...`
                : `Lọc quận/huyện/thị xã trong ${selectedProvince.short_name}...`
          }
          className="w-full min-h-[38px] pl-8 pr-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs focus:bg-white focus:border-[#5BA4CF]"
        />
      </div>

      {/* Loading State */}
      {loadingDivisions ? (
        <div className="space-y-1.5 py-2">
          <div className="h-8 rounded-lg skeleton-shimmer" />
          <div className="h-8 rounded-lg skeleton-shimmer" />
          <div className="h-8 rounded-lg skeleton-shimmer" />
        </div>
      ) : mode === "districts" ? (
        <div className="space-y-2">
          {/* Breadcrumb when a district is chosen */}
          {selectedDistrict && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#EBF5FB] text-xs">
              <div className="flex items-center gap-1 min-w-0 font-semibold text-[#1B4965]">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDistrict(null);
                    setFilterText("");
                  }}
                  className="text-[#3D8BBE] hover:underline shrink-0 cursor-pointer"
                >
                  Tất cả Huyện
                </button>
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#5BA4CF]" />
                <span className="truncate">{selectedDistrict.name}</span>
              </div>
              <span className="text-[10px] font-mono text-[#475569] shrink-0">
                {districtWards?.total ?? "..."} xã/phường
              </span>
            </div>
          )}

          {/* Either District List or Ward List inside District */}
          <div className="max-h-[190px] overflow-y-auto pr-1 space-y-1">
            {!selectedDistrict ? (
              filteredDistricts.length === 0 ? (
                <div className="text-xs text-[#64748B] py-3 text-center">Không tìm thấy quận/huyện phù hợp.</div>
              ) : (
                filteredDistricts.map((d) => (
                  <button
                    key={d.code}
                    type="button"
                    onClick={() => handleSelectDistrict(d)}
                    className="w-full px-3 py-2 rounded-xl border border-[#EBF5FB] hover:border-[#5BA4CF] hover:bg-[#F4F9FD] flex items-center justify-between text-left transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#1B4965] truncate">{d.name}</div>
                      {selectedProvince.is_merged && (
                        <div className="text-[10px] text-[#64748B]">Thuộc {d.legacy_province_name} cũ</div>
                      )}
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#5BA4CF] shrink-0" />
                  </button>
                ))
              )
            ) : loadingDistrictWards ? (
              <div className="py-4 flex items-center justify-center gap-2 text-xs text-[#475569]">
                <Loader2 className="w-4 h-4 animate-spin text-[#5BA4CF]" />
                Đang tải danh sách Xã/Phường...
              </div>
            ) : filteredDistrictWards.length === 0 ? (
              <div className="text-xs text-[#64748B] py-3 text-center">Không khớp xã/phường nào.</div>
            ) : (
              filteredDistrictWards.map((w) => {
                const isSelected = selectedWardName === w.name;
                return (
                  <button
                    key={w.code}
                    type="button"
                    onClick={() => handleSelectWardInDistrict(w.name)}
                    className={`w-full px-3 py-2 rounded-xl border flex items-center justify-between text-left transition-colors cursor-pointer ${
                      isSelected
                        ? "border-[#5BA4CF] bg-[#EBF5FB] text-[#1B4965]"
                        : "border-[#EBF5FB] hover:border-[#5BA4CF] hover:bg-[#F4F9FD] text-[#0F172A]"
                    }`}
                  >
                    <span className="text-xs font-medium truncate">{w.name}</span>
                    <MapPin className="w-3.5 h-3.5 text-[#5BA4CF] shrink-0" />
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : (
        /* Post-2025 New Wards List */
        <div className="max-h-[210px] overflow-y-auto pr-1 space-y-1">
          {filteredNewWards.length === 0 ? (
            <div className="text-xs text-[#64748B] py-3 text-center">Không tìm thấy xã/phường mới phù hợp.</div>
          ) : (
            filteredNewWards.slice(0, 80).map((w) => {
              const isSelected = selectedWardName === w.name;
              return (
                <button
                  key={w.code}
                  type="button"
                  onClick={() => handleSelectNewWard(w.name)}
                  className={`w-full px-3 py-2 rounded-xl border flex items-center justify-between text-left transition-colors cursor-pointer ${
                    isSelected
                      ? "border-[#5BA4CF] bg-[#EBF5FB] text-[#1B4965]"
                      : "border-[#EBF5FB] hover:border-[#5BA4CF] hover:bg-[#F4F9FD] text-[#0F172A]"
                  }`}
                >
                  <span className="text-xs font-medium truncate">{w.name}</span>
                  <span className="text-[10px] text-[#3D8BBE] font-mono shrink-0">#{w.code}</span>
                </button>
              );
            })
          )}
        </div>
      )}

      {/* Street / Micro-area Jump inside Selected District/Ward */}
      <form onSubmit={handleStreetSearch} className="pt-2 border-t border-[#EBF5FB] flex gap-1.5">
        <input
          type="text"
          value={streetQuery}
          onChange={(e) => setStreetQuery(e.target.value)}
          placeholder="Gõ tên đường / hẻm (VD: Đường Bạch Đằng)..."
          className="flex-1 min-w-0 min-h-[36px] px-2.5 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs"
        />
        <button
          type="submit"
          disabled={!streetQuery.trim() || Boolean(locatingLabel)}
          className="px-3 min-h-[36px] rounded-xl bg-[#5BA4CF] hover:bg-[#3D8BBE] disabled:opacity-50 text-white text-xs font-semibold shrink-0 cursor-pointer"
        >
          Định vị
        </button>
      </form>

      {/* Located Coordinates Readout (WGS-84 + VN-2000) */}
      {locatedLocality && (
        <div className="rounded-xl bg-[#F4F9FD] border border-[#5BA4CF]/50 p-3 text-[11px] space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-[#1B4965]">
            <Compass className="w-3.5 h-3.5 text-[#3D8BBE] shrink-0" />
            <span className="truncate">{locatedLocality.queryLabel}</span>
          </div>
          <div className="font-mono tabular-data text-[#334155]">
            WGS-84: {locatedLocality.lat}, {locatedLocality.lng}
          </div>
          <div className="font-mono tabular-data text-[#1B4965] font-semibold">
            VN-2000 ({locatedLocality.vn2000.central_meridian_deg}°): X {locatedLocality.vn2000.x_northing.toFixed(2)} · Y{" "}
            {locatedLocality.vn2000.y_easting.toFixed(2)}
          </div>
          <div className="text-[10px] text-[#64748B] truncate">
            H3: {locatedLocality.spatial_index.h3_res8} · {locatedLocality.source}
          </div>
        </div>
      )}
    </div>
  );
}
