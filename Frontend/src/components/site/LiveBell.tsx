"use client";

// The bell in the header: how many new alerts there are, and the current ones in a small list.

import React, { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { LIVE_LOOK, liveIcon, useLiveAlerts } from "@/state/liveAlerts";
import { liveLink, liveText, liveTitle } from "@/lib/liveAlertText";
import { toBnNum } from "@/lib/translations";

export function LiveBell({ bn }: { bn: boolean }) {
  const tr = (en: string, b: string) => (bn ? b : en);
  const { feed, status, unread, markRead } = useLiveAlerts();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
  }, [open]);

  const items = feed?.items ?? [];
  const count = unread > 9 ? "9+" : String(unread);
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        data-testid="live-bell"
        aria-expanded={open}
        aria-label={unread ? tr(`Alerts: ${unread} new`, `সতর্কতা: ${toBnNum(unread)}টি নতুন`) : tr("Alerts", "সতর্কতা")}
        onClick={() => { if (!open) markRead(); setOpen(!open); }}
        className="relative inline-flex h-11 w-11 items-center justify-center rounded-xl border border-rk-line bg-rk-surface text-rk-forest hover:bg-rk-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rk-brand"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unread > 0 && <span data-testid="live-unread" className="absolute -right-1.5 -top-1.5 min-w-[20px] rounded-full bg-[#DC2626] px-1 text-center text-[11.5px] font-bold leading-5 text-white">{bn ? toBnNum(count) : count}</span>}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-16 z-[900] rounded-2xl border border-rk-line bg-white p-3 shadow-[var(--rk-shadow-float)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[340px]">
          <p className="px-1 text-[15px] font-extrabold text-rk-forest">{tr("Right now", "এই মুহূর্তে")}</p>
          {status === "error" && <p className="mt-1 px-1 text-[13px] text-rk-muted">{tr("Live alerts could not be checked. This does not mean there is no risk.", "লাইভ সতর্কতা দেখা যায়নি। এর মানে ঝুঁকি নেই, তা নয়।")}</p>}
          {status === "loading" && <p className="mt-1 px-1 text-[13px] text-rk-muted">{tr("Checking…", "দেখা হচ্ছে…")}</p>}
          {status === "ok" && items.length === 0 && <p className="mt-1 px-1 text-[13px] text-rk-muted">{tr("No new flood danger found.", "নতুন কোনো বন্যার বিপদ পাওয়া যায়নি।")}</p>}
          <ul className="mt-2 max-h-[50vh] space-y-1.5 overflow-y-auto">
            {items.slice(0, 8).map((i) => {
              const Icon = liveIcon(i);
              return (
                <li key={i.id}>
                  <a href={liveLink(i)} className="flex items-start gap-2.5 rounded-xl p-2.5 hover:opacity-90" style={{ background: LIVE_LOOK[i.severity].soft }}>
                    <Icon className="mt-0.5 h-4 w-4 shrink-0" style={{ color: LIVE_LOOK[i.severity].ink }} aria-hidden="true" />
                    <span><span className="block text-[13.5px] font-bold text-rk-forest">{liveTitle(i, bn)}</span><span className="block text-[12.5px] text-rk-ink">{liveText(i, bn)}</span></span>
                  </a>
                </li>
              );
            })}
          </ul>
          <a href="/alerts" className="mt-2 block rounded-xl bg-rk-brand-soft px-3 py-2.5 text-center text-[13.5px] font-bold text-rk-forest hover:bg-rk-mist">{tr("Open Alerts", "সতর্কতা খুলুন")}</a>
        </div>
      )}
    </div>
  );
}
