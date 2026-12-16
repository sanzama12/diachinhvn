"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Camera,
  Compass,
  FileUp,
  Loader2,
  MapPin,
  Navigation,
  ScanLine,
  X,
} from "lucide-react";

import { ApiError, diachinhApi } from "@/controllers/api.controller";
import { useWorkspaceController } from "@/controllers/workspace.controller";
import { PROVINCES_34, formatMeridianDMS, getProvinceByCode } from "@/models/province.model";
import { useAuthStore } from "@/models/auth.store";
import { useMapStore } from "@/models/map.store";

interface Props {
  open: boolean;
  onClose: () => void;
}

type CoordInputMode = "POLYGON_VN2000" | "POINT_VN2000" | "POINT_WGS84";

const QUICK_SAMPLE_BY_PROVINCE: Record<string, { meridian: number; text: string; sheet: string; parcel: string; note: string }> = {
  "VN-LD": {
    meridian: 108.5,
    sheet: "18",
    parcel: "102",
    note: "Mốc thử TX. La Gi (Bình Thuận · L₀ 108°30')",
    text: "1  1179997.72  420250.60\n2  1179997.72  420265.60\n3  1180017.72  420265.60\n4  1180017.72  420250.60",
  },
  "VN-HCM": {
    meridian: 105.75,
    sheet: "14",
    parcel: "58",
    note: "Mốc thử trung tâm TP.HCM (L₀ 105°45')",
    text: "1  1191450.00  603480.00\n2  1191450.00  603496.00\n3  1191462.50  603496.00\n4  1191462.50  603480.00",
  },
  "VN-DN": {
    meridian: 107.75,
    sheet: "22",
    parcel: "79",
    note: "Mốc thử Hải Châu, Đà Nẵng (L₀ 107°45')",
    text: "1  1776395.00  550910.00\n2  1776395.00  550925.00\n3  1776410.00  550925.00\n4  1776410.00  550910.00",
  },
  "VN-HN": {
    meridian: 105.0,
    sheet: "12",
    parcel: "45",
    note: "Mốc thử Hoàn Kiếm, Hà Nội (L₀ 105°00')",
    text: "1  2326370.00  588400.00\n2  2326370.00  588418.50\n3  2326384.20  588418.50\n4  2326384.20  588400.00",
  },
};

