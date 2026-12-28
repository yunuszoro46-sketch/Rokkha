"use client";

// "Data for experts" (/hydro): everything behind the forecast, one part at a time. ?part= opens a part directly;
// the older ?section= links (rain, rivers, sat, sources) open the live data.

import React, { useEffect, useMemo, useRef, useState } from "react";
import { HydroExplorer } from "@/components/hydro/HydroExplorer";
import type { Language } from "@/lib/translations";
import { loadExpertData, type ExpertData } from "./expertData";
import { makeLang } from "./kit";
import { InputsPart, ModelLab, ResultsPart, WholeSystem } from "./ModelParts";
import { ExperimentsPart, PhysicsPart, RescuePart, SeasonPart } from "./WorldParts";

const PARTS = [
  { id: "system", en: "Whole system", bn: "পুরো সিস্টেম" }, { id: "live", en: "Live data", bn: "লাইভ তথ্য" }, { id: "inputs", en: "Inputs", bn: "ইনপুট" },
  { id: "model", en: "Run the model", bn: "মডেল চালান" }, { id: "results", en: "Test results", bn: "পরীক্ষার ফল" }, { id: "season", en: "Play a season", bn: "মৌসুম চালান" },
  { id: "physics", en: "Physics", bn: "পদার্থবিদ্যা" }, { id: "rescue", en: "Rescue maths", bn: "উদ্ধারের হিসাব" }, { id: "experiments", en: "Experiments", bn: "পরীক্ষা-নিরীক্ষা" },
] as const;
type Part = (typeof PARTS)[number]["id"];
const VIEWS = { system: WholeSystem, inputs: InputsPart, model: ModelLab, results: ResultsPart, season: SeasonPart, physics: PhysicsPart, rescue: RescuePart, experiments: ExperimentsPart };

export function ExpertPage({ lang }: { lang: Language }) {
  const L = useMemo(() => makeLang(lang === "bn"), [lang]);
  const { tr } = L;
  const [part, setPart] = useState<Part>("system");
  const [data, setData] = useState<ExpertData | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    const asked = new URLSearchParams(window.location.search);
    if (asked.get("section")) setPart("live");
    else if (PARTS.some((p) => p.id === asked.get("part"))) setPart(asked.get("part") as Part);
  }, []);
  useEffect(() => {
    let gone = false;
    setFailed(false);
    loadExpertData().then((d) => { if (!gone) setData(d); }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [attempt]);
  useEffect(() => { // on a phone the row scrolls sideways: keep the open part in sight
    const row = nav.current, on = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && on) row.scrollTo({ left: on.offsetLeft - row.clientWidth / 2 + on.clientWidth / 2 });
  }, [part]);

  const open = (id: Part) => {
    setPart(id);
    window.history.replaceState(window.history.state, "", `/hydro?part=${id}`);
  };
  const View = part === "live" ? null : VIEWS[part];
  return (
    <div className="mx-auto max-w-[1180px] px-4 py-6 md:px-6 md:py-10">
      <header>
        <h1 className="text-[28px] font-extrabold leading-tight text-rk-forest md:text-[36px]">{tr("Data for experts", "বিশেষজ্ঞদের জন্য তথ্য")}</h1>
        <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-rk-ink">
          {tr("Everything behind Rokkha's flood forecast and rescue advice: the data, the mathematics, the model itself and its mistakes. Press play, move a slider, or open the numbers under any chart. None of this is an official warning.",
            "রক্ষার বন্যা-পূর্বাভাস ও উদ্ধার-পরামর্শের পেছনের সবকিছু: তথ্য, গণিত, মডেল এবং তার ভুল। চালান চাপুন, স্লাইডার সরান, বা যেকোনো চার্টের নিচে সংখ্যা দেখুন। কোনোটিই সরকারি সতর্কতা নয়।")}
        </p>
      </header>
      <nav ref={nav} aria-label={tr("Parts of this page", "এই পাতার অংশ")} className="relative -mx-4 mt-5 flex gap-1.5 overflow-x-auto px-4 pb-2 md:mx-0 md:flex-wrap md:px-0">
        {PARTS.map((p) => (
          <button key={p.id} type="button" aria-current={part === p.id ? "true" : undefined} onClick={() => open(p.id)}
            className={`min-h-11 shrink-0 rounded-xl border px-3.5 text-[14px] font-bold ${part === p.id ? "border-rk-forest bg-rk-forest text-white" : "border-rk-line bg-white text-rk-forest hover:bg-rk-secondary"}`}>
            {tr(p.en, p.bn)}
          </button>
        ))}
      </nav>
      <div className="mt-4" data-part={part}>
        {!View ? <HydroExplorer lang={lang} embedded /> : data ? <View data={data} L={L} />
          : failed ? <p role="alert" className="text-[14px] text-rk-ink">{tr("The data could not be loaded.", "তথ্য আনা যায়নি।")} <button type="button" onClick={() => setAttempt((a) => a + 1)} className="min-h-10 font-bold text-rk-brand-strong underline">{tr("Try again", "আবার চেষ্টা করুন")}</button></p>
            : <p role="status" className="min-h-[60vh] text-[14px] text-rk-muted">{tr("Loading the data…", "তথ্য আসছে…")}</p>}
      </div>
    </div>
  );
}
