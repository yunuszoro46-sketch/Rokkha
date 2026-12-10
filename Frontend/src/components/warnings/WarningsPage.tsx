"use client";

// Flood warnings: the chosen day on a large map, every day of the week as a mini map beside it, the national
// counts, and one warning card per district at Danger or Get ready with what to do now. Everything reads the
// shared scenario (state/scenario.tsx), so it matches Home, the flood map and the district report.

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Building2, ChevronLeft, ChevronRight, Clock, FileText, Map as MapIcon, Phone, Search, ShieldAlert } from "lucide-react";
import { useScenario } from "@/state/scenario";
import type { ScenarioDay, ScenarioPrediction } from "@/services/scenario";
import { LEVELS, type FloodLevel } from "@/lib/levels";
import { DISTRICTS_BN, DIVISIONS_BN, toBnNum } from "@/lib/translations";
import { LevelBadge } from "../rk/LevelBadge";
import { ChanceLegend } from "../rk/ChanceLegend";
import { PageHeader } from "../rk/PageHeader";
import { StatTile } from "../rk/StatTile";
import { EmptyState, ErrorState, Skeleton } from "../rk/States";
import { RiverWatch } from "./RiverWatch";
import { DistrictMiniMap, VIEW_BOX, fillFor, useShapes, type DistrictShape } from "./DistrictMiniMap";

type View = "map" | "shelters";

interface Props {
  bn: boolean;
  /** Opens the district report (the same dialog as the map's). */
  onOpenReport: (pcode: string, name: string) => void;
  onNavigate: (view: View) => void;
}

const ADVICE: Record<"danger" | "get_ready", { head: [string, string]; what: [string, string]; todo: [string, string] }> = {
  danger: {
    head: ["Flooding likely", "বন্যার আশঙ্কা বেশি"],
    what: ["Water may enter homes, roads and fields in low areas.", "নিচু এলাকার ঘরবাড়ি, রাস্তা ও জমিতে পানি ঢুকতে পারে।"],
    todo: [
      "Move people, livestock and important papers to high ground or a shelter. Keep phones charged. If trapped, call 999.",
      "মানুষ, গবাদিপশু ও জরুরি কাগজপত্র উঁচু জায়গায় বা আশ্রয়কেন্দ্রে সরান। ফোন চার্জ রাখুন। আটকে পড়লে ৯৯৯ নম্বরে ফোন করুন।",
    ],
  },
  get_ready: {
    head: ["Flooding possible", "বন্যা হতে পারে"],
    what: ["Rivers may rise; low areas near rivers could flood.", "নদীর পানি বাড়তে পারে; নদীর কাছের নিচু এলাকা প্লাবিত হতে পারে।"],
    todo: [
      "Pack an emergency bag (water, dry food, medicine, papers). Know your nearest shelter and the way there. Follow local announcements.",
      "জরুরি ব্যাগ গুছিয়ে রাখুন (পানি, শুকনো খাবার, ওষুধ, কাগজপত্র)। নিকটতম আশ্রয়কেন্দ্র ও সেখানে যাওয়ার পথ জেনে রাখুন। স্থানীয় ঘোষণা অনুসরণ করুন।",
    ],
  },
};

const ROW_COLS = "xl:grid-cols-[minmax(0,1fr)_92px_128px_64px_88px_84px_330px] xl:items-center xl:gap-x-4";

