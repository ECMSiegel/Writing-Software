import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// MY09c (T421), J6: the one "Reset everything" button on General (asks first; clears the saved new-project
// defaults), the "This project" mark on per-project rows only, and the tab line lined up with the content.

const SETTINGS_KEY = "folio.workspace.settings";

async function openSettings(page: Page, title: string) {
  await create(page, title);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("tablist", { name: "Settings tabs" })).toBeVisible();
}

const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });

/** Saves a new-project default the way Settings does: under its id in the one settings map. */
async function seedNewProjectDefaults(page: Page) {
  await page.evaluate(
    ([key]) => {
      const map = JSON.parse(localStorage.getItem(key) ?? "{}");
      map["newProject.defaults"] = { templateId: "blank" };
      localStorage.setItem(key, JSON.stringify(map));
    },
    [SETTINGS_KEY],
  );
}
const savedDefaults = (page: Page) =>
  page.evaluate(
    ([key]) => JSON.parse(localStorage.getItem(key) ?? "{}")["newProject.defaults"] ?? null,
    [SETTINGS_KEY],
  );

test("Reset everything restores a changed setting on another tab and clears saved new-project defaults", async ({ page }) => {
  await openSettings(page, "Reset everything");
  await seedNewProjectDefaults(page);
  await expect.poll(() => savedDefaults(page)).not.toBeNull();
  await tab(page, "Appearance").click();
  await page.getByLabel("Reveal sidebar on hover").uncheck();
  await tab(page, "General").click();
  // The project is named "Reset everything" too, so the button is reached through its own group.
  await page.getByRole("region", { name: "Reset" }).getByRole("button", { name: "Reset everything", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Reset everything to defaults?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Reset everything", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Every setting is back to its default" })).toBeVisible();
  await tab(page, "Appearance").click();
  await expect(page.getByLabel("Reveal sidebar on hover")).toBeChecked();
  expect(await savedDefaults(page)).toBeNull();
});

test("the Reset group holds exactly one button, named Reset everything", async ({ page }) => {
  await openSettings(page, "One reset button");
  const settings = page.getByRole("dialog", { name: "Settings" });
  const reset = settings.locator(".settings-section").filter({ has: page.getByRole("heading", { name: "Reset", exact: true }) });
  await expect(reset.locator(".settings-actions button")).toHaveCount(1);
  await expect(reset.getByRole("button", { name: "Reset everything", exact: true })).toBeVisible();
});

