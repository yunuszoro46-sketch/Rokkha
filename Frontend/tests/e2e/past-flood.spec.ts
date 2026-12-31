import { test, expect } from "@playwright/test";

// A past flood on the map: the panel, the legend and the checked result all describe that day, never today.
// Needs a backend with GET /scenario/history.
const DAY = "2024-08-21";

test("the map opens a past flood with its own numbers and goes back to today", async ({ page }) => {
  await page.goto(`/map?day=${DAY}&layer=forecast`);
  const check = page.getByTestId("past-check").locator("visible=true");
  await expect(check).toContainText("Satellites saw", { timeout: 20_000 });
  await expect(check).toContainText("No alert was issued");
  await expect(page.getByText(/21 Aug 2024: model puts/).locator("visible=true").first()).toBeVisible();
  await page.getByTestId("past-step").locator("visible=true").getByRole("button", { name: "Day after" }).click();
  await expect(page).toHaveURL(/day=2024-08-22/);
  await page.getByTestId("back-to-today").locator("visible=true").click();
  await expect(page).not.toHaveURL(/day=2024/);
});

test("on a phone a past day is a record and never tells people what to do now", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/map?day=${DAY}&layer=forecast`);
  await expect(page.getByTestId("phone-past")).toContainText("Satellites saw", { timeout: 20_000 });
  await expect(page.getByText("Do this now")).toHaveCount(0);
  await expect(page.getByText(/ is in danger$/)).toHaveCount(0);
});

test("check your safety opens the past day in the link and says when the model missed a flood", async ({ page }) => {
  await page.goto(`/safety?district=BD6036&day=${DAY}`);
  await expect(page.getByTestId("cs-result")).toHaveAttribute("data-kind", "past_day", { timeout: 20_000 });
  await expect(page.getByTestId("cs-headline")).toHaveText("Flood water was seen. The model missed it.");
  await expect(page.getByTestId("cs-check")).toBeEnabled();
});
