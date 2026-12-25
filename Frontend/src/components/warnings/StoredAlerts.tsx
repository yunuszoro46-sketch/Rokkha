"use client";

// Alerts from the server's stored forecasts (GET /alerts, GET /alerts/history): the real thing, with its lifecycle.
// Never falls back to the simulated scenario; "no forecast stored" and "could not load" are shown as exactly that.

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, BarChart3, CalendarClock, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, CircleSlash, History, Info, Layers, OctagonAlert, RefreshCw, ShieldAlert, TriangleAlert } from "lucide-react";
import { getAlertHistory, getLatestDays, getStoredAlerts, type AlertHistory, type LatestDays, type Loaded, type StoredAlert, type StoredAlertList } from "@/services/alerts";
import { CAVEAT, EVENT_WORD, NOT_OFFICIAL, NOT_PUBLISHED_SEASON, STATUS_WORD, dayState, eventSentence, hoursSince, isStale, levelName, reasonText } from "@/lib/alertText";
import { addDays, dhakaToday, formatDay } from "@/lib/dates";
import { chanceText } from "@/lib/dataStatus";
import { LEVELS, levelFromAlert } from "@/lib/levels";
import { ACTIONS } from "@/lib/safetyResult";
import { DISTRICTS_BN, DIVISIONS_BN, toBnNum } from "@/lib/translations";
import { getEvidenceDistricts, type EvidenceDistrict } from "@/services/evidence";
import { DistrictEvidence } from "../evidence/DistrictEvidence";
import { EmptyState, ErrorState, Skeleton } from "../rk/States";
import { OneDistrictMap, RiverScene } from "./AlertArt";
import { useShapes } from "./DistrictMiniMap";
import { LiveStrip } from "./LiveStrip";
import { RainWatch } from "./RainWatch";

/** Cards shown before "View all alerts". */
const FIRST = 3;

interface Props {
  bn: boolean;
  onOpenReport: (pcode: string, name: string) => void;
  /** Switches the page to the labelled simulated scenario. */
  onUseScenario: () => void;
  /** The real / simulated tabs, placed at the start of the toolbar. */
  tabs: React.ReactNode;
}

