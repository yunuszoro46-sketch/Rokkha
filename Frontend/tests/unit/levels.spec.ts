import { test, expect } from "@playwright/test";
import { LEVELS, THRESHOLDS, levelFromAlert, levelFromChance } from "../../src/lib/levels";
import { fillFor } from "../../src/components/warnings/DistrictMiniMap";
import { distKm, etaMin, kmText, minText } from "../../src/lib/geo";

test("three levels follow the model's cut-offs and low risk is never 'safe'", () => {
  expect(levelFromChance(null)).toBe("no_data");
  expect(levelFromChance(0.05)).toBe("low");
  expect(levelFromChance(THRESHOLDS.watch)).toBe("get_ready");
  expect(levelFromChance(THRESHOLDS.alert - 0.001)).toBe("get_ready");
  expect(levelFromChance(THRESHOLDS.alert)).toBe("danger");
  expect(levelFromAlert("none")).toBe("low");
  expect(levelFromAlert("watch")).toBe("get_ready");
  expect(levelFromAlert("alert")).toBe("danger");
  expect(levelFromAlert(null)).toBe("no_data");
  expect(JSON.stringify(LEVELS).toLowerCase()).not.toContain("safe");
});

test("a small map's fill is exactly the colour of the level the panel names", () => {
  expect(fillFor(null)).toBe(LEVELS.no_data.color);
  for (const p of [0, 0.05, 0.181, THRESHOLDS.watch, 0.25, 0.374, THRESHOLDS.alert, 0.6, 1]) expect(fillFor(p)).toBe(LEVELS[levelFromChance(p)].color);
});

test("distance, travel time and their words come from one place", () => {
  expect(distKm([90.4, 23.8], [90.4, 23.8])).toBe(0);
  expect(distKm([90, 23], [91, 23])).toBeCloseTo(102.4, 0);
  expect(kmText(3.21, false)).toBe("3.2 km");
  expect(kmText(12.6, true)).toBe("১৩ কিমি");
  expect(minText(etaMin(5), false)).toBe("26 min");
  expect(minText(65, false)).toBe("1 h 5 min");
});
