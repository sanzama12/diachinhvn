"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  FileWarning,
  Loader2,
  Satellite,
  Scale,
  XCircle,
} from "lucide-react";

import { DisclaimerBanner, LockedFeatureCard } from "@/views/shared/PrimitivesView";
import { diachinhApi } from "@/controllers/api.controller";
import { LAND_USE_TT08 } from "@/models/land-use.model";
import { PROVINCES_34 } from "@/models/province.model";
import { useAuthStore } from "@/models/auth.store";
import { useMapStore } from "@/models/map.store";
import type { LegalPrescreenResult } from "@/models/domain.model";

export function LegalPrescreenView() {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const selectedProvinceCode = useMapStore((s) => s.selectedProvinceCode);

  const [provinceCode, setProvinceCode] = useState(selectedProvinceCode);
  const [zoningLandCode, setZoningLandCode] = useState("ODT");
  const [publicOverlapPct, setPublicOverlapPct] = useState(0);
  const [documentStatus, setDocumentStatus] = useState("NO_DOC_STABLE_BEFORE_2014");
  const [stableSinceYear, setStableSinceYear] = useState(2008);
  const [hasDispute, setHasDispute] = useState(false);
  const [hasAcquisitionNotice, setHasAcquisitionNotice] = useState(false);
  const [communeConfirmed, setCommuneConfirmed] = useState(true);
  const [hasVn2000Map, setHasVn2000Map] = useState(true);
  const [satelliteVerified, setSatelliteVerified] = useState(false);

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<LegalPrescreenResult | null>(null);

  if (!hasPermission("perm_legal_prescreen")) {
    return (
      <div className="max-w-4xl mx-auto p-4 sm:p-6">
        <LockedFeatureCard
          featureTitle="Sàng lọc khả năng cấp Sổ đỏ (Luật Đất đai 2024 & NĐ 101/2024)"
          flagKey="perm_legal_prescreen"
          description="Đánh giá Readiness Score (Xanh / Vàng / Đỏ) dựa trên văn bản gốc Luật Đất đai số 31/2024/QH15, Nghị định 101/2024/NĐ-CP và hiện trạng sử dụng đất ổn định."
        />
      </div>
    );
  }

  async function handleEvaluate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await diachinhApi.legalPrescreen({
        province_code: provinceCode,
        zoning_land_code: zoningLandCode,
        public_zoning_overlap_pct: publicOverlapPct,
        has_dispute: hasDispute,
        has_acquisition_notice: hasAcquisitionNotice,
        document_status: documentStatus,
        stable_use_since_year: stableSinceYear,
        commune_confirmed_no_dispute: communeConfirmed,
        has_vn2000_survey_map: hasVn2000Map,
        satellite_continuity_verified: satelliteVerified,
      });
      setResult(res);
    } finally {
      setLoading(false);
    }
  }

  const levelBadgeStyles = {
    GREEN: { bg: "bg-emerald-50 border-[#10B981]", text: "text-[#059669]", bar: "#10B981", tag: "XANH · ĐẠT CHUẨN SƠ BỘ" },
    AMBER: { bg: "bg-amber-50 border-[#F59E0B]", text: "text-[#B45309]", bar: "#F59E0B", tag: "VÀNG · CẦN BỔ SUNG HỒ SƠ" },
    RED: { bg: "bg-red-50 border-[#EF4444]", text: "text-[#DC2626]", bar: "#EF4444", tag: "ĐỎ · VƯỚNG QUY HOẠCH / PHÁP LÝ" },
  };

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-5">
      <div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3D8BBE]">
          <Scale className="w-4 h-4" />
          RAG Legal Engine · Luật Đất đai 31/2024/QH15 &amp; Nghị định 101/2024/NĐ-CP
        </div>
        <h1 className="text-xl sm:text-2xl font-bold text-[#1B4965] mt-0.5">
          Sàng lọc điều kiện cấp Giấy chứng nhận (Sổ đỏ) lần đầu
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Form */}
        <form
          onSubmit={handleEvaluate}
          className="lg:col-span-6 rounded-2xl border border-[#D4E6F1] bg-white p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1B4965] mb-1">Địa phương (34 Tỉnh/TP)</label>
              <select
                value={provinceCode}
                onChange={(e) => setProvinceCode(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs"
              >
                {PROVINCES_34.map((p) => (
                  <option key={p.province_code} value={p.province_code}>
                    {p.name_vi}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1B4965] mb-1">Loại đất quy hoạch (TT 08/2024)</label>
              <select
                value={zoningLandCode}
                onChange={(e) => setZoningLandCode(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs"
              >
                <option value="UNSYNCED">Chưa xác minh / Chưa đồng bộ lớp quy hoạch</option>
                {LAND_USE_TT08.map((l) => (
                  <option key={l.land_code} value={l.land_code}>
                    {l.land_code} — {l.name_vi}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1B4965] mb-1">
              Tình trạng giấy tờ nguồn gốc (Luật Đất đai 2024)
            </label>
            <select
              value={documentStatus}
              onChange={(e) => setDocumentStatus(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs"
            >
              <option value="HAS_LEGAL_DOCS_ART137">Có giấy tờ hợp lệ về QSDĐ (Điều 137)</option>
              <option value="NO_DOC_STABLE_BEFORE_2014">Không có giấy tờ — Sử dụng ổn định (Điều 138)</option>
              <option value="UNAUTHORIZED_ALLOCATION_ART140">Đất giao không đúng thẩm quyền trước 01/07/2014 (Điều 140)</option>
              <option value="VIOLATION_BEFORE_2014_ART139">Có vi phạm pháp luật đất đai trước 01/07/2014 (Điều 139)</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <label className="font-semibold text-[#1B4965]">Tỷ lệ chồng lấn đất công/lộ giới</label>
                <strong className="font-mono tabular-data text-[#3D8BBE]">{publicOverlapPct}%</strong>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={publicOverlapPct}
                onChange={(e) => setPublicOverlapPct(Number(e.target.value))}
                className="w-full accent-[#5BA4CF]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1B4965] mb-1">Năm bắt đầu sử dụng ổn định</label>
              <input
                type="number"
                min={1950}
                max={2026}
                value={stableSinceYear}
                onChange={(e) => setStableSinceYear(Number(e.target.value))}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-xs font-mono tabular-data"
              />
            </div>
          </div>

          {/* Checklist Booleans */}
          <div className="space-y-2 pt-1">
            {[
              { label: "Đang có tranh chấp đất đai chưa giải quyết", val: hasDispute, set: setHasDispute },
              { label: "Đã có thông báo / quyết định thu hồi đất (Điều 151)", val: hasAcquisitionNotice, set: setHasAcquisitionNotice },
              { label: "Đã có xác nhận UBND cấp xã về sử dụng ổn định, không tranh chấp", val: communeConfirmed, set: setCommuneConfirmed },
              { label: "Đã có Mảnh trích đo địa chính hệ tọa độ VN-2000 (NĐ 101/2024)", val: hasVn2000Map, set: setHasVn2000Map },
              { label: "Đã đối chiếu chuỗi ảnh vệ tinh lịch sử Sentinel-2 (hiện trạng ổn định)", val: satelliteVerified, set: setSatelliteVerified },
            ].map((item) => (
              <label
                key={item.label}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] hover:bg-[#EBF5FB] text-xs text-[#0F172A] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={item.val}
                  onChange={(e) => item.set(e.target.checked)}
                  className="w-4 h-4 accent-[#5BA4CF] shrink-0"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[46px] rounded-xl bg-[#5BA4CF] hover:bg-[#3D8BBE] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Scale className="w-4 h-4" />}
            Chấm điểm Readiness Score (Luật Đất đai 2024)
          </button>
        </form>

        {/* Right Legal Report */}
        <div className="lg:col-span-6 space-y-4">
          {result ? (
            <div className="rounded-2xl border border-[#D4E6F1] bg-white p-5 space-y-4">
              {/* Readiness Score Header */}
              <div className={`rounded-2xl border p-4 ${levelBadgeStyles[result.readiness_level].bg}`}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className={`text-[11px] font-bold ${levelBadgeStyles[result.readiness_level].text}`}>
                      {levelBadgeStyles[result.readiness_level].tag}
                    </span>
                    <h2 className="text-base font-bold text-[#0F172A] mt-0.5">{result.readiness_label_vi}</h2>
                  </div>
                  <div
                    className="w-14 h-14 rounded-2xl flex flex-col items-center justify-center text-white font-mono font-bold tabular-data shrink-0"
                    style={{ backgroundColor: levelBadgeStyles[result.readiness_level].bar }}
                  >
                    <span className="text-lg leading-none">{result.readiness_score}</span>
                    <span className="text-[9px] opacity-90">/100</span>
                  </div>
                </div>
              </div>

              {/* Itemized Checks */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-[#1B4965]">Chi tiết đối chiếu điều kiện pháp lý</h3>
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
                        <strong className="text-[#1B4965]">{chk.criterion}</strong>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#F4F9FD] text-[#3D8BBE]">
                          {chk.clause}
                        </span>
                      </div>
                      <p className="text-[#475569] mt-1 leading-relaxed">{chk.detail}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Missing Documents */}
              {result.missing_documents.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-1.5">
                  <div className="text-xs font-bold text-[#B45309] inline-flex items-center gap-1.5">
                    <FileWarning className="w-4 h-4" />
                    Hồ sơ cần bổ sung theo Nghị định 101/2024/NĐ-CP
                  </div>
                  <ul className="list-disc pl-5 text-xs text-[#78350F] space-y-1">
                    {result.missing_documents.map((doc, idx) => (
                      <li key={idx}>{doc}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Statutory Citations */}
              <div className="rounded-xl bg-[#F4F9FD] border border-[#D4E6F1] p-3.5 space-y-2">
                <div className="text-xs font-bold text-[#1B4965] inline-flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-[#5BA4CF]" />
                  Căn cứ pháp lý trích dẫn
                </div>
                {result.statutory_citations.map((cit, idx) => (
                  <div key={idx} className="text-xs text-[#334155]">
                    <strong className="text-[#1B4965]">
                      {cit.article} — {cit.document}:
                    </strong>{" "}
                    {cit.summary}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-[#B7D7EC] bg-white p-6 text-center space-y-2.5">
              <Satellite className="w-8 h-8 text-[#5BA4CF] mx-auto" />
              <h3 className="text-sm font-bold text-[#1B4965]">Sẵn sàng đối chiếu điều kiện cấp Sổ đỏ</h3>
              <p className="text-xs text-[#475569] leading-relaxed">
                Chọn tình trạng giấy tờ, mức độ phù hợp quy hoạch Thông tư 08/2024 và đối chiếu chuỗi ảnh viễn thám Sentinel-2 để nhận báo cáo Readiness Score Xanh/Vàng/Đỏ kèm trích dẫn điều luật gốc.
              </p>
            </div>
          )}

          <DisclaimerBanner />
        </div>
      </div>
    </div>
  );
}
