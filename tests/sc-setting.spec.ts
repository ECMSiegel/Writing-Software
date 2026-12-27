import { test, expect, type Page } from "@playwright/test";
import { seedSections, storedProjects } from "./helpers/sectionScroll";
import { closeSettings, openSettings } from "./helpers/settings";
import { editorCaughtUp } from "./editor-sync";
import { closeDocumentSetup, openDocumentSetup, setupRow } from "./helpers/documentSetup";

// SC-4, SC-18: "Scroll through sections" is declared, kept in the project, and has its row in Document setup >
// Writing view. Only a stored `true` turns it on.
test.skip(process.env.VITE_SC_DISABLED === "1", "a build with VITE_SC_DISABLED=1 has no row (tests/sc-disabled.spec.ts)");
const KEY = "writing.scrollThroughSections";

async function setScroll(page: Page, on: boolean) {
  await openDocumentSetup(page, "writing-view");
  await setupRow(page, "scrollThroughSections").getByRole("checkbox").setChecked(on);
  await closeDocumentSetup(page);
}

test("Document setup: ticking the row stores true in this project only and the scroll appears; unticking returns the ordinary writer; Settings search points there", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await seedSections(page, { count: 3 });
  const [first] = await storedProjects(page);
  // A second project, open now: the tick must reach it and not the first.
  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Second project");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect.poll(async () => (await storedProjects(page)).length).toBe(2);
  const second = (await storedProjects(page)).find((p) => p.id !== first.id)!;
  await expect(page.locator(".section-scroll")).toHaveCount(0);

  await openDocumentSetup(page, "writing-view");
  await expect(setupRow(page, "scrollThroughSections").getByRole("checkbox")).not.toBeChecked();
  await closeDocumentSetup(page);

  await setScroll(page, true);
  await expect.poll(async () => (await storedProjects(page)).find((p) => p.id === second.id)!.settings?.[KEY]).toBe(true);
  expect((await storedProjects(page)).find((p) => p.id === first.id)!.settings?.[KEY]).not.toBe(true);
  await expect(page.locator(".section-scroll")).toHaveCount(1); // the scroll appears

  const dialog = await openSettings(page, "Writing"); // no row of its own there: search points to the panel
  await dialog.getByRole("searchbox", { name: "Search settings" }).fill("scroll");
  const results = dialog.getByRole("region", { name: "Search results" });
  await expect(results.getByRole("button", { name: "Scroll through sections -- in Document setup", exact: true })).toBeVisible();
  await expect(dialog.locator(`[data-setting="${KEY}"]`)).toHaveCount(0);
  await closeSettings(page);

  await openDocumentSetup(page, "writing-view"); // reopening shows it ticked
  await expect(setupRow(page, "scrollThroughSections").getByRole("checkbox")).toBeChecked();
  await closeDocumentSetup(page);
  await setScroll(page, false);
  await expect.poll(async () => (await storedProjects(page)).find((p) => p.id === second.id)!.settings?.[KEY]).toBe(false);
  await expect(page.locator(".section-scroll")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible(); // today's writer
});

test("a stored true survives a reload and an edit elsewhere in the project", async ({ page }) => {
  await seedSections(page, { count: 3, scroll: true });
  const [seeded] = await storedProjects(page);
  expect(seeded.settings?.[KEY]).toBe(true);

  await page.reload();
  // A stored `true` draws the scrolling view, where each section's editor carries its title.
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
});
