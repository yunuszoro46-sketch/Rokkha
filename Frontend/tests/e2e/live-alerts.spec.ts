import { test, expect, type Page } from "@playwright/test";

// Live alerts on every page, the simulated tab (a real past flood), the rain watch, and the system design tab.
// The live feed is intercepted so a new danger can arrive while the page is open.

const ITEM = { id: "river|Surma|Sunamganj|rising_fast", source: "river", kind: "rising_fast", severity: "ready", river: "Surma", station: "Sunamganj", date: "2026-07-20", below_danger_m: 0.4, rise_1d_m: 0.62, since: null };
const DANGER = { id: "model|BD6091|alert|2026-07-20", source: "model", kind: "model_alert", severity: "danger", pcode: "BD6091", name: "Sylhet", date: "2026-07-20", probability: 0.76, since: null };
const SOURCES = ["model", "river", "watch"].map((id) => ({ id, status: "current", updated_at: "2026-07-20T04:00:00Z" }));

async function feed(page: Page, items: () => unknown[] | null) {
  await page.addInitScript(() => localStorage.setItem("rokkha_lang", "en"));
  await page.route("**/api/v1/alerts/live", (r) => { const i = items(); return i ? r.fulfill({ json: { checked_at: "", items: i, sources: SOURCES } }) : r.fulfill({ status: 500, json: {} }); });
}

test("a new danger pops up by itself while the page is open, once", async ({ page }) => {
  await page.clock.install();
  let items: unknown[] = [];
  await feed(page, () => items);
  await page.goto("/safety");
  await expect(page.getByTestId("live-bell")).toBeVisible();
  await expect(page.getByTestId("live-popup")).toHaveCount(0);
  items = [ITEM, DANGER];
  await page.clock.runFor(61_000);
  const pop = page.getByTestId("live-popup");
  await expect(pop).toContainText("2 new alerts");
  await expect(page.getByTestId("live-unread")).toHaveText("2");
  await page.clock.runFor(30_000);   // the pop-up closes, the next checks say the same
  await page.clock.runFor(61_000);
  await expect(pop).toHaveCount(0);
  await page.getByTestId("live-bell").click();
  await expect(page.getByText("Flood danger: Sylhet")).toBeVisible();
  await expect(page.getByTestId("live-unread")).toHaveCount(0);
});

test("a failed check is said, never shown as quiet", async ({ page }) => {
  await feed(page, () => null);
  await page.goto("/alerts");
  await expect(page.getByTestId("live-strip")).toContainText("Live check failed");
  await expect(page.getByTestId("live-popup")).toHaveCount(0);
});

test("the test alert is marked as a test", async ({ page }) => {
  await feed(page, () => []);
  await page.goto("/alerts");
  await page.getByTestId("live-test").click();
  await expect(page.getByTestId("live-popup")).toContainText("Test");
  await expect(page.getByTestId("live-popup")).toContainText("No real alert was raised");
});

test("the simulated tab plays a real flood: all colours, satellite check, and marked pop-ups", async ({ page }) => {
  await feed(page, () => []);
  await page.goto("/alerts?source=scenario");
  const week = page.getByTestId("alerts-week");
  await expect(week.getByText("Not happening now")).toBeVisible({ timeout: 30_000 });
  await expect(week.getByRole("heading", { level: 2 }).first()).toContainText("Jul 2020", { timeout: 30_000 });
  await expect(page.getByTestId("sim-check")).toContainText("What satellites really saw");
  const fills = await week.locator('svg[role="img"] path').evaluateAll((p) => Array.from(new Set(p.map((x) => x.getAttribute("fill")))));
  for (const c of ["#DC2626", "#F5A623", "#1E7A44", "#F0E6D2"]) expect(fills).toContain(c);
  await week.getByRole("button", { name: /Thu 23/ }).first().click();
  await expect(page.getByTestId("live-popup")).toContainText("Simulated");
  await page.getByTestId("sim-flood").selectOption("2024-08");
  await expect(week.getByRole("heading", { level: 2 }).first()).toContainText("Aug 2024", { timeout: 30_000 });
});

test("the rain watch says what the forecast says, or that it is missing", async ({ page }) => {
  await feed(page, () => []);
  const row = { pcode: "BD6090", name: "Sunamganj", division: "Sylhet", level: "stay_alert", total_mm: 182, complete: true, heavy_days: [{ date: "2026-07-22", mm: 90 }], wettest_day: "2026-07-22", from: "2026-07-20", to: "2026-07-24", river_rise: null };
  let ok = true;
  await page.route("**/api/v1/outlook/watch", (r) => ok ? r.fulfill({ json: { status: "available", stale: false, generated_at: null, counts: { stay_alert: 1, watch: 0, none: 63, unknown: 0 }, districts: [row] } }) : r.fulfill({ json: { status: "unavailable", stale: false, generated_at: null, districts: [] } }));
  await page.goto("/alerts");
  await expect(page.getByTestId("rain-watch")).toContainText("Heavy rain expected on Wednesday 22 Jul (90 mm)");
  ok = false;
  await page.reload();
  await expect(page.getByTestId("rain-watch")).toContainText("could not be loaded");
});

for (const [lang, width] of [["en", 1280], ["bn", 390]] as const) {
  test(`system design opens from its link and fits (${lang}, ${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.addInitScript((l) => localStorage.setItem("rokkha_lang", l), lang);
    await page.goto("/intelligence?tab=design");
    const root = page.getByTestId("system-design");
    await expect(root).toBeVisible({ timeout: 30_000 });
    await root.getByRole("button", { name: lang === "en" ? /Collect/ : /সংগ্রহ/ }).click();
    await expect(root).toContainText(lang === "en" ? "Daily job" : "দৈনিক কাজ");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });
}
