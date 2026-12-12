// Helpers for the Command centre map (CommandMap.tsx): colours and words, the
// pure geometry (unit tested in tests/unit/commandMap.spec.ts), the map style and
// the HTML marker elements. No maplibre-gl runtime import here, so the pure parts
// can run without a browser.

import type { StyleSpecification } from "maplibre-gl";
import type { AreaState, OpsPerson, OpsTeam, Priority } from "@/services/operations";
import { PRIORITY_STYLE } from "@/lib/rescueLabels";
import { distM } from "@/lib/geo";
import { toBnNum } from "@/lib/translations";

export type SelectionKind = "team" | "person" | "area";
export interface Selection {
  kind: SelectionKind;
  id: string;
}

// Spec 6.2: red = needs help, amber = help coming, green = covered, over = more than enough.
export const STATE_COLOR: Record<AreaState, string> = {
  red: "#e5484d",
  amber: "#f5a524",
  green: "#2e9e6a",
  over: "#7c3aed",
  none: "rgba(0,0,0,0)",
};
export const STATE_TEXT: Record<AreaState, { en: string; bn: string }> = {
  red: { en: "Needs help", bn: "সাহায্য দরকার" },
  amber: { en: "Help coming", bn: "সাহায্য আসছে" },
  green: { en: "Covered", bn: "সাহায্য পৌঁছেছে" },
  over: { en: "More than enough help", bn: "প্রয়োজনের বেশি সাহায্য" },
  none: { en: "No requests", bn: "কোনো অনুরোধ নেই" },
};
export const STATUS_RING: Record<string, string> = {
  en_route: "#1a73e8",
  on_site: "#2e9e6a",
  returning: "#64748b",
  available: "#ffffff",
};
export const STATUS_TEXT: Record<string, { en: string; bn: string }> = {
  en_route: { en: "en route", bn: "পথে" },
  on_site: { en: "on site", bn: "ঘটনাস্থলে" },
  returning: { en: "returning", bn: "ফিরছে" },
  available: { en: "available", bn: "প্রস্তুত" },
};
export const TEAM_FALLBACK_COLOR = "#173D32";
export const MAX_BOUNDS: [[number, number], [number, number]] = [[87.4, 20.3], [93.3, 26.9]];
export const EMPTY_FC: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export const num = (v: number | string, bn: boolean) => (bn ? toBnNum(String(v)) : String(v));
export const tr = (t: { en: string; bn: string } | undefined, bn: boolean, fallback = "") => (t ? (bn ? t.bn : t.en) : fallback);

/** Two letters for a team badge: the first letters of the first two words ("Haor Relief Squad" → "HR"). */
export function initials(name: string): string {
  const words = name.split(/[\s\-_.,/()&]+/).filter(Boolean);
  if (!words.length) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}


/** The part of a route still ahead after `fraction` (0-1) of its length: the point reached, then the rest. */
export function remainingRoute(route: [number, number][], fraction: number): [number, number][] {
  if (route.length < 2) return [];
  const share = Math.min(1, Math.max(0, fraction));
  if (share >= 1) return [];
  const legs = route.slice(0, -1).map((p, i) => distM(p, route[i + 1]));
  const total = legs.reduce((s, l) => s + l, 0);
  if (total === 0) return [];
  let left = share * total;
  for (let i = 0; i < legs.length; i++) {
    if (left < legs[i]) {
      if (legs[i] - left < 0.5) return route.slice(i + 1); // already at the next point (within half a metre)
      const t = left / legs[i];
      const a = route[i];
      const b = route[i + 1];
      return [[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], ...route.slice(i + 1)];
    }
    left -= legs[i];
  }
  return [];
}

/** How far along its order a moving team is at `nowMs` (the same rule as teamPositionAt), or null when it is not moving. */
export function teamFraction(team: OpsTeam, nowMs: number): number | null {
  const order = team.order;
  if (!order || !order.route || order.route.length < 2) return null;
  if (team.status !== "en_route" && team.status !== "returning") return null;
  const started = Date.parse(order.started_at);
  if (Number.isNaN(started)) return null;
  if (!order.eta_s || order.eta_s <= 0) return 1;
  return Math.min(1, Math.max(0, (nowMs - started) / 1000 / order.eta_s));
}

/** The district file that holds an upazila: its own field, or the first six characters of the upazila pcode. */
export const districtOf = (a: { pcode: string; district_pcode?: string | null }) => a.district_pcode || a.pcode.slice(0, 6);

export interface AreaLike {
  pcode: string;
  name: string;
  state: AreaState;
  waiting: number;
  demo: boolean;
}

