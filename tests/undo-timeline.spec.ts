import { test, expect, type Page } from "@playwright/test";
import type { Editor } from "@tiptap/core";
import { editorCaughtUp } from "./editor-sync";
import { create, togglePageView } from "./pages-helpers";
import { seedSections } from "./helpers/sectionScroll";
import { chooseSetup, closeDocumentSetup, openDocumentSetup, runFromPalette } from "./helpers/documentSetup";
import { addSection } from "./helpers/sidebar";
import { insertFootnote } from "./helpers/research";

// Card B2: the Undo button and the stored history outlive typing, the Projects page and other projects.

const PRE = "folio.preview.project.";
const para = (...content: unknown[]) => ({ type: "paragraph", content });
const text = (value: string) => ({ type: "text", text: value });
const mark = (id: string) => ({ type: "footnoteReference", attrs: { id } });

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const row = (page: Page, title: string | RegExp) => page.locator(".sidebar .entry-row").filter({ hasText: title });
const notice = (page: Page) => page.locator(".notice");
const noticeUndo = (page: Page) => notice(page).getByRole("button", { name: "Undo", exact: true });
const toolbarUndo = (page: Page) => page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: "Undo", exact: true });
const markers = (page: Page) => editorOf(page).locator("[data-footnote-id]");
const deleteNote = (page: Page) => page.getByRole("button", { name: "Delete footnote", exact: true });

const menuUndo = (page: Page) => page.evaluate(() => void window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail: "edit.undo" })));

/** What is saved of the project with this title. */
const stored = (page: Page, title: string) =>
  page.evaluate(([prefix, title]) => {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      const p = JSON.parse(localStorage.getItem(key)!);
      if (p.title !== title) continue;
      return {
        sections: p.order.map((id: string) => p.entries.find((e: { id: string }) => e.id === id).title).join("|"),
        text: p.entries.map((e: { text: string }) => e.text).join("|"),
        notes: (p.research?.footnotes ?? []).map((n: { text: string }) => n.text).join("|"),
        noteCount: (p.research?.footnotes ?? []).length,
        markers: JSON.stringify(p.entries).split('"footnoteReference"').length - 1,
        paper: p.pageLayout?.paper ?? "letter",
      };
    }
    return null;
  }, [PRE, title] as const);

