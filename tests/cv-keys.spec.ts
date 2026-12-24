import { expect, test, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { addSource } from "./helpers/addSource";
import { seedComments } from "./helpers/commentFixtures";
import { putComments } from "./helpers/longComments";
import { seedSections } from "./helpers/sectionScroll";
import { showTuckedSidebar } from "./helpers/settings";

// C13: the keys, the palette and the screen-reader path to every comment, and the comment being written.

const TAB = process.env.PW_BROWSER === "webkit" ? "Alt+Tab" : "Tab";
const TOGGLE = "Alt+Shift+Meta+m";
const NEXT = "Alt+Meta+j";
const PREVIOUS = "Alt+Meta+k";
const COMMENT = "Alt+Meta+m";

type View = { on: boolean; selectedId: string | null; draft: { id: string; text: string } | null; cardsMode: string; deletedOpen: boolean };
const store = (page: Page): Promise<View> => page.evaluate(() => (window as any).__commentView.get());
const call = (page: Page, name: "setOn" | "select", value: unknown) =>
  page.evaluate(([n, v]) => (window as any).__commentView[n as string](v), [name, value] as const);

const said = (page: Page) => page.locator('body > p[aria-live="polite"]');
const editor = (page: Page) => page.getByRole("textbox", { name: /^Writing editor/ }).first();
const card = (page: Page, id: string) => page.locator(`.comment-layer > article[data-comment="${id}"]`);
const row = (page: Page, id: string) => page.locator(`.comment-layer .comment-row[data-comment="${id}"]`);
const popup = (page: Page) => page.locator(".comment-single-card:not([data-state=\"closing\"])");
const draftBox = (page: Page) => page.locator(".comment-layer").getByRole("textbox", { name: "Comment", exact: true });
const selectedMark = (page: Page) => page.locator(".writing-surface .comment-hl-selected");
const draftMark = (page: Page) => page.locator(".writing-surface .comment-hl-draft");
const sectionRow = (page: Page, n: number) => page.locator(".sidebar").getByRole("button", { name: `Section ${n}`, exact: true });
const notice = (page: Page) => page.locator(".notice");

/** The words selected in the section being written in. */
const selection = (page: Page) =>
  editor(page).evaluate((el: any) => el.editor.state.doc.textBetween(el.editor.state.selection.from, el.editor.state.selection.to));

/** Keys a writer set themselves, and the store's test handle. */
async function ownKeys(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __COMMENT_VIEW_TEST__: boolean }).__COMMENT_VIEW_TEST__ = true;
    localStorage.setItem("folio.workspace.shortcuts", JSON.stringify({ nextComment: { key: "j", meta: true, alt: true }, previousComment: { key: "k", meta: true, alt: true } }));
  });
}

async function open(page: Page, width = 2560) {
  await page.setViewportSize({ width, height: 900 });
  await ownKeys(page);
  return seedComments(page);
}

async function selectWords(page: Page, words: string, box = editor(page)) {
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

async function caretIn(page: Page, words: string, into = 2) {
  await selectWords(page, words);
  await editor(page).evaluate((el: any, into) => el.editor.commands.setTextSelection(el.editor.state.selection.from + into), into);
  await editorCaughtUp(editor(page));
}

async function palette(page: Page, command: string) {
  await page.keyboard.press("Meta+Shift+p");
  await page.getByRole("combobox", { name: "Search commands" }).fill(command);
  await page.getByRole("option", { name: new RegExp(`^${command}`) }).first().click();
  await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);
}

test("the key turns comment view on and off, and says how many comments there are", async ({ page }) => {
  await open(page);
  await editor(page).focus();
  await page.keyboard.press(TOGGLE);
  await expect.poll(async () => (await store(page)).on).toBe(true);
  // Unticked ones, those of deleted sections included: attached, lost, section, ambiguous and two deleted.
  await expect(said(page)).toHaveText("Comment view on, 6 comments");
  await expect(page.locator(".comment-layer > article").first()).toBeVisible();
  await page.keyboard.press(TOGGLE);
  await expect.poll(async () => (await store(page)).on).toBe(false);
  await expect(said(page)).toHaveText("");
  await expect(editor(page)).toBeFocused();
});