/**
 * Coverage polygons: one feature per upazila. A real area wins over a demo area with the same pcode
 * (demo coverage only shows where nothing real is reported); `demo` stays on the feature so it can be marked.
 */
export function areaFeatures(areas: AreaLike[], shapes: Map<string, GeoJSON.Geometry>): GeoJSON.FeatureCollection {
  const chosen = new Map<string, AreaLike>();
  for (const a of areas) {
    const had = chosen.get(a.pcode);
    if (!had || (had.demo && !a.demo)) chosen.set(a.pcode, a);
  }
  const features: GeoJSON.Feature[] = [];
  chosen.forEach((a, pcode) => {
    const geometry = shapes.get(pcode);
    if (!geometry) return;
    features.push({ type: "Feature", geometry, properties: { pcode, name: a.name, state: a.state, waiting: a.waiting, demo: a.demo } });
  });
  return { type: "FeatureCollection", features };
}

export function peopleFeatures(people: OpsPerson[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: people.map((p) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [p.lng, p.lat] },
      // asg / tc: the group's active assignment and its team colour (assigned groups are drawn muted, ringed in that colour).
      properties: { id: p.id, priority: p.priority, people: p.people, demo: p.demo, approximate: p.approximate, asg: p.assignment?.status ?? "", tc: p.assignment?.color ?? "" },
    })),
  };
}

/** [west, south, east, north] of any GeoJSON geometry. */
export function geometryBounds(g: GeoJSON.Geometry): [number, number, number, number] {
  const b: [number, number, number, number] = [180, 90, -180, -90];
  const walk = (c: unknown): void => {
    if (Array.isArray(c) && typeof c[0] === "number") {
      b[0] = Math.min(b[0], c[0] as number); b[1] = Math.min(b[1], c[1] as number);
      b[2] = Math.max(b[2], c[0] as number); b[3] = Math.max(b[3], c[1] as number);
    } else if (Array.isArray(c)) c.forEach(walk);
  };
  if (g.type === "GeometryCollection") {
    g.geometries.forEach((x) => {
      const inner = geometryBounds(x);
      walk([inner.slice(0, 2), inner.slice(2)]);
    });
  } else walk(g.coordinates);
  return b;
}

/** The hover card for an upazila: name, coverage in words, people waiting, demo note. */
export function areaTip(p: AreaLike, b: boolean): HTMLElement {
  const box = document.createElement("div");
  box.style.cssText = "font:600 12px/1.35 var(--font-inter),var(--font-noto-bengali),sans-serif;color:#0f172a;min-width:120px";
  const title = document.createElement("div");
  title.style.cssText = "font-weight:800;font-size:13px";
  title.textContent = p.name;
  const line = document.createElement("div");
  line.style.cssText = "display:flex;align-items:center;gap:6px;margin-top:2px";
  line.innerHTML = `<span style="width:9px;height:9px;border-radius:9999px;background:${STATE_COLOR[p.state] || "#ccc"}"></span>`;
  line.append(`${tr(STATE_TEXT[p.state], b)} · ${num(p.waiting, b)} ${b ? "জন অপেক্ষায়" : "waiting"}`);
  box.append(title, line);
  return box;
}

// ---------- map style ----------

export const BASE_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    },
    satellite: {
      type: "raster",
      tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
      tileSize: 256,
      maxzoom: 19,
      attribution: "Imagery © Esri",
    },
  },
  layers: [
    { id: "bg", type: "background", paint: { "background-color": "#F3F6EE" } },
    { id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.05, "raster-opacity": 1, "raster-contrast": 0.04, "raster-brightness-min": 0 } },
    { id: "satellite", type: "raster", source: "satellite", layout: { visibility: "none" }, paint: { "raster-opacity": 1 } },
  ],
};

const hover = ["boolean", ["feature-state", "hover"], false];
const stateColor = ["match", ["get", "state"], "red", STATE_COLOR.red, "amber", STATE_COLOR.amber, "green", STATE_COLOR.green, "over", STATE_COLOR.over, "rgba(0,0,0,0)"];
/** Strong colour when zoomed out, fading by zoom 12 so the streets show. */
export const AREA_FILL_OPACITY = ["interpolate", ["linear"], ["zoom"], 8, ["case", hover, 0.5, 0.35], 12, ["case", hover, 0.24, 0.12]];
export const AREA_FILL_PAINT = { "fill-color": stateColor, "fill-opacity": AREA_FILL_OPACITY, "fill-opacity-transition": { duration: 300 } };
export const AREA_LINE_PAINT = {
  "line-color": stateColor,
  "line-width": ["interpolate", ["linear"], ["zoom"], 7, ["case", hover, 2, 1], 12, ["case", hover, 3.5, 2]],
  "line-opacity": 0.9,
};

