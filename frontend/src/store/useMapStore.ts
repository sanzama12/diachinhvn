"use client";

import { create } from "zustand";

import { getProvinceByCode } from "@/lib/provinces-34";
import type {
  AnalyzedParcelResult,
  BasemapMode,
  CustomOverlayLayer,
  LandUseCodeSpec,
  LocatedLocalityResult,
  ProvinceRecord,
  WorkspaceTab,
} from "@/types/domain";

export interface CursorTelemetry {
  lat: number;
  lng: number;
  vn2000X: number;
  vn2000Y: number;
  quadkey: string;
  h3Index: string;
  zoom: number;
}

export type MeasureMode = "none" | "distance" | "area";

interface MapWorkspaceState {
  activeTab: WorkspaceTab;
  setActiveTab: (tab: WorkspaceTab) => void;

  selectedProvinceCode: string;
  selectedProvince: ProvinceRecord;
  selectProvince: (code: string) => void;

  selectedDistrict: { code: number; name: string; legacyProvinceName: string } | null;
  setSelectedDistrict: (d: { code: number; name: string; legacyProvinceName: string } | null) => void;

  selectedWardName: string | null;
  setSelectedWardName: (name: string | null) => void;

  locatedLocality: (LocatedLocalityResult & { queryLabel: string }) | null;
  setLocatedLocality: (loc: (LocatedLocalityResult & { queryLabel: string }) | null) => void;

  basemapMode: BasemapMode;
  setBasemapMode: (mode: BasemapMode) => void;

  showPlanningLayer: boolean;
  setShowPlanningLayer: (v: boolean) => void;
  planningOpacity: number; // 0..100
  setPlanningOpacity: (v: number) => void;

  showParcelLayer: boolean;
  setShowParcelLayer: (v: boolean) => void;

  showHeatmapLayer: boolean;
  setShowHeatmapLayer: (v: boolean) => void;

  customOverlays: CustomOverlayLayer[];
  addCustomOverlay: (layer: CustomOverlayLayer) => void;
  toggleCustomOverlay: (id: string) => void;
  removeCustomOverlay: (id: string) => void;

  activeParcel: AnalyzedParcelResult | null;
  setActiveParcel: (parcel: AnalyzedParcelResult | null) => void;

  selectedLandCode: LandUseCodeSpec | null;
  setSelectedLandCode: (spec: LandUseCodeSpec | null) => void;

  inspectorOpen: boolean;
  setInspectorOpen: (open: boolean) => void;

  measureMode: MeasureMode;
  setMeasureMode: (mode: MeasureMode) => void;
  measurePoints: [number, number][];
  addMeasurePoint: (pt: [number, number]) => void;
  clearMeasurePoints: () => void;

  flyToTarget: { lng: number; lat: number; zoom: number; nonce: number } | null;
  triggerFlyTo: (lng: number, lat: number, zoom: number) => void;

  cursor: CursorTelemetry;
  setCursor: (c: CursorTelemetry) => void;
}

const defaultProvince = getProvinceByCode("VN-HN");

export const useMapStore = create<MapWorkspaceState>((set) => ({
  activeTab: "map",
  setActiveTab: (activeTab) => set({ activeTab }),

  selectedProvinceCode: defaultProvince.province_code,
  selectedProvince: defaultProvince,
  selectProvince: (code) => {
    const prov = getProvinceByCode(code);
    set({
      selectedProvinceCode: prov.province_code,
      selectedProvince: prov,
      selectedDistrict: null,
      selectedWardName: null,
      locatedLocality: null,
      flyToTarget: { lng: prov.centroid_lng, lat: prov.centroid_lat, zoom: 12, nonce: Date.now() },
    });
  },

  selectedDistrict: null,
  setSelectedDistrict: (selectedDistrict) => set({ selectedDistrict, selectedWardName: null }),

  selectedWardName: null,
  setSelectedWardName: (selectedWardName) => set({ selectedWardName }),

  locatedLocality: null,
  setLocatedLocality: (locatedLocality) =>
    set((state) => ({
      locatedLocality,
      inspectorOpen: locatedLocality ? true : state.inspectorOpen,
      flyToTarget: locatedLocality
        ? {
            lng: locatedLocality.lng,
            lat: locatedLocality.lat,
            zoom: locatedLocality.recommended_zoom,
            nonce: Date.now(),
          }
        : state.flyToTarget,
    })),

  basemapMode: "hybrid",
  setBasemapMode: (basemapMode) => set({ basemapMode }),

  showPlanningLayer: true,
  setShowPlanningLayer: (showPlanningLayer) => set({ showPlanningLayer }),
  planningOpacity: 65,
  setPlanningOpacity: (planningOpacity) => set({ planningOpacity }),

  showParcelLayer: true,
  setShowParcelLayer: (showParcelLayer) => set({ showParcelLayer }),

  showHeatmapLayer: false,
  setShowHeatmapLayer: (showHeatmapLayer) => set({ showHeatmapLayer }),

  customOverlays: [],
  addCustomOverlay: (layer) =>
    set((state) => ({ customOverlays: [layer, ...state.customOverlays] })),
  toggleCustomOverlay: (id) =>
    set((state) => ({
      customOverlays: state.customOverlays.map((l) =>
        l.id === id ? { ...l, visible: !l.visible } : l
      ),
    })),
  removeCustomOverlay: (id) =>
    set((state) => ({
      customOverlays: state.customOverlays.filter((l) => l.id !== id),
    })),

  activeParcel: null,
  setActiveParcel: (activeParcel) =>
    set((state) => ({
      activeParcel,
      inspectorOpen: activeParcel ? true : state.inspectorOpen,
      flyToTarget: activeParcel
        ? {
            lng: activeParcel.geometry.centroid_wgs84.lng,
            lat: activeParcel.geometry.centroid_wgs84.lat,
            zoom: 18,
            nonce: Date.now(),
          }
        : state.flyToTarget,
    })),

  selectedLandCode: null,
  setSelectedLandCode: (selectedLandCode) => set({ selectedLandCode, inspectorOpen: true }),

  inspectorOpen: true,
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),

  measureMode: "none",
  setMeasureMode: (measureMode) => set({ measureMode, measurePoints: [] }),
  measurePoints: [],
  addMeasurePoint: (pt) =>
    set((state) => ({ measurePoints: [...state.measurePoints, pt] })),
  clearMeasurePoints: () => set({ measurePoints: [] }),

  flyToTarget: null,
  triggerFlyTo: (lng, lat, zoom) => set({ flyToTarget: { lng, lat, zoom, nonce: Date.now() } }),

  cursor: {
    lat: defaultProvince.centroid_lat,
    lng: defaultProvince.centroid_lng,
    vn2000X: 2326348.12,
    vn2000Y: 588591.45,
    quadkey: "1322301132100231",
    h3Index: "88a5a4e91c7ffff",
    zoom: 12,
  },
  setCursor: (cursor) => set({ cursor }),
}));
