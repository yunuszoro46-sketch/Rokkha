import { test, expect, type APIRequestContext, type Page } from "@playwright/test";

// The Mission board (/rescue as a moderator): zones, teams, plan, routes, 2D/3D. Uses the one-click demo moderator,
// so it only ever touches the simulated teams, and it puts them all back.
const API = process.env.E2E_API_URL || "http://localhost:8001/api/v1";
const SYLHET = "BD6091";

test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });
test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);

type Team = { id: string; name: string; zone: string | null; demo: boolean; status: string; assignment: { id: string } | null };
let headers: { Authorization: string };
let token: string;

const teams = async (r: APIRequestContext) => ((await (await r.get(`${API}/ops/state`, { headers })).json()).teams as Team[]).filter((t) => t.demo);
const reset = (r: APIRequestContext) => r.post(`${API}/ops/demo-world/reset`, { headers });
async function open(page: Page, lang = "en") {
  await page.addInitScript(([t, l]) => { localStorage.setItem("rokkha_token", t); localStorage.setItem("rokkha_lang", l); }, [token, lang]);
  await page.goto("/rescue");
  await expect(page.locator('[data-testid="mission-map"][data-ready="true"]')).toBeVisible({ timeout: 60_000 });
}
const card = (page: Page, name: string) => page.getByTestId("zone-card").filter({ hasText: name });

test.beforeAll(async ({ playwright }) => {
  const r = await playwright.request.newContext();
  token = (await (await r.post(`${API}/auth/demo`, { data: { role: "admin" } })).json()).token;
  headers = { Authorization: `Bearer ${token}` };
  await reset(r);
  await r.dispose();
});
test.afterAll(async ({ playwright }) => {
  const r = await playwright.request.newContext();
  await reset(r);
  await r.dispose();
});

test("quick entry: one click, no email or password, opens the working mission board", async ({ page }) => {
  await page.goto("/rescue");
  await page.getByRole("button", { name: /^Rescue login Mission board/ }).click();
  await expect(page.getByTestId("mission-board")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("zone-card").first()).toBeVisible({ timeout: 30_000 });
});

test("a team is dragged onto a zone card and onto the map, and the server keeps it; Undo takes it back", async ({ page, request }) => {
  await open(page);
  await page.waitForTimeout(1500); // the opening flight of the map
  const drag = async (name: string, to: { x: number; y: number }) => {
    const b = (await page.getByRole("button", { name: `Pick up team ${name}` }).boundingBox())!;
    await page.mouse.move(b.x + 20, b.y + 20);
    await page.mouse.down();
    await page.mouse.move(b.x + 60, b.y + 40, { steps: 4 });
    await page.mouse.move(to.x, to.y, { steps: 10 });
    await page.mouse.up();
  };
  const c = (await card(page, "Sylhet").boundingBox())!;
  await drag("Alpha", { x: c.x + 100, y: c.y + 20 });
  await expect(page.getByTestId("mission-notice")).toContainText("Alpha now works only in Sylhet");
  await expect.poll(async () => (await teams(request)).find((t) => t.name.endsWith("Alpha"))?.zone).toBe(SYLHET);

  const badge = (await page.locator(`.rk-zone-badge[data-zone="${SYLHET}"]`).boundingBox())!;
  await drag("Beta", { x: badge.x + badge.width / 2, y: badge.y + badge.height + 25 }); // the coloured land, not the name
  await expect(page.getByTestId("mission-notice")).toContainText("Beta now works only in Sylhet");
  await page.getByTestId("mission-notice").getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await teams(request)).find((t) => t.name.endsWith("Beta"))?.zone ?? null).toBeNull();
});

test("tap a team, tap a zone; four teams in one zone are planned, sent and called back from there", async ({ page, request }) => {
  await open(page);
  for (const name of ["Beta", "Delta"]) {
    await page.getByRole("button", { name: `Pick up team ${name}` }).click();
    await expect(page.getByTestId("next-step")).toContainText(`Now tap a zone for team ${name}`);
    await card(page, "Sylhet").click();
    await expect(page.getByTestId("mission-notice")).toContainText(`${name} now works only in Sylhet`);
  }
  await card(page, "Sylhet").click();
  const panel = page.getByTestId("zone-panel");
  await panel.getByRole("button", { name: "Add team Echo to Sylhet" }).click();
  await expect(panel.getByText("Teams working only here (4)")).toBeVisible();

  const send = panel.getByRole("button", { name: "Send these 4 teams" });
  await expect(send).toBeVisible({ timeout: 30_000 });
  await expect(panel.getByText("Road safety is not checked", { exact: false })).toBeVisible();
  await send.click();
  await expect(page.getByTestId("mission-notice")).toContainText("4 teams are called");
  await expect(panel.getByRole("button", { name: "Call back" })).toHaveCount(4);
  expect((await teams(request)).filter((t) => t.zone === SYLHET && t.assignment)).toHaveLength(4);

  await panel.getByRole("button", { name: "Call back" }).first().click();
  await expect(page.getByTestId("mission-notice")).toContainText("is called back");
  await reset(request);
});

test("share out gives every flooded zone a team, and one more click sends them all", async ({ page, request }) => {
  await reset(request);
  await open(page);
  await page.getByRole("button", { name: "Share out teams for me" }).click();
  await expect(page.getByTestId("mission-notice")).toContainText("teams shared out");
  await page.getByRole("button", { name: /^Send all ready teams/ }).click();
  await expect(page.getByTestId("mission-notice")).toContainText(/called/, { timeout: 40_000 });
  await expect(page.getByTestId("next-step")).toContainText("Step 3");
});

test("Start again asks once, then every team is free and the zones are as they were", async ({ page, request }) => {
  await open(page);
  await page.getByRole("button", { name: "Start again" }).click();
  await page.getByRole("button", { name: "Tap again to restart" }).click();
  await expect(page.getByTestId("mission-notice")).toContainText("all teams are free");
  await expect(page.getByTestId("next-step")).toContainText("Step 1");
  expect((await teams(request)).filter((t) => t.zone || t.assignment || t.status !== "available")).toHaveLength(0);
});

test("2D and 3D switch, the request desk is one click away and back", async ({ page }) => {
  await open(page);
  const map = page.getByTestId("mission-map");
  await page.getByRole("button", { name: "3D", exact: true }).click();
  await expect(map).toHaveAttribute("data-3d", "true");
  await expect(page.getByText("Taller tower: more people waiting")).toBeVisible();
  await page.getByRole("button", { name: "2D", exact: true }).click();
  await expect(map).toHaveAttribute("data-3d", "false");
  await page.getByRole("button", { name: "All requests" }).click();
  await expect(page.getByRole("tab", { name: /^Teams/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Mission board" }).click();
  await expect(page.getByTestId("mission-board")).toBeVisible();
});

test("phone, in Bangla: nothing runs off the side and a zone opens", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "bn");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.getByTestId("zone-card").first().click();
  await expect(page.getByTestId("zone-panel")).toBeVisible();
  await expect(page.getByTestId("zone-panel")).toContainText("শুধু এখানে কাজ করা দল");
});
