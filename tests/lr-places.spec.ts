import { expect, test, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { seedSections } from "./helpers/sectionScroll";

// A list of places (prose check's lines, its Views, the headings) belongs to the text it was made from. In "Scroll
// through sections" the toolbar goes from one section's text to the next with its list open: the old places, asked of a
// shorter text, took the whole window away.
test.use({ viewport: { width: 2560, height: 1415 } });

const editor = (page: Page, n: number) => page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });
const LONG = Array.from({ length: 12 }, (_, n) => `Line ${n + 1} of the the long section, written for the list.`);
const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const heading = (text: string) => ({ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text }] });
/** Section 1 is long, Section 2 short with one issue of its own, Section 3 short with none. */
const blocks = (i: number) => i === 0 ? [heading("Long opening"), ...LONG.map(para), heading("Long ending"), para("The end.")]
  : i === 1 ? [heading("Short"), para("A short short one.")] : [para("Third.")];

const issues = (page: Page) => page.getByRole("region", { name: "Prose issues" });
const rows = (page: Page) => issues(page).locator(".prose-issue-row");
const picked = (page: Page, n: number) => editor(page, n).evaluate((el: any) => {
  const { state } = el.editor;
  return state.doc.textBetween(state.selection.from, state.selection.to, " ") as string;
});

/** Every error the page throws; a window that went blank throws one. */
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on("pageerror", (error) => errors.push(error.message));
});
async function whole(page: Page) {
  await expect(page.locator(".format-bar")).toHaveCount(1);
  await expect(page.locator(".sidebar .entry-main").first()).toBeVisible();
  expect(errors).toEqual([]);
}

async function open(page: Page, scroll = true) {
  await seedSections(page, { count: 3, scroll, blocks });
  if (scroll) await expect(page.locator(".section-scroll")).toHaveCount(1, { timeout: 60_000 });
}
async function caret(page: Page, n: number, end: boolean) {
  await editor(page, n).evaluate((el: any, end) => {
    el.editor.view.focus();
    el.editor.commands.setTextSelection(end ? el.editor.state.doc.content.size - 1 : 1);
  }, end);
  await editorCaughtUp(editor(page, n));
}
/** The caret in Section 1 and the prose check's list open over it. */
async function openList(page: Page) {
  await open(page);
  await caret(page, 1, false);
  await page.getByRole("button", { name: "Prose check", exact: true }).click();
  await page.getByRole("checkbox", { name: "On", exact: true }).check();
  await expect(rows(page)).toHaveCount(12);
}
async function byPalette(page: Page, name: string) {
  await page.keyboard.press("ControlOrMeta+Shift+p");
  await page.getByRole("combobox", { name: "Search commands" }).fill(name);
  await expect(page.getByRole("option").first()).toContainText(name);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);
}
/** The open list is Section 2's: its one line, and a click on it selects its words there. */
async function listOfSection2(page: Page) {
  await whole(page);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("short");
  await rows(page).first().locator(".prose-issue-select").click();
  expect(await picked(page, 2)).toBe("short");
  await whole(page);
}

test("prose check: from the end of a long section into a shorter one by the arrow keys, the list open", async ({ page }) => {
  await openList(page);
  await rows(page).last().locator(".prose-issue-select").click();
  expect(await picked(page, 1)).toBe("the");
  await caret(page, 1, true);
  await page.keyboard.press("ArrowDown");
  await expect(editor(page, 2)).toBeFocused();
  await listOfSection2(page);
  await caret(page, 2, false);
  await page.keyboard.press("ArrowUp");
  await expect(editor(page, 1)).toBeFocused();
  await whole(page);
  await expect(rows(page)).toHaveCount(12);
});

test("prose check: to a shorter section by the command palette, the list open", async ({ page }) => {
  await openList(page);
  await rows(page).last().locator(".prose-issue-select").click();
  await byPalette(page, "Section 2");
  await expect(editor(page, 2)).toBeFocused();
  await listOfSection2(page);
});

test("prose check: the focus in another section and back in one step leaves the list as it was", async ({ page }) => {
  await openList(page);
  await editor(page, 2).evaluate((two: any) => {
    const one = document.querySelector<HTMLElement>(".section-slot .writing-surface")!;
    two.focus();
    one.focus();
  });
  await expect(editor(page, 1)).toBeFocused();
  await expect(rows(page)).toHaveCount(12);
  await whole(page);
});

test("prose check: a click into a shorter section, the list open", async ({ page }) => {
  await openList(page);
  await editor(page, 2).getByText("A short short one.").click();
  await expect(editor(page, 2)).toBeFocused();
  await whole(page);
  await page.getByRole("button", { name: "Prose check", exact: true }).click();
  await listOfSection2(page);
});

