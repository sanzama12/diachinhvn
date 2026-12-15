"use client";

import React, { useEffect, useMemo, useRef } from "react";
import maplibregl from "maplibre-gl";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { PathLayer, PolygonLayer, ScatterplotLayer, TextLayer } from "@deck.gl/layers";

import {
  computeSphericalPolygonAreaSqm,
  haversineDistanceMeters,
  latLngToH3Client,
  latLngToQuadkeyClient,
  wgs84ToVn2000Client,
} from "@/lib/vn2000-client";
import { useAuthStore } from "@/store/useAuthStore";
import { useMapStore } from "@/store/useMapStore";
import type { BasemapMode, HeatIndexMetricRecord, ZoningPolygonRecord } from "@/types/domain";

function getBasemapTileUrls(mode: BasemapMode): string[] {
  const googleKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_TILE_KEY;
  if (googleKey) {
    // Official Google Maps Tile API proxy URL pattern when configured
    const mapType = mode === "satellite" ? "satellite" : mode === "hybrid" ? "hybrid" : "roadmap";
    return [`https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?key=${googleKey}&mapType=${mapType}`];
  }
  // High-resolution Google Satellite / Hybrid / Roadmap XYZ tiles (public tiles)
  if (mode === "satellite") {
    return ["https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}"];
  }
  if (mode === "hybrid") {
    return ["https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}"];
  }
  return ["https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}"];
}

function hexToRgba(hex: string, alpha: number): [number, number, number, number] {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) || 91;
  const g = parseInt(clean.slice(2, 4), 16) || 164;
  const b = parseInt(clean.slice(4, 6), 16) || 207;
  return [r, g, b, Math.round(alpha * 255)];
}

interface DiaChinhMapProps {
  zoningPolygons?: ZoningPolygonRecord[];
  heatMetrics?: HeatIndexMetricRecord[];
}

