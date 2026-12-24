"use client";

// The coming days for one district: forecast rain per day and the river-flow outlook, live from GET /outlook.
// These are weather and river forecasts, never a flood probability (the flood model is validated for the day it is
// issued only), and the panel says so. A part that is unavailable says so on its own; nothing is shown as zero.

import React, { useMemo, useState } from "react";
import { CloudRain, Waves, AlertTriangle, TrendingUp, TrendingDown, MoveRight } from "lucide-react";
import type { DistrictOutlook, RiverDay } from "@/services/outlook";
import { toBnNum } from "@/lib/translations";

const HEAVY = 44;

function dayLabel(iso: string, bn: boolean) {
  const d = new Date(`${iso}T00:00:00Z`);
  const s = d.toLocaleDateString(bn ? "bn-BD" : "en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  return bn ? toBnNum(s) : s;
}
const n = (v: number, bn: boolean, digits = 0) => {
  const s = v.toLocaleString("en-GB", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
  return bn ? toBnNum(s) : s;
};

function RiverChart({ days, bn, peakDate }: { days: RiverDay[]; bn: boolean; peakDate?: string }) {
  const W = 640, H = 170, L = 52, R = 12, T = 16, B = 26;
  const mid = (d: RiverDay) => d.median ?? d.flow;
  const vals = days.flatMap((d) => [d.min, d.max, mid(d)]).filter((v): v is number => v != null);
  if (vals.length < 2) return null;
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.1 || hi * 0.1 || 1;
  const y0 = Math.max(0, lo - pad), y1 = hi + pad;
  const x = (i: number) => L + (i / Math.max(1, days.length - 1)) * (W - L - R);
  const y = (v: number) => T + (H - T - B) * (1 - (v - y0) / (y1 - y0));
  const band = (a: keyof RiverDay, b: keyof RiverDay) => {
    const pts = days.map((d, i) => ({ i, a: d[a] as number | null, b: d[b] as number | null })).filter((p) => p.a != null && p.b != null);
    if (pts.length < 2) return null;
    return `M${pts.map((p) => `${x(p.i)},${y(p.a!)}`).join(" L")} L${[...pts].reverse().map((p) => `${x(p.i)},${y(p.b!)}`).join(" L")} Z`;
  };
  const line = days.map((d, i) => ({ i, v: mid(d) })).filter((p) => p.v != null);
  const todayIdx = days.findIndex((d) => d.forecast);
  const peakIdx = peakDate ? days.findIndex((d) => d.date === peakDate) : -1;
  const ticks = [y0, (y0 + y1) / 2, y1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={bn ? "নদী-প্রবাহের পূর্বাভাস" : "River flow outlook"}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--rk-line)" />
          <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="12" fill="var(--rk-muted)">{n(t, bn)}</text>
        </g>
      ))}
      {band("min", "max") && <path d={band("min", "max")!} fill="var(--rk-river)" opacity="0.15" />}
      {band("p25", "p75") && <path d={band("p25", "p75")!} fill="var(--rk-river)" opacity="0.3" />}
      {todayIdx > 0 && <line x1={x(todayIdx)} x2={x(todayIdx)} y1={T} y2={H - B} stroke="var(--rk-muted)" strokeDasharray="4 4" />}
      {todayIdx > 0 && <text x={x(todayIdx) + 4} y={T + 10} fontSize="12" fill="var(--rk-muted)">{bn ? "আজ" : "Today"}</text>}
      <path d={`M${line.map((p) => `${x(p.i)},${y(p.v!)}`).join(" L")}`} fill="none" stroke="var(--rk-river-text)" strokeWidth="2.5" strokeLinejoin="round" />
      {peakIdx >= 0 && mid(days[peakIdx]) != null && <circle cx={x(peakIdx)} cy={y(mid(days[peakIdx])!)} r="4.5" fill="var(--rk-river-text)" stroke="#fff" strokeWidth="1.5" />}
      <text x={L} y={H - 6} fontSize="12" fill="var(--rk-muted)">{dayLabel(days[0].date, bn)}</text>
      <text x={W - R} y={H - 6} fontSize="12" textAnchor="end" fill="var(--rk-muted)">{dayLabel(days[days.length - 1].date, bn)}</text>
    </svg>
  );
}