test("Next and Previous walk every comment, each deleted one a stop of its own: the caret goes into the words, else the card has the keyboard", async ({ page }) => {
  const ids = await open(page);
  await editor(page).focus();
  const texts = ["attached", "ambiguous", "lost", "section", "deleted", "deleted2"] as const;
  const seen: string[] = [];
  for (let i = 0; i < texts.length; i++) {
    await page.keyboard.press(NEXT);
    await expect.poll(async () => (await store(page)).selectedId).not.toBe(seen.at(-1) ?? null);
    const id = (await store(page)).selectedId!;
    seen.push(id);
    const name = Object.entries(ids).find(([, value]) => value === id)![0];
    await expect(said(page)).toHaveText(`Comment ${i + 1} of 6: Comment ${name}.`);
    if (name === "attached") {
      await expect(editor(page)).toBeFocused();
      expect(await selection(page)).toBe("attached words");
      await expect(selectedMark(page)).toHaveText("attached words");
    } else if (name.startsWith("deleted")) {
      await expect(row(page, id)).toBeFocused();
    } else {
      await expect(card(page, id)).toBeFocused();
    }
  }
  expect([...seen].sort()).toEqual(texts.map((name) => ids[name]!).sort());
  expect(seen.slice(-2)).toEqual([ids.deleted, ids.deleted2]); // the deleted sections last, in one card
  await page.keyboard.press(NEXT); // and round again
  await expect.poll(async () => (await store(page)).selectedId).toBe(seen[0]);
  await page.keyboard.press(PREVIOUS);
  await expect.poll(async () => (await store(page)).selectedId).toBe(ids.deleted2);
  await expect(row(page, ids.deleted2!)).toBeFocused();
});

test("the same walk from the palette", async ({ page }) => {
  const ids = await open(page);
  await editor(page).focus();
  await palette(page, "Next comment");
  await expect.poll(async () => (await store(page)).selectedId).toBe(ids.attached);
  await expect(editor(page)).toBeFocused();
  expect(await selection(page)).toBe("attached words");
  await palette(page, "Previous comment");
  await expect.poll(async () => (await store(page)).selectedId).toBe(ids.deleted2);
  await expect(row(page, ids.deleted2!)).toBeFocused();
});

test("a step is said once: by the line alone, with no notice over the footer, the same step twice, and nothing is left behind", async ({ page }) => {
  await ownKeys(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedComments(page, ["attached"]);
  await said(page).evaluate((line) => {
    const heard: string[] = ((window as any).__heard = []);
    new MutationObserver(() => line.textContent && heard.push(line.textContent)).observe(line, { childList: true });
  });
  await editor(page).focus();
  for (let i = 1; i <= 2; i++) {
    await page.keyboard.press(NEXT);
    await expect.poll(() => page.evaluate(() => (window as any).__heard)).toEqual(Array(i).fill("Comment 1 of 1: Comment attached."));
    await expect(selectedMark(page)).toHaveText("attached words");
    await expect(notice(page)).toHaveCount(0);
  }
  await expect(said(page)).toHaveText("", { timeout: 10_000 });
});

test("a card asked for and then dropped does not take the keyboard from the text", async ({ page }) => {
  await open(page);
  await call(page, "setOn", true);
  await editor(page).focus();
  await page.evaluate(async () => {
    const next = () => document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "j", code: "KeyJ", metaKey: true, altKey: true, bubbles: true, cancelable: true }));
    next();
    next(); // the lost one: its card is to take the keyboard
    (window as any).__asked = (window as any).__commentView.get().selectedId;
    (window as any).__commentView.select(null); // Escape, before it is drawn
  });
  expect(await page.evaluate(() => (window as any).__asked)).toBeTruthy();
  await page.waitForTimeout(300);
  await expect(editor(page)).toBeFocused();
});

