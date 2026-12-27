import { test, expect, type Page } from "@playwright/test";
import { caretAtEnd, inView, isLive, isPlaceholder, seedSections, setLayout, watchProblems, wheelUntil, type Layout } from "./helpers/sectionScroll";

// SC-9: in "Scroll through sections" a section keeps its own typing history when it leaves the live set (its body is
// replaced by a place-holder) and comes back: Cmd+Z there undoes its own typing, step by step, and nothing else.
// A section changed from outside while it is away (Replace in project) never brings its old text back: the change
// forgets the kept history (App's mutate, evictionsFor) and the keeper refuses a kept document that is not the saved
// one (resume's content check); each guard alone is enough (doctored copies, notes/SC-9.md).

const slot = (page: Page, id: string) => page.locator(`.section-slot[data-entry="${id}"]`);
const editorOf = (page: Page, n: number) => page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });

async function open(page: Page, layout: Layout) {
  await page.setViewportSize({ width: 2560, height: 1415 });
  const ids = await seedSections(page, { count: 40, scroll: true });
  await setLayout(page, layout);
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  return ids;
}

/** The editor instance shown in a section's slot (the same Editor object across a park and a resume). */
const instanceOf = (page: Page, n: number) =>
  editorOf(page, n).evaluate((el) => (el as unknown as { editor: { instanceId: string } }).editor.instanceId);

/** A section's row under Manuscript in the sidebar. */
const manuscriptRow = (page: Page, title: string) =>
  page.locator('.sidebar-groups [data-group="manuscript"] .entry-row')
    .filter({ has: page.locator(".entry-main > span", { hasText: new RegExp(`^${title}$`) }) });

/** A section's saved text in the preview store. */
const storedText = (page: Page, id: string) =>
  page.evaluate((id) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return (JSON.parse(localStorage.getItem(key)!).entries as { id: string; text: string }[]).find((e) => e.id === id)!.text;
  }, id);

const META_Z = "Meta+z";

/**
 * How many listeners of each kind the section's editor carries (a kept editor must not gather more with each body).
 * "destroy" is left out: Tiptap's own paste rules add one small "destroy" listener at every mount of a view (in
 * @tiptap/core PasteRule.ts), which runs once, when the editor is destroyed, and is not ours to remove.
 */
const listenerCounts = (page: Page, n: number) =>
  editorOf(page, n).evaluate((el) => {
    const callbacks = (el as unknown as { editor: { callbacks: Record<string, unknown[]> } }).editor.callbacks;
    return Object.fromEntries(Object.entries(callbacks).filter(([name]) => name !== "destroy").map(([name, list]) => [name, list.length]));
  });

/** Types "alpha", waits past the history's grouping delay, types " beta": two undo steps in Section 2. */
async function typeTwoSteps(page: Page, ids: string[]) {
  await caretAtEnd(page, 2);
  await page.keyboard.type("alpha");
  await page.waitForTimeout(1_500);
  await page.keyboard.type(" beta");
  await expect(editorOf(page, 2)).toContainText("Section 2 body text.alpha beta");
  await expect.poll(() => storedText(page, ids[1]), { timeout: 10_000 }).toContain("alpha beta");
}

/** Scrolls on (down) until Section 2's body has gone: its slot holds a place-holder and its textbox is gone. */
async function evictTwo(page: Page, ids: string[]) {
  await wheelUntil(page, 1_000, () => isPlaceholder(page, ids[1]), "Section 2's slot becomes a place-holder");
  await expect(editorOf(page, 2)).toHaveCount(0);
}

/** Scrolls back up until Section 2 is live and in view. */
async function backToTwo(page: Page, ids: string[]) {
  await wheelUntil(page, -1_000, async () => (await inView(page, ids[1])) && (await isLive(page, ids[1])), "Section 2 is back, live and in view");
}

