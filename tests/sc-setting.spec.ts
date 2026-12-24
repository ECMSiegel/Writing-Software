import { test, expect, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";
import { closeSettings, openSettings } from "./helpers/settings";
import { editorCaughtUp } from "./editor-sync";
import { closeDocumentSetup, openDocumentSetup, setupRow } from "./helpers/documentSetup";

// SC-4, SC-18: "Scroll through sections" is declared, kept in the project, and has its row in Document setup >
// Writing view (F10; before that on Settings > Writing > Page). Only a stored `true` turns it on.
test.skip(process.env.VITE_SC_DISABLED === "1", "a build with VITE_SC_DISABLED=1 has no row (tests/sc-disabled.spec.ts)");
const KEY = "writing.scrollThroughSections";

type Stored = { id: string; title: string; settings?: Record<string, unknown> };
const storedProjects = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith("folio.preview.project."))
      .map((k) => JSON.parse(localStorage.getItem(k)!) as Stored),
  );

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

// T1078 finding 2 (SD10, card step 6, R6): unticking the row returns the ordinary writer at the caret, not at the start of
// the caret's section. Section 25 runs to several sheets; the caret is at its end, far below its top.
test("unticking the row returns the ordinary writer at the caret, at the end of a far section, in view", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  const words = (k: number) => Array.from({ length: 120 }, (_, i) => `t${k}w${i}`).join(" ");
  await seedSections(page, {
    count: 30, scroll: true,
    blocks: (i) => (i === 24 ? Array.from({ length: 8 }, (_, k) => ({ type: "paragraph", content: [{ type: "text", text: words(k) }] }))
      : [{ type: "paragraph", content: [{ type: "text", text: `Section ${i + 1} body text.` }] }]),
  });
  await page.locator('.sidebar-group[data-group="manuscript"] .entry-row .entry-main').filter({ hasText: /^Section 25$/ }).click();
  const body = page.getByRole("textbox", { name: "Writing editor, Section 25", exact: true });
  await expect(body).toBeFocused();
  await editorCaughtUp(body);
  await body.evaluate((el: any) => el.editor.commands.setTextSelection(el.editor.state.doc.content.size - 1));
  await editorCaughtUp(body);

  await setScroll(page, false);
  await expect(page.locator(".section-scroll")).toHaveCount(0);
  const ordinary = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await expect(ordinary).toContainText("t7w119");
  await expect.poll(() => ordinary.evaluate((el: any) => {
    const { state } = el.editor;
    return { atEnd: state.selection.empty && state.selection.from === state.doc.content.size - 1, before: state.doc.textBetween(state.selection.from - 6, state.selection.from) };
  }), { message: "the ordinary writer's caret is at the end of Section 25" }).toEqual({ atEnd: true, before: "t7w119" });
  await expect.poll(() => ordinary.evaluate((el: any) => {
    const view = el.editor.view;
    const c = view.coordsAtPos(view.state.selection.head);
    const b = (el.closest(".writer-scroll") as HTMLElement).getBoundingClientRect();
    return c.top >= b.top - 1 && c.bottom <= b.bottom + 1;
  }), { message: "the caret is in view" }).toBe(true);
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
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect.poll(async () => (await storedProjects(page)).length).toBe(2);
  const all = await storedProjects(page);
  const second = all.find((p) => p.id !== seeded.id)!;
  expect(second.settings?.[KEY]).not.toBe(true);
  expect(all.find((p) => p.id === seeded.id)!.settings?.[KEY]).toBe(true);
});
