"use client";

// Mission control for a rescue team: who needs help, in which order to go,
// when the team will get there, and the road route. Requests are simulated in
// the browser (demo); triage, road times (OSRM), the look-ahead plan and the
// mission steps are real logic.

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  CloudRain,
  HeartHandshake,
  LocateFixed,
  Navigation,
  RotateCcw,
  Timer,
  Undo2,
  Users,
  Waves,
  X,
} from "lucide-react";
import { MissionMap, MapSurvivor } from "./MissionMap";
import {
  MissionStatus,
  NEED_TEXT,
  ON_SCENE_MIN,
  OPERATING_AREAS,
  OperatingArea,
  PRIORITY_STYLE,
  PlanStop,
  Priority,
  STATUS_STEPS,
  Survivor,
  VULNERABLE_TEXT,
  haversineKm,
  makeCandidates,
  planMissions,
  triage,
} from "@/lib/rescueSim";
import { Matrix, RoadRoute, directionsUrl, estimateTravel, roadRoute, travelFrom, travelMatrix } from "@/services/routing";
import { districtAtPoint, loadDistrictGeometry } from "@/lib/districts";
import { readGpsPosition } from "@/services/auth";
import { getPredictions } from "@/services/api";
import { Language, toBnNum } from "@/lib/translations";
import type { DistrictPrediction } from "@/types/api";

interface Props {
  lang: Language;
  teamName: string | null;
}

type ListTab = "plan" | "critical" | "done";
type Saved = { status: Record<string, MissionStatus>; fromId: string | null; rescuedAt: Record<string, number> };

const SHOWN = 14;
const AREA_KEY = "rokkha_mission_area";
// The rescuer's own position, kept on this device so distances start from them next time.
const GPS_KEY = "rokkha_rescuer_position";
const GPS_KEEP_MS = 12 * 3600 * 1000;
const PLAN_ON_MAP = 4;
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const ACTIVE: MissionStatus[] = ["accepted", "en_route", "arrived"];
const EMPTY: Saved = { status: {}, fromId: null, rescuedAt: {} };

const STEP_TEXT: Record<MissionStatus, { en: string; bn: string; next: { en: string; bn: string } | null }> = {
  waiting: { en: "Waiting", bn: "অপেক্ষায়", next: { en: "Start this mission", bn: "এই মিশন শুরু করুন" } },
  accepted: { en: "Accepted", bn: "গৃহীত", next: { en: "We are on our way", bn: "আমরা রওনা দিয়েছি" } },
  en_route: { en: "On the way", bn: "পথে", next: { en: "We have arrived", bn: "আমরা পৌঁছেছি" } },
  arrived: { en: "Arrived", bn: "পৌঁছেছি", next: { en: "Everyone is safe — rescued", bn: "সবাই নিরাপদ — উদ্ধার সম্পন্ন" } },
  rescued: { en: "Rescued", bn: "উদ্ধার সম্পন্ন", next: null },
};

const LEVEL_TEXT: Record<string, { en: string; bn: string; tone: string }> = {
  alert: { en: "Flood alert", bn: "বন্যা সতর্কতা", tone: "bg-[#FDECEA] text-[#B3261E] border-[#F2B8B5]" },
  watch: { en: "Flood watch", bn: "বন্যা নজরদারি", tone: "bg-[#FFF3E0] text-[#8A4B00] border-[#FFCC80]" },
  none: { en: "No flood alert", bn: "বন্যা সতর্কতা নেই", tone: "bg-rk-page text-rk-muted border-rk-line" },
};

