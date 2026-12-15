"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Compass,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  MapPin,
  ShieldCheck,
} from "lucide-react";

import { ApiError, diachinhApi } from "@/lib/api-client";
import { useAuthStore } from "@/store/useAuthStore";

const DEMO_ACCOUNTS = [
  {
    label: "Admin (Toàn quyền 5/5)",
    identifier: "admin@diachinhvn.vn",
    pass: "Admin@2026",
    badge: "ADMIN",
  },
  {
    label: "Chuyên viên (3/5 quyền)",
    identifier: "chuyenvien@diachinhvn.vn",
    pass: "User@2026",
    badge: "LOCKED DEMO",
  },
  {
    label: "Tài khoản mới (Chờ duyệt)",
    identifier: "moi@diachinhvn.vn",
    pass: "Pending@2026",
    badge: "PENDING",
  },
] as const;

export function AuthGate() {
  const router = useRouter();
  const setUser = useAuthStore((s) => s.setUser);

  const [mode, setMode] = useState<"login" | "register">("login");
  const [identifier, setIdentifier] = useState("admin@diachinhvn.vn");
  const [password, setPassword] = useState("Admin@2026");
  const [showPassword, setShowPassword] = useState(false);

  // Registration fields
  const [fullName, setFullName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [organization, setOrganization] = useState("");
  const [regPassword, setRegPassword] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setNoticeMsg(null);
    if (!identifier.trim() || !password) {
      setErrorMsg("Vui lòng nhập đầy đủ Email/SĐT và mật khẩu.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await diachinhApi.login(identifier.trim(), password);
      setUser(res.user);
      router.push("/workspace");
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Đăng nhập không thành công.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setNoticeMsg(null);
    if (!fullName.trim() || (!regEmail.trim() && !regPhone.trim()) || regPassword.length < 6) {
      setErrorMsg("Vui lòng nhập Họ tên, Email hoặc SĐT và mật khẩu tối thiểu 6 ký tự.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await diachinhApi.register({
        full_name: fullName.trim(),
        email: regEmail.trim() || undefined,
        phone: regPhone.trim() || undefined,
        organization: organization.trim() || undefined,
        password: regPassword,
      });
      setUser(res.user);
      setNoticeMsg(res.message);
      router.push("/workspace");
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể tạo tài khoản.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh w-full bg-white flex flex-col lg:flex-row">
      {/* Left 45% Desktop Panel — Subtle Light Cabin Blue Topographic Cadastral Contours */}
      <aside className="relative hidden lg:flex lg:w-[45%] flex-col justify-between p-10 xl:p-14 bg-gradient-to-br from-[#F4F9FD] via-[#EBF5FB] to-[#E2F0FA] border-r border-[#D4E6F1] overflow-hidden select-none">
        {/* Topographic Contour Lines & VN-2000 Grid SVG */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none opacity-65"
          viewBox="0 0 640 900"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <pattern id="vn2000-grid" width="64" height="64" patternUnits="userSpaceOnUse">
              <path d="M 64 0 L 0 0 0 64" stroke="#B7D7EC" strokeWidth="0.6" strokeOpacity="0.45" />
            </pattern>
          </defs>
          <rect width="640" height="900" fill="url(#vn2000-grid)" />
          <path
            d="M-40 240 C 120 180, 260 310, 420 220 C 520 160, 600 210, 690 170"
            stroke="#5BA4CF"
            strokeWidth="1.2"
            strokeOpacity="0.28"
          />
          <path
            d="M-40 295 C 140 230, 280 355, 440 275 C 540 225, 610 265, 690 225"
            stroke="#5BA4CF"
            strokeWidth="1"
            strokeOpacity="0.22"
          />
          <path
            d="M-40 355 C 160 285, 310 410, 470 335 C 565 290, 620 325, 690 290"
            stroke="#3D8BBE"
            strokeWidth="1"
            strokeOpacity="0.16"
          />
          <path
            d="M-60 640 C 110 560, 240 710, 410 620 C 520 560, 595 615, 680 570"
            stroke="#5BA4CF"
            strokeWidth="1.2"
            strokeOpacity="0.24"
          />
          <path
            d="M-60 700 C 130 625, 260 770, 435 680 C 540 625, 610 675, 680 635"
            stroke="#5BA4CF"
            strokeWidth="0.9"
            strokeOpacity="0.18"
          />
          {/* Cadastral benchmark crosshairs */}
          <g stroke="#1B4965" strokeOpacity="0.22" strokeWidth="1">
            <line x1="128" y1="184" x2="128" y2="200" />
            <line x1="120" y1="192" x2="136" y2="192" />
            <circle cx="128" cy="192" r="4" />
            <line x1="448" y1="568" x2="448" y2="584" />
            <line x1="440" y1="576" x2="456" y2="576" />
            <circle cx="448" cy="576" r="4" />
          </g>
        </svg>

        <div className="relative z-10">
          <div className="inline-flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#1B4965] text-white flex items-center justify-center shadow-sm">
              <Compass className="w-6 h-6 text-[#9DD1EE]" />
            </div>
            <div>
              <div className="text-xl font-bold tracking-tight text-[#1B4965]">DiaChinhVN Pro</div>
              <div className="text-xs font-medium text-[#3D8BBE]">Nền tảng Địa chính &amp; Quy hoạch Quốc gia</div>
            </div>
          </div>

          <div className="mt-14 max-w-md">
            <h1 className="text-2xl xl:text-[28px] font-bold tracking-tight text-[#1B4965] leading-snug">
              Tra cứu tọa độ địa chính &amp; quy hoạch công khai 34 Tỉnh/Thành Việt Nam
            </h1>
            <p className="mt-3.5 text-sm text-[#475569] leading-relaxed">
              Không gian làm việc GIS tốc độ cao dành cho chuyên viên địa chính, thẩm định giá và nhà đầu tư. Mọi dữ liệu pháp lý đều gắn nguồn công khai gốc.
            </p>
          </div>

          <div className="mt-10 space-y-3.5 max-w-md">
            <div className="flex items-start gap-3 rounded-xl bg-white/80 backdrop-blur-sm border border-[#D4E6F1] p-3.5">
              <MapPin className="w-4 h-4 text-[#5BA4CF] shrink-0 mt-0.5" />
              <div className="text-xs text-[#475569] leading-relaxed">
                <strong className="text-[#1B4965] block">Chuẩn VN-2000 Helmert 7 tham số (QĐ 05/2007)</strong>
                Tự động áp dụng kinh tuyến trục 34 tỉnh/thành sau Nghị quyết 202/2025/QH15, sai số chuyển đổi &lt; 0.01m.
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl bg-white/80 backdrop-blur-sm border border-[#D4E6F1] p-3.5">
              <Layers className="w-4 h-4 text-[#5BA4CF] shrink-0 mt-0.5" />
              <div className="text-xs text-[#475569] leading-relaxed">
                <strong className="text-[#1B4965] block">Mã loại đất &amp; màu quy hoạch Thông tư 08/2024</strong>
                Chồng lấn ranh thửa trực tiếp trên vệ tinh Google Maps kèm báo cáo diện tích (m²) từng loại đất.
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl bg-white/80 backdrop-blur-sm border border-[#D4E6F1] p-3.5">
              <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
              <div className="text-xs text-[#475569] leading-relaxed">
                <strong className="text-[#1B4965] block">Nguyên tắc Zero-Hallucination &amp; Phân quyền tập trung</strong>
                Không bịa giá đất hay quy hoạch khi thiếu nguồn gốc; kiểm soát truy cập theo 5 nhóm quyền Admin.
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-[11px] text-[#475569] pt-6 border-t border-[#D4E6F1]/80 tabular-data">
          <span>VN-2000 / EPSG:4326 · H3 &amp; Quadkey L5–L22</span>
          <span>Luật Đất đai 31/2024/QH15</span>
        </div>
      </aside>

      {/* Right 55% Desktop / 100% Mobile Auth Form */}
      <main className="flex-1 flex flex-col justify-center px-5 py-8 sm:px-10 lg:px-14 xl:px-20 bg-white">
        <div className="w-full max-w-[420px] mx-auto">
          {/* Mobile Compact Header */}
          <div className="flex lg:hidden items-center gap-3 mb-7">
            <div className="w-10 h-10 rounded-xl bg-[#1B4965] text-white flex items-center justify-center">
              <Compass className="w-5 h-5 text-[#9DD1EE]" />
            </div>
            <div>
              <div className="text-lg font-bold tracking-tight text-[#1B4965]">DiaChinhVN Pro</div>
              <div className="text-xs text-[#475569]">Địa chính &amp; Quy hoạch 34 Tỉnh/TP</div>
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 p-1 rounded-xl bg-[#F4F9FD] border border-[#D4E6F1]">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setErrorMsg(null);
              }}
              className={`min-h-[44px] rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                mode === "login"
                  ? "bg-white text-[#1B4965] shadow-xs border border-[#D4E6F1]"
                  : "text-[#475569] hover:text-[#1B4965]"
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setErrorMsg(null);
              }}
              className={`min-h-[44px] rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                mode === "register"
                  ? "bg-white text-[#1B4965] shadow-xs border border-[#D4E6F1]"
                  : "text-[#475569] hover:text-[#1B4965]"
              }`}
            >
              Đăng ký tài khoản
            </button>
          </div>

          <div className="mt-6">
            <h2 className="text-xl font-bold text-[#1B4965]">
              {mode === "login" ? "Truy cập không gian bản đồ" : "Tạo tài khoản mới"}
            </h2>
            <p className="mt-1 text-xs text-[#475569]">
              {mode === "login"
                ? "Đăng nhập bằng Email hoặc Số điện thoại đã được Admin phê duyệt."
                : "Tài khoản đăng ký mới mặc định ở trạng thái Chờ Admin phê duyệt & cấp quyền chức năng."}
            </p>
          </div>

          {errorMsg && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#B91C1C]">
              {errorMsg}
            </div>
          )}
          {noticeMsg && (
            <div className="mt-4 rounded-xl border border-[#D4E6F1] bg-[#EBF5FB] px-3.5 py-2.5 text-xs text-[#1B4965]">
              {noticeMsg}
            </div>
          )}

          {mode === "login" ? (
            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              <div>
                <label htmlFor="auth-identifier" className="block text-xs font-semibold text-[#1B4965] mb-1.5">
                  Email hoặc Số điện thoại
                </label>
                <input
                  id="auth-identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="ten@donvi.vn hoặc 0901xxxxxx"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#5BA4CF] transition-colors"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-semibold text-[#1B4965] mb-1.5">
                  Mật khẩu
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Nhập mật khẩu"
                    className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-sm text-[#0F172A] focus:bg-white focus:border-[#5BA4CF] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-lg text-[#475569] hover:text-[#1B4965] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] rounded-xl bg-[#5BA4CF] hover:bg-[#3D8BBE] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                <span>Vào không gian DiaChinhVN Pro</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {/* Discreet RBAC quick-test account presets */}
              <div className="pt-4 mt-5 border-t border-[#D4E6F1]">
                <div className="text-[11px] font-semibold text-[#475569] mb-2">
                  Chuyển nhanh vai trò kiểm thử RBAC &amp; Feature Flags:
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.identifier}
                      type="button"
                      onClick={() => {
                        setIdentifier(acc.identifier);
                        setPassword(acc.pass);
                        setErrorMsg(null);
                      }}
                      className="flex items-center justify-between px-3 py-2 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] hover:bg-[#EBF5FB] text-left transition-colors min-h-[44px] cursor-pointer"
                    >
                      <div>
                        <div className="text-xs font-semibold text-[#1B4965]">{acc.label}</div>
                        <div className="text-[11px] text-[#475569] font-mono">{acc.identifier}</div>
                      </div>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white border border-[#D4E6F1] text-[#3D8BBE]">
                        {acc.badge}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="mt-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#1B4965] mb-1">Họ và tên *</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nguyễn Văn An"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-sm focus:bg-white focus:border-[#5BA4CF]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#1B4965] mb-1">Email</label>
                  <input
                    type="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="email@donvi.vn"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-sm focus:bg-white focus:border-[#5BA4CF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1B4965] mb-1">Số điện thoại</label>
                  <input
                    type="tel"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="09xxxxxxxx"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-sm focus:bg-white focus:border-[#5BA4CF]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1B4965] mb-1">Đơn vị công tác (tùy chọn)</label>
                <input
                  type="text"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder="Văn phòng đo đạc / Sàn giao dịch / Cá nhân"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-sm focus:bg-white focus:border-[#5BA4CF]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1B4965] mb-1">Mật khẩu (tối thiểu 6 ký tự) *</label>
                <input
                  type="password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Tạo mật khẩu bảo mật"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D4E6F1] bg-[#F8FBFE] text-sm focus:bg-white focus:border-[#5BA4CF]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] rounded-xl bg-[#5BA4CF] hover:bg-[#3D8BBE] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                <span>Gửi yêu cầu đăng ký</span>
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
