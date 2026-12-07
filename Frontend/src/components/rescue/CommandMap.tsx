"use client";

// The Command centre map (spec 6.2 / 6.3): upazilas tinted by coverage, team
// badges gliding along their road routes with the rest of the way drawn as a
// moving dashed line, and the people asking for help (clustered when zoomed
// out). Public mode shows no people. Data comes from the shared live store
// (useOpsState); colours, geometry and marker elements live in commandMapLayers.ts.

import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Maximize2 } from "lucide-react";
import { teamPositionAt } from "@/lib/opsGeo";
import type { OpsPerson, OpsTeam, PublicState } from "@/services/operations";
import { BANGLADESH_BBOX, loadMask, loadUpazilas } from "../map/geoData";
import { POLL_MS, useOpsState, type OpsMode } from "./useOpsState";
import {
  AREA_FILL_PAINT, AREA_LINE_PAINT, BASE_STYLE, DASH_STEPS, EMPTY_FC, MAX_BOUNDS, STATE_COLOR, STATE_TEXT,
  areaFeatures, areaTip, clusterBubble, districtOf, ensureStyles, geometryBounds, paintTeamBadge, peopleFeatures, teamLabel,
  personPin, remainingRoute, teamFraction, tr, type AreaLike, type Selection,
} from "./commandMapLayers";

export type { Selection } from "./commandMapLayers";

export interface CommandMapHandle {
  /** Smoothly bring a team, person or area into view. */
  flyTo(selection: Selection): void;
  /** Show everything that is going on. */
  fitAll(): void;
}

interface Props {
  mode: OpsMode;
  selected: Selection | null;
  onSelect: (s: Selection) => void;
  /** While set, a click on the map picks that point (areas do not take the click). */
  onPickPoint?: (lngLat: { lng: number; lat: number }) => void;
  bn: boolean;
}

type AnyTeam = OpsTeam | PublicState["teams"][number];
type Glide = { from: [number, number]; to: [number, number]; t0: number };
type TeamMarker = { marker: maplibregl.Marker; el: HTMLButtonElement; look: string; shown: boolean };

