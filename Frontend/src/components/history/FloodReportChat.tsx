// Rokkha Bot: one chat for the whole site.
//  * a typed question goes to the server's assistant (Groq, grounded in what the site shows right now);
//  * a question about a year in the FFWC annual reports is answered from those reports, with the page to check;
//  * on the flood map the three quick questions are answered from what the map shows, with no AI call.
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Bot, RotateCcw, Send, X } from "lucide-react";
import { answerQuestion, loadNarratives, type ChatAnswer } from "@/lib/ffwc/chat";
import { FFWC_CREDIT } from "@/lib/ffwc/data";
import { chatWithRokkha, type ChatTurn } from "@/services/assistant";

type Msg = { role: "user" | "bot"; text: string; citations?: ChatAnswer["citations"]; link?: string | null; by?: "ai" | "rokkha" | "report" };

/** What the map is showing right now. The quick answers are written from this and from official guidance, never by a language model. */
export interface MapFacts {
  /** Chosen day, e.g. "Today" / "Wed 15 Jul". */
  dayLabel: string;
  isToday: boolean;
  /** Districts at Danger on that day, highest chance first, chance as 0..1. */
  danger: { name: string; chance: number }[];
  getReady: number;
  /** Highest later day with more districts in Danger than the chosen day, if any. */
  peak: { weekday: string; count: number } | null;
  /** Days of forecast after the chosen day. */
  daysAhead: number;
  /** The scenario is simulated (demonstration mode). */
  simulated: boolean;
  covered: boolean;
}

const GUIDANCE = {
  en: [
    "Move papers, medicine, phone and valuables up high, and keep them in a bag you can grab.",
    "Charge your phone and keep a torch and drinking water ready.",
    "Know your route to the nearest shelter before water rises. Do not walk or drive through floodwater.",
    "Follow your local authority and the Flood Forecasting and Warning Centre. Life in danger? Call 999. Recorded flood warnings: 1090.",
  ],
  bn: [
    "কাগজপত্র, ওষুধ, ফোন ও দামি জিনিস উঁচুতে রাখুন এবং হাতের কাছে একটি ব্যাগে রাখুন।",
    "ফোনে চার্জ দিন; টর্চ ও খাবার পানি প্রস্তুত রাখুন।",
    "পানি বাড়ার আগেই কাছের আশ্রয়কেন্দ্রের পথ জেনে রাখুন। বন্যার পানিতে হাঁটবেন না, গাড়ি চালাবেন না।",
    "স্থানীয় প্রশাসন ও বন্যা পূর্বাভাস ও সতর্কীকরণ কেন্দ্রের নির্দেশ মানুন। জীবন বিপন্ন? ৯৯৯। রেকর্ড করা বন্যা সতর্কবার্তা: ১০৯০।",
  ],
};

const QUICK = [
  { id: "who", en: "Who is in danger today?", bn: "আজ কারা বিপদে আছে?" },
  { id: "peak", en: "When is the peak?", bn: "সর্বোচ্চ অবস্থা কবে?" },
  { id: "what", en: "What should I do?", bn: "আমার কী করা উচিত?" },
] as const;

