"use client";

// Data for experts: the whole system at a glance, the 15 inputs, the model running live, and how it did in tests.

import React, { useEffect, useMemo, useState } from "react";
import { API_BASE } from "@/services/common/client";
import { dhakaToday } from "@/lib/dates";
import { GROUPS, INPUTS, levelOf, score, treePath, type ExpertData, type Inputs, type Level } from "./expertData";
import { C, Card, Choice, Donut, Formula, HeatGrid, PlayBar, Plot, Rows, Slider, Stat, TableView, pct, usePlayer, type Lang } from "./kit";

export interface PartProps { data: ExpertData; L: Lang }
export const LEVEL: Record<Level, { en: string; bn: string; color: string }> = {
  low: { en: "Low risk", bn: "কম ঝুঁকি", color: "#8FA396" }, get_ready: { en: "Get ready", bn: "প্রস্তুত থাকুন", color: C.watch }, danger: { en: "Danger", bn: "বিপদ", color: C.alert },
};
const MONTHS = { en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], bn: ["জানু", "ফেব্রু", "মার্চ", "এপ্রি", "মে", "জুন", "জুলাই", "আগ", "সেপ্টে", "অক্টো", "নভে", "ডিসে"] };
export const month = (m: number, bn: boolean) => (bn ? MONTHS.bn : MONTHS.en)[m - 1];
const group = (v: number) => v.toLocaleString("en-US");

// ───────────── The whole system ─────────────
export function WholeSystem({ data, L }: PartProps) {
  const { tr, n, bn } = L;
  const all = Object.values(data.rows).reduce((a, r) => ({ rows: a.rows + r.rows, floods: a.floods + r.floods }), { rows: 0, floods: 0 });
  const col = (x: number, items: { t: string; s: string; c: string }[]) => items.map((b, i) => ({ ...b, x, y: items.length === 1 ? 134 : 14 + i * (items.length === 4 ? 76 : 152) }));
  const boxes = [
    ...col(10, [
      { t: tr("Rain", "বৃষ্টি"), s: tr("ERA5 + GFS, every district", "ERA5 + GFS, প্রতিটি জেলা"), c: C.water }, { t: tr("River flow", "নদীর প্রবাহ"), s: tr("GloFAS model, 9 points", "GloFAS মডেল, ৯টি বিন্দু"), c: C.water },
      { t: tr("Radar satellite", "রাডার স্যাটেলাইট"), s: tr("Sentinel-1 flood maps", "Sentinel-1, বন্যা-মানচিত্র GFM"), c: C.sky }, { t: tr("Flood zones", "বন্যা-এলাকা"), s: tr("JRC 10- and 100-year maps", "JRC ১০ ও ১০০ বছরের মানচিত্র"), c: C.simple },
    ]),
    ...col(262, [{ t: tr("15 inputs", "১৫টি ইনপুট"), s: tr("only data before the day", "শুধু আগের দিনের তথ্য"), c: C.ink }]),
    ...col(462, [{ t: tr("49 trees", "৪৯টি গাছ"), s: tr("each adds one vote", "প্রতিটি একটি ভোট দেয়"), c: C.model }]),
    ...col(662, [{ t: tr("Calibration", "ক্যালিব্রেশন"), s: tr("score becomes a chance", "স্কোর থেকে সম্ভাবনা"), c: C.model }]),
    ...col(862, [{ t: tr("Map and alerts", "মানচিত্র ও সতর্কতা"), s: tr("for people", "মানুষের জন্য"), c: C.ink }, { t: tr("Rescue room", "উদ্ধার কক্ষ"), s: tr("a person decides", "সিদ্ধান্ত মানুষের"), c: C.alert }]),
  ];
  const W = 178, H = 52;
  const wires = [...[0, 1, 2, 3].map((i) => [i, 4]), [4, 5], [5, 6], [6, 7], [6, 8]].map(([a, b]) => {
    const A = boxes[a], B = boxes[b], x1 = A.x + W, y1 = A.y + H / 2, x2 = B.x, y2 = B.y + H / 2, m = (x1 + x2) / 2;
    return `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}`;
  });
  return (
    <div className="space-y-5">
      <Card title={tr("From rain and radar to a rescue team", "বৃষ্টি ও রাডার থেকে উদ্ধার দল")}
        lead={tr("Once a day, for 56 districts, the system turns four kinds of measurements into one number: the chance that a satellite passing over the district that day would see flooding.",
          "দিনে একবার, ৫৬টি জেলার জন্য, চার ধরনের তথ্য থেকে একটি সংখ্যা তৈরি হয়: ওই দিন জেলার উপর দিয়ে যাওয়া স্যাটেলাইট বন্যা দেখার সম্ভাবনা।")}
        note={tr("The rain, river and radar products are made by ECMWF, NOAA and Copernicus. Rokkha's own work starts at the 15 inputs. 8 districts have no usable satellite record and get no forecast.",
          "বৃষ্টি, নদী ও রাডারের তথ্য তৈরি করে ECMWF, NOAA ও Copernicus। রক্ষার নিজের কাজ শুরু ১৫টি ইনপুট থেকে। ৮টি জেলার ব্যবহারযোগ্য স্যাটেলাইট রেকর্ড নেই, তাই পূর্বাভাসও নেই।")}>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={tr("System diagram", "সিস্টেমের চিত্র")}>
          <svg viewBox="0 0 1050 306" className="h-auto w-full min-w-[860px]" role="img" aria-label={tr("Rain, river flow, radar satellite and flood zones become 15 inputs, then 49 trees, then a calibrated chance, then the map, alerts and the rescue room", "বৃষ্টি, নদী, রাডার ও বন্যা-এলাকা থেকে ১৫টি ইনপুট, ৪৯টি গাছ, সম্ভাবনা, তারপর মানচিত্র, সতর্কতা ও উদ্ধার কক্ষ")}>
            {wires.map((d, i) => <g key={d}><path d={d} fill="none" stroke="#C9D3CB" strokeWidth="2" /><path d={d} fill="none" stroke={C.model} strokeWidth="4" strokeLinecap="round" className="rk-flow" style={{ animationDelay: `${(i % 4) * -0.6}s` }} /></g>)}
            {boxes.map((b) => <g key={b.t}><rect x={b.x} y={b.y} width={W} height={H} rx="12" fill="#fff" stroke="#D6CFBF" strokeWidth="1.5" /><circle cx={b.x + 16} cy={b.y + 20} r="5" fill={b.c} /><text x={b.x + 28} y={b.y + 24.5} fontSize="14.5" fontWeight="800" fill="#173D32">{b.t}</text><text x={b.x + 12} y={b.y + 42} fontSize="11.5" fill="#4F5F53">{b.s}</text></g>)}
          </svg>
        </div>
      </Card>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat value={n(group(all.rows))} label={tr("satellite passes with a flood answer, 2016–2025", "বন্যার উত্তরসহ স্যাটেলাইট ছবি, ২০১৬–২০২৫")} />
        <Stat value={n(all.floods)} label={tr("of them showed a flood", "এর মধ্যে বন্যা দেখা গেছে")} />
        <Stat value={n(56)} label={tr("districts forecast each day", "জেলার পূর্বাভাস প্রতিদিন")} />
        <Stat value={n(data.trees.length)} label={tr("decision trees in the model", "মডেলে ডিসিশন ট্রি")} />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title={tr("How the passes were used", "ছবিগুলো কীভাবে ব্যবহার হয়েছে")} note={tr("No year is in two groups. The model never saw 2023, 2024 or 2025 while it was being made.", "কোনো বছর দুই ভাগে নেই। তৈরির সময় মডেল ২০২৩, ২০২৪ বা ২০২৫ দেখেনি।")}>
          <Donut caption={tr("Passes by use", "ব্যবহার অনুযায়ী ছবি")} middle={n(group(all.rows))} under={tr("passes", "ছবি")} parts={[
            { label: tr("to learn from (2016–2021)", "শেখার জন্য (২০১৬–২০২১)"), value: data.rows.train_2016_2021.rows, color: C.model, show: n(group(data.rows.train_2016_2021.rows)) },
            { label: tr("to tune with (2022)", "ঠিকঠাক করতে (২০২২)"), value: data.rows.validation_2022.rows, color: C.water, show: n(group(data.rows.validation_2022.rows)) },
            { label: tr("to test on (2023–2024)", "পরীক্ষার জন্য (২০২৩–২০২৪)"), value: data.rows.test_2023_2024.rows, color: C.simple, show: n(group(data.rows.test_2023_2024.rows)) },
            { label: tr("a later check (2025)", "পরের যাচাই (২০২৫)"), value: data.rows.check_2025.rows, color: C.sky, show: n(group(data.rows.check_2025.rows)) },
          ]} />
        </Card>
        <Card title={tr("Floods are rare, and that makes this hard", "বন্যা বিরল, তাই কাজটি কঠিন")} note={tr("A model that always said \"no flood\" would be right 97% of the time and useless. That is why plain accuracy is not reported anywhere on this page.", "যে মডেল সবসময় \"বন্যা নেই\" বলে, সে ৯৭% সময় ঠিক, কিন্তু অকেজো। তাই এই পাতায় সাধারণ নির্ভুলতার হার দেওয়া হয়নি।")}>
          <Donut caption={tr("Passes with and without a flood", "বন্যাসহ ও বন্যাহীন ছবি")} middle={n(pct(all.floods / all.rows, 1))} under={tr("flooded", "বন্যা")} parts={[
            { label: tr("showed a flood", "বন্যা দেখা গেছে"), value: all.floods, color: C.simple, show: n(all.floods) },
            { label: tr("showed no flood", "বন্যা নেই"), value: all.rows - all.floods, color: "#B9C6BE", show: n(group(all.rows - all.floods)) },
          ]} />
        </Card>
        <Card title={tr("Floods seen by satellite, year by year", "বছরভেদে স্যাটেলাইটে দেখা বন্যা")}>
          <Plot L={L} caption={tr("Flooded passes per year", "বছরে বন্যার ছবি")} x={[2015.4, 2025.6]} y={[0, 130]} xTicks={data.by_year.map((y) => y[0]).filter((y) => y % 3 === 1)} yTicks={[0, 40, 80, 120]} fx={(v) => n(v)} fy={(v) => n(v)} yLabel={tr("district passes with a flood", "বন্যাসহ জেলা-ছবি")}
            bars={{ label: tr("Floods", "বন্যা"), color: C.water, points: data.by_year.map((y) => [y[0], y[2]]) }} />
        </Card>
        <Card title={tr("When it floods", "কখন বন্যা হয়")}>
          <Plot L={L} caption={tr("Share of passes that showed a flood, by month", "মাসভেদে বন্যা দেখা ছবির হার")} x={[3.4, 11.6]} y={[0, 0.08]} xTicks={[4, 5, 6, 7, 8, 9, 10, 11]} yTicks={[0, 0.02, 0.04, 0.06, 0.08]} fx={(v) => month(Math.round(v), bn)} fy={(v) => n(pct(v, v && v * 100 % 1 ? 1 : 0))} yLabel={tr("share of passes with a flood", "বন্যাসহ ছবির হার")}
            bars={{ label: tr("Flood rate", "বন্যার হার"), color: C.water, points: data.by_month.map((m) => [m[0], m[2] / m[1]]) }} />
        </Card>
      </div>
    </div>
  );
}

