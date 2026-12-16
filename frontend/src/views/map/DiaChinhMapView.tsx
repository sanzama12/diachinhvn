"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import maplibregl from "maplibre-gl";

import { diachinhApi } from "@/controllers/api.controller";
import { PlanningAlertHUD } from "@/views/map/PlanningAlertHUDView";
import {
  computeSphericalPolygonAreaSqm,
  haversineDistanceMeters,
  latLngToH3Client,
  latLngToQuadkeyClient,
  wgs84ToVn2000Client,
} from "@/controllers/gis-math.controller";
import { useAuthStore } from "@/models/auth.store";
import { useCursorStore, useMapStore } from "@/models/map.store";
import type {
  BasemapMode,
  HeatIndexMetricRecord,
  MicroFootprintItem,
  MicroStreetItem,
  ZoningPolygonRecord,
} from "@/models/domain.model";

/**
 * High-DPI Retina 2x (512px mapped into 256px CSS = 4x pixel density) multi-shard tile URLs
 * + Esri World Imagery Clarity (Maxar/Airbus cloud-free high-res surveying archive).
 */
function getBasemapConfig(mode: BasemapMode): { tiles: string[]; maxzoom: number; attribution: string } {
  const googleKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_TILE_KEY;
  if (googleKey && mode !== "clarity") {
    const mapType = mode === "satellite" ? "satellite" : mode === "hybrid" ? "hybrid" : "roadmap";
    return {
      tiles: [`https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?key=${googleKey}&mapType=${mapType}&highDpi=true`],
      maxzoom: 22,
      attribution: "© Google Maps Tile API Retina · DiaChinhVN Pro",
    };
  }
  if (mode === "clarity") {
    return {
      tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
      maxzoom: 19,
      attribution: "© Esri World Imagery Latest 2026 (Maxar Vivid) · DiaChinhVN Pro",
    };
  }
  if (mode === "satellite" || mode === "hybrid") {
    // In `hybrid` mode, render pure 2x Retina Satellite BELOW planning polygons
    // and float Google Transparent Roads & Street Labels 2x (`lyrs=h&scale=2&hl=vi`) ABOVE planning!
    return {
      tiles: [
        "https://mt0.google.com/vt/lyrs=s&scale=2&hl=vi&x={x}&y={y}&z={z}",
        "https://mt1.google.com/vt/lyrs=s&scale=2&hl=vi&x={x}&y={y}&z={z}",
        "https://mt2.google.com/vt/lyrs=s&scale=2&hl=vi&x={x}&y={y}&z={z}",
        "https://mt3.google.com/vt/lyrs=s&scale=2&hl=vi&x={x}&y={y}&z={z}",
      ],
      maxzoom: 21,
      attribution:
        mode === "hybrid"
          ? "© Google Satellite + Roads 2x Retina · DiaChinhVN Pro"
          : "© Google Satellite 2026 2x Retina · DiaChinhVN Pro",
    };
  }
  return {
    tiles: [
      "https://mt0.google.com/vt/lyrs=m&scale=2&hl=vi&x={x}&y={y}&z={z}",
      "https://mt1.google.com/vt/lyrs=m&scale=2&hl=vi&x={x}&y={y}&z={z}",
      "https://mt2.google.com/vt/lyrs=m&scale=2&hl=vi&x={x}&y={y}&z={z}",
      "https://mt3.google.com/vt/lyrs=m&scale=2&hl=vi&x={x}&y={y}&z={z}",
    ],
    maxzoom: 21,
    attribution: "© Google Maps Đường đi Chuẩn 2x Retina · DiaChinhVN Pro",
  };
}

const EMPTY_FC: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

/**
 * Isolated memoized bottom telemetry pill.
 * Subscribes exclusively to `useCursorStore` so moving the mouse over the map
 * NEVER re-renders the heavy WebGL map container or sibling workspace views.
 */
const MapTelemetryPill = React.memo(function MapTelemetryPill() {
  const cursor = useCursorStore((s) => s.cursor);
  const centralMeridian = useMapStore((s) => s.selectedProvince.central_meridian_deg);
  const is3DMode = useMapStore((s) => s.is3DMode);

  const lodLabel =
    cursor.zoom <= 10
      ? "LOD1 · Tỉnh (Z5–10)"
      : cursor.zoom <= 14
        ? "LOD2 · Phường/QH (Z11–14)"
        : cursor.zoom <= 17
          ? "LOD3 · Đường & Hẻm (Z15–17)"
          : "LOD4 · Từng Thửa (Z18–22)";

  return (
    <div className="pointer-events-none hidden lg:flex absolute bottom-3 left-1/2 -translate-x-1/2 z-20 items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-white/95 backdrop-blur-md border-[1.5px] border-[#0D2542] shadow-[0_2px_0_rgba(13,37,66,0.16)] text-[11px] text-[#0D2542] tabular-data font-mono whitespace-nowrap">
      <span className="font-sans font-extrabold text-[#0D2542] px-2 py-0.5 rounded-full bg-[#FFF6BC] border border-[#0D2542]/40">
        {lodLabel}
      </span>
      {is3DMode && (
        <span className="font-sans font-extrabold text-white px-2 py-0.5 rounded-full bg-[#0D2542]">
          3D DEM
        </span>
      )}
      <span>
        <strong className="text-[#415D78]">VN-2000 ({centralMeridian}°):</strong> X{" "}
        {cursor.vn2000X.toFixed(1)} · Y {cursor.vn2000Y.toFixed(1)}
      </span>
      <span className="text-[#B8DCF4]">|</span>
      <span>
        <strong className="text-[#415D78]">WGS-84:</strong> {cursor.lat.toFixed(5)}, {cursor.lng.toFixed(5)}
      </span>
    </div>
  );
});

interface DiaChinhMapProps {
  zoningPolygons?: ZoningPolygonRecord[];
  heatMetrics?: HeatIndexMetricRecord[];
}

