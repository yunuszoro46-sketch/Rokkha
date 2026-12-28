import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { levelOf, score, teamScore, type ExpertData } from "../../src/components/expert/expertData";

const data = JSON.parse(readFileSync(join(__dirname, "../../public/data/expert.json"), "utf8")) as ExpertData;

test("the model in the browser gives the same chance as the Python model", () => {
  for (const e of data.examples) expect(score(data, e.x).chance, `${e.district} ${e.date}`).toBeCloseTo(e.chance, 3);
  expect(data.examples.map((e) => levelOf(score(data, e.x).chance, data.thresholds))).toEqual(data.examples.map((e) => levelOf(e.chance, data.thresholds)));
});

test("the team score follows the rescue room's rule", () => {
  const team = { capability: 1, minutes: 0, rescuers: 4, people: 12, vulnerable: false, medic: false, priority: "critical" as const };
  expect(teamScore(team).score).toBe(100);
  expect(teamScore({ ...team, minutes: 60 }).reach).toBe(1);
  expect(teamScore({ ...team, minutes: 180 }).reach).toBeCloseTo(0.4);
  expect(teamScore({ ...team, minutes: 600 }).reach).toBeCloseTo(0.4);
});
