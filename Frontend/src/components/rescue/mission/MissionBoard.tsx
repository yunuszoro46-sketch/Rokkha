"use client";

// The moderator's Mission board. Every flooded district is a zone, and the work is three steps:
//   1. give teams to a zone    drag a team onto it, or tap the team and then the zone, or "Share out teams"
//   2. send them               the server plans who goes to whom; the routes are on the map before anything is sent
//   3. watch them help         live routes, minutes left, and "Call back"
// A team with a zone works there only: the server refuses anything else (Backend operations/zones.py).
// Single requests, approvals, team settings and the assistant are in the request desk ("All requests").

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Box, Check, ChevronDown, ChevronRight, Clock, HandHelping, Hand, LifeBuoy, ListChecks, Map as MapIcon, Navigation, RotateCcw, Send, Shuffle, Undo2, Users, X } from "lucide-react";
import { cancelAssignment, createAssignment, getZonePlan, patchTeam, recallTeam, resetDemoWorld, type OpsPerson, type OpsState, type OpsTeam, type ZonePair } from "@/services/operations";
import { roadRoute, type RoadRoute } from "@/services/routing";
import { loadIndex } from "../../map/geoData";
import { NEED_TEXT, PRIORITY_STYLE } from "@/lib/rescueLabels";
import { useOpsState } from "../useOpsState";
import { canDirect, errorText, makeTr, placeText } from "../panels/ccShared";
import { MissionMap, type MissionMapHandle, type PlanLine } from "./MissionMap";
import { n } from "./small";
import { STEP, buildZones, freeTeams, isReady, minutesLeft, onJob, shareOut, shortName, teamLetter, waitingGroups, zoneName, type Zone } from "./zones";

type Notice = { kind: "ok" | "error"; text: string; undo?: () => void } | null;
type Planned = ZonePair & { route: RoadRoute };
const FREE = "free";
const DRAG_START_PX = 7;
const TOP_GROUPS = 5;

const BIG = "inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-extrabold transition disabled:cursor-not-allowed disabled:opacity-50";
const GREEN = `${BIG} bg-rk-forest text-white shadow-sm hover:bg-rk-brand-strong`;
const WHITE = `${BIG} border-2 border-rk-forest bg-white text-rk-forest hover:bg-rk-brand-soft`;

function Badge({ team, size = 34 }: { team: OpsTeam; size?: number }) {
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center justify-center rounded-full border-2 border-white font-extrabold text-white shadow-sm" style={{ background: team.color || "#173D32", width: size, height: size, fontSize: size * 0.45 }}>
      {teamLetter(team.name)}
    </span>
  );
}

/** The routes of a plan, asked for together. A pair whose road cannot be found keeps a straight line. */
async function withRoutes(pairs: ZonePair[]): Promise<Planned[]> {
  return Promise.all(pairs.map(async (p) => ({ ...p, route: await roadRoute(p.from, p) })));
}