/** Two sections ("Scroll trial"); the first holds the notes n1 and n2. */
async function seedNotes(page: Page) {
  await page.setViewportSize({ width: 1600, height: 950 });
  await seedSections(page, { count: 2, blocks: (i) => (i ? [para(text("Second."))] : [para(text("One "), mark("n1"), text(" and "), mark("n2"), text(" end.")), para(text("Middle.")), para(text("Last."))]) });
  await page.evaluate((prefix) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith(prefix))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.research = { sources: [], notes: [], footnotes: [{ id: "n1", text: "First note" }, { id: "n2", text: "Second note" }] };
    localStorage.setItem(key, JSON.stringify(p));
  }, PRE);
  await page.reload();
  await expect(markers(page)).toHaveCount(2);
}
async function notesTab(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await expect(deleteNote(page)).toHaveCount(2);
}
async function typeAtEnd(page: Page, words: string) {
  await editorOf(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(words);
  await expect(editorOf(page)).toContainText(words);
}
const deleteSection = (page: Page) => page.getByRole("button", { name: "Delete section", exact: true }).click();
/** Replaces `word` by `by` through the project search, and empties the search box again. */
async function replaceInProject(page: Page, word: string, by: string) {
  const search = page.getByRole("textbox", { name: "Search project" });
  await search.fill(word);
  await page.locator(".find-hits").getByRole("button", { name: "Replace in project..." }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Replace with").fill(by);
  await dialog.getByRole("button", { name: "Replace all" }).click();
  await search.fill("");
}

test("delete a note, type in its section, press Undo in the notice: the reason shows and nothing changes", async ({ page }) => {
  await seedNotes(page);
  await notesTab(page);
  await deleteNote(page).first().click();
  await expect(notice(page)).toHaveText(/^Deleted footnote\./);
  await typeAtEnd(page, " typed");
  await noticeUndo(page).click();
  await expect(notice(page)).toHaveText("Could not undo “Delete footnote”. Later typing in this section is in the way.");
  await expect(noticeUndo(page)).toHaveCount(0);
  await expect(markers(page)).toHaveCount(1);
  await expect.poll(() => stored(page, "Scroll trial")).toMatchObject({ notes: "Second note", markers: 1 });
  expect((await stored(page, "Scroll trial"))!.text).toContain(" typed");
});

test("type in a note, click away, come back, type, one toolbar Undo takes only the second visit", async ({ page }) => {
  await seedNotes(page);
  const field = page.getByRole("textbox", { name: "Footnote 1 text" });
  for (const words of [" one", " two"]) {
    await page.getByRole("region", { name: /^Footnotes/ }).getByRole("button", { name: /^First note/ }).click();
    await expect(field).toBeFocused();
    await page.keyboard.press("Meta+ArrowRight"); // End moves nothing in WebKit
    await page.keyboard.type(words);
    await editorOf(page).locator("p").first().click();
    await expect(field).toHaveCount(0);
  }
  await expect.poll(async () => (await stored(page, "Scroll trial"))!.notes).toBe("First note one two|Second note");
  await toolbarUndo(page).click();
  await expect.poll(async () => (await stored(page, "Scroll trial"))!.notes).toBe("First note one|Second note");
  await toolbarUndo(page).click();
  await expect.poll(async () => (await stored(page, "Scroll trial"))!.notes).toBe("First note|Second note");
});

test("the notice of a deleted section is gone after leaving the project and a click cannot undo anything in the other project", async ({ page }) => {
  await create(page, "First");
  await addSection(page, "Extra");
  await deleteSection(page);
  await expect(noticeUndo(page)).toBeVisible();
  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Second");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await typeAtEnd(page, "Words of the second");
  await expect(notice(page)).toHaveCount(0);
  await expect.poll(() => stored(page, "First")).toMatchObject({ sections: "Opening" });
});

test("the Undo button stays after a typed letter", async ({ page }) => {
  await create(page, "First");
  await addSection(page, "Extra");
  await deleteSection(page);
  await expect(notice(page)).toHaveText("Deleted “Extra”.Undo");
  await typeAtEnd(page, "x");
  await expect(noticeUndo(page)).toBeVisible();
  await noticeUndo(page).click();
  await expect(notice(page)).toHaveCount(0);
  await expect.poll(() => stored(page, "First")).toMatchObject({ sections: "Opening|Extra", text: "x|" });
  await expect(editorOf(page)).toBeVisible();
});

test("history survives the Projects page and a second project", async ({ page }) => {
  await create(page, "First");
  await addSection(page, "Extra");
  await deleteSection(page);
  await expect(row(page, "Extra")).toHaveCount(0);
  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Second");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(row(page, "Opening")).toBeVisible();
  await expect(toolbarUndo(page)).toBeDisabled();
  await page.locator(".project-tab").getByRole("button", { name: "First", exact: true }).click();
  await expect(page.locator(".project-tab.active")).toContainText("First");
  await toolbarUndo(page).click();
  await expect.poll(() => stored(page, "First")).toMatchObject({ sections: "Opening|Extra" });

  // Closed and opened again: a new history.
  await deleteSection(page);
  await expect(toolbarUndo(page)).toBeEnabled();
  await page.locator(".project-tab.active").getByRole("button", { name: /^Close/ }).click();
  await page.getByRole("button", { name: "First", exact: true }).first().click();
  await expect(editorOf(page)).toBeVisible();
  await expect(toolbarUndo(page)).toBeDisabled();
});

test("the caret stays in its paragraph when Cmd+Z puts a note back above it", async ({ page }) => {
  await seedNotes(page);
  await notesTab(page);
  await deleteNote(page).first().click();
  await expect(markers(page)).toHaveCount(1);
  const middle = editorOf(page).locator("p").filter({ hasText: "Middle." });
  await middle.click();
  await page.keyboard.press("Meta+ArrowRight"); // End moves nothing in WebKit
  await editorCaughtUp(editorOf(page));
  await page.keyboard.press("ControlOrMeta+z");
  await expect(markers(page)).toHaveCount(2);
  await expect(editorOf(page)).toBeFocused();
  await editorCaughtUp(editorOf(page));
  await page.keyboard.type("x");
  await expect(middle).toHaveText("Middle.x");
});

test("the Undo of a replacement is gone once another project is open, and that project keeps its own", async ({ page }) => {
  await create(page, "First");
  await typeAtEnd(page, "draft one");
  await replaceInProject(page, "draft", "final");
  await expect(notice(page)).toContainText("Replaced 1");
  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Second");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await typeAtEnd(page, "draft two");
  await replaceInProject(page, "draft", "final");
  await expect(notice(page)).toContainText("Replaced 1");
  await page.locator(".project-tab").filter({ hasText: "First" }).getByRole("button").first().click();
  await expect(editorOf(page)).toHaveText("final one");
  await expect(notice(page)).toHaveCount(0);
  await toolbarUndo(page).click();
  await expect(editorOf(page)).toHaveText("draft one");
  await expect.poll(async () => (await stored(page, "First"))!.text).toBe("draft one");
  expect((await stored(page, "Second"))!.text).toBe("final two");
});

for (const letter of ["", "x"])
  test(`an empty note deleted with Backspace${letter && ", then a letter"}: Cmd+Z brings mark and note back, and the keyboard stays in the text`, async ({ page }) => {
    await create(page, "First");
    await typeAtEnd(page, "Words");
    await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
    await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
    await insertFootnote(page);
    await expect.poll(() => stored(page, "First")).toMatchObject({ markers: 1, noteCount: 1 });
    await page.getByLabel("Footnote 1 text").first().focus();
    await page.keyboard.press("Backspace");
    await expect(markers(page)).toHaveCount(0);
    await expect(editorOf(page)).toBeFocused();
    if (letter) {
      await page.keyboard.type(letter);
      await expect.poll(() => stored(page, "First")).toMatchObject({ text: "Wordsx", markers: 0, noteCount: 0 });
      await page.keyboard.press("ControlOrMeta+z");
    }
    await expect.poll(() => stored(page, "First")).toMatchObject({ text: "Words", markers: 0, noteCount: 0 });
    await page.keyboard.press("ControlOrMeta+z");
    await expect(markers(page)).toHaveCount(1);
    await page.waitForTimeout(300);
    await expect(editorOf(page)).toBeFocused();
    await expect.poll(() => stored(page, "First")).toMatchObject({ text: "Words", markers: 1, noteCount: 1 });
  });

test("Undo in the middle of a composed letter changes nothing and says so; afterwards it takes the letter back", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium" || process.env.PW_BROWSER === "webkit", "only Chromium lets a test compose a letter");
  await create(page, "First");
  await typeAtEnd(page, "Words ");
  await page.waitForTimeout(700);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "かな", selectionStart: 2, selectionEnd: 2 });
  await expect(editorOf(page)).toHaveText("Words かな");
  await menuUndo(page);
  await expect(notice(page)).toHaveText("Finish the letter you are typing, then try again.");
  await expect(editorOf(page)).toHaveText("Words かな");
  await cdp.send("Input.insertText", { text: "仮名" });
  await expect(editorOf(page)).toHaveText("Words 仮名");
  await expect.poll(async () => (await stored(page, "First"))!.text).toBe("Words 仮名");
  await editorCaughtUp(editorOf(page));
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await stored(page, "First"))!.text.trimEnd()).toBe("Words");
  await expect(editorOf(page)).toHaveText(/^Words\s*$/);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(async () => (await stored(page, "First"))!.text).toBe("Words 仮名");
});