const isFull = (t: AnyTeam): t is OpsTeam => "order" in t;
const motionOk = () => typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const CommandMap = forwardRef<CommandMapHandle, Props>(function CommandMap({ mode, selected, onSelect, onPickPoint, bn }, ref) {
  const { state } = useOpsState();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const shapes = useRef(new Map<string, GeoJSON.Geometry>());
  const asked = useRef(new Set<string>());
  const [shapesVersion, setShapesVersion] = useState(0);
  const teamMarkers = useRef(new Map<string, TeamMarker>());
  const glides = useRef(new Map<string, Glide>());
  const teamsRef = useRef<AnyTeam[]>([]);
  const peopleMarkers = useRef(new Map<string, maplibregl.Marker>());
  const fitted = useRef(false);
  // Latest props for handlers bound once.
  const live = useRef({ selected, onSelect, onPickPoint, bn });
  live.current = { selected, onSelect, onPickPoint, bn };

  const teams: AnyTeam[] = useMemo(() => state?.teams ?? [], [state]);
  const people: OpsPerson[] = useMemo(() => (mode !== "public" && state && "people" in state ? state.people : []), [state, mode]);
  const areas: AreaLike[] = useMemo(() => state?.areas ?? [], [state]);
  teamsRef.current = teams;

  /** Where a team is drawn now: along its route (full state) or gliding between two polls (public). */
  const teamPos = useCallback((t: AnyTeam, now: number): [number, number] | null => {
    if (isFull(t)) return teamPositionAt(t, now);
    const g = glides.current.get(t.id);
    if (!g) return t.position ? [t.position.lng, t.position.lat] : null;
    const k = Math.min(1, (now - g.t0) / POLL_MS);
    return [g.from[0] + (g.to[0] - g.from[0]) * k, g.from[1] + (g.to[1] - g.from[1]) * k];
  }, []);

  // ---------- the map, once ----------
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    ensureStyles();
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: BASE_STYLE,
      bounds: BANGLADESH_BBOX,
      fitBoundsOptions: { padding: 24 },
      maxBounds: MAX_BOUNDS,
      minZoom: 5.6,
      maxZoom: 17,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: false,
    });
    map.touchZoomRotate.disableRotation();
    map.scrollZoom.setWheelZoomRate(1 / 320); // a little quicker than the default, still smooth
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new maplibregl.ScaleControl({ unit: "metric", maxWidth: 100 }), "bottom-right");
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: "Boundaries © BBS & UN OCHA" }), "bottom-right");
    mapRef.current = map;
    const teamsOnMap = teamMarkers.current;
    const peopleOnMap = peopleMarkers.current;
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 10, className: "rk-cm-tip" });
    let hovered: string | null = null;

    map.on("load", () => {
      map.addSource("areas", { type: "geojson", data: EMPTY_FC, promoteId: "pcode" });
      map.addLayer({ id: "area-fill", type: "fill", source: "areas", paint: AREA_FILL_PAINT as never });
      map.addLayer({ id: "area-line", type: "line", source: "areas", filter: ["!=", ["get", "demo"], true], paint: AREA_LINE_PAINT as never });
      // Demo coverage is outlined dashed so it never passes for real reports.
      map.addLayer({ id: "area-line-demo", type: "line", source: "areas", filter: ["==", ["get", "demo"], true], paint: { ...AREA_LINE_PAINT, "line-dasharray": [2, 1.5] } as never });
      map.addLayer({ id: "area-sel", type: "line", source: "areas", filter: ["==", ["get", "pcode"], ""], paint: { "line-color": "#0f172a", "line-width": 3.5 } });
      map.addSource("routes", { type: "geojson", data: EMPTY_FC });
      map.addLayer({ id: "route-casing", type: "line", source: "routes", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#fff", "line-width": ["case", ["get", "sel"], 9, 6], "line-opacity": 0.85 } });
      map.addLayer({ id: "route-dash", type: "line", source: "routes", layout: { "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": ["case", ["get", "sel"], 5, 3.2], "line-dasharray": DASH_STEPS[0] } });
      map.addSource("people", {
        type: "geojson",
        data: EMPTY_FC,
        cluster: true,
        clusterMaxZoom: 10, // individual pins from zoom 11
        clusterRadius: 48,
        clusterProperties: {
          crit: ["+", ["case", ["==", ["get", "priority"], "critical"], 1, 0]],
          urg: ["+", ["case", ["==", ["get", "priority"], "urgent"], 1, 0]],
        },
      });
      // Invisible: keeps the clustered tiles loaded so the HTML pins and bubbles can be read from it.
      map.addLayer({ id: "people-anchor", type: "circle", source: "people", paint: { "circle-radius": 1, "circle-opacity": 0, "circle-stroke-opacity": 0 } });
      loadMask()
        .then((mask) => {
          if (!map.getStyle()) return;
          map.addSource("mask", { type: "geojson", data: mask });
          map.addLayer({ id: "mask-fill", type: "fill", source: "mask", paint: { "fill-color": "#F2EFE7", "fill-opacity": 0.96 } }, "area-fill");
          map.addLayer({ id: "mask-line", type: "line", source: "mask", paint: { "line-color": "#173D32", "line-width": 1.6, "line-opacity": 0.65 } }, "area-fill");
        })
        .catch(() => {});
      setReady(true);
    });

    // Hover: highlight the upazila and show its name and count.
    map.on("mousemove", "area-fill", (e) => {
      const f = e.features?.[0];
      if (!f) return;
      const key = String(f.properties.pcode);
      if (hovered !== key) {
        if (hovered) map.setFeatureState({ source: "areas", id: hovered }, { hover: false });
        hovered = key;
        map.setFeatureState({ source: "areas", id: key }, { hover: true });
      }
      if (!live.current.onPickPoint) map.getCanvas().style.cursor = "pointer";
      popup.setLngLat(e.lngLat).setDOMContent(areaTip(f.properties as AreaLike, live.current.bn)).addTo(map);
    });
    map.on("mouseleave", "area-fill", () => {
      if (hovered) map.setFeatureState({ source: "areas", id: hovered }, { hover: false });
      hovered = null;
      popup.remove();
      map.getCanvas().style.cursor = live.current.onPickPoint ? "crosshair" : "";
    });
    map.on("click", (e) => {
      const pick = live.current.onPickPoint;
      if (pick) return pick({ lng: e.lngLat.lng, lat: e.lngLat.lat });
      const f = map.queryRenderedFeatures(e.point, { layers: ["area-fill"] })[0];
      if (f) live.current.onSelect({ kind: "area", id: String(f.properties.pcode) });
    });

    return () => {
      popup.remove();
      teamsOnMap.forEach((m) => m.marker.remove());
      teamsOnMap.clear();
      peopleOnMap.forEach((m) => m.remove());
      peopleOnMap.clear();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (map) map.getCanvas().style.cursor = onPickPoint ? "crosshair" : "";
  }, [onPickPoint]);

  // ---------- upazila shapes: only the districts that have an area ----------
  useEffect(() => {
    const wanted = Array.from(new Set(areas.map(districtOf))).filter((d) => !asked.current.has(d));
    if (!wanted.length) return;
    wanted.forEach((d) => asked.current.add(d));
    Promise.all(
      wanted.map((d) =>
        loadUpazilas(d)
          .then((fc) => fc.features.forEach((f) => f.geometry && shapes.current.set(String(f.properties?.pcode), f.geometry)))
          .catch(() => asked.current.delete(d)) // try again on the next update
      )
    ).then(() => setShapesVersion((v) => v + 1)); // no cancel: the shapes are cached for any later render
  }, [areas]);

  useEffect(() => {
    if (!ready) return;
    (mapRef.current?.getSource("areas") as maplibregl.GeoJSONSource | undefined)?.setData(areaFeatures(areas, shapes.current));
  }, [ready, areas, shapesVersion]);

  useEffect(() => {
    if (!ready) return;
    mapRef.current?.setFilter("area-sel", ["==", ["get", "pcode"], selected?.kind === "area" ? selected.id : ""]);
  }, [ready, selected]);

  // ---------- people: HTML pins and count bubbles read from the clustered source ----------
  const syncPeople = useCallback(() => {
    const map = mapRef.current;
    if (!map || !map.getSource("people")) return;
    const { selected: sel, bn: b } = live.current;
    const want = new Map<string, GeoJSON.Feature>();
    for (const f of map.querySourceFeatures("people")) {
      const p = f.properties || {};
      const key = p.cluster
        ? `c:${p.cluster_id}:${p.point_count}:${p.crit}:${b}`
        : `p:${p.id}:${p.priority}:${p.people}:${p.approximate}:${sel?.kind === "person" && sel.id === p.id}:${b}`;
      want.set(key, f);
    }
    peopleMarkers.current.forEach((m, key) => {
      if (!want.has(key)) {
        m.remove();
        peopleMarkers.current.delete(key);
      }
    });
    want.forEach((f, key) => {
      if (peopleMarkers.current.has(key)) return;
      const p = f.properties || {};
      const at = (f.geometry as GeoJSON.Point).coordinates as [number, number];
      let el: HTMLButtonElement;
      if (p.cluster) {
        el = clusterBubble(p.point_count, p.crit || 0, p.urg || 0, b);
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          (map.getSource("people") as maplibregl.GeoJSONSource)
            .getClusterExpansionZoom(p.cluster_id)
            .then((z) => map.easeTo({ center: at, zoom: Math.min(z + 0.4, 16), duration: 650 }))
            .catch(() => {});
        });
      } else {
        el = personPin(p as never, sel?.kind === "person" && sel.id === p.id, b, motionOk());
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          live.current.onSelect({ kind: "person", id: String(p.id) });
        });
      }
      const label = el.getAttribute("aria-label");
      const marker = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(at).addTo(map);
      if (label) el.setAttribute("aria-label", label); // MapLibre puts its own label on markers
      peopleMarkers.current.set(key, marker);
    });
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const onData = (e: maplibregl.MapSourceDataEvent) => {
      if (e.sourceId === "people" && e.isSourceLoaded) syncPeople();
    };
    map.on("sourcedata", onData);
    map.on("moveend", syncPeople);
    return () => {
      map.off("sourcedata", onData);
      map.off("moveend", syncPeople);
    };
  }, [ready, syncPeople]);

  useEffect(() => {
    if (!ready) return;
    (mapRef.current?.getSource("people") as maplibregl.GeoJSONSource | undefined)?.setData(peopleFeatures(people));
  }, [ready, people]);

  useEffect(() => {
    if (ready) syncPeople();
  }, [ready, selected, bn, syncPeople]);

  // ---------- team badges: one marker per team, refilled only when its look changes ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const now = Date.now();
    const seen = new Set<string>();
    for (const t of teams) {
      seen.add(t.id);
      if (!isFull(t) && t.position) {
        const to: [number, number] = [t.position.lng, t.position.lat];
        const g = glides.current.get(t.id);
        if (!g) glides.current.set(t.id, { from: to, to, t0: now });
        else if (g.to[0] !== to[0] || g.to[1] !== to[1]) glides.current.set(t.id, { from: teamPos(t, now) ?? to, to, t0: now });
      }
      const pos = teamPos(t, now);
      const isSel = selected?.kind === "team" && selected.id === t.id;
      const look = `${t.name}|${t.color}|${t.status}|${t.demo}|${isSel}|${bn}`;
      let m = teamMarkers.current.get(t.id);
      if (!m) {
        const el = document.createElement("button");
        el.type = "button";
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          live.current.onSelect({ kind: "team", id: t.id });
        });
        const marker = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(pos ?? [90.4, 23.8]);
        m = { marker, el, look: "", shown: false };
        teamMarkers.current.set(t.id, m);
      }
      if (m.look !== look) {
        paintTeamBadge(m.el, t, isSel, bn);
        m.look = look;
      }
      // A team with no known position stays off the map. addTo re-inserts the element, so only once.
      if (pos && !m.shown) {
        m.marker.setLngLat(pos).addTo(map);
        m.el.setAttribute("aria-label", teamLabel(t, bn)); // addTo puts MapLibre's generic label back
        m.shown = true;
      } else if (!pos && m.shown) {
        m.marker.remove();
        m.shown = false;
      }
    }
    teamMarkers.current.forEach((m, id) => {
      if (!seen.has(id)) {
        m.marker.remove();
        teamMarkers.current.delete(id);
        glides.current.delete(id);
      }
    });
  }, [ready, teams, selected, bn, teamPos]);

  // ---------- every frame: glide the badges; a few times a second: the routes still ahead and their dashes ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const motion = motionOk();
    let raf = 0;
    let lastRoutes = 0;
    let lastDash = 0;
    let step = 0;
    const frame = () => {
      const now = Date.now();
      for (const t of teamsRef.current) {
        const pos = teamPos(t, now);
        if (pos) teamMarkers.current.get(t.id)?.marker.setLngLat(pos);
      }
      if (now - lastRoutes > 250) {
        lastRoutes = now;
        const sel = live.current.selected;
        const features: GeoJSON.Feature[] = [];
        for (const t of teamsRef.current) {
          if (!isFull(t) || !t.order) continue;
          const fraction = teamFraction(t, now);
          if (fraction === null) continue;
          const rest = remainingRoute(t.order.route, fraction);
          if (rest.length < 2) continue;
          const isSel = sel?.kind === "team" && sel.id === t.id;
          features.push({ type: "Feature", geometry: { type: "LineString", coordinates: rest }, properties: { color: t.color || "#173D32", sel: isSel } });
        }
        (map.getSource("routes") as maplibregl.GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features });
      }
      if (motion && now - lastDash > 90 && map.getLayer("route-dash")) {
        lastDash = now;
        step = (step + 1) % DASH_STEPS.length;
        map.setPaintProperty("route-dash", "line-dasharray", DASH_STEPS[step]);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [ready, teamPos]);

  // ---------- fly and fit ----------
  const fitAll = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const now = Date.now();
    const b = new maplibregl.LngLatBounds();
    teamsRef.current.forEach((t) => {
      const p = teamPos(t, now);
      if (p) b.extend(p);
    });
    people.forEach((p) => b.extend([p.lng, p.lat]));
    areas.forEach((a) => {
      const g = shapes.current.get(a.pcode);
      if (g) {
        const [w, s, e, n] = geometryBounds(g);
        b.extend([w, s]).extend([e, n]);
      }
    });
    map.resize(); // the container may have changed size since the map was made
    if (b.isEmpty()) map.fitBounds(BANGLADESH_BBOX, { padding: 24, duration: 900 });
    else map.fitBounds(b, { padding: { top: 70, bottom: 60, left: 60, right: 70 }, maxZoom: 12, duration: 1100 });
  }, [people, areas, teamPos]);

  useEffect(() => {
    if (!ready || fitted.current || !state || shapesVersion === 0) return;
    fitted.current = true;
    fitAll();
  }, [ready, state, shapesVersion, fitAll]);

  const flyTo = useCallback((s: Selection) => {
    const map = mapRef.current;
    if (!map) return;
    const opts = { duration: 1200, essential: true, curve: 1.5 };
    if (s.kind === "team") {
      const t = teamsRef.current.find((x) => x.id === s.id);
      const p = t && teamPos(t, Date.now());
      if (p) map.flyTo({ ...opts, center: p, zoom: Math.max(map.getZoom(), 12.5) });
    } else if (s.kind === "person") {
      const p = people.find((x) => x.id === s.id);
      if (p) map.flyTo({ ...opts, center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 14) });
    } else {
      const g = shapes.current.get(s.id);
      const a = areas.find((x) => x.pcode === s.id) as (AreaLike & { center?: { lng: number; lat: number } }) | undefined;
      if (g) map.fitBounds(geometryBounds(g), { padding: 60, maxZoom: 12.5, duration: 1200 });
      else if (a?.center) map.flyTo({ ...opts, center: [a.center.lng, a.center.lat], zoom: 11 });
    }
  }, [people, areas, teamPos]);

  useImperativeHandle(ref, () => ({ flyTo, fitAll }), [flyTo, fitAll]);

  const legend: (keyof typeof STATE_TEXT)[] = ["red", "amber", "green", "over"];
  return (
    <div className="relative h-full w-full overflow-hidden">
      <div ref={containerRef} className="h-full w-full" />
      <button
        type="button"
        onClick={fitAll}
        className="absolute right-[10px] top-[84px] z-10 flex h-[29px] w-[29px] items-center justify-center rounded-[4px] bg-white text-slate-700 shadow-[0_0_0_2px_rgba(0,0,0,.1)] hover:bg-slate-50"
        aria-label={bn ? "সব দেখুন" : "Show everything"}
        title={bn ? "সব দেখুন" : "Show everything"}
      >
        <Maximize2 className="h-4 w-4" />
      </button>
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-xl bg-white/92 px-3 py-2 text-[11.5px] font-semibold text-slate-700 shadow-md backdrop-blur">
        {legend.map((k) => (
          <div key={k} className="flex items-center gap-2 leading-5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: STATE_COLOR[k] }} />
            {tr(STATE_TEXT[k], bn)}
          </div>
        ))}
        <div className="mt-1 border-t border-slate-200 pt-1 text-[10.5px] text-slate-500">
          {bn ? "ডেমো: ড্যাশ সীমানা ও “ডেমো” চিহ্ন" : "Demo: dashed outline, “demo” tag"}
        </div>
      </div>
      {!state && (
        <div className="absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-slate-700 shadow animate-pulse">
          {bn ? "লাইভ তথ্য আসছে…" : "Loading the live picture…"}
        </div>
      )}
    </div>
  );
});
