import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { editorCaughtUp, selectWords } from "./editor-sync";
import { commentCard, savedComments, showComments } from "./helpers/commentView";
import { seedSections } from "./helpers/sectionScroll";
import { runFromPalette } from "./helpers/documentSetup";
import { insertAction } from "./helpers/toolbarMenus";

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" });
const rows = (page: Page) =>
  page.locator('[data-group="manuscript"] .entry-row .entry-main > span');

// What the saved project holds, read from the browser preview's storage: [title, text] per entry in order.
async function stored(page: Page) {
  return page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith("folio.preview.project.")) continue;
      const p = JSON.parse(localStorage.getItem(key)!);
      return p.order.map((id: string) => {
        const e = p.entries.find((x: { id: string }) => x.id === id);
        return [e.title, e.text];
      }) as string[][];
    }
    return [];
  });
}

async function splitAtMiddle(page: Page) {
  await editor(page).fill("Alpha beta");
  // The editor reads its caret from the page after a selectionchange; the palette takes focus, so open it only once
  // the editor has read the arrows' caret (a person is never that fast, a scripted key press is). CI-3s1.
  await editorCaughtUp(editor(page));
  for (let i = 0; i < 4; i++) await editor(page).press("ArrowLeft");
  await editorCaughtUp(editor(page));
  expect(await editor(page).evaluate((el: any) => el.editor.state.selection.head)).toBe(7); // "Alpha |beta"
  await runFromPalette(page, "Split section at cursor");
  await expect(rows(page)).toHaveText(["Opening", "New section"]);
  await expect(editor(page)).toHaveText("beta");
  await expect.poll(() => stored(page)).toEqual([["Opening", "Alpha "], ["New section", "beta"]]);
}

test("split and merge section actions keep both passages", async ({ page }) => {
  await create(page, "Split and merge actions");
  await splitAtMiddle(page);

  await page.locator('[data-group="manuscript"] .entry-row').first().click();
  await expect(editor(page)).toHaveText("Alpha ");
  await runFromPalette(page, "Merge with next section");
  await expect(rows(page)).toHaveText(["Opening"]);
  await expect(editor(page)).toHaveText("Alpha beta");
  await expect.poll(() => stored(page)).toEqual([["Opening", "Alpha \nbeta"]]); // the second passage joins as its own paragraph
});

test("splitting a section can be undone", async ({ page }) => {
  await create(page, "Undo split");
  await splitAtMiddle(page);
  await editor(page).press("ControlOrMeta+z");
  await expect(rows(page)).toHaveText(["Opening"]);
  await expect(editor(page)).toHaveText("Alpha beta");
  await expect.poll(() => stored(page)).toEqual([["Opening", "Alpha beta"]]);
});

test("merging two sections can be undone, and typing after the split is kept", async ({ page }) => {
  await create(page, "Undo merge");
  await splitAtMiddle(page);
  await editor(page).fill("beta!");
  await expect.poll(() => stored(page)).toEqual([["Opening", "Alpha "], ["New section", "beta!"]]);
  await page.locator('[data-group="manuscript"] .entry-row').first().click();
  await runFromPalette(page, "Merge with next section");
  await expect(rows(page)).toHaveText(["Opening"]);
  await expect(editor(page)).toHaveText("Alpha beta!");
  await editor(page).press("ControlOrMeta+z");
  await expect(rows(page)).toHaveText(["Opening", "New section"]);
  await expect.poll(() => stored(page)).toEqual([["Opening", "Alpha "], ["New section", "beta!"]]);
});

// SPLIT1: a cut through a table leaves uneven rows, and a half saved like that would stop the whole project saving.
test("a split inside a table saves both sections, and they are there after a reload", async ({ page }) => {
  const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const row = (...cells: string[]) => ({ type: "tableRow", content: cells.map((text) => ({ type: "tableCell", content: [p(text)] })) });
  await seedSections(page, { count: 1, blocks: () => [{ type: "table", content: [row("alpha", "beta"), row("gamma", "delta")] }, p("Below words.")] });
  await editor(page).focus();
  await editorCaughtUp(editor(page));
  await editor(page).evaluate((el: any) => {
    el.editor.state.doc.descendants((node: { text?: string }, pos: number) => {
      if (node.text === "gamma") el.editor.commands.setTextSelection(pos + 2); // "ga|mma"
    });
  });
  await editorCaughtUp(editor(page));
  await runFromPalette(page, "Split section at cursor");
  const saved = async () => (await stored(page)).map(([title, text]) => [title, text.split(/\s+/).filter(Boolean).join(" ")]);
  const both = [["Section 1", "alpha beta ga"], ["New section", "mma delta Below words."]];
  await expect.poll(saved).toEqual(both);
  await expect(page.getByText("Save failed")).toHaveCount(0);
  await page.reload();
  await expect(rows(page)).toHaveText(["Section 1", "New section"]);
  await expect.poll(saved).toEqual(both);
});

// TSPLIT: the first section then ends in a table with empty cells, and its comment said "Its words were deleted".
for (const scroll of [true, false])
  test(`a split inside a table keeps a comment on the words above it, after a reload too (Scroll through sections ${scroll ? "on" : "off"})`, async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1440 }); // room for the sidebar and the cards together
    await seedSections(page, { count: 1, scroll, blocks: () => [{ type: "paragraph", content: [{ type: "text", text: "Table words here." }] }] });
    const top = page.getByRole("textbox", { name: /^Writing editor/ }).first();
    await selectWords(top, "here.", 0, { caret: "end" });
    await page.keyboard.press("Enter");
    await insertAction(page, "Insert table");
    await selectWords(top, "Table");
    await page.keyboard.press("Alt+Meta+m");
    await expect(page.locator(".comment-layer").getByRole("textbox", { name: "Comment", exact: true })).toBeFocused();
    await page.keyboard.type("Table comment.");
    await page.keyboard.press("Enter");
    const card = commentCard(page, "Table comment.");
    const onItsWord = async () => {
      await rows(page).first().click();
      await expect(top).toContainText("Table words here.");
      await expect(card).toBeVisible();
      await expect(card).not.toContainText("Its words were deleted");
      await expect(top.locator(".comment-hl")).toHaveText("Table");
    };
    await onItsWord();

    await top.locator("tr").nth(1).locator("th, td").first().click();
    await editorCaughtUp(top);
    await page.keyboard.type("Cell");
    await editorCaughtUp(top);
    await runFromPalette(page, "Split section at cursor");
    await expect(rows(page)).toHaveText(["Section 1", "New section"]);
    await onItsWord();
    await expect.poll(() => savedComments(page)).toMatchObject([{ quote: "Table", anchor: { status: "attached", from: 1, to: 6 } }]);
    await expect(page.locator(".save-status.saved")).toBeVisible();

    await page.reload();
    await expect(rows(page)).toHaveText(["Section 1", "New section"]);
    await showComments(page);
    await onItsWord();
  });
