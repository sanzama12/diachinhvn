"use client";

import React from "react";
import {
  AlertCircle,
  ExternalLink,
  Info,
  Lock,
  ShieldCheck,
  UploadCloud,
} from "lucide-react";

import type { ProvinceRecord, SourceProvenance } from "@/types/domain";

/** Subtle Light Cabin Blue Locked Feature State when Admin has not enabled a Feature Flag */
export function LockedFeatureCard({
  featureTitle,
  flagKey,
  description,
}: {
  featureTitle: string;
  flagKey: string;
  description: string;
}) {
  return (
    <div className="flex items-center justify-center p-6 min-h-[340px]">
      <div className="max-w-md w-full rounded-2xl border border-[#D4E6F1] bg-[#F4F9FD] p-6 text-center">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-[#EBF5FB] border border-[#D4E6F1] flex items-center justify-center text-[#5BA4CF] mb-4">
          <Lock className="w-6 h-6" />
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-white border border-[#D4E6F1] text-[#1B4965] font-mono">
          {flagKey}
        </span>
        <h3 className="mt-3 text-base font-semibold text-[#1B4965]">{featureTitle}</h3>
        <p className="mt-2 text-sm text-[#475569] leading-relaxed">{description}</p>
        <div className="mt-4 rounded-xl bg-white border border-[#D4E6F1] p-3 text-xs text-[#475569]">
          Tính năng này hiện ở trạng thái <strong className="text-[#1B4965]">Chưa mở quyền</strong>. Vui lòng liên hệ{" "}
          <strong className="text-[#1B4965]">Quản trị viên (Admin Portal)</strong> để kích hoạt quyền trực tiếp theo thời gian thực.
        </div>
      </div>
    </div>
  );
}

/** Zero-Hallucination State: Explicitly tells user when no official public source is synced yet */
export function NoOfficialSourceCard({
  title = "Chưa đồng bộ dữ liệu nguồn chính thức tại vị trí này",
  message,
  province,
  onUploadAction,
  uploadLabel = "Nạp lớp WMS / GeoJSON / Trích đo thực tế",
}: {
  title?: string;
  message?: string;
  province?: ProvinceRecord | null;
  onUploadAction?: () => void;
  uploadLabel?: string;
}) {
  return (
    <div className="rounded-2xl border border-[#D4E6F1] bg-[#F8FBFE] p-5">
      <div className="flex items-start gap-3">
        <div className="shrink-0 w-9 h-9 rounded-xl bg-[#EBF5FB] text-[#3D8BBE] flex items-center justify-center">
          <AlertCircle className="w-5 h-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h4 className="text-sm font-semibold text-[#1B4965]">{title}</h4>
          <p className="mt-1 text-xs text-[#475569] leading-relaxed">
            {message ||
              "Theo nguyên tắc Zero-Hallucination, DiaChinhVN Pro tuyệt đối không tự sinh bảng giá đất hay vùng quy hoạch giả khi chưa có văn bản / lớp GIS công khai chính thức từ UBND tỉnh hoặc Bộ Xây dựng."}
          </p>

          <div className="mt-3.5 flex flex-wrap gap-2">
            {province && (
              <a
                href={province.official_portal_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#5BA4CF] hover:bg-[#3D8BBE] text-white text-xs font-medium transition-colors min-h-[38px]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Mở Cổng Quy hoạch {province.short_name}
              </a>
            )}
            <a
              href="https://quyhoach.xaydung.gov.vn"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-[#EBF5FB] border border-[#D4E6F1] text-[#1B4965] text-xs font-medium transition-colors min-h-[38px]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Cổng Bộ Xây dựng
            </a>
            {onUploadAction && (
              <button
                type="button"
                onClick={onUploadAction}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#EBF5FB] hover:bg-[#D4E6F1] text-[#1B4965] text-xs font-medium transition-colors min-h-[38px] cursor-pointer"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                {uploadLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Mandatory Provenance Badge for every synced legal/planning/price record */
export function ProvenanceCard({ source }: { source: SourceProvenance }) {
  return (
    <div className="rounded-xl border border-[#D4E6F1] bg-[#F4F9FD] px-3.5 py-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[#1B4965]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" />
          Nguồn pháp lý chính thống
        </span>
        <span className="tabular-data text-[11px] text-[#475569]">Hiệu lực: {source.effective_date}</span>
      </div>
      <div className="mt-1.5 grid grid-cols-1 gap-0.5 text-[#475569]">
        <div>
          <span className="text-[#64748B]">Cơ quan:</span> <strong className="text-[#0F172A]">{source.source_agency}</strong>
        </div>
        <div>
          <span className="text-[#64748B]">Văn bản:</span> <strong className="text-[#0F172A]">{source.legal_document}</strong>
        </div>
      </div>
      <a
        href={source.official_url}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-1.5 inline-flex items-center gap-1 text-[#3D8BBE] hover:text-[#1B4965] font-medium underline underline-offset-2"
      >
        <ExternalLink className="w-3 h-3" />
        Kiểm chứng tại cổng gốc ({source.official_url.replace(/^https?:\/\//, "")})
      </a>
    </div>
  );
}

/** Compact legal disclaimer attached to every lookup screen */
export function DisclaimerBanner({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`flex items-start gap-2 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-[#475569] ${
        compact ? "px-2.5 py-1.5 text-[11px]" : "px-3.5 py-2.5 text-xs"
      }`}
    >
      <Info className="w-3.5 h-3.5 text-[#5BA4CF] shrink-0 mt-0.5" />
      <p className="leading-relaxed">
        <strong className="text-[#1B4965]">Miễn trừ trách nhiệm:</strong> Dữ liệu bản đồ, quy hoạch, bảng giá đất và sàng lọc pháp lý chỉ phục vụ tra cứu tham khảo. Vui lòng đối chiếu hồ sơ gốc tại{" "}
        <strong className="text-[#1B4965]">Văn phòng Đăng ký đất đai</strong> hoặc cơ quan chức năng có thẩm quyền trước khi giao dịch.
      </p>
    </div>
  );
}

/** Shimmer loading skeleton */
export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-label="Đang tải dữ liệu">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="rounded-xl border border-[#D4E6F1] p-4 bg-white">
          <div className="h-4 w-2/5 rounded-md skeleton-shimmer" />
          <div className="mt-2.5 h-3 w-4/5 rounded-md skeleton-shimmer" />
          <div className="mt-2 h-3 w-3/5 rounded-md skeleton-shimmer" />
        </div>
      ))}
    </div>
  );
}
