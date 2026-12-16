"use client";

import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Camera,
  CheckCircle2,
  Compass,
  FileUp,
  Loader2,
  MapPin,
  Plus,
  ScanLine,
  Trash2,
} from "lucide-react";

import {
  DisclaimerBanner,
  LockedFeatureCard,
  NoOfficialSourceCard,
  ProvenanceCard,
} from "@/views/shared/PrimitivesView";
import { ApiError, diachinhApi } from "@/controllers/api.controller";
import { useWorkspaceController } from "@/controllers/workspace.controller";
import { LAND_USE_TT08 } from "@/models/land-use.model";
import { PROVINCES_34, formatMeridianDMS, getProvinceByCode } from "@/models/province.model";
import { useAuthStore } from "@/models/auth.store";
import { useMapStore } from "@/models/map.store";
import type { AnalyzedParcelResult } from "@/models/domain.model";

interface VertexRow {
  x_northing: string;
  y_easting: string;
}

const GEODETIC_BENCHMARK_PRESETS = [
  {
    label: "Mốc kiểm chuẩn Hà Nội (L₀ 105°00')",
    province_code: "VN-HN",
    vertices: [
      { x_northing: "2326370.00", y_easting: "588400.00" },
      { x_northing: "2326370.00", y_easting: "588418.50" },
      { x_northing: "2326384.20", y_easting: "588418.50" },
      { x_northing: "2326384.20", y_easting: "588400.00" },
    ],
  },
  {
    label: "Mốc kiểm chuẩn TP.HCM (L₀ 105°45')",
    province_code: "VN-HCM",
    vertices: [
      { x_northing: "1191450.00", y_easting: "603480.00" },
      { x_northing: "1191450.00", y_easting: "603496.00" },
      { x_northing: "1191462.50", y_easting: "603496.00" },
      { x_northing: "1191462.50", y_easting: "603480.00" },
    ],
  },
  {
    label: "Mốc kiểm chuẩn Đà Nẵng (L₀ 107°45')",
    province_code: "VN-DN",
    vertices: [
      { x_northing: "1776395.00", y_easting: "550910.00" },
      { x_northing: "1776395.00", y_easting: "550925.00" },
      { x_northing: "1776410.00", y_easting: "550925.00" },
      { x_northing: "1776410.00", y_easting: "550910.00" },
    ],
  },
  {
    label: "Mốc kiểm chuẩn Đà Lạt – Lâm Đồng (L₀ 107°45')",
    province_code: "VN-LD",
    meridian: 107.75,
    vertices: [
      { x_northing: "1320570.00", y_easting: "576950.00" },
      { x_northing: "1320570.00", y_easting: "576970.00" },
      { x_northing: "1320585.00", y_easting: "576970.00" },
      { x_northing: "1320585.00", y_easting: "576950.00" },
    ],
  },
  {
    label: "Mốc kiểm chuẩn TX. La Gi – Bình Thuận (L₀ 108°30')",
    province_code: "VN-LD",
    meridian: 108.5,
    vertices: [
      { x_northing: "1179997.72", y_easting: "420250.60" },
      { x_northing: "1179997.72", y_easting: "420265.60" },
      { x_northing: "1180017.72", y_easting: "420265.60" },
      { x_northing: "1180017.72", y_easting: "420250.60" },
    ],
  },
];

