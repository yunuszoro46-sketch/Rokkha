"use client";

// Pictures for the Alerts page: the page header, a quiet river scene in the colour of a card, and a small map with one district marked.

import React, { useMemo } from "react";
import { Bell } from "lucide-react";
import { VIEW_BOX, type DistrictShape } from "./DistrictMiniMap";

export function AlertsHero({ bn }: { bn: boolean }) {
  const tr = (en: string, b: string) => (bn ? b : en);
  return (
    <header className="relative left-1/2 -mt-2 w-screen -translate-x-1/2 overflow-hidden bg-[#EEF6F0] sm:-mt-3">
      <div aria-hidden="true" className="absolute inset-y-0 right-0 w-full bg-cover bg-[position:70%_50%] opacity-60 sm:w-[72%] sm:opacity-100" style={{ backgroundImage: "url(/alerts-river.webp)" }} />
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(90deg,#EEF6F0_0%,rgb(238_246_240/0.82)_45%,transparent_100%)] sm:bg-[linear-gradient(90deg,#EEF6F0_28%,rgb(238_246_240/0.7)_40%,transparent_58%)]" />
      <div className="relative mx-auto max-w-[1360px] px-3 py-6 sm:px-6 sm:py-8 md:px-8">
        <div className="border-l-4 border-rk-brand pl-5 sm:pl-8">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#CFE6D6] px-3.5 py-1 text-[13.5px] font-bold text-rk-forest"><Bell className="h-4 w-4 fill-current" aria-hidden="true" />{tr("Flood alerts", "বন্যার সতর্কতা")}</span>
          <h1 className="mt-1.5 text-[42px] font-extrabold leading-[1.05] tracking-tight text-rk-forest sm:text-[58px]">{tr("Alerts", "সতর্কতা")}</h1>
          <p className="mt-2 max-w-[25rem] text-[15.5px] leading-relaxed text-rk-ink">{tr("Flood danger, rising rivers and heavy rain across Bangladesh, as soon as we know.", "সারা বাংলাদেশে বন্যার বিপদ, নদীর পানি বৃদ্ধি ও ভারী বৃষ্টি, জানামাত্রই।")}</p>
        </div>
      </div>
    </header>
  );
}

/** Houses, trees and water, all in shades of one colour. Decoration only. */
export function RiverScene({ color, className = "" }: { color: string; className?: string }) {
  return (
    <svg viewBox="0 0 320 180" preserveAspectRatio="xMaxYMax slice" className={className} aria-hidden="true">
      <g fill={color}>
        <path opacity=".10" d="M0 92c40-22 70-6 104-20s60-30 104-16 70-8 112-18v142H0z" />
        <path opacity=".13" d="M0 112c50-10 90-14 150-8s110-14 170-10v86H0z" />
        <g opacity=".30">
          <path d="M262 96V62h5v34z" /><circle cx="264" cy="50" r="21" /><circle cx="248" cy="60" r="14" /><circle cx="281" cy="61" r="15" />
          <path d="M150 104V84h3v20z" /><circle cx="151" cy="76" r="13" /><circle cx="141" cy="83" r="9" />
          <path d="M306 98V70h4v28z" /><circle cx="308" cy="62" r="17" />
        </g>
        <g opacity=".42">
          <path d="M178 84l12-15h42l12 15z" /><path opacity=".55" d="M184 84h54v22h-54z" />
          <path d="M120 98l8-10h24l8 10z" /><path opacity=".55" d="M124 98h32v14h-32z" />
        </g>
        <path opacity=".7" d="M206 90h9v16h-9z" />
        <path opacity=".22" d="M96 112c60-12 150-14 224-8v14c-80 2-160 4-224-6z" />
        <path opacity=".17" d="M0 124c80 8 220-10 320-4v60H0z" />
        <g opacity=".22"><path d="M30 138h54v2H30zM118 150h70v2h-70zM214 136h64v2h-64zM60 164h48v2H60zM236 160h52v2h-52z" /></g>
        <path opacity=".45" d="M60 128c12 7 34 7 48 0l-5 9H66zM82 114h2v14h-2z" />
      </g>
    </svg>
  );
}

/** Bangladesh in a pale tint with one district in its level's exact colour. */
export function OneDistrictMap({ shapes, pcode, color, className = "" }: { shapes: DistrictShape[]; pcode: string; color: string; className?: string }) {
  const base = useMemo(() => shapes.map((s) => <path key={s.pcode} d={s.d} fill="#D5E3DA" stroke="#fff" strokeWidth={5} strokeLinejoin="round" />), [shapes]);
  const one = shapes.find((s) => s.pcode === pcode);
  return (
    <svg viewBox={VIEW_BOX} className={className} aria-hidden="true">
      {base}
      {one && <><path d={one.d} fill={color} stroke="#fff" strokeWidth={5} strokeLinejoin="round" /><circle cx={one.at[0]} cy={one.at[1]} r={74} fill="none" stroke={color} strokeWidth={9} opacity={0.45} /></>}
    </svg>
  );
}