export function DiaChinhMap({ zoningPolygons = [], heatMetrics = [] }: DiaChinhMapProps) {
  const qc = useQueryClient();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const zoneLabelMarkersRef = useRef<maplibregl.Marker[]>([]);
  const streetLookupRef = useRef<Map<string, MicroStreetItem>>(new Map());
  const footprintLookupRef = useRef<Map<string, MicroFootprintItem>>(new Map());
  const vpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vpSeqRef = useRef(0);
  const microSeqRef = useRef(0);
  const lastAutoMicroCenterRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastVpCenterRef = useRef<{ lat: number; lng: number; prov: string } | null>(null);
  const lastCursorEmitMsRef = useRef(0);

  const hasPermission = useAuthStore((s) => s.hasPermission);
  const {
    selectedProvince,
    activeBoundaryGeoJson,
    basemapMode,
    is3DMode,
    isHdEnhanced,
    showPlanningLayer,
    planningOpacity,
    showRoadOverlay,
    showPlanningLabels,
    showSentinelCover,
    viewportPlanning,
    setViewportPlanning,
    setIsLoadingViewportPlanning,
    showParcelLayer,
    showMicroStreets,
    showStreetLabels,
    showMicroDetails,
    showMicroFootprints,
    showHeatmapLayer,
    customOverlays,
    microExplore,
    setMicroExplore,
    setIsScanningMicro,
    selectedStreet,
    setSelectedStreet,
    selectedFootprint,
    setSelectedFootprint,
    inspectedPoint,
    setInspectedPoint,
    setIsInspectingPoint,
    fastPlanningResult,
    setFastPlanningResult,
    setIsCheckingPlanning,
    activeParcel,
    locatedLocality,
    locatingLabel,
    measureMode,
    measurePoints,
    addMeasurePoint,
    setMapCenter,
    flyToTarget,
  } = useMapStore();

  const canSeePlanning = hasPermission("perm_planning_map");
  const canSeeHeat = hasPermission("perm_heat_index");

  const measureStats = useMemo(() => {
    if (measurePoints.length < 2) return null;
    let totalDistance = 0;
    for (let i = 0; i < measurePoints.length - 1; i++) {
      totalDistance += haversineDistanceMeters(
        measurePoints[i][1],
        measurePoints[i][0],
        measurePoints[i + 1][1],
        measurePoints[i + 1][0]
      );
    }
    const areaSqm =
      measureMode === "area" && measurePoints.length >= 3 ? computeSphericalPolygonAreaSqm(measurePoints) : 0;
    return { totalDistance, areaSqm };
  }, [measureMode, measurePoints]);

  // 1. Initialize Ultra-HD Retina + 3D Terrain-Ready Native MapLibre GL v5 Map
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const bm = getBasemapConfig(basemapMode);
    const nativeDpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2.5) : 2;

    const map = new maplibregl.Map({
      container: containerRef.current,
      interactive: true,
      dragPan: true,
      scrollZoom: true,
      boxZoom: true,
      dragRotate: true,
      touchZoomRotate: true,
      doubleClickZoom: true,
      keyboard: true,
      maxPitch: 75,
      fadeDuration: 120,
      pixelRatio: nativeDpr,
      canvasContextAttributes: {
        antialias: true,
        powerPreference: "high-performance",
      },
      style: {
        version: 8,
        // Verified full Vietnamese diacritics (0-255, 256-511, 7680-7935) WebGL SDF font glyphs
        glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
        sky: {
          "sky-color": "#A9D9FA",
          "sky-horizon-blend": 0.45,
          "horizon-color": "#EFF8FF",
          "horizon-fog-blend": 0.55,
          "fog-color": "#E7F5FE",
          "fog-ground-blend": 0.35,
        },
        light: {
          anchor: "viewport",
          color: "#FFFFFF",
          intensity: 0.55,
          position: [1.4, 180, 48],
        },
        sources: {
          "basemap-raster": {
            type: "raster",
            tiles: bm.tiles,
            tileSize: 256,
            maxzoom: bm.maxzoom,
            attribution: bm.attribution,
          },
          // Global AWS Mapzen Terrarium 3D Elevation DEM (free, fast, works across all 34 VN provinces!)
          "terrain-dem": {
            type: "raster-dem",
            tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
            encoding: "terrarium",
            tileSize: 256,
            maxzoom: 15,
          },
          "zoning-src": { type: "geojson", data: EMPTY_FC },
          "viewport-zoning-src": { type: "geojson", data: EMPTY_FC },
          "multi-zoning-src": { type: "geojson", data: EMPTY_FC },
          "matched-zone-src": { type: "geojson", data: EMPTY_FC },
          "admin-boundary-src": { type: "geojson", data: EMPTY_FC },
          // Razor-sharp Google Transparent Roads, Alleys & Vietnamese Street Labels (2x Retina)
          // Rendered ABOVE planning fills so roads stay 100% readable even at 80% planning opacity!
          "road-labels-src": {
            type: "raster",
            tiles: [
              "https://mt0.google.com/vt/lyrs=h&scale=2&hl=vi&x={x}&y={y}&z={z}",
              "https://mt1.google.com/vt/lyrs=h&scale=2&hl=vi&x={x}&y={y}&z={z}",
              "https://mt2.google.com/vt/lyrs=h&scale=2&hl=vi&x={x}&y={y}&z={z}",
              "https://mt3.google.com/vt/lyrs=h&scale=2&hl=vi&x={x}&y={y}&z={z}",
            ],
            tileSize: 256,
            maxzoom: 21,
          },
          "sentinel-landcover-src": {
            type: "raster",
            tiles: [
              "https://ic.imagery1.arcgis.com/arcgis/rest/services/Sentinel2_10m_LandCover/ImageServer/exportImage?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&f=image",
            ],
            tileSize: 256,
            maxzoom: 17,
            attribution: "© Esri / Microsoft Sentinel-2 10m Land Cover",
          },
          "heat-src": { type: "geojson", data: EMPTY_FC },
          "streets-src": { type: "geojson", data: EMPTY_FC },
          "selected-street-src": { type: "geojson", data: EMPTY_FC },
          "selected-street-intersections-src": { type: "geojson", data: EMPTY_FC },
          "selected-street-endpoints-src": { type: "geojson", data: EMPTY_FC },
          "address-nodes-src": { type: "geojson", data: EMPTY_FC },
          "pois-src": { type: "geojson", data: EMPTY_FC },
          "footprints-src": { type: "geojson", data: EMPTY_FC },
          "selected-footprint-src": { type: "geojson", data: EMPTY_FC },
          "selected-lot-frontage-src": { type: "geojson", data: EMPTY_FC },
          "selected-lot-connector-src": { type: "geojson", data: EMPTY_FC },
          "parcel-src": { type: "geojson", data: EMPTY_FC },
          "parcel-corners-src": { type: "geojson", data: EMPTY_FC },
          "focus-pin-src": { type: "geojson", data: EMPTY_FC },
          "measure-poly-src": { type: "geojson", data: EMPTY_FC },
          "measure-line-src": { type: "geojson", data: EMPTY_FC },
          "measure-pts-src": { type: "geojson", data: EMPTY_FC },
        },
        layers: [
          {
            id: "basemap-layer",
            type: "raster",
            source: "basemap-raster",
            minzoom: 0,
            maxzoom: 22,
            paint: {
              "raster-resampling": "linear",
              "raster-contrast": 0.1,
              "raster-saturation": 0.14,
              "raster-brightness-min": 0.02,
            },
          },
          // Subtle 3D Relief Hillshade (visible in 3D mode to accentuate Đà Lạt, Sơn Trà, Tây Bắc slopes!)
          {
            id: "terrain-hillshade",
            type: "hillshade",
            source: "terrain-dem",
            layout: { visibility: "none" },
            paint: {
              "hillshade-shadow-color": "#0D2542",
              "hillshade-highlight-color": "#FFFFFF",
              "hillshade-accent-color": "#52A4E0",
              "hillshade-exaggeration": 0.35,
            },
          },
          // Nationwide 34-Province Esri Sentinel-2 10m Land Cover Overlay (toggleable)
          {
            id: "sentinel-landcover-layer",
            type: "raster",
            source: "sentinel-landcover-src",
            layout: { visibility: "none" },
            paint: { "raster-opacity": 0.55 },
          },
          // Official Zoning Polygons
          {
            id: "zoning-fill",
            type: "fill",
            source: "zoning-src",
            paint: {
              "fill-color": ["coalesce", ["get", "hex_color"], "#6CB7EC"],
              "fill-opacity": 0.58,
            },
          },
          {
            id: "zoning-line",
            type: "line",
            source: "zoning-src",
            paint: { "line-color": "#0D2542", "line-width": 1.8, "line-opacity": 0.9 },
          },
          // Auto-Loaded Viewport Thông tư 08/2024 Planning Blocks (Crystal Clear Borders!)
          {
            id: "viewport-zoning-fill",
            type: "fill",
            source: "viewport-zoning-src",
            paint: {
              "fill-color": ["coalesce", ["get", "hex_color"], "#FFA0FF"],
              "fill-opacity": 0.46,
            },
          },
          {
            id: "viewport-zoning-line",
            type: "line",
            source: "viewport-zoning-src",
            paint: { "line-color": "#0D2542", "line-width": 1.6, "line-opacity": 0.82 },
          },
          // Live Multi-Source Surrounding Vector Land-Use Zones (TT 08/2024 colors across all 34 provinces!)
          {
            id: "multi-zoning-fill",
            type: "fill",
            source: "multi-zoning-src",
            paint: {
              "fill-color": ["coalesce", ["get", "hex_color"], "#6CB7EC"],
              "fill-opacity": 0.42,
            },
          },
          {
            id: "multi-zoning-line",
            type: "line",
            source: "multi-zoning-src",
            paint: { "line-color": "#0D2542", "line-width": 1.2, "line-opacity": 0.7 },
          },
          // Highlighted Active Matched Planning Zone (Official HCM STNMT GeoServer MultiPolygon or Enclosing OSM Zone!)
          {
            id: "matched-zone-fill",
            type: "fill",
            source: "matched-zone-src",
            paint: {
              "fill-color": ["coalesce", ["get", "hex_color"], "#FFA0FF"],
              "fill-opacity": 0.6,
            },
          },
          {
            id: "matched-zone-casing",
            type: "line",
            source: "matched-zone-src",
            paint: { "line-color": "#FFFFFF", "line-width": 5, "line-opacity": 0.92 },
          },
          {
            id: "matched-zone-line",
            type: "line",
            source: "matched-zone-src",
            paint: { "line-color": "#0D2542", "line-width": 2.8, "line-opacity": 1 },
          },
          // CRISP GOOGLE ROADS, ALLEYS & VIETNAMESE STREET NAMES FLOATING *ON TOP* OF PLANNING COLORS!
          {
            id: "road-labels-layer",
            type: "raster",
            source: "road-labels-src",
            minzoom: 5,
            maxzoom: 22,
            paint: { "raster-opacity": 0.98, "raster-resampling": "linear" },
          },
          // Official 2025/2026 Administrative Boundary Polygon (34 Provinces & 3,321 Wards)
          {
            id: "admin-boundary-fill",
            type: "fill",
            source: "admin-boundary-src",
            paint: { "fill-color": "#6CB7EC", "fill-opacity": 0.14 },
          },
          {
            id: "admin-boundary-casing",
            type: "line",
            source: "admin-boundary-src",
            paint: { "line-color": "#FFFFFF", "line-width": 5, "line-opacity": 0.9 },
          },
          {
            id: "admin-boundary-line",
            type: "line",
            source: "admin-boundary-src",
            paint: { "line-color": "#0D2542", "line-width": 2.4, "line-dasharray": [3, 1.5] },
          },
          // H3 Heat Index
          {
            id: "heat-fill",
            type: "fill",
            source: "heat-src",
            paint: {
              "fill-color": ["coalesce", ["get", "heat_color_hex"], "#60A5FA"],
              "fill-opacity": 0.5,
            },
          },
          {
            id: "heat-line",
            type: "line",
            source: "heat-src",
            paint: { "line-color": "#FFFFFF", "line-width": 1.2 },
          },
          // Live Micro-Streets & Alleys (Clear Road-Class Hierarchy!)
          {
            id: "streets-casing",
            type: "line",
            source: "streets-src",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: {
              "line-color": "#0D2542",
              "line-width": [
                "match",
                ["get", "road_class"],
                "PRIMARY",
                7.2,
                "SECONDARY",
                6.2,
                "TERTIARY",
                5.4,
                "RESIDENTIAL",
                4.6,
                3.4,
              ],
              "line-opacity": 0.45,
            },
          },
          {
            id: "streets-line",
            type: "line",
            source: "streets-src",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: {
              "line-color": [
                "match",
                ["get", "road_class"],
                "PRIMARY",
                "#F59E0B",
                "SECONDARY",
                "#0EA5E9",
                "TERTIARY",
                "#38BDF8",
                "RESIDENTIAL",
                "#7DD3FC",
                "#FEF08A",
              ],
              "line-width": [
                "match",
                ["get", "road_class"],
                "PRIMARY",
                4.6,
                "SECONDARY",
                3.8,
                "TERTIARY",
                3.2,
                "RESIDENTIAL",
                2.6,
                1.9,
              ],
              "line-opacity": 0.92,
            },
          },
          // Selected Glowing Street + Intersections + Endpoints
          {
            id: "selected-street-casing",
            type: "line",
            source: "selected-street-src",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#FFFFFF", "line-width": 10, "line-opacity": 0.96 },
          },
          {
            id: "selected-street-line",
            type: "line",
            source: "selected-street-src",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#0284C7", "line-width": 5.8, "line-opacity": 1 },
          },
          {
            id: "selected-street-intersections",
            type: "circle",
            source: "selected-street-intersections-src",
            paint: {
              "circle-radius": 5.5,
              "circle-color": "#FFF6BC",
              "circle-stroke-color": "#0D2542",
              "circle-stroke-width": 2,
            },
          },
          {
            id: "selected-street-intersection-labels",
            type: "symbol",
            source: "selected-street-intersections-src",
            layout: {
              "text-field": ["concat", "Giao ", ["get", "street_name"]],
              "text-font": ["Noto Sans Bold"],
              "text-size": 10.5,
              "text-offset": [0, 1.3],
              "text-anchor": "top",
              "text-allow-overlap": false,
            },
            paint: {
              "text-color": "#0D2542",
              "text-halo-color": "#FFFBE0",
              "text-halo-width": 2.2,
            },
          },
          {
            id: "selected-street-endpoints",
            type: "circle",
            source: "selected-street-endpoints-src",
            paint: {
              "circle-radius": 6.5,
              "circle-color": ["case", ["==", ["get", "kind"], "start"], "#10B981", "#EF4444"],
              "circle-stroke-color": "#FFFFFF",
              "circle-stroke-width": 2.2,
            },
          },
          // 60FPS WebGL Curved Vietnamese Street & Alley Names drawn directly along every named road!
          {
            id: "streets-labels",
            type: "symbol",
            source: "streets-src",
            minzoom: 13.5,
            filter: ["==", ["get", "is_named"], true],
            layout: {
              "symbol-placement": "line",
              "text-field": ["get", "name"],
              "text-font": ["Noto Sans Bold"],
              "text-size": ["interpolate", ["linear"], ["zoom"], 14, 10.5, 16, 12.5, 18, 14.5],
              "symbol-spacing": 210,
              "text-max-angle": 35,
              "text-padding": 4,
              "text-keep-upright": true,
              "text-allow-overlap": false,
            },
            paint: {
              "text-color": "#0D2542",
              "text-halo-color": "#FFFFFF",
              "text-halo-width": 2.4,
              "text-halo-blur": 0.4,
            },
          },
          {
            id: "selected-street-label",
            type: "symbol",
            source: "selected-street-src",
            layout: {
              "symbol-placement": "line",
              "text-field": ["get", "name"],
              "text-font": ["Noto Sans Bold"],
              "text-size": 14.5,
              "symbol-spacing": 170,
              "text-keep-upright": true,
            },
            paint: {
              "text-color": "#0D2542",
              "text-halo-color": "#FFF6BC",
              "text-halo-width": 3.0,
            },
          },
          // Real House Numbers (`addr:housenumber`) visible at close micro scale (Z >= 17.5)
          {
            id: "address-numbers-labels",
            type: "symbol",
            source: "address-nodes-src",
            minzoom: 17.5,
            layout: {
              "text-field": ["get", "house_number"],
              "text-font": ["Noto Sans Bold"],
              "text-size": ["interpolate", ["linear"], ["zoom"], 17.5, 9.5, 19.5, 11.5],
              "text-padding": 2,
              "text-allow-overlap": false,
            },
            paint: {
              "text-color": "#1E3A8A",
              "text-halo-color": "#FFFFFF",
              "text-halo-width": 2.0,
            },
          },
          // Real Local POIs (Schools, Hospitals, Markets, UBND, Parks) at Z >= 16
          {
            id: "pois-circles",
            type: "circle",
            source: "pois-src",
            minzoom: 16,
            paint: {
              "circle-radius": 4.2,
              "circle-color": [
                "match",
                ["get", "category"],
                "EDUCATION",
                "#2563EB",
                "HEALTH",
                "#DC2626",
                "GOV",
                "#7C3AED",
                "MARKET",
                "#EA580C",
                "PARK",
                "#16A34A",
                "BANK",
                "#0891B2",
                "#0D2542",
              ],
              "circle-stroke-color": "#FFFFFF",
              "circle-stroke-width": 1.6,
            },
          },
          {
            id: "pois-labels",
            type: "symbol",
            source: "pois-src",
            minzoom: 16.8,
            layout: {
              "text-field": ["get", "name"],
              "text-font": ["Noto Sans Bold"],
              "text-size": 10.5,
              "text-offset": [0, 0.9],
              "text-anchor": "top",
              "text-max-width": 10,
              "text-allow-overlap": false,
            },
            paint: {
              "text-color": "#0F172A",
              "text-halo-color": "#FFFFFF",
              "text-halo-width": 1.8,
            },
          },
          // 2D Footprints
          {
            id: "footprints-fill",
            type: "fill",
            source: "footprints-src",
            paint: { "fill-color": "#6CB7EC", "fill-opacity": 0.25 },
          },
          {
            id: "footprints-line",
            type: "line",
            source: "footprints-src",
            paint: { "line-color": "#E0F2FE", "line-width": 1.4 },
          },
          // 3D Extruded Building Volumes (activated in 3D mode!)
          {
            id: "footprints-3d",
            type: "fill-extrusion",
            source: "footprints-src",
            layout: { visibility: "none" },
            paint: {
              "fill-extrusion-color": [
                "interpolate",
                ["linear"],
                ["coalesce", ["get", "height_m"], 9],
                6,
                "#B9E1FA",
                18,
                "#6CB7EC",
                45,
                "#2B7CB8",
              ],
              "fill-extrusion-height": ["coalesce", ["get", "height_m"], 9],
              "fill-extrusion-base": 0,
              "fill-extrusion-opacity": 0.78,
              "fill-extrusion-vertical-gradient": true,
            },
          },
          {
            id: "selected-footprint-fill",
            type: "fill",
            source: "selected-footprint-src",
            paint: { "fill-color": "#FFF6BC", "fill-opacity": 0.55 },
          },
          {
            id: "selected-footprint-3d",
            type: "fill-extrusion",
            source: "selected-footprint-src",
            layout: { visibility: "none" },
            paint: {
              "fill-extrusion-color": "#FFF6BC",
              "fill-extrusion-height": ["+", ["coalesce", ["get", "height_m"], 9], 1.5],
              "fill-extrusion-base": 0,
              "fill-extrusion-opacity": 0.9,
              "fill-extrusion-vertical-gradient": true,
            },
          },
          {
            id: "selected-footprint-line",
            type: "line",
            source: "selected-footprint-src",
            paint: { "line-color": "#0D2542", "line-width": 2.8 },
          },
          // Selected Lot Frontage Edge Highlight (Gold) & Frontage-to-Street Distance Ruler
          {
            id: "selected-lot-frontage-line",
            type: "line",
            source: "selected-lot-frontage-src",
            layout: { "line-cap": "round" },
            paint: { "line-color": "#F59E0B", "line-width": 5.2, "line-opacity": 1 },
          },
          {
            id: "selected-lot-connector-line",
            type: "line",
            source: "selected-lot-connector-src",
            paint: { "line-color": "#0284C7", "line-width": 2.6, "line-dasharray": [2, 1.5] },
          },
          // Active Digitized VN-2000 Sổ đỏ Parcel (Crisp Butter-Cream Fill + Bold Navy Border + Corner Nodes)
          {
            id: "parcel-fill",
            type: "fill",
            source: "parcel-src",
            paint: { "fill-color": "#FFF6BC", "fill-opacity": 0.42 },
          },
          {
            id: "parcel-casing",
            type: "line",
            source: "parcel-src",
            paint: { "line-color": "#FFFFFF", "line-width": 5.5 },
          },
          {
            id: "parcel-line",
            type: "line",
            source: "parcel-src",
            paint: { "line-color": "#DC2626", "line-width": 3.0 },
          },
          {
            id: "parcel-corners",
            type: "circle",
            source: "parcel-corners-src",
            paint: {
              "circle-radius": 6,
              "circle-color": "#FFF6BC",
              "circle-stroke-color": "#0D2542",
              "circle-stroke-width": 2.2,
            },
          },
          // Focus Pin
          {
            id: "focus-pin-halo",
            type: "circle",
            source: "focus-pin-src",
            paint: {
              "circle-radius": 14,
              "circle-color": "#6CB7EC",
              "circle-opacity": 0.32,
              "circle-stroke-color": "#0D2542",
              "circle-stroke-width": 2,
            },
          },
          {
            id: "focus-pin-core",
            type: "circle",
            source: "focus-pin-src",
            paint: {
              "circle-radius": 5.5,
              "circle-color": "#FFF6BC",
              "circle-stroke-color": "#0D2542",
              "circle-stroke-width": 2,
            },
          },
          // Interactive Ruler
          {
            id: "measure-fill",
            type: "fill",
            source: "measure-poly-src",
            paint: { "fill-color": "#6CB7EC", "fill-opacity": 0.32 },
          },
          {
            id: "measure-line",
            type: "line",
            source: "measure-line-src",
            paint: { "line-color": "#F59E0B", "line-width": 3, "line-dasharray": [2, 1] },
          },
          {
            id: "measure-pts",
            type: "circle",
            source: "measure-pts-src",
            paint: {
              "circle-radius": 5,
              "circle-color": "#FFF6BC",
              "circle-stroke-color": "#0D2542",
              "circle-stroke-width": 2,
            },
          },
        ],
      },
      center: [useMapStore.getState().mapCenter.lng, useMapStore.getState().mapCenter.lat],
      zoom: useMapStore.getState().mapCenter.zoom,
      minZoom: 5,
      maxZoom: 22,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), "bottom-right");
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: "metric" }), "bottom-left");

    for (const lid of ["footprints-fill", "footprints-3d", "streets-line", "streets-labels"]) {
      map.on("mouseenter", lid, () => {
        if (useMapStore.getState().measureMode === "none") map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", lid, () => {
        map.getCanvas().style.cursor = useMapStore.getState().measureMode === "none" ? "grab" : "crosshair";
      });
    }

    map.on("dragstart", () => {
      if (useMapStore.getState().measureMode === "none") map.getCanvas().style.cursor = "grabbing";
    });
    map.on("dragend", () => {
      if (useMapStore.getState().measureMode === "none") map.getCanvas().style.cursor = "grab";
    });

    const scheduleViewportPlanningLoad = () => {
      if (vpTimerRef.current) clearTimeout(vpTimerRef.current);
      vpTimerRef.current = setTimeout(() => {
        const st = useMapStore.getState();
        const z = map.getZoom();
        if (z < 14) return;
        const c = map.getCenter();
        // Shared radius so viewport-zones & micro-explore share ONE single deduplicated OSM fetch in RAM!
        const sharedRadius = z >= 16 ? 380 : 440;

        if (st.showPlanningLayer && useAuthStore.getState().hasPermission("perm_planning_map")) {
          const prevVp = lastVpCenterRef.current;
          const vpMovedM =
            prevVp && prevVp.prov === st.selectedProvince.province_code
              ? haversineDistanceMeters(prevVp.lat, prevVp.lng, c.lat, c.lng)
              : Number.POSITIVE_INFINITY;
          if (!st.viewportPlanning || vpMovedM >= 120) {
            const seq = ++vpSeqRef.current;
            lastVpCenterRef.current = { lat: c.lat, lng: c.lng, prov: st.selectedProvince.province_code };
            setIsLoadingViewportPlanning(true);
            diachinhApi
              .getViewportPlanningZones({
                lat: c.lat,
                lng: c.lng,
                provinceCode: st.selectedProvince.province_code,
                radiusM: sharedRadius,
                zoom: Math.round(z),
              })
              .then((res) => {
                if (vpSeqRef.current === seq) setViewportPlanning(res);
              })
              .catch(() => {})
              .finally(() => {
                if (vpSeqRef.current === seq) setIsLoadingViewportPlanning(false);
              });
          }
        }

        // Auto-load full named streets, intersections, house numbers & lots at zoom >= 14.5!
        if (z >= 14.5 && st.showMicroStreets) {
          const refCenter = st.microExplore?.center || lastAutoMicroCenterRef.current;
          const movedM = refCenter
            ? haversineDistanceMeters(refCenter.lat, refCenter.lng, c.lat, c.lng)
            : Number.POSITIVE_INFINITY;
          const provinceMismatch =
            st.microExplore && st.microExplore.province_code !== st.selectedProvince.province_code;
          if (!st.microExplore || provinceMismatch || movedM >= 220) {
            const mSeq = ++microSeqRef.current;
            lastAutoMicroCenterRef.current = { lat: c.lat, lng: c.lng };
            setIsScanningMicro(true);
            diachinhApi
              .microExploreArea({
                lat: c.lat,
                lng: c.lng,
                provinceCode: st.selectedProvince.province_code,
                radiusM: sharedRadius,
                includeFootprints: true,
                zoom: Math.round(z),
              })
              .then((explored) => {
                if (microSeqRef.current === mSeq) {
                  setMicroExplore(explored);
                }
              })
              .catch(() => {})
              .finally(() => {
                if (microSeqRef.current === mSeq) setIsScanningMicro(false);
              });
          }
        }
      }, 420);
    };

    map.on("moveend", () => {
      const c = map.getCenter();
      setMapCenter({ lat: c.lat, lng: c.lng, zoom: Math.round(map.getZoom()) });
      scheduleViewportPlanningLoad();
    });

    map.once("load", () => {
      if (map.getZoom() >= 14) scheduleViewportPlanningLoad();
    });

    map.on("mousemove", (ev) => {
      // Throttle cursor telemetry to ~13Hz (75ms) into isolated `useCursorStore` -> 0 re-renders on map/shell!
      const now = performance.now();
      if (now - lastCursorEmitMsRef.current < 75) return;
      lastCursorEmitMsRef.current = now;
      const { lat, lng } = ev.lngLat;
      const z = Math.round(map.getZoom());
      const prov = useMapStore.getState().selectedProvince;
      const vn = wgs84ToVn2000Client(lat, lng, prov.central_meridian_deg, prov.zone_width_deg);
      useCursorStore.getState().setCursor({
        lat,
        lng,
        vn2000X: vn.x_northing,
        vn2000Y: vn.y_easting,
        quadkey: latLngToQuadkeyClient(lat, lng, Math.max(8, Math.min(20, z + 2))),
        h3Index: latLngToH3Client(lat, lng, z <= 10 ? 6 : z <= 14 ? 8 : 10),
        zoom: z,
      });
    });

    map.on("click", async (ev) => {
      const state = useMapStore.getState();
      if (state.measureMode !== "none") {
        addMeasurePoint([ev.lngLat.lng, ev.lngLat.lat]);
        return;
      }

      const { lat, lng } = ev.lngLat;

      // Always fire ultra-fast RAM O(1) planning & unpublished-alert check in parallel (< 5ms)
      const fireFastPlanning = (targetLat: number, targetLng: number) => {
        if (!useAuthStore.getState().hasPermission("perm_planning_map")) return;
        setIsCheckingPlanning(true);
        diachinhApi
          .fastPlanningLookup(targetLat, targetLng, state.selectedProvince.province_code)
          .then((res) => setFastPlanningResult(res))
          .catch(() => {
            // Keep UI resilient if permission changed or offline
          })
          .finally(() => setIsCheckingPlanning(false));
      };

      // 1. Pick 2D or 3D building/lot footprint
      const fpHits = map.queryRenderedFeatures(ev.point, { layers: ["footprints-3d", "footprints-fill"] });
      if (fpHits.length > 0) {
        const fpId = String(fpHits[0].properties?.footprint_id || "");
        const fp = footprintLookupRef.current.get(fpId);
        if (fp) {
          setSelectedFootprint(fp);
          fireFastPlanning(fp.polylabel_wgs84[1], fp.polylabel_wgs84[0]);
          return;
        }
      }

      // 2. Pick highlighted street / alley (clickable on line OR WebGL curved street label!)
      const stHits = map.queryRenderedFeatures(ev.point, {
        layers: ["streets-labels", "streets-line", "streets-casing"],
      });
      if (stHits.length > 0) {
        const stId = String(stHits[0].properties?.street_id || "");
        const st = streetLookupRef.current.get(stId);
        if (st) {
          setSelectedStreet(st);
          fireFastPlanning(st.center_lat, st.center_lng);
          return;
        }
      }

      // 3. Fire fast planning RAM lookup immediately + reverse-inspect clicked satellite point in parallel
      fireFastPlanning(lat, lng);
      setIsInspectingPoint(true);
      try {
        const res = await diachinhApi.inspectPoint(lat, lng, state.selectedProvince.province_code);
        setInspectedPoint(res);
        // Auto-save inspected satellite point to persistent user history
        const title =
          res.address.road ||
          res.address.ward_or_suburb ||
          `Điểm VN-2000 (${res.vn2000.x_northing.toFixed(0)}, ${res.vn2000.y_easting.toFixed(0)})`;
        diachinhApi
          .saveLocationHistory({
            province_code: res.province_code,
            province_name: res.province_name,
            place_title: title,
            place_subtitle: res.address.display_name,
            place_type: "POINT",
            lat: res.wgs84.lat,
            lng: res.wgs84.lng,
            zoom: Math.max(16, Math.round(map.getZoom())),
            vn2000_x: res.vn2000.x_northing,
            vn2000_y: res.vn2000.y_easting,
            central_meridian_deg: res.vn2000.central_meridian_deg,
          })
          .then(() => qc.invalidateQueries({ queryKey: ["location-history"] }))
          .catch(() => {});
      } catch {
        // Ignore hiccup
      } finally {
        setIsInspectingPoint(false);
      }
    });

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(containerRef.current);
    mapRef.current = map;

    // Ensure pending parcel / Sổ đỏ coordinate fly-to executes cleanly right after map mounts from another tab!
    map.once("load", () => {
      const pending = useMapStore.getState().flyToTarget;
      if (!pending) return;
      map.resize();
      const bb = pending.bbox;
      if (bb && bb.length === 4) {
        const span = Math.max(Math.abs(bb[2] - bb[0]), Math.abs(bb[3] - bb[1]));
        if (Number.isFinite(span) && span > 0.00005 && span < 5.0) {
          map.fitBounds(
            [
              [bb[0], bb[1]],
              [bb[2], bb[3]],
            ],
            { padding: { top: 100, bottom: 80, left: 80, right: 80 }, maxZoom: pending.zoom, duration: 420 }
          );
          return;
        }
      }
      map.easeTo({ center: [pending.lng, pending.lat], zoom: pending.zoom, duration: 380 });
    });

    return () => {
      if (vpTimerRef.current) clearTimeout(vpTimerRef.current);
      ro.disconnect();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      zoneLabelMarkersRef.current.forEach((m) => m.remove());
      zoneLabelMarkersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Real-Time 3D Terrain Mesh + 3D Building Extrusion + Camera Pitch Toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply3D = () => {
      if (is3DMode) {
        try {
          map.setTerrain({ source: "terrain-dem", exaggeration: 1.35 });
        } catch {
          // Safe fallback if WebGL terrain unsupported
        }
        if (map.getLayer("terrain-hillshade")) map.setLayoutProperty("terrain-hillshade", "visibility", "visible");
        if (map.getLayer("footprints-3d")) map.setLayoutProperty("footprints-3d", "visibility", "visible");
        if (map.getLayer("selected-footprint-3d")) map.setLayoutProperty("selected-footprint-3d", "visibility", "visible");
        map.easeTo({ pitch: 56, bearing: -18, duration: 700 });
      } else {
        try {
          map.setTerrain(null);
        } catch {
          // ignore
        }
        if (map.getLayer("terrain-hillshade")) map.setLayoutProperty("terrain-hillshade", "visibility", "none");
        if (map.getLayer("footprints-3d")) map.setLayoutProperty("footprints-3d", "visibility", "none");
        if (map.getLayer("selected-footprint-3d")) map.setLayoutProperty("selected-footprint-3d", "visibility", "none");
        map.easeTo({ pitch: 0, bearing: 0, duration: 550 });
      }
    };
    if (map.isStyleLoaded()) apply3D();
    else map.once("load", apply3D);
  }, [is3DMode]);

  // 3. GPU HD+ Clarity / Contrast Sharpening Shader Toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const applyHd = () => {
      if (!map.getLayer("basemap-layer")) return;
      map.setPaintProperty("basemap-layer", "raster-contrast", isHdEnhanced ? 0.14 : 0);
      map.setPaintProperty("basemap-layer", "raster-saturation", isHdEnhanced ? 0.18 : 0);
      map.setPaintProperty("basemap-layer", "raster-brightness-min", isHdEnhanced ? 0.02 : 0);
    };
    if (map.isStyleLoaded()) applyHd();
    else map.once("load", applyHd);
  }, [isHdEnhanced, basemapMode]);

  // 4. Cursor mode sync
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = measureMode !== "none" ? "crosshair" : "grab";
  }, [measureMode]);

  // 5. Switch Basemap (Google Hybrid 2x / Satellite 2x / Esri Clarity Maxar / Roadmap 2x)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const bm = getBasemapConfig(basemapMode);
      if (map.getLayer("basemap-layer")) map.removeLayer("basemap-layer");
      if (map.getSource("basemap-raster")) map.removeSource("basemap-raster");
      map.addSource("basemap-raster", {
        type: "raster",
        tiles: bm.tiles,
        tileSize: 256,
        maxzoom: bm.maxzoom,
        attribution: bm.attribution,
      });
      const firstId = map.getStyle().layers?.[0]?.id;
      map.addLayer(
        {
          id: "basemap-layer",
          type: "raster",
          source: "basemap-raster",
          minzoom: 0,
          maxzoom: 22,
          paint: {
            "raster-resampling": "linear",
            "raster-contrast": isHdEnhanced ? 0.14 : 0,
            "raster-saturation": isHdEnhanced ? 0.18 : 0,
            "raster-brightness-min": isHdEnhanced ? 0.02 : 0,
          },
        },
        firstId
      );
    };
    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basemapMode]);

  // 6. Custom Provincial WMS / XYZ Raster Layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const sync = () => {
      const existingIds = (map.getStyle().layers || [])
        .map((l) => l.id)
        .filter((id) => id.startsWith("custom-wms-layer-"));
      for (const lid of existingIds) {
        if (map.getLayer(lid)) map.removeLayer(lid);
        const sid = lid.replace("custom-wms-layer-", "custom-wms-src-");
        if (map.getSource(sid)) map.removeSource(sid);
      }
      if (!canSeePlanning || !showPlanningLayer) return;
      const initialOp = useMapStore.getState().planningOpacity / 100;
      for (const ov of customOverlays) {
        if (!ov.visible || !ov.tileUrl) continue;
        const sid = `custom-wms-src-${ov.id}`;
        const lid = `custom-wms-layer-${ov.id}`;
        map.addSource(sid, { type: "raster", tiles: [ov.tileUrl], tileSize: 256 });
        map.addLayer({ id: lid, type: "raster", source: sid, paint: { "raster-opacity": initialOp } }, "zoning-fill");
      }
    };
    if (map.isStyleLoaded()) sync();
    else map.once("load", sync);
  }, [customOverlays, showPlanningLayer, canSeePlanning]);

  // 6b. Verified Live Official `.gov.vn` Raster Planning Overlay (TP.HCM WMS, Đà Nẵng SXD, Đồng Nai/Bình Phước, Khánh Hòa)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const govOverlay = viewportPlanning?.official_raster_overlay || fastPlanningResult?.official_raster_overlay || null;
    const apiOrigin = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/api\/v1\/?$/, "").replace(/\/$/, "");
    const resolvedTileUrl = govOverlay?.tile_url
      ? govOverlay.tile_url.startsWith("http")
        ? govOverlay.tile_url
        : `${apiOrigin}${govOverlay.tile_url}`
      : null;

    const syncGovRaster = () => {
      if (map.getLayer("gov-official-raster-layer")) map.removeLayer("gov-official-raster-layer");
      if (map.getSource("gov-official-raster-src")) map.removeSource("gov-official-raster-src");
      if (!canSeePlanning || !showPlanningLayer || !govOverlay || !resolvedTileUrl) return;
      map.addSource("gov-official-raster-src", {
        type: "raster",
        tiles: [resolvedTileUrl],
        tileSize: 256,
        bounds: govOverlay.bounds,
        attribution: `© ${govOverlay.source_agency}`,
      });
      map.addLayer(
        {
          id: "gov-official-raster-layer",
          type: "raster",
          source: "gov-official-raster-src",
          paint: { "raster-opacity": (planningOpacity / 100) * 0.88 },
        },
        "zoning-fill"
      );
    };
    if (map.isStyleLoaded()) syncGovRaster();
    else map.once("load", syncGovRaster);
  }, [
    viewportPlanning?.official_raster_overlay?.layer_id,
    fastPlanningResult?.official_raster_overlay?.layer_id,
    canSeePlanning,
    showPlanningLayer,
  ]);

  // Smooth 60fps GPU opacity slider update across ALL planning/WMS/Sentinel layers (zero GeoJSON/DOM rebuild!)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const op = planningOpacity / 100;
    if (map.getLayer("gov-official-raster-layer")) {
      map.setPaintProperty("gov-official-raster-layer", "raster-opacity", op * 0.88);
    }
    for (const l of map.getStyle().layers || []) {
      if (l.id.startsWith("custom-wms-layer-")) {
        map.setPaintProperty(l.id, "raster-opacity", op);
      }
    }
    if (map.getLayer("sentinel-landcover-layer")) {
      map.setPaintProperty("sentinel-landcover-layer", "raster-opacity", op * 0.85);
    }
    if (map.getLayer("zoning-fill")) {
      map.setPaintProperty("zoning-fill", "fill-opacity", op * 0.78);
    }
    if (map.getLayer("viewport-zoning-fill")) {
      map.setPaintProperty("viewport-zoning-fill", "fill-opacity", op * 0.65);
    }
    if (map.getLayer("viewport-zoning-line")) {
      map.setPaintProperty("viewport-zoning-line", "line-opacity", Math.min(0.95, op * 1.1));
    }
    if (map.getLayer("multi-zoning-fill")) {
      map.setPaintProperty("multi-zoning-fill", "fill-opacity", op * 0.56);
    }
    if (map.getLayer("matched-zone-fill")) {
      map.setPaintProperty("matched-zone-fill", "fill-opacity", op * 0.82);
    }
  }, [planningOpacity]);

  // 7. Snappy, Exact Camera Jump / FitBounds whenever a location is selected
  useEffect(() => {
    const map = mapRef.current;
    if (!flyToTarget || !map) return;

    map.resize();
    map.stop();

    const bb = flyToTarget.bbox;
    if (bb && bb.length === 4) {
      const [minLng, minLat, maxLng, maxLat] = bb;
      const lngSpan = Math.abs(maxLng - minLng);
      const latSpan = Math.abs(maxLat - minLat);
      const span = Math.max(lngSpan, latSpan);
      if (Number.isFinite(span) && span > 0.00005 && span < 5.0) {
        map.fitBounds(
          [
            [minLng, minLat],
            [maxLng, maxLat],
          ],
          {
            padding: { top: 96, bottom: 76, left: 72, right: 72 },
            maxZoom: flyToTarget.zoom,
            duration: 480,
            essential: true,
          }
        );
        return;
      }
    }

    map.flyTo({
      center: [flyToTarget.lng, flyToTarget.lat],
      zoom: flyToTarget.zoom,
      duration: 450,
      curve: 1.15,
      essential: true,
    });
  }, [flyToTarget]);

  // 8. Sync All GeoJSON Layers & Non-Blocking Cabin Markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const updateAllSources = () => {
      const setGeo = (srcId: string, fc: GeoJSON.FeatureCollection) => {
        const src = map.getSource(srcId) as maplibregl.GeoJSONSource | undefined;
        if (src) src.setData(fc);
      };

      if (map.getLayer("road-labels-layer")) {
        const showRoadsTop = showRoadOverlay && basemapMode !== "satellite";
        map.setLayoutProperty("road-labels-layer", "visibility", showRoadsTop ? "visible" : "none");
      }

      if (map.getLayer("streets-labels")) {
        map.setLayoutProperty(
          "streets-labels",
          "visibility",
          showMicroStreets && showStreetLabels ? "visible" : "none"
        );
      }
      if (map.getLayer("selected-street-label")) {
        map.setLayoutProperty("selected-street-label", "visibility", showStreetLabels ? "visible" : "none");
      }
      for (const microLid of ["address-numbers-labels", "pois-circles", "pois-labels"]) {
        if (map.getLayer(microLid)) {
          map.setLayoutProperty(microLid, "visibility", showMicroDetails ? "visible" : "none");
        }
      }

      if (map.getLayer("sentinel-landcover-layer")) {
        map.setLayoutProperty("sentinel-landcover-layer", "visibility", showSentinelCover ? "visible" : "none");
      }

      setGeo(
        "zoning-src",
        canSeePlanning && showPlanningLayer && zoningPolygons.length > 0
          ? {
              type: "FeatureCollection",
              features: zoningPolygons.map((z) => ({
                type: "Feature",
                properties: { zoning_id: z.zoning_id, hex_color: z.hex_color, land_code: z.land_code },
                geometry: { type: "Polygon", coordinates: [z.wgs84_ring] },
              })),
            }
          : EMPTY_FC
      );

      // Render auto-loaded crystal-clear Viewport Thông tư 08/2024 planning polygons
      const vpZones = viewportPlanning?.zones || [];
      setGeo(
        "viewport-zoning-src",
        canSeePlanning && showPlanningLayer && vpZones.length > 0
          ? {
              type: "FeatureCollection",
              features: vpZones.map((vz) => ({
                type: "Feature",
                properties: {
                  zone_id: vz.zone_id,
                  hex_color: vz.hex_color,
                  land_code: vz.land_code,
                  is_official: vz.is_official_state ? 1 : 0,
                },
                geometry: vz.geometry as GeoJSON.Geometry,
              })),
            }
          : EMPTY_FC
      );

      // Render live multi-source surrounding TT 08/2024 land-use polygons
      const surroundingList = fastPlanningResult?.surrounding_zones || [];
      setGeo(
        "multi-zoning-src",
        canSeePlanning && showPlanningLayer && surroundingList.length > 0
          ? {
              type: "FeatureCollection",
              features: surroundingList
                .filter((sz) => sz.geometry)
                .map((sz) => ({
                  type: "Feature",
                  properties: { zone_id: sz.zone_id, hex_color: sz.hex_color, land_code: sz.land_code },
                  geometry: sz.geometry as GeoJSON.Geometry,
                })),
            }
          : EMPTY_FC
      );

      // Render exact matched official GeoServer MultiPolygon or enclosing OSM land-use polygon!
      setGeo(
        "matched-zone-src",
        canSeePlanning && showPlanningLayer && fastPlanningResult?.matched_geojson
          ? {
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature",
                  properties: {
                    hex_color: fastPlanningResult.primary_zone?.land_use.hex_color || "#FFA0FF",
                    land_code: fastPlanningResult.primary_zone?.land_use.land_code || "ODT",
                  },
                  geometry: fastPlanningResult.matched_geojson as GeoJSON.Geometry,
                },
              ],
            }
          : EMPTY_FC
      );

      setGeo(
        "admin-boundary-src",
        activeBoundaryGeoJson
          ? {
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature",
                  properties: {},
                  geometry: activeBoundaryGeoJson,
                },
              ],
            }
          : EMPTY_FC
      );

      setGeo(
        "heat-src",
        canSeeHeat && showHeatmapLayer && heatMetrics.length > 0
          ? {
              type: "FeatureCollection",
              features: heatMetrics.map((h) => ({
                type: "Feature",
                properties: { metric_id: h.metric_id, heat_color_hex: h.heat_color_hex },
                geometry: { type: "Polygon", coordinates: [h.hexagon_wgs84_ring] },
              })),
            }
          : EMPTY_FC
      );

      const sMap = new Map<string, MicroStreetItem>();
      const streetFeatures: GeoJSON.Feature[] = [];
      if (showMicroStreets && microExplore?.streets?.length) {
        for (const st of microExplore.streets) {
          sMap.set(st.street_id, st);
          const isNamed = st.is_named ?? !st.name.startsWith("Ngõ / Hẻm nhánh");
          for (const seg of st.segments) {
            streetFeatures.push({
              type: "Feature",
              properties: {
                street_id: st.street_id,
                road_class: st.road_class,
                name: st.name,
                is_named: isNamed,
              },
              geometry: { type: "LineString", coordinates: seg },
            });
          }
        }
      }
      streetLookupRef.current = sMap;
      setGeo("streets-src", { type: "FeatureCollection", features: streetFeatures });

      setGeo(
        "selected-street-src",
        selectedStreet
          ? {
              type: "FeatureCollection",
              features: selectedStreet.segments.map((seg) => ({
                type: "Feature",
                properties: { name: selectedStreet.name },
                geometry: { type: "LineString", coordinates: seg },
              })),
            }
          : EMPTY_FC
      );

      setGeo(
        "selected-street-intersections-src",
        selectedStreet?.intersections?.length
          ? {
              type: "FeatureCollection",
              features: selectedStreet.intersections.map((ix) => ({
                type: "Feature",
                properties: { street_name: ix.street_name },
                geometry: { type: "Point", coordinates: [ix.lng, ix.lat] },
              })),
            }
          : EMPTY_FC
      );

      setGeo(
        "selected-street-endpoints-src",
        selectedStreet?.start_wgs84 && selectedStreet?.end_wgs84
          ? {
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature",
                  properties: { kind: "start" },
                  geometry: { type: "Point", coordinates: selectedStreet.start_wgs84 },
                },
                {
                  type: "Feature",
                  properties: { kind: "end" },
                  geometry: { type: "Point", coordinates: selectedStreet.end_wgs84 },
                },
              ],
            }
          : EMPTY_FC
      );

      setGeo(
        "address-nodes-src",
        showMicroDetails && microExplore?.address_nodes?.length
          ? {
              type: "FeatureCollection",
              features: microExplore.address_nodes
                .filter((a) => a.house_number)
                .map((a) => ({
                  type: "Feature",
                  properties: { house_number: a.house_number, street_name: a.street_name || "" },
                  geometry: { type: "Point", coordinates: [a.lng, a.lat] },
                })),
            }
          : EMPTY_FC
      );

      setGeo(
        "pois-src",
        showMicroDetails && microExplore?.pois?.length
          ? {
              type: "FeatureCollection",
              features: microExplore.pois.map((p) => ({
                type: "Feature",
                properties: { name: p.name, category: p.category, category_vi: p.category_vi },
                geometry: { type: "Point", coordinates: [p.lng, p.lat] },
              })),
            }
          : EMPTY_FC
      );

      const fpMap = new Map<string, MicroFootprintItem>();
      const fpFeatures: GeoJSON.Feature[] = [];
      if (showMicroFootprints && microExplore?.footprints?.length) {
        for (const fp of microExplore.footprints) {
          fpMap.set(fp.footprint_id, fp);
          fpFeatures.push({
            type: "Feature",
            properties: {
              footprint_id: fp.footprint_id,
              area_sqm: fp.area_sqm,
              height_m: fp.height_m ?? 9,
            },
            geometry: { type: "Polygon", coordinates: [fp.wgs84_ring] },
          });
        }
      }
      footprintLookupRef.current = fpMap;
      setGeo("footprints-src", { type: "FeatureCollection", features: fpFeatures });

      setGeo(
        "selected-footprint-src",
        selectedFootprint
          ? {
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature",
                  properties: {
                    footprint_id: selectedFootprint.footprint_id,
                    height_m: selectedFootprint.height_m ?? 10,
                  },
                  geometry: { type: "Polygon", coordinates: [selectedFootprint.wgs84_ring] },
                },
              ],
            }
          : EMPTY_FC
      );

      // Highlight exact Frontage Edge (gold) & Frontage-to-Street distance line on selected lot!
      const frontageIdx = selectedFootprint?.edge_details?.findIndex((e) => e.is_frontage) ?? -1;
      setGeo(
        "selected-lot-frontage-src",
        selectedFootprint && frontageIdx >= 0 && selectedFootprint.wgs84_ring.length > frontageIdx + 1
          ? {
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature",
                  properties: {},
                  geometry: {
                    type: "LineString",
                    coordinates: [
                      selectedFootprint.wgs84_ring[frontageIdx],
                      selectedFootprint.wgs84_ring[frontageIdx + 1],
                    ],
                  },
                },
              ],
            }
          : EMPTY_FC
      );

      setGeo(
        "selected-lot-connector-src",
        selectedFootprint?.frontage_midpoint_wgs84 && selectedFootprint?.street_snap_point_wgs84
          ? {
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature",
                  properties: {},
                  geometry: {
                    type: "LineString",
                    coordinates: [
                      selectedFootprint.frontage_midpoint_wgs84,
                      selectedFootprint.street_snap_point_wgs84,
                    ],
                  },
                },
              ],
            }
          : EMPTY_FC
      );

      setGeo(
        "parcel-src",
        showParcelLayer && activeParcel
          ? {
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature",
                  properties: {},
                  geometry: { type: "Polygon", coordinates: [activeParcel.geometry.wgs84_ring] },
                },
              ],
            }
          : EMPTY_FC
      );
      setGeo(
        "parcel-corners-src",
        showParcelLayer && activeParcel
          ? {
              type: "FeatureCollection",
              features: activeParcel.geometry.wgs84_ring.slice(0, -1).map((coord) => ({
                type: "Feature",
                properties: {},
                geometry: { type: "Point", coordinates: coord },
              })),
            }
          : EMPTY_FC
      );

      const pinInfo = selectedStreet
        ? {
            lng: selectedStreet.center_lng,
            lat: selectedStreet.center_lat,
            label: `${selectedStreet.name} (${selectedStreet.road_class_vi})`,
          }
        : inspectedPoint
          ? {
              lng: inspectedPoint.wgs84.lng,
              lat: inspectedPoint.wgs84.lat,
              label:
                inspectedPoint.address.road ||
                `X ${inspectedPoint.vn2000.x_northing.toFixed(0)} · Y ${inspectedPoint.vn2000.y_easting.toFixed(0)}`,
            }
          : locatedLocality
            ? { lng: locatedLocality.lng, lat: locatedLocality.lat, label: locatedLocality.queryLabel }
            : null;

      setGeo(
        "focus-pin-src",
        pinInfo
          ? {
              type: "FeatureCollection",
              features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [pinInfo.lng, pinInfo.lat] } }],
            }
          : EMPTY_FC
      );

      setGeo(
        "measure-poly-src",
        measureMode === "area" && measurePoints.length >= 3
          ? {
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature",
                  properties: {},
                  geometry: { type: "Polygon", coordinates: [[...measurePoints, measurePoints[0]]] },
                },
              ],
            }
          : EMPTY_FC
      );
      setGeo(
        "measure-line-src",
        measurePoints.length >= 2
          ? {
              type: "FeatureCollection",
              features: [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: measurePoints } }],
            }
          : EMPTY_FC
      );
      setGeo(
        "measure-pts-src",
        measurePoints.length > 0
          ? {
              type: "FeatureCollection",
              features: measurePoints.map((pt) => ({
                type: "Feature",
                properties: {},
                geometry: { type: "Point", coordinates: pt },
              })),
            }
          : EMPTY_FC
      );

      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];

      const addLabelMarker = (lng: number, lat: number, text: string, variant: "cream" | "white" = "white", offsetY = 0) => {
        const el = document.createElement("div");
        el.style.pointerEvents = "none";
        el.className =
          variant === "cream"
            ? "px-2.5 py-0.5 rounded-full bg-[#FFF6BC] border-[1.5px] border-[#0D2542] text-[#0D2542] text-[11px] font-extrabold shadow-xs whitespace-nowrap"
            : "px-1.5 py-0.5 rounded-md bg-white/95 border border-[#0D2542] text-[#0D2542] text-[10.5px] font-mono font-bold tabular-data whitespace-nowrap";
        el.textContent = text;
        const marker = new maplibregl.Marker({ element: el, offset: [0, offsetY] }).setLngLat([lng, lat]).addTo(map);
        markersRef.current.push(marker);
      };

      if (pinInfo && !selectedFootprint) {
        addLabelMarker(pinInfo.lng, pinInfo.lat, pinInfo.label, "cream", -24);
      }
      if (selectedFootprint) {
        addLabelMarker(
          selectedFootprint.polylabel_wgs84[0],
          selectedFootprint.polylabel_wgs84[1],
          `${selectedFootprint.label} · ${selectedFootprint.area_sqm} m²${selectedFootprint.facing_direction_vi ? ` · Hướng ${selectedFootprint.facing_direction_vi}` : ""}`,
          "cream",
          -16
        );
        // Draw EVERY edge dimension right on the map around the selected lot/building!
        if (selectedFootprint.edge_details?.length) {
          for (const ed of selectedFootprint.edge_details.slice(0, 12)) {
            if (ed.length_m < 1.2) continue;
            addLabelMarker(
              ed.midpoint_wgs84[0],
              ed.midpoint_wgs84[1],
              ed.is_frontage ? `MT ${ed.length_m.toFixed(1)}m` : `${ed.length_m.toFixed(1)}m`,
              ed.is_frontage ? "cream" : "white",
              0
            );
          }
        }
        // Draw distance-to-street ruler badge on midpoint of connector line!
        if (
          selectedFootprint.frontage_midpoint_wgs84 &&
          selectedFootprint.street_snap_point_wgs84 &&
          selectedFootprint.distance_to_street_m !== null
        ) {
          const midLng = (selectedFootprint.frontage_midpoint_wgs84[0] + selectedFootprint.street_snap_point_wgs84[0]) / 2;
          const midLat = (selectedFootprint.frontage_midpoint_wgs84[1] + selectedFootprint.street_snap_point_wgs84[1]) / 2;
          addLabelMarker(midLng, midLat, `Cách đường ${selectedFootprint.distance_to_street_m}m`, "white", 0);
        }
      }
      if (showParcelLayer && activeParcel) {
        // Prominent Sổ đỏ Centroid Badge
        addLabelMarker(
          activeParcel.geometry.centroid_wgs84.lng,
          activeParcel.geometry.centroid_wgs84.lat,
          `★ Sổ đỏ · Tờ ${activeParcel.map_sheet_no} / Thửa ${activeParcel.parcel_no} · ${activeParcel.geometry.area_sqm.toLocaleString("vi-VN")} m²`,
          "cream",
          -20
        );
        // Exact per-edge dimension labels (m)
        for (const edge of activeParcel.geometry.edges) {
          addLabelMarker(edge.midpoint_wgs84[0], edge.midpoint_wgs84[1], `${edge.length_m.toFixed(2)}m`, "white", 0);
        }
        // Numbered corner vertex pins (Đ1, Đ2, Đ3, Đ4...)
        const cornerRing = activeParcel.geometry.wgs84_ring.slice(0, -1);
        cornerRing.forEach((coord, idx) => {
          const el = document.createElement("div");
          el.style.pointerEvents = "none";
          el.className =
            "px-1.5 py-0.5 rounded-full bg-[#0D2542] text-[#FFF6BC] border border-white text-[9.5px] font-mono font-black leading-none shadow-xs";
          el.textContent = `Đ${idx + 1}`;
          const m = new maplibregl.Marker({ element: el, offset: [0, -14] })
            .setLngLat([coord[0], coord[1]])
            .addTo(map);
          markersRef.current.push(m);
        });
      }

      // Render crisp Polylabel Thông tư 08/2024 planning code badges (ODT, TMD, TSC, DGT, DKV, CLN, LUC...)
      zoneLabelMarkersRef.current.forEach((m) => m.remove());
      zoneLabelMarkersRef.current = [];
      if (canSeePlanning && showPlanningLayer && showPlanningLabels && vpZones.length > 0 && map.getZoom() >= 14) {
        const placed: Array<[number, number]> = [];
        const minDegSep = map.getZoom() >= 16 ? 0.00055 : 0.0011;
        const sortedForLabels = [...vpZones].sort(
          (a, b) =>
            (a.is_official_state ? 0 : 1) - (b.is_official_state ? 0 : 1) ||
            (a.is_public_acquisition ? 0 : 1) - (b.is_public_acquisition ? 0 : 1) ||
            b.area_sqm - a.area_sqm
        );
        for (const vz of sortedForLabels) {
          if (placed.length >= 22) break;
          const [lx, ly] = vz.label_point;
          if (placed.some(([px, py]) => Math.hypot(px - lx, py - ly) < minDegSep)) continue;
          placed.push([lx, ly]);

          const el = document.createElement("div");
          el.style.pointerEvents = "none";
          el.style.backgroundColor = vz.hex_color;
          el.className =
            "px-1.5 py-0.5 rounded-md border-[1.5px] border-[#0D2542] text-[#0D2542] text-[10px] font-mono font-black leading-none shadow-xs whitespace-nowrap";
          el.textContent = vz.is_official_state ? `★ ${vz.land_code}` : vz.land_code;
          const m = new maplibregl.Marker({ element: el }).setLngLat([lx, ly]).addTo(map);
          zoneLabelMarkersRef.current.push(m);
        }
      }
    };

    if (map.isStyleLoaded()) updateAllSources();
    else map.once("load", updateAllSources);
  }, [
    zoningPolygons,
    viewportPlanning,
    fastPlanningResult,
    activeBoundaryGeoJson,
    heatMetrics,
    microExplore,
    selectedStreet,
    selectedFootprint,
    inspectedPoint,
    locatedLocality,
    basemapMode,
    showPlanningLayer,
    showRoadOverlay,
    showPlanningLabels,
    showSentinelCover,
    showParcelLayer,
    showMicroStreets,
    showStreetLabels,
    showMicroDetails,
    showMicroFootprints,
    showHeatmapLayer,
    activeParcel,
    measureMode,
    measurePoints,
    canSeePlanning,
    canSeeHeat,
  ]);

  return (
    <div className="relative w-full h-full bg-[#E7F5FE]">
      <div
        ref={containerRef}
        className="w-full h-full"
        style={isHdEnhanced ? { filter: "contrast(1.06) saturate(1.06)" } : undefined}
        aria-label="Bản đồ địa chính vệ tinh Siêu nét 2x Retina & 3D DiaChinhVN Pro"
      />

      {/* Ultra-Fast RAM Planning Alert & Thông tư 08/2024 Symbol HUD */}
      <PlanningAlertHUD />

      {/* Live Locating Feedback Pill */}
      {locatingLabel && (
        <div className="pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-full bg-[#0D2542] text-[#FFF6BC] border-[1.5px] border-[#FFF6BC]/60 shadow-md flex items-center gap-2 text-xs font-bold whitespace-nowrap">
          <span className="w-2 h-2 rounded-full bg-[#6CB7EC] animate-ping" />
          Đang nhảy tới: {locatingLabel}
        </div>
      )}

      {/* Ruler HUD */}
      {measureMode !== "none" && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 rounded-full bg-[#FFFBE0] border-[1.5px] border-[#0D2542] px-4 py-1.5 shadow-[0_2px_0_#0D2542] flex items-center gap-3 text-xs">
          <span className="font-extrabold text-[#0D2542]">
            {measureMode === "distance" ? "Đo khoảng cách:" : "Đo diện tích:"}
          </span>
          {measureStats ? (
            <span className="tabular-data font-mono font-bold text-[#0D2542]">
              {measureStats.totalDistance >= 1000
                ? `${(measureStats.totalDistance / 1000).toFixed(3)} km`
                : `${measureStats.totalDistance.toFixed(2)} m`}
              {measureMode === "area" && measureStats.areaSqm > 0
                ? ` · ${measureStats.areaSqm.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} m²`
                : ""}
            </span>
          ) : (
            <span className="text-[#415D78]">Nhấp lên bản đồ để chấm điểm đo</span>
          )}
        </div>
      )}

      {/* Isolated 13Hz Memoized Bottom Telemetry Pill (Zero Parent Re-Renders) */}
      <MapTelemetryPill />
    </div>
  );
}
