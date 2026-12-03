import { expect, test, type Page } from "@playwright/test";

async function createProject(page: Page, title: string) {
  await page.addInitScript(() =>
    localStorage.setItem("personal-word.restoreTabs", "true"),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row(page, title)).toBeVisible();
}

const row = (page: Page, title: string) =>
  page.locator('[data-group="manuscript"] .entry-row').filter({ hasText: title });
const anySection = (page: Page, title: string) =>
  page.locator(".sidebar-group .entry-row").filter({ hasText: title });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

test("Shift-click selects a range and Shift+Cmd-click toggles one row", async ({ page }) => {
  await createProject(page, "Sidebar multi selection");
  await addSection(page, "Second section");
  await addSection(page, "Third section");

  const first = row(page, "Opening").locator(".entry-main");
  const second = row(page, "Second section").locator(".entry-main");
  const third = row(page, "Third section").locator(".entry-main");
  await first.click();
  await third.click({ modifiers: ["Shift"] });

  await expect(first).toHaveAttribute("aria-selected", "true");
  await expect(second).toHaveAttribute("aria-selected", "true");
  await expect(third).toHaveAttribute("aria-selected", "true");
  const shots = process.env.MY_SHOTS;
  if (shots) {
    await page.screenshot({ path: `${shots}/sidebar-selection-light.png`, fullPage: true });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.screenshot({ path: `${shots}/sidebar-selection-dark.png`, fullPage: true });
    await page.emulateMedia({ colorScheme: "light" });
  }

  await second.click({ modifiers: ["Shift", "ControlOrMeta"] });
  await expect(second).toHaveAttribute("aria-selected", "false");
  await expect(first).toHaveAttribute("aria-selected", "true");
  await expect(third).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await expect(first).toHaveAttribute("aria-selected", "false");
  await expect(third).toHaveAttribute("aria-selected", "false");
});

test("Cmd-click keeps opening beside instead of selecting", async ({ page }) => {
  await createProject(page, "Sidebar open beside");
  await addSection(page, "Second section");
  const target = row(page, "Second section").locator(".entry-main");

  await row(page, "Opening").locator(".entry-main").click();
  await target.click({ modifiers: ["ControlOrMeta"] });

  await expect(page.locator('.split-pane[data-side="right"] .split-pane-title')).toHaveText("Second section");
  await expect(target).toHaveAttribute("aria-selected", "false");
});

test("dragging one selected section moves the selected block together", async ({ page }) => {
  await createProject(page, "Sidebar multi drag");
  await addSection(page, "Second section");
  await addSection(page, "Third section");

  const first = row(page, "Opening").locator(".entry-main");
  const second = row(page, "Second section").locator(".entry-main");
  const third = row(page, "Third section").locator(".entry-main");
  await first.click();
  await second.click({ modifiers: ["Shift"] });

  const from = (await first.boundingBox())!;
  const to = (await third.boundingBox())!;
  await page.mouse.move(from.x + 24, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 24, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();

  await expect(page.locator('[data-group="manuscript"] .entry-row .entry-main > span')).toHaveText([
    "Third section",
    "Opening",
    "Second section",
  ]);
});

test("a selected range offers one plural delete action", async ({ page }) => {
  await createProject(page, "Sidebar multi menu");
  await addSection(page, "Second section");
  const first = row(page, "Opening").locator(".entry-main");
  const second = row(page, "Second section").locator(".entry-main");
  await first.click();
  await second.click({ modifiers: ["Shift"] });
  await row(page, "Second section").getByRole("button", { name: "More actions for Second section" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Delete 2 sections", exact: true })).toBeVisible();
});

test("Shift+Enter picks a range from the keyboard and Shift+Cmd+Enter toggles one row", async ({ page }) => {
  await createProject(page, "Sidebar multi keyboard");
  await addSection(page, "Second section");
  await addSection(page, "Third section");
  const first = row(page, "Opening").locator(".entry-main");
  const second = row(page, "Second section").locator(".entry-main");
  const third = row(page, "Third section").locator(".entry-main");
  await first.click();
  // A real keydown with no click behind it, so only the row's key handler can pick
  // (Chromium's Enter click carries the modifiers; WebKit's does not).
  const enter = (el: HTMLElement, meta: boolean) =>
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, metaKey: meta, bubbles: true, cancelable: true }));
  await third.focus();
  await third.evaluate(enter, false);
  await expect(first).toHaveAttribute("aria-selected", "true");
  await expect(second).toHaveAttribute("aria-selected", "true");
  await expect(third).toHaveAttribute("aria-selected", "true");
  await second.focus();
  await second.evaluate(enter, true);
  await expect(second).toHaveAttribute("aria-selected", "false");
  await expect(third).toHaveAttribute("aria-selected", "true");
});

