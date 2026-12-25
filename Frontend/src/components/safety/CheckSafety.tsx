"use client";

// Check your safety: choose a district (or use your location), get one plain statement and what to do.
// The statement is derived by lib/safetyResult.ts from GET /evidence/districts/{pcode}, the same record the Alerts page reads, so this
// page can never contradict an alert. "No significant risk detected" is never "safe", and missing data is never low risk.
// The position stays in the browser: it is matched to a district with the boundary file already in the page, and never sent anywhere.

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertOctagon, AlertTriangle, ArrowRight, Briefcase, CalendarDays, CheckCircle2, CircleSlash, Clock, CloudRain, Database, Droplets, ExternalLink, FileText, HelpCircle,
  History, Info, Layers, LifeBuoy, LocateFixed, Map as MapIcon, MapPin, Maximize2, Newspaper, Phone, PhoneCall, Route, Satellite, Search, ShieldAlert, Signal, Waves, Zap,
  type LucideIcon,
} from "lucide-react";
import type { Language } from "@/lib/translations";
import { toBnNum } from "@/lib/translations";
import { dhakaToday, formatDay } from "@/lib/dates";
import { ALL_DISTRICTS, findDistrictByPoint } from "@/lib/districts";
import { getDistrictEvidence, type DistrictEvidence as Evidence } from "@/services/evidence";
import type { Loaded } from "@/services/alerts";
import { ACTIONS, DOUBT, HEADLINE, MEANING, TONE, safetyResult } from "@/lib/safetyResult";
import type { ActionIcon, SafetyKind } from "@/lib/safetyResult";
import { EVENT_WORD, NOT_OFFICIAL, STATUS_WORD, levelName } from "@/lib/alertText";
import { DistrictEvidence } from "../evidence/DistrictEvidence";
import type { NavAction } from "../site/SiteNavigation";
import { WATCH, watchSentence } from "@/lib/watchText";
import { getDistrictOutlook, type DistrictOutlook, type WatchSignal } from "@/services/outlook";
import { useScenario } from "@/state/scenario";
import { DistrictMiniMap } from "./DistrictMiniMap";
import { RiverCard, WeatherCard, type Span } from "./OutlookPanel";
import { SafetyCard } from "./SafetyCard";
import { EmptyState, ErrorState, Skeleton } from "../rk/States";

