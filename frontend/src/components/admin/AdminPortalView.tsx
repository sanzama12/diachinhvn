"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Database,
  ExternalLink,
  History,
  Plus,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";

import { LoadingSkeleton } from "@/components/ui/primitives";
import { diachinhApi } from "@/lib/api-client";
import { PROVINCES_34 } from "@/lib/provinces-34";
import type { FeatureFlagKey } from "@/types/domain";

const FLAG_META: Array<{ key: FeatureFlagKey; short: string; label: string }> = [
  { key: "perm_state_price", short: "Giá đất", label: "Bảng giá đất Nhà nước (VT1–VT4)" },
  { key: "perm_planning_map", short: "Quy hoạch", label: "Bản đồ Quy hoạch & Giải mã TT 08/2024" },
  { key: "perm_heat_index", short: "Độ Hot", label: "Bản đồ nhiệt Độ Hot (0–100)" },
  { key: "perm_parcel_vn2000", short: "VN-2000", label: "Định vị VN-2000, OCR & Chồng lấn" },
  { key: "perm_legal_prescreen", short: "Pháp lý", label: "Sàng lọc Cấp Sổ (Luật Đất đai 2024)" },
];

export function AdminPortalView() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"users" | "sources" | "audit">("users");

  // New Official Source Form
  const [srcProvince, setSrcProvince] = useState("VN-LD");
  const [srcName, setSrcName] = useState("");
  const [srcType, setSrcType] = useState<"WMS" | "XYZ" | "GEOJSON" | "PDF_DECISION" | "PORTAL_WEB">("WMS");
  const [srcDomain, setSrcDomain] = useState<"PLANNING_MAP" | "STATE_LAND_PRICE">("PLANNING_MAP");
  const [srcAgency, setSrcAgency] = useState("");
  const [srcLegalDoc, setSrcLegalDoc] = useState("");
  const [srcEffectiveDate, setSrcEffectiveDate] = useState("2025-01-01");
  const [srcOfficialUrl, setSrcOfficialUrl] = useState("https://quyhoach.xaydung.gov.vn");
  const [srcEndpoint, setSrcEndpoint] = useState("");

  const { data: users = [], isLoading: loadingUsers } = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => diachinhApi.adminListUsers(),
  });

  const { data: sources = [], isLoading: loadingSources } = useQuery({
    queryKey: ["admin-sources"],
    queryFn: () => diachinhApi.adminListSources(),
  });

  const { data: auditLogs = [] } = useQuery({
    queryKey: ["admin-audit"],
    queryFn: () => diachinhApi.adminAuditLogs(),
    enabled: tab === "audit",
  });

  const statusMut = useMutation({
    mutationFn: ({ userId, status }: { userId: string; status: "APPROVED" | "PENDING_APPROVAL" | "SUSPENDED" }) =>
      diachinhApi.adminSetUserStatus(userId, status),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-audit"] });
    },
  });

  const flagMut = useMutation({
    mutationFn: ({ userId, key, value }: { userId: string; key: FeatureFlagKey; value: boolean }) =>
      diachinhApi.adminUpdateFlags(userId, { [key]: value }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-audit"] });
    },
  });

  const sourceMut = useMutation({
    mutationFn: () =>
      diachinhApi.adminCreateSource({
        province_code: srcProvince,
        source_name: srcName,
        source_type: srcType,
        data_domain: srcDomain,
        source_agency: srcAgency,
        legal_document: srcLegalDoc,
        effective_date: srcEffectiveDate,
        official_url: srcOfficialUrl,
        service_endpoint: srcEndpoint || null,
        wms_layers: null,
        notes: "Đã xác minh nguồn công khai qua Admin Portal",
      }),
    onSuccess: () => {
      setSrcName("");
      setSrcAgency("");
      setSrcLegalDoc("");
      setSrcEndpoint("");
      qc.invalidateQueries({ queryKey: ["admin-sources"] });
      qc.invalidateQueries({ queryKey: ["admin-audit"] });
    },
  });

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3D8BBE]">
            <ShieldCheck className="w-4 h-4" />
            Quản trị Tập trung RBAC · Real-time Feature Flags &amp; Nguồn 34 Tỉnh/TP
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#1B4965] mt-0.5">Cổng Quản trị (Admin Portal)</h1>
        </div>

        <div className="inline-grid grid-cols-3 p-1 rounded-xl bg-white border border-[#D4E6F1]">
          <button
            type="button"
            onClick={() => setTab("users")}
            className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === "users" ? "bg-[#5BA4CF] text-white" : "text-[#475569] hover:text-[#1B4965]"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Tài khoản &amp; Quyền
          </button>
          <button
            type="button"
            onClick={() => setTab("sources")}
            className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === "sources" ? "bg-[#5BA4CF] text-white" : "text-[#475569] hover:text-[#1B4965]"
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            Nguồn 34 Tỉnh
          </button>
          <button
            type="button"
            onClick={() => setTab("audit")}
            className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === "audit" ? "bg-[#5BA4CF] text-white" : "text-[#475569] hover:text-[#1B4965]"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Nhật ký
          </button>
        </div>
      </div>

      {/* TAB 1: USERS & 5-FLAG REALTIME MATRIX */}
      {tab === "users" && (
        <div className="space-y-4">
          {loadingUsers ? (
            <LoadingSkeleton rows={3} />
          ) : (
            <div className="rounded-2xl border border-[#D4E6F1] bg-white overflow-hidden">
              <div className="px-4 py-3 bg-[#F4F9FD] border-b border-[#D4E6F1] flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#1B4965]">
                  Ma trận phê duyệt &amp; bật/tắt 5 Feature Flags theo thời gian thực ({users.length} tài khoản)
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#F8FBFE] border-b border-[#D4E6F1] text-[#1B4965]">
                    <tr>
                      <th className="py-3 px-4 text-left font-bold">Người dùng</th>
                      <th className="py-3 px-3 text-left font-bold">Trạng thái</th>
                      {FLAG_META.map((f) => (
                        <th key={f.key} className="py-3 px-2 text-center font-bold" title={f.label}>
                          {f.short}
                        </th>
                      ))}
                      <th className="py-3 px-4 text-right font-bold">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBF5FB]">
                    {users.map((u) => (
                      <tr key={u.user_id} className="hover:bg-[#F8FBFE]">
                        <td className="py-3 px-4">
                          <div className="font-bold text-[#1B4965]">{u.full_name}</div>
                          <div className="text-[11px] text-[#475569] font-mono">
                            {u.email || u.phone} · {u.role}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              u.status === "APPROVED"
                                ? "bg-emerald-50 text-[#059669]"
                                : u.status === "PENDING_APPROVAL"
                                  ? "bg-amber-50 text-[#B45309]"
                                  : "bg-red-50 text-[#DC2626]"
                            }`}
                          >
                            {u.status === "APPROVED"
                              ? "Đã duyệt"
                              : u.status === "PENDING_APPROVAL"
                                ? "Chờ duyệt"
                                : "Tạm khóa"}
                          </span>
                        </td>
                        {FLAG_META.map((f) => {
                          const enabled = u.role === "ADMIN" ? true : Boolean(u.feature_flags[f.key]);
                          return (
                            <td key={f.key} className="py-3 px-2 text-center">
                              <button
                                type="button"
                                disabled={u.role === "ADMIN"}
                                onClick={() => flagMut.mutate({ userId: u.user_id, key: f.key, value: !enabled })}
                                aria-label={`Bật/tắt ${f.label} cho ${u.full_name}`}
                                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                                  enabled ? "bg-[#5BA4CF]" : "bg-[#CBD5E1]"
                                }`}
                              >
                                <span
                                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                    enabled ? "translate-x-6" : "translate-x-1"
                                  }`}
                                />
                              </button>
                            </td>
                          );
                        })}
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                          {u.role !== "ADMIN" && u.status !== "APPROVED" && (
                            <button
                              type="button"
                              onClick={() => statusMut.mutate({ userId: u.user_id, status: "APPROVED" })}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#10B981] hover:bg-[#059669] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Duyệt
                            </button>
                          )}
                          {u.role !== "ADMIN" && u.status !== "SUSPENDED" && (
                            <button
                              type="button"
                              onClick={() => statusMut.mutate({ userId: u.user_id, status: "SUSPENDED" })}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-[#DC2626] text-[11px] font-semibold cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Khóa
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: OFFICIAL DATA SOURCES REGISTRY (34 PROVINCES) */}
      {tab === "sources" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!srcName.trim() || !srcAgency.trim() || !srcLegalDoc.trim()) return;
              sourceMut.mutate();
            }}
            className="lg:col-span-5 rounded-2xl border border-[#D4E6F1] bg-white p-5 space-y-3 text-xs"
          >
            <h2 className="text-sm font-bold text-[#1B4965]">Đăng ký Nguồn dữ liệu Công khai Chính thống</h2>
            <p className="text-[11px] text-[#475569]">
              Bắt buộc đính kèm cơ quan ban hành, số Quyết định và đường dẫn gốc để đảm bảo chính sách Zero-Hallucination.
            </p>
            <div>
              <label className="block font-semibold text-[#1B4965] mb-1">Tỉnh / Thành phố (34 ĐVHC)</label>
              <select
                value={srcProvince}
                onChange={(e) => setSrcProvince(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE]"
              >
                {PROVINCES_34.map((p) => (
                  <option key={p.province_code} value={p.province_code}>
                    {p.name_vi}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#1B4965] mb-1">Tên nguồn dữ liệu *</label>
              <input
                required
                value={srcName}
                onChange={(e) => setSrcName(e.target.value)}
                placeholder="VD: Lớp WMS Quy hoạch SDĐ Lâm Đồng 2021-2030"
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-[#1B4965] mb-1">Định dạng</label>
                <select
                  value={srcType}
                  onChange={(e) => setSrcType(e.target.value as typeof srcType)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE]"
                >
                  <option value="WMS">WMS</option>
                  <option value="XYZ">XYZ Tiles</option>
                  <option value="GEOJSON">GeoJSON</option>
                  <option value="PDF_DECISION">PDF Quyết định</option>
                  <option value="PORTAL_WEB">Cổng Web Tỉnh</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#1B4965] mb-1">Phân hệ dữ liệu</label>
                <select
                  value={srcDomain}
                  onChange={(e) => setSrcDomain(e.target.value as typeof srcDomain)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE]"
                >
                  <option value="PLANNING_MAP">Bản đồ Quy hoạch</option>
                  <option value="STATE_LAND_PRICE">Bảng giá đất Nhà nước</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-semibold text-[#1B4965] mb-1">Cơ quan ban hành (`source_agency`) *</label>
              <input
                required
                value={srcAgency}
                onChange={(e) => setSrcAgency(e.target.value)}
                placeholder="UBND Tỉnh / Sở Nông nghiệp & Môi trường"
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-[#1B4965] mb-1">Số Quyết định *</label>
                <input
                  required
                  value={srcLegalDoc}
                  onChange={(e) => setSrcLegalDoc(e.target.value)}
                  placeholder="QĐ .../2025/QĐ-UBND"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#1B4965] mb-1">Ngày hiệu lực</label>
                <input
                  type="date"
                  value={srcEffectiveDate}
                  onChange={(e) => setSrcEffectiveDate(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] tabular-data"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-[#1B4965] mb-1">Liên kết Cổng gốc (`official_url`) *</label>
              <input
                required
                type="url"
                value={srcOfficialUrl}
                onChange={(e) => setSrcOfficialUrl(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] font-mono text-[11px]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1B4965] mb-1">WMS/XYZ Endpoint (tùy chọn)</label>
              <input
                value={srcEndpoint}
                onChange={(e) => setSrcEndpoint(e.target.value)}
                placeholder="https://gis.tinh.gov.vn/wms?..."
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] font-mono text-[11px]"
              />
            </div>

            <button
              type="submit"
              disabled={sourceMut.isPending}
              className="w-full min-h-[42px] rounded-xl bg-[#5BA4CF] hover:bg-[#3D8BBE] text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Lưu nguồn dữ liệu chính thức
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {loadingSources ? (
              <LoadingSkeleton rows={3} />
            ) : (
              sources.map((s) => (
                <div key={s.source_id} className="rounded-2xl border border-[#D4E6F1] bg-white p-4 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#EBF5FB] text-[#1B4965] font-mono font-semibold text-[10px]">
                        {s.province_code || "TOÀN QUỐC"} · {s.source_type} · {s.data_domain}
                      </span>
                      <h3 className="text-sm font-bold text-[#1B4965] mt-1">{s.source_name}</h3>
                    </div>
                    <a
                      href={s.official_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 text-[#3D8BBE] hover:text-[#1B4965] inline-flex items-center gap-1 font-semibold"
                    >
                      Cổng gốc <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  <div className="text-[#475569]">
                    <strong>{s.source_agency}</strong> · {s.legal_document}{" "}
                    {s.effective_date ? `(Hiệu lực: ${s.effective_date})` : ""}
                  </div>
                  {s.notes && <p className="text-[11px] text-[#64748B]">{s.notes}</p>}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: AUDIT LOGS */}
      {tab === "audit" && (
        <div className="rounded-2xl border border-[#D4E6F1] bg-white overflow-hidden">
          <div className="px-4 py-3 bg-[#F4F9FD] border-b border-[#D4E6F1] text-xs font-bold text-[#1B4965]">
            Nhật ký cập nhật phân quyền &amp; nguồn dữ liệu
          </div>
          {auditLogs.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#64748B]">
              Chưa có thao tác quản trị nào trong phiên này. Thử bật/tắt Feature Flag hoặc thêm nguồn dữ liệu để kiểm tra nhật ký.
            </div>
          ) : (
            <div className="divide-y divide-[#EBF5FB]">
              {auditLogs.map((log) => (
                <div key={log.log_id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-mono font-bold text-[#3D8BBE] mr-2">{log.action_type}</span>
                    <span className="text-[#1B4965] font-semibold">{log.actor_name}</span>
                    <span className="text-[#475569] ml-2 font-mono text-[11px]">
                      → {log.target_entity} ({log.target_id.slice(0, 12)})
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-[#64748B] tabular-data">{log.created_at}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
