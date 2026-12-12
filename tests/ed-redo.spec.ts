import { test, expect, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";

// ED-9: Shift+Cmd+Z and the toolbar Redo redo a project change, and Cmd+Z works from a sidebar row.
async function createProject(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Redo checks");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}
async function addSection(page: Page, title: string, text: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("textbox", { name: "Writing editor" }).fill(text);
}
const row = (page: Page, title: string) =>
  page.locator('.sidebar-groups [data-group="manuscript"] .entry-row').filter({ hasText: title });
const rowButton = (page: Page, title: string) => row(page, title).locator(".entry-main");
const titles = (page: Page) => page.locator('.sidebar-groups [data-group="manuscript"] .entry-row .entry-main > span');

async function setup(page: Page) {
  await createProject(page);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Opening words.");
  await addSection(page, "Bee", "Bee words.");
  await addSection(page, "Cee", "Cee words.");
  await expect(titles(page)).toHaveText(["Opening", "Bee", "Cee"]);
  return editor;
}
async function deleteFromSidebar(page: Page, title: string) {
  await row(page, title).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  const confirm = page.getByRole("dialog").getByRole("button", { name: /^Delete/ });
  if (await confirm.count()) await confirm.first().click();
  await expect(titles(page)).not.toContainText([title]);
}

test("(a) Cmd+Z, Shift+Cmd+Z and Cmd+Z again after a sidebar delete, focus on a sidebar row", async ({ page }) => {
  await setup(page);
  await deleteFromSidebar(page, "Cee");
  await rowButton(page, "Bee").focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(titles(page)).toHaveText(["Opening", "Bee", "Cee"]);
  await rowButton(page, "Bee").focus();
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(titles(page)).toHaveText(["Opening", "Bee"]);
  await rowButton(page, "Bee").focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(titles(page)).toHaveText(["Opening", "Bee", "Cee"]);
});

test("(b) the toolbar Redo is enabled after a project undo and redoes the delete", async ({ page }) => {
  await setup(page);
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  await deleteFromSidebar(page, "Cee");
  await expect(redo).toBeDisabled();
  await page.locator('button.toolbar-icon[aria-label="Undo"]').click();
  await expect(titles(page)).toHaveText(["Opening", "Bee", "Cee"]);
  await expect(redo).toBeEnabled();
  await redo.click();
  await expect(titles(page)).toHaveText(["Opening", "Bee"]);
  await expect(redo).toBeDisabled();
});

test("(c) a letter typed in the editor stays when a sidebar delete is undone from another row", async ({ page }) => {
  const editor = await setup(page);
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
  await createProject(page);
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
  // A made-up key event, not page.keyboard: on a Mac Playwright also fires the browser's own Undo
  // command with a real Cmd+Z, which would undo the replacement without the app's handler.
  await page.evaluate(() => {
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "z", code: "KeyZ", metaKey: true, bubbles: true, cancelable: true }));
  });
  await expect(editor).toContainText("The cat sat. The cat ran.");
});

// ED-10: redo is proved for every kind of project change. Shape: change, Cmd+Z, Shift+Cmd+Z, Cmd+Z.
const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor" });
const undoKey = async (page: Page) => {
  await editorOf(page).click();
  await page.keyboard.press("ControlOrMeta+z");
};
const redoKey = async (page: Page) => {
  await editorOf(page).click();
  await page.keyboard.press("ControlOrMeta+Shift+z");
};
const saved = (page: Page) =>
  page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith("folio.preview.project.")) continue;
      const p = JSON.parse(localStorage.getItem(key)!);
      if (p.title === "Redo checks") return p;
    }
    return null;
  });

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

async function openSetup(page: Page) {
  const bar = page.getByRole("toolbar", { name: "Formatting" });
  const direct = bar.getByRole("button", { name: "Page setup", exact: true });
  if (await direct.isVisible().catch(() => false)) await direct.click();
  else {
    await bar.getByRole("button", { name: "More formatting", exact: true }).click();
    await page.getByRole("button", { name: "Page setup", exact: true }).last().click();
  }
  const dialog = page.getByRole("dialog", { name: "Page setup" });
  await expect(dialog).toBeVisible();
  return dialog;
}
const cssOf = (page: Page, prop: string) => () => page.locator(".editor-paper").evaluate((el, p) => getComputedStyle(el).getPropertyValue(p).trim(), prop);

test.describe("ED-10 redo for every kind of project change", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("(a) duplicate a section from its row menu", async ({ page }) => {
    await setup(page);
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
    await createProject(page);
    const toggle = page.getByRole("button", { name: "Ruler", exact: true });
    if (!(await toggle.isVisible())) {
      const more = page.getByRole("button", { name: "More formatting", exact: true });
      if (await more.isVisible()) await more.click();
      await page.getByRole("button", { name: "Page setup", exact: true }).click();
    }
    if ((await toggle.getAttribute("aria-pressed")) !== "true") await toggle.click();
    await page.keyboard.press("Escape");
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

  test("(c) a margin changed in the Page setup rows", async ({ page }) => {
    await createProject(page);
    await cycle(
      page,
      async () => {
        const dialog = await openSetup(page);
        await dialog.getByLabel("left page margin in inches").fill("2");
        await page.keyboard.press("Escape");
      },
      cssOf(page, "--page-margin-left"),
    );
  });

  test("(d) the paper size in Page setup", async ({ page }) => {
    await createProject(page);
    await cycle(
      page,
      async () => {
        const dialog = await openSetup(page);
        await dialog.getByRole("button", { name: "Paper size" }).click();
        await page.getByRole("option", { name: "Legal", exact: true }).click();
        await page.keyboard.press("Escape");
      },
      cssOf(page, "--page-height"),
    );
  });

  test("(e) deleting a text-only footnote from the Research panel", async ({ page }) => {
    await createProject(page);
    const editor = editorOf(page);
    await editor.fill("Evidence here.");
    await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
    await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
    await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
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
    await createProject(page);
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
    const editor = await setup(page);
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
    await setup(page);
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
    await setup(page);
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
    await setup(page);
    const revision = async () => (await saved(page)).revision as number;
    // The project without its revision and timestamps, to compare what was saved.
    const body = async () => {
      const { revision: _r, updatedAt: _u, ...rest } = (await saved(page)) as Record<string, unknown>;
      return JSON.stringify(rest);
    };
    const r0 = await revision();
    await deleteFromSidebar(page, "Cee");
    await expect.poll(revision).toBeGreaterThan(r0);
    await page.waitForTimeout(1500);
    const r1 = await revision();
    const deleted = await body();
    await undoKey(page);
    await expect.poll(revision).toBeGreaterThan(r1);
    await page.waitForTimeout(1500);
    const r2 = await revision();
    expect(await body()).not.toBe(deleted);
    await redoKey(page);
    await expect.poll(revision).toBeGreaterThan(r2);
    await page.waitForTimeout(1500);
    expect(await body()).toBe(deleted);
  });
});
