"use client";

// The left rail of the rescue maps (wide screens): the three live numbers, then
// one list at a time, Districts or Teams. Moving the mouse over a row lights up
// the same district or team on the map, and the map does the same back; a click
// flies there. Nothing sits on top of the map any more.

import React, { useEffect, useMemo, useState } from "react";
import { Search, WifiOff } from "lucide-react";
import type { OpsCounts, OpsTeam } from "@/services/operations";
import type { DistrictForecast } from "@/lib/routeSafety";
import { districtRisk, SAFETY_COLOR } from "@/lib/routeSafety";
import { DIVISIONS_BN } from "@/lib/translations";
import { loadDistricts, placeName } from "../map/geoData";
import { STATE_COLOR, districtOf, type AreaLike } from "./commandMapLayers";
import type { Hover, MapFocus } from "./commandMapExtras";
import { TeamsPanel } from "./panels/TeamsPanel";
import { makeTr, n } from "./panels/ccShared";

type District = { pcode: string; name: string; division: string };
type AreaRow = AreaLike & { district_pcode?: string | null; teams_on_site?: string[]; teams_coming?: string[] };

export function SideStats({ counts, offline, bn, demoOnly }: { counts: OpsCounts | null; offline: boolean; bn: boolean; demoOnly?: boolean }) {
  const tr = makeTr(bn);
  const items = [
    { key: "under_served" as const, label: tr("areas need help", "এলাকায় সাহায্য দরকার"), color: STATE_COLOR.red },
    { key: "open_requests" as const, label: tr("people waiting", "জন অপেক্ষায়"), color: STATE_COLOR.amber },
    { key: "teams_active" as const, label: tr("teams active", "দল কাজে"), color: STATE_COLOR.green },
  ];
  return (
    <section aria-label={tr("Live numbers", "লাইভ সংখ্যা")} className="border-b border-rk-line px-3 py-3">
      <div className="grid grid-cols-3 gap-2">
        {items.map((it) => {
          const v = counts?.[it.key];
          const main = demoOnly ? v?.demo ?? 0 : v?.real ?? 0;
          return (
            <div key={it.key} className="rounded-xl bg-rk-page px-2.5 py-2">
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: it.color }} aria-hidden="true" />
                <b className="text-xl font-extrabold leading-none text-rk-forest">{counts ? n(main, bn) : "–"}</b>
              </div>
              <p className="mt-1 text-[11px] font-semibold leading-tight text-rk-muted">{it.label}</p>
              {!!v?.demo && !demoOnly && <p className="text-[10px] text-rk-muted opacity-70">{tr(`+${v.demo} demo`, `+${n(v.demo, bn)} ডেমো`)}</p>}
              {demoOnly && <p className="text-[10px] font-bold uppercase text-rk-muted opacity-70">{tr("demo", "ডেমো")}</p>}
            </div>
          );
        })}
      </div>
      {offline && (
        <p role="status" className="mt-2 inline-flex items-center gap-1 rounded-full bg-rk-warning-soft px-2 py-0.5 text-[11px] font-bold text-rk-warning">
          <WifiOff className="h-3 w-3" aria-hidden="true" />
          {tr("Reconnecting…", "আবার সংযোগ হচ্ছে…")}
        </p>
      )}
    </section>
  );
}

