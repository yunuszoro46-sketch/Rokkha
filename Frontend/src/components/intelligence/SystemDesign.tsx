"use client";

// "System design" on the AI performance page: how data becomes an alert, how often each part runs, what happens when a
// part fails, and the rules the system keeps. Every statement was checked against the code; model values come from the
// loaded model's own record, so they change with the model.

import React, { useState } from "react";
import { ArrowDown, ArrowRight, BellRing, Brain, CloudDownload, Database, KeyRound, MonitorSmartphone, Satellite, Server, ShieldCheck, type LucideIcon } from "lucide-react";
import { toBnNum } from "@/lib/translations";

type Tr = (en: string, bn: string) => string;
interface Part { name: string; note: string }
interface Layer { id: string; Icon: LucideIcon; title: string; short: string; text: string; parts: Part[] }

const CARD = "rounded-2xl border border-rk-line bg-white p-5 md:p-6";
const H3 = "text-[20px] font-extrabold text-rk-forest md:text-[22px]";

export function SystemDesign({ meta, bn }: { meta: any; bn: boolean }) {
  const tr: Tr = (en, b) => (bn ? b : en);
  const n = (v: unknown) => (v == null ? "—" : bn ? toBnNum(String(v)) : String(v));
  const s = meta?.settings;
  const cut = meta?.alert_thresholds;
  const percent = (v: number | undefined) => (v == null ? "—" : `${n(Math.round(v * 1000) / 10)}%`);
  const inputs = meta?.feature_names?.length ?? 15;
  const covered = meta?.supported_pcodes?.length ?? 56;

  const LAYERS: Layer[] = [
    { id: "sources", Icon: Satellite, title: tr("Data sources", "তথ্যের উৎস"), short: tr("Satellite, rain, rivers", "স্যাটেলাইট, বৃষ্টি, নদী"),
      text: tr("Public scientific and government data. Each value is stored with its source and time.", "উন্মুক্ত বৈজ্ঞানিক ও সরকারি তথ্য। প্রতিটি মান উৎস ও সময়সহ রাখা হয়।"),
      parts: [
        { name: tr("Sentinel-1 flood maps", "সেন্টিনেল-১ বন্যার মানচিত্র"), note: tr("Copernicus GFM radar. Sees through cloud.", "Copernicus GFM রাডার। মেঘের ভেতর দিয়েও দেখে।") },
        { name: tr("Past rain", "অতীতের বৃষ্টি"), note: tr("ERA5 reanalysis, about 5 days late. GFS fills the latest days.", "ERA5, প্রায় ৫ দিন দেরিতে আসে। শেষ কয়েক দিন GFS দিয়ে পূরণ হয়।") },
        { name: tr("River flow", "নদীর প্রবাহ"), note: tr("GloFAS modelled flow at 9 river points. Not a gauge.", "৯টি নদী-পয়েন্টে GloFAS-এর হিসাব করা প্রবাহ। মাপা মান নয়।") },
        { name: tr("River gauges", "নদীর গেজ"), note: tr("Measured levels from FFWC's public table.", "এফএফডব্লিউসির উন্মুক্ত তালিকার মাপা উচ্চতা।") },
        { name: tr("Rain forecast", "বৃষ্টির পূর্বাভাস"), note: tr("Open-Meteo, for the 5-day rain watch.", "Open-Meteo, ৫ দিনের বৃষ্টির নজরদারির জন্য।") },
        { name: tr("Flood-prone land", "বন্যাপ্রবণ জমি"), note: tr("JRC 10-year and 100-year flood zones.", "JRC-এর ১০ ও ১০০ বছরের বন্যা অঞ্চল।") },
      ] },
    { id: "collect", Icon: CloudDownload, title: tr("Collect", "সংগ্রহ"), short: tr("Every morning, and live", "প্রতিদিন সকালে ও লাইভ"),
      text: tr("One job runs every morning at 09:30. Fast-changing data is read again during the day.", "প্রতিদিন সকাল ৯:৩০-এ একটি কাজ চলে। দ্রুত বদলায় এমন তথ্য দিনের মধ্যে আবার পড়া হয়।"),
      parts: [
        { name: tr("Daily job", "দৈনিক কাজ"), note: tr("River, rain and satellite in order, then the forecast. Running it twice changes nothing.", "নদী, বৃষ্টি, স্যাটেলাইট, তারপর পূর্বাভাস। দুবার চালালেও ফল বদলায় না।") },
        { name: tr("Live readers", "লাইভ পাঠক"), note: tr("River gauges at most every 30 minutes, rain forecast every hour.", "নদীর গেজ ৩০ মিনিটে একবার, বৃষ্টির পূর্বাভাস ঘণ্টায় একবার।") },
        { name: tr("Checks", "যাচাই"), note: tr("A page that does not look right is an error, not data. A missing day stays missing.", "পাতা ঠিক না থাকলে তা ত্রুটি, তথ্য নয়। যে দিনের মান নেই তা ফাঁকাই থাকে।") },
      ] },
    { id: "store", Icon: Database, title: tr("Store", "সংরক্ষণ"), short: "MongoDB",
      text: tr("Observations, forecasts, alert changes and help requests are kept apart.", "পর্যবেক্ষণ, পূর্বাভাস, সতর্কতার পরিবর্তন ও সাহায্যের অনুরোধ আলাদা রাখা হয়।"),
      parts: [
        { name: tr("Database", "ডাটাবেস"), note: tr("Rain and river values since 2016, daily forecasts, alert history, accounts, help requests.", "২০১৬ থেকে বৃষ্টি ও নদী, দৈনিক পূর্বাভাস, সতর্কতার ইতিহাস, অ্যাকাউন্ট, সাহায্যের অনুরোধ।") },
        { name: tr("Versioned files", "সংস্করণসহ ফাইল"), note: tr("Model, satellite record and district borders. Every change is traceable.", "মডেল, স্যাটেলাইট রেকর্ড ও জেলার সীমানা। প্রতিটি পরিবর্তন খুঁজে পাওয়া যায়।") },
      ] },
    { id: "decide", Icon: Brain, title: tr("Decide", "সিদ্ধান্ত"), short: tr("Model and clear rules", "মডেল ও স্পষ্ট নিয়ম"),
      text: tr("Three separate signals. They are never mixed into one number.", "তিনটি আলাদা সংকেত। এগুলো কখনো এক সংখ্যায় মেশানো হয় না।"),
      parts: [
        { name: tr("Flood model", "বন্যা মডেল"), note: tr(`${inputs} inputs, ${s?.rounds ?? 49} small decision trees, then a correction so the chance matches past floods.`, `${n(inputs)}টি ইনপুট, ${n(s?.rounds ?? 49)}টি ছোট সিদ্ধান্ত-গাছ, তারপর অতীতের বন্যার সঙ্গে মেলানোর সংশোধন।`) },
        { name: tr("River rule", "নদীর নিয়ম"), note: tr("Above the danger level, close to it and rising, or up 0.5 m in a day.", "বিপদসীমার ওপরে, কাছে ও বাড়ছে, অথবা এক দিনে ০.৫ মি বেড়েছে।") },
        { name: tr("Rain rule", "বৃষ্টির নিয়ম"), note: tr("150 mm or more forecast in 5 days raises Stay alert.", "৫ দিনে ১৫০ মিমি বা বেশি পূর্বাভাস হলে “সতর্ক থাকুন”।") },
        { name: tr("Publishing rule", "প্রকাশের নিয়ম"), note: tr("Model alerts are published only for April to November, the months it was tested on.", "মডেলের সতর্কতা শুধু এপ্রিল থেকে নভেম্বরে প্রকাশ হয়, যে মাসগুলোতে পরীক্ষিত।") },
      ] },
    { id: "serve", Icon: Server, title: tr("Serve", "পরিবেশন"), short: tr("One API for every page", "সব পাতার জন্য একটি API"),
      text: tr("Every page reads the same API, so the map, alerts and rescue panel agree.", "সব পাতা একই API পড়ে, তাই মানচিত্র, সতর্কতা ও উদ্ধার প্যানেল মিলে যায়।"),
      parts: [
        { name: "FastAPI", note: tr("Checks every request and response against a fixed format.", "প্রতিটি অনুরোধ ও উত্তর নির্দিষ্ট ছকে যাচাই করে।") },
        { name: tr("Live alert feed", "লাইভ সতর্কতার তালিকা"), note: tr("What needs attention now, from all three signals.", "তিনটি সংকেত মিলিয়ে এখন কী জরুরি।") },
        { name: tr("Shared cache", "যৌথ ক্যাশ"), note: tr("Many visitors cause one request to a source, not many.", "অনেক দর্শক থাকলেও উৎসে একটিই অনুরোধ যায়।") },
      ] },
    { id: "show", Icon: MonitorSmartphone, title: tr("Show", "প্রদর্শন"), short: tr("Website and rescue panel", "ওয়েবসাইট ও উদ্ধার প্যানেল"),
      text: tr("Built for phones first, in Bangla and English.", "আগে ফোনের জন্য তৈরি, বাংলা ও ইংরেজিতে।"),
      parts: [
        { name: tr("Public pages", "সাধারণ পাতা"), note: tr("Alerts, Check your safety, flood map, shelters, help requests.", "সতর্কতা, এলাকার ঝুঁকি, বন্যার মানচিত্র, আশ্রয়কেন্দ্র, সাহায্যের অনুরোধ।") },
        { name: tr("Alert pop-ups", "সতর্কতার পপ-আপ"), note: tr("Open pages ask for new alerts every minute.", "খোলা পাতা প্রতি মিনিটে নতুন সতর্কতা খোঁজে।") },
        { name: tr("Rescue panel", "উদ্ধার প্যানেল"), note: tr("Teams and requests on one map, refreshed every 5 seconds.", "এক মানচিত্রে দল ও অনুরোধ, ৫ সেকেন্ডে হালনাগাদ।") },
      ] },
  ];

  const [open, setOpen] = useState("decide");
  const layer = LAYERS.find((l) => l.id === open)!;

  const STEPS: { t: string; en: string; bn: string }[] = [
    { t: "09:30", en: "The daily job collects river flow, rain and new satellite passes.", bn: "দৈনিক কাজ নদীর প্রবাহ, বৃষ্টি ও নতুন স্যাটেলাইট পাস সংগ্রহ করে।" },
    { t: tr("then", "এরপর"), en: `The model gives ${covered} districts a chance of unusual flooding today. Only data up to yesterday is used.`, bn: `মডেল ${n(covered)}টি জেলায় আজকের অস্বাভাবিক বন্যার সম্ভাবনা দেয়। শুধু গতকাল পর্যন্ত তথ্য ব্যবহার হয়।` },
    { t: tr("then", "এরপর"), en: "The result is compared with the earlier one. A new or higher level is recorded as a change.", bn: "আগের ফলের সঙ্গে মেলানো হয়। নতুন বা বাড়তি মাত্রা পরিবর্তন হিসেবে লেখা হয়।" },
    { t: tr("≤ 1 min", "≤ ১ মিনিট"), en: "Every open Rokkha page finds the new alert and shows a pop-up.", bn: "রক্ষার প্রতিটি খোলা পাতা নতুন সতর্কতা পেয়ে পপ-আপ দেখায়।" },
    { t: tr("all day", "সারা দিন"), en: "River gauges and the rain forecast are checked again, and can raise their own alerts between model runs.", bn: "নদীর গেজ ও বৃষ্টির পূর্বাভাস আবার দেখা হয়, মডেল চলার মাঝেও এগুলো নিজে সতর্ক করতে পারে।" },
  ];

  const ROWS: [string, string, string][] = [
    [tr("Flood model", "বন্যা মডেল"), tr("Once a day, 09:30", "দিনে একবার, ৯:৩০"), tr("The page says today's forecast is not in. Yesterday's is never shown as today's.", "পাতায় লেখা থাকে আজকের পূর্বাভাস আসেনি। গতকালেরটি আজকের বলে দেখানো হয় না।")],
    [tr("Satellite passes", "স্যাটেলাইট পাস"), tr("Checked daily. A district is passed every 6 to 12 days", "প্রতিদিন দেখা হয়। একটি জেলায় ৬ থেকে ১২ দিনে একবার পাস"), tr("The model uses the last pass and is told how old it is.", "মডেল সর্বশেষ পাস ব্যবহার করে, সেটি কত পুরোনো তা-ও জানে।")],
    [tr("River gauges (FFWC)", "নদীর গেজ (এফএফডব্লিউসি)"), tr("Read up to every 30 minutes, when FFWC updates", "৩০ মিনিটে একবার পড়া হয়, এফএফডব্লিউসি হালনাগাদ করলে"), tr("The last table is shown with its date. Old readings never raise an alert.", "সর্বশেষ তালিকা তারিখসহ দেখানো হয়। পুরোনো মান থেকে সতর্কতা হয় না।")],
    [tr("5-day rain watch", "৫ দিনের বৃষ্টি"), tr("Every hour", "প্রতি ঘণ্টায়"), tr("The last forecast is kept up to 6 hours, marked as old. After that: not available.", "সর্বশেষ পূর্বাভাস ৬ ঘণ্টা পর্যন্ত পুরোনো লেখা সহ থাকে। এরপর: পাওয়া যাচ্ছে না।")],
    [tr("Live alerts", "লাইভ সতর্কতা"), tr("Every minute, while a page is open", "প্রতি মিনিটে, পাতা খোলা থাকলে"), tr("One failing source is named. The others still work.", "কোনো উৎস কাজ না করলে তার নাম দেখানো হয়। বাকিগুলো চলতে থাকে।")],
    [tr("Rescue panel", "উদ্ধার প্যানেল"), tr("Every 5 seconds", "প্রতি ৫ সেকেন্ডে"), tr("The screen says it is not up to date.", "স্ক্রিনে লেখা থাকে এটি হালনাগাদ নয়।")],
  ];

  const SPEC: [string, string][] = [
    [tr("Method", "পদ্ধতি"), meta?.algorithm?.split(" (")[0] ?? "—"],
    [tr("Inputs", "ইনপুট"), tr(`${inputs}: rain (5), river (4), land (2), satellite (3), month`, `${n(inputs)}টি: বৃষ্টি (৫), নদী (৪), জমি (২), স্যাটেলাইট (৩), মাস`)],
    [tr("Trees", "গাছ"), s ? tr(`${s.rounds}, depth ${s.max_depth}, learning rate ${s.eta}`, `${n(s.rounds)}টি, গভীরতা ${n(s.max_depth)}, শেখার হার ${n(s.eta)}`) : "—"],
    [tr("Learned from", "যা থেকে শিখেছে"), n(meta?.years?.train)],
    [tr("Limits chosen on", "সীমা বাছাই"), n(meta?.years?.validation)],
    [tr("Tested on", "পরীক্ষা"), n(meta?.years?.test)],
    [tr("Correction of the chance", "সম্ভাবনার সংশোধন"), tr("Isotonic regression", "আইসোটোনিক রিগ্রেশন")],
    [tr("Get ready from", "প্রস্তুত থাকুন"), `≥ ${percent(cut?.watch)}`],
    [tr("Danger from", "বিপদ"), `≥ ${percent(cut?.alert)}`],
    [tr("Districts covered", "আওতাভুক্ত জেলা"), tr(`${covered} of 64`, `৬৪টির মধ্যে ${n(covered)}টি`)],
  ];

  const RULES: { Icon: LucideIcon; en: string; bn: string; d: string; db: string }[] = [
    { Icon: ShieldCheck, en: "A new model must earn its place", bn: "নতুন মডেলকে যোগ্যতা দেখাতে হয়", d: "It has to beat the current one on years neither has learned from, without more false Danger alarms. A person makes the decision and records it.", db: "যে বছর থেকে কেউ শেখেনি তাতে বর্তমান মডেলকে হারাতে হয়, ভুল বিপদ-সতর্কতা না বাড়িয়ে। একজন মানুষ সিদ্ধান্ত নেন ও লিখে রাখেন।" },
    { Icon: BellRing, en: "No alert from old or missing data", bn: "পুরোনো বা না থাকা তথ্যে সতর্কতা নয়", d: "A quiet page must mean quiet, not broken. Every source shows when it was last read.", db: "শান্ত পাতা মানে শান্ত, নষ্ট নয়। প্রতিটি উৎস শেষ কবে পড়া হয়েছে তা দেখা যায়।" },
    { Icon: KeyRound, en: "Personal data is protected", bn: "ব্যক্তিগত তথ্য সুরক্ষিত", d: "Passwords are stored as scrypt hashes. Help requests are visible only to approved responders. On Check your safety, your position stays in your browser.", db: "পাসওয়ার্ড scrypt হ্যাশ হিসেবে থাকে। সাহায্যের অনুরোধ শুধু অনুমোদিত উদ্ধারকর্মীরা দেখেন। এলাকার ঝুঁকি পাতায় আপনার অবস্থান ব্রাউজারেই থাকে।" },
    { Icon: Server, en: "The public server cannot be altered", bn: "উন্মুক্ত সার্ভার বদলানো যায় না", d: "Visitors can read flood data but not change it. Writing is limited to accounts, help requests and signed-in staff.", db: "দর্শক বন্যার তথ্য পড়তে পারেন, বদলাতে নয়। লেখা যায় শুধু অ্যাকাউন্ট, সাহায্যের অনুরোধ ও লগ-ইন করা কর্মীদের জন্য।" },
  ];

  return (
    <div className="mx-auto max-w-[1180px] space-y-6 px-4 py-10 md:px-6 md:py-12" data-testid="system-design">
      <div>
        <h2 className="text-[26px] font-extrabold leading-tight text-rk-forest md:text-[34px]">{tr("From satellite to alert", "স্যাটেলাইট থেকে সতর্কতা")}</h2>
        <p className="mt-2 max-w-2xl text-[15.5px] text-rk-ink">{tr("Six steps turn public data into a warning. Choose a step to see what is inside.", "ছয়টি ধাপে উন্মুক্ত তথ্য সতর্কতায় পরিণত হয়। ভেতরে কী আছে দেখতে একটি ধাপ বেছে নিন।")}</p>
      </div>

      <section className={CARD} aria-label={tr("System diagram", "সিস্টেমের চিত্র")}>
        <ol className="grid gap-1 md:grid-cols-6 md:gap-0">
          {LAYERS.map((l, i) => {
            const on = l.id === open;
            return (
              <li key={l.id} className="flex flex-col items-stretch md:flex-row md:items-center">
                <button type="button" aria-pressed={on} onClick={() => setOpen(l.id)} className={`flex w-full flex-1 items-center gap-3 rounded-2xl border-2 p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-rk-brand md:h-[150px] md:flex-col md:justify-center md:gap-1.5 md:px-2 md:text-center ${on ? "border-rk-forest bg-rk-forest text-white" : "border-rk-line bg-rk-page text-rk-forest hover:border-rk-brand"}`}>
                  <l.Icon className={`h-7 w-7 shrink-0 ${on ? "text-white" : "text-rk-brand"}`} aria-hidden="true" />
                  <span><span className="block text-[15.5px] font-extrabold">{l.title}</span><span className={`block text-[12.5px] leading-snug ${on ? "text-white/85" : "text-rk-muted"}`}>{l.short}</span></span>
                </button>
                {i < LAYERS.length - 1 && <><ArrowRight className="mx-0.5 hidden h-5 w-5 shrink-0 text-rk-brand md:block" aria-hidden="true" /><ArrowDown className="mx-auto h-4 w-4 text-rk-brand md:hidden" aria-hidden="true" /></>}
              </li>
            );
          })}
        </ol>
        <div className="mt-5 border-t border-rk-line pt-5" aria-live="polite">
          <h3 className={H3}>{layer.title}</h3>
          <p className="mt-1 text-[14.5px] text-rk-ink">{layer.text}</p>
          <dl className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            {layer.parts.map((p) => <div key={p.name} className="border-t-2 border-rk-brand/50 pt-2"><dt className="text-[14.5px] font-extrabold text-rk-forest">{p.name}</dt><dd className="mt-0.5 text-[13.5px] leading-relaxed text-rk-ink">{p.note}</dd></div>)}
          </dl>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section className={CARD}>
          <h3 className={H3}>{tr("How one alert reaches you", "একটি সতর্কতা যেভাবে আপনার কাছে পৌঁছায়")}</h3>
          <ol className="mt-4">
            {STEPS.map((x, i) => (
              <li key={i} className="grid grid-cols-[72px_18px_minmax(0,1fr)] gap-x-3">
                <span className="pt-0.5 text-right text-[13.5px] font-extrabold tabular-nums text-rk-brand-strong">{bn ? toBnNum(x.t) : x.t}</span>
                <span className="flex flex-col items-center" aria-hidden="true"><span className="mt-1.5 h-3 w-3 shrink-0 rounded-full bg-rk-brand" />{i < STEPS.length - 1 && <span className="w-0.5 flex-1 bg-rk-line" />}</span>
                <span className="pb-4 text-[14.5px] leading-relaxed text-rk-ink">{tr(x.en, x.bn)}</span>
              </li>
            ))}
          </ol>
        </section>
        <section className={CARD}>
          <h3 className={H3}>{tr("The flood model", "বন্যা মডেল")}</h3>
          <dl className="mt-3 divide-y divide-rk-line text-[14px]">
            {SPEC.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-rk-muted">{k}</dt><dd className="text-right font-bold text-rk-forest">{v}</dd></div>)}
          </dl>
          {meta?.model_version && <p className="mt-2 break-all font-mono text-[11.5px] text-rk-muted">{meta.model_version}</p>}
        </section>
      </div>

      <section className={CARD}>
        <h3 className={H3}>{tr("How often it updates, and what happens when something fails", "কত ঘন ঘন হালনাগাদ হয়, আর কিছু কাজ না করলে কী হয়")}</h3>
        <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label={tr("Update times", "হালনাগাদের সময়")}>
          <table className="w-full min-w-[640px] text-left text-[14px]">
            <thead><tr className="border-b-2 border-rk-line text-[13px] text-rk-muted"><th scope="col" className="py-2 pr-4 font-bold">{tr("Part", "অংশ")}</th><th scope="col" className="py-2 pr-4 font-bold">{tr("Updates", "হালনাগাদ")}</th><th scope="col" className="py-2 font-bold">{tr("If it fails", "কাজ না করলে")}</th></tr></thead>
            <tbody>{ROWS.map((r) => <tr key={r[0]} className="border-b border-rk-line align-top last:border-0"><th scope="row" className="py-2.5 pr-4 font-extrabold text-rk-forest">{r[0]}</th><td className="py-2.5 pr-4 text-rk-ink">{r[1]}</td><td className="py-2.5 text-rk-ink">{r[2]}</td></tr>)}</tbody>
          </table>
        </div>
      </section>

      <section className={CARD}>
        <h3 className={H3}>{tr("Rules the system keeps", "সিস্টেম যে নিয়ম মানে")}</h3>
        <ul className="mt-4 grid gap-x-8 gap-y-5 md:grid-cols-2">
          {RULES.map((r) => <li key={r.en} className="flex gap-3.5"><r.Icon className="mt-0.5 h-6 w-6 shrink-0 text-rk-brand" aria-hidden="true" /><div><p className="text-[15px] font-extrabold text-rk-forest">{tr(r.en, r.bn)}</p><p className="mt-0.5 text-[14px] leading-relaxed text-rk-ink">{tr(r.d, r.db)}</p></div></li>)}
        </ul>
        <p className="mt-5 rounded-xl bg-rk-page px-4 py-3 text-[13.5px] leading-relaxed text-rk-ink">{tr("Known limits: flood chances are for one day ahead and whole districts only. New floods are harder to catch than ongoing ones. Pop-ups need Rokkha open in a tab; there is no SMS or app notification yet.", "জানা সীমাবদ্ধতা: বন্যার সম্ভাবনা শুধু এক দিন আগের ও পুরো জেলার। চলমান বন্যার চেয়ে নতুন বন্যা ধরা কঠিন। পপ-আপের জন্য রক্ষা কোনো ট্যাবে খোলা থাকতে হয়; এসএমএস বা অ্যাপ নোটিফিকেশন এখনো নেই।")}</p>
      </section>
    </div>
  );
}