// ───────────── The 15 inputs ─────────────
export function InputsPart({ data, L }: PartProps) {
  const { tr, n, bn } = L;
  const [picked, setPicked] = useState("max_flooded_share_14d");
  const input = INPUTS.find((i) => i.id === picked)!;
  const rows = data.response[picked];
  const top = Math.max(...rows.map((r) => r[3]));
  const step = top > 0.2 ? 0.1 : top > 0.08 ? 0.05 : 0.02;
  const ticks = Array.from({ length: Math.ceil(top / step) + 1 }, (_, i) => i * step);
  const show = (v: number) => (picked === "month" ? month(Math.round(v), bn) : input.share ? n(pct(v, 1)) : n(Math.abs(v) >= 20 ? Math.round(v) : v.toFixed(Math.abs(v) < 5 ? 2 : 1)));
  return (
    <div className="space-y-5">
      <Card title={tr("The 15 numbers the model reads", "মডেল যে ১৫টি সংখ্যা পড়ে")}
        lead={tr("For a forecast about day D, every number comes from before day D. The same code makes them for training and for the live forecast. Pick one to see how floods followed it.",
          "D দিনের পূর্বাভাসের জন্য প্রতিটি সংখ্যা D দিনের আগের। প্রশিক্ষণ ও লাইভ পূর্বাভাস, দুটোতেই একই কোড। একটি বেছে নিয়ে দেখুন তার সঙ্গে বন্যার সম্পর্ক।")}
        note={tr("The bar is the input's share of the model's total gain: how much its splits improved the fit. It says what the model leans on, not what causes floods.",
          "বারটি মোট gain-এ ওই ইনপুটের অংশ: তার বিভাজন মডেলকে কতটা উন্নত করেছে। এটি বলে মডেল কীসের উপর ভর করে, বন্যার কারণ কী তা নয়।")}>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <ul className="max-h-[560px] space-y-1 overflow-y-auto pr-1" aria-label={tr("Inputs", "ইনপুট")}>
            {[...INPUTS].sort((a, b) => data.importance[b.id] - data.importance[a.id]).map((i) => (
              <li key={i.id}>
                <button type="button" aria-pressed={i.id === picked} onClick={() => setPicked(i.id)} className={`grid w-full grid-cols-[1fr_128px] items-center gap-3 rounded-xl border px-3 py-2 text-left ${i.id === picked ? "border-rk-brand bg-rk-brand-soft" : "border-transparent hover:bg-rk-page"}`}>
                  <span className="min-w-0"><span className="block text-[13.5px] font-bold leading-snug text-rk-forest">{tr(i.name.en, i.name.bn)} <span className="font-normal text-rk-muted">· {tr(GROUPS[i.group].en, GROUPS[i.group].bn)}</span></span><span className="block text-[12px] leading-snug text-rk-muted">{tr(i.how.en, i.how.bn)}</span></span>
                  <span className="flex items-center gap-1.5"><span className="h-2.5 rounded-r-[4px]" style={{ width: `${(data.importance[i.id] / 0.351) * 78}px`, background: C.model }} /><span className="font-mono text-[11.5px] tabular-nums text-rk-ink">{n(pct(data.importance[i.id], 1))}</span></span>
                </button>
              </li>
            ))}
          </ul>
          <div className="min-w-0 space-y-4">
            <h4 className="text-[15px] font-extrabold text-rk-forest">{tr(input.name.en, input.name.bn)}</h4>
            {input.formula && <Formula name={input.formula}>{input.group === "rain" ? tr("r is the rain of one day in mm. If any day is missing the total stays empty, never too small.", "r এক দিনের বৃষ্টি (মিমি)। কোনো দিনের তথ্য না থাকলে যোগফল খালি থাকে, কখনও কম দেখানো হয় না।") : tr("Q is the modelled river flow of one day in m³/s.", "Q এক দিনের মডেল নদী-প্রবাহ (ঘনমিটার/সেকেন্ড)।")}</Formula>}
            <Plot key={picked} L={L} caption={tr(`How often it flooded, by ${input.name.en.toLowerCase()}`, `${input.name.bn} অনুযায়ী বন্যার হার`)} height={230} x={[-0.6, rows.length - 0.4]} y={[0, ticks[ticks.length - 1] || 0.02]} xTicks={rows.map((_, i) => i).filter((i) => rows.length <= 8 || i % 3 === 0)} yTicks={ticks}
              fx={(v) => { const r = rows[Math.round(v)]; return r ? show(picked === "month" ? r[0] + 0.5 : r[0]) : ""; }} fy={(v) => n(pct(v, v * 100 % 1 > 0.05 && v * 100 % 1 < 0.95 ? 1 : 0))}
              yLabel={tr("share of training days that flooded", "প্রশিক্ষণের দিনে বন্যার হার")} xLabel={picked === "month" ? undefined : tr(`from low to high (${input.unit || "value"})`, `কম থেকে বেশি (${input.unit || "মান"})`)}
              tip={(v) => { const r = rows[Math.round(v)]; return r ? [picked === "month" ? show(r[0] + 0.5) : `${show(r[0])} – ${show(r[1])}`, `${tr("Flooded", "বন্যা")}: ${n(pct(r[3], 1))}`, `${n(group(r[2]))} ${tr("days", "দিন")}`] : null; }}
              bars={{ label: tr("Flood rate", "বন্যার হার"), color: C.model, points: rows.map((r, i) => [i, r[3]]) }} />
            <p className="text-[12.5px] leading-relaxed text-rk-muted">{tr("Training days, 2016–2021, sorted by this input and cut into equal groups. Days with the same value stay together, so some inputs have fewer groups.", "প্রশিক্ষণের দিনগুলো (২০১৬–২০২১) এই ইনপুট অনুযায়ী সাজিয়ে সমান ভাগে ভাগ করা। একই মানের দিন একসঙ্গে থাকে, তাই কিছু ইনপুটে ভাগ কম।")}</p>
          </div>
        </div>
      </Card>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Card title={tr("Which inputs move together", "কোন ইনপুট একসঙ্গে বাড়ে-কমে")} lead={tr("Rank correlation between every pair, from −1 (opposite, orange) through 0 (unrelated, pale) to +1 (together, blue).", "প্রতি জোড়ার র‍্যাঙ্ক-সম্পর্ক: −১ (বিপরীত, কমলা), ০ (সম্পর্ক নেই, ফিকে), +১ (একসঙ্গে, নীল)।")}>
          <HeatGrid L={L} caption={tr("Rank correlation of the 15 inputs", "১৫টি ইনপুটের র‍্যাঙ্ক-সম্পর্ক")} names={INPUTS.map((i) => tr(i.name.en.replace("Land in the ", ""), i.name.bn))} values={data.correlation} />
        </Card>
        <div className="space-y-5">
          <Card title={tr("What counts as a flood", "কাকে বন্যা ধরা হয়")} note={tr("A pass that saw less than half the district gets no answer at all. City waterlogging and floods shorter than the gap between passes are missed.", "যে ছবি জেলার অর্ধেকেরও কম দেখেছে, সেটির কোনো উত্তর নেই। শহরের জলাবদ্ধতা এবং দুই ছবির মাঝের ছোট বন্যা ধরা পড়ে না।")}>
            <Formula name="label">{tr("s is the share of the land the satellite could see that lay under unusual water. Normal rivers and seasonal water do not count.", "s হলো স্যাটেলাইট যে জমি দেখেছে তার যত অংশ অস্বাভাবিক পানির নিচে। স্বাভাবিক নদী ও মৌসুমি পানি ধরা হয় না।")}</Formula>
          </Card>
          <Card title={tr("How the correlation is worked out", "সম্পর্কটি কীভাবে হিসাব হয়")}>
            <Formula name="spearman">{tr("Spearman's rank correlation: it compares orderings, so one extreme day cannot dominate.", "স্পিয়ারম্যানের র‍্যাঙ্ক-সম্পর্ক: ক্রম তুলনা করে, তাই একটি চরম দিন ফল বদলে দিতে পারে না।")}</Formula>
          </Card>
        </div>
      </div>
    </div>
  );
}

