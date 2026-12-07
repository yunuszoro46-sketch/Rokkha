"use client";

// The Live missions map (rescue panel): every team and mission on one calm,
// read-only map. Always visible: the map with area colours and teams, three
// numbers and a one-line legend. One click away: area details (tap an area);
// for teams and moderators also the people waiting (tap one to see the road
// from the nearest team). No chat, no actions. In "public" mode it reads the
// public endpoint, which carries no personal data.

import React, { useState } from "react";
import type { OpsMode } from "./useOpsState";
import { CommandMap, type Selection } from "./CommandMap";
import { useOpsState } from "./useOpsState";
import { makeTr, n } from "./panels/ccShared";
import type { PublicState } from "@/services/operations";

interface Props {
  bn: boolean;
  /** Which live data the map reads (the surrounding OpsStateProvider decides). */
  mode?: OpsMode;
}

export function PublicLiveMap({ bn, mode = "public" }: Props) {
  const tr = makeTr(bn);
  const { state, offline } = useOpsState();
  const pub = state as PublicState | null;
  const [selected, setSelected] = useState<Selection | null>(null);
  const area = selected?.kind === "area" ? pub?.areas.find((a) => a.pcode === selected.id) : null;
  const c = pub?.counts;
  const stat = (v: { real: number; demo: number } | undefined) => (v ? n(v.real + v.demo, bn) : "–");

  return (
    <div className="relative h-[calc(100dvh-210px)] min-h-[540px] overflow-hidden rounded-2xl border border-rk-line shadow-sm">
      <CommandMap mode={mode} selected={selected} onSelect={setSelected} bn={bn} />

      <section aria-label={tr("Live numbers", "লাইভ সংখ্যা")} className="absolute left-3 top-14 z-10 flex max-w-[calc(100%-70px)] flex-wrap gap-2">
        <span className="rounded-xl bg-white px-3 py-1.5 text-sm font-bold text-[#b3261e] shadow">{stat(c?.under_served)} {tr("areas need help", "এলাকায় সাহায্য দরকার")}</span>
        <span className="rounded-xl bg-white px-3 py-1.5 text-sm font-bold text-rk-ink shadow">{stat(c?.open_requests)} {tr("requests open", "অনুরোধ খোলা")}</span>
        <span className="rounded-xl bg-white px-3 py-1.5 text-sm font-bold text-rk-forest shadow">{stat(c?.teams_active)} {tr("teams active", "দল সক্রিয়")}</span>
        {offline && <span className="rounded-xl bg-[#fff1d6] px-3 py-1.5 text-xs font-bold text-[#8a5a00] shadow">{tr("Reconnecting…", "আবার সংযোগ হচ্ছে…")}</span>}
      </section>

      <p className="absolute bottom-3 left-[110px] z-10 hidden max-w-[calc(100%-260px)] sm:block rounded-xl bg-white/95 px-3 py-1.5 text-xs text-rk-muted shadow">
        <span className="font-bold text-[#e5484d]">●</span> {tr("needs help", "সাহায্য দরকার")} · <span className="font-bold text-[#f5a524]">●</span> {tr("help coming", "সাহায্য আসছে")} · <span className="font-bold text-[#2e9e6a]">●</span> {tr("covered", "সাহায্য পৌঁছেছে")} · {tr("Read-only live view — demo teams are marked", "শুধু দেখার লাইভ দৃশ্য — ডেমো দল চিহ্নিত")}
      </p>

      {area && (
        <section aria-label={tr("Area", "এলাকা")} className="absolute right-14 top-14 z-10 w-[min(300px,calc(100%-80px))] space-y-1.5 rounded-2xl border border-rk-line bg-white p-3.5 text-sm shadow-lg">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-extrabold text-rk-forest">{area.name}{area.demo ? ` · ${tr("demo", "ডেমো")}` : ""}</h3>
            <button type="button" onClick={() => setSelected(null)} className="text-rk-muted" aria-label={tr("Close", "বন্ধ করুন")}>×</button>
          </div>
          <p className="text-rk-ink">{tr(`${n(area.waiting, bn)} people waiting`, `${n(area.waiting, bn)} জন অপেক্ষায়`)}</p>
          {Object.keys(area.by_need).length > 0 && (
            <p className="text-xs text-rk-muted">{Object.entries(area.by_need).map(([k, v]) => `${k.replace(/_/g, " ")}: ${n(v as number, bn)}`).join(" · ")}</p>
          )}
        </section>
      )}
    </div>
  );
}
