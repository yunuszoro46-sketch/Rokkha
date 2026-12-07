"use client";

// The rescue portal: the mission map (default) and the live SOS board with
// the real requests citizens sent. Without a rescuer login it offers the
// one-click demo entry instead of a password form.

import React, { useEffect, useRef, useState } from "react";
import { LayoutDashboard, ListChecks, Map as MapIcon } from "lucide-react";
import { AccountUser } from "@/services/auth";
import { Language } from "@/lib/translations";
import { RescuePanel } from "../RescuePanel";
import { QuickEntry } from "../QuickEntry";
import { RescueMissions } from "./RescueMissions";
import { OpsStateProvider } from "./useOpsState";
import { CommandMap, type CommandMapHandle, type Selection } from "./CommandMap";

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
  const [selected, setSelected] = useState<Selection | null>(null);
  const mapRef = useRef<CommandMapHandle>(null);
  useEffect(() => {
    if (moderator) setView("command");
  }, [moderator]);
  const allowed = user?.role === "rescuer" || user?.role === "admin";
  const opsMode = moderator ? "moderator" : "member";
  // A rescuer who signs in after a moderator must not land on the moderators' tab.
  const shown = view === "command" && !moderator ? "missions" : view;

  if (!allowed) {
    return (
      <div className="mx-auto max-w-md space-y-4 py-6">
        <div className="text-center">
          <h2 className="text-xl font-extrabold text-rk-forest">{tr("Rescue teams only", "শুধু উদ্ধারকারী দলের জন্য")}</h2>
          <p className="mt-1 text-sm text-rk-muted">
            {user
              ? tr("This account is not a rescuer. Enter as the demo rescue team to see the mission map.", "এই অ্যাকাউন্টটি উদ্ধারকারীর নয়। মিশন মানচিত্র দেখতে ডেমো উদ্ধারকারী দল হিসেবে প্রবেশ করুন।")
              : tr("One click, no password.", "এক ক্লিক, পাসওয়ার্ড লাগবে না।")}
          </p>
        </div>
        <QuickEntry lang={lang} roles={["rescuer"]} onEntered={(u) => u && onEntered(u)} />
        <button type="button" onClick={onOpenLogin} className="block w-full text-center text-sm font-semibold text-rk-muted underline underline-offset-4 hover:text-rk-forest">
          {tr("Sign in with your own account", "নিজের অ্যাকাউন্ট দিয়ে লগ ইন করুন")}
        </button>
      </div>
    );
  }

  const tabs = [
    // Temporary home for the command map; Task 12 builds the Command centre around it.
    ...(moderator ? [{ id: "command" as const, label: tr("Command centre", "কমান্ড সেন্টার"), Icon: LayoutDashboard }] : []),
    { id: "missions" as const, label: tr("Mission map", "মিশন মানচিত্র"), Icon: MapIcon },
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
            ? tr("Demo requests, real road routes", "ডেমো অনুরোধ, আসল সড়ক পথ")
            : tr("Real requests sent with the SOS button", "SOS বোতামে পাঠানো আসল অনুরোধ")}
        </span>
      </div>
      {shown === "command" ? (
        <div className="h-[72vh] min-h-[420px] overflow-hidden rounded-2xl border border-rk-line shadow-sm">
          <CommandMap
            ref={mapRef}
            mode={opsMode}
            selected={selected}
            onSelect={(s) => {
              setSelected(s);
              mapRef.current?.flyTo(s);
            }}
            bn={bn}
          />
        </div>
      ) : shown === "missions" ? (
        <RescueMissions lang={lang} teamName={user?.team ? `${user.team.name}` : null} />
      ) : (
        <RescuePanel user={user} lang={lang} onOpenLogin={onOpenLogin} />
      )}
    </div>
    </OpsStateProvider>
  );
}