const dhakaTime = (iso: string, bn: boolean) => {
  const s = new Date(iso).toLocaleString(bn ? "bn-BD" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Dhaka" });
  return bn ? toBnNum(s) : s;
};

/** "Evidence behind this alert": the panel loads only when the reader opens it. */
function EvidenceDisclosure({ pcode, date, bn }: { pcode: string; date: string; bn: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="mt-3 rounded-xl border border-rk-line bg-rk-page" data-testid={`evidence-disclosure-${pcode}`} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer px-3 py-2 text-[13.5px] font-bold text-rk-forest focus-visible:outline focus-visible:outline-2 focus-visible:outline-rk-brand">{bn ? "এই সতর্কতার পেছনের প্রমাণ" : "Evidence behind this alert"}</summary>
      <div className="px-3 pb-3 pt-1">{open && <DistrictEvidence pcode={pcode} date={date} bn={bn} />}</div>
    </details>
  );
}

/** Look up any district for the day on screen, including ones with no alert, no forecast, or no model coverage. */
function DistrictLookup({ date, bn, initial }: { date: string; bn: boolean; initial?: string }) {
  const tr = (en: string, b: string) => (bn ? b : en);
  const [districts, setDistricts] = useState<EvidenceDistrict[] | "error" | null>(null);
  const [pcode, setPcode] = useState(initial ?? "");
  useEffect(() => { getEvidenceDistricts().then((r) => setDistricts(r.kind === "ok" ? r.data.districts : "error")); }, []);
  return (
    <section aria-labelledby="rk-sa-lookup" className="space-y-2 rounded-2xl border border-rk-line bg-white p-4" data-testid="district-lookup">
      <h2 id="rk-sa-lookup" className="text-[18px] font-extrabold text-rk-forest">{tr("Check any district", "যেকোনো জেলা দেখুন")}</h2>
      <p className="text-[13.5px] text-rk-muted">{tr("See the forecast, the alert decision and the evidence behind them for this day, including districts with no alert.", "এই দিনের পূর্বাভাস, সতর্কতার সিদ্ধান্ত ও তার পেছনের প্রমাণ দেখুন, যেসব জেলায় সতর্কতা নেই সেগুলোও।")}</p>
      {districts === null && <Skeleton className="h-9 w-64 max-w-full" label={tr("Loading districts", "জেলার তালিকা লোড হচ্ছে")} />}
      {districts === "error" && <ErrorState title={tr("The district list could not be loaded.", "জেলার তালিকা লোড করা যায়নি।")} />}
      {Array.isArray(districts) && (
        <label className="block text-[13.5px] font-bold text-rk-forest">
          {tr("District", "জেলা")}
          <select value={pcode} onChange={(e) => setPcode(e.target.value)} className="mt-1 block w-full max-w-xs rounded-xl border border-rk-line bg-white px-3 py-2 text-[14px] font-medium text-rk-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-rk-brand" data-testid="district-lookup-select">
            <option value="">{tr("Choose a district", "একটি জেলা বেছে নিন")}</option>
            {districts.map((d) => <option key={d.pcode} value={d.pcode}>{d.name}{d.forecast_supported ? "" : tr(" (no model forecast)", " (মডেল পূর্বাভাস নেই)")}</option>)}
          </select>
        </label>
      )}
      {pcode && <div className="pt-1"><DistrictEvidence key={`${pcode}|${date}`} pcode={pcode} date={date} bn={bn} /></div>}
    </section>
  );
}

export function StoredAlerts({ bn, onOpenReport, onUseScenario, tabs }: Props) {
  const tr = (en: string, b: string) => (bn ? b : en);
  const num = (v: number | string) => (bn ? toBnNum(String(v)) : String(v));
  const lang = bn ? "bn" : "en";
  const [day, setDay] = useState(() => {
    const q = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("adate") : null;
    return q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : dhakaToday();
  });
  const [list, setList] = useState<Loaded<StoredAlertList> | null>(null);
  const [hist, setHist] = useState<Loaded<AlertHistory> | null>(null);
  const [now] = useState(() => Date.now());
  const shapes = useShapes();
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const load = useCallback((d: string) => {
    setOpen(null);
    setAll(false);
    setList(null);
    setHist(null);
    getStoredAlerts(d).then(setList);
    getAlertHistory(d).then(setHist);
  }, []);
  useEffect(() => load(day), [day, load]);
  // Where to look when a day has nothing stored (dates only, from GET /alerts/latest; nothing on failure).
  const [latest, setLatest] = useState<LatestDays | null>(null);
  useEffect(() => { getLatestDays().then((r) => r.kind === "ok" && setLatest(r.data)); }, []);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (day === dhakaToday()) url.searchParams.delete("adate"); else url.searchParams.set("adate", day);
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  }, [day]);

  const data = list?.kind === "ok" ? list.data : null;
  const state = data ? dayState(data) : null;
  const published = useMemo(() => (data?.alerts ?? []).filter((a) => a.lifecycle?.publishable), [data]);
  const unpublished = useMemo(() => (data?.alerts ?? []).filter((a) => !a.lifecycle?.publishable), [data]);

  const placeName = (d: { pcode: string; name: string }) => (bn ? DISTRICTS_BN[d.pcode] || d.name : d.name);

  /** Shows a district's card, even when it is below the first few. */
  const jump = useCallback((pcode: string) => {
    setAll(true);
    setTimeout(() => document.getElementById(`alert-${pcode}`)?.scrollIntoView({ block: "center" }), 60);
  }, []);
  // A link from a live alert or another page names its district: /alerts#alert-BD6091.
  useEffect(() => {
    const go = () => { const m = /^#alert-(BD\d{4})$/.exec(window.location.hash); if (m && data?.alerts.some((a) => a.district.pcode === m[1])) jump(m[1]); };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, [data, jump]);

  const card = (a: StoredAlert) => {
    const danger = a.level === "alert";
    const lv = LEVELS[levelFromAlert(danger ? "alert" : "watch")];
    const life = a.lifecycle;
    const status = life ? STATUS_WORD[life.status] : null;
    const chance = chanceText(a.probability, bn);
    const assets = a.assets_at_risk?.total?.assets ?? 0;
    // History is loaded separately: when it is not (yet) there, nothing about changes is claimed.
    const events = hist?.kind === "ok" ? hist.data.events.filter((e) => e.alert_id === a.alert_id) : null;
    const last = events && events.length > 0 ? events[events.length - 1] : null;
    const actions = life?.publishable ? ACTIONS[danger ? "danger" : "get_ready"] : null;
    const Icon = danger ? OctagonAlert : TriangleAlert;
    const shown = open === a.alert_id;
    const facts = [
      { Icon: CalendarClock, label: tr("Issued", "প্রকাশ"), value: dhakaTime(a.issued_at, bn) },
      { Icon: RefreshCw, label: tr("Last changed", "সর্বশেষ পরিবর্তন"), id: `alert-updated-${a.district.pcode}`, value: events === null ? (hist === null ? tr("Loading…", "লোড হচ্ছে…") : tr("Not known", "জানা নেই")) : last ? dhakaTime(last.at, bn) : tr("Not since issued", "প্রকাশের পর বদলায়নি") },
      { Icon: Layers, label: tr("Registered places", "নিবন্ধিত স্থান"), value: num(assets) },
    ];
    return (
      <li key={a.alert_id} id={`alert-${a.district.pcode}`} data-testid={`alert-card-${a.district.pcode}`} className="scroll-mt-24 overflow-hidden rounded-2xl border bg-white shadow-[0_4px_18px_rgb(23_61_50/0.06)]" style={{ borderColor: `${lv.color}55`, borderLeft: `7px solid ${lv.color}` }}>
        <div className="relative grid gap-x-5 gap-y-3 p-4 sm:p-5 md:grid-cols-[172px_minmax(0,1fr)_112px_150px] md:items-center" style={{ background: `linear-gradient(100deg, ${lv.soft} 0%, ${lv.soft}99 55%, ${lv.soft} 100%)` }}>
          <RiverScene color={lv.color} className="pointer-events-none absolute bottom-0 right-0 hidden h-full w-[330px] opacity-55 [mask-image:linear-gradient(90deg,transparent_18%,#000_70%)] md:block" />
          <div className="relative">
            <p className="flex items-center gap-2.5">
              <Icon className="h-8 w-8" style={{ color: lv.color }} aria-hidden="true" />
              <span className="rounded-full px-3.5 py-1 text-[15px] font-extrabold" style={{ background: lv.color, color: lv.on }}>{levelName(a.level)[lang]}</span>
            </p>
            <h3 className="mt-1.5 text-[23px] font-extrabold leading-tight text-rk-forest">{placeName(a.district)}</h3>
            <p className="text-[13.5px] text-rk-ink">{tr("For ", "তারিখ: ")}{formatDay(a.target_date, lang)}</p>
            {status && <p className="mt-1.5"><span className="inline-block rounded-full border bg-white/80 px-2.5 py-0.5 text-[12.5px] font-bold" style={{ borderColor: `${lv.color}66`, color: lv.ink }}>{status[lang]}</span></p>}
          </div>
          <div className="relative min-w-0 md:border-l md:pl-5" style={{ borderColor: `${lv.color}44` }}>
            {chance && (
              <p className="flex items-center gap-3">
                <strong className="shrink-0 text-[38px] font-extrabold leading-none tabular-nums" style={{ color: lv.ink }}>{chance}</strong>
                <span className="text-[14px] leading-snug text-rk-ink">{tr("chance that a satellite sees unusual flooding in this district", "এই জেলায় স্যাটেলাইটে অস্বাভাবিক বন্যা দেখা যাওয়ার সম্ভাবনা")}</span>
              </p>
            )}
            <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-[12.5px]">
              {facts.map((f) => <div key={f.label} className="flex items-center gap-2"><f.Icon className="h-4 w-4 shrink-0 text-rk-forest" aria-hidden="true" /><span><dt className="text-rk-muted">{f.label}</dt><dd className="font-bold text-rk-forest" data-testid={f.id}>{f.value}</dd></span></div>)}
            </dl>
          </div>
          <div className="relative hidden justify-center md:flex">{shapes && <OneDistrictMap shapes={shapes} pcode={a.district.pcode} color={lv.color} className="h-[132px] w-auto" />}</div>
          <div className="relative md:self-end md:justify-self-end">
            <button type="button" aria-expanded={shown} aria-controls={`alert-more-${a.district.pcode}`} data-testid={`alert-open-${a.district.pcode}`} onClick={() => setOpen(shown ? null : a.alert_id)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-full bg-rk-forest px-5 text-[14.5px] font-bold text-white shadow-md hover:bg-[#0F2D24] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rk-brand">
              {shown ? tr("Hide details", "লুকান") : tr("View details", "বিস্তারিত")}
              {shown ? <ChevronDown className="h-4 w-4 rotate-180" aria-hidden="true" /> : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
              <span className="sr-only">: {placeName(a.district)}</span>
            </button>
          </div>
        </div>
        {shown && (
          <div id={`alert-more-${a.district.pcode}`} className="space-y-3 border-t border-rk-line p-4 text-[14px] text-rk-ink sm:p-5">
            <div className="flex flex-wrap gap-1.5" data-testid={`alert-basis-${a.district.pcode}`}>
              <span className="rounded-full bg-rk-secondary px-2.5 py-0.5 text-[12.5px] font-bold text-rk-forest">{tr("Forecast, not an observation", "পূর্বাভাস, পর্যবেক্ষণ নয়")}</span>
              <span className="rounded-full bg-rk-secondary px-2.5 py-0.5 text-[12.5px] font-bold text-rk-forest">{tr("Model estimate, district-wide", "মডেলের অনুমান, পুরো জেলার")}</span>
              {last && last.change !== "resolved" && <span className={`rounded-full px-2.5 py-0.5 text-[12.5px] font-bold ${last.change === "de_escalated" ? "bg-rk-secondary text-rk-forest" : "bg-rk-warning-soft text-rk-warning"}`} data-testid={`alert-change-${a.district.pcode}`}>{EVENT_WORD[last.change][lang]} · {dhakaTime(last.at, bn)}</span>}
            </div>
            {life && !life.publishable && <ul className="space-y-1">{life.reasons.map((r) => <li key={r} className="flex gap-1.5 font-semibold text-rk-clay-text"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{reasonText(r, bn)}</li>)}</ul>}
            {life?.caveats.map((c) => <p key={c} className="text-rk-muted">{CAVEAT[c]?.[lang] ?? c}</p>)}
            {actions && (
              <div data-testid={`alert-actions-${a.district.pcode}`}>
                <p className="font-bold text-rk-forest">{tr("What you can do", "আপনি কী করতে পারেন")}</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">{actions.map((x) => <li key={x.en}>{x[lang]}</li>)}</ul>
              </div>
            )}
            <p data-testid={`alert-why-${a.district.pcode}`}>
              <span className="font-bold text-rk-forest">{tr("Why it matters: ", "কেন গুরুত্বপূর্ণ: ")}</span>
              {assets > 0
                ? tr(`${assets} registered ${assets === 1 ? "place is" : "places are"} in this district (shelters, clinics, schools and similar). The estimate is for the whole district, not for a house or road.`, `এই জেলায় ${num(assets)}টি নিবন্ধিত স্থান আছে (আশ্রয়কেন্দ্র, ক্লিনিক, স্কুল ইত্যাদি)। অনুমান পুরো জেলার জন্য, কোনো বাড়ি বা রাস্তার জন্য নয়।`)
                : tr("No registered place in this district is listed here. That does not mean none exist. The estimate is for the whole district, not for a house or road.", "এই জেলার কোনো নিবন্ধিত স্থান এখানে নেই। এর মানে এই নয় যে কিছু নেই। অনুমান পুরো জেলার জন্য, কোনো বাড়ি বা রাস্তার জন্য নয়।")}
            </p>
            <p className="text-[12.5px] text-rk-muted">{tr(`${a.district.division} Division`, `${DIVISIONS_BN[a.district.division] || a.district.division} বিভাগ`)} · {tr("valid all day, Bangladesh time", "সারা দিনের জন্য, বাংলাদেশ সময়")} · {a.source} · {a.model_version}</p>
            <button type="button" onClick={() => onOpenReport(a.district.pcode, a.district.name)} className="font-bold text-rk-brand-strong underline underline-offset-4">{tr("Open district report", "জেলার প্রতিবেদন খুলুন")}</button>
            <EvidenceDisclosure pcode={a.district.pcode} date={a.target_date} bn={bn} />
          </div>
        )}
      </li>
    );
  };

  const stale = data && isStale(data, now);

  return (
    <div className="space-y-4" data-testid="stored-alerts">
      <div className="flex flex-wrap items-center gap-3">
        {tabs}
        <p className="order-last flex w-full items-start gap-2 rounded-2xl border border-[#CFE3D5] bg-[#EDF6F0] px-4 py-2.5 text-[13.5px] font-semibold text-rk-forest lg:order-none lg:w-auto lg:items-center lg:rounded-full">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-rk-brand lg:mt-0" aria-hidden="true" />
          <span>{NOT_OFFICIAL[lang]} <a href="#about-alerts" className="ml-2 whitespace-nowrap font-bold text-rk-brand-strong hover:underline">{tr("Learn more", "আরও জানুন")} →</a></span>
        </p>
        <div className="inline-flex items-center gap-1 rounded-full border border-rk-line bg-white px-2 py-1 shadow-xs lg:ml-auto" role="group" aria-label={tr("Forecast day", "পূর্বাভাসের দিন")}>
          <button type="button" className="grid h-10 w-10 place-items-center rounded-full text-rk-forest hover:bg-rk-secondary" onClick={() => setDay(addDays(day, -1))} aria-label={tr("Previous day", "আগের দিন")}><ChevronLeft className="h-5 w-5" /></button>
          <label className="inline-flex items-center gap-2 px-1 text-[14px] font-bold text-rk-forest">
            <span className="sr-only">{tr("Day", "দিন")}</span>
            <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="bg-transparent text-[14px] font-bold text-rk-forest [&::-webkit-calendar-picker-indicator]:opacity-60" />
          </label>
          <button type="button" className="grid h-10 w-10 place-items-center rounded-full text-rk-forest hover:bg-rk-secondary" onClick={() => setDay(addDays(day, 1))} aria-label={tr("Next day", "পরের দিন")}><ChevronRight className="h-5 w-5" /></button>
        </div>
      </div>

      <LiveStrip bn={bn} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_272px]">
      <div className="min-w-0 space-y-4">
      {list === null && <div className="space-y-3" aria-busy="true"><Skeleton className="h-6 w-64" label={tr("Loading alerts", "সতর্কবার্তা লোড হচ্ছে")} /><Skeleton className="h-32 w-full" /><Skeleton className="h-32 w-full" /></div>}

      {list?.kind === "error" && (
        <ErrorState title={tr("Alerts could not be loaded.", "সতর্কবার্তা লোড করা যায়নি।")} onRetry={() => load(day)} retryLabel={tr("Try again", "আবার চেষ্টা করুন")}>
          {tr("This does not mean there is no risk, and no saved or simulated data is shown in its place. In danger call 999.", "এর মানে ঝুঁকি নেই তা নয়, আর এর বদলে কোনো সংরক্ষিত বা সিমুলেটেড তথ্য দেখানো হচ্ছে না। বিপদে ৯৯৯ নম্বরে ফোন করুন।")}
        </ErrorState>
      )}

      {list?.kind === "none" && (
        <EmptyState
          title={tr(`No forecast is stored for ${formatDay(day, lang)}.`, `${formatDay(day, lang)} তারিখের কোনো পূর্বাভাস সংরক্ষিত নেই।`)}
          action={
            <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {latest?.latest_day_with_alerts && latest.latest_day_with_alerts !== day && (
                <button type="button" data-testid="latest-alert-day" onClick={() => setDay(latest.latest_day_with_alerts!)} className="inline-flex min-h-[40px] items-center rounded-xl bg-rk-brand px-3 font-bold text-white hover:bg-rk-brand-strong">
                  {tr(`Show the latest day with real warnings (${formatDay(latest.latest_day_with_alerts, lang)})`, `আসল সতর্কতা থাকা সর্বশেষ দিন দেখুন (${formatDay(latest.latest_day_with_alerts, lang)})`)}
                </button>
              )}
              <button type="button" onClick={onUseScenario} className="font-bold text-rk-brand-strong underline">{tr("View the simulated scenario instead (not real conditions)", "এর বদলে সিমুলেটেড পরিস্থিতি দেখুন (বাস্তব অবস্থা নয়)")}</button>
            </span>
          }
        >
          {tr("That is missing information, not low risk. Try another day, or follow official warnings.", "এটি তথ্যের অভাব, কম ঝুঁকি নয়। অন্য দিন দেখুন, অথবা সরকারি সতর্কতা অনুসরণ করুন।")}
        </EmptyState>
      )}

      {data && state && (
        <>
          {state.kind === "withheld_day" && (
            <div role="note" className="flex gap-2 rounded-2xl border border-rk-warning-accent bg-rk-warning-soft px-4 py-3 text-[14px] text-rk-ink">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rk-warning" aria-hidden="true" />
              <p><strong className="font-bold text-rk-forest">{NOT_PUBLISHED_SEASON[lang]}</strong> {tr("The model was tested on April to November only, so its output for this day is shown for information and is not published as a warning.", "মডেল শুধু এপ্রিল থেকে নভেম্বরের ওপর পরীক্ষিত, তাই এই দিনের ফল তথ্য হিসেবে দেখানো হচ্ছে, সতর্কতা হিসেবে প্রকাশ করা হচ্ছে না।")}</p>
            </div>
          )}
          {state.kind === "past_day" && <p role="note" className="rounded-2xl border border-rk-line bg-rk-page px-4 py-3 text-[14px] text-rk-ink">{tr("This day is over. These forecasts are shown as a record, not as current alerts.", "এই দিনটি শেষ। এই পূর্বাভাস রেকর্ড হিসেবে দেখানো হচ্ছে, চলমান সতর্কতা হিসেবে নয়।")}</p>}
          {stale && <p role="note" className="rounded-2xl border border-rk-warning-accent bg-rk-warning-soft px-4 py-3 text-[14px] text-rk-ink">{tr(`These forecasts were issued ${hoursSince(data.issued_at, now)} hours ago and may be out of date.`, `এই পূর্বাভাস ${num(hoursSince(data.issued_at, now) ?? 0)} ঘণ্টা আগে প্রকাশিত, তাই পুরোনো হতে পারে।`)}</p>}

          {data.count === 0 ? (
            <EmptyState title={tr("No district reached Get ready in this forecast.", "এই পূর্বাভাসে কোনো জেলা “প্রস্তুত থাকুন” স্তরে পৌঁছায়নি।")}>
              {tr(`The model covers ${data.districts_predicted} of 64 districts. The other ${64 - data.districts_predicted} are not covered, and that is not the same as low risk.`, `মডেল ৬৪টির মধ্যে ${num(data.districts_predicted)}টি জেলা কভার করে। বাকি ${num(64 - data.districts_predicted)}টি কভার করে না, এবং তার মানে কম ঝুঁকি নয়।`)}
            </EmptyState>
          ) : null}

          {[
            { id: "pub", rows: published, before: 0, title: tr(`Active alerts (${published.length})`, `চলমান সতর্কবার্তা (${num(published.length)})`) },
            { id: "unpub", rows: unpublished, before: published.length, title: state.kind === "past_day" ? tr(`Forecast for that day (${unpublished.length})`, `সেদিনের পূর্বাভাস (${num(unpublished.length)})`) : tr(`Not published (${unpublished.length})`, `প্রকাশিত নয় (${num(unpublished.length)})`) },
          ].map((g) => {
            const rows = all ? g.rows : g.rows.slice(0, Math.max(0, FIRST - g.before));
            if (g.rows.length === 0 || rows.length === 0) return null;
            return (
              <section key={g.id} aria-labelledby={`rk-sa-${g.id}`}>
                <h2 id={`rk-sa-${g.id}`} className="mb-2 text-[17px] font-extrabold text-rk-forest">{g.title}</h2>
                <ul className="space-y-3.5">{rows.map(card)}</ul>
              </section>
            );
          })}
          {data.count > FIRST && (
            <button type="button" onClick={() => setAll(!all)} aria-expanded={all} data-testid="alerts-more" className="flex min-h-[52px] w-full items-center gap-3 rounded-2xl border border-rk-line bg-white px-5 text-left text-[15px] font-bold text-rk-forest shadow-xs hover:bg-rk-page">
              <ChevronDown className={`h-5 w-5 ${all ? "rotate-180" : ""}`} aria-hidden="true" />{all ? tr("Show fewer", "কম দেখুন") : tr("View all alerts", "সব সতর্কতা দেখুন")}
              <span className="ml-auto text-[13px] font-medium text-rk-muted">{tr(`Showing ${all ? data.count : FIRST} of ${data.count}`, `${num(data.count)}টির মধ্যে ${num(all ? data.count : FIRST)}টি`)}</span>
            </button>
          )}
          <p className="text-[12.5px] text-rk-muted">{tr("Issued", "প্রকাশ")} {data.issued_at ? dhakaTime(data.issued_at, bn) : "—"} · {tr("data up to", "তথ্য")} {data.data_through ? formatDay(data.data_through, lang) : "—"}{bn ? " পর্যন্ত" : ""} · {tr("model", "মডেল")} <span className="break-all">{data.model_version}</span></p>
        </>
      )}

      <RainWatch bn={bn} />

      {(list?.kind === "ok" || list?.kind === "none") && <DistrictLookup date={day} bn={bn} />}

      {list?.kind === "ok" && (
        <details className="rounded-2xl border border-rk-line bg-white" data-testid="alert-history">
          <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-[15px] font-bold text-rk-forest focus-visible:outline focus-visible:outline-2 focus-visible:outline-rk-brand"><History className="h-4 w-4" aria-hidden="true" />{tr("How these alerts changed", "এই সতর্কবার্তা কীভাবে বদলেছে")}</summary>
          <div className="px-4 pb-4">
            {hist === null && <Skeleton className="h-10 w-full" label={tr("Loading history", "ইতিহাস লোড হচ্ছে")} />}
            {hist?.kind === "error" && <ErrorState title={tr("The history could not be loaded.", "ইতিহাস লোড করা যায়নি।")} />}
            {hist?.kind === "none" && <EmptyState title={tr("No history is stored for this day.", "এই দিনের কোনো ইতিহাস সংরক্ষিত নেই।")} />}
            {hist?.kind === "ok" && hist.data.events.length === 0 && (
              <EmptyState title={tr("No changes recorded.", "কোনো পরিবর্তন নথিভুক্ত নেই।")}>
                {hist.data.predictions_stored ? tr("The forecasts for this day have not changed level since they were first issued.", "এই দিনের পূর্বাভাসের স্তর প্রথম প্রকাশের পর বদলায়নি।") : tr("No forecast was stored for this day.", "এই দিনের কোনো পূর্বাভাস সংরক্ষিত ছিল না।")}
              </EmptyState>
            )}
            {hist?.kind === "ok" && hist.data.events.length > 0 && (
              <ol className="space-y-2">
                {hist.data.events.map((e) => (
                  <li key={`${e.alert_id}|${e.at}|${e.change}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-l-4 border-rk-brand/70 pl-3 text-[13.5px]">
                    <span className="font-bold text-rk-forest">{EVENT_WORD[e.change][lang]}</span>
                    <span className="text-rk-ink">{eventSentence(e, bn)}</span>
                    <time dateTime={e.at} className="text-rk-muted">{dhakaTime(e.at, bn)}</time>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </details>
      )}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start" aria-label={tr("Summary", "সারসংক্ষেপ")}>
        {data && (() => {
          const danger = data.alerts.filter((a) => a.level === "alert").length;
          const ready = data.alerts.length - danger;
          const note = state?.kind === "past_day" ? tr("forecast that day", "সেদিনের পূর্বাভাস") : state?.kind === "withheld_day" ? tr("not published", "প্রকাশিত নয়") : tr("active right now", "এখন চলমান");
          const tiles = [
            { key: "danger", n: danger, note, Icon: OctagonAlert, lv: LEVELS.danger, word: tr("Danger", "বিপদ") },
            { key: "ready", n: ready, note, Icon: TriangleAlert, lv: LEVELS.get_ready, word: tr("Get ready", "প্রস্তুত থাকুন") },
            { key: "low", n: Math.max(0, data.districts_predicted - data.alerts.length), note: tr("districts", "জেলা"), Icon: CircleCheck, lv: LEVELS.low, word: tr("Low risk", "কম ঝুঁকি") },
            { key: "none", n: 64 - data.districts_predicted, note: tr("not covered, not the same as low", "কভার নেই, মানে কম ঝুঁকি নয়"), Icon: CircleSlash, lv: LEVELS.no_data, word: tr("No data", "তথ্য নেই") },
          ];
          return (
            <section aria-labelledby="rk-sa-sum" data-testid="alerts-glance" className="overflow-hidden rounded-2xl border border-rk-line bg-white shadow-[0_4px_18px_rgb(23_61_50/0.05)]">
              <h2 id="rk-sa-sum" className="flex items-center gap-2 bg-[#DCEFE2] px-4 py-3 text-[17px] font-extrabold text-rk-forest"><BarChart3 className="h-5 w-5 text-rk-brand" aria-hidden="true" />{tr("Alert summary", "এক নজরে")}</h2>
              <ul className="grid grid-cols-2 lg:grid-cols-1">
                {tiles.map(({ key, n, note: t, Icon, lv, word }) => (
                  <li key={key} data-testid={`glance-${key}`} className="flex items-center gap-3.5 border-t border-white px-4 py-3" style={{ background: lv.soft }}>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl" style={{ background: lv.color, color: lv.on }}><Icon className="h-5 w-5" aria-hidden="true" /></span>
                    <span><span className="block text-[13.5px] font-bold" style={{ color: lv.ink }}>{word}</span><span className="block text-[26px] font-extrabold leading-none text-rk-forest">{num(n)}</span><span className="block text-[12px] text-rk-ink">{t}</span></span>
                  </li>
                ))}
              </ul>
              {data.alerts.length > 0 && (
                <div className="border-t border-rk-line p-3">
                  <p className="text-[12.5px] font-bold text-rk-muted">{tr("Go to a district", "জেলায় যান")}</p>
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {[...published, ...unpublished].map((a) => {
                      const lv = LEVELS[a.level === "alert" ? "danger" : "get_ready"];
                      return <li key={a.alert_id}><a href={`#alert-${a.district.pcode}`} onClick={(e) => { e.preventDefault(); jump(a.district.pcode); }} className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-bold" style={{ background: lv.soft, color: lv.ink }}><span className="h-2 w-2 rounded-full" style={{ background: lv.color }} aria-hidden="true" />{placeName(a.district)}<span className="sr-only">{` (${levelName(a.level)[lang]})`}</span></a></li>;
                    })}
                  </ul>
                </div>
              )}
            </section>
          );
        })()}
        <section id="about-alerts" className="scroll-mt-24 rounded-2xl border border-rk-line bg-white p-4 text-[13.5px] leading-relaxed text-rk-ink">
          <h2 className="flex items-center gap-2 text-[16px] font-extrabold text-rk-forest"><Info className="h-5 w-5 text-rk-brand" aria-hidden="true" />{tr("About alerts", "সতর্কতা সম্পর্কে")}</h2>
          <p className="mt-2">{tr("The flood model runs once a day from rain, river and satellite data. River gauges and the rain forecast are checked in between.", "বৃষ্টি, নদী ও স্যাটেলাইট তথ্য থেকে বন্যা মডেল দিনে একবার চলে। এর মাঝে নদীর পানি ও বৃষ্টির পূর্বাভাস দেখা হয়।")}</p>
          <p className="mt-2">{tr("For official warnings follow FFWC (call 1090) and local announcements. In danger call 999.", "সরকারি সতর্কতার জন্য এফএফডব্লিউসি (১০৯০) ও স্থানীয় ঘোষণা অনুসরণ করুন। বিপদে ৯৯৯।")}</p>
          <a href="/intelligence" className="mt-2 inline-block font-bold text-rk-brand-strong hover:underline">{tr("How well it works", "এটি কতটা ভালো কাজ করে")} →</a>
        </section>
      </aside>
      </div>
    </div>
  );
}
