import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { chooseCitationStyle } from "./helpers/research";
import { addSection, row as sectionRow } from "./helpers/sidebar";

// RS-13 (RS-D21): a source cited three times in one section is told apart in its Used in. Each place line reads
// "in Main text -- note 2 of 3" (Chicago notes, APA footnotes) or "-- citation 2 of 3" (APA in-text citations), and its
// Go to button is named "Go to note 2 of 3 in Main text". A section holding one marker keeps "in Conclusion" and "Go to".
test.use({ viewport: { width: 1440, height: 900 } });

const panelOf = (page: Page) => page.locator(".research-panel");
const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const places = (page: Page) => panelOf(page).locator(".used-in .footnote-where");

/** The footnote ids in the shown section, in document order, and the id of the node the editor has selected. */
const caret = (page: Page) =>
  editorOf(page).evaluate((el: any) => {
    const { state } = el.editor.view;
    const ids: string[] = [];
    state.doc.descendants((node: any) => { if (node.type.name === "footnoteReference") ids.push(node.attrs.id); });
    const node = state.selection.node;
    return { ids, selected: node?.type.name === "footnoteReference" ? (node.attrs.id as string) : null };
  });

/** Type `text` in the section, then cite the open source `times` times, each at the end of the text (notes with empty text). */
async function citeIn(page: Page, section: string, text: string, times: number) {
  await sectionRow(page, section).click();
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText(section);
  const editor = editorOf(page);
  await editor.click();
  await editor.pressSequentially(text);
  // Choosing a section in the sidebar leaves Research as it is (A7); bring back whatever is not open.
  await expect(async () => {
    if (!(await panelOf(page).isVisible())) await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
    const toggle = panelOf(page).locator("button.source-toggle.row").first();
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await expect(panelOf(page).getByRole("button", { name: "Cite here", exact: true })).toBeVisible({ timeout: 1000 });
  }).toPass();
  for (let i = 0; i < times; i++) {
    // The caret at the section's very end, through the editor itself (a click and End can land before a marker).
    await editor.evaluate((el: any) => el.editor.commands.focus("end"));
    await panelOf(page).getByRole("button", { name: "Cite here", exact: true }).click();
    await expect.poll(async () => (await caret(page)).ids.length).toBe(i + 1);
  }
}

/** One source (Okafor 2019) cited three times in "Main text" and once in "Conclusion"; its Used in in view. */
async function setUp(page: Page, title: string, apa: boolean) {
  await create(page, title);
  await addSection(page, "Main text");
  await addSection(page, "Conclusion");
  if (apa) await chooseCitationStyle(page, "APA 7");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const panel = panelOf(page);
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({
    name: "one.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify([{ id: "s1", type: "book", title: "Coastal Methods", author: [{ family: "Okafor", given: "Ada" }], publisher: "Press", issued: { "date-parts": [[2019]] } }])),
  });
  await page.getByRole("button", { name: "Add sources" }).click();
  await panel.locator("button.source-toggle.row").first().click();
  await citeIn(page, "Main text", "Evidence one. Evidence two. Evidence three.", 3);
  await citeIn(page, "Conclusion", "Summing up.", 1);
  await expect(places(page)).toHaveCount(4);
  await places(page).last().scrollIntoViewIfNeeded();
}

for (const style of ["Chicago", "APA"] as const) {
  test(`${style}: three uses in one section are numbered, and each Go to names and reaches its own`, async ({ page }) => {
    const word = style === "APA" ? "citation" : "note";
    await page.goto("/");
    await setUp(page, `RS-13 ${style}`, style === "APA");
    // The rows keep their own order (the order the notes were made, not always the document's: under APA the
    // second Cite here at the line's end lands before the first); the numbers follow the document.
    const hints = places(page).locator(".research-hint");
    await expect.poll(async () => (await hints.allInnerTexts()).sort()).toEqual([
      "in Conclusion",
      `in Main text -- ${word} 1 of 3`,
      `in Main text -- ${word} 2 of 3`,
      `in Main text -- ${word} 3 of 3`,
    ]);
    const goTo = places(page).getByRole("button");
    await expect(goTo).toHaveCount(4);
    for (let i = 0; i < 3; i++) await expect(places(page).getByRole("button", { name: `Go to ${word} ${i + 1} of 3 in Main text`, exact: true })).toHaveCount(1);
    const last = places(page).filter({ hasText: /^in Conclusion/ }).getByRole("button");
    await expect(last).toHaveAccessibleName("Go to");
    await expect(last).toHaveText("Go to");
    const texts = await places(page).allInnerTexts();
    expect(new Set(texts).size, "every row reads differently").toBe(4);

    // Return journey (R6): the rows and the panel's scroll as they were before the click.
    const body = page.locator(".research-body");
    const scrollBefore = await body.evaluate((el) => el.scrollTop);
    const rowsBefore = await panelOf(page).locator(".used-in").innerText();

    await page.getByRole("button", { name: `Go to ${word} 2 of 3 in Main text`, exact: true }).click();
    await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("Main text");
    await expect(page.locator(".ProseMirror-selectednode")).toHaveCount(1);
    const at = await caret(page);
    expect(at.ids).toHaveLength(3);
    expect(at.selected, "the caret is on the second marker").toBe(at.ids[1]);

    await expect(page.locator(".research-aside")).toBeVisible();
    expect(await body.evaluate((el) => el.scrollTop), "the panel's scroll").toBeCloseTo(scrollBefore, 0);
    expect(await panelOf(page).locator(".used-in").innerText()).toBe(rowsBefore);
  });
}