export function MissionBoard({ bn, onDesk }: { bn: boolean; onDesk: () => void }) {
  const tr = makeTr(bn);
  const { state: data, offline, act, refresh } = useOpsState();
  const state = data && "viewer" in data ? (data as OpsState) : null;
  const kind = state?.viewer.kind;
  // A real moderator starts with real work; practice is a choice, never mixed in.
  const [practice, setPractice] = useState(false);
  const demo = kind === "demo_moderator" || practice;

  const [names, setNames] = useState<Map<string, string>>(new Map());
  useEffect(() => { loadIndex().then((i) => setNames(new Map(i.filter((p) => p.level === 2).map((p) => [p.pcode, p.name])))).catch(() => {}); }, []);
  const nameOf = useCallback((p: string) => zoneName(p, names, bn), [names, bn]);

  const zones = useMemo(() => (state ? buildZones(state, demo) : []), [state, demo]);
  // The one-click rescue team has no place on the map, so it cannot be sent anywhere: not offered here.
  const teams = useMemo(() => (state?.teams ?? []).filter((t) => t.demo === demo && canDirect(kind, t) && (!t.demo || t.position || t.base)), [state, demo, kind]);
  const free = useMemo(() => freeTeams(teams, demo), [teams, demo]);
  const team = (id: string | null) => teams.find((t) => t.id === id) ?? null;

  const [focusId, setFocus] = useState<string | null>(null);
  const zone = zones.find((z) => z.pcode === focusId) ?? null;
  const focus = zone?.pcode ?? null;
  const [threeD, setThreeD] = useState(false);
  const [held, setHeld] = useState<string | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<{ key: string; pairs: Planned[] } | null>(null);
  const map = useRef<MissionMapHandle>(null);

  useEffect(() => {
    if (!notice || notice.kind === "error") return;
    const t = window.setTimeout(() => setNotice(null), 8000);
    return () => window.clearTimeout(t);
  }, [notice]);
  useEffect(() => { setGroup(null); }, [focus]);
  useEffect(() => {
    if (!held) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setHeld(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [held]);

  const fail = useCallback((error: unknown) => setNotice({ kind: "error", text: errorText(error, makeTr(bn)) }), [bn]);
  /** One action at a time: a second click while the first is still being saved does nothing. */
  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await job(); } catch (error) { fail(error); } finally { setBusy(false); }
  };

  // ---------- 1. teams and zones ----------
  const put = (teamId: string, to: string | null) => run(async () => {
    const t = team(teamId);
    setHeld(null);
    if (!t || (t.zone ?? null) === to) return;
    const label = shortName(t.name);
    if (to && onJob(t)) {
      setNotice({ kind: "error", text: tr(`Team ${label} is on a mission. Call it back first, or let it finish.`, `দল ${label} এখন কাজে আছে। আগে ফিরিয়ে আনুন, অথবা কাজ শেষ হতে দিন।`) });
      return;
    }
    const before = t.zone ?? null;
    const save = (z: string | null) => act(() => patchTeam(teamId, { zone: z }), (s) => ({ ...s, teams: (s as OpsState).teams.map((x) => (x.id === teamId ? { ...x, zone: z } : x)) }) as typeof s);
    await save(to);
    setNotice({
      kind: "ok",
      text: to ? tr(`Team ${label} now works only in ${nameOf(to)}.`, `দল ${label} এখন শুধু ${nameOf(to)}-এ কাজ করবে।`) : tr(`Team ${label} is free again.`, `দল ${label} আবার মুক্ত।`),
      undo: () => { setNotice(null); save(before).catch(fail); },
    });
  });

  const share = () => run(async () => {
    const picks = shareOut(zones, free);
    if (!picks.length) return;
    await act(() => Promise.all(picks.map((p) => patchTeam(p.teamId, { zone: p.zone }))));
    setNotice({
      kind: "ok", text: tr(`${picks.length} teams shared out: more teams where more people wait.`, `${n(picks.length, bn)}টি দল ভাগ করা হয়েছে: যেখানে বেশি মানুষ, সেখানে বেশি দল।`),
      undo: () => { setNotice(null); act(() => Promise.all(picks.map((p) => patchTeam(p.teamId, { zone: null })))).catch(fail); },
    });
  });

  // ---------- 2. sending ----------
  const readyIn = (z: Zone) => z.teams.filter((t) => canDirect(kind, t) && isReady(t));
  const planKey = zone && waitingGroups(zone).length ? `${zone.pcode}|${readyIn(zone).map((t) => `${t.id}@${t.position?.lng},${t.position?.lat}`).join()}|${zone.waiting}` : "";
  const hasReady = !!zone && readyIn(zone).length > 0;
  useEffect(() => {
    if (!planKey || !hasReady || !focus) return setPlan(null);
    let gone = false;
    const mine = new Set(teams.map((t) => t.id));
    getZonePlan(focus)
      .then((p) => withRoutes(p.pairs.filter((x) => mine.has(x.team_id))))
      .then((pairs) => { if (!gone) setPlan({ key: planKey, pairs }); })
      .catch((e) => { if (!gone) { setPlan({ key: planKey, pairs: [] }); fail(e); } });
    return () => { gone = true; };
    // `teams` changes on every poll; the key already holds what matters about them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey, hasReady, focus]);
  const planned = plan && plan.key === planKey ? plan.pairs : null;

  /** Give each pair its mission. What could be sent is sent; the first refusal is told in words. */
  const sendPairs = async (pairs: Planned[]) => {
    let sent = 0;
    let refused: unknown = null;
    await act(async () => {
      for (const p of pairs) {
        try {
          await createAssignment(p.team_id, p.group_id, p.route.estimated ? undefined : p.route);
          sent += 1;
        } catch (error) { refused = refused ?? error; }
      }
    });
    if (!sent && refused) throw refused;
    return sent;
  };
  const sentText = (count: number) => tr(count === 1 ? "1 team is called. It sets off in a few seconds." : `${count} teams are called. They set off in a few seconds.`, `${n(count, bn)}টি দলকে ডাকা হয়েছে। কয়েক সেকেন্ডের মধ্যে রওনা দেবে।`);

  const sendZone = () => run(async () => {
    if (planned?.length) setNotice({ kind: "ok", text: sentText(await sendPairs(planned)) });
  });
  const sendAll = () => run(async () => {
    const mine = new Set(teams.map((t) => t.id));
    const plans = await Promise.all(zones.filter((z) => readyIn(z).length).map((z) => getZonePlan(z.pcode)));
    const pairs = plans.flatMap((p) => p.pairs).filter((p) => mine.has(p.team_id));
    if (!pairs.length) return setNotice({ kind: "error", text: tr("No ready team fits the people who are waiting.", "অপেক্ষায় থাকা মানুষের জন্য উপযুক্ত কোনো দল প্রস্তুত নেই।") });
    setNotice({ kind: "ok", text: sentText(await sendPairs(await withRoutes(pairs))) });
  });
  const sendOne = (t: OpsTeam, g: OpsPerson) => run(async () => {
    const from = t.position ?? t.base;
    const route = from ? await roadRoute(from, g) : undefined;
    await act(() => createAssignment(t.id, g.id, route && !route.estimated ? route : undefined));
    setGroup(null);
    setNotice({ kind: "ok", text: sentText(1) });
  });
  const callBack = (t: OpsTeam) => run(async () => {
    await act(async () => { if (t.assignment) await cancelAssignment(t.assignment.id, "other"); else await recallTeam(t.id); });
    setNotice({ kind: "ok", text: tr(`Team ${shortName(t.name)} is called back.`, `দল ${shortName(t.name)}-কে ফিরিয়ে আনা হচ্ছে।`) });
  });

  // Demo only: everything back to the first picture. Asks once, because it also stops missions others started.
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = window.setTimeout(() => setSure(false), 5000);
    return () => window.clearTimeout(t);
  }, [sure]);
  const startAgain = () => {
    if (!sure) return setSure(true);
    setSure(false);
    void run(async () => {
      await act(() => resetDemoWorld());
      setFocus(null);
      setHeld(null);
      setNotice({ kind: "ok", text: tr("The demo starts again: all teams are free.", "ডেমো আবার শুরু হলো: সব দল মুক্ত।") });
    });
  };

  // ---------- picking a team up: mouse, touch and pen alike ----------
  const ghost = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const justDragged = useRef(false);
  const putRef = useRef(put);
  putRef.current = put;
  const grab = useCallback((id: string, e: PointerEvent | React.PointerEvent) => {
    if (e.button !== 0) return;
    const start = { x: e.clientX, y: e.clientY };
    const pointer = e.pointerId;
    let on = false;
    let over: string | null = null;
    // On the map the finger would also move the map under the team.
    if (!("nativeEvent" in e)) e.stopPropagation();
    const under = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-zone]");
      return el ? el.dataset.zone! : document.elementFromPoint(x, y)?.closest("[data-map]") ? map.current?.zoneAt(x, y) ?? null : null;
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      if (!on && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < DRAG_START_PX) return;
      if (!on) { on = true; setDragging(id); setHeld(null); }
      ev.preventDefault();
      if (ghost.current) ghost.current.style.transform = `translate(${ev.clientX}px, ${ev.clientY}px)`;
      const next = under(ev.clientX, ev.clientY);
      if (next !== over) { over = next; setHot(next); }
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (!on) return;
      setDragging(null);
      setHot(null);
      justDragged.current = true;
      window.setTimeout(() => { justDragged.current = false; }, 60);
      if (ev.type === "pointerup" && over) void putRef.current(id, over === FREE ? null : over);
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }, []);

  const onZone = (pcode: string) => {
    if (justDragged.current) return;
    if (held) void put(held, pcode);
    else setFocus(pcode);
  };
  const tapTeam = (t: OpsTeam) => {
    if (justDragged.current) return;
    if (focus && !t.zone) void put(t.id, focus);
    else setHeld((h) => (h === t.id ? null : t.id));
  };

  // ---------- words at the top: what to do next ----------
  const waiting = zones.reduce((s, z) => s + z.waiting, 0);
  const helping = zones.reduce((s, z) => s + z.helping, 0);
  const rescued = zones.reduce((s, z) => s + z.rescued, 0);
  const readyZoned = zones.reduce((s, z) => s + (z.waiting ? readyIn(z).length : 0), 0);
  const freeReady = free.filter(isReady).length;
  const next = held ? tr(`Now tap a zone for team ${shortName(team(held)?.name ?? "")}.`, `এবার দল ${shortName(team(held)?.name ?? "")}-এর জন্য একটি এলাকা বেছে নিন।`)
    : !waiting ? tr("Nobody is waiting for help right now.", "এখন কেউ সাহায্যের অপেক্ষায় নেই।")
    : freeReady ? tr("Step 1: give each team a zone. Drag it there, or tap it.", "ধাপ ১: প্রতিটি দলকে একটি এলাকা দিন। টেনে নিন, অথবা চাপুন।")
    : readyZoned ? tr("Step 2: the teams are in place. Send them.", "ধাপ ২: দলগুলো প্রস্তুত। এবার পাঠান।")
    : tr("Step 3: teams are working. Tap a zone to follow them.", "ধাপ ৩: দল কাজ করছে। দেখতে একটি এলাকায় চাপুন।");

  // Dashed on the map: the plan of the open zone, and teams that are called but have not set off.
  const lines = useMemo<PlanLine[]>(() => [
    ...(planned ?? []).map((p) => ({ teamId: p.team_id, groupId: p.group_id, color: p.color || "#173D32", coords: p.route.coords })),
    ...(state?.assignments ?? []).filter((m) => m.status === "assigned" && m.demo === demo && (!focus || m.group.area_pcode?.startsWith(focus))).flatMap((m) => {
      const from = state!.teams.find((t) => t.id === m.team.id)?.position;
      const coords = m.route.coordinates ?? (from ? [[from.lng, from.lat], [m.group.lng, m.group.lat]] as [number, number][] : null);
      return coords ? [{ teamId: m.team.id, groupId: m.group.id, color: m.team.color || "#173D32", coords }] : [];
    }),
  ], [planned, state, demo, focus]);
  const held3 = dragging ? team(dragging) : null;

  if (!state) {
    return (
      <div className="flex min-h-[420px] flex-col items-center justify-center gap-3 rounded-2xl border border-rk-line bg-white p-6 text-center lg:h-full" role="status">
        <p className="text-base font-bold text-rk-forest">{offline ? tr("The rescue data cannot be reached.", "উদ্ধারের তথ্য পাওয়া যাচ্ছে না।") : tr("Opening the mission board…", "মিশন বোর্ড খোলা হচ্ছে…")}</p>
        {offline && <button type="button" onClick={() => void refresh()} className="min-h-[44px] rounded-xl bg-rk-forest px-5 text-sm font-bold text-white">{tr("Try again", "আবার চেষ্টা করুন")}</button>}
      </div>
    );
  }

  const chip = (t: OpsTeam) => (
    <button key={t.id} type="button" aria-pressed={held === t.id} disabled={busy && dragging !== t.id} onClick={() => tapTeam(t)} onPointerDown={(e) => grab(t.id, e)}
      aria-label={focus ? tr(`Add team ${shortName(t.name)} to ${nameOf(focus)}`, `দল ${shortName(t.name)}-কে ${nameOf(focus)}-এ যোগ করুন`) : tr(`Pick up team ${shortName(t.name)}`, `দল ${shortName(t.name)} নিন`)}
      className={`flex min-h-[46px] cursor-grab touch-pan-y select-none items-center gap-2 rounded-xl border-2 bg-white px-2 text-left transition active:cursor-grabbing ${held === t.id ? "border-rk-forest ring-4 ring-rk-brand/25" : "border-rk-line hover:border-rk-forest"} ${dragging === t.id ? "opacity-40" : ""}`}>
      {/* A finger scrolls the page from the name and drags the team from its badge. */}
      <span className="touch-none"><Badge team={t} size={32} /></span>
      <span className="min-w-0 truncate text-sm font-bold text-rk-ink">{shortName(t.name)}</span>
    </button>
  );

  const tray = (
    <section data-zone={FREE} aria-label={tr("Free teams", "মুক্ত দল")} className={`rounded-2xl border-2 p-3 transition ${hot === FREE ? "border-rk-forest bg-rk-brand-soft" : "border-dashed border-rk-line bg-rk-page/60"}`}>
      <h3 className="mb-2 flex items-center justify-between text-sm font-extrabold text-rk-forest">
        {focus ? tr("Add a team", "দল যোগ করুন") : tr("Free teams", "মুক্ত দল")}
        <span className="rounded-full bg-white px-2 py-0.5 text-xs">{n(free.length, bn)}</span>
      </h3>
      {free.length ? <div className="grid grid-cols-2 gap-2">{free.map(chip)}</div>
        : <p className="text-sm text-rk-muted">{tr("Every team has a zone. Drop a team here to free it.", "সব দলের এলাকা আছে। মুক্ত করতে দলটি এখানে ছাড়ুন।")}</p>}
    </section>
  );

  return (
    <div className="flex flex-col gap-3 lg:h-full" data-testid="mission-board">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-rk-line bg-white px-4 py-2.5 shadow-xs">
        <h2 className="text-lg font-extrabold text-rk-forest">{tr("Mission board", "মিশন বোর্ড")}</h2>
        <section aria-label={demo ? tr("Simulated demo numbers", "সিমুলেটেড ডেমো সংখ্যা") : tr("Live numbers", "লাইভ সংখ্যা")} className="flex flex-wrap items-center gap-2">
          {([[Users, waiting, tr("waiting", "অপেক্ষায়"), "#A61B1B", "#FDECEA"], [Navigation, helping, tr("being helped", "সাহায্য পাচ্ছে"), "#1D4ED8", "#E6EEFC"], [LifeBuoy, rescued, tr("safe today", "আজ নিরাপদ"), "#14603A", "#E3F3E9"]] as const).map(([Icon, v, label, c, b]) => (
            <span key={label} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold" style={{ color: c, background: b }}>
              <Icon className="h-4 w-4" aria-hidden="true" /><b className="text-base tabular-nums">{n(v, bn)}</b> {label}
            </span>
          ))}
        </section>
        {demo && <span data-testid="demo-counts-label" className="rounded-full border border-rk-line px-2.5 py-1 text-xs font-semibold text-rk-muted">{tr("Simulated demo data", "সিমুলেটেড ডেমো তথ্য")}</span>}
        {offline && <span role="status" className="rounded-full bg-rk-warning-soft px-2.5 py-1 text-xs font-bold text-rk-warning">{tr("Connection lost: showing the last picture", "সংযোগ নেই: শেষ তথ্য দেখানো হচ্ছে")}</span>}
        <div className="ml-auto flex items-center gap-2">
          {kind === "moderator" && state.demo_world && (
            <button type="button" aria-pressed={practice} onClick={() => { setPractice((v) => !v); setFocus(null); setHeld(null); }} className="min-h-[40px] rounded-xl border border-rk-line px-3 text-sm font-bold text-rk-forest hover:bg-rk-page">
              {practice ? tr("Back to real work", "আসল কাজে ফিরুন") : tr("Practice", "অনুশীলন")}
            </button>
          )}
          {demo && (
            <button type="button" onClick={startAgain} disabled={busy} className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-sm font-bold ${sure ? "border-[#A61B1B] bg-[#A61B1B] text-white" : "border-rk-line text-rk-forest hover:bg-rk-page"}`}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />{sure ? tr("Tap again to restart", "আবার চাপুন") : tr("Start again", "আবার শুরু")}
            </button>
          )}
          <button type="button" onClick={onDesk} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rk-line px-3 text-sm font-bold text-rk-forest hover:bg-rk-page">
            <ListChecks className="h-4 w-4" aria-hidden="true" />{tr("All requests", "সব অনুরোধ")}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col-reverse gap-3 lg:flex-row">
        <aside className="flex flex-col gap-3 lg:w-[350px] lg:shrink-0 lg:overflow-y-auto lg:pr-1" aria-label={zone ? nameOf(zone.pcode) : tr("Zones and teams", "এলাকা ও দল")}>
          {zone ? (
            <ZonePanel
              zone={zone} name={nameOf(zone.pcode)} bn={bn} busy={busy} group={group} planned={planned} ready={readyIn(zone)}
              mine={(t) => canDirect(kind, t)} onBack={() => setFocus(null)} onGroup={(id) => setGroup((g) => (g === id ? null : id))}
              onSend={sendZone} onSendOne={sendOne} onCallBack={callBack} onOut={(t) => void put(t.id, null)} onGrab={grab} tray={tray}
            />
          ) : (
            <>
              <p role="status" data-testid="next-step" className="flex items-center gap-2 rounded-2xl bg-rk-forest px-4 py-3 text-[15px] font-bold leading-snug text-white">
                {held ? <Hand className="h-5 w-5 shrink-0" aria-hidden="true" /> : <HandHelping className="h-5 w-5 shrink-0" aria-hidden="true" />}{next}
              </p>
              {freeReady > 0 && waiting > 0 && <button type="button" onClick={share} disabled={busy} className={readyZoned ? WHITE : GREEN}><Shuffle className="h-5 w-5" aria-hidden="true" />{tr("Share out teams for me", "আমার হয়ে দল ভাগ করুন")}</button>}
              {readyZoned > 0 && <button type="button" onClick={sendAll} disabled={busy} className={freeReady ? WHITE : GREEN}><Send className="h-5 w-5" aria-hidden="true" />{busy ? tr("Working…", "কাজ চলছে…") : tr(`Send all ready teams (${readyZoned})`, `প্রস্তুত সব দল পাঠান (${n(readyZoned, bn)})`)}</button>}
              {tray}
              <section aria-label={tr("Zones", "এলাকা")}>
                <h3 className="mb-2 px-1 text-sm font-extrabold text-rk-forest">{tr("Zones, most people first", "এলাকা, বেশি মানুষ আগে")}</h3>
                <ul className="space-y-2">
                  {zones.map((z) => <li key={z.pcode}><ZoneCard zone={z} name={nameOf(z.pcode)} most={zones[0].waiting} bn={bn} hot={hot === z.pcode} placing={!!held || !!dragging} onClick={() => onZone(z.pcode)} /></li>)}
                </ul>
                {!zones.length && <p className="rounded-xl border border-rk-line bg-white p-4 text-sm text-rk-muted">{tr("No district has open requests.", "কোনো জেলায় খোলা অনুরোধ নেই।")}</p>}
              </section>
            </>
          )}
        </aside>

        <div data-map className="relative h-[46dvh] min-h-[320px] overflow-hidden rounded-2xl border border-rk-line bg-[#DCE8EA] lg:h-auto lg:min-h-0 lg:flex-1">
          <MissionMap ref={map} bn={bn} zones={zones} teams={teams} nameOf={nameOf} focus={focus} threeD={threeD} placing={!!held || !!dragging} hot={hot} plan={lines} selectedGroup={group}
            onZone={onZone} onGroup={setGroup} onTeam={(id) => { const t = team(id); if (!justDragged.current && t?.zone && t.zone !== focus) setFocus(t.zone); }} onTeamGrab={grab} />
          <div className="absolute left-3 top-3 flex gap-2">
            {zone ? (
              <button type="button" onClick={() => setFocus(null)} className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white px-3 text-sm font-bold text-rk-forest shadow-md hover:bg-rk-page"><ArrowLeft className="h-4 w-4" aria-hidden="true" />{tr("All zones", "সব এলাকা")}</button>
            ) : (
              <button type="button" onClick={() => map.current?.showCountry()} className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white px-3 text-sm font-bold text-rk-forest shadow-md hover:bg-rk-page"><MapIcon className="h-4 w-4" aria-hidden="true" />{tr("Whole country", "পুরো দেশ")}</button>
            )}
          </div>
          <div role="group" aria-label={tr("Map view", "মানচিত্রের ধরন")} className="absolute right-3 top-3 flex overflow-hidden rounded-xl bg-white p-1 shadow-md">
            {([false, true] as const).map((v) => (
              <button key={String(v)} type="button" aria-pressed={threeD === v} onClick={() => setThreeD(v)} className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg px-3 text-sm font-extrabold ${threeD === v ? "bg-rk-forest text-white" : "text-rk-forest hover:bg-rk-page"}`}>
                {v && <Box className="h-4 w-4" aria-hidden="true" />}{v ? tr("3D", "থ্রিডি") : tr("2D", "টুডি")}
              </button>
            ))}
          </div>
          <Legend bn={bn} zone={!!zone} threeD={threeD} />
        </div>
      </div>

      {notice && (
        <div role={notice.kind === "error" ? "alert" : "status"} data-testid="mission-notice" className={`fixed bottom-6 left-1/2 z-50 flex max-w-[92vw] -translate-x-1/2 items-center gap-3 rounded-2xl px-4 py-3 text-sm font-bold text-white shadow-xl ${notice.kind === "error" ? "bg-[#A61B1B]" : "bg-rk-forest"}`}>
          {notice.kind === "ok" && <Check className="h-5 w-5 shrink-0" aria-hidden="true" />}
          <span>{notice.text}</span>
          {notice.undo && <button type="button" onClick={notice.undo} className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-white/20 px-3 hover:bg-white/30"><Undo2 className="h-4 w-4" aria-hidden="true" />{tr("Undo", "ফিরিয়ে নিন")}</button>}
          <button type="button" onClick={() => setNotice(null)} aria-label={tr("Close message", "বার্তা বন্ধ করুন")} className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-white/20"><X className="h-4 w-4" aria-hidden="true" /></button>
        </div>
      )}
      <div ref={ghost} aria-hidden="true" className={`pointer-events-none fixed left-0 top-0 z-[60] ${held3 ? "" : "hidden"}`}>
        {held3 && <div className="-ml-6 -mt-6 scale-125 drop-shadow-xl"><Badge team={held3} size={48} /></div>}
      </div>
    </div>
  );
}

