"use client";

// The rescue portal: the Command centre (moderators), the mission map and the
// live SOS board — all reading the same shared live data. Without a rescuer login it offers the
// one-click demo entry instead of a password form.

import React, { useEffect, useState } from "react";
import { LayoutDashboard, ListChecks, Map as MapIcon } from "lucide-react";
import { AccountUser } from "@/services/auth";
import { Language } from "@/lib/translations";
import { RescuePanel } from "../RescuePanel";
import { QuickEntry } from "../QuickEntry";
import { MemberMissions } from "./MemberMissions";
import { OpsStateProvider } from "./useOpsState";
import { CommandCentre } from "./CommandCentre";
import { PublicLiveMap } from "./PublicLiveMap";

interface Props {
  user: AccountUser | null;
  lang: Language;
  onEntered: (user: AccountUser) => void;
  onOpenLogin: () => void;
}

export function RescueConsole({ user, lang, onEntered, onOpenLogin }: Props) {
  const bn = lang === "bn";
  const tr = (en: string, bnText: string) => (bn ? bnText : en);
  const moderator = user?.role === "admin";
  const [view, setView] = useState<"command" | "missions" | "board">(moderator ? "command" : "missions");
  useEffect(() => {
    if (moderator) setView("command");
  }, [moderator]);
  // "Public view" links (/rescue?view=public) show the public map even when logged in.
  const [forcePublic, setForcePublic] = useState(false);
  useEffect(() => {
    try {
      setForcePublic(new URLSearchParams(window.location.search).get("view") === "public");
    } catch {
      // no URL access: keep the normal view
    }
  }, []);
  // A volunteer still waiting for approval (or a rescuer without a team) cannot read
  // the live picture yet (spec 6.1): they see the public map with a banner.
  const waiting = user?.role === "rescuer" && (user.status === "pending" || !user.team);
  const allowed = !forcePublic && !waiting && (user?.role === "rescuer" || user?.role === "admin");
  const opsMode = moderator ? "moderator" : "member";
  // A rescuer who signs in after a moderator must not land on the moderators' tab.
  const shown = view === "command" && !moderator ? "missions" : view === "missions" && moderator ? "command" : view;

  if (!allowed) {
    // Public live view (spec 6.3): anyone sees where help is going. Team and
    // moderator entry is one click away below the map.
    return (
      <OpsStateProvider mode="public">
        <div className="space-y-3">
          {waiting && !forcePublic && (
            <p role="status" className="rounded-xl bg-[#fff1d6] px-4 py-3 text-sm font-semibold text-[#8a5a00]">
              {tr("Waiting for approval: a moderator will check your account and put you in a team. Until then you see the public map.", "অনুমোদনের অপেক্ষায়: একজন মডারেটর আপনার অ্যাকাউন্ট যাচাই করে দলে যুক্ত করবেন। ততক্ষণ আপনি জনসাধারণের মানচিত্র দেখবেন।")}
            </p>
          )}
          <p className="text-sm text-rk-muted">
            {tr("Where rescue teams are and which areas still need help, live.", "উদ্ধারকারী দল কোথায় আছে আর কোন এলাকায় এখনো সাহায্য দরকার, লাইভ।")}
          </p>
          <PublicLiveMap bn={bn} />
          {!forcePublic && !waiting && (
          <details className="rounded-2xl border border-rk-line bg-white p-4">
            <summary className="cursor-pointer text-sm font-bold text-rk-forest">
              {tr("I'm a rescue team or moderator", "আমি উদ্ধারকারী দল বা মডারেটর")}
            </summary>
            <div className="mx-auto mt-3 max-w-md space-y-3">
              {user && (
                <p className="text-sm text-rk-muted">
                  {tr("This account is not a rescuer. Enter as a demo team or moderator, or sign in with a rescue account.", "এই অ্যাকাউন্টটি উদ্ধারকারীর নয়। ডেমো দল বা মডারেটর হিসেবে প্রবেশ করুন, অথবা উদ্ধারকারী অ্যাকাউন্টে লগ ইন করুন।")}
                </p>
              )}
              <QuickEntry lang={lang} roles={["rescuer", "admin"]} onEntered={(u) => u && onEntered(u)} />
              <button type="button" onClick={onOpenLogin} className="block w-full text-center text-sm font-semibold text-rk-muted underline underline-offset-4 hover:text-rk-forest">
                {tr("Sign in with your own account", "নিজের অ্যাকাউন্ট দিয়ে লগ ইন করুন")}
              </button>
            </div>
          </details>
          )}
        </div>
      </OpsStateProvider>
    );
  }

  const tabs = [
    ...(moderator ? [{ id: "command" as const, label: tr("Command centre", "কমান্ড সেন্টার"), Icon: LayoutDashboard }] : []),
    ...(moderator ? [] : [{ id: "missions" as const, label: tr("Mission map", "মিশন মানচিত্র"), Icon: MapIcon }]),
    { id: "board" as const, label: tr("Live SOS board", "লাইভ SOS বোর্ড"), Icon: ListChecks },
  ];
  return (
    <OpsStateProvider mode={opsMode}>
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-rk-line bg-white p-1 shadow-xs" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={shown === t.id}
              onClick={() => setView(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-bold transition ${shown === t.id ? "bg-rk-forest text-white" : "text-rk-muted hover:bg-rk-page"}`}
            >
              <t.Icon className="h-4 w-4" />
              {t.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-rk-muted">
          {shown === "command"
            ? tr("Live picture of every team and request", "সব দল ও অনুরোধের লাইভ চিত্র")
            : shown === "missions"
            ? tr("Your team's order and the live map", "আপনার দলের নির্দেশ ও লাইভ মানচিত্র")
            : tr("Real requests sent with the SOS button", "SOS বোতামে পাঠানো আসল অনুরোধ")}
        </span>
      </div>
      {shown === "command" ? (
        <div className="h-[calc(100dvh-210px)] min-h-[540px] overflow-hidden rounded-2xl border border-rk-line shadow-sm">
          <CommandCentre bn={bn} />
        </div>
      ) : shown === "missions" ? (
        <MemberMissions bn={bn} demo={Boolean(user?.email?.endsWith("@demo.rokkha.app"))} />
      ) : (
        <RescuePanel user={user} lang={lang} onOpenLogin={onOpenLogin} />
      )}
    </div>
    </OpsStateProvider>
  );
}
