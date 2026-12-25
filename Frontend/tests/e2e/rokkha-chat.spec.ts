import { test, expect, type Page } from "@playwright/test";

// The assistant on every page. The answers are faked here: what the server may say is tested in the backend.

async function start(page: Page, reply: (body: any) => { status?: number; json: unknown } | null, path = "/about", l = "en") {
  await page.addInitScript((x) => localStorage.setItem("rokkha_lang", x), l);
  const asked: any[] = [];
  await page.route("**/assistant/chat", (r) => {
    asked.push(r.request().postDataJSON());
    const a = reply(asked[asked.length - 1]);
    return a ? r.fulfill({ status: a.status ?? 200, json: a.json }) : r.abort();
  });
  await page.goto(path);
  await page.getByTestId("ask-rokkha").click();
  return asked;
}
const chat = (page: Page) => page.getByTestId("rokkha-chat");
async function ask(page: Page, q: string) {
  await chat(page).getByRole("textbox", { name: "Question" }).fill(q);
  await chat(page).getByRole("button", { name: "Ask", exact: true }).click();
}

test("a question gets an answer, a page link, and says who wrote it; the talk is kept on the next page", async ({ page }) => {
  const asked = await start(page, () => ({ json: { text: "The Rain picture shows it.", source: "ai", link: "/map?view=rain" } }));
  await ask(page, "Where is the rain?");
  await expect(chat(page)).toContainText("The Rain picture shows it.");
  await expect(chat(page)).toContainText("Written by AI from Rokkha's data");
  await expect(chat(page).getByRole("link")).toHaveAttribute("href", "/map?view=rain");
  await ask(page, "and tomorrow?");
  await expect.poll(() => asked.length).toBe(2);
  expect(asked[1].history.map((h: any) => h.role)).toEqual(["user", "assistant"]);
  await page.goto("/shelters");
  await page.getByTestId("ask-rokkha").click();
  await expect(chat(page)).toContainText("Where is the rain?");
  await chat(page).getByRole("button", { name: "Start again" }).click();
  await expect(chat(page)).not.toContainText("Where is the rain?");
});

test("an answer from the site itself is not called AI", async ({ page }) => {
  await start(page, () => ({ json: { text: "Red is Danger.", source: "rokkha", link: null } }));
  await chat(page).getByRole("button", { name: "What do the colours mean?" }).click();
  await expect(chat(page)).toContainText("Red is Danger.");
  await expect(chat(page)).toContainText("From Rokkha's data");
  await expect(chat(page)).not.toContainText("Written by AI");
});

test("too many questions, and no connection, are said plainly", async ({ page }) => {
  let status = 429;
  await start(page, () => (status ? { status, json: {} } : null));
  await ask(page, "hello");
  await expect(chat(page)).toContainText("wait a minute");
  status = 0;
  await ask(page, "hello again");
  await expect(chat(page)).toContainText("could not reach Rokkha");
  await expect(chat(page)).toContainText("999");
});

test("the button is on the map pictures too, and Escape closes the chat", async ({ page }) => {
  await start(page, () => ({ json: { text: "ok", source: "ai", link: null } }), "/map?view=rain");
  await expect(chat(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chat(page)).toHaveCount(0);
});

test("phone, Bangla: the chat fits and sends the language", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  const asked = await start(page, () => ({ json: { text: "উত্তর", source: "ai", link: null } }), "/", "bn");
  const box = (await chat(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  expect(box.y).toBeGreaterThanOrEqual(0);
  await chat(page).getByRole("textbox").fill("নদী কেমন?");
  await chat(page).getByRole("button", { name: "পাঠান" }).click();
  await expect(chat(page)).toContainText("উত্তর");
  expect(asked[0].lang).toBe("bn");
});