export function WarningsPage({ bn, onOpenReport, onNavigate }: Props) {
  const tr = (en: string, b: string) => (bn ? b : en);
  const num = (v: number | string) => (bn ? toBnNum(String(v)) : String(v));
  const { week, day, setDay, dayData, district, setDistrict, failed } = useScenario();
  const shapes = useShapes();
  const [query, setQuery] = useState("");
  const [division, setDivision] = useState("");
  const [all, setAll] = useState<Record<string, boolean>>({});
  const [sort, setSort] = useState<"chance" | "rain" | "river" | "name">("chance");
  const [hover, setHover] = useState<{ pcode: string; x: number; y: number } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const days = useMemo(() => week?.days ?? [], [week]);
  const idx = days.findIndex((d) => d.date === day);
  const prevDay: ScenarioDay | null = idx > 0 ? days[idx - 1] : idx === 0 ? week?.before ?? null : null;

  const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) => {
    const s = new Date(`${iso}T00:00:00Z`).toLocaleDateString(bn ? "bn-BD" : "en-GB", { ...opts, timeZone: "UTC" });
    return bn ? toBnNum(s) : s;
  };
  const dayName = (iso: string) => fmt(iso, { weekday: "short", day: "numeric", month: "short" });
  const offsetName = (o: number) => (o === 0 ? tr("Today", "আজ") : o > 0 ? tr(`Day ${o}`, `দিন ${num(o)}`) : tr(`${-o} day${o === -1 ? "" : "s"} ago`, `${num(-o)} দিন আগে`));
  const issued = week?.issued_at
    ? num(new Date(week.issued_at).toLocaleString(bn ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))
    : null;

  const chanceOf = useMemo(() => {
    const m = new Map<string, Map<string, number | null>>();
    for (const d of [...days, ...(week?.before ? [week.before] : [])]) m.set(d.date, new Map(d.predictions.map((p) => [p.pcode, p.probability])));
    return m;
  }, [days, week?.before]);
  const today = chanceOf.get(day) ?? new Map<string, number | null>();
  const byPcode = useMemo(() => new Map((dayData?.predictions ?? []).map((p) => [p.pcode, p])), [dayData]);

  const name = (p: { pcode: string; name: string }) => (bn ? DISTRICTS_BN[p.pcode] || p.name : p.name);
  const divName = (d: string) => (bn ? DIVISIONS_BN[d] || d : d);
  const pct = (p: number) => `${num(Math.min(95, Math.round(p * 100)))}%${p > 0.95 ? "+" : ""}`;

  const warnings = useMemo(() => {
    const rank = (l: FloodLevel) => (l === "danger" ? 0 : 1);
    return (dayData?.predictions ?? [])
      .filter((p): p is ScenarioPrediction & { level: "danger" | "get_ready"; probability: number } => (p.level === "danger" || p.level === "get_ready") && p.probability !== null)
      .sort((a, b) => rank(a.level) - rank(b.level) || b.probability - a.probability);
  }, [dayData]);
  const divisions = useMemo(() => Array.from(new Set(warnings.map((w) => w.division))).sort(), [warnings]);
  const shown = warnings.filter((w) => (!division || w.division === division) && (!query || `${w.name} ${DISTRICTS_BN[w.pcode] ?? ""}`.toLowerCase().includes(query.toLowerCase())));

  const went = useMemo(() => {
    if (!prevDay || !dayData) return { up: 0, down: 0 };
    const rank = (l?: FloodLevel) => (l === "danger" ? 2 : l === "get_ready" ? 1 : 0);
    const before = new Map(prevDay.predictions.map((p) => [p.pcode, p.level]));
    let up = 0, down = 0;
    for (const p of dayData.predictions) {
      const a = rank(before.get(p.pcode)), b = rank(p.level);
      if (b > a) up++;
      else if (b < a) down++;
    }
    return { up, down };
  }, [prevDay, dayData]);

  const sorted = [...shown].sort((a, b) =>
    sort === "rain" ? (b.features?.rain_7d ?? 0) - (a.features?.rain_7d ?? 0)
    : sort === "river" ? (b.features?.river_vs_30d_mean ?? 0) - (a.features?.river_vs_30d_mean ?? 0)
    : sort === "name" ? name(a).localeCompare(name(b), bn ? "bn" : "en")
    : b.probability - a.probability
  );

  // Every district's chance on every day of the week, for the row trend bars.
  const trendOf = (pcode: string) => days.map((d) => ({ date: d.date, row: d.predictions.find((p) => p.pcode === pcode) }));

  // A district picked elsewhere (or on the big map) scrolls its card into view.
  useEffect(() => {
    if (!district) return;
    const el = listRef.current?.querySelector(`[data-warning="${district}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [district]);

  const openOnMap = (pcode: string) => {
    setDistrict(pcode);
    onNavigate("map");
  };

  if (failed && !week) {
    return <ErrorState title={tr("Warnings could not be loaded.", "সতর্কবার্তা লোড করা যায়নি।")}>{tr("This does not mean there is no risk. In danger call 999; flood information 1090.", "এর মানে ঝুঁকি নেই, তা নয়। বিপদে ৯৯৯; বন্যার তথ্য ১০৯০।")}</ErrorState>;
  }

  const stepper = (
    <div className="flex items-center gap-1 rounded-xl border border-rk-line bg-rk-surface p-1 shadow-card" role="group" aria-label={tr("Forecast day", "পূর্বাভাসের দিন")}>
      <button type="button" className="rounded-lg p-2 text-rk-forest hover:bg-rk-secondary disabled:opacity-40" disabled={idx <= 0} onClick={() => setDay(days[idx - 1].date)} aria-label={tr("Previous day", "আগের দিন")}>
        <ChevronLeft className="h-5 w-5" />
      </button>
      <span className="min-w-[10.5rem] text-center text-rk-small font-bold text-rk-forest">
        {day ? `${offsetName(days[idx]?.offset ?? 0)} · ${dayName(day)}` : "—"}
      </span>
      <button type="button" className="rounded-lg p-2 text-rk-forest hover:bg-rk-secondary disabled:opacity-40" disabled={idx < 0 || idx >= days.length - 1} onClick={() => setDay(days[idx + 1].date)} aria-label={tr("Next day", "পরের দিন")}>
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  );

  const hovered = hover ? byPcode.get(hover.pcode) : null;

  return (
    <div className="space-y-4 pb-6">
      <PageHeader
        title={tr("Flood warnings", "বন্যা সতর্কবার্তা")}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-x-2">
            <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden="true" />{issued ? tr(`Issued ${issued}`, `প্রকাশ ${issued}`) : tr("Issued every morning", "প্রতিদিন সকালে প্রকাশ")}</span>
            <span aria-hidden="true">·</span>
            <span>{tr("Rokkha flood model, 64 districts, 5 days ahead", "রক্ষা বন্যা মডেল, ৬৪ জেলা, ৫ দিন আগাম")}</span>
          </span>
        }
        actions={stepper}
      />

      {/* Large map of the chosen day + one mini map per day */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section className="relative min-w-0 overflow-hidden rounded-2xl border border-rk-line bg-rk-surface shadow-card" aria-labelledby="rk-w-map">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rk-line px-4 py-3">
            <h2 id="rk-w-map" className="font-display text-rk-heading text-rk-forest">
              {tr("Flood outlook", "বন্যার পূর্বাভাস")} · {day ? dayName(day) : ""}
            </h2>
            {dayData && (
              <div className="flex items-center gap-2">
                <LevelCount level="danger" n={dayData.counts.danger} bn={bn} />
                <LevelCount level="get_ready" n={dayData.counts.get_ready} bn={bn} />
              </div>
            )}
          </div>
          <div className="relative bg-[#F7F5EF] px-2 py-2">
            {shapes && dayData ? (
              <BigMap
                shapes={shapes}
                chance={today}
                selected={district}
                onHover={setHover}
                onPick={(pcode) => setDistrict(pcode)}
                label={(s) => name(s)}
                title={tr("Bangladesh flood outlook by district", "জেলাভিত্তিক বন্যার পূর্বাভাস")}
              />
            ) : (
              <Skeleton className="mx-auto aspect-[4/5] w-full max-w-[520px]" label={tr("Loading the map…", "মানচিত্র লোড হচ্ছে…")} />
            )}
            {hover && hovered && (
              <div className="pointer-events-none absolute z-10 rounded-xl border border-rk-line bg-rk-surface px-3 py-2 shadow-[var(--rk-shadow-float)]" style={{ left: hover.x + 14, top: hover.y + 14 }}>
                <p className="text-rk-body font-bold text-rk-forest">{name(hovered)}</p>
                <p className="text-rk-small text-rk-muted">{divName(hovered.division)}</p>
                <div className="mt-1 flex items-center gap-2">
                  <LevelBadge level={hovered.level} bn={bn} />
                  {hovered.probability !== null && <span className="text-rk-small font-semibold text-rk-ink">{pct(hovered.probability)}</span>}
                </div>
              </div>
            )}
            <div className="mt-2 rounded-xl border border-rk-line bg-rk-surface/95 px-3 py-2 shadow-card sm:absolute sm:bottom-3 sm:left-3 sm:mt-0 sm:w-[230px]">
              <ChanceLegend bn={bn} />
            </div>
          </div>
        </section>

        <section aria-labelledby="rk-w-week" className="min-w-0 rounded-2xl border border-rk-line bg-rk-surface p-3 shadow-card">
          <h2 id="rk-w-week" className="px-1 pb-2 font-display text-rk-heading text-rk-forest">{tr("The week at a glance", "এক নজরে সপ্তাহ")}</h2>
          <ol className="relative -mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-2 xl:grid-cols-4">
            {days.map((d) => {
              const on = d.date === day;
              return (
                <li key={d.date} className="w-[38%] shrink-0 snap-start sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setDay(d.date)}
                    aria-pressed={on}
                    className={`group relative flex w-full flex-col overflow-hidden rounded-xl border text-left transition ${on ? "border-rk-brand ring-2 ring-rk-brand/30" : "border-rk-line hover:border-rk-brand/50"}`}
                  >
                    <span className={`flex items-baseline justify-between px-2 py-1 text-rk-small ${on ? "bg-rk-brand text-white" : "bg-rk-page text-rk-forest"}`}>
                      <b>{offsetName(d.offset)}</b>
                      <span className={on ? "text-white/95" : "text-rk-muted"}>{fmt(d.date, { day: "numeric", month: "short" })}</span>
                    </span>
                    <span className="block bg-[#F7F5EF] p-1.5">
                      {shapes ? <DistrictMiniMap shapes={shapes} chance={chanceOf.get(d.date)!} className="mx-auto aspect-[4/5] w-full" /> : <Skeleton className="aspect-[4/5] w-full" />}
                    </span>
                    <span className="flex items-center gap-2 px-2 py-1 text-rk-small">
                      <span className="inline-flex items-center gap-1 font-bold" style={{ color: LEVELS.danger.ink }}>
                        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: LEVELS.danger.color }} aria-hidden="true" />
                        {num(d.counts.danger)}
                      </span>
                      <span className="inline-flex items-center gap-1 font-bold" style={{ color: LEVELS.get_ready.ink }}>
                        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: LEVELS.get_ready.color }} aria-hidden="true" />
                        {num(d.counts.get_ready)}
                      </span>
                      <span className="sr-only">{tr(`${d.counts.danger} in Danger, ${d.counts.get_ready} to Get ready`, `${num(d.counts.danger)} বিপদ, ${num(d.counts.get_ready)} প্রস্তুত থাকুন`)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          {dayData && (
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
              <StatTile value={num(dayData.counts.danger)} label={tr("districts in Danger", "জেলায় বিপদ")} mark={LEVELS.danger.color} />
              <StatTile value={num(dayData.counts.get_ready)} label={tr("to Get ready", "জেলায় প্রস্তুতি")} mark={LEVELS.get_ready.color} />
              <StatTile value={num(dayData.counts.low)} label={tr("Low risk", "কম ঝুঁকি")} mark={LEVELS.low.color} />
              <StatTile
                value={<span className="inline-flex items-center gap-1">{num(went.up)}<ArrowUpRight className="h-5 w-5" style={{ color: LEVELS.danger.ink }} aria-hidden="true" /></span>}
                label={tr("went up since the day before", "আগের দিনের চেয়ে বেড়েছে")}
                note={went.down ? tr(`${went.down} went down`, `${num(went.down)}টি কমেছে`) : undefined}
              />
            </div>
          )}
        </section>
      </div>

      {/* The warnings */}
      <section aria-labelledby="rk-w-list" className="rounded-2xl border border-rk-line bg-rk-surface shadow-card">
        <div className="flex flex-col gap-2 border-b border-rk-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="rk-w-list" className="font-display text-rk-heading text-rk-forest">
            {tr("Active warnings", "চলমান সতর্কবার্তা")} <span className="text-rk-muted">({num(warnings.length)})</span>
          </h2>
          <div className="flex flex-wrap gap-2">
            <label>
              <span className="sr-only">{tr("Sort by", "সাজান")}</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="h-10 rounded-xl border border-rk-line bg-rk-surface px-3 text-rk-small text-rk-ink focus:border-rk-brand focus:outline-none">
                <option value="chance">{tr("Highest risk first", "বেশি ঝুঁকি আগে")}</option>
                <option value="rain">{tr("Most rain first", "বেশি বৃষ্টি আগে")}</option>
                <option value="river">{tr("Highest rivers first", "উঁচু নদী আগে")}</option>
                <option value="name">{tr("District A–Z", "জেলার নাম")}</option>
              </select>
            </label>
            <label className="relative">
              <span className="sr-only">{tr("Find a district", "জেলা খুঁজুন")}</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-rk-muted" aria-hidden="true" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr("Find a district", "জেলা খুঁজুন")} className="h-10 w-48 rounded-xl border border-rk-line bg-rk-surface pl-9 pr-3 text-rk-small text-rk-ink focus:border-rk-brand focus:outline-none" />
            </label>
            <label>
              <span className="sr-only">{tr("Division", "বিভাগ")}</span>
              <select value={division} onChange={(e) => setDivision(e.target.value)} className="h-10 rounded-xl border border-rk-line bg-rk-surface px-3 text-rk-small text-rk-ink focus:border-rk-brand focus:outline-none">
                <option value="">{tr("All divisions", "সব বিভাগ")}</option>
                {divisions.map((d) => <option key={d} value={d}>{divName(d)}</option>)}
              </select>
            </label>
          </div>
        </div>

        <div ref={listRef} className="space-y-4 p-3 sm:p-4">
          {!dayData && <Skeleton className="h-40 w-full" label={tr("Loading warnings…", "সতর্কবার্তা লোড হচ্ছে…")} />}
          {dayData && warnings.length === 0 && (
            <EmptyState title={tr("No district is at Danger or Get ready on this day.", "এই দিনে কোনো জেলা বিপদ বা প্রস্তুতি স্তরে নেই।")}>
              {tr("Low risk is not the same as safe. Keep following local announcements.", "কম ঝুঁকি মানেই নিরাপদ নয়। স্থানীয় ঘোষণা অনুসরণ করুন।")}
            </EmptyState>
          )}
          {dayData && warnings.length > 0 && shown.length === 0 && <EmptyState title={tr("No warning matches this search.", "এই খোঁজে কোনো সতর্কবার্তা নেই।")} />}
          {(["danger", "get_ready"] as const).map((lev) => {
            const group = sorted.filter((w) => w.level === lev);
            if (!group.length) return null;
            const a = ADVICE[lev];
            const s = LEVELS[lev];
            const offset = dayData?.offset ?? 0;
            const when = offset === 0 ? tr("today", "আজ") : offset > 0 ? tr(`in ${offset} day${offset === 1 ? "" : "s"} (${dayName(day)})`, `${num(offset)} দিন পর (${dayName(day)})`) : dayName(day);
            return (
              <div key={lev} className="overflow-hidden rounded-xl border" style={{ borderColor: s.color }}>
                <div className="flex flex-col gap-2 px-4 py-3 md:flex-row md:items-start md:gap-6" style={{ background: s.soft }}>
                  <div className="shrink-0 md:w-64">
                    <div className="flex items-center gap-2">
                      <LevelBadge level={lev} bn={bn} />
                      <span className="text-rk-small font-bold" style={{ color: s.ink }}>{tr(`${group.length} district${group.length === 1 ? "" : "s"}`, `${num(group.length)}টি জেলা`)}</span>
                    </div>
                    <p className="mt-1 font-display text-rk-heading text-rk-forest">{tr(a.head[0], a.head[1])} {when}</p>
                    <p className="text-rk-small text-rk-ink">{tr(a.what[0], a.what[1])}</p>
                  </div>
                  <p className="flex flex-1 gap-2 rounded-lg bg-rk-surface/80 px-3 py-2 text-rk-small text-rk-ink">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" style={{ color: s.ink }} aria-hidden="true" />
                    <span><b className="text-rk-forest">{tr("What to do now: ", "এখন যা করবেন: ")}</b>{tr(a.todo[0], a.todo[1])}</span>
                  </p>
                </div>
                <div aria-hidden="true" className={`hidden border-b border-rk-line bg-rk-page px-4 py-1.5 text-[11px] font-bold uppercase tracking-wide text-rk-muted xl:grid ${ROW_COLS}`}>
                  <span>{tr("District", "জেলা")}</span>
                  <span>{tr("Chance", "সম্ভাবনা")}</span>
                  <span>{tr("8-day trend", "৮ দিনের ধারা")}</span>
                  <span>{tr("Peak", "সর্বোচ্চ")}</span>
                  <span>{tr("Rain, 7 days", "৭ দিনের বৃষ্টি")}</span>
                  <span>{tr("River", "নদী")}</span>
                  <span />
                </div>
                <ul className="divide-y divide-rk-line bg-rk-surface">
                  {(all[lev] || group.length <= 8 || query || group.some((w) => w.pcode === district) ? group : group.slice(0, 6)).map((w) => {
                    const before = prevDay?.predictions.find((p) => p.pcode === w.pcode)?.probability ?? null;
                    const delta = before === null ? null : Math.round((w.probability - before) * 100);
                    const on = district === w.pcode;
                    const trend = trendOf(w.pcode);
                    const peak = trend.reduce((a, b) => ((b.row?.probability ?? -1) > (a.row?.probability ?? -1) ? b : a), trend[0]);
                    const rain = w.features?.rain_7d;
                    const river = w.features?.river_vs_30d_mean;
                    return (
                      <li key={w.pcode}>
                        <article data-warning={w.pcode} aria-labelledby={`rk-w-${w.pcode}`} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-rk-page xl:grid ${ROW_COLS} ${on ? "bg-rk-brand-soft" : ""}`}>
                          <div className="min-w-0 flex-1 basis-40">
                            <h3 id={`rk-w-${w.pcode}`} className="truncate text-rk-body font-bold text-rk-forest">
                              <span className="sr-only">{bn ? s.bn : s.en}: </span>{name(w)}
                            </h3>
                            <p className="truncate text-rk-small text-rk-muted">{tr(`${w.division} division`, `${divName(w.division)} বিভাগ`)}</p>
                          </div>
                          <div>
                            <p className="flex items-baseline gap-1.5">
                              <span className="font-display text-rk-heading leading-tight text-rk-forest">{pct(w.probability)}</span>
                              {delta !== null && delta !== 0 && (
                                <span className="inline-flex items-center text-[12px] font-bold" style={{ color: delta > 0 ? LEVELS.danger.ink : LEVELS.low.ink }} title={tr("Change since the day before, in points", "আগের দিনের তুলনায় পরিবর্তন")}>
                                  {delta > 0 ? <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /> : <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />}
                                  {num(Math.abs(delta))}
                                </span>
                              )}
                            </p>
                          </div>
                          <div className="flex h-9 w-32 items-end gap-[3px]" role="img" aria-label={tr(`Chance over eight days, highest ${peak.row?.probability != null ? Math.round(peak.row.probability * 100) : 0} percent on ${dayName(peak.date)}`, `আট দিনের ধারা, সর্বোচ্চ ${dayName(peak.date)}`)}>
                            {trend.map((t) => (
                              <span
                                key={t.date}
                                onClick={() => setDay(t.date)}
                                title={`${dayName(t.date)}: ${t.row?.probability != null ? pct(t.row.probability) : "—"}`}
                                className={`flex h-full flex-1 cursor-pointer items-end rounded-sm ${t.date === day ? "bg-rk-secondary ring-1 ring-rk-forest" : ""}`}
                              >
                                <span className="block w-full rounded-sm" style={{ height: `${Math.max(8, (t.row?.probability ?? 0) * 100)}%`, background: LEVELS[t.row?.level ?? "no_data"].color }} />
                              </span>
                            ))}
                          </div>
                          <p className="text-rk-small font-semibold text-rk-ink">{peak.date === day ? tr("This day", "এই দিন") : fmt(peak.date, { weekday: "short", day: "numeric" })}</p>
                          <p className="text-rk-small text-rk-ink">
                            {rain != null ? <><b className="text-rk-forest">{num(Math.round(rain))}</b> {tr("mm", "মিমি")}</> : "—"}
                            <span className="ml-1 text-rk-muted xl:hidden">{tr("rain", "বৃষ্টি")}</span>
                          </p>
                          <p className="text-rk-small text-rk-ink">
                            {river != null ? <><b className="text-rk-forest">{num(river.toFixed(1))}×</b> <span className="text-rk-muted">{tr("usual", "স্বাভাবিক")}</span></> : "—"}
                          </p>
                          <div className="flex shrink-0 gap-1.5 xl:justify-end">
                            <CardAction icon={MapIcon} onClick={() => openOnMap(w.pcode)}>{tr("Map", "মানচিত্র")}</CardAction>
                            <CardAction icon={Building2} onClick={() => { setDistrict(w.pcode); onNavigate("shelters"); }}>{tr("Shelters", "আশ্রয়কেন্দ্র")}</CardAction>
                            <CardAction icon={FileText} onClick={() => onOpenReport(w.pcode, w.name)}>{tr("Report", "প্রতিবেদন")}</CardAction>
                          </div>
                        </article>
                      </li>
                    );
                  })}
                </ul>
                {group.length > 8 && !query && !all[lev] && !group.some((w) => w.pcode === district) && (
                  <button type="button" onClick={() => setAll((v) => ({ ...v, [lev]: true }))} className="w-full border-t border-rk-line bg-rk-surface py-2.5 text-rk-small font-bold text-rk-brand-strong hover:bg-rk-page">
                    {tr(`Show all ${group.length} districts`, `সব ${num(group.length)}টি জেলা দেখুন`)}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {day && <RiverWatch day={day} bn={bn} onPick={openOnMap} />}

      <p className="rounded-2xl border border-rk-line bg-rk-surface px-4 py-3 text-rk-small text-rk-ink">
        {tr(
          "Rokkha updates every morning from rainfall, river flow and satellite data. It is not an official government warning.",
          "রক্ষা প্রতিদিন সকালে বৃষ্টি, নদীপ্রবাহ ও স্যাটেলাইট তথ্যে হালনাগাদ হয়। এটি সরকারি সতর্কবার্তা নয়।"
        )}{" "}
        <span className="inline-flex items-center gap-1 font-semibold">
          <Phone className="h-3.5 w-3.5" aria-hidden="true" />
          {tr("In danger call ", "বিপদে ফোন করুন ")}<a href="tel:999" className="underline">{num(999)}</a>
          {tr(" · flood information ", " · বন্যার তথ্য ")}<a href="tel:1090" className="underline">{num(1090)}</a>
        </span>
      </p>
    </div>
  );
}

