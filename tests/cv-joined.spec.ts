import { expect, test, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { seedComments, type SeededComments } from "./helpers/commentFixtures";
import { seedLong } from "./helpers/longComments";

// C13: comment view as one thing. Every kind of comment, reached every way, at the three widths.

const TOGGLE = "Alt+Shift+Meta+m";
const COMMENT = "Alt+Meta+m";
const NEXT = "Alt+Meta+j";
const PREVIOUS = "Alt+Meta+k";
const WIDTHS = [[2560, "wide"], [1440, "slim"], [1135, "single"]] as const;

// The order of the walk: the placed comments as their words stand, then the others as they were written.
const STOPS = ["attached", "ticked", "lost", "section", "ambiguous", "deleted", "deleted2"] as const;
type Stop = (typeof STOPS)[number];
const NAMES: Record<Stop, string> = {
  attached: "Comment on “attached words”",
  ticked: "Comment on “Then”",
  ambiguous: "Comment on “mirror words”",
  lost: "Comment on “lost words”",
  section: "Comment on the whole section",
  deleted: "Comment on “words of deleted”",
  deleted2: "Comment on “words of deleted2”",
};
const LINES: Partial<Record<Stop, string>> = {
  ambiguous: "More than one passage matches",
  lost: "Its words were deleted",
  section: "On the whole section",
};

const state = (page: Page) => page.evaluate(() => (window as any).__commentView.get() as { selectedId: string | null; cardsMode: string });
const unchoose = (page: Page) => page.evaluate(() => (window as any).__commentView.select(null));

const editor = (page: Page) => page.getByRole("textbox", { name: /^Writing editor/ }).first();
/** A comment's card, or its row of the deleted sections' card: beside the page or in the one card, never the box out of sight. */
const item = (page: Page, id: string) =>
  page.locator(`.comment-layer article[data-comment="${id}"]:not(.comment-measure *), .comment-single-card:not([data-state="closing"]) article[data-comment="${id}"]`).first();
const draftBox = (page: Page) => page.getByRole("textbox", { name: "Comment", exact: true });
const marks = (page: Page) => page.locator(".writing-surface .comment-hl-selected:not(.comment-hl-draft)");
const dash = (page: Page, id: string) => page.locator(`.comment-rail .spy-line[data-row-id="${id}"]`);
const footerCount = (page: Page) => page.locator(".pane-footer.bar").getByText(/^\d+ comments? here$/);
const rowCount = (page: Page) => page.locator('.sidebar-bottom-groups .sidebar-group[data-group="comments"] .row-value');
const sectionRow = (page: Page, n: number) => page.locator(".sidebar").getByRole("button", { name: `Section ${n}`, exact: true });

// The old Comments page is never the way (C17 deletes it).
test.afterEach(async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Comments", exact: true })).toHaveCount(0);
});

async function ownKeys(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __COMMENT_VIEW_TEST__: boolean }).__COMMENT_VIEW_TEST__ = true;
    localStorage.setItem("folio.workspace.shortcuts", JSON.stringify({ nextComment: { key: "j", meta: true, alt: true }, previousComment: { key: "k", meta: true, alt: true } }));
  });
}

async function selectWords(page: Page, words: string) {
  const box = editor(page);
  await box.focus();
  await editorCaughtUp(box);
  await box.evaluate((el: any, words) => {
    let from = -1;
    el.editor.state.doc.descendants((n: any, pos: number) => {
      if (from < 0 && n.isText && n.text.includes(words)) from = pos + n.text.indexOf(words);
    });
    if (from < 0) throw new Error(`Words not found: ${words}`);
    el.editor.commands.setTextSelection({ from, to: from + words.length });
  }, words);
  await editorCaughtUp(box);
}

async function palette(page: Page, command: string) {
  await page.keyboard.press("Meta+Shift+p");
  await page.getByRole("combobox", { name: "Search commands" }).fill(command);
  await page.getByRole("option", { name: new RegExp(`^${command}`) }).first().click();
  await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);
}

/** The seeded project with comment view on and a comment being written on `words`, at `width`. */
async function joined(page: Page, width: number, words = "the rest"): Promise<SeededComments> {
  await page.setViewportSize({ width: 2560, height: 900 });
  await ownKeys(page);
  const ids = await seedComments(page);
  await page.keyboard.press(TOGGLE);
  await selectWords(page, words);
  await page.keyboard.press(COMMENT);
  await expect(draftBox(page)).toBeFocused();
  await page.keyboard.type("A draft");
  await selectWords(page, "stand here");
  await page.setViewportSize({ width, height: 900 });
  return ids;
}

/** The comment is chosen, its card (or row) is shown with its line, and the page marks its words or nothing. */
async function reached(page: Page, ids: SeededComments, name: Stop) {
  const id = ids[name]!;
  await expect.poll(async () => (await state(page)).selectedId).toBe(id);
  await expect(item(page, id)).toBeVisible();
  await expect(item(page, id)).toHaveAttribute("aria-label", NAMES[name]);
  if (LINES[name]) await expect(item(page, id)).toContainText(LINES[name]!);
  if (name === "attached" || name === "ticked") {
    await expect(marks(page)).toHaveText(name === "attached" ? "attached words" : "Then");
    await expect(item(page, id)).not.toContainText("Its words");
  } else await expect(marks(page)).toHaveCount(0);
  if (name.startsWith("deleted")) {
    await expect(item(page, ids.deleted!)).toBeVisible();
    await expect(item(page, ids.deleted2!)).toBeVisible();
  }
}

