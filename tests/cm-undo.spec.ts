import { test, expect, type Page } from "@playwright/test";
import { editorCaughtUp, selectWords } from "./editor-sync";
import { seedSections } from "./helpers/sectionScroll";
import { commentCard, showComments } from "./helpers/commentView";

// Adding a comment and attaching one by hand are steps of undo.

const PRE = "folio.preview.project.";
const WORDS = "Some words, then Echo, and Echo again.";
const para = (...content: unknown[]) => ({ type: "paragraph", content });
const text = (value: string) => ({ type: "text", text: value });

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const undo = (page: Page) => page.keyboard.press("ControlOrMeta+z");
const redo = (page: Page) => page.keyboard.press("ControlOrMeta+Shift+z");

/** What is saved: the order, the words, the footnote markers and where each comment is. */
const stored = (page: Page) =>
  page.evaluate((prefix) => {
    const p = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith(prefix))!)!);
    return {
      order: p.order as string[],
      // A redo may write one newline between paragraphs where the save before it wrote two.
      text: p.entries.map((e: { text: string }) => e.text.replace(/\n+/g, "\n")) as string[],
      markers: JSON.stringify(p.entries).split('"footnoteReference"').length - 1,
      comments: (p.annotations ?? []).map((a: { text: string; quote: string; anchor?: { from: number; to: number; status: string; lost?: true } }) =>
        ({ note: a.text, quote: a.quote, at: a.anchor && [a.anchor.from, a.anchor.to, a.anchor.status, !!a.anchor.lost] })),
    };
  }, PRE);

/** Opens the project again (wait for the save first): the same order, words and comments. */
async function reopen(page: Page) {
  const before = await stored(page);
  await page.reload();
  await expect(editorOf(page)).toBeVisible();
  expect(await stored(page)).toEqual(before);
}

/** One section with these blocks, and what `extra` puts into the saved project. */
async function seed(page: Page, blocks: unknown[], extra: Record<string, unknown> = {}) {
  await page.setViewportSize({ width: 1600, height: 950 });
  await seedSections(page, { count: 1, blocks: () => blocks });
  await page.evaluate(([prefix, extra]) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith(prefix as string))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    for (const a of (extra as { annotations?: { entryId?: string }[] }).annotations ?? []) a.entryId = p.order[0];
    localStorage.setItem(key, JSON.stringify({ ...p, ...(extra as object) }));
  }, [PRE, extra] as const);
  await page.reload();
  await expect(editorOf(page)).toBeVisible();
}

async function addComment(page: Page, note: string, words = "Echo", nth = 0) {
  const [from, to] = await selectWords(editorOf(page), words, nth);
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await page.getByLabel("Comment", { exact: true }).fill(note);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const made = { note, quote: words, at: [from, to, "attached", false] };
  await expect.poll(async () => (await stored(page)).comments).toContainEqual(made);
  return made;
}

/** Comment view on, words selected, the comment chosen, "Attach to selection" on its card. */
async function attachOnCard(page: Page, words: string, nth = 0) {
  await showComments(page);
  const [from, to] = await selectWords(editorOf(page), words, nth);
  const card = commentCard(page, "By hand");
  await card.click();
  await card.getByRole("button", { name: "Attach to selection" }).click();
  await expect.poll(async () => (await stored(page)).comments[0].at).toEqual([from, to, "attached", false]);
  return { note: "By hand", quote: words, at: [from, to, "attached", false] };
}

/** A comment whose words were deleted: lost at the start of the writing. */
const LOST = {
  id: "c-lost", text: "By hand", quote: "gone", resolved: false, createdAt: "2026-12-01T00:00:00.000Z", kind: "comment",
  anchor: { version: 1, from: 1, to: 1, entryRevision: 0, prefix: "", suffix: "", status: "detached", lost: true },
};

test("add a comment, Cmd+Z: it is gone; Shift+Cmd+Z: it is back; the words never change", async ({ page }) => {
  await seed(page, [para(text(WORDS))]);
  const start = await stored(page);
  const made = await addComment(page, "New one");
  await undo(page);
  await expect.poll(() => stored(page)).toEqual(start);
  await reopen(page);
  // The history does not outlive the reload: the comment is added again for the way back.
  await addComment(page, "New one");
  await undo(page);
  await expect.poll(() => stored(page)).toEqual(start);
  await redo(page);
  await expect.poll(() => stored(page)).toEqual({ ...start, comments: [made] });
  await reopen(page);
});

