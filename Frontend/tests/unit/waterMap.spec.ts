import { test, expect } from "@playwright/test";
import { GAUGE, RAIN, UNKNOWN, fullness, gaugeState, joinLines, rainClass, trendOf } from "../../src/components/watermap/scales";

test("rain classes: missing is never dry, and each class starts at its own amount", () => {
  expect(rainClass(undefined)).toBe(UNKNOWN);
  expect(rainClass(null)).toBe(UNKNOWN);
  expect(rainClass(0).id).toBe("dry");
  const ids = [0, 5, 15, 30, 60, 120].map((mm) => rainClass(mm).id);
  expect(ids[0]).toBe("dry");
  expect(ids.every((id) => RAIN.some((c) => c.id === id))).toBe(true);
  const order = ids.map((id) => RAIN.findIndex((c) => c.id === id));
  expect(order).toEqual([...order].sort((a, b) => b - a));   // the list starts with the heaviest: more rain is never a lighter class
  expect(new Set(RAIN.map((c) => c.color)).size).toBe(RAIN.length);
});

test("rivers: unknown stays unknown, gauges turn red only at the danger line", () => {
  expect(trendOf(null).label.en).not.toBe(trendOf("steady").label.en);
  expect(fullness(null)).toBeNull();
  expect(gaugeState(-0.1)).toBe("over");
  expect(gaugeState(0)).toBe("over");
  expect(gaugeState(4)).toBe("below");
  expect(GAUGE.over.color).toBe("#DC2626");
});

test("river pieces that touch are joined; separate rivers stay apart", () => {
  const joined = joinLines([[[0, 0], [1, 1]], [[1, 1], [2, 2]], [[8, 8], [9, 9]]]);
  expect(joined.length).toBe(2);
  expect(joined.flat().length).toBeGreaterThanOrEqual(5);
});
