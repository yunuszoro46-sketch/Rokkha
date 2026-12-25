"use client";

// The rescue panel. Only for rescue teams and moderators: everyone else sees
// the Rescue login (one click, no password) instead. Inside, one clear row of
// panels, all reading the same shared live data:
//   Mission board     (moderators) zones, teams and routes on one map: the default
//   All requests      (moderators) the request desk: every request, team settings, approvals, AI help
//   My team           (rescue teams) my order, my route and chat
//   Live missions map every team and mission on one read-only map
//   SOS board         the real requests sent with the SOS button
// "?view=live" opens the Live missions map directly, "?view=desk" the request desk.

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { AccountUser } from "@/services/auth";
import { Language } from "@/lib/translations";
import { QuickEntry } from "../QuickEntry";
import { MemberMissions } from "./MemberMissions";
import { OpsStateProvider } from "./useOpsState";
import { LIVE_MISSIONS_EVENT } from "./panels/ccShared";

// Each view carries its own map code: only the one on screen is downloaded.
const Loading = () => <div role="status" className="flex min-h-[420px] items-center justify-center rounded-2xl border border-rk-line bg-white text-sm font-bold text-rk-forest">Rokkha…</div>;
const MissionBoard = dynamic(() => import("./mission/MissionBoard").then((m) => m.MissionBoard), { ssr: false, loading: Loading });
const CommandCentre = dynamic(() => import("./CommandCentre").then((m) => m.CommandCentre), { ssr: false, loading: Loading });
const PublicLiveMap = dynamic(() => import("./PublicLiveMap").then((m) => m.PublicLiveMap), { ssr: false, loading: Loading });

interface Props {
  user: AccountUser | null;
  lang: Language;
  onEntered: (user: AccountUser) => void;
}

type View = "board" | "desk" | "team" | "live";

export function RescueConsole({ user, lang, onEntered }: Props) {
  const bn = lang === "bn";
  const tr = (en: string, bnText: string) => (bn ? bnText : en);
  const moderator = user?.role === "admin";
  const localPreview = user?.email === "moderator@local-demo.rokkha.app";
  const [view, setView] = useState<View>(() => {
    try {
      const asked = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("view");
      if (asked === "live" || asked === "desk") return asked;
    } catch {
      // no URL access: keep the default panel
    }
    return moderator ? "board" : "team";
  });
  useEffect(() => {
    // The login may arrive after the page: an address that asked for a view keeps it ("desk" is shown to moderators only, below).
    setView((v) => (v === "live" || v === "desk" ? v : moderator ? "board" : "team"));
  }, [moderator]);
  useEffect(() => {
    const toLive = () => setView("live");
    window.addEventListener(LIVE_MISSIONS_EVENT, toLive);
    return () => window.removeEventListener(LIVE_MISSIONS_EVENT, toLive);
  }, []);

  // A volunteer still waiting for approval (or a rescuer without a team) cannot read the live picture yet (spec 6.1).
  const waiting = user?.role === "rescuer" && (user.status === "pending" || !user.team);
  const allowed = !waiting && (user?.role === "rescuer" || user?.role === "admin");

  // The page's one h1, whatever state the console is in (the visible panel titles below are h2).
  const pageTitle = <h1 className="sr-only">{tr("Rescue panel", "উদ্ধার প্যানেল")}</h1>;

  if (!allowed) {
    return (
      <div className="mx-auto max-w-lg space-y-4 py-6">
        {pageTitle}
        {waiting ? (
          <p role="status" className="rounded-xl bg-[#fff1d6] px-4 py-3 text-sm font-semibold text-[#8a5a00]">
            {tr(
              "Waiting for approval: a moderator will check your account and put you in a team. The rescue panel opens as soon as that is done.",
              "অনুমোদনের অপেক্ষায়: একজন মডারেটর আপনার অ্যাকাউন্ট যাচাই করে দলে যুক্ত করবেন। তারপরই উদ্ধার প্যানেল খুলবে।"
            )}
          </p>
        ) : (
          <div className="rounded-2xl border border-rk-line bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-rk-brand-soft text-rk-forest">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-lg font-extrabold text-rk-forest">{tr("Rescue teams and moderators only", "শুধু উদ্ধারকারী দল ও মডারেটরদের জন্য")}</h2>
                <p className="text-sm text-rk-muted">{tr("One click opens the mission board. No password.", "এক ক্লিকে মিশন বোর্ড খুলুন। পাসওয়ার্ড লাগবে না।")}</p>
              </div>
            </div>
            {user && <p className="mb-3 text-sm text-rk-muted">{tr("This account is not a rescue account.", "এই অ্যাকাউন্টটি উদ্ধারকারীর নয়।")}</p>}
            <QuickEntry lang={lang} roles={["rescue"]} localDemoRoles={["rescue"]} onEntered={(u) => u && onEntered(u)} />
          </div>
        )}
      </div>
    );
  }

  const opsMode = moderator ? "moderator" : "member";
  // A rescuer who signs in after a moderator must not land on the moderators' panel (and the other way round).
  const shown: View = (view === "board" || view === "desk") && !moderator ? "team" : view === "team" && moderator ? "board" : view;

  return (
    <OpsStateProvider mode={opsMode} localPreview={localPreview}>
      <div>
        {pageTitle}
        {shown === "board" && !localPreview ? (
          <div className="lg:h-[calc(100dvh-92px)] lg:min-h-[600px]"><MissionBoard bn={bn} onDesk={() => setView("desk")} /></div>
        ) : shown === "desk" || shown === "board" ? (
          <div className="h-[calc(100dvh-125px)] min-h-[640px] lg:h-[calc(100dvh-150px)] lg:min-h-[720px]">
            {!localPreview && (
              <button type="button" onClick={() => setView("board")} className="mb-2 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rk-line bg-white px-3 text-sm font-bold text-rk-forest hover:bg-rk-page">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />{tr("Mission board", "মিশন বোর্ড")}
              </button>
            )}
            <div className={localPreview ? "h-full" : "h-[calc(100%-48px)]"}><CommandCentre bn={bn} /></div>
          </div>
        ) : shown === "live" ? (
          <PublicLiveMap bn={bn} mode={opsMode} fullscreen onExit={() => setView(moderator ? "board" : "team")} />
        ) : <MemberMissions bn={bn} demo={/@(ops|demo)\.rokkha\.app$/i.test(user?.email ?? "")} />}
      </div>
    </OpsStateProvider>
  );
}
