"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  BookOpen,
  Building2,
  Calculator,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileWarning,
  HardHat,
  Home,
  Info,
  Loader2,
  MapPin,
  Scale,
  Scissors,
  ShieldAlert,
  Siren,
  XCircle,
} from "lucide-react";

import { DisclaimerBanner, LockedFeatureCard } from "@/views/shared/PrimitivesView";
import { DueDiligenceScannerView } from "@/views/legal/DueDiligenceScannerView";
import { diachinhApi } from "@/controllers/api.controller";
import { formatVnd } from "@/controllers/gis-math.controller";
import { LAND_USE_TT08 } from "@/models/land-use.model";
import { PROVINCES_34 } from "@/models/province.model";
import { useAuthStore } from "@/models/auth.store";
import { useMapStore } from "@/models/map.store";
import type {
  LegalPrescreenResult,
  LegalProcedureType,
  LegalProvinceRefPrice,
} from "@/models/domain.model";

const PROCEDURES: Array<{
  id: LegalProcedureType;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "FIRST_CERTIFICATE",
    label: "Làm Sổ đỏ lần đầu",
    shortDesc: "Cấp GCN mới · NĐ 103",
    icon: FileCheck2,
  },
  {
    id: "CONVERT_TO_RESIDENTIAL",
    label: "Lên Thổ cư",
    shortDesc: "Chuyển đất vườn/lúa → ODT",
    icon: Home,
  },
  {
    id: "TRANSFER_BUY_SELL",
    label: "Mua bán / Sang tên",
    shortDesc: "Thuế 2% · Trước bạ 0,5%",
    icon: ArrowRightLeft,
  },
  {
    id: "SPLIT_PARCEL",
    label: "Tách / Hợp thửa",
    shortDesc: "Điều 220 · Lối đi & MT",
    icon: Scissors,
  },
  {
    id: "CONSTRUCTION_PERMIT",
    label: "Xây dựng / Hoàn công",
    shortDesc: "GPXD · Lộ giới · Phạt",
    icon: HardHat,
  },
];

function formatCompactMoney(val: number | null | undefined): string {
  if (!val || val <= 0) return "";
  if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2).replace(".", ",")} tỷ ₫`;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1).replace(".", ",")} triệu ₫`;
  return `${val.toLocaleString("vi-VN")} ₫`;
}

