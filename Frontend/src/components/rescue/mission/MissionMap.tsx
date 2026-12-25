"use client";

// The Mission board's map. Bangladesh only (everything outside is covered), flat or 3D, and one thing
// at a time: the flooded zones, or one zone with its people, its teams and their routes.
//   zone colour   what the moderator has to do there (STEP in zones.ts)
//   3D towers     people waiting: the taller, the more
//   team lines    one colour per team, white edge, arrows; solid = moving, dashed = planned

import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { BANGLADESH_BBOX, GEO_ATTRIBUTION, loadDistricts, loadMask, loadRivers, loadUpazilas } from "../../map/geoData";
import { focusMask } from "../commandMapExtras";
import { EMPTY_FC, geometryBounds, remainingRoute, teamFraction } from "../commandMapLayers";
import { teamPositionAt } from "@/lib/opsGeo";
import { PRIORITY_STYLE } from "@/lib/rescueLabels";
import type { OpsTeam } from "@/services/operations";
import { n, prefersReducedMotion } from "./small";
import { STEP, isReady, minutesLeft, onJob, shortName, teamLetter, waitingGroups, type Zone } from "./zones";

/** A route not started yet: planned, or the team is called and getting ready. */
export interface PlanLine { teamId: string; groupId: string; color: string; coords: [number, number][] }
export interface MissionMapHandle {
  /** The zone under a point of the screen, or null. */
  zoneAt(clientX: number, clientY: number): string | null;
  showCountry(): void;
}

interface Props {
  bn: boolean;
  zones: Zone[];
  /** Every team to draw (the board has already dropped the ones this viewer cannot see). */
  teams: OpsTeam[];
  nameOf: (pcode: string) => string;
  focus: string | null;
  threeD: boolean;
  /** A team is in the hand: zones light up as places to put it. */
  placing: boolean;
  hot: string | null;
  plan: PlanLine[];
  selectedGroup: string | null;
  onZone: (pcode: string) => void;
  onGroup: (id: string) => void;
  onTeam: (id: string) => void;
  onTeamGrab: (id: string, e: PointerEvent) => void;
}

type Feature = GeoJSON.Feature;
const fc = (features: Feature[]): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });
const TICK_MS = 1000;
const TOWER_REGION_M = 6500;
const TOWER_ZONE_M = 350;

/** A six-sided tower base around a point, `r` metres wide. */
function hexagon(lng: number, lat: number, r: number): GeoJSON.Polygon {
  const ring = Array.from({ length: 7 }, (_, i) => {
    const a = (Math.PI / 3) * (i % 6);
    return [lng + (Math.cos(a) * r) / (111320 * Math.cos((lat * Math.PI) / 180)), lat + (Math.sin(a) * r) / 110540];
  });
  return { type: "Polygon", coordinates: [ring] };
}

function arrowImage(): ImageData {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d")!;
  g.strokeStyle = "#fff";
  g.lineWidth = 6;
  g.lineCap = g.lineJoin = "round";
  g.beginPath();
  g.moveTo(11, 7);
  g.lineTo(21, 16);
  g.lineTo(11, 25);
  g.stroke();
  return g.getImageData(0, 0, 32, 32);
}

