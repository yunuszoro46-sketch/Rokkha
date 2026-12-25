// The Mission board's picture: every district where people wait is a zone. Pure (unit tested), no drawing.

import type { Assignment, OpsPerson, OpsState, OpsTeam } from "@/services/operations";
import { DISTRICTS_BN } from "@/lib/translations";

/** What a zone needs from the moderator now, in the order a mission moves. */
export type ZoneStep = "no_team" | "ready" | "working" | "done";

export const STEP: Record<ZoneStep, { color: string; soft: string; text: string; en: string; bn: string }> = {
  no_team: { color: "#DC2626", soft: "#FDECEA", text: "#A61B1B", en: "Needs a team", bn: "দল দরকার" },
  ready: { color: "#F5A623", soft: "#FFF4DC", text: "#7A4B00", en: "Team ready, not sent", bn: "দল প্রস্তুত, পাঠানো হয়নি" },
  working: { color: "#2563EB", soft: "#E6EEFC", text: "#1D4ED8", en: "Teams are helping", bn: "দল সাহায্য করছে" },
  done: { color: "#1E7A44", soft: "#E3F3E9", text: "#14603A", en: "Everyone has help", bn: "সবাই সাহায্য পেয়েছে" },
};

export interface ZoneArea { pcode: string; name: string; waiting: number; lng: number; lat: number }

export interface Zone {
  pcode: string;
  /** People nobody is helping yet, people a team is on its way to or with, people brought to safety in the last day. */
  waiting: number;
  helping: number;
  rescued: number;
  critical: number;
  groups: OpsPerson[];
  teams: OpsTeam[];
  areas: ZoneArea[];
  center: { lng: number; lat: number };
  step: ZoneStep;
}

const RANK = { critical: 0, urgent: 1, standard: 2 } as const;
const zoneOf = (upazila: string | null | undefined) => (upazila ? upazila.slice(0, 6) : null);

/** Is the team doing something for a moderator now (called, travelling out, on scene)? Coming home is not a job. */
export const onJob = (t: OpsTeam) => !!t.assignment || t.status === "en_route" || t.status === "on_site";
export const isReady = (t: OpsTeam) => t.status === "available" && !t.assignment && !!(t.position || t.base);

/** People already given to a team count as being helped, also before the team has set off. */
const waits = (p: OpsPerson) => p.status === "available" && !p.assignment;

export function buildZones(state: Pick<OpsState, "teams" | "people" | "areas" | "assignments">, demo: boolean): Zone[] {
  const zones = new Map<string, Zone>();
  const get = (pcode: string) => {
    let z = zones.get(pcode);
    if (!z) {
      z = { pcode, waiting: 0, helping: 0, rescued: 0, critical: 0, groups: [], teams: [], areas: [], center: { lng: 0, lat: 0 }, step: "no_team" };
      zones.set(pcode, z);
    }
    return z;
  };
  const areas = new Map<string, ZoneArea & { n: number }>();
  const names = new Map(state.areas.map((a) => [a.pcode, a.name]));

  for (const p of state.people) {
    const pcode = zoneOf(p.area_pcode);
    if (!pcode || p.demo !== demo) continue;
    const z = get(pcode);
    z.center = { lng: z.center.lng + p.lng, lat: z.center.lat + p.lat };
    z.groups.push(p);
    if (!waits(p)) {
      z.helping += p.people;
      continue;
    }
    z.waiting += p.people;
    if (p.priority === "critical") z.critical += p.people;
    const a = areas.get(p.area_pcode!) ?? { pcode: p.area_pcode!, name: names.get(p.area_pcode!) ?? "", waiting: 0, lng: 0, lat: 0, n: 0 };
    a.waiting += p.people;
    a.lng += p.lng;
    a.lat += p.lat;
    a.n += 1;
    areas.set(a.pcode, a);
  }
  for (const m of state.assignments ?? ([] as Assignment[])) {
    const pcode = zoneOf(m.group.area_pcode);
    if (m.status === "rescued" && m.demo === demo && pcode && zones.has(pcode)) get(pcode).rescued += m.outcome?.people_helped ?? m.group.people;
  }
  for (const t of state.teams) if (t.demo === demo && t.zone) get(t.zone).teams.push(t);
  for (const { n, ...a } of Array.from(areas.values())) get(zoneOf(a.pcode)!).areas.push({ ...a, lng: a.lng / n, lat: a.lat / n });

  const out = Array.from(zones.values());
  for (const z of out) {
    const n = z.groups.length;
    const post = z.teams[0]?.base ?? z.teams[0]?.position;
    z.center = n ? { lng: z.center.lng / n, lat: z.center.lat / n } : post ?? { lng: 90.35, lat: 23.7 };
    z.groups.sort((a, b) => Number(waits(b)) - Number(waits(a)) || RANK[a.priority] - RANK[b.priority] || (b.waiting_min ?? 0) - (a.waiting_min ?? 0) || a.id.localeCompare(b.id));
    // A team without this zone that was sent here from the request desk is still help on its way.
    const anyJob = z.helping > 0 || z.teams.some(onJob);
    z.step = z.waiting === 0 && !anyJob ? "done" : anyJob ? "working" : z.teams.length ? "ready" : "no_team";
  }
  return out.sort((a, b) => b.waiting - a.waiting || a.pcode.localeCompare(b.pcode));
}

export const waitingGroups = (z: Zone) => z.groups.filter(waits);

/** Teams with no zone yet that can be given one. */
export const freeTeams = (teams: OpsTeam[], demo: boolean) => teams.filter((t) => t.demo === demo && !t.zone);

/**
 * Share the free teams out: each next team goes where one more team helps most people
 * (people waiting per team). Every zone gets its first team before a small zone gets a second.
 */
export function shareOut(zones: Zone[], teams: OpsTeam[]): { teamId: string; zone: string }[] {
  const count = new Map(zones.map((z) => [z.pcode, z.teams.length]));
  const out: { teamId: string; zone: string }[] = [];
  for (const t of teams.filter(isReady)) {
    let best: Zone | null = null;
    let most = 0;
    for (const z of zones) {
      const per = z.waiting / (count.get(z.pcode)! + 1);
      if (per > most) {
        most = per;
        best = z;
      }
    }
    if (!best) break;
    count.set(best.pcode, count.get(best.pcode)! + 1);
    out.push({ teamId: t.id, zone: best.pcode });
  }
  return out;
}

/** The letter on a team's badge: "Rescue Team Delta" is D, "Haor Relief Squad" is H. */
export function teamLetter(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const last = /^(rescue|local|test|demo)$/i.test(words[0] ?? "") ? words[words.length - 1] : words[0];
  return (last?.[0] ?? "?").toUpperCase();
}

export const shortName = (name: string) => name.replace(/^Rescue Team\s+/i, "");

export function zoneName(pcode: string, names: Map<string, string>, bn: boolean): string {
  return (bn ? DISTRICTS_BN[pcode] : null) ?? names.get(pcode) ?? pcode;
}

/** Minutes until a moving team arrives (at least 1), or null. */
export function minutesLeft(t: OpsTeam, now: number): number | null {
  if ((t.status !== "en_route" && t.status !== "returning") || !t.eta_at) return null;
  return Math.max(1, Math.round((Date.parse(t.eta_at) - now) / 60000));
}
