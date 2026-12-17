import { test, expect, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";
import { openSettings } from "./helpers/settings";
import { editorCaughtUp } from "./editor-sync";

// SC-4: "Scroll through sections" is declared, kept in the project, and has no row and no search hit
// until SC-18 (SD15). Only a stored `true` turns it on; a writer has no way to store one yet.
const KEY = "writing.scrollThroughSections";

type Stored = { id: string; title: string; settings?: Record<string, unknown> };
const storedProjects = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith("folio.preview.project."))
      .map((k) => JSON.parse(localStorage.getItem(k)!) as Stored),
  );

test("Settings > Writing shows no Scroll through sections row, and search does not find it", async ({ page }) => {
  await seedSections(page, { count: 3, scroll: true });
  const dialog = await openSettings(page, "Writing");
  const panel = dialog.getByRole("tabpanel");
  await expect(panel.getByRole("heading", { name: "This document", exact: true })).toBeVisible(); // the tab has drawn
  await expect(panel.locator(`[data-setting="${KEY}"]`)).toHaveCount(0);
  await expect(panel).not.toContainText("Scroll through sections");
  await expect(panel.getByRole("heading", { name: "Page", exact: true })).toHaveCount(0); // no group heading drawn for it
  await dialog.getByRole("searchbox", { name: "Search settings" }).fill("scroll");
  const results = dialog.getByRole("region", { name: "Search results" });
  await expect(results).toBeVisible();
  await expect(results.locator(`[data-setting="${KEY}"]`)).toHaveCount(0);
  await expect(results).not.toContainText("Scroll through sections");
  await dialog.getByRole("searchbox", { name: "Search settings" }).fill("all sections");
  await expect(results).toContainText("No settings match.");
});

test("a stored true survives a reload and an edit elsewhere in the project; a second project is unaffected", async ({ page }) => {
  await seedSections(page, { count: 3, scroll: true });
  const [seeded] = await storedProjects(page);
  expect(seeded.settings?.[KEY]).toBe(true);

  await page.reload();
  // Since SC-7 a stored `true` draws the scrolling view, where each section's editor carries its title.
  const editor = page.getByRole("textbox", { name: "Writing editor, Section 1", exact: true });
  await expect(editor).toBeVisible();
  await editor.click();
  await editorCaughtUp(editor);
  await page.keyboard.type("Edited ");
  // Wait for the edit itself to be saved, then check the value is still there.
  await expect
    .poll(async () => JSON.stringify((await storedProjects(page)).find((p) => p.id === seeded.id)))
    .toContain("Edited ");
  const after = (await storedProjects(page)).find((p) => p.id === seeded.id)!;
  expect(after.settings?.[KEY]).toBe(true);

  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Second project");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect.poll(async () => (await storedProjects(page)).length).toBe(2);
  const all = await storedProjects(page);
  const second = all.find((p) => p.id !== seeded.id)!;
  expect(second.settings?.[KEY]).toBeUndefined();
  expect(all.find((p) => p.id === seeded.id)!.settings?.[KEY]).toBe(true);
});