test("a click on the tab of the project on screen keeps its history", async ({ page }) => {
  await create(page, "First");
  await addSection(page, "Extra");
  await deleteSection(page);
  await page.locator(".project-tab.active button").first().click();
  await page.waitForTimeout(600);
  await toolbarUndo(page).click();
  await expect(row(page, "Extra")).toBeVisible();
});

test("Paper changed, Page view turned over, then Cmd+Z: Paper is back and the view stays", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await create(page, "First");
  await openDocumentSetup(page, "paper");
  await chooseSetup(page, "paper", "A4");
  await closeDocumentSetup(page);
  await expect.poll(async () => (await stored(page, "First"))!.paper).toBe("a4");
  const view = page.locator(".editor-viewport").first();
  const was = /is-paged/.test((await view.getAttribute("class"))!);
  await togglePageView(page);
  await expect(view).toHaveClass(was ? /is-continuous/ : /is-paged/);
  await editorOf(page).click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await stored(page, "First"))!.paper).toBe("letter");
  await expect(view).toHaveClass(was ? /is-continuous/ : /is-paged/);
});

test("two notes deleted within a second are two steps", async ({ page }) => {
  await seedNotes(page);
  await notesTab(page);
  const ms = await page.evaluate(async () => {
    const buttons = () => [...document.querySelectorAll("button")].filter((b) => b.textContent!.trim() === "Delete footnote");
    buttons()[0].click();
    const from = performance.now();
    while (buttons().length > 1 && performance.now() - from < 900) await new Promise((done) => setTimeout(done, 5));
    buttons()[0].click();
    return performance.now() - from;
  });
  expect(ms).toBeLessThan(900);
  await expect(deleteNote(page)).toHaveCount(0);
  await toolbarUndo(page).click();
  await expect.poll(() => stored(page, "Scroll trial")).toMatchObject({ notes: "Second note", markers: 1 });
  await expect(markers(page)).toHaveCount(1);
  await toolbarUndo(page).click();
  await expect.poll(() => stored(page, "Scroll trial")).toMatchObject({ notes: "First note|Second note", markers: 2 });
  await expect(markers(page)).toHaveCount(2);
});

test("a hold that begins while a note is being deleted: the page and the project keep the same markers", async ({ page }) => {
  await page.addInitScript(() => void ((window as unknown as { __SAVE_GATE_TEST__: boolean }).__SAVE_GATE_TEST__ = true));
  await seedNotes(page);
  await notesTab(page);
  await page.evaluate(async () => {
    const w = window as unknown as { __saveGate: { holdEdits(): Promise<() => void> }; __release: () => void };
    const button = [...document.querySelectorAll("button")].find((b) => b.textContent!.trim() === "Delete footnote")!;
    // Pressed at the very moment of the hold, which takes the keyboard away first: before that a hold rests a moment.
    button.focus();
    button.addEventListener("blur", () => button.click(), { once: true });
    w.__release = await w.__saveGate.holdEdits();
  });
  await page.waitForTimeout(1000);
  await expect(markers(page)).toHaveCount(2);
  await page.evaluate(() => (window as unknown as { __release: () => void }).__release());
  await typeAtEnd(page, "x");
  await expect.poll(async () => (await stored(page, "Scroll trial"))!.text).toContain("x");
  expect(await stored(page, "Scroll trial")).toMatchObject({ notes: "First note|Second note", markers: 2 });
});

test("Undo and Redo pressed during a hold change nothing, and the next letter goes on from the same words", async ({ page }) => {
  await page.addInitScript(() => void ((window as unknown as { __SAVE_GATE_TEST__: boolean }).__SAVE_GATE_TEST__ = true));
  await seedNotes(page);
  type Held = { __saveGate: { holdEdits(): Promise<() => void> }; __release: () => void };
  const heldPress = async (key: string) => {
    await page.evaluate(async () => { const w = window as unknown as Held; w.__release = await w.__saveGate.holdEdits(); });
    await page.keyboard.press(key);
    await page.waitForTimeout(300);
    await page.evaluate(() => (window as unknown as Held).__release());
  };
  await editorOf(page).locator("p").last().click();
  await page.keyboard.press("Meta+ArrowRight"); // End moves nothing in WebKit
  await editorCaughtUp(editorOf(page));
  await page.keyboard.type(" new");
  await expect(editorOf(page)).toContainText("Last. new");
  await heldPress("ControlOrMeta+z");
  await expect(editorOf(page)).toContainText("Last. new");
  await page.keyboard.type("!"); // the release gave the text its keyboard and its caret back
  await expect.poll(async () => (await stored(page, "Scroll trial"))!.text).toContain("Last. new!");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editorOf(page)).not.toContainText("!");
  const words = await editorOf(page).textContent();
  await heldPress("ControlOrMeta+Shift+z");
  await expect(editorOf(page)).toHaveText(words!);
});

