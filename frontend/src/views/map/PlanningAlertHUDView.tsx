"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Route,
  ShieldAlert,
  ShieldCheck,
  Siren,
  X,
  Zap,
} from "lucide-react";

import { useWorkspaceController } from "@/controllers/workspace.controller";
import { useMapStore } from "@/models/map.store";

export function PlanningAlertHUD() {
  const { saveHistorySpot } = useWorkspaceController();
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const {
    fastPlanningResult,
    isCheckingPlanning,
    alertBannerDismissed,
    setAlertBannerDismissed,
    setInspectorTab,
    locatedLocality,
    selectedStreet,
    measureMode,
  } = useMapStore();

  const topOffsetClass = measureMode !== "none" ? "top-14" : "top-3";

  if (isCheckingPlanning && !fastPlanningResult) {
    return (
      <div
        className={`pointer-events-none absolute ${topOffsetClass} left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-full bg-white/95 border-[1.5px] border-[#0D2542] shadow-[0_2px_0_#0D2542] flex items-center gap-2 text-xs font-bold text-[#0D2542]`}
      >
        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#52A4E0]" />
        Đang bắn API RAM soi quy hoạch...
      </div>
    );
  }

  if (!fastPlanningResult || alertBannerDismissed) return null;

  const {
    alert_level,
    latency_ms,
    client_rtt_ms,
    primary_zone,
    unpublished_alert,
    province_name,
    road_name,
    road_distance_m,
    ward_name,
    field_context,
    official_raster_overlay,
    vn2000,
    sources_checked,
    matched_source_count,
    total_sources_checked,
  } = fastPlanningResult;

  const isUnpublished = alert_level === "UNPUBLISHED_ALERT";
  const isAcquisition = alert_level === "ACQUISITION_RISK_ALERT";
  const isMultiSource = alert_level === "MULTI_SOURCE_INFERRED";

  const frameBorder = isAcquisition
    ? "border-[#DC2626] bg-[#FEF2F2]/97"
    : isUnpublished
      ? "border-[#D97706] bg-[#FFFBEB]/97"
      : isMultiSource
        ? "border-[#0284C7] bg-[#F0F9FF]/97"
        : "border-[#059669] bg-[#ECFDF5]/97";

  const headerStrip = isAcquisition
    ? "bg-[#DC2626] text-white"
    : isUnpublished
      ? "bg-[#B45309] text-[#FFFBEB]"
      : isMultiSource
        ? "bg-[#0D2542] text-[#FFF6BC]"
        : "bg-[#059669] text-white";

  const headlineLabel = isAcquisition
    ? "BÁO ĐỘNG ĐỎ · ĐẤT CÔNG / QUY HOẠCH THU HỒI (CHÍNH THỨC)"
    : isUnpublished
      ? "CHƯA CÓ QUY HOẠCH CHÍNH THỨC · TUYỆT ĐỐI KHÔNG CHẾ"
      : isMultiSource
        ? `TRA ĐA NGUỒN (${matched_source_count ?? 0}/${total_sources_checked ?? 5} NGUỒN KHỚP)`
        : "QUY HOẠCH CHÍNH THỨC NHÀ NƯỚC (ĐÃ XÁC THỰC)";

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`pointer-events-auto absolute ${topOffsetClass} left-1/2 -translate-x-1/2 z-30 w-[calc(100%-24px)] max-w-[540px] rounded-2xl border-2 ${frameBorder} shadow-[0_4px_0_rgba(13,37,66,0.22)] backdrop-blur-md overflow-hidden transition-all`}
    >
      {/* Top Alert Header Bar */}
      <div className={`px-3 py-1.5 flex items-center justify-between gap-2 ${headerStrip}`}>
        <div className="flex items-center gap-1.5 min-w-0">
          {isAcquisition ? (
            <Siren className="w-4 h-4 shrink-0 animate-pulse" />
          ) : isUnpublished ? (
            <AlertTriangle className="w-4 h-4 shrink-0 animate-pulse" />
          ) : (
            <ShieldCheck className="w-4 h-4 shrink-0" />
          )}
          <span className="text-[11px] font-extrabold tracking-wide uppercase truncate">{headlineLabel}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            title={`Thời gian xử lý RAM Server: ${latency_ms}ms${client_rtt_ms ? ` · Tổng RTT: ${client_rtt_ms}ms` : ""}`}
            className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-black/20 text-white text-[10px] font-mono font-bold tabular-data"
          >
            <Zap className="w-2.5 h-2.5 text-[#FFF6BC]" />
            {latency_ms.toFixed(1)}ms
          </span>
          <button
            type="button"
            onClick={() => setAlertBannerDismissed(true)}
            aria-label="Đóng cảnh báo quy hoạch"
            className="w-5 h-5 rounded-full bg-black/15 hover:bg-black/30 flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Alert Body */}
      <div className="px-3.5 py-2.5 space-y-2 text-[#0D2542]">
        {/* Frontage Street / Ward Context Strip */}
        {(road_name || ward_name || selectedStreet?.name) && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#0D2542] bg-white/85 border border-[#0D2542]/15 rounded-lg px-2.5 py-1">
            <Route className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
            <span className="truncate">{road_name || selectedStreet?.name || province_name}</span>
            {road_name && road_distance_m !== null && road_distance_m !== undefined && (
              <span className="font-mono text-[10px] text-[#475569] tabular-data shrink-0">
                (cách ~{road_distance_m}m)
              </span>
            )}
            {ward_name && <span className="text-[#475569] font-medium truncate">· {ward_name}</span>}
          </div>
        )}

        {/* Case 1 & 2: Official Zoning Matched (Decoded Thông tư 08/2024 Symbol) */}
        {primary_zone && (
          <div className="flex items-start gap-2.5">
            <div
              className="shrink-0 w-12 h-12 rounded-xl border-[1.5px] border-[#0D2542] flex flex-col items-center justify-center shadow-[0_2px_0_rgba(13,37,66,0.16)]"
              style={{ backgroundColor: primary_zone.land_use.hex_color }}
            >
              <span className="font-mono font-black text-sm leading-none text-[#0D2542]">
                {primary_zone.land_use.land_code}
              </span>
              <span className="text-[8.5px] font-bold text-[#0D2542]/80 mt-0.5">TT08</span>
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-extrabold text-[#0D2542] leading-snug">
                  {primary_zone.land_use.short_meaning}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-extrabold border ${
                    isAcquisition
                      ? "bg-red-100 text-[#B91C1C] border-red-300"
                      : "bg-emerald-100 text-[#047857] border-emerald-300"
                  }`}
                >
                  {primary_zone.land_use.risk_badge}
                </span>
              </div>
              <p className="text-[11.5px] text-[#334155] leading-snug">{primary_zone.land_use.action_summary}</p>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-[#475569]">
                <span className="font-semibold text-[#0D2542]">{primary_zone.zone_name}</span>
                <span>·</span>
                <span>{primary_zone.legal_document}</span>
              </div>
            </div>
          </div>
        )}

        {/* Case 3: Unpublished / Not In Official Published State Data Alert (STRICT ZERO-HALLUCINATION) */}
        {isUnpublished && unpublished_alert && (
          <div className="space-y-1.5">
            <div className="flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
              <p className="text-[11.5px] text-[#78350F] leading-snug font-medium">
                <strong>{province_name}</strong> (VN-2000:{" "}
                <span className="font-mono tabular-data">
                  X {vn2000.x_northing.toFixed(0)} · Y {vn2000.y_easting.toFixed(0)}
                </span>
                ) — <strong>chưa có lớp API quy hoạch công khai của Nhà nước</strong>. Hệ thống{" "}
                <strong>KHÔNG tự chế màu/mã quy hoạch</strong> từ OSM hay ảnh vệ tinh.
              </p>
            </div>
            {official_raster_overlay && (
              <div className="rounded-lg bg-emerald-50 border border-emerald-300 px-2.5 py-1 text-[10.5px] font-bold text-[#065F46]">
                ✓ Đang hiển thị lớp ảnh bản đồ quy hoạch gốc: {official_raster_overlay.source_agency}
              </div>
            )}
            {field_context?.satellite_surface_vi && (
              <div className="rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1 text-[10.5px] text-[#334155]">
                <span className="font-bold text-[#0D2542]">Hiện trạng thực địa (KHÔNG phải Quy hoạch):</span>{" "}
                {field_context.satellite_surface_vi}
              </div>
            )}
          </div>
        )}

        {/* Live Multi-Source Chips Row */}
        {sources_checked && sources_checked.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            {sources_checked.map((src) => {
              const ok = src.status === "MATCHED";
              const shortTitle =
                src.source_id === "official_db_ram"
                  ? "Kho QĐ UBND"
                  : src.source_id === "hcm_stnmt_geoserver"
                    ? "Sở TN&MT HCM"
                    : src.source_id === "dongnai_gov_arcgis"
                      ? "GIS Đồng Nai"
                      : src.source_name;
              return (
                <span
                  key={src.source_id}
                  title={`${src.source_name}: ${src.label_vi} (${src.latency_ms}ms)`}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold border ${
                    ok
                      ? src.tier === "OFFICIAL_STATE_PUBLISHED"
                        ? "bg-emerald-100 text-[#047857] border-emerald-400"
                        : "bg-white text-[#0D2542] border-[#6CB7EC]"
                      : "bg-white/60 text-[#64748B] border-slate-200"
                  }`}
                >
                  <span>{ok ? "✓" : "○"}</span>
                  <span>{shortTitle}</span>
                  {ok && src.land_code && <span className="font-mono font-black">({src.land_code})</span>}
                </span>
              );
            })}
          </div>
        )}

        {/* Quick Action Pills */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-black/10">
          <div className="flex flex-wrap items-center gap-1.5">
            <a
              href={fastPlanningResult.official_portal_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white hover:bg-[#EFF8FF] border border-[#0D2542] text-[10.5px] font-bold text-[#0D2542]"
            >
              <ExternalLink className="w-3 h-3 text-[#0284C7]" />
              Cổng QH Tỉnh
            </a>
            <a
              href={fastPlanningResult.national_portal_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white hover:bg-[#EFF8FF] border border-[#0D2542] text-[10.5px] font-bold text-[#0D2542]"
            >
              <ExternalLink className="w-3 h-3 text-[#0284C7]" />
              Bộ Xây dựng
            </a>
            {primary_zone && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#047857]">
                {primary_zone.land_use.is_buildable ? (
                  <>
                    <CheckCircle2 className="w-3 h-3" /> Được xây dựng
                  </>
                ) : null}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={async () => {
                const key = `${fastPlanningResult.wgs84.lat.toFixed(5)}:${fastPlanningResult.wgs84.lng.toFixed(5)}`;
                const placeTitle =
                  selectedStreet?.name ||
                  road_name ||
                  locatedLocality?.queryLabel ||
                  primary_zone?.zone_name ||
                  `Vị trí ${province_name}`;
                await saveHistorySpot({
                  province_code: fastPlanningResult.province_code,
                  province_name: fastPlanningResult.province_name,
                  place_title: placeTitle,
                  place_subtitle: primary_zone
                    ? `${primary_zone.land_use.land_code} — ${primary_zone.land_use.short_meaning}`
                    : `VN-2000 (${vn2000.x_northing.toFixed(0)}, ${vn2000.y_easting.toFixed(0)}) · Chưa công khai QH`,
                  place_type: selectedStreet ? "STREET" : locatedLocality ? "WARD_2025" : "POINT",
                  lat: fastPlanningResult.wgs84.lat,
                  lng: fastPlanningResult.wgs84.lng,
                  zoom: 16,
                  vn2000_x: vn2000.x_northing,
                  vn2000_y: vn2000.y_easting,
                  central_meridian_deg: vn2000.central_meridian_deg,
                  planning_alert_level: fastPlanningResult.alert_level,
                  planning_land_code: primary_zone?.land_use.land_code ?? null,
                  is_pinned: true,
                });
                setSavedKey(key);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FFF6BC] hover:bg-[#FCEB8A] border border-[#0D2542] text-[10.5px] font-extrabold text-[#0D2542] cursor-pointer"
            >
              {savedKey === `${fastPlanningResult.wgs84.lat.toFixed(5)}:${fastPlanningResult.wgs84.lng.toFixed(5)}` ? (
                <>
                  <BookmarkCheck className="w-3 h-3 text-[#059669]" /> Đã lưu
                </>
              ) : (
                <>
                  <Bookmark className="w-3 h-3" /> Lưu lịch sử
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setInspectorTab("planning")}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0D2542] hover:bg-[#173A63] text-[#FFF6BC] text-[10.5px] font-bold cursor-pointer"
            >
              <BookOpen className="w-3 h-3" />
              Giải mã
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
