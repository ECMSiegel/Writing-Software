import { expect, test, type Page } from "@playwright/test";
import { selectWords } from "./editor-sync";
import { commentCard, savedComments as stored, showComments } from "./helpers/commentView";
import { putComments } from "./helpers/longComments";
import { seedSections } from "./helpers/sectionScroll";
import { snapshot } from "./helpers/snapshot";

// K8.2: typed words are never dropped unasked. A comment that a restore or an Undo takes away while it is open for Edit
// keeps its card; with no section left the card of the deleted sections and the draft stand on the empty page; an id
// from a file is only an id.

const UNDO = process.platform === "darwin" ? "Meta+z" : "Control+z";
const REDO = process.platform === "darwin" ? "Meta+Shift+z" : "Control+Shift+z";
const WORDS = "Say Echo now, friend.";
const GONE = "This comment was removed. Save puts it back.";

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const layer = (page: Page) => page.locator(".comment-layer");
const alone = (page: Page) => page.locator(".comments-alone");
const box = (page: Page) => page.getByRole("textbox", { name: "Comment", exact: true });
const texts = async (page: Page) => (await stored(page)).map((a) => a.text);

async function comment(page: Page, words: string, text: string) {
  await selectWords(editor(page), words);
  await page.getByRole("button", { name: "Comment on selection", exact: true }).click();
  await box(page).fill(text);
  await page.keyboard.press("Enter");
  await expect.poll(() => texts(page)).toContain(text);
}
/** Edit on the card, more words, and the card is left without Save or Cancel. */
async function halfEdit(page: Page, text: string) {
  await commentCard(page, "").first().click(); // chosen: its buttons show
  await commentCard(page, "").getByRole("button", { name: "Edit", exact: true }).click();
  await box(page).fill(text);
  await editor(page).click();
}
async function restore(page: Page, name: string) {
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: new RegExp(name) }).first().click();
  await page.locator(".version-pages").getByRole("button", { name: "Restore this version" }).click();
}
const oneSection = (page: Page) => seedSections(page, { count: 1, blocks: () => [p(WORDS)] });

test.describe("a comment taken away while it is open for Edit", () => {
  test.use({ viewport: { width: 2560, height: 1440 } });

  test("by a restored version: its card stays with the typed words, and Save puts it back on its words", async ({ page }) => {
    await oneSection(page);
    await snapshot(page, "Clean page");
    await comment(page, "Echo", "First words.");
    await halfEdit(page, "First words. And one more sentence.");

    await restore(page, "Clean page");
    await expect.poll(() => stored(page)).toEqual([]);
    await expect(box(page)).toHaveValue("First words. And one more sentence.");
    await expect(layer(page)).toContainText(GONE);
    await expect(layer(page)).toContainText("Echo");

    await layer(page).getByRole("button", { name: "Save", exact: true }).click();
    await expect.poll(() => texts(page)).toEqual(["First words. And one more sentence."]);
    expect((await stored(page))[0]).toMatchObject({ quote: "Echo", anchor: { status: "attached" } });
    await expect(page.locator(".comment-hl")).toHaveText("Echo");
    await expect(layer(page)).not.toContainText(GONE);
  });

  test("by Undo of Add comment: the card stays; Redo gives it back its comment; Cancel drops the words", async ({ page }) => {
    await oneSection(page);
    await comment(page, "Echo", "First words.");
    await halfEdit(page, "First words, and more.");

    await page.keyboard.press(UNDO);
    await expect.poll(() => stored(page)).toEqual([]);
    await expect(box(page)).toHaveValue("First words, and more.");
    await expect(layer(page)).toContainText(GONE);
    await expect(editor(page)).toBeFocused(); // nothing takes the keyboard from the text

    await page.keyboard.press(REDO);
    await expect.poll(() => texts(page)).toEqual(["First words."]);
    await expect(box(page)).toHaveValue("First words, and more.");
    await expect(layer(page)).not.toContainText(GONE);

    await page.keyboard.press(UNDO);
    await expect(layer(page)).toContainText(GONE);
    await layer(page).getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(box(page)).toHaveCount(0);
    await expect.poll(() => stored(page)).toEqual([]);
    await expect(editor(page)).toBeFocused();
  });

  test("its section rewritten meanwhile: Save keeps it as a comment whose words were deleted, on none of the new words", async ({ page }) => {
    await seedSections(page, { count: 2, blocks: (i) => [p(i ? "Second." : WORDS)] });
    await comment(page, "Echo", "First words.");
    await halfEdit(page, "First words, and more.");
    await page.keyboard.press(UNDO);
    await expect(layer(page)).toContainText(GONE);
    await editor(page).fill("One two three four five.");
    await layer(page).getByRole("button", { name: "Save", exact: true }).click();
    await expect.poll(() => texts(page)).toEqual(["First words, and more."]);
    expect((await stored(page))[0]).toMatchObject({ quote: "Echo", anchor: { status: "detached" } });
    await expect(layer(page)).toContainText("Its words were deleted");
    // The rewriting before it can still be taken back.
    await page.keyboard.press("Escape");
    await editor(page).focus();
    await page.keyboard.press(UNDO);
    await page.keyboard.press(UNDO);
    await expect(editor(page)).toContainText("Echo");
  });

  test("Enter saves it from its text box, and it is the only thing kept", async ({ page }) => {
    await oneSection(page);
    await comment(page, "Echo", "First words.");
    await halfEdit(page, "Second words.");
    await page.keyboard.press(UNDO);
    await box(page).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => texts(page)).toEqual(["Second words."]);
    await expect(box(page)).toHaveCount(0);
  });
});

