"use client";

import React, { useEffect, useMemo, useRef } from "react";
import maplibregl from "maplibre-gl";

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

const EMPTY_FC: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

interface DiaChinhMapProps {
  zoningPolygons?: ZoningPolygonRecord[];
  heatMetrics?: HeatIndexMetricRecord[];
}

export function DiaChinhMap({ zoningPolygons = [], heatMetrics = [] }: DiaChinhMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const streetLookupRef = useRef<Map<string, MicroStreetItem>>(new Map());
  const footprintLookupRef = useRef<Map<string, MicroFootprintItem>>(new Map());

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

  // 1. Initialize Pure Native MapLibre GL Map (100% Unblocked Drag/Pan/Zoom/Touch!)
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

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
      style: {
        version: 8,
        sources: {
          "basemap-raster": {
            type: "raster",
            tiles: getBasemapTileUrls(basemapMode),
            tileSize: 256,
            maxzoom: 21,
            attribution: "© Google Maps · OpenStreetMap · DiaChinhVN Pro",
          },
          "zoning-src": { type: "geojson", data: EMPTY_FC },
          "heat-src": { type: "geojson", data: EMPTY_FC },
          "streets-src": { type: "geojson", data: EMPTY_FC },
          "selected-street-src": { type: "geojson", data: EMPTY_FC },
          "footprints-src": { type: "geojson", data: EMPTY_FC },
          "selected-footprint-src": { type: "geojson", data: EMPTY_FC },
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
          },
          // Official Zoning Polygons
          {
            id: "zoning-fill",
            type: "fill",
            source: "zoning-src",
            paint: {
              "fill-color": ["coalesce", ["get", "hex_color"], "#6CB7EC"],
              "fill-opacity": 0.45,
            },
          },
          {
            id: "zoning-line",
            type: "line",
            source: "zoning-src",
            paint: {
              "line-color": "#0D2542",
              "line-width": 1.2,
              "line-opacity": 0.75,
            },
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
          // Live Micro-Streets & Alleys
          {
            id: "streets-casing",
            type: "line",
            source: "streets-src",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: {
              "line-color": "#0D2542",
              "line-width": ["case", ["==", ["get", "road_class"], "ALLEY"], 4, 6],
              "line-opacity": 0.45,
            },
          },
          {
            id: "streets-line",
            type: "line",
            source: "streets-src",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: {
              "line-color": ["case", ["==", ["get", "road_class"], "ALLEY"], "#FFF6BC", "#7DD3FC"],
              "line-width": ["case", ["==", ["get", "road_class"], "ALLEY"], 2.4, 3.8],
              "line-opacity": 0.92,
            },
          },
          // Selected Glowing Street
          {
            id: "selected-street-casing",
            type: "line",
            source: "selected-street-src",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#FFFFFF", "line-width": 9, "line-opacity": 0.95 },
          },
          {
            id: "selected-street-line",
            type: "line",
            source: "selected-street-src",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#0EA5E9", "line-width": 5.5, "line-opacity": 1 },
          },
          // Live Micro-Lot / Building Footprints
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
            paint: { "line-color": "#E0F2FE", "line-width": 1.3 },
          },
          {
            id: "selected-footprint-fill",
            type: "fill",
            source: "selected-footprint-src",
            paint: { "fill-color": "#FFF6BC", "fill-opacity": 0.52 },
          },
          {
            id: "selected-footprint-line",
            type: "line",
            source: "selected-footprint-src",
            paint: { "line-color": "#0D2542", "line-width": 2.8 },
          },
          // Active Digitized VN-2000 Parcel
          {
            id: "parcel-fill",
            type: "fill",
            source: "parcel-src",
            paint: { "fill-color": "#6CB7EC", "fill-opacity": 0.35 },
          },
          {
            id: "parcel-casing",
            type: "line",
            source: "parcel-src",
            paint: { "line-color": "#FFFFFF", "line-width": 4.5 },
          },
          {
            id: "parcel-line",
            type: "line",
            source: "parcel-src",
            paint: { "line-color": "#0D2542", "line-width": 2.2 },
          },
          {
            id: "parcel-corners",
            type: "circle",
            source: "parcel-corners-src",
            paint: {
              "circle-radius": 4.5,
              "circle-color": "#FFF6BC",
              "circle-stroke-color": "#0D2542",
              "circle-stroke-width": 2,
            },
          },
          // Focus Pin (Locality or Clicked Point)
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
          // Interactive Ruler Layers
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
      center: [selectedProvince.centroid_lng, selectedProvince.centroid_lat],
      zoom: 12,
      minZoom: 5,
      maxZoom: 21,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), "bottom-right");
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: "metric" }), "bottom-left");

    // Hover pointer cue on interactive footprints & streets
    for (const lid of ["footprints-fill", "streets-line"]) {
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

    // Native Click Handling (MapLibre automatically suppresses `click` during dragPan!)
    map.on("click", async (ev) => {
      const state = useMapStore.getState();
      if (state.measureMode !== "none") {
        addMeasurePoint([ev.lngLat.lng, ev.lngLat.lat]);
        return;
      }

      // 1. Check if user clicked an individual building/lot footprint
      const fpHits = map.queryRenderedFeatures(ev.point, { layers: ["footprints-fill"] });
      if (fpHits.length > 0) {
        const fpId = String(fpHits[0].properties?.footprint_id || "");
        const fp = footprintLookupRef.current.get(fpId);
        if (fp) {
          setSelectedFootprint(fp);
          return;
        }
      }

      // 2. Check if user clicked a highlighted street / alley
      const stHits = map.queryRenderedFeatures(ev.point, { layers: ["streets-line", "streets-casing"] });
      if (stHits.length > 0) {
        const stId = String(stHits[0].properties?.street_id || "");
        const st = streetLookupRef.current.get(stId);
        if (st) {
          setSelectedStreet(st);
          return;
        }
      }

      // 3. Otherwise reverse-inspect the exact clicked coordinate (VN-2000 + nearest road)
      const { lat, lng } = ev.lngLat;
      setIsInspectingPoint(true);
      try {
        const res = await diachinhApi.inspectPoint(lat, lng, state.selectedProvince.province_code);
        setInspectedPoint(res);
      } catch {
        // Ignore network hiccup
      } finally {
        setIsInspectingPoint(false);
      }
    });

    // Automatically resize MapLibre canvas whenever Right Drawer opens/closes or window resizes!
    const ro = new ResizeObserver(() => {
      map.resize();
    });
    ro.observe(containerRef.current);

    mapRef.current = map;

    return () => {
      ro.disconnect();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Update cursor style when switching Measure mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = measureMode !== "none" ? "crosshair" : "grab";
  }, [measureMode]);

  // 3. Switch Basemap dynamically (Hybrid / Satellite / Roadmap)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      if (map.getLayer("basemap-layer")) map.removeLayer("basemap-layer");
      if (map.getSource("basemap-raster")) map.removeSource("basemap-raster");
      map.addSource("basemap-raster", {
        type: "raster",
        tiles: getBasemapTileUrls(basemapMode),
        tileSize: 256,
        maxzoom: 21,
      });
      const firstId = map.getStyle().layers?.[0]?.id;
      map.addLayer(
        { id: "basemap-layer", type: "raster", source: "basemap-raster", minzoom: 0, maxzoom: 22 },
        firstId
      );
    };
    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [basemapMode]);

  // 4. Custom Provincial WMS / XYZ Raster Layers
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
      for (const ov of customOverlays) {
        if (!ov.visible || !ov.tileUrl) continue;
        const sid = `custom-wms-src-${ov.id}`;
        const lid = `custom-wms-layer-${ov.id}`;
        map.addSource(sid, { type: "raster", tiles: [ov.tileUrl], tileSize: 256 });
        map.addLayer({ id: lid, type: "raster", source: sid, paint: { "raster-opacity": planningOpacity / 100 } }, "zoning-fill");
      }
    };
    if (map.isStyleLoaded()) sync();
    else map.once("load", sync);
  }, [customOverlays, showPlanningLayer, planningOpacity, canSeePlanning]);

  // 5. Smooth Fly-To Camera (yields immediately if user starts dragging!)
  useEffect(() => {
    if (!flyToTarget || !mapRef.current) return;
    mapRef.current.flyTo({
      center: [flyToTarget.lng, flyToTarget.lat],
      zoom: flyToTarget.zoom,
      duration: 750,
    });
  }, [flyToTarget]);

  // 6. Sync All Native WebGL GeoJSON Data Sources & Non-Blocking HTML Labels
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const updateAllSources = () => {
      const setGeo = (srcId: string, fc: GeoJSON.FeatureCollection) => {
        const src = map.getSource(srcId) as maplibregl.GeoJSONSource | undefined;
        if (src) src.setData(fc);
      };

      // Zoning
      if (map.getLayer("zoning-fill")) {
        map.setPaintProperty("zoning-fill", "fill-opacity", (planningOpacity / 100) * 0.72);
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

      // Heat Index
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

      // Live Micro-Streets & Lookup
      const sMap = new Map<string, MicroStreetItem>();
      const streetFeatures: GeoJSON.Feature[] = [];
      if (showMicroStreets && microExplore?.streets?.length) {
        for (const st of microExplore.streets) {
          sMap.set(st.street_id, st);
          for (const seg of st.segments) {
            streetFeatures.push({
              type: "Feature",
              properties: { street_id: st.street_id, road_class: st.road_class, name: st.name },
              geometry: { type: "LineString", coordinates: seg },
            });
          }
        }
      }
      streetLookupRef.current = sMap;
      setGeo("streets-src", { type: "FeatureCollection", features: streetFeatures });

      // Selected Street Highlight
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

      // Live Building / Micro-Lot Footprints
      const fpMap = new Map<string, MicroFootprintItem>();
      const fpFeatures: GeoJSON.Feature[] = [];
      if (showMicroFootprints && microExplore?.footprints?.length) {
        for (const fp of microExplore.footprints) {
          fpMap.set(fp.footprint_id, fp);
          fpFeatures.push({
            type: "Feature",
            properties: { footprint_id: fp.footprint_id, area_sqm: fp.area_sqm },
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
                  properties: { footprint_id: selectedFootprint.footprint_id },
                  geometry: { type: "Polygon", coordinates: [selectedFootprint.wgs84_ring] },
                },
              ],
            }
          : EMPTY_FC
      );

      // Active Digitized VN-2000 Parcel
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

      // Focus Pin
      const pinInfo = inspectedPoint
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

      // Interactive Ruler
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

      // Non-blocking pointer-events-none crisp Vietnamese Cabin labels (Pin, Selected Lot, Parcel Edges)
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
          `${selectedFootprint.label} · ${selectedFootprint.area_sqm} m²`,
          "cream",
          -14
        );
      }
      if (showParcelLayer && activeParcel) {
        for (const edge of activeParcel.geometry.edges) {
          addLabelMarker(edge.midpoint_wgs84[0], edge.midpoint_wgs84[1], `${edge.length_m.toFixed(2)}m`, "white", 0);
        }
      }
    };

    if (map.isStyleLoaded()) updateAllSources();
    else map.once("load", updateAllSources);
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
    canSeePlanning,
    canSeeHeat,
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
    <div className="relative w-full h-full bg-[#E7F5FE]">
      <div
        ref={containerRef}
        className="w-full h-full"
        aria-label="Bản đồ địa chính vệ tinh DiaChinhVN Pro"
      />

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

      {/* Compact Non-Blocking Bottom Telemetry Pill */}
      <div className="pointer-events-none hidden lg:flex absolute bottom-3 left-1/2 -translate-x-1/2 z-20 items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-white/95 backdrop-blur-md border-[1.5px] border-[#0D2542] shadow-[0_2px_0_rgba(13,37,66,0.16)] text-[11px] text-[#0D2542] tabular-data font-mono whitespace-nowrap">
        <span className="font-sans font-extrabold text-[#0D2542] px-2 py-0.5 rounded-full bg-[#FFF6BC] border border-[#0D2542]/40">
          {lodLabel}
        </span>
        <span>
          <strong className="text-[#415D78]">VN-2000 ({selectedProvince.central_meridian_deg}°):</strong> X{" "}
          {cursor.vn2000X.toFixed(1)} · Y {cursor.vn2000Y.toFixed(1)}
        </span>
        <span className="text-[#B8DCF4]">|</span>
        <span>
          <strong className="text-[#415D78]">WGS-84:</strong> {cursor.lat.toFixed(5)}, {cursor.lng.toFixed(5)}
        </span>
      </div>
    </div>
  );
}
