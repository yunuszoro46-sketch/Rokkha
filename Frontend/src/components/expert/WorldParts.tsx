"use client";

// Data for experts: a flood season played back, the physics underneath, the rescue arithmetic, and what was tried.

import React, { useMemo, useState } from "react";
import { teamScore, type Priority } from "./expertData";
import { C, Card, Choice, Formula, PlayBar, Plot, Rows, Slider, Stat, TableView, pct, usePlayer } from "./kit";
import { month, type PartProps } from "./ModelParts";

/** A round number just above v, for the top of an axis. */
const roundUp = (v: number) => { const p = 10 ** Math.floor(Math.log10(Math.max(v, 1))); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((k) => k >= v)!; };
const short = (v: number) => (v >= 10000 ? `${Math.round(v / 1000)}k` : String(Math.round(v)));

// ───────────── A season, played back ─────────────
export function SeasonPart({ data, L }: PartProps) {
  const { tr, n, bn } = L;
  const places = Array.from(new Set(data.seasons.map((s) => s.district)));
  const [place, setPlace] = useState("Sunamganj");
  const [year, setYear] = useState("2024");
  const season = data.seasons.find((s) => s.district === place && s.year === Number(year)) ?? data.seasons[0];
  const last = season.chance.length - 1;
  const player = usePlayer(last, 26, `${place}${year}`);
  const dayName = (i: number) => { const d = new Date(`${season.start}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + Math.round(i)); return `${n(d.getUTCDate())} ${month(d.getUTCMonth() + 1, bn)}`; };
  const firsts = useMemo(() => { const out: number[] = []; for (let i = 0; i <= last; i++) { const d = new Date(`${season.start}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + i); if (d.getUTCDate() === 1) out.push(i); } return out; }, [season, last]);
  const line = (v: (number | null)[]) => v.map((y, i) => [i, y] as [number, number | null]);
  const rainTop = roundUp(Math.max(...season.rain.map((v) => v ?? 0))), riverTop = roundUp(Math.max(...season.river.map((v) => v ?? 0)));
  const seenTop = Math.max(0.2, Math.ceil(Math.max(...season.passes.map((p) => p[1])) * 10) / 10);
  const known = season.passes.filter((p) => p[0] <= player.at && season.chance[p[0]] != null);
  const floods = known.filter((p) => p[1] >= 0.1), warned = known.filter((p) => season.chance[p[0]]! >= data.thresholds.watch);
  const caught = floods.filter((p) => season.chance[p[0]]! >= data.thresholds.watch).length;
  const wet = season.passes.filter((p) => p[1] >= 0.1), dry = season.passes.filter((p) => p[1] < 0.1);
  const axis = { x: [0, last] as [number, number], xTicks: firsts, fx: (v: number) => (firsts.includes(v) ? month(new Date(Date.parse(`${season.start}T00:00:00Z`) + v * 864e5).getUTCMonth() + 1, bn) : dayName(v)), until: player.at, L };
  const honest = season.tuned
    ? tr("2022 is the year used to set the warning levels, so this replay looks better than real life would.", "সতর্কতার স্তর ঠিক করতে ২০২২ ব্যবহার হয়েছে, তাই এই ফল বাস্তবের চেয়ে ভালো দেখায়।")
    : year === "2020" ? tr("For 2020 the model was trained again with that year left out, so it had never seen this season.", "২০২০-এর জন্য ওই বছর বাদ দিয়ে মডেল আবার শেখানো হয়েছে, তাই এই মৌসুম সে আগে দেখেনি।")
      : tr("The delivered model had never seen 2024. This is how it would have done.", "চালু মডেল ২০২৪ কখনও দেখেনি। সে সময় চললে এমনই ফল দিত।");
  return (
    <div className="space-y-5">
      <Card title={tr("Play a real flood season", "একটি সত্যিকারের বন্যা-মৌসুম চালান")} lead={tr("Press play and watch rain fall, the river answer, the chance climb, and the satellite check it. April to November, day by day.", "চালান চাপুন: বৃষ্টি পড়া, নদীর সাড়া, সম্ভাবনা বাড়া ও স্যাটেলাইটের যাচাই দেখুন। এপ্রিল থেকে নভেম্বর, দিন ধরে।")} note={honest}>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-[13px] font-semibold text-rk-forest">{tr("District", "জেলা")}
            <select value={place} onChange={(e) => setPlace(e.target.value)} className="ml-2 min-h-11 rounded-lg border border-rk-line bg-white px-3 text-[14px] font-normal text-rk-ink">{places.map((p) => <option key={p}>{p}</option>)}</select>
          </label>
          <Choice label={tr("Year", "বছর")} value={year} onChange={setYear} options={["2020", "2022", "2024"].map((y) => ({ id: y, label: n(y) }))} />
        </div>
        <div className="sticky top-[64px] z-[5] -mx-1 my-3 rounded-xl bg-white/95 px-1 py-2"><PlayBar L={L} player={player} last={last} label={tr("Day", "দিন")} show={dayName(player.at)} /></div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat value={n(known.length)} label={tr("satellite passes so far", "এ পর্যন্ত স্যাটেলাইট ছবি")} color={C.sky} />
          <Stat value={n(floods.length)} label={tr("showed a flood", "বন্যা দেখা গেছে")} />
          <Stat value={n(caught)} label={tr("of those had been warned", "সেগুলোর আগে সতর্কতা ছিল")} color={C.model} />
          <Stat value={n(warned.length - caught)} label={tr("warnings with no flood seen", "সতর্কতা, কিন্তু বন্যা দেখা যায়নি")} color={C.simple} />
        </div>
        <div className="mt-4 space-y-3">
          <Plot {...axis} height={130} caption={tr("Rain each day", "প্রতিদিনের বৃষ্টি")} yLabel={tr("rain in the district, mm a day", "জেলায় বৃষ্টি, দিনে মিমি")} y={[0, rainTop]} yTicks={[0, rainTop / 2, rainTop]} fy={(v) => n(Number.isInteger(v) ? v : v.toFixed(1))} bars={{ label: tr("Rain", "বৃষ্টি"), color: C.water, points: line(season.rain) }} />
          <Plot {...axis} height={140} caption={tr("River flow each day", "প্রতিদিনের নদী-প্রবাহ")} yLabel={tr(`modelled river flow, m³/s, ${season.river_km} km from the district's rain point`, `মডেল নদী-প্রবাহ, m³/s, বৃষ্টি-বিন্দু থেকে ${n(season.river_km)} কিমি`)} y={[0, riverTop]} yTicks={[0, riverTop / 2, riverTop]} fy={(v) => n(short(v))} lines={[{ label: tr("River flow", "নদীর প্রবাহ"), color: C.water, area: true, points: line(season.river) }]} />
          <Plot {...axis} height={190} caption={tr("Flood chance each day", "প্রতিদিনের বন্যার সম্ভাবনা")} yLabel={tr("Rokkha's flood chance that morning", "সেই সকালে রক্ষার বন্যার সম্ভাবনা")} y={[0, 1]} yTicks={[0, 0.5, 1]} fy={(v) => n(pct(v, v > 0 && v < 0.1 ? 1 : 0))} rules={[{ y: data.thresholds.watch, label: tr("Get ready", "প্রস্তুত থাকুন"), color: C.watch }, { y: data.thresholds.alert, label: tr("Danger", "বিপদ"), color: C.alert }]} lines={[{ label: tr("Chance", "সম্ভাবনা"), color: C.model, area: true, points: line(season.chance) }]} />
          <Plot {...axis} height={150} caption={tr("What the satellite saw", "স্যাটেলাইট যা দেখেছে")} table={false} yLabel={tr("share of the seen land under unusual water", "দেখা জমির কত অংশ অস্বাভাবিক পানির নিচে")} y={[0, seenTop]} yTicks={[0, 0.1, ...(seenTop > 0.3 ? [seenTop / 2] : [0.2]), seenTop].filter((v, i, all) => all.indexOf(v) === i)} fy={(v) => n(pct(v))}
            rules={[{ y: 0.1, label: tr("10% = a flood", "১০% = বন্যা"), color: C.quiet }]} dots={[{ label: tr("Flood", "বন্যা"), color: C.sky, points: wet, r: 5.5 }, { label: tr("No flood", "বন্যা নেই"), color: C.quiet, points: dry, r: 4 }]}
            tip={(v) => { const p = season.passes.filter((q) => q[0] <= player.at).reduce<[number, number] | null>((b, q) => (!b || Math.abs(q[0] - v) < Math.abs(b[0] - v) ? q : b), null); return p ? [dayName(p[0]), `${tr("Under water", "পানির নিচে")}: ${n(pct(p[1], 1))}`, `${tr("Chance given", "দেওয়া সম্ভাবনা")}: ${season.chance[p[0]] == null ? "–" : n(pct(season.chance[p[0]]!, 1))}`] : null; }} />
          <TableView L={L} caption={tr("Satellite passes", "স্যাটেলাইট ছবি")} head={[tr("Day", "দিন"), tr("Under water", "পানির নিচে"), tr("Chance given", "দেওয়া সম্ভাবনা")]} rows={season.passes.map((p) => [dayName(p[0]), n(pct(p[1], 1)), season.chance[p[0]] == null ? "–" : n(pct(season.chance[p[0]]!, 1))])} />
        </div>
      </Card>
    </div>
  );
}

