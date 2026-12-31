"use client";

/**
 * One shared day and district for every screen, kept in the URL (?day=YYYY-MM-DD&district=BD4572),
 * so Home, the flood map, Warnings, the district report and the rescue panel always show the same
 * picture, and a link opens on the same day and place.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getScenarioDay, getScenarioHistory, getScenarioWeek, type PastPeriod, type ScenarioDay, type ScenarioDayView, type ScenarioWeek } from "@/services/scenario";

interface ScenarioState {
  week: ScenarioWeek | null;
  /** The chosen day (the scenario's today until someone picks another). Empty until the week loads. */
  day: string;
  setDay: (day: string) => void;
  /** The chosen district pcode, or null. */
  district: string | null;
  setDistrict: (pcode: string | null) => void;
  /** Levels and counts of the chosen day (from the week; no extra request). */
  dayData: ScenarioDay | null;
  /** Alerts, satellite, rain and facility estimates of the chosen day (loads after the week). */
  view: ScenarioDayView | null;
  /** True when the week could not be loaded at all. */
  failed: boolean;
  /** A day before this week, opened on the flood map only. Every other screen keeps `day`, so none shows an old flood as current. */
  pastDay: string | null;
  setPastDay: (day: string | null) => void;
  past: PastState;
  /** The first past day that can be opened (null = none), and past flood periods. */
  firstDay: string | null;
  periods: PastPeriod[];
}

/** The chosen past day's data. "loading" and "error" are said on the map; another day's data is never shown instead. */
export type PastState = { status: "none" | "loading" | "error"; view: null } | { status: "ready"; view: ScenarioDayView };

const Ctx = createContext<ScenarioState | null>(null);

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const PCODE_RE = /^BD\d{4}$/;

function readUrl(): { day: string | null; district: string | null } {
  if (typeof window === "undefined") return { day: null, district: null };
  const q = new URLSearchParams(window.location.search);
  const day = q.get("day");
  const district = q.get("district");
  return { day: day && DAY_RE.test(day) ? day : null, district: district && PCODE_RE.test(district) ? district : null };
}

function writeUrl(day: string | null, district: string | null, today: string | null) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  // The scenario's today is the default: keep the address short when nothing else is chosen.
  if (day && day !== today) url.searchParams.set("day", day);
  else url.searchParams.delete("day");
  if (district) url.searchParams.set("district", district);
  else url.searchParams.delete("district");
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
}

export function ScenarioProvider({ children }: { children: React.ReactNode }) {
  const [week, setWeek] = useState<ScenarioWeek | null>(null);
  const [failed, setFailed] = useState(false);
  const [day, setDayRaw] = useState("");
  const [district, setDistrictRaw] = useState<string | null>(null);
  const [view, setView] = useState<ScenarioDayView | null>(null);
  const [firstDay, setFirstDay] = useState<string | null>(null);
  const [periods, setPeriods] = useState<PastPeriod[]>([]);
  const [pastDay, setPastDayRaw] = useState<string | null>(null);
  const [past, setPast] = useState<PastState>({ status: "none", view: null });

  const clamp = useCallback((d: string, w: ScenarioWeek) => (d < w.start || d > w.end ? w.today : d), []);

  useEffect(() => {
    let alive = true;
    Promise.all([getScenarioWeek(), getScenarioHistory()])
      .then(([w, h]) => {
        if (!alive) return;
        const fromUrl = readUrl();
        setFirstDay(h.first_day);
        setPeriods(h.events);
        if (fromUrl.day && h.first_day && fromUrl.day >= h.first_day && fromUrl.day < w.start) setPastDayRaw(fromUrl.day);
        setWeek(w);
        setDayRaw(fromUrl.day ? clamp(fromUrl.day, w) : w.today);
        setDistrictRaw(fromUrl.district);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [clamp]);

  // Back / forward and links that change the address.
  useEffect(() => {
    const onPop = () => {
      if (!week) return;
      const fromUrl = readUrl();
      setDayRaw(fromUrl.day ? clamp(fromUrl.day, week) : week.today);
      setPastDayRaw(fromUrl.day && firstDay && fromUrl.day >= firstDay && fromUrl.day < week.start ? fromUrl.day : null);
      setDistrictRaw(fromUrl.district);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [week, clamp, firstDay]);

  useEffect(() => {
    if (week && day) writeUrl(pastDay ?? day, district, week.today);
  }, [week, day, pastDay, district]);

  useEffect(() => {
    if (!pastDay) { setPast({ status: "none", view: null }); return; }
    let alive = true;
    setPast({ status: "loading", view: null });
    getScenarioDay(pastDay)
      .then((v) => alive && setPast({ status: "ready", view: v }))
      .catch(() => alive && setPast({ status: "error", view: null }));
    return () => {
      alive = false;
    };
  }, [pastDay]);

  useEffect(() => {
    if (!day) return;
    let alive = true;
    getScenarioDay(day)
      .then((v) => alive && setView(v))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [day]);

  const setDay = useCallback((d: string) => {
    setPastDayRaw(null);
    setDayRaw((cur) => (week ? clamp(d, week) : cur));
  }, [week, clamp]);
  const setPastDay = useCallback((d: string | null) => setPastDayRaw(d && week && firstDay && d >= firstDay && d < week.start ? d : null), [week, firstDay]);
  const setDistrict = useCallback((p: string | null) => setDistrictRaw(p), []);

  const dayData = useMemo(() => week?.days.find((d) => d.date === day) ?? null, [week, day]);
  const value = useMemo<ScenarioState>(
    () => ({ week, day, setDay, district, setDistrict, dayData, view: view && view.date === day ? view : null, failed, pastDay, setPastDay, past, firstDay, periods }),
    [week, day, setDay, district, setDistrict, dayData, view, failed, pastDay, setPastDay, past, firstDay, periods]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useScenario(): ScenarioState {
  const found = useContext(Ctx);
  if (!found) throw new Error("useScenario needs <ScenarioProvider> (app/providers.tsx).");
  return found;
}
