"use client";

import React, { useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

type SnapLevel = "collapsed" | "half" | "full";

interface DraggableBottomSheetProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

const SNAP_HEIGHTS: Record<SnapLevel, string> = {
  collapsed: "76px",
  half: "48dvh",
  full: "84dvh",
};

export function DraggableBottomSheet({ title, subtitle, children }: DraggableBottomSheetProps) {
  const [snap, setSnap] = useState<SnapLevel>("collapsed");
  const dragStartY = useRef<number | null>(null);

  function cycleSnap() {
    setSnap((prev) => (prev === "collapsed" ? "half" : prev === "half" ? "full" : "collapsed"));
  }

  function handlePointerDown(e: React.PointerEvent) {
    dragStartY.current = e.clientY;
  }

  function handlePointerUp(e: React.PointerEvent) {
    if (dragStartY.current === null) return;
    const delta = e.clientY - dragStartY.current;
    dragStartY.current = null;

    if (delta < -35) {
      // Dragged upward
      setSnap((prev) => (prev === "collapsed" ? "half" : "full"));
    } else if (delta > 35) {
      // Dragged downward
      setSnap((prev) => (prev === "full" ? "half" : "collapsed"));
    }
  }

  return (
    <div
      style={{ height: SNAP_HEIGHTS[snap] }}
      className="md:hidden fixed left-0 right-0 bottom-[64px] z-30 bg-white border-t border-[#D4E6F1] rounded-t-2xl shadow-[0_-8px_24px_rgba(27,73,101,0.12)] transition-[height] duration-300 ease-out flex flex-col overflow-hidden"
    >
      {/* Drag Handle Bar */}
      <div
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onClick={cycleSnap}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") cycleSnap();
        }}
        aria-label="Kéo để thay đổi kích thước bảng thông tin"
        className="shrink-0 px-4 pt-2 pb-2.5 border-b border-[#EBF5FB] cursor-grab active:cursor-grabbing select-none touch-none"
      >
        <div className="mx-auto w-10 h-1 rounded-full bg-[#B7D7EC] mb-2" />
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#1B4965] truncate">{title}</div>
            {subtitle && <div className="text-[11px] text-[#475569] truncate">{subtitle}</div>}
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F4F9FD] text-[11px] font-medium text-[#3D8BBE] shrink-0">
            {snap === "full" ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            {snap === "collapsed" ? "Xem nhanh" : snap === "half" ? "Toàn màn hình" : "Thu gọn"}
          </span>
        </div>
      </div>

      {/* Scrollable Sheet Content */}
      <div className="flex-1 min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}
