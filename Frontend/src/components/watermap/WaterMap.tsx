"use client";

// The picture map: rain falling, rivers moving, real flood water, and a real flood played day by day.
// One idea per picture, one sentence on top, one small key. Every value is real: the forecast, FFWC's measured levels,
// or the stored record of a past flood. Anything missing is drawn as "No data", never as dry or calm.

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { ArrowDown, ArrowRight, ArrowUp, CalendarDays, ChevronLeft, ChevronRight, CircleHelp, CloudRain, CloudSun, Droplets, Loader2, Maximize2, Minimize2, Pause, Play, Sun, Waves, X } from "lucide-react";
import type { Language } from "@/lib/translations";
import { DISTRICTS_BN, toBnNum } from "@/lib/translations";
import { LEVELS, LEVEL_ORDER, type FloodLevel } from "@/lib/levels";
import { getScenarioHistory, getSimulation, type PastPeriod, type Simulation } from "@/services/scenario";
import { getGaugeLevels, type GaugeLevels, type GaugeStation } from "@/services/official";
import { getWaterMap, getWaterPictures, type RiverSite, type WaterMapData, type WaterPictures } from "@/services/waterMap";
import { dhakaToday } from "@/lib/dates";
import districtList from "@/data/district_list.json";
import { BANGLADESH_BBOX, GEO_ATTRIBUTION, loadDistricts, loadIndex, loadMask, loadRivers, type Place } from "../map/geoData";
import { AskRokkha } from "../history/FloodReportChat";
import { CalendarDatePicker } from "../ui/CalendarDatePicker";
import { RainDrops } from "./rainDrops";
import { DEPTH, GAUGE, RAIN, RIVER_NAME, TREND, UNKNOWN, fullness, gaugeState, joinLines, rainClass, trendOf, type RainClass, type Words } from "./scales";

export type WaterView = "rain" | "rivers" | "water" | "story";

const COUNTRY_SQKM = 147_570;
const FLOW: number[][] = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0], [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5]];
const NAME_EN = new Map((districtList as { districts: { pcode: string; name: string }[] }).districts.map((d) => [d.pcode, d.name]));
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const key = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const isDay = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
// Days certain to be on record, used until the server says how far its record goes.
const OPEN_DAYS = { first: "2016-02-03", last: "2025-12-31" };
const still = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Gauge = GaugeStation & { lat: number; lng: number; latest: { date: string; level_m: number }; below_danger_m: number };
type Pick = { kind: "district"; pcode: string } | { kind: "river"; id: string } | { kind: "gauge"; id: string } | null;

async function locatedGauges(): Promise<{ table: GaugeLevels; gauges: Gauge[] }> {
  const [table, places] = await Promise.all([
    getGaugeLevels(),
    fetch("/data/ffwc/ffwc_stations.json").then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<{ stations: { station: string; location: null | { lat: number; lng: number; quality: string } }[] }>; }),
  ]);
  // A gauge is drawn only where its town is known; one known only by district would point at the wrong river.
  const at = new Map(places.stations.filter((s) => s.location?.quality === "town-level").map((s) => [key(s.station), s.location!]));
  const gauges = table.stations.flatMap((s) => {
    const p = at.get(key(s.station));
    return p && s.latest && s.below_danger_m != null ? [{ ...s, lat: p.lat, lng: p.lng } as Gauge] : [];
  });
  return { table, gauges };
}

const RainIcon: React.FC<{ c: RainClass; className?: string }> = ({ c, className = "h-6 w-6" }) =>
  c.id === "unknown" ? <CircleHelp className={className} aria-hidden="true" />
    : c.id === "dry" ? <Sun className={className} style={{ color: "#E0A100" }} aria-hidden="true" />
      : c.id === "light" ? <CloudSun className={className} style={{ color: "#3F8FC4" }} aria-hidden="true" />
        : <CloudRain className={className} style={{ color: c.id === "rain" ? "#2F86C9" : c.color }} aria-hidden="true" />;

/** A glass of water: how full the river is next to its other stored days. */
const Glass: React.FC<{ pct: number; color: string; size?: number }> = ({ pct, color, size = 34 }) => {
  const h = Math.max(3, (Math.min(100, pct) / 100) * 30);
  return (
    <svg width={size} height={(size * 40) / 34} viewBox="0 0 34 40" aria-hidden="true">
      <path d="M4 3h26l-3 34H7z" fill="#fff" stroke="#475569" strokeWidth="2" strokeLinejoin="round" />
      <clipPath id={`g${Math.round(pct)}`}><path d="M5.6 4.6h22.8l-2.8 31H8.4z" /></clipPath>
      <rect x="4" y={36 - h} width="26" height={h} fill={color} clipPath={`url(#g${Math.round(pct)})`} />
    </svg>
  );
};

