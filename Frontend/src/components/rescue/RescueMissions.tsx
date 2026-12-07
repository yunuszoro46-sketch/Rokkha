"use client";

// Mission control for a rescue team: who needs help, in which order to go,
// and the road route there. Requests are simulated in the browser (demo); the
// triage rules, road distances (OSRM) and the mission steps are real logic.

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  LocateFixed,
  Navigation,
  RotateCcw,
  Undo2,
  Users,
} from "lucide-react";
import { MissionMap, MapSurvivor } from "./MissionMap";
import {
  MissionStatus,
  NEED_TEXT,
  OPERATING_AREAS,
  OperatingArea,
  PRIORITY_RANK,
  PRIORITY_STYLE,
  Priority,
  STATUS_STEPS,
  Survivor,
  VULNERABLE_TEXT,
  haversineKm,
  makeCandidates,
  triage,
} from "@/lib/rescueSim";
import { RoadRoute, Travel, directionsUrl, estimateTravel, roadRoute, travelFrom } from "@/services/routing";
import { districtAtPoint, loadDistrictGeometry } from "@/lib/districts";
import { readGpsPosition } from "@/services/auth";
import { Language, toBnNum } from "@/lib/translations";

interface Props {
  lang: Language;
  teamName: string | null;
}

type ListTab = "queue" | "critical" | "done";
type Saved = { status: Record<string, MissionStatus>; fromId: string | null; rescuedAt: Record<string, number> };

const SHOWN = 14;
const AREA_KEY = "rokkha_mission_area";
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const ACTIVE: MissionStatus[] = ["accepted", "en_route", "arrived"];

