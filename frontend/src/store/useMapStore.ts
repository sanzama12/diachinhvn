"use client";

import { create } from "zustand";

import { getProvinceByCode } from "@/lib/provinces-34";
import type {
  AnalyzedParcelResult,
  BasemapMode,
  CustomOverlayLayer,
  FastPlanningLookupResult,
  InspectedPointResult,
  LandUseCodeSpec,
  LocatedLocalityResult,
  MicroExploreResponse,
  MicroFootprintItem,
  MicroStreetItem,
  ParcelVertexVN2000,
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
export type InspectorTab = "explore" | "detail" | "planning";

interface MapWorkspaceState {
  activeTab: WorkspaceTab;
  setActiveTab: (tab: WorkspaceTab) => void;

  inspectorTab: InspectorTab;
  setInspectorTab: (tab: InspectorTab) => void;

  selectedProvinceCode: string;
  selectedProvince: ProvinceRecord;
  selectProvince: (code: string) => void;

  selectedDistrict: { code: number; name: string; legacyProvinceName: string } | null;
  setSelectedDistrict: (d: { code: number; name: string; legacyProvinceName: string } | null) => void;

  selectedWardName: string | null;
  setSelectedWardName: (name: string | null) => void;

  locatedLocality: (LocatedLocalityResult & { queryLabel: string }) | null;
  setLocatedLocality: (loc: (LocatedLocalityResult & { queryLabel: string }) | null) => void;

  // Enterprise Micro-Explorer (Live Streets, Alleys & Building/Lot Footprints)
  microExplore: MicroExploreResponse | null;
  setMicroExplore: (data: MicroExploreResponse | null) => void;
  isScanningMicro: boolean;
  setIsScanningMicro: (v: boolean) => void;
  showMicroStreets: boolean;
  setShowMicroStreets: (v: boolean) => void;
  showMicroFootprints: boolean;
  setShowMicroFootprints: (v: boolean) => void;

  selectedStreet: MicroStreetItem | null;
  setSelectedStreet: (st: MicroStreetItem | null) => void;

  selectedFootprint: MicroFootprintItem | null;
  setSelectedFootprint: (fp: MicroFootprintItem | null) => void;

  inspectedPoint: InspectedPointResult | null;
  setInspectedPoint: (pt: InspectedPointResult | null) => void;
  isInspectingPoint: boolean;
  setIsInspectingPoint: (v: boolean) => void;

  // Ultra-Fast RAM O(1) Planning Lookup & 3-Tier Alert State
  fastPlanningResult: FastPlanningLookupResult | null;
  setFastPlanningResult: (res: FastPlanningLookupResult | null) => void;
  isCheckingPlanning: boolean;
  setIsCheckingPlanning: (v: boolean) => void;
  alertBannerDismissed: boolean;
  setAlertBannerDismissed: (v: boolean) => void;

  // Send footprint vertices directly to VN-2000 Digitizer
  digitizerPrefillVertices: ParcelVertexVN2000[] | null;
  sendFootprintToDigitizer: (fp: MicroFootprintItem) => void;
  clearDigitizerPrefill: () => void;

  basemapMode: BasemapMode;
  setBasemapMode: (mode: BasemapMode) => void;

  is3DMode: boolean;
  setIs3DMode: (v: boolean) => void;

  isHdEnhanced: boolean;
  setIsHdEnhanced: (v: boolean) => void;

  showPlanningLayer: boolean;
  setShowPlanningLayer: (v: boolean) => void;
  planningOpacity: number;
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

  mapCenter: { lat: number; lng: number; zoom: number };
  setMapCenter: (c: { lat: number; lng: number; zoom: number }) => void;

  flyToTarget: { lng: number; lat: number; zoom: number; nonce: number } | null;
  triggerFlyTo: (lng: number, lat: number, zoom: number) => void;

  cursor: CursorTelemetry;
  setCursor: (c: CursorTelemetry) => void;
}

const defaultProvince = getProvinceByCode("VN-HN");

export const useMapStore = create<MapWorkspaceState>((set) => ({
  activeTab: "map",
  setActiveTab: (activeTab) => set({ activeTab }),

  inspectorTab: "explore",
  setInspectorTab: (inspectorTab) => set({ inspectorTab, inspectorOpen: true }),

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
      microExplore: null,
      selectedStreet: null,
      selectedFootprint: null,
      inspectedPoint: null,
      fastPlanningResult: null,
      alertBannerDismissed: false,
      mapCenter: { lat: prov.centroid_lat, lng: prov.centroid_lng, zoom: 12 },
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
      inspectorOpen: true,
      mapCenter: locatedLocality
        ? { lat: locatedLocality.lat, lng: locatedLocality.lng, zoom: locatedLocality.recommended_zoom }
        : state.mapCenter,
      flyToTarget: locatedLocality
        ? {
            lng: locatedLocality.lng,
            lat: locatedLocality.lat,
            zoom: locatedLocality.recommended_zoom,
            nonce: Date.now(),
          }
        : state.flyToTarget,
    })),

  microExplore: null,
  setMicroExplore: (microExplore) => set({ microExplore }),
  isScanningMicro: false,
  setIsScanningMicro: (isScanningMicro) => set({ isScanningMicro }),
  showMicroStreets: true,
  setShowMicroStreets: (showMicroStreets) => set({ showMicroStreets }),
  showMicroFootprints: true,
  setShowMicroFootprints: (showMicroFootprints) => set({ showMicroFootprints }),

  selectedStreet: null,
  setSelectedStreet: (selectedStreet) =>
    set((state) => ({
      selectedStreet,
      selectedFootprint: null,
      inspectorTab: selectedStreet ? "detail" : state.inspectorTab,
      inspectorOpen: selectedStreet ? true : state.inspectorOpen,
      flyToTarget: selectedStreet
        ? {
            lng: selectedStreet.center_lng,
            lat: selectedStreet.center_lat,
            zoom: 17,
            nonce: Date.now(),
          }
        : state.flyToTarget,
    })),

  selectedFootprint: null,
  setSelectedFootprint: (selectedFootprint) =>
    set((state) => ({
      selectedFootprint,
      inspectorTab: selectedFootprint ? "detail" : state.inspectorTab,
      inspectorOpen: selectedFootprint ? true : state.inspectorOpen,
      flyToTarget: selectedFootprint
        ? {
            lng: selectedFootprint.polylabel_wgs84[0],
            lat: selectedFootprint.polylabel_wgs84[1],
            zoom: 19,
            nonce: Date.now(),
          }
        : state.flyToTarget,
    })),

  inspectedPoint: null,
  setInspectedPoint: (inspectedPoint) =>
    set((state) => ({
      inspectedPoint,
      inspectorTab: inspectedPoint ? "detail" : state.inspectorTab,
      inspectorOpen: inspectedPoint ? true : state.inspectorOpen,
    })),
  isInspectingPoint: false,
  setIsInspectingPoint: (isInspectingPoint) => set({ isInspectingPoint }),

  fastPlanningResult: null,
  setFastPlanningResult: (fastPlanningResult) =>
    set({
      fastPlanningResult,
      alertBannerDismissed: false,
    }),
  isCheckingPlanning: false,
  setIsCheckingPlanning: (isCheckingPlanning) => set({ isCheckingPlanning }),
  alertBannerDismissed: false,
  setAlertBannerDismissed: (alertBannerDismissed) => set({ alertBannerDismissed }),

  digitizerPrefillVertices: null,
  sendFootprintToDigitizer: (fp) =>
    set({
      digitizerPrefillVertices: fp.vn2000_vertices,
      activeTab: "digitizer",
    }),
  clearDigitizerPrefill: () => set({ digitizerPrefillVertices: null }),

  basemapMode: "hybrid",
  setBasemapMode: (basemapMode) => set({ basemapMode }),

  is3DMode: false,
  setIs3DMode: (is3DMode) => set({ is3DMode }),

  isHdEnhanced: true,
  setIsHdEnhanced: (isHdEnhanced) => set({ isHdEnhanced }),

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
      inspectorTab: activeParcel ? "detail" : state.inspectorTab,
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
  setSelectedLandCode: (selectedLandCode) => set({ selectedLandCode, inspectorOpen: true, inspectorTab: "planning" }),

  inspectorOpen: true,
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),

  measureMode: "none",
  setMeasureMode: (measureMode) => set({ measureMode, measurePoints: [] }),
  measurePoints: [],
  addMeasurePoint: (pt) =>
    set((state) => ({ measurePoints: [...state.measurePoints, pt] })),
  clearMeasurePoints: () => set({ measurePoints: [] }),

  mapCenter: { lat: defaultProvince.centroid_lat, lng: defaultProvince.centroid_lng, zoom: 12 },
  setMapCenter: (mapCenter) => set({ mapCenter }),

  flyToTarget: null,
  triggerFlyTo: (lng, lat, zoom) =>
    set({
      mapCenter: { lat, lng, zoom },
      flyToTarget: { lng, lat, zoom, nonce: Date.now() },
    }),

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