export function OutlookPanel({ data, bn }: { data: DistrictOutlook; bn: boolean }) {
  const tr = (en: string, b: string) => (bn ? b : en);
  const [span, setSpan] = useState<5 | 15>(5);
  const rain = data.rain;
  const river = data.river;
  const rainDays = (rain.days ?? []).slice(0, span);
  const rainTotal = span === 5 ? rain.total_5d : rain.total_15d;
  const heavy = span === 5 ? rain.heavy_days_5d ?? [] : rain.heavy_days_15d ?? [];
  const incompleteRain = (rain.missing_days ?? 0) > 0;
  const riverDays = useMemo(() => {
    const all = river.days ?? [];
    const first = all.findIndex((d) => d.forecast);
    if (first < 0) return [];
    return all.slice(Math.max(0, first - 7), first + span);
  }, [river.days, span]);
  const peakInSpan = useMemo(() => {
    const ahead = riverDays.filter((d) => d.forecast && (d.median ?? d.flow) != null);
    return ahead.length ? ahead.reduce((a, b) => ((b.median ?? b.flow)! > (a.median ?? a.flow)! ? b : a)) : null;
  }, [riverDays]);
  const trendIn = useMemo(() => {
    const ahead = riverDays.filter((d) => d.forecast && (d.median ?? d.flow) != null);
    if (ahead.length < 2) return null;
    const a = (ahead[0].median ?? ahead[0].flow)!, b = (ahead[ahead.length - 1].median ?? ahead[ahead.length - 1].flow)!;
    return b > a * 1.1 ? "rising" : b < a * 0.9 ? "falling" : "steady";
  }, [riverDays]);
  // How much the forecast runs disagree in this period, as a share of the middle value.
  const spread = useMemo(() => Math.max(0, ...riverDays.filter((d) => d.forecast && d.min != null && d.max != null && (d.median ?? d.flow))
    .map((d) => (d.max! - d.min!) / (d.median ?? d.flow)!)), [riverDays]);
  const TrendIcon = trendIn === "rising" ? TrendingUp : trendIn === "falling" ? TrendingDown : MoveRight;

  return (
    <section aria-labelledby="cs-outlook" className="rounded-2xl border border-rk-line bg-white p-4" data-testid="cs-outlook">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="cs-outlook" className="text-[17px] font-extrabold text-rk-forest">{tr("The coming days", "সামনের দিনগুলো")}</h2>
        <div role="group" aria-label={tr("Outlook length", "পূর্বাভাসের সময়সীমা")} className="inline-flex rounded-xl border border-rk-line bg-rk-page p-1">
          {([5, 15] as const).map((s) => (
            <button key={s} type="button" aria-pressed={span === s} onClick={() => setSpan(s)} data-testid={`cs-outlook-${s}`}
              className={`min-h-[40px] rounded-lg px-4 text-[14px] font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-rk-brand ${span === s ? "bg-rk-brand text-white" : "text-rk-forest hover:bg-white"}`}>
              {s === 5 ? tr("Next 5 days", "পরের ৫ দিন") : tr("Next 15 days", "পরের ১৫ দিন")}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-[13px] text-rk-muted">{tr("Live weather and river forecasts. They are not a flood probability: Rokkha's flood model is checked for the day it is issued only.", "সরাসরি আবহাওয়া ও নদীর পূর্বাভাস। এগুলো বন্যার সম্ভাবনা নয়: রক্ষার বন্যা-মডেল কেবল প্রকাশের দিনের জন্য যাচাই করা।")}</p>

      {/* Rain */}
      <div className="mt-4">
        <h3 className="flex items-center gap-2 text-[15px] font-bold text-rk-forest"><CloudRain className="h-5 w-5 text-rk-river-text" aria-hidden="true" />{tr("Forecast rain", "বৃষ্টির পূর্বাভাস")}</h3>
        {rain.status !== "available" ? (
          <p className="mt-2 rounded-xl bg-rk-secondary px-3 py-2 text-[14px] text-rk-ink" data-testid="cs-rain-unavailable">{tr("The rain forecast could not be loaded right now. This is not the same as no rain.", "এই মুহূর্তে বৃষ্টির পূর্বাভাস পাওয়া যায়নি। এর মানে বৃষ্টি নেই, তা নয়।")}</p>
        ) : (
          <>
            <p className="mt-1 text-[14px] text-rk-ink" data-testid="cs-rain-summary">
              {rainTotal != null && <strong className="text-rk-forest">{tr(`${n(rainTotal, bn, 1)} mm in total`, `মোট ${n(rainTotal, bn, 1)} মিমি`)}</strong>}
              {" · "}
              {heavy.length > 0
                ? tr(`heavy rain forecast on ${heavy.map((d) => dayLabel(d, false)).join(", ")}`, `ভারী বৃষ্টির পূর্বাভাস: ${heavy.map((d) => dayLabel(d, true)).join(", ")}`)
                : incompleteRain
                  ? tr("Heavy-rain check incomplete: some days are missing", "ভারি বৃষ্টি পরীক্ষা অসম্পূর্ণ: কিছু দিন পাওয়া যায়নি")
                  : tr(`no day with heavy rain (${HEAVY} mm or more) forecast`, `ভারি বৃষ্টির (${toBnNum(String(HEAVY))} মিমি বা বেশি) কোনো দিন নেই`)}
            </p>
            <ul className={`mt-2 grid gap-2 ${span === 5 ? "grid-cols-2 sm:grid-cols-5" : "grid-cols-3 sm:grid-cols-5"}`}>
              {rainDays.map((d) => {
                const isHeavy = (d.mm ?? 0) >= HEAVY;
                return (
                  <li key={d.date} className={`rounded-xl border px-2.5 py-2 ${isHeavy ? "border-rk-warning-accent bg-rk-warning-soft" : "border-rk-line bg-rk-page"}`}>
                    <div className="text-[13px] font-semibold text-rk-muted">{dayLabel(d.date, bn)}</div>
                    <div className="mt-0.5 text-[17px] font-extrabold text-rk-forest">{d.mm == null ? "—" : `${n(d.mm, bn, 1)} ${tr("mm", "মিমি")}`}</div>
                    <div className="text-[13px] text-rk-ink">{d.chance == null ? tr("chance not given", "সম্ভাবনা জানা নেই") : tr(`${n(d.chance, bn)}% chance of rain`, `বৃষ্টির সম্ভাবনা ${n(d.chance, bn)}%`)}</div>
                    {isHeavy && <div className="mt-0.5 flex items-center gap-1 text-[13px] font-bold text-rk-clay-text"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />{tr("Heavy rain", "ভারী বৃষ্টি")}</div>}
                  </li>
                );
              })}
            </ul>
            <p className="mt-1.5 text-[12.5px] text-rk-muted">{tr("Weather-model forecast for one point in the district (Open-Meteo: ECMWF, GFS and other models). Heavy rain = 44 mm or more in a day (Bangladesh Meteorological Department scale).", "জেলার একটি বিন্দুর আবহাওয়া-মডেলের পূর্বাভাস (ওপেন-মেটিও: ইসিএমডব্লিউএফ, জিএফএস ও অন্যান্য মডেল)। ভারী বৃষ্টি = দিনে ৪৪ মিমি বা বেশি (বাংলাদেশ আবহাওয়া অধিদপ্তরের মাপকাঠি)।")}</p>
          </>
        )}
      </div>

      {/* River */}
      <div className="mt-5">
        <h3 className="flex items-center gap-2 text-[15px] font-bold text-rk-forest"><Waves className="h-5 w-5 text-rk-river-text" aria-hidden="true" />{tr("River flow outlook", "নদী-প্রবাহের পূর্বাভাস")}</h3>
        {river.status !== "available" || riverDays.length < 2 ? (
          <p className="mt-2 rounded-xl bg-rk-secondary px-3 py-2 text-[14px] text-rk-ink" data-testid="cs-river-unavailable">{tr("The river outlook could not be loaded right now.", "এই মুহূর্তে নদীর পূর্বাভাস পাওয়া যায়নি।")}</p>
        ) : (
          <>
            <p className="mt-1 text-[14px] text-rk-ink" data-testid="cs-river-summary">
              <strong className="text-rk-forest">{river.site_name}</strong>
              {" · "}
              {river.local
                ? tr("a river in or beside this district", "এই জেলার ভেতরের বা পাশের নদী")
                : tr(`a regional river${river.distance_km != null ? `, ${Math.round(river.distance_km)} km away` : ""}: it says little about local water`, `আঞ্চলিক নদী${river.distance_km != null ? `, ${toBnNum(String(Math.round(river.distance_km)))} কিমি দূরে` : ""}: স্থানীয় পানির কথা কম বলে`)}
            </p>
            <div className="mt-2 grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
              <div className="rounded-xl border border-rk-line bg-rk-page p-2"><RiverChart days={riverDays} bn={bn} peakDate={peakInSpan?.date} /></div>
              <dl className="grid content-start gap-2 text-[14px]">
                <div className="rounded-xl border border-rk-line bg-rk-page px-3 py-2">
                  <dt className="text-[13px] text-rk-muted">{tr("Direction", "গতিপথ")}</dt>
                  <dd className="flex items-center gap-1.5 font-extrabold text-rk-forest"><TrendIcon className="h-4 w-4" aria-hidden="true" />{trendIn === "rising" ? tr("Rising", "বাড়ছে") : trendIn === "falling" ? tr("Falling", "কমছে") : tr("Steady", "স্থির")}</dd>
                </div>
                {peakInSpan && (
                  <div className="rounded-xl border border-rk-line bg-rk-page px-3 py-2">
                    <dt className="text-[13px] text-rk-muted">{tr("Highest in this period", "এই সময়ের সর্বোচ্চ")}</dt>
                    <dd className="font-extrabold text-rk-forest">{n((peakInSpan.median ?? peakInSpan.flow)!, bn)} {tr("m³/s", "ঘনমি/সে")}</dd>
                    <dd className="text-[13px] text-rk-ink">{dayLabel(peakInSpan.date, bn)}</dd>
                  </div>
                )}
              </dl>
            </div>
            <p className="mt-1.5 text-[12.5px] text-rk-muted">
              {spread < 0.02
                ? tr("Line: the GloFAS forecast; its forecast runs agree closely for these days. ", "রেখা: গ্লোফাস পূর্বাভাস; এই দিনগুলোর জন্য পূর্বাভাসগুলো প্রায় একই। ")
                : tr("Line: middle of the GloFAS forecast. Shaded: where most forecast runs fall (darker) and the full range (lighter). ", "রেখা: গ্লোফাস পূর্বাভাসের মাঝের মান। ছায়া: বেশিরভাগ পূর্বাভাস যেখানে (গাঢ়) ও পুরো পরিসর (হালকা)। ")}
              {tr("Modelled flow, not a water-level gauge; it has no official danger level.", "মডেলের প্রবাহ, পানিস্তর মাপার গেজ নয়; সরকারি বিপদসীমা নেই।")}
              {river.comparison_note && <> {(bn ? river.comparison_note_bn ?? river.comparison_note : river.comparison_note)}</>}
            </p>
          </>
        )}
      </div>
      <p className="mt-3 text-[12px] text-rk-muted">{tr("Weather data by Open-Meteo.com (CC BY 4.0). GloFAS: Copernicus Emergency Management Service.", "আবহাওয়ার তথ্য: Open-Meteo.com (CC BY 4.0)। গ্লোফাস: কোপার্নিকাস জরুরি ব্যবস্থাপনা সেবা।")}</p>
    </section>
  );
}
