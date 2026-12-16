"use client";

import { create } from "zustand";

import { getProvinceByCode } from "@/models/province.model";
import {
  latLngToH3Client,
  latLngToQuadkeyClient,
  wgs84ToVn2000Client,
} from "@/controllers/gis-math.controller";
import type {
  AnalyzedParcelResult,
  BasemapMode,
  CustomOverlayLayer,
  FastPlanningLookupResult,
  InspectedPointResult,
  LandUseCodeSpec,
  LegalPrefillContext,
  LocatedLocalityResult,
  LocationHistoryRecord,
  LocationSuggestionItem,
  MicroExploreResponse,
  MicroFootprintItem,
  MicroStreetItem,
  ParcelVertexVN2000,
  ProvinceRecord,
  ViewportPlanningResponse,
  WorkspaceTab,
} from "@/models/domain.model";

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
export type InspectorTab = "explore" | "detail" | "planning" | "history";
export type AdminEraMode = "2025" | "legacy";

interface MapWorkspaceState {
  activeTab: WorkspaceTab;
  setActiveTab: (tab: WorkspaceTab) => void;

  inspectorTab: InspectorTab;
  setInspectorTab: (tab: InspectorTab) => void;

  selectedProvinceCode: string;
  selectedProvince: ProvinceRecord;
  selectProvince: (code: string) => void;

  adminEraMode: AdminEraMode;
  setAdminEraMode: (mode: AdminEraMode) => void;

  activeBoundaryGeoJson: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
  setActiveBoundaryGeoJson: (geom: GeoJSON.Polygon | GeoJSON.MultiPolygon | null) => void;

  selectedDistrict: { code: number; name: string; legacyProvinceName: string } | null;
  setSelectedDistrict: (d: { code: number; name: string; legacyProvinceName: string } | null) => void;

  selectedWardName: string | null;
  setSelectedWardName: (name: string | null) => void;

  locatedLocality: (LocatedLocalityResult & { queryLabel: string }) | null;
  setLocatedLocality: (loc: (LocatedLocalityResult & { queryLabel: string }) | null) => void;
  jumpToSuggestion: (item: LocationSuggestionItem) => void;
  jumpToHistoryItem: (item: LocationHistoryRecord) => void;

  locatingLabel: string | null;
  setLocatingLabel: (label: string | null) => void;

  // Enterprise Micro-Explorer (Live Streets, Alleys & Building/Lot Footprints)
  microExplore: MicroExploreResponse | null;
  setMicroExplore: (data: MicroExploreResponse | null) => void;
  isScanningMicro: boolean;
  setIsScanningMicro: (v: boolean) => void;
  showMicroStreets: boolean;
  setShowMicroStreets: (v: boolean) => void;
  showStreetLabels: boolean;
  setShowStreetLabels: (v: boolean) => void;
  showMicroDetails: boolean;
  setShowMicroDetails: (v: boolean) => void;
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

  // Send inspected lot/street/parcel context straight to Legal Cost & Risk Calculator
  legalPrefill: LegalPrefillContext | null;
  sendContextToLegal: (ctx: LegalPrefillContext) => void;
  clearLegalPrefill: () => void;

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

  showRoadOverlay: boolean;
  setShowRoadOverlay: (v: boolean) => void;

  showPlanningLabels: boolean;
  setShowPlanningLabels: (v: boolean) => void;

  showSentinelCover: boolean;
  setShowSentinelCover: (v: boolean) => void;

  viewportPlanning: ViewportPlanningResponse | null;
  setViewportPlanning: (vp: ViewportPlanningResponse | null) => void;
  isLoadingViewportPlanning: boolean;
  setIsLoadingViewportPlanning: (v: boolean) => void;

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
  focusCoordinatePoint: (params: {
    lat: number;
    lng: number;
    provinceCode: string;
    label: string;
    subtitle?: string;
    vn2000X?: number;
    vn2000Y?: number;
    meridianDeg?: number;
    zoom?: number;
  }) => void;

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

  flyToTarget: {
    lng: number;
    lat: number;
    zoom: number;
    bbox?: [number, number, number, number] | null;
    nonce: number;
  } | null;
  triggerFlyTo: (lng: number, lat: number, zoom: number, bbox?: [number, number, number, number] | null) => void;
}