test("prose check: Undo cuts the section short, the list open", async ({ page }) => {
  await openList(page);
  await caret(page, 1, true);
  await editor(page, 1).evaluate((el: any, long) => el.editor.commands.insertContent(long), LONG.map(para));
  await expect(rows(page)).toHaveCount(24);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(rows(page)).toHaveCount(12);
  await whole(page);
  // All of it gone at once.
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await expect(issues(page)).toContainText("No issues found.");
  await whole(page);
});

test("prose check: the section is split at the caret, the list open", async ({ page }) => {
  await openList(page);
  await rows(page).nth(1).locator(".prose-issue-select").click();
  await editorCaughtUp(editor(page, 1));
  await page.keyboard.press("ArrowLeft");
  await editorCaughtUp(editor(page, 1));
  await expect.poll(() => picked(page, 1)).toBe("");
  await byPalette(page, "Split section at cursor");
  // The writer is drawn anew, and its list with it: closed.
  await expect(page.locator(".section-slot")).toHaveCount(4);
  await whole(page);
  await page.getByRole("button", { name: "Prose check", exact: true }).click();
  // Line 1 stayed behind, and the pair of line 2 was cut between its words.
  await expect(rows(page)).toHaveCount(10);
  // Undo takes the new section away again.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator(".section-slot")).toHaveCount(3);
  await whole(page);
});

test("prose check: an older version, with a shorter text, is restored by the keyboard, the list open", async ({ page }) => {
  await open(page);
  await page.locator(".topbar").getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill("V1");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await caret(page, 2, true);
  await editor(page, 2).evaluate((el: any, long) => el.editor.commands.insertContent(long), LONG.map(para));
  await page.getByRole("button", { name: "Prose check", exact: true }).click();
  await page.getByRole("checkbox", { name: "On", exact: true }).check();
  await expect(rows(page)).toHaveCount(13);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).press("Enter");
  await page.locator(".versions").getByRole("button", { name: /V1/ }).first().press("Enter");
  await page.getByRole("button", { name: "Restore this version" }).press("Enter");
  await expect(editor(page, 2)).not.toContainText("the the long section", { timeout: 15_000 });
  await whole(page);
});

test("prose check: the section is deleted by the keyboard, the list open", async ({ page }) => {
  await openList(page);
  await page.getByRole("button", { name: "Delete section", exact: true }).press("Enter");
  await expect(page.locator(".section-slot")).toHaveCount(2);
  await whole(page);
  await page.getByRole("button", { name: "Prose check", exact: true }).click();
  await listOfSection2(page);
});

test("prose check, one section at a time and beside another: the list is always the section's own", async ({ page }) => {
  await open(page, false);
  const one = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await one.click();
  await page.getByRole("button", { name: "Prose check", exact: true }).click();
  await page.getByRole("checkbox", { name: "On", exact: true }).check();
  await expect(rows(page)).toHaveCount(12);
  await rows(page).last().locator(".prose-issue-select").click();
  await byPalette(page, "Section 2");
  await expect(one).toContainText("A short short one.");
  await whole(page);
  const button = page.getByRole("button", { name: "Prose check", exact: true });
  if (!(await issues(page).isVisible())) await button.click();
  await expect(rows(page)).toHaveCount(1);
  // Beside each other: from the short pane to the long one and back.
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 1/ }).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  for (const [text, count] of [["The end.", 12], ["A short short one.", 1], ["The end.", 12]] as const) {
    await page.locator(".split-pane").getByText(text, { exact: true }).click();
    if (!(await issues(page).isVisible())) await button.click();
    await expect(rows(page)).toHaveCount(count);
    await whole(page);
  }
});

test("Views of the prose check: in another section its own sentences, and a click selects them", async ({ page }) => {
  await openList(page);
  await page.getByRole("tab", { name: "Views" }).click();
  const bars = page.getByRole("region", { name: "Language views" }).locator(".sentence-bar");
  await expect.poll(() => bars.count()).toBeGreaterThan(12);
  await caret(page, 1, true);
  await page.keyboard.press("ArrowDown");
  await expect(editor(page, 2)).toBeFocused();
  await expect(bars).toHaveCount(2);
  await bars.last().click();
  expect((await picked(page, 2)).trim()).toBe("A short short one.");
  await whole(page);
});

test("Headings: in another section its own headings, and a click selects them", async ({ page }) => {
  await open(page);
  await caret(page, 1, true);
  await page.getByRole("button", { name: "Headings", exact: true }).click();
  const list = page.getByRole("group", { name: "Headings" }).getByRole("button");
  await expect(list).toHaveText(["Long opening", "Long ending"]);
  await caret(page, 1, true);
  await page.keyboard.press("ArrowDown");
  await expect(editor(page, 2)).toBeFocused();
  await expect(list).toHaveText(["Short"]);
  await list.click();
  expect(await picked(page, 2)).toBe("Short");
  await whole(page);
});