test("in a narrow window the removed comment's words stand in the one card", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await oneSection(page);
  await comment(page, "Echo", "First words.");
  await page.locator(".comment-hl").click(); // one card at a time: the words are pressed for theirs
  await halfEdit(page, "First words, and more.");
  await page.keyboard.press(UNDO);
  await expect(box(page)).toHaveValue("First words, and more.");
  await expect(page.locator(".comment-single-card")).toContainText(GONE);
});

test.describe("the last section deleted", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  async function deleteLast(page: Page) {
    await page.locator(".sidebar .entry-row").filter({ hasText: "Section 1" }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
    await expect(page.getByRole("button", { name: "Create a section" })).toBeVisible();
  }

  test("its comments and a half-written one are still there, with Save, Cancel and Next comment", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await oneSection(page);
    await comment(page, "Echo", "Saved words.");
    await selectWords(editor(page), "friend");
    await page.getByRole("button", { name: "Comment on selection", exact: true }).click();
    await box(page).fill("Half written.");
    await deleteLast(page);

    await expect(alone(page)).toContainText("From deleted sections (1)");
    await expect(alone(page).getByRole("textbox", { name: "Comment", exact: true })).toHaveValue("Half written.");
    await expect(alone(page)).toContainText("Its section was deleted.");
    await expect(alone(page).getByRole("button", { name: "Save", exact: true })).toBeVisible();

    // Next comment: the row of the deleted comment takes the keyboard.
    await page.keyboard.press("Meta+Shift+p");
    await page.getByRole("combobox", { name: "Search commands" }).fill("Next comment");
    await page.getByRole("option", { name: /^Next comment/ }).first().click();
    await expect(alone(page).locator(".comment-row")).toBeFocused();
    await expect(alone(page).locator(".comment-row")).toContainText("Saved words.");

    // Projects and back: the same.
    await page.getByRole("button", { name: "Projects", exact: true }).first().click();
    await page.getByRole("button", { name: /Scroll trial/ }).first().click();
    await expect(alone(page).getByRole("textbox", { name: "Comment", exact: true })).toHaveValue("Half written.");

    await alone(page).getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(alone(page).getByRole("textbox", { name: "Comment", exact: true })).toHaveCount(0);
    await expect(alone(page)).toContainText("From deleted sections (1)");

    // Delete works on the rows.
    const row = alone(page).locator(".comment-row");
    await row.click();
    await row.getByRole("button", { name: "Delete", exact: true }).click();
    await expect.poll(() => stored(page)).toEqual([]);
    await expect(alone(page)).not.toContainText("From deleted sections");
    expect(errors).toEqual([]);
  });

  test("with comment view off, the Comments row shows them", async ({ page }) => {
    await oneSection(page);
    await comment(page, "Echo", "Saved words.");
    await page.keyboard.press("Alt+Shift+Meta+m");
    await deleteLast(page);
    await expect(alone(page)).toHaveCount(0);
    await showComments(page);
    await expect(alone(page)).toContainText("From deleted sections (1)");
  });

  test("a long list of them scrolls, from the heading to the last row", async ({ page }) => {
    const [entryId] = await oneSection(page);
    await putComments(page, Array.from({ length: 30 }, (_, i) => ({ entryId, quote: "Echo", text: `Comment ${i}.` })));
    await showComments(page);
    await deleteLast(page);
    await alone(page).getByRole("button", { name: /From deleted sections/ }).click();
    const last = alone(page).locator(".comment-row").last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    const heading = page.getByRole("heading", { name: "A little room to begin." });
    await heading.scrollIntoViewIfNeeded();
    await expect(heading).toBeInViewport();
  });

  test("an edit that was open on one of them is kept when its comment is taken away", async ({ page }) => {
    await oneSection(page);
    await snapshot(page, "Clean page");
    await comment(page, "Echo", "Saved words.");
    await deleteLast(page);
    await alone(page).getByRole("button", { name: /From deleted sections/ }).click();
    await alone(page).locator(".comment-row").click();
    await alone(page).getByRole("button", { name: "Edit", exact: true }).click();
    await alone(page).getByRole("textbox", { name: "Comment", exact: true }).fill("Saved words, and more.");
    await restore(page, "Clean page");
    await expect.poll(() => stored(page)).toEqual([]);
    await expect(layer(page).getByRole("textbox", { name: "Comment", exact: true })).toHaveValue("Saved words, and more.");
  });
});