for (const layout of ["pages", "continuous"] as Layout[]) {
  test.describe(layout === "pages" ? "Page view" : "continuous view", () => {
    test("Section 2 keeps its two undo steps when it leaves the view and comes back; Section 30 keeps its own", async ({ page }) => {
      test.setTimeout(240_000);
      const ids = await open(page, layout);
      // Watched from here: the reload that sets the layout cancels loads (WebKit reports those as page errors).
      const problems = watchProblems(page);
      await typeTwoSteps(page, ids);
      const before = await instanceOf(page, 2);
      const listeners = await listenerCounts(page, 2);

      // Scrolling alone never evicts the caret's section.
      await wheelUntil(page, 1_000, () => inView(page, ids[29]), "Section 30 comes into view");
      expect(await isLive(page, ids[1]), "Section 2 (the caret's) is still live").toBe(true);
      await expect(editorOf(page, 2)).toHaveCount(1);

      // The caret moves to Section 30; Section 2 may now go.
      await caretAtEnd(page, 30);
      await page.keyboard.type("gamma");
      await expect(editorOf(page, 30)).toContainText("Section 30 body text.gamma");
      await evictTwo(page, ids);

      // Back to Section 2: a new body around the same editor, its history with it.
      await backToTwo(page, ids);
      await expect(editorOf(page, 2)).toContainText("Section 2 body text.alpha beta");
      expect(await instanceOf(page, 2), "the same editor came back").toBe(before);
      await caretAtEnd(page, 2);
      // Counted as before it left: the caret in Section 2 (the menus and bars listen to the caret's editor only).
      await expect.poll(() => listenerCounts(page, 2), { message: "the same listeners as before it left, no more" }).toEqual(listeners);
      await page.keyboard.press(META_Z);
      await expect(editorOf(page, 2)).toHaveText("Section 2 body text.alpha");
      await expect.poll(() => storedText(page, ids[1]), { timeout: 10_000 }).toBe("Section 2 body text.alpha");
      expect(await storedText(page, ids[29]), "Section 30 keeps gamma").toBe("Section 30 body text.gamma");
      await page.keyboard.press(META_Z);
      await expect(editorOf(page, 2)).toHaveText("Section 2 body text.");
      await expect.poll(() => storedText(page, ids[1]), { timeout: 10_000 }).toBe("Section 2 body text.");

      // Section 30's own Undo removes only its own typing.
      await wheelUntil(page, 1_000, async () => (await inView(page, ids[29])) && (await isLive(page, ids[29])), "Section 30 back in view");
      await caretAtEnd(page, 30);
      await page.keyboard.press(META_Z);
      await expect(editorOf(page, 30)).toHaveText("Section 30 body text.");
      await expect.poll(() => storedText(page, ids[29]), { timeout: 10_000 }).toBe("Section 30 body text.");
      expect(await storedText(page, ids[1]), "Section 2 untouched by Section 30's Undo").toBe("Section 2 body text.");
      expect(problems).toEqual([]);
    });

    test("Section 2 changed by Replace in project while it is away: its old text comes back only by undoing that", async ({ page }) => {
      test.setTimeout(240_000);
      const ids = await open(page, layout);
      // Watched from here: the reload that sets the layout cancels loads (WebKit reports those as page errors).
      const problems = watchProblems(page);
      await typeTwoSteps(page, ids);
      await wheelUntil(page, 1_000, () => inView(page, ids[29]), "Section 30 comes into view");
      await caretAtEnd(page, 30);
      await page.keyboard.type("gamma");
      await evictTwo(page, ids);

      // Replace in project changes only Section 2 (away), with the caret in Section 30: no editor is remounted.
      await page.getByRole("textbox", { name: "Search project" }).fill("alpha");
      await page.locator(".find-hits").getByRole("button", { name: "Replace in project..." }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("heading", { name: "Replace in project" })).toBeVisible();
      await dialog.getByLabel("Replace with").fill("omega");
      await dialog.getByRole("button", { name: "Replace all" }).click();
      await expect(page.locator(".notice")).toContainText("Replaced 1");
      await expect.poll(() => storedText(page, ids[1]), { timeout: 10_000 }).toBe("Section 2 body text.omega beta");
      await page.getByRole("textbox", { name: "Search project" }).fill("");
      // One more letter in Section 30, which is off the page again when Undo is pressed: it is passed over.
      await wheelUntil(page, 1_000, async () => (await inView(page, ids[29])) && (await isLive(page, ids[29])), "Section 30 in view");
      await caretAtEnd(page, 30);
      await page.keyboard.type("!");
      await expect.poll(() => storedText(page, ids[29]), { timeout: 10_000 }).toBe("Section 30 body text.gamma!");

      await backToTwo(page, ids);
      // What shows on return, before any key: the replaced text.
      await expect(editorOf(page, 2)).toHaveText("Section 2 body text.omega beta");
      await caretAtEnd(page, 2);
      // The Replace is the newest change that can be taken back; the typing before it went with its old editor.
      for (let i = 0; i < 2; i++) {
        await page.keyboard.press(META_Z);
        await expect(editorOf(page, 2)).toHaveText("Section 2 body text.alpha beta");
      }
      await expect.poll(() => storedText(page, ids[1]), { timeout: 10_000 }).toBe("Section 2 body text.alpha beta");
      await page.keyboard.press("Meta+Shift+z");
      await expect(editorOf(page, 2)).toHaveText("Section 2 body text.omega beta");
      await expect.poll(() => storedText(page, ids[1]), { timeout: 10_000 }).toBe("Section 2 body text.omega beta");
      expect(await storedText(page, ids[29]), "Section 30 keeps its typing").toBe("Section 30 body text.gamma!");
      expect(problems).toEqual([]);
    });

    test("Section 2 away while Replace in project changes the caret's live Section 5: 2 keeps its history, and Undo takes the Replace first", async ({ page }) => {
      test.setTimeout(240_000);
      const ids = await open(page, layout);
      // Watched from here: the reload that sets the layout cancels loads (WebKit reports those as page errors).
      const problems = watchProblems(page);
      await typeTwoSteps(page, ids);
      const before = await instanceOf(page, 2);
      // The caret goes to Section 5 (live), then the view scrolls far away so Section 2 is parked.
      await caretAtEnd(page, 5);
      await wheelUntil(page, 1_000, () => isPlaceholder(page, ids[1]), "Section 2's slot becomes a place-holder");
      expect(await isLive(page, ids[4]), "Section 5 (the caret's) stays live").toBe(true);

      // Replace in project changes the caret's section: App remounts every live editor (a targeted epoch raise).
      await page.getByRole("textbox", { name: "Search project" }).fill("Section 5 body");
      await page.locator(".find-hits").getByRole("button", { name: "Replace in project..." }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Replace with").fill("Fifth part");
      await dialog.getByRole("button", { name: "Replace all" }).click();
      await expect(page.locator(".notice")).toContainText("Replaced 1");
      await expect.poll(() => storedText(page, ids[4]), { timeout: 10_000 }).toBe("Fifth part text.");
      await page.getByRole("textbox", { name: "Search project" }).fill("");
      // A letter in Section 40, off the page again when Undo is pressed: it is passed over.
      await wheelUntil(page, 1_000, async () => (await inView(page, ids[39])) && (await isLive(page, ids[39])), "Section 40 in view");
      await caretAtEnd(page, 40);
      await page.keyboard.type("!");
      await expect.poll(() => storedText(page, ids[39]), { timeout: 10_000 }).toBe("Section 40 body text.!");

      await backToTwo(page, ids);
      await expect(editorOf(page, 2)).toHaveText("Section 2 body text.alpha beta");
      expect(await instanceOf(page, 2), "Section 2's kept editor survived the remount").toBe(before);
      await caretAtEnd(page, 2);
      await page.keyboard.press(META_Z);
      await expect.poll(() => storedText(page, ids[4]), { timeout: 10_000 }).toBe("Section 5 body text.");
      await expect(editorOf(page, 2)).toHaveText("Section 2 body text.alpha beta");
      await page.keyboard.press(META_Z);
      await expect(editorOf(page, 2)).toHaveText("Section 2 body text.alpha");
      await page.keyboard.press(META_Z);
      await expect(editorOf(page, 2)).toHaveText("Section 2 body text.");
      await expect.poll(() => storedText(page, ids[1]), { timeout: 10_000 }).toBe("Section 2 body text.");
      expect(await storedText(page, ids[39]), "Section 40 keeps its letter").toBe("Section 40 body text.!");
      expect(problems).toEqual([]);
    });

    test("a live Section 3 without the caret, deleted from the sidebar and brought back by Undo: a new editor with no old undo", async ({ page }) => {
      test.setTimeout(240_000);
      const ids = await open(page, layout);
      const problems = watchProblems(page);
      await caretAtEnd(page, 3);
      await page.keyboard.type("three");
      await expect.poll(() => storedText(page, ids[2]), { timeout: 10_000 }).toBe("Section 3 body text.three");
      // The caret moves to Section 2; Section 3 stays live (in view) without it.
      await caretAtEnd(page, 2);
      await page.keyboard.type("x");
      const before = await instanceOf(page, 3);
      await manuscriptRow(page, "Section 3").click({ button: "right" });
      await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
      await expect(slot(page, ids[2])).toHaveCount(0);
      await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
      await expect(editorOf(page, 3)).toHaveText("Section 3 body text.three", { timeout: 20_000 });
      expect(await instanceOf(page, 3), "a new editor for the section brought back").not.toBe(before);
      // A letter in Section 2 ends the delete's project Undo, so Cmd+Z in Section 3 is its editor's own.
      await caretAtEnd(page, 2);
      await page.keyboard.type("!");
      await expect.poll(() => storedText(page, ids[1]), { timeout: 10_000 }).toBe("Section 2 body text.x!");
      await caretAtEnd(page, 3);
      await page.keyboard.press(META_Z);
      await page.waitForTimeout(500);
      await expect(editorOf(page, 3)).toHaveText("Section 3 body text.three");
      expect(await storedText(page, ids[2]), "the old typing is not undone").toBe("Section 3 body text.three");
      expect(problems).toEqual([]);
    });

    test("Section 2 parked with its history, the whole project restored to a version: a new editor whose Cmd+Z brings nothing back", async ({ page }) => {
      test.setTimeout(240_000);
      const ids = await open(page, layout);
      const problems = watchProblems(page);
      await typeTwoSteps(page, ids);
      const before = await instanceOf(page, 2);
      // The version holds Section 2 exactly as its kept editor shows it: only the restore's own clearing can free it.
      await page.locator(".topbar").getByRole("button", { name: "Snapshot", exact: true }).click();
      await page.getByLabel("Snapshot name").fill("V1");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await wheelUntil(page, 1_000, () => inView(page, ids[29]), "Section 30 comes into view");
      await caretAtEnd(page, 30);
      await page.keyboard.type("gamma");
      await expect.poll(() => storedText(page, ids[29]), { timeout: 10_000 }).toBe("Section 30 body text.gamma");
      await evictTwo(page, ids);

      await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
      await page.locator(".versions").getByRole("button", { name: /V1/ }).first().click();
      await page.getByRole("button", { name: "Restore this version" }).click();
      await expect(page.getByRole("button", { name: "Restore this version" })).toHaveCount(0);
      await expect.poll(() => storedText(page, ids[29]), { timeout: 10_000 }).toBe("Section 30 body text.");
      await expect(page.locator(".section-scroll")).toHaveCount(1);

      await backToTwo(page, ids);
      await expect(editorOf(page, 2)).toHaveText("Section 2 body text.alpha beta");
      expect(await instanceOf(page, 2), "a new editor after the restore").not.toBe(before);
      // A letter in Section 1 ends any project Undo, so Cmd+Z in Section 2 is its editor's own.
      await caretAtEnd(page, 1);
      await page.keyboard.type("!");
      await expect.poll(() => storedText(page, ids[0]), { timeout: 10_000 }).toBe("Section 1 body text.!");
      await caretAtEnd(page, 2);
      await page.keyboard.press(META_Z);
      await page.waitForTimeout(500);
      await expect(editorOf(page, 2)).toHaveText("Section 2 body text.alpha beta");
      expect(await storedText(page, ids[1]), "the restored text stays").toBe("Section 2 body text.alpha beta");
      expect(problems).toEqual([]);
    });
  });
}

// These two ran only in a build of their own until the clean-up of 0.8.0's tests.
test("letters being composed in Section 2 land there though the view has moved on", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium lets a test compose");
  const ids = await open(page, "continuous");
  await caretAtEnd(page, 2);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "\u304b\u306a", selectionStart: 2, selectionEnd: 2 });
  await wheelUntil(page, 1_000, () => isPlaceholder(page, ids[0]), "Section 1's slot becomes a place-holder");
  expect(await isLive(page, ids[1])).toBe(true);
  await cdp.send("Input.insertText", { text: "\u4eee\u540d" });
  await expect(editorOf(page, 2)).toHaveText("Section 2 body text.\u4eee\u540d");
  await expect.poll(() => storedText(page, ids[1]), { timeout: 10_000 }).toBe("Section 2 body text.\u4eee\u540d");
});