export function RedBookCoordinateModal({ open, onClose }: Props) {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const { selectedProvinceCode, setActiveTab } = useMapStore();
  const { jumpToAnalyzedParcel, jumpToSingleCoordinate } = useWorkspaceController();

  const [mode, setMode] = useState<CoordInputMode>("POLYGON_VN2000");
  const [provinceCode, setProvinceCode] = useState(selectedProvinceCode);
  const province = getProvinceByCode(provinceCode);

  const [meridian, setMeridian] = useState<string>(String(province.central_meridian_deg));
  const [zoneWidth, setZoneWidth] = useState<3 | 6>(3);
  const [mapSheetNo, setMapSheetNo] = useState("12");
  const [parcelNo, setParcelNo] = useState("45");
  const [noteLabel, setNoteLabel] = useState("");
  const [saveHistory, setSaveHistory] = useState(true);

  const [polyText, setPolyText] = useState("");
  const [singleX, setSingleX] = useState("");
  const [singleY, setSingleY] = useState("");
  const [wgsInput, setWgsInput] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const prov = getProvinceByCode(selectedProvinceCode);
    setProvinceCode(selectedProvinceCode);
    setMeridian(String(prov.central_meridian_deg));
    setErrorMsg(null);
    setStatusMsg(null);
  }, [open, selectedProvinceCode]);

  if (!open) return null;

  const canVn2000 = hasPermission("perm_parcel_vn2000");

  function handleProvinceSelect(code: string) {
    const prov = getProvinceByCode(code);
    setProvinceCode(code);
    setMeridian(String(prov.central_meridian_deg));
    setErrorMsg(null);
  }

  function handleLoadSample() {
    const sample = QUICK_SAMPLE_BY_PROVINCE[provinceCode] || QUICK_SAMPLE_BY_PROVINCE["VN-HN"];
    const targetCode = QUICK_SAMPLE_BY_PROVINCE[provinceCode] ? provinceCode : "VN-HN";
    setProvinceCode(targetCode);
    setMeridian(String(sample.meridian));
    setMapSheetNo(sample.sheet);
    setParcelNo(sample.parcel);
    setNoteLabel(sample.note);
    if (mode === "POLYGON_VN2000") {
      setPolyText(sample.text);
    } else if (mode === "POINT_VN2000") {
      const firstLine = sample.text.split("\n")[0].trim().split(/\s+/);
      setSingleX(firstLine[1] || "");
      setSingleY(firstLine[2] || "");
    } else {
      const p = getProvinceByCode(targetCode);
      setWgsInput(`${p.centroid_lat.toFixed(6)}, ${p.centroid_lng.toFixed(6)}`);
    }
    setStatusMsg(`Đã nạp mẫu kiểm chuẩn ${sample.note}. Bấm nút bên dưới để bay ngay tới vị trí!`);
    setErrorMsg(null);
  }

  async function handleFileOrOcr(e: React.ChangeEvent<HTMLInputElement>, isOcr: boolean) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg("Đang đọc bảng tọa độ từ tệp...");
    try {
      const res = isOcr ? await diachinhApi.ocrParcelImage(file) : await diachinhApi.uploadParcelFile(file);
      if (res.vertices_xy && res.vertices_xy.length >= 3) {
        setMode("POLYGON_VN2000");
        setPolyText(
          res.vertices_xy.map((v, i) => `${i + 1}  ${v.x_northing.toFixed(2)}  ${v.y_easting.toFixed(2)}`).join("\n")
        );
        setStatusMsg(`Đã tách thành công ${res.vertices_xy.length} góc ranh VN-2000 từ ${file.name}!`);
      } else {
        setStatusMsg((res.warnings && res.warnings[0]) || "Chưa nhận diện đủ 3 góc ranh — hãy kiểm tra hoặc dán X, Y trực tiếp.");
      }
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể đọc tệp tọa độ.");
      setStatusMsg(null);
    }
    e.target.value = "";
  }

  async function handleLocateNow(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    const effMeridian = parseFloat(meridian) || province.central_meridian_deg;

    // MODE 1: Multi-vertex Sổ đỏ Polygon (≥ 3 VN-2000 corners)
    if (mode === "POLYGON_VN2000") {
      if (!canVn2000) {
        setErrorMsg("Tài khoản chưa được Admin mở quyền Định vị thửa đất VN-2000 (perm_parcel_vn2000).");
        return;
      }
      if (!polyText.trim()) {
        setErrorMsg("Vui lòng dán bảng tọa độ X, Y từ Sổ đỏ (tối thiểu 3 dòng) hoặc bấm 'Nạp mẫu kiểm chuẩn'.");
        return;
      }
      setSubmitting(true);
      try {
        const parsed = await diachinhApi.parseVn2000Text(polyText);
        if (parsed.vertices_xy.length === 1) {
          // Smart UX: if user pasted just 1 X,Y pair, seamlessly fly straight to that single point!
          const v = parsed.vertices_xy[0];
          await jumpToSingleCoordinate({
            mode: "VN2000",
            provinceCode,
            centralMeridianDeg: effMeridian,
            zoneWidthDeg: zoneWidth,
            xOrLat: v.x_northing,
            yOrLng: v.y_easting,
            label: noteLabel || `Tọa độ Sổ đỏ · Tờ ${mapSheetNo} / Thửa ${parcelNo}`,
            saveToHistory: saveHistory,
          });
          onClose();
          return;
        }
        if (parsed.vertices_xy.length < 3) {
          setErrorMsg(
            "Chưa đủ 3 cặp tọa độ VN-2000 hợp lệ để vẽ ranh thửa (X khoảng 1.000.000–2.500.000, Y khoảng 300.000–750.000). Nếu chỉ có 1 điểm, hãy chuyển sang tab '1 Điểm VN-2000'."
          );
          return;
        }
        const analyzed = await diachinhApi.analyzeParcel({
          province_code: provinceCode,
          central_meridian_override: effMeridian,
          zone_width_deg: zoneWidth,
          map_sheet_no: parseInt(mapSheetNo, 10) || 1,
          parcel_no: parseInt(parcelNo, 10) || 1,
          land_code: "ODT",
          save_to_workspace: true,
          vertices: parsed.vertices_xy.map((v) => ({ x_northing: v.x_northing, y_easting: v.y_easting })),
        });
        await jumpToAnalyzedParcel(analyzed, {
          switchToMap: true,
          saveToHistory: saveHistory,
          customNote: noteLabel,
        });
        onClose();
      } catch (err) {
        setErrorMsg(err instanceof ApiError ? err.message : "Lỗi chuyển đổi tọa độ VN-2000.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // MODE 2: Single VN-2000 Point (X, Y)
    if (mode === "POINT_VN2000") {
      const x = parseFloat(singleX.replace(/,/g, "").trim());
      const y = parseFloat(singleY.replace(/,/g, "").trim());
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < 200000 || y < 200000) {
        setErrorMsg("Nhập tọa độ VN-2000 hợp lệ: X (Bắc) khoảng 1.000.000–2.500.000 và Y (Đông) khoảng 300.000–750.000.");
        return;
      }
      setSubmitting(true);
      try {
        await jumpToSingleCoordinate({
          mode: "VN2000",
          provinceCode,
          centralMeridianDeg: effMeridian,
          zoneWidthDeg: zoneWidth,
          xOrLat: x,
          yOrLng: y,
          label: noteLabel || `Tọa độ Sổ đỏ VN-2000 (${province.short_name})`,
          saveToHistory: saveHistory,
        });
        onClose();
      } catch {
        setErrorMsg("Không thể chuyển đổi tọa độ VN-2000 này.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // MODE 3: Single WGS-84 GPS Point (Lat, Lng)
    const nums = wgsInput.match(/-?\d+(?:\.\d+)?/g)?.map(Number) || [];
    if (nums.length < 2) {
      setErrorMsg("Nhập đúng định dạng Vĩ độ, Kinh độ (VD: 10.669500, 107.772800).");
      return;
    }
    let [lat, lng] = nums;
    if (lat > 90 && lng <= 30) [lat, lng] = [lng, lat];
    if (lat < 7 || lat > 24.5 || lng < 101 || lng > 115) {
      setErrorMsg("Tọa độ WGS-84 nằm ngoài lãnh thổ Việt Nam (Vĩ độ 7–24.5°, Kinh độ 101–115°).");
      return;
    }
    setSubmitting(true);
    try {
      await jumpToSingleCoordinate({
        mode: "WGS84",
        provinceCode,
        centralMeridianDeg: effMeridian,
        zoneWidthDeg: zoneWidth,
        xOrLat: lat,
        yOrLng: lng,
        label: noteLabel || `Vị trí GPS ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        saveToHistory: saveHistory,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="absolute top-[52px] left-3 sm:left-[152px] z-30 w-[385px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-130px)] overflow-y-auto rounded-2xl border-[1.5px] border-[#0D2542] bg-white shadow-[0_10px_28px_rgba(13,37,66,0.28)]">
      {/* Header */}
      <div className="px-4 py-2.5 bg-[#FFFBE0] border-b border-[#0D2542]/20 flex items-center justify-between gap-2 sticky top-0 z-10">
        <div className="flex items-center gap-2 min-w-0">
          <ScanLine className="w-4 h-4 text-[#0284C7] shrink-0" />
          <div className="truncate">
            <div className="text-xs font-black text-[#0D2542]">NHẬP TỌA ĐỘ SỔ ĐỎ → BAY TỚI ĐÚNG VỊ TRÍ</div>
            <div className="text-[10px] text-[#415D78] font-medium">
              Helmert 7 tham số QĐ 05/2007 · Sai số &lt; 0.01m
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-7 h-7 rounded-full hover:bg-white border border-transparent hover:border-[#0D2542]/25 flex items-center justify-center text-[#0D2542] cursor-pointer shrink-0"
          aria-label="Đóng hộp nhập tọa độ"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <form onSubmit={handleLocateNow} className="p-3.5 space-y-3 text-xs">
        {/* 3 Quick Input Modes */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#EFF8FF] border border-[#BAE6FD]">
          {[
            { id: "POLYGON_VN2000" as const, label: "Góc ranh Sổ đỏ" },
            { id: "POINT_VN2000" as const, label: "1 Điểm VN-2000" },
            { id: "POINT_WGS84" as const, label: "GPS (Lat, Lng)" },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setMode(m.id);
                setErrorMsg(null);
              }}
              className={`py-1.5 px-1.5 rounded-lg text-[10.5px] font-extrabold transition-colors cursor-pointer ${
                mode === m.id ? "bg-[#0D2542] text-[#FFF6BC]" : "text-[#0D2542] hover:bg-white"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Province + Central Meridian Selector (crucial for merged provinces like Lâm Đồng / Bình Thuận!) */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[10.5px] font-bold text-[#0D2542] mb-1">Tỉnh / TP trên Sổ đỏ</label>
            <select
              value={provinceCode}
              onChange={(e) => handleProvinceSelect(e.target.value)}
              className="w-full h-[36px] px-2 rounded-xl border border-[#B7D7EC] bg-[#F8FCFF] text-[11px] font-semibold text-[#0D2542]"
            >
              {PROVINCES_34.map((p) => (
                <option key={p.province_code} value={p.province_code}>
                  {p.short_name} ({formatMeridianDMS(p.central_meridian_deg)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10.5px] font-bold text-[#0D2542] mb-1">Kinh tuyến trục (L₀)</label>
            <select
              value={meridian}
              onChange={(e) => setMeridian(e.target.value)}
              className="w-full h-[36px] px-2 rounded-xl border border-[#B7D7EC] bg-[#F8FCFF] text-[11px] font-mono font-bold text-[#0D2542]"
            >
              {province.legacy_meridians.map((opt) => (
                <option key={`${opt.label}-${opt.meridian_deg}`} value={String(opt.meridian_deg)}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {mode === "POLYGON_VN2000" && (
          <>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-[#475569] mb-0.5">Số tờ BĐ</label>
                <input
                  type="number"
                  value={mapSheetNo}
                  onChange={(e) => setMapSheetNo(e.target.value)}
                  className="w-full h-[34px] px-2.5 rounded-lg border border-[#B7D7EC] bg-[#F8FCFF] font-mono font-bold text-xs tabular-data"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#475569] mb-0.5">Số thửa</label>
                <input
                  type="number"
                  value={parcelNo}
                  onChange={(e) => setParcelNo(e.target.value)}
                  className="w-full h-[34px] px-2.5 rounded-lg border border-[#B7D7EC] bg-[#F8FCFF] font-mono font-bold text-xs tabular-data"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#475569] mb-0.5">Múi chiếu</label>
                <select
                  value={zoneWidth}
                  onChange={(e) => setZoneWidth(Number(e.target.value) as 3 | 6)}
                  className="w-full h-[34px] px-2 rounded-lg border border-[#B7D7EC] bg-[#F8FCFF] text-[11px] font-semibold"
                >
                  <option value={3}>Múi 3°</option>
                  <option value={6}>Múi 6°</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10.5px] font-bold text-[#0D2542]">
                  Dán bảng tọa độ X (Bắc), Y (Đông) trên Sổ đỏ:
                </label>
                <button
                  type="button"
                  onClick={handleLoadSample}
                  className="text-[10px] font-extrabold text-[#0284C7] hover:underline cursor-pointer"
                >
                  Nạp mẫu kiểm chuẩn
                </button>
              </div>
              <textarea
                rows={4}
                value={polyText}
                onChange={(e) => setPolyText(e.target.value)}
                placeholder={"1  1179997.72  420250.60\n2  1179997.72  420265.60\n3  1180017.72  420265.60\n4  1180017.72  420250.60"}
                className="w-full p-2.5 rounded-xl border border-[#7DD3FC] bg-[#F8FCFF] font-mono text-[11.5px] tabular-data text-[#0D2542]"
              />
              <div className="mt-1.5 flex items-center gap-1.5">
                <label className="flex-1 h-[32px] px-2 rounded-lg bg-[#EFF8FF] hover:bg-[#E0F2FE] border border-[#BAE6FD] text-[10.5px] font-bold text-[#0D2542] inline-flex items-center justify-center gap-1 cursor-pointer">
                  <FileUp className="w-3.5 h-3.5 text-[#0284C7]" />
                  Tải .DXF / .GeoJSON
                  <input type="file" accept=".dxf,.geojson,.json,.txt,.csv" onChange={(e) => handleFileOrOcr(e, false)} className="hidden" />
                </label>
                <label className="flex-1 h-[32px] px-2 rounded-lg bg-[#EFF8FF] hover:bg-[#E0F2FE] border border-[#BAE6FD] text-[10.5px] font-bold text-[#0D2542] inline-flex items-center justify-center gap-1 cursor-pointer">
                  <Camera className="w-3.5 h-3.5 text-[#0284C7]" />
                  Quét ảnh Sổ đỏ
                  <input type="file" accept="image/*" onChange={(e) => handleFileOrOcr(e, true)} className="hidden" />
                </label>
              </div>
            </div>
          </>
        )}

        {mode === "POINT_VN2000" && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-bold text-[#0D2542]">Nhập 1 điểm tọa độ VN-2000 (mét):</span>
              <button
                type="button"
                onClick={handleLoadSample}
                className="text-[10px] font-extrabold text-[#0284C7] hover:underline cursor-pointer"
              >
                Nạp mốc mẫu
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-[#475569] mb-0.5">X (Bắc / Northing)</label>
                <input
                  type="text"
                  value={singleX}
                  onChange={(e) => setSingleX(e.target.value)}
                  placeholder="VD: 1179997.72"
                  className="w-full h-[38px] px-2.5 rounded-xl border border-[#7DD3FC] bg-[#F8FCFF] font-mono font-bold text-xs tabular-data"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#475569] mb-0.5">Y (Đông / Easting)</label>
                <input
                  type="text"
                  value={singleY}
                  onChange={(e) => setSingleY(e.target.value)}
                  placeholder="VD: 420250.60"
                  className="w-full h-[38px] px-2.5 rounded-xl border border-[#7DD3FC] bg-[#F8FCFF] font-mono font-bold text-xs tabular-data"
                />
              </div>
            </div>
          </div>
        )}

        {mode === "POINT_WGS84" && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[10.5px] font-bold text-[#0D2542]">Dán tọa độ Google Maps / GPS (Lat, Lng):</label>
              <button
                type="button"
                onClick={handleLoadSample}
                className="text-[10px] font-extrabold text-[#0284C7] hover:underline cursor-pointer"
              >
                Lấy tâm tỉnh
              </button>
            </div>
            <input
              type="text"
              value={wgsInput}
              onChange={(e) => setWgsInput(e.target.value)}
              placeholder="VD: 10.669500, 107.772800"
              className="w-full h-[38px] px-3 rounded-xl border border-[#7DD3FC] bg-[#F8FCFF] font-mono font-bold text-xs tabular-data"
            />
          </div>
        )}

        {/* Custom Position Note & Auto-Pin History Toggle */}
        <div>
          <label className="block text-[10px] font-bold text-[#475569] mb-0.5">
            Tên / Ghi chú vị trí ghim lên bản đồ (tùy chọn)
          </label>
          <input
            type="text"
            value={noteLabel}
            onChange={(e) => setNoteLabel(e.target.value)}
            placeholder="VD: Thửa đất Xã Tân Hải · Sổ đỏ nhà anh Minh"
            className="w-full h-[36px] px-2.5 rounded-xl border border-[#B7D7EC] bg-white text-xs text-[#0D2542]"
          />
        </div>

        <label className="flex items-center gap-2 text-[11px] font-semibold text-[#0D2542] cursor-pointer">
          <input
            type="checkbox"
            checked={saveHistory}
            onChange={(e) => setSaveHistory(e.target.checked)}
            className="w-3.5 h-3.5 accent-[#0284C7]"
          />
          <span>Tự động ghim lưu vị trí này vào Lịch sử tra cứu</span>
        </label>

        {statusMsg && (
          <div className="rounded-xl bg-[#EFF8FF] border border-[#BAE6FD] px-2.5 py-2 text-[11px] text-[#0369A1] font-medium">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-2.5 py-2 text-[11px] text-[#B91C1C] font-semibold">
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-[42px] rounded-xl bg-[#0D2542] hover:bg-[#1B4965] text-[#FFF6BC] font-extrabold text-xs inline-flex items-center justify-center gap-2 shadow-[0_3px_0_rgba(2,132,199,0.35)] cursor-pointer transition-colors"
        >
          {submitting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : mode === "POLYGON_VN2000" ? (
            <Compass className="w-4 h-4" />
          ) : (
            <Navigation className="w-4 h-4" />
          )}
          {mode === "POLYGON_VN2000"
            ? "Vẽ ranh Sổ đỏ & Bay tới đúng vị trí →"
            : "Bay thẳng tới đúng tọa độ này →"}
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            setActiveTab("digitizer");
          }}
          className="w-full py-1.5 text-[11px] font-bold text-[#0284C7] hover:underline inline-flex items-center justify-center gap-1 cursor-pointer"
        >
          <MapPin className="w-3 h-3" />
          Mở công cụ nhập từng đỉnh bảng đầy đủ (Tab VN-2000)
          <ArrowUpRight className="w-3 h-3" />
        </button>
      </form>
    </div>
  );
}