export function LegalPrescreenView() {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const selectedProvinceCode = useMapStore((s) => s.selectedProvinceCode);
  const legalPrefill = useMapStore((s) => s.legalPrefill);
  const clearLegalPrefill = useMapStore((s) => s.clearLegalPrefill);

  const [legalSubMode, setLegalSubMode] = useState<"due_diligence" | "cost_calculator">("due_diligence");
  const [procedureType, setProcedureType] = useState<LegalProcedureType>("CONVERT_TO_RESIDENTIAL");
  const [provinceCode, setProvinceCode] = useState(selectedProvinceCode);
  const [locationLabel, setLocationLabel] = useState<string>("");

  const [currentLandCode, setCurrentLandCode] = useState("CLN");
  const [zoningLandCode, setZoningLandCode] = useState("ODT");
  const [publicOverlapPct, setPublicOverlapPct] = useState(0);

  const [areaSqm, setAreaSqm] = useState<number>(100);
  const [quotaSqm, setQuotaSqm] = useState<number>(150);
  const [frontageWidthM, setFrontageWidthM] = useState<string>("5");
  const [splitCount, setSplitCount] = useState<number>(2);

  // Price inputs (NEVER fabricated — blank by default unless synced/prefilled/entered)
  const [stateResPriceInput, setStateResPriceInput] = useState<string>("");
  const [stateAgriPriceInput, setStateAgriPriceInput] = useState<string>("");
  const [contractPriceInput, setContractPriceInput] = useState<string>("");

  // Legal conditions & risk checkboxes
  const [hasExistingCert, setHasExistingCert] = useState(true);
  const [isMortgaged, setIsMortgaged] = useState(false);
  const [isCoOwned, setIsCoOwned] = useState(false);
  const [hasPublicRoadAccess, setHasPublicRoadAccess] = useState(true);
  const [landExpiryExpired, setLandExpiryExpired] = useState(false);
  const [hasConstructionViolation, setHasConstructionViolation] = useState(false);

  const [documentStatus, setDocumentStatus] = useState("NO_DOC_STABLE_BEFORE_2014");
  const [stableSinceYear, setStableSinceYear] = useState(2008);
  const [hasDispute, setHasDispute] = useState(false);
  const [hasAcquisitionNotice, setHasAcquisitionNotice] = useState(false);
  const [communeConfirmed, setCommuneConfirmed] = useState(true);
  const [hasVn2000Map, setHasVn2000Map] = useState(true);
  const [satelliteVerified, setSatelliteVerified] = useState(false);

  const [provinceRefPrices, setProvinceRefPrices] = useState<LegalProvinceRefPrice[]>([]);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<LegalPrescreenResult | null>(null);

  const canLegal = hasPermission("perm_legal_prescreen");

  // Load synced official province street prices for 1-click picking (strict zero-hallucination)
  useEffect(() => {
    if (!canLegal) return;
    let active = true;
    diachinhApi
      .listStatePrices({ province_code: provinceCode, land_code: "ODT" })
      .then((res) => {
        if (!active) return;
        const mapped: LegalProvinceRefPrice[] = res.items.slice(0, 6).map((p) => ({
          price_id: p.price_id,
          street_name: p.street_name,
          segment: [p.segment_from, p.segment_to].filter(Boolean).join(" – "),
          land_code: p.land_code,
          vt1_vnd_sqm: p.vt1_vnd_sqm,
          vt2_vnd_sqm: p.vt2_vnd_sqm,
          vt3_vnd_sqm: p.vt3_vnd_sqm,
          vt4_vnd_sqm: p.vt4_vnd_sqm,
          legal_document: p.legal_document,
        }));
        setProvinceRefPrices(mapped);
      })
      .catch(() => {
        if (active) setProvinceRefPrices([]);
      });
    return () => {
      active = false;
    };
  }, [provinceCode, canLegal]);

  // Helper to invoke the backend Legal Cost & Risk API
  async function runEvaluation(overrides?: {
    procedureType?: LegalProcedureType;
    provinceCode?: string;
    currentLandCode?: string;
    zoningLandCode?: string;
    publicOverlapPct?: number;
    areaSqm?: number;
    frontageM?: number | null;
    stateResPrice?: number | null;
    stateAgriPrice?: number | null;
    contractPrice?: number | null;
    hasVn2000?: boolean;
    locationLabel?: string;
  }) {
    const proc = overrides?.procedureType ?? procedureType;
    const prov = overrides?.provinceCode ?? provinceCode;
    const currCode = overrides?.currentLandCode ?? currentLandCode;
    const zoneCode = overrides?.zoningLandCode ?? zoningLandCode;
    const overlap = overrides?.publicOverlapPct ?? publicOverlapPct;
    const area = overrides?.areaSqm ?? areaSqm;
    const parsedFrontage =
      overrides?.frontageM !== undefined
        ? overrides.frontageM
        : frontageWidthM.trim()
          ? Number(frontageWidthM)
          : null;
    const parsedResPrice =
      overrides?.stateResPrice !== undefined
        ? overrides.stateResPrice
        : stateResPriceInput.trim()
          ? Math.round(Number(stateResPriceInput.replace(/[^\d]/g, "")))
          : null;
    const parsedAgriPrice =
      overrides?.stateAgriPrice !== undefined
        ? overrides.stateAgriPrice
        : stateAgriPriceInput.trim()
          ? Math.round(Number(stateAgriPriceInput.replace(/[^\d]/g, "")))
          : null;
    const parsedContract =
      overrides?.contractPrice !== undefined
        ? overrides.contractPrice
        : contractPriceInput.trim()
          ? Math.round(Number(contractPriceInput.replace(/[^\d]/g, "")))
          : null;
    const vn2000 = overrides?.hasVn2000 ?? hasVn2000Map;
    const locLbl = overrides?.locationLabel ?? locationLabel;

    setLoading(true);
    try {
      const res = await diachinhApi.legalPrescreen({
        province_code: prov,
        procedure_type: proc,
        current_land_code: currCode,
        zoning_land_code: zoneCode,
        public_zoning_overlap_pct: overlap,
        area_sqm: Math.max(1, area || 100),
        residential_quota_sqm: Math.max(1, quotaSqm || 150),
        frontage_width_m: parsedFrontage && parsedFrontage > 0 ? parsedFrontage : null,
        split_count: Math.max(2, splitCount || 2),
        state_residential_price_vnd_sqm: parsedResPrice && parsedResPrice > 0 ? parsedResPrice : null,
        state_agri_price_vnd_sqm: parsedAgriPrice !== null && parsedAgriPrice >= 0 ? parsedAgriPrice : null,
        contract_price_vnd: parsedContract && parsedContract > 0 ? parsedContract : null,
        has_existing_certificate: proc === "FIRST_CERTIFICATE" ? false : hasExistingCert,
        is_mortgaged: isMortgaged,
        is_co_owned: isCoOwned,
        has_public_road_access: hasPublicRoadAccess,
        land_expiry_expired: landExpiryExpired,
        has_construction_violation: hasConstructionViolation,
        has_dispute: hasDispute,
        has_acquisition_notice: hasAcquisitionNotice,
        document_status: documentStatus,
        stable_use_since_year: stableSinceYear,
        commune_confirmed_no_dispute: communeConfirmed,
        has_vn2000_survey_map: vn2000,
        satellite_continuity_verified: satelliteVerified,
        location_label: locLbl.trim() || null,
      });
      setResult(res);
    } finally {
      setLoading(false);
    }
  }

  // Consume 1-click prefill sent from Map Inspector (selected lot / street / VN-2000 parcel)
  useEffect(() => {
    if (!legalPrefill || !canLegal) return;
    if (legalPrefill.initial_mode === "due_diligence") {
      setLegalSubMode("due_diligence");
      return;
    }
    setLegalSubMode("cost_calculator");
    const nextProc = legalPrefill.procedure_type ?? "CONVERT_TO_RESIDENTIAL";
    const nextProv = legalPrefill.province_code || selectedProvinceCode;
    const nextZone = legalPrefill.zoning_land_code || "UNSYNCED";
    const nextCurr = legalPrefill.current_land_code || (nextProc === "TRANSFER_BUY_SELL" ? "ODT" : "CLN");
    const nextArea = legalPrefill.area_sqm && legalPrefill.area_sqm > 0 ? Math.round(legalPrefill.area_sqm) : 100;
    const nextFrontage = legalPrefill.frontage_width_m ?? null;
    const nextResPrice = legalPrefill.state_residential_price_vnd_sqm ?? null;
    const nextContract = legalPrefill.contract_price_vnd ?? null;
    const nextOverlap = legalPrefill.public_zoning_overlap_pct ?? 0;
    const nextVn2000 = legalPrefill.has_vn2000_survey_map ?? true;
    const nextLoc = legalPrefill.location_label ?? "";

    setProcedureType(nextProc);
    setProvinceCode(nextProv);
    setZoningLandCode(nextZone);
    setCurrentLandCode(nextCurr);
    setAreaSqm(nextArea);
    setFrontageWidthM(nextFrontage ? String(Number(nextFrontage.toFixed(1))) : "");
    setStateResPriceInput(nextResPrice ? String(nextResPrice) : "");
    setContractPriceInput(nextContract ? String(nextContract) : "");
    setPublicOverlapPct(nextOverlap);
    setHasVn2000Map(nextVn2000);
    setLocationLabel(nextLoc);
    clearLegalPrefill();

    // Auto-run legal, cost & risk report immediately on arrival from Map!
    void runEvaluation({
      procedureType: nextProc,
      provinceCode: nextProv,
      currentLandCode: nextCurr,
      zoningLandCode: nextZone,
      publicOverlapPct: nextOverlap,
      areaSqm: nextArea,
      frontageM: nextFrontage,
      stateResPrice: nextResPrice,
      contractPrice: nextContract,
      hasVn2000: nextVn2000,
      locationLabel: nextLoc,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legalPrefill, canLegal]);

  if (!canLegal) {
    return (
      <div className="max-w-4xl mx-auto p-4 sm:p-6">
        <LockedFeatureCard
          featureTitle="Pháp lý Nhà đất, Dự toán Thuế/Lên Thổ Cư & Cảnh báo Rủi ro (Luật Đất đai 2024)"
          flagKey="perm_legal_prescreen"
          description="Kiểm tra đủ điều kiện làm Sổ đỏ, lên Thổ cư, mua bán sang tên, tách thửa và xin phép xây dựng; tính chi tiết tiền sử dụng đất, thuế TNCN, trước bạ và cảnh báo mọi rủi ro pháp lý."
        />
      </div>
    );
  }

  function handleSelectProcedure(proc: LegalProcedureType) {
    setProcedureType(proc);
    if (proc === "TRANSFER_BUY_SELL" || proc === "CONSTRUCTION_PERMIT") {
      setCurrentLandCode("ODT");
      setHasExistingCert(true);
    } else if (proc === "CONVERT_TO_RESIDENTIAL") {
      setCurrentLandCode("CLN");
      setHasExistingCert(true);
    } else if (proc === "FIRST_CERTIFICATE") {
      setHasExistingCert(false);
    }
    setResult(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await runEvaluation();
  }

  const levelBadgeStyles = {
    GREEN: {
      bg: "bg-emerald-50 border-[#10B981]",
      text: "text-[#059669]",
      bar: "#10B981",
      tag: "XANH · AN TOÀN SƠ BỘ",
    },
    AMBER: {
      bg: "bg-amber-50 border-[#F59E0B]",
      text: "text-[#B45309]",
      bar: "#F59E0B",
      tag: "VÀNG · CẦN XỬ LÝ RỦI RO / BỔ SUNG HỒ SƠ",
    },
    RED: {
      bg: "bg-red-50 border-[#EF4444]",
      text: "text-[#DC2626]",
      bar: "#EF4444",
      tag: "ĐỎ · RỦI RO NGHIÊM TRỌNG / BỊ CHẶN PHÁP LÝ",
    },
  };

  const severityStyles = {
    CRITICAL: {
      card: "border-red-500 bg-red-50/90",
      badge: "bg-[#DC2626] text-white",
      label: "BÁO ĐỘNG ĐỎ · CHẶN / NGUY CƠ MẤT TIỀN",
      iconColor: "text-[#DC2626]",
    },
    HIGH: {
      card: "border-orange-400 bg-orange-50/90",
      badge: "bg-[#EA580C] text-white",
      label: "RỦI RO CAO · CẦN PHÒNG NGỪA",
      iconColor: "text-[#EA580C]",
    },
    MEDIUM: {
      card: "border-amber-400 bg-[#FFFBE0]",
      badge: "bg-[#D97706] text-white",
      label: "LƯU Ý TÀI CHÍNH / PHÁP LÝ",
      iconColor: "text-[#D97706]",
    },
    LOW: {
      card: "border-sky-300 bg-[#F0F9FF]",
      badge: "bg-[#0284C7] text-white",
      label: "THÔNG TIN LƯU Ý",
      iconColor: "text-[#0284C7]",
    },
  };

  const parsedResNum = stateResPriceInput ? Number(stateResPriceInput.replace(/[^\d]/g, "")) : 0;
  const parsedAgriNum = stateAgriPriceInput ? Number(stateAgriPriceInput.replace(/[^\d]/g, "")) : 0;
  const parsedContractNum = contractPriceInput ? Number(contractPriceInput.replace(/[^\d]/g, "")) : 0;

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5">
      {/* Header Banner */}
      <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-gradient-to-r from-[#CEEBFB] via-[#EBF7FE] to-[#FFFBE0] p-4 sm:p-5 shadow-[0_3px_0_rgba(13,37,66,0.12)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white border border-[#0D2542]/25 text-[11px] font-extrabold text-[#0D2542]">
              <Scale className="w-3.5 h-3.5 text-[#0284C7]" />
              PHÁP LÝ ĐẤT ĐAI 2024–2026 · NĐ 101/2024 · NĐ 103/2024 · NĐ 10/2022
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-[#0D2542] mt-1.5">
              Tra cứu Pháp lý, Dự toán Chi phí (Sổ đỏ · Lên Thổ cư · Sang tên) &amp; Cảnh báo Rủi ro
            </h1>
            <p className="text-xs text-[#2B4662] mt-1 max-w-3xl leading-relaxed">
              Tính minh bạch từng đồng thuế/tiền sử dụng đất, lệ phí trước bạ, phí công chứng theo đúng công thức Luật Đất đai 31/2024/QH15 và bật báo động mọi rủi ro ẩn (tranh chấp, lộ giới, đất trồng lúa, thế chấp, mua giấy tay, bảng giá đất 2026) trước khi bạn ra quyết định.
            </p>
          </div>
          {locationLabel && (
            <div className="rounded-xl bg-white border border-[#0D2542]/25 px-3 py-2 text-xs">
              <div className="text-[10px] font-bold text-[#475569] inline-flex items-center gap-1">
                <MapPin className="w-3 h-3 text-[#0284C7]" /> Đang soi từ Bản đồ:
              </div>
              <div className="font-extrabold text-[#0D2542] mt-0.5">{locationLabel}</div>
            </div>
          )}
        </div>

        {/* Top-Level Mode Switcher: 5-Pillar Live Dispute/Tax Scanner vs 5-Procedure Cost Calculator */}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setLegalSubMode("due_diligence")}
            className={`px-4 py-2.5 rounded-xl border-[1.5px] text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer transition-all ${
              legalSubMode === "due_diligence"
                ? "bg-[#0D2542] text-[#FFF6BC] border-[#0D2542] shadow-[0_3px_0_rgba(2,132,199,0.35)]"
                : "bg-white text-[#0D2542] border-[#0D2542]/25 hover:bg-[#F0F9FF]"
            }`}
          >
            <Siren className="w-4 h-4" />
            1. Quét Tranh chấp, Thuế má &amp; Bẫy Giá (5 Trụ cột API LIVE)
          </button>
          <button
            type="button"
            onClick={() => setLegalSubMode("cost_calculator")}
            className={`px-4 py-2.5 rounded-xl border-[1.5px] text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer transition-all ${
              legalSubMode === "cost_calculator"
                ? "bg-[#0D2542] text-[#FFF6BC] border-[#0D2542] shadow-[0_3px_0_rgba(2,132,199,0.35)]"
                : "bg-white text-[#0D2542] border-[#0D2542]/25 hover:bg-[#F0F9FF]"
            }`}
          >
            <Calculator className="w-4 h-4" />
            2. Dự toán Chi phí Sổ đỏ, Lên Thổ cư, Sang tên &amp; Tách thửa
          </button>
        </div>

        {/* 5-Procedure Interactive Selector Strip (only in Cost Calculator mode) */}
        {legalSubMode === "cost_calculator" && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 mt-3">
            {PROCEDURES.map((proc) => {
              const Icon = proc.icon;
              const active = procedureType === proc.id;
              return (
                <button
                  key={proc.id}
                  type="button"
                  onClick={() => handleSelectProcedure(proc.id)}
                  className={`text-left rounded-xl p-2.5 border-[1.5px] transition-all cursor-pointer ${
                    active
                      ? "bg-[#0D2542] text-white border-[#0D2542] shadow-[0_3px_0_rgba(13,37,66,0.28)]"
                      : "bg-white/95 text-[#0D2542] border-[#0D2542]/20 hover:border-[#0284C7] hover:bg-[#F0F9FF]"
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <Icon className={`w-4 h-4 shrink-0 ${active ? "text-[#FFF6BC]" : "text-[#0284C7]"}`} />
                    <span className="text-xs font-extrabold truncate">{proc.label}</span>
                  </div>
                  <div className={`text-[10.5px] mt-0.5 truncate ${active ? "text-[#BAE6FD]" : "text-[#475569]"}`}>
                    {proc.shortDesc}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {legalSubMode === "due_diligence" ? (
        <DueDiligenceScannerView prefill={legalPrefill} onConsumedPrefill={clearLegalPrefill} />
      ) : (
      /* Main 2-Column Workspace */
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Input Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 rounded-2xl border-[1.5px] border-[#0D2542] bg-white p-4 sm:p-5 space-y-4 shadow-[0_3px_0_rgba(13,37,66,0.1)]"
        >
          <div className="flex items-center justify-between border-b border-[#E0F2FE] pb-2.5">
            <h2 className="text-sm font-black text-[#0D2542]">1. Thông tin thửa đất &amp; giá trị tính thuế</h2>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EFF8FF] text-[#0284C7] border border-[#BAE6FD]">
              Không bịa số liệu
            </span>
          </div>

          {/* Province + Area */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#0D2542] mb-1">Địa phương (34 Tỉnh/TP)</label>
              <select
                value={provinceCode}
                onChange={(e) => setProvinceCode(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#B7D7EC] bg-[#F8FBFE] text-xs font-medium text-[#0D2542]"
              >
                {PROVINCES_34.map((p) => (
                  <option key={p.province_code} value={p.province_code}>
                    {p.name_vi}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0D2542] mb-1">
                {procedureType === "CONVERT_TO_RESIDENTIAL"
                  ? "Diện tích xin lên thổ cư (m²)"
                  : "Diện tích thửa đất (m²)"}
              </label>
              <input
                type="number"
                min={1}
                max={500000}
                step="any"
                value={areaSqm}
                onChange={(e) => setAreaSqm(Number(e.target.value))}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#B7D7EC] bg-[#F8FBFE] text-xs font-mono font-bold tabular-data text-[#0D2542]"
              />
            </div>
          </div>

          {/* Current Land Code + Planning Land Code */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#0D2542] mb-1">
                Loại đất HIỆN TẠI trên sổ / thực tế
              </label>
              <select
                value={currentLandCode}
                onChange={(e) => setCurrentLandCode(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#B7D7EC] bg-[#F8FBFE] text-xs text-[#0D2542]"
              >
                {LAND_USE_TT08.map((l) => (
                  <option key={l.land_code} value={l.land_code}>
                    {l.land_code} — {l.name_vi}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0D2542] mb-1">
                Loại đất QUY HOẠCH (TT 08/2024)
              </label>
              <select
                value={zoningLandCode}
                onChange={(e) => setZoningLandCode(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#B7D7EC] bg-[#F8FBFE] text-xs text-[#0D2542]"
              >
                <option value="UNSYNCED">Chưa xác minh / Chưa có lớp quy hoạch gốc</option>
                {LAND_USE_TT08.map((l) => (
                  <option key={l.land_code} value={l.land_code}>
                    {l.land_code} — {l.name_vi}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Financial Inputs: State Land Price / Agri Price / Contract Value */}
          {(procedureType === "FIRST_CERTIFICATE" ||
            procedureType === "CONVERT_TO_RESIDENTIAL" ||
            procedureType === "TRANSFER_BUY_SELL") && (
            <div className="rounded-xl border border-[#BAE6FD] bg-[#F4FAFF] p-3 space-y-3">
              <div className="text-[11px] font-extrabold text-[#0D2542] inline-flex items-center gap-1.5">
                <Calculator className="w-3.5 h-3.5 text-[#0284C7]" />
                Thông số tính tiền sử dụng đất &amp; thuế (VNĐ)
              </div>

              {procedureType === "TRANSFER_BUY_SELL" && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-[#0D2542]">Giá mua bán / hợp đồng (VNĐ)</label>
                    {parsedContractNum > 0 && (
                      <span className="text-[11px] font-mono font-extrabold text-[#0284C7]">
                        {formatCompactMoney(parsedContractNum)}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="VD: 3000000000 (3 tỷ ₫)"
                    value={contractPriceInput}
                    onChange={(e) => setContractPriceInput(e.target.value.replace(/[^\d]/g, ""))}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#7DD3FC] bg-white text-xs font-mono font-bold tabular-data text-[#0D2542]"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className={procedureType === "CONVERT_TO_RESIDENTIAL" ? "" : "sm:col-span-2"}>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11.5px] font-bold text-[#0D2542]">
                      Giá đất ở Bảng giá NN (₫/m²)
                    </label>
                    {parsedResNum > 0 && (
                      <span className="text-[10.5px] font-mono font-bold text-[#059669]">
                        {formatCompactMoney(parsedResNum)}/m²
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="VD: 15000000 (theo QĐ UBND tỉnh)"
                    value={stateResPriceInput}
                    onChange={(e) => setStateResPriceInput(e.target.value.replace(/[^\d]/g, ""))}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-[#B7D7EC] bg-white text-xs font-mono font-bold tabular-data text-[#0D2542]"
                  />
                </div>

                {procedureType === "CONVERT_TO_RESIDENTIAL" && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11.5px] font-bold text-[#0D2542]">
                        Giá đất nông nghiệp NN (₫/m²)
                      </label>
                      {parsedAgriNum > 0 && (
                        <span className="text-[10.5px] font-mono font-bold text-[#475569]">
                          {formatCompactMoney(parsedAgriNum)}/m²
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="VD: 500000 (tùy chọn)"
                      value={stateAgriPriceInput}
                      onChange={(e) => setStateAgriPriceInput(e.target.value.replace(/[^\d]/g, ""))}
                      className="w-full min-h-[38px] px-3 rounded-xl border border-[#B7D7EC] bg-white text-xs font-mono font-bold tabular-data text-[#0D2542]"
                    />
                  </div>
                )}
              </div>

              {/* 1-Click Verified Official Province VT1 Street Price Chips (Zero Hallucination) */}
              {provinceRefPrices.length > 0 ? (
                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-semibold text-[#0369A1]">
                    Chọn nhanh giá đất ở VT1 chính thống đã đồng bộ của tỉnh này:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {provinceRefPrices.map((rp) => (
                      <button
                        key={rp.price_id}
                        type="button"
                        onClick={() => setStateResPriceInput(String(rp.vt1_vnd_sqm))}
                        className="px-2 py-1 rounded-lg bg-white hover:bg-[#FFF6BC] border border-[#0D2542]/20 text-[10.5px] text-[#0D2542] font-semibold cursor-pointer transition-colors"
                        title={`${rp.street_name} (${rp.segment}) · ${rp.legal_document}`}
                      >
                        {rp.street_name}:{" "}
                        <strong className="font-mono text-[#059669]">{formatVnd(rp.vt1_vnd_sqm)}</strong>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-[10.5px] text-[#475569] leading-relaxed">
                  Tỉnh này chưa nạp Quyết định Bảng giá đất sẵn. Hãy nhập đơn giá đất ở (VNĐ/m²) theo QĐ Bảng giá đất UBND tỉnh tại tuyến đường bạn quan tâm để tính chính xác tiền sử dụng đất &amp; thuế (hệ thống tuyệt đối không tự bịa giá).
                </p>
              )}
            </div>
          )}

          {/* Procedure-Specific Parameters */}
          {procedureType === "FIRST_CERTIFICATE" && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#0D2542] mb-1">
                  Tình trạng giấy tờ nguồn gốc (Điều 137–140 Luật Đất đai 2024)
                </label>
                <select
                  value={documentStatus}
                  onChange={(e) => setDocumentStatus(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#B7D7EC] bg-[#F8FBFE] text-xs text-[#0D2542]"
                >
                  <option value="HAS_LEGAL_DOCS_ART137">Có giấy tờ hợp lệ về QSDĐ (Điều 137 — thường miễn trong HM)</option>
                  <option value="NO_DOC_STABLE_BEFORE_2014">Không có giấy tờ — Sử dụng ổn định (Điều 138)</option>
                  <option value="UNAUTHORIZED_ALLOCATION_ART140">Đất giao không đúng thẩm quyền trước 01/07/2014 (Điều 140)</option>
                  <option value="VIOLATION_BEFORE_2014_ART139">Có vi phạm pháp luật đất đai trước 01/07/2014 (Điều 139)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0D2542] mb-1">Năm bắt đầu ở ổn định</label>
                  <input
                    type="number"
                    min={1950}
                    max={2026}
                    value={stableSinceYear}
                    onChange={(e) => setStableSinceYear(Number(e.target.value))}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-[#B7D7EC] bg-[#F8FBFE] text-xs font-mono font-bold tabular-data"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0D2542] mb-1">Hạn mức đất ở tỉnh (m²)</label>
                  <input
                    type="number"
                    min={30}
                    max={2000}
                    value={quotaSqm}
                    onChange={(e) => setQuotaSqm(Number(e.target.value))}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-[#B7D7EC] bg-[#F8FBFE] text-xs font-mono font-bold tabular-data"
                  />
                </div>
              </div>
            </div>
          )}

          {procedureType === "SPLIT_PARCEL" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#0D2542] mb-1">Số thửa muốn tách</label>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={splitCount}
                  onChange={(e) => setSplitCount(Number(e.target.value))}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-[#B7D7EC] bg-[#F8FBFE] text-xs font-mono font-bold tabular-data"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0D2542] mb-1">Tổng mặt tiền hiện tại (m)</label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  placeholder="VD: 10"
                  value={frontageWidthM}
                  onChange={(e) => setFrontageWidthM(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-[#B7D7EC] bg-[#F8FBFE] text-xs font-mono font-bold tabular-data"
                />
              </div>
            </div>
          )}

          {/* Road Setback / Public Land Overlap Slider */}
          <div>
            <div className="flex justify-between text-xs mb-1">
              <label className="font-bold text-[#0D2542]">Tỷ lệ dính lộ giới / quy hoạch đất công</label>
              <strong className="font-mono tabular-data text-[#0284C7]">{publicOverlapPct}%</strong>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={publicOverlapPct}
              onChange={(e) => setPublicOverlapPct(Number(e.target.value))}
              className="w-full accent-[#0284C7]"
            />
          </div>

          {/* Dynamic Risk & Condition Checkboxes */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-extrabold text-[#0D2542]">
              2. Đánh dấu tình trạng thực tế để quét sạch rủi ro ẩn
            </div>

            {procedureType !== "FIRST_CERTIFICATE" && (
              <label className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] text-xs font-semibold text-[#0D2542] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasExistingCert}
                  onChange={(e) => setHasExistingCert(e.target.checked)}
                  className="w-4 h-4 accent-[#0284C7] shrink-0"
                />
                <span>Đã có Giấy chứng nhận QSDĐ (Sổ đỏ / Sổ hồng) bản gốc</span>
              </label>
            )}

            {(procedureType === "CONVERT_TO_RESIDENTIAL" || procedureType === "SPLIT_PARCEL") && (
              <label className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] text-xs font-semibold text-[#0D2542] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasPublicRoadAccess}
                  onChange={(e) => setHasPublicRoadAccess(e.target.checked)}
                  className="w-4 h-4 accent-[#0284C7] shrink-0"
                />
                <span>Có lối đi hợp pháp tiếp giáp đường giao thông công cộng (Điều 220)</span>
              </label>
            )}

            {[
              {
                show: true,
                danger: true,
                label: "Đang có tranh chấp đất đai / khiếu nại ranh giới",
                val: hasDispute,
                set: setHasDispute,
              },
              {
                show: true,
                danger: true,
                label: "Đã có thông báo / quyết định thu hồi đất (Điều 151)",
                val: hasAcquisitionNotice,
                set: setHasAcquisitionNotice,
              },
              {
                show: procedureType !== "FIRST_CERTIFICATE",
                danger: true,
                label: "Sổ đỏ đang thế chấp tại Ngân hàng (chưa giải chấp)",
                val: isMortgaged,
                set: setIsMortgaged,
              },
              {
                show:
                  procedureType === "TRANSFER_BUY_SELL" ||
                  procedureType === "CONVERT_TO_RESIDENTIAL" ||
                  procedureType === "SPLIT_PARCEL",
                danger: true,
                label: "Đất đồng sở hữu / cấp cho Hộ gia đình / tài sản chung",
                val: isCoOwned,
                set: setIsCoOwned,
              },
              {
                show: procedureType !== "FIRST_CERTIFICATE" && procedureType !== "CONSTRUCTION_PERMIT",
                danger: true,
                label: "Đất đã hết thời hạn sử dụng ghi trên Sổ đỏ",
                val: landExpiryExpired,
                set: setLandExpiryExpired,
              },
              {
                show: procedureType === "TRANSFER_BUY_SELL" || procedureType === "CONSTRUCTION_PERMIT",
                danger: true,
                label: "Có công trình xây sai phép / không phép / lấn chỉ giới",
                val: hasConstructionViolation,
                set: setHasConstructionViolation,
              },
              {
                show: procedureType === "FIRST_CERTIFICATE",
                danger: false,
                label: "Đã có xác nhận UBND cấp xã về sử dụng ổn định, không tranh chấp",
                val: communeConfirmed,
                set: setCommuneConfirmed,
              },
              {
                show:
                  procedureType === "FIRST_CERTIFICATE" ||
                  procedureType === "CONVERT_TO_RESIDENTIAL" ||
                  procedureType === "TRANSFER_BUY_SELL",
                danger: false,
                label: "Đã có Mảnh trích đo địa chính tọa độ VN-2000 chuẩn",
                val: hasVn2000Map,
                set: setHasVn2000Map,
              },
              {
                show: procedureType === "FIRST_CERTIFICATE",
                danger: false,
                label: "Đã đối chiếu chuỗi ảnh viễn thám lịch sử Sentinel-2",
                val: satelliteVerified,
                set: setSatelliteVerified,
              },
            ]
              .filter((x) => x.show)
              .map((item) => (
                <label
                  key={item.label}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                    item.val && item.danger
                      ? "border-red-300 bg-red-50 text-[#991B1B] font-bold"
                      : "border-[#D4E6F1] bg-[#F8FBFE] hover:bg-[#EBF5FB] text-[#0F172A]"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={item.val}
                    onChange={(e) => item.set(e.target.checked)}
                    className={`w-4 h-4 shrink-0 ${item.danger ? "accent-[#DC2626]" : "accent-[#0284C7]"}`}
                  />
                  <span>{item.label}</span>
                </label>
              ))}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] rounded-xl bg-[#0D2542] hover:bg-[#1B4965] text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 transition-colors shadow-[0_3px_0_rgba(2,132,199,0.35)] cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Scale className="w-4 h-4 text-[#FFF6BC]" />}
            Phân tích Pháp lý, Dự toán Chi phí &amp; Cảnh báo Rủi ro
          </button>
        </form>

        {/* RIGHT COLUMN: Full Decision, Risk Alerts, Cost Breakdown & Roadmap Report */}
        <div className="lg:col-span-7 space-y-4">
          {result ? (
            <>
              {/* 1. Executive Verdict + Score + SLA */}
              <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-white p-4 sm:p-5 space-y-3 shadow-[0_3px_0_rgba(13,37,66,0.1)]">
                <div className={`rounded-2xl border-2 p-4 ${levelBadgeStyles[result.readiness_level].bg}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`text-[11px] font-black tracking-wide ${levelBadgeStyles[result.readiness_level].text}`}>
                          {levelBadgeStyles[result.readiness_level].tag}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-white/90 border border-[#0D2542]/15 text-[10px] font-bold text-[#0D2542]">
                          {result.procedure_label_vi}
                        </span>
                      </div>
                      <h2 className="text-base sm:text-lg font-black text-[#0D2542] mt-1">
                        {result.readiness_label_vi}
                      </h2>
                      <p className="text-xs text-[#1E293B] mt-1.5 leading-relaxed font-medium">
                        {result.executive_summary_vi}
                      </p>
                    </div>
                    <div
                      className="w-16 h-16 rounded-2xl flex flex-col items-center justify-center text-white font-mono font-black tabular-data shrink-0 shadow-sm"
                      style={{ backgroundColor: levelBadgeStyles[result.readiness_level].bar }}
                    >
                      <span className="text-xl leading-none">{result.readiness_score}</span>
                      <span className="text-[9px] opacity-90 mt-0.5">/100 Đ</span>
                    </div>
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-black/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#0D2542]">
                      <Clock className="w-3.5 h-3.5 text-[#0284C7]" />
                      Thời gian luật định: <span className="font-semibold text-[#334155]">{result.estimated_sla_vi}</span>
                    </span>
                    <span className="font-extrabold text-[#0D2542]">
                      Cảnh báo rủi ro:{" "}
                      <span className="text-[#DC2626]">{result.risk_summary.critical_count} đỏ</span> ·{" "}
                      <span className="text-[#EA580C]">{result.risk_summary.high_count} cao</span> ·{" "}
                      <span className="text-[#D97706]">{result.risk_summary.medium_count} lưu ý</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* 2. PROMINENT RISK ALERT CENTER (Thông báo rõ toàn bộ rủi ro!) */}
              <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-white overflow-hidden shadow-[0_3px_0_rgba(13,37,66,0.1)]">
                <div className="px-4 py-2.5 bg-[#FEF2F2] border-b border-red-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-xs font-black text-[#991B1B] uppercase">
                    <Siren className="w-4 h-4 text-[#DC2626]" />
                    THÔNG BÁO CẢNH BÁO RỦI RO PHÁP LÝ &amp; TÀI CHÍNH ({result.risk_alerts.length})
                  </div>
                  {result.risk_alerts.length === 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-[#065F46] text-[10.5px] font-bold">
                      Không phát hiện cờ rủi ro lớn
                    </span>
                  )}
                </div>

                <div className="p-4 space-y-2.5">
                  {result.risk_alerts.length === 0 ? (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-[#065F46] flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-[#10B981]" />
                      Với các thông số bạn cung cấp, chưa ghi nhận rủi ro chặn pháp lý lớn. Vẫn khuyến nghị kiểm tra Sổ đỏ bản gốc &amp; trích lục quy hoạch dấu đỏ trước khi ký đặt cọc.
                    </div>
                  ) : (
                    result.risk_alerts.map((alert) => {
                      const st = severityStyles[alert.severity] || severityStyles.MEDIUM;
                      return (
                        <div key={alert.code} className={`rounded-xl border-l-4 border p-3.5 space-y-1.5 ${st.card}`}>
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-black ${st.badge}`}>
                              {st.label}
                            </span>
                            <span className="text-[10px] font-mono font-bold text-[#334155] bg-white/80 px-2 py-0.5 rounded border border-black/10">
                              {alert.legal_basis}
                            </span>
                          </div>
                          <div className="flex items-start gap-2 pt-0.5">
                            <ShieldAlert className={`w-4 h-4 shrink-0 mt-0.5 ${st.iconColor}`} />
                            <h3 className="text-xs sm:text-[13px] font-black text-[#0D2542]">{alert.title_vi}</h3>
                          </div>
                          <div className="text-xs text-[#1E293B] leading-relaxed pl-6">
                            <strong className="text-[#991B1B]">Hậu quả thực tế:</strong> {alert.impact_vi}
                          </div>
                          <div className="text-xs text-[#0F172A] leading-relaxed pl-6 bg-white/75 rounded-lg p-2 border border-black/5">
                            <strong className="text-[#0369A1]">Cách xử lý / Phòng tránh:</strong> {alert.mitigation_vi}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* 3. ITEMIZED STATUTORY COST & TAX BREAKDOWN (Dự toán giá trị bao nhiêu tiền!) */}
              <div className="rounded-2xl border-[1.5px] border-[#0D2542] bg-white overflow-hidden shadow-[0_3px_0_rgba(13,37,66,0.1)]">
                <div className="px-4 py-2.5 bg-[#FFFBE0] border-b border-[#0D2542]/20 flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-xs font-black text-[#0D2542] uppercase">
                    <Calculator className="w-4 h-4 text-[#D97706]" />
                    DỰ TOÁN TỔNG CHI PHÍ, THUẾ &amp; LỆ PHÍ PHẢI NỘP (VNĐ)
                  </div>
                  <span className="text-[10.5px] font-mono font-bold text-[#0369A1] bg-white px-2 py-0.5 rounded-full border border-[#BAE6FD]">
                    Diện tích tính: {result.cost_estimation.area_sqm.toLocaleString("vi-VN")} m²
                  </span>
                </div>

                <div className="p-4 space-y-3">
                  {/* Grand Total Callout Box */}
                  <div className="rounded-xl bg-gradient-to-r from-[#0D2542] to-[#1B4965] text-white p-4">
                    <div className="text-[11px] font-semibold text-[#BAE6FD]">
                      TỔNG NGÂN SÁCH DỰ KIẾN CẦN CHUẨN BỊ
                    </div>
                    <div className="text-lg sm:text-xl font-black font-mono tabular-data text-[#FFF6BC] mt-0.5">
                      {result.cost_estimation.total_summary_vi}
                    </div>
                    <div className="text-[11px] text-[#E0F2FE] mt-1.5 leading-relaxed">
                      {result.cost_estimation.price_basis_note_vi}
                    </div>
                  </div>

                  {!result.cost_estimation.has_price_basis && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-[#78350F] flex items-start gap-2">
                      <Info className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                      <span>
                        Bạn chưa nhập <strong>Đơn giá đất ở Bảng giá UBND tỉnh</strong> hoặc <strong>Giá hợp đồng</strong> ở cột bên trái, nên hệ thống chỉ hiển thị công thức luật định và không tự bịa số tiền thuế. Hãy nhập đơn giá (hoặc chọn chip đường bên trái) rồi bấm Phân tích lại để ra tổng tiền VNĐ chính xác!
                      </span>
                    </div>
                  )}

                  {/* Line Items */}
                  <div className="divide-y divide-[#E0F2FE] border border-[#BAE6FD] rounded-xl overflow-hidden">
                    {result.cost_estimation.items.map((item, idx) => (
                      <div key={idx} className="p-3 bg-white hover:bg-[#F8FCFF] space-y-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-extrabold text-[#0D2542]">{item.name_vi}</div>
                            <div className="text-[11px] text-[#475569] mt-0.5 leading-relaxed">{item.formula_vi}</div>
                          </div>
                          <div className="text-right shrink-0">
                            <div
                              className={`text-xs sm:text-sm font-black font-mono tabular-data ${
                                item.amount_vnd === 0
                                  ? "text-[#059669]"
                                  : item.min_vnd === null && item.amount_vnd === null
                                    ? "text-[#D97706]"
                                    : "text-[#0D2542]"
                              }`}
                            >
                              {item.amount_range_vi}
                            </div>
                            <div className="text-[10px] font-semibold text-[#64748B]">
                              Người nộp: <strong className="text-[#0369A1]">{item.payer_vi}</strong>
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                              item.is_official_tax
                                ? "bg-emerald-50 text-[#047857] border border-emerald-200"
                                : "bg-slate-100 text-[#475569] border border-slate-200"
                            }`}
                          >
                            {item.is_official_tax ? "Nghĩa vụ nộp Nhà nước" : "Phí dịch vụ đo đạc / tư vấn"}
                          </span>
                          <span className="text-[10px] font-mono text-[#0284C7] bg-[#F0F9FF] px-1.5 py-0.5 rounded">
                            {item.legal_basis}
                          </span>
                        </div>
                        {item.note_vi && (
                          <div className="text-[10.5px] text-[#475569] italic pt-0.5">※ {item.note_vi}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* 4. STEP-BY-STEP PROCEDURAL ROADMAP (NĐ 101/2024) */}
              {result.roadmap_steps.length > 0 && (
                <div className="rounded-2xl border border-[#B7D7EC] bg-white p-4 space-y-3">
                  <div className="text-xs font-black text-[#0D2542] inline-flex items-center gap-1.5 uppercase">
                    <Building2 className="w-4 h-4 text-[#0284C7]" />
                    Lộ trình thủ tục thực tế &amp; Cơ quan giải quyết (NĐ 101/2024/NĐ-CP)
                  </div>
                  <div className="space-y-2">
                    {result.roadmap_steps.map((st) => (
                      <div key={st.step_no} className="rounded-xl border border-[#E0F2FE] bg-[#F8FCFF] p-3 flex gap-3">
                        <div className="w-7 h-7 rounded-full bg-[#0D2542] text-[#FFF6BC] font-mono text-xs font-black flex items-center justify-center shrink-0">
                          {st.step_no}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <strong className="text-xs text-[#0D2542]">{st.title_vi}</strong>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFFBE0] border border-[#0D2542]/20 text-[#0D2542]">
                              {st.duration_days_vi}
                            </span>
                          </div>
                          <div className="text-[11px] font-semibold text-[#0284C7] mt-0.5">
                            Cơ quan: {st.agency_vi}
                          </div>
                          <p className="text-[11px] text-[#475569] mt-0.5 leading-relaxed">{st.detail_vi}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 5. Detailed Legal Checks + Missing Docs + Statutory Citations */}
              <div className="rounded-2xl border border-[#B7D7EC] bg-white p-4 space-y-4">
                <div className="space-y-2">
                  <h3 className="text-xs font-black text-[#0D2542] uppercase">
                    Chi tiết đối chiếu từng điều kiện pháp lý
                  </h3>
                  {result.checks.map((chk, i) => (
                    <div key={i} className="rounded-xl border border-[#D4E6F1] p-3 text-xs flex items-start gap-2.5">
                      {chk.status === "PASS" ? (
                        <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                      ) : chk.status === "WARN" ? (
                        <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <strong className="text-[#0D2542]">{chk.criterion}</strong>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#F4F9FD] text-[#0284C7]">
                            {chk.clause}
                          </span>
                        </div>
                        <p className="text-[#475569] mt-1 leading-relaxed">{chk.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>

                {result.missing_documents.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-1.5">
                    <div className="text-xs font-extrabold text-[#B45309] inline-flex items-center gap-1.5">
                      <FileWarning className="w-4 h-4" />
                      Danh mục hồ sơ cần chuẩn bị / bổ sung
                    </div>
                    <ul className="list-disc pl-5 text-xs text-[#78350F] space-y-1">
                      {result.missing_documents.map((doc, idx) => (
                        <li key={idx}>{doc}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="rounded-xl bg-[#F4F9FD] border border-[#D4E6F1] p-3.5 space-y-2">
                  <div className="text-xs font-extrabold text-[#0D2542] inline-flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-[#0284C7]" />
                    Căn cứ văn bản pháp luật gốc trích dẫn
                  </div>
                  {result.statutory_citations.map((cit, idx) => (
                    <div key={idx} className="text-xs text-[#334155] leading-relaxed">
                      <strong className="text-[#0D2542]">
                        {cit.article} — {cit.document}:
                      </strong>{" "}
                      {cit.summary}
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-2xl border-2 border-dashed border-[#7DD3FC] bg-white p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#EFF8FF] border border-[#BAE6FD] flex items-center justify-center mx-auto">
                <Scale className="w-6 h-6 text-[#0284C7]" />
              </div>
              <h3 className="text-base font-black text-[#0D2542]">
                Sẵn sàng thẩm định Pháp lý, Dự toán Chi phí &amp; Quét Rủi ro
              </h3>
              <p className="text-xs text-[#475569] leading-relaxed max-w-lg mx-auto">
                Chọn 1 trong 5 thủ tục ở thanh trên (<strong>Làm Sổ đỏ lần đầu</strong>, <strong>Lên Thổ cư</strong>,{" "}
                <strong>Mua bán / Sang tên</strong>, <strong>Tách thửa</strong>, hoặc <strong>Xin phép Xây dựng</strong>), nhập diện tích &amp; đơn giá Bảng giá UBND tỉnh rồi bấm Phân tích để nhận báo cáo đầy đủ số tiền phải nộp, lộ trình cơ quan giải quyết và toàn bộ cảnh báo rủi ro.
              </p>
            </div>
          )}

          <DisclaimerBanner text={result?.disclaimer} />
        </div>
      </div>
      )}
    </div>
  );
}
