import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

const TEXT = "Half typed thought about dust";
const panelOf = (page: Page) => page.locator(".research-panel");
const tab = (page: Page, name: string) =>
  panelOf(page).getByRole("navigation", { name: "Research sections" }).getByRole("button", { name, exact: true });

async function clickResearchPlus(page: Page) {
  const heading = page.locator(".group-heading").filter({ has: page.locator(".group-title", { hasText: /^Research$/ }) });
  await heading.hover();
  const plus = heading.getByRole("button", { name: "New research note", exact: true });
  await expect(plus).toBeVisible();
  await plus.click();
}

async function openProject(page: Page, title: string) {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto("/");
  await create(page, title);
}

test("sidebar + on Research focuses the new note when the panel is closed", async ({ page }) => {
  await openProject(page, "L7 closed");
  await expect(panelOf(page)).toHaveCount(0);

  await clickResearchPlus(page);
  await page.keyboard.type(TEXT);

  const notes = panelOf(page).locator(".note-item");
  await expect(notes).toHaveCount(1);
  await expect(notes.first().locator("textarea")).toHaveValue(TEXT);
  await expect(notes.first().locator("textarea")).toBeFocused();
});

test("sidebar + on Research focuses the new note when the panel is open on Sources", async ({ page }) => {
  await openProject(page, "L7 sources");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(panelOf(page)).toBeVisible();
  await expect(tab(page, "Sources")).toHaveAttribute("aria-pressed", "true");

  await clickResearchPlus(page);
  await page.keyboard.type(TEXT);

  const notes = panelOf(page).locator(".note-item");
  await expect(notes).toHaveCount(1);
  await expect(notes.first().locator("textarea")).toHaveValue(TEXT);
  await expect(notes.first().locator("textarea")).toBeFocused();
});

test("sidebar + on Research focuses the new note when the panel is open on Notes", async ({ page }) => {
  await openProject(page, "L7 notes");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(panelOf(page)).toBeVisible();
  await tab(page, "Notes").click();
  await expect(tab(page, "Notes")).toHaveAttribute("aria-pressed", "true");

  // One existing note first so we also confirm focus goes to the newly created one.
  await panelOf(page).getByRole("button", { name: "Add note", exact: true }).click();
  await panelOf(page).locator(".note-item textarea").first().fill("Earlier note");

  await clickResearchPlus(page);
  await page.keyboard.type(TEXT);

  const notes = panelOf(page).locator(".note-item");
  await expect(notes).toHaveCount(2);
  await expect(notes.nth(0).locator("textarea")).toHaveValue("Earlier note");
  await expect(notes.nth(1).locator("textarea")).toHaveValue(TEXT);
  await expect(notes.nth(1).locator("textarea")).toBeFocused();
});

test("closing and reopening Research does not focus an old note", async ({ page }) => {
  await openProject(page, "L7 reopen");
  await clickResearchPlus(page);
  await page.keyboard.type(TEXT);

  const notes = panelOf(page).locator(".note-item");
  await expect(notes).toHaveCount(1);
  await expect(notes.first().locator("textarea")).toHaveValue(TEXT);
  await expect(notes.first().locator("textarea")).toBeFocused();

  await page.getByRole("button", { name: "Close research", exact: true }).click();
  await expect(panelOf(page)).toHaveCount(0);

  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(panelOf(page)).toBeVisible();
  if ((await tab(page, "Notes").getAttribute("aria-pressed")) !== "true") {
    await tab(page, "Notes").click();
  }
  await expect(notes).toHaveCount(1);
  // Give mount and tab-change effects a couple of frames to run before checking focus.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(notes.first().locator("textarea")).not.toBeFocused();
});