/** Dash steps that make a line flow from start to end. */
export const DASH_STEPS: number[][] = [
  [0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0],
  [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5],
];

// ---------- HTML markers ----------

const FONT = "var(--font-inter), var(--font-noto-bengali), sans-serif";
const STYLE_ID = "rk-command-map-css";
const CSS = `
.rk-cm-btn{padding:0;border:0;background:none;cursor:pointer;display:block}
.rk-cm-btn:focus-visible{outline:3px solid #1a73e8;outline-offset:3px;border-radius:9999px}
.rk-cm-team{width:38px;height:38px}
.rk-cm-team .disc{transition:transform .18s ease}
.rk-cm-team:hover .disc,.rk-cm-team.is-sel .disc,.rk-cm-team.is-hot .disc{transform:scale(1.22)}
.rk-cm-team.is-hot{z-index:9!important}
.rk-cm-team.is-hot .disc{box-shadow:0 0 0 3px var(--ring),0 0 0 8px rgba(255,255,255,.85),0 4px 14px rgba(15,23,42,.45)}
.rk-cm-team .disc{position:absolute;inset:0;border-radius:9999px;display:flex;align-items:center;justify-content:center;color:#fff;font:800 13px/1 ${FONT};letter-spacing:.02em;border:3px solid #fff;box-shadow:0 0 0 3px var(--ring),0 4px 12px rgba(15,23,42,.38);text-shadow:0 1px 2px rgba(0,0,0,.35)}
.rk-cm-team .name{position:absolute;left:50%;bottom:calc(100% + 8px);transform:translateX(-50%);white-space:nowrap;padding:3px 9px;border-radius:9999px;background:#0f172a;color:#fff;font:700 11.5px/1.25 ${FONT};box-shadow:0 2px 8px rgba(0,0,0,.3);opacity:0;pointer-events:none;transition:opacity .15s}
.rk-cm-team:hover .name,.rk-cm-team.is-sel .name,.rk-cm-team.is-hot .name,.rk-cm-team:focus-visible .name{opacity:1}
.rk-cm-person{width:26px;height:26px}
.rk-cm-person .dot{position:absolute;inset:0;border-radius:9999px;display:flex;align-items:center;justify-content:center;box-sizing:border-box;color:#fff;font:800 11px/1 ${FONT};border:2.5px solid #fff;box-shadow:0 2px 6px rgba(15,23,42,.4)}
.rk-cm-person.approx .dot{background:rgba(255,255,255,.75)!important;border:3px solid var(--c);color:var(--c);box-shadow:0 0 0 2px #fff,0 2px 6px rgba(15,23,42,.3)}
.rk-cm-person.is-sel .dot{box-shadow:0 0 0 4px #0f172a,0 3px 10px rgba(15,23,42,.5)}
.rk-cm-person.is-sel .dot{inset:-4px}
.rk-cm-person.assigned .dot{opacity:.5;filter:saturate(.45);border-color:var(--tc);box-shadow:0 0 0 2px var(--tc),0 1px 3px rgba(15,23,42,.25)}
.rk-cm-person.assigned:hover .dot,.rk-cm-person.assigned.is-sel .dot{opacity:1;filter:none}
.rk-cm-team.is-assigned .disc{opacity:.55;filter:saturate(.55)}
.rk-cm-team.is-assigned:hover .disc,.rk-cm-team.is-assigned.is-sel .disc,.rk-cm-team.is-assigned.is-hot .disc{opacity:1;filter:none}
.rk-cm-pulse{position:absolute;inset:-3px;border-radius:9999px;border:3px solid var(--c);pointer-events:none;animation:rk-cm-pulse 1.6s ease-out infinite}
.maplibregl-popup.rk-cm-tip{z-index:20;pointer-events:none}
@keyframes rk-cm-pulse{0%{transform:scale(1);opacity:.85}100%{transform:scale(2.1);opacity:0}}
.rk-cm-cluster{display:flex;align-items:center;justify-content:center;border-radius:9999px;color:#fff;font:800 13px/1 ${FONT};border:3px solid rgba(255,255,255,.95);box-shadow:0 0 0 5px var(--halo),0 4px 12px rgba(15,23,42,.35)}
.rk-cm-cluster:hover{box-shadow:0 0 0 9px var(--halo),0 4px 14px rgba(15,23,42,.4)}
@media (prefers-reduced-motion: reduce){.rk-cm-pulse{animation:none;opacity:.6}.rk-cm-team .disc{transition:none}}
`;

