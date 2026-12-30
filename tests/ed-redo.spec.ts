import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { editorCaughtUp } from "./editor-sync";
import { chooseSetup, closeDocumentSetup, openDocumentSetup, setupRow } from "./helpers/documentSetup";
import { deleteFromSidebar, editorOf, redoKey, row, setup, titles, undoKey } from "./helpers/sidebarUndo";
import { pressAppUndo } from "./helpers/tab";
import { storedProjects } from "./helpers/sectionScroll";
import { insertFootnote } from "./helpers/research";

// ED-9: Shift+Cmd+Z and the toolbar Redo redo a project change, and Cmd+Z works from a sidebar row.
const rowButton = (page: Page, title: string) => row(page, title).locator(".entry-main");

test("(c) a letter typed in the editor stays when a sidebar delete is undone from another row", async ({ page }) => {
  const editor = await setup(page, "Redo checks");
  await rowButton(page, "Opening").click();
  await expect(editor).toContainText("Opening words.");
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.type("x");
  await expect(editor).toContainText("Opening words.x");
  await deleteFromSidebar(page, "Cee");
  await rowButton(page, "Bee").click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(titles(page)).toHaveText(["Opening", "Bee", "Cee"]);
  await rowButton(page, "Opening").click();
  await expect(editor).toContainText("Opening words.x");
});

test("(d) Cmd+Z from a sidebar row takes back a Replace all after the bar is closed with its X", async ({ page }) => {
  await create(page, "Redo checks");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("The cat sat. The cat ran.");
  await expect(editor).toContainText("The cat sat. The cat ran.");
  await page.keyboard.press("ControlOrMeta+Alt+f");
  await page.getByRole("textbox", { name: "Find", exact: true }).fill("cat");
  await page.getByRole("textbox", { name: "Replace with" }).fill("dog");
  await page.getByRole("button", { name: "Replace all" }).click();
  await expect(editor).toContainText("The dog sat. The dog ran.");
  await page.getByRole("button", { name: "Close find", exact: true }).click();
  await expect(page.locator(".find-bar")).toHaveCount(0);
  // Focus on the open section's own row: the editor is not remounted, so its history survives.
  await rowButton(page, "Opening").focus();
  await expect(rowButton(page, "Opening")).toBeFocused();
  await pressAppUndo(page);
  await expect(editor).toContainText("The cat sat. The cat ran.");
});

// ED-10: redo is proved for every kind of project change. Shape: change, Cmd+Z, Shift+Cmd+Z, Cmd+Z.
const saved = async (page: Page): Promise<any> => (await storedProjects(page)).find((p) => p.title === "Redo checks");

/** change -> Cmd+Z -> Shift+Cmd+Z -> Cmd+Z, reading one value with `read` after each step. */
async function cycle(page: Page, change: () => Promise<void>, read: () => Promise<unknown>) {
  const original = await read();
  await change();
  await expect.poll(read).not.toEqual(original);
  const changed = await read();
  await undoKey(page);
  await expect.poll(read).toEqual(original);
  await redoKey(page);
  await expect.poll(read).toEqual(changed);
  await undoKey(page);
  await expect.poll(read).toEqual(original);
}

const cssOf = (page: Page, prop: string) => () => page.locator(".editor-paper").evaluate((el, p) => getComputedStyle(el).getPropertyValue(p).trim(), prop);