test("a comment made after a note was deleted is undone first, then the note comes back", async ({ page }) => {
  await seedNotes(page);
  await notesTab(page);
  await deleteNote(page).first().click();
  await editorOf(page).locator("p").last().dblclick({ position: { x: 12, y: 10 } });
  await editorCaughtUp(editorOf(page));
  await page.getByRole("button", { name: "Comment on selection" }).first().click();
  await page.getByLabel("Comment", { exact: true }).fill("Check this");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  // C4: the comment is a step of its own, and newer: the deletion's notice is gone (K6.5) and the comment goes first.
  await expect(noticeUndo(page)).toHaveCount(0);
  const comment = () => page.evaluate((prefix) => {
    const p = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith(prefix))!)!);
    return { notes: p.research.footnotes.length, quote: p.annotations?.[0]?.quote, status: p.annotations?.[0]?.anchor.status };
  }, PRE);
  await expect.poll(comment).toEqual({ notes: 1, quote: "Last", status: "attached" });
  await toolbarUndo(page).click();
  await expect.poll(comment).toEqual({ notes: 1 });
  await toolbarUndo(page).click();
  await expect(markers(page)).toHaveCount(2);
  await expect.poll(comment).toEqual({ notes: 2 });
});

async function deleteUndoAndOpenHistory(page: Page) {
  await row(page, "Section 2").locator(".entry-main").click();
  await deleteSection(page);
  await expect(row(page, "Section 2")).toHaveCount(0);
  await toolbarUndo(page).click();
  await expect(row(page, "Section 2")).toHaveCount(1);
  await expect(toolbarRedo(page)).toBeEnabled();
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
}

test("Redo from before a version was restored is gone", async ({ page }) => {
  await seedNotes(page);
  await deleteUndoAndOpenHistory(page);
  await page.locator(".versions").getByRole("button", { name: /Before deleting/ }).first().click();
  await page.getByRole("button", { name: "Restore this version" }).click();
  await expect(notice(page)).toContainText("Version restored");
  await expect(toolbarRedo(page)).toBeDisabled();
});

test("Redo from before a version with other words was restored is gone", async ({ page }) => {
  await seedNotes(page);
  // The case above restores a version that reads like the project (no step); this one is a step.
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill("Early");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await typeAtEnd(page, " later");
  await deleteUndoAndOpenHistory(page);
  await page.locator(".versions").getByRole("button", { name: /Early/ }).first().click();
  await page.getByRole("button", { name: "Restore this version" }).click();
  await expect(notice(page)).toContainText("Version restored");
  await expect(toolbarRedo(page)).toBeDisabled();
});

test("the caret stays in its paragraph after Undo in the notice or in the toolbar", async ({ page }) => {
  await seedNotes(page);
  await notesTab(page);
  for (const undo of [noticeUndo, toolbarUndo]) {
    await deleteNote(page).first().click();
    await expect(markers(page)).toHaveCount(1);
    await editorOf(page).locator("p").filter({ hasText: "Middle." }).click();
    await page.keyboard.press("Meta+ArrowRight"); // End moves nothing in WebKit
    await editorCaughtUp(editorOf(page));
    await undo(page).click();
    await expect(markers(page)).toHaveCount(2);
    await editorCaughtUp(editorOf(page));
    await expect.poll(async () => editorOf(page).evaluate((el) => {
      const { $from } = (el as unknown as { editor: { state: { selection: { $from: { parent: { textContent: string }; parentOffset: number } } } } }).editor.state.selection;
      return [$from.parent.textContent, $from.parentOffset];
    })).toEqual(["Middle.", 7]);
  }
  await page.keyboard.type("X");
  await expect(editorOf(page).locator("p").filter({ hasText: "Middle." })).toHaveText("Middle.X");
});

// Card B3: Cmd+Z, the toolbar and the palette go back in the order things were done, typing and project changes in one list.

type Section = { title: string; text: string };
/** The saved project: the sections and the fragments in order, with their words. */
const everything = (page: Page) =>
  page.evaluate((prefix) => {
    const p = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith(prefix))!)!);
    const line = (e: Section) => `${e.title}: ${e.text}`;
    return {
      sections: p.order.map((id: string) => line(p.entries.find((e: { id: string }) => e.id === id))) as string[],
      fragments: p.entries.filter((e: { kind: string }) => e.kind === "fragment").map(line) as string[],
    };
  }, PRE);
/**
 * All that is saved of the project, but for the stamps, and what is stored in two ways that say the same: an empty list
 * or none, the empty attributes that only an editor writes, and one newline or two between the paragraphs of the plain text.
 */
const wholeProject = (page: Page) =>
  page.evaluate((prefix) => {
    const stamps = ["revision", "updatedAt", "contentRevision", "entryRevision"];
    const mayBeEmpty = ["attrs", "annotations", "research", "sources", "notes", "footnotes"];
    return JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith(prefix))!)!, (key, value) =>
      stamps.includes(key) || value === null || (mayBeEmpty.includes(key) && !Object.keys(value).length) ? undefined
        : key === "text" && typeof value === "string" ? value.replace(/\n+/g, "\n") : value);
  }, PRE);
