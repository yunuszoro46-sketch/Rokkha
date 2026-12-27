import { expect, test } from "@playwright/test";
import { RIVER_PAUSED_TEXT, riverComparisonPaused } from "../../src/lib/riverBreak";

test("the 30-day river comparison is paused only while its window spans the 10 Dec source change", () => {
  expect(riverComparisonPaused("2026-12-09")).toBe(false);
  expect(riverComparisonPaused("2026-12-10")).toBe(true);
  expect(riverComparisonPaused("2026-12-25")).toBe(true);
  expect(riverComparisonPaused("2027-01-09")).toBe(true);
  expect(riverComparisonPaused("2027-01-10")).toBe(false);
  expect(riverComparisonPaused("2024-08-22")).toBe(false);
  expect(riverComparisonPaused(null)).toBe(false);
});

test("the pause notice exists in both languages", () => {
  expect(RIVER_PAUSED_TEXT.en).toMatch(/paused/);
  expect(RIVER_PAUSED_TEXT.bn.length).toBeGreaterThan(10);
});
