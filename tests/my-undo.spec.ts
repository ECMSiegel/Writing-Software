import { test, expect, type Locator, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { showTuckedSidebar } from "./helpers/settings";
import { openDocumentSetup, setRulerBox } from "./helpers/documentSetup";
import { create } from "./pages-helpers";

const enableRuler = (page: Page) => setRulerBox(page, "rulerTop", true);

async function dragMargin(page: Page, slider: Locator) {
  const box = (await slider.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 24, box.y + box.height / 2);
  await page.mouse.up();
}

test("deleting a section can be undone with its text and order", async ({ page }) => {
  await create(page, "Undo checks");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Opening text to restore.");
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Second section");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await editor.fill("Second text to restore.");

  await page.getByRole("button", { name: "Delete section", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".notice").getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();

  const manuscriptRows = page.locator('.sidebar-groups [data-group="manuscript"] .entry-row .entry-main > span');
  await expect(manuscriptRows).toHaveText(["Opening", "Second section"]);
  await page.locator('.sidebar-groups [data-group="manuscript"] .entry-row').filter({ hasText: "Second section" }).click();
  await expect(editor).toContainText("Second text to restore.");
  await page.reload();
  await page.getByRole("button", { name: "Undo checks", exact: true }).click();
  await expect(editor).toBeVisible();
  await expect(manuscriptRows).toHaveText(["Opening", "Second section"]);
});

test("a delete notice offers Undo after a typed letter, until a newer step", async ({ page }) => {
  await create(page, "Undo checks");
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Temporary section");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Delete section", exact: true }).click();
  await expect(page.locator(".notice").getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "Writing editor" }).fill("A later project edit.");
  await expect(page.locator(".notice").getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await enableRuler(page);
  await page.getByRole("slider", { name: "Adjust left page margin" }).press("ArrowRight");
  await expect(page.locator(".notice")).toHaveCount(0);
});

test("Cmd-Z undoes a ruler change before an earlier editor change", async ({ page }) => {
  await create(page, "Undo checks");
  await enableRuler(page);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const left = page.getByRole("slider", { name: "Adjust left page margin" });
  await dragMargin(page, left);
  await expect(left).not.toHaveAttribute("aria-valuenow", "96");
  await left.focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(left).toHaveAttribute("aria-valuenow", "96");

  await editor.fill("Keep this text until the second undo.");
  await dragMargin(page, left);
  await expect(left).not.toHaveAttribute("aria-valuenow", "96");
  await left.focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(left).toHaveAttribute("aria-valuenow", "96");
  await expect(editor).toContainText("Keep this text until the second undo.");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editor).not.toContainText("Keep this text until the second undo.");
});

async function addSection(page: Page, title: string, text: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("textbox", { name: "Writing editor" }).fill(text);
}

const manuscriptRow = (page: Page, title: string) =>
  page.locator('.sidebar-groups [data-group="manuscript"] .entry-row').filter({ hasText: title });

for (const from of ["the section itself", "another section"])
  test(`Cmd-Z after a delete never rolls back writing typed in another section: pressed in ${from}`, async ({ page }) => {
    await create(page, "Undo checks");
    const editor = page.getByRole("textbox", { name: "Writing editor" });
    await editor.fill("Opening words.");
    await addSection(page, "Bee", "Bee words.");
    await addSection(page, "Cee", "Cee words.");
    await page.getByRole("button", { name: "Delete section", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await manuscriptRow(page, "Bee").click();
    await editor.click();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type(" TYPED AFTER DELETE");
    await expect(editor).toHaveText("Bee words. TYPED AFTER DELETE");
    const own = from === "the section itself";
    if (own) {
      // The newest change goes first: the typing, then the deletion.
      await page.keyboard.press("ControlOrMeta+z");
      await expect(editor).toHaveText("Bee words.");
      await expect(manuscriptRow(page, "Cee")).toHaveCount(0);
    } else {
      // Bee is off the page and its typing with it: the deletion is the newest change that can be taken back.
      await manuscriptRow(page, "Opening").click();
      await editor.click();
    }
    await page.keyboard.press("ControlOrMeta+z");
    await expect(manuscriptRow(page, "Cee")).toHaveCount(1);
    const bee = own ? "Bee words." : "Bee words. TYPED AFTER DELETE";
    await manuscriptRow(page, "Bee").click();
    await expect(editor).toHaveText(bee);
    await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
    await page.reload();
    await page.getByRole("button", { name: "Undo checks", exact: true }).click();
    await manuscriptRow(page, "Cee").click();
    await expect(editor).toHaveText("Cee words.");
    await manuscriptRow(page, "Bee").click();
    await expect(editor).toHaveText(bee);
  });

test("Undo of a text-only footnote delete leaves the editor holding the restored marker", async ({ page }) => {
  await create(page, "Undo checks");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Evidence here.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  await page.getByRole("button", { name: "Delete footnote", exact: true }).click();
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(0);
  await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("x");
  await page.reload();
  await page.getByRole("button", { name: "Undo checks", exact: true }).click();
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  expect(await storedFootnotes(page)).toEqual({ notes: 1, marker: true });
});

test("the palette keeps a recently used destination first", async ({ page }) => {
  await create(page, "Undo checks");
  const options = () => page.getByRole("dialog", { name: "Command palette" }).getByRole("option");
  await page.keyboard.press("Meta+Shift+p");
  const plain = await options().allTextContents();
  await page.keyboard.press("Escape");
  await page.evaluate(() => localStorage.setItem("personal-word.palette.recent", JSON.stringify(["go:history"])));
  await page.keyboard.press("Meta+Shift+p");
  const withRecent = await options().allTextContents();
  expect(withRecent[0]).toMatch(/history/i);
  expect(plain[0]).not.toMatch(/history/i);
});

const manuscriptTitles = (page: Page) =>
  page.locator('.sidebar-groups [data-group="manuscript"] .entry-row .entry-main > span');

const storedFootnotes = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((n) => n.startsWith("folio.preview.project."))!;
    const raw = localStorage.getItem(key)!;
    return { notes: JSON.parse(raw).research?.footnotes?.length ?? 0, marker: raw.includes("footnoteReference") };
  });

