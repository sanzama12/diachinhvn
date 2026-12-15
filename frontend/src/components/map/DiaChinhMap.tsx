"use client";

import React, { useEffect, useMemo, useRef } from "react";
import maplibregl from "maplibre-gl";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { PathLayer, PolygonLayer, ScatterplotLayer, TextLayer } from "@deck.gl/layers";

import { diachinhApi } from "@/lib/api-client";
import {
  computeSphericalPolygonAreaSqm,
  haversineDistanceMeters,
  latLngToH3Client,
  latLngToQuadkeyClient,
  wgs84ToVn2000Client,
} from "@/lib/vn2000-client";
import { useAuthStore } from "@/store/useAuthStore";
import { useMapStore } from "@/store/useMapStore";
import type {
  BasemapMode,
  HeatIndexMetricRecord,
  MicroFootprintItem,
  MicroStreetItem,
  ZoningPolygonRecord,
} from "@/types/domain";

function getBasemapTileUrls(mode: BasemapMode): string[] {
  const googleKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_TILE_KEY;
  if (googleKey) {
    const mapType = mode === "satellite" ? "satellite" : mode === "hybrid" ? "hybrid" : "roadmap";
    return [`https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?key=${googleKey}&mapType=${mapType}`];
  }
  if (mode === "satellite") return ["https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}"];
  if (mode === "hybrid") return ["https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}"];
  return ["https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}"];
}