const dhakaTime = (iso: string, bn: boolean) => {
  const s = new Date(iso).toLocaleString(bn ? "bn-BD" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Dhaka" });
  return bn ? toBnNum(s) : s;
};

type Where = { state: "idle" } | { state: "locating" } | { state: "denied" } | { state: "unsupported" } | { state: "outside" } | { state: "error" };

const CALM = "bg-rk-brand-soft text-rk-brand-strong", CARE = "bg-rk-warning-accent text-rk-forest", QUIET = "bg-rk-secondary text-rk-muted";
const KIND_ICON: Record<SafetyKind, { Icon: LucideIcon; tile: string }> = {
  danger: { Icon: AlertOctagon, tile: "bg-rk-risk-alert text-white" },
  get_ready: { Icon: AlertTriangle, tile: CARE },
  observed_flooding: { Icon: Waves, tile: CARE },
  forecast_not_current: { Icon: Clock, tile: QUIET },
  no_significant_risk: { Icon: CheckCircle2, tile: CALM },
  uncertain: { Icon: HelpCircle, tile: CARE },
  seasonal_estimate: { Icon: HelpCircle, tile: QUIET },
  past_day: { Icon: History, tile: QUIET },
  cannot_say: { Icon: Layers, tile: CARE },
};

const CONTROL = "min-h-[48px] rounded-xl border border-rk-line bg-white text-[15px] font-medium text-rk-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-rk-brand";
const BUTTON = "inline-flex min-h-[48px] items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 text-[15px] font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rk-brand";
const STEP = "flex min-h-[56px] items-center gap-3 rounded-xl border border-rk-line bg-white px-4 text-left text-[14.5px] font-bold text-rk-forest hover:bg-rk-brand-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-rk-brand";

const ACTION_ICON: Record<ActionIcon, LucideIcon> = { bag: Briefcase, route: Route, call: PhoneCall, water: Droplets, evidence: Search, bulletin: Newspaper };

export function CheckSafety({ lang, onAction }: { lang: Language; onAction: (a: NavAction) => void }) {
  const bn = lang === "bn";
  const tr = (en: string, b: string) => (bn ? b : en);
  const l = bn ? "bn" : "en";
  const [pcode, setPcode] = useState("");
  const [day, setDay] = useState(dhakaToday);
  // The address is read after the first render, so the server's page and the browser's first page are the same.
  // (?date= is this page's own; ?day= comes from the flood map.)
  const [started, setStarted] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const d = q.get("date") ?? q.get("day");
    setPcode((q.get("district") ?? "").toUpperCase());
    setDay(d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : dhakaToday());
    setStarted(true);
  }, []);
  const [res, setRes] = useState<Loaded<Evidence> | null | "idle">("idle");
  const [where, setWhere] = useState<Where>({ state: "idle" });
  const [span, setSpan] = useState<Span>(5);
  const { firstDay } = useScenario();
  // The coming days (rain and river forecasts) do not depend on the chosen day: they are always from today.
  const [outlook, setOutlook] = useState<Loaded<DistrictOutlook> | null>(null);
  useEffect(() => {
    if (!pcode) { setOutlook(null); return; }
    let live = true;
    setOutlook(null);
    getDistrictOutlook(pcode).then((o) => { if (live) setOutlook(o); });
    return () => { live = false; };
  }, [pcode]);

  const load = useCallback(() => {
    if (!pcode) { setRes("idle"); return; }
    setRes(null);
    getDistrictEvidence(pcode, day).then(setRes);
  }, [pcode, day]);
  useEffect(load, [load]);

  // Keep the choice in the address so a result can be shared or reloaded. Nothing personal goes in it: only a district and a day.
  useEffect(() => {
    if (!started) return;
    const url = new URL(window.location.href);
    if (pcode) url.searchParams.set("district", pcode); else url.searchParams.delete("district");
    if (day === dhakaToday() && !url.searchParams.has("day")) url.searchParams.delete("date"); else url.searchParams.set("date", day);
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  }, [started, pcode, day]);

  const useMyLocation = () => {
    if (!("geolocation" in navigator)) { setWhere({ state: "unsupported" }); return; }
    setWhere({ state: "locating" });
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const found = await findDistrictByPoint(pos.coords.longitude, pos.coords.latitude);
          if (!found?.pcode) { setWhere({ state: "outside" }); return; }
          setPcode(found.pcode);
          setWhere({ state: "idle" });
        } catch { setWhere({ state: "error" }); }
      },
      (err) => setWhere({ state: err.code === err.PERMISSION_DENIED ? "denied" : "error" }),
      { timeout: 15000, maximumAge: 60000 },
    );
  };

  const whereMessage: Record<Exclude<Where["state"], "idle" | "locating">, string> = {
    denied: tr("Location access was not allowed. Choose your district from the list instead.", "অবস্থান ব্যবহারের অনুমতি দেওয়া হয়নি। তালিকা থেকে আপনার জেলা বেছে নিন।"),
    unsupported: tr("This browser cannot share a location. Choose your district from the list.", "এই ব্রাউজার অবস্থান জানাতে পারে না। তালিকা থেকে জেলা বেছে নিন।"),
    outside: tr("Your location is not inside a Bangladesh district Rokkha covers. Choose a district from the list.", "আপনার অবস্থান রক্ষার জেলাগুলোর মধ্যে নেই। তালিকা থেকে জেলা বেছে নিন।"),
    error: tr("Your location could not be found. Choose your district from the list.", "আপনার অবস্থান পাওয়া যায়নি। তালিকা থেকে জেলা বেছে নিন।"),
  };

  const e = res !== "idle" && res !== null && res.kind === "ok" ? res.data : null;
  const r = e ? safetyResult(e) : null;
  const o = outlook && outlook.kind === "ok" ? outlook.data : null;
  const isToday = day === dhakaToday();
  const name = ALL_DISTRICTS.find((d) => d.pcode === pcode)?.name ?? e?.district.name ?? "";

  const past = day < dhakaToday();
  const item = (id: string) => e?.evidence.find((i) => i.id === id);
  const choose = (p: string) => { setPcode(p); setWhere({ state: "idle" }); };
  const check = () => { load(); document.getElementById("cs-result")?.scrollIntoView({ block: "center" }); };
  const waiting = !past && outlook === null && !!pcode;

  return (
    <div className="bg-[#F9FAF7] pb-10" data-testid="check-safety">
      <header className="relative overflow-hidden">
        <div aria-hidden="true" className="absolute inset-y-0 right-0 hidden w-[62%] bg-cover bg-center sm:block" style={{ backgroundImage: "linear-gradient(90deg, #F9FAF7 0%, rgb(249 250 247 / 0.55) 30%, transparent 60%), linear-gradient(0deg, #F9FAF7 0%, transparent 35%), url(/safety-river.webp)" }} />
        <div className="relative mx-auto max-w-[1180px] px-4 pb-6 pt-7 md:px-6 md:pb-9 md:pt-9">
          <h1 className="text-[30px] font-extrabold leading-tight tracking-tight text-rk-forest md:text-[42px]">{tr("Check your safety", "আপনার এলাকার ঝুঁকি দেখুন")}</h1>
          <p className="mt-2 max-w-[30rem] text-[15.5px] leading-relaxed text-rk-ink">
            {tr("A district-level outlook from weather, river and satellite data, and what to do next.", "আবহাওয়া, নদী ও স্যাটেলাইট তথ্য থেকে জেলা-স্তরের চিত্র, এবং এরপর কী করবেন।")}
          </p>
        </div>
      </header>

      <div className="mx-auto max-w-[1180px] space-y-4 px-4 md:px-6">
        <section aria-label={tr("Choose a place and day", "স্থান ও দিন বেছে নিন")} className="rounded-2xl border border-rk-line bg-white p-4 shadow-[0_6px_24px_rgb(23_61_50/0.06)]">
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto] lg:items-end">
            <label className="flex min-w-0 flex-col text-[14px] font-bold text-rk-forest">
              {tr("Where are you?", "আপনি কোথায়?")}
              <span className="relative mt-1.5">
                <MapPin className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-rk-brand-strong" aria-hidden="true" />
                <select data-testid="cs-district" value={pcode} onChange={(x) => choose(x.target.value)} className={`${CONTROL} w-full pl-10`}>
                  <option value="">{tr("Choose a district", "একটি জেলা বেছে নিন")}</option>
                  {ALL_DISTRICTS.map((d) => <option key={d.pcode} value={d.pcode}>{d.name} ({d.division})</option>)}
                </select>
              </span>
            </label>
            <button type="button" data-testid="cs-locate" onClick={useMyLocation} disabled={where.state === "locating"} className={`${BUTTON} bg-rk-brand-soft text-rk-forest hover:bg-rk-mist disabled:opacity-60`}>
              <LocateFixed className="h-5 w-5" aria-hidden="true" />{where.state === "locating" ? tr("Finding you…", "আপনাকে খোঁজা হচ্ছে…") : tr("Use my location", "আমার অবস্থান ব্যবহার করুন")}
            </button>
            <label className="flex flex-col text-[14px] font-bold text-rk-forest lg:border-l lg:border-rk-line lg:pl-3">
              {tr("Date", "তারিখ")}
              <input data-testid="cs-day" type="date" value={day} min={firstDay ?? undefined} onChange={(x) => x.target.value && setDay(x.target.value)} className={`${CONTROL} mt-1.5 px-3 lg:w-[11.5rem]`} />
            </label>
            <button type="button" data-testid="cs-check" onClick={check} disabled={!pcode} className={`${BUTTON} bg-rk-brand-strong text-white hover:bg-rk-forest disabled:cursor-not-allowed disabled:opacity-50`}>
              <Search className="h-5 w-5" aria-hidden="true" />{tr("Check safety", "ঝুঁকি দেখুন")}
            </button>
          </div>
          <p className="mt-2.5 text-[12.5px] text-rk-muted">{tr("Your location stays in your browser and is not sent to Rokkha.", "আপনার অবস্থান আপনার ব্রাউজারেই থাকে, রক্ষার কাছে পাঠানো হয় না।")}</p>
          {(where.state === "denied" || where.state === "unsupported" || where.state === "outside" || where.state === "error") && (
            <p role="status" data-testid="cs-where-note" className="mt-2 rounded-xl bg-rk-warning-soft px-3 py-2 text-[13.5px] text-rk-ink">{whereMessage[where.state]}</p>
          )}
        </section>

        {res === "idle" && <EmptyState title={tr("Choose a district to begin.", "শুরু করতে একটি জেলা বেছে নিন।")}>{tr("Rokkha will not show a result until it knows where you are.", "আপনি কোথায় তা না জানা পর্যন্ত রক্ষা কোনো ফল দেখাবে না।")}</EmptyState>}
        {res === null && <div aria-busy="true" data-testid="cs-loading" className="space-y-4"><Skeleton className="h-44 w-full" label={tr("Checking", "যাচাই হচ্ছে")} /><Skeleton className="h-72 w-full" /></div>}
        {res !== "idle" && res !== null && res.kind === "error" && (
          <div data-testid="cs-error"><ErrorState title={tr("The result could not be loaded.", "ফল লোড করা যায়নি।")} onRetry={load} retryLabel={tr("Try again", "আবার চেষ্টা করুন")}>
            {tr("This is not the same as no risk. Follow official bulletins and local conditions. In danger call 999.", "এর মানে ঝুঁকি নেই তা নয়। সরকারি বুলেটিন ও স্থানীয় অবস্থা অনুসরণ করুন। বিপদে ৯৯৯-এ ফোন করুন।")}
          </ErrorState></div>
        )}
        {res !== "idle" && res !== null && res.kind === "none" && <EmptyState title={tr("This district was not found.", "এই জেলা খুঁজে পাওয়া যায়নি।")} />}

        {e && r && (
          <>
            <section aria-labelledby="cs-result" data-testid="cs-result" data-kind={r.kind} className={`grid overflow-hidden rounded-2xl border bg-white lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] ${TONE[r.kind].band.split(" ")[0]}`}>
              <div className={`p-5 ${TONE[r.kind].band.split(" ")[1]}`}>
                <p className="text-[14px] font-bold text-rk-forest">{name}{tr(" district · ", " জেলা · ")}{formatDay(e.target_date, l)}</p>
                <div className="mt-3 flex items-start gap-4">
                  {(() => { const { Icon } = KIND_ICON[r.kind]; return <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${KIND_ICON[r.kind].tile}`}><Icon data-testid="cs-kind-icon" className="h-8 w-8" aria-hidden="true" strokeWidth={2} /></span>; })()}
                  <div className="min-w-0">
                    <h2 id="cs-result" data-testid="cs-headline" className="text-[23px] font-extrabold leading-tight text-rk-forest md:text-[28px]">{r.kind === "past_day" ? pastHeadline(e, r)[l] : HEADLINE[r.kind][l]}</h2>
                    <p className="mt-2 text-[14.5px] leading-relaxed text-rk-ink" data-testid="cs-meaning">{MEANING[r.kind][l]}</p>
                  </div>
                </div>
                {r.doubts.length > 0 && (
                  <ul className="mt-3 space-y-1" data-testid="cs-doubts">
                    {r.doubts.filter((d) => !(r.kind === "past_day" && (d === "day_over" || d === "data_old" || d === "reduced_inputs"))).map((d) => <li key={d} className="flex gap-1.5 text-[13px] font-semibold text-rk-clay-text"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{d === "no_forecast" && !e.district.forecast_supported ? tr("The flood model does not cover this district: satellites cannot observe floods well enough here.", "বন্যা মডেল এই জেলা কভার করে না: স্যাটেলাইট এখানে বন্যা যথেষ্ট ভালোভাবে দেখতে পারে না।") : DOUBT[d][l]}</li>)}
                  </ul>
                )}
              </div>
              <div className="p-5">
                <h3 className="flex items-center gap-2 text-[16px] font-extrabold text-rk-forest"><Signal className="h-5 w-5 text-rk-brand-strong" aria-hidden="true" />{tr("Data availability", "তথ্যের প্রাপ্যতা")}</h3>
                <DataTiles e={e} r={r} o={o} past={past} waiting={waiting} bn={bn} />
                <TodayChecks e={e} r={r} o={o} outlookLoading={waiting} isToday={isToday} bn={bn} />
              </div>
            </section>

            <div className="grid gap-4 lg:grid-cols-2">
              <SafetyCard id="cs-map" icon={MapIcon} title={tr("District overview", "জেলার চিত্র")} sub={tr(`${name} and surrounding area`, `${name} ও আশপাশের এলাকা`)} className="flex flex-col"
                aside={<a href={`/map?district=${pcode}${past ? `&day=${day}` : ""}`} className={`${BUTTON} !min-h-[40px] border border-rk-line bg-white !px-3 !text-[13px] text-rk-forest hover:bg-rk-brand-soft`}><Maximize2 className="h-4 w-4" aria-hidden="true" />{tr("Open flood map", "বন্যা মানচিত্র খুলুন")}</a>}>
                <DistrictMiniMap pcode={pcode} name={name} kind="streets" bn={bn} className="min-h-[300px] flex-1" />
              </SafetyCard>
              <div className="grid min-w-0 content-start gap-4">
                {past ? <PastConditions e={e} bn={bn} />
                  : o ? <>{o.watch && <WatchLine w={o.watch} bn={bn} />}<WeatherCard data={o} name={name} bn={bn} span={span} onSpan={setSpan} /><RiverCard data={o} bn={bn} span={span} /></>
                  : outlook && outlook.kind !== "ok" ? <p className="rounded-2xl border border-rk-line bg-white p-4 text-[14px] text-rk-ink" data-testid="cs-outlook-error">{tr("The rain and river outlook could not be loaded right now. This is not the same as no rain.", "এই মুহূর্তে বৃষ্টি ও নদীর পূর্বাভাস পাওয়া যায়নি। এর মানে বৃষ্টি নেই, তা নয়।")}</p>
                  : <Skeleton className="h-80 w-full" label={tr("Loading the outlook", "পূর্বাভাস লোড হচ্ছে")} />}
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
              <SafetyCard id="cs-satellite" icon={Satellite} title={tr("Satellite observation", "স্যাটেলাইট পর্যবেক্ষণ")} sub={past ? tr("Radar pass nearest before this day", "এই দিনের আগের নিকটতম রাডার পাস") : tr("Latest radar pass over the district", "জেলার ওপর সর্বশেষ রাডার পাস")} className="flex flex-col">
                <SatelliteReading item={item("satellite")} pcode={pcode} name={name} bn={bn} />
              </SafetyCard>
              <SafetyCard id="cs-info" icon={Info} title={tr("Data and model", "তথ্য ও মডেল")}>
                <dl className="divide-y divide-rk-line text-[13.5px]" data-testid="cs-basis">
                  {([
                    [Database, tr("Based on", "ভিত্তি"), r.basis.length === 0 ? tr("Weather and river data only", "শুধু আবহাওয়া ও নদীর তথ্য") : r.basis.map((b) => b === "forecast" ? tr("Model forecast", "মডেল পূর্বাভাস") : tr("Satellite pass", "স্যাটেলাইট পাস")).join(" + ")],
                    [Clock, tr("Forecast issued", "পূর্বাভাস প্রকাশ"), e.forecast.replay ? tr("Never issued (replay)", "প্রকাশিত হয়নি (পুনর্গণনা)") : e.forecast.issued_at ? dhakaTime(e.forecast.issued_at, bn) : tr("None for this day", "এই দিনের জন্য নেই")],
                    [CalendarDays, tr("Data through", "তথ্য যতদিন পর্যন্ত"), e.forecast.data_through ? formatDay(e.forecast.data_through, l) : item("rain")?.observed_at ? formatDay(item("rain")!.observed_at!.slice(0, 10), l) : "—"],
                    [Satellite, tr("Latest satellite pass", "সর্বশেষ স্যাটেলাইট পাস"), r.satellite?.date ? `${formatDay(r.satellite.date, l)}${r.satellite.seen ? tr(" · flood water seen", " · বন্যার পানি দেখা গেছে") : ""}` : tr("None recent", "সাম্প্রতিক নেই")],
                    [Layers, tr("Level of detail", "বিস্তারিতের মাত্রা"), tr("Whole district", "পুরো জেলা")],
                  ] as [LucideIcon, string, string][]).map(([Icon, k, v]) => (
                    <div key={k} className="flex items-center gap-3 py-2"><Icon className="h-5 w-5 shrink-0 text-rk-brand-strong" aria-hidden="true" /><div><dt className="font-bold text-rk-forest">{k}</dt><dd className="text-rk-ink">{v}</dd></div></div>
                  ))}
                </dl>
              </SafetyCard>
            </div>

            <p className="flex items-start gap-3 rounded-2xl border border-rk-warning-accent bg-rk-warning-soft px-4 py-3 text-[14px] text-rk-ink" data-testid="cs-about">
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-rk-warning" aria-hidden="true" /><span><strong className="text-rk-warning">{tr("About this result. ", "এই ফল সম্পর্কে। ")}</strong>{NOT_OFFICIAL[l]}</span>
            </p>

            {e.alert.status !== "none" && e.alert.status !== "unavailable" && (
              <SafetyCard id="cs-alert-title" icon={ShieldAlert} title={tr("The alert for this district", "এই জেলার সতর্কবার্তা")} testid="cs-alert">
                <p className="text-[14.5px] text-rk-ink">
                  <span className="mr-2 rounded-full bg-rk-secondary px-2.5 py-0.5 text-[12px] font-bold text-rk-forest">{levelName(e.alert.level)[l]}</span>
                  <span className="rounded-full bg-rk-secondary px-2.5 py-0.5 text-[12px] font-bold text-rk-forest">{STATUS_WORD[e.alert.status as "active" | "withheld" | "expired"][l]}</span>
                </p>
                {e.alert.history.length > 0 && <p className="mt-2 text-[13px] text-rk-muted">{EVENT_WORD[e.alert.history[e.alert.history.length - 1].change][l]} · {dhakaTime(e.alert.history[e.alert.history.length - 1].at, bn)}</p>}
                <a href={`/alerts?adate=${e.target_date}`} className="mt-2 inline-block text-[14px] font-bold text-rk-brand-strong underline">{tr("Open all alerts for this day", "এই দিনের সব সতর্কবার্তা খুলুন")}</a>
              </SafetyCard>
            )}

            <SafetyCard id="cs-do" icon={Zap} title={tr("Next steps", "এরপর কী করবেন")} sub={tr("What you can do right now", "এখনই যা করতে পারেন")} testid="cs-actions">
              <ul className="space-y-2">
                {ACTIONS[r.kind].map((a) => {
                  const Icon = ACTION_ICON[a.icon];
                  return <li key={a.en} className="flex items-start gap-2.5 text-[14.5px] leading-snug text-rk-ink"><Icon className="mt-0.5 h-5 w-5 shrink-0 text-rk-brand-strong" aria-hidden="true" />{a[l]}</li>;
                })}
              </ul>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <a href="http://old.ffwc.gov.bd/ffwc" target="_blank" rel="noopener noreferrer" className={STEP}><FileText className="h-6 w-6 text-rk-brand-strong" aria-hidden="true" /><span className="flex-1">{tr("View official bulletin", "সরকারি বুলেটিন দেখুন")}</span><ExternalLink className="h-4 w-4" aria-hidden="true" /></a>
                <button type="button" onClick={() => onAction({ kind: "view", view: "shelters" })} className={STEP}><MapPin className="h-6 w-6 text-rk-brand-strong" aria-hidden="true" /><span className="flex-1">{tr("Find nearby shelters", "কাছের আশ্রয়কেন্দ্র খুঁজুন")}</span><ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
                <button type="button" onClick={() => onAction({ kind: "help" })} className={STEP}><LifeBuoy className="h-6 w-6 text-rk-brand-strong" aria-hidden="true" /><span className="flex-1">{tr("Request help", "সাহায্য চান")}</span><ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
              </div>
              <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] font-bold text-rk-forest"><Phone className="h-4 w-4" aria-hidden="true" />{tr("Emergency 999", "জরুরি সেবা ৯৯৯")}<span>{tr("Recorded flood warnings 1090", "রেকর্ড করা বন্যার সতর্কবার্তা ১০৯০")}</span></p>
              <p className="mt-1.5 text-[12.5px] text-rk-muted">{tr("Rokkha does not know whether a shelter is open or has space.", "কোনো আশ্রয়কেন্দ্র খোলা আছে কি না বা জায়গা আছে কি না তা রক্ষা জানে না।")}</p>
            </SafetyCard>

            <details className="rounded-2xl border border-rk-line bg-white" data-testid="cs-evidence">
              <summary className="cursor-pointer px-4 py-3 text-[15px] font-bold text-rk-forest focus-visible:outline focus-visible:outline-2 focus-visible:outline-rk-brand">{tr("See the evidence behind this result", "এই ফলের পেছনের প্রমাণ দেখুন")}</summary>
              <div className="px-4 pb-4"><DistrictEvidence pcode={pcode} date={day} bn={bn} /></div>
            </details>
            {!past && o && <p className="text-[12px] text-rk-muted">{tr("Weather data by Open-Meteo.com (CC BY 4.0). River flow: GloFAS, Copernicus Emergency Management Service. These are weather and river forecasts, not a flood probability.", "আবহাওয়ার তথ্য: Open-Meteo.com (CC BY 4.0)। নদীর প্রবাহ: গ্লোফাস, কোপার্নিকাস। এগুলো আবহাওয়া ও নদীর পূর্বাভাস, বন্যার সম্ভাবনা নয়।")}</p>}
          </>
        )}
      </div>
    </div>
  );
}

type Tile = { icon: LucideIcon; name: string; word: string; good: boolean };

/** A past day in one line: what the satellite saw and whether the model agreed. A miss is said plainly. */
export function pastHeadline(e: Evidence, r: { satellite?: { ageDays: number | null } | null }): { en: string; bn: string } {
  const flagged = e.forecast.status === "available" && (e.forecast.level === "alert" || e.forecast.level === "watch");
  const word = e.forecast.level === "alert" ? { en: "Danger", bn: "বিপদ" } : { en: "Get ready", bn: "প্রস্তুত থাকুন" };
  // Only a pass that counts as flooded, from the days right before, can show a miss.
  const near = (r.satellite?.ageDays ?? 99) <= 6 && e.evidence.find((i) => i.id === "satellite")?.facts.counted_as_flooded === true;
  if (near) return e.forecast.status !== "available" ? { en: "Flood water was seen", bn: "বন্যার পানি দেখা গিয়েছিল" }
    : flagged ? { en: `Flood water was seen. The model said ${word.en}.`, bn: `বন্যার পানি দেখা গিয়েছিল। মডেল বলেছিল ${word.bn}।` }
    : { en: "Flood water was seen. The model missed it.", bn: "বন্যার পানি দেখা গিয়েছিল। মডেল তা ধরতে পারেনি।" };
  if (flagged) return { en: `The model said ${word.en}`, bn: `মডেল বলেছিল ${word.bn}` };
  return HEADLINE.past_day;
}

/** What Rokkha has for this district and day. Amber means missing, old or partial; it is never hidden. */
/** The 5-day rain watch for this district, in its own colours. Not a flood level. */
function WatchLine({ w, bn }: { w: WatchSignal; bn: boolean }) {
  const look = WATCH[w.level];
  return (
    <a href="/alerts?source=stored#rain-watch" data-testid="cs-watch" className="flex items-start gap-3 rounded-2xl p-4 hover:shadow-sm" style={{ background: look.soft, borderLeft: `6px solid ${look.color}` }}>
      <CloudRain className="mt-0.5 h-6 w-6 shrink-0" style={{ color: look.ink }} aria-hidden="true" />
      <span>
        <span className="block text-[13px] font-bold" style={{ color: look.ink }}>{bn ? "সামনের ৫ দিন" : "Next 5 days"}: {look[bn ? "bn" : "en"]}</span>
        <span className="block text-[14.5px] font-semibold leading-snug text-rk-forest">{watchSentence(w, bn)}</span>
      </span>
    </a>
  );
}

function DataTiles({ e, r, o, past, waiting, bn }: { e: Evidence; r: ReturnType<typeof safetyResult>; o: DistrictOutlook | null; past: boolean; waiting: boolean; bn: boolean }) {
  const tr = (en: string, b: string) => (bn ? b : en);
  const available = tr("Available", "আছে"), partial = tr("Partial", "আংশিক"), missing = tr("Missing", "নেই");
  const status = (id: string) => e.evidence.find((i) => i.id === id);
  const live = (part: { status: string } | undefined, complete: boolean) => waiting ? { word: tr("Checking…", "দেখা হচ্ছে…"), good: true } : part?.status !== "available" ? { word: missing, good: false } : { word: complete ? available : partial, good: complete };
  const stored = (id: string) => { const s = status(id)?.status; return s === "available" ? { word: available, good: true } : { word: s === "stale" ? tr("Old", "পুরনো") : missing, good: false }; };
  const sat = status("satellite");
  const satellite = sat?.status === "available" ? (sat.facts.counted_as_flooded == null ? { word: partial, good: false } : { word: available, good: true }) : stored("satellite");
  const full = e.forecast.status === "available" && !r.doubts.some((d) => d !== "day_over" && !(past && (d === "data_old" || d === "reduced_inputs")));
  const tiles: Tile[] = [
    { icon: CloudRain, name: tr("Weather", "আবহাওয়া"), ...(past ? stored("rain") : live(o?.rain, !(o?.rain.days ?? []).slice(0, 15).some((d) => d.mm == null))) },
    { icon: Satellite, name: tr("Satellite", "স্যাটেলাইট"), ...satellite },
    { icon: Waves, name: tr("River", "নদী"), ...(past ? stored("river") : live(o?.river, true)) },
    { icon: Layers, name: tr("Flood model", "বন্যা মডেল"), word: full ? available : e.forecast.status === "available" ? partial : missing, good: full },
  ];
  return (
    <ul className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4" data-testid="cs-tiles">
      {tiles.map(({ icon: Icon, name, word, good }) => (
        <li key={name} className={`rounded-xl px-2 py-3 text-center ${good ? "bg-rk-brand-soft" : "bg-rk-warning-soft"}`}>
          <Icon className={`mx-auto h-6 w-6 ${good ? "text-rk-brand-strong" : "text-rk-warning"}`} strokeWidth={1.9} aria-hidden="true" />
          <span className="mt-1.5 block text-[14px] font-bold text-rk-forest">{name}</span>
          <span className={`block text-[13.5px] font-semibold ${good ? "text-rk-brand-strong" : "text-rk-warning"}`}>{word}</span>
        </li>
      ))}
    </ul>
  );
}

/** The latest pass, in words that never go beyond what the radar could map. */
function SatelliteReading({ item, pcode, name, bn }: { item: Evidence["evidence"][number] | undefined; pcode: string; name: string; bn: boolean }) {
  const tr = (en: string, b: string) => (bn ? b : en);
  const l = bn ? "bn" : "en";
  const date = item?.observed_at?.slice(0, 10);
  const pct = (v: unknown) => { const t = typeof v !== "number" ? "—" : v < 0.01 ? tr("under 1", "১-এর কম") : String(Math.round(v * 100)); return bn ? toBnNum(t) : t; };
  const flooded = item?.facts.counted_as_flooded;
  const share = item?.facts.flooded_share, seen = item?.facts.observed_share;
  const some = typeof share === "number" && share >= 0.02;
  const calm = !!date && flooded === false && !some;
  const title = !date ? tr("No pass to show", "দেখানোর মতো পাস নেই")
    : flooded === true ? tr("Flood water seen", "বন্যার পানি দেখা গেছে")
    : some ? tr("Some flood water seen", "কিছু বন্যার পানি দেখা গেছে")
    : flooded == null ? tr("Only part of the district was seen", "জেলার শুধু একটি অংশ দেখা গেছে")
    : tr("No flood water detected", "বন্যার পানি শনাক্ত হয়নি");
  const Icon = calm ? CheckCircle2 : !date ? CircleSlash : flooded === true || some ? Waves : HelpCircle;
  return (
    <div className="grid flex-1 gap-3 sm:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <div className="flex flex-col">
        <DistrictMiniMap pcode={pcode} name={name} kind="imagery" bn={bn} className="min-h-[210px] flex-1" />
        <p className="mt-1.5 text-[12px] text-rk-muted">{tr("Background imagery for orientation, not the radar pass.", "এটি শুধু অবস্থান বোঝার পটভূমি ছবি, রাডার পাস নয়।")}</p>
      </div>
      <div className={`rounded-xl p-4 ${calm ? "bg-rk-brand-soft" : "bg-rk-warning-soft"}`} data-testid="cs-satellite">
        <p className="flex items-start gap-2 text-[17px] font-extrabold leading-snug text-rk-forest"><Icon className={`mt-0.5 h-6 w-6 shrink-0 ${calm ? "text-rk-brand-strong" : "text-rk-warning"}`} aria-hidden="true" />{title}</p>
        {date && (
          <p className="mt-2 text-[14px] leading-relaxed text-rk-ink">
            {tr(`On ${formatDay(date, l)} radar could map ${pct(seen)}% of the district. Flood water covered ${pct(share)}% of that.`, `${formatDay(date, l)} রাডার জেলার ${pct(seen)}% দেখতে পেরেছে। তার ${pct(share)}% এলাকায় বন্যার পানি ছিল।`)}
          </p>
        )}
        <p className="mt-2 border-t border-rk-line pt-2 text-[12.5px] text-rk-muted">{tr("Source: Copernicus GFM, Sentinel-1 radar. It misses water between buildings.", "উৎস: কোপার্নিকাস GFM, সেন্টিনেল-১ রাডার। দালানের মাঝের পানি এতে ধরা পড়ে না।")}</p>
      </div>
    </div>
  );
}

/** A past day: the rain and river flow leading up to it, from the record. A forecast made today says nothing about it. */
function PastConditions({ e, bn }: { e: Evidence; bn: boolean }) {
  const tr = (en: string, b: string) => (bn ? b : en);
  const rain = e.evidence.find((i) => i.id === "rain")?.facts ?? {};
  const river = e.evidence.find((i) => i.id === "river")?.facts ?? {};
  const num = (v: unknown, digits = 0) => { if (typeof v !== "number") return "—"; const t = v.toLocaleString("en-GB", { maximumFractionDigits: digits }); return bn ? toBnNum(t) : t; };
  const tiles = (rows: [string, string][]) => (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {rows.map(([k, v]) => <div key={k} className="flex flex-col-reverse justify-end rounded-xl bg-rk-brand-soft px-2 py-3 text-center"><dt className="text-[12.5px] text-rk-ink">{k}</dt><dd className="text-[16px] font-extrabold text-rk-forest">{v}</dd></div>)}
    </dl>
  );
  const mm = tr("mm", "মিমি");
  const change = river.change_3d, ratio = river.versus_30d_mean;
  return (
    <>
      <SafetyCard id="cs-past-rain" icon={CloudRain} title={tr("Rain before this day", "এই দিনের আগের বৃষ্টি")} sub={tr("Totals up to the day before", "আগের দিন পর্যন্ত মোট")} testid="cs-past">
        {tiles([[tr("1 day", "১ দিন"), rain.rain_1d_mm], [tr("3 days", "৩ দিন"), rain.rain_3d_mm], [tr("7 days", "৭ দিন"), rain.rain_7d_mm], [tr("30 days", "৩০ দিন"), rain.rain_30d_mm]].map(([k, v]) => [k as string, typeof v === "number" ? `${num(v)} ${mm}` : "—"]))}
      </SafetyCard>
      <SafetyCard id="cs-past-river" icon={Waves} title={tr("River flow before this day", "এই দিনের আগের নদীর প্রবাহ")} sub={typeof river.river_site === "string" ? river.river_site : undefined}>
        {tiles([
          [tr("m³/s, modelled", "ঘনমি/সে, মডেল"), num(river.discharge_m3s)],
          [tr("change in 3 days", "৩ দিনে পরিবর্তন"), typeof change === "number" ? `${change > 0 ? "+" : ""}${num(change * 100)}%` : "—"],
          [tr("of its 30-day average", "৩০ দিনের গড়ের তুলনায়"), typeof ratio === "number" ? `×${num(ratio, 2)}` : "—"],
          [tr("from the district", "জেলা থেকে দূরত্ব"), typeof river.distance_km === "number" ? `${num(river.distance_km)} ${tr("km", "কিমি")}` : "—"],
        ])}
      </SafetyCard>
    </>
  );
}

/** The checks behind today's answer, each with what it found: the model's own number, the rain forecast for the next
 *  5 days, the latest satellite pass and the river outlook. Missing parts say they are missing. */
function TodayChecks({ e, r, o, outlookLoading, isToday, bn }: { e: Evidence; r: ReturnType<typeof safetyResult>; o: DistrictOutlook | null; outlookLoading: boolean; isToday: boolean; bn: boolean }) {
  const tr = (en: string, b: string) => (bn ? b : en);
  const l = bn ? "bn" : "en";
  const num = (v: string) => (bn ? toBnNum(v) : v);
  const rows: { ok: boolean | null; text: string; river?: boolean }[] = [];
  const p = e.forecast.probability;
  if (e.forecast.status === "available" && p != null) {
    const pct = p < 0.001 ? tr("under 0.1", "০.১-এর কম") : p < 0.01 ? (p * 100).toFixed(1) : String(Math.round(p * 100));
    const level = e.forecast.level === "alert" ? tr("Danger level", "বিপদ স্তর") : e.forecast.level === "watch" ? tr("Get ready level", "প্রস্তুতি স্তর") : tr("low", "কম");
    rows.push({ ok: e.forecast.level === "watch" || e.forecast.level === "alert" ? false : r.kind === "past_day" ? null : true,
      text: tr(`Flood model: ${pct}% chance of unusual flooding (${level})`, `বন্যা মডেল: অস্বাভাবিক বন্যার সম্ভাবনা ${num(pct)}% (${level})`)
        + (r.doubts.includes("outside_season") ? tr(", experimental this month", ", এই মাসে পরীক্ষামূলক") : "") });
  }
  if (isToday) {
    if (o && o.rain.status === "available") {
      const heavy = o.rain.heavy_days_5d ?? [];
      const total = o.rain.total_5d;
      const incomplete = (o.rain.days ?? []).slice(0, 5).some((d) => d.mm == null);
      rows.push({ ok: incomplete ? null : heavy.length === 0,
        text: incomplete
          ? tr("Heavy-rain check incomplete: some days are missing", "ভারি বৃষ্টি পরীক্ষা অসম্পূর্ণ: কিছু দিন পাওয়া যায়নি")
          : heavy.length === 0
            ? tr(`No heavy rain forecast in the next 5 days${total != null ? ` (${total} mm in total)` : ""}`, `পরের ৫ দিনে ভারী বৃষ্টির পূর্বাভাস নেই${total != null ? ` (মোট ${num(String(total))} মিমি)` : ""}`)
            : tr(`Heavy rain forecast in the next 5 days (${heavy.length} day${heavy.length > 1 ? "s" : ""})`, `পরের ৫ দিনে ভারী বৃষ্টির পূর্বাভাস (${num(String(heavy.length))} দিন)`) });
    } else if (outlookLoading) {
      rows.push({ ok: null, text: tr("Checking the rain forecast…", "বৃষ্টির পূর্বাভাস দেখা হচ্ছে…") });
    } else {
      rows.push({ ok: null, text: tr("Rain forecast not available right now", "এই মুহূর্তে বৃষ্টির পূর্বাভাস নেই") });
    }
  }
  if (r.satellite?.date) {
    const partly = !r.satellite.seen && e.evidence.find((i) => i.id === "satellite")?.facts.counted_as_flooded == null;
    rows.push({ ok: partly ? null : !r.satellite.seen, text: partly
      ? tr(`Latest satellite pass (${formatDay(r.satellite.date, l)}) saw only part of the district`, `সর্বশেষ স্যাটেলাইট পাসে (${formatDay(r.satellite.date, l)}) জেলার শুধু একাংশ দেখা গেছে`)
      : r.satellite.seen
      ? tr(`Latest satellite pass (${formatDay(r.satellite.date, l)}) saw flood water`, `সর্বশেষ স্যাটেলাইট পাসে (${formatDay(r.satellite.date, l)}) বন্যার পানি দেখা গেছে`)
      : tr(`Latest satellite pass (${formatDay(r.satellite.date, l)}) saw no flood water`, `সর্বশেষ স্যাটেলাইট পাসে (${formatDay(r.satellite.date, l)}) বন্যার পানি দেখা যায়নি`) });
  } else {
    rows.push({ ok: null, text: tr("No recent satellite pass", "সাম্প্রতিক স্যাটেলাইট পাস নেই") });
  }
  if (isToday && o && o.river.status === "available" && o.river.site_name) {
    const t = o.river.trend === "rising" ? tr("rising", "বাড়ছে") : o.river.trend === "falling" ? tr("falling", "কমছে") : tr("steady", "স্থির");
    rows.push({ ok: null, river: true, text: o.river.local
      ? tr(`${o.river.site_name}: modelled flow ${t} over the full outlook`, `${o.river.site_name}: পুরো পূর্বাভাসে মডেলের প্রবাহ ${t}`)
      : tr(`Nearest modelled river (${o.river.site_name}) is regional, not local`, `নিকটতম মডেল-নদী (${o.river.site_name}) আঞ্চলিক, স্থানীয় নয়`) });
  }
  if (!rows.length) return null;
  return (
    <ul className="mt-3 space-y-1.5" data-testid="cs-today-checks" aria-label={tr("What Rokkha checked", "রক্ষা যা যাচাই করেছে")}>
      {rows.map((row) => (
        <li key={row.text} className="flex items-start gap-2 text-[14.5px] text-rk-ink">
          {row.ok === true ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-rk-brand" aria-hidden="true" />
            : row.ok === false ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rk-clay-text" aria-hidden="true" />
            : row.river ? <Waves className="mt-0.5 h-5 w-5 shrink-0 text-rk-river-text" aria-hidden="true" />
            : <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-rk-muted" aria-hidden="true" />}
          <span>{row.text}</span>
        </li>
      ))}
    </ul>
  );
}
