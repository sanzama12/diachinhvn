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

import type { ProvinceRecord, SourceProvenance } from "@/models/domain.model";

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
      <div className="max-w-md w-full cabin-card overflow-hidden text-center">
        <div className="px-4 py-2.5 bg-[#FFFBE0] border-b-[1.5px] border-[#0D2542] flex items-center justify-between">
          <span className="text-[10.5px] font-extrabold text-[#0D2542] font-mono">{flagKey}</span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-1.5 rounded-full bg-[#0D2542]" />
            <span className="w-1.5 h-1.5 rounded-full bg-[#6CB7EC]" />
          </span>
        </div>
        <div className="p-6 bg-white">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-[#E7F5FE] border-[1.5px] border-[#0D2542] flex items-center justify-center text-[#0D2542] mb-4">
            <Lock className="w-6 h-6" />
          </div>
          <h3 className="text-base font-extrabold text-[#0D2542]">{featureTitle}</h3>
          <p className="mt-2 text-sm text-[#415D78] leading-relaxed">{description}</p>
          <div className="mt-4 rounded-xl bg-[#EFF8FF] border border-[#B8DCF4] p-3 text-xs text-[#415D78]">
            Tính năng này hiện ở trạng thái <strong className="text-[#0D2542]">Chưa mở quyền</strong>. Vui lòng liên hệ{" "}
            <strong className="text-[#0D2542]">Quản trị viên (Admin Portal)</strong> để kích hoạt quyền trực tiếp theo thời gian thực.
          </div>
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
    <div className="rounded-2xl border-[1.5px] border-[#B8DCF4] bg-[#F5FAFF] p-4">
      <div className="flex items-start gap-3">
        <div className="shrink-0 w-9 h-9 rounded-xl bg-[#FFF6BC] border border-[#0D2542] text-[#0D2542] flex items-center justify-center">
          <AlertCircle className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h4 className="text-xs font-extrabold text-[#0D2542]">{title}</h4>
          <p className="mt-1 text-[11.5px] text-[#415D78] leading-relaxed">
            {message ||
              "Theo nguyên tắc Zero-Hallucination, DiaChinhVN Pro tuyệt đối không tự sinh bảng giá đất hay vùng quy hoạch giả khi chưa có văn bản / lớp GIS công khai chính thức từ UBND tỉnh hoặc Bộ Xây dựng."}
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            {province && (
              <a
                href={province.official_portal_url}
                target="_blank"
                rel="noopener noreferrer"
                className="cabin-btn-sky inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold min-h-[34px]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Cổng Quy hoạch {province.short_name}
              </a>
            )}
            <a
              href="https://quyhoach.xaydung.gov.vn"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white hover:bg-[#FFFBE0] border-[1.5px] border-[#0D2542] text-[#0D2542] text-xs font-bold transition-colors min-h-[34px]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Cổng Bộ Xây dựng
            </a>
            {onUploadAction && (
              <button
                type="button"
                onClick={onUploadAction}
                className="cabin-pill-cream inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold min-h-[34px] cursor-pointer"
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
export function DisclaimerBanner({ compact = false, text }: { compact?: boolean; text?: string }) {
  return (
    <div
      className={`flex items-start gap-2 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-[#475569] ${
        compact ? "px-2.5 py-1.5 text-[11px]" : "px-3.5 py-2.5 text-xs"
      }`}
    >
      <Info className="w-3.5 h-3.5 text-[#5BA4CF] shrink-0 mt-0.5" />
      <p className="leading-relaxed">
        <strong className="text-[#1B4965]">Miễn trừ trách nhiệm:</strong>{" "}
        {text || (
          <>
            Dữ liệu bản đồ, quy hoạch, bảng giá đất và sàng lọc pháp lý chỉ phục vụ tra cứu tham khảo. Vui lòng đối chiếu hồ sơ gốc tại{" "}
            <strong className="text-[#1B4965]">Văn phòng Đăng ký đất đai</strong> hoặc cơ quan chức năng có thẩm quyền trước khi giao dịch.
          </>
        )}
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