test("two deletes undo one after the other, newest first (P3)", async ({ page }) => {
  await create(page, "Undo checks");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Opening words.");
  await addSection(page, "Bee", "Bee words.");
  await addSection(page, "Cee", "Cee words.");
  await page.getByRole("button", { name: "Delete section", exact: true }).click();
  await manuscriptRow(page, "Bee").click();
  await page.getByRole("button", { name: "Delete section", exact: true }).click();
  await expect(manuscriptTitles(page)).toHaveText(["Opening"]);
  await editor.click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(manuscriptTitles(page)).toHaveText(["Opening", "Bee"]);
  await editor.click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(manuscriptTitles(page)).toHaveText(["Opening", "Bee", "Cee"]);
  await manuscriptRow(page, "Opening").click();
  await expect(editor).toHaveText("Opening words.");
  await manuscriptRow(page, "Cee").click();
  await expect(editor).toHaveText("Cee words.");
});

test("typing between two quick ruler drags is never undone with them (P8)", async ({ page }) => {
  await create(page, "Undo checks");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Base text.");
  await enableRuler(page);
  const left = page.getByRole("slider", { name: "Adjust left page margin" });
  await dragMargin(page, left);
  const afterFirst = await left.getAttribute("aria-valuenow");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("QQ");
  await dragMargin(page, left);
  await left.focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(left).toHaveAttribute("aria-valuenow", afterFirst!);
  await expect(editor).toHaveText("Base text.QQ");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.reload();
  await page.getByRole("button", { name: "Undo checks", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toHaveText("Base text.QQ");
});

test("ruler drags a second apart undo in order and keep the typing (P10)", async ({ page }) => {
  await create(page, "Undo checks");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await page.keyboard.type("Typed first.");
  await enableRuler(page);
  const left = page.getByRole("slider", { name: "Adjust left page margin" });
  await dragMargin(page, left);
  const m1 = await left.getAttribute("aria-valuenow");
  await page.waitForTimeout(1300);
  await dragMargin(page, left);
  await editor.click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(left).toHaveAttribute("aria-valuenow", m1!);
  await expect(editor).toHaveText("Typed first.");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(left).toHaveAttribute("aria-valuenow", "96");
  await expect(editor).toHaveText("Typed first.");
});

async function splitWithFootnote(page: Page) {
  await create(page, "Undo checks");
  await page.getByRole("textbox", { name: "Writing editor" }).fill("Left words.");
  await addSection(page, "Right", "Right evidence.");
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Opening/ }).click();
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Right/ }).click({ modifiers: ["ControlOrMeta"] });
  const rightEd = page.locator('.split-pane[data-side="right"]').getByRole("textbox", { name: "Writing editor" });
  const leftEd = page.locator('.split-pane[data-side="left"]').getByRole("textbox", { name: "Writing editor" });
  await rightEd.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await expect(rightEd.locator("[data-footnote-id]")).toHaveCount(1);
  return { leftEd, rightEd };
}

