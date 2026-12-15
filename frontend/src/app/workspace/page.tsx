"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Compass } from "lucide-react";

import { PendingApprovalView } from "@/components/auth/PendingApprovalView";
import { AppShell } from "@/components/shell/AppShell";
import { useAuthStore } from "@/store/useAuthStore";

export default function WorkspacePage() {
  const router = useRouter();
  const { user, isHydrating, hydrate } = useAuthStore();

  useEffect(() => {
    if (!user) {
      hydrate();
    }
  }, [user, hydrate]);

  useEffect(() => {
    if (!isHydrating && !user) {
      router.replace("/");
    }
  }, [isHydrating, user, router]);

  if (isHydrating || !user) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-[#F8FBFE] gap-3">
        <div className="w-12 h-12 rounded-2xl bg-[#1B4965] text-white flex items-center justify-center animate-pulse">
          <Compass className="w-6 h-6 text-[#9DD1EE]" />
        </div>
        <div className="text-sm font-semibold text-[#1B4965]">Đang khởi tạo không gian bản đồ DiaChinhVN Pro...</div>
      </div>
    );
  }

  if (user.status !== "APPROVED") {
    return <PendingApprovalView user={user} />;
  }

  return <AppShell />;
}
