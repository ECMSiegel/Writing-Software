import { test, expect, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { commentCard, openCount, showComments } from "./helpers/commentView";
import { chooseWordFile, comment, longWordFile, on, para, run, wordFile } from "./look-surfaces/D9";

// Card D9: Word's comments come in as comments, on the words Word had them on.

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor" });
const dialogOf = (page: Page) => page.getByRole("dialog", { name: "Import writing" });
const commentsRow = (page: Page) => page.locator(".group-title").filter({ hasText: /^Comments$/ });
const accept = (page: Page) => dialogOf(page).getByRole("button", { name: "Import", exact: true }).click();

/** The saved project: its words and where each comment is. */
const stored = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    return {
      text: p.entries[0].text as string,
      comments: (p.annotations ?? []) as { id: string; text: string; quote: string; anchor?: { from: number; status: string } }[],
    };
  });

/** Comment view on; each comment's highlighted words on the page, with the two characters before them. */
async function highlighted(page: Page) {
  await commentsRow(page).click();
  await expect(page.locator(".comment-hl").first()).toBeVisible();
  const { comments } = await stored(page);
  const shown = await editorOf(page).evaluate((box) => {
    const out: Record<string, { words: string; before: string }> = {};
    for (const mark of box.querySelectorAll<HTMLElement>(".comment-hl")) {
      const id = mark.dataset.commentId!;
      out[id] ??= { words: "", before: mark.previousSibling?.textContent?.slice(-4) ?? "" };
      out[id].words += mark.textContent;
    }
    return out;
  });
  return Object.fromEntries(comments.map((c) => [c.text, shown[c.id] ?? null]));
}

const heading = `<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>`;
const item = `<w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>`;
const fourPlaces = () => wordFile(
  [
    para(heading, on(0, run("Harbour"))),
    para(run("Echo and "), on(1, run("Echo")), run(" again.")),
    para(run("A cell outside the table.")),
    para(item, run("a "), on(2, run("rope"))),
    `<w:tbl><w:tr><w:tc>${para(run("one "), on(3, run("cell")))}</w:tc><w:tc>${para(run("two"))}</w:tc></w:tr></w:tbl>`,
  ].join(""),
  [comment(0, "First"), comment(1, "Second"), comment(2, "In the list", "Bo"), comment(3, "In the table")],
);
const ON = {
  "Ann: First": "Harbour", "Ann: Second": "Echo", "Bo: In the list": "rope", "Ann: In the table": "cell",
};
const words = (found: Awaited<ReturnType<typeof highlighted>>) =>
  Object.fromEntries(Object.entries(found).map(([note, mark]) => [note, mark?.words ?? null]));

test("comments come in on their own words, follow them when the writer types before them, and survive a reload", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await chooseWordFile(page, await fourPlaces());
  await expect(dialogOf(page).locator(".count-pill").filter({ hasText: "4 comments" })).toHaveCount(1);
  await expect(dialogOf(page).locator(".import-warnings")).toHaveCount(0);
  await accept(page);
  await expect(editorOf(page).locator("h1")).toHaveText("Harbour");

  const first = await highlighted(page);
  expect(words(first)).toEqual(ON);
  expect(first["Ann: Second"]!.before).toBe("and "); // the second of the two, as in Word
  expect(first["Ann: In the table"]!.before).toBe("one "); // the cell, not the same word above the table

  const before = (await stored(page)).comments.map((c) => c.anchor!.from);
  const editor = editorOf(page);
  await editor.focus();
  await editorCaughtUp(editor);
  await editor.evaluate((el: any) => el.editor.commands.setTextSelection(1));
  await editorCaughtUp(editor);
  await page.keyboard.type("Old ");
  await expect(editor.locator("h1")).toHaveText("Old Harbour");
  await expect.poll(async () => (await stored(page)).comments.map((c) => [c.anchor!.status, c.anchor!.from]))
    .toEqual(before.map((from) => ["attached", from + 4]));

  await page.reload();
  await expect(editorOf(page).locator("h1")).toHaveText("Old Harbour");
  expect(words(await highlighted(page))).toEqual(ON);

  await page.setViewportSize({ width: 2560, height: 1440 });
  await showComments(page);
  for (const [note, quoted] of Object.entries(ON)) {
    const card = commentCard(page, note);
    await expect(card).toHaveAttribute("aria-label", `Comment on “${quoted}”`);
    await expect(card).not.toContainText("Its words");
  }
});

test("a comment with no words comes in too and the preview says so", async ({ page }) => {
  await page.goto("/");
  await chooseWordFile(page, await wordFile(
    para(on(0, run("Harbour")), `<w:r><w:commentReference w:id="1"/></w:r>`),
    [comment(0, "First"), comment(1, "Nowhere")],
  ));
  await expect(dialogOf(page).locator(".import-warnings")).toHaveText("2 comments came in; 1 could not be placed on words.");
  await accept(page);
  await expect(editorOf(page)).toBeVisible();
  await expect(openCount(page)).toHaveText("2");
  await showComments(page);
  await expect(commentCard(page, "Ann: Nowhere")).toContainText("On the whole section");
});

// A browser does not throw on a damaged file: it hands back what it could read. Only a real browser shows that.
test("a damaged comments.xml is said, no comment is half read, and the writing comes in", async ({ page }) => {
  await page.goto("/");
  await chooseWordFile(page, await wordFile(
    para(on(0, run("Harbour ")), on(1, run("tide"))),
    [],
    { "word/comments.xml": `<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
      `<w:comment w:id="0">${para(run("Read"))}</w:comment><w:comment w:id="1"><w:p></w:comments>` },
  ));
  await expect(dialogOf(page).locator(".import-warnings"))
    .toHaveText("2 comments could not be read from this file and were not imported.");
  await expect(dialogOf(page).locator(".count-pill").filter({ hasText: "comment" })).toHaveCount(0);
  await accept(page);
  await expect(editorOf(page)).toHaveText("Harbour tide");
  expect((await stored(page)).comments).toEqual([]);
});

test("Cancel at the preview leaves nothing behind", async ({ page }) => {
  await page.goto("/");
  const saved = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("folio.preview.project.")).length);
  await expect(page.locator(".project-row")).toHaveCount(0);
  await chooseWordFile(page, await fourPlaces());
  await dialogOf(page).getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialogOf(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#import-writing-label")).toBeVisible();
  await expect(page.locator(".project-row")).toHaveCount(0);
  expect(await saved()).toBe(0);
});

test("all five counts, four figures long: none breaks inside at 850 px", async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 600 });
  await page.goto("/");
  await chooseWordFile(page, await longWordFile());
  const pills = dialogOf(page).locator(".count-pill");
  await expect(pills).toHaveText(["1004 paragraphs", "1 image", "1 table", "1000 notes", "3 comments"]);
  // The lines of its words: an item of a flex row is one box however its words wrap inside it.
  const lines = await pills.evaluateAll((all) => all.map((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  }));
  expect(lines).toEqual([1, 1, 1, 1, 1]);
});