function quickAnswer(id: (typeof QUICK)[number]["id"], f: MapFacts, bn: boolean): string {
  const num = (v: number | string) => (bn ? String(v).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]) : String(v));
  const pct = (c: number) => `${num(Math.round(c * 100))}%`;
  const label = f.simulated ? (bn ? " (পরীক্ষামূলক দৃশ্যপট; সরকারি সতর্কবার্তা নয়)" : " (simulated scenario; not an official warning)") : bn ? " (সরকারি সতর্কবার্তা নয়)" : " (not an official warning)";
  if (id === "what") return GUIDANCE[bn ? "bn" : "en"].map((x) => `• ${x}`).join("\n");
  if (!f.covered) return bn ? "এই দিনের জন্য কোনো পূর্বাভাস নেই, তাই কিছু বলা যাচ্ছে না। অনুপস্থিত তথ্য মানে ঝুঁকি শূন্য নয়।" : "There is no forecast for this day, so nothing can be said. Missing data does not mean no risk.";
  if (id === "who") {
    const day = f.isToday ? (bn ? "আজ" : "today") : f.dayLabel;
    if (f.danger.length === 0)
      return (bn ? `${day} কোনো জেলা বিপদ মাত্রায় নেই। ${num(f.getReady)}টি জেলা “প্রস্তুত থাকুন”। “কম ঝুঁকি” মানে নিরাপদ নয়।` : `No district is at Danger level ${day}. ${f.getReady} district${f.getReady === 1 ? " is" : "s are"} at Get ready. Low risk does not mean safe.`) + label;
    const list = f.danger.slice(0, 8).map((d) => `• ${d.name} ${pct(d.chance)}`).join("\n");
    const more = f.danger.length > 8 ? (bn ? `\n…আরও ${num(f.danger.length - 8)}টি` : `\n…and ${f.danger.length - 8} more`) : "";
    return (bn ? `${day} ${num(f.danger.length)}টি জেলা বিপদে আছে (সংখ্যাটি স্যাটেলাইটে অস্বাভাবিক বন্যার পানি দেখা যাওয়ার সম্ভাবনা):` : `${f.danger.length} district${f.danger.length === 1 ? " is" : "s are"} in danger ${day} (the number is the chance a satellite would see unusual flood water):`) + `\n${list}${more}` + label;
  }
  if (!f.peak) return (bn ? `পরবর্তী ${num(f.daysAhead)} দিনে বিপদে থাকা জেলার সংখ্যা এই দিনের চেয়ে বাড়ার পূর্বাভাস নেই।` : `No day in the next ${f.daysAhead} days has more districts in danger than ${f.isToday ? "today" : f.dayLabel}.`) + label;
  return (bn ? `পূর্বাভাসে ${f.peak.weekday} সবচেয়ে বেশি, প্রায় ${num(f.peak.count)}টি জেলা বিপদে থাকতে পারে।` : `The forecast is highest on ${f.peak.weekday}, when about ${f.peak.count} districts could be in danger.`) + label;
}

const SUGGESTED = {
  en: ["Will it rain in my area?", "What do the colours mean?", "What should I do before a flood?", "Where is the nearest shelter?", "Which rivers are rising?", "How accurate is Rokkha?"],
  bn: ["আমার এলাকায় কি বৃষ্টি হবে?", "রঙের মানে কী?", "বন্যার আগে কী করব?", "কাছের আশ্রয়কেন্দ্র কোথায়?", "কোন নদী বাড়ছে?", "রক্ষা কতটা নির্ভুল?"],
};
const PAGE: Record<string, [string, string]> = {
  "/map": ["Open the flood map", "বন্যা মানচিত্র খুলুন"], "/safety": ["Check your safety", "আপনার এলাকার ঝুঁকি দেখুন"], "/alerts": ["Open Alerts", "সতর্কতা খুলুন"],
  "/shelters": ["Find shelters", "আশ্রয়কেন্দ্র খুঁজুন"], "/contacts": ["Emergency numbers", "জরুরি নম্বর"], "/intelligence": ["See how the AI works", "এআই কীভাবে কাজ করে"],
  "/about": ["About Rokkha", "রক্ষা সম্পর্কে"], "/hydro": ["See the data", "তথ্য দেখুন"], "/login": ["Rescue login", "উদ্ধার লগইন"],
};
const pageWords = (link: string, bn: boolean) => PAGE[link.split("?")[0]]?.[bn ? 1 : 0] ?? (bn ? "পাতাটি খুলুন" : "Open the page");
const SAVED = "rokkha_chat";
const load = (): Msg[] => { try { return JSON.parse(window.sessionStorage.getItem(SAVED) ?? "[]") as Msg[]; } catch { return []; } };

