import { test, expect, type Locator, type Page } from "@playwright/test";
import { seedProjects, sortBy } from "./helpers/projectsPage";

// Any hand reorder -- Move up/down, Option+Up/Down or dragging -- moves that one row inside its container's saved
// order (with none, the order on screen) and switches the sort to Custom; a project dropped on a folder row is
// filed first there; reordering is off while searching. Browser preview storage only.

// Created oldest first: Delta, Bravo, Alpha, Charlie. So Added (newest first) is Charlie, Alpha,
// Bravo, Delta; Name is Alpha, Bravo, Charlie, Delta; Edited is Delta, Alpha, Charlie, Bravo.
const seeds = [
  { id: "dddd4444-4444-4444-8444-444444444444", title: "Delta", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-04-01T00:00:00.000Z" },
  { id: "bbbb2222-2222-4222-8222-222222222222", title: "Bravo", createdAt: "2026-02-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
  { id: "aaaa1111-1111-4111-8111-111111111111", title: "Alpha", createdAt: "2026-03-01T00:00:00.000Z", updatedAt: "2026-03-01T00:00:00.000Z" },
  { id: "cccc3333-3333-4333-8333-333333333333", title: "Charlie", createdAt: "2026-04-01T00:00:00.000Z", updatedAt: "2026-02-01T00:00:00.000Z" },
];

const titles = (page: Page, container = "root") =>
  page.locator(`.project-row[data-container="${container}"] .project-name`).allInnerTexts();
const row = (page: Page, title: string) => page.locator(".project-row").filter({ hasText: title });
const sortButton = (page: Page) => page.getByRole("button", { name: "Sort projects" });
const heading = (page: Page, name: string) =>
  page.locator(".folder-row").filter({ has: page.getByRole("button", { name, exact: true }) });
const menu = (page: Page) => page.getByRole("menu");
const item = (page: Page, name: string) => menu(page).getByRole("menuitem", { name, exact: true });
const stored = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("folio.preview.library") ?? "null"));