test("an Escape that ends a composition in the one card leaves the comment being written", async ({ page }) => {
  await writing(page, 1135);
  await draftOn(page);
  await expect(popup(page)).toBeVisible();
  // WebKit sends this key after the composition has ended: only its number still tells.
  await draftBox(page).evaluate((box) => {
    const key = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    Object.defineProperty(key, "keyCode", { value: 229 });
    box.dispatchEvent(key);
  });
  await page.waitForTimeout(300);
  await expect(draftBox(page)).toHaveValue("Half a thought");
});

test("Escape in the text un-chooses and does nothing else; Escape that is somebody else's leaves the comment chosen", async ({ page }) => {
  const ids = await open(page);
  await editor(page).focus();
  await page.keyboard.press(NEXT);
  await expect.poll(async () => (await store(page)).selectedId).toBe(ids.attached);
  // Find is open and the keyboard is in the text: its Escape.
  await page.keyboard.press("Meta+f");
  await expect(page.locator(".find-bar")).toBeVisible();
  await editor(page).focus();
  await page.keyboard.press("Escape");
  await expect(page.locator(".find-bar")).toHaveCount(0);
  expect((await store(page)).selectedId).toBe(ids.attached);
  await selectWords(page, "attached words");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await store(page)).selectedId).toBeNull();
  expect((await store(page)).on).toBe(true);
  await expect(editor(page)).toBeFocused();
  expect(await selection(page)).toBe("attached words");
});

test("Escape on a card: the keyboard goes back to the text at its words; an open Edit box has its own", async ({ page }) => {
  const ids = await open(page);
  await call(page, "setOn", true);
  await caretIn(page, "the rest was gone");
  await card(page, ids.attached!).focus();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await store(page)).selectedId).toBe(ids.attached);
  await card(page, ids.attached!).getByRole("button", { name: "Edit", exact: true }).click();
  await expect(draftBox(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(draftBox(page)).toHaveCount(0);
  await expect(card(page, ids.attached!)).toBeFocused();
  expect((await store(page)).selectedId).toBe(ids.attached);
  await page.keyboard.press("Escape");
  await expect(editor(page)).toBeFocused();
  expect((await store(page)).selectedId).toBeNull();
  // The caret was elsewhere: it is in the card's words now.
  expect(await editor(page).evaluate((el: any) => {
    const { from } = el.editor.state.selection;
    return el.editor.state.doc.textBetween(from, from + 8);
  })).toBe("attached");
});

test("the rail is one Tab stop, and Enter on a dash goes to the passage", async ({ page }) => {
  const ids = await open(page);
  await call(page, "setOn", true);
  const dash = page.locator(`.comment-rail .spy-line[data-row-id="${ids.attached}"]`);
  await dash.focus();
  await page.keyboard.press("Enter");
  await expect(editor(page)).toBeFocused();
  expect(await selection(page)).toBe("attached words");
  await dash.focus();
  await page.keyboard.press(TAB);
  expect(await page.evaluate(() => !!document.activeElement?.closest(".comment-rail"))).toBe(false);
});

test("by keys alone in a split: words chosen, the lost comment's dash, and Attach to selection on its card", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 900 });
  await ownKeys(page);
  const ids = await seedComments(page, ["attached", "lost"], { many: 1 });
  await showTuckedSidebar(page);
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2/ }).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await page.setViewportSize({ width: 1440, height: 900 });
  await call(page, "setOn", true);
  await selectWords(page, "stand here");
  // From the bar, backwards round the window, to the rail of the last pane: one Tab stop, and the arrows move on it.
  await page.keyboard.press("Alt+Meta+t");
  const onRail = () => page.evaluate(() => !!document.activeElement?.closest(".comment-rail"));
  for (let i = 0; i < 40 && !(await onRail()); i++) await page.keyboard.press(`Shift+${TAB}`);
  const dash = page.locator(`.split-pane[data-side="right"] .comment-rail .spy-line[data-row-id="${ids.lost}"]`);
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  await expect(dash).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dash).toHaveAttribute("data-state", "active");
  await expect(dash).toBeFocused(); // chosen; once more, and its card has the keyboard
  await page.keyboard.press("Enter");
  const lost = popup(page).locator(`article[data-comment="${ids.lost}"]`);
  await expect(lost).toBeFocused();
  const attach = lost.getByRole("button", { name: "Attach to selection" });
  await expect(attach).toBeEnabled(); // the keyboard came from the other pane: this one's words count again
  for (let i = 0; i < 4; i++) await page.keyboard.press(TAB);
  await expect(attach).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(selectedMark(page)).toHaveText("stand here");
});

