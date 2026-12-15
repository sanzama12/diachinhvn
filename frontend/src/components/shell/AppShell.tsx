"use client";

import React, { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  Compass,
  LogOut,
  Map as MapIcon,
  PanelRightClose,
  PanelRightOpen,
  Scale,
  ScanLine,
  ShieldCheck,
} from "lucide-react";

import { AdminPortalView } from "@/components/admin/AdminPortalView";
import { ParcelDigitizerView } from "@/components/digitizer/ParcelDigitizerView";
import { LegalPrescreenView } from "@/components/legal/LegalPrescreenView";
import { DiaChinhMap } from "@/components/map/DiaChinhMap";
import { FloatingMapControls } from "@/components/map/FloatingMapControls";
import { ParcelInspector } from "@/components/map/ParcelInspector";
import { LandPriceHeatView } from "@/components/market/LandPriceHeatView";
import { DraggableBottomSheet } from "@/components/shell/DraggableBottomSheet";
import { diachinhApi } from "@/lib/api-client";
import { useAuthStore } from "@/store/useAuthStore";
import { useMapStore } from "@/store/useMapStore";
import type { WorkspaceTab } from "@/types/domain";

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}> = [
  { id: "map", label: "Bản đồ Địa chính", shortLabel: "Bản đồ", icon: MapIcon },
  { id: "digitizer", label: "Định vị VN-2000", shortLabel: "Tọa độ", icon: ScanLine },
  { id: "market", label: "Bảng giá & Độ Hot", shortLabel: "Giá đất", icon: BarChart3 },
  { id: "legal", label: "Sàng lọc Cấp Sổ", shortLabel: "Pháp lý", icon: Scale },
  { id: "admin", label: "Cổng Quản trị", shortLabel: "Admin", icon: ShieldCheck, adminOnly: true },
];