async function newFolder(page: Page, name: string) {
  await page.getByRole("button", { name: "New folder", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Folder name" })).toBeFocused();
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
  await expect(heading(page, name)).toBeVisible();
}

type Spot = "top" | "bottom" | "middle";
/** A real pointer drag: press in `from`, pass the 4 px threshold, move to `spot` of `to`, then
 *  `during` (screenshots, mid-drag checks). */
async function drag(page: Page, from: Locator, to: Locator, spot: Spot, during?: () => Promise<void>) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  const x = b.x + b.width / 2;
  // Top and bottom sixth: before / after on a project (halves) and on a folder (thirds).
  const y = { top: b.y + b.height * 0.15, bottom: b.y + b.height * 0.85 }[spot as "top"] ?? b.y + b.height / 2;
  await page.mouse.move(a.x + a.width / 3, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 3 + 6, a.y + a.height / 2 + 6, { steps: 2 });
  await page.mouse.move(x, y, { steps: 6 });
  await during?.();
  await page.mouse.up();
}

test("(b) Name shows the alphabetical order; Custom shows the hand-made order again", async ({ page }) => {
  await seedProjects(page, seeds);
  await sortBy(page, "Added");
  await drag(page, row(page, "Bravo"), row(page, "Charlie"), "top");
  await sortBy(page, "Name");
  expect(await titles(page)).toEqual(["Alpha", "Bravo", "Charlie", "Delta"]);
  await sortBy(page, "Custom");
  expect(await titles(page)).toEqual(["Bravo", "Charlie", "Alpha", "Delta"]);
});

test("(c) with no hand-made order, Custom keeps the order of the sort it came from", async ({ page }) => {
  await seedProjects(page, seeds);
  await sortBy(page, "Name");
  await sortBy(page, "Custom");
  expect(await titles(page)).toEqual(["Alpha", "Bravo", "Charlie", "Delta"]);
  expect(await stored(page)).toBeNull();
});

test("(e) dragging a project onto a folder row files it; dropping on a row in another folder places it there", async ({ page }) => {
  await seedProjects(page, seeds);
  await sortBy(page, "Name");
  await newFolder(page, "Essays");
  await drag(page, row(page, "Alpha"), heading(page, "Essays"), "middle");
  const essays = await page.locator("[data-folder-id]").first().getAttribute("data-folder-id");
  expect(await titles(page, essays!)).toEqual(["Alpha"]);
  expect(await titles(page)).toEqual(["Bravo", "Charlie", "Delta"]);
  await expect(sortButton(page)).toContainText("Custom");
  // The folder stays expanded: the release did not toggle it.
  await expect(heading(page, "Essays").getByRole("button", { name: "Essays", exact: true })).toHaveAttribute("aria-expanded", "true");
  // A top-level project dropped above the folder's row joins the folder at that place.
  await drag(page, row(page, "Delta"), row(page, "Alpha"), "top");
  expect(await titles(page, essays!)).toEqual(["Delta", "Alpha"]);
  expect(await titles(page)).toEqual(["Bravo", "Charlie"]);
  expect((await stored(page)).placement).toMatchObject({ "dddd4444-4444-4444-8444-444444444444": essays });
  // Dropped onto the folder row, a project is filed first in it.
  await drag(page, row(page, "Bravo"), heading(page, "Essays"), "middle");
  expect(await titles(page, essays!)).toEqual(["Bravo", "Delta", "Alpha"]);
});

test("(g) Option+Down moves the focused row, announces it and keeps focus", async ({ page }) => {
  await seedProjects(page, seeds);
  await sortBy(page, "Name");
  const alpha = row(page, "Alpha").locator(".row-label");
  await alpha.focus();
  await page.keyboard.press("Alt+ArrowDown");
  await expect(page.getByRole("status").filter({ hasText: "Moved" })).toHaveText("Moved Alpha to position 2 of 4");
  await page.keyboard.press("Alt+ArrowUp");
  await page.keyboard.press("Alt+ArrowUp");
  await expect(page.getByRole("status").filter({ hasText: "Alpha" })).toHaveText("Alpha is already first");
});

test("(h) a folder dragged below its sibling reorders; a folder moves by keyboard too", async ({ page }) => {
  await seedProjects(page, seeds);
  await newFolder(page, "Essays");
  await newFolder(page, "Fiction");
  const folders = () => page.locator('.folder-row[data-container="root"] .folder-name').allInnerTexts();
  expect(await folders()).toEqual(["Essays", "Fiction"]);
  await drag(page, heading(page, "Essays").locator(".folder-name"), heading(page, "Fiction"), "bottom", async () => {
    await expect(heading(page, "Essays")).toHaveAttribute("data-drag-state", "lifted");
    // Fiction is empty, so its bottom third is "after": the line is on its lower edge.
    await expect(heading(page, "Fiction")).toHaveAttribute("data-drag-edge", "end");
  });
  expect(await folders()).toEqual(["Fiction", "Essays"]);
  await expect(sortButton(page)).toContainText("Custom");
  await expect(heading(page, "Essays").getByRole("button", { name: "Essays", exact: true })).toHaveAttribute("aria-expanded", "true");
  const chevron = heading(page, "Essays").getByRole("button", { name: "Essays", exact: true });
  await chevron.focus();
  await page.keyboard.press("Alt+ArrowUp");
  expect(await folders()).toEqual(["Essays", "Fiction"]);
  await expect(chevron).toBeFocused();
  await page.reload();
  expect(await folders()).toEqual(["Essays", "Fiction"]);
});

test("while searching every reorder control is off", async ({ page }) => {
  await seedProjects(page, seeds);
  await sortBy(page, "Name");
  await page.getByRole("button", { name: "Search projects" }).click();
  await page.getByRole("searchbox", { name: "Filter projects by title" }).fill("a");
  await row(page, "Bravo").locator(".row-label").click({ button: "right" });
  await expect(item(page, "Move up")).toHaveAttribute("aria-disabled", "true");
  await expect(item(page, "Move down")).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  await row(page, "Bravo").locator(".row-label").focus();
  await page.keyboard.press("Alt+ArrowDown");
  await expect(sortButton(page)).toContainText("Name");
  expect(await stored(page)).toBeNull();
});