export function ParcelDigitizerView() {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const { jumpToAnalyzedParcel, jumpToSingleCoordinate } = useWorkspaceController();
  const {
    selectedProvinceCode,
    digitizerPrefillVertices,
    clearDigitizerPrefill,
  } = useMapStore();

  const [provinceCode, setProvinceCode] = useState(selectedProvinceCode);
  const province = getProvinceByCode(provinceCode);
  const [districtCode, setDistrictCode] = useState<number | null>(null);
  const [wardName, setWardName] = useState("");
  const [customNote, setCustomNote] = useState("");
  const [autoFlyToMap, setAutoFlyToMap] = useState(true);
  const [saveToHistory, setSaveToHistory] = useState(true);

  const { data: divisions } = useQuery({
    queryKey: ["province-divisions", provinceCode],
    queryFn: () => diachinhApi.getProvinceDivisions(provinceCode),
    staleTime: 1000 * 60 * 60,
  });

  const { data: districtWards } = useQuery({
    queryKey: ["district-wards", districtCode],
    queryFn: () => diachinhApi.getDistrictWards(districtCode!),
    enabled: Boolean(districtCode),
    staleTime: 1000 * 60 * 60,
  });

  const [meridianOverride, setMeridianOverride] = useState<string>(String(province.central_meridian_deg));
  const [zoneWidth, setZoneWidth] = useState<3 | 6>(3);
  const [mapSheetNo, setMapSheetNo] = useState("12");
  const [parcelNo, setParcelNo] = useState("45");
  const [landCode, setLandCode] = useState("ODT");

  const [rows, setRows] = useState<VertexRow[]>(GEODETIC_BENCHMARK_PRESETS[0].vertices);
  const [rawPasteText, setRawPasteText] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<AnalyzedParcelResult | null>(null);

  // Auto-populate when user clicks "Đưa tọa độ này sang Công cụ Định vị VN-2000" from any lot footprint on the map!
  useEffect(() => {
    if (digitizerPrefillVertices && digitizerPrefillVertices.length >= 3) {
      const nextProv = getProvinceByCode(selectedProvinceCode);
      setProvinceCode(selectedProvinceCode);
      setMeridianOverride(String(nextProv.central_meridian_deg));
      setRows(
        digitizerPrefillVertices.map((v) => ({
          x_northing: v.x_northing.toFixed(2),
          y_easting: v.y_easting.toFixed(2),
        }))
      );
      setWarnings([
        `Đã nạp ${digitizerPrefillVertices.length} đỉnh tọa độ VN-2000 từ lô/công trình chọn trực tiếp trên bản đồ vệ tinh!`,
      ]);
      clearDigitizerPrefill();
    }
  }, [digitizerPrefillVertices, selectedProvinceCode, clearDigitizerPrefill]);

  if (!hasPermission("perm_parcel_vn2000")) {
    return (
      <div className="max-w-4xl mx-auto p-4 sm:p-6">
        <LockedFeatureCard
          featureTitle="Định vị Thửa đất VN-2000, OCR Sổ đỏ & Chồng lấn Quy hoạch"
          flagKey="perm_parcel_vn2000"
          description="Tính năng nhập bảng tọa độ góc ranh X, Y (VN-2000), đọc tệp .dxf/.geojson, quét OCR ảnh Sổ đỏ và tính diện tích chồng lấn trên nền vệ tinh Google Maps."
        />
      </div>
    );
  }

  function handleProvinceChange(nextCode: string) {
    const nextProv = getProvinceByCode(nextCode);
    setProvinceCode(nextCode);
    setDistrictCode(null);
    setWardName("");
    setMeridianOverride(String(nextProv.central_meridian_deg));
  }

  async function handleParsePastedTable() {
    if (!rawPasteText.trim()) return;
    setErrorMsg(null);
    const parsed = await diachinhApi.parseVn2000Text(rawPasteText);
    if (parsed.vertices_xy.length < 3) {
      setErrorMsg("Chưa nhận diện đủ tối thiểu 3 cặp tọa độ VN-2000 (X ~ 1.000.000-2.500.000, Y ~ 300.000-700.000).");
      return;
    }
    setRows(
      parsed.vertices_xy.map((v) => ({
        x_northing: v.x_northing.toFixed(2),
        y_easting: v.y_easting.toFixed(2),
      }))
    );
    setWarnings(parsed.warnings);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setWarnings([]);
    try {
      const res = await diachinhApi.uploadParcelFile(file);
      if (res.vertices_xy && res.vertices_xy.length >= 3) {
        setRows(
          res.vertices_xy.map((v) => ({
            x_northing: v.x_northing.toFixed(2),
            y_easting: v.y_easting.toFixed(2),
          }))
        );
        setWarnings(res.warnings || [`Đã nạp ${res.vertices_xy.length} đỉnh tọa độ từ tệp ${file.name}.`]);
      } else {
        setWarnings([`Đã đọc tệp ${file.name}. Vui lòng kiểm tra định dạng VN-2000 hoặc dán tọa độ X, Y.`]);
      }
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể đọc tệp tọa độ.");
    }
    e.target.value = "";
  }

  async function handleOcrImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const res = await diachinhApi.ocrParcelImage(file);
    setWarnings(res.warnings);
    if (res.vertices_xy.length >= 3) {
      setRows(
        res.vertices_xy.map((v) => ({
          x_northing: v.x_northing.toFixed(2),
          y_easting: v.y_easting.toFixed(2),
        }))
      );
    }
    e.target.value = "";
  }

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const parsedVerts = rows
      .map((r) => ({
        x_northing: parseFloat(r.x_northing.replace(/,/g, "")),
        y_easting: parseFloat(r.y_easting.replace(/,/g, "")),
      }))
      .filter((v) => Number.isFinite(v.x_northing) && Number.isFinite(v.y_easting));

    if (parsedVerts.length === 1) {
      // Allow 1-point VN-2000 Sổ đỏ coordinate jump directly onto the map!
      setSubmitting(true);
      try {
        await jumpToSingleCoordinate({
          mode: "VN2000",
          provinceCode,
          centralMeridianDeg: parseFloat(meridianOverride) || province.central_meridian_deg,
          zoneWidthDeg: zoneWidth,
          xOrLat: parsedVerts[0].x_northing,
          yOrLng: parsedVerts[0].y_easting,
          label: customNote.trim() || `Sổ đỏ · Tờ ${mapSheetNo} / Thửa ${parcelNo}`,
          saveToHistory,
        });
      } catch (err) {
        setErrorMsg(err instanceof ApiError ? err.message : "Lỗi định vị điểm tọa độ VN-2000.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (parsedVerts.length < 3) {
      setErrorMsg("Cần tối thiểu 3 điểm tọa độ VN-2000 để vẽ đa giác (hoặc để đúng 1 điểm để bay thẳng tới 1 vị trí đơn).");
      return;
    }

    setSubmitting(true);
    try {
      const analyzed = await diachinhApi.analyzeParcel({
        province_code: provinceCode,
        central_meridian_override: parseFloat(meridianOverride) || province.central_meridian_deg,
        zone_width_deg: zoneWidth,
        map_sheet_no: parseInt(mapSheetNo, 10) || 1,
        parcel_no: parseInt(parcelNo, 10) || 1,
        land_code: landCode,
        save_to_workspace: true,
        vertices: parsedVerts,
      });
      setResult(analyzed);
      await jumpToAnalyzedParcel(analyzed, {
        switchToMap: autoFlyToMap,
        saveToHistory,
        customNote: customNote || (wardName ? `${wardName}, ${province.short_name}` : ""),
      });
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Lỗi phân tích tọa độ thửa đất.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3D8BBE]">
            <ScanLine className="w-4 h-4" />
            Helmert 7 tham số · QĐ 05/2007/QĐ-BTNMT · Sai số &lt; 0.01m
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#1B4965] mt-0.5">
            Định vị &amp; Số hóa Thửa đất VN-2000
          </h1>
        </div>

        {/* Geodetic Benchmark Presets */}
        <div className="flex flex-wrap gap-1.5">
          {GEODETIC_BENCHMARK_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                handleProvinceChange(preset.province_code);
                if ("meridian" in preset && preset.meridian) {
                  setMeridianOverride(String(preset.meridian));
                }
                setRows(preset.vertices);
                setWarnings([`Đã nạp ${preset.label} (mốc thử nghiệm tọa độ trắc địa chuẩn < 0.01m).`]);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#EBF5FB] border border-[#D4E6F1] text-[11px] font-medium text-[#1B4965] cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 7 cols: Coordinate Form + File / OCR Ingestion */}
        <form
          onSubmit={handleAnalyze}
          className="lg:col-span-7 rounded-2xl border border-[#D4E6F1] bg-white p-5 space-y-4"
        >
          {/* Projection & Administrative Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1B4965] mb-1">
                Tỉnh / Thành phố (34 ĐVHC sau NQ 202/2025)
              </label>
              <select
                value={provinceCode}
                onChange={(e) => handleProvinceChange(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs font-medium text-[#0F172A]"
              >
                {PROVINCES_34.map((p) => (
                  <option key={p.province_code} value={p.province_code}>
                    {p.name_vi} — L₀ {formatMeridianDMS(p.central_meridian_deg)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1B4965] mb-1">
                Kinh tuyến trục (hỗ trợ cả hồ sơ cũ trước 01/07/2025)
              </label>
              <select
                value={meridianOverride}
                onChange={(e) => setMeridianOverride(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs font-mono text-[#0F172A] tabular-data"
              >
                {province.legacy_meridians.map((opt) => (
                  <option key={`${opt.label}-${opt.meridian_deg}`} value={String(opt.meridian_deg)}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Cascading District & Ward Suggestions for Selected Province */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1B4965] mb-1">
                Quận / Huyện gợi ý ({divisions?.counts.legacy_districts_total ?? 0})
              </label>
              <select
                value={districtCode ? String(districtCode) : ""}
                onChange={(e) => {
                  setDistrictCode(e.target.value ? Number(e.target.value) : null);
                  setWardName("");
                }}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs"
              >
                <option value="">-- Chọn Quận / Huyện --</option>
                {(divisions?.legacy_districts || []).map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.name} {province.is_merged ? `(${d.legacy_province_name})` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1B4965] mb-1">
                Xã / Phường gợi ý ({districtCode ? districtWards?.total ?? "..." : divisions?.counts.new_wards_total ?? 0})
              </label>
              <select
                value={wardName}
                onChange={(e) => setWardName(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs"
              >
                <option value="">-- Chọn Xã / Phường --</option>
                {(districtCode ? districtWards?.wards || [] : divisions?.new_wards || []).map((w) => (
                  <option key={w.code} value={w.name}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Múi chiếu</label>
              <select
                value={zoneWidth}
                onChange={(e) => setZoneWidth(Number(e.target.value) as 3 | 6)}
                className="w-full min-h-[40px] px-2.5 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs tabular-data"
              >
                <option value={3}>Múi 3° (k₀ = 0.9999)</option>
                <option value={6}>Múi 6° (k₀ = 0.9996)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Số tờ BĐ</label>
              <input
                type="number"
                value={mapSheetNo}
                onChange={(e) => setMapSheetNo(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs tabular-data"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Số thửa</label>
              <input
                type="number"
                value={parcelNo}
                onChange={(e) => setParcelNo(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs tabular-data"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Loại đất hiện trạng</label>
              <select
                value={landCode}
                onChange={(e) => setLandCode(e.target.value)}
                className="w-full min-h-[40px] px-2.5 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs"
              >
                {LAND_USE_TT08.map((l) => (
                  <option key={l.land_code} value={l.land_code}>
                    {l.land_code} — {l.name_vi}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* File / OCR Import Toolbar */}
          <div className="flex flex-wrap gap-2 pt-1">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F4F9FD] hover:bg-[#EBF5FB] border border-[#D4E6F1] text-xs font-semibold text-[#1B4965] cursor-pointer min-h-[40px]">
              <FileUp className="w-4 h-4 text-[#5BA4CF]" />
              Tải tệp .DXF / .GeoJSON
              <input type="file" accept=".dxf,.geojson,.json,.txt,.csv" onChange={handleFileUpload} className="hidden" />
            </label>
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F4F9FD] hover:bg-[#EBF5FB] border border-[#D4E6F1] text-xs font-semibold text-[#1B4965] cursor-pointer min-h-[40px]">
              <Camera className="w-4 h-4 text-[#5BA4CF]" />
              Quét OCR ảnh bảng tọa độ Sổ đỏ
              <input type="file" accept="image/*" onChange={handleOcrImageUpload} className="hidden" />
            </label>
          </div>

          {/* Quick Paste Text Area */}
          <div className="rounded-xl bg-[#F8FBFE] border border-[#D4E6F1] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold text-[#1B4965]">
                Dán nhanh bảng tọa độ X (Bắc), Y (Đông) từ Sổ đỏ / Mảnh trích đo
              </label>
              <button
                type="button"
                onClick={handleParsePastedTable}
                className="px-2.5 py-1 rounded-lg bg-[#5BA4CF] hover:bg-[#3D8BBE] text-white text-[11px] font-semibold cursor-pointer"
              >
                Tách tọa độ
              </button>
            </div>
            <textarea
              rows={2}
              value={rawPasteText}
              onChange={(e) => setRawPasteText(e.target.value)}
              placeholder="VD:&#10;1  2326370.00  588400.00&#10;2  2326370.00  588418.50"
              className="w-full p-2.5 rounded-lg border border-[#D4E6F1] bg-white font-mono text-xs tabular-data"
            />
          </div>

          {warnings.length > 0 && (
            <div className="rounded-xl border border-[#D4E6F1] bg-[#EBF5FB] px-3.5 py-2.5 text-xs text-[#1B4965] space-y-1">
              {warnings.map((w, idx) => (
                <div key={idx}>{w}</div>
              ))}
            </div>
          )}
          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#B91C1C]">
              {errorMsg}
            </div>
          )}

          {/* Vertex Coordinate Table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#1B4965]">
                Bảng tọa độ góc ranh VN-2000 ({rows.length} đỉnh)
              </span>
              <button
                type="button"
                onClick={() => setRows((prev) => [...prev, { x_northing: "", y_easting: "" }])}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EBF5FB] hover:bg-[#D4E6F1] text-[#1B4965] text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Thêm đỉnh
              </button>
            </div>

            <div className="overflow-x-auto border border-[#D4E6F1] rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-[#F4F9FD] text-[#1B4965]">
                  <tr>
                    <th className="py-2 px-3 text-left font-semibold w-14">Đỉnh</th>
                    <th className="py-2 px-3 text-left font-semibold">X (Bắc / Northing - m)</th>
                    <th className="py-2 px-3 text-left font-semibold">Y (Đông / Easting - m)</th>
                    <th className="py-2 px-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBF5FB]">
                  {rows.map((row, idx) => (
                    <tr key={idx}>
                      <td className="py-1.5 px-3 font-mono font-semibold text-[#3D8BBE] tabular-data">{idx + 1}</td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={row.x_northing}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, x_northing: e.target.value } : r))
                            )
                          }
                          className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#D4E6F1] font-mono tabular-data"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={row.y_easting}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, y_easting: e.target.value } : r))
                            )
                          }
                          className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#D4E6F1] font-mono tabular-data"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        <button
                          type="button"
                          disabled={rows.length <= 3}
                          onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 text-[#64748B] hover:text-[#EF4444] disabled:opacity-30 cursor-pointer"
                          aria-label="Xóa đỉnh"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl bg-[#FFFBE0] border border-[#0D2542]/20 p-3 space-y-2">
            <div>
              <label className="block text-[11px] font-bold text-[#0D2542] mb-1">
                Ghi chú vị trí ghim lên Bản đồ &amp; Lịch sử (tùy chọn)
              </label>
              <input
                type="text"
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="VD: Sổ đỏ Xã Tân Hải · Lô mặt tiền đường ĐT719B"
                className="w-full min-h-[38px] px-3 rounded-lg border border-[#B7D7EC] bg-white text-xs text-[#0D2542]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-[#0D2542] font-semibold">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoFlyToMap}
                  onChange={(e) => setAutoFlyToMap(e.target.checked)}
                  className="w-4 h-4 accent-[#0284C7]"
                />
                <span>Tự động mở Bản đồ &amp; bay thẳng tới đúng thửa đất</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveToHistory}
                  onChange={(e) => setSaveToHistory(e.target.checked)}
                  className="w-4 h-4 accent-[#0284C7]"
                />
                <span>Ghim lưu vào Lịch sử</span>
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] rounded-xl bg-[#0D2542] hover:bg-[#1B4965] disabled:opacity-60 text-[#FFF6BC] font-extrabold text-sm inline-flex items-center justify-center gap-2 transition-colors shadow-[0_3px_0_rgba(2,132,199,0.35)] cursor-pointer"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Compass className="w-4 h-4" />}
            Định vị Sổ đỏ, Vẽ ranh &amp; Bay thẳng tới vị trí trên Bản đồ →
          </button>
        </form>

        {/* Right 5 cols: Results Report & Spatial Overlay Breakdown */}
        <div className="lg:col-span-5 space-y-4">
          {result ? (
            <div className="rounded-2xl border border-[#5BA4CF] bg-white p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-[#10B981]" />
                  <div>
                    <h2 className="text-sm font-bold text-[#1B4965]">
                      Kết quả Định vị · Tờ {result.map_sheet_no} / Thửa {result.parcel_no}
                    </h2>
                    <p className="text-[11px] text-[#475569]">
                      {result.province_name} · L₀ {formatMeridianDMS(result.central_meridian_deg)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void jumpToAnalyzedParcel(result, {
                      switchToMap: true,
                      saveToHistory: false,
                      customNote,
                    })
                  }
                  className="px-3 py-2 rounded-xl bg-[#0D2542] hover:bg-[#1B4965] text-[#FFF6BC] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  Bay tới đúng thửa trên Bản đồ
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 tabular-data">
                <div className="rounded-xl bg-[#F4F9FD] border border-[#D4E6F1] p-3">
                  <div className="text-[11px] text-[#475569]">Diện tích mặt phẳng</div>
                  <div className="text-lg font-bold text-[#1B4965] mt-0.5">
                    {result.geometry.area_sqm.toLocaleString("vi-VN")} m²
                  </div>
                </div>
                <div className="rounded-xl bg-[#F4F9FD] border border-[#D4E6F1] p-3">
                  <div className="text-[11px] text-[#475569]">Tổng chu vi</div>
                  <div className="text-lg font-bold text-[#1B4965] mt-0.5">
                    {result.geometry.perimeter_m.toLocaleString("vi-VN")} m
                  </div>
                </div>
              </div>

              {/* Edge Dimensions Table */}
              <div>
                <div className="text-xs font-bold text-[#1B4965] mb-1.5">Kích thước từng cạnh &amp; Góc phương vị</div>
                <div className="border border-[#D4E6F1] rounded-xl overflow-hidden">
                  <table className="w-full text-xs tabular-data">
                    <thead className="bg-[#F8FBFE] text-[#475569]">
                      <tr>
                        <th className="py-1.5 px-3 text-left">Cạnh</th>
                        <th className="py-1.5 px-3 text-right">Chiều dài (m)</th>
                        <th className="py-1.5 px-3 text-right">Phương vị (°)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EBF5FB] font-mono">
                      {result.geometry.edges.map((edge) => (
                        <tr key={edge.edge_index}>
                          <td className="py-1.5 px-3 text-[#1B4965]">
                            Đỉnh {edge.from_vertex} → {edge.to_vertex}
                          </td>
                          <td className="py-1.5 px-3 text-right font-semibold text-[#0F172A]">
                            {edge.length_m.toFixed(2)} m
                          </td>
                          <td className="py-1.5 px-3 text-right text-[#475569]">{edge.azimuth_deg.toFixed(1)}°</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Spatial Index Tags */}
              <div className="rounded-xl bg-[#F8FBFE] border border-[#D4E6F1] p-3 text-[11px] font-mono tabular-data space-y-1 text-[#475569]">
                <div>
                  <strong className="text-[#1B4965]">Tâm WGS-84:</strong> {result.geometry.centroid_wgs84.lat},{" "}
                  {result.geometry.centroid_wgs84.lng}
                </div>
                <div>
                  <strong className="text-[#1B4965]">Quadkey L18:</strong> {result.spatial_index.quadkey_l18}
                </div>
                <div>
                  <strong className="text-[#1B4965]">H3 Res 10:</strong> {result.spatial_index.h3_res10}
                </div>
              </div>

              {/* Zoning Overlay Report */}
              {result.zoning_overlay.has_official_zoning_coverage ? (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-[#1B4965]">Báo cáo Chồng lấn Quy hoạch</div>
                  {result.zoning_overlay.overlaps.map((ov) => (
                    <div key={ov.zoning_id} className="rounded-xl border border-[#D4E6F1] p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between font-semibold">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-3.5 h-3.5 rounded" style={{ backgroundColor: ov.hex_color }} />
                          {ov.land_code} — {ov.land_name_vi}
                        </span>
                        <span className="font-mono tabular-data text-[#1B4965]">
                          {ov.overlap_area_sqm} m² ({ov.overlap_ratio_pct}%)
                        </span>
                      </div>
                      <ProvenanceCard source={ov} />
                    </div>
                  ))}
                </div>
              ) : (
                <NoOfficialSourceCard
                  title="Chưa đồng bộ lớp quy hoạch vector tại tọa độ thửa đất"
                  message="Đã định vị chính xác đa giác thửa đất lên bản đồ vệ tinh. Vị trí hiện chưa có dữ liệu quy hoạch vector nguồn chính thức — hệ thống không tạo vùng quy hoạch giả."
                  province={province}
                />
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-[#B7D7EC] bg-white p-6 text-center space-y-2">
              <Compass className="w-8 h-8 text-[#5BA4CF] mx-auto" />
              <h3 className="text-sm font-bold text-[#1B4965]">Sẵn sàng định vị tọa độ góc ranh</h3>
              <p className="text-xs text-[#475569] leading-relaxed">
                Nhập bảng tọa độ X, Y từ Sổ đỏ, dán văn bản OCR hoặc tải tệp <code>.dxf</code> / <code>.geojson</code>, sau đó nhấn{" "}
                <strong>Định vị lên Vệ tinh Google Maps</strong> để vẽ ranh chính xác đến từng centimet.
              </p>
            </div>
          )}

          <DisclaimerBanner />
        </div>
      </div>
    </div>
  );
}
