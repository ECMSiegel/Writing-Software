import { test, expect, type Locator, type Page } from "@playwright/test";
import { closeSettings, openSettings } from "./helpers/settings";
import { create } from "./pages-helpers";

// Card B7: a project setting, a goal, a Bibliography choice and a sidebar tick are each a step of undo.

const PRE = "folio.preview.project.";
const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });

/** One part of the saved project (the tests make one project each). */
const stored = (page: Page, key: string) =>
  page.evaluate(([prefix, key]) => {
    const at = Object.keys(localStorage).find((k) => k.startsWith(prefix))!;
    return JSON.parse(localStorage.getItem(at)!)[key] ?? {};
  }, [PRE, key] as const);

/** Cmd+Z from the page, as a writer with no dialog open. */
async function undo(page: Page) {
  await editorOf(page).click();
  await page.keyboard.press("ControlOrMeta+z");
}
/** Longer than the second within which two changes of one thing are one step. */
const nextStep = (page: Page) => page.waitForTimeout(1300);

async function pick(page: Page, within: Locator, label: string, option: string) {
  await within.getByRole("button", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

test("Paragraph look: Cmd+Z takes a change back, and one Cmd+Z takes back its Reset", async ({ page }) => {
  await create(page, "Undo a setting");
  let dialog = await openSettings(page, "Writing");
  await pick(page, dialog, "Paragraph look", "First-line indent");
  await closeSettings(page);
  await expect.poll(() => stored(page, "documentSettings")).toMatchObject({ paragraphLook: "indent" });
  await undo(page);
  await expect.poll(async () => (await stored(page, "documentSettings")).paragraphLook).toBeUndefined();
  dialog = await openSettings(page, "Writing");
  await expect(dialog.getByRole("button", { name: "Paragraph look", exact: true })).toContainText("As today");

  await pick(page, dialog, "Paragraph look", "Space between paragraphs");
  await nextStep(page);
  const row = dialog.locator('[data-setting="page.paragraphLook"]');
  await row.hover();
  await row.getByRole("button", { name: "Reset", exact: true }).click();
  await closeSettings(page);
  await expect.poll(async () => (await stored(page, "documentSettings")).paragraphLook).toBeUndefined();
  await undo(page);
  await expect.poll(async () => (await stored(page, "documentSettings")).paragraphLook).toBe("space");
});

test("a goal and the goal scope: each Cmd+Z takes one back", async ({ page }) => {
  await create(page, "Undo a goal");
  const dialog = await openSettings(page, "Goals");
  await dialog.getByRole("spinbutton", { name: "Daily word goal" }).pressSequentially("500");
  await nextStep(page);
  await pick(page, dialog, "Goal scope", "Manuscript and fragments");
  await closeSettings(page);
  await expect.poll(() => stored(page, "goals")).toEqual({ dailyWords: 500, scope: "manuscript-and-fragments" });
  await undo(page);
  await expect.poll(() => stored(page, "goals")).toEqual({ dailyWords: 500 });
  await undo(page);
  await expect.poll(() => stored(page, "goals")).toEqual({});
});

test("a Bibliography choice: Cmd+Z takes it back", async ({ page }) => {
  await create(page, "Undo bibliography");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.evaluate((prefix) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith(prefix))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.research = { sources: [{ id: "s1", kind: "book", title: "Lamps", authors: ["Marguerite Halloway"], publisher: "Harbor", year: "1984" }], notes: [], footnotes: [] };
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("folio.lastProject", p.id);
    localStorage.setItem("personal-word.restoreTabs", "true");
  }, PRE);
  await page.reload();
  await page.getByRole("complementary", { name: "Project sidebar" }).getByRole("button", { name: "Bibliography", exact: true }).click();
  const all = page.getByRole("checkbox", { name: "Include uncited sources" });
  await all.check();
  await expect.poll(() => stored(page, "documentSettings")).toMatchObject({ bibliographyScope: "all" });
  await page.keyboard.press("ControlOrMeta+z");
  await expect(all).not.toBeChecked();
  await expect.poll(async () => (await stored(page, "documentSettings")).bibliographyScope).toBeUndefined();
});

test("unticking a sidebar row: Cmd+Z brings the row back", async ({ page }) => {
  await create(page, "Undo a row");
  const comments = page.locator('.sidebar-bottom-groups > [data-group="comments"]');
  const dialog = await openSettings(page, "Appearance");
  await dialog.getByRole("checkbox", { name: "Show Comments" }).uncheck();
  await closeSettings(page);
  await expect(comments).toHaveCount(0);
  await undo(page);
  await expect(comments).toHaveCount(1);
});

test("zoom, a setting for the whole app and a field left as it was are no steps: Cmd+Z takes the paper size back", async ({ page }) => {
  await create(page, "Undo past the view");
  const bar = page.getByRole("toolbar", { name: "Formatting" });
  const direct = bar.getByRole("button", { name: "Page setup", exact: true });
  if (await direct.isVisible()) await direct.click();
  else {
    await bar.getByRole("button", { name: "More formatting", exact: true }).click();
    await page.getByRole("button", { name: "Page setup", exact: true }).last().click();
  }
  await pick(page, page.getByRole("dialog", { name: "Page setup" }), "Paper size", "A4");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await stored(page, "pageLayout")).paper).toBe("a4");
  await pick(page, bar, "Editor zoom", "125%");

  const dialog = await openSettings(page, "Appearance");
  await dialog.getByRole("checkbox", { name: "Tint the current paragraph" }).check();
  await dialog.getByRole("tab", { name: "Writing", exact: true }).click();
  const words = dialog.getByRole("textbox", { name: "Ignored in this project" });
  if (!(await words.isVisible())) await dialog.getByRole("heading", { name: "Prose check", exact: true }).getByRole("button").click();
  await words.focus();
  await words.blur();
  await closeSettings(page);

  await undo(page);
  await expect.poll(async () => (await stored(page, "pageLayout")).paper).toBe("letter");
  expect((await stored(page, "pageLayout")).zoom).toBe(125);
  await openSettings(page, "Appearance");
  await expect(page.getByRole("checkbox", { name: "Tint the current paragraph" })).toBeChecked();
});