export function WaterMap({ lang, view, flood, onFlood }: { lang: Language; view: WaterView; flood: string | null; onFlood: (id: string | null) => void }) {
  const bn = lang === "bn";
  const tr = useCallback((en: string, b: string) => (bn ? b : en), [bn]);
  const say = useCallback((w: Words) => (bn ? w.bn : w.en), [bn]);
  const n = useCallback((v: string | number) => { const s = typeof v === "number" ? v.toLocaleString("en-GB") : v; return bn ? toBnNum(s) : s; }, [bn]);
  const dateOf = useCallback((iso: string, long = false) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(bn ? "bn-BD" : "en-GB", { weekday: "short", day: "numeric", month: long ? "long" : "short", ...(long ? { year: "numeric" } : {}), timeZone: "UTC" } as Intl.DateTimeFormatOptions), [bn]);

  const shell = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const drops = useRef<RainDrops | null>(null);
  const [ready, setReady] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [places, setPlaces] = useState<Place[]>([]);
  const [big, setBig] = useState(false);

  // The story is always a past flood; rain and rivers can be now or a past flood.
  const chosen = view === "story" ? flood ?? "2020-07" : flood;
  const needsDays = view !== "water";
  const [data, setData] = useState<WaterMapData | null>(null);
  const [failed, setFailed] = useState(false);
  const [levels, setLevels] = useState<Simulation | null>(null);
  const [gauges, setGauges] = useState<{ table: GaugeLevels; gauges: Gauge[] } | "failed" | null>(null);
  const [pictures, setPictures] = useState<WaterPictures | "failed" | null>(null);
  const [retry, setRetry] = useState(0);
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(OPEN_DAYS);
  const [periods, setPeriods] = useState<PastPeriod[]>([]);
  const [event, setEvent] = useState<string>("2020-07-monsoon");
  const [playing, setPlaying] = useState(false);
  const [pick, setPick] = useState<Pick>(null);

  useEffect(() => {
    if (!needsDays) return;
    let alive = true;
    setData(null); setFailed(false); setPick(null); setPlaying(false);
    getWaterMap(chosen).then((d) => {
      if (!alive) return;
      setData(d);
      if (d.dates) setOpen(d.dates);
      // A live map opens on today; a past flood opens at its beginning, ready to play; a chosen date opens on that date.
      setIndex(isDay(chosen) ? Math.max(0, d.days.indexOf(d.today)) : 0);
    }).catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [chosen, needsDays, retry]);

  useEffect(() => {
    let alive = true;
    getScenarioHistory().then((h) => alive && setPeriods(h.events));
    return () => { alive = false; };
  }, [retry]);

  useEffect(() => {
    if (view !== "story") return;
    let alive = true;
    setLevels(null);
    getSimulation(chosen ?? undefined).then((d) => alive && setLevels(d)).catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [view, chosen, retry]);

  useEffect(() => {
    if (view !== "rivers" || gauges) return;
    let alive = true;
    locatedGauges().then((g) => alive && setGauges(g)).catch(() => alive && setGauges("failed"));
    return () => { alive = false; };
  }, [view, gauges]);

  useEffect(() => {
    if (view !== "water" || (pictures && pictures !== "failed")) return;
    let alive = true;
    getWaterPictures().then((p) => alive && setPictures(p)).catch(() => alive && setPictures("failed"));
    return () => { alive = false; };
  }, [view, pictures, retry]);

  useEffect(() => { setPick(null); setPlaying(false); }, [view]);

  const pics = pictures && pictures !== "failed" ? pictures : null;
  const steps = useMemo(() => (view === "water" ? pics?.events.map((e) => e.id) ?? [] : data?.days ?? []), [view, pics, data]);
  const at = view === "water" ? steps.indexOf(event) : Math.min(index, Math.max(0, steps.length - 1));
  const go = useCallback((i: number) => {
    if (view === "water") { if (steps[i]) setEvent(steps[i]); } else setIndex(i);
  }, [view, steps]);
  const day = view === "water" ? null : data?.days[at] ?? null;
  const live = data?.mode === "live" && view !== "story";
  const rain = useMemo<Record<string, number>>(() => (day && data ? data.rain[day] ?? {} : {}), [day, data]);
  const levelDay = view === "story" && day ? levels?.days.find((d) => d.date === day) ?? null : null;
  const levelOf = useMemo(() => new Map<string, FloodLevel>((levelDay?.predictions ?? []).map((p) => [p.pcode, p.level as FloodLevel])), [levelDay]);
  const picture = pics?.events.find((e) => e.id === event) ?? null;

  useEffect(() => {
    if (!playing || steps.length < 2) return;
    const t = window.setTimeout(() => go((at + 1) % steps.length), view === "water" ? 2600 : 1900);
    return () => window.clearTimeout(t);
  }, [playing, at, steps.length, go, view]);

  // ---------- the map ----------
  useEffect(() => {
    if (!box.current || mapRef.current) return;
    let map: maplibregl.Map;
    let gone = false;
    const phone = window.innerWidth < 1024;
    try {
      map = new maplibregl.Map({
        container: box.current, bounds: BANGLADESH_BBOX,
        fitBoundsOptions: { padding: phone ? { top: window.innerHeight > 700 ? 196 : 150, bottom: 112, left: 8, right: 8 } : { top: 20, bottom: 112, left: 150, right: 40 } },
        maxBounds: [[78, 14], [102, 33]], minZoom: 4.6, maxZoom: 11, dragRotate: false, pitchWithRotate: false, attributionControl: false,
        style: {
          version: 8,
          sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' } },
          layers: [
            { id: "bg", type: "background", paint: { "background-color": "#EEF1F2" } },
            { id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -1, "raster-opacity": 0.35, "raster-contrast": -0.2, "raster-brightness-min": 0.25 } },
          ],
        },
      });
    } catch {
      setMapError(true);
      return;
    }
    mapRef.current = map;
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: GEO_ATTRIBUTION }), "bottom-right");
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    // Not "load": that also waits for the street-map pictures, which can be slow.
    // Phones: the credits start folded behind their (i) button, so they do not lie under the day strip.
    if (phone) map.once("idle", () => { const c = box.current?.querySelector(".maplibregl-ctrl-attrib"); c?.classList.remove("maplibregl-compact-show"); c?.removeAttribute("open"); });
    map.once("style.load", async () => {
      try {
        const [districts, mask, idx, rivers] = await Promise.all([loadDistricts(), loadMask(), loadIndex(), loadRivers()]);
        if (gone) return;
        map.addSource("districts", { type: "geojson", data: districts, promoteId: "pcode" });
        map.addSource("mask", { type: "geojson", data: mask });
        map.addSource("rivers", { type: "geojson", data: { type: "FeatureCollection", features: rivers.features.filter((f) => (f.properties?.rank ?? 9) <= 2).map((f) => ({
          ...f, geometry: { type: "MultiLineString", coordinates: joinLines((f.geometry.type === "LineString" ? [f.geometry.coordinates] : (f.geometry as GeoJSON.MultiLineString).coordinates) as [number, number][][]) },
        })) } });
        map.addSource("network", { type: "geojson", data: EMPTY });
        const round = { "line-cap": "round", "line-join": "round" } as const;
        const width = (a: number, b: number) => ["interpolate", ["linear"], ["zoom"], 5, a, 10, b] as unknown as number;
        map.addLayer({ id: "fill", type: "fill", source: "districts", paint: { "fill-color": ["to-color", ["coalesce", ["feature-state", "color"], "#F7F8F4"]], "fill-color-transition": { duration: 500 }, "fill-opacity": 0.96 } as never });
        map.addLayer({ id: "border", type: "line", source: "districts", paint: { "line-color": "#334155", "line-opacity": 0.28, "line-width": width(0.5, 1.2) } });
        map.addLayer({ id: "network", type: "line", source: "network", layout: { ...round, visibility: "none" }, paint: { "line-color": "#8CC4EA", "line-opacity": 0.85, "line-width": width(0.55, 1.6) } });
        map.addLayer({ id: "river-2", type: "line", source: "rivers", filter: ["==", ["get", "rank"], 2], layout: round, paint: { "line-color": "#6DB3E2", "line-width": width(0.8, 3) } });
        map.addLayer({ id: "river-1", type: "line", source: "rivers", filter: ["==", ["get", "rank"], 1], layout: round, paint: { "line-color": "#2B86CC", "line-width": width(1.8, 7) } });
        map.addLayer({ id: "flow", type: "line", source: "rivers", filter: ["<=", ["get", "rank"], 2], paint: { "line-color": "#FFFFFF", "line-opacity": 0, "line-width": width(1.1, 3.4), "line-dasharray": FLOW[0] } });
        map.addLayer({ id: "outside", type: "fill", source: "mask", paint: { "fill-color": "#EEF1F2", "fill-opacity": 0.72 } });
        map.addLayer({ id: "outline", type: "line", source: "mask", paint: { "line-color": "#1E3A5F", "line-width": width(1.5, 3) } });
        map.addLayer({ id: "picked", type: "line", source: "districts", filter: ["==", ["get", "pcode"], ""], paint: { "line-color": "#0F172A", "line-width": 3 } });
        drops.current = new RainDrops(map, canvas.current!, districts, still());
        setPlaces(idx.filter((p) => p.level <= 2));
        setReady(true);
      } catch {
        if (!gone) setMapError(true);
      }
    });
    map.on("click", "fill", (e) => {
      const p = e.features?.[0]?.properties?.pcode;
      if (p) setPick({ kind: "district", pcode: String(p) });
    });
    map.on("mousemove", "fill", () => { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", "fill", () => { map.getCanvas().style.cursor = ""; });
    return () => { gone = true; drops.current?.stop(); drops.current = null; map.remove(); mapRef.current = null; };
  }, []);

  // ---------- district colours ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    for (const p of places) {
      if (p.level !== 2) continue;
      const color = view === "rain" ? (data ? rainClass(rain[p.pcode]).color : "#F7F8F4")
        : view === "story" ? (levelDay ? LEVELS[levelOf.get(p.pcode) ?? "no_data"].color : "#F7F8F4") : "#F7F8F4";
      map.setFeatureState({ source: "districts", id: p.pcode }, { color });
    }
    map.setFilter("picked", ["==", ["get", "pcode"], pick?.kind === "district" && view !== "water" ? pick.pcode : ""]);
  }, [ready, places, view, data, rain, levelDay, levelOf, pick]);

  // ---------- rain ----------
  useEffect(() => {
    if (!ready) return;
    drops.current?.show(data && (view === "rain" || view === "story") ? rain : null, true);
  }, [ready, view, data, rain]);

  // ---------- rivers: moving water ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const rivers = view === "rivers";
    map.setLayoutProperty("network", "visibility", rivers ? "visible" : "none");
    if (rivers) (map.getSource("network") as maplibregl.GeoJSONSource).setData("/geo/rivers-national-osm.json");
    // Paler rivers under rain and flood water. A colour, not see-through lines: those darken where pieces overlap.
    const pale = view === "rain" || view === "water";
    map.setPaintProperty("river-1", "line-color", pale ? "#A9D0EC" : "#2B86CC");
    map.setPaintProperty("river-2", "line-color", pale ? "#C3DFF2" : "#6DB3E2");
    const moving = rivers || view === "story";
    map.setPaintProperty("flow", "line-opacity", moving ? 0.9 : 0);
    if (!moving || still()) return;
    let i = 0;
    const t = window.setInterval(() => { if (!document.hidden) map.setPaintProperty("flow", "line-dasharray", FLOW[(i = (i + 1) % FLOW.length)]); }, 85);
    return () => window.clearInterval(t);
  }, [ready, view]);

  // ---------- real flood water ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const show = view === "water" && pics ? (event === "possible" ? pics.possible.file : picture?.file) : null;
    const old = (map.getStyle().layers ?? []).filter((l) => l.id.startsWith("water-")).map((l) => l.id);
    if (show && pics) {
      const id = `water-${event}`;
      if (!map.getSource(id)) {
        const [w, s, e, nth] = pics.bounds;
        map.addSource(id, { type: "image", url: show, coordinates: [[w, nth], [e, nth], [e, s], [w, s]] });
        map.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": 0, "raster-opacity-transition": { duration: 700 }, "raster-fade-duration": 0, "raster-resampling": "linear" } as never }, "border");
      }
      requestAnimationFrame(() => { if (mapRef.current === map && map.getLayer(id)) map.setPaintProperty(id, "raster-opacity", 1); });
      for (const o of old) if (o !== id) map.setPaintProperty(o, "raster-opacity", 0);
    } else for (const o of old) map.setPaintProperty(o, "raster-opacity", 0);
  }, [ready, view, pics, picture, event]);

  // ---------- names and signs on the map ----------
  const wettest = useMemo(() => Object.entries(rain).filter(([, mm]) => rainClass(mm).drops >= 18).sort((a, b) => b[1] - a[1]), [rain]);
  const nameOf = useCallback((pcode: string) => (bn ? DISTRICTS_BN[pcode] : undefined) ?? NAME_EN.get(pcode) ?? pcode, [bn]);
  const liveGauges = live && gauges && gauges !== "failed" ? gauges.gauges : null;

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const made: maplibregl.Marker[] = [];
    const put = (el: HTMLElement, lng: number, lat: number, anchor: maplibregl.PositionAnchor = "center") => {
      const words = el.getAttribute("aria-label");
      made.push(new maplibregl.Marker({ element: el, anchor }).setLngLat([lng, lat]).addTo(map));
      // MapLibre names every marker "Map marker"; a screen reader must hear the river and its state.
      if (words) el.setAttribute("aria-label", words); else el.removeAttribute("aria-label");
    };
    const text = (words: string, className: string) => { const el = document.createElement("div"); el.className = className; el.textContent = words; el.style.pointerEvents = "none"; return el; };

    if (view === "rain" && data) {
      const used: Place[] = [];
      const [most, dx, dy] = window.innerWidth < 1024 ? [5, 2.3, 0.5] : [7, 0.75, 0.42];
      for (const [pcode, mm] of wettest) {
        const p = places.find((x) => x.pcode === pcode && x.level === 2);
        // Names close together would cover each other: the wettest one is written.
        if (!p || used.length >= most || used.some((u) => Math.abs(u.label[0] - p.label[0]) < dx && Math.abs(u.label[1] - p.label[1]) < dy)) continue;
        used.push(p);
        put(text(`${nameOf(pcode)} ${n(Math.round(mm))} ${tr("mm", "মিমি")}`, "wm-tag"), p.label[0], p.label[1]);
      }
    }
    if ((view === "rain" && !wettest.length) || view === "water")
      for (const p of places) if (p.level === 1) put(text(bn ? DIVISION_BN[p.name] ?? p.name : p.name, "wm-place"), p.label[0], p.label[1]);

    if ((view === "rivers" || view === "story") && data && day)
      for (const r of data.rivers) {
        const v = r.days[day], t = trendOf(v?.trend), name = RIVER_NAME[r.site_id];
        const words = name ? say(name.short) : r.river ?? r.name;
        const el = document.createElement("button");
        el.type = "button";
        el.className = `wm-river ${v?.trend === "rising" ? "is-rising" : ""} ${view === "story" ? "is-small" : ""}`;
        el.style.setProperty("--c", t.color);
        el.setAttribute("aria-label", `${words}${name ? `, ${say(name.at)}` : ""}: ${say(t.label)}`);
        el.innerHTML = `<i aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" style="transform:rotate(${v?.trend === "rising" ? -90 : v?.trend === "falling" ? 90 : 0}deg)"><path d="M4 12h15M13 6l6 6-6 6"/></svg></i>`;
        const label = document.createElement("span");
        label.textContent = words;
        el.append(label);
        el.addEventListener("click", (e) => { e.stopPropagation(); setPick({ kind: "river", id: r.site_id }); });
        put(el, r.lng, r.lat, "left");
      }

    if (view === "rivers" && liveGauges)
      for (const g of liveGauges) {
        const s = gaugeState(g.below_danger_m);
        const el = document.createElement("button");
        el.type = "button";
        el.className = `wm-pin ${g.reading_status === "current" ? "" : "is-old"}`;
        el.setAttribute("aria-label", `${g.station}: ${say(GAUGE[s].label)}`);
        el.innerHTML = `<svg viewBox="0 0 24 30" width="20" height="25" aria-hidden="true"><path d="M12 29C5 20 2 16 2 11a10 10 0 0 1 20 0c0 5-3 9-10 18z" fill="${GAUGE[s].color}" stroke="#fff" stroke-width="2"/></svg>`;
        el.addEventListener("click", (e) => { e.stopPropagation(); setPick({ kind: "gauge", id: `${g.river}|${g.station}` }); });
        put(el, g.lng, g.lat, "bottom");
      }
    return () => made.forEach((m) => m.remove());
  }, [ready, view, data, day, places, wettest, liveGauges, bn, n, nameOf, say, tr]);

  // ---------- full screen ----------
  useEffect(() => {
    const on = () => setBig(document.fullscreenElement === shell.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const toggleBig = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void shell.current?.requestFullscreen?.().catch(() => undefined); };

  // ---------- the one sentence ----------
  const list = (names: string[], most = 3) => {
    const first = names.slice(0, most).join(", "), more = names.length - most;
    return more > 0 ? tr(`${first} and ${n(more)} more`, `${first} ও আরও ${n(more)}টি`) : first;
  };
  const whenWord = day && live ? (at === 0 ? tr("Today", "আজ") : at === 1 ? tr("Tomorrow", "আগামীকাল") : dateOf(day)) : day ? dateOf(day, true) : "";
  const rising = data && day ? data.rivers.filter((r) => r.days[day]?.trend === "rising") : [];
  // A day with no river record is "no data", never "not rising".
  const riversKnown = !!data && !!day && data.rivers.some((r) => r.days[day]?.trend);
  // The direction needs the flow three days earlier, so the first days after a gap have a flow but no direction.
  const flowKnown = !!data && !!day && data.rivers.some((r) => r.days[day]?.flow_m3s != null);
  const known = Object.keys(rain).length;
  const top = wettest.length ? rainClass(wettest[0][1]) : null;
  const danger = Array.from(levelOf).filter(([, l]) => l === "danger").map(([p]) => p);
  const readyCount = Array.from(levelOf).filter(([, l]) => l === "get_ready").length;

  let icon: React.ReactNode = <Loader2 className="h-9 w-9 animate-spin text-rk-muted" aria-hidden="true" />;
  let title = tr("Loading the picture…", "ছবি আসছে…");
  let sub = "";
  const broken = view === "water" ? pictures === "failed" : failed || (data?.mode === "live" && data.status === "unavailable"); // a past day with no records is "no data", not a failed load
  if (broken) {
    icon = <CircleHelp className="h-9 w-9 text-rk-muted" aria-hidden="true" />;
    title = tr("This picture could not be loaded", "এই ছবিটি আনা যায়নি");
    sub = tr("This does not mean there is no rain or no flood.", "এর মানে বৃষ্টি বা বন্যা নেই, তা নয়।");
  } else if (view === "rain" && data) {
    if (!known) { icon = <CircleHelp className="h-9 w-9 text-rk-muted" aria-hidden="true" />; title = tr(`${whenWord}: no data`, `${whenWord}: তথ্য নেই`); }
    else if (top) {
      icon = <RainIcon c={top} className="h-9 w-9" />;
      const group = wettest.filter(([, mm]) => rainClass(mm).id === top.id).map(([p]) => nameOf(p));
      title = `${whenWord}: ${say(top.label)}`;
      sub = tr(`In ${list(group)}`, `${list(group)} জেলায়`);
    } else {
      const some = Object.values(rain).some((mm) => rainClass(mm).id === "light");
      icon = <RainIcon c={rainClass(some ? 5 : 0)} className="h-9 w-9" />;
      title = `${whenWord}: ${some ? tr("only a little rain", "শুধু অল্প বৃষ্টি") : tr("no rain in Bangladesh", "বাংলাদেশে বৃষ্টি নেই")}`;
    }
  } else if (view === "rivers" && data) {
    icon = <Waves className="h-9 w-9" style={{ color: rising.length ? TREND.rising.color : TREND.steady.color }} aria-hidden="true" />;
    title = !riversKnown ? (flowKnown ? tr(`${whenWord}: not known if rivers are rising`, `${whenWord}: নদীর পানি বাড়ছে কি না জানা নেই`) : tr(`${whenWord}: no river data`, `${whenWord}: নদীর তথ্য নেই`))
      : rising.length ? tr(`${whenWord}: ${n(rising.length)} of ${n(data.rivers.length)} river points rising`, `${whenWord}: ${n(data.rivers.length)}টি নদী-স্থানের ${n(rising.length)}টিতে পানি বাড়ছে`)
        : tr(`${whenWord}: no river is rising`, `${whenWord}: কোনো নদী বাড়ছে না`);
    if (rising.length) sub = list(Array.from(new Set(rising.map((r) => (RIVER_NAME[r.site_id] ? say(RIVER_NAME[r.site_id].short) : r.name)))));
  } else if (view === "water" && pics) {
    icon = <Droplets className="h-9 w-9 text-[#1D4ED8]" aria-hidden="true" />;
    if (event === "possible") {
      title = tr("If a very big river flood came", "খুব বড় নদী-বন্যা হলে");
      sub = tr("How deep the water could get. A computer model, not a forecast.", "পানি কত গভীর হতে পারে। কম্পিউটার মডেল, পূর্বাভাস নয়।");
    } else if (picture) {
      title = WATER_NAME[picture.id] ? say(WATER_NAME[picture.id]) : picture.name;
      const share = Math.round((100 * picture.area_sqkm) / COUNTRY_SQKM);
      sub = tr(`Satellites saw water on ${n(picture.area_sqkm)} km², about ${n(share)} of every 100 parts of Bangladesh.`, `স্যাটেলাইট ${n(picture.area_sqkm)} বর্গকিমি জায়গায় পানি দেখেছে, বাংলাদেশের প্রতি ১০০ ভাগের প্রায় ${n(share)} ভাগ।`);
    }
  } else if (view === "story" && data && levelDay && !Array.from(levelOf.values()).some((l) => l !== "no_data")) {
    icon = <CircleHelp className="h-9 w-9 text-rk-muted" aria-hidden="true" />;
    title = tr(`${whenWord}: no data`, `${whenWord}: তথ্য নেই`);
  } else if (view === "story" && data && levelDay) {
    icon = <Waves className="h-9 w-9" style={{ color: danger.length ? LEVELS.danger.color : LEVELS.get_ready.color }} aria-hidden="true" />;
    title = tr(`${whenWord}: ${n(danger.length)} districts in danger`, `${whenWord}: ${n(danger.length)}টি জেলা বিপদে`);
    sub = tr(`${n(readyCount)} more at Get ready. ${rising.length ? `${n(rising.length)} river ${rising.length === 1 ? "point" : "points"} rising.` : riversKnown ? "No river point rising." : flowKnown ? "Not known if rivers were rising." : "No river data for this day."}`, `আরও ${n(readyCount)}টি জেলা প্রস্তুত থাকুন মাত্রায়। ${rising.length ? `${n(rising.length)}টি নদী-স্থানে পানি বাড়ছে।` : riversKnown ? "কোনো নদী-স্থান বাড়ছে না।" : flowKnown ? "নদীর পানি বাড়ছিল কি না জানা নেই।" : "এই দিনের নদীর তথ্য নেই।"}`);
  }

  const allDry = live && view === "rain" && !!data && data.days.every((d) => Object.keys(data.rain[d] ?? {}).length > 0 && Object.values(data.rain[d]).every((mm) => rainClass(mm).id === "dry"));
  const flipSource = (id: string | null) => { setPlaying(false); onFlood(id); };
  const pastDay = !chosen ? null : data?.flood?.day ?? (isDay(chosen) ? chosen : null);
  const pastName = chosen && data?.flood && data.flood.named !== false ? (bn ? data.flood.name_bn : data.flood.name) : null;
  const shortcuts = periods.filter((p) => p.day >= open.first && p.day <= open.last);

  // ---------- the key ----------
  const Row: React.FC<{ color?: string; dashed?: boolean; icon?: React.ReactNode; label: string; note?: string; count?: number }> = ({ color, dashed, icon: ic, label, note, count }) => (
    <li className="flex items-center gap-2.5 py-[3px] text-[13.5px] font-semibold text-rk-forest">
      {ic ?? <span aria-hidden="true" className={`h-5 w-7 shrink-0 rounded ${dashed ? "border border-dashed border-stone-400" : "border border-black/10"}`} style={{ background: color }} />}
      <span className="min-w-0 flex-1 leading-tight">{label}{note && <span className="block text-[11.5px] font-normal text-rk-muted">{note}</span>}</span>
      {count != null && <span className="tabular-nums">{n(count)}</span>}
    </li>
  );
  const trendIcon = (t: keyof typeof TREND) => (
    <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white" style={{ background: TREND[t].color }}>
      {t === "rising" ? <ArrowUp className="h-4 w-4" strokeWidth={3} /> : t === "falling" ? <ArrowDown className="h-4 w-4" strokeWidth={3} /> : <ArrowRight className="h-4 w-4" strokeWidth={3} />}
    </span>
  );
  const Key = () => (
    <ul data-testid="water-key">
      {view === "rain" && [...RAIN].reverse().concat(known < 64 && data ? [UNKNOWN] : []).map((c) => (
        <Row key={c.id} label={say(c.label)} icon={<span aria-hidden="true" className={`flex h-7 w-9 shrink-0 items-center justify-center rounded ${c.id === "unknown" ? "border border-dashed border-stone-400" : "border border-black/10"}`} style={{ background: c.color }}>{c.id === "dry" ? <Sun className="h-4 w-4 text-[#C48A00]" /> : c.id === "unknown" ? <CircleHelp className="h-4 w-4 text-stone-500" /> : c.id === "light" ? <CloudSun className="h-4 w-4 text-[#1D5FC2]" /> : <CloudRain className="h-4 w-4 text-white" />}</span>} note={say(c.amount)} />
      ))}
      {(view === "rivers" || view === "story") && (["rising", "steady", "falling"] as const).map((t) => <Row key={t} icon={trendIcon(t)} label={`${tr("River", "নদী")}: ${say(TREND[t].label)}`} />)}
      {view === "rivers" && live && (
        <li className="mt-2 border-t border-rk-line pt-2">
          <p className="text-[13px] font-bold text-rk-forest">{tr("Measured water level", "মাপা পানির উচ্চতা")}</p>
          {gauges === "failed" || (gauges && gauges.gauges.length === 0) ? <p className="text-[12px] text-rk-muted">{tr("Not available right now.", "এখন পাওয়া যাচ্ছে না।")}</p> : (
            <ul>{(["over", "near", "below"] as const).map((g) => <Row key={g} icon={<svg viewBox="0 0 24 30" width="16" height="20" className="mx-1 shrink-0" aria-hidden="true"><path d="M12 29C5 20 2 16 2 11a10 10 0 0 1 20 0c0 5-3 9-10 18z" fill={GAUGE[g].color} /></svg>} label={say(GAUGE[g].label)} count={liveGauges?.filter((x) => gaugeState(x.below_danger_m) === g).length} />)}</ul>
          )}
          {gauges && gauges !== "failed" && gauges.table.table_date && (
            <p className={`mt-1 text-[12px] font-semibold ${gauges.table.status === "current" ? "text-rk-muted" : "text-rk-danger"}`}>
              {gauges.table.status === "current" ? tr(`Measured ${dateOf(gauges.table.table_date)}`, `${dateOf(gauges.table.table_date)} মাপা`) : tr(`Old: last measured ${dateOf(gauges.table.table_date)}`, `পুরনো: শেষ মাপা ${dateOf(gauges.table.table_date)}`)}
            </p>
          )}
        </li>
      )}
      {view === "story" && [...LEVEL_ORDER].reverse().concat().map((l) => <Row key={l} color={LEVELS[l].color} label={bn ? LEVELS[l].bn : LEVELS[l].en} count={Array.from(levelOf.values()).filter((x) => x === l).length} />)}
      {view === "story" && <Row color={LEVELS.no_data.color} dashed label={bn ? LEVELS.no_data.bn : LEVELS.no_data.en} count={places.length ? 64 - Array.from(levelOf.values()).filter((x) => x !== "no_data").length : undefined} />}
      {view === "water" && (event === "possible" ? DEPTH.map((d) => <Row key={d.color} color={d.color} label={say(d.label)} note={say(d.note)} />) : (
        <>
          <Row color="#1D4ED8" label={tr("Flood water", "বন্যার পানি")} />
          <Row color="#93C5FD" label={tr("Some flood water", "কিছু বন্যার পানি")} />
          <Row color="#F7F8F4" label={tr("No flood water seen", "বন্যার পানি দেখা যায়নি")} />
          <Row color="#D6D3D1" label={tr("Satellite did not look here", "স্যাটেলাইট এখানে দেখেনি")} />
        </>
      ))}
    </ul>
  );

  // ---------- what a tap shows ----------
  const card = (() => {
    if (!pick || !data || !day) return null;
    if (pick.kind === "district") {
      if (view === "water") return null;
      const mm = rain[pick.pcode], c = rainClass(mm), lev = levelOf.get(pick.pcode);
      return (
        <>
          <h3 className="text-[20px] font-extrabold text-rk-forest">{nameOf(pick.pcode)}</h3>
          {view === "story" && <p className="mt-1 inline-block rounded-full px-3 py-1 text-[14px] font-bold" style={{ background: LEVELS[lev ?? "no_data"].color, color: LEVELS[lev ?? "no_data"].on }}>{bn ? LEVELS[lev ?? "no_data"].bn : LEVELS[lev ?? "no_data"].en}</p>}
          <div className="mt-2 flex items-center gap-3">
            <RainIcon c={c} className="h-10 w-10" />
            <div>
              <p className="text-[17px] font-bold text-rk-forest">{say(c.label)}</p>
              {mm != null && <p className="text-[13.5px] text-rk-ink">{n(mm < 1 ? "0" : String(Math.round(mm)))} {tr("mm", "মিমি")}{mm >= 10 && tr(` = ${(mm / 10).toFixed(0)} cm deep in an open bucket`, ` = খোলা বালতিতে ${n((mm / 10).toFixed(0))} সেমি পানি`)}</p>}
            </div>
          </div>
          <ol className="mt-3 flex gap-1" aria-label={tr("Rain by day", "দিনের বৃষ্টি")}>
            {data.days.map((d, i) => {
              const v = data.rain[d]?.[pick.pcode];
              return <li key={d} className={`flex-1 rounded-lg py-1.5 text-center ${i === at ? "bg-rk-brand-soft ring-1 ring-rk-brand" : "bg-rk-page"}`}><span className="flex justify-center"><RainIcon c={rainClass(v)} className="h-5 w-5" /></span><span className="mt-0.5 block text-[12px] font-bold tabular-nums text-rk-forest">{v == null ? "?" : n(Math.round(v < 1 ? 0 : v))}</span><span className="block text-[10.5px] text-rk-muted">{dayMonth(d, bn)}</span></li>;
            })}
          </ol>
          {live && <a href={`/safety?district=${pick.pcode}`} className="mt-3 flex min-h-11 items-center justify-center rounded-xl bg-[#165B43] text-[14px] font-bold text-white hover:bg-[#114835]">{tr("Check your safety here", "এখানকার ঝুঁকি দেখুন")}</a>}
        </>
      );
    }
    if (pick.kind === "river") {
      const r = data.rivers.find((x) => x.site_id === pick.id) as RiverSite | undefined;
      if (!r) return null;
      const v = r.days[day], t = trendOf(v?.trend), full = fullness(v?.fuller_than_pct), name = RIVER_NAME[r.site_id];
      return (
        <>
          <h3 className="text-[20px] font-extrabold text-rk-forest">{name ? say(name.short) : r.name}</h3>
          <p className="text-[13.5px] text-rk-muted">{name ? tr(`Near ${name.at.en}`, `${name.at.bn}-এর কাছে`) : ""}</p>
          <div className="mt-2 flex items-center gap-3">
            {full && v?.fuller_than_pct != null ? <Glass pct={v.fuller_than_pct} color="#2B86CC" size={44} /> : <span className="flex h-11 w-11 items-center justify-center rounded-full text-white" style={{ background: t.color }}>{v?.trend === "rising" ? <ArrowUp className="h-6 w-6" strokeWidth={3} /> : v?.trend === "falling" ? <ArrowDown className="h-6 w-6" strokeWidth={3} /> : <ArrowRight className="h-6 w-6" strokeWidth={3} />}</span>}
            <div>
              <p className="text-[17px] font-bold" style={{ color: t.color }}>{say(t.label)}</p>
              {full && v?.fuller_than_pct != null && <p className="text-[13.5px] text-rk-ink">{say(full)}. {tr(`More water than on ${n(v.fuller_than_pct)} of every 100 days on record.`, `রেকর্ডের প্রতি ১০০ দিনের ${n(v.fuller_than_pct)} দিনের চেয়ে বেশি পানি।`)}</p>}
              {!full && v?.change_pct != null && <p className="text-[13.5px] text-rk-ink">{v.change_pct === 0 ? tr("No change in 3 days", "৩ দিনে কোনো বদল নেই") : tr(`${n(Math.abs(v.change_pct))} of every 100 parts ${v.change_pct > 0 ? "more" : "less"} water than 3 days before`, `৩ দিন আগের চেয়ে ${n(Math.abs(v.change_pct))}% ${v.change_pct > 0 ? "বেশি" : "কম"} পানি`)}</p>}
            </div>
          </div>
          <ol className="mt-3 flex gap-1" aria-label={tr("River by day", "দিনের নদী")}>
            {data.days.map((d, i) => { const q = trendOf(r.days[d]?.trend); const s = r.days[d]?.trend; return <li key={d} className={`flex-1 rounded-lg py-1.5 text-center ${i === at ? "bg-rk-brand-soft ring-1 ring-rk-brand" : "bg-rk-page"}`}><span className="flex justify-center" style={{ color: q.color }}>{s === "rising" ? <ArrowUp className="h-5 w-5" strokeWidth={3} /> : s === "falling" ? <ArrowDown className="h-5 w-5" strokeWidth={3} /> : s ? <ArrowRight className="h-5 w-5" strokeWidth={3} /> : "?"}</span><span className="block text-[10.5px] text-rk-muted">{dayMonth(d, bn)}</span></li>; })}
          </ol>
          <p className="mt-2 text-[12px] text-rk-muted">{tr("Worked out by a river computer model, not measured.", "নদীর কম্পিউটার মডেলের হিসাব, মাপা নয়।")}</p>
        </>
      );
    }
    const g = liveGauges?.find((x) => `${x.river}|${x.station}` === pick.id);
    if (!g) return null;
    const s = gaugeState(g.below_danger_m), gap = Math.abs(g.below_danger_m).toFixed(1);
    const fill = Math.max(6, Math.min(94, 70 - (g.below_danger_m / 5) * 62));
    return (
      <>
        <h3 className="text-[20px] font-extrabold text-rk-forest">{g.station}</h3>
        <p className="text-[13.5px] text-rk-muted">{g.river}</p>
        <div className="mt-3 flex items-center gap-4">
          <div aria-hidden="true" className="relative h-28 w-14 shrink-0 overflow-hidden rounded-lg border-2 border-slate-400 bg-white">
            <span className="absolute inset-x-0 bottom-0 bg-[#4FA3DB]" style={{ height: `${fill}%` }} />
            <span className="absolute inset-x-0 border-t-[3px] border-dashed border-[#DC2626]" style={{ bottom: "70%" }} />
          </div>
          <div>
            <p className="text-[17px] font-bold leading-snug" style={{ color: GAUGE[s].color }}>{g.below_danger_m > 0 ? tr(`${gap} m below the danger line`, `বিপদসীমার ${n(gap)} মিটার নিচে`) : tr(`${gap} m over the danger line`, `বিপদসীমার ${n(gap)} মিটার ওপরে`)}</p>
            <p className={`mt-1 text-[13px] ${g.reading_status === "current" ? "text-rk-muted" : "font-semibold text-rk-danger"}`}>{g.reading_status === "current" ? tr(`Measured ${dateOf(g.latest.date)}`, `${dateOf(g.latest.date)} মাপা`) : tr(`Old reading: ${dateOf(g.latest.date)}`, `পুরনো মাপ: ${dateOf(g.latest.date)}`)}</p>
          </div>
        </div>
        <p className="mt-2 text-[12px] text-rk-muted">{tr("Measured by FFWC. The red line is their danger level. The pin is at the town, not the exact spot.", "এফএফডব্লিউসির মাপ। লাল রেখা তাদের বিপদসীমা। পিনটি শহরে, ঠিক জায়গায় নয়।")}</p>
      </>
    );
  })();

  const sources = view === "water" ? pics?.attribution ?? "" : data ? (view === "rain" ? data.sources.rain : view === "rivers" ? data.sources.rivers : `${data.sources.rain}; ${data.sources.rivers}; ${tr("flood levels worked out by the Rokkha model afterwards, one day ahead", "বন্যার মাত্রা পরে রক্ষা মডেলে, এক দিন আগের তথ্য থেকে বের করা")}`) : "";
  const panel = "rounded-2xl border border-rk-line bg-white/95 shadow-[var(--rk-shadow-float)] backdrop-blur";

  return (
    <div ref={shell} data-testid="water-map" data-view={view} className="rk-water relative h-[calc(100svh-196px)] min-h-[500px] w-full lg:h-[calc(100svh-136px)] lg:min-h-[560px] overflow-hidden bg-[#EEF1F2]">
      <div className="absolute inset-0"><div ref={box} className="h-full w-full" role="region" aria-label={tr("Animated map of Bangladesh", "বাংলাদেশের চলমান মানচিত্র")} /></div>
      <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 z-[1] h-full w-full" />
      {!ready && !mapError && <div className="absolute inset-0 z-[2] flex items-center justify-center bg-white/70 text-rk-muted" role="status"><Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" />{tr("Loading the map…", "মানচিত্র আসছে…")}</div>}
      {mapError && <p role="alert" className="absolute inset-x-6 top-1/2 z-[2] text-center text-[15px] text-rk-ink">{tr("The map could not start on this device. The Alerts and Check your safety pages still work.", "এই ডিভাইসে মানচিত্র চালু হয়নি। সতর্কতা ও আপনার এলাকার ঝুঁকি পাতা কাজ করবে।")}</p>}

      {/* One sentence, and where the picture comes from in time */}
      <div className={`${panel} absolute left-2 right-14 top-2 z-10 p-3 lg:left-4 lg:right-auto lg:top-4 lg:w-[400px] lg:p-4`}>
        <div className="flex items-start gap-3" aria-live={playing ? "off" : "polite"}>
          <span className="shrink-0">{icon}</span>
          <div className="min-w-0">
            <h1 data-testid="water-title" className="text-[18px] font-extrabold leading-tight text-rk-forest lg:text-[22px]">{title}</h1>
            {sub && <p className="mt-0.5 text-[13.5px] leading-snug text-rk-ink lg:text-[15px]">{sub}</p>}
          </div>
        </div>
        {broken && <button type="button" onClick={() => { if (pictures === "failed") setPictures(null); setRetry((r) => r + 1); }} className="mt-2 min-h-10 rounded-xl bg-[#165B43] px-4 text-[14px] font-bold text-white">{tr("Try again", "আবার চেষ্টা করুন")}</button>}
        {needsDays && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 lg:mt-3">
            {view !== "story" && (
              <button type="button" aria-pressed={!chosen} onClick={() => flipSource(null)} className={`min-h-10 rounded-full border px-3.5 text-[13.5px] font-bold ${!chosen ? "border-[#165B43] bg-[#165B43] text-white" : "border-rk-line bg-white text-rk-forest"}`}>{tr("Now", "এখন")}</button>
            )}
            <CalendarDatePicker lang={lang} align="start" showToday={false} today={dhakaToday()} selectedDate={pastDay ?? ""} minDate={open.first} maxDate={open.last} periods={shortcuts} onChangeDate={flipSource}>
              <button type="button" data-testid="pick-past" aria-label={pastDay ? tr(`Past date: ${dateOf(pastDay, true)}. Choose another`, `অতীতের তারিখ: ${dateOf(pastDay, true)}। অন্য তারিখ বাছুন`) : tr("Choose a past date", "অতীতের তারিখ বাছুন")}
                className={`flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-2xl border px-3.5 py-1.5 text-left ${chosen ? "border-[#165B43] bg-[#165B43] text-white" : "border-rk-line bg-white text-rk-forest"}`}>
                <CalendarDays className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block text-[14px] font-bold">{pastDay ? dateOf(pastDay, true) : tr("See a past date", "অতীতের একটি দিন দেখুন")}</span>
                  {pastName && <span className="block text-[12.5px] font-semibold">{pastName}</span>}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 rotate-90" aria-hidden="true" />
              </button>
            </CalendarDatePicker>
          </div>
        )}
        {allDry && <p className="mt-2 text-[13px] text-rk-muted">{tr("It is the dry season. Pick a past date to see what heavy rain looks like.", "এখন শুকনো মৌসুম। ভারী বৃষ্টি কেমন দেখায় তা দেখতে অতীতের একটি তারিখ বাছুন।")}</p>}
        {chosen && data && needsDays && <p data-testid="water-past" className="mt-2 text-[13px] font-semibold text-[#9A3412]">{tr("This already happened. It is not today.", "এটি আগে ঘটেছে। আজকের নয়।")}</p>}
        {data?.stale && live && <p className="mt-2 text-[13px] font-semibold text-rk-danger">{tr("This forecast is a few hours old.", "এই পূর্বাভাস কয়েক ঘণ্টা পুরনো।")}</p>}
        {view === "water" && pics && (
          <button type="button" aria-pressed={event === "possible"} onClick={() => { setPlaying(false); setEvent((e) => (e === "possible" ? "2020-07-monsoon" : "possible")); }} className="mt-2.5 min-h-10 rounded-full border border-rk-line bg-white px-3.5 text-[13.5px] font-bold text-rk-forest hover:bg-rk-secondary">
            {event === "possible" ? tr("Back to real floods", "সত্যিকারের বন্যায় ফিরুন") : tr("How deep could it get?", "পানি কত গভীর হতে পারে?")}
          </button>
        )}
      </div>

      {card && (
        <aside data-testid="water-card" aria-label={tr("Details", "বিবরণ")} className={`${panel} absolute inset-x-2 bottom-[126px] z-20 p-4 lg:inset-x-auto lg:bottom-auto lg:left-4 lg:top-[232px] lg:w-[400px]`}>
          <button type="button" onClick={() => setPick(null)} aria-label={tr("Close", "বন্ধ করুন")} className="absolute right-2 top-2 flex h-10 w-10 items-center justify-center rounded-lg text-rk-forest hover:bg-rk-secondary"><X className="h-5 w-5" aria-hidden="true" /></button>
          {card}
        </aside>
      )}

      {/* Key: open on wide screens, one tap on phones */}
      <div className={`${panel} absolute right-4 top-[150px] z-10 hidden w-[250px] p-3.5 lg:block`}>{Key()}</div>
      <details className={`${panel} absolute left-2 bottom-[126px] z-10 max-w-[260px] px-3 py-2 lg:hidden`}>
        <summary className="min-h-8 cursor-pointer text-[13.5px] font-bold leading-8 text-rk-forest">{tr("What the colours mean", "রঙের মানে")}</summary>
        {Key()}
        <p className="mt-2 text-[11px] text-rk-muted">{sources && `${tr("From", "উৎস")}: ${sources}`}</p>
      </details>

      <button type="button" onClick={toggleBig} className="absolute right-[10px] top-[84px] z-10 flex h-[34px] w-[34px] items-center justify-center rounded-md border border-black/10 bg-white text-rk-forest shadow lg:h-11 lg:w-auto lg:gap-2 lg:rounded-xl lg:px-3.5 lg:text-[14px] lg:font-bold" aria-label={big ? tr("Leave full screen", "পূর্ণ পর্দা বন্ধ") : tr("Full screen", "পূর্ণ পর্দা")}>
        {big ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}<span className="hidden lg:inline">{big ? tr("Leave full screen", "পূর্ণ পর্দা বন্ধ") : tr("Full screen", "পূর্ণ পর্দা")}</span>
      </button>

      {/* Days */}
      {steps.length > 0 && event !== "possible" || (needsDays && steps.length > 0) ? (
        <div className={`${panel} absolute inset-x-2 bottom-7 z-10 flex items-stretch gap-1.5 p-2 lg:inset-x-auto lg:bottom-8 lg:left-1/2 lg:w-[min(860px,calc(100%-120px))] lg:-translate-x-1/2`} role="group" aria-label={view === "water" ? tr("Choose a flood", "বন্যা বাছুন") : tr("Choose a day", "দিন বাছুন")}>
          <button type="button" onClick={() => setPlaying((p) => !p)} aria-pressed={playing} className="flex w-[62px] shrink-0 flex-col items-center justify-center rounded-xl bg-[#165B43] text-[12px] font-bold text-white hover:bg-[#114835]">
            {playing ? <Pause className="h-6 w-6" aria-hidden="true" /> : <Play className="h-6 w-6" aria-hidden="true" />}{playing ? tr("Pause", "থামান") : tr("Play", "চালান")}
          </button>
          <button type="button" disabled={at <= 0} onClick={() => { setPlaying(false); go(at - 1); }} aria-label={tr("Back", "আগের")} className="hidden w-9 shrink-0 items-center justify-center rounded-lg text-rk-forest hover:bg-rk-secondary disabled:opacity-30 sm:flex"><ChevronLeft className="h-5 w-5" aria-hidden="true" /></button>
          <ol className="flex min-w-0 flex-1 gap-1 overflow-x-auto" ref={(el) => { const on = el?.children[at] as HTMLElement | undefined; if (el && on && el.scrollWidth > el.clientWidth) el.scrollTo({ left: on.offsetLeft - el.clientWidth / 2 + on.clientWidth / 2 }); }}>
            {steps.map((s, i) => {
              const on = i === at;
              const e = view === "water" ? pics!.events[i] : null;
              const values = !e ? Object.values(data!.rain[s] ?? {}) : [];
              const most = values.length ? rainClass(Math.max(...values)) : UNKNOWN;
              const up = !e ? data!.rivers.filter((r) => r.days[s]?.trend === "rising").length : 0;
              const dangerOn = view === "story" ? levels?.days.find((d) => d.date === s)?.counts.danger : undefined;
              return (
                <li key={s} className={`${e ? "min-w-[74px]" : "min-w-[58px]"} flex-1`}>
                  <button type="button" aria-current={on ? "date" : undefined} onClick={() => { setPlaying(false); go(i); }}
                    className={`flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-xl border-2 px-1 py-1.5 text-center ${on ? "border-[#165B43] bg-[#EAF7EF]" : "border-transparent hover:bg-rk-secondary"}`}>
                    <span className="whitespace-nowrap text-[12px] font-bold leading-tight text-rk-forest">{e ? monthOf(`${e.id.slice(0, 7)}-01`, bn) : live && i === 0 ? tr("Today", "আজ") : <><span className="hidden lg:inline">{weekday(s, bn)} </span>{dayMonth(s, bn)}</>}</span>
                    {e ? <span aria-hidden="true" className="flex h-5 items-end"><Droplets style={{ width: 10 + 14 * Math.sqrt(e.area_sqkm / 31000), height: 10 + 14 * Math.sqrt(e.area_sqkm / 31000), color: "#1D4ED8" }} /></span>
                      : view === "rivers" ? <span className="flex h-6 items-center gap-0.5 text-[13px] font-bold" style={{ color: up ? TREND.rising.color : TREND.steady.color }}>{up ? <><ArrowUp className="h-4 w-4" strokeWidth={3} aria-hidden="true" />{n(up)}<span className="sr-only"> {tr("rising", "বাড়ছে")}</span></> : <ArrowRight className="h-4 w-4" strokeWidth={3} aria-label={tr("none rising", "বাড়ছে না")} />}</span>
                        : view === "story" ? <span className="flex h-6 items-center gap-1 text-[14px] font-extrabold" style={{ color: LEVELS.danger.ink }}><span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ background: LEVELS.danger.color }} />{dangerOn == null ? "…" : n(dangerOn)}<span className="sr-only"> {tr("in danger", "বিপদে")}</span></span>
                          : <><RainIcon c={most} className="h-6 w-6" /><span className="sr-only">{say(most.label)}</span></>}
                  </button>
                </li>
              );
            })}
          </ol>
          <button type="button" disabled={at >= steps.length - 1} onClick={() => { setPlaying(false); go(at + 1); }} aria-label={tr("Next", "পরের")} className="hidden w-9 shrink-0 items-center justify-center rounded-lg text-rk-forest hover:bg-rk-secondary disabled:opacity-30 sm:flex"><ChevronRight className="h-5 w-5" aria-hidden="true" /></button>
        </div>
      ) : null}

      <AskRokkha bn={bn} className="absolute bottom-[126px] right-2 z-10 lg:right-4" />
      <p className="absolute bottom-1.5 left-4 z-10 hidden max-w-[54%] truncate text-[10.5px] text-slate-600 lg:block" title={sources}>{sources && `${tr("From", "উৎস")}: ${sources.replace(/\.$/, "")}. ${tr("Not an official warning.", "সরকারি সতর্কবার্তা নয়।")}`}</p>
    </div>
  );
}