test("split view: Cmd-Z from the other pane restores the footnote, and typing there keeps it (P7)", async ({ page }) => {
  const { leftEd, rightEd } = await splitWithFootnote(page);
  await page.getByLabel("Footnote 1 text").first().focus();
  await page.keyboard.press("Backspace");
  await expect(rightEd.locator("[data-footnote-id]")).toHaveCount(0);
  await leftEd.click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(rightEd.locator("[data-footnote-id]")).toHaveCount(1);
  await expect(leftEd).toBeFocused();
  await rightEd.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("x");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  expect(await storedFootnotes(page)).toEqual({ notes: 1, marker: true });
});

test("a text field in Document setup keeps its own Cmd-Z (P11)", async ({ page }) => {
  await create(page, "Undo checks");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await page.keyboard.type("Editor typing.");
  await openDocumentSetup(page, "header-footer");
  const field = page.getByLabel("Page header text");
  await field.click();
  await page.keyboard.press("End");
  await page.keyboard.type("7");
  await expect(field).toHaveValue(/7$/);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(field).not.toHaveValue(/7$/);
  await expect(editor).toHaveText("Editor typing.");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  expect(await page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!)!);
    return p.entries.map((e: { text: string }) => e.text).join().trim();
  }), "the saved project").toContain("Editor typing.");
});

test("split view: a footnote deleted from Notes, undone from the other pane, survives typing in its pane (P6)", async ({ page }) => {
  const { leftEd, rightEd } = await splitWithFootnote(page);
  await page.getByRole("button", { name: "Delete footnote", exact: true }).click();
  await expect(rightEd.locator("[data-footnote-id]")).toHaveCount(0);
  await leftEd.click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(rightEd.locator("[data-footnote-id]")).toHaveCount(1);
  await rightEd.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("x");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  expect(await storedFootnotes(page)).toEqual({ notes: 1, marker: true });
});

async function commentStored(page: Page) {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((n) => n.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!).annotations;
  });
}

// The edit counter on an anchor moves with every paragraph change, so the check compares the words
// the comment sits on, its position, its status and its text, not that counter.
function sameComments(list: { anchor?: Record<string, unknown> }[]) {
  return list.map((a) => ({ ...a, anchor: { ...a.anchor, entryRevision: undefined } }));
}

async function commentOnEvidence(page: Page, editor: ReturnType<Page["getByRole"]>) {
  await editor.focus();
  await editorCaughtUp(editor); // its own selection is settled before the keys, and before the comment is made from it
  await page.keyboard.press("End");
  await editorCaughtUp(editor);
  for (let index = 0; index < 8; index += 1) await page.keyboard.press("Shift+ArrowLeft");
  await expect
    .poll(() => editor.evaluate(() => window.getSelection()?.toString() ?? ""))
    .toBe("Evidence");
  await editorCaughtUp(editor);
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await page.getByLabel("Comment", { exact: true }).fill("Keep these words");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Comments$/ }).click();
}

test("MY11d: a comment keeps its words after a footnote delete from Notes is undone from the notice", async ({ page }) => {
  await create(page, "Undo checks");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Evidence");
  await commentOnEvidence(page, editor);
  const before = await commentStored(page);
  expect(before).toHaveLength(1);
  expect(before[0].anchor.status).toBe("attached");

  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  await page.getByRole("button", { name: "Delete footnote", exact: true }).click();
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(0);
  await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await expect.poll(async () => sameComments(await commentStored(page))).toEqual(sameComments(before));
});

test("MY11d: a section with a comment comes back with the comment on the same words after Undo", async ({ page }) => {
  await create(page, "Undo checks");
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Second section");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Evidence");
  await commentOnEvidence(page, editor);
  const before = await commentStored(page);
  expect(before).toHaveLength(1);

  await page.getByRole("button", { name: "Delete section", exact: true }).click();
  await expect(page.locator(".notice").getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
  const manuscriptRows = page.locator('.sidebar-groups [data-group="manuscript"] .entry-row .entry-main > span');
  await expect(manuscriptRows).toHaveText(["Opening", "Second section"]);
  await page.locator('.sidebar-groups [data-group="manuscript"] .entry-row').filter({ hasText: "Second section" }).click();
  await expect(editor).toContainText("Evidence");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await expect.poll(() => commentStored(page)).toEqual(before);
});

test("MY11d: the toolbar Undo is enabled after a section delete with no typing, and undoes it", async ({ page }) => {
  await create(page, "Undo checks");
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Second section");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Delete section", exact: true }).click();
  await expect(page.locator(".notice").getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  const toolbarUndo = page.locator('button[aria-label="Undo"]:not(.notice button)');
  await expect(toolbarUndo).toBeEnabled();
  await toolbarUndo.click();
  const manuscriptRows = page.locator('.sidebar-groups [data-group="manuscript"] .entry-row .entry-main > span');
  await expect(manuscriptRows).toHaveText(["Opening", "Second section"]);
});
