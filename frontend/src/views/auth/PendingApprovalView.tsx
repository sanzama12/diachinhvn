"use client";

import React, { useState } from "react";
import { Clock, LogOut, RefreshCw, ShieldAlert } from "lucide-react";

import { useAuthStore } from "@/models/auth.store";
import type { UserProfile } from "@/models/domain.model";

export function PendingApprovalView({ user }: { user: UserProfile }) {
  const hydrate = useAuthStore((s) => s.hydrate);
  const logout = useAuthStore((s) => s.logout);
  const [refreshing, setRefreshing] = useState(false);

  const isSuspended = user.status === "SUSPENDED";

  async function handleRefresh() {
    setRefreshing(true);
    await hydrate();
    setRefreshing(false);
  }

  return (
    <div className="min-h-dvh w-full bg-[#F8FBFE] flex items-center justify-center p-5">
      <div className="max-w-md w-full rounded-2xl border border-[#D4E6F1] bg-white p-7 shadow-xs">
        <div
          className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-4 ${
            isSuspended ? "bg-red-50 text-[#EF4444]" : "bg-[#EBF5FB] text-[#5BA4CF]"
          }`}
        >
          {isSuspended ? <ShieldAlert className="w-6 h-6" /> : <Clock className="w-6 h-6" />}
        </div>

        <span
          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${
            isSuspended ? "bg-red-50 text-[#DC2626]" : "bg-[#EBF5FB] text-[#1B4965]"
          }`}
        >
          {isSuspended ? "Tài khoản đang tạm khóa" : "Chờ Admin phê duyệt"}
        </span>

        <h1 className="mt-3 text-xl font-bold text-[#1B4965]">
          {isSuspended ? "Quyền truy cập tạm thời bị hạn chế" : "Hồ sơ tài khoản đang chờ xét duyệt"}
        </h1>

        <p className="mt-2 text-sm text-[#475569] leading-relaxed">
          Xin chào <strong className="text-[#0F172A]">{user.full_name}</strong>.{" "}
          {isSuspended
            ? "Quản trị viên đã tạm khóa tài khoản này. Vui lòng liên hệ bộ phận quản trị hệ thống để được hỗ trợ."
            : "Tài khoản của bạn đã đăng ký thành công trên DiaChinhVN Pro. Quản trị viên sẽ phê duyệt và cấp 5 nhóm quyền chức năng phù hợp trước khi bạn vào bản đồ."}
        </p>

        <div className="mt-5 rounded-xl bg-[#F4F9FD] border border-[#D4E6F1] p-3.5 text-xs space-y-1.5 text-[#475569]">
          <div className="flex justify-between">
            <span>Tài khoản:</span>
            <strong className="text-[#0F172A] font-mono">{user.email || user.phone}</strong>
          </div>
          {user.organization && (
            <div className="flex justify-between">
              <span>Đơn vị:</span>
              <strong className="text-[#0F172A]">{user.organization}</strong>
            </div>
          )}
          <div className="flex justify-between">
            <span>Trạng thái:</span>
            <strong className="text-[#1B4965]">{user.status}</strong>
          </div>
        </div>

        <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-[#5BA4CF] hover:bg-[#3D8BBE] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
            Kiểm tra lại trạng thái
          </button>
          <button
            type="button"
            onClick={logout}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-[#D4E6F1] bg-white hover:bg-[#F4F9FD] text-[#1B4965] text-sm font-semibold transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Đăng xuất
          </button>
        </div>
      </div>
    </div>
  );
}