for (const [width, mode] of WIDTHS) {
  test(`every kind, by the rail, by Next and Previous and from the palette: ${mode}`, async ({ page }) => {
    const ids = await joined(page, width);
    await expect.poll(async () => (await state(page)).cardsMode).toBe(mode);
    await page.evaluate(() => (window as any).__commentView.setShowResolved(true));

    for (const name of STOPS) {
      await unchoose(page);
      // The deleted sections have one dash: it opens their one card, and Next walks on to its second row.
      await dash(page, ids[name === "deleted2" ? "deleted" : name]!).click();
      if (name === "deleted2") {
        await reached(page, ids, "deleted");
        await page.keyboard.press(NEXT);
      }
      await reached(page, ids, name);
    }

    await unchoose(page);
    await editor(page).focus();
    for (const name of STOPS) {
      await page.keyboard.press(NEXT);
      await reached(page, ids, name);
    }
    for (const name of [...STOPS].reverse().slice(1)) {
      await page.keyboard.press(PREVIOUS);
      await reached(page, ids, name);
    }

    await unchoose(page);
    await editor(page).focus();
    for (const name of STOPS) {
      await palette(page, "Next comment");
      await reached(page, ids, name);
    }

    // A press on the highlight shows the card.
    await unchoose(page);
    await page.locator(".writing-surface .comment-hl:not(.comment-hl-draft)", { hasText: "attached words" }).click();
    await reached(page, ids, "attached");
  });

  test(`with no open comment, Show resolved still brings the ticked one back: ${mode}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const ids = await seedComments(page, ["ticked"]);
    await page.keyboard.press(TOGGLE);
    await expect.poll(async () => (await state(page)).cardsMode).toBe(mode);
    await expect(item(page, ids.ticked!)).toHaveCount(0);
    // Beside the page there is a tick box for it; in one-card mode the command (View menu, palette) is the way.
    if (mode === "single") await palette(page, "Show resolved");
    else await page.locator(".comment-layer").getByRole("checkbox", { name: "Show resolved (1)" }).check();
    await dash(page, ids.ticked!).click();
    await expect(item(page, ids.ticked!)).toBeVisible();
    await expect(marks(page)).toHaveText("Then");
  });

  test(`a lost comment and a deleted section's, chosen from several pages away, show inside the pane: ${mode}`, async ({ page }) => {
    await ownKeys(page);
    await page.setViewportSize({ width, height: 900 });
    await seedLong(page, { paragraphs: 60, on: [1] });
    const lost = "00000000-0000-4000-b000-000000000091";
    const gone = "00000000-0000-4000-b000-000000000092";
    await page.evaluate(([lost, gone]) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const project = JSON.parse(localStorage.getItem(key)!);
      const base = project.annotations[0];
      const anchor = { version: 1, from: 1, to: 1, entryRevision: 0, prefix: "", suffix: "", status: "detached", lost: true };
      project.annotations.push(
        { ...base, id: lost, quote: "lost words", text: "Lost.", anchor },
        { ...base, id: gone, entryId: "00000000-0000-4000-a000-000000009001", quote: "old words", text: "Deleted.", anchor },
      );
      localStorage.setItem(key, JSON.stringify(project));
    }, [lost, gone] as const);
    await page.reload();
    await expect(editor(page)).toBeVisible();
    await page.keyboard.press(TOGGLE);
    const pane = page.locator(".writer-scroll").first();
    for (const [id, presses] of [[gone, 1], [lost, 2]] as const) {
      await unchoose(page);
      await editor(page).focus();
      await pane.evaluate((el) => void (el.scrollTop = el.scrollHeight));
      for (let k = 0; k < presses; k++) await page.keyboard.press(PREVIOUS);
      await expect(item(page, id)).toBeFocused();
      await expect.poll(async () => {
        const box = await item(page, id).boundingBox();
        const at = (await pane.boundingBox())!;
        return !!box && box.y >= at.y - 0.5 && box.y + box.height <= at.y + at.height + 0.5;
      }).toBe(true);
    }
  });
}

test("a comment being written keeps its text through the widths and another section", async ({ page }) => {
  // "words" is in both sections.
  await joined(page, 2560, "words");
  await expect(draftBox(page)).toHaveValue("A draft");
  for (const width of [1135, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(async () => (await state(page)).cardsMode).toBe(width === 2560 ? "wide" : "single");
    await expect(draftBox(page)).toHaveValue("A draft");
    await expect(draftBox(page)).toHaveCount(1);
  }
  await sectionRow(page, 2).click();
  await expect(editor(page)).toContainText("the last words");
  await expect(draftBox(page)).toHaveCount(0);
  await expect(page.locator(".writing-surface .comment-hl-draft")).toHaveCount(0);
  await sectionRow(page, 1).click();
  await expect(draftBox(page)).toHaveValue("A draft");
  await expect(page.locator(".writing-surface .comment-hl-draft")).toHaveText("words");
});

test("the sidebar row, the rail and the footer agree, and ticking one lowers all three", async ({ page }) => {
  const ids = await joined(page, 2560);
  // Six open: four in the two sections that exist, two of deleted sections, which share the last dash.
  await expect(rowCount(page)).toHaveText("6");
  await expect(page.locator(".comment-rail .spy-line")).toHaveCount(5);
  await expect(footerCount(page)).toHaveText("4 comments here");
  await item(page, ids.attached!).getByRole("checkbox", { name: "Mark as done" }).click();
  await expect(rowCount(page)).toHaveText("5");
  await expect(page.locator(".comment-rail .spy-line")).toHaveCount(4);
  await expect(footerCount(page)).toHaveText("3 comments here");
  await sectionRow(page, 2).click();
  await expect(editor(page)).toContainText("the last words");
  await expect(footerCount(page)).toHaveCount(0);
  await expect(rowCount(page)).toHaveText("5");
});