/** Cmd+Z through all of `states` to the first, Shift+Cmd+Z to the last, and both once more. */
async function thereAndBack(page: Page, states: unknown[]) {
  for (const round of [1, 2]) {
    for (let at = states.length - 2; at >= 0; at--) {
      await page.keyboard.press("ControlOrMeta+z");
      await expect.poll(() => wholeProject(page), { message: `round ${round}, Undo to ${at}` }).toEqual(states[at]);
    }
    for (let at = 1; at < states.length; at++) {
      await page.keyboard.press("ControlOrMeta+Shift+z");
      await expect.poll(() => wholeProject(page), { message: `round ${round}, Redo to ${at}` }).toEqual(states[at]);
    }
  }
  await expect(notice(page).filter({ hasText: "Could not" })).toHaveCount(0);
}
async function newSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await everything(page)).sections.join()).toContain(title + ": ");
}
/** Every section editor on the page holds what is saved (its marks and attributes too). */
const pageIsSaved = (page: Page) =>
  expect.poll(() => page.evaluate((prefix) => {
    const p = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith(prefix))!)!);
    const surfaces = [...document.querySelectorAll<HTMLElement & { editor: Editor }>(".writing-surface")];
    if (!surfaces.length) return "no editor";
    // Through the schema: what no editor has written yet is saved without the attributes an editor adds.
    const saved = (s: { editor: Editor }) => p.entries.some((e: { content: object }) => s.editor.schema.nodeFromJSON(e.content).eq(s.editor.state.doc));
    return surfaces.every(saved) ? "same" : "different";
  }, PRE), { timeout: 10_000 }).toBe("same");
/** Reload, then the sidebar's order and the words of every section, each read from the page. */
async function afterReload(page: Page, now: { sections: string[]; fragments: string[] }) {
  await expect.poll(() => everything(page), { timeout: 10_000 }).toEqual(now);
  await pageIsSaved(page);
  await page.reload();
  await expect(anyEditor(page)).toBeVisible();
  expect(await everything(page)).toEqual(now);
  const titles = now.sections.map((line) => line.split(": ")[0]);
  await expect(page.locator('.sidebar-groups [data-group="manuscript"] .entry-row .entry-main > span')).toHaveText(titles);
  for (const line of now.sections) {
    const [title, words] = line.split(": ");
    await row(page, title).first().locator(".entry-main").click();
    await expect(page.locator(".writing-surface").filter({ hasText: words }).first()).toBeVisible();
  }
}
const anyEditor = (page: Page) => page.getByRole("textbox", { name: /Writing editor/ }).first();
const toolbarRedo = (page: Page) => page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: "Redo", exact: true });
/** The caret at the end of the first section's first paragraph. */
async function caretInFirst(page: Page) {
  await anyEditor(page).locator("p").first().click();
  await page.keyboard.press("Meta+ArrowRight"); // End moves nothing in WebKit
  await editorCaughtUp(anyEditor(page));
}
/** Deletes the fragment by its sidebar row's menu and gives the text its keyboard back, all within a few frames. */
const quickDeleteFragment = (page: Page) =>
  page.evaluate(async () => {
    const [text, row] = [document.activeElement as HTMLElement, document.querySelector('.sidebar [data-group="fragments"] .entry-main')!];
    const { left, top } = row.getBoundingClientRect();
    row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: left + 5, clientY: top + 5 }));
    const item = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((i) => i.textContent === "Delete");
    const until = async (done: () => unknown) => { while (!done()) await new Promise(requestAnimationFrame); };
    await until(item);
    item()!.click();
    await until(() => !item() && !document.querySelector('.sidebar [data-group="fragments"] .entry-main'));
    text.focus();
  });
/** A click that takes no time and leaves the focus where it is. */
const quickClick = (page: Page, name: string) =>
  page.evaluate((name) => [...document.querySelectorAll<HTMLElement>("button")].find((b) => (b.getAttribute("aria-label") ?? b.title) === name)!.click(), name);

