"use client";

/**
 * Frontend MVC Workspace Controller.
 *
 * Orchestrates client-side GIS actions (multi-source planning lookup, micro street/lot scan,
 * persistent location history persistence) and updates reactive Model stores (`useMapStore`),
 * keeping View components focused strictly on presentation.
 */

import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { diachinhApi } from "@/controllers/api.controller";
import { useAuthStore } from "@/models/auth.store";
import type { SaveLocationHistoryInput } from "@/models/domain.model";
import { useMapStore } from "@/models/map.store";

export function useWorkspaceController() {
  const qc = useQueryClient();
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const checkPlanningAt = useCallback(
    async (lat: number, lng: number, provinceCode?: string) => {
      if (!hasPermission("perm_planning_map")) return null;
      const store = useMapStore.getState();
      store.setIsCheckingPlanning(true);
      try {
        const res = await diachinhApi.fastPlanningLookup(
          lat,
          lng,
          provinceCode || store.selectedProvince.province_code
        );
        store.setFastPlanningResult(res);
        return res;
      } catch {
        return null;
      } finally {
        store.setIsCheckingPlanning(false);
      }
    },
    [hasPermission]
  );

  const scanMicroAreaAt = useCallback(
    async (params: {
      lat: number;
      lng: number;
      provinceCode?: string;
      radiusM?: number;
      zoom?: number;
      switchToExploreTab?: boolean;
    }) => {
      const store = useMapStore.getState();
      store.setIsScanningMicro(true);
      try {
        const explored = await diachinhApi.microExploreArea({
          lat: params.lat,
          lng: params.lng,
          provinceCode: params.provinceCode || store.selectedProvince.province_code,
          radiusM: params.radiusM ?? 420,
          includeFootprints: true,
          zoom: params.zoom ?? Math.max(16, store.mapCenter.zoom),
        });
        store.setMicroExplore(explored);
        if (params.switchToExploreTab) {
          store.setInspectorTab("explore");
        }
        return explored;
      } finally {
        store.setIsScanningMicro(false);
      }
    },
    []
  );

  const saveHistorySpot = useCallback(
    async (payload: SaveLocationHistoryInput) => {
      const saved = await diachinhApi.saveLocationHistory(payload);
      await qc.invalidateQueries({ queryKey: ["location-history"] });
      return saved;
    },
    [qc]
  );

  return {
    checkPlanningAt,
    scanMicroAreaAt,
    saveHistorySpot,
  };
}