function hexToRgba(hex: string, alpha: number): [number, number, number, number] {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) || 14;
  const g = parseInt(clean.slice(2, 4), 16) || 165;
  const b = parseInt(clean.slice(4, 6), 16) || 233;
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
  const deckPickedRef = useRef(false);

  const hasPermission = useAuthStore((s) => s.hasPermission);
  const {
    selectedProvince,
    basemapMode,
    showPlanningLayer,
    planningOpacity,
    showParcelLayer,
    showMicroStreets,
    showMicroFootprints,
    showHeatmapLayer,
    customOverlays,
    microExplore,
    selectedStreet,
    setSelectedStreet,
    selectedFootprint,
    setSelectedFootprint,
    inspectedPoint,
    setInspectedPoint,
    setIsInspectingPoint,
    activeParcel,
    locatedLocality,
    measureMode,
    measurePoints,
    addMeasurePoint,
    setMapCenter,
    flyToTarget,
    cursor,
    setCursor,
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
            attribution: "© Google Satellite · OpenStreetMap · DiaChinhVN Pro",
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
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: "metric" }), "bottom-left");

    const deckOverlay = new MapboxOverlay({
      interleaved: false,
      layers: [],
    });
    map.addControl(deckOverlay as unknown as maplibregl.IControl);

    map.on("moveend", () => {
      const c = map.getCenter();
      setMapCenter({ lat: c.lat, lng: c.lng, zoom: Math.round(map.getZoom()) });
    });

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

    map.on("click", async (ev) => {
      // Skip if Deck.gl already handled clicking a street or lot footprint
      if (deckPickedRef.current) {
        deckPickedRef.current = false;
        return;
      }
      const state = useMapStore.getState();
      if (state.measureMode !== "none") {
        addMeasurePoint([ev.lngLat.lng, ev.lngLat.lat]);
        return;
      }
      // Enterprise Click-Anywhere Micro-Point Inspector
      const { lat, lng } = ev.lngLat;
      setIsInspectingPoint(true);
      try {
        const res = await diachinhApi.inspectPoint(lat, lng, state.selectedProvince.province_code);
        setInspectedPoint(res);
      } catch {
        // Silent graceful fallback
      } finally {
        setIsInspectingPoint(false);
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

  // Switch Basemap dynamically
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
        { id: "basemap-layer", type: "raster", source: "basemap-raster", minzoom: 0, maxzoom: 22 },
        firstLayerId
      );
    };
    if (map.isStyleLoaded()) applyBasemap();
    else map.once("load", applyBasemap);
  }, [basemapMode]);

  // Custom Provincial WMS / XYZ Layers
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
        map.addSource(sid, { type: "raster", tiles: [overlay.tileUrl], tileSize: 256 });
        map.addLayer({ id: lid, type: "raster", source: sid, paint: { "raster-opacity": planningOpacity / 100 } });
      }
    };
    if (map.isStyleLoaded()) syncOverlays();
    else map.once("load", syncOverlays);
  }, [customOverlays, showPlanningLayer, planningOpacity, canSeePlanning]);

  // Fly-to camera target
  useEffect(() => {
    if (!flyToTarget || !mapRef.current) return;
    mapRef.current.flyTo({
      center: [flyToTarget.lng, flyToTarget.lat],
      zoom: flyToTarget.zoom,
      duration: 800,
      essential: true,
    });
  }, [flyToTarget]);

  // Render all Deck.gl GPU Layers (Streets, Lots/Polylabel, Zoning, Heat, Active Parcel, Clicked Point, Ruler)
  useEffect(() => {
    const overlay = deckRef.current;
    if (!overlay) return;

    const layers: unknown[] = [];

    // 1. Official Zoning Polygons
    if (canSeePlanning && showPlanningLayer && zoningPolygons.length > 0) {
      layers.push(
        new PolygonLayer({
          id: "official-zoning-layer",
          data: zoningPolygons,
          getPolygon: (d: ZoningPolygonRecord) => d.wgs84_ring,
          getFillColor: (d: ZoningPolygonRecord) => hexToRgba(d.hex_color, (planningOpacity / 100) * 0.72),
          getLineColor: [12, 74, 110, 180],
          lineWidthMinPixels: 1.5,
          pickable: true,
        })
      );
    }

    // 2. H3 Heat Index Hexagons
    if (canSeeHeat && showHeatmapLayer && heatMetrics.length > 0) {
      layers.push(
        new PolygonLayer({
          id: "h3-heat-index-layer",
          data: heatMetrics,
          getPolygon: (d: HeatIndexMetricRecord) => d.hexagon_wgs84_ring,
          getFillColor: (d: HeatIndexMetricRecord) => hexToRgba(d.heat_color_hex, 0.55),
          getLineColor: [255, 255, 255, 220],
          lineWidthMinPixels: 1.5,
        })
      );
    }

    // 3. Enterprise Live Micro-Streets & Alleys (Clickable glowing Sea Blue paths!)
    if (showMicroStreets && microExplore?.streets?.length) {
      const flatSegments: Array<{ path: [number, number][]; street: MicroStreetItem }> = [];
      for (const st of microExplore.streets) {
        for (const seg of st.segments) {
          flatSegments.push({ path: seg, street: st });
        }
      }
      layers.push(
        new PathLayer({
          id: "micro-streets-layer",
          data: flatSegments,
          getPath: (d) => d.path,
          getColor: (d) => {
            if (selectedStreet?.street_id === d.street.street_id) return [255, 255, 255, 255];
            return d.street.road_class === "ALLEY" ? [125, 211, 252, 185] : [56, 189, 248, 225];
          },
          getWidth: (d) => (selectedStreet?.street_id === d.street.street_id ? 8 : d.street.road_class === "ALLEY" ? 2.5 : 4),
          widthUnits: "pixels",
          pickable: true,
          onClick: (info) => {
            if (info.object?.street) {
              deckPickedRef.current = true;
              setSelectedStreet(info.object.street);
            }
          },
        })
      );

      if (selectedStreet) {
        layers.push(
          new PathLayer({
            id: "selected-street-highlight",
            data: selectedStreet.segments.map((seg) => ({ path: seg })),
            getPath: (d) => d.path,
            getColor: [14, 165, 233, 255],
            widthMinPixels: 5,
            widthUnits: "pixels",
          })
        );
      }
    }

    // 4. Enterprise Individual Building / Lot Footprints with Polylabel Interior Labels
    if (showMicroFootprints && microExplore?.footprints?.length) {
      layers.push(
        new PolygonLayer({
          id: "micro-footprints-layer",
          data: microExplore.footprints,
          getPolygon: (d: MicroFootprintItem) => d.wgs84_ring,
          getFillColor: (d: MicroFootprintItem) =>
            selectedFootprint?.footprint_id === d.footprint_id
              ? [14, 165, 233, 145]
              : [56, 189, 248, 52],
          getLineColor: (d: MicroFootprintItem) =>
            selectedFootprint?.footprint_id === d.footprint_id
              ? [255, 255, 255, 255]
              : [186, 230, 253, 225],
          lineWidthMinPixels: 1.5,
          stroked: true,
          filled: true,
          pickable: true,
          onClick: (info) => {
            if (info.object) {
              deckPickedRef.current = true;
              setSelectedFootprint(info.object as MicroFootprintItem);
            }
          },
        })
      );

      // Polylabel area tags (only when zoomed in Z17+ or for selected footprint so map stays ultra clean!)
      const labeledFootprints = microExplore.footprints.filter(
        (fp) => selectedFootprint?.footprint_id === fp.footprint_id || cursor.zoom >= Math.max(17, fp.min_label_zoom)
      );
      if (labeledFootprints.length > 0) {
        layers.push(
          new TextLayer({
            id: "micro-footprints-polylabel",
            data: labeledFootprints,
            getPosition: (d: MicroFootprintItem) => d.polylabel_wgs84,
            getText: (d: MicroFootprintItem) => `${d.area_sqm}m²`,
            getSize: 10.5,
            getColor: [12, 74, 110, 255],
            background: true,
            getBackgroundColor: [255, 255, 255, 225],
            backgroundPadding: [4, 2],
            fontFamily: "Be Vietnam Pro, sans-serif",
            fontWeight: 700,
          })
        );
      }

      if (selectedFootprint) {
        layers.push(
          new ScatterplotLayer({
            id: "selected-footprint-corners",
            data: selectedFootprint.wgs84_ring.slice(0, -1),
            getPosition: (d) => d,
            getFillColor: [12, 74, 110, 255],
            getLineColor: [255, 255, 255, 255],
            lineWidthMinPixels: 2,
            stroked: true,
            getRadius: 4,
            radiusUnits: "pixels",
          })
        );
      }
    }

    // 5. Active Digitized VN-2000 Parcel + Edge Lengths
    if (showParcelLayer && activeParcel) {
      layers.push(
        new PolygonLayer({
          id: "active-parcel-polygon",
          data: [activeParcel],
          getPolygon: (d) => d.geometry.wgs84_ring,
          getFillColor: [14, 165, 233, 95],
          getLineColor: [255, 255, 255, 255],
          lineWidthMinPixels: 3,
          stroked: true,
          filled: true,
        }),
        new PathLayer({
          id: "active-parcel-outline-inner",
          data: [{ path: activeParcel.geometry.wgs84_ring }],
          getPath: (d) => d.path,
          getColor: [12, 74, 110, 255],
          widthMinPixels: 2,
        }),
        new TextLayer({
          id: "active-parcel-edge-labels",
          data: activeParcel.geometry.edges,
          getPosition: (d) => d.midpoint_wgs84,
          getText: (d) => `${d.length_m.toFixed(2)}m`,
          getSize: 12,
          getColor: [12, 74, 110, 255],
          background: true,
          getBackgroundColor: [255, 255, 255, 240],
          backgroundPadding: [5, 2],
          fontFamily: "Be Vietnam Pro, sans-serif",
          fontWeight: 700,
        })
      );
    }

    // 6. Selected Locality Beacon OR Clicked Point Beacon
    const pinData = inspectedPoint
      ? {
          lng: inspectedPoint.wgs84.lng,
          lat: inspectedPoint.wgs84.lat,
          label: inspectedPoint.address.road || `${inspectedPoint.vn2000.x_northing.toFixed(0)}, ${inspectedPoint.vn2000.y_easting.toFixed(0)}`,
        }
      : locatedLocality
        ? { lng: locatedLocality.lng, lat: locatedLocality.lat, label: locatedLocality.queryLabel }
        : null;

    if (pinData) {
      layers.push(
        new ScatterplotLayer({
          id: "focus-pin-halo",
          data: [pinData],
          getPosition: (d) => [d.lng, d.lat],
          getFillColor: [14, 165, 233, 75],
          getLineColor: [12, 74, 110, 255],
          lineWidthMinPixels: 2.5,
          stroked: true,
          getRadius: 14,
          radiusUnits: "pixels",
        }),
        new ScatterplotLayer({
          id: "focus-pin-core",
          data: [pinData],
          getPosition: (d) => [d.lng, d.lat],
          getFillColor: [12, 74, 110, 255],
          getLineColor: [255, 255, 255, 255],
          lineWidthMinPixels: 2,
          stroked: true,
          getRadius: 5,
          radiusUnits: "pixels",
        }),
        new TextLayer({
          id: "focus-pin-label",
          data: [pinData],
          getPosition: (d) => [d.lng, d.lat],
          getText: (d) => d.label,
          getPixelOffset: [0, -24],
          getSize: 12,
          getColor: [12, 74, 110, 255],
          background: true,
          getBackgroundColor: [255, 255, 255, 245],
          backgroundPadding: [6, 3],
          fontFamily: "Be Vietnam Pro, sans-serif",
          fontWeight: 700,
        })
      );
    }

    // 7. Interactive Ruler Tool
    if (measurePoints.length > 0) {
      if (measureMode === "area" && measurePoints.length >= 3) {
        layers.push(
          new PolygonLayer({
            id: "measure-area-poly",
            data: [{ ring: [...measurePoints, measurePoints[0]] }],
            getPolygon: (d) => d.ring,
            getFillColor: [14, 165, 233, 85],
            getLineColor: [12, 74, 110, 240],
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
    microExplore,
    selectedStreet,
    selectedFootprint,
    inspectedPoint,
    locatedLocality,
    showPlanningLayer,
    planningOpacity,
    showParcelLayer,
    showMicroStreets,
    showMicroFootprints,
    showHeatmapLayer,
    activeParcel,
    measureMode,
    measurePoints,
    cursor.zoom,
    canSeePlanning,
    canSeeHeat,
    setSelectedStreet,
    setSelectedFootprint,
  ]);

  const lodLabel =
    cursor.zoom <= 10
      ? "LOD1 · Tỉnh (Z5–10)"
      : cursor.zoom <= 14
        ? "LOD2 · Phường/QH (Z11–14)"
        : cursor.zoom <= 17
          ? "LOD3 · Đường & Hẻm (Z15–17)"
          : "LOD4 · Từng Thửa (Z18–22)";

  return (
    <div className="relative w-full h-full bg-[#E0F2FE]">
      <div
        ref={containerRef}
        className={`w-full h-full ${measureMode !== "none" ? "cursor-crosshair" : "cursor-grab"}`}
        aria-label="Bản đồ địa chính vệ tinh DiaChinhVN Pro"
      />

      {/* Ruler HUD */}
      {measureMode !== "none" && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 rounded-xl bg-white/95 backdrop-blur-md border border-[#0EA5E9] px-4 py-2 shadow-md flex items-center gap-3 text-xs">
          <span className="font-bold text-[#0C4A6E]">
            {measureMode === "distance" ? "Đo khoảng cách:" : "Đo diện tích:"}
          </span>
          {measureStats ? (
            <span className="tabular-data font-mono font-bold text-[#0284C7]">
              {measureStats.totalDistance >= 1000
                ? `${(measureStats.totalDistance / 1000).toFixed(3)} km`
                : `${measureStats.totalDistance.toFixed(2)} m`}
              {measureMode === "area" && measureStats.areaSqm > 0
                ? ` · ${measureStats.areaSqm.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} m²`
                : ""}
            </span>
          ) : (
            <span className="text-[#475569]">Nhấp lên bản đồ để chấm điểm đo</span>
          )}
        </div>
      )}

      {/* Clean Compact Telemetry Pill (Bottom-Center, non-overlapping) */}
      <div className="hidden lg:flex absolute bottom-3 left-1/2 -translate-x-1/2 z-20 items-center gap-2.5 px-3 py-1.5 rounded-xl bg-white/92 backdrop-blur-md border border-[#BAE6FD] shadow-xs text-[11px] text-[#0F172A] tabular-data font-mono whitespace-nowrap">
        <span className="font-sans font-bold text-[#0C4A6E] px-2 py-0.5 rounded-md bg-[#E0F2FE]">{lodLabel}</span>
        <span>
          <strong className="text-[#475569]">VN-2000 ({selectedProvince.central_meridian_deg}°):</strong> X{" "}
          {cursor.vn2000X.toFixed(1)} · Y {cursor.vn2000Y.toFixed(1)}
        </span>
        <span className="text-[#BAE6FD]">|</span>
        <span>
          <strong className="text-[#475569]">WGS-84:</strong> {cursor.lat.toFixed(5)}, {cursor.lng.toFixed(5)}
        </span>
        <span className="hidden 2xl:inline text-[#BAE6FD]">|</span>
        <span className="hidden 2xl:inline text-[#475569]">H3: {cursor.h3Index}</span>
      </div>
    </div>
  );
}