for (const scroll of [false, true])
  test.describe(scroll ? "Scroll through sections" : "one section at a time", () => {
    const start = async (page: Page, count = 2) => {
      await page.setViewportSize({ width: 1600, height: 950 });
      await seedSections(page, { count, scroll, fragments: 1 });
      await caretInFirst(page);
      return everything(page);
    };

    test("a letter, a deleted fragment, a letter: the key, the toolbar and the palette take them back and put them back in order", async ({ page }) => {
      const states = [await start(page)];
      await page.keyboard.type("a");
      await quickDeleteFragment(page);
      await page.keyboard.type("b");
      const [first] = states;
      const words = (extra: string) => [first.sections[0] + extra, first.sections[1]];
      states.push(
        { sections: words("a"), fragments: first.fragments },
        { sections: words("a"), fragments: [] },
        { sections: words("ab"), fragments: [] },
      );
      const is = (n: number, what: string) => expect.poll(() => everything(page), { message: what, timeout: 10_000 }).toEqual(states[n]);
      await is(3, "all three done");
      await page.keyboard.press("ControlOrMeta+z");
      await is(2, "Cmd+Z takes the second letter");
      await toolbarUndo(page).click();
      await is(1, "the toolbar brings the fragment back");
      await runFromPalette(page, "Undo");
      await is(0, "the palette takes the first letter");
      await expect(toolbarUndo(page)).toBeDisabled();
      await pageIsSaved(page);
      await page.keyboard.press("ControlOrMeta+Shift+z");
      await is(1, "Shift+Cmd+Z puts the first letter back");
      await toolbarRedo(page).click();
      await is(2, "the toolbar deletes the fragment again");
      await runFromPalette(page, "Redo");
      await is(3, "the palette puts the second letter back");
      await expect(toolbarRedo(page)).toBeDisabled();
      await afterReload(page, states[3]);
    });

    test("Move to Fragments, a letter, two Cmd+Z, two Shift+Cmd+Z: the start, then the end", async ({ page }) => {
      const first = await start(page);
      for (let i = 0; i < 5; i++) await page.keyboard.press("Shift+ArrowLeft"); // "text."
      await editorCaughtUp(anyEditor(page));
      await page.keyboard.press("ControlOrMeta+Shift+m");
      await expect.poll(async () => (await everything(page)).fragments.length).toBe(2);
      await anyEditor(page).evaluate((el: HTMLElement) => el.focus());
      await page.keyboard.type("b");
      const last = { sections: ["Section 1: Section 1 body b", first.sections[1]], fragments: [first.fragments[0], "text.: text."] };
      await expect.poll(() => everything(page)).toEqual(last);
      await page.keyboard.press("ControlOrMeta+z");
      await expect.poll(() => everything(page)).toEqual({ ...last, sections: ["Section 1: Section 1 body ", first.sections[1]] });
      await page.keyboard.press("ControlOrMeta+z");
      await expect.poll(() => everything(page)).toEqual(first);
      await pageIsSaved(page);
      await page.keyboard.press("ControlOrMeta+Shift+z");
      await page.keyboard.press("ControlOrMeta+Shift+z");
      await afterReload(page, last);
    });

    test("a deleted section, typing, three Cmd+Z: the typing goes, the section is back, and nothing more happens", async ({ page }) => {
      const first = await start(page, 3);
      await row(page, "Section 2").first().locator(".entry-main").click();
      await expect(page.locator(".writing-surface").filter({ hasText: "Section 2 body text." }).first()).toBeVisible();
      await quickClick(page, "Delete section");
      await expect(row(page, "Section 2")).toHaveCount(0);
      const near = page.locator(".writing-surface").first();
      await near.locator("p").first().click();
      await page.keyboard.press("Meta+ArrowRight");
      await page.keyboard.type("xyz");
      await expect.poll(async () => (await everything(page)).sections.join("|")).toContain("xyz");
      await page.keyboard.press("ControlOrMeta+z");
      await expect.poll(async () => (await everything(page)).sections).toEqual([first.sections[0], first.sections[2]]);
      await page.keyboard.press("ControlOrMeta+z");
      await expect.poll(() => everything(page)).toEqual(first);
      await page.keyboard.press("ControlOrMeta+z");
      await afterReload(page, first);
    });

    test("typing, then a Replace in project that changes it too: two Cmd+Z give the start, two Shift+Cmd+Z the end", async ({ page }) => {
      const first = await start(page);
      await page.keyboard.type(" body");
      await replaceInProject(page, "body", "main");
      const last = { sections: ["Section 1: Section 1 main text. main", "Section 2: Section 2 main text."], fragments: first.fragments };
      await expect.poll(() => everything(page)).toEqual(last);
      await anyEditor(page).locator("p").first().click();
      await page.keyboard.press("ControlOrMeta+z");
      await expect.poll(() => everything(page)).toEqual({ ...first, sections: [first.sections[0] + " body", first.sections[1]] });
      await page.keyboard.press("ControlOrMeta+z");
      await expect.poll(() => everything(page)).toEqual(first);
      await pageIsSaved(page);
      await page.keyboard.press("ControlOrMeta+Shift+z");
      await page.keyboard.press("ControlOrMeta+Shift+z");
      await afterReload(page, last);
    });

    for (const end of ["heading"]) test(`a section that ends in a ${end}: Replace in project, a letter, two Cmd+Z give the start, two Shift+Cmd+Z the end`, async ({ page }) => {
      await page.setViewportSize({ width: 1600, height: 950 });
      const heading = { type: "heading", attrs: { level: 2 }, content: [text("A body")] };
      const list = { type: "bulletList", content: [{ type: "listItem", content: [para(text("A body"))] }] };
      await seedSections(page, { count: 2, scroll, blocks: (i) => (i ? [para(text("Other."))] : [para(text("Here.")), end === "list" ? list : heading]) });
      const last = anyEditor(page).locator(end === "list" ? "li" : "h2");
      // The editor's own empty last line is no word: it is on the page all along, and saved with the first letter.
      const words = async () => (await everything(page)).sections[0].trim().replace(/\n+/g, "\n");
      await replaceInProject(page, "body", "main");
      await expect.poll(words).toBe("Section 1: Here.\nA main");
      await caretInFirst(page);
      await page.keyboard.type("x");
      await expect.poll(words).toBe("Section 1: Here.x\nA main");
      await page.keyboard.press("ControlOrMeta+z");
      await expect.poll(words).toBe("Section 1: Here.\nA main");
      await page.keyboard.press("ControlOrMeta+z");
      await expect.poll(words).toBe("Section 1: Here.\nA body");
      await expect(notice(page).filter({ hasText: "Could not" })).toHaveCount(0);
      await expect(last).toHaveText("A body");
      await page.keyboard.press("ControlOrMeta+Shift+z");
      await page.keyboard.press("ControlOrMeta+Shift+z");
      await expect.poll(words).toBe("Section 1: Here.x\nA main");
      await expect(last).toHaveText("A main");
      await expect(anyEditor(page).locator("p").first()).toHaveText("Here.x");
    });

    if (scroll) test("a section split at the end of a heading, a letter there and one in the section after: three Cmd+Z give the start, three Shift+Cmd+Z the end", async ({ page }) => {
      await page.setViewportSize({ width: 1600, height: 950 });
      const heading = { type: "heading", attrs: { level: 2 }, content: [text("Head")] };
      await seedSections(page, { count: 2, scroll, blocks: (i) => (i ? [para(text("Other."))] : [para(text("Here.")), heading, para(text("Tail."))]) });
      const words = async () => (await everything(page)).sections.map((s) => s.trim().replace(/\n+/g, "\n"));
      const endOf = async (saying: string) => {
        await page.locator(".writing-surface :is(p, h2)").filter({ hasText: saying }).click();
        await page.keyboard.press("Meta+ArrowRight");
      };
      const first = await words();
      await endOf("Head");
      await editorCaughtUp(anyEditor(page));
      await runFromPalette(page, "Split section at cursor");
      // Section 1 now ends in its heading: its editor holds the empty last line, and saves it with the letter.
      const split = ["Section 1: Here.\nHead", "New section: \nTail.", "Section 2: Other."];
      await expect.poll(words).toEqual(split);
      await endOf("Here.");
      await page.keyboard.type("x");
      const one = ["Section 1: Here.x\nHead", split[1], split[2]];
      await expect.poll(words).toEqual(one);
      await endOf("Other.");
      await page.keyboard.type("y");
      const last = [one[0], one[1], "Section 2: Other.y"];
      await expect.poll(words).toEqual(last);
      for (const state of [one, split, first]) {
        await page.keyboard.press("ControlOrMeta+z");
        await expect.poll(words).toEqual(state);
      }
      for (const state of [split, one, last]) {
        await page.keyboard.press("ControlOrMeta+Shift+z");
        await expect.poll(words).toEqual(state);
      }
      await expect(notice(page).filter({ hasText: "Could not" })).toHaveCount(0);
    });

    for (const way of ["a new section", "a split"]) test(`${way}, typing in it${scroll ? " and a letter in the first section" : ""}: Cmd+Z to the start, Shift+Cmd+Z to the end, and the project is the same at every step`, async ({ page }) => {
      await start(page);
      const texts = async () => (await everything(page)).sections;
      const whole = () => wholeProject(page);
      const states = [await whole()];
      const before = await texts();
      const at = way === "a split" ? 1 : 2; // where the section stands
      if (way === "a split") {
        for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowLeft"); // before "text."
        await editorCaughtUp(anyEditor(page));
        await runFromPalette(page, "Split section at cursor");
      } else {
        await newSection(page, "Added");
      }
      await expect.poll(texts).toHaveLength(3);
      states.push(await whole());
      const title = (await texts())[at].split(": ")[0];
      const added = scroll ? page.locator(".writing-surface").nth(at) : anyEditor(page);
      await row(page, title).first().locator(".entry-main").click();
      await expect(added).toHaveText(way === "a split" ? "text." : "");
      await added.click();
      await page.keyboard.press("Meta+ArrowRight");
      for (const words of ["one", " two"]) {
        await page.keyboard.type(words);
        await expect.poll(async () => (await texts())[at]).toContain(words);
        states.push(await whole());
        await page.waitForTimeout(700); // typing after a rest is a step of its own
      }
      if (scroll) { // the letter's editor stays; its section is not the one that goes
        await caretInFirst(page);
        await page.keyboard.type("y");
        await expect.poll(async () => (await texts())[0]).toMatch(/y$/);
        states.push(await whole());
        await added.click();
      }
      for (const _round of [1, 2]) {
        for (const state of states.slice(0, -1).reverse()) {
          await page.keyboard.press("ControlOrMeta+z");
          await expect.poll(whole).toEqual(state);
        }
        expect(await texts()).toEqual(before);
        for (const state of states.slice(1)) {
          await page.keyboard.press("ControlOrMeta+Shift+z");
          await expect.poll(whole).toEqual(state);
        }
      }
      await expect(toolbarRedo(page)).toBeDisabled();
      await expect(notice(page).filter({ hasText: "Could not" })).toHaveCount(0);
      await row(page, title).first().locator(".entry-main").click();
      await expect(added).toContainText("one two");
      await pageIsSaved(page);
    });

    test("a new section with words, a footnote with its text and a comment whose words are then deleted: all of it goes with Cmd+Z and comes back with Shift+Cmd+Z", async ({ page }) => {
      await start(page);
      const saved = () => wholeProject(page);
      const states = [await saved()];
      const did = async (what: string, there: (p: string) => boolean) => {
        await expect.poll(async () => there(JSON.stringify(await saved())), { message: what }).toBe(true);
        states.push(await saved());
        await page.waitForTimeout(700); // typing after a rest is a step of its own
      };
      await newSection(page, "Added");
      const added = scroll ? page.locator(".writing-surface").nth(2) : anyEditor(page);
      await expect(added).toHaveText("");
      await did("the section", (p) => p.includes('"Added"'));
      await added.click();
      await page.keyboard.type("Echo one");
      await did("the words", (p) => p.includes("Echo one"));
      await editorCaughtUp(added);
      await runFromPalette(page, "Insert footnote");
      await expect(added.locator("[data-footnote-id]")).toHaveCount(1);
      await did("the note", (p) => p.includes("footnoteReference"));
      const field = page.getByRole("textbox", { name: /^Footnote \d+ text$/ });
      if (!(await field.count())) await page.getByRole("region", { name: /^Footnotes/ }).getByRole("button").first().click();
      await field.first().click();
      await page.keyboard.type("Said there");
      await did("the note's text", (p) => p.includes("Said there"));
      const choose = async () => {
        await added.focus();
        await editorCaughtUp(added);
        await added.evaluate((el: HTMLElement & { editor?: Editor }) => void el.editor!.commands.setTextSelection({ from: 1, to: 5 }));
        await editorCaughtUp(added);
      };
      await choose();
      await page.getByRole("button", { name: "Comment on selection" }).click();
      await page.getByLabel("Comment", { exact: true }).fill("Why this word?");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await did("the comment", (p) => p.includes("Why this word?"));
      await choose();
      await page.keyboard.press("Backspace");
      await did("the comment's words gone", (p) => p.includes('"lost":true'));
      await page.keyboard.press("Meta+ArrowRight");
      await editorCaughtUp(added);
      await page.keyboard.type(" later");
      await did("more words", (p) => p.includes(" later"));
      await thereAndBack(page, states);
      await row(page, "Added").first().locator(".entry-main").click();
      await expect(added).toContainText("later");
      await expect(added.locator("[data-footnote-id]")).toHaveCount(1);
      await pageIsSaved(page);
    });
  });