export function RescueMissions({ lang, teamName }: Props) {
  const bn = lang === "bn";
  const tr = (en: string, bnText: string) => (bn ? bnText : en);
  const num = (v: number | string) => (bn ? toBnNum(String(v)) : String(v));
  const kmText = (km: number) => `${num(km < 10 ? km.toFixed(1) : Math.round(km))} ${tr("km", "কিমি")}`;
  const minText = (min: number) => {
    const m = Math.max(1, Math.round(min));
    return m < 60 ? `${num(m)} ${tr("min", "মিনিট")}` : `${num(Math.floor(m / 60))} ${tr("h", "ঘ")} ${num(m % 60)} ${tr("min", "মি")}`;
  };

  // ---------- clock ----------
  const [openedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(t);
  }, []);
  const extraMin = Math.floor((now - openedAt) / 60000);
  const clock = (inMin: number) =>
    num(new Date(now + inMin * 60000).toLocaleTimeString(bn ? "bn-BD" : "en-GB", { hour: "2-digit", minute: "2-digit" }));

  // ---------- area, the rescuer's own position, saved progress ----------
  const day = useMemo(todayKey, []);
  const [areaId, setAreaId] = useState<string>("sunamganj");
  const [gps, setGps] = useState<{ lng: number; lat: number; at: number } | null>(null);
  const [gpsProblem, setGpsProblem] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  useEffect(() => {
    // Remembered on this device: the last area, and the rescuer's own position if recent.
    try {
      const raw = window.localStorage.getItem(GPS_KEY);
      const pos = raw ? JSON.parse(raw) : null;
      if (pos && Date.now() - pos.at < GPS_KEEP_MS) setGps(pos);
    } catch {
      /* ignore */
    }
    const saved = window.localStorage.getItem(AREA_KEY);
    if (saved && (saved === "gps" || OPERATING_AREAS.some((a) => a.id === saved))) setAreaId(saved);
  }, []);

  const area: OperatingArea = useMemo(() => {
    if (areaId === "gps" && gps)
      return { id: "gps", en: "Around you", bn: "আপনার আশেপাশে", base: { en: "Your location", bn: "আপনার অবস্থান" }, lng: gps.lng, lat: gps.lat };
    return OPERATING_AREAS.find((a) => a.id === areaId) || OPERATING_AREAS[0];
  }, [areaId, gps]);
  const areaKey = area.id === "gps" ? `gps:${area.lng.toFixed(2)},${area.lat.toFixed(2)}` : area.id;
  // The rescuer's position counts when it is inside this area (within 15 km of its centre).
  const gpsHere = gps && haversineKm(gps, area) < 15 ? gps : null;
  const storeKey = `rokkha_missions_v2_${areaKey}_${day}`;

  const [saved, setSaved] = useState<Saved>(EMPTY);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storeKey);
      setSaved(raw ? JSON.parse(raw) : EMPTY);
    } catch {
      setSaved(EMPTY);
    }
  }, [storeKey]);
  const save = useCallback(
    (next: Saved) => {
      setSaved(next);
      try {
        window.localStorage.setItem(storeKey, JSON.stringify(next));
      } catch {
        /* private mode: progress lasts for this visit only */
      }
    },
    [storeKey]
  );

  // ---------- flood forecast for the area (real, from the backend) ----------
  const [forecast, setForecast] = useState<DistrictPrediction[] | null>(null);
  useEffect(() => {
    getPredictions(day)
      .then(setForecast)
      .catch(() => setForecast(null));
  }, [day]);
  const areaForecast = forecast?.find((p) => p.name.toLowerCase() === area.en.toLowerCase() && p.status === "predicted") || null;

  // ---------- the requests (simulated, placed near real roads) ----------
  const [survivors, setSurvivors] = useState<Survivor[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    setSurvivors(null);
    (async () => {
      const geo = await loadDistrictGeometry().catch(() => null);
      let candidates = makeCandidates(areaKey, day, area, 44);
      if (geo) candidates = candidates.filter((c) => districtAtPoint(geo, c.lng, c.lat));
      candidates = candidates.slice(0, 28);
      const travel = await travelFrom(area, candidates).catch(() => candidates.map((c) => estimateTravel(area, c)));
      // People live along roads and embankments: drop points far from any road OSRM knows.
      let keep = candidates.filter((_, i) => travel[i].offRoadM === null || travel[i].offRoadM! < 450);
      if (keep.length < 8) keep = candidates;
      if (!cancelled) setSurvivors(keep.slice(0, SHOWN));
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaKey, day]);

  // ---------- where the team starts from: the last rescue, the rescuer's GPS, or the base ----------
  const statusOf = (id: string): MissionStatus => saved.status[id] || "waiting";
  const fromSurvivor = survivors?.find((s) => s.id === saved.fromId) || null;
  const origin = useMemo(() => {
    if (fromSurvivor) return { lng: fromSurvivor.lng, lat: fromSurvivor.lat, isBase: false, kind: "rescue" as const };
    if (gpsHere) return { lng: gpsHere.lng, lat: gpsHere.lat, isBase: false, kind: "gps" as const };
    return { lng: area.lng, lat: area.lat, isBase: true, kind: "base" as const };
  }, [fromSurvivor, gpsHere, area]);

  // ---------- road times between the team and every open request ----------
  const openIds = useMemo(
    () => (survivors || []).filter((s) => (saved.status[s.id] || "waiting") !== "rescued").map((s) => s.id),
    [survivors, saved]
  );
  const [matrix, setMatrix] = useState<{ ids: string[]; m: Matrix } | null>(null);
  useEffect(() => {
    if (!survivors) return;
    const ctrl = new AbortController();
    const pts = [origin, ...openIds.map((id) => survivors.find((s) => s.id === id)!)];
    travelMatrix(pts, ctrl.signal)
      .then((m) => setMatrix({ ids: openIds, m }))
      .catch(() => {});
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [survivors, origin.lng, origin.lat, openIds.join(",")]);
  const matrixReady = !!matrix && matrix.ids.join(",") === openIds.join(",");

  // ---------- triage + the look-ahead plan ----------
  const { rows, plan } = useMemo(() => {
    if (!survivors) return { rows: [], plan: [] as PlanStop[] };
    const base = survivors.map((s) => {
      const waited = s.waitedMin + extraMin;
      const dangerLeft = s.dangerMin === null ? null : s.dangerMin - extraMin;
      return { s, waited, dangerLeft, priority: triage(s, waited, dangerLeft), status: statusOf(s.id) };
    });
    let plan: PlanStop[] = [];
    if (matrixReady) {
      const idxOf = (id: string) => matrix!.ids.indexOf(id) + 1;
      const active = base.find((r) => ACTIVE.includes(r.status));
      const start = active ? { at: idxOf(active.s.id), t: matrix!.m.min[0][idxOf(active.s.id)] + ON_SCENE_MIN } : { at: 0, t: 0 };
      plan = planMissions(
        base.filter((r) => r.status === "waiting").map((r) => ({ id: r.s.id, idx: idxOf(r.s.id), priority: r.priority, waited: r.waited, dangerLeft: r.dangerLeft })),
        matrix!.m.min,
        matrix!.m.km,
        matrix!.m.estimated,
        start
      );
    }
    const order = new Map(plan.map((p, i) => [p.id, i]));
    const rows = base.map((r) => {
      const i = order.get(r.s.id);
      const j = matrixReady ? matrix!.ids.indexOf(r.s.id) + 1 : 0;
      const fromTeam = j > 0 ? { min: matrix!.m.min[0][j], km: matrix!.m.km[0][j] } : null;
      return { ...r, order: i === undefined ? null : i + 1, stop: i === undefined ? null : plan[i], fromTeam };
    });
    return { rows, plan };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [survivors, saved, matrix, matrixReady, extraMin]);

  const byOrder = rows.filter((r) => r.order !== null).sort((a, b) => a.order! - b.order!);
  const active = rows.find((r) => ACTIVE.includes(r.status)) || null;
  const recommended = byOrder[0] || null;
  const rescued = rows.filter((r) => r.status === "rescued");
  const lateStops = byOrder.filter((r) => r.stop?.late);
  const stats = {
    waiting: byOrder.length,
    critical: byOrder.filter((r) => r.priority === "critical").length,
    people: byOrder.reduce((n, r) => n + r.s.people, 0),
    saved: rescued.reduce((n, r) => n + r.s.people, 0),
  };
  const finishIn = plan.length ? plan[plan.length - 1].arriveMin + ON_SCENE_MIN : 0;

  // ---------- selection + route ----------
  const [selectedId, setSelectedId] = useState<string | null>(null);
  useEffect(() => setSelectedId(null), [areaKey]);
  useEffect(() => {
    // Always show something useful: the current mission, else the first stop of the plan.
    if (!matrixReady) return;
    const current = rows.find((r) => r.s.id === selectedId);
    if (!current || current.status === "rescued") setSelectedId(active?.s.id ?? recommended?.s.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matrixReady, rows]);

  const selected = rows.find((r) => r.s.id === selectedId) || null;
  const [route, setRoute] = useState<RoadRoute | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  useEffect(() => {
    setRoute(null);
    if (!selected || selected.status === "rescued") return;
    const ctrl = new AbortController();
    setRouteLoading(true);
    roadRoute(origin, selected.s, ctrl.signal)
      .then((r) => setRoute(r))
      .catch(() => {})
      .finally(() => setRouteLoading(false));
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.s.id, selected?.status === "rescued", origin.lng, origin.lat]);

  // The next stops of the plan, drawn faintly on the map as a look-ahead.
  const planKey = byOrder.map((r) => r.s.id).join(",");
  const planPath = useMemo(() => {
    if (!survivors) return [] as [number, number][];
    const stops = [active?.s, ...byOrder.slice(0, PLAN_ON_MAP).map((r) => r.s)].filter(Boolean) as Survivor[];
    return [[origin.lng, origin.lat] as [number, number], ...stops.map((s) => [s.lng, s.lat] as [number, number])];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [survivors, active?.s.id, planKey, origin.lng, origin.lat]);

  // ---------- actions ----------
  const [notice, setNotice] = useState<{ en: string; bn: string } | null>(null);
  const advance = (id: string) => {
    const cur = statusOf(id);
    const next: MissionStatus = cur === "waiting" ? "accepted" : STATUS_STEPS[STATUS_STEPS.indexOf(cur) + 1];
    const s = survivors!.find((x) => x.id === id)!;
    if (next === "rescued") {
      save({ status: { ...saved.status, [id]: "rescued" }, fromId: id, rescuedAt: { ...saved.rescuedAt, [id]: Date.now() } });
      setNotice({
        en: `${s.reference}: ${s.people} ${s.people === 1 ? "person" : "people"} safe. The plan now starts from where you are.`,
        bn: `${s.reference}: ${toBnNum(String(s.people))} জন নিরাপদ। পরিকল্পনা এখন আপনার বর্তমান অবস্থান থেকে।`,
      });
      setSelectedId(null);
    } else {
      save({ ...saved, status: { ...saved.status, [id]: next } });
      setNotice(null);
      setSelectedId(id);
    }
  };
  const release = (id: string) => {
    const status = { ...saved.status };
    delete status[id];
    save({ ...saved, status });
  };
  const backToBase = () => save({ ...saved, fromId: null });
  const resetDemo = () => {
    if (!window.confirm(tr("Start the demo again? All missions go back to waiting.", "ডেমো আবার শুরু করবেন? সব মিশন আবার অপেক্ষায় যাবে।"))) return;
    save(EMPTY);
    setNotice(null);
  };
  const chooseArea = (id: string) => {
    setAreaId(id);
    setNotice(null);
    window.localStorage.setItem(AREA_KEY, id);
  };
  const useMyLocation = async () => {
    setGpsProblem(null);
    setLocating(true);
    try {
      const [lng, lat] = await readGpsPosition(bn);
      const pos = { lng, lat, at: Date.now() };
      setGps(pos);
      window.localStorage.setItem(GPS_KEY, JSON.stringify(pos));
      const near = OPERATING_AREAS.map((a) => ({ a, km: haversineKm(a, { lng, lat }) })).sort((x, y) => x.km - y.km)[0];
      chooseArea(near && near.km < 15 ? near.a.id : "gps");
      if (saved.fromId) save({ ...saved, fromId: null });
    } catch (error) {
      setGpsProblem((error as Error).message || tr("Location not available.", "অবস্থান পাওয়া যায়নি।"));
    } finally {
      setLocating(false);
    }
  };
  const forgetMyLocation = () => {
    window.localStorage.removeItem(GPS_KEY);
    setGps(null);
    if (areaId === "gps") chooseArea(OPERATING_AREAS[0].id);
  };

  const [tab, setTab] = useState<ListTab>("plan");
  const listRows = tab === "done" ? rescued : tab === "critical" ? byOrder.filter((r) => r.priority === "critical") : byOrder;

  const mapRows: MapSurvivor[] = useMemo(
    () => rows.map((r) => ({ s: r.s, priority: r.priority, status: r.status, order: r.order })),
    [rows]
  );
  const onSelect = useCallback((id: string) => setSelectedId(id), []);

  // ---------- small pieces ----------
  const priorityPill = (p: Priority) => (
    <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-white" style={{ background: PRIORITY_STYLE[p].color }}>
      {tr(PRIORITY_STYLE[p].en, PRIORITY_STYLE[p].bn)}
    </span>
  );
  const whoText = (s: Survivor) =>
    [`${num(s.people)} ${tr(s.people === 1 ? "person" : "people", "জন")}`, ...s.vulnerable.map((v) => tr(VULNERABLE_TEXT[v].en, VULNERABLE_TEXT[v].bn))].join(" · ");
  const dangerText = (left: number) =>
    left <= 0 ? tr("Water may already be dangerous", "পানি হয়তো এখনই বিপজ্জনক") : tr(`Water dangerous in ~${minText(left)}`, `~${minText(left)} পরে পানি বিপজ্জনক`);

  // ---------- the main card: current mission, or the selected / first planned one ----------
  const focus = active || selected || recommended;
  const missionCard = () => {
    if (!focus) {
      return (
        <div className="rounded-2xl border border-rk-success/40 bg-rk-success-soft p-5 text-center">
          <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-rk-success text-white">
            <Check className="h-6 w-6" />
          </div>
          <div className="text-lg font-extrabold text-rk-forest">{tr("Every request here is done", "এখানকার সব অনুরোধ সম্পন্ন")}</div>
          <p className="mt-1 text-sm text-rk-muted">{tr(`${stats.saved} people brought to safety.`, `${num(stats.saved)} জনকে নিরাপদে আনা হয়েছে।`)}</p>
        </div>
      );
    }
    const isActive = !!active && focus.s.id === active.s.id;
    const isRecommended = !active && recommended && focus.s.id === recommended.s.id;
    const step = STEP_TEXT[focus.status];
    const busyElsewhere = !!active && !isActive;
    const accent = isActive ? "#2E7D32" : PRIORITY_STYLE[focus.priority].color;
    const t =
      route && selected?.s.id === focus.s.id
        ? { km: route.km, min: route.min, estimated: route.estimated }
        : focus.fromTeam
          ? { ...focus.fromTeam, estimated: !!matrix?.m.estimated }
          : null;
    const headline = isActive
      ? tr("Current mission", "চলমান মিশন")
      : isRecommended
        ? tr("Go here next", "পরবর্তী গন্তব্য")
        : focus.status === "rescued"
          ? tr("Rescued", "উদ্ধার সম্পন্ন")
          : tr(`Selected · #${focus.order ?? "–"} in the plan`, `বাছাই করা · পরিকল্পনায় #${num(focus.order ?? "–")}`);
    return (
      <section aria-live="polite" className="overflow-hidden rounded-2xl border bg-white shadow-[0_8px_24px_rgba(23,61,50,0.12)]" style={{ borderColor: `${accent}66` }}>
        <div className="flex items-center justify-between gap-2 px-4 py-2 text-white" style={{ background: `linear-gradient(100deg, ${accent} 0%, ${accent}D9 100%)` }}>
          <span className="text-[11px] font-extrabold uppercase tracking-[0.1em]">{headline}</span>
          <span className="font-mono text-xs font-bold opacity-90">{focus.s.reference}</span>
        </div>
        <div className="space-y-2.5 px-4 pb-4 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {priorityPill(focus.priority)}
            <span className="text-[15px] font-extrabold text-rk-forest">{whoText(focus.s)}</span>
          </div>
          {focus.s.seriousInjury && (
            <div className="flex items-center gap-1.5 text-sm font-bold text-[#C62828]">
              <AlertTriangle className="h-4 w-4" /> {tr("Seriously ill or injured", "গুরুতর অসুস্থ বা আহত")}
            </div>
          )}
          {focus.dangerLeft !== null && focus.status !== "rescued" && (
            <div className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-bold ${focus.dangerLeft <= 60 ? "bg-[#FDECEA] text-[#B3261E]" : "bg-[#E3F0FB] text-[#0B47A1]"}`}>
              <Waves className="h-4 w-4 shrink-0" /> {dangerText(focus.dangerLeft)}
            </div>
          )}
          <p className="text-sm leading-snug text-rk-ink">“{tr(focus.s.note.en, focus.s.note.bn)}”</p>
          <div className="flex flex-wrap gap-1.5">
            {focus.s.needs.map((n) => (
              <span key={n} className="rounded-md bg-rk-secondary px-2 py-0.5 text-xs font-bold text-rk-forest">
                {tr(NEED_TEXT[n].en, NEED_TEXT[n].bn)}
              </span>
            ))}
          </div>
          <div className="text-[13px] text-rk-muted">{tr(focus.s.place.en, focus.s.place.bn)}</div>

          {focus.status !== "rescued" && (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-[#EEF4FE] px-3 py-2">
                <div className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-[#0B47A1]/80">
                  <Navigation className="h-3 w-3" /> {tr("By road", "সড়ক পথে")}
                </div>
                <div className="text-base font-extrabold text-[#0B47A1]">{t ? `${t.estimated ? "≈ " : ""}${kmText(t.km)} · ${minText(t.min)}` : tr("measuring…", "মাপা হচ্ছে…")}</div>
              </div>
              <div className="rounded-xl bg-rk-page px-3 py-2">
                <div className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-rk-muted">
                  <Clock className="h-3 w-3" /> {isActive ? tr("Waiting", "অপেক্ষা") : tr("Arrive", "পৌঁছানো")}
                </div>
                <div className="text-base font-extrabold text-rk-forest">{isActive ? minText(focus.waited) : focus.stop ? `≈ ${clock(focus.stop.arriveMin)}` : "—"}</div>
              </div>
            </div>
          )}
          {focus.stop?.late && (
            <div className="flex items-start gap-1.5 rounded-lg bg-[#FDECEA] px-2.5 py-1.5 text-xs font-bold text-[#B3261E]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {tr("This plan arrives after the water gets dangerous here. Send another team or go now.", "এই পরিকল্পনায় পানি বিপজ্জনক হওয়ার পরে পৌঁছানো হবে। অন্য দল পাঠান বা এখনই যান।")}
            </div>
          )}

          {isActive && (
            <ol className="grid grid-cols-4 gap-1 pt-1" aria-label={tr("Mission progress", "মিশনের অগ্রগতি")}>
              {STATUS_STEPS.map((st, i) => {
                const done = STATUS_STEPS.indexOf(focus.status) >= i;
                return (
                  <li key={st} className="flex flex-col items-center gap-1 text-center">
                    <span className={`h-1.5 w-full rounded-full ${done ? "bg-[#2E7D32]" : "bg-rk-line"}`} />
                    <span className={`text-[11px] font-bold leading-tight ${done ? "text-[#2E7D32]" : "text-rk-muted"}`}>{tr(STEP_TEXT[st].en, STEP_TEXT[st].bn)}</span>
                  </li>
                );
              })}
            </ol>
          )}

          {step.next && (
            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={busyElsewhere}
                onClick={() => advance(focus.s.id)}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl text-base font-extrabold text-white shadow-[0_4px_12px_rgba(23,61,50,0.25)] transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
                style={{ background: isActive ? "#2E7D32" : "#173D32" }}
              >
                {tr(step.next.en, step.next.bn)} <ArrowRight className="h-5 w-5" />
              </button>
              {busyElsewhere && (
                <p className="text-center text-xs font-semibold text-rk-muted">
                  {tr(`Finish ${active!.s.reference} first, or give it back.`, `আগে ${active!.s.reference} শেষ করুন বা ফিরিয়ে দিন।`)}
                </p>
              )}
              <div className="flex gap-2">
                <a
                  href={directionsUrl(origin, focus.s)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-rk-line bg-white text-sm font-bold text-[#0B47A1] hover:bg-[#EEF4FE]"
                >
                  <Navigation className="h-4 w-4" /> {tr("Directions", "দিকনির্দেশনা")}
                </a>
                {isActive && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(tr(`Give ${focus.s.reference} back to the queue?`, `${focus.s.reference} তালিকায় ফিরিয়ে দেবেন?`))) release(focus.s.id);
                    }}
                    className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-rk-line bg-white px-3 text-sm font-bold text-rk-danger hover:bg-rk-danger-soft"
                  >
                    <Undo2 className="h-4 w-4" /> {tr("Give back", "ফিরিয়ে দিন")}
                  </button>
                )}
              </div>
            </div>
          )}
          {!isActive && !isRecommended && recommended && focus.status !== "rescued" && (
            <button type="button" onClick={() => setSelectedId(recommended.s.id)} className="w-full text-left text-xs font-semibold text-rk-muted hover:text-rk-forest">
              {tr("The plan says go first to", "পরিকল্পনা অনুযায়ী আগে")} <b className="text-rk-forest">{recommended.s.reference}</b> →
            </button>
          )}
        </div>
      </section>
    );
  };

  const statTiles = [
    { k: tr("Waiting", "অপেক্ষায়"), v: stats.waiting, c: "#173D32", bg: "#F4F0E6", Icon: Clock },
    { k: tr("Critical", "সংকটাপন্ন"), v: stats.critical, c: PRIORITY_STYLE.critical.color, bg: "#FDECEA", Icon: AlertTriangle },
    { k: tr("People", "মানুষ"), v: stats.people, c: "#0B47A1", bg: "#EEF4FE", Icon: Users },
    { k: tr("Saved", "উদ্ধার"), v: stats.saved, c: "#2E7D32", bg: "#E6F2E9", Icon: HeartHandshake },
  ];

  // ---------- layout ----------
  return (
    <div className="space-y-3">
      {/* Top bar: team, area, forecast, numbers */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-rk-line bg-white px-3 py-3 shadow-xs sm:px-4">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="truncate text-[15px] font-extrabold text-rk-forest">{teamName || tr("Rescue team", "উদ্ধারকারী দল")}</div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-rk-muted">
            <label htmlFor="rk-area" className="sr-only">
              {tr("Area", "এলাকা")}
            </label>
            <select
              id="rk-area"
              value={area.id}
              onChange={(e) => chooseArea(e.target.value)}
              className="h-8 rounded-lg border border-rk-line bg-rk-page px-2 text-[13px] font-bold text-rk-forest"
            >
              {OPERATING_AREAS.map((a) => (
                <option key={a.id} value={a.id}>
                  {tr(a.en, a.bn)}
                </option>
              ))}
              {gps && <option value="gps">{tr("Around you", "আপনার আশেপাশে")}</option>}
            </select>
            {gpsHere ? (
              <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-rk-brand/30 bg-rk-brand-soft pl-2 pr-1 text-[12px] font-bold text-rk-brand">
                <LocateFixed className="h-3.5 w-3.5" />
                {tr(`From your location (${clock((gpsHere.at - now) / 60000)})`, `আপনার অবস্থান থেকে (${clock((gpsHere.at - now) / 60000)})`)}
                <button type="button" onClick={forgetMyLocation} aria-label={tr("Forget my location", "আমার অবস্থান ভুলে যান")} className="ml-0.5 rounded p-0.5 hover:bg-white">
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={useMyLocation}
                disabled={locating}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-rk-line bg-white px-2 text-[13px] font-bold text-rk-brand hover:bg-rk-brand-soft disabled:opacity-60"
              >
                <LocateFixed className="h-3.5 w-3.5" /> {locating ? tr("Locating…", "খোঁজা হচ্ছে…") : tr("Start from my location", "আমার অবস্থান থেকে")}
              </button>
            )}
            {areaForecast && (
              <span className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[12px] font-bold ${LEVEL_TEXT[areaForecast.alert_level || "none"].tone}`}>
                <CloudRain className="h-3.5 w-3.5" />
                {tr(LEVEL_TEXT[areaForecast.alert_level || "none"].en, LEVEL_TEXT[areaForecast.alert_level || "none"].bn)}
                {areaForecast.probability !== null ? ` · ${num(Math.round(areaForecast.probability * 100))}%` : ""}
              </span>
            )}
          </div>
        </div>
        <dl className="grid w-full grid-cols-4 gap-1.5 sm:w-auto">
          {statTiles.map((x) => (
            <div key={x.k} className="rounded-xl px-2.5 py-1.5 sm:min-w-[82px]" style={{ background: x.bg }}>
              <dd className="flex items-center gap-1 text-lg font-extrabold leading-none" style={{ color: x.c }}>
                <x.Icon className="h-3.5 w-3.5 opacity-80" />
                {num(x.v)}
              </dd>
              <dt className="mt-0.5 text-[11px] font-semibold text-rk-muted">{x.k}</dt>
            </div>
          ))}
        </dl>
      </div>

      {gpsProblem && (
        <div role="alert" className="rounded-xl border border-rk-danger-accent/40 bg-rk-danger-soft px-3.5 py-2 text-sm font-semibold text-rk-danger">
          {gpsProblem}
        </div>
      )}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_400px]">
        {/* Map */}
        <div className="relative h-[52vh] min-h-[340px] overflow-hidden rounded-2xl border border-rk-line bg-[#F4F0E6] lg:h-[calc(100vh-300px)] lg:min-h-[520px]">
          {survivors ? (
            <MissionMap
              origin={origin}
              survivors={mapRows}
              selectedId={selectedId}
              activeId={active?.s.id ?? null}
              route={route}
              routeLoading={routeLoading}
              planPath={planPath}
              fitKey={areaKey}
              bn={bn}
              onSelect={onSelect}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm font-semibold text-rk-muted animate-pulse">
              {tr("Loading requests and roads…", "অনুরোধ ও রাস্তা আনা হচ্ছে…")}
            </div>
          )}
          {/* Key: only what is on the map */}
          <div className="pointer-events-none absolute bottom-2 left-2 z-10 flex max-w-[calc(100%-1rem)] flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-rk-ink shadow sm:px-3 sm:py-1.5 sm:text-[11.5px]">
            {(["critical", "urgent", "standard"] as Priority[]).map((p) => (
              <span key={p} className="flex items-center gap-1">
                <span className="h-3 w-3 rounded-full border-2 border-white shadow" style={{ background: PRIORITY_STYLE[p].color }} />
                {tr(PRIORITY_STYLE[p].en, PRIORITY_STYLE[p].bn)}
              </span>
            ))}
            <span className="hidden items-center gap-1 sm:flex">
              <span className="h-1.5 w-5 rounded-full bg-[#1A73E8]" />
              {tr("Road route", "সড়ক পথ")}
            </span>
            <span className="hidden items-center gap-1 sm:flex">
              <span className="w-5 border-t-2 border-dashed border-[#173D32]/60" />
              {tr("Next stops", "পরের গন্তব্য")}
            </span>
          </div>
          {origin.kind === "rescue" && fromSurvivor && (
            <div className="absolute left-2 top-2 z-10 flex items-center gap-2 rounded-full bg-white/95 py-1 pl-3 pr-1 text-xs font-bold text-rk-forest shadow">
              {tr(`Starting from ${fromSurvivor.reference}`, `${fromSurvivor.reference} থেকে শুরু`)}
              <button type="button" onClick={backToBase} className="rounded-full bg-rk-secondary px-2.5 py-1 text-[11px] font-extrabold hover:bg-rk-sand">
                {tr("Back to base", "ঘাঁটিতে ফিরুন")}
              </button>
            </div>
          )}
        </div>

        {/* Mission panel */}
        <div className="flex min-w-0 flex-col gap-3 [&>*]:shrink-0 lg:max-h-[calc(100vh-300px)] lg:min-h-[520px] lg:overflow-y-auto lg:pr-1">
          {notice && (
            <div role="status" className="flex items-start gap-2 rounded-xl border border-rk-success/40 bg-rk-success-soft px-3.5 py-2.5 text-sm font-semibold text-rk-success">
              <Check className="mt-0.5 h-4 w-4 shrink-0" /> {tr(notice.en, notice.bn)}
            </div>
          )}
          {lateStops.length > 0 && (
            <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#F2B8B5] bg-[#FDECEA] px-3 py-2 text-[13px] font-semibold leading-snug text-[#B3261E]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {tr(
                  `Looking ahead: at this pace one team reaches ${lateStops.length} place${lateStops.length === 1 ? "" : "s"} after the water gets dangerous (${lateStops.map((r) => r.s.reference).join(", ")}). Ask for another team.`,
                  `সামনের হিসাব: এই গতিতে একটি দল ${num(lateStops.length)}টি জায়গায় পানি বিপজ্জনক হওয়ার পরে পৌঁছাবে (${lateStops.map((r) => r.s.reference).join(", ")})। আরেকটি দল চান।`
                )}
              </span>
            </div>
          )}
          {survivors && matrixReady ? missionCard() : <div className="h-56 rounded-2xl border border-rk-line bg-white animate-pulse" />}

          {/* The plan */}
          <section className="rounded-2xl border border-rk-line bg-white">
            <div className="flex gap-1 border-b border-rk-line p-1.5" role="tablist">
              {(
                [
                  { id: "plan", label: tr("Plan", "পরিকল্পনা"), n: byOrder.length },
                  { id: "critical", label: tr("Critical", "সংকটাপন্ন"), n: stats.critical },
                  { id: "done", label: tr("Rescued", "উদ্ধার"), n: rescued.length },
                ] as { id: ListTab; label: string; n: number }[]
              ).map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === x.id}
                  onClick={() => setTab(x.id)}
                  className={`flex-1 rounded-lg px-2 py-1.5 text-[13px] font-bold transition ${tab === x.id ? "bg-rk-forest text-white" : "text-rk-muted hover:bg-rk-page"}`}
                >
                  {x.label} <span className="opacity-80">{num(x.n)}</span>
                </button>
              ))}
            </div>
            {tab !== "done" && plan.length > 0 && (
              <div className="flex items-center gap-2 border-b border-rk-line bg-rk-page/60 px-3 py-2 text-xs text-rk-muted">
                <Timer className="h-4 w-4 shrink-0 text-rk-forest" />
                <span>
                  {tr("At this pace everyone is reached by", "এই গতিতে সবার কাছে পৌঁছানো যাবে")} <b className="text-rk-forest">≈ {clock(finishIn)}</b>{" "}
                  {tr(`(${minText(finishIn)}, ${ON_SCENE_MIN} min at each place)`, `(${minText(finishIn)}, প্রতিটি জায়গায় ${num(ON_SCENE_MIN)} মিনিট)`)}
                </span>
              </div>
            )}
            <ol className="relative">
              {listRows.length === 0 && (
                <li className="px-4 py-6 text-center text-sm text-rk-muted">{tab === "done" ? tr("No one rescued yet.", "এখনো কাউকে উদ্ধার করা হয়নি।") : tr("Nothing waiting.", "কেউ অপেক্ষায় নেই।")}</li>
              )}
              {listRows.map((r, i) => {
                const sel = r.s.id === selectedId;
                const color = r.status === "rescued" ? "#8A948C" : PRIORITY_STYLE[r.priority].color;
                const last = i === listRows.length - 1;
                return (
                  <li key={r.s.id} className="relative">
                    {/* timeline spine */}
                    {!last && tab === "plan" && <span className="absolute left-[27px] top-10 h-[calc(100%-24px)] w-0.5 bg-rk-line" aria-hidden="true" />}
                    <button
                      type="button"
                      onClick={() => setSelectedId(r.s.id)}
                      aria-current={sel}
                      className={`relative flex w-full items-center gap-3 px-3 py-2.5 text-left transition ${sel ? "bg-[#EEF4FE]" : "hover:bg-rk-page"}`}
                    >
                      <span className="relative z-[1] flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-white text-sm font-extrabold text-white shadow" style={{ background: color }}>
                        {r.status === "rescued" ? <Check className="h-4 w-4" /> : num(r.order!)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm font-bold text-rk-forest">
                          <Users className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{whoText(r.s)}</span>
                        </span>
                        <span className="flex items-center gap-1 truncate text-xs text-rk-muted">
                          {r.dangerLeft !== null && r.status !== "rescued" && <Waves className={`h-3 w-3 shrink-0 ${r.dangerLeft <= 60 ? "text-[#B3261E]" : "text-[#0B47A1]"}`} />}
                          <span className="truncate">{r.s.needs.map((n) => tr(NEED_TEXT[n].en, NEED_TEXT[n].bn)).join(", ")}</span>
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        {r.status === "rescued" ? (
                          <span className="text-xs font-bold text-[#2E7D32]">{tr("Safe", "নিরাপদ")}</span>
                        ) : r.stop ? (
                          <>
                            <span className={`block text-sm font-extrabold ${r.stop.late ? "text-[#B3261E]" : "text-[#0B47A1]"}`}>≈ {clock(r.stop.arriveMin)}</span>
                            <span className="block text-[11px] text-rk-muted">
                              +{minText(r.stop.legMin)} · {kmText(r.stop.legKm)}
                            </span>
                          </>
                        ) : (
                          <span className="text-xs font-bold text-[#2E7D32]">{tr("Now", "এখন")}</span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>

          <details className="group rounded-2xl border border-rk-line bg-white px-4 py-3 text-sm text-rk-ink">
            <summary className="flex cursor-pointer list-none items-center justify-between font-bold text-rk-forest">
              {tr("How the plan is made", "পরিকল্পনা কীভাবে তৈরি হয়")}
              <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-rk-muted">
              <li>
                <b style={{ color: PRIORITY_STYLE.critical.color }}>{tr("Critical", "সংকটাপন্ন")}</b>:{" "}
                {tr(
                  "seriously ill or injured, a woman in labour, a house breaking up, or water expected to become dangerous within the hour.",
                  "গুরুতর অসুস্থ বা আহত, প্রসব বেদনা, ঘর ভেঙে পড়ছে, বা এক ঘণ্টার মধ্যে পানি বিপজ্জনক হবে।"
                )}
              </li>
              <li>
                <b style={{ color: PRIORITY_STYLE.urgent.color }}>{tr("Urgent", "জরুরি")}</b>:{" "}
                {tr("children, elderly, pregnant or disabled people, rising water, or waiting over 3 hours.", "শিশু, বয়স্ক, গর্ভবতী বা প্রতিবন্ধী মানুষ, বাড়ন্ত পানি, বা ৩ ঘণ্টার বেশি অপেক্ষা।")}
              </li>
              <li>
                {tr(
                  "Within each group the next stop is the one with the shortest drive from the previous stop (real road times), so the whole trip is as short as possible.",
                  "প্রতিটি দলের মধ্যে পরের গন্তব্য হলো আগের জায়গা থেকে সবচেয়ে কম সময়ের পথ (আসল সড়ক সময়), তাই পুরো যাত্রা যতটা সম্ভব ছোট।"
                )}
              </li>
              <li>{tr(`Arrival times assume ${ON_SCENE_MIN} minutes at each place. The plan is redone after every rescue.`, `পৌঁছানোর সময় ধরে প্রতিটি জায়গায় ${num(ON_SCENE_MIN)} মিনিট। প্রতিটি উদ্ধারের পর পরিকল্পনা আবার হয়।`)}</li>
            </ul>
          </details>

          <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-1 text-xs text-rk-muted">
            <span>
              {tr("Demo: requests are simulated. Road routes: OpenStreetMap via OSRM; flooded roads are not known.", "ডেমো: অনুরোধগুলো সিমুলেটেড। সড়ক পথ: OpenStreetMap (OSRM); কোন রাস্তা ডুবে আছে তা জানা নেই।")}
            </span>
            <button type="button" onClick={resetDemo} className="inline-flex items-center gap-1 font-bold text-rk-forest hover:underline">
              <RotateCcw className="h-3.5 w-3.5" /> {tr("Restart demo", "ডেমো আবার শুরু")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
