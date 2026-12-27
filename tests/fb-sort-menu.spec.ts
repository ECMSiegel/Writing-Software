import { test, expect, type Page } from "@playwright/test";
import { seedProjects } from "./helpers/projectsPage";

// The Sort button shows the current sort; Added orders by when projects were added, and Custom keeps that order.
// The menu's own checks are in tests/ob-sort-menu.spec.ts.

const seeds = [
  {
    id: "aaaa1111-1111-4111-8111-111111111111",
    title: "Alpha",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-03-01T00:00:00.000Z",
  },
  {
    id: "bbbb2222-2222-4222-8222-222222222222",
    title: "Beta",
    createdAt: "2026-02-01T00:00:00.000Z",
    updatedAt: "2026-02-01T00:00:00.000Z",
  },
  {
    id: "cccc3333-3333-4333-8333-333333333333",
    title: "Gamma",
    createdAt: "2026-03-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

const titles = (page: Page) =>
  page.locator(".project-row .project-name").allInnerTexts();

const sortButton = (page: Page) => page.getByRole("button", { name: "Sort projects" });
const sortMenu = (page: Page) => page.getByRole("menu", { name: "Sort projects" });

async function openSort(page: Page) {
  await sortButton(page).click();
  await expect(sortMenu(page)).toBeVisible();
}
const pick = (page: Page, name: string) =>
  sortMenu(page).getByRole("menuitemradio", { name, exact: true }).click();

test("the trigger shows the current sort", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await seedProjects(page, seeds);
  await expect(sortButton(page)).toContainText("Edited");
});

test("choosing Added orders by when projects were added, and Custom keeps that order", async ({ page }) => {
  await seedProjects(page, seeds);

  // Default is Edited: Alpha (Mar 1), Beta (Feb 1), Gamma (Jan 1).
  expect(await titles(page)).toEqual(["Alpha", "Beta", "Gamma"]);

  await openSort(page);
  await pick(page, "Added");
  await expect(sortButton(page)).toContainText("Added");
  // Added: Gamma (Mar 1), Beta (Feb 1), Alpha (Jan 1).
  expect(await titles(page)).toEqual(["Gamma", "Beta", "Alpha"]);

  // Custom with no hand-made order keeps the order the owner was looking at...
  await pick(page, "Custom");
  await expect(sortButton(page)).toContainText("Custom");
  expect(await titles(page)).toEqual(["Gamma", "Beta", "Alpha"]);
  await page.keyboard.press("Escape");

  // The fallback sort is remembered beside the choice.
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("folio.workspace.library") ?? "{}")))
    .toMatchObject({ sort: "custom", fallbackSort: "added", reverse: false });

  await page.reload();
  await expect(sortButton(page)).toContainText("Custom");
  expect(await titles(page)).toEqual(["Gamma", "Beta", "Alpha"]);
});