test("Scroll through sections, a replacement, a letter in the last section taken back, then away from it: Undo takes the replacement back and Redo brings both", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await seedSections(page, { count: 40, scroll: true, blocks: (i) => [para(text(i === 39 ? "A quillwort." : `Words of ${i + 1}.`)), para(text(`End of ${i + 1}.`))] });
  const last = page.locator(".writing-surface").filter({ hasText: "End of 40." });
  const states = [await wholeProject(page)];
  await replaceInProject(page, "quillwort", "moss");
  await expect.poll(async () => JSON.stringify(await wholeProject(page))).toContain("A moss.");
  states.push(await wholeProject(page));
  await row(page, "Section 40").first().locator(".entry-main").click();
  await last.locator("p").first().click();
  await page.keyboard.press("Meta+ArrowRight");
  await page.keyboard.type("x");
  await expect.poll(async () => JSON.stringify(await wholeProject(page))).toContain("A moss.x");
  states.push(await wholeProject(page));
  const press = async (keys: string, at: number) => {
    await page.keyboard.press(keys);
    await expect.poll(() => wholeProject(page), { message: `${keys} to ${at}` }).toEqual(states[at]);
  };
  await press("ControlOrMeta+z", 1);
  await row(page, /^Section 1$/).first().locator(".entry-main").click();
  await page.locator(".writing-surface").filter({ hasText: "Words of 1." }).locator("p").first().click();
  await expect(last).toHaveCount(0); // more sections than are drawn at once: its editor is kept, off the page
  await press("ControlOrMeta+z", 0);
  await press("ControlOrMeta+Shift+z", 1);
  await press("ControlOrMeta+Shift+z", 2);
  await expect(toolbarRedo(page)).toBeDisabled();
  await press("ControlOrMeta+z", 1);
  await press("ControlOrMeta+z", 0);
  await expect(notice(page).filter({ hasText: "Could not" })).toHaveCount(0);
});