test("add a comment, type a letter, Cmd+Z twice: the letter and the comment are gone", async ({ page }) => {
  await seed(page, [para(text(WORDS))]);
  const start = await stored(page);
  await addComment(page, "New one");
  await editorOf(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("x");
  await expect.poll(async () => (await stored(page)).text).toEqual([WORDS + "x"]);
  await undo(page);
  await expect.poll(async () => (await stored(page)).text).toEqual([WORDS]);
  await undo(page);
  await expect.poll(() => stored(page)).toEqual(start);
  await reopen(page);
});

/** On the first "Echo" of the two, and not sure that it is the one. */
const TWIN = {
  id: "c-twin", text: "By hand", quote: "Echo", resolved: false, createdAt: "2026-12-01T00:00:00.000Z", kind: "comment",
  anchor: { version: 1, from: 18, to: 22, entryRevision: 0, prefix: "", suffix: "", status: "ambiguous" },
};

test("attach from the first of two identical quotes to the second: Cmd+Z, Shift+Cmd+Z and a reload", async ({ page }) => {
  await seed(page, [para(text(WORDS))], { annotations: [{ ...TWIN }] });
  const start = await stored(page);
  expect(start.comments[0].at).toEqual([18, 22, "ambiguous", false]);
  const made = await attachOnCard(page, "Echo", 1);
  expect(made.at).toEqual([28, 32, "attached", false]);
  await undo(page);
  await expect.poll(() => stored(page)).toEqual(start);
  await redo(page);
  await expect.poll(() => stored(page)).toEqual({ ...start, comments: [made] });
  await reopen(page);
});

/** A footnote in the section, deleted in Research: a step that changes the section's words. */
async function deleteTheNote(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Delete footnote", exact: true }).click();
  await expect.poll(async () => (await stored(page)).markers).toBe(0);
}
const NOTED = [para(text("One "), { type: "footnoteReference", attrs: { id: "n1" } }, text(" and Echo end.")), para(text("Echo again."))];
const research = { sources: [], notes: [], footnotes: [{ id: "n1", text: "First note" }] };

test("an older step stays under an attach by hand: Cmd+Z takes the attach first", async ({ page }) => {
  await seed(page, NOTED, { research, annotations: [{ ...LOST }] });
  await deleteTheNote(page);
  const before = await stored(page);
  const made = await attachOnCard(page, "Echo", 1);
  await undo(page);
  await expect.poll(() => stored(page)).toEqual(before);
  await undo(page);
  await expect.poll(async () => (await stored(page)).markers).toBe(1);
  expect((await stored(page)).comments[0].at![2]).toBe("detached");
  await redo(page);
  await expect.poll(async () => (await stored(page)).markers).toBe(0);
  await redo(page);
  await expect.poll(() => stored(page)).toEqual({ ...before, comments: [made] });
});

test("an older step stays under an added comment: Cmd+Z takes the comment first, and the step leaves no comment behind", async ({ page }) => {
  await seed(page, NOTED, { research });
  await deleteTheNote(page);
  const before = await stored(page);
  await addComment(page, "New one", "Echo", 1);
  await undo(page);
  await expect.poll(() => stored(page)).toEqual(before);
  await undo(page);
  await expect.poll(async () => (await stored(page)).markers).toBe(1);
  expect((await stored(page)).comments).toEqual([]);
  await reopen(page);
});

// The typing since is out of reach once the editor is gone; the comment keeps the place it had last.
/** To the Projects page and back: the tab stays open, the editor and its own history do not. */
async function awayAndBack(page: Page) {
  await expect(page.locator(".save-status")).toHaveText("Saved");
  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
  await page.locator(".project-tab button").first().click();
  await expect(editorOf(page)).toBeVisible();
}
async function put(page: Page, words: string, at: number) {
  const editor = editorOf(page);
  await editor.focus();
  await editorCaughtUp(editor);
  const was = (await stored(page)).text[0].length;
  await editor.evaluate((el: any, [words, at]) => el.editor.view.dispatch(el.editor.state.tr.insertText(words as string, at as number)), [words, at] as const);
  await expect.poll(async () => (await stored(page)).text[0].length).toBe(was + words.length);
}
const PASSAGE = "a".repeat(60) + "beta" + "z".repeat(60);
for (const [what, words, text, at, quote, stands] of [
  ["an equal passage put in before it", PASSAGE, PASSAGE, 1, "beta", 185],
] as const)
  test(`add a comment, ${what}, to Projects and back, undo and redo: it is where it was`, async ({ page }) => {
    await seed(page, [para({ type: "text", text: words })]);
    await addComment(page, "New one", "beta");
    await put(page, text, at);
    const there = await stored(page);
    expect(there.comments).toEqual([{ note: "New one", quote, at: [stands, stands + quote.length, "attached", false] }]);
    await awayAndBack(page);
    await editorOf(page).focus();
    await undo(page);
    await expect.poll(() => stored(page)).toEqual({ ...there, comments: [] });
    await redo(page);
    await expect.poll(() => stored(page)).toEqual(there);
    await reopen(page);
  });