export function ensureStyles(): void {
  if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
  const el = document.createElement("style");
  el.id = STYLE_ID;
  el.textContent = CSS;
  document.head.appendChild(el);
}

export interface TeamLook {
  name: string;
  color: string | null;
  status: string;
  demo: boolean;
  /** Held by an active assignment: drawn muted so free teams stand out. */
  assignment?: { status: string } | null;
}

export const teamLabel = (t: TeamLook, bn: boolean) =>
  `${t.name}, ${tr(STATUS_TEXT[t.status], bn, t.status)}`;

/** Fills (or refills) a team badge button; the element itself is kept so the marker can keep moving. */
export function paintTeamBadge(el: HTMLElement, t: TeamLook, selected: boolean, bn: boolean): void {
  // classList, not className: MapLibre's own marker classes on this element must stay.
  el.classList.add("rk-cm-btn", "rk-cm-team");
  el.classList.toggle("is-sel", selected);
  el.classList.toggle("is-assigned", !!t.assignment);
  el.style.setProperty("--ring", STATUS_RING[t.status] || "#cbd5e1");
  el.style.zIndex = selected ? "8" : "6";
  const label = `${teamLabel(t, bn)}${t.assignment ? (bn ? ", দায়িত্ব দেওয়া" : `, ${t.assignment.status}`) : ""}`;
  el.setAttribute("aria-label", label);
  el.setAttribute("aria-pressed", String(selected));
  el.innerHTML = "";
  const disc = document.createElement("span");
  disc.className = "disc";
  disc.style.background = t.color || TEAM_FALLBACK_COLOR;
  disc.textContent = initials(t.name);
  const name = document.createElement("span");
  name.className = "name";
  name.textContent = label;
  el.append(disc, name);
}

export function personPin(p: { priority: Priority; people: number; demo: boolean; approximate: boolean; asg?: string; tc?: string }, selected: boolean, bn: boolean, motion: boolean): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  const color = PRIORITY_STYLE[p.priority]?.color || PRIORITY_STYLE.standard.color;
  const assigned = !!p.asg;
  el.className = `rk-cm-btn rk-cm-person${p.approximate ? " approx" : ""}${selected ? " is-sel" : ""}${assigned ? " assigned" : ""}`;
  el.style.setProperty("--c", color);
  el.style.setProperty("--tc", p.tc || TEAM_FALLBACK_COLOR);
  // Waiting groups above assigned ones; the most urgent on top.
  el.style.zIndex = selected ? "7" : assigned ? "2" : p.priority === "critical" ? "5" : p.priority === "urgent" ? "4" : "3";
  if (p.priority === "critical" && motion && !assigned) {
    const ring = document.createElement("span");
    ring.className = "rk-cm-pulse";
    el.append(ring);
  }
  const dot = document.createElement("span");
  dot.className = "dot";
  dot.style.background = color;
  dot.textContent = num(p.people, bn);
  el.append(dot);
  const pr = PRIORITY_STYLE[p.priority] || PRIORITY_STYLE.standard;
  el.setAttribute(
    "aria-label",
    `${bn ? pr.bn : pr.en}: ${num(p.people, bn)} ${bn ? "জন" : p.people === 1 ? "person" : "people"}${p.approximate ? (bn ? ", আনুমানিক অবস্থান" : ", approximate location") : ""}${p.demo ? "" : bn ? ", লাইভ এসওএস" : ", live SOS"}${assigned ? (bn ? ", দল দেওয়া হয়েছে" : `, ${p.asg}`) : ""}`
  );
  el.setAttribute("aria-pressed", String(selected));
  return el;
}

/** A count bubble; red halo when it holds a critical request, amber when urgent. */
export function clusterBubble(count: number, critical: number, urgent: number, bn: boolean): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  const color = critical > 0 ? PRIORITY_STYLE.critical.color : urgent > 0 ? PRIORITY_STYLE.urgent.color : PRIORITY_STYLE.standard.color;
  const size = Math.round(Math.min(64, 30 + Math.sqrt(count) * 4));
  el.className = "rk-cm-btn rk-cm-cluster";
  el.style.cssText = `width:${size}px;height:${size}px;background:${color};--halo:${color}40;z-index:4`;
  el.textContent = num(count, bn);
  el.setAttribute(
    "aria-label",
    bn ? `${num(count, bn)}টি অনুরোধ এখানে, কাছে যেতে চাপুন` : `${count} requests here${critical ? `, ${critical} critical` : ""}. Zoom in`
  );
  return el;
}