test("Edit comment opens the text box of the comment at the caret", async ({ page }) => {
  const ids = await open(page);
  await caretIn(page, "attached words");
  await palette(page, "Edit comment");
  await expect(draftBox(page)).toBeFocused();
  await expect(draftBox(page)).toHaveValue("Comment attached.");
  expect(await store(page)).toMatchObject({ on: true, selectedId: ids.attached });
});

test("in Focus mode the chosen comment has its card and its highlight, until another is chosen or Escape is pressed", async ({ page }) => {
  const ids = await open(page);
  await call(page, "setOn", true);
  await editor(page).focus();
  await page.keyboard.press("Meta+Shift+f");
  await expect(page.locator(".comment-layer > article")).toHaveCount(0);
  await expect(page.locator(".writing-surface .comment-hl")).toHaveCount(0);
  await page.keyboard.press(NEXT);
  await expect(card(page, ids.attached!)).toBeVisible();
  await expect(page.locator(".comment-layer > article")).toHaveCount(1);
  await expect(page.locator(".writing-surface .comment-hl")).toHaveText("attached words");
  await page.keyboard.press(NEXT); // the lost one: no highlight, its card with the keyboard
  await expect(card(page, ids.lost!)).toBeFocused();
  await expect(card(page, ids.attached!)).toHaveCount(0);
  await expect(page.locator(".writing-surface .comment-hl")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator(".comment-layer > article")).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
  // A deleted section's comment brings the one card with all of them.
  await page.keyboard.press(PREVIOUS);
  await expect.poll(async () => (await store(page)).selectedId).toBe(ids.deleted2);
  await expect(page.locator(".comment-layer .comment-row")).toHaveCount(2);
});

for (const [width, mode] of [[2560, "wide"], [1135, "single"]] as const) {
  test(`from the Bibliography, a comment of a deleted section: the manuscript, with the deleted card unfolded (${mode})`, async ({ page }) => {
    const ids = await open(page, width);
    await addSource(page); // a Bibliography to come from
    await sectionRow(page, 2).click();
    await expect(editor(page)).toContainText(/Another section/);
    await palette(page, "Go to Bibliography");
    await expect(page.locator(".bibliography-page")).toBeVisible();
    await palette(page, "Previous comment");
    await expect(editor(page)).toContainText(/Another section/); // the section last on screen
    await expect(row(page, ids.deleted2!)).toBeVisible();
    await expect(row(page, ids.deleted2!)).toBeFocused();
    expect((await store(page)).cardsMode).toBe(mode);
  });
}

test("with an old version on screen, Next goes back to the writing: the words, then a card with the keyboard", async ({ page }) => {
  const ids = await open(page);
  await page.keyboard.press("Alt+Meta+s");
  const name = page.getByRole("dialog").getByRole("textbox");
  await name.fill("One");
  await name.press("Enter");
  await expect(notice(page)).toContainText("saved");
  await page.locator(".sidebar").getByRole("button", { name: /^Snapshots/ }).click();
  const version = page.locator(".version-pages");
  const show = async () => {
    await page.locator(".version-item").first().click();
    await expect(version).toBeVisible();
  };
  await show();
  await page.keyboard.press(NEXT);
  await expect(version).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
  expect(await selection(page)).toBe("attached words");
  await show();
  await page.keyboard.press(NEXT);
  await expect(version).toHaveCount(0);
  await expect(card(page, ids.lost!)).toBeFocused();
});