test.describe("ids from a file", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const id of [`a"b`, "constructor", "__proto__"])
    test(`a comment whose id is ${id} is walked to, edited and saved`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await oneSection(page);
      await page.evaluate((id) => {
        const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
        const project = JSON.parse(localStorage.getItem(key)!);
        project.annotations = [{ id, entryId: project.order[0], quote: "", text: "Odd id.", resolved: false, createdAt: "2026-12-16T00:00:00.000Z", kind: "comment" }];
        localStorage.setItem(key, JSON.stringify(project));
      }, id);
      await page.reload();
      await expect(editor(page)).toBeVisible();
      await page.waitForTimeout(300);
      expect(errors).toEqual([]);
      await showComments(page);
      await expect(layer(page)).toContainText("Odd id.");
      await expect(box(page)).toHaveCount(0); // not taken for one being edited

      await page.keyboard.press("Meta+Shift+p");
      await page.getByRole("combobox", { name: "Search commands" }).fill("Next comment");
      await page.getByRole("option", { name: /^Next comment/ }).first().click();
      await expect(commentCard(page, "")).toBeFocused();

      await expect(commentCard(page, "")).toHaveAttribute("aria-current", "true");
      await commentCard(page, "").getByRole("button", { name: "Edit", exact: true }).click();
      await expect(box(page)).toBeFocused();
      await box(page).fill("Odd id, edited.");
      await page.keyboard.press("Enter");
      await expect.poll(() => texts(page)).toEqual(["Odd id, edited."]);
      expect(errors).toEqual([]);
    });
});
