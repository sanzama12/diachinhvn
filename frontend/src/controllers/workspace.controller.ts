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
import { vn2000ToWgs84Client, wgs84ToVn2000Client } from "@/controllers/gis-math.controller";
import { useAuthStore } from "@/models/auth.store";
import type { AnalyzedParcelResult, SaveLocationHistoryInput } from "@/models/domain.model";
import { useMapStore } from "@/models/map.store";
import { getProvinceByCode } from "@/models/province.model";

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

  /**
   * Jump Map straight to an Analyzed Sổ đỏ VN-2000 Parcel, fire official planning check at centroid,
   * and optionally pin it into persistent Location History.
   */
  const jumpToAnalyzedParcel = useCallback(
    async (
      analyzed: AnalyzedParcelResult,
      options?: {
        switchToMap?: boolean;
        saveToHistory?: boolean;
        customNote?: string;
      }
    ) => {
      const store = useMapStore.getState();
      store.setActiveParcel(analyzed);
      if (options?.switchToMap !== false) {
        store.setActiveTab("map");
      }

      const cLat = analyzed.geometry.centroid_wgs84.lat;
      const cLng = analyzed.geometry.centroid_wgs84.lng;
      const cX = analyzed.geometry.centroid_vn2000.x_northing;
      const cY = analyzed.geometry.centroid_vn2000.y_easting;

      // Kick off official planning check & street context around the parcel in parallel
      const planRes = await checkPlanningAt(cLat, cLng, analyzed.province_code);

      if (options?.saveToHistory !== false) {
        const title = options?.customNote?.trim()
          ? `${options.customNote.trim()} (Tờ ${analyzed.map_sheet_no} / Thửa ${analyzed.parcel_no})`
          : `Sổ đỏ · Tờ ${analyzed.map_sheet_no} / Thửa ${analyzed.parcel_no} (${analyzed.geometry.area_sqm.toLocaleString("vi-VN")} m²)`;
        await saveHistorySpot({
          province_code: analyzed.province_code,
          province_name: analyzed.province_name,
          place_title: title,
          place_subtitle: `${analyzed.land_code || "Thửa đất"} · L₀ ${analyzed.central_meridian_deg}° · Chu vi ${analyzed.geometry.perimeter_m} m`,
          place_type: "PARCEL",
          lat: cLat,
          lng: cLng,
          zoom: 19,
          vn2000_x: cX,
          vn2000_y: cY,
          central_meridian_deg: analyzed.central_meridian_deg,
          planning_alert_level: planRes?.alert_level ?? null,
          planning_land_code: planRes?.primary_zone?.land_use.land_code ?? analyzed.land_code ?? null,
          is_pinned: true,
          note: options?.customNote?.trim() || `Tọa độ Sổ đỏ ${analyzed.geometry.vertex_count} góc ranh`,
        }).catch(() => {});
      }
      return planRes;
    },
    [checkPlanningAt, saveHistorySpot]
  );

  /**
   * Convert a single Sổ đỏ VN-2000 (X, Y) or WGS-84 (Lat, Lng) coordinate with exact Helmert 7-param math,
   * fly the map straight to that exact spot at Z19, inspect address/planning, and pin to History!
   */
  const jumpToSingleCoordinate = useCallback(
    async (params: {
      mode: "VN2000" | "WGS84";
      provinceCode: string;
      centralMeridianDeg?: number;
      zoneWidthDeg?: 3 | 6;
      xOrLat: number;
      yOrLng: number;
      label?: string;
      saveToHistory?: boolean;
    }) => {
      const prov = getProvinceByCode(params.provinceCode);
      const meridian = params.centralMeridianDeg ?? prov.central_meridian_deg;
      const zw = params.zoneWidthDeg ?? prov.zone_width_deg;

      let lat: number;
      let lng: number;
      let vnX: number;
      let vnY: number;

      if (params.mode === "VN2000") {
        let x = params.xOrLat;
        let y = params.yOrLng;
        // Auto-normalize if user accidentally swapped X (Northing ~1M–2.6M) and Y (Easting ~250k–850k)
        if (x < 900_000 && y >= 900_000) {
          [x, y] = [y, x];
        }
        vnX = x;
        vnY = y;
        const res = vn2000ToWgs84Client(x, y, meridian, zw);
        lat = res.lat;
        lng = res.lng;
      } else {
        lat = params.xOrLat;
        lng = params.yOrLng;
        const vn = wgs84ToVn2000Client(lat, lng, meridian, zw);
        vnX = Number(vn.x_northing.toFixed(3));
        vnY = Number(vn.y_easting.toFixed(3));
      }

      const title =
        params.label?.trim() ||
        (params.mode === "VN2000"
          ? `Tọa độ Sổ đỏ · X ${vnX.toFixed(1)} · Y ${vnY.toFixed(1)}`
          : `Tọa độ GPS · ${lat.toFixed(6)}, ${lng.toFixed(6)}`);

      const store = useMapStore.getState();
      store.focusCoordinatePoint({
        lat,
        lng,
        provinceCode: prov.province_code,
        label: title,
        subtitle: `${prov.name_vi} · L₀ ${meridian}° (múi ${zw}°) · WGS-84: ${lat.toFixed(6)}, ${lng.toFixed(6)}`,
        vn2000X: vnX,
        vn2000Y: vnY,
        meridianDeg: meridian,
        zoom: 19,
      });

      const [planRes] = await Promise.all([
        checkPlanningAt(lat, lng, prov.province_code),
        diachinhApi
          .inspectPoint(lat, lng, prov.province_code)
          .then((pt) => useMapStore.getState().setInspectedPoint(pt))
          .catch(() => {}),
      ]);

      if (params.saveToHistory !== false) {
        await saveHistorySpot({
          province_code: prov.province_code,
          province_name: prov.name_vi,
          place_title: title,
          place_subtitle: `VN-2000 (${meridian}°): X ${vnX.toFixed(2)}, Y ${vnY.toFixed(2)}`,
          place_type: "POINT",
          lat,
          lng,
          zoom: 19,
          vn2000_x: vnX,
          vn2000_y: vnY,
          central_meridian_deg: meridian,
          planning_alert_level: planRes?.alert_level ?? null,
          planning_land_code: planRes?.primary_zone?.land_use.land_code ?? null,
          is_pinned: true,
          note: params.label?.trim() || "Tọa độ nhập tay từ Sổ đỏ",
        }).catch(() => {});
      }

      return { lat, lng, vnX, vnY, planRes };
    },
    [checkPlanningAt, saveHistorySpot]
  );

  return {
    checkPlanningAt,
    scanMicroAreaAt,
    saveHistorySpot,
    jumpToAnalyzedParcel,
    jumpToSingleCoordinate,
  };
}
