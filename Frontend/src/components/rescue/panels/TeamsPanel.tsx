"use client";

// The team list (spec 6.11: closed by default to one line). Open: grouped by
// status, a real/demo filter and, for real moderators, "Pending approval (n)".

import React, { useState } from "react";
import { ChevronDown, ChevronUp, UserPlus } from "lucide-react";
import type { OpsTeam } from "@/services/operations";
import { TEAM_FALLBACK_COLOR, initials } from "../commandMapLayers";
import { PANEL, STATUS_ORDER, makeTr, n, statusColor, statusText } from "./ccShared";

type Filter = "all" | "real" | "demo";

interface Props {
  teams: OpsTeam[];
  bn: boolean;
  open: boolean;
  onToggle: () => void;
  selectedId: string | null;
  onPick: (team: OpsTeam) => void;
  pending: number;
  onOpenPending?: () => void;
  /** Phones: the list sits in the bottom sheet, always open, no own frame. */
  embedded?: boolean;
}

export function teamSummary(teams: OpsTeam[], bn: boolean): string {
  const tr = makeTr(bn);
  const count = (s: string) => teams.filter((t) => t.status === s).length;
  return tr(
    `${teams.length} teams · ${count("en_route")} moving · ${count("on_site")} on site · ${count("returning")} returning`,
    `${n(teams.length, bn)}টি দল · ${n(count("en_route"), bn)} পথে · ${n(count("on_site"), bn)} ঘটনাস্থলে · ${n(count("returning"), bn)} ফিরছে`
  );
}

export function TeamsPanel({ teams, bn, open, onToggle, selectedId, onPick, pending, onOpenPending, embedded }: Props) {
  const tr = makeTr(bn);
  const [filter, setFilter] = useState<Filter>("all");
  const hasBoth = teams.some((t) => t.demo) && teams.some((t) => !t.demo);
  const shown = teams.filter((t) => filter === "all" || (filter === "demo" ? t.demo : !t.demo));
  const known = new Set<string>(STATUS_ORDER);
  const groups = [...STATUS_ORDER, "other"].map((s) => ({
    status: s,
    teams: shown.filter((t) => (s === "other" ? !known.has(t.status) : t.status === s)).sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((g) => g.teams.length);

  const summary = (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[13px] font-bold text-rk-forest"
    >
      <span className="min-w-0 flex-1 truncate">{teamSummary(teams, bn)}</span>
      {pending > 0 && <span className="rounded-full bg-rk-danger px-1.5 text-[11px] text-white" aria-hidden="true">{n(pending, bn)}</span>}
      {open ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
    </button>
  );

  const list = (
    <section aria-label={tr("Teams", "দলসমূহ")} className="space-y-2.5 px-3 pb-3">
      {hasBoth && (
        <div className="inline-flex rounded-lg border border-rk-line p-0.5 text-xs font-bold" role="group" aria-label={tr("Show", "দেখান")}>
          {(["all", "real", "demo"] as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={`rounded-md px-2.5 py-1 ${filter === f ? "bg-rk-forest text-white" : "text-rk-muted hover:bg-rk-page"}`}
            >
              {f === "all" ? tr("All", "সব") : f === "real" ? tr("Real", "আসল") : tr("Demo", "ডেমো")}
            </button>
          ))}
        </div>
      )}
      {pending > 0 && onOpenPending && (
        <button type="button" onClick={onOpenPending} className="flex w-full items-center gap-2 rounded-xl bg-rk-warning-soft px-3 py-2 text-left text-sm font-bold text-rk-warning">
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          {tr(`Pending approval (${pending})`, `অনুমোদনের অপেক্ষায় (${n(pending, bn)})`)}
        </button>
      )}
      {groups.length === 0 && <p className="py-2 text-sm text-rk-muted">{tr("No teams yet.", "এখনো কোনো দল নেই।")}</p>}
      {groups.map((g) => (
        <div key={g.status}>
          <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-rk-muted">
            <span className="h-2 w-2 rounded-full" style={{ background: statusColor(g.status) }} aria-hidden="true" />
            {g.status === "other" ? tr("Other", "অন্যান্য") : statusText(g.status, bn)} · {n(g.teams.length, bn)}
          </div>
          <ul className="space-y-1">
            {g.teams.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  data-cc-team=""
                  data-name={t.name}
                  data-status={t.status}
                  data-demo={String(t.demo)}
                  data-placed={String(!!(t.position || t.base))}
                  onClick={() => onPick(t)}
                  aria-current={selectedId === t.id ? "true" : undefined}
                  className={`flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm transition ${selectedId === t.id ? "bg-rk-brand-soft" : "hover:bg-rk-page"}`}
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold text-white"
                    style={{ background: t.color || TEAM_FALLBACK_COLOR, boxShadow: `0 0 0 2px ${statusColor(t.status)}` }}
                    aria-hidden="true"
                  >
                    {initials(t.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-rk-forest">{t.name}</span>
                    <span className="block truncate text-xs text-rk-muted">
                      {statusText(t.status, bn)}
                      {t.order?.target.label && t.status !== "available" ? ` · ${t.order.target.label}` : ""}
                    </span>
                  </span>
                  {t.demo && <span className="rounded bg-rk-page px-1.5 text-[10px] font-bold uppercase text-rk-muted">{tr("demo", "ডেমো")}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );

  if (embedded) return list;
  return (
    <div className={`${PANEL} pointer-events-auto w-[330px] overflow-hidden`}>
      {summary}
      {open && <div className="max-h-[52vh] overflow-y-auto border-t border-rk-line pt-2.5">{list}</div>}
    </div>
  );
}