// ───────────── The model, running ─────────────
interface LiveRow { pcode: string; name: string; probability: number | null; features?: Record<string, number | null> }

export function ModelLab({ data, L }: PartProps) {
  const { tr, n } = L;
  const [live, setLive] = useState<{ day: string; rows: LiveRow[] } | null | "failed">(null);
  const [from, setFrom] = useState("example:caught");
  const [x, setX] = useState<Inputs>(data.examples[0].x);
  const [changed, setChanged] = useState(false);
  const [tree, setTree] = useState(0);

  useEffect(() => {
    let gone = false;
    const day = dhakaToday();
    fetch(`${API_BASE}/predictions?target_date=${day}`).then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { if (!gone) setLive({ day, rows: (d.predictions as LiveRow[]).filter((p) => p.features && p.probability != null).sort((a, b) => a.name.localeCompare(b.name)) }); })
      .catch(() => { if (!gone) setLive("failed"); });
    return () => { gone = true; };
  }, []);

  const rows = live && live !== "failed" ? live.rows : [];
  const choose = (id: string) => {
    const [kind, key] = id.split(":");
    const next = kind === "example" ? data.examples.find((e) => e.kind === key)?.x : data.features.map((f) => rows.find((r) => r.pcode === key)?.features?.[f] ?? null);
    if (next) { setFrom(id); setX(next); setChanged(false); }
  };
  const result = useMemo(() => score(data, x), [data, x]);
  const level = levelOf(result.chance, data.thresholds);
  const last = data.trees.length;
  const player = usePlayer(last, 14, x.join());
  const shown = result.totals[player.at];
  const low = Math.floor(Math.min(...result.totals, -4)), high = Math.ceil(Math.max(...result.totals, 0.5));
  const example = data.examples.find((e) => from === `example:${e.kind}`);
  const kindName = { caught: tr("a new flood it caught", "নতুন বন্যা, ধরা পড়েছে"), missed: tr("a flood it missed", "বন্যা, ধরা পড়েনি"), false_alarm: tr("a false alarm", "ভুল সতর্কতা"), dry: tr("a quiet day", "শান্ত দিন") };
  const set = (i: number, v: number) => { setX((old) => old.map((o, k) => (k === i ? v : o))); setChanged(true); };
  const show = (i: number, v: number | null) => { const d = INPUTS[i]; return v == null ? tr("none", "নেই") : `${n(d.share ? (v * 100).toFixed(1) : Number.isInteger(v) ? v : v.toFixed(Math.abs(v) < 10 ? 2 : 1))}${d.unit === "%" ? "%" : d.unit && d.unit !== "d" && !d.unit.startsWith("log") ? ` ${d.unit}` : ""}`; };

  return (
    <div className="space-y-5">
      <Card title={tr("Run the real model yourself", "আসল মডেলটি নিজে চালান")}
        lead={tr("These are the actual 49 trees of the delivered model, working in your browser. Start from a real day, then move any input and watch the chance change.",
          "এগুলো চালু মডেলের আসল ৪৯টি গাছ, আপনার ব্রাউজারেই চলছে। একটি সত্যিকারের দিন থেকে শুরু করুন, তারপর যেকোনো ইনপুট বদলে সম্ভাবনার পরিবর্তন দেখুন।")}
        note={tr("A tool for understanding the model. A result made with moved sliders is not a forecast and not a warning. Impossible combinations (3-day rain above 7-day rain) are allowed, but the model has never seen them.",
          "এটি মডেল বোঝার জন্য। স্লাইডার বদলে পাওয়া ফল পূর্বাভাস বা সতর্কতা নয়। অসম্ভব মিলও (৭ দিনের চেয়ে ৩ দিনে বেশি বৃষ্টি) দেওয়া যায়, তবে মডেল এমন কিছু কখনও দেখেনি।")}>
        <label className="block text-[13px] font-semibold text-rk-forest">{tr("Start from", "শুরু করুন")}
          <select value={from} onChange={(e) => choose(e.target.value)} className="mt-1 block min-h-11 w-full max-w-lg rounded-lg border border-rk-line bg-white px-3 text-[14px] font-normal text-rk-ink">
            <optgroup label={tr("Real test days", "পরীক্ষার সত্যিকারের দিন")}>{data.examples.map((e) => <option key={e.kind} value={`example:${e.kind}`}>{`${e.district}, ${n(e.date)}: ${kindName[e.kind]}`}</option>)}</optgroup>
            {rows.length > 0 && <optgroup label={tr("Today's inputs, live", "আজকের ইনপুট, লাইভ")}>{rows.map((r) => <option key={r.pcode} value={`live:${r.pcode}`}>{`${r.name}, ${tr("today", "আজ")}`}</option>)}</optgroup>}
          </select>
        </label>
        {live === "failed" && <p className="mt-1.5 text-[12.5px] text-rk-muted">{tr("Today's inputs could not be loaded, so only the test days are offered.", "আজকের ইনপুট আনা যায়নি, তাই শুধু পরীক্ষার দিনগুলো দেওয়া হলো।")}</p>}

        <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <div className="grid grid-cols-1 content-start gap-x-5 gap-y-1.5 sm:grid-cols-2">
            {INPUTS.map((d, i) => { const [min, , max] = data.ranges[i]; const whole = d.id === "month" || d.id === "days_since_last_observation"; return <Slider key={d.id} label={tr(d.name.en, d.name.bn)} min={min} max={max} step={whole ? 1 : (max - min) / 400} value={Math.min(max, Math.max(min, x[i] ?? min))} show={show(i, x[i])} onChange={(v) => set(i, whole ? v : Math.round(v * 10000) / 10000)} />; })}
          </div>
          <div className="order-first min-w-0 space-y-4 lg:order-none">
            <div className="rounded-2xl p-4 text-white" style={{ background: "#173D32" }} aria-live="polite">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div><div className="text-[13px] text-white/80">{tr("Chance the satellite sees a flood", "স্যাটেলাইটে বন্যা দেখার সম্ভাবনা")}</div><div className="text-[44px] font-extrabold leading-none tabular-nums" data-testid="lab-chance">{n(pct(result.chance, result.chance > 0 && result.chance < 0.1 ? 1 : 0))}</div></div>
                <span className="rounded-full px-3 py-1.5 text-[14px] font-extrabold" style={{ background: LEVEL[level].color, color: level === "danger" ? "#fff" : "#173D32" }}>{tr(LEVEL[level].en, LEVEL[level].bn)}</span>
              </div>
              <p className="mt-2 text-[12.5px] text-white/85">
                {changed ? tr("Changed by you: not a real day.", "আপনার বদলানো: সত্যিকারের দিন নয়।") : example ? tr(`What happened: the satellite saw ${pct(example.flooded_share, 1)} under water (10% counts as a flood).`, `যা হয়েছিল: স্যাটেলাইট ${n(pct(example.flooded_share, 1))} পানির নিচে দেখেছে (১০% হলে বন্যা)।`) : tr("Live inputs of today, the same as the server used.", "আজকের লাইভ ইনপুট, সার্ভার যা ব্যবহার করেছে।")}
              </p>
            </div>
            <div>
              <h4 className="mb-1 text-[14px] font-extrabold text-rk-forest">{tr("49 trees vote, one after another", "৪৯টি গাছ একের পর এক ভোট দেয়")}</h4>
              <Plot L={L} height={220} caption={tr("Running total of the votes", "ভোটের চলমান যোগফল")} x={[0, last]} y={[low, high]} xTicks={[0, 10, 20, 30, 40, 49]} yTicks={Array.from({ length: Math.floor((high - low) / 2) + 1 }, (_, i) => low + i * 2)} fx={(v) => n(Math.round(v))} fy={(v) => n(Number.isInteger(v) ? v : v.toFixed(2))} yLabel={tr("running total (log-odds)", "চলমান যোগফল (লগ-অডস)")} xLabel={tr("trees counted", "গোনা গাছ")}
                rules={[{ y: 0, label: tr("0 = an even chance", "০ = সমান সম্ভাবনা"), color: C.quiet }]} until={player.at} mark={{ x: player.at, y: shown, color: C.model }} lines={[{ label: tr("Total", "যোগফল"), color: C.model, step: true, area: false, points: result.totals.map((t, i) => [i, t]) }]} />
              <PlayBar L={L} player={player} last={last} label={tr("Trees counted", "গোনা গাছ")} show={`${n(player.at)} ${tr("trees", "গাছ")}`} />
            </div>
            <p className="text-[13px] leading-relaxed text-rk-ink">{tr(`Start ${result.start.toFixed(2)}, all votes ${(result.totals[last] - result.start).toFixed(2)}, total ${result.totals[last].toFixed(2)}. That is a raw score of ${pct(result.raw, 1)}, which calibration turns into ${pct(result.chance, 1)}.`,
              `শুরু ${n(result.start.toFixed(2))}, সব ভোট ${n((result.totals[last] - result.start).toFixed(2))}, যোগফল ${n(result.totals[last].toFixed(2))}। এটি কাঁচা স্কোর ${n(pct(result.raw, 1))}, ক্যালিব্রেশনের পর ${n(pct(result.chance, 1))}।`)}</p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title={tr("Look inside one tree", "একটি গাছের ভেতরে দেখুন")} lead={tr("Each tree asks up to three questions. The green path is where the inputs above lead.", "প্রতিটি গাছ সর্বোচ্চ তিনটি প্রশ্ন করে। উপরের ইনপুট সবুজ পথে যায়।")}>
          <Slider label={tr("Tree", "গাছ")} min={1} max={last} step={1} value={tree + 1} show={`${n(tree + 1)} / ${n(last)}`} onChange={(v) => setTree(v - 1)} />
          <TreePicture data={data} x={x} index={tree} L={L} />
        </Card>
        <Card title={tr("From raw score to an honest chance", "কাঁচা স্কোর থেকে সৎ সম্ভাবনা")} lead={tr("A raw score is only good for ranking. Calibration maps it to how often days with that score really flooded in 2022.", "কাঁচা স্কোর শুধু ক্রম সাজাতে কাজে লাগে। ক্যালিব্রেশন দেখে ২০২২ সালে ওই স্কোরের দিনে কতবার সত্যিই বন্যা হয়েছিল।")}>
          <Plot L={L} height={250} caption={tr("Calibration curve", "ক্যালিব্রেশন রেখা")} x={[0, 1]} y={[0, 1]} xTicks={[0, 0.25, 0.5, 0.75, 1]} yTicks={[0, 0.25, 0.5, 0.75, 1]} fx={(v) => n(pct(v))} fy={(v) => n(pct(v))} xLabel={tr("raw score", "কাঁচা স্কোর")} yLabel={tr("calibrated chance", "ক্যালিব্রেটেড সম্ভাবনা")} mark={{ x: result.raw, y: result.chance, color: C.simple }}
            rules={[{ y: data.thresholds.watch, label: tr(`Get ready ${pct(data.thresholds.watch, 1)}`, `প্রস্তুত থাকুন ${n(pct(data.thresholds.watch, 1))}`), color: C.watch }, { y: data.thresholds.alert, label: tr(`Danger ${pct(data.thresholds.alert, 1)}`, `বিপদ ${n(pct(data.thresholds.alert, 1))}`), color: C.alert }]} lines={[{ label: tr("Chance", "সম্ভাবনা"), color: C.model, points: data.calibration.x.map((v, i) => [v, data.calibration.y[i]]) }]} />
          <Formula name="iso">{tr("Isotonic regression: the closest curve that never goes down. The orange dot is the day above.", "আইসোটোনিক রিগ্রেশন: সবচেয়ে কাছের রেখা, যা কখনও নামে না। কমলা বিন্দুটি উপরের দিন।")}</Formula>
        </Card>
      </div>

      <Learning data={data} L={L} />

      <Card title={tr("The mathematics of the trees", "গাছগুলোর গণিত")} lead={tr("Gradient boosting: each new tree is fitted to the mistakes of all the trees before it.", "গ্রেডিয়েন্ট বুস্টিং: প্রতিটি নতুন গাছ আগের সব গাছের ভুল থেকে শেখে।")}
        note={tr(`Settings: depth ${data.settings.max_depth}, learning rate η = ${data.settings.eta}, λ = 1, each tree sees ${data.settings.subsample * 100}% of the days and ${data.settings.colsample_bytree * 100}% of the inputs. Twelve combinations were tried; the best PR-AUC on 2022 was kept.`,
          `সেটিং: গভীরতা ${n(data.settings.max_depth)}, শেখার হার η = ${n(data.settings.eta)}, λ = ১, প্রতিটি গাছ ${n(data.settings.subsample * 100)}% দিন ও ${n(data.settings.colsample_bytree * 100)}% ইনপুট দেখে। বারোটি মিল পরীক্ষা করে ২০২২ সালের সেরা PR-AUC রাখা হয়েছে।`)}>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Formula name="boost">{tr("The total of a starting value and 49 votes, squeezed between 0 and 1.", "শুরুর মান ও ৪৯টি ভোটের যোগফল, ০ থেকে ১-এর মধ্যে আনা।")}</Formula>
          <Formula name="loss">{tr("What training makes small: the surprise at each real outcome, plus a penalty on large votes.", "প্রশিক্ষণ যা কমায়: প্রতিটি আসল ফলে মডেলের বিস্ময়, সঙ্গে বড় ভোটের জরিমানা।")}</Formula>
          <Formula name="grad">{tr("For every day: the error g, and how uncertain the model still is, h.", "প্রতিটি দিনের ভুল g, এবং মডেল এখনও কতটা অনিশ্চিত, h।")}</Formula>
          <Formula name="leaf">{tr("The best vote of a leaf, from the sums G and H of the days in it.", "একটি পাতার সেরা ভোট, তাতে থাকা দিনগুলোর যোগফল G ও H থেকে।")}</Formula>
          <div className="md:col-span-2"><Formula name="gain">{tr("How good a question is: the improvement when its days are split left and right. The tree keeps the question with the largest gain.", "একটি প্রশ্ন কতটা ভালো: দিনগুলো বাম ও ডানে ভাগ করলে কতটা উন্নতি হয়। গাছ সবচেয়ে বেশি gain-এর প্রশ্নটি রাখে।")}</Formula></div>
        </div>
      </Card>
    </div>
  );
}