// ───────────── The physics ─────────────
export function PhysicsPart({ L }: PartProps) {
  const { tr, n } = L;
  const [rough, setRough] = useState(0.3);
  const [angle, setAngle] = useState(38);
  const limit = 5.547 / (8 * Math.cos((angle * Math.PI) / 180));
  const smooth = rough < limit;
  const back = Math.min(1, (rough / limit) ** 2 / 2); // only sets how thick the drawn rays are
  const [hold, setHold] = useState(4);
  const days = 30, storm = 60;
  const flow = useMemo(() => { // dS/dt = P - S/k in hourly steps
    const out: [number, number][] = [[0, 0]];
    let s = 0;
    for (let d = 1; d <= days; d++) { let q = 0; for (let h = 0; h < 24; h++) { const o = s / hold / 24; s += (d > 2 && d <= 7 ? storm : 0) / 24 - o; q += o; } out.push([d, q]); }
    return out;
  }, [hold]);
  const peak = flow.reduce((a, b) => (b[1] > a[1] ? b : a));
  const player = usePlayer(days, 6, String(hold));
  const rad = (angle * Math.PI) / 180, gx = 260, gy = 210, reachY = 168, dx = Math.min(215, Math.tan(rad) * reachY);
  return (
    <div className="space-y-5">
      <Card title={tr("How a satellite sees water through cloud and at night", "মেঘের আড়ালে ও রাতে স্যাটেলাইট কীভাবে পানি দেখে")}
        lead={tr("Sentinel-1 sends its own radio waves. Calm water is a mirror: the wave bounces away and the picture is dark. Rough land scatters it and some returns: the picture is bright.", "সেন্টিনেল-১ নিজেই বেতার তরঙ্গ পাঠায়। শান্ত পানি আয়নার মতো: তরঙ্গ অন্যদিকে ছিটকে যায়, ছবি কালো হয়। এবড়োখেবড়ো জমি তরঙ্গ ছড়িয়ে দেয়, কিছুটা ফিরে আসে: ছবি উজ্জ্বল।")}
        note={tr("The drawing shows the principle; ray thickness is not a measurement. Known blind spots: wind makes water rough, and water between buildings or under trees can look bright. The flood maps are made by the Copernicus Global Flood Monitoring service; Rokkha uses the finished maps.", "ছবিটি নীতি বোঝায়; রেখার পুরুত্ব কোনো পরিমাপ নয়। সীমাবদ্ধতা: বাতাসে পানি এবড়োখেবড়ো হয়, আর দালানের মাঝে বা গাছের নিচের পানি উজ্জ্বল দেখাতে পারে। বন্যার মানচিত্র তৈরি করে Copernicus Global Flood Monitoring; রক্ষা তৈরি মানচিত্র ব্যবহার করে।")}>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <svg viewBox="0 0 520 270" className="h-auto w-full rounded-xl bg-[#F4F7F5]" role="img" aria-label={smooth ? tr("Smooth surface: the wave bounces away", "মসৃণ পৃষ্ঠ: তরঙ্গ অন্যদিকে যায়") : tr("Rough surface: part of the wave returns", "এবড়োখেবড়ো পৃষ্ঠ: তরঙ্গের কিছুটা ফিরে আসে")}>
            <path d={`M0 ${gy} ${Array.from({ length: 105 }, (_, i) => `L${i * 5} ${(gy + Math.sin(i * 2.1) * Math.min(12, rough * 4) + Math.sin(i * 0.83) * Math.min(6, rough * 2)).toFixed(1)}`).join("")}L520 270L0 270Z`} fill={smooth ? C.water : "#9C8A68"} opacity="0.85" />
            <line x1={gx} y1={gy} x2={gx} y2={34} stroke={C.quiet} strokeDasharray="3 4" />
            <line x1={gx - dx} y1={gy - reachY} x2={gx} y2={gy} stroke={C.sky} strokeWidth="5" className="rk-flow" />
            <line x1={gx} y1={gy} x2={gx + dx} y2={gy - reachY} stroke={C.sky} strokeWidth={1.5 + 4 * (1 - back)} opacity={0.35 + 0.65 * (1 - back)} className="rk-flow" />
            {!smooth && [-0.75, -0.35, 0.05, 0.4, 1].map((a) => <line key={a} x1={gx} y1={gy} x2={gx + Math.sin(a) * 82} y2={gy - Math.cos(a) * 82} stroke={C.sky} strokeWidth="2.5" opacity="0.7" className="rk-flow" />)}
            {!smooth && <line x1={gx + 12} y1={gy - 4} x2={gx - dx + 14} y2={gy - reachY + 2} stroke={C.simple} strokeWidth={1 + 4 * back} className="rk-flow" />}
            <g transform={`translate(${gx - dx} ${gy - reachY})`}><rect x="-32" y="-7" width="18" height="12" fill={C.water} /><rect x="14" y="-7" width="18" height="12" fill={C.water} /><rect x="-12" y="-11" width="24" height="20" rx="4" fill="#173D32" /></g>
            <text x={gx + 6} y={48} fontSize="12" fill={C.ink}>θ = {n(angle)}°</text>
            <text x={16} y={256} fontSize="13" fontWeight="700" fill="#fff">{smooth ? tr("smooth for this wave", "এই তরঙ্গের কাছে মসৃণ") : tr("rough for this wave", "এই তরঙ্গের কাছে এবড়োখেবড়ো")}</text>
            <g transform="translate(436 226)"><rect width="70" height="32" rx="6" fill={smooth ? "#15191A" : "#E9E6DC"} stroke="#fff" /><text x="35" y="20.5" textAnchor="middle" fontSize="11.5" fontWeight="700" fill={smooth ? "#fff" : "#173D32"}>{smooth ? tr("dark", "কালো") : tr("bright", "উজ্জ্বল")}</text></g>
          </svg>
          <div className="space-y-3">
            <Slider label={tr("Height of the bumps on the surface", "পৃষ্ঠের উঁচুনিচু")} min={0.1} max={4} step={0.1} value={rough} show={`${n(rough.toFixed(1))} ${tr("cm", "সেমি")}`} onChange={setRough} />
            <Slider label={tr("Angle of the beam (θ)", "রশ্মির কোণ (θ)")} min={29} max={46} step={1} value={angle} show={`${n(angle)}°`} onChange={setAngle} />
            <p className="text-[13.5px] leading-relaxed text-rk-ink" aria-live="polite">{tr(`At ${angle}° anything flatter than ${limit.toFixed(2)} cm acts as a mirror.`, `${n(angle)}° কোণে ${n(limit.toFixed(2))} সেমি-র চেয়ে সমতল যেকোনো কিছু আয়নার মতো কাজ করে।`)}</p>
            <Formula name="wave">{tr("The wavelength, about 5.5 cm: long enough to pass through cloud and rain.", "তরঙ্গদৈর্ঘ্য প্রায় ৫.৫ সেমি: মেঘ ও বৃষ্টি পেরোনোর মতো লম্বা।")}</Formula>
            <Formula name="rayleigh">{tr("The Rayleigh criterion: a surface with bumps lower than this is smooth to the radar.", "রেলি শর্ত: এর চেয়ে নিচু উঁচুনিচু হলে রাডারের কাছে পৃষ্ঠটি মসৃণ।")}</Formula>
          </div>
        </div>
      </Card>
      <Card title={tr("Why rivers stay high after the rain stops", "বৃষ্টি থামার পরেও নদী কেন উঁচু থাকে")} lead={tr("Land stores water and lets it go slowly. Change how long it holds water and press play.", "মাটি পানি ধরে রেখে ধীরে ছাড়ে। কতক্ষণ ধরে রাখে তা বদলে চালান চাপুন।")}
        note={tr("A teaching sketch with one made-up storm (60 mm a day for 5 days) and one storage tank. It is not part of the forecast. The river flow Rokkha uses comes from GloFAS, a full hydrological model run by Copernicus. Rokkha itself runs no hydraulic simulation.", "এটি শেখানোর জন্য: একটি কাল্পনিক ঝড় (৫ দিন, দিনে ৬০ মিমি) ও একটি জলাধার। পূর্বাভাসের অংশ নয়। রক্ষা যে নদী-প্রবাহ ব্যবহার করে তা আসে GloFAS থেকে, Copernicus-এর পূর্ণ জলবিজ্ঞান মডেল। রক্ষা নিজে কোনো হাইড্রলিক সিমুলেশন চালায় না।")}>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div>
            <Plot L={L} height={240} caption={tr("Rain in and water out", "বৃষ্টি ঢোকা ও পানি বের হওয়া")} x={[0, days]} y={[0, 60]} xTicks={[0, 5, 10, 15, 20, 25, 30]} yTicks={[0, 20, 40, 60]} fx={(v) => n(Math.round(v))} fy={(v) => n(Number.isInteger(v) ? v : v.toFixed(1))} xLabel={tr("day", "দিন")} yLabel={tr("mm a day over the area", "এলাকায় দিনে মিমি")} until={player.at}
              bars={{ label: tr("Rain in (P)", "বৃষ্টি (P)"), color: "#A9C6E0", points: flow.map(([d]) => [d, d > 2 && d <= 7 ? storm : 0]) }} lines={[{ label: tr("Water out (Q)", "বের হওয়া পানি (Q)"), color: C.water, points: flow }]} />
            <PlayBar L={L} player={player} last={days} label={tr("Day", "দিন")} show={`${tr("day", "দিন")} ${n(player.at)}`} />
          </div>
          <div className="space-y-3">
            <Slider label={tr("How long the land holds water (k)", "মাটি কতদিন পানি ধরে রাখে (k)")} min={1} max={12} step={0.5} value={hold} show={`${n(hold)} ${tr("days", "দিন")}`} onChange={setHold} />
            <Stat value={`${n(peak[1].toFixed(0))} ${tr("mm a day", "মিমি/দিন")}`} label={tr("highest outflow: slower land gives a lower, longer flood", "সর্বোচ্চ বহির্গমন: ধীর মাটিতে বন্যা নিচু কিন্তু দীর্ঘ")} color={C.water} />
            <Formula name="balance">{tr("Water balance: storage S grows with rain P and shrinks with evaporation E and outflow Q. Here E = 0 and Q = S / k.", "পানির ভারসাম্য: সঞ্চয় S বাড়ে বৃষ্টি P-তে, কমে বাষ্পীভবন E ও বহির্গমন Q-তে। এখানে E = ০, Q = S / k।")}</Formula>
          </div>
        </div>
      </Card>
      <Card title={tr("Who does which part", "কে কোন অংশ করে")}>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={tr("Who does which part", "কে কোন অংশ করে")}>
          <table className="w-full min-w-[560px] text-left text-[13.5px] text-rk-ink">
            <thead><tr className="border-b border-rk-line">{[tr("Quantity", "পরিমাণ"), tr("Physics done by", "পদার্থবিদ্যার কাজ"), tr("What Rokkha does", "রক্ষা যা করে")].map((h) => <th key={h} scope="col" className="py-2 pr-4 font-semibold text-rk-forest">{h}</th>)}</tr></thead>
            <tbody>{[
              [tr("Rain, past", "অতীতের বৃষ্টি"), "ERA5, ECMWF", tr("adds up 1 to 30 days per district", "জেলাপ্রতি ১ থেকে ৩০ দিনের যোগফল")],
              [tr("Rain, coming days", "আগামী দিনের বৃষ্টি"), "GFS, NOAA", tr("shows it, and fills the last days ERA5 has not covered", "দেখায়, এবং ERA5 যে শেষ দিনগুলো দেয়নি তা পূরণ করে")],
              [tr("River flow", "নদীর প্রবাহ"), "GloFAS, Copernicus", tr("logarithm, change and ratio at 9 points", "৯টি বিন্দুতে লগ, পরিবর্তন ও অনুপাত")],
              [tr("Flooded land", "ডোবা জমি"), "Sentinel-1, GFM, Copernicus", tr("share of each district, flood or not", "প্রতি জেলার অংশ, বন্যা কি না")],
              [tr("Flood zones", "বন্যা-এলাকা"), "JRC", tr("share of each district inside them", "প্রতি জেলার কত অংশ এর ভেতরে")],
              [tr("Flood chance", "বন্যার সম্ভাবনা"), tr("statistics, not physics", "পরিসংখ্যান, পদার্থবিদ্যা নয়"), tr("49 trees and calibration: our own model", "৪৯টি গাছ ও ক্যালিব্রেশন: আমাদের নিজের মডেল")],
            ].map((r) => <tr key={r[0]} className="border-b border-rk-line last:border-0"><th scope="row" className="py-2 pr-4 font-semibold">{r[0]}</th><td className="py-2 pr-4">{r[1]}</td><td className="py-2">{r[2]}</td></tr>)}</tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

// ───────────── Rescue arithmetic ─────────────
export function RescuePart({ L }: PartProps) {
  const { tr, n } = L;
  const [priority, setPriority] = useState<Priority>("critical");
  const [people, setPeople] = useState(12);
  const [vulnerable, setVulnerable] = useState(true);
  const [teams, setTeams] = useState([{ km: 4, fit: "0.5", rescuers: 4, medic: false }, { km: 14, fit: "1", rescuers: 6, medic: true }]);
  const minutes = (km: number) => (km * 1.3 * 60) / 15;
  const solved = teams.map((t) => ({ ...teamScore({ capability: Number(t.fit), minutes: minutes(t.km), rescuers: t.rescuers, people, vulnerable, medic: t.medic, priority }), minutes: minutes(t.km) }));
  const names = [tr("Team A", "দল ক"), tr("Team B", "দল খ")];
  const colors: [string, string] = [C.model, C.water];
  const change = (i: number, part: Partial<(typeof teams)[number]>) => setTeams((old) => old.map((t, k) => (k === i ? { ...t, ...part } : t)));
  const curve = (p: Priority) => Array.from({ length: 61 }, (_, i) => [i * 5, teamScore({ capability: 1, minutes: i * 5, rescuers: 6, people: 12, vulnerable: true, medic: true, priority: p }).score] as [number, number]);
  const best = solved[0].score === solved[1].score ? tr("Both teams score the same.", "দুই দলের স্কোর সমান।") : solved[0].score > solved[1].score ? tr("Team A comes first.", "দল ক আগে।") : tr("Team B comes first.", "দল খ আগে।");
  const parts = [["capability", tr("Has what the group needs (40)", "যা দরকার তা আছে (৪০)")], ["travel", tr("Travel time (35)", "যাওয়ার সময় (৩৫)")], ["capacity", tr("Enough rescuers (15)", "যথেষ্ট উদ্ধারকারী (১৫)")], ["care", tr("Care for the vulnerable (10)", "ঝুঁকিপূর্ণদের যত্ন (১০)")]] as const;
  return (
    <div className="space-y-5">
      <Card title={tr("Which team should go first?", "কোন দল আগে যাবে?")} lead={tr("The real scoring rule of the rescue room. Change the teams and see the order change.", "উদ্ধার কক্ষের আসল স্কোরিং নিয়ম। দল বদলে ক্রম কীভাবে বদলায় দেখুন।")}
        note={tr("The two teams are examples you control, not real ones. The live system ranks teams this way, but a person always decides and nobody is sent automatically. Travel time assumes 15 km/h and roads 1.3 times the straight distance when no road route is available.", "দল দুটি উদাহরণ, আসল নয়। লাইভ সিস্টেম এভাবেই দল সাজায়, কিন্তু সিদ্ধান্ত সবসময় মানুষ নেয়, কাউকে নিজে থেকে পাঠানো হয় না। রাস্তার পথ না পেলে গতি ধরা হয় ঘণ্টায় ১৫ কিমি, রাস্তা সোজা দূরত্বের ১.৩ গুণ।")}>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            <Choice<Priority> label={tr("How urgent", "কতটা জরুরি")} value={priority} onChange={setPriority} options={[{ id: "critical", label: tr("Critical, 60 min", "সংকটজনক, ৬০ মিনিট") }, { id: "urgent", label: tr("Urgent, 120 min", "জরুরি, ১২০ মিনিট") }, { id: "standard", label: tr("Standard, 180 min", "সাধারণ, ১৮০ মিনিট") }]} />
            <Slider label={tr("People waiting", "অপেক্ষায় থাকা মানুষ")} min={1} max={60} step={1} value={people} show={n(people)} onChange={setPeople} />
            <label className="flex min-h-10 items-center gap-2 text-[13.5px] text-rk-ink"><input type="checkbox" checked={vulnerable} onChange={(e) => setVulnerable(e.target.checked)} className="h-5 w-5 accent-[#247A5B]" />{tr("Children, elderly, disabled or pregnant people among them", "শিশু, বয়স্ক, প্রতিবন্ধী বা গর্ভবতী আছেন")}</label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {teams.map((t, i) => (
                <fieldset key={i} className="min-w-0 space-y-2 rounded-xl border border-rk-line p-3">
                  <legend className="flex items-center gap-1.5 px-1 text-[14px] font-extrabold text-rk-forest"><span aria-hidden="true" className="h-3 w-3 rounded-[4px]" style={{ background: colors[i] }} />{names[i]}</legend>
                  <Slider label={tr("Distance", "দূরত্ব")} min={0} max={60} step={1} value={t.km} show={`${n(t.km)} ${tr("km", "কিমি")}, ${n(Math.round(minutes(t.km)))} ${tr("min", "মিনিট")}`} onChange={(km) => change(i, { km })} />
                  <Slider label={tr("Rescuers", "উদ্ধারকারী")} min={1} max={20} step={1} value={t.rescuers} show={n(t.rescuers)} onChange={(rescuers) => change(i, { rescuers })} />
                  <label className="block text-[13px] font-semibold text-rk-ink">{tr("Equipment", "সরঞ্জাম")}
                    <select value={t.fit} onChange={(e) => change(i, { fit: e.target.value })} className="mt-1 min-h-10 w-full rounded-lg border border-rk-line bg-white px-2 text-[13.5px] font-normal"><option value="1">{tr("Everything needed", "যা দরকার সব আছে")}</option><option value="0.5">{tr("A partial match", "আংশিক মেলে")}</option><option value="0">{tr("Nothing needed", "কিছুই নেই")}</option></select>
                  </label>
                  <label className="flex min-h-9 items-center gap-2 text-[13px] text-rk-ink"><input type="checkbox" checked={t.medic} onChange={(e) => change(i, { medic: e.target.checked })} className="h-5 w-5 accent-[#247A5B]" />{tr("Medical skill", "চিকিৎসা-দক্ষতা")}</label>
                </fieldset>
              ))}
            </div>
          </div>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3" aria-live="polite">{solved.map((s, i) => <Stat key={i} value={`${n(s.score)} / ${n(100)}`} label={tr(`${names[i]}, reach factor ${s.reach.toFixed(2)}`, `${names[i]}, পৌঁছানোর গুণক ${n(s.reach.toFixed(2))}`)} color={colors[i]} />)}</div>
            <p className="text-[15px] font-bold text-rk-forest">{best}</p>
            <Rows names={[names[0], names[1]]} colors={colors} max={40} format={(v) => n(v.toFixed(1))} rows={parts.map(([k, label]) => ({ label, value: solved[0].parts[k], second: solved[1].parts[k] }))} />
            <Formula name="score">{tr("c capability, t minutes to arrive, k capacity (three people per rescuer), v care. Each from 0 to 1.", "c সরঞ্জাম, t পৌঁছাতে মিনিট, k সামর্থ্য (একজনে তিনজন), v যত্ন। প্রতিটি ০ থেকে ১।")}</Formula>
            <Formula name="reach">{tr("T is the longest this group should wait. A team that arrives later loses score, down to 0.4.", "T হলো দলটির সর্বোচ্চ অপেক্ষা। দেরিতে পৌঁছালে স্কোর কমে, সর্বনিম্ন ০.৪।")}</Formula>
          </div>
        </div>
      </Card>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title={tr("What each minute costs", "প্রতি মিনিটের মূল্য")} lead={tr("The same fully equipped team, scored at different travel times.", "একই সম্পূর্ণ সজ্জিত দল, ভিন্ন ভিন্ন যাত্রা-সময়ে।")}>
          <Plot L={L} height={250} caption={tr("Score against travel time", "যাত্রা-সময় অনুযায়ী স্কোর")} x={[0, 300]} y={[0, 100]} xTicks={[0, 60, 120, 180, 240, 300]} yTicks={[0, 25, 50, 75, 100]} fx={(v) => n(Math.round(v))} fy={(v) => n(v)} xLabel={tr("minutes to arrive", "পৌঁছাতে মিনিট")} yLabel={tr("score", "স্কোর")} lines={[{ label: tr("Standard", "সাধারণ"), color: C.model, points: curve("standard") }, { label: tr("Urgent", "জরুরি"), color: C.water, points: curve("urgent") }, { label: tr("Critical", "সংকটজনক"), color: C.simple, points: curve("critical") }]} />
          <Formula name="hav">{tr("Straight distance between two points on the globe (haversine), R = 6,371 km.", "পৃথিবীর দুই বিন্দুর সোজা দূরত্ব (হ্যাভারসাইন), R = ৬,৩৭১ কিমি।")}</Formula>
        </Card>
        <Card title={tr("How a whole rescue plan is judged", "পুরো উদ্ধার-পরিকল্পনা কীভাবে যাচাই হয়")} lead={tr("Up to three plans are compared. These weights add up to 100, then the reach factor is applied.", "সর্বোচ্চ তিনটি পরিকল্পনা তুলনা হয়। এই ওজনগুলোর যোগফল ১০০, তারপর পৌঁছানোর গুণক।")} note={tr("A score compares plans for one request. It is not the probability that a rescue succeeds.", "স্কোর একটি অনুরোধের পরিকল্পনাগুলো তুলনা করে। উদ্ধার সফল হওয়ার সম্ভাবনা নয়।")}>
          <Rows max={30} format={(v) => n(v)} rows={[[tr("Meets the group's needs", "প্রয়োজন মেটায়"), 30], [tr("Fast first arrival", "দ্রুত পৌঁছায়"), 25], [tr("Care for the vulnerable", "ঝুঁকিপূর্ণদের যত্ন"), 10], [tr("Enough rescuers", "যথেষ্ট উদ্ধারকারী"), 10], [tr("A known road route", "জানা রাস্তা"), 10], [tr("A back-up", "বিকল্প ব্যবস্থা"), 10], [tr("Simple to run", "চালানো সহজ"), 5]].map(([label, value]) => ({ label: label as string, value: value as number }))} />
        </Card>
        <Card title={tr("How much help an area needs", "একটি এলাকার কত সাহায্য দরকার")} className="lg:col-span-2">
          <Formula name="need">{tr("Every waiting group adds weight w: 5 if critical, 3 if urgent, 1 if standard. u = 1.5 if vulnerable people are there. p is today's flood chance for the district, so the forecast directly raises need. One team on site answers 10 units; a team on its way counts for 0.6 or less.", "অপেক্ষায় থাকা প্রতিটি দল ওজন w যোগ করে: সংকটজনক ৫, জরুরি ৩, সাধারণ ১। ঝুঁকিপূর্ণ মানুষ থাকলে u = ১.৫। p আজকের জেলার বন্যার সম্ভাবনা, তাই পূর্বাভাস সরাসরি প্রয়োজন বাড়ায়। ঘটনাস্থলে থাকা একটি দল ১০ একক মেটায়; পথে থাকা দল সর্বোচ্চ ০.৬ গোনা হয়।")}</Formula>
        </Card>
      </div>
    </div>
  );
}

// ───────────── What was tried ─────────────
const REPO = "https://github.com/yunuszoro46-sketch/Rokkha/blob/main/";
export function ExperimentsPart({ data, L }: PartProps) {
  const { tr, n } = L;
  const { candidates, lead, without_satellite_sets: sets, retrain } = data.experiments;
  const [when, setWhen] = useState<"test_2023_2024" | "check_2025">("test_2023_2024");
  const called: Record<string, string> = {
    p: tr("Simple rule: still flooded?", "সহজ নিয়ম: এখনও ডোবা?"), A: tr("In use: boosted trees", "চালু: বুস্টেড গাছ"), B: tr("without the month", "মাস ছাড়া"), C: tr("without land data", "ভূমির তথ্য ছাড়া"), D: tr("without river flow", "নদীর প্রবাহ ছাড়া"),
    E: tr("without recent satellite", "সাম্প্রতিক স্যাটেলাইট ছাড়া"), F: tr("floods given extra weight", "বন্যাকে বাড়তি ওজন"), G: tr("another tree method (histogram)", "অন্য গাছ-পদ্ধতি (হিস্টোগ্রাম)"), H: tr("logistic regression", "লজিস্টিক রিগ্রেশন"),
  };
  const setNames = [tr("12 inputs, no satellite", "১২টি ইনপুট, স্যাটেলাইট ছাড়া"), tr("+ more rain measures", "+ বৃষ্টির আরও মাপ"), tr("+ river trends", "+ নদীর ধারা"), tr("+ more land data", "+ ভূমির আরও তথ্য"), tr("+ daily and local rain", "+ দৈনিক ও স্থানীয় বৃষ্টি")];
  const series = [["candidate", tr("Trained for that lead", "ওই সময়ের জন্য শেখানো"), C.model, false], ["persistence", tr("Simple rule", "সহজ নিয়ম"), C.simple, true], ["rain_only", tr("Rain only", "শুধু বৃষ্টি"), C.water, false], ["climatology", tr("Usual rate for the month", "মাসের সাধারণ হার"), C.sky, true]] as const;
  const [lo, hi] = retrain.difference_95ci;
  const files = [
    ["Backend/data/ml/training_table.csv", tr("Training table: every input and answer", "প্রশিক্ষণের ছক: প্রতিটি ইনপুট ও উত্তর")], ["Backend/data/ml/README.md", tr("How the inputs are made", "ইনপুট কীভাবে তৈরি হয়")], ["Backend/data/labels/README.md", tr("How flood labels are made", "বন্যার লেবেল কীভাবে তৈরি হয়")],
    ["Backend/data/models/README.md", tr("Model card and results", "মডেল কার্ড ও ফল")], ["Backend/data/models/CHECK_2025.md", tr("The 2025 check", "২০২৫-এর যাচাই")], ["Backend/data/ml/DECISION_VALUE.md", tr("Value of a warning", "সতর্কতার মূল্য")], ["Backend/scripts/build_expert_data.py", tr("The script behind this page", "এই পাতার পেছনের স্ক্রিপ্ট")],
  ];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title={tr("Nine approaches, same test", "নয়টি পদ্ধতি, একই পরীক্ষা")} lead={tr("Ranking quality (PR-AUC), higher is better. Taking an input group away shows how much it matters.", "ক্রমের মান (PR-AUC), বেশি ভালো। একটি ইনপুট-দল বাদ দিলে বোঝা যায় সেটি কতটা জরুরি।")} note={tr("Recent satellite pictures matter most. Logistic regression comes close in 2023–2024 but falls to the level of the simple rule in 2025.", "সাম্প্রতিক স্যাটেলাইট ছবি সবচেয়ে জরুরি। লজিস্টিক রিগ্রেশন ২০২৩–২০২৪ সালে কাছাকাছি, কিন্তু ২০২৫ সালে সহজ নিয়মের সমান।")}>
          <Rows names={[tr("Test 2023–2024", "পরীক্ষা ২০২৩–২০২৪"), tr("Check 2025", "যাচাই ২০২৫")]} colors={[C.model, C.water]} max={0.6} format={(v) => n(v.toFixed(2))} rows={candidates.map((c) => ({ label: called[c.name[0]] ?? c.name, value: c.test, second: c.check, strong: c.name[0] === "A" }))} />
        </Card>
        <Card title={tr("Can it look further ahead?", "আরও আগে থেকে বলা যায়?")} lead={tr("A model was trained for each number of days ahead. Skill drops fast after one day.", "কত দিন আগে, তার প্রতিটির জন্য আলাদা মডেল শেখানো হয়েছে। এক দিনের পর দক্ষতা দ্রুত কমে।")} note={tr("At 3 days the simple rule was better in both periods. These longer forecasts are experiments and are not shown on the site as flood chances.", "৩ দিনে দুই সময়কালেই সহজ নিয়ম ভালো ছিল। এই দীর্ঘ পূর্বাভাসগুলো পরীক্ষামূলক, সাইটে বন্যার সম্ভাবনা হিসেবে দেখানো হয় না।")}>
          <Choice<"test_2023_2024" | "check_2025"> label={tr("Period", "সময়কাল")} value={when} onChange={setWhen} options={[{ id: "test_2023_2024", label: tr("2023–2024", "২০২৩–২০২৪") }, { id: "check_2025", label: tr("2025", "২০২৫") }]} />
          <div className="mt-3"><Plot L={L} height={270} caption={tr("Skill by days ahead", "কত দিন আগে, দক্ষতা")} x={[0.7, 7.3]} y={[0, 0.6]} xTicks={[1, 3, 5, 7]} yTicks={[0, 0.2, 0.4, 0.6]} fx={(v) => n(Math.round(v))} fy={(v) => n(v.toFixed(2))} xLabel={tr("days ahead", "কত দিন আগে")} yLabel="PR-AUC" lines={series.map(([k, label, color, dash]) => ({ label, color, dash, points: lead.map((l) => [l.days, l[when][k]] as [number, number]) }))} /></div>
        </Card>
        <Card title={tr("Could more data replace the satellite?", "বেশি তথ্য কি স্যাটেলাইটের জায়গা নিতে পারে?")} lead={tr("Up to 35 inputs of rain, river and land, without recent satellite pictures.", "বৃষ্টি, নদী ও ভূমির সর্বোচ্চ ৩৫টি ইনপুট, সাম্প্রতিক স্যাটেলাইট ছবি ছাড়া।")} note={tr("No. All stay near 0.2, against 0.46 with the satellite. More inputs did not mean a better model.", "না। সবই ০.২-এর কাছাকাছি, স্যাটেলাইটসহ ০.৪৬। বেশি ইনপুট মানেই ভালো মডেল নয়।")}>
          <Rows max={0.5} format={(v) => n(v.toFixed(3))} rows={[{ label: tr("In use, 15 inputs with satellite", "চালু, স্যাটেলাইটসহ ১৫টি ইনপুট"), value: candidates.find((c) => c.name[0] === "A")!.test, strong: true }, ...sets.map((s, i) => ({ label: setNames[i] ?? s.name, value: s.pr_auc, color: C.quiet }))]} />
        </Card>
        <Card title={tr("A newer version that was not used", "যে নতুন সংস্করণ ব্যবহার হয়নি")} lead={tr("The model was trained again with more recent years and compared fairly.", "সাম্প্রতিক বছর যোগ করে মডেল আবার শেখানো হয়, তারপর ন্যায্যভাবে তুলনা করা হয়।")} note={tr(`The difference in PR-AUC could be anything from ${lo} to +${hi} (95% interval), so it is not proof of improvement, and false alarms nearly tripled. The older model stayed.`, `PR-AUC-এর পার্থক্য ${n(lo)} থেকে +${n(hi)}-এর মধ্যে যেকোনো কিছু হতে পারে (৯৫% ব্যবধান), তাই উন্নতির প্রমাণ নেই, আর ভুল সতর্কতা প্রায় তিন গুণ। পুরোনো মডেলই রাখা হয়েছে।`)}>
          <table className="w-full text-left text-[13.5px] text-rk-ink">
            <thead><tr className="border-b border-rk-line"><td />{[tr("In use", "চালু"), tr("Newer", "নতুন")].map((h) => <th key={h} scope="col" className="py-2 font-semibold text-rk-forest">{h}</th>)}</tr></thead>
            <tbody>{([["PR-AUC", (r) => r.pr_auc], [tr("Floods caught, Get ready", "ধরা পড়া বন্যা, প্রস্তুত থাকুন"), (r) => r.watch.caught], [tr("False alarms, Get ready", "ভুল সতর্কতা, প্রস্তুত থাকুন"), (r) => r.watch.false_alarms], [tr("Floods caught, Danger", "ধরা পড়া বন্যা, বিপদ"), (r) => r.alert.caught], [tr("False alarms, Danger", "ভুল সতর্কতা, বিপদ"), (r) => r.alert.false_alarms]] as [string, (r: typeof retrain.delivered) => number][]).map(([label, get]) => <tr key={label} className="border-b border-rk-line last:border-0"><th scope="row" className="py-2 pr-3 font-semibold">{label}</th><td className="py-2 font-mono tabular-nums">{n(get(retrain.delivered))}</td><td className="py-2 font-mono tabular-nums">{n(get(retrain.refitted))}</td></tr>)}</tbody>
          </table>
        </Card>
      </div>
      <Card title={tr("What this model cannot do", "এই মডেল যা পারে না")}>
        <ul className="grid list-disc gap-x-8 gap-y-2 pl-5 text-[14px] leading-relaxed text-rk-ink md:grid-cols-2">
          <li>{tr("It speaks about whole districts, not a village, road or house.", "এটি পুরো জেলার কথা বলে, গ্রাম, রাস্তা বা বাড়ির নয়।")}</li>
          <li>{tr("It gives the chance of a flood the satellite would see, not water depth.", "এটি স্যাটেলাইটে দেখা যাবে এমন বন্যার সম্ভাবনা দেয়, পানির গভীরতা নয়।")}</li>
          <li>{tr("It misses about two in three floods that are just starting.", "সবে শুরু হওয়া বন্যার প্রায় তিনটির দুটি এটি ধরতে পারে না।")}</li>
          <li>{tr("City waterlogging, storm surge and dam releases are not covered.", "শহরের জলাবদ্ধতা, জলোচ্ছ্বাস ও বাঁধের পানি ছাড়া এর আওতায় নেই।")}</li>
          <li>{tr("8 districts have no forecast, because no usable satellite record exists.", "৮টি জেলার পূর্বাভাস নেই, কারণ ব্যবহারযোগ্য স্যাটেলাইট রেকর্ড নেই।")}</li>
          <li>{tr("It is not an official warning. For those, follow FFWC and BMD.", "এটি সরকারি সতর্কতা নয়। তার জন্য FFWC ও BMD অনুসরণ করুন।")}</li>
        </ul>
      </Card>
      <Card title={tr("Check it yourself", "নিজে যাচাই করুন")} lead={tr("Everything on this page can be recomputed from public files.", "এই পাতার সবকিছু উন্মুক্ত ফাইল থেকে আবার হিসাব করা যায়।")} note={`${tr("Model version", "মডেল সংস্করণ")}: ${data.model_version}`}>
        <ul className="grid gap-2 sm:grid-cols-2">
          {files.map(([path, label]) => <li key={path}><a href={REPO + path} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center text-[14px] font-bold text-rk-brand-strong underline">{label}</a></li>)}
          <li><a href="/data/expert.json" download className="inline-flex min-h-9 items-center text-[14px] font-bold text-rk-brand-strong underline">{tr("Download this page's data (JSON)", "এই পাতার তথ্য নামান (JSON)")}</a></li>
        </ul>
      </Card>
    </div>
  );
}