test.describe("ED-10 redo for every kind of project change", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("(a) duplicate a section from its row menu", async ({ page }) => {
    await setup(page, "Redo checks");
    await cycle(
      page,
      async () => {
        await row(page, "Bee").click({ button: "right" });
        await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
      },
      async () => titles(page).allTextContents(),
    );
  });

  test("(b) a ruler margin drag", async ({ page }) => {
    await create(page, "Redo checks");
    await openDocumentSetup(page, "writing-view");
    await setupRow(page, "rulerTop").getByRole("checkbox").check();
    await closeDocumentSetup(page);
    const left = page.getByRole("slider", { name: "Adjust left page margin" });
    await expect(left).toBeVisible();
    await cycle(
      page,
      async () => {
        const box = (await left.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 + 24, box.y + box.height / 2);
        await page.mouse.up();
      },
      () => left.getAttribute("aria-valuenow"),
    );
  });

  test("(c) a margin changed in Document setup", async ({ page }) => {
    await create(page, "Redo checks");
    await cycle(
      page,
      async () => {
        await openDocumentSetup(page, "paper");
        await chooseSetup(page, "margins", "2 in");
        await closeDocumentSetup(page);
      },
      cssOf(page, "--page-margin-left"),
    );
  });

  test("(e) deleting a text-only footnote from the Research panel", async ({ page }) => {
    await create(page, "Redo checks");
    const editor = editorOf(page);
    await editor.fill("Evidence here.");
    await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
    await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
    await insertFootnote(page);
    await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
    await cycle(
      page,
      async () => {
        await page.getByRole("button", { name: "Delete footnote", exact: true }).click();
      },
      async () => editor.locator("[data-footnote-id]").count(),
    );
  });

  test("(f) Replace in project, Cmd+Z, Shift+Cmd+Z puts the replacement back", async ({ page }) => {
    await create(page, "Redo checks");
    const editor = editorOf(page);
    await editor.fill("The cat sat. The cat ran.");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
    await page.getByRole("textbox", { name: "Search project" }).fill("cat");
    await page.locator(".find-hits").getByRole("button", { name: "Replace in project..." }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Replace with").fill("dog");
    await dialog.getByRole("button", { name: "Replace all" }).click();
    await expect(editor).toContainText("The dog sat. The dog ran.");
    await undoKey(page);
    await expect(editor).toContainText("The cat sat. The cat ran.");
    await redoKey(page);
    await expect(editor).toContainText("The dog sat. The dog ran.");
    await undoKey(page);
    await expect(editor).toContainText("The cat sat. The cat ran.");
  });

  test("(g) a letter typed after Cmd+Z ends redo and nothing changes", async ({ page }) => {
    const editor = await setup(page, "Redo checks");
    await deleteFromSidebar(page, "Cee");
    await undoKey(page);
    await expect(titles(page)).toHaveText(["Opening", "Bee", "Cee"]);
    await rowButton(page, "Opening").click();
    // Focus, click, and type only once the editor has read the click's caret (CI-3s1); End is a scroll on a Mac.
    await editor.focus();
    await editorCaughtUp(editor);
    await editor.click();
    await page.keyboard.press("End");
    await editorCaughtUp(editor);
    await page.keyboard.type("x");
    await expect(editor).toContainText("Opening words.x");
    await expect(page.locator('button.toolbar-icon[aria-label="Redo"]')).toBeDisabled();
    await redoKey(page);
    await expect(titles(page)).toHaveText(["Opening", "Bee", "Cee"]);
    await expect(editor).toContainText("Opening words.x");
  });

  test("(h) the toolbar Redo is enabled after a project undo and a click redoes", async ({ page }) => {
    await setup(page, "Redo checks");
    const redo = page.locator('button.toolbar-icon[aria-label="Redo"]');
    await row(page, "Bee").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
    await expect(titles(page)).toHaveText(["Opening", "Bee", "Bee copy", "Cee"]);
    await page.locator('button.toolbar-icon[aria-label="Undo"]').click();
    await expect(titles(page)).toHaveText(["Opening", "Bee", "Cee"]);
    await expect(redo).toBeEnabled();
    await redo.click();
    await expect(titles(page)).toHaveText(["Opening", "Bee", "Bee copy", "Cee"]);
  });

  test("(i) Shift+Cmd+Z redoes with focus on a sidebar row, a toolbar button and the editor", async ({ page }) => {
    await setup(page, "Redo checks");
    await deleteFromSidebar(page, "Cee");
    const focusers = [
      () => rowButton(page, "Bee").focus(),
      () => page.locator('button.toolbar-icon[aria-label="Redo"]').focus(),
      () => editorOf(page).focus(),
    ];
    for (const focus of focusers) {
      await page.locator('button.toolbar-icon[aria-label="Undo"]').click();
      await expect(titles(page)).toHaveText(["Opening", "Bee", "Cee"]);
      await focus();
      await page.keyboard.press("ControlOrMeta+Shift+z");
      await expect(titles(page)).toHaveText(["Opening", "Bee"]);
    }
  });

  test("(j) saved revisions rise through delete, undo and redo, and the last save is the redone project", async ({ page }) => {
    await setup(page, "Redo checks");
    const revision = async () => (await saved(page)).revision as number;
    // The project without its revision and timestamps, to compare what was saved.
    const body = async () => {
      const { revision: _r, updatedAt: _u, ...rest } = (await saved(page)) as Record<string, unknown>;
      return JSON.stringify(rest);
    };
    const r0 = await revision();
    await deleteFromSidebar(page, "Cee");
    await expect.poll(revision).toBeGreaterThan(r0);
    await expect.poll(async () => (await saved(page)).entries.map((e: { title: string }) => e.title)).not.toContain("Cee");
    const r1 = await revision();
    const deleted = await body();
    await undoKey(page);
    await expect.poll(revision).toBeGreaterThan(r1);
    await expect.poll(body).not.toBe(deleted);
    const r2 = await revision();
    await redoKey(page);
    await expect.poll(revision).toBeGreaterThan(r2);
    await page.waitForTimeout(1500);
    expect(await body()).toBe(deleted);
  });
});