const DIVISION_BN: Record<string, string> = { Barishal: "বরিশাল", Chattogram: "চট্টগ্রাম", Dhaka: "ঢাকা", Khulna: "খুলনা", Mymensingh: "ময়মনসিংহ", Rajshahi: "রাজশাহী", Rangpur: "রংপুর", Sylhet: "সিলেট" };
const monthOf = (iso: string, bn: boolean) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(bn ? "bn-BD" : "en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const dayMonth = (iso: string, bn: boolean) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(bn ? "bn-BD" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const weekday = (iso: string, bn: boolean) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(bn ? "bn-BD" : "en-GB", { weekday: "short", timeZone: "UTC" });
const WATER_NAME: Record<string, Words> = {
  "2016-07-monsoon": { en: "Monsoon flood, July 2016", bn: "বর্ষার বন্যা, জুলাই ২০১৬" },
  "2017-08-monsoon": { en: "Monsoon flood, August 2017", bn: "বর্ষার বন্যা, আগস্ট ২০১৭" },
  "2018-06-sylhet": { en: "Sylhet flash flood, June 2018", bn: "সিলেটের আকস্মিক বন্যা, জুন ২০১৮" },
  "2020-05-cyclone-amphan": { en: "Cyclone Amphan, May 2020", bn: "ঘূর্ণিঝড় আম্ফান, মে ২০২০" },
  "2020-07-monsoon": { en: "Monsoon flood, July 2020", bn: "বর্ষার বন্যা, জুলাই ২০২০" },
  "2021-07-chattogram": { en: "Chattogram flood, July 2021", bn: "চট্টগ্রামের বন্যা, জুলাই ২০২১" },
  "2022-05-northeast": { en: "Sylhet flood, May and June 2022", bn: "সিলেটের বন্যা, মে ও জুন ২০২২" },
  "2024-05-cyclone-remal": { en: "Cyclone Remal, May 2024", bn: "ঘূর্ণিঝড় রেমাল, মে ২০২৪" },
  "2024-06-monsoon": { en: "Monsoon flood, June and July 2024", bn: "বর্ষার বন্যা, জুন ও জুলাই ২০২৪" },
  "2024-08-eastern": { en: "Eastern flash flood, August 2024", bn: "পূর্বাঞ্চলের আকস্মিক বন্যা, আগস্ট ২০২৪" },
};
export default WaterMap;