function LevelCount({ level, n, bn }: { level: "danger" | "get_ready"; n: number; bn: boolean }) {
  const s = LEVELS[level];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-rk-small font-bold" style={{ background: s.soft, color: s.ink }}>
      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} aria-hidden="true" />
      {bn ? toBnNum(String(n)) : n} {bn ? s.bn : s.en}
    </span>
  );
}

function CardAction({ icon: Icon, children, onClick }: { icon?: React.ElementType; children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-rk-line bg-rk-surface px-3 text-rk-small font-bold text-rk-forest hover:bg-rk-secondary">
      {Icon && <Icon className="h-4 w-4" aria-hidden="true" />}
      {children}
    </button>
  );
}

/** The chosen day's map: hover for the district, click to pick it. */
function BigMap({ shapes, chance, selected, onHover, onPick, label, title }: {
  title: string;
  shapes: DistrictShape[];
  chance: Map<string, number | null>;
  selected: string | null;
  onHover: (h: { pcode: string; x: number; y: number } | null) => void;
  onPick: (pcode: string) => void;
  label: (s: DistrictShape) => string;
}) {
  const box = useRef<SVGSVGElement>(null);
  const where = (e: React.MouseEvent) => {
    const r = box.current!.parentElement!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const sel = shapes.find((s) => s.pcode === selected);
  return (
    <svg ref={box} viewBox={VIEW_BOX} className="mx-auto block h-auto max-h-[640px] w-full" role="img" aria-label={title} onMouseLeave={() => onHover(null)}>
      {shapes.map((s) => (
        <path
          key={s.pcode}
          d={s.d}
          fill={fillFor(chance.get(s.pcode))}
          stroke="#ffffff"
          strokeWidth={1.6}
          strokeLinejoin="round"
          className="cursor-pointer transition-[fill] duration-300 hover:opacity-85"
          onMouseMove={(e) => onHover({ pcode: s.pcode, ...where(e) })}
          onClick={() => onPick(s.pcode)}
        >
          <title>{label(s)}</title>
        </path>
      ))}
      {sel && <path d={sel.d} fill="none" stroke="#173D32" strokeWidth={4} strokeLinejoin="round" pointerEvents="none" />}
    </svg>
  );
}
