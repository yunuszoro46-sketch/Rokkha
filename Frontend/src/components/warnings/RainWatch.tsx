"use client";

// The next 5 days: which districts the rain forecast says to keep an eye on. Not a flood level, and no percentage.

import React, { useEffect, useMemo, useState } from "react";
import { CloudRain, CloudSun } from "lucide-react";
import { getCountryWatch, type CountryWatch } from "@/services/outlook";
import type { Loaded } from "@/services/alerts";
import { WATCH, WATCH_RECORD, flagged, watchSentence } from "@/lib/watchText";
import { DISTRICTS_BN, toBnNum } from "@/lib/translations";
import { formatDay } from "@/lib/dates";
import { ErrorState, Skeleton } from "../rk/States";
import { VIEW_BOX, useShapes } from "./DistrictMiniMap";

const SHOWN = 6;

export function RainWatch({ bn }: { bn: boolean }) {
  const tr = (en: string, b: string) => (bn ? b : en);
  const lang = bn ? "bn" : "en";
  const [data, setData] = useState<Loaded<CountryWatch> | null>(null);
  const [all, setAll] = useState(false);
  const shapes = useShapes();
  const load = () => { setData(null); getCountryWatch().then(setData); };
  useEffect(load, []);
  const watch = data?.kind === "ok" ? data.data : null;
  const levels = useMemo(() => new Map((watch?.districts ?? []).map((d) => [d.pcode, d.level])), [watch]);
  const list = useMemo(() => flagged(watch?.districts ?? []), [watch]);
  const span = watch?.districts.find((d) => d.from && d.to);
  const unknown = watch?.counts?.unknown ?? 0;

  return (
    <section id="rain-watch" aria-labelledby="rk-rain-watch" data-testid="rain-watch" className="scroll-mt-24 overflow-hidden rounded-2xl border border-rk-line bg-white">
      <div className="grid gap-5 p-4 sm:grid-cols-[150px_minmax(0,1fr)] sm:p-5">
        <div className="hidden sm:block">
          {shapes && watch ? (
            <svg viewBox={VIEW_BOX} className="mx-auto h-[190px] w-auto" role="img" aria-label={tr("Districts by 5-day rain watch", "৫ দিনের বৃষ্টির নজরদারি, জেলা অনুযায়ী")}>
              {shapes.map((s) => <path key={s.pcode} d={s.d} fill={WATCH[levels.get(s.pcode) ?? "unknown"].color} stroke="#fff" strokeWidth={4} strokeLinejoin="round"><title>{bn ? DISTRICTS_BN[s.pcode] || s.name : s.name}</title></path>)}
            </svg>
          ) : <Skeleton className="h-[190px] w-full" />}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h2 id="rk-rain-watch" className="text-[20px] font-extrabold text-rk-forest">{tr("Rain watch, next 5 days", "বৃষ্টির দিকে নজর, সামনের ৫ দিন")}</h2>
            {span && <p className="text-[13px] font-semibold text-rk-muted">{formatDay(span.from!, lang)} – {formatDay(span.to!, lang)}</p>}
          </div>
          {data === null && <Skeleton className="mt-3 h-24 w-full" label={tr("Loading the rain forecast", "বৃষ্টির পূর্বাভাস লোড হচ্ছে")} />}
          {data && !watch && <div className="mt-3"><ErrorState title={tr("The rain forecast could not be loaded.", "বৃষ্টির পূর্বাভাস লোড করা যায়নি।")} onRetry={load} retryLabel={tr("Try again", "আবার চেষ্টা করুন")}>{tr("This does not mean it will stay dry.", "এর মানে বৃষ্টি হবে না, তা নয়।")}</ErrorState></div>}
          {watch && list.length === 0 && (
            <p className="mt-3 flex items-center gap-3 rounded-xl p-4 text-[15px] font-bold text-rk-forest" style={{ background: WATCH.none.soft }}>
              <CloudSun className="h-7 w-7 shrink-0 text-rk-brand" aria-hidden="true" />
              {unknown > 0
                ? tr(`No heavy rain in the districts we have a forecast for. ${unknown} have none.`, `যেসব জেলার পূর্বাভাস আছে সেখানে ভারী বৃষ্টি নেই। ${toBnNum(unknown)}টির পূর্বাভাস নেই।`)
                : tr("No heavy rain expected in any district.", "কোনো জেলায় ভারী বৃষ্টির পূর্বাভাস নেই।")}
            </p>
          )}
          {list.length > 0 && (
            <>
              <ul className="mt-3 grid gap-2 lg:grid-cols-2">
                {(all ? list : list.slice(0, SHOWN)).map((d) => (
                  <li key={d.pcode} className="flex gap-3 rounded-xl p-3" style={{ background: WATCH[d.level].soft, borderLeft: `5px solid ${WATCH[d.level].color}` }}>
                    <CloudRain className="mt-0.5 h-5 w-5 shrink-0" style={{ color: WATCH[d.level].ink }} aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[15px] font-extrabold text-rk-forest">{bn ? DISTRICTS_BN[d.pcode] || d.name : d.name} <span className="ml-1 text-[12.5px] font-bold" style={{ color: WATCH[d.level].ink }}>{WATCH[d.level][lang]}</span></p>
                      <p className="text-[13px] leading-snug text-rk-ink">{watchSentence(d, bn)}</p>
                    </div>
                  </li>
                ))}
              </ul>
              {list.length > SHOWN && <button type="button" onClick={() => setAll(!all)} className="mt-2 min-h-10 text-[13.5px] font-bold text-rk-brand-strong underline underline-offset-4">{all ? tr("Show fewer", "কম দেখুন") : tr(`Show all ${list.length} districts`, `সব ${toBnNum(list.length)}টি জেলা দেখুন`)}</button>}
            </>
          )}
          {watch && (
            <>
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] font-semibold text-rk-ink">
                {(["stay_alert", "watch", "none", ...(unknown ? ["unknown" as const] : [])] as const).map((l) => <li key={l} className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded" style={{ background: WATCH[l].color }} aria-hidden="true" />{WATCH[l][lang]}</li>)}
              </ul>
              <details className="mt-2 text-[13px] text-rk-ink">
                <summary className="inline-flex min-h-9 cursor-pointer items-center font-bold text-rk-brand-strong underline underline-offset-4">{tr("What this means", "এর মানে কী")}</summary>
                <p className="mt-1 max-w-3xl leading-relaxed">{tr("Keep watch: a day with 44 mm of rain or more, or 100 mm in 5 days. Stay alert: 150 mm or more in 5 days. This is a rain forecast, not a flood level.", "নজর রাখুন: এক দিনে ৪৪ মিমি বা বেশি, অথবা ৫ দিনে ১০০ মিমি বৃষ্টি। সতর্ক থাকুন: ৫ দিনে ১৫০ মিমি বা বেশি। এটি বৃষ্টির পূর্বাভাস, বন্যার মাত্রা নয়।")} {WATCH_RECORD[lang]}</p>
                <p className="mt-1 text-[12px] text-rk-muted">{tr("Source: Open-Meteo rain forecast; GloFAS river flow (Copernicus).", "সূত্র: Open-Meteo বৃষ্টির পূর্বাভাস; GloFAS নদীর প্রবাহ (Copernicus)।")}{watch.stale && ` ${tr("Showing the last forecast we received.", "সর্বশেষ পাওয়া পূর্বাভাস দেখানো হচ্ছে।")}`}</p>
              </details>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
