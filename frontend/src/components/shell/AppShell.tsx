"use client";

import React, { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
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
import { TopCommandBar } from "@/components/shell/TopCommandBar";
import { diachinhApi } from "@/lib/api-client";
import { useAuthStore } from "@/store/useAuthStore";
import { useMapStore } from "@/store/useMapStore";
import type { WorkspaceTab } from "@/types/domain";

const MOBILE_NAV: Array<{
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}> = [
  { id: "map", label: "Bản đồ", icon: MapIcon },
  { id: "digitizer", label: "VN-2000", icon: ScanLine },
  { id: "market", label: "Giá đất", icon: BarChart3 },
  { id: "legal", label: "Pháp lý", icon: Scale },
  { id: "admin", label: "Admin", icon: ShieldCheck, adminOnly: true },
];

export function AppShell() {
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const {
    activeTab,
    setActiveTab,
    selectedProvince,
    selectedWardName,
    selectedDistrict,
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

  const visibleMobileNav = MOBILE_NAV.filter((item) => !item.adminOnly || user?.role === "ADMIN");

  useEffect(() => {
    if (activeTab === "admin" && user?.role !== "ADMIN") {
      setActiveTab("map");
    }
  }, [activeTab, user?.role, setActiveTab]);

  const mobileSubtitle = selectedWardName
    ? `${selectedWardName}${selectedDistrict ? ` · ${selectedDistrict.name}` : ""}`
    : selectedDistrict
      ? selectedDistrict.name
      : `Kinh tuyến trục ${selectedProvince.central_meridian_deg}° · Nhấp bản đồ xem tọa độ`;

  return (
    <div className="app-shell-root flex flex-col bg-[#F8FCFF] text-[#0F172A]">
      {/* Ocean Cabin Blue Top Command Bar (Province -> District -> Ward -> Street + Clean Tabs) */}
      <TopCommandBar />

      {/* Main Content Area (100dvh minus header) */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden pb-[62px] md:pb-0">
        {activeTab === "map" && (
          <div className="relative flex-1 flex min-w-0 h-full">
            {/* Unobstructed Satellite Map Canvas */}
            <div className="relative flex-1 min-w-0 h-full">
              <DiaChinhMap
                zoningPolygons={zoningData?.zones || []}
                heatMetrics={heatData?.items || []}
              />
              <FloatingMapControls />

              {/* Clean Toggle Button for Right Drawer */}
              <button
                type="button"
                onClick={() => setInspectorOpen(!inspectorOpen)}
                className="hidden md:inline-flex items-center gap-1.5 absolute top-3 right-3 z-20 h-[38px] px-3.5 rounded-full bg-white border-[1.5px] border-[#0D2542] shadow-[0_2px_0_#0D2542] text-xs font-bold text-[#0D2542] hover:bg-[#FFFBE0] transition-colors cursor-pointer"
              >
                {inspectorOpen ? <PanelRightClose className="w-4 h-4 text-[#52A4E0]" /> : <PanelRightOpen className="w-4 h-4 text-[#52A4E0]" />}
                <span>{inspectorOpen ? "Ẩn bảng" : "Mở tra cứu"}</span>
              </button>
            </div>

            {/* Clean Collapsible Right Drawer (380px Flex Sibling — Zero Overlap on Map Controls!) */}
            {inspectorOpen && (
              <aside className="hidden md:flex flex-col w-[380px] shrink-0 h-full bg-[#F7FBFF] border-l-[1.5px] border-[#0D2542] z-20">
                <ParcelInspector zoningPolygons={zoningData?.zones || []} />
              </aside>
            )}

            {/* Mobile (<768px) 3-Snap Draggable Bottom Sheet */}
            <DraggableBottomSheet title={selectedProvince.name_vi} subtitle={mobileSubtitle}>
              <ParcelInspector zoningPolygons={zoningData?.zones || []} />
            </DraggableBottomSheet>
          </div>
        )}

        {activeTab === "digitizer" && (
          <div className="w-full h-full overflow-y-auto bg-[#F8FCFF]">
            <ParcelDigitizerView />
          </div>
        )}

        {activeTab === "market" && (
          <div className="w-full h-full overflow-y-auto bg-[#F8FCFF]">
            <LandPriceHeatView />
          </div>
        )}

        {activeTab === "legal" && (
          <div className="w-full h-full overflow-y-auto bg-[#F8FCFF]">
            <LegalPrescreenView />
          </div>
        )}

        {activeTab === "admin" && user?.role === "ADMIN" && (
          <div className="w-full h-full overflow-y-auto bg-[#F8FCFF]">
            <AdminPortalView />
          </div>
        )}
      </div>

      {/* Mobile Bottom Navigation Bar (<= 5 items, >= 44px touch targets) */}
      <nav
        aria-label="Điều hướng di động"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#BAE6FD] px-1 pt-1 pb-[max(4px,env(safe-area-inset-bottom))]"
      >
        <div
          className="grid gap-0.5"
          style={{ gridTemplateColumns: `repeat(${visibleMobileNav.length}, minmax(0, 1fr))` }}
        >
          {visibleMobileNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[50px] min-w-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active ? "text-[#0284C7] bg-[#E0F2FE]" : "text-[#475569]"
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-bold leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