function TreePicture({ data, x, index, L }: PartProps & { x: Inputs; index: number }) {
  const { tr, n } = L;
  const tree = data.trees[index];
  const walked = treePath(tree, x), path = new Set(walked), last = walked[walked.length - 1];
  const nodes: { id: number; x: number; y: number; from?: { x: number; y: number; yes: boolean } }[] = [];
  const place = (id: number, depth: number, left: number, right: number, from?: { x: number; y: number; yes: boolean }) => {
    const at = { id, x: (left + right) / 2, y: 26 + depth * 78, from };
    nodes.push(at);
    if (tree.l[id] !== -1) { place(tree.l[id], depth + 1, left, at.x, { ...at, yes: true }); place(tree.r[id], depth + 1, at.x, right, { ...at, yes: false }); }
  };
  place(0, 0, 0, 640);
  const say = (id: number) => { const d = INPUTS[tree.f[id]]; const c = tree.c[id]; return `< ${n(d.share ? `${(c * 100).toFixed(1)}%` : Math.abs(c) >= 20 ? Math.round(c) : c.toFixed(Number.isInteger(c) ? 0 : 2))}${["mm", "km"].includes(d.unit) ? ` ${d.unit}` : ""}`; };
  const short = (id: number) => { const d = INPUTS[tree.f[id]]; return tr(d.name.en, d.name.bn).replace("Land in the ", "").replace("Highest flooded share, ", "Max flooded, ").replace("Distance to the river point", "River distance").replace("River against its month", "River vs month"); };
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={tr("Tree", "গাছ")}>
      <svg viewBox="0 0 640 296" className="h-auto w-full min-w-[500px]" role="img" aria-label={tr(`Tree ${index + 1}: the inputs end in a leaf that votes ${tree.c[last].toFixed(3)}`, `গাছ ${n(index + 1)}: ভোট ${n(tree.c[last].toFixed(3))}`)}>
        {nodes.map((d) => d.from && <g key={`w${d.id}`}><path d={`M${d.from.x} ${d.from.y + 17}V${(d.from.y + d.y) / 2 + 2}H${d.x}V${d.y - 17}`} fill="none" stroke={path.has(d.id) ? C.model : "#D3CCBC"} strokeWidth={path.has(d.id) ? 3.5 : 1.5} /><text x={(d.x + d.from.x) / 2} y={(d.from.y + d.y) / 2 - 3} textAnchor="middle" fontSize="10.5" fill={C.ink}>{d.from.yes ? tr("yes", "হ্যাঁ") : tr("no", "না")}</text></g>)}
        {nodes.map((d) => { const leaf = tree.l[d.id] === -1, on = path.has(d.id), w = leaf ? 60 : 146; return (
          <g key={d.id}>
            <rect x={d.x - w / 2} y={d.y - 18} width={w} height={36} rx="9" fill={on ? "#EAF3EE" : "#fff"} stroke={on ? C.model : "#D3CCBC"} strokeWidth={on ? 2.2 : 1.2} />
            {leaf ? <text x={d.x} y={d.y + 4} textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#173D32">{n(`${tree.c[d.id] > 0 ? "+" : ""}${tree.c[d.id].toFixed(2)}`)}</text>
              : <><text x={d.x} y={d.y - 3} textAnchor="middle" fontSize="11" fill={C.ink}>{short(d.id)}</text><text x={d.x} y={d.y + 11.5} textAnchor="middle" fontSize="12" fontWeight="700" fill="#173D32">{say(d.id)}</text></>}
          </g>); })}
      </svg>
    </div>
  );
}