function Legend({ bn, zone, threeD }: { bn: boolean; zone: boolean; threeD: boolean }) {
  const tr = makeTr(bn);
  const items = zone
    ? (["critical", "urgent", "standard"] as const).map((p) => [PRIORITY_STYLE[p].color, bn ? PRIORITY_STYLE[p].bn : PRIORITY_STYLE[p].en] as const)
    : (["no_team", "ready", "working", "done"] as const).map((s) => [STEP[s].color, bn ? STEP[s].bn : STEP[s].en] as const);
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 flex w-max max-w-[calc(100%-90px)] flex-wrap gap-x-3 gap-y-1 rounded-xl bg-white/95 px-3 py-2 text-xs font-bold text-rk-ink shadow-md">
      {items.map(([c, label]) => <span key={label} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ background: c }} />{label}</span>)}
      {zone && <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="w-6 border-t-[3px] border-dashed border-rk-ink" />{tr("planned", "পরিকল্পিত")}</span>}
      {threeD && <span>{tr("Taller tower: more people waiting", "উঁচু স্তম্ভ: বেশি মানুষ অপেক্ষায়")}</span>}
    </div>
  );
}

function ZoneCard({ zone: z, name, most, bn, hot, placing, onClick }: { zone: Zone; name: string; most: number; bn: boolean; hot: boolean; placing: boolean; onClick: () => void }) {
  const tr = makeTr(bn);
  const s = STEP[z.step];
  return (
    <button type="button" data-zone={z.pcode} data-testid="zone-card" onClick={onClick}
      className={`w-full rounded-2xl border-2 bg-white p-3 text-left shadow-xs transition ${hot ? "scale-[1.02] ring-4" : "hover:shadow-md"} ${placing && !hot ? "border-dashed" : ""}`}
      style={{ borderColor: hot || placing ? s.color : "var(--rk-line)", ["--tw-ring-color" as string]: `${s.color}40` }}>
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className="h-3.5 w-3.5 rounded-full" style={{ background: s.color }} />
        <span className="flex-1 truncate text-base font-extrabold text-rk-ink">{name}</span>
        <span className="text-lg font-extrabold tabular-nums text-rk-ink">{n(z.waiting, bn)}</span>
        <span className="text-xs font-semibold text-rk-muted">{tr("waiting", "অপেক্ষায়")}</span>
        <ChevronRight className="h-4 w-4 text-rk-muted" aria-hidden="true" />
      </span>
      <span aria-hidden="true" className="mt-2 block h-2 overflow-hidden rounded-full bg-rk-secondary"><span className="block h-full rounded-full" style={{ width: `${Math.max(3, (z.waiting / Math.max(1, most)) * 100)}%`, background: s.color }} /></span>
      <span className="mt-2 flex min-h-[28px] items-center justify-between gap-2">
        <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: s.soft, color: s.text }}>{bn ? s.bn : s.en}</span>
        <span className="flex -space-x-1.5">{z.teams.map((t) => <Badge key={t.id} team={t} size={26} />)}<span className="sr-only">{tr(`${z.teams.length} teams`, `${n(z.teams.length, bn)}টি দল`)}</span></span>
      </span>
    </button>
  );
}

