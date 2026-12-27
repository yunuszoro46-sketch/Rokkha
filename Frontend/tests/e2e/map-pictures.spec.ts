import { test, expect, type Page } from "@playwright/test";

// The picture map (/map?view=rain|rivers|water|story): one sentence on top, a key, a day strip.

const lang = (page: Page, l = "en") => page.addInitScript((x) => localStorage.setItem("rokkha_lang", x), l);
const days = (page: Page) => page.getByRole("group", { name: "Choose a day" });
const WAIT = { timeout: 30_000 };

test("the five pictures: each opens, is kept in the address and survives a reload", async ({ page }) => {
  await lang(page);
  await page.goto("/map");
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  await expect(tab("Flood risk")).toHaveAttribute("aria-selected", "true", WAIT);
  for (const [name, view] of [["Rain", "rain"], ["Rivers", "rivers"], ["Flood water", "water"], ["Watch a flood", "story"]]) {
    await tab(name).click();
    await expect(page.getByTestId("water-map")).toHaveAttribute("data-view", view, WAIT);
    await expect(page).toHaveURL(new RegExp(`view=${view}`));
    await expect(page.getByTestId("water-title")).not.toContainText("Loading", WAIT);
    await expect(page.getByTestId("water-title")).not.toContainText("could not", WAIT);
  }
  await page.reload();
  await expect(page.getByTestId("water-map")).toHaveAttribute("data-view", "story", WAIT);
  await tab("Flood risk").click();
  await expect(page.getByTestId("water-map")).toHaveCount(0);
  await expect(page).not.toHaveURL(/view=/);
});

test("rain now: today first, and the sentence matches the forecast behind it", async ({ page }) => {
  await lang(page);
  const got = page.waitForResponse((r) => r.url().includes("/outlook/water-map") && r.ok(), WAIT);
  await page.goto("/map?view=rain");
  const data = await (await got).json();
  await expect(page.getByTestId("water-title")).toContainText("Today:", WAIT);
  const most = Math.max(...Object.values(data.rain[data.days[0]] as Record<string, number>));
  await expect(page.getByTestId("water-title")).toContainText(most < 1 ? "no rain in Bangladesh" : /rain/i);
  await expect(days(page).getByRole("button", { name: /Today/ })).toHaveAttribute("aria-current", "date");
  await expect(page.getByTestId("water-past")).toHaveCount(0);
});

test("a past flood is marked as past, and its days can be chosen and played", async ({ page }) => {
  await lang(page);
  const got = page.waitForResponse((r) => r.url().includes("flood=2020-07-25") && r.url().includes("water-map") && r.ok(), WAIT);
  await page.goto("/map?view=rain");
  await page.getByTestId("pick-past").click(WAIT);
  await page.getByRole("button", { name: /Monsoon flood, nationwide/ }).click(WAIT);
  const data = await (await got).json();
  await expect(page.getByTestId("water-past")).toContainText("It is not today", WAIT);
  await expect(page).toHaveURL(/flood=2020-07-25/);
  const title = page.getByTestId("water-title");
  await expect(title).toContainText("July 2020", WAIT);
  await days(page).getByRole("button", { name: /24 Jul/ }).click();
  await expect(title).toContainText("24 July 2020");
  expect(Object.keys(data.rain["2020-07-24"]).length).toBeGreaterThan(50);
  await days(page).getByRole("button", { name: "Play" }).click();
  await expect(title).toContainText("25 July 2020", { timeout: 6_000 });
  await days(page).getByRole("button", { name: "Pause" }).click();
  await page.getByRole("button", { name: "Now", exact: true }).click();
  await expect(title).toContainText("Today", WAIT);
  await expect(page).not.toHaveURL(/flood=/);
});

test("any past date can be opened from the calendar, and an ordinary day is not called a flood", async ({ page }) => {
  await lang(page);
  await page.goto("/map?view=story");
  await page.getByTestId("pick-past").click(WAIT);
  await page.getByLabel("Year").selectOption("2019");
  await page.getByLabel("Month", { exact: true }).selectOption({ label: "January" });
  await page.getByTitle("2019-01-15").click();
  await expect(page).toHaveURL(/flood=2019-01-15/);
  await expect(page.getByTestId("water-title")).toContainText("15 January 2019", WAIT);
  await expect(page.getByTestId("pick-past")).toHaveText(/15 January 2019$/);
});