for (const [width, mode] of [[2560, "wide"], [1135, "single"]] as const) {
  test(`a press on the chosen comment's own words leaves its card open (${mode})`, async ({ page }) => {
    const ids = await open(page, width);
    await call(page, "setOn", true);
    await page.locator(".writing-surface .comment-hl", { hasText: "attached words" }).click();
    await expect.poll(async () => (await store(page)).selectedId).toBe(ids.attached);
    const shown = mode === "single" ? popup(page) : card(page, ids.attached!);
    await expect(shown).toBeVisible();
    await page.evaluate(() => {
      (window as any).__unchosen = 0;
      new MutationObserver(() => {
        if (!(window as any).__commentView.get().selectedId) (window as any).__unchosen++;
      }).observe(document.body, { subtree: true, childList: true, attributes: true });
      document.addEventListener("pointerdown", () => queueMicrotask(() => { if (!(window as any).__commentView.get().selectedId) (window as any).__unchosen++; }));
    });
    await selectedMark(page).click();
    await expect(shown).toBeVisible();
    expect(await page.evaluate(() => (window as any).__unchosen)).toBe(0);
    expect((await store(page)).selectedId).toBe(ids.attached);
  });
}

// ---- The comment being written ----

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
async function writing(page: Page, width = 2560) {
  await ownKeys(page);
  await page.setViewportSize({ width, height: 900 });
  const sections = await seedSections(page, {
    count: 2,
    blocks: (i) => (i === 0 ? [p("First alpha words and second beta words stand here.")] : [p("Another section with gamma words.")]),
  });
  await putComments(page, [{ entryId: sections[0], quote: "beta words", text: "An older one." }]);
}
async function draftOn(page: Page, words = "alpha words") {
  await selectWords(page, words);
  await page.keyboard.press(COMMENT);
  await expect(draftBox(page)).toBeFocused();
  await page.keyboard.type("Half a thought");
}

test("the words of a comment being written are highlighted as chosen ones, follow typing, and lose it on Cancel", async ({ page }) => {
  await writing(page);
  await draftOn(page);
  await expect(draftMark(page)).toHaveText("alpha words");
  await expect(draftMark(page)).toHaveClass(/comment-hl-selected/);
  // Letters before them: the mark stays on the words.
  await selectWords(page, "First");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.type("So. ");
  await expect(draftMark(page)).toHaveText("alpha words");
  await selectWords(page, "stand here");
  await page.keyboard.press("Escape"); // the draft stays
  await expect(draftBox(page)).toHaveValue("Half a thought");
  await expect(draftMark(page)).toHaveText("alpha words");
  await draftBox(page).focus();
  await page.keyboard.press("Escape");
  await expect(draftBox(page)).toHaveCount(0);
  await expect(draftMark(page)).toHaveCount(0);
});