function Learning({ data, L }: PartProps) {
  const { tr, n } = L;
  const last = data.learning.train.length;
  const player = usePlayer(last, 12, "learning");
  const at = Math.max(1, player.at);
  const lines = (which: 0 | 1) => ([["train", tr("Learned from (2016–2021)", "শেখার বছর (২০১৬–২০২১)"), C.model], ["validation", tr("Tuned on (2022)", "ঠিক করার বছর (২০২২)"), C.water], ["test", tr("Test (2023–2024)", "পরীক্ষা (২০২৩–২০২৪)"), C.simple]] as const)
    .map(([part, label, color]) => ({ label, color, points: data.learning[part].map((v, i) => [i + 1, v[which]] as [number, number]) }));
  return (
    <Card title={tr("Watch it learn, tree by tree", "গাছ ধরে ধরে শেখা দেখুন")} lead={tr("Left: the error falls as trees are added. Right: how well floods are ranked above quiet days.", "বামে: গাছ বাড়লে ভুল কমে। ডানে: শান্ত দিনের উপরে বন্যার দিন কতটা ভালোভাবে সাজানো হয়।")}
      note={tr(`Training stopped at ${last} trees, where 2022 was ranked best. The gap between the green and orange lines is honest: floods in new years are harder. These are raw scores; after calibration the test PR-AUC is ${data.periods.test.model.pr_auc}, because calibration gives many days the same chance.`,
        `${n(last)}টি গাছে থামা হয়েছে, যেখানে ২০২২ সবচেয়ে ভালো সাজানো হয়। সবুজ ও কমলা রেখার ফাঁকটি সত্যি: নতুন বছরের বন্যা কঠিন। এগুলো কাঁচা স্কোর; ক্যালিব্রেশনের পর পরীক্ষার PR-AUC ${n(data.periods.test.model.pr_auc)}, কারণ ক্যালিব্রেশনে অনেক দিনের সম্ভাবনা সমান হয়ে যায়।`)}>
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Plot L={L} caption={tr("Error (log loss)", "ভুল (লগ লস)")} yLabel={tr("error (log loss), lower is better", "ভুল (লগ লস), কম ভালো")} xLabel={tr("trees", "গাছ")} x={[1, last]} y={[0, 0.2]} xTicks={[1, 10, 20, 30, 40, 49]} yTicks={[0, 0.05, 0.1, 0.15, 0.2]} fx={(v) => n(Math.round(v))} fy={(v) => n(v.toFixed(2))} until={at} lines={lines(0)} />
        <Plot L={L} caption={tr("Ranking (PR-AUC)", "ক্রম (PR-AUC)")} yLabel={tr("ranking (PR-AUC), higher is better", "ক্রম (PR-AUC), বেশি ভালো")} xLabel={tr("trees", "গাছ")} x={[1, last]} y={[0, 1]} xTicks={[1, 10, 20, 30, 40, 49]} yTicks={[0, 0.25, 0.5, 0.75, 1]} fx={(v) => n(Math.round(v))} fy={(v) => n(v.toFixed(2))} until={at} lines={lines(1)} />
      </div>
      <div className="mt-3"><PlayBar L={L} player={player} last={last} label={tr("Trees added", "যোগ করা গাছ")} show={`${n(at)} ${tr("trees", "গাছ")}`} /></div>
    </Card>
  );
}