test("a picture moved in Section 2 goes back with Cmd+Z after the section has left and come back", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  const words = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const picture = { type: "image", attrs: { assetId: "a".repeat(64), alt: "moved" } };
  const ids = await seedSections(page, { count: 40, scroll: true, blocks: (i) => (i === 1 ? [words("One."), picture, words("Two."), words("Three.")] : [words(`Section ${i + 1} body text.`)]) });
  await setLayout(page, "continuous");
  const order = () => editorOf(page, 2).evaluate((el: any) => el.editor.getJSON().content.map((n: any) => n.content?.[0].text ?? n.type).join(" "));
  await caretAtEnd(page, 2);
  await editorOf(page, 2).evaluate((el: any) => {
    const { state, view } = el.editor;
    const at = state.doc.child(0).nodeSize;
    const tr = state.tr.delete(at, at + 1);
    view.dispatch(tr.insert(tr.doc.content.size, state.doc.child(1)));
  });
  await expect.poll(order).toMatch(/^One\. Two\. Three\. image/);
  await wheelUntil(page, 1_000, () => inView(page, ids[29]), "Section 30 comes into view");
  await caretAtEnd(page, 30);
  await evictTwo(page, ids);
  await backToTwo(page, ids);
  await editorOf(page, 2).getByText("One.").click();
  await page.keyboard.press(META_Z);
  await expect.poll(order).toBe("One. image Two. Three.");
});
