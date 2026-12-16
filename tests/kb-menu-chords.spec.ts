import { test, expect, type Page } from "@playwright/test";
import { setPageView } from "./pages-helpers";

// KB-4: a shortcut with Cmd, Ctrl or Alt (here Cmd+Shift+L, switch light or dark) works while a menu is open.
// Typing a letter in an open menu still jumps to the option that starts with it; a chord does not.

async function createProject(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
  await setPageView(page, false);
}

const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme ?? "");
const highlighted = (page: Page) =>
  page.locator('[role="listbox"] [role="option"].is-highlighted').textContent();

/** Opens a dropdown from its trigger with the keyboard, then presses the chord with the menu open. */
async function chordInMenu(page: Page, trigger: ReturnType<Page["getByRole"]>, listName: string) {
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox", { name: listName, exact: true })).toBeVisible();
  const before = await theme(page);
  const row = await highlighted(page);
  await page.keyboard.press("ControlOrMeta+Shift+L");
  await expect.poll(() => theme(page)).not.toBe(before);
  expect(await highlighted(page)).toBe(row);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("Cmd+Shift+L switches the appearance with the font family menu open and does not move its highlight", async ({ page }) => {
  await page.goto("/");
  await createProject(page, "Chord font menu");
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).fill("Some words.");
  await chordInMenu(page, page.getByRole("button", { name: "Font family", exact: true }), "Font family");
});

test("Cmd+Shift+L switches the appearance with the editor zoom menu open and does not move its highlight", async ({ page }) => {
  await page.goto("/");
  await createProject(page, "Chord zoom menu");
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).fill("Some words.");
  await chordInMenu(page, page.getByRole("button", { name: "Editor zoom", exact: true }), "Editor zoom");
});

test("Cmd+Shift+L switches the appearance with the Bibliography order menu open and does not move its highlight", async ({ page }) => {
  await page.goto("/");
  await createProject(page, "Chord bibliography menu");
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).fill("Evidence here.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Atlas of Tides");
  await page.getByLabel("Authors", { exact: true }).fill("Ana Brook");
  await page.getByLabel("Year", { exact: true }).fill("2019");
  await page.getByRole("button", { name: "Close research", exact: true }).click();
  await page.locator('.sidebar [data-group="research"] .entry-main').filter({ hasText: /^Bibliography$/ }).click();
  await expect(page.locator(".bibliography-page")).toBeVisible();
  await chordInMenu(page, page.getByRole("button", { name: "Bibliography order", exact: true }), "Bibliography order");
});