test("watch a flood: the danger numbers are the ones the model replay gives", async ({ page }) => {
  await lang(page);
  const got = page.waitForResponse((r) => r.url().includes("/scenario/simulation") && r.ok(), WAIT);
  await page.goto("/map?view=story");
  const sim = await (await got).json();
  const strip = days(page);
  await expect(page.getByTestId("water-past")).toBeVisible(WAIT);
  for (const d of [sim.days[0], sim.days[3]]) {
    const label = new Date(`${d.date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
    const button = strip.getByRole("button", { name: new RegExp(label) });
    await expect(button).toContainText(String(d.counts.danger), WAIT);
    await button.click();
    await expect(page.getByTestId("water-title")).toContainText(`${d.counts.danger} districts in danger`);
  }
});

test("a river opens its card without moving the page", async ({ page }) => {
  await lang(page);
  await page.goto("/map?view=rivers&flood=2024-08");
  const river = page.getByRole("button", { name: /^Teesta, Kaunia/ });
  await expect(river).toBeVisible(WAIT);
  const before = await page.evaluate(() => window.scrollY);
  const box = (await river.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByTestId("water-card")).toContainText("not measured");
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  await page.getByTestId("water-card").getByRole("button", { name: "Close" }).click();
  await expect(page.getByTestId("water-card")).toHaveCount(0);
});

test("a failed load is said, never drawn as calm, and can be tried again", async ({ page }) => {
  await lang(page);
  let broken = true;
  await page.route("**/outlook/water-map**", (r) => (broken ? r.fulfill({ status: 500, json: {} }) : r.continue()));
  await page.goto("/map?view=rain");
  await expect(page.getByTestId("water-title")).toContainText("could not be loaded", WAIT);
  await expect(page.getByTestId("water-map")).toContainText("does not mean there is no rain");
  broken = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("water-title")).toContainText("Today", WAIT);
});

test("flood water: real floods, then the depth picture with its own key", async ({ page }) => {
  await lang(page);
  await page.goto("/map?view=water");
  await expect(page.getByTestId("water-title")).toContainText("July 2020", WAIT);
  await expect(page.getByTestId("water-key").first()).toContainText("Satellite did not look here");
  await page.getByRole("button", { name: "How deep could it get?" }).click();
  await expect(page.getByTestId("water-title")).toContainText("If a very big river flood came");
  await expect(page.getByTestId("water-map")).toContainText("not a forecast");
  await expect(page.getByTestId("water-key").first()).toContainText("Over your head");
});

test("full screen can be opened and left", async ({ page }) => {
  await lang(page);
  await page.goto("/map?view=rivers");
  await expect(page.getByTestId("water-title")).not.toContainText("Loading", WAIT);
  await page.getByRole("button", { name: "Full screen" }).click();
  await expect(page.getByRole("button", { name: "Leave full screen" })).toBeVisible();
  await page.getByRole("button", { name: "Leave full screen" }).click();
  await expect(page.getByRole("button", { name: "Full screen", exact: true })).toBeVisible();
});

test("the menu's Rain & rivers opens the rain picture", async ({ page }) => {
  await lang(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "More" }).click();
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /Rain & rivers/ }).click(WAIT);
  await expect(page.getByTestId("water-map")).toHaveAttribute("data-view", "rain", WAIT);
});

for (const view of ["rain&flood=2020-07", "rivers", "water", "story"])
  test(`phone, Bangla: ${view} fits the screen and the day strip is on it`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await lang(page, "bn");
    await page.goto(`/map?view=${view}`);
    const strip = page.getByRole("group", { name: /বাছুন/ });
    await expect(strip).toBeVisible(WAIT);
    const box = (await strip.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(780);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await expect(page.getByTestId("water-title")).toContainText(/[\u0980-\u09ff]/);
  });