test("pointer picks in card view never expand a card or move the rows below", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await createProject(page, "Sidebar multi cards");
  for (const title of ["Second section", "Third section", "Fourth section", "Fifth section"]) {
    await addSection(page, title);
  }
  await row(page, "Opening").locator(".entry-main").click();
  await page.locator('[data-group="manuscript"] .group-heading').hover();
  await page.getByRole("button", { name: "Show Manuscript cards" }).click();
  await page.mouse.move(900, 600);
  const below = await row(page, "Fifth section").boundingBox();

  const picks = ["Second section", "Third section", "Fourth section"];
  for (const title of picks) {
    await row(page, title).locator(".entry-main").click({ modifiers: ["Shift", "ControlOrMeta"] });
  }

  await expect(page.locator('[data-group="manuscript"] .entry-main[aria-selected="true"]')).toHaveCount(3);
  expect(await row(page, "Fifth section").boundingBox()).toEqual(below);
  for (const title of picks) await expect(row(page, title).locator(".entry-details")).toBeHidden();
  const shots = process.env.MY_SHOTS;
  if (shots) {
    await page.mouse.move(900, 600);
    await page.locator(".sidebar").screenshot({ path: `${shots}/cards-picked3-light.png` });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.locator(".sidebar").screenshot({ path: `${shots}/cards-picked3-dark.png` });
    await page.emulateMedia({ colorScheme: "light" });
  }

  // A keyboard user can still Tab onto a card and see its details.
  await row(page, "Fourth section").locator(".entry-main").focus();
  await expect(row(page, "Fourth section").locator(".entry-details")).toBeVisible();
});

test("right-clicking a picked row opens a menu that offers the plural delete, never an empty one", async ({ page }) => {
  await createProject(page, "Sidebar multi context menu");
  await addSection(page, "Second section");
  const first = row(page, "Opening").locator(".entry-main");
  const second = row(page, "Second section").locator(".entry-main");
  await first.click();
  await second.click({ modifiers: ["Shift"] });
  await second.click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Delete 2 sections", exact: true })).toBeVisible();
  await expect(page.getByRole("menuitem").first()).toBeVisible();
});

test("a pick that the search hides is dropped from the selection", async ({ page }) => {
  await createProject(page, "Sidebar multi search");
  await addSection(page, "Second section");
  await addSection(page, "Third section");
  const first = row(page, "Opening").locator(".entry-main");
  await first.click();
  await row(page, "Third section").locator(".entry-main").click({ modifiers: ["Shift"] });
  await page.getByLabel("Search project").fill("Third");
  await page.getByLabel("Search project").fill("");
  await expect(row(page, "Opening").locator(".entry-main")).toHaveAttribute("aria-selected", "false");
  await expect(row(page, "Second section").locator(".entry-main")).toHaveAttribute("aria-selected", "false");
  await expect(row(page, "Third section").locator(".entry-main")).toHaveAttribute("aria-selected", "true");
});

test("the selection menu moves every chosen section to another header", async ({ page }) => {
  await createProject(page, "Sidebar multi move");
  await addSection(page, "Second section");
  await page.getByRole("button", { name: "Add header" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Research notes");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  const first = row(page, "Opening").locator(".entry-main");
  const second = row(page, "Second section").locator(".entry-main");
  await first.click();
  await second.click({ modifiers: ["Shift"] });
  await row(page, "Second section").getByRole("button", { name: "More actions for Second section" }).click();
  await page.getByRole("menuitem", { name: "Move to Research notes" }).click();

  const destination = page.locator(".sidebar-group").filter({
    has: page.getByRole("button", { name: "Research notes", exact: true }),
  });
  await expect(destination.locator(".entry-row")).toHaveCount(2);
});

test("Shift+Cmd can add a section from another header to the selection", async ({ page }) => {
  await createProject(page, "Sidebar cross-header selection");
  await addSection(page, "Second section");
  await page.getByRole("button", { name: "Add header" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Research notes");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await row(page, "Second section").getByRole("button", { name: "More actions for Second section" }).click();
  await page.getByRole("menuitem", { name: "Move to Research notes" }).click();

  const first = row(page, "Opening").locator(".entry-main");
  const second = anySection(page, "Second section").locator(".entry-main");
  await first.click({ modifiers: ["Shift", "ControlOrMeta"] });
  await second.click({ modifiers: ["Shift", "ControlOrMeta"] });
  await expect(first).toHaveAttribute("aria-selected", "true");
  await expect(second).toHaveAttribute("aria-selected", "true");
  await anySection(page, "Second section").getByRole("button", { name: "More actions for Second section" }).click();
  await page.getByRole("menuitem", { name: "Move to Manuscript" }).click();
  await expect(page.locator('[data-group="manuscript"] .entry-row')).toHaveCount(2);
});

test("one multi-delete takes one snapshot and offers one Undo", async ({ page }) => {
  await createProject(page, "Sidebar multi delete");
  await addSection(page, "Second section");
  const first = row(page, "Opening").locator(".entry-main");
  const second = row(page, "Second section").locator(".entry-main");
  await first.click();
  await second.click({ modifiers: ["Shift"] });
  await row(page, "Second section").getByRole("button", { name: "More actions for Second section" }).click();
  await page.getByRole("menuitem", { name: "Delete 2 sections" }).click();
  await expect(row(page, "Opening")).toHaveCount(0);
  await expect(row(page, "Second section")).toHaveCount(0);
  // One Undo brings both rows back.
  await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
  await expect(row(page, "Opening")).toHaveCount(1);
  await expect(row(page, "Second section")).toHaveCount(1);
  // And the delete took exactly one safety snapshot.
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await expect(page.locator(".versions").getByRole("button", { name: /Before deleting 2 sections/ })).toHaveCount(1);
});
