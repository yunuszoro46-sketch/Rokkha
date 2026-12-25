"use client";

// Two cards for the coming days in one district: forecast rain per day and the river-flow outlook, live from GET /outlook.
// These are weather and river forecasts, never a flood probability (the flood model is validated for the day it is
// issued only), and the panel says so. A part that is unavailable says so on its own; nothing is shown as zero.

import React, { useMemo, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowRight, ArrowUp, Cloud, CloudRain, Waves } from "lucide-react";
import { SafetyCard } from "./SafetyCard";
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
  const W = 640, H = 190, L = 52, R = 12, T = 16, B = 26;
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

export type Span = 5 | 15;

export function WeatherCard({ data, name, bn, span, onSpan }: { data: DistrictOutlook; name: string; bn: boolean; span: Span; onSpan: (s: Span) => void }) {
  const tr = (en: string, b: string) => (bn ? b : en);
  const rain = data.rain;
  const days = (rain.days ?? []).slice(0, span);
  const total = span === 5 ? rain.total_5d : rain.total_15d;
  const heavy = span === 5 ? rain.heavy_days_5d ?? [] : rain.heavy_days_15d ?? [];
  const toggle = (
    <div role="group" aria-label={tr("Outlook length", "পূর্বাভাসের সময়সীমা")} className="inline-flex shrink-0 rounded-xl border border-rk-line bg-white p-0.5">
      {([5, 15] as const).map((s) => (
        <button key={s} type="button" aria-pressed={span === s} onClick={() => onSpan(s)} data-testid={`cs-outlook-${s}`}
          className={`min-h-[40px] rounded-[10px] px-3 text-[13px] font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-rk-brand ${span === s ? "bg-rk-brand-strong text-white" : "text-rk-forest hover:bg-rk-brand-soft"}`}>
          {s === 5 ? tr("Next 5 days", "পরের ৫ দিন") : tr("Next 15 days", "পরের ১৫ দিন")}
        </button>
      ))}
    </div>
  );
  return (
    <SafetyCard id="cs-weather" icon={CloudRain} title={tr("Upcoming weather", "সামনের আবহাওয়া")} sub={tr(`Rain forecast for ${name}`, `${name}: বৃষ্টির পূর্বাভাস`)} aside={toggle} testid="cs-outlook">
      {rain.status !== "available" ? (
        <p className="rounded-xl bg-rk-secondary px-3 py-2 text-[14px] text-rk-ink" data-testid="cs-rain-unavailable">{tr("The rain forecast could not be loaded right now. This is not the same as no rain.", "এই মুহূর্তে বৃষ্টির পূর্বাভাস পাওয়া যায়নি। এর মানে বৃষ্টি নেই, তা নয়।")}</p>
      ) : (
        <>
          <ul className={`grid gap-2 ${span === 5 ? "grid-cols-3 sm:grid-cols-5" : "grid-cols-3 sm:grid-cols-5 lg:grid-cols-8"}`}>
            {days.map((d) => {
              const isHeavy = (d.mm ?? 0) >= HEAVY;
              const Icon = (d.mm ?? 0) >= 1 ? CloudRain : Cloud;
              return (
                <li key={d.date} className={`rounded-xl px-1.5 py-2 text-center ${isHeavy ? "bg-rk-warning-soft" : "bg-rk-brand-soft"}`}>
                  <div className="text-[12.5px] font-semibold leading-tight text-rk-forest">{dayLabel(d.date, bn)}</div>
                  <Icon className={`mx-auto my-1 h-5 w-5 ${isHeavy ? "text-rk-clay-text" : "text-rk-brand-strong"}`} aria-hidden="true" />
                  <div className="text-[15px] font-extrabold text-rk-forest">{d.mm == null ? "—" : `${n(d.mm, bn, 1)} ${tr("mm", "মিমি")}`}</div>
                  {d.chance != null && <div className="text-[12px] text-rk-muted">{tr(`${n(d.chance, bn)}% chance`, `সম্ভাবনা ${n(d.chance, bn)}%`)}</div>}
                  {isHeavy && <div className="flex items-center justify-center gap-1 text-[12px] font-bold text-rk-clay-text"><AlertTriangle className="h-3 w-3" aria-hidden="true" />{tr("Heavy", "ভারী")}</div>}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-[13px] text-rk-ink" data-testid="cs-rain-summary">
            {total != null && <strong className="text-rk-forest">{tr(`${n(total, bn, 1)} mm in total. `, `মোট ${n(total, bn, 1)} মিমি। `)}</strong>}
            {heavy.length > 0
              ? tr(`Heavy rain forecast on ${heavy.map((d) => dayLabel(d, false)).join(", ")}.`, `ভারী বৃষ্টির পূর্বাভাস: ${heavy.map((d) => dayLabel(d, true)).join(", ")}।`)
              : days.some((d) => d.mm == null)
                ? tr("Some days are missing, so heavy rain cannot be ruled out.", "কিছু দিনের তথ্য নেই, তাই ভারী বৃষ্টি নেই বলা যাচ্ছে না।")
                : tr(`No day reaches heavy rain (${HEAVY} mm).`, `কোনো দিন ভারী বৃষ্টির (${toBnNum(String(HEAVY))} মিমি) মাত্রায় নেই।`)}
          </p>
        </>
      )}
    </SafetyCard>
  );
}

export function RiverCard({ data, bn, span }: { data: DistrictOutlook; bn: boolean; span: Span }) {
  const tr = (en: string, b: string) => (bn ? b : en);
  const river = data.river;
  const days = useMemo(() => {
    const all = river.days ?? [];
    const first = all.findIndex((d) => d.forecast);
    return first < 0 ? [] : all.slice(Math.max(0, first - 7), first + span);
  }, [river.days, span]);
  const ahead = days.filter((d) => d.forecast && (d.median ?? d.flow) != null);
  const value = (d: RiverDay) => (d.median ?? d.flow)!;
  const peak = ahead.length ? ahead.reduce((a, b) => (value(b) > value(a) ? b : a)) : null;
  const trend = ahead.length < 2 ? null : value(ahead[ahead.length - 1]) > value(ahead[0]) * 1.1 ? "rising" : value(ahead[ahead.length - 1]) < value(ahead[0]) * 0.9 ? "falling" : "steady";
  const TrendIcon = trend === "rising" ? ArrowUp : trend === "falling" ? ArrowDown : ArrowRight;
  const place = river.site_name
    ? `${river.site_name} · ${river.local ? tr("river of this district", "এই জেলার নদী") : tr(`regional view${river.distance_km != null ? `, ${Math.round(river.distance_km)} km away` : ""}`, `আঞ্চলিক চিত্র${river.distance_km != null ? `, ${toBnNum(String(Math.round(river.distance_km)))} কিমি দূরে` : ""}`)}`
    : undefined;
  return (
    <SafetyCard id="cs-river" icon={Waves} title={tr("River flow outlook", "নদী-প্রবাহের পূর্বাভাস")} sub={place}>
      {river.status !== "available" || days.length < 2 ? (
        <p className="rounded-xl bg-rk-secondary px-3 py-2 text-[14px] text-rk-ink" data-testid="cs-river-unavailable">{tr("The river outlook could not be loaded right now.", "এই মুহূর্তে নদীর পূর্বাভাস পাওয়া যায়নি।")}</p>
      ) : (
        <>
          <div className="grid items-center gap-3 sm:grid-cols-[minmax(0,1fr)_150px]">
            <RiverChart days={days} bn={bn} peakDate={peak?.date} />
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-1">
              <div className="rounded-xl bg-rk-brand-soft px-3 py-2">
                <dt className="text-[12.5px] text-rk-ink">{tr(`Direction, next ${span} days`, `গতিপথ, পরের ${n(span, true)} দিন`)}</dt>
                <dd className="flex items-center gap-1.5 text-[15px] font-extrabold text-rk-forest"><TrendIcon className="h-4 w-4 text-rk-brand-strong" aria-hidden="true" />{trend === "rising" ? tr("Rising", "বাড়ছে") : trend === "falling" ? tr("Falling", "কমছে") : trend === "steady" ? tr("Steady", "স্থির") : "—"}</dd>
              </div>
              {peak && (
                <div className="rounded-xl bg-rk-brand-soft px-3 py-2">
                  <dt className="text-[12.5px] text-rk-ink">{tr("Highest ahead", "সামনের সর্বোচ্চ")}</dt>
                  <dd className="text-[15px] font-extrabold text-rk-forest">{n(value(peak), bn)} {tr("m³/s", "ঘনমি/সে")}</dd>
                  <dd className="text-[12.5px] text-rk-ink">{dayLabel(peak.date, bn)}</dd>
                </div>
              )}
            </dl>
          </div>
          <p className="mt-2 text-[12.5px] text-rk-muted" data-testid="cs-river-summary">{tr("Modelled flow (GloFAS), not a water-level gauge. Shading shows the range of forecast runs.", "মডেলের প্রবাহ (গ্লোফাস), পানিস্তর মাপার গেজ নয়। ছায়া পূর্বাভাসের পরিসর দেখায়।")}</p>
        </>
      )}
    </SafetyCard>
  );
}