test("two panes, typing in a new section and in the one beside it: Cmd+Z to the start closes the pane, Shift+Cmd+Z brings the section and all the words back", async ({ page }) => {
  await page.setViewportSize({ width: 1800, height: 950 });
  await seedSections(page, { count: 2 });
  const states = [await wholeProject(page)];
  await newSection(page, "Added");
  states.push(await wholeProject(page));
  await row(page, "Section 1").first().locator(".entry-main").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  const pane = (words: string) => page.locator(".split-pane .writing-surface").filter({ hasText: words });
  const typeIn = async (surface: ReturnType<typeof pane>, words: string) => {
    await surface.locator("p").first().click();
    await page.keyboard.press("Meta+ArrowRight");
    await editorCaughtUp(surface);
    await page.keyboard.type(words);
    await expect.poll(async () => JSON.stringify(await wholeProject(page))).toContain(words);
    states.push(await wholeProject(page));
    await page.waitForTimeout(700);
  };
  await typeIn(pane(/^$/), "newest");
  await typeIn(pane("Section 1 body"), "beside");
  await typeIn(pane("newest"), "again");
  await thereAndBack(page, states);
  await row(page, "Added").first().locator(".entry-main").click();
  await expect(page.locator(".writing-surface").filter({ hasText: "newestagain" }).first()).toBeVisible();
  await pageIsSaved(page);
});

test("two panes: the toolbar's Undo of typing in the other pane takes the keyboard there, and the next letter lands there", async ({ page }) => {
  await page.setViewportSize({ width: 1800, height: 950 });
  await seedSections(page, { count: 2 });
  await row(page, "Section 2").locator(".entry-main").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  const pane = (side: string) => page.locator(`.split-pane[data-side="${side}"] .writing-surface`);
  for (const side of ["left", "right"]) {
    await pane(side).locator("p").first().click();
    await page.keyboard.press("Meta+ArrowRight");
    await editorCaughtUp(pane(side));
    if (side === "left") await page.keyboard.type("L");
  }
  await expect(pane("left")).toContainText("text.L");
  await toolbarUndo(page).click();
  await expect(pane("left")).toBeFocused();
  await page.keyboard.type("z");
  await expect.poll(async () => (await everything(page)).sections).toEqual(["Section 1: Section 1 body text.z", "Section 2: Section 2 body text."]);
});

test("opening a section saved with a list last gives nothing to undo and leaves Redo alone", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  const list = { type: "bulletList", content: [{ type: "listItem", content: [para(text("Item"))] }] };
  await seedSections(page, { count: 2, fragments: 1, blocks: (i) => (i ? [para(text("Second.")), list] : [para(text("First."))]) });
  await caretInFirst(page);
  await quickDeleteFragment(page);
  await toolbarUndo(page).click();
  await expect(toolbarUndo(page)).toBeDisabled();
  await row(page, "Section 2").locator(".entry-main").click();
  await expect(anyEditor(page)).toContainText("Item");
  await anyEditor(page).locator("p").first().click();
  await editorCaughtUp(anyEditor(page));
  await expect(anyEditor(page).locator(":scope > p")).toHaveCount(2); // the editor's own empty last paragraph
  await expect(toolbarUndo(page)).toBeDisabled();
  await expect(toolbarRedo(page)).toBeEnabled();
  await toolbarRedo(page).click();
  await expect.poll(async () => (await everything(page)).fragments).toEqual([]);
});
