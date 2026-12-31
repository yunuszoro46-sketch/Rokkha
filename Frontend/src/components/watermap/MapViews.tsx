"use client";

// The flood map page: five pictures of the same country. "Flood risk" is the full map (search, shelters, place check);
// the others are the animated picture map. The chosen picture is kept in the address (?view=), so it can be shared.

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { CloudRain, Clapperboard, Droplets, ShieldAlert, Waves } from "lucide-react";
import type { Language } from "@/lib/translations";
import type { WaterView } from "./WaterMap";

const Loading = () => <div className="h-[calc(100svh-196px)] min-h-[500px] animate-pulse lg:h-[calc(100svh-136px)] lg:min-h-[560px] bg-[#EEF1F2]" />;
const WaterMap = dynamic(() => import("./WaterMap").then((m) => m.WaterMap), { ssr: false, loading: Loading });

type View = "risk" | WaterView;
const VIEWS: { id: View; icon: React.ElementType; color: string; en: string; bn: string }[] = [
  { id: "risk", icon: ShieldAlert, color: "#DC2626", en: "Flood risk", bn: "বন্যার ঝুঁকি" },
  { id: "rain", icon: CloudRain, color: "#1D5FC2", en: "Rain", bn: "বৃষ্টি" },
  { id: "rivers", icon: Waves, color: "#0E7490", en: "Rivers", bn: "নদী" },
  { id: "water", icon: Droplets, color: "#1D4ED8", en: "Flood water", bn: "বন্যার পানি" },
  { id: "story", icon: Clapperboard, color: "#7C2D92", en: "Watch a flood", bn: "একটি বন্যা দেখুন" },
];

const read = (): { view: View; flood: string | null } => {
  const q = new URLSearchParams(window.location.search);
  const v = q.get("view");
  return { view: VIEWS.some((x) => x.id === v) ? (v as View) : "risk", flood: q.get("flood") };
};

export function MapViews({ lang, checkRequest, children }: { lang: Language; checkRequest: number; children: React.ReactNode }) {
  const bn = lang === "bn";
  const [{ view, flood }, set] = useState<{ view: View; flood: string | null }>(read);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (view === "risk") url.searchParams.delete("view"); else url.searchParams.set("view", view);
    if (view === "risk" || view === "water" || !flood) url.searchParams.delete("flood"); else url.searchParams.set("flood", flood);
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  }, [view, flood]);
  // The menu can ask for a picture while this page is already open.
  useEffect(() => {
    const on = (e: Event) => set((s) => ({ ...s, view: (e as CustomEvent<View>).detail }));
    const back = () => set(read());
    window.addEventListener("rokkha:map-view", on);
    window.addEventListener("popstate", back);
    return () => { window.removeEventListener("rokkha:map-view", on); window.removeEventListener("popstate", back); };
  }, []);
  // "Check a place" needs the full map.
  useEffect(() => { if (checkRequest > 0) set((s) => ({ ...s, view: "risk" })); }, [checkRequest]);

  return (
    <div>
      <div role="tablist" aria-label={bn ? "মানচিত্রের ছবি" : "Map pictures"} className="grid grid-cols-5 gap-1 border-b border-rk-line bg-white px-1.5 py-1.5 lg:flex lg:justify-center lg:gap-2 lg:px-4">
        {VIEWS.map((v) => {
          const on = v.id === view;
          return (
            <button key={v.id} type="button" role="tab" aria-selected={on} onClick={() => set((s) => ({ ...s, view: v.id }))}
              className={`flex min-h-[54px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border-2 px-1 text-center text-[11.5px] font-bold leading-tight transition-colors lg:min-h-12 lg:flex-row lg:gap-2.5 lg:px-5 lg:text-[15.5px] ${on ? "border-[#165B43] bg-[#EAF7EF] text-[#165B43]" : "border-transparent text-rk-forest hover:bg-rk-secondary"}`}>
              <v.icon className="h-5 w-5 shrink-0 lg:h-6 lg:w-6" style={{ color: v.color }} aria-hidden="true" />
              <span>{bn ? v.bn : v.en}</span>
            </button>
          );
        })}
      </div>
      {view === "risk" ? children : <WaterMap lang={lang} view={view} flood={flood} onFlood={(id) => set((s) => ({ ...s, flood: id }))} />}
    </div>
  );
}
