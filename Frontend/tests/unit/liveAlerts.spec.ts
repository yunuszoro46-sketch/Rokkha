import { test, expect } from "@playwright/test";
import { compareFeed, groupTitle, liveLink, liveText, liveTitle, worst } from "../../src/lib/liveAlertText";
import { flagged, watchSentence } from "../../src/lib/watchText";
import type { LiveFeed, LiveItem } from "../../src/services/liveAlerts";
import type { WatchDistrict } from "../../src/services/outlook";

const model: LiveItem = { id: "model|BD6091|alert|2026-07-20", source: "model", kind: "model_alert", severity: "danger", pcode: "BD6091", name: "Sylhet", date: "2026-07-20", probability: 0.76, since: null };
const river: LiveItem = { id: "river|Surma|Sunamganj|rising_fast", source: "river", kind: "rising_fast", severity: "ready", river: "Surma", station: "Sunamganj", date: "2026-07-20", below_danger_m: 0.4, rise_1d_m: 0.62, since: null };
const rain: LiveItem = { id: "watch|BD6090|stay_alert", source: "watch", kind: "heavy_rain_ahead", severity: "watch", pcode: "BD6090", name: "Sunamganj", date: "2026-07-22", total_mm: 182, since: null };
const feed = (items: LiveItem[], status: Partial<Record<string, string>> = {}): LiveFeed => ({
  checked_at: "", items, sources: (["model", "river", "watch"] as const).map((id) => ({ id, status: (status[id] ?? "current") as never, updated_at: null })),
});

test("an alert is announced once, and again only after it ended", () => {
  const first = compareFeed([], feed([model, river]));
  expect(first.fresh.map((i) => i.id)).toEqual([model.id, river.id]);
  const second = compareFeed(first.seen, feed([model, river, rain]));
  expect(second.fresh).toEqual([rain]);
  const ended = compareFeed(second.seen, feed([river]));
  expect(ended.fresh).toEqual([]);
  expect(compareFeed(ended.seen, feed([model, river])).fresh).toEqual([model]);
});

test("a source outage does not announce the same alert twice", () => {
  const down = compareFeed([river.id, model.id], feed([model], { river: "unavailable" }));
  expect(down.seen).toContain(river.id);
  expect(compareFeed(down.seen, feed([model, river])).fresh).toEqual([]);
});

test("a rise in level is a new alert", () => {
  const ready = { ...model, id: "model|BD6091|watch|2026-07-20", severity: "ready" as const };
  expect(compareFeed([ready.id], feed([model])).fresh).toEqual([model]);
});

test("each kind says what it is, and only the model gives a chance", () => {
  expect(liveTitle(model, false)).toBe("Flood danger: Sylhet");
  expect(liveText(model, false)).toContain("76%");
  expect(liveTitle(river, false)).toBe("River rising fast: Surma at Sunamganj");
  expect(liveText(river, false)).toBe("0.40 m below the danger level, up 0.62 m in a day. Measured 20 Jul 2026 (FFWC).");
  expect(liveText({ ...river, kind: "above_danger", below_danger_m: -0.2, rise_1d_m: null }, false)).toContain("0.20 m above the danger level");
  expect(liveText(rain, false)).not.toContain("%");
  expect(liveText(rain, true)).toMatch(/[০-৯]/);
  expect(liveLink(model)).toContain("#alert-BD6091");
  expect(groupTitle([model, river, rain], false)).toBe("3 new alerts: Sylhet, Surma at Sunamganj and 1 more");
  expect(worst([rain, river])).toBe("ready");
});

const w = (over: Partial<WatchDistrict>): WatchDistrict => ({ pcode: "BD1", name: "X", division: "Y", level: "none", total_mm: 3, complete: true, heavy_days: [], wettest_day: null, from: "2026-12-26", to: "2026-12-30", river_rise: null, ...over });

test("the rain watch speaks plainly, without a flood chance, and never calls missing data dry", () => {
  const heavy = watchSentence(w({ level: "watch", heavy_days: [{ date: "2026-12-29", mm: 62 }] }), false);
  expect(heavy).toContain("Heavy rain expected on Tuesday 29 Dec (62 mm).");
  expect(watchSentence(w({ level: "unknown", total_mm: null, complete: false }), false)).toContain("not complete");
  expect(watchSentence(w({}), false)).toBe("No heavy rain expected in the next 5 days.");
  expect(heavy).not.toContain("%");
});

test("stay alert comes before keep watch, then the wettest first", () => {
  const list = flagged([w({ pcode: "a", level: "watch", total_mm: 140 }), w({ pcode: "b", level: "stay_alert", total_mm: 151 }), w({ pcode: "c" }), w({ pcode: "d", level: "stay_alert", total_mm: 300 })]);
  expect(list.map((d) => d.pcode)).toEqual(["d", "b", "a"]);
});