interface CursorStoreState {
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
      activeBoundaryGeoJson: null,
      microExplore: null,
      selectedStreet: null,
      selectedFootprint: null,
      inspectedPoint: null,
      fastPlanningResult: null,
      viewportPlanning: null,
      alertBannerDismissed: false,
      mapCenter: { lat: prov.centroid_lat, lng: prov.centroid_lng, zoom: 11 },
      flyToTarget: {
        lng: prov.centroid_lng,
        lat: prov.centroid_lat,
        zoom: 11,
        bbox: prov.bbox,
        nonce: Date.now(),
      },
    });
  },

  adminEraMode: "2025",
  setAdminEraMode: (adminEraMode) =>
    set({
      adminEraMode,
      selectedDistrict: null,
      selectedWardName: null,
    }),

  activeBoundaryGeoJson: null,
  setActiveBoundaryGeoJson: (activeBoundaryGeoJson) => set({ activeBoundaryGeoJson }),

  selectedDistrict: null,
  setSelectedDistrict: (selectedDistrict) => set({ selectedDistrict, selectedWardName: null }),

  selectedWardName: null,
  setSelectedWardName: (selectedWardName) => set({ selectedWardName }),

  locatedLocality: null,
  setLocatedLocality: (locatedLocality) =>
    set((state) => {
      const nextProv =
        locatedLocality?.resolved_province_code &&
        locatedLocality.resolved_province_code !== state.selectedProvinceCode
          ? getProvinceByCode(locatedLocality.resolved_province_code)
          : state.selectedProvince;
      return {
        selectedProvinceCode: nextProv.province_code,
        selectedProvince: nextProv,
        locatedLocality,
        activeBoundaryGeoJson: locatedLocality?.boundary_geojson ?? state.activeBoundaryGeoJson,
        // Clear stale clicked pins so the Cabin focus pin ALWAYS moves to the newly chosen location!
        inspectedPoint: locatedLocality ? null : state.inspectedPoint,
        selectedStreet: locatedLocality ? null : state.selectedStreet,
        selectedFootprint: locatedLocality ? null : state.selectedFootprint,
        inspectorOpen: true,
        mapCenter: locatedLocality
          ? { lat: locatedLocality.lat, lng: locatedLocality.lng, zoom: locatedLocality.recommended_zoom }
          : state.mapCenter,
        flyToTarget: locatedLocality
          ? {
              lng: locatedLocality.lng,
              lat: locatedLocality.lat,
              zoom: locatedLocality.recommended_zoom,
              bbox: locatedLocality.bbox,
              nonce: Date.now(),
            }
          : state.flyToTarget,
      };
    }),

  jumpToSuggestion: (item) =>
    set((state) => {
      const prov = getProvinceByCode(item.province_code);
      const vn = wgs84ToVn2000Client(item.lat, item.lng, prov.central_meridian_deg, prov.zone_width_deg);
      const changedProv = prov.province_code !== state.selectedProvinceCode;
      return {
        activeTab: "map",
        selectedProvinceCode: prov.province_code,
        selectedProvince: prov,
        selectedDistrict: changedProv ? null : state.selectedDistrict,
        selectedWardName: changedProv ? null : state.selectedWardName,
        activeBoundaryGeoJson: null,
        inspectedPoint: null,
        selectedStreet: null,
        selectedFootprint: null,
        locatedLocality: {
          found: true,
          queryLabel: item.title,
          display_name: item.subtitle,
          place_type: item.category,
          lat: item.lat,
          lng: item.lng,
          bbox: item.bbox,
          boundary_geojson: null,
          recommended_zoom: item.recommended_zoom,
          resolved_province_code: prov.province_code,
          resolved_province_name: prov.name_vi,
          vn2000: {
            x_northing: Number(vn.x_northing.toFixed(3)),
            y_easting: Number(vn.y_easting.toFixed(3)),
            central_meridian_deg: prov.central_meridian_deg,
          },
          spatial_index: {
            quadkey_l16: latLngToQuadkeyClient(item.lat, item.lng, 16),
            h3_res8: latLngToH3Client(item.lat, item.lng, 8),
          },
          source: item.source,
        },
        inspectorOpen: true,
        mapCenter: { lat: item.lat, lng: item.lng, zoom: item.recommended_zoom },
        flyToTarget: {
          lng: item.lng,
          lat: item.lat,
          zoom: item.recommended_zoom,
          bbox: item.bbox,
          nonce: Date.now(),
        },
      };
    }),

  jumpToHistoryItem: (item) =>
    set((state) => {
      const prov = getProvinceByCode(item.province_code);
      const vn = wgs84ToVn2000Client(item.lat, item.lng, prov.central_meridian_deg, prov.zone_width_deg);
      const changedProv = prov.province_code !== state.selectedProvinceCode;
      return {
        activeTab: "map",
        selectedProvinceCode: prov.province_code,
        selectedProvince: prov,
        selectedDistrict: changedProv ? null : state.selectedDistrict,
        selectedWardName: changedProv ? null : state.selectedWardName,
        activeBoundaryGeoJson: item.boundary_geojson ?? null,
        inspectedPoint: null,
        selectedStreet: null,
        selectedFootprint: null,
        locatedLocality: {
          found: true,
          queryLabel: item.place_title,
          display_name: item.place_subtitle || item.place_title,
          place_type: item.place_type,
          lat: item.lat,
          lng: item.lng,
          bbox: item.bbox,
          boundary_geojson: item.boundary_geojson ?? null,
          recommended_zoom: item.zoom,
          resolved_province_code: prov.province_code,
          resolved_province_name: prov.name_vi,
          vn2000: {
            x_northing: item.vn2000_x ?? Number(vn.x_northing.toFixed(3)),
            y_easting: item.vn2000_y ?? Number(vn.y_easting.toFixed(3)),
            central_meridian_deg: item.central_meridian_deg ?? prov.central_meridian_deg,
          },
          spatial_index: {
            quadkey_l16: latLngToQuadkeyClient(item.lat, item.lng, 16),
            h3_res8: latLngToH3Client(item.lat, item.lng, 8),
          },
          source: "Lịch sử đã lưu DiaChinhVN Pro",
        },
        mapCenter: { lat: item.lat, lng: item.lng, zoom: item.zoom },
        flyToTarget: {
          lng: item.lng,
          lat: item.lat,
          zoom: item.zoom,
          bbox: item.bbox,
          nonce: Date.now(),
        },
      };
    }),

  locatingLabel: null,
  setLocatingLabel: (locatingLabel) => set({ locatingLabel }),

  microExplore: null,
  setMicroExplore: (microExplore) => set({ microExplore }),
  isScanningMicro: false,
  setIsScanningMicro: (isScanningMicro) => set({ isScanningMicro }),
  showMicroStreets: true,
  setShowMicroStreets: (showMicroStreets) => set({ showMicroStreets }),
  showStreetLabels: true,
  setShowStreetLabels: (showStreetLabels) => set({ showStreetLabels }),
  showMicroDetails: true,
  setShowMicroDetails: (showMicroDetails) => set({ showMicroDetails }),
  showMicroFootprints: true,
  setShowMicroFootprints: (showMicroFootprints) => set({ showMicroFootprints }),

  selectedStreet: null,
  setSelectedStreet: (selectedStreet) =>
    set((state) => ({
      selectedStreet,
      selectedFootprint: null,
      inspectedPoint: selectedStreet ? null : state.inspectedPoint,
      inspectorTab: selectedStreet ? "detail" : state.inspectorTab,
      inspectorOpen: selectedStreet ? true : state.inspectorOpen,
      mapCenter: selectedStreet
        ? { lat: selectedStreet.center_lat, lng: selectedStreet.center_lng, zoom: 17 }
        : state.mapCenter,
      flyToTarget: selectedStreet
        ? {
            lng: selectedStreet.center_lng,
            lat: selectedStreet.center_lat,
            zoom: 17.5,
            bbox: selectedStreet.bbox ?? null,
            nonce: Date.now(),
          }
        : state.flyToTarget,
    })),

  selectedFootprint: null,
  setSelectedFootprint: (selectedFootprint) =>
    set((state) => ({
      selectedFootprint,
      inspectedPoint: selectedFootprint ? null : state.inspectedPoint,
      inspectorTab: selectedFootprint ? "detail" : state.inspectorTab,
      inspectorOpen: selectedFootprint ? true : state.inspectorOpen,
      mapCenter: selectedFootprint
        ? { lat: selectedFootprint.polylabel_wgs84[1], lng: selectedFootprint.polylabel_wgs84[0], zoom: 19 }
        : state.mapCenter,
      flyToTarget: selectedFootprint
        ? {
            lng: selectedFootprint.polylabel_wgs84[0],
            lat: selectedFootprint.polylabel_wgs84[1],
            zoom: 19,
            bbox: null,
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

  legalPrefill: null,
  sendContextToLegal: (ctx) =>
    set({
      legalPrefill: ctx,
      activeTab: "legal",
    }),
  clearLegalPrefill: () => set({ legalPrefill: null }),

  basemapMode: "hybrid",
  setBasemapMode: (basemapMode) => set({ basemapMode }),

  is3DMode: false,
  setIs3DMode: (is3DMode) => set({ is3DMode }),

  isHdEnhanced: true,
  setIsHdEnhanced: (isHdEnhanced) => set({ isHdEnhanced }),

  showPlanningLayer: true,
  setShowPlanningLayer: (showPlanningLayer) => set({ showPlanningLayer }),
  planningOpacity: 74,
  setPlanningOpacity: (planningOpacity) => set({ planningOpacity }),

  showRoadOverlay: true,
  setShowRoadOverlay: (showRoadOverlay) => set({ showRoadOverlay }),

  showPlanningLabels: true,
  setShowPlanningLabels: (showPlanningLabels) => set({ showPlanningLabels }),

  showSentinelCover: false,
  setShowSentinelCover: (showSentinelCover) => set({ showSentinelCover }),

  viewportPlanning: null,
  setViewportPlanning: (viewportPlanning) => set({ viewportPlanning }),
  isLoadingViewportPlanning: false,
  setIsLoadingViewportPlanning: (isLoadingViewportPlanning) => set({ isLoadingViewportPlanning }),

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
    set((state) => {
      if (!activeParcel) {
        return { activeParcel: null };
      }
      const prov = getProvinceByCode(activeParcel.province_code);
      const ring = activeParcel.geometry.wgs84_ring || [];
      let bbox: [number, number, number, number] | null = null;
      if (ring.length >= 3) {
        const lngs = ring.map((p) => p[0]);
        const lats = ring.map((p) => p[1]);
        const pad = 0.00028; // ~30m margin so parcel fills the screen crisply at Z19–Z20
        bbox = [
          Math.min(...lngs) - pad,
          Math.min(...lats) - pad,
          Math.max(...lngs) + pad,
          Math.max(...lats) + pad,
        ];
      }
      const cLat = activeParcel.geometry.centroid_wgs84.lat;
      const cLng = activeParcel.geometry.centroid_wgs84.lng;
      return {
        selectedProvinceCode: prov.province_code,
        selectedProvince: prov,
        activeParcel,
        showParcelLayer: true,
        // Clear competing selections so the exact Sổ đỏ parcel takes full spotlight on the map!
        selectedStreet: null,
        selectedFootprint: null,
        inspectedPoint: null,
        locatedLocality: null,
        inspectorTab: "detail",
        inspectorOpen: true,
        mapCenter: { lat: cLat, lng: cLng, zoom: 19 },
        flyToTarget: {
          lng: cLng,
          lat: cLat,
          zoom: 19.5,
          bbox,
          nonce: Date.now(),
        },
      };
    }),

  focusCoordinatePoint: ({ lat, lng, provinceCode, label, subtitle, vn2000X, vn2000Y, meridianDeg, zoom = 19 }) =>
    set(() => {
      const prov = getProvinceByCode(provinceCode);
      const effMeridian = meridianDeg ?? prov.central_meridian_deg;
      const computedVn = wgs84ToVn2000Client(lat, lng, effMeridian, prov.zone_width_deg);
      const finalX = vn2000X ?? Number(computedVn.x_northing.toFixed(3));
      const finalY = vn2000Y ?? Number(computedVn.y_easting.toFixed(3));
      return {
        activeTab: "map",
        selectedProvinceCode: prov.province_code,
        selectedProvince: prov,
        activeParcel: null,
        selectedStreet: null,
        selectedFootprint: null,
        inspectedPoint: null,
        activeBoundaryGeoJson: null,
        locatedLocality: {
          found: true,
          queryLabel: label,
          display_name: subtitle || `Tọa độ Sổ đỏ · VN-2000 (${effMeridian}°): X ${finalX.toFixed(2)}, Y ${finalY.toFixed(2)}`,
          place_type: "PARCEL",
          lat: Number(lat.toFixed(7)),
          lng: Number(lng.toFixed(7)),
          bbox: null,
          boundary_geojson: null,
          recommended_zoom: zoom,
          resolved_province_code: prov.province_code,
          resolved_province_name: prov.name_vi,
          vn2000: {
            x_northing: finalX,
            y_easting: finalY,
            central_meridian_deg: effMeridian,
          },
          spatial_index: {
            quadkey_l16: latLngToQuadkeyClient(lat, lng, 16),
            h3_res8: latLngToH3Client(lat, lng, 8),
          },
          source: "Tọa độ Sổ đỏ VN-2000 / WGS-84 (Helmert 7 tham số)",
        },
        inspectorTab: "detail",
        inspectorOpen: true,
        mapCenter: { lat, lng, zoom },
        flyToTarget: {
          lng,
          lat,
          zoom,
          bbox: null,
          nonce: Date.now(),
        },
      };
    }),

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
  triggerFlyTo: (lng, lat, zoom, bbox = null) =>
    set({
      mapCenter: { lat, lng, zoom },
      flyToTarget: { lng, lat, zoom, bbox, nonce: Date.now() },
    }),
}));

/**
 * Isolated high-frequency cursor telemetry store.
 * Keeping mousemove coordinates OUT of `useMapStore` prevents 60-144Hz React re-renders
 * across AppShell, TopCommandBar, ParcelInspector, FloatingControls, and DiaChinhMap!
 */
export const useCursorStore = create<CursorStoreState>((set) => ({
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
