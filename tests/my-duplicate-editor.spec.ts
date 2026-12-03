import { expect, test, type Page } from "@playwright/test";
import { setPageView } from "./pages-helpers";

// A duplicated project keeps its original's section ids. The editor must still be
// its own per project: switching tabs between the two must never save one
// project's words over the other's (T478, built from the Opus probe P8).

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const rightEditor = (page: Page) => page.getByRole("textbox", { name: "Writing editor, right pane" });
const saved = (page: Page) => expect(page.getByText("Saved", { exact: true })).toBeVisible();
const tab = (page: Page, name: string) =>
  page.locator(".project-tab").filter({ hasText: new RegExp(`^${name}$`) }).locator("button").first();
const row = (page: Page, title: string) =>
  page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });

async function newProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor(page)).toBeVisible();
  await setPageView(page, false);
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const projectRow = (page: Page, title: string) =>
  page.locator(".project-row").filter({ has: page.getByRole("button", { name: title, exact: true }) });

async function duplicateAndOpenCopy(page: Page, title: string) {
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await projectRow(page, title).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
  await projectRow(page, title + " copy").locator("button").first().click();
  await expect(editor(page)).toBeVisible();
}

// The saved text of the project's first section, from the preview store.
const textOf = (page: Page, title: string) =>
  page.evaluate((t) => {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith("folio.preview.project.")) continue;
      const p = JSON.parse(localStorage.getItem(key)!);
      if (p.title !== t) continue;
      const e = p.entries.find((x: { id: string }) => x.id === p.order[0]);
      return JSON.stringify(e.content ?? e.text);
    }
    return null;
  }, title);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
});

test("a project and its duplicate keep their own text after switching tabs and typing", async ({ page }) => {
  await newProject(page, "Alpha");
  await editor(page).click();
  await page.keyboard.type("Alpha base");
  await saved(page);
  await duplicateAndOpenCopy(page, "Alpha");
  await editor(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" COPYEDIT");
  await saved(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await projectRow(page, "Alpha").locator("button").first().click();
  await expect(editor(page)).toContainText("Alpha base");
  await expect(editor(page)).not.toContainText("COPYEDIT");

  for (let round = 0; round < 2; round++) {
    await tab(page, "Alpha copy").click();
    await expect(editor(page)).toContainText("Alpha base COPYEDIT");
    await editor(page).click();
    await page.keyboard.press("End");
    await page.keyboard.type("C");
    await saved(page);
    await tab(page, "Alpha").click();
    await expect(editor(page)).not.toContainText("COPYEDIT");
    await editor(page).click();
    await page.keyboard.press("End");
    await page.keyboard.type("A");
    await saved(page);
  }
  await page.waitForTimeout(1500);

  await page.reload();
  const a = await textOf(page, "Alpha");
  const c = await textOf(page, "Alpha copy");
  expect(a).toContain("Alpha baseAA");
  expect(a).not.toContain("COPYEDIT");
  expect(c).toContain("Alpha base COPYEDITCC");
  expect(c).not.toContain("baseA");
});

test("the same holds with split view on in both projects", async ({ page }) => {
  await newProject(page, "Alpha");
  await addSection(page, "Two");
  await row(page, "Opening").click();
  await editor(page).click();
  await page.keyboard.type("Alpha base");
  await saved(page);
  await duplicateAndOpenCopy(page, "Alpha");
  await row(page, "Opening").click();
  await row(page, "Two").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await editor(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" COPYEDIT");
  await rightEditor(page).click();
  await page.keyboard.type("copy right");
  await saved(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await projectRow(page, "Alpha").locator("button").first().click();
  await row(page, "Opening").click();
  await row(page, "Two").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(editor(page)).not.toContainText("COPYEDIT");

  for (let round = 0; round < 2; round++) {
    await tab(page, "Alpha copy").click();
    await expect(editor(page)).toContainText("COPYEDIT");
    await editor(page).click();
    await page.keyboard.press("End");
    await page.keyboard.type("C");
    await rightEditor(page).click();
    await page.keyboard.type("c");
    await saved(page);
    await tab(page, "Alpha").click();
    await expect(editor(page)).not.toContainText("COPYEDIT");
    await expect(rightEditor(page)).not.toContainText("copy right");
    await editor(page).click();
    await page.keyboard.press("End");
    await page.keyboard.type("A");
    await rightEditor(page).click();
    await page.keyboard.type("a");
    await saved(page);
  }
  await page.waitForTimeout(1500);

  await page.reload();
  const a = await textOf(page, "Alpha");
  const c = await textOf(page, "Alpha copy");
  expect(a).not.toContain("COPYEDIT");
  expect(a).not.toContain("copy right");
  expect(c).toContain("COPYEDITCC");
  expect(c).not.toContain("baseA");
  const both = await page.evaluate(() => {
    const out: Record<string, string> = {};
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith("folio.preview.project.")) continue;
      const p = JSON.parse(localStorage.getItem(key)!);
      out[p.title] = JSON.stringify(p.entries.map((x: { content?: unknown; text?: unknown }) => x.content ?? x.text));
    }
    return out;
  });
  expect(both["Alpha"]).toContain("aa");
  expect(both["Alpha"]).not.toContain("cc");
  expect(both["Alpha copy"]).toContain("cc");
  expect(both["Alpha copy"]).not.toContain("aa");
});

test("a change dispatched in the outgoing editor after the switch never reaches the copy", async ({ page }) => {
  await newProject(page, "Alpha");
  await editor(page).click();
  await page.keyboard.type("base");
  await saved(page);
  await duplicateAndOpenCopy(page, "Alpha");
  await editor(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" COPY");
  await saved(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await projectRow(page, "Alpha").locator("button").first().click();
  await expect(editor(page)).toContainText("base");
  await editor(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" ALPHA");
  await saved(page);
  // When the outgoing (Alpha) editor leaves the page, before Tiptap's deferred destroy,
  // dispatch one change in it: what an awaited image insert or paste does if it resolves then.
  await page.evaluate(() => {
    const dom = document.querySelector('[aria-label="Writing editor"]') as HTMLElement & {
      editor: { commands: { insertContentAt(pos: number, text: string): void }; state: { doc: { content: { size: number } } } };
    };
    const ed = dom.editor;
    let fired = false;
    const mo = new MutationObserver(() => {
      if (dom.isConnected || fired) return;
      fired = true;
      ed.commands.insertContentAt(ed.state.doc.content.size - 1, "LATE");
      mo.disconnect();
    });
    mo.observe(document.body, { childList: true, subtree: true });
  });
  await tab(page, "Alpha copy").click();
  await expect(editor(page)).toContainText("COPY");
  await page.waitForTimeout(2500);
  await page.reload();
  await expect(editor(page)).toBeVisible();
  expect(await textOf(page, "Alpha copy")).not.toContain("ALPHA");
  expect(await textOf(page, "Alpha copy")).toContain("base COPY");
  expect(await textOf(page, "Alpha copy")).not.toContain("LATE");
});