export function FloodReportChat({ bn, onClose, initialQuestion, facts }: { bn: boolean; onClose: () => void; initialQuestion?: string; facts?: MapFacts }) {
  const [msgs, setMsgs] = useState<Msg[]>(load);
  const [input, setInput] = useState(initialQuestion ?? "");
  const [waiting, setWaiting] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const tr = (en: string, b: string) => (bn ? b : en);

  useEffect(() => {
    alive.current = true;
    loadNarratives().catch(() => undefined); // only needed for questions about the annual reports
    if (window.matchMedia("(min-width: 1024px)").matches) field.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => { alive.current = false; window.removeEventListener("keydown", esc); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try { window.sessionStorage.setItem(SAVED, JSON.stringify(msgs.slice(-30))); } catch { /* private window */ }
    end.current?.scrollIntoView({ block: "nearest" });
  }, [msgs, waiting]);

  const askQuick = (id: (typeof QUICK)[number]["id"]) => {
    const q = QUICK.find((x) => x.id === id)!;
    setMsgs((m) => [...m, { role: "user", text: bn ? q.bn : q.en }, { role: "bot", text: quickAnswer(id, facts!, bn), by: "rokkha" }]);
  };

  const ask = async (raw: string) => {
    const q = raw.trim();
    if (!q || waiting) return;
    setInput("");
    const past: ChatTurn[] = msgs.slice(-4).map((m) => ({ role: m.role === "user" ? "user" : "assistant", text: m.text }));
    setMsgs((m) => [...m, { role: "user", text: q }]);
    // A year or a record: the annual reports have the exact figure and the page it is printed on.
    if (/\b(20[0-2]\d)\b/.test(q) && /peak|highest|record|report|level|danger/i.test(q)) {
      const report = await loadNarratives().then(() => answerQuestion(q)).catch(() => null);
      if (report?.citations.length) {
        if (alive.current) setMsgs((m) => [...m, { role: "bot", text: report.text, citations: report.citations, by: "report" }]);
        return;
      }
    }
    setWaiting(true);
    const answer = await chatWithRokkha(q, past, bn);
    if (!alive.current) return;
    setWaiting(false);
    if (answer === "busy") setMsgs((m) => [...m, { role: "bot", text: tr("Many questions at once. Please wait a minute and ask again.", "একসঙ্গে অনেক প্রশ্ন এসেছে। এক মিনিট পরে আবার জিজ্ঞাসা করুন।") }]);
    else if (answer === "offline") setMsgs((m) => [...m, { role: "bot", text: tr("I could not reach Rokkha just now. Check your connection and try again. If life is in danger, call 999.", "এই মুহূর্তে রক্ষার সঙ্গে সংযোগ হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন। জীবন বিপন্ন হলে ৯৯৯ নম্বরে কল করুন।") }]);
    else setMsgs((m) => [...m, { role: "bot", text: answer.text, link: answer.link, by: answer.source }]);
  };

  const chip = "min-h-10 rounded-full border border-rk-line bg-white px-3.5 text-left text-[13.5px] font-semibold text-rk-forest hover:border-rk-brand hover:bg-rk-brand-soft";
  return (
    <section role="dialog" aria-label={tr("Rokkha Bot", "রক্ষা বট")} data-testid="rokkha-chat"
      className="fixed inset-x-2 bottom-2 z-[880] flex h-[min(620px,calc(100svh-90px))] flex-col overflow-hidden rounded-2xl border border-rk-line bg-rk-page shadow-2xl sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[400px]">
      <header className="flex items-center gap-3 bg-[#165B43] px-4 py-3 text-white">
        <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15"><Bot className="h-6 w-6" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-extrabold leading-tight text-white">{tr("Rokkha Bot", "রক্ষা বট")}</h2>
          <p className="text-[12.5px] text-white/85">{tr("Ask me anything about floods or this site", "বন্যা বা এই সাইট নিয়ে যেকোনো প্রশ্ন করুন")}</p>
        </div>
        {msgs.length > 0 && <button type="button" onClick={() => setMsgs([])} aria-label={tr("Start again", "নতুন করে শুরু")} title={tr("Start again", "নতুন করে শুরু")} className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-white/15"><RotateCcw className="h-4 w-4" aria-hidden="true" /></button>}
        <button type="button" onClick={onClose} aria-label={tr("Close", "বন্ধ করুন")} className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-white/15"><X className="h-5 w-5" aria-hidden="true" /></button>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3.5" aria-live="polite">
        {msgs.length === 0 && (
          <div>
            <p className="rounded-2xl rounded-tl-sm bg-white px-4 py-3 text-[15px] leading-relaxed text-rk-ink shadow-sm">{tr("Hello! I can tell you about rain, rivers, floods, your district and how to stay safe. What would you like to know?", "স্বাগতম! আমি বৃষ্টি, নদী, বন্যা, আপনার জেলা ও নিরাপদ থাকার উপায় জানাতে পারি। কী জানতে চান?")}</p>
            <div role="group" aria-label={facts ? tr("More questions", "আরও প্রশ্ন") : tr("Quick questions", "দ্রুত প্রশ্ন")} className="mt-3 flex flex-wrap gap-2">
              {SUGGESTED[bn ? "bn" : "en"].map((q) => <button key={q} type="button" className={chip} onClick={() => void ask(q)}>{q}</button>)}
            </div>
          </div>
        )}
        {msgs.map((m, i) => m.role === "user" ? (
          <p key={i} className="ml-auto w-fit max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-sm bg-[#165B43] px-4 py-2.5 text-[15px] text-white">{m.text}</p>
        ) : (
          <div key={i} className="max-w-[92%]">
            <p className="whitespace-pre-line rounded-2xl rounded-tl-sm bg-white px-4 py-3 text-[15px] leading-relaxed text-rk-ink shadow-sm">{m.text}</p>
            {m.link && <a href={m.link} className="mt-1.5 inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#165B43] bg-white px-3.5 text-[13.5px] font-bold text-[#165B43] hover:bg-[#EAF7EF]">{pageWords(m.link, bn)} <ArrowRight className="h-4 w-4" aria-hidden="true" /></a>}
            {m.citations && m.citations.length > 0 && (
              <p className="mt-1.5 flex flex-wrap gap-1.5">
                {m.citations.map((c, j) => <span key={j} className="rounded-full bg-rk-secondary px-2 py-0.5 text-[11.5px] font-semibold text-rk-muted">FFWC {c.year} · p.{c.pdf_page}{c.draft ? " · draft" : ""}{c.url && <> <a href={c.url} target="_blank" rel="noreferrer" className="underline">PDF</a></>}</span>)}
              </p>
            )}
            {m.by && <p className="mt-1 text-[11.5px] text-rk-muted">{m.by === "ai" ? tr("Written by AI from Rokkha's data", "রক্ষার তথ্য থেকে এআই লিখেছে") : m.by === "report" ? FFWC_CREDIT : tr("From Rokkha's data", "রক্ষার তথ্য থেকে")}</p>}
          </div>
        ))}
        {waiting && <p role="status" className="flex w-fit items-center gap-1.5 rounded-2xl rounded-tl-sm bg-white px-4 py-3.5 shadow-sm"><span className="sr-only">{tr("Rokkha Bot is writing", "রক্ষা বট লিখছে")}</span>{[0, 150, 300].map((d) => <span key={d} aria-hidden="true" className="h-2 w-2 rounded-full bg-rk-brand motion-safe:animate-bounce" style={{ animationDelay: `${d}ms` }} />)}</p>}
        <div ref={end} />
      </div>

      {facts && (
        <div className="flex gap-2 overflow-x-auto border-t border-rk-line bg-white px-3 py-2" role="group" aria-label={tr("Quick questions", "দ্রুত প্রশ্ন")}>
          {QUICK.map((q) => <button key={q.id} type="button" onClick={() => askQuick(q.id)} className={`${chip} shrink-0`}>{bn ? q.bn : q.en}</button>)}
        </div>
      )}
      <form className="border-t border-rk-line bg-white p-3" onSubmit={(e) => { e.preventDefault(); void ask(input); }}>
        <div className="flex gap-2">
          <input ref={field} value={input} onChange={(e) => setInput(e.target.value)} maxLength={300} placeholder={tr("Type your question…", "আপনার প্রশ্ন লিখুন…")} aria-label={tr("Question", "প্রশ্ন")}
            className="h-12 min-w-0 flex-1 rounded-xl border border-rk-line bg-rk-page px-3.5 text-[16px] text-rk-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-rk-brand" />
          <button type="submit" disabled={waiting || !input.trim()} aria-label={tr("Ask", "পাঠান")} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#165B43] text-white hover:bg-[#114835] disabled:opacity-50"><Send className="h-5 w-5" aria-hidden="true" /></button>
        </div>
        <p className="mt-1.5 text-[11.5px] leading-snug text-rk-muted">{tr("Questions are answered with an outside AI service (Groq). Do not type names or phone numbers. Life in danger? Call 999.", "প্রশ্নের উত্তরে বাইরের এআই সেবা (Groq) ব্যবহার হয়। নাম বা ফোন নম্বর লিখবেন না। জীবন বিপন্ন? ৯৯৯।")}</p>
      </form>
    </section>
  );
}

/** The round button and its chat, for pages that do not have their own. */
export function AskRokkha({ bn, className }: { bn: boolean; className: string }) {
  const [open, setOpen] = useState(false);
  if (open) return <FloodReportChat bn={bn} onClose={() => setOpen(false)} />;
  return (
    <button type="button" onClick={() => setOpen(true)} aria-label={bn ? "রক্ষা বটকে জিজ্ঞাসা করুন" : "Ask Rokkha Bot"} data-testid="ask-rokkha" className={`${className} inline-flex h-12 items-center gap-2 rounded-full bg-[#165B43] pl-3.5 pr-4 text-[14.5px] font-bold text-white shadow-lg hover:bg-[#114835]`}>
      <Bot className="h-5 w-5" aria-hidden="true" /><span className="hidden sm:inline">{bn ? "রক্ষা বটকে জিজ্ঞাসা করুন" : "Ask Rokkha Bot"}</span><span className="sm:hidden">{bn ? "জিজ্ঞাসা করুন" : "Ask"}</span>
    </button>
  );
}