const set = (map: maplibregl.Map, id: string, data: GeoJSON.FeatureCollection) => (map.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData(data);

export const MissionMap = forwardRef<MissionMapHandle, Props>(function MissionMap(props, ref) {
  const { bn, zones, teams, nameOf, focus, threeD, placing, hot, plan, selectedGroup } = props;
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const shapes = useRef(new Map<string, Feature>());
  const badges = useRef(new Map<string, { m: maplibregl.Marker; el: HTMLButtonElement; inner: HTMLSpanElement }>());
  const pins = useRef(new Map<string, { m: maplibregl.Marker; el: HTMLButtonElement; inner: HTMLSpanElement }>());
  const latest = useRef(props);
  latest.current = props;

  // ---------- the map itself, once ----------
  useEffect(() => {
    if (!box.current || mapRef.current) return;
    let gone = false;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: box.current, bounds: BANGLADESH_BBOX, fitBoundsOptions: { padding: 24 },
        maxBounds: [[78, 14], [102, 33]], minZoom: 4.8, maxZoom: 15, maxPitch: 60, dragRotate: false, attributionControl: false,
        style: {
          version: 8,
          sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' } },
          layers: [
            { id: "bg", type: "background", paint: { "background-color": "#DCE8EA" } },
            // Streets only close in, and quiet, so the team lines stay the clearest thing on the map.
            { id: "osm", type: "raster", source: "osm", minzoom: 8.6, paint: { "raster-saturation": -0.6, "raster-opacity": ["interpolate", ["linear"], ["zoom"], 8.6, 0, 9.6, 0.8], "raster-contrast": -0.1, "raster-brightness-min": 0.2 } },
          ],
        },
      });
    } catch {
      setFailed(true);
      return;
    }
    mapRef.current = map;
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: GEO_ATTRIBUTION }), "bottom-right");
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    map.once("idle", () => { const c = box.current?.querySelector(".maplibregl-ctrl-attrib"); c?.classList.remove("maplibregl-compact-show"); c?.removeAttribute("open"); });

    map.once("style.load", async () => {
      try {
        const [districts, mask, rivers] = await Promise.all([loadDistricts(), loadMask(), loadRivers()]);
        if (gone) return;
        for (const f of districts.features) shapes.current.set(String(f.properties?.pcode), f);
        map.addImage("arrow", arrowImage(), { pixelRatio: 2 });
        const src = (id: string, data: GeoJSON.FeatureCollection = EMPTY_FC) => map.addSource(id, { type: "geojson", data });
        src("districts", districts);
        src("rivers", rivers);
        src("mask", mask);
        for (const id of ["zones", "dim", "upazilas", "towers", "routes", "past", "plan", "people"]) src(id);
        const clear = (a: number, b: number) => ["interpolate", ["linear"], ["zoom"], 8.6, a, 9.8, b] as unknown as number;
        map.addLayer({ id: "land", type: "fill", source: "districts", paint: { "fill-color": "#F6F8F3", "fill-opacity": clear(1, 0) } });
        map.addLayer({ id: "rivers", type: "line", source: "rivers", paint: { "line-color": "#8CC3DA", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.8, 10, 2.4], "line-opacity": 0.8 } });
        map.addLayer({ id: "zone-fill", type: "fill", source: "zones", paint: { "fill-color": ["get", "color"], "fill-opacity": ["case", ["get", "focus"], 0.03, ["get", "hot"], 0.6, 0.3] } });
        map.addLayer({ id: "borders", type: "line", source: "districts", paint: { "line-color": "#B9C6C0", "line-width": 0.8 } });
        map.addLayer({ id: "upazilas", type: "line", source: "upazilas", paint: { "line-color": "#53706A", "line-width": 1, "line-dasharray": [3, 2], "line-opacity": 0.7 } });
        map.addLayer({ id: "dim", type: "fill", source: "dim", paint: { "fill-color": "#EAF0EF", "fill-opacity": 0.78 } });
        map.addLayer({ id: "outside", type: "fill", source: "mask", paint: { "fill-color": "#DCE8EA" } });
        map.addLayer({ id: "coast", type: "line", source: "mask", paint: { "line-color": "#24505E", "line-width": 1.6 } });
        map.addLayer({ id: "zone-line", type: "line", source: "zones", layout: { "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": ["case", ["any", ["get", "focus"], ["get", "hot"]], 4, 2] } });
        map.addLayer({ id: "towers", type: "fill-extrusion", source: "towers", layout: { visibility: "none" }, paint: { "fill-extrusion-color": ["get", "color"], "fill-extrusion-height": ["get", "h"], "fill-extrusion-opacity": 0.86 } });
        const line = { "line-cap": "round", "line-join": "round" } as const;
        const w = (a: number, b: number) => ["interpolate", ["linear"], ["zoom"], 7, a, 12, b] as unknown as number;
        map.addLayer({ id: "past", type: "line", source: "past", layout: line, paint: { "line-color": ["get", "color"], "line-width": w(2, 4), "line-opacity": 0.35 } });
        map.addLayer({ id: "plan-edge", type: "line", source: "plan", layout: line, paint: { "line-color": "#fff", "line-width": w(6, 10) } });
        map.addLayer({ id: "plan", type: "line", source: "plan", layout: { "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": w(3, 5), "line-dasharray": [2, 1.4] } });
        map.addLayer({ id: "routes-edge", type: "line", source: "routes", layout: line, paint: { "line-color": "#fff", "line-width": w(7, 12) } });
        map.addLayer({ id: "routes", type: "line", source: "routes", layout: line, paint: { "line-color": ["get", "color"], "line-width": w(4, 7.5) } });
        map.addLayer({ id: "routes-arrow", type: "symbol", source: "routes", layout: { "symbol-placement": "line", "symbol-spacing": 70, "icon-image": "arrow", "icon-size": ["interpolate", ["linear"], ["zoom"], 7, 0.45, 12, 0.7], "icon-allow-overlap": true } });
        map.addLayer({ id: "people", type: "circle", source: "people", paint: {
          "circle-color": ["get", "color"], "circle-stroke-color": ["get", "ring"], "circle-stroke-width": ["case", ["get", "big"], 5, 1.5],
          "circle-opacity": ["get", "faint"], "circle-stroke-opacity": ["get", "faint"], "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, ["+", 4, ["*", 0.5, ["min", ["get", "n"], 10]]], 13, ["+", 9, ["*", 0.9, ["min", ["get", "n"], 10]]]],
          "circle-pitch-alignment": "viewport",
        } });

        const zoneUnder = (p: maplibregl.PointLike) => (map.queryRenderedFeatures(p, { layers: ["zone-fill"] })[0]?.properties?.pcode as string) ?? null;
        map.on("click", (e) => {
          const r = 6;
          const hit = map.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: ["people"] })[0];
          if (hit && !latest.current.placing) return latest.current.onGroup(String(hit.properties?.id));
          const z = zoneUnder(e.point);
          if (z && z !== latest.current.focus) latest.current.onZone(z);
        });
        map.on("mousemove", (e) => { map.getCanvas().style.cursor = map.queryRenderedFeatures(e.point, { layers: ["people", "zone-fill"] }).length ? "pointer" : ""; });
        setReady(true);
      } catch {
        if (!gone) setFailed(true);
      }
    });
    const badgeMap = badges.current;
    const pinMap = pins.current;
    return () => {
      gone = true;
      map.remove();
      mapRef.current = null;
      badgeMap.clear();
      pinMap.clear();
    };
  }, []);

  // ---------- where to look ----------
  const zoneKey = zones.map((z) => z.pcode).sort().join();
  const look = useCallback((where: "country" | "zones" | string, animate = true) => {
    const map = mapRef.current;
    if (!map) return;
    let b = [...BANGLADESH_BBOX];
    const wanted = where === "zones" ? latest.current.zones.map((z) => z.pcode) : where === "country" ? [] : [where];
    const one = where !== "zones" && where !== "country" ? latest.current.zones.find((z) => z.pcode === where) : null;
    // One zone: come close to its people and teams, so the routes between them are large and clear.
    const spots = one ? [...one.groups, ...one.teams.map((t) => t.position ?? t.base).filter((x): x is { lng: number; lat: number } => !!x)] : [];
    // Routes to show? Then they decide where to look; else everyone in the zone does.
    const lines = one ? [...latest.current.plan.map((p) => p.coords), ...one.teams.filter((t) => t.status === "en_route" && t.order).map((t) => t.order!.route)].flat() : [];
    if (lines.length > 1) spots.splice(0, spots.length, ...lines.map(([lng, lat]) => ({ lng, lat })));
    const boxes = spots.length > 1
      ? [[Math.min(...spots.map((x) => x.lng)), Math.min(...spots.map((x) => x.lat)), Math.max(...spots.map((x) => x.lng)), Math.max(...spots.map((x) => x.lat))]]
      : wanted.map((p) => shapes.current.get(p)?.geometry).filter(Boolean).map((g) => geometryBounds(g as GeoJSON.Geometry) as number[]);
    if (boxes.length) b = [Math.min(...boxes.map((x) => x[0])), Math.min(...boxes.map((x) => x[1])), Math.max(...boxes.map((x) => x[2])), Math.max(...boxes.map((x) => x[3]))];
    const tilt = latest.current.threeD;
    map.fitBounds(b as [number, number, number, number], { padding: { top: 64, bottom: 56, left: 48, right: 56 }, pitch: tilt ? 52 : 0, bearing: tilt ? -14 : 0, duration: animate && !prefersReducedMotion() ? 900 : 0, maxZoom: 13 });
  }, []);
  const first = useRef(true);
  // New routes in the open zone: go and look at them. (A moving team does not move the map.)
  const linesKey = focus ? plan.map((p) => `${p.teamId}>${p.groupId}`).sort().join() : "";
  useEffect(() => {
    if (!ready || !zoneKey) return;
    look(focus ?? "zones", !first.current);
    first.current = false;
  }, [ready, focus, zoneKey, look]);
  useEffect(() => { if (ready && focus && linesKey) look(focus); }, [ready, focus, linesKey, look]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.setLayoutProperty("towers", "visibility", threeD ? "visible" : "none");
    if (threeD) map.dragRotate.enable();
    else map.dragRotate.disable();
    map.easeTo({ pitch: threeD ? 52 : 0, bearing: threeD ? -14 : 0, duration: prefersReducedMotion() ? 0 : 700 });
  }, [threeD, ready]);

  useImperativeHandle(ref, () => ({
    zoneAt(x, y) {
      const map = mapRef.current;
      const r = map?.getCanvas().getBoundingClientRect();
      if (!map || !ready || !r || x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
      return (map.queryRenderedFeatures([x - r.left, y - r.top], { layers: ["zone-fill"] })[0]?.properties?.pcode as string) ?? null;
    },
    showCountry: () => look("country"),
  }), [ready, look]);

  // ---------- zones, people, towers ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    set(map, "zones", fc(zones.filter((z) => !focus || z.pcode === focus).flatMap((z) => {
      const f = shapes.current.get(z.pcode);
      return f ? [{ type: "Feature" as const, geometry: f.geometry, properties: { pcode: z.pcode, color: STEP[z.step].color, focus: z.pcode === focus, hot: z.pcode === hot } }] : [];
    })));
    const max = Math.max(1, ...zones.map((z) => z.waiting));
    const inZone = zones.find((z) => z.pcode === focus);
    const areaMax = Math.max(1, ...(inZone?.areas ?? []).map((a) => a.waiting));
    set(map, "towers", fc(inZone
      ? inZone.areas.map((a) => ({ type: "Feature" as const, geometry: hexagon(a.lng, a.lat, TOWER_ZONE_M), properties: { color: STEP[inZone.step].color, h: 250 + 2300 * (a.waiting / areaMax) } }))
      : zones.filter((z) => z.waiting > 0).map((z) => ({ type: "Feature" as const, geometry: hexagon(z.center.lng, z.center.lat, TOWER_REGION_M), properties: { color: STEP[z.step].color, h: 6000 + 48000 * (z.waiting / max) } }))));
    // Whoever a team is going to stands out, ringed in the team's colour; the others step back.
    const target = new Map(plan.map((p) => [p.groupId, p.color]));
    for (const t of teams) {
      const to = t.assignment?.group_id ?? (t.order?.leg === "out" && onJob(t) ? t.order.target.ref : null);
      if (to) target.set(to, t.color || "#173D32");
    }
    const routed = (inZone?.groups ?? []).some((g) => target.has(g.id));
    const open = new Set(inZone ? waitingGroups(inZone).map((g) => g.id) : []);
    set(map, "people", fc((inZone?.groups ?? []).map((g) => ({
      type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [g.lng, g.lat] },
      properties: { id: g.id, n: g.people, color: PRIORITY_STYLE[g.priority].color, ring: target.get(g.id) ?? (g.id === selectedGroup ? "#0B1F1A" : "#fff"), big: target.has(g.id) || g.id === selectedGroup, faint: target.has(g.id) || g.id === selectedGroup ? 1 : routed || !open.has(g.id) ? 0.38 : 1 },
    }))));
    map.setPaintProperty("towers", "fill-extrusion-opacity", inZone ? 0.5 : 0.86);
  }, [zones, focus, hot, selectedGroup, plan, teams, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const f = focus ? shapes.current.get(focus) : null;
    set(map, "dim", f ? focusMask(f.geometry as never) : EMPTY_FC);
    set(map, "upazilas", EMPTY_FC);
    let gone = false;
    if (focus) loadUpazilas(focus).then((u) => { if (!gone && mapRef.current) set(mapRef.current, "upazilas", u); }).catch(() => {});
    return () => { gone = true; };
  }, [focus, ready]);

  // ---------- zone badges ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const keep = new Set<string>();
    for (const z of zones) {
      if (focus) continue;
      keep.add(z.pcode);
      let b = badges.current.get(z.pcode);
      if (!b) {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "rk-zone-badge";
        el.dataset.zone = z.pcode;
        const inner = document.createElement("span");
        el.appendChild(inner);
        el.addEventListener("click", (e) => { e.stopPropagation(); latest.current.onZone(z.pcode); });
        b = { el, inner, m: new maplibregl.Marker({ element: el }).setLngLat([z.center.lng, z.center.lat]).addTo(map) };
        badges.current.set(z.pcode, b);
      }
      b.m.setLngLat([z.center.lng, z.center.lat]);
      const look3 = STEP[z.step];
      b.el.style.setProperty("--c", look3.color);
      b.el.classList.toggle("is-hot", hot === z.pcode);
      b.el.classList.toggle("is-open", placing);
      const name = nameOf(z.pcode);
      b.inner.replaceChildren(
        Object.assign(document.createElement("b"), { textContent: name }),
        Object.assign(document.createElement("i"), { textContent: z.waiting ? `${n(z.waiting, bn)} ${bn ? "জন" : "waiting"}` : look3[bn ? "bn" : "en"] }),
      );
      if (z.teams.length) {
        const row = document.createElement("span");
        row.className = "rk-zone-badge-teams";
        for (const t of z.teams.slice(0, 6)) {
          const d = document.createElement("u");
          d.style.background = t.color || "#173D32";
          d.textContent = teamLetter(t.name);
          row.appendChild(d);
        }
        b.inner.appendChild(row);
      }
      // MapLibre writes its own aria-label when the marker is added: say what it is afterwards.
      b.el.setAttribute("aria-label", bn
        ? `${name}: ${n(z.waiting, bn)} জন অপেক্ষায়, ${n(z.teams.length, bn)}টি দল। ${look3.bn}`
        : `${name}: ${z.waiting} people waiting, ${z.teams.length} ${z.teams.length === 1 ? "team" : "teams"}. ${look3.en}`);
    }
    for (const [k, b] of Array.from(badges.current)) if (!keep.has(k)) { b.m.remove(); badges.current.delete(k); }
  }, [zones, focus, hot, placing, bn, nameOf, ready]);

  // ---------- teams and their routes: redrawn every second, so they glide ----------
  const visible = useMemo(() => teams.filter((t) => (focus ? t.zone === focus || zones.find((z) => z.pcode === focus)?.groups.some((g) => g.team_id === t.id || g.assignment?.team_id === t.id) : onJob(t))), [teams, focus, zones]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const draw = () => {
      if (document.hidden) return;
      const now = Date.now();
      const ahead: Feature[] = [];
      const past: Feature[] = [];
      const keep = new Set<string>();
      for (const t of visible) {
        const at = teamPositionAt(t, now);
        if (!at) continue;
        const color = t.color || "#173D32";
        const f = teamFraction(t, now);
        if (f !== null && t.order) {
          const rest = remainingRoute(t.order.route, f);
          if (rest.length > 1) ahead.push({ type: "Feature", geometry: { type: "LineString", coordinates: rest }, properties: { color } });
          past.push({ type: "Feature", geometry: { type: "LineString", coordinates: t.order.route }, properties: { color } });
        }
        keep.add(t.id);
        let p = pins.current.get(t.id);
        if (!p) {
          const el = document.createElement("button");
          el.type = "button";
          el.className = "rk-team-pin";
          const inner = document.createElement("span");
          el.appendChild(inner);
          el.addEventListener("click", (e) => { e.stopPropagation(); latest.current.onTeam(t.id); });
          el.addEventListener("pointerdown", (e) => latest.current.onTeamGrab(t.id, e));
          p = { el, inner, m: new maplibregl.Marker({ element: el }).setLngLat(at).addTo(map) };
          pins.current.set(t.id, p);
        }
        p.m.setLngLat(at);
        // In the overview a team is a small dot on its route: the zone names must stay readable.
        p.el.classList.toggle("is-small", !focus);
        const left = minutesLeft(t, now);
        const tag = t.assignment?.status === "assigned" ? (bn ? "ডাকা হয়েছে" : "called")
          : left !== null ? (t.status === "returning" ? (bn ? "ফিরছে" : "coming back") : bn ? `${n(left, bn)} মিনিট` : `${left} min`)
          : t.status === "on_site" ? (bn ? "সাহায্য করছে" : "helping") : isReady(t) ? (bn ? "প্রস্তুত" : "ready") : "";
        const key = `${teamLetter(t.name)}|${color}|${tag}`;
        if (p.el.dataset.k !== key) {
          p.el.dataset.k = key;
          p.el.style.setProperty("--c", color);
          p.inner.replaceChildren(Object.assign(document.createElement("b"), { textContent: teamLetter(t.name) }), Object.assign(document.createElement("i"), { textContent: tag }));
          p.el.setAttribute("aria-label", `${bn ? "দল" : "Team"} ${shortName(t.name)}: ${tag}`);
        }
      }
      for (const [k, p] of Array.from(pins.current)) if (!keep.has(k)) { p.m.remove(); pins.current.delete(k); }
      set(map, "routes", fc(ahead));
      set(map, "past", fc(past));
    };
    draw();
    const timer = window.setInterval(draw, TICK_MS);
    return () => window.clearInterval(timer);
  }, [visible, focus, bn, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (map && ready) set(map, "plan", fc(plan.map((p) => ({ type: "Feature" as const, geometry: { type: "LineString" as const, coordinates: p.coords }, properties: { color: p.color } }))));
  }, [plan, ready]);

  if (failed) {
    return (
      <p role="alert" className="flex h-full items-center justify-center bg-[#DCE8EA] p-6 text-center text-sm font-semibold text-rk-forest">
        {bn ? "মানচিত্র খোলা যায়নি। পাশের তালিকা থেকে সব কাজ করা যাবে।" : "The map could not open. You can still do everything from the list."}
      </p>
    );
  }
  return <div ref={box} data-testid="mission-map" data-ready={ready} data-3d={threeD} role="region" aria-label={bn ? "উদ্ধার মানচিত্র" : "Rescue map"} className="h-full w-full" />;
});