interface ZonePanelProps {
  zone: Zone; name: string; bn: boolean; busy: boolean; group: string | null; planned: Planned[] | null; ready: OpsTeam[];
  mine: (t: OpsTeam) => boolean; onBack: () => void; onGroup: (id: string) => void; onSend: () => void; onSendOne: (t: OpsTeam, g: OpsPerson) => void;
  onCallBack: (t: OpsTeam) => void; onOut: (t: OpsTeam) => void; onGrab: (id: string, e: React.PointerEvent) => void; tray: React.ReactNode;
}

function ZonePanel({ zone: z, name, bn, busy, group, planned, ready, mine, onBack, onGroup, onSend, onSendOne, onCallBack, onOut, onGrab, tray }: ZonePanelProps) {
  const tr = makeTr(bn);
  const s = STEP[z.step];
  const open = waitingGroups(z);
  const chosen = z.groups.find((g) => g.id === group);
  // The person tapped on the map comes first, then the most urgent.
  const rows = [...(chosen ? [chosen] : []), ...open.filter((g) => g.id !== group)].slice(0, TOP_GROUPS);
  const now = Date.now();
  const doing = (t: OpsTeam) => {
    const m = minutesLeft(t, now);
    if (t.assignment?.status === "assigned") return tr("Called, getting ready", "ডাকা হয়েছে, প্রস্তুত হচ্ছে");
    if (t.status === "en_route") return m ? tr(`On the way, about ${m} min`, `পথে, প্রায় ${n(m, bn)} মিনিট`) : tr("On the way", "পথে");
    if (t.status === "on_site") return tr("Helping people now", "এখন সাহায্য করছে");
    if (t.status === "returning") return tr("Coming back", "ফিরে আসছে");
    return isReady(t) ? tr("Ready", "প্রস্তুত") : tr("No location recorded", "অবস্থান নথিভুক্ত নেই");
  };
  return (
    <div data-testid="zone-panel" data-zone={z.pcode} className="flex flex-col gap-3">
      <section className="rounded-2xl border-2 bg-white p-3" style={{ borderColor: s.color }}>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onBack} aria-label={tr("Back to all zones", "সব এলাকায় ফিরুন")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:bg-rk-page"><ArrowLeft className="h-5 w-5" aria-hidden="true" /></button>
          <h3 className="flex-1 truncate text-xl font-extrabold text-rk-ink">{name}</h3>
          <span className="rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: s.soft, color: s.text }}>{bn ? s.bn : s.en}</span>
        </div>
        <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
          {([[z.waiting, tr("waiting", "অপেক্ষায়"), "#1F2937"], [z.critical, tr("critical", "সংকটাপন্ন"), PRIORITY_STYLE.critical.color], [z.helping, tr("being helped", "সাহায্য পাচ্ছে"), "#1D4ED8"]] as const).map(([v, label, c]) => (
            <div key={label} className="flex flex-col-reverse rounded-xl bg-rk-page/70 py-2"><dt className="text-xs font-semibold text-rk-muted">{label}</dt><dd className="text-xl font-extrabold tabular-nums" style={{ color: c }}>{n(v, bn)}</dd></div>
          ))}
        </dl>
      </section>

      {ready.length > 0 && open.length > 0 && (
        <section aria-label={tr("Plan", "পরিকল্পনা")} className="rounded-2xl border border-rk-line bg-white p-3">
          <h4 className="mb-2 text-sm font-extrabold text-rk-forest">{tr("Who goes where", "কে কোথায় যাবে")}</h4>
          {planned === null ? <p role="status" className="py-2 text-sm text-rk-muted">{tr("Finding the best roads…", "সেরা পথ খোঁজা হচ্ছে…")}</p>
            : planned.length === 0 ? <p className="py-2 text-sm text-rk-muted">{tr("These teams do not have the skills the waiting people need. Add another team.", "এই দলগুলোর প্রয়োজনীয় দক্ষতা নেই। আরেকটি দল যোগ করুন।")}</p>
            : (
              <>
                <ul className="mb-3 space-y-1.5">
                  {planned.map((p) => {
                    const t = z.teams.find((x) => x.id === p.team_id);
                    return (
                      <li key={p.team_id} className="flex items-center gap-2 text-sm">
                        {t && <Badge team={t} size={28} />}
                        <span aria-hidden="true" className="w-5 border-t-[3px] border-dashed" style={{ borderColor: p.color || "#173D32" }} />
                        <span className="flex-1 font-bold text-rk-ink">{tr(`${p.people} ${p.people === 1 ? "person" : "people"}`, `${n(p.people, bn)} জন`)}<span className="ml-1.5 text-xs font-bold" style={{ color: PRIORITY_STYLE[p.priority].color }}>{bn ? PRIORITY_STYLE[p.priority].bn : PRIORITY_STYLE[p.priority].en}</span></span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-rk-muted"><Clock className="h-3.5 w-3.5" aria-hidden="true" />{tr(`about ${Math.max(1, Math.round(p.route.min))} min`, `প্রায় ${n(Math.max(1, Math.round(p.route.min)), bn)} মিনিট`)}</span>
                      </li>
                    );
                  })}
                </ul>
                <button type="button" onClick={onSend} disabled={busy} className={GREEN}><Send className="h-5 w-5" aria-hidden="true" />{busy ? tr("Sending…", "পাঠানো হচ্ছে…") : planned.length === 1 ? tr("Send this team", "এই দলটি পাঠান") : tr(`Send these ${planned.length} teams`, `এই ${n(planned.length, bn)}টি দল পাঠান`)}</button>
                <p className="mt-2 text-xs text-rk-muted">{tr("Road safety is not checked. Teams must watch for water on the road.", "পথের নিরাপত্তা যাচাই করা হয়নি। রাস্তায় পানি আছে কি না দলকে দেখতে হবে।")}</p>
              </>
            )}
        </section>
      )}

      <section aria-label={tr("Teams in this zone", "এই এলাকার দল")} className="rounded-2xl border border-rk-line bg-white p-3">
        <h4 className="text-sm font-extrabold text-rk-forest">{tr(`Teams working only here (${z.teams.length})`, `শুধু এখানে কাজ করা দল (${n(z.teams.length, bn)})`)}</h4>
        {!z.teams.length && <p className="mt-2 text-sm text-rk-muted">{tr("No team yet. Add one below.", "এখনো কোনো দল নেই। নিচে থেকে যোগ করুন।")}</p>}
        <ul className="mt-1 divide-y divide-rk-line">
          {z.teams.map((t) => (
            <li key={t.id} className="flex items-center gap-2.5 py-2">
              <span onPointerDown={mine(t) ? (e) => onGrab(t.id, e) : undefined} className={mine(t) ? "cursor-grab touch-none" : ""}><Badge team={t} /></span>
              <span className="min-w-0 flex-1"><b className="block truncate text-sm text-rk-ink">{shortName(t.name)}</b><span className="block text-xs font-semibold text-rk-muted">{doing(t)}</span></span>
              {mine(t) && (onJob(t)
                ? <button type="button" disabled={busy} onClick={() => onCallBack(t)} className="min-h-[40px] rounded-lg border border-rk-line px-2.5 text-xs font-bold text-rk-forest hover:bg-rk-page">{tr("Call back", "ফিরিয়ে আনুন")}</button>
                : <button type="button" disabled={busy} onClick={() => onOut(t)} aria-label={tr(`Take team ${shortName(t.name)} out of ${name}`, `দল ${shortName(t.name)}-কে ${name} থেকে সরান`)} className="flex h-10 w-10 items-center justify-center rounded-lg text-rk-muted hover:bg-rk-page"><X className="h-4 w-4" aria-hidden="true" /></button>)}
            </li>
          ))}
        </ul>
      </section>
      {tray}

      {rows.length > 0 && (
        <section aria-label={tr("People to help first", "আগে যাদের সাহায্য দরকার")} className="rounded-2xl border border-rk-line bg-white p-3">
          <h4 className="mb-1 text-sm font-extrabold text-rk-forest">{tr("People to help first", "আগে যাদের সাহায্য দরকার")}</h4>
          <ul className="space-y-1.5">
            {rows.map((g) => {
              const p = PRIORITY_STYLE[g.priority];
              const on = g.id === group;
              const taken = g.status !== "available" || !!g.assignment;
              return (
                <li key={g.id} className="rounded-xl border-l-4" style={{ borderColor: p.color, background: on ? p.soft : "transparent" }}>
                  <button type="button" aria-expanded={on} onClick={() => onGroup(g.id)} className="flex min-h-[48px] w-full items-center gap-2 rounded-r-xl px-2.5 text-left hover:bg-rk-page/70">
                    <span className="min-w-0 flex-1">
                      <b className="block text-sm text-rk-ink">{tr(`${g.people} ${g.people === 1 ? "person" : "people"}`, `${n(g.people, bn)} জন`)} <span className="text-xs" style={{ color: p.color }}>{bn ? p.bn : p.en}</span></b>
                      <span className="block truncate text-xs text-rk-muted">{g.needs.map((x) => { const w = NEED_TEXT[x as keyof typeof NEED_TEXT]; return w ? (bn ? w.bn : w.en) : tr("Other help", "অন্য সাহায্য"); }).join(", ")}</span>
                    </span>
                    <ChevronDown className={`h-4 w-4 text-rk-muted transition ${on ? "rotate-180" : ""}`} aria-hidden="true" />
                  </button>
                  {on && (
                    <div className="space-y-2 px-2.5 pb-2.5 text-sm">
                      {placeText(g) && <p className="text-xs text-rk-muted">{placeText(g)}</p>}
                      {g.note && <p className="text-rk-ink">{g.note}</p>}
                      {taken ? <p className="font-bold text-[#1D4ED8]">{tr("A team is on this already.", "একটি দল ইতিমধ্যে এতে আছে।")}</p>
                        : ready.length ? <div className="flex flex-wrap gap-2">{ready.map((t) => <button key={t.id} type="button" disabled={busy} onClick={() => onSendOne(t, g)} className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-rk-line bg-white px-2 text-xs font-bold text-rk-ink hover:border-rk-forest"><Badge team={t} size={24} />{tr(`Send ${shortName(t.name)}`, `${shortName(t.name)} পাঠান`)}</button>)}</div>
                        : <p className="text-xs text-rk-muted">{tr("Add a ready team to this zone to send it.", "পাঠাতে এই এলাকায় একটি প্রস্তুত দল যোগ করুন।")}</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {open.length > TOP_GROUPS && <p className="mt-2 text-xs text-rk-muted">{tr(`${open.length} groups are waiting. Tap a dot on the map to see any of them.`, `${n(open.length, bn)}টি অনুরোধ অপেক্ষায়। দেখতে মানচিত্রের বিন্দুতে চাপুন।`)}</p>}
        </section>
      )}
    </div>
  );
}