export function AppShell() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const {
    activeTab,
    setActiveTab,
    selectedProvince,
    inspectorOpen,
    setInspectorOpen,
  } = useMapStore();

  const canPlanning = hasPermission("perm_planning_map");
  const canHeat = hasPermission("perm_heat_index");

  const { data: zoningData } = useQuery({
    queryKey: ["zoning", selectedProvince.province_code],
    queryFn: () => diachinhApi.getZoning(selectedProvince.province_code, 13),
    enabled: canPlanning,
  });

  const { data: heatData } = useQuery({
    queryKey: ["heat-index", selectedProvince.province_code],
    queryFn: () => diachinhApi.listHeatIndex(selectedProvince.province_code),
    enabled: canHeat,
  });

  const visibleNavItems = NAV_ITEMS.filter((item) => !item.adminOnly || user?.role === "ADMIN");

  useEffect(() => {
    if (activeTab === "admin" && user?.role !== "ADMIN") {
      setActiveTab("map");
    }
  }, [activeTab, user?.role, setActiveTab]);

  return (
    <div className="app-shell-root flex bg-white text-[#0F172A]">
      {/* Desktop (>=1280px) & Tablet (768px-1279px) Left Icon Rail (68px) */}
      <aside className="hidden md:flex flex-col items-center justify-between w-[68px] shrink-0 bg-[#F4F9FD] border-r border-[#D4E6F1] py-3 z-30">
        <div className="flex flex-col items-center gap-2 w-full">
          {/* Brand Emblem */}
          <button
            type="button"
            onClick={() => setActiveTab("map")}
            title="DiaChinhVN Pro — Bản đồ Địa chính"
            className="w-11 h-11 rounded-2xl bg-[#1B4965] text-white flex items-center justify-center shadow-xs mb-3 cursor-pointer"
          >
            <Compass className="w-5 h-5 text-[#9DD1EE]" />
          </button>

          {/* Navigation Icons */}
          <nav className="flex flex-col items-center gap-1.5 w-full px-2" aria-label="Điều hướng chính">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  title={item.label}
                  className={`relative group w-full min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                    active
                      ? "bg-[#5BA4CF] text-white shadow-xs"
                      : "text-[#475569] hover:bg-[#EBF5FB] hover:text-[#1B4965]"
                  }`}
                >
                  <Icon className="w-[19px] h-[19px]" />
                  <span className="text-[9.5px] font-semibold leading-none">{item.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom User Profile & Logout */}
        <div className="flex flex-col items-center gap-2 w-full px-2">
          <div
            title={`${user?.full_name} (${user?.role})`}
            className="w-10 h-10 rounded-full bg-[#EBF5FB] border border-[#D4E6F1] text-[#1B4965] font-bold text-xs flex items-center justify-center"
          >
            {(user?.full_name || "U").slice(0, 2).toUpperCase()}
          </div>
          <button
            type="button"
            onClick={logout}
            title="Đăng xuất"
            className="w-10 h-10 rounded-xl text-[#475569] hover:bg-red-50 hover:text-[#EF4444] flex items-center justify-center transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content Viewport (100dvh, no page-level scrolling) */}
      <div className="relative flex-1 min-w-0 h-full overflow-hidden pb-[64px] md:pb-0">
        {activeTab === "map" && (
          <div className="relative w-full h-full">
            <DiaChinhMap
              zoningPolygons={zoningData?.zones || []}
              heatMetrics={heatData?.items || []}
            />
            <FloatingMapControls />

            {/* Desktop (>=1280px) & Tablet (768-1279px) Toggle Inspector Button */}
            <button
              type="button"
              onClick={() => setInspectorOpen(!inspectorOpen)}
              className={`hidden md:inline-flex items-center gap-1.5 fixed top-3 z-30 min-h-[44px] px-3 rounded-xl bg-white/95 backdrop-blur-md border border-[#D4E6F1] text-xs font-semibold text-[#1B4965] hover:bg-[#EBF5FB] shadow-xs transition-all cursor-pointer ${
                inspectorOpen ? "right-[412px]" : "right-3"
              }`}
            >
              {inspectorOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
              <span>{inspectorOpen ? "Thu gọn" : "Thông tin"}</span>
            </button>

            {/* Desktop & Tablet Slide-over Right Inspector Panel (400px) */}
            <aside
              className={`hidden md:flex flex-col fixed top-0 right-0 bottom-0 w-[400px] max-w-[90vw] bg-white border-l border-[#D4E6F1] shadow-lg z-20 transition-transform duration-300 ${
                inspectorOpen ? "translate-x-0" : "translate-x-full"
              }`}
            >
              <div className="shrink-0 px-4 py-3.5 bg-[#F4F9FD] border-b border-[#D4E6F1] flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-[#1B4965]">Bảng Tra cứu &amp; Giải mã Địa chính</h2>
                  <p className="text-[11px] text-[#475569]">
                    {selectedProvince.name_vi} · Chuẩn TT 08/2024
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-white border border-[#D4E6F1] text-[10px] font-semibold text-[#3D8BBE]">
                  {user?.role === "ADMIN" ? "ADMIN" : "PRO"}
                </span>
              </div>
              <div className="flex-1 overflow-y-auto p-4">
                <ParcelInspector zoningPolygons={zoningData?.zones || []} />
              </div>
            </aside>

            {/* Mobile (<768px) 3-Snap Draggable Bottom Sheet */}
            <DraggableBottomSheet
              title={selectedProvince.name_vi}
              subtitle={`Kinh tuyến trục ${selectedProvince.central_meridian_deg}° · TT 08/2024`}
            >
              <ParcelInspector zoningPolygons={zoningData?.zones || []} />
            </DraggableBottomSheet>
          </div>
        )}

        {activeTab === "digitizer" && (
          <div className="w-full h-full overflow-y-auto bg-[#F8FBFE]">
            <ParcelDigitizerView />
          </div>
        )}

        {activeTab === "market" && (
          <div className="w-full h-full overflow-y-auto bg-[#F8FBFE]">
            <LandPriceHeatView />
          </div>
        )}

        {activeTab === "legal" && (
          <div className="w-full h-full overflow-y-auto bg-[#F8FBFE]">
            <LegalPrescreenView />
          </div>
        )}

        {activeTab === "admin" && user?.role === "ADMIN" && (
          <div className="w-full h-full overflow-y-auto bg-[#F8FBFE]">
            <AdminPortalView />
          </div>
        )}
      </div>

      {/* Mobile (<768px) Bottom Navigation Bar (Max 5 items, touch target >= 44x44px, safe-area-inset) */}
      <nav
        aria-label="Điều hướng di động"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#D4E6F1] px-1 pt-1 pb-[max(4px,env(safe-area-inset-bottom))]"
      >
        <div
          className="grid gap-0.5"
          style={{ gridTemplateColumns: `repeat(${visibleNavItems.length}, minmax(0, 1fr))` }}
        >
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[52px] min-w-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active ? "text-[#3D8BBE] bg-[#EBF5FB]" : "text-[#475569]"
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-semibold leading-none">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