test("a new comment in Focus mode: its card and its words", async ({ page }) => {
  await writing(page);
  await editor(page).focus();
  await page.keyboard.press("Meta+Shift+f");
  await draftOn(page);
  await expect(draftMark(page)).toHaveText("alpha words");
  await expect(page.locator(".writing-surface .comment-hl")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(draftBox(page)).toHaveCount(0);
});

const refusedIn = async (page: Page) => {
  await expect(notice(page)).toContainText("Finish or cancel the comment you started");
  await expect(draftBox(page)).toBeFocused();
  await expect(draftBox(page)).toHaveValue("Half a thought");
  await expect.poll(async () => (await store(page)).selectedId).toBeNull();
};
/** The second comment, asked for by its key with other words selected. */
async function second(page: Page, words = "gamma words", box = editor(page)) {
  await selectWords(page, words, box);
  await page.keyboard.press(COMMENT);
}
const apart = (page: Page) =>
  expect.poll(async () => {
    const a = await notice(page).boundingBox();
    const b = await popup(page).boundingBox();
    return !a || !b || a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height ? "apart" : "over";
  }).toBe("apart");

for (const [width, mode] of [[2560, "wide"], [1440, "slim"], [1135, "single"]] as const) {
  test(`a second comment is refused and leads to the draft: ${mode}, and with the view off`, async ({ page }) => {
    await writing(page, width);
    await draftOn(page);
    await expect.poll(async () => (await store(page)).cardsMode).toBe(mode);
    await second(page, "second");
    await refusedIn(page);
    if (mode === "single") await apart(page);
    await selectWords(page, "stand here");
    await page.keyboard.press(TOGGLE);
    await expect.poll(async () => (await store(page)).on).toBe(false);
    await second(page, "second");
    await refusedIn(page);
    expect((await store(page)).on).toBe(true);
  });
}

test("a second comment with another comment's card open in one-card mode: the draft takes its place", async ({ page }) => {
  await writing(page, 1135);
  await draftOn(page);
  await page.locator(".writing-surface .comment-hl", { hasText: "beta words" }).click();
  await expect(popup(page)).toContainText("An older one.");
  await second(page, "second");
  await refusedIn(page);
  await expect(popup(page)).toHaveCount(1);
  await apart(page);
});

test("a second comment from another section, and after the draft's section was deleted", async ({ page }) => {
  await writing(page);
  await draftOn(page);
  await sectionRow(page, 2).click();
  await expect(editor(page)).toContainText("gamma words");
  await second(page);
  await expect(notice(page)).toContainText("Finish or cancel the comment you started in Section 1 first.");
  await sectionRow(page, 1).click();
  await expect(draftBox(page)).toBeFocused();
  await page.getByRole("button", { name: "Delete section", exact: true }).click();
  await expect(editor(page)).toContainText("gamma words");
  await second(page);
  await refusedIn(page);
});

test("a second comment in a split: the draft in the other pane takes the keyboard", async ({ page }) => {
  await writing(page);
  await draftOn(page);
  await showTuckedSidebar(page);
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2/ }).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await second(page, "gamma words", page.getByRole("textbox", { name: /^Writing editor/ }).nth(1));
  await expect(notice(page)).toContainText("Finish or cancel the comment you started");
  await expect(draftBox(page)).toBeFocused();
});

// New projects have "Scroll through sections" on: one editor per section, and the footer names the one on screen.
test("Scroll through sections: the count is the section's on screen, and Next and Escape work where they land", async ({ page }) => {
  await ownKeys(page);
  await page.setViewportSize({ width: 2560, height: 900 });
  const sections = await seedSections(page, {
    count: 2,
    scroll: true,
    blocks: (i) => Array.from({ length: 40 }, (_, n) => p(`${i === 0 ? "Alpha" : "Gamma"} ${n} stands here.`)),
  });
  await putComments(page, [
    { entryId: sections[0]!, quote: "Alpha 1", text: "On alpha." },
    { entryId: sections[1]!, quote: "Gamma 1", text: "On gamma." },
    { entryId: sections[1]!, quote: "Gamma 2", text: "Also gamma." },
  ]);
  const second = page.getByRole("textbox", { name: "Writing editor, Section 2", exact: true });
  await expect(second).toBeAttached();
  const count = page.locator(".pane-footer.bar").getByText(/^\d+ comments? here$/);
  await page.keyboard.press(TOGGLE);
  await expect(count).toHaveText("1 comment here");
  await sectionRow(page, 2).click();
  await expect(count).toHaveText("2 comments here");
  await sectionRow(page, 1).click();
  await expect(count).toHaveText("1 comment here");
  await page.keyboard.press(NEXT);
  await expect(selectedMark(page)).toHaveText("Alpha 1");
  await page.keyboard.press(NEXT);
  await expect(second).toBeFocused();
  await expect(selectedMark(page)).toHaveText("Gamma 1");
  await expect(count).toHaveText("2 comments here");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await store(page)).selectedId).toBeNull();
  await expect(second).toBeFocused();
});
