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

import { ApiError, diachinhApi } from "@/controllers/api.controller";
import { useAuthStore } from "@/models/auth.store";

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
    <div className="min-h-dvh w-full bg-[#F5FAFF] flex flex-col lg:flex-row">
      {/* Left 45% Desktop Panel — Soft Light Cabin Sky Blue + Cableway & Cadastral Wave Motif */}
      <aside className="relative hidden lg:flex lg:w-[45%] flex-col justify-between p-10 xl:p-14 bg-gradient-to-b from-[#BFE4FA] via-[#D8F0FD] to-[#EEF8FF] border-r-[1.5px] border-[#0D2542] overflow-hidden select-none">
        {/* Soft Cabin Sky Wave & Minimalist Cableway + Cadastral Contours SVG */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox="0 0 640 900"
          fill="none"
          aria-hidden="true"
        >
          {/* Soft white sky cloud hill sweeping diagonally like the Cabin UI reference */}
          <path d="M-20 560 C 180 420, 420 260, 680 120 L 680 920 L -20 920 Z" fill="#FFFFFF" fillOpacity="0.62" />
          <path d="M-20 710 C 210 560, 440 470, 680 430 L 680 920 L -20 920 Z" fill="#B5DDF7" fillOpacity="0.35" />
          {/* Delicate Cabin Cable Line & Mini Gondola */}
          <line x1="20" y1="150" x2="620" y2="330" stroke="#0D2542" strokeWidth="2" strokeOpacity="0.45" />
          <line x1="485" y1="290" x2="485" y2="318" stroke="#0D2542" strokeWidth="1.8" strokeOpacity="0.55" />
          <rect x="468" y="318" width="34" height="22" rx="7" fill="#FFF6BC" stroke="#0D2542" strokeWidth="1.8" />
          <rect x="474" y="323" width="22" height="10" rx="3" fill="#89C9F5" stroke="#0D2542" strokeWidth="1.2" />
          {/* Subtle survey benchmark crosshairs */}
          <g stroke="#0D2542" strokeOpacity="0.22" strokeWidth="1.2">
            <circle cx="110" cy="670" r="6" />
            <line x1="110" y1="658" x2="110" y2="682" />
            <line x1="98" y1="670" x2="122" y2="670" />
          </g>
        </svg>

        <div className="relative z-10">
          <div className="inline-flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#6CB7EC] border-[1.5px] border-[#0D2542] shadow-[0_3px_0_#0D2542] text-white flex items-center justify-center">
              <Compass className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="text-xl font-extrabold tracking-tight text-[#0D2542]">DIACHINHVN PRO</div>
              <div className="text-xs font-semibold text-[#234F78]">Nền tảng Địa chính &amp; Quy hoạch 34 Tỉnh/TP</div>
            </div>
          </div>

          <div className="mt-14 max-w-md">
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#FFF6BC] border-[1.5px] border-[#0D2542] text-[11px] font-extrabold text-[#0D2542] shadow-[0_2px_0_#0D2542]">
              GIAO DIỆN CABIN XANH NHẠT
            </span>
            <h1 className="mt-4 text-2xl xl:text-[30px] font-extrabold tracking-tight text-[#0D2542] leading-snug">
              Tra cứu tọa độ địa chính &amp; quy hoạch công khai 34 Tỉnh/Thành
            </h1>
            <p className="mt-3 text-sm text-[#355370] leading-relaxed">
              Chọn Tỉnh → Huyện → Xã → Đường/Hẻm trên nền vệ tinh Google Maps, định vị góc ranh VN-2000 chuẩn Helmert và kiểm chứng pháp lý minh bạch.
            </p>
          </div>

          <div className="mt-9 space-y-3 max-w-md">
            <div className="flex items-start gap-3 rounded-2xl bg-white/92 border-[1.5px] border-[#0D2542] shadow-[0_2px_0_rgba(13,37,66,0.14)] p-3.5">
              <MapPin className="w-4 h-4 text-[#52A4E0] shrink-0 mt-0.5" />
              <div className="text-xs text-[#355370] leading-relaxed">
                <strong className="text-[#0D2542] block">Chuẩn VN-2000 Helmert 7 tham số (QĐ 05/2007)</strong>
                Tự động kinh tuyến trục 34 tỉnh sau Nghị quyết 202/2025/QH15, sai số kiểm chứng &lt; 0.01m.
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-2xl bg-white/92 border-[1.5px] border-[#0D2542] shadow-[0_2px_0_rgba(13,37,66,0.14)] p-3.5">
              <Layers className="w-4 h-4 text-[#52A4E0] shrink-0 mt-0.5" />
              <div className="text-xs text-[#355370] leading-relaxed">
                <strong className="text-[#0D2542] block">Ký hiệu quy hoạch Thông tư 08/2024 &amp; Quét từng tuyến đường</strong>
                Xem thực tế từng con đường, kiệt/hẻm, lô đất nhỏ và chồng lấn quy hoạch trên ảnh vệ tinh.
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-2xl bg-white/92 border-[1.5px] border-[#0D2542] shadow-[0_2px_0_rgba(13,37,66,0.14)] p-3.5">
              <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
              <div className="text-xs text-[#355370] leading-relaxed">
                <strong className="text-[#0D2542] block">Zero-Hallucination &amp; Phân quyền 5 Feature Flags Admin</strong>
                Tuyệt đối không bịa giá đất hay quy hoạch khi địa bàn chưa có nguồn pháp lý công khai.
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-[11px] font-semibold text-[#2B4E70] pt-6 border-t border-[#0D2542]/15 tabular-data">
          <span>VN-2000 / EPSG:4326 · Polylabel · H3 &amp; Quadkey</span>
          <span>Luật Đất đai 31/2024/QH15</span>
        </div>
      </aside>

      {/* Right 55% Desktop / 100% Mobile Auth Form in Signature Framed Cabin Card */}
      <main className="flex-1 flex flex-col justify-center px-5 py-8 sm:px-10 lg:px-14 xl:px-20 bg-[#F5FAFF]">
        <div className="w-full max-w-[440px] mx-auto cabin-card overflow-hidden">
          <div className="px-5 py-3 bg-[#FFFBE0] border-b-[1.5px] border-[#0D2542] flex items-center justify-between">
            <span className="text-[11px] font-extrabold tracking-wider text-[#0D2542]">CỔNG ĐĂNG NHẬP DIACHINHVN PRO</span>
            <span className="flex items-center gap-1.5">
              <span className="w-4 h-1.5 rounded-full bg-[#0D2542]" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#6CB7EC]" />
            </span>
          </div>
          <div className="p-6 sm:p-7 bg-white">
          {/* Mobile Compact Header */}
          <div className="flex lg:hidden items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-[#6CB7EC] border-[1.5px] border-[#0D2542] text-white flex items-center justify-center">
              <Compass className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-lg font-extrabold tracking-tight text-[#0D2542]">DIACHINHVN PRO</div>
              <div className="text-xs text-[#415D78]">Giao diện Cabin Xanh Nhạt · 34 Tỉnh/TP</div>
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 p-1 rounded-full bg-[#EFF8FF] border-[1.5px] border-[#0D2542]">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setErrorMsg(null);
              }}
              className={`min-h-[40px] rounded-full text-xs font-extrabold transition-all cursor-pointer ${
                mode === "login"
                  ? "bg-[#0D2542] text-[#FFF6BC]"
                  : "text-[#0D2542] hover:bg-white/70"
              }`}
            >
              ĐĂNG NHẬP
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setErrorMsg(null);
              }}
              className={`min-h-[40px] rounded-full text-xs font-extrabold transition-all cursor-pointer ${
                mode === "register"
                  ? "bg-[#0D2542] text-[#FFF6BC]"
                  : "text-[#0D2542] hover:bg-white/70"
              }`}
            >
              ĐĂNG KÝ MỚI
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
                className="cabin-btn-sky w-full min-h-[46px] disabled:opacity-60 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                <span>VÀO KHÔNG GIAN DIACHINHVN PRO</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {/* Discreet RBAC quick-test account presets */}
              <div className="pt-4 mt-5 border-t border-[#D5EEFD]">
                <div className="text-[11px] font-bold text-[#415D78] mb-2">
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
                      className="flex items-center justify-between px-3 py-2 rounded-xl border border-[#B8DCF4] bg-[#F5FAFF] hover:bg-[#E7F5FE] text-left transition-colors min-h-[44px] cursor-pointer"
                    >
                      <div>
                        <div className="text-xs font-bold text-[#0D2542]">{acc.label}</div>
                        <div className="text-[11px] text-[#415D78] font-mono">{acc.identifier}</div>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[#FFF6BC] border border-[#0D2542] text-[#0D2542]">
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
                className="cabin-btn-sky w-full min-h-[46px] disabled:opacity-60 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                <span>GỬI YÊU CẦU ĐĂNG KÝ</span>
              </button>
            </form>
          )}
          </div>
        </div>
      </main>
    </div>
  );
}