export function DiaChinhMap({ zoningPolygons = [], heatMetrics = [] }: DiaChinhMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const deckRef = useRef<MapboxOverlay | null>(null);

  const hasPermission = useAuthStore((s) => s.hasPermission);
  const {
    selectedProvince,
    basemapMode,
    showPlanningLayer,
    planningOpacity,
    showParcelLayer,
    showHeatmapLayer,
    customOverlays,
    activeParcel,
    locatedLocality,
    measureMode,
    measurePoints,
    addMeasurePoint,
    flyToTarget,
    cursor,
    setCursor,
  } = useMapStore();

  const canSeePlanning = hasPermission("perm_planning_map");
  const canSeeHeat = hasPermission("perm_heat_index");

  // Compute live measurement readout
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
    const areaSqm = measureMode === "area" && measurePoints.length >= 3 ? computeSphericalPolygonAreaSqm(measurePoints) : 0;
    return { totalDistance, areaSqm };
  }, [measureMode, measurePoints]);

  // Initialize MapLibre GL + Deck.gl WebGL Overlay
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          "basemap-raster": {
            type: "raster",
            tiles: getBasemapTileUrls(basemapMode),
            tileSize: 256,
            maxzoom: 21,
            attribution: "© Google Maps Satellite · DiaChinhVN Pro GIS",
          },
        },
        layers: [
          {
            id: "basemap-layer",
            type: "raster",
            source: "basemap-raster",
            minzoom: 0,
            maxzoom: 22,
          },
        ],
      },
      center: [selectedProvince.centroid_lng, selectedProvince.centroid_lat],
      zoom: 12,
      minZoom: 5,
      maxZoom: 21,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), "bottom-right");
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: "metric" }), "bottom-left");

    const deckOverlay = new MapboxOverlay({
      interleaved: false,
      layers: [],
    });
    map.addControl(deckOverlay as unknown as maplibregl.IControl);

    map.on("mousemove", (ev) => {
      const { lat, lng } = ev.lngLat;
      const z = Math.round(map.getZoom());
      const prov = useMapStore.getState().selectedProvince;
      const vn = wgs84ToVn2000Client(lat, lng, prov.central_meridian_deg, prov.zone_width_deg);
      setCursor({
        lat,
        lng,
        vn2000X: vn.x_northing,
        vn2000Y: vn.y_easting,
        quadkey: latLngToQuadkeyClient(lat, lng, Math.max(8, Math.min(20, z + 2))),
        h3Index: latLngToH3Client(lat, lng, z <= 10 ? 6 : z <= 14 ? 8 : 10),
        zoom: z,
      });
    });

    map.on("click", (ev) => {
      const mode = useMapStore.getState().measureMode;
      if (mode !== "none") {
        addMeasurePoint([ev.lngLat.lng, ev.lngLat.lat]);
      }
    });

    mapRef.current = map;
    deckRef.current = deckOverlay;

    return () => {
      map.remove();
      mapRef.current = null;
      deckRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch Basemap (Satellite / Hybrid / Roadmap) dynamically
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applyBasemap = () => {
      if (map.getLayer("basemap-layer")) map.removeLayer("basemap-layer");
      if (map.getSource("basemap-raster")) map.removeSource("basemap-raster");
      map.addSource("basemap-raster", {
        type: "raster",
        tiles: getBasemapTileUrls(basemapMode),
        tileSize: 256,
        maxzoom: 21,
      });
      const firstLayerId = map.getStyle().layers?.[0]?.id;
      map.addLayer(
        {
          id: "basemap-layer",
          type: "raster",
          source: "basemap-raster",
          minzoom: 0,
          maxzoom: 22,
        },
        firstLayerId
      );
    };

    if (map.isStyleLoaded()) applyBasemap();
    else map.once("load", applyBasemap);
  }, [basemapMode]);

  // Inject Custom Provincial WMS / XYZ Raster Layers with Planning Opacity
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const syncOverlays = () => {
      const existingStyle = map.getStyle();
      const existingIds = (existingStyle.layers || [])
        .map((l) => l.id)
        .filter((id) => id.startsWith("custom-wms-layer-"));
      for (const lid of existingIds) {
        if (map.getLayer(lid)) map.removeLayer(lid);
        const sid = lid.replace("custom-wms-layer-", "custom-wms-src-");
        if (map.getSource(sid)) map.removeSource(sid);
      }

      if (!canSeePlanning || !showPlanningLayer) return;

      for (const overlay of customOverlays) {
        if (!overlay.visible || !overlay.tileUrl) continue;
        const sid = `custom-wms-src-${overlay.id}`;
        const lid = `custom-wms-layer-${overlay.id}`;
        map.addSource(sid, {
          type: "raster",
          tiles: [overlay.tileUrl],
          tileSize: 256,
        });
        map.addLayer({
          id: lid,
          type: "raster",
          source: sid,
          paint: {
            "raster-opacity": planningOpacity / 100,
          },
        });
      }
    };

    if (map.isStyleLoaded()) syncOverlays();
    else map.once("load", syncOverlays);
  }, [customOverlays, showPlanningLayer, planningOpacity, canSeePlanning]);

  // Fly-to province or digitized parcel
  useEffect(() => {
    if (!flyToTarget || !mapRef.current) return;
    mapRef.current.flyTo({
      center: [flyToTarget.lng, flyToTarget.lat],
      zoom: flyToTarget.zoom,
      duration: 900,
      essential: true,
    });
  }, [flyToTarget]);

  // Update Deck.gl GPU WebGL Layers (Zoning, H3 Heatmap, Digitized Parcel + Edge Dimensions, Ruler)
  useEffect(() => {
    const overlay = deckRef.current;
    if (!overlay) return;

    const layers: unknown[] = [];

    // 1. Official Zoning Polygons (Thông tư 08/2024 colors + opacity slider)
    if (canSeePlanning && showPlanningLayer && zoningPolygons.length > 0) {
      layers.push(
        new PolygonLayer({
          id: "official-zoning-layer",
          data: zoningPolygons,
          getPolygon: (d: ZoningPolygonRecord) => d.wgs84_ring,
          getFillColor: (d: ZoningPolygonRecord) => hexToRgba(d.hex_color, (planningOpacity / 100) * 0.72),
          getLineColor: [27, 73, 101, 180],
          lineWidthMinPixels: 1.5,
          pickable: true,
        })
      );
    }

    // 2. H3 Heat Index Hexagons (0-100 semantic gradient)
    if (canSeeHeat && showHeatmapLayer && heatMetrics.length > 0) {
      layers.push(
        new PolygonLayer({
          id: "h3-heat-index-layer",
          data: heatMetrics,
          getPolygon: (d: HeatIndexMetricRecord) => d.hexagon_wgs84_ring,
          getFillColor: (d: HeatIndexMetricRecord) => hexToRgba(d.heat_color_hex, 0.55),
          getLineColor: [255, 255, 255, 220],
          lineWidthMinPixels: 1.5,
          pickable: true,
        })
      );
    }

    // 3. Active Digitized Parcel Boundary + Corner Vertices + Edge Lengths (m)
    if (showParcelLayer && activeParcel) {
      layers.push(
        new PolygonLayer({
          id: "active-parcel-polygon",
          data: [activeParcel],
          getPolygon: (d) => d.geometry.wgs84_ring,
          getFillColor: [91, 164, 207, 78],
          getLineColor: [255, 255, 255, 255],
          lineWidthMinPixels: 3,
          stroked: true,
          filled: true,
        }),
        new PathLayer({
          id: "active-parcel-outline-inner",
          data: [{ path: activeParcel.geometry.wgs84_ring }],
          getPath: (d) => d.path,
          getColor: [27, 73, 101, 255],
          widthMinPixels: 2,
        }),
        new ScatterplotLayer({
          id: "active-parcel-vertices",
          data: activeParcel.geometry.wgs84_ring.slice(0, -1).map((coord, idx) => ({ coord, idx: idx + 1 })),
          getPosition: (d) => d.coord,
          getFillColor: [27, 73, 101, 255],
          getLineColor: [255, 255, 255, 255],
          lineWidthMinPixels: 2,
          stroked: true,
          getRadius: 4,
          radiusUnits: "pixels",
        }),
        new TextLayer({
          id: "active-parcel-edge-labels",
          data: activeParcel.geometry.edges,
          getPosition: (d) => d.midpoint_wgs84,
          getText: (d) => `${d.length_m.toFixed(2)}m`,
          getSize: 12,
          getColor: [27, 73, 101, 255],
          background: true,
          getBackgroundColor: [255, 255, 255, 230],
          backgroundPadding: [4, 2],
          fontFamily: "Be Vietnam Pro, sans-serif",
          fontWeight: 700,
        })
      );
    }

    // 4. Selected Locality Beacon (District / Ward / Street Fly-To Marker)
    if (locatedLocality) {
      layers.push(
        new ScatterplotLayer({
          id: "located-locality-ring",
          data: [locatedLocality],
          getPosition: (d) => [d.lng, d.lat],
          getFillColor: [91, 164, 207, 70],
          getLineColor: [27, 73, 101, 255],
          lineWidthMinPixels: 2.5,
          stroked: true,
          getRadius: 14,
          radiusUnits: "pixels",
        }),
        new ScatterplotLayer({
          id: "located-locality-dot",
          data: [locatedLocality],
          getPosition: (d) => [d.lng, d.lat],
          getFillColor: [27, 73, 101, 255],
          getLineColor: [255, 255, 255, 255],
          lineWidthMinPixels: 2,
          stroked: true,
          getRadius: 5,
          radiusUnits: "pixels",
        }),
        new TextLayer({
          id: "located-locality-label",
          data: [locatedLocality],
          getPosition: (d) => [d.lng, d.lat],
          getText: (d) => d.queryLabel,
          getPixelOffset: [0, -24],
          getSize: 12,
          getColor: [27, 73, 101, 255],
          background: true,
          getBackgroundColor: [255, 255, 255, 240],
          backgroundPadding: [6, 3],
          fontFamily: "Be Vietnam Pro, sans-serif",
          fontWeight: 700,
        })
      );
    }

    // 5. Interactive Ruler / Area Measurement Layer
    if (measurePoints.length > 0) {
      if (measureMode === "area" && measurePoints.length >= 3) {
        layers.push(
          new PolygonLayer({
            id: "measure-area-poly",
            data: [{ ring: [...measurePoints, measurePoints[0]] }],
            getPolygon: (d) => d.ring,
            getFillColor: [91, 164, 207, 75],
            getLineColor: [27, 73, 101, 240],
            lineWidthMinPixels: 2.5,
          })
        );
      } else if (measurePoints.length >= 2) {
        layers.push(
          new PathLayer({
            id: "measure-line",
            data: [{ path: measurePoints }],
            getPath: (d) => d.path,
            getColor: [245, 158, 11, 255],
            widthMinPixels: 3,
          })
        );
      }
      layers.push(
        new ScatterplotLayer({
          id: "measure-points",
          data: measurePoints,
          getPosition: (d) => d,
          getFillColor: [245, 158, 11, 255],
          getLineColor: [255, 255, 255, 255],
          lineWidthMinPixels: 2,
          stroked: true,
          getRadius: 5,
          radiusUnits: "pixels",
        })
      );
    }

    overlay.setProps({ layers: layers as never });
  }, [
    zoningPolygons,
    heatMetrics,
    showPlanningLayer,
    planningOpacity,
    showParcelLayer,
    showHeatmapLayer,
    activeParcel,
    locatedLocality,
    measureMode,
    measurePoints,
    canSeePlanning,
    canSeeHeat,
  ]);

  const zoomTierLabel =
    cursor.zoom <= 10
      ? "Z5–10 · Quốc gia / 34 Tỉnh-TP"
      : cursor.zoom <= 14
        ? "Z11–14 · Quy hoạch 1/2000 (MVT)"
        : "Z15–22 · Ranh thửa chuẩn cm";

  return (
    <div className="relative w-full h-full bg-[#EBF5FB]">
      <div
        ref={containerRef}
        className={`w-full h-full ${measureMode !== "none" ? "cursor-crosshair" : "cursor-grab"}`}
        aria-label="Bản đồ địa chính vệ tinh DiaChinhVN Pro"
      />

      {/* Active Ruler Measurement HUD */}
      {measureMode !== "none" && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-20 rounded-xl bg-white/95 backdrop-blur-md border border-[#5BA4CF] px-4 py-2 shadow-sm flex items-center gap-3 text-xs">
          <span className="font-semibold text-[#1B4965]">
            {measureMode === "distance" ? "Đo khoảng cách:" : "Đo diện tích:"}
          </span>
          {measureStats ? (
            <span className="tabular-data font-mono font-semibold text-[#3D8BBE]">
              {measureStats.totalDistance >= 1000
                ? `${(measureStats.totalDistance / 1000).toFixed(3)} km`
                : `${measureStats.totalDistance.toFixed(2)} m`}
              {measureMode === "area" && measureStats.areaSqm > 0
                ? ` · ${measureStats.areaSqm.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} m²`
                : ""}
            </span>
          ) : (
            <span className="text-[#475569]">Nhấp lên bản đồ để chấm các đỉnh đo</span>
          )}
        </div>
      )}

      {/* Live Spatial Telemetry Bar: WGS-84, VN-2000, Quadkey, H3 Index */}
      <div className="hidden md:flex absolute bottom-3 left-1/2 -translate-x-1/2 z-20 max-w-[95%] items-center gap-3 px-3.5 py-1.5 rounded-xl bg-white/92 backdrop-blur-md border border-[#D4E6F1] shadow-xs text-[11px] text-[#0F172A] tabular-data font-mono whitespace-nowrap overflow-x-auto">
        <span className="font-sans font-semibold text-[#1B4965] px-1.5 py-0.5 rounded bg-[#EBF5FB]">
          {zoomTierLabel}
        </span>
        <span>
          <strong className="text-[#475569]">WGS-84:</strong> {cursor.lat.toFixed(6)}, {cursor.lng.toFixed(6)}
        </span>
        <span className="text-[#D4E6F1]">|</span>
        <span>
          <strong className="text-[#475569]">VN-2000 ({selectedProvince.central_meridian_deg.toFixed(2)}°):</strong> X{" "}
          {cursor.vn2000X.toFixed(2)} · Y {cursor.vn2000Y.toFixed(2)}
        </span>
        <span className="hidden xl:inline text-[#D4E6F1]">|</span>
        <span className="hidden xl:inline">
          <strong className="text-[#475569]">Quadkey:</strong> {cursor.quadkey}
        </span>
        <span className="hidden 2xl:inline text-[#D4E6F1]">|</span>
        <span className="hidden 2xl:inline">
          <strong className="text-[#475569]">H3:</strong> {cursor.h3Index}
        </span>
      </div>
    </div>
  );
}
