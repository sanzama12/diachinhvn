"use client";

import React from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Compass,
  ExternalLink,
  MapPin,
  ShieldAlert,
} from "lucide-react";

import { AdminDivisionsNavigator } from "@/components/map/AdminDivisionsNavigator";
import {
  DisclaimerBanner,
  LockedFeatureCard,
  NoOfficialSourceCard,
  ProvenanceCard,
} from "@/components/ui/primitives";
import { LAND_USE_TT08 } from "@/lib/land-use-tt08";
import { formatMeridianDMS } from "@/lib/provinces-34";
import { useAuthStore } from "@/store/useAuthStore";
import { useMapStore } from "@/store/useMapStore";
import type { ZoningPolygonRecord } from "@/types/domain";

export function ParcelInspector({ zoningPolygons }: { zoningPolygons: ZoningPolygonRecord[] }) {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const {
    selectedProvince,
    activeParcel,
    selectedLandCode,
    setSelectedLandCode,
    setActiveTab,
  } = useMapStore();

  const canPlanning = hasPermission("perm_planning_map");

  return (
    <div className="space-y-4">
      {/* Selected Province Summary Header */}
      <div className="rounded-2xl border border-[#D4E6F1] bg-[#F4F9FD] p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-[#D4E6F1] text-[10px] font-semibold text-[#3D8BBE]">
              {selectedProvince.admin_type} · {selectedProvince.province_code}
            </span>
            <h3 className="mt-1.5 text-base font-bold text-[#1B4965]">{selectedProvince.name_vi}</h3>
            <p className="text-xs text-[#475569] mt-0.5">
              {selectedProvince.is_merged
                ? `Sáp nhập từ: ${selectedProvince.merged_from.join(", ")}`
                : `Vùng: ${selectedProvince.region}`}
            </p>
          </div>
          <a
            href={selectedProvince.official_portal_url}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 w-9 h-9 rounded-xl bg-white hover:bg-[#EBF5FB] border border-[#D4E6F1] flex items-center justify-center text-[#3D8BBE]"
            title="Mở Cổng thông tin quy hoạch tỉnh"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-white border border-[#D4E6F1] px-3 py-2">
            <div className="text-[10px] text-[#64748B]">Kinh tuyến trục VN-2000</div>
            <div className="font-mono font-bold text-[#1B4965] tabular-data mt-0.5">
              {formatMeridianDMS(selectedProvince.central_meridian_deg)} (Múi {selectedProvince.zone_width_deg}°)
            </div>
          </div>
          <div className="rounded-xl bg-white border border-[#D4E6F1] px-3 py-2">
            <div className="text-[10px] text-[#64748B]">Bảng giá đất Nhà nước</div>
            <div className="font-semibold text-[#1B4965] mt-0.5">
              {selectedProvince.price_sync_status === "OFFICIAL_SYNCED" ? (
                <span className="text-[#10B981]">Đã đồng bộ QĐ gốc</span>
              ) : (
                <span className="text-[#64748B]">Chưa đồng bộ</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Live Cascading District / Ward / Street Suggestions for Selected Province */}
      <AdminDivisionsNavigator />

      {/* Active Digitized Parcel Section */}
      {activeParcel && (
        <div className="rounded-2xl border border-[#5BA4CF] bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[#EBF5FB] text-[#1B4965] flex items-center justify-center">
                <Compass className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-[#1B4965]">
                  Tờ {activeParcel.map_sheet_no} · Thửa {activeParcel.parcel_no}
                </div>
                <div className="text-[11px] text-[#475569]">{activeParcel.province_name}</div>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-md bg-[#EBF5FB] text-[11px] font-mono font-semibold text-[#1B4965] tabular-data">
              {activeParcel.geometry.vertex_count} đỉnh
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 tabular-data">
            <div className="rounded-xl bg-[#F8FBFE] border border-[#D4E6F1] p-2.5">
              <div className="text-[10px] text-[#64748B]">Diện tích mặt phẳng VN-2000</div>
              <div className="text-base font-bold text-[#1B4965]">
                {activeParcel.geometry.area_sqm.toLocaleString("vi-VN")} m²
              </div>
            </div>
            <div className="rounded-xl bg-[#F8FBFE] border border-[#D4E6F1] p-2.5">
              <div className="text-[10px] text-[#64748B]">Chu vi thửa đất</div>
              <div className="text-base font-bold text-[#1B4965]">
                {activeParcel.geometry.perimeter_m.toLocaleString("vi-VN")} m
              </div>
            </div>
          </div>

          {/* Spatial Overlay Report */}
          {activeParcel.zoning_overlay.has_official_zoning_coverage ? (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#1B4965]">Phân tích chồng lấn quy hoạch</div>
              {activeParcel.zoning_overlay.overlaps.map((ov) => (
                <div key={ov.zoning_id} className="rounded-xl border border-[#D4E6F1] p-2.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#1B4965]">
                      <span
                        className="w-3.5 h-3.5 rounded border border-black/15 shrink-0"
                        style={{ backgroundColor: ov.hex_color }}
                      />
                      {ov.land_code} — {ov.land_name_vi}
                    </span>
                    <span className="tabular-data font-mono font-bold text-[#1B4965]">
                      {ov.overlap_area_sqm} m² ({ov.overlap_ratio_pct}%)
                    </span>
                  </div>
                  <p className="text-[11px] text-[#475569]">{ov.legal_explanation}</p>
                  <ProvenanceCard source={ov} />
                </div>
              ))}
            </div>
          ) : (
            <NoOfficialSourceCard
              title="Chưa có lớp quy hoạch vector tại vị trí thửa đất"
              message="Ranh giới thửa đất đã được định vị chính xác trên vệ tinh Google Maps theo hệ tọa độ VN-2000. Vị trí này chưa đồng bộ lớp quy hoạch vector chính thức — tuyệt đối không giả lập vùng quy hoạch."
              province={selectedProvince}
              onUploadAction={() => setActiveTab("admin")}
              uploadLabel="Nạp lớp Quy hoạch nguồn chính thức"
            />
          )}
        </div>
      )}

      {/* Planning Layer Status (Gated by perm_planning_map) */}
      {!canPlanning ? (
        <LockedFeatureCard
          featureTitle="Lớp Bản đồ Quy hoạch & Giải mã loại đất"
          flagKey="perm_planning_map"
          description="Quyền xem lớp quy hoạch công khai 1/2000, điều chỉnh độ mờ và tra cứu giải mã ký hiệu đất theo Thông tư 08/2024/TT-BTNMT."
        />
      ) : (
        <>
          {zoningPolygons.length === 0 && !activeParcel && (
            <NoOfficialSourceCard
              province={selectedProvince}
              onUploadAction={() => setActiveTab("digitizer")}
              uploadLabel="Định vị thửa đất bằng tọa độ VN-2000"
            />
          )}

          {/* Thông tư 08/2024/TT-BTNMT Land-Use Decoder */}
          <div className="rounded-2xl border border-[#D4E6F1] bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-[#1B4965]">
                Giải mã ký hiệu đất · Thông tư 08/2024/TT-BTNMT
              </h4>
              <span className="text-[10px] font-medium text-[#3D8BBE] bg-[#EBF5FB] px-2 py-0.5 rounded-full">
                Phụ lục II &amp; V
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {LAND_USE_TT08.slice(0, 12).map((item) => {
                const isActive = selectedLandCode?.land_code === item.land_code;
                return (
                  <button
                    key={item.land_code}
                    type="button"
                    onClick={() => setSelectedLandCode(item)}
                    className={`px-2 py-1.5 rounded-lg border text-left transition-all cursor-pointer ${
                      isActive
                        ? "border-[#1B4965] bg-[#EBF5FB] ring-1 ring-[#5BA4CF]"
                        : "border-[#D4E6F1] bg-[#F8FBFE] hover:bg-[#EBF5FB]"
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-3 h-3 rounded-xs border border-black/15 shrink-0"
                        style={{ backgroundColor: item.hex_color }}
                      />
                      <span className="text-[11px] font-mono font-bold text-[#1B4965]">{item.land_code}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Land Code Detailed Explanation */}
            {selectedLandCode ? (
              <div className="rounded-xl border border-[#D4E6F1] bg-[#F4F9FD] p-3 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-5 h-5 rounded-md border border-black/15 shrink-0"
                      style={{ backgroundColor: selectedLandCode.hex_color }}
                    />
                    <div>
                      <div className="font-bold text-[#1B4965]">
                        {selectedLandCode.land_code} — {selectedLandCode.name_vi}
                      </div>
                      <div className="text-[11px] text-[#475569]">{selectedLandCode.land_group}</div>
                    </div>
                  </div>
                  <span className="font-mono text-[10px] text-[#475569] tabular-data">
                    RGB({selectedLandCode.rgb.join(",")})
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {selectedLandCode.is_buildable ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-[#059669] text-[11px] font-medium">
                      <CheckCircle2 className="w-3 h-3" /> Được phép xây dựng theo GPXD
                    </span>
                  ) : null}
                  {selectedLandCode.is_convertible ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-[#B45309] text-[11px] font-medium">
                      <Building2 className="w-3 h-3" /> Có thể xét chuyển mục đích
                    </span>
                  ) : null}
                  {selectedLandCode.is_public_acquisition ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 text-[#DC2626] text-[11px] font-medium">
                      <ShieldAlert className="w-3 h-3" /> Đất công / Nguy cơ thu hồi
                    </span>
                  ) : null}
                </div>

                <p className="text-xs text-[#334155] leading-relaxed">{selectedLandCode.legal_explanation}</p>
                <div className="text-[10px] text-[#64748B] flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 text-[#5BA4CF]" />
                  {selectedLandCode.reference_clause}
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-[#64748B] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#5BA4CF]" />
                Chọn bất kỳ mã loại đất phía trên để xem quyền xây dựng, chuyển mục đích và rủi ro thu hồi.
              </div>
            )}
          </div>
        </>
      )}

      <DisclaimerBanner compact />
    </div>
  );
}