const STEP_TEXT: Record<MissionStatus, { en: string; bn: string; next: { en: string; bn: string } | null }> = {
  waiting: { en: "Waiting", bn: "অপেক্ষায়", next: { en: "Start this mission", bn: "এই মিশন শুরু করুন" } },
  accepted: { en: "Accepted", bn: "গৃহীত", next: { en: "We are on our way", bn: "আমরা রওনা দিয়েছি" } },
  en_route: { en: "On the way", bn: "পথে", next: { en: "We have arrived", bn: "আমরা পৌঁছেছি" } },
  arrived: { en: "Arrived", bn: "পৌঁছেছি", next: { en: "Everyone is safe — rescued", bn: "সবাই নিরাপদ — উদ্ধার সম্পন্ন" } },
  rescued: { en: "Rescued", bn: "উদ্ধার সম্পন্ন", next: null },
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

  // ---------- area, day, saved progress ----------
  const day = useMemo(todayKey, []);
  const [areaId, setAreaId] = useState<string>("sunamganj");
  const [gps, setGps] = useState<{ lng: number; lat: number } | null>(null);
  const [gpsProblem, setGpsProblem] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  useEffect(() => {
    const saved = window.localStorage.getItem(AREA_KEY);
    if (saved && OPERATING_AREAS.some((a) => a.id === saved)) setAreaId(saved);
  }, []);

  const area: OperatingArea = useMemo(() => {
    if (areaId === "gps" && gps)
      return { id: "gps", en: "Around you", bn: "আপনার আশেপাশে", base: { en: "Your location", bn: "আপনার অবস্থান" }, lng: gps.lng, lat: gps.lat };
    return OPERATING_AREAS.find((a) => a.id === areaId) || OPERATING_AREAS[0];
  }, [areaId, gps]);
  const areaKey = area.id === "gps" ? `gps:${area.lng.toFixed(2)},${area.lat.toFixed(2)}` : area.id;
  const storeKey = `rokkha_missions_${areaKey}_${day}`;

  const [saved, setSaved] = useState<Saved>({ status: {}, fromId: null, rescuedAt: {} });
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storeKey);
      setSaved(raw ? JSON.parse(raw) : { status: {}, fromId: null, rescuedAt: {} });
    } catch {
      setSaved({ status: {}, fromId: null, rescuedAt: {} });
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

  // Minutes since the page opened, so waiting times keep counting.
  const [openedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(t);
  }, []);
  const extraMin = Math.floor((now - openedAt) / 60000);

  // ---------- where the team starts from: GPS, the last rescue, or the base ----------
  const statusOf = (id: string): MissionStatus => saved.status[id] || "waiting";
  const fromSurvivor = survivors?.find((s) => s.id === saved.fromId) || null;
  const origin = useMemo(() => {
    if (fromSurvivor) return { lng: fromSurvivor.lng, lat: fromSurvivor.lat, isBase: false };
    if (area.id === "gps") return { lng: area.lng, lat: area.lat, isBase: false };
    return { lng: area.lng, lat: area.lat, isBase: true };
  }, [fromSurvivor, area]);

  // ---------- road distance from the team to every open request ----------
  const [travel, setTravel] = useState<Record<string, Travel>>({});
  const [travelReady, setTravelReady] = useState(false);
  useEffect(() => {
    if (!survivors) return;
    const ctrl = new AbortController();
    setTravelReady(false);
    travelFrom(origin, survivors, ctrl.signal)
      .then((list) => {
        const map: Record<string, Travel> = {};
        survivors.forEach((s, i) => (map[s.id] = list[i]));
        setTravel(map);
        setTravelReady(true);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [survivors, origin]);

  // ---------- triage + recommended order ----------
  const rows = useMemo(() => {
    if (!survivors) return [];
    const withInfo = survivors.map((s) => {
      const waited = s.waitedMin + extraMin;
      return { s, waited, priority: triage(s, waited), status: statusOf(s.id), travel: travel[s.id] || null };
    });
    const open = withInfo
      .filter((r) => r.status === "waiting")
      .sort(
        (a, b) =>
          PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
          (a.travel?.min ?? 1e9) - (b.travel?.min ?? 1e9) ||
          b.waited - a.waited
      );
    const order = new Map(open.map((r, i) => [r.s.id, i + 1]));
    return withInfo.map((r) => ({ ...r, order: order.get(r.s.id) ?? null }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [survivors, saved, travel, extraMin]);

  const byOrder = rows.filter((r) => r.order !== null).sort((a, b) => a.order! - b.order!);
  const active = rows.find((r) => ACTIVE.includes(r.status)) || null;
  const recommended = byOrder[0] || null;
  const rescued = rows.filter((r) => r.status === "rescued");
  const stats = {
    waiting: byOrder.length,
    critical: byOrder.filter((r) => r.priority === "critical").length,
    people: byOrder.reduce((n, r) => n + r.s.people, 0),
    saved: rescued.reduce((n, r) => n + r.s.people, 0),
  };

  // ---------- selection + route ----------
  const [selectedId, setSelectedId] = useState<string | null>(null);
  useEffect(() => setSelectedId(null), [areaKey]);
  useEffect(() => {
    // Always show something useful: the current mission, else the recommended next one.
    if (!travelReady) return;
    const current = rows.find((r) => r.s.id === selectedId);
    if (!current || current.status === "rescued") setSelectedId(active?.s.id ?? recommended?.s.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [travelReady, rows]);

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
  }, [selected?.s.id, selected?.status === "rescued", origin]);

  // ---------- actions ----------
  const [notice, setNotice] = useState<{ en: string; bn: string } | null>(null);
  const advance = (id: string) => {
    const cur = statusOf(id);
    const next: MissionStatus = cur === "waiting" ? "accepted" : STATUS_STEPS[STATUS_STEPS.indexOf(cur) + 1];
    const s = survivors!.find((x) => x.id === id)!;
    if (next === "rescued") {
      save({ status: { ...saved.status, [id]: "rescued" }, fromId: id, rescuedAt: { ...saved.rescuedAt, [id]: Date.now() } });
      setNotice({
        en: `${s.reference}: ${s.people} ${s.people === 1 ? "person" : "people"} safe. Next mission is worked out from where you are now.`,
        bn: `${s.reference}: ${toBnNum(String(s.people))} জন নিরাপদ। পরের মিশন এখন আপনার বর্তমান অবস্থান থেকে হিসাব করা হলো।`,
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
    save({ status: {}, fromId: null, rescuedAt: {} });
    setNotice(null);
  };
  const chooseArea = (id: string) => {
    setAreaId(id);
    setNotice(null);
    if (id !== "gps") window.localStorage.setItem(AREA_KEY, id);
  };
  const useMyLocation = async () => {
    setGpsProblem(null);
    setLocating(true);
    try {
      const [lng, lat] = await readGpsPosition(bn);
      const near = OPERATING_AREAS.map((a) => ({ a, km: haversineKm(a, { lng, lat }) })).sort((x, y) => x.km - y.km)[0];
      setGps({ lng, lat });
      chooseArea(near && near.km < 15 ? near.a.id : "gps");
    } catch (error) {
      setGpsProblem((error as Error).message || tr("Location not available.", "অবস্থান পাওয়া যায়নি।"));
    } finally {
      setLocating(false);
    }
  };

  const [tab, setTab] = useState<ListTab>("queue");
  const listRows = tab === "done" ? rescued : tab === "critical" ? byOrder.filter((r) => r.priority === "critical") : byOrder;

  const mapRows: MapSurvivor[] = useMemo(
    () => rows.map((r) => ({ s: r.s, priority: r.priority, status: r.status, order: r.order, travel: r.travel })),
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
    [
      `${num(s.people)} ${tr(s.people === 1 ? "person" : "people", "জন")}`,
      ...s.vulnerable.map((v) => tr(VULNERABLE_TEXT[v].en, VULNERABLE_TEXT[v].bn)),
    ].join(" · ");
  const waitedText = (min: number) => tr(`waiting ${minText(min)}`, `${minText(min)} ধরে অপেক্ষা`);
  const travelText = (t: Travel | null) =>
    t ? `${t.estimated ? "≈ " : ""}${kmText(t.km)} · ${minText(t.min)}` : tr("measuring…", "মাপা হচ্ছে…");

  // ---------- the main card: current mission, or the selected/recommended next one ----------
  const focus = active || selected || recommended;
  const missionCard = () => {
    if (!focus) {
      return (
        <div className="rounded-2xl border border-rk-success/40 bg-rk-success-soft p-5 text-center">
          <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-rk-success text-white">
            <Check className="h-6 w-6" />
          </div>
          <div className="text-lg font-extrabold text-rk-forest">{tr("Every request here is done", "এখানকার সব অনুরোধ সম্পন্ন")}</div>
          <p className="mt-1 text-sm text-rk-muted">
            {tr(`${stats.saved} people brought to safety.`, `${num(stats.saved)} জনকে নিরাপদে আনা হয়েছে।`)}
          </p>
        </div>
      );
    }
    const isActive = !!active && focus.s.id === active.s.id;
    const isRecommended = !active && recommended && focus.s.id === recommended.s.id;
    const step = STEP_TEXT[focus.status];
    const busyElsewhere = !!active && !isActive;
    const t = route && selected?.s.id === focus.s.id ? { km: route.km, min: route.min, estimated: route.estimated, offRoadM: null } : focus.travel;
    const headline = isActive
      ? tr("Current mission", "চলমান মিশন")
      : isRecommended
        ? tr("Go here next", "পরবর্তী গন্তব্য")
        : focus.status === "rescued"
          ? tr("Rescued", "উদ্ধার সম্পন্ন")
          : tr("Selected request", "বাছাই করা অনুরোধ");
    return (
      <section
        aria-live="polite"
        className="overflow-hidden rounded-2xl border-2 bg-white shadow-[0_6px_20px_rgba(23,61,50,0.10)]"
        style={{ borderColor: isActive ? "#2E7D32" : PRIORITY_STYLE[focus.priority].color }}
      >
        <div className="flex items-center justify-between gap-2 px-4 pt-3" >
          <span className="text-[11px] font-extrabold uppercase tracking-[0.08em]" style={{ color: isActive ? "#2E7D32" : PRIORITY_STYLE[focus.priority].color }}>
            {headline}
          </span>
          <span className="font-mono text-xs font-bold text-rk-muted">{focus.s.reference}</span>
        </div>
        <div className="space-y-2.5 px-4 pb-4 pt-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {priorityPill(focus.priority)}
            <span className="text-[15px] font-extrabold text-rk-forest">{whoText(focus.s)}</span>
          </div>
          {focus.s.seriousInjury && (
            <div className="flex items-center gap-1.5 text-sm font-bold text-[#C62828]">
              <AlertTriangle className="h-4 w-4" /> {tr("Seriously ill or injured", "গুরুতর অসুস্থ বা আহত")}
            </div>
          )}
          <p className="text-sm leading-snug text-rk-ink">“{tr(focus.s.note.en, focus.s.note.bn)}”</p>
          <div className="flex flex-wrap gap-1.5">
            {focus.s.needs.map((n) => (
              <span key={n} className="rounded-md bg-rk-secondary px-2 py-0.5 text-xs font-bold text-rk-forest">
                {tr(NEED_TEXT[n].en, NEED_TEXT[n].bn)}
              </span>
            ))}
            {focus.s.waterRising && (
              <span className="rounded-md bg-[#E3F0FB] px-2 py-0.5 text-xs font-bold text-[#0B47A1]">{tr("Water rising", "পানি বাড়ছে")}</span>
            )}
          </div>
          <div className="text-[13px] text-rk-muted">{tr(focus.s.place.en, focus.s.place.bn)}</div>

          {focus.status !== "rescued" && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-[#EEF4FE] px-3 py-2.5">
              <div className="flex items-center gap-2 text-[#0B47A1]">
                <Navigation className="h-4 w-4 shrink-0" />
                <span className="text-base font-extrabold">{travelText(t)}</span>
              </div>
              <span className="flex items-center gap-1 text-xs font-semibold text-rk-muted">
                <Clock className="h-3.5 w-3.5" />
                {waitedText(focus.waited)}
              </span>
            </div>
          )}

          {/* Progress of the current mission */}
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
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl text-base font-extrabold text-white shadow-sm transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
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
              {tr("Recommended next is", "পরামর্শ: আগে")} <b className="text-rk-forest">#{num(1)} {recommended.s.reference}</b> (
              {tr(PRIORITY_STYLE[recommended.priority].en, PRIORITY_STYLE[recommended.priority].bn)}, {recommended.travel ? minText(recommended.travel.min) : "…"}) →
            </button>
          )}
        </div>
      </section>
    );
  };

  // ---------- layout ----------
  return (
    <div className="space-y-3">
      {/* Top bar: team, area, numbers */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-rk-line bg-white px-3 py-2.5 shadow-xs sm:px-4">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-extrabold text-rk-forest">{teamName || tr("Rescue team", "উদ্ধারকারী দল")}</div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-rk-muted">
            <label htmlFor="rk-area" className="font-semibold">{tr("Area", "এলাকা")}:</label>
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
            <button
              type="button"
              onClick={useMyLocation}
              disabled={locating}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-rk-line bg-white px-2 text-[13px] font-bold text-rk-brand hover:bg-rk-brand-soft disabled:opacity-60"
            >
              <LocateFixed className="h-3.5 w-3.5" /> {locating ? tr("Locating…", "খোঁজা হচ্ছে…") : tr("My location", "আমার অবস্থান")}
            </button>
          </div>
        </div>
        <dl className="grid w-full grid-cols-4 gap-1.5 sm:w-auto">
          {[
            { k: tr("Waiting", "অপেক্ষায়"), v: stats.waiting, c: "#173D32" },
            { k: tr("Critical", "সংকটাপন্ন"), v: stats.critical, c: PRIORITY_STYLE.critical.color },
            { k: tr("People", "মানুষ"), v: stats.people, c: "#173D32" },
            { k: tr("Saved", "উদ্ধার"), v: stats.saved, c: "#2E7D32" },
          ].map((x) => (
            <div key={x.k} className="rounded-xl bg-rk-page px-2.5 py-1.5 text-center sm:min-w-[74px]">
              <dd className="text-lg font-extrabold leading-none" style={{ color: x.c }}>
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
        <div className="relative h-[52vh] min-h-[340px] overflow-hidden rounded-2xl border border-rk-line bg-[#EEF1EC] lg:h-[calc(100vh-300px)] lg:min-h-[520px]">
          {survivors ? (
            <MissionMap
              origin={origin}
              survivors={mapRows}
              selectedId={selectedId}
              activeId={active?.s.id ?? null}
              route={route}
              routeLoading={routeLoading}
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
          <div className="pointer-events-none absolute bottom-2 left-2 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-white/95 px-3 py-1.5 text-[11.5px] font-semibold text-rk-ink shadow">
            {(["critical", "urgent", "standard"] as Priority[]).map((p) => (
              <span key={p} className="flex items-center gap-1">
                <span className="h-3 w-3 rounded-full border-2 border-white shadow" style={{ background: PRIORITY_STYLE[p].color }} />
                {tr(PRIORITY_STYLE[p].en, PRIORITY_STYLE[p].bn)}
              </span>
            ))}
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-5 rounded-full bg-[#1A73E8]" />
              {tr("Road route", "সড়ক পথ")}
            </span>
            <span className="hidden items-center gap-1 sm:flex">
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#173D32] text-[9px] font-extrabold text-white">{num(1)}</span>
              {tr("Order to go", "যাওয়ার ক্রম")}
            </span>
          </div>
          {!origin.isBase && (
            <div className="absolute left-2 top-2 z-10 flex items-center gap-2 rounded-full bg-white/95 py-1 pl-3 pr-1 text-xs font-bold text-rk-forest shadow">
              {fromSurvivor ? tr(`Starting from ${fromSurvivor.reference}`, `${fromSurvivor.reference} থেকে শুরু`) : tr("Starting from your location", "আপনার অবস্থান থেকে শুরু")}
              {fromSurvivor && (
                <button type="button" onClick={backToBase} className="rounded-full bg-rk-secondary px-2.5 py-1 text-[11px] font-extrabold hover:bg-rk-sand">
                  {tr("Back to base", "ঘাঁটিতে ফিরুন")}
                </button>
              )}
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
          {survivors && travelReady ? (
            missionCard()
          ) : (
            <div className="h-56 rounded-2xl border border-rk-line bg-white animate-pulse" />
          )}

          {/* Queue */}
          <section className="rounded-2xl border border-rk-line bg-white">
            <div className="flex gap-1 border-b border-rk-line p-1.5" role="tablist">
              {(
                [
                  { id: "queue", label: tr("Queue", "তালিকা"), n: byOrder.length },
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
            <ul className="divide-y divide-rk-line">
              {listRows.length === 0 && (
                <li className="px-4 py-6 text-center text-sm text-rk-muted">{tab === "done" ? tr("No one rescued yet.", "এখনো কাউকে উদ্ধার করা হয়নি।") : tr("Nothing waiting.", "কেউ অপেক্ষায় নেই।")}</li>
              )}
              {listRows.map((r) => {
                const sel = r.s.id === selectedId;
                return (
                  <li key={r.s.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(r.s.id)}
                      aria-current={sel}
                      className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition ${sel ? "bg-[#EEF4FE]" : "hover:bg-rk-page"}`}
                    >
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-white"
                        style={{ background: r.status === "rescued" ? "#8A948C" : PRIORITY_STYLE[r.priority].color }}
                      >
                        {r.status === "rescued" ? <Check className="h-4 w-4" /> : num(r.order!)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm font-bold text-rk-forest">
                          <Users className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{whoText(r.s)}</span>
                        </span>
                        <span className="block truncate text-xs text-rk-muted">
                          {r.s.needs.map((n) => tr(NEED_TEXT[n].en, NEED_TEXT[n].bn)).join(", ")}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        {r.status === "rescued" ? (
                          <span className="text-xs font-bold text-[#2E7D32]">{tr("Safe", "নিরাপদ")}</span>
                        ) : (
                          <>
                            <span className="block text-sm font-extrabold text-[#0B47A1]">{r.travel ? minText(r.travel.min) : "…"}</span>
                            <span className="block text-[11px] text-rk-muted">{r.travel ? kmText(r.travel.km) : ""}</span>
                          </>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* How the order is decided (closed by default) */}
          <details className="group rounded-2xl border border-rk-line bg-white px-4 py-3 text-sm text-rk-ink">
            <summary className="flex cursor-pointer list-none items-center justify-between font-bold text-rk-forest">
              {tr("How the order is decided", "ক্রম কীভাবে ঠিক হয়")}
              <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-rk-muted">
              <li>
                <b style={{ color: PRIORITY_STYLE.critical.color }}>{tr("Critical", "সংকটাপন্ন")}</b>:{" "}
                {tr("seriously ill or injured, a woman in labour, or a house breaking up as the water rises.", "গুরুতর অসুস্থ বা আহত, প্রসব বেদনা, বা পানি বাড়ার সঙ্গে ঘর ভেঙে পড়ছে।")}
              </li>
              <li>
                <b style={{ color: PRIORITY_STYLE.urgent.color }}>{tr("Urgent", "জরুরি")}</b>:{" "}
                {tr("children, elderly, pregnant or disabled people, rising water, or waiting over 3 hours.", "শিশু, বয়স্ক, গর্ভবতী বা প্রতিবন্ধী মানুষ, বাড়ন্ত পানি, বা ৩ ঘণ্টার বেশি অপেক্ষা।")}
              </li>
              <li>{tr("Within each group: the shortest drive from where your team is now, then the longest wait.", "প্রতিটি দলের মধ্যে: আপনার দলের বর্তমান অবস্থান থেকে সবচেয়ে কম সময়ের পথ, তারপর সবচেয়ে বেশি অপেক্ষা।")}</li>
              <li>{tr("After each rescue the order is worked out again from that spot.", "প্রতিটি উদ্ধারের পর সেই জায়গা থেকে ক্রম আবার হিসাব হয়।")}</li>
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
