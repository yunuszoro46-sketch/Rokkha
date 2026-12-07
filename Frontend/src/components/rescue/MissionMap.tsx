"use client";

// The rescue mission map: the team, the people asking for help (coloured by
// triage priority, numbered in the recommended order) and the road route to
// the selected request.

import React, { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { MissionStatus, PRIORITY_STYLE, Priority, Survivor } from "@/lib/rescueSim";
import type { RoadRoute } from "@/services/routing";
import { loadMask } from "../map/geoData";
import { toBnNum } from "@/lib/translations";

export interface MapSurvivor {
  s: Survivor;
  priority: Priority;
  status: MissionStatus;
  order: number | null; // place in the plan (1 = go first); null when rescued or under way
}

interface Props {
  origin: { lng: number; lat: number; isBase: boolean };
  survivors: MapSurvivor[];
  selectedId: string | null;
  activeId: string | null;
  route: RoadRoute | null;
  routeLoading: boolean;
  /** The team, then the next planned stops: drawn faintly as a look-ahead. */
  planPath: [number, number][];
  fitKey: string;
  bn: boolean;
  onSelect: (id: string) => void;
}

const ROUTE = "#1A73E8";
const ROUTE_DARK = "#0B47A1";
// Bangladesh only: the view cannot leave the country, and everything outside it is covered.
const MAX_BOUNDS: [[number, number], [number, number]] = [[87.4, 20.3], [93.3, 26.9]];

const SVG_PERSON = (c = "#fff", s = 12) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="${c}" aria-hidden="true"><circle cx="12" cy="5" r="3.2"/><path d="M8.5 9.5h7a1.5 1.5 0 0 1 1.5 1.5v5h-2.2v6.5h-5.6V16H7v-5a1.5 1.5 0 0 1 1.5-1.5z"/></svg>`;
const SVG_TEAM =
  '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M4.9 4.9l4.3 4.3M14.8 14.8l4.3 4.3M14.8 9.2l4.3-4.3M4.9 19.1l4.3-4.3"/></svg>';
const SVG_CHECK =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function MissionMap({ origin, survivors, selectedId, activeId, route, routeLoading, planPath, fitKey, bn, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const [ready, setReady] = useState(false);

  // ---------- create the map once ----------
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      center: [origin.lng, origin.lat],
      zoom: 11,
      minZoom: 6.3,
      maxBounds: MAX_BOUNDS,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: false,
      style: {
        version: 8,
        sources: {
          osm: {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            maxzoom: 19,
            attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors · routes: OSRM',
          },
        },
        layers: [
          { id: "bg", type: "background", paint: { "background-color": "#EEF1EC" } },
          { id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.45, "raster-contrast": -0.05, "raster-opacity": 0.95 } },
        ],
      },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
    map.touchZoomRotate.disableRotation();
    map.on("load", () => {
      const empty = { type: "FeatureCollection", features: [] } as GeoJSON.FeatureCollection;
      map.addSource("plan", { type: "geojson", data: empty });
      map.addLayer({ id: "plan-line", type: "line", source: "plan", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#173D32", "line-width": 2.2, "line-opacity": 0.55, "line-dasharray": [2, 2] } });
      map.addSource("route", { type: "geojson", data: empty });
      map.addSource("last-leg", { type: "geojson", data: empty });
      map.addLayer({ id: "route-halo", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#fff", "line-width": 13, "line-opacity": 0.9 } });
      map.addLayer({ id: "route-casing", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ROUTE_DARK, "line-width": 9 } });
      map.addLayer({ id: "route-line", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ROUTE, "line-width": 6 } });
      map.addLayer({ id: "route-flow", type: "line", source: "route", layout: { "line-cap": "butt", "line-join": "round" }, paint: { "line-color": "#BFD7FF", "line-width": 2.2, "line-dasharray": [0.6, 3] } });
      map.addLayer({ id: "last-leg", type: "line", source: "last-leg", layout: { "line-cap": "round" }, paint: { "line-color": ROUTE_DARK, "line-width": 3, "line-dasharray": [1, 1.6] } });
      setReady(true);
      // Cover the world outside Bangladesh (the same mask as the flood map), with a clear border.
      loadMask()
        .then((mask) => {
          if (!map.getStyle()) return;
          map.addSource("mask", { type: "geojson", data: mask });
          map.addLayer({ id: "mask-fill", type: "fill", source: "mask", paint: { "fill-color": "#F4F0E6", "fill-opacity": 1 } }, "plan-line");
          map.addLayer({ id: "mask-line", type: "line", source: "mask", paint: { "line-color": "#173D32", "line-width": 1.6, "line-opacity": 0.7 } }, "plan-line");
        })
        .catch(() => {});
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- fit to the whole operation when the area changes ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !survivors.length) return;
    const b = new maplibregl.LngLatBounds([origin.lng, origin.lat], [origin.lng, origin.lat]);
    survivors.forEach(({ s }) => b.extend([s.lng, s.lat]));
    map.fitBounds(b, { padding: { top: 60, bottom: 70, left: 50, right: 60 }, maxZoom: 14, duration: 700 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fitKey, survivors.length > 0]);

  // ---------- route to the selected request ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const routeSrc = map.getSource("route") as maplibregl.GeoJSONSource;
    const legSrc = map.getSource("last-leg") as maplibregl.GeoJSONSource;
    const sel = survivors.find((x) => x.s.id === selectedId);
    if (!route || !sel || sel.status === "rescued") {
      routeSrc.setData({ type: "FeatureCollection", features: [] });
      legSrc.setData({ type: "FeatureCollection", features: [] });
      return;
    }
    routeSrc.setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: route.coords } });
    // The road ends where OSRM snapped the point; the last stretch (often by boat or on foot) is dashed.
    const end = route.coords[route.coords.length - 1];
    legSrc.setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [end, [sel.s.lng, sel.s.lat]] } });
    // Estimated routes are a straight line: show them dashed so nobody mistakes them for a road.
    map.setPaintProperty("route-line", "line-dasharray", route.estimated ? [1.5, 1.2] : [1, 0]);
    const b = new maplibregl.LngLatBounds(route.coords[0] as [number, number], route.coords[0] as [number, number]);
    route.coords.forEach((c) => b.extend(c as [number, number]));
    b.extend([sel.s.lng, sel.s.lat]);
    b.extend([origin.lng, origin.lat]);
    map.fitBounds(b, { padding: { top: 70, bottom: 80, left: 60, right: 70 }, maxZoom: 15, duration: 650 });

    // Moving dashes show the direction of travel.
    if (reducedMotion()) return;
    const steps = [
      [0, 0.6, 3],
      [0.4, 0.6, 2.6],
      [0.8, 0.6, 2.2],
      [1.2, 0.6, 1.8],
      [1.6, 0.6, 1.4],
      [2, 0.6, 1],
      [2.4, 0.6, 0.6],
      [2.8, 0.6, 0.2],
    ];
    let i = 0;
    const timer = window.setInterval(() => {
      i = (i + 1) % steps.length;
      if (map.getLayer("route-flow")) map.setPaintProperty("route-flow", "line-dasharray", steps[i]);
    }, 110);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, route, selectedId]);

  // ---------- the look-ahead: dashed line through the next planned stops ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const src = map.getSource("plan") as maplibregl.GeoJSONSource | undefined;
    src?.setData(
      planPath.length > 1
        ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: planPath } }
        : { type: "FeatureCollection", features: [] }
    );
  }, [ready, planPath]);

  // ---------- markers (team + requests) ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];
    const font = "var(--font-inter), var(--font-noto-bengali), sans-serif";
    const num = (v: number | string) => (bn ? toBnNum(String(v)) : String(v));

    // Rescued first, then lower priority, so urgent pins are drawn on top.
    const ordered = [...survivors].sort((a, b) => {
      const w = (x: MapSurvivor) => (x.s.id === selectedId ? 9 : x.status === "rescued" ? 0 : x.priority === "critical" ? 3 : x.priority === "urgent" ? 2 : 1);
      return w(a) - w(b);
    });
    for (const item of ordered) {
      const { s, priority, status, order } = item;
      const sel = s.id === selectedId;
      const active = s.id === activeId;
      const rescued = status === "rescued";
      const color = PRIORITY_STYLE[priority].color;
      const size = rescued ? 22 : sel ? 44 : 34;

      const el = document.createElement("button");
      el.type = "button";
      el.className = "rk-sos-marker";
      el.style.cssText = `width:${size}px;height:${size}px;padding:0;border:0;background:none;cursor:pointer;z-index:${sel ? 5 : rescued ? 1 : 3};`;
      const dot = document.createElement("div");
      dot.style.cssText = `position:absolute;inset:0;border-radius:9999px;display:flex;align-items:center;justify-content:center;gap:1px;box-sizing:border-box;
        background:${rescued ? "#8A948C" : color};border:${sel ? 3.5 : 2.5}px solid #fff;color:#fff;font:800 ${sel ? 14 : 12}px/1 ${font};
        box-shadow:${sel ? `0 0 0 4px ${active ? "#2E7D32" : ROUTE_DARK}, ` : ""}0 2px 7px rgba(20,30,25,.45);`;
      dot.innerHTML = rescued ? SVG_CHECK : `${SVG_PERSON("#fff", sel ? 13 : 11)}<span>${num(s.people)}</span>`;
      el.appendChild(dot);

      // A soft pulse on critical requests nobody has reached yet.
      if (priority === "critical" && !rescued && status === "waiting" && !reducedMotion()) {
        const ring = document.createElement("div");
        ring.style.cssText = `position:absolute;inset:-2px;border-radius:9999px;border:3px solid ${color};pointer-events:none;`;
        ring.animate([{ transform: "scale(1)", opacity: 0.8 }, { transform: "scale(1.9)", opacity: 0 }], { duration: 1600, iterations: Infinity });
        el.insertBefore(ring, dot);
      }
      // Recommended order: 1 = go first.
      if (order !== null) {
        const badge = document.createElement("div");
        badge.textContent = num(order);
        badge.style.cssText = `position:absolute;top:-7px;right:-8px;min-width:19px;height:19px;padding:0 4px;box-sizing:border-box;border-radius:9999px;background:#173D32;color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font:800 10.5px/1 ${font};`;
        el.appendChild(badge);
      }
      const label = `${s.reference}, ${num(s.people)} ${bn ? "জন" : s.people === 1 ? "person" : "people"}, ${bn ? PRIORITY_STYLE[priority].bn : PRIORITY_STYLE[priority].en}`;
      el.title = label;
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        onSelect(s.id);
      });
      const marker = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([s.lng, s.lat]).addTo(map);
      el.setAttribute("aria-label", label); // MapLibre sets a generic label
      markersRef.current.push(marker);
    }

    // The team.
    const team = document.createElement("div");
    team.style.cssText = "width:42px;height:42px;z-index:6;pointer-events:none;";
    team.innerHTML = `<div style="position:absolute;inset:0;border-radius:9999px;background:#173D32;border:3px solid #fff;box-shadow:0 0 0 3px #173D3255,0 3px 10px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;">${SVG_TEAM}</div>
      <div style="position:absolute;left:50%;bottom:calc(100% + 6px);transform:translateX(-50%);white-space:nowrap;padding:2px 8px;border-radius:9999px;background:#173D32;color:#fff;border:2px solid #fff;font:800 11px/1.3 ${font};box-shadow:0 2px 6px rgba(0,0,0,.3);">${
        origin.isBase ? (bn ? "আপনার দল · ঘাঁটি" : "Your team · base") : bn ? "আপনার দল" : "Your team"
      }</div>`;
    const teamMarker = new maplibregl.Marker({ element: team, anchor: "center" }).setLngLat([origin.lng, origin.lat]).addTo(map);
    team.setAttribute("aria-label", bn ? "আপনার দলের অবস্থান" : "Your team's position");
    markersRef.current.push(teamMarker);

    // Distance and time halfway along the route.
    const sel = survivors.find((x) => x.s.id === selectedId);
    if (route && sel && sel.status !== "rescued" && route.coords.length > 1) {
      const mid = route.coords[Math.floor(route.coords.length / 2)];
      const pill = document.createElement("div");
      pill.setAttribute("aria-hidden", "true");
      const km = route.km < 10 ? route.km.toFixed(1) : Math.round(route.km).toString();
      pill.textContent = `${route.estimated ? "≈ " : ""}${num(km)} ${bn ? "কিমি" : "km"} · ${num(Math.max(1, Math.round(route.min)))} ${bn ? "মিনিট" : "min"}`;
      pill.style.cssText = `pointer-events:none;white-space:nowrap;padding:4px 10px;border-radius:9999px;background:${ROUTE};color:#fff;border:2px solid #fff;font:800 12.5px/1.2 ${font};box-shadow:0 2px 8px rgba(11,71,161,.45);z-index:4;`;
      markersRef.current.push(new maplibregl.Marker({ element: pill, anchor: "center" }).setLngLat(mid as [number, number]).addTo(map));
    }
  }, [ready, survivors, selectedId, activeId, origin, route, bn, onSelect]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />
      {routeLoading && (
        <div className="absolute left-3 top-3 z-10 rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-rk-ink shadow animate-pulse">
          {bn ? "সড়ক পথ খোঁজা হচ্ছে…" : "Finding the road route…"}
        </div>
      )}
    </div>
  );
}
