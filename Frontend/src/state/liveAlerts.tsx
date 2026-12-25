"use client";

/**
 * Watches GET /alerts/live from every page and announces what is new: a pop-up on the page, a count on the bell, and,
 * if the person allowed it, a notification from the browser. It works while Rokkha is open in a tab.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { CloudRain, OctagonAlert, TriangleAlert, Waves, X, type LucideIcon } from "lucide-react";
import { getLiveAlerts, type LiveFeed, type LiveItem, type LiveSeverity } from "@/services/liveAlerts";
import { compareFeed, groupTitle, liveLink, liveText, liveTitle, worst } from "@/lib/liveAlertText";

export const POLL_MS = 60_000;
const SEEN_KEY = "rokkha_live_seen";
const NOTIFY_KEY = "rokkha_live_notify";

export const LIVE_LOOK: Record<LiveSeverity, { color: string; soft: string; ink: string }> = {
  danger: { color: "#DC2626", soft: "#FDECEC", ink: "#B91C1C" },
  ready: { color: "#F5A623", soft: "#FEF6E0", ink: "#8A5A06" },
  watch: { color: "#6D28D9", soft: "#F3EFFC", ink: "#5B21B6" },
};
export const liveIcon = (i: Pick<LiveItem, "source" | "severity">): LucideIcon =>
  i.source === "river" ? Waves : i.source === "watch" ? CloudRain : i.severity === "danger" ? OctagonAlert : TriangleAlert;

type Permission = "on" | "off" | "blocked" | "unsupported";

interface LiveState {
  feed: LiveFeed | null;
  status: "loading" | "ok" | "error";
  /** When this browser last got an answer (ms). */
  checkedAt: number | null;
  unread: number;
  markRead: () => void;
  notify: Permission;
  toggleNotify: () => void;
  /** Shows a sample pop-up, marked as a test. */
  test: () => void;
}

const Ctx = createContext<LiveState | null>(null);

const isBn = () => { try { return localStorage.getItem("rokkha_lang") === "bn"; } catch { return false; } };
const read = (): string[] => { try { const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; } };
const save = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* private window: this visit only */ } };

export interface PopUp { title: string; text: string; severity: LiveSeverity; Icon: LucideIcon; href?: string; tag?: string }

/** The one pop-up every alert uses. `tag` marks a test or a simulation, so neither can pass for a real alert. */
export function showPopUp({ title, text, severity, Icon, href, tag }: PopUp, id?: string) {
  const bn = isBn();
  const look = LIVE_LOOK[severity];
  toast.custom((t) => (
    <div role={severity === "danger" && !tag ? "alert" : "status"} data-testid="live-popup" className="flex w-[min(92vw,380px)] font-sans items-start gap-3 rounded-2xl border border-rk-line bg-white p-3.5 shadow-[0_16px_44px_rgb(23_61_50/0.22)]" style={{ borderLeft: `6px solid ${look.color}` }}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl" style={{ background: look.soft, color: look.ink }}><Icon className="h-5 w-5" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1">
        {tag && <span className="mb-1 inline-block rounded-full bg-rk-forest px-2 py-px text-[11px] font-bold text-white">{tag}</span>}
        <p className="text-[15px] font-extrabold leading-snug text-rk-forest">{title}</p>
        <p className="mt-0.5 text-[13px] leading-snug text-rk-ink">{text}</p>
        {href && <a href={href} onClick={() => toast.dismiss(t)} className="mt-1.5 inline-block text-[13px] font-bold text-rk-brand-strong underline underline-offset-4">{bn ? "বিস্তারিত দেখুন" : "View details"}</a>}
      </div>
      <button type="button" onClick={() => toast.dismiss(t)} aria-label={bn ? "বন্ধ করুন" : "Close"} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-rk-muted hover:bg-rk-secondary"><X className="h-4 w-4" aria-hidden="true" /></button>
    </div>
  ), { id, duration: severity === "danger" ? 20_000 : 12_000 });
}