test("cancelling the confirm changes nothing", async ({ page }) => {
  await openSettings(page, "Reset cancelled");
  await seedNewProjectDefaults(page);
  await tab(page, "Appearance").click();
  await page.getByLabel("Reveal sidebar on hover").uncheck();
  await tab(page, "General").click();
  await page.getByRole("button", { name: "Reset everything", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Reset everything to defaults?" });
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Every setting is back to its default")).toHaveCount(0);
  await tab(page, "Appearance").click();
  await expect(page.getByLabel("Reveal sidebar on hover")).not.toBeChecked();
  expect(await savedDefaults(page)).not.toBeNull();
});

test("Reset everything keeps the ignored words and phrases", async ({ page }) => {
  await openSettings(page, "Prose ignore kept");
  await page.evaluate(
    ([key]) => {
      const map = JSON.parse(localStorage.getItem(key) ?? "{}");
      map["prose.ignore"] = ["kept phrase"];
      localStorage.setItem(key, JSON.stringify(map));
    },
    [SETTINGS_KEY],
  );
  const ignored = () =>
    page.evaluate(([key]) => JSON.parse(localStorage.getItem(key) ?? "{}")["prose.ignore"] ?? null, [SETTINGS_KEY]);
  await expect.poll(ignored).toEqual(["kept phrase"]);
  await tab(page, "General").click();
  await page.getByRole("button", { name: "Reset everything", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Reset everything to defaults?" });
  await expect(dialog).toContainText("ignored words and phrases are kept");
  await dialog.getByRole("button", { name: "Reset everything", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Every setting is back to its default" })).toBeVisible();
  expect(await ignored()).toEqual(["kept phrase"]);
});

test("Reset everything reaches the hidden values too", async ({ page }) => {
  await openSettings(page, "Reset scope");
  await page.evaluate(() => localStorage.setItem("personal-word.splitRatio", "0.7"));
  await tab(page, "Appearance").click();
  await page.getByLabel("Reveal sidebar on hover").uncheck();
  await tab(page, "General").click();
  await page.getByRole("button", { name: "Reset everything", exact: true }).click();
  await page.getByRole("dialog", { name: "Reset everything to defaults?" }).getByRole("button", { name: "Reset everything", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Every setting is back to its default" })).toBeVisible();
  await tab(page, "Appearance").click();
  await expect(page.getByLabel("Reveal sidebar on hover")).toBeChecked();
  expect(await page.evaluate(() => Number(localStorage.getItem("personal-word.splitRatio")))).toBe(0.5);
});

const sidebarWidth = (page: Page) => page.locator("aside.sidebar").evaluate((el) => el.getBoundingClientRect().width);
const storedSidebar = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("folio.workspace.sidebar") ?? "{}"));

test("Reset everything puts the sidebar width and pin back on screen at once, and Undo restores them", async ({ page }) => {
  await create(page, "Sidebar reset");
  await page.evaluate(() => localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ width: 340, pinned: true, hover: true, floating: false })));
  await page.reload();
  await page.getByRole("button", { name: /Sidebar reset/ }).first().click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  expect(Math.round(await sidebarWidth(page))).toBeGreaterThanOrEqual(340);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Reset everything", exact: true }).click();
  await page.getByRole("dialog", { name: "Reset everything to defaults?" }).getByRole("button", { name: "Reset everything", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Every setting is back to its default" })).toBeVisible();
  await expect.poll(async () => Math.round(await sidebarWidth(page))).toBeLessThanOrEqual(272);
  expect((await storedSidebar(page)).width).toBe(270);
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => Math.round(await sidebarWidth(page))).toBeGreaterThanOrEqual(340);
  expect((await storedSidebar(page)).width).toBe(340);
});

test("Reset everything puts a changed shortcut back, and Undo restores it", async ({ page }) => {
  await openSettings(page, "Shortcut reset");
  await tab(page, "Shortcuts").click();
  const shortcuts = page.getByRole("region", { name: "Shortcuts" });
  await shortcuts.getByLabel("Filter shortcuts").fill("Bold");
  const row = shortcuts.locator('[data-shortcut="bold"]');
  const chord = row.locator(".shortcut-chord");
  const before = await chord.textContent();
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Meta+Shift+g");
  await expect(chord).toHaveText("⇧⌘G");
  await tab(page, "General").click();
  await page.getByRole("button", { name: "Reset everything", exact: true }).click();
  await page.getByRole("dialog", { name: "Reset everything to defaults?" }).getByRole("button", { name: "Reset everything", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Every setting is back to its default" })).toBeVisible();
  await tab(page, "Shortcuts").click();
  await shortcuts.getByLabel("Filter shortcuts").fill("Bold");
  await expect(chord).toHaveText(before ?? "");
  await tab(page, "General").click();
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Undo", exact: true }).click();
  await tab(page, "Shortcuts").click();
  await shortcuts.getByLabel("Filter shortcuts").fill("Bold");
  await expect(chord).toHaveText("⇧⌘G");
});

test("Goals rows show This project and a Reset that clears the value", async ({ page }) => {
  await openSettings(page, "Goals marks");
  await tab(page, "Goals").click();
  const row = page.locator(".settings-field").filter({ hasText: "Total word goal" });
  await expect(row.locator(".settings-reach")).toHaveText("This project");
  const reset = row.locator("button.settings-reset");
  await expect(reset).toBeDisabled();
  await page.getByLabel("Total word goal").fill("500");
  await page.getByLabel("Total word goal").press("Enter");
  await expect(reset).toBeEnabled();
  await row.hover();
  await reset.click();
  await expect(page.getByLabel("Total word goal")).toHaveValue("");
  for (const name of ["Daily word goal", "Goal scope", "Deadline"])
    await expect(page.locator(".settings-field").filter({ hasText: name }).locator(".settings-reach")).toHaveText("This project");
});

test("the template file and the one Templates list are on General", async ({ page }) => {
  await openSettings(page, "One heading");
  await expect(page.locator('[data-setting="template.file"]')).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Templates", exact: true })).toHaveCount(1);
});

test("a row that holds only file buttons shows no mark and no Reset", async ({ page }) => {
  await openSettings(page, "Buttons only");
  for (const [tabName, id] of [["General", "setup.file"], ["General", "template.file"], ["Appearance", "look.file"]] as const) {
    await tab(page, tabName).click();
    await expect(page.locator(`[data-setting="${id}"]`)).toBeAttached();
    await expect(page.locator(`[data-setting="${id}"] .settings-reach`)).toHaveCount(0);
    await expect(page.locator(`[data-setting="${id}"] button.settings-reset`)).toHaveCount(0);
  }
});

test("the tab line starts and ends where the content's lines do", async ({ page }) => {
  await openSettings(page, "Tab line");
  await tab(page, "Appearance").click();
  const edges = await page.evaluate(() => {
    const strip = document.querySelector(".settings-nav")!.getBoundingClientRect();
    const section = document.querySelector(".settings-panel .settings-section")!.getBoundingClientRect();
    return { stripLeft: strip.left, stripRight: strip.right, sectionLeft: section.left, sectionRight: section.right };
  });
  expect(Math.abs(edges.stripLeft - edges.sectionLeft)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(edges.stripRight - edges.sectionRight)).toBeLessThanOrEqual(0.5);
});
