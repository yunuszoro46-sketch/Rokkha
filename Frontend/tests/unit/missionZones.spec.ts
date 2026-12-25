import { test, expect } from "@playwright/test";
import { buildZones, freeTeams, minutesLeft, shareOut, teamLetter, waitingGroups } from "../../src/components/rescue/mission/zones";
import type { OpsPerson, OpsState, OpsTeam } from "../../src/services/operations";

const SYL = "BD6091";
const SUN = "BD6090";
const person = (id: string, zone: string, people: number, extra: Partial<OpsPerson> = {}) =>
  ({ id, kind: "demo", lng: 91, lat: 25, priority: "urgent", status: "available", needs: [], people, vulnerable: [], area_pcode: `${zone}0001`, demo: true, waiting_min: 10, ...extra }) as OpsPerson;
const team = (id: string, extra: Partial<OpsTeam> = {}) =>
  ({ id, name: `Rescue Team ${id}`, status: "available", base: { lng: 91, lat: 25 }, position: { lng: 91, lat: 25 }, demo: true, zone: null, assignment: null, ...extra }) as OpsTeam;
const state = (people: OpsPerson[], teams: OpsTeam[]) => ({ people, teams, areas: [], assignments: [] }) as unknown as OpsState;

test("zones hold their own people and teams, most people first, and never mix real with simulated", () => {
  const zones = buildZones(state([person("a", SUN, 3), person("b", SYL, 9), person("real", SYL, 50, { demo: false })], [team("A", { zone: SYL }), team("R", { zone: SYL, demo: false })]), true);
  expect(zones.map((z) => [z.pcode, z.waiting, z.teams.length])).toEqual([[SYL, 9, 1], [SUN, 3, 0]]);
});

test("a zone's step follows the mission: no team, ready, working, done", () => {
  const step = (people: OpsPerson[], teams: OpsTeam[]) => buildZones(state(people, teams), true)[0].step;
  const link = { id: "m", status: "assigned" as const, team_id: "A", group_id: "a", color: null };
  expect(step([person("a", SYL, 3)], [])).toBe("no_team");
  expect(step([person("a", SYL, 3)], [team("A", { zone: SYL })])).toBe("ready");
  expect(step([person("a", SYL, 3, { assignment: link })], [team("A", { zone: SYL, assignment: link })])).toBe("working");
  expect(step([], [team("A", { zone: SYL })])).toBe("done");
});

test("people a team was called for are not counted as waiting any more", () => {
  const link = { id: "m", status: "assigned" as const, team_id: "A", group_id: "a", color: null };
  const [z] = buildZones(state([person("a", SYL, 3, { assignment: link }), person("b", SYL, 2)], []), true);
  expect([z.waiting, z.helping]).toEqual([2, 3]);
  expect(waitingGroups(z).map((g) => g.id)).toEqual(["b"]);
});

test("sharing out gives every zone a team before a small zone gets a second, and skips busy teams", () => {
  const teams = ["A", "B", "C"].map((id) => team(id));
  teams.push(team("D", { status: "en_route" }));
  const zones = buildZones(state([person("a", SYL, 30), person("b", SUN, 12)], []), true);
  expect(shareOut(zones, freeTeams(teams, true))).toEqual([{ teamId: "A", zone: SYL }, { teamId: "B", zone: SYL }, { teamId: "C", zone: SUN }]);
  expect(shareOut([], teams)).toEqual([]);
});

test("badge letters and minutes left", () => {
  expect([teamLetter("Rescue Team Delta"), teamLetter("Haor Relief Squad"), teamLetter("")]).toEqual(["D", "H", "?"]);
  const t = team("A", { status: "en_route", eta_at: new Date(600_000).toISOString() });
  expect([minutesLeft(t, 0), minutesLeft(t, 599_999), minutesLeft(team("A"), 0)]).toEqual([10, 1, null]);
});