export function LiveAlertsProvider({ children }: { children: React.ReactNode }) {
  const [feed, setFeed] = useState<LiveFeed | null>(null);
  const [status, setStatus] = useState<LiveState["status"]>("loading");
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [unreadIds, setUnreadIds] = useState<string[]>([]);
  const [notify, setNotify] = useState<Permission>("off");
  const notifyRef = useRef<Permission>("off");
  notifyRef.current = notify;

  useEffect(() => {
    if (!("Notification" in window)) return setNotify("unsupported");
    if (Notification.permission === "denied") return setNotify("blocked");
    try { setNotify(Notification.permission === "granted" && localStorage.getItem(NOTIFY_KEY) === "1" ? "on" : "off"); } catch { /* stays off */ }
  }, []);

  const device = useCallback((title: string, body: string, tag: string) => {
    if (notifyRef.current !== "on") return;
    try { new Notification(title, { body, icon: "/logo.png", tag }); } catch { /* some phones only allow this from an installed app */ }
  }, []);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let busy = false;
    let last = 0;

    const check = async () => {
      if (busy) return;
      busy = true;
      clearTimeout(timer);
      try {
        const next = await getLiveAlerts();
        if (!alive) return;
        const { fresh, seen } = compareFeed(read(), next);
        save(SEEN_KEY, JSON.stringify(seen));
        setFeed(next);
        setStatus("ok");
        last = Date.now();
        setCheckedAt(last);
        const current = new Set(next.items.map((i) => i.id));
        setUnreadIds((u) => Array.from(new Set([...u.filter((id) => current.has(id)), ...fresh.map((i) => i.id)])));
        if (fresh.length) {
          const bn = isBn();
          const one = fresh[0];
          const severity = worst(fresh);
          const title = fresh.length === 1 ? liveTitle(one, bn) : groupTitle(fresh, bn);
          const text = fresh.length === 1 ? liveText(one, bn) : liveTitle(one, bn);
          showPopUp({ title, text, severity, Icon: liveIcon({ source: one.source, severity }), href: fresh.length === 1 ? liveLink(one) : "/alerts?source=stored" }, one.id);
          device(title, text, one.id);
        }
      } catch {
        if (alive) setStatus("error");
      } finally {
        busy = false;
        if (alive) timer = setTimeout(tick, POLL_MS);
      }
    };
    // A hidden tab only keeps asking when the person wants notifications from it.
    const tick = () => { if (!document.hidden || notifyRef.current === "on") void check(); else timer = setTimeout(tick, POLL_MS); };
    const onShow = () => { if (!document.hidden && Date.now() - last > POLL_MS / 2) void check(); };

    void check();
    document.addEventListener("visibilitychange", onShow);
    return () => { alive = false; clearTimeout(timer); document.removeEventListener("visibilitychange", onShow); };
  }, [device]);

  const markRead = useCallback(() => setUnreadIds([]), []);
  const toggleNotify = useCallback(async () => {
    if (!("Notification" in window)) return;
    if (notifyRef.current === "on") { save(NOTIFY_KEY, "0"); return setNotify("off"); }
    const answer = await Notification.requestPermission();
    if (answer === "granted") { save(NOTIFY_KEY, "1"); setNotify("on"); } else setNotify(answer === "denied" ? "blocked" : "off");
  }, []);
  const test = useCallback(() => {
    const bn = isBn();
    const title = bn ? "সতর্কতা এলে এমন দেখাবে" : "This is how an alert looks";
    const text = bn ? "এটি পরীক্ষা। এখন কোনো আসল সতর্কতা জারি হয়নি।" : "This is a test. No real alert was raised.";
    const tag = bn ? "পরীক্ষা" : "Test";
    showPopUp({ title, text, severity: "danger", Icon: OctagonAlert, tag }, "test");
    device(`[${tag}] ${title}`, text, "test");
  }, [device]);

  const value = useMemo<LiveState>(() => ({ feed, status, checkedAt, unread: unreadIds.length, markRead, notify, toggleNotify, test }), [feed, status, checkedAt, unreadIds, markRead, notify, toggleNotify, test]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLiveAlerts(): LiveState {
  const found = useContext(Ctx);
  if (!found) throw new Error("useLiveAlerts needs <LiveAlertsProvider> (app/providers.tsx).");
  return found;
}