// ───────────── Test results ─────────────
export function ResultsPart({ data, L }: PartProps) {
  const { tr, n } = L;
  const [when, setWhen] = useState<"test" | "check">("test");
  const period = data.periods[when];
  const nearest = (cut: number) => period.sweep.reduce((b, r, i) => (Math.abs(r[0] - cut) < Math.abs(period.sweep[b][0] - cut) ? i : b), 0);
  const [index, setIndex] = useState(() => nearest(data.thresholds.watch));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the period changes
  useEffect(() => { setIndex(nearest(data.thresholds.watch)); }, [when]);
  const [cut, tp, fn, fp] = period.sweep[Math.min(index, period.sweep.length - 1)];
  const precision = tp / Math.max(1, tp + fp), recall = tp / (tp + fn), f1 = (2 * precision * recall) / (precision + recall || 1);
  const rocX = fp / (period.rows - period.floods);
  const values = data.experiments.value[when === "test" ? "test_2023_2024" : "check_2025"];
  const held = Object.entries(data.held_out_division).filter(([k]) => k !== "all divisions pooled").sort((a, b) => (b[1].pr_auc ?? -1) - (a[1].pr_auc ?? -1));
  const districts = [...data.districts].filter((d) => d[4] + d[5] > 0).sort((a, b) => b[4] + b[5] - a[4] - a[5]);
  const ends = [0, 0.25, 0.5, 0.75, 1];
  const lines = (which: "pr" | "roc") => [
    { label: "Rokkha", color: C.model, points: period.model[which][0].map((v, i) => [v, period.model[which][1][i]] as [number, number]) },
    { label: tr("Simple rule: still flooded?", "সহজ নিয়ম: এখনও ডোবা?"), color: C.simple, dash: true, points: period.persistence[which][0].map((v, i) => [v, period.persistence[which][1][i]] as [number, number]) },
  ];
  const bigHist = Math.max(...period.histogram.flood);
  return (
    <div className="space-y-5">
      <Choice<"test" | "check"> label={tr("Period", "সময়কাল")} value={when} onChange={setWhen} options={[{ id: "test", label: tr("Test years 2023–2024", "পরীক্ষার বছর ২০২৩–২০২৪") }, { id: "check", label: tr("Later check 2025", "পরের যাচাই ২০২৫") }]} />
      <Card title={tr("Move the warning line", "সতর্কতার সীমা সরান")} lead={tr("Warn earlier and you catch more floods but cry wolf more often. There is no free lunch; the site's two levels are two points on this trade.", "আগে সতর্ক করলে বেশি বন্যা ধরা পড়ে, কিন্তু ভুল সতর্কতাও বাড়ে। সাইটের দুটি স্তর এই লেনদেনের দুটি বিন্দু।")}
        note={tr(`${period.rows.toLocaleString("en-US")} real passes with ${period.floods} floods. A flood counts once per district and pass.`, `${n(period.rows.toLocaleString("en-US"))}টি আসল ছবি, ${n(period.floods)}টি বন্যা। প্রতি জেলা ও ছবিতে একটি বন্যা গোনা হয়।`)}>
        <div className="flex flex-wrap items-center gap-2">
          {(["watch", "alert"] as const).map((k) => <button key={k} type="button" aria-pressed={Math.abs(cut - data.thresholds[k]) < 0.0003} onClick={() => setIndex(nearest(data.thresholds[k]))} className="min-h-10 rounded-full border border-rk-line bg-white px-3.5 text-[13px] font-semibold text-rk-ink hover:bg-rk-secondary aria-pressed:border-rk-brand aria-pressed:bg-rk-brand aria-pressed:text-white">{k === "watch" ? tr("Get ready level", "প্রস্তুত থাকুন স্তর") : tr("Danger level", "বিপদ স্তর")}</button>)}
          <div className="min-w-[220px] flex-1"><Slider label={tr("Warn when the chance is at least", "সতর্ক করুন, সম্ভাবনা অন্তত")} min={0} max={period.sweep.length - 1} step={1} value={index} show={n(pct(cut, 1))} onChange={setIndex} /></div>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            <Donut caption={tr("Floods at this line", "এই সীমায় বন্যা")} middle={n(pct(recall))} under={tr("caught", "ধরা পড়েছে")} parts={[{ label: tr("floods caught", "বন্যা ধরা পড়েছে"), value: tp, color: C.model, show: n(tp) }, { label: tr("floods missed", "বন্যা ধরা পড়েনি"), value: fn, color: C.simple, show: n(fn) }]} />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Stat value={n(fp)} label={tr("false alarms", "ভুল সতর্কতা")} />
              <Stat value={n(pct(precision))} label={tr("of warnings came true", "সতর্কতা সত্যি হয়েছে")} />
              <Stat value={n(f1.toFixed(2))} label={tr("F₁, the balance", "F₁, ভারসাম্য")} />
            </div>
            <Formula name="prec">{tr("TP caught, FP false alarms, FN missed. P is precision, R is recall.", "TP ধরা পড়া, FP ভুল সতর্কতা, FN বাদ পড়া। P প্রিসিশন, R রিকল।")}</Formula>
          </div>
          <div>
            <Plot L={L} height={300} caption={tr("Precision against recall", "প্রিসিশন ও রিকল")} x={[0, 1]} y={[0, 1]} xTicks={ends} yTicks={ends} fx={(v) => n(pct(v))} fy={(v) => n(pct(v))} xLabel={tr("share of floods caught (recall)", "ধরা পড়া বন্যার হার (রিকল)")} yLabel={tr("share of warnings that came true (precision)", "সত্যি হওয়া সতর্কতার হার (প্রিসিশন)")} lines={lines("pr")} mark={{ x: recall, y: precision, color: C.model }} />
            <p className="mt-1 text-[13px] text-rk-ink">PR-AUC: <b>Rokkha {n(period.model.pr_auc)}</b>, {tr("simple rule", "সহজ নিয়ম")} {n(period.persistence.pr_auc)}, {tr("usual rate for the month", "মাসের সাধারণ হার")} {n(data.baselines[when].climatology)}, {tr("guessing", "আন্দাজ")} {n((period.floods / period.rows).toFixed(3))}.</p>
          </div>
        </div>
      </Card>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title={tr("Does 70% mean 70%?", "৭০% মানে কি ৭০%?")} lead={tr("Days are grouped by the chance they were given. On the dashed line, the chance is exactly right.", "দিনগুলো দেওয়া সম্ভাবনা অনুযায়ী ভাগ করা। ড্যাশ রেখায় থাকলে সম্ভাবনা একদম ঠিক।")} note={tr("Points under the line mean the model was too sure. Groups with few days jump around.", "রেখার নিচের বিন্দু মানে মডেল বেশি নিশ্চিত ছিল। কম দিনের ভাগ ওঠানামা করে।")}>
          <Plot L={L} height={270} caption={tr("Reliability", "নির্ভরযোগ্যতা")} x={[0, 1]} y={[0, 1]} xTicks={ends} yTicks={ends} fx={(v) => n(pct(v))} fy={(v) => n(pct(v))} xLabel={tr("chance given", "দেওয়া সম্ভাবনা")} yLabel={tr("how often it flooded", "কতবার বন্যা হয়েছে")} table={false}
            lines={[{ label: tr("Exactly right", "একদম ঠিক"), color: C.quiet, dash: true, points: [[0, 0], [1, 1]] }]} dots={[{ label: "Rokkha", color: C.model, r: 6, points: period.reliability.map((b) => [b.mean_predicted, b.observed_rate]) }]}
            tip={(v) => { const b = period.reliability.reduce((a, c) => (Math.abs(c.mean_predicted - v) < Math.abs(a.mean_predicted - v) ? c : a)); return [`${tr("Given", "দেওয়া")}: ${n(pct(b.mean_predicted, 1))}`, `${tr("Flooded", "বন্যা")}: ${n(pct(b.observed_rate, 1))}`, `${n(b.rows)} ${tr("days", "দিন")}`]; }} />
          <TableView L={L} caption={tr("Reliability", "নির্ভরযোগ্যতা")} head={[tr("Chance given", "দেওয়া সম্ভাবনা"), tr("Flooded", "বন্যা"), tr("Days", "দিন")]} rows={period.reliability.map((b) => [n(pct(b.mean_predicted, 1)), n(pct(b.observed_rate, 1)), n(b.rows)])} />
        </Card>
        <Card title={tr("What chance did real floods get?", "আসল বন্যাগুলো কত সম্ভাবনা পেয়েছিল?")} lead={tr("Each column counts real floods by the chance given that morning. Columns left of both lines are floods the model did not see coming.", "প্রতিটি স্তম্ভ ওই সকালে দেওয়া সম্ভাবনা অনুযায়ী আসল বন্যা গোনে। দুই রেখার বামের স্তম্ভগুলো: যে বন্যা মডেল বুঝতে পারেনি।")}>
          <Plot L={L} height={270} caption={tr("Floods by chance given", "দেওয়া সম্ভাবনা অনুযায়ী বন্যা")} x={[-0.01, 1.01]} y={[0, Math.ceil(bigHist / 10) * 10]} xTicks={ends} yTicks={Array.from({ length: Math.ceil(bigHist / 10) + 1 }, (_, i) => i * 10)} fx={(v) => n(pct(v))} fy={(v) => n(v)} xLabel={tr("chance given", "দেওয়া সম্ভাবনা")} yLabel={tr("real floods", "আসল বন্যা")}
            rules={[{ x: data.thresholds.watch, label: tr("Get ready", "প্রস্তুত"), color: C.watch }, { x: data.thresholds.alert, label: tr("Danger", "বিপদ"), color: C.alert }]} bars={{ label: tr("Floods", "বন্যা"), color: C.model, points: period.histogram.flood.map((v, i) => [(period.histogram.edges[i] + period.histogram.edges[i + 1]) / 2, v]) }} />
        </Card>
        <Card title={tr("Separating floods from quiet days", "বন্যা ও শান্ত দিন আলাদা করা")} note={tr("ROC looks flattering when floods are rare, because quiet days are easy. Trust the precision and recall chart above more.", "বন্যা বিরল হলে ROC বেশি ভালো দেখায়, কারণ শান্ত দিন চেনা সহজ। উপরের প্রিসিশন-রিকল চার্টে বেশি ভরসা করুন।")}>
          <Plot L={L} height={260} caption="ROC" x={[0, 1]} y={[0, 1]} xTicks={ends} yTicks={ends} fx={(v) => n(pct(v))} fy={(v) => n(pct(v))} xLabel={tr("quiet days wrongly flagged", "ভুলভাবে চিহ্নিত শান্ত দিন")} yLabel={tr("floods caught", "ধরা পড়া বন্যা")} lines={lines("roc")} mark={{ x: rocX, y: recall, color: C.model }} />
          <p className="mt-1 text-[13px] text-rk-ink">ROC-AUC: <b>Rokkha {n(period.model.roc_auc)}</b>, {tr("simple rule", "সহজ নিয়ম")} {n(period.persistence.roc_auc)}.</p>
        </Card>
        <Card title={tr("What is a warning worth?", "একটি সতর্কতার মূল্য কত?")} lead={tr("Acting early costs C, being caught out loses L. 1 is as good as knowing every flood in advance, 0 is no better than a fixed habit.", "আগে ব্যবস্থা নিতে খরচ C, অপ্রস্তুত থাকলে ক্ষতি L। ১ মানে সব বন্যা আগে জানা, ০ মানে সবসময় একই অভ্যাসের চেয়ে ভালো নয়।")}>
          <Plot L={L} height={200} caption={tr("Value of a warning", "সতর্কতার মূল্য")} x={[0.03, 0.52]} y={[0, 0.7]} xTicks={[0.05, 0.1, 0.2, 0.3, 0.4, 0.5]} yTicks={[0, 0.2, 0.4, 0.6]} fx={(v) => n(pct(v))} fy={(v) => n(v.toFixed(2))} xLabel={tr("cost of acting, as a share of the loss", "ক্ষতির তুলনায় ব্যবস্থার খরচ")} yLabel={tr("value", "মূল্য")} lines={[{ label: "Rokkha", color: C.model, points: values.map((v) => [v.cost_share, v.model]) }, { label: tr("Simple rule", "সহজ নিয়ম"), color: C.simple, dash: true, points: values.map((v) => [v.cost_share, v.simple_rule]) }]} />
          <Formula name="value">{tr("The cost-loss test (Richardson 2000). N passes, F floods.", "কস্ট-লস পরীক্ষা (Richardson 2000)। N ছবি, F বন্যা।")}</Formula>
        </Card>
        <Card title={tr("Would it work in a place it never saw?", "না-দেখা জায়গায় কি কাজ করবে?")} lead={tr("Each division was left out of training, then tested on 2023–2024.", "প্রতিটি বিভাগ প্রশিক্ষণ থেকে বাদ দিয়ে ২০২৩–২০২৪ সালে পরীক্ষা করা হয়েছে।")} note={tr("PR-AUC depends on how often a place floods, so compare with care. Khulna and Rangpur had too few floods to score.", "PR-AUC নির্ভর করে জায়গাটিতে কত ঘন ঘন বন্যা হয় তার উপর, তাই সাবধানে তুলনা করুন। খুলনা ও রংপুরে বন্যা এত কম যে স্কোর দেওয়া যায়নি।")}>
          <Rows max={1} format={(v) => n(v.toFixed(2))} none={tr("too few floods", "বন্যা খুব কম")} rows={held.map(([name, h]) => ({ label: `${name} (${n(h.floods)} ${tr("floods", "বন্যা")})`, value: h.pr_auc }))} />
        </Card>
        <Card title={tr("The hardest case: a flood that is just starting", "সবচেয়ে কঠিন: যে বন্যা সবে শুরু হচ্ছে")} lead={tr("When the last satellite pass was dry, the model has only rain and rivers to go on.", "শেষ ছবি শুকনো হলে মডেলের ভরসা শুধু বৃষ্টি ও নদী।")} note={tr("This is the main weakness and it is shown on purpose. At the Get ready level about one in three new floods was caught, 2023–2024.", "এটিই প্রধান দুর্বলতা এবং ইচ্ছা করেই দেখানো হয়েছে। প্রস্তুত থাকুন স্তরে প্রায় তিনটির একটি নতুন বন্যা ধরা পড়েছে, ২০২৩–২০২৪।")}>
          <Donut caption={tr("New floods", "নতুন বন্যা")} middle={n(pct(data.onset.at_watch.floods_caught / data.onset.floods))} under={tr("caught", "ধরা পড়েছে")} parts={[{ label: tr("new floods caught", "নতুন বন্যা ধরা পড়েছে"), value: data.onset.at_watch.floods_caught, color: C.model, show: n(data.onset.at_watch.floods_caught) }, { label: tr("new floods missed", "নতুন বন্যা ধরা পড়েনি"), value: data.onset.at_watch.floods_missed, color: C.simple, show: n(data.onset.at_watch.floods_missed) }]} />
        </Card>
      </div>
      <Card title={tr("District by district, 2023–2025", "জেলা ধরে ধরে, ২০২৩–২০২৫")} lead={tr("Every district that had a flood in the three years the model never learned from, at the Get ready level.", "মডেল যে তিন বছর থেকে শেখেনি, সেই সময়ে বন্যা হওয়া প্রতিটি জেলা, প্রস্তুত থাকুন স্তরে।")}>
        <div className="max-h-[420px] overflow-auto rounded-xl border border-rk-line" tabIndex={0} role="region" aria-label={tr("Results by district", "জেলাভিত্তিক ফল")}>
          <table className="w-full min-w-[520px] text-left text-[13px] text-rk-ink">
            <thead className="sticky top-0 bg-rk-page"><tr>{[tr("District", "জেলা"), tr("Floods caught and missed", "ধরা পড়া ও বাদ পড়া বন্যা"), tr("False alarms", "ভুল সতর্কতা"), tr("Passes", "ছবি")].map((h) => <th key={h} scope="col" className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
            <tbody>{districts.map((d) => <tr key={d[0]} className="border-t border-rk-line"><th scope="row" className="px-3 py-1.5 font-semibold text-rk-forest">{d[1]}</th><td className="px-3 py-1.5"><span className="flex items-center gap-2"><span className="flex h-2.5 gap-[2px]" aria-hidden="true"><span style={{ width: d[4] * 4, background: C.model }} className="rounded-l-[3px]" /><span style={{ width: d[5] * 4, background: C.simple }} className="rounded-r-[3px]" /></span><span className="font-mono text-[12px] tabular-nums">{tr(`${d[4]} of ${d[4] + d[5]}`, `${n(d[4] + d[5])}টির ${n(d[4])}`)}</span></span></td><td className="px-3 py-1.5 font-mono tabular-nums">{n(d[6])}</td><td className="px-3 py-1.5 font-mono tabular-nums">{n(d[3])}</td></tr>)}</tbody>
          </table>
        </div>
      </Card>
      <Card title={tr("How the scores are worked out", "স্কোরগুলো কীভাবে হিসাব হয়")}>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2"><Formula name="prauc">{tr("The area under the precision-recall curve, added up step by step.", "প্রিসিশন-রিকল রেখার নিচের ক্ষেত্রফল, ধাপে ধাপে যোগ করা।")}</Formula><Formula name="brier">{tr("The mean squared error of the chances. 0 is perfect.", "সম্ভাবনার গড় বর্গ-ভুল। ০ মানে নিখুঁত।")}</Formula></div>
      </Card>
    </div>
  );
}
