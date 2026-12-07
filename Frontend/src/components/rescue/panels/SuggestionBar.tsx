"use client";

// The AI tip bar (spec 6.2, 6.11): the most important suggestion with Send and
// Skip, and a "+2 more" link for the others. Skips are remembered for 10 minutes
// in localStorage (rk.cc.skip).

import React, { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import type { OpsSuggestion, OpsTeam } from "@/services/operations";
import { BTN_MAIN, BTN_SOFT, LINK, PANEL, makeTr, n, readStore, writeStore } from "./ccShared";

const SKIP_KEY = "rk.cc.skip";
const SKIP_MS = 10 * 60 * 1000;
const MAX = 3;

export const suggestionKey = (s: OpsSuggestion) => `${s.area_pcode}|${s.team_id}`;

/** The suggestions not skipped in the last 10 minutes, at most three. */
export function visibleSuggestions(all: OpsSuggestion[], now = Date.now()): OpsSuggestion[] {
  const skipped = readStore<Record<string, number>>(SKIP_KEY, {});
  return all.filter((s) => !(skipped[suggestionKey(s)] > now)).slice(0, MAX);
}

function skip(s: OpsSuggestion) {
  const now = Date.now();
  const skipped = readStore<Record<string, number>>(SKIP_KEY, {});
  const kept = Object.fromEntries(Object.entries(skipped).filter(([, until]) => until > now));
  writeStore(SKIP_KEY, { ...kept, [suggestionKey(s)]: now + SKIP_MS });
}

interface Props {
  suggestions: OpsSuggestion[];
  teams: OpsTeam[];
  bn: boolean;
  canSend: (s: OpsSuggestion) => boolean;
  onSend: (s: OpsSuggestion) => Promise<void>;
  embedded?: boolean;
}

export function SuggestionBar({ suggestions, teams, bn, canSend, onSend, embedded }: Props) {
  const tr = makeTr(bn);
  const [, setTick] = useState(0); // re-read the skip list after a skip
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const shown = visibleSuggestions(suggestions);
  if (!shown.length) {
    return embedded ? <p className="px-3 py-3 text-sm text-rk-muted">{tr("No suggestions right now.", "এই মুহূর্তে কোনো পরামর্শ নেই।")}</p> : null;
  }
  const list = more || embedded ? shown : shown.slice(0, 1);

  const send = async (s: OpsSuggestion) => {
    setBusy(suggestionKey(s));
    try {
      await onSend(s);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-label={tr("AI suggestions", "এআই পরামর্শ")} className={embedded ? "space-y-2 p-3" : `${PANEL} pointer-events-auto w-full max-w-[640px] space-y-2 px-3 py-2`}>
      {list.map((s) => {
        const team = teams.find((t) => t.id === s.team_id);
        const key = suggestionKey(s);
        return (
          <div key={key} className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-rk-brand" aria-hidden="true" />
            <p className="min-w-0 flex-1 text-sm text-rk-ink">
              <b className="text-rk-forest">{tr("AI:", "এআই:")}</b> {bn ? s.reason_bn : s.reason_en}
              {team && (
                <span className="text-rk-muted"> · {tr(`Send ${team.name}?`, `${team.name} পাঠাবেন?`)} </span>
              )}
              {s.demo && <span className="ml-1 rounded bg-rk-page px-1 text-[10px] font-bold uppercase text-rk-muted">{tr("demo", "ডেমো")}</span>}
            </p>
            <div className={`flex shrink-0 items-center gap-1.5 ${embedded ? "w-full justify-end" : ""}`}>
              {canSend(s) && (
                <button type="button" className={`${BTN_MAIN} px-3 py-1.5`} disabled={busy !== null} onClick={() => send(s)}>
                  {busy === key && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {tr("Send", "পাঠান")}
                </button>
              )}
              <button type="button" className={`${BTN_SOFT} px-3 py-1.5`} onClick={() => { skip(s); setTick((t) => t + 1); }}>
                {tr("Skip", "বাদ দিন")}
              </button>
            </div>
          </div>
        );
      })}
      {!embedded && shown.length > 1 && (
        <button type="button" className={LINK} onClick={() => setMore((m) => !m)}>
          {more ? tr("Show only the first", "শুধু প্রথমটি দেখান") : tr(`+${shown.length - 1} more`, `আরও ${n(shown.length - 1, bn)}টি`)}
        </button>
      )}
    </section>
  );
}
