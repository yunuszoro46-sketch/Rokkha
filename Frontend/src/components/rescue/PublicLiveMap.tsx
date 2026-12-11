"use client";

// The Live missions map (rescue panel): every team and mission on one calm,
// read-only map. Always visible: the map with area colours and teams, three
// numbers and a one-line legend. One click away: area details (tap an area);
// for teams and moderators also the people waiting (tap one to see the road
// from the nearest team). No chat, no actions. In "public" mode it reads the
// public endpoint, which carries no personal data.

import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, Lightbulb, Map as MapIcon, MapPin, RefreshCw, Users } from "lucide-react";
import { NEED_TEXT, type ShortNeed } from "@/lib/rescueLabels";
import type { OpsMode } from "./useOpsState";
import { CommandMap, type CommandMapHandle, type Hover, type MapFocus, type Selection } from "./CommandMap";
import { useOpsState } from "./useOpsState";
import { useHazards } from "./useHazards";
import { SideRail } from "./SideRail";
import { makeTr, n, useMedia } from "./panels/ccShared";
import type { OpsState, PublicState } from "@/services/operations";

interface Props {
  bn: boolean;
  /** Which live data the map reads (the surrounding OpsStateProvider decides). */
  mode?: OpsMode;
}

export function PublicLiveMap({ bn, mode = "public" }: Props) {
  const tr = makeTr(bn);
  const { state, offline } = useOpsState();
  const { forecast } = useHazards();
  const wide = useMedia("(min-width: 1024px)");
  const pub = state as PublicState | null;
  const full = state && "people" in state ? (state as OpsState) : null;
  const mapRef = useRef<CommandMapHandle>(null);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [hot, setHot] = useState<Hover | null>(null);
  // Leaving a district (or focusing another) closes an area card that belongs to it.
  const lastFocus = useRef<string | null>(null);
  useEffect(() => {
    const now = focus?.pcode ?? null;
    if (now === lastFocus.current) return;
    lastFocus.current = now;
    setSelected((s) => (s?.kind === "area" && !(now && s.id.startsWith(now)) ? null : s));
  }, [focus]);
  const area = selected?.kind === "area" ? pub?.areas.find((a) => a.pcode === selected.id) : null;
  const c = pub?.counts;
  const stat = (v: { real: number; demo: number } | undefined) => (v ? n(v.real + v.demo, bn) : "–");
  const pick = (s: Selection) => {
    setSelected(s);
    mapRef.current?.flyTo(s);
  };
  const side = wide && mode !== "public";

  const areaCard = area && (
    <section aria-label={tr("Area", "এলাকা")} className={`${side ? "absolute right-14 top-14 w-[min(300px,calc(100%-80px))]" : "absolute right-14 top-14 w-[min(300px,calc(100%-80px))]"} z-10 space-y-1.5 rounded-2xl border border-rk-line bg-white p-3.5 text-sm shadow-lg`}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-extrabold text-rk-forest">{area.name}</h3>
        <button type="button" onClick={() => setSelected(null)} className="text-rk-muted" aria-label={tr("Close", "বন্ধ করুন")}>×</button>
      </div>
      <p className="text-rk-ink">{tr(`${n(area.waiting, bn)} people waiting`, `${n(area.waiting, bn)} জন অপেক্ষায়`)}</p>
      {Object.keys(area.by_need).length > 0 && (
        <p className="text-xs text-rk-muted">{Object.entries(area.by_need).map(([k, v]) => `${NEED_TEXT[k as ShortNeed] ? (bn ? NEED_TEXT[k as ShortNeed].bn : NEED_TEXT[k as ShortNeed].en) : tr("Other help", "অন্য সাহায্য")}: ${n(v as number, bn)}`).join(" · ")}</p>
      )}
    </section>
  );

  if (side) {
    const topAreas = [...(full?.areas ?? [])].filter((a) => a.waiting > 0).sort((a, b) => b.waiting - a.waiting).slice(0, 2);
    const activeTeams = [...(full?.teams ?? [])].slice(0, 3);
    const liveTime = new Date().toLocaleTimeString(bn ? "bn-BD" : "en-US", { hour: "numeric", minute: "2-digit" });

    return (
      <div className="flex h-[calc(100dvh-190px)] min-h-[560px] gap-3 overflow-hidden">
        {/* Left Card: Rescue Panel SideRail */}
        <aside aria-label={tr("Districts and teams", "জেলা ও দল")} className="flex w-[300px] shrink-0 flex-col overflow-hidden rounded-2xl border border-rk-line bg-white shadow-sm xl:w-[340px]">
          <SideRail
            counts={full?.counts ?? null}
            offline={offline}
            demoOnly={full?.viewer.kind === "demo_moderator"}
            bn={bn}
            areas={full?.areas ?? []}
            teams={full?.teams ?? []}
            forecast={forecast}
            focus={focus}
            hot={hot}
            onHover={setHot}
            onPickDistrict={(pcode) => mapRef.current?.focusDistrict(pcode)}
            selectedTeamId={selected?.kind === "team" ? selected.id : null}
            onPickTeam={(t) => pick({ kind: "team", id: t.id })}
          />
        </aside>

        {/* Center Card: Live Missions Map */}
        <div className="relative min-w-0 flex-1 flex flex-col overflow-hidden rounded-2xl border border-rk-line bg-white shadow-sm">
          <div className="flex items-center justify-between gap-2 border-b border-rk-line bg-white px-3.5 py-2">
            <h2 className="text-[14px] font-extrabold text-rk-forest inline-flex items-center gap-1.5">
              <MapIcon className="h-4 w-4 text-[#165B43]" aria-hidden="true" />
              {tr("Live Missions Map", "লাইভ মিশন মানচিত্র")}
            </h2>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#CBEAD7] bg-[#EAF7EF] px-2.5 py-0.5 text-[11px] font-semibold text-[#156B3D]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#2E9E5B]" aria-hidden="true" />
                {tr("Live", "লাইভ")} · {liveTime}
              </span>
              <button
                type="button"
                onClick={() => mapRef.current?.focusDistrict(null)}
                title={tr("Reset view", "রিসেট")}
                aria-label={tr("Reset view", "রিসেট")}
                className="h-7 w-7 rounded-lg border border-rk-line bg-white inline-flex items-center justify-center text-rk-muted hover:text-rk-forest hover:bg-rk-page"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="relative min-h-0 flex-1">
            <CommandMap ref={mapRef} mode={mode} selected={selected} onSelect={pick} bn={bn} onFocusChange={setFocus} hot={hot} onHover={setHot} clean />
            <p className="pointer-events-none absolute bottom-3 left-[110px] z-10 hidden max-w-[calc(100%-260px)] rounded-xl bg-white/95 px-3 py-1.5 text-xs text-rk-muted shadow sm:block">
              {tr("Read-only live view. Click a district to focus on it.", "শুধু দেখার লাইভ দৃশ্য। জেলায় ক্লিক করে মনোযোগ দিন।")}
            </p>
            {areaCard}
          </div>
        </div>

        {/* Right Card: Rokkha Assistant Real-time Rescue Updates */}
        <aside aria-label={tr("Real-time rescue updates", "তাৎক্ষণিক উদ্ধার তথ্য")} className="flex w-[320px] shrink-0 flex-col overflow-hidden rounded-2xl border border-rk-line bg-[#FAF8F2] shadow-sm xl:w-[360px]">
          <div className="bg-[#165B43] text-white px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 shrink-0 rounded-xl bg-white/15 flex items-center justify-center" aria-hidden="true">
                <svg viewBox="0 0 40 40" className="h-7 w-7">
                  <rect x="8" y="10" width="24" height="20" rx="7" fill="#FFFFFF" />
                  <rect x="12" y="14" width="16" height="10" rx="4" fill="#165B43" />
                  <circle cx="16" cy="19" r="2" fill="#4ADE80" />
                  <circle cx="24" cy="19" r="2" fill="#4ADE80" />
                  <line x1="20" y1="6" x2="20" y2="10" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
                  <circle cx="20" cy="5" r="2.2" fill="#4ADE80" />
                </svg>
              </div>
              <div className="min-w-0">
                <p className="text-[13.5px] font-extrabold leading-tight truncate">{tr("Rokkha Assistant", "রক্ষা সহকারী")}</p>
                <p className="text-[11px] text-white/80 truncate">{tr("Real-time rescue updates", "তাৎক্ষণিক উদ্ধার তথ্য")}</p>
              </div>
            </div>
            <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10.5px] font-semibold">
              <span className="h-1.5 w-1.5 rounded-full bg-[#4ADE80]" aria-hidden="true" />
              {tr("Online", "অনলাইন")}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            <p className="rounded-xl border border-rk-line bg-white px-3 py-2 text-xs font-medium text-rk-muted">
              {tr("Here's the latest live rescue status:", "সর্বশেষ লাইভ উদ্ধার পরিস্থিতি:")}
            </p>

            {topAreas.map((a) => (
              <button
                key={a.pcode}
                type="button"
                onClick={() => pick({ kind: "area", id: a.pcode })}
                className="w-full text-left rounded-xl border border-[#F5B7B1] bg-white p-3 shadow-xs hover:border-[#DC2626] transition-colors space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-rk-forest truncate">
                    <MapPin className="h-3.5 w-3.5 text-[#DC2626] shrink-0" aria-hidden="true" />
                    {a.name} — {n(a.waiting, bn)} {tr("People", "জন")}
                  </span>
                  <span className="shrink-0 rounded-md bg-[#FDECEC] px-2 py-0.5 text-[10px] font-bold text-[#B91C1C]">
                    {tr("High Priority", "উচ্চ অগ্রাধিকার")}
                  </span>
                </div>
                <p className="text-[11.5px] text-rk-muted">
                  {tr("Status:", "অবস্থা:")} <span className="font-semibold text-[#B91C1C]">{a.state === "red" ? tr("Needs urgent help", "জরুরি সাহায্য দরকার") : tr("Help on the way", "সাহায্য আসছে")}</span>
                </p>
              </button>
            ))}

            {activeTeams.map((t) => {
              const isOnSite = t.status === "on_site" || t.status === "working";
              const isMoving = t.status === "en_route" || t.status === "moving";
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => pick({ kind: "team", id: t.id })}
                  className="w-full text-left rounded-xl border border-rk-line bg-white p-3 shadow-xs hover:border-[#165B43] transition-colors space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-rk-forest truncate">
                      <Users className="h-3.5 w-3.5 text-[#165B43] shrink-0" aria-hidden="true" />
                      {t.name}
                    </span>
                    <span className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${isOnSite ? "bg-[#EAF7EF] text-[#156B3D]" : isMoving ? "bg-[#EEF4FF] text-[#1D4ED8]" : "bg-rk-secondary text-rk-muted"}`}>
                      {isOnSite ? tr("On Site", "ঘটনাস্থলে") : isMoving ? tr("On the Way", "পথে আছে") : tr("Standby", "প্রস্তুত")}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-rk-muted truncate">
                    {tr("Capabilities:", "সক্ষমতা:")} {(t.capabilities ?? []).join(", ") || tr("Rescue & relief", "উদ্ধার ও ত্রাণ")}
                  </p>
                </button>
              );
            })}

            <div className="rounded-xl border border-[#DBEAFE] bg-[#EEF4FF] px-3 py-2 text-[11.5px] text-[#1E40AF] flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <p><b>{tr("Road Alert:", "সড়ক সতর্কতা:")}</b> {tr("Click any district or team on the map to inspect live routes and conditions.", "লাইভ পথ ও পরিস্থিতি দেখতে মানচিত্রে যেকোনো জেলা বা দলে ক্লিক করুন।")}</p>
            </div>

            <div className="rounded-xl border border-[#CBEAD7] bg-[#EAF7EF] px-3 py-2 text-[11.5px] text-[#156B3D] flex items-start gap-2">
              <Lightbulb className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <p><b>{tr("Read-only view:", "শুধু দেখার মোড:")}</b> {tr("Switch to Moderator panel to assign teams or update missions.", "দল পাঠাতে বা মিশন আপডেট করতে মডারেটর প্যানেলে যান।")}</p>
            </div>
          </div>
        </aside>
      </div>
    );
  }

  return (
    <div className="relative h-[calc(100dvh-210px)] min-h-[540px] overflow-hidden rounded-2xl border border-rk-line shadow-sm">
      <CommandMap mode={mode} selected={selected} onSelect={setSelected} bn={bn} />

      <section aria-label={tr("Live numbers", "লাইভ সংখ্যা")} className="absolute left-3 top-14 z-10 flex max-w-[calc(100%-70px)] flex-wrap gap-2">
        <span className="rounded-xl bg-white px-3 py-1.5 text-sm font-bold text-[#b3261e] shadow">{stat(c?.under_served)} {tr("areas need help", "এলাকায় সাহায্য দরকার")}</span>
        <span className="rounded-xl bg-white px-3 py-1.5 text-sm font-bold text-rk-ink shadow">{stat(c?.open_requests)} {tr("requests open", "অনুরোধ খোলা")}</span>
        <span className="rounded-xl bg-white px-3 py-1.5 text-sm font-bold text-rk-forest shadow">{stat(c?.teams_active)} {tr("teams active", "দল সক্রিয়")}</span>
        {offline && <span className="rounded-xl bg-[#fff1d6] px-3 py-1.5 text-xs font-bold text-[#8a5a00] shadow">{tr("Reconnecting…", "আবার সংযোগ হচ্ছে…")}</span>}
      </section>

      <p className="absolute bottom-3 left-[110px] z-10 hidden max-w-[calc(100%-260px)] rounded-xl bg-white/95 px-3 py-1.5 text-xs text-rk-muted shadow sm:block">
        <span className="font-bold text-[#e5484d]">●</span> {tr("needs help", "সাহায্য দরকার")} · <span className="font-bold text-[#f5a524]">●</span> {tr("help coming", "সাহায্য আসছে")} · <span className="font-bold text-[#2e9e6a]">●</span> {tr("covered", "সাহায্য পৌঁছেছে")} · {tr("Read-only live view", "শুধু দেখার লাইভ দৃশ্য")}
      </p>
      {areaCard}
    </div>
  );
}
