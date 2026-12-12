"use client";

// The command map's key (spec 6.11: extras one click away): a small "Legend"
// button that opens the explanation of every colour and mark on the map.

import React, { useState } from "react";
import { Info, X } from "lucide-react";
import { PRIORITY_STYLE } from "@/lib/rescueLabels";
import type { Priority } from "@/services/operations";
import type { OpsMode } from "./useOpsState";
import { SAFETY_COLOR, SAFETY_TEXT } from "@/lib/routeSafety";
import { STATE_COLOR, STATE_TEXT, STATUS_RING, STATUS_TEXT, tr } from "./commandMapLayers";

const AREA_KEYS = ["red", "amber", "green", "over"] as const;
const RING_KEYS = ["en_route", "on_site", "returning"] as const;
const PRIORITIES: Priority[] = ["critical", "urgent", "standard"];

function Row({ mark, children }: { mark: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2 leading-5">
      <span className="flex w-5 shrink-0 justify-center">{mark}</span>
      <span>{children}</span>
    </li>
  );
}

const Heading = ({ children }: { children: React.ReactNode }) => (
  <li className="mt-1.5 text-[10.5px] font-bold uppercase tracking-wide text-slate-400 first:mt-0">{children}</li>
);

export function CommandMapLegend({ mode, bn }: { mode: OpsMode; bn: boolean }) {
  const [open, setOpen] = useState(false);
  const title = bn ? "চিহ্নের ব্যাখ্যা" : "Legend";

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={false}
        className="absolute bottom-3 left-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-slate-700 shadow-md hover:bg-white"
      >
        <Info className="h-3.5 w-3.5" />
        {title}
      </button>
    );
  }

  return (
    <div className="absolute bottom-3 left-3 z-10 max-h-[calc(100%-24px)] w-60 overflow-y-auto rounded-xl bg-white/95 px-3 py-2 text-[11.5px] font-semibold text-slate-700 shadow-md backdrop-blur" role="region" aria-label={title}>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-xs font-extrabold text-slate-900">{title}</span>
        <button type="button" onClick={() => setOpen(false)} aria-expanded={true} aria-label={bn ? "বন্ধ করুন" : "Close legend"} className="rounded p-0.5 hover:bg-slate-100">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <ul>
        <Heading>{bn ? "এলাকা" : "Areas"}</Heading>
        {AREA_KEYS.map((k) => (
          <Row key={k} mark={<span className="h-3 w-3 rounded-sm" style={{ background: STATE_COLOR[k], opacity: 0.7 }} />}>
            {tr(STATE_TEXT[k], bn)}
          </Row>
        ))}
        <Heading>{bn ? "দল (রিং = অবস্থা)" : "Teams (ring = status)"}</Heading>
        {RING_KEYS.map((k) => (
          <Row key={k} mark={<span className="h-3 w-3 rounded-full bg-slate-700" style={{ boxShadow: `0 0 0 1.5px #fff, 0 0 0 3.5px ${STATUS_RING[k]}` }} />}>
            {tr(STATUS_TEXT[k], bn)}
          </Row>
        ))}
        <Row mark={<span className="h-0 w-5 border-t-[3px] border-dashed border-slate-600" />}>{bn ? "বাকি পথ" : "Route still ahead"}</Row>
        <Row mark={<span className="h-3 w-3 rounded-full border-2 border-white shadow" style={{ background: "#247A5B" }} />}>{bn ? "আশ্রয়কেন্দ্র" : "Shelter"}</Row>
        <Heading>{bn ? "পথের নিরাপত্তা (পূর্বাভাস অনুযায়ী)" : "Route safety (from the forecast)"}</Heading>
        {(["safe", "risky", "blocked"] as const).map((k) => (
          <Row key={k} mark={<span className="h-1.5 w-5 rounded-full" style={{ background: SAFETY_COLOR[k] }} />}>{tr(SAFETY_TEXT[k], bn).split(":")[0]}</Row>
        ))}
        <Row mark={<span className="h-3.5 w-3.5 rounded-full border border-dashed" style={{ background: `${SAFETY_COLOR.blocked}40`, borderColor: SAFETY_COLOR.blocked }} />}>
          {bn ? "প্লাবিত রাস্তা (লাল বন্ধ, হলুদ ঝুঁকি)" : "Flooded roads (red blocked, amber risky)"}
        </Row>
        {mode !== "public" && (
          <Row mark={<span className="h-0 w-5 border-t-2 border-dotted border-slate-800" />}>{bn ? "নিকটতম দলের দূরত্ব" : "Distance to the nearest team"}</Row>
        )}
        <Heading>{bn ? "মানচিত্র" : "Map"}</Heading>
        <Row mark={<span className="h-3 w-4 rounded-sm border-2 border-[#14532d] bg-[#2dd4bf]/30" />}>{bn ? "বিভাগ (রং) ও জেলা সীমানা" : "Divisions (colour) and district borders"}</Row>
        <Row mark={<span className="h-2 w-2 rounded-full" style={{ background: SAFETY_COLOR.blocked }} />}>{bn ? "জেলার নামের পাশে: বন্যার উচ্চ পূর্বাভাস" : "Dot by a district name: high flood forecast"}</Row>
        {mode !== "public" && (
          <>
            <Heading>{bn ? "সাহায্যপ্রার্থী" : "People asking for help"}</Heading>
            {PRIORITIES.map((p) => (
              <Row key={p} mark={<span className="h-3.5 w-3.5 rounded-full border-2 border-white shadow" style={{ background: PRIORITY_STYLE[p].color }} />}>
                {bn ? PRIORITY_STYLE[p].bn : PRIORITY_STYLE[p].en}
                {p === "critical" ? (bn ? " (স্পন্দিত)" : " (pulsing)") : ""}
              </Row>
            ))}
            <Row mark={<span className="h-3.5 w-3.5 rounded-full border-[3px] bg-white" style={{ borderColor: PRIORITY_STYLE.urgent.color }} />}>
              {bn ? "আনুমানিক অবস্থান" : "Approximate location"}
            </Row>
            <Row mark={<span className="h-3.5 w-3.5 rounded-full border-2 border-white opacity-50" style={{ background: PRIORITY_STYLE.critical.color, boxShadow: "0 0 0 2px #0ea5e9" }} />}>
              {bn ? "দল দেওয়া হয়েছে (হালকা, দলের রঙের রিং)" : "Team assigned (muted, ringed in the team's colour)"}
            </Row>
            <Row mark={<span className="h-0 w-5 border-t-[3px] border-dashed border-sky-500" />}>
              {bn ? "দল থেকে গ্রুপ: সাড়ার অপেক্ষায়" : "Team to group: waiting for the team to accept"}
            </Row>
            <Row mark={<span className="flex h-4 w-4 items-center justify-center rounded-full text-[8px] font-extrabold text-white" style={{ background: PRIORITY_STYLE.urgent.color }}>9</span>}>
              {bn ? "একসাথে কয়েকটি অনুরোধ (চাপলে কাছে যায়)" : "Several requests (click to zoom in)"}
            </Row>
          </>
        )}
      </ul>
    </div>
  );
}
