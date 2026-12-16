"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSearch,
  Landmark,
  Loader2,
  Newspaper,
  Radar,
  Receipt,
  ShieldAlert,
  ShieldCheck,
  Siren,
  TrendingDown,
} from "lucide-react";

import { DisclaimerBanner } from "@/views/shared/PrimitivesView";
import { diachinhApi } from "@/controllers/api.controller";
import { formatVnd } from "@/controllers/gis-math.controller";
import { PROVINCES_34 } from "@/models/province.model";
import { useMapStore } from "@/models/map.store";
import type { DueDiligenceResult, LegalPrefillContext } from "@/models/domain.model";

interface Props {
  prefill?: LegalPrefillContext | null;
  onConsumedPrefill?: () => void;
}

export function DueDiligenceScannerView({ prefill, onConsumedPrefill }: Props) {
  const selectedProvinceCode = useMapStore((s) => s.selectedProvinceCode);

  const [provinceCode, setProvinceCode] = useState(selectedProvinceCode);
  const [locationQuery, setLocationQuery] = useState("");
  const [projectOrOwner, setProjectOrOwner] = useState("");
  const [taxCode, setTaxCode] = useState("");
  const [mapSheetNo, setMapSheetNo] = useState("");
  const [parcelNo, setParcelNo] = useState("");
  const [latVal, setLatVal] = useState<number | null>(null);
  const [lngVal, setLngVal] = useState<number | null>(null);

  const [areaSqm, setAreaSqm] = useState<number>(100);
  const [quotaSqm, setQuotaSqm] = useState<number>(150);
  const [askingPriceInput, setAskingPriceInput] = useState("");
  const [statePriceInput, setStatePriceInput] = useState("");
  const [hasTaxDebtNote, setHasTaxDebtNote] = useState(false);
  const [unpaidTaxInput, setUnpaidTaxInput] = useState("");
  const [overdueDays, setOverdueDays] = useState<number>(0);

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<DueDiligenceResult | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function executeScan(overrides?: {
    provinceCode?: string;
    locationQuery?: string;
    lat?: number | null;
    lng?: number | null;
    areaSqm?: number;
    statePrice?: number | null;
    mapSheet?: number | null;
    parcel?: number | null;
  }) {
    const prov = overrides?.provinceCode ?? provinceCode;
    const loc = overrides?.locationQuery ?? locationQuery;
    const effLat = overrides?.lat !== undefined ? overrides.lat : latVal;
    const effLng = overrides?.lng !== undefined ? overrides.lng : lngVal;
    const effArea = overrides?.areaSqm ?? areaSqm;
    const effSheet = overrides?.mapSheet !== undefined ? overrides.mapSheet : mapSheetNo ? parseInt(mapSheetNo, 10) : null;
    const effParcel = overrides?.parcel !== undefined ? overrides.parcel : parcelNo ? parseInt(parcelNo, 10) : null;
    const effStatePrice =
      overrides?.statePrice !== undefined
        ? overrides.statePrice
        : statePriceInput.trim()
          ? Math.round(Number(statePriceInput.replace(/[^\d]/g, "")))
          : null;
    const effAskingPrice = askingPriceInput.trim()
      ? Math.round(Number(askingPriceInput.replace(/[^\d]/g, "")))
      : null;
    const effUnpaidTax = unpaidTaxInput.trim()
      ? Math.round(Number(unpaidTaxInput.replace(/[^\d]/g, "")))
      : null;

    setLoading(true);
    try {
      const res = await diachinhApi.runDueDiligence({
        province_code: prov,
        location_query: loc,
        project_or_owner_name: projectOrOwner.trim() || null,
        tax_code: taxCode.trim() || null,
        map_sheet_no: effSheet && effSheet > 0 ? effSheet : null,
        parcel_no: effParcel && effParcel > 0 ? effParcel : null,
        lat: effLat,
        lng: effLng,
        area_sqm: Math.max(1, effArea || 100),
        residential_quota_sqm: Math.max(1, quotaSqm || 150),
        asking_price_vnd_sqm: effAskingPrice && effAskingPrice > 0 ? effAskingPrice : null,
        state_price_vnd_sqm: effStatePrice && effStatePrice > 0 ? effStatePrice : null,
        has_red_book_tax_debt_note: hasTaxDebtNote,
        unpaid_tax_amount_vnd: effUnpaidTax && effUnpaidTax > 0 ? effUnpaidTax : null,
        overdue_days: Math.max(0, overdueDays || 0),
      });
      setResult(res);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!prefill || prefill.initial_mode !== "due_diligence") return;
    const nextProv = prefill.province_code || selectedProvinceCode;
    const nextLoc = prefill.location_label || "";
    const nextLat = prefill.lat ?? null;
    const nextLng = prefill.lng ?? null;
    const nextArea = prefill.area_sqm && prefill.area_sqm > 0 ? Math.round(prefill.area_sqm) : 100;
    const nextStatePrice = prefill.state_residential_price_vnd_sqm ?? null;
    const nextSheet = prefill.map_sheet_no ?? null;
    const nextParcel = prefill.parcel_no ?? null;

    setProvinceCode(nextProv);
    setLocationQuery(nextLoc);
    setLatVal(nextLat);
    setLngVal(nextLng);
    setAreaSqm(nextArea);
    setStatePriceInput(nextStatePrice ? String(nextStatePrice) : "");
    setMapSheetNo(nextSheet ? String(nextSheet) : "");
    setParcelNo(nextParcel ? String(nextParcel) : "");
    onConsumedPrefill?.();

    void executeScan({
      provinceCode: nextProv,
      locationQuery: nextLoc,
      lat: nextLat,
      lng: nextLng,
      areaSqm: nextArea,
      statePrice: nextStatePrice,
      mapSheet: nextSheet,
      parcel: nextParcel,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  function copyKeyword(text: string, key: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 1500);
    }
  }

  const tierStyles = {
    SAFE_LOW_RISK: {
      bg: "bg-emerald-50 border-[#10B981]",
      bar: "#10B981",
      badge: "bg-[#10B981] text-white",
    },
    MODERATE_CAUTION: {
      bg: "bg-[#F0F9FF] border-[#0284C7]",
      bar: "#0284C7",
      badge: "bg-[#0284C7] text-white",
    },
    HIGH_RISK_INVESTIGATE: {
      bg: "bg-amber-50 border-[#F59E0B]",
      bar: "#F59E0B",
      badge: "bg-[#D97706] text-white",
    },
    CRITICAL_DO_NOT_DEPOSIT: {
      bg: "bg-red-50 border-[#DC2626]",
      bar: "#DC2626",
      badge: "bg-[#DC2626] text-white",
    },
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* LEFT 5 COLS: Multi-Source Dispute & Tax Scanner Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void executeScan();
        }}
        className="lg:col-span-5 rounded-2xl border-[1.5px] border-[#0D2542] bg-white p-4 sm:p-5 space-y-3.5 shadow-[0_3px_0_rgba(13,37,66,0.1)]"
      >
        <div className="flex items-center justify-between border-b border-[#E0F2FE] pb-2.5">
          <h2 className="text-sm font-black text-[#0D2542] inline-flex items-center gap-1.5">
            <Radar className="w-4 h-4 text-[#0284C7]" />
            Thông tin Quét Tranh chấp &amp; Thuế má
          </h2>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFFBE0] border border-[#0D2542]/20 text-[#0D2542]">
            5 Trụ cột LIVE
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-bold text-[#0D2542] mb-1">Tỉnh / Thành phố</label>
            <select
              value={provinceCode}
              onChange={(e) => setProvinceCode(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl border border-[#B7D7EC] bg-[#F8FBFE] text-xs font-semibold text-[#0D2542]"
            >
              {PROVINCES_34.map((p) => (
                <option key={p.province_code} value={p.province_code}>
                  {p.name_vi}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#0D2542] mb-1">Khu vực / Đường / Xã / Phường</label>
            <input
              type="text"
              value={locationQuery}
              onChange={(e) => setLocationQuery(e.target.value)}
              placeholder="VD: Thị xã La Gi, Xã Tân Hải..."
              className="w-full min-h-[40px] px-3 rounded-xl border border-[#B7D7EC] bg-[#F8FBFE] text-xs text-[#0D2542]"
            />
          </div>
        </div>

        {/* Corporate Tax ID & Developer / Project Check */}
        <div className="rounded-xl border border-[#BAE6FD] bg-[#F4FAFF] p-3 space-y-2.5">
          <div className="text-[11px] font-extrabold text-[#0D2542] inline-flex items-center gap-1.5">
            <Receipt className="w-3.5 h-3.5 text-[#0284C7]" />
            Kiểm tra Pháp nhân, Mã số thuế &amp; Dự án (API Tổng cục Thuế)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-[#0D2542] mb-0.5">Mã số thuế CĐT / Công ty bán</label>
              <input
                type="text"
                value={taxCode}
                onChange={(e) => setTaxCode(e.target.value)}
                placeholder="VD: 0101245486 (10/13 số)"
                className="w-full h-[38px] px-3 rounded-xl border border-[#7DD3FC] bg-white font-mono text-xs font-bold tabular-data"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#0D2542] mb-0.5">Tên Dự án / Chủ đầu tư</label>
              <input
                type="text"
                value={projectOrOwner}
                onChange={(e) => setProjectOrOwner(e.target.value)}
                placeholder="VD: NovaWorld, Aqua City..."
                className="w-full h-[38px] px-3 rounded-xl border border-[#B7D7EC] bg-white text-xs"
              />
            </div>
          </div>
        </div>

        {/* Asking Price Trap Detector + Parcel Identity */}
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-bold text-[#0D2542] mb-1">
              Giá người bán đang chào (₫/m²)
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={askingPriceInput}
              onChange={(e) => setAskingPriceInput(e.target.value.replace(/[^\d]/g, ""))}
              placeholder="VD: 5000000 (soi bẫy giá rẻ!)"
              className="w-full h-[38px] px-3 rounded-xl border border-[#B7D7EC] bg-[#F8FBFE] font-mono text-xs font-bold tabular-data"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#0D2542] mb-1">
              Bảng giá đất NN (₫/m² — tính thuế năm)
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={statePriceInput}
              onChange={(e) => setStatePriceInput(e.target.value.replace(/[^\d]/g, ""))}
              placeholder="Tự lấy nếu tỉnh đã nạp QĐ"
              className="w-full h-[38px] px-3 rounded-xl border border-[#B7D7EC] bg-[#F8FBFE] font-mono text-xs font-bold tabular-data"
            />
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2">
          <div>
            <label className="block text-[10px] font-bold text-[#475569] mb-0.5">Số tờ</label>
            <input
              type="number"
              value={mapSheetNo}
              onChange={(e) => setMapSheetNo(e.target.value)}
              placeholder="VD: 18"
              className="w-full h-[36px] px-2 rounded-lg border border-[#B7D7EC] bg-[#F8FBFE] font-mono text-xs tabular-data"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#475569] mb-0.5">Số thửa</label>
            <input
              type="number"
              value={parcelNo}
              onChange={(e) => setParcelNo(e.target.value)}
              placeholder="VD: 102"
              className="w-full h-[36px] px-2 rounded-lg border border-[#B7D7EC] bg-[#F8FBFE] font-mono text-xs tabular-data"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#475569] mb-0.5">Diện tích (m²)</label>
            <input
              type="number"
              value={areaSqm}
              onChange={(e) => setAreaSqm(Number(e.target.value))}
              className="w-full h-[36px] px-2 rounded-lg border border-[#B7D7EC] bg-[#F8FBFE] font-mono text-xs tabular-data"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#475569] mb-0.5">Hạn mức (m²)</label>
            <input
              type="number"
              value={quotaSqm}
              onChange={(e) => setQuotaSqm(Number(e.target.value))}
              className="w-full h-[36px] px-2 rounded-lg border border-[#B7D7EC] bg-[#F8FBFE] font-mono text-xs tabular-data"
            />
          </div>
        </div>

        {/* Page-4 Red Book Tax Debt & Late Payment Calculator */}
        <div className="rounded-xl border border-amber-200 bg-[#FFFDF2] p-3 space-y-2">
          <label className="flex items-start gap-2.5 text-xs font-bold text-[#0D2542] cursor-pointer">
            <input
              type="checkbox"
              checked={hasTaxDebtNote}
              onChange={(e) => setHasTaxDebtNote(e.target.checked)}
              className="w-4 h-4 accent-[#DC2626] mt-0.5 shrink-0"
            />
            <span>Trang 4 Sổ đỏ có ghi dòng &ldquo;Nợ tiền sử dụng đất&rdquo; hoặc đang nợ thuế quá hạn</span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-bold text-[#78350F] mb-0.5">Số tiền nợ thuế / tiền SDĐ (₫)</label>
              <input
                type="text"
                inputMode="numeric"
                value={unpaidTaxInput}
                onChange={(e) => setUnpaidTaxInput(e.target.value.replace(/[^\d]/g, ""))}
                placeholder="VD: 150000000"
                className="w-full h-[36px] px-2.5 rounded-lg border border-amber-300 bg-white font-mono text-xs tabular-data"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#78350F] mb-0.5">Số ngày chậm nộp (0,03%/ngày)</label>
              <input
                type="number"
                min={0}
                value={overdueDays}
                onChange={(e) => setOverdueDays(Number(e.target.value))}
                placeholder="VD: 120"
                className="w-full h-[36px] px-2.5 rounded-lg border border-amber-300 bg-white font-mono text-xs tabular-data"
              />
            </div>
          </div>
        </div>

        {latVal !== null && lngVal !== null && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] font-mono text-[#065F46]">
            ★ Đã gắn tọa độ bản đồ ({latVal.toFixed(5)}, {lngVal.toFixed(5)}) — tự động đối chiếu Quy hoạch .gov.vn!
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full min-h-[48px] rounded-xl bg-[#0D2542] hover:bg-[#1B4965] text-[#FFF6BC] font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-[0_3px_0_rgba(2,132,199,0.35)] cursor-pointer transition-colors"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSearch className="w-4 h-4" />}
          Quét Tranh chấp, Thuế má &amp; Bẫy Giá Rẻ (5 Trụ cột LIVE)
        </button>
      </form>

      {/* RIGHT 7 COLS: 5-Pillar Live Risk Intelligence Report */}
      <div className="lg:col-span-7 space-y-4">
        {result ? (
          <>
            {/* 1. Composite Safety Score + 5-Pillar Weight Bars */}
            <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-white p-4 sm:p-5 space-y-4 shadow-[0_3px_0_rgba(13,37,66,0.1)]">
              <div className={`rounded-2xl border-2 p-4 ${tierStyles[result.risk_tier].bg}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[10.5px] font-black ${tierStyles[result.risk_tier].badge}`}>
                      {result.has_critical_veto ? "HARD VETO · CÓ RỦI RO CHẶN" : "ĐIỂM AN TOÀN PHÁP LÝ 5 TRỤ CỘT"}
                    </span>
                    <h2 className="text-base sm:text-lg font-black text-[#0D2542] mt-1">{result.risk_label_vi}</h2>
                    <div className="text-[11px] text-[#334155] font-medium mt-0.5">
                      Địa bàn quét: <strong>{result.location_query}</strong> ({result.province_name}) · Tốc độ quét{" "}
                      <span className="font-mono font-bold text-[#0284C7]">{result.latency_ms}ms</span>
                    </div>
                  </div>
                  <div
                    className="w-16 h-16 rounded-2xl flex flex-col items-center justify-center text-white font-mono font-black tabular-data shrink-0"
                    style={{ backgroundColor: tierStyles[result.risk_tier].bar }}
                  >
                    <span className="text-xl leading-none">{result.safety_score}</span>
                    <span className="text-[9px] opacity-90 mt-0.5">/100 Đ</span>
                  </div>
                </div>
              </div>

              {/* 5 Weighted Pillar Progress Bars */}
              <div className="space-y-2.5">
                <div className="text-xs font-black text-[#0D2542] uppercase">
                  Phân tích 5 Trụ cột Thuật toán Chấm điểm Rủi ro (Trọng số 100%)
                </div>
                {result.pillars.map((p) => {
                  const barColor =
                    p.score >= 80 ? "#10B981" : p.score >= 55 ? "#F59E0B" : "#DC2626";
                  return (
                    <div key={p.id} className="rounded-xl border border-[#E0F2FE] bg-[#F8FCFF] p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-extrabold text-[#0D2542]">
                          {p.name_vi}{" "}
                          <span className="text-[10px] font-mono text-[#64748B]">({p.weight_pct}%)</span>
                        </span>
                        <span className="font-mono font-black tabular-data" style={{ color: barColor }}>
                          {p.score}/100
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#E2E8F0] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${p.score}%`, backgroundColor: barColor }}
                        />
                      </div>
                      <p className="text-[11px] text-[#475569] leading-relaxed">{p.summary_vi}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 2. Prioritized Legal & Tax Risk Alerts */}
            <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-white overflow-hidden">
              <div className="px-4 py-2.5 bg-[#FEF2F2] border-b border-red-200 flex items-center justify-between">
                <span className="text-xs font-black text-[#991B1B] uppercase inline-flex items-center gap-1.5">
                  <Siren className="w-4 h-4 text-[#DC2626]" />
                  CẢNH BÁO TRANH CHẤP, THUẾ MÁ &amp; RỦI RO PHÁT HIỆN ({result.alerts.length})
                </span>
              </div>
              <div className="p-4 space-y-2.5">
                {result.alerts.map((al, idx) => {
                  const isCrit = al.severity === "CRITICAL";
                  const isHigh = al.severity === "HIGH";
                  return (
                    <div
                      key={`${al.code}-${idx}`}
                      className={`rounded-xl border-l-4 border p-3 space-y-1 text-xs ${
                        isCrit
                          ? "border-red-500 bg-red-50/90"
                          : isHigh
                            ? "border-orange-400 bg-orange-50/90"
                            : "border-amber-400 bg-[#FFFBE0]"
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {isCrit ? (
                          <ShieldAlert className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                        )}
                        <div className="font-black text-[#0D2542]">{al.title_vi}</div>
                      </div>
                      <p className="text-[#1E293B] pl-6 leading-relaxed">{al.detail_vi}</p>
                      <div className="pl-6 text-[#0369A1] font-semibold">→ Khuyến nghị: {al.action_vi}</div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3. Live Tax Entity (Tổng cục Thuế / VietQR) + Statutory Tax Obligations */}
            <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-white overflow-hidden">
              <div className="px-4 py-2.5 bg-[#FFFBE0] border-b border-[#0D2542]/20 flex items-center justify-between">
                <span className="text-xs font-black text-[#0D2542] uppercase inline-flex items-center gap-1.5">
                  <Receipt className="w-4 h-4 text-[#D97706]" />
                  KIỂM TRA THUẾ MÁ, PHÁP NHÂN &amp; TIỀN PHẠT CHẬM NỘP
                </span>
              </div>
              <div className="p-4 space-y-3 text-xs">
                {/* Live Tax Entity Box */}
                {result.tax_entity.entity ? (
                  <div
                    className={`rounded-xl border p-3 space-y-1 ${
                      result.tax_entity.is_active
                        ? "border-emerald-300 bg-emerald-50/70"
                        : "border-red-400 bg-red-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-[#0D2542] inline-flex items-center gap-1.5">
                        {result.tax_entity.is_active ? (
                          <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
                        ) : (
                          <ShieldAlert className="w-4 h-4 text-[#DC2626]" />
                        )}
                        {result.tax_entity.entity.name}
                      </strong>
                      <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-white border border-black/10">
                        MST: {result.tax_entity.entity.tax_code}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#334155]">
                      Địa chỉ ĐKKD: {result.tax_entity.entity.address}
                    </div>
                    <div className="text-[11px] font-extrabold text-[#0D2542]">
                      Trạng thái Tổng cục Thuế:{" "}
                      <span className={result.tax_entity.is_active ? "text-[#059669]" : "text-[#DC2626]"}>
                        {result.tax_entity.entity.tax_status}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#BAE6FD] bg-[#F8FCFF] p-2.5 text-[11px] text-[#475569]">
                    {result.tax_entity.message_vi}
                  </div>
                )}

                {/* Statutory Annual Land Tax + Late Payment Penalty */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 tabular-data">
                  <div className="rounded-xl border border-[#BAE6FD] bg-[#EFF8FF] p-3">
                    <div className="text-[10.5px] font-bold text-[#475569]">Thuế SDĐ phi nông nghiệp hằng năm</div>
                    <div className="text-base font-black font-mono text-[#0D2542] mt-0.5">
                      {result.tax_calculations.annual_non_agri_land_tax_vi}
                    </div>
                    <div className="text-[10.5px] text-[#475569] mt-1 leading-snug">
                      {result.tax_calculations.annual_tax_formula_vi}
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-[#FFFDF2] p-3">
                    <div className="text-[10.5px] font-bold text-[#78350F]">
                      Phạt chậm nộp thuế (0,03%/ngày — Đ59 Luật QLT)
                    </div>
                    <div className="text-base font-black font-mono text-[#B45309] mt-0.5">
                      {result.tax_calculations.late_payment_penalty_vi
                        ? `+${result.tax_calculations.late_payment_penalty_vi}`
                        : "0 ₫ (Chưa ghi nhận nợ)"}
                    </div>
                    {result.tax_calculations.total_arrears_due_vi && (
                      <div className="text-[11px] font-extrabold text-[#991B1B] mt-0.5">
                        Tổng gốc + phạt: {result.tax_calculations.total_arrears_due_vi}
                      </div>
                    )}
                    <div className="text-[10px] text-[#78350F] mt-0.5">
                      {result.tax_calculations.late_penalty_formula_vi}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 4. Market Legal Red Flags & Price-Trap Anomaly Detection */}
            <div className="rounded-2xl border border-[#B7D7EC] bg-white p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-black text-[#0D2542] uppercase inline-flex items-center gap-1.5">
                  <TrendingDown className="w-4 h-4 text-[#0284C7]" />
                  PHÂN TÍCH TÍN HIỆU RỦI RO THỊ TRƯỜNG ({result.market_signals.sample_count} TIN THẬT)
                </span>
                {result.market_signals.area_median_vnd_sqm && (
                  <span className="font-mono text-[11px] font-bold text-[#0284C7] bg-[#EFF8FF] px-2 py-0.5 rounded-full">
                    Trung vị khu vực: {formatVnd(result.market_signals.area_median_vnd_sqm)}
                  </span>
                )}
              </div>

              {result.market_signals.price_anomaly && (
                <div
                  className={`rounded-xl border p-3 ${
                    result.market_signals.price_anomaly.status === "PRICE_TRAP_EXTREME"
                      ? "border-red-400 bg-red-50 text-[#991B1B]"
                      : result.market_signals.price_anomaly.status === "NORMAL_RANGE"
                        ? "border-emerald-200 bg-emerald-50/70 text-[#065F46]"
                        : "border-amber-300 bg-amber-50 text-[#78350F]"
                  }`}
                >
                  <div className="font-bold">{result.market_signals.price_anomaly.verdict_vi}</div>
                </div>
              )}

              {result.market_signals.flagged_samples.length > 0 ? (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-[#991B1B]">
                    Phát hiện {result.market_signals.red_flag_listing_count} tin rao có dấu hiệu giấy tờ rủi ro trong khu vực ({result.market_signals.red_flag_ratio_pct}%):
                  </div>
                  {result.market_signals.flagged_samples.map((ad) => (
                    <a
                      key={ad.list_id}
                      href={ad.listing_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block rounded-xl border border-amber-200 bg-[#FFFDF5] hover:border-[#0284C7] p-2.5 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-[#0D2542] line-clamp-1">{ad.subject}</span>
                        <span className="shrink-0 font-mono font-bold text-[#0284C7]">
                          {formatVnd(ad.price_vnd_sqm)}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-[#B45309] font-semibold mt-0.5">
                        ⚠ {ad.reason_vi}
                      </div>
                    </a>
                  ))}
                </div>
              ) : (
                <div className="text-[11.5px] text-[#047857] inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                  Không phát hiện tin rao vi bằng / giấy tay / sổ chung trong mẫu tin vừa quét quanh khu vực này.
                </div>
              )}
            </div>

            {/* 5. Live Vietnamese Legal Press & Dispute OSINT Articles */}
            <div className="rounded-2xl border border-[#B7D7EC] bg-white p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-black text-[#0D2542] uppercase inline-flex items-center gap-1.5">
                  <Newspaper className="w-4 h-4 text-[#0284C7]" />
                  QUÉT BÁO CHÍ TRANH CHẤP, KÊ BIÊN &amp; NỢ THUẾ ({result.osint_disputes.relevant_hit_count} TIN TRÙNG KHỚP)
                </span>
              </div>
              {result.osint_disputes.articles.length > 0 ? (
                <div className="space-y-2">
                  {result.osint_disputes.articles.map((art, i) => (
                    <a
                      key={i}
                      href={art.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block rounded-xl border border-[#E0F2FE] hover:border-[#0284C7] hover:bg-[#F8FCFF] p-3 transition-colors"
                    >
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-black text-white ${
                            art.severity === "CRITICAL"
                              ? "bg-[#DC2626]"
                              : art.severity === "HIGH"
                                ? "bg-[#EA580C]"
                                : "bg-[#D97706]"
                          }`}
                        >
                          {art.matched_keyword.toUpperCase()}
                        </span>
                        <span className="text-[10.5px] font-bold text-[#0284C7]">{art.source}</span>
                        {art.pub_year && (
                          <span className="text-[10px] font-mono text-[#64748B]">· {art.pub_year}</span>
                        )}
                      </div>
                      <div className="font-bold text-[#0D2542] leading-snug inline-flex items-start gap-1">
                        <span>{art.title}</span>
                        <ExternalLink className="w-3 h-3 shrink-0 mt-0.5 text-[#0284C7]" />
                      </div>
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-[11.5px] text-[#475569]">
                  Không ghi nhận bài báo cảnh báo tranh chấp đất / kê biên / cưỡng chế thuế trùng chính xác với{" "}
                  <strong>{result.osint_disputes.queried_target || result.location_query}</strong> (đã lọc nhiễu dấu tiếng Việt).
                </p>
              )}
            </div>

            {/* 6. 5 Official Government Legal & Tax Verification Portals (1-Click + Copy Keyword) */}
            <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-[#F4FAFF] p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-black text-[#0D2542] uppercase inline-flex items-center gap-1.5">
                  <Landmark className="w-4 h-4 text-[#0284C7]" />
                  5 CỔNG TRA CỨU CHÍNH THỐNG NHÀ NƯỚC (ĐỐI CHIẾU HỒ SƠ GỐC)
                </span>
                {result.copy_search_query && (
                  <button
                    type="button"
                    onClick={() => copyKeyword(result.copy_search_query, "all")}
                    className="px-2.5 py-1 rounded-full bg-[#FFF6BC] border border-[#0D2542] text-[10.5px] font-extrabold text-[#0D2542] inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedId === "all" ? <Check className="w-3 h-3 text-[#059669]" /> : <Copy className="w-3 h-3" />}
                    {copiedId === "all" ? "Đã chép từ khóa" : "Chép từ khóa tra"}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {result.official_registries.map((reg) => (
                  <div key={reg.id} className="rounded-xl bg-white border border-[#BAE6FD] p-3 flex flex-col justify-between gap-2">
                    <div>
                      <div className="font-extrabold text-[#0D2542] text-[11.5px] inline-flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
                        {reg.name_vi}
                      </div>
                      <p className="text-[10.5px] text-[#475569] mt-0.5 leading-snug">{reg.purpose_vi}</p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#E0F2FE]">
                      <button
                        type="button"
                        onClick={() => copyKeyword(reg.suggested_keyword, reg.id)}
                        className="text-[10px] font-mono text-[#475569] hover:text-[#0D2542] truncate cursor-pointer"
                        title={`Chép: ${reg.suggested_keyword}`}
                      >
                        {copiedId === reg.id ? "✓ Đã chép!" : `Gợi ý: ${reg.suggested_keyword}`}
                      </button>
                      <a
                        href={reg.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 px-2.5 py-1 rounded-lg bg-[#0D2542] hover:bg-[#1B4965] text-[#FFF6BC] text-[10.5px] font-bold inline-flex items-center gap-1"
                      >
                        Mở cổng <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="rounded-2xl border-2 border-dashed border-[#7DD3FC] bg-white p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#EFF8FF] border border-[#BAE6FD] flex items-center justify-center mx-auto">
              <FileSearch className="w-6 h-6 text-[#0284C7]" />
            </div>
            <h3 className="text-base font-black text-[#0D2542]">
              Hệ thống Quét Tranh chấp, Thuế má &amp; Rủi ro Pháp lý Đa nguồn (5 Trụ cột LIVE)
            </h3>
            <p className="text-xs text-[#475569] leading-relaxed max-w-lg mx-auto">
              Nhập <strong>Khu vực / Đường / Dự án</strong>, <strong>Mã số thuế chủ đầu tư</strong> (nếu có) và{" "}
              <strong>Giá chào bán</strong> để hệ thống quét đồng thời 5 nguồn dữ liệu sống (API Tổng cục Thuế/VietQR, Báo chí pháp luật VN, Tín hiệu Vi bằng/Sổ chung &amp; Bẫy giá rẻ Modified IQR, Quy hoạch .gov.vn và 5 Cổng tra cứu Nhà nước).
            </p>
          </div>
        )}

        <DisclaimerBanner text={result?.disclaimer} />
      </div>
    </div>
  );
}