function DistrictList({ areas, forecast, bn, focus, hot, onHover, onPick }: {
  areas: AreaRow[]; forecast: Map<string, DistrictForecast>; bn: boolean; focus: MapFocus | null;
  hot: Hover | null; onHover: (h: Hover | null) => void; onPick: (pcode: string) => void;
}) {
  const tr = makeTr(bn);
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  const [districts, setDistricts] = useState<District[]>([]);
  useEffect(() => {
    let alive = true;
    loadDistricts()
      .then((fc) => alive && setDistricts(fc.features.map((f) => f.properties as District).filter(Boolean)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const rows = useMemo(() => {
    const by = new Map<string, { waiting: number; red: number; help: number }>();
    for (const a of areas) {
      const d = districtOf(a);
      const r = by.get(d) ?? { waiting: 0, red: 0, help: 0 };
      r.waiting += a.waiting;
      if (a.state === "red") r.red++;
      r.help += (a.teams_on_site?.length ?? 0) + (a.teams_coming?.length ?? 0);
      by.set(d, r);
    }
    return districts
      .map((d) => {
        const s = by.get(d.pcode) ?? { waiting: 0, red: 0, help: 0 };
        // The chip shows the forecast only; people waiting count for the sort, not for "flood %".
        const risk = districtRisk(forecast.get(d.pcode), false);
        return { d, ...s, risk, name: placeName({ level: 2, pcode: d.pcode, name: d.name }, bn) };
      })
      .sort((a, b) => b.waiting - a.waiting || b.risk - a.risk || a.name.localeCompare(b.name));
  }, [districts, areas, forecast, bn]);

  const term = q.trim().toLowerCase();
  const shown = rows.filter((r) =>
    term ? r.name.toLowerCase().includes(term) || r.d.name.toLowerCase().includes(term) : all || r.waiting > 0 || r.risk >= 0.45 || focus?.pcode === r.d.pcode
  );
  const hidden = rows.length - shown.length;

  return (
    <div className="space-y-2 px-3 pb-3">
      <label className="relative block">
        <span className="sr-only">{tr("Find a district", "জেলা খুঁজুন")}</span>
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-rk-muted" aria-hidden="true" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={tr("Find a district", "জেলা খুঁজুন")}
          className="h-9 w-full rounded-xl border border-rk-line bg-white pl-8 pr-2 text-sm text-rk-ink placeholder:text-rk-muted focus:outline-none focus:ring-2 focus:ring-rk-brand/40"
        />
      </label>
      {!term && (
        <p className="text-[11px] font-semibold text-rk-muted">
          {all ? tr("All districts, most waiting first", "সব জেলা, বেশি অপেক্ষায় আগে") : tr("Districts that need attention, most waiting first", "যেসব জেলায় নজর দরকার, বেশি অপেক্ষায় আগে")}
        </p>
      )}
      <ul className="space-y-1" aria-label={tr("Districts", "জেলাসমূহ")}>
        {shown.map((r) => {
          const isFocus = focus?.pcode === r.d.pcode;
          const isHot = hot?.kind === "district" && hot.id === r.d.pcode;
          return (
            <li key={r.d.pcode}>
              <button
                type="button"
                data-cc-district={r.d.pcode}
                onClick={() => onPick(r.d.pcode)}
                onMouseEnter={() => onHover({ kind: "district", id: r.d.pcode })}
                onMouseLeave={() => onHover(null)}
                onFocus={() => onHover({ kind: "district", id: r.d.pcode })}
                onBlur={() => onHover(null)}
                aria-current={isFocus ? "true" : undefined}
                className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition ${isFocus ? "bg-rk-forest text-white" : isHot ? "bg-rk-page ring-1 ring-rk-brand/40" : "hover:bg-rk-page"}`}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.red > 0 ? STATE_COLOR.red : r.waiting > 0 ? STATE_COLOR.amber : "#cbd5e1" }} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate font-bold ${isFocus ? "text-white" : "text-rk-forest"}`}>{r.name}</span>
                  <span className={`block truncate text-[11px] ${isFocus ? "text-white/75" : "text-rk-muted"}`}>
                    {bn ? DIVISIONS_BN[r.d.division] || r.d.division : r.d.division}
                    {r.red > 0 ? ` · ${tr(`${r.red} ${r.red === 1 ? "area needs" : "areas need"} help`, `${n(r.red, bn)}টি এলাকায় সাহায্য দরকার`)}` : ""}
                  </span>
                </span>
                {r.risk >= 0.45 && (
                  <span
                    className="shrink-0 rounded-full px-1.5 py-0.5 text-[10.5px] font-bold text-white"
                    style={{ background: r.risk >= 0.7 ? SAFETY_COLOR.blocked : SAFETY_COLOR.risky }}
                    title={tr("Flood forecast", "বন্যার পূর্বাভাস")}
                  >
                    {tr("flood", "বন্যা")} {n(Math.round(r.risk * 100), bn)}%
                  </span>
                )}
                {r.waiting > 0 && <b className={`w-9 shrink-0 text-right text-base font-extrabold ${isFocus ? "text-white" : "text-rk-forest"}`}>{n(r.waiting, bn)}</b>}
              </button>
            </li>
          );
        })}
      </ul>
      {!term && !all && hidden > 0 && (
        <button type="button" onClick={() => setAll(true)} className="w-full rounded-xl border border-rk-line py-1.5 text-xs font-bold text-rk-muted hover:bg-rk-page">
          {tr(`Show all districts (${hidden} more)`, `সব জেলা দেখান (আরও ${n(hidden, bn)}টি)`)}
        </button>
      )}
      {!term && all && (
        <button type="button" onClick={() => setAll(false)} className="w-full rounded-xl border border-rk-line py-1.5 text-xs font-bold text-rk-muted hover:bg-rk-page">
          {tr("Only districts that need attention", "শুধু নজর দরকার এমন জেলা")}
        </button>
      )}
      {shown.length === 0 && <p className="py-3 text-center text-sm text-rk-muted">{tr("No district found.", "কোনো জেলা পাওয়া যায়নি।")}</p>}
    </div>
  );
}

interface RailProps {
  counts: OpsCounts | null;
  offline: boolean;
  demoOnly?: boolean;
  bn: boolean;
  areas: AreaRow[];
  teams: OpsTeam[];
  forecast: Map<string, DistrictForecast>;
  focus: MapFocus | null;
  hot: Hover | null;
  onHover: (h: Hover | null) => void;
  onPickDistrict: (pcode: string) => void;
  selectedTeamId: string | null;
  onPickTeam: (team: OpsTeam) => void;
  pending?: number;
  onOpenPending?: () => void;
}

export function SideRail(p: RailProps) {
  const tr = makeTr(p.bn);
  const [tab, setTab] = useState<"districts" | "teams">("districts");
  const tabs = [
    { id: "districts" as const, label: tr("Districts", "জেলা") },
    { id: "teams" as const, label: `${tr("Teams", "দল")} (${n(p.teams.length, p.bn)})` },
  ];
  return (
    <>
      <SideStats counts={p.counts} offline={p.offline} bn={p.bn} demoOnly={p.demoOnly} />
      <div className="flex gap-1 border-b border-rk-line px-3 pt-2" role="tablist" aria-label={tr("Lists", "তালিকা")}>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`relative -mb-px rounded-t-lg border-b-2 px-3 py-2 text-sm font-bold ${tab === t.id ? "border-rk-forest text-rk-forest" : "border-transparent text-rk-muted hover:text-rk-forest"}`}
          >
            {t.label}
            {t.id === "teams" && !!p.pending && <span className="ml-1.5 rounded-full bg-rk-danger px-1.5 text-[11px] text-white">{n(p.pending, p.bn)}</span>}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pt-3">
        {tab === "districts" ? (
          <DistrictList areas={p.areas} forecast={p.forecast} bn={p.bn} focus={p.focus} hot={p.hot} onHover={p.onHover} onPick={p.onPickDistrict} />
        ) : (
          <TeamsPanel
            teams={p.teams}
            bn={p.bn}
            open
            embedded
            onToggle={() => {}}
            selectedId={p.selectedTeamId}
            onPick={p.onPickTeam}
            pending={p.pending ?? 0}
            onOpenPending={p.onOpenPending}
            focus={p.focus}
            hotId={p.hot?.kind === "team" ? p.hot.id : null}
            onHoverTeam={(id) => p.onHover(id ? { kind: "team", id } : null)}
          />
        )}
      </div>
    </>
  );
}
