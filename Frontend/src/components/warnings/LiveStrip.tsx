"use client";

// "Watching live": when the server was last asked, how fresh each source is, what is going on now, and the pop-up settings.

import React, { useEffect, useState } from "react";
import { ArrowRight, BellRing, CloudRain, FlaskConical, Waves, Zap, type LucideIcon } from "lucide-react";
import { LIVE_LOOK, liveIcon, useLiveAlerts } from "@/state/liveAlerts";
import { liveLink, liveText, liveTitle } from "@/lib/liveAlertText";
import type { LiveSource } from "@/services/liveAlerts";
import { formatDay } from "@/lib/dates";
import { toBnNum } from "@/lib/translations";

const ICON: Record<LiveSource["id"], LucideIcon> = { model: Zap, river: Waves, watch: CloudRain };

export function LiveStrip({ bn }: { bn: boolean }) {
  const tr = (en: string, b: string) => (bn ? b : en);
  const { feed, status, checkedAt, notify, toggleNotify, test } = useLiveAlerts();
  const [now, setNow] = useState(0);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t); }, []);

  const ago = checkedAt && now ? Math.max(0, Math.round((now - checkedAt) / 1000)) : 0;
  const agoText = ago < 8 ? tr("just now", "এইমাত্র") : ago < 90 ? tr(`${ago} seconds ago`, `${toBnNum(ago)} সেকেন্ড আগে`) : tr(`${Math.round(ago / 60)} minutes ago`, `${toBnNum(Math.round(ago / 60))} মিনিট আগে`);
  const time = (iso: string) => { const s = new Date(iso).toLocaleTimeString(bn ? "bn-BD" : "en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Dhaka" }); return bn ? toBnNum(s) : s; };

  const word = (s: LiveSource): { name: string; note: string; ok: boolean } => {
    const lang = bn ? "bn" : "en";
    const ok = s.status === "current";
    if (s.id === "model") return { name: tr("Flood model", "বন্যা মডেল"), ok, note: ok ? tr("ran today", "আজ চলেছে") : s.status === "out_of_season" ? tr("resting until April", "এপ্রিল পর্যন্ত বন্ধ") : s.status === "waiting" ? tr("today's run not in yet", "আজকের ফল এখনো আসেনি") : tr("not reachable", "পাওয়া যাচ্ছে না") };
    if (s.id === "river") return { name: tr("River gauges", "নদীর পানি"), ok, note: ok ? tr("measured today or yesterday", "আজ বা গতকাল মাপা") : s.status === "stale" && s.updated_at ? tr(`last measured ${formatDay(s.updated_at, lang)}`, `শেষ মাপা ${formatDay(s.updated_at, lang)}`) : tr("not reachable", "পাওয়া যাচ্ছে না") };
    return { name: tr("Rain, next 5 days", "বৃষ্টি, সামনের ৫ দিন"), ok, note: s.updated_at && s.status !== "unavailable" ? tr(`updated ${time(s.updated_at)}`, `হালনাগাদ ${time(s.updated_at)}`) : tr("not reachable", "পাওয়া যাচ্ছে না") };
  };

  const items = feed?.items ?? [];
  return (
    <section aria-label={tr("Live alerts", "লাইভ সতর্কতা")} data-testid="live-strip" className="rounded-2xl border border-rk-line bg-white p-3.5 shadow-[0_4px_18px_rgb(23_61_50/0.05)] sm:px-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <p className="flex items-center gap-2.5 text-[15px] font-extrabold text-rk-forest" aria-live="off">
          <span className="relative flex h-3 w-3" aria-hidden="true">
            {status === "ok" && <span className="absolute inline-flex h-full w-full rounded-full bg-[#1E7A44] opacity-60 motion-safe:animate-ping" />}
            <span className="relative inline-flex h-3 w-3 rounded-full" style={{ background: status === "error" ? "#DC2626" : status === "ok" ? "#1E7A44" : "#94A3B8" }} />
          </span>
          {status === "error" ? tr("Live check failed, trying again", "লাইভ দেখা যায়নি, আবার চেষ্টা হচ্ছে") : tr("Watching live", "লাইভ নজর রাখা হচ্ছে")}
          {checkedAt && <span className="text-[13px] font-medium text-rk-muted">{tr(`checked ${agoText}`, `${agoText} দেখা হয়েছে`)}</span>}
        </p>
        <ul className="flex flex-1 flex-wrap gap-x-5 gap-y-1.5 text-[13px]">
          {(feed?.sources ?? []).map((s) => {
            const w = word(s);
            const Icon = ICON[s.id];
            return <li key={s.id} className="inline-flex items-center gap-1.5 text-rk-muted"><Icon className={`h-4 w-4 ${w.ok ? "text-rk-brand" : "text-rk-muted"}`} aria-hidden="true" /><strong className="font-bold text-rk-forest">{w.name}</strong> {w.note}</li>;
          })}
        </ul>
        <div className="flex flex-wrap gap-2">
          {notify !== "unsupported" && (
            <button type="button" onClick={toggleNotify} disabled={notify === "blocked"} aria-pressed={notify === "on"} data-testid="live-notify" className={`inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-[13.5px] font-bold disabled:opacity-70 ${notify === "on" ? "bg-rk-brand-soft text-rk-brand-strong" : "bg-rk-forest text-white hover:bg-[#0F2D24]"}`}>
              <BellRing className="h-4 w-4" aria-hidden="true" />
              {notify === "on" ? tr("Notifications on", "নোটিফিকেশন চালু") : notify === "blocked" ? tr("Blocked in this browser", "এই ব্রাউজারে বন্ধ করা") : tr("Notify me", "আমাকে জানান")}
            </button>
          )}
          <button type="button" onClick={test} data-testid="live-test" className="inline-flex min-h-10 items-center gap-2 rounded-full border border-rk-line px-4 text-[13.5px] font-bold text-rk-forest hover:bg-rk-secondary"><FlaskConical className="h-4 w-4" aria-hidden="true" />{tr("Try a test alert", "পরীক্ষা করে দেখুন")}</button>
        </div>
      </div>
      {notify === "on" && <p className="mt-2 text-[12.5px] text-rk-muted">{tr("You will be notified while Rokkha is open in a tab, even in the background.", "রক্ষা কোনো ট্যাবে খোলা থাকলে, পেছনে থাকলেও, আপনাকে জানানো হবে।")}</p>}
      {items.length > 0 && (
        <ul className="mt-3 grid gap-2 border-t border-rk-line pt-3 md:grid-cols-2 xl:grid-cols-3" data-testid="live-items">
          {items.slice(0, 6).map((i) => {
            const look = LIVE_LOOK[i.severity];
            const Icon = liveIcon(i);
            return (
              <li key={i.id}>
                <a href={liveLink(i)} className="flex h-full items-start gap-3 rounded-xl p-3 hover:shadow-sm" style={{ background: look.soft, borderLeft: `5px solid ${look.color}` }}>
                  <Icon className="mt-0.5 h-5 w-5 shrink-0" style={{ color: look.ink }} aria-hidden="true" />
                  <span className="min-w-0 flex-1"><span className="block text-[14.5px] font-extrabold text-rk-forest">{liveTitle(i, bn)}</span><span className="block text-[13px] text-rk-ink">{liveText(i, bn)}</span></span>
                  <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-rk-forest" aria-hidden="true" />
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
