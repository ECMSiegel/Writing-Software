import { test, expect, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";

// E5: "is everything saved?" has one awaited answer, and a hold lets no change through while it is asked.
// Browser preview storage only; it proves nothing about the Mac's store.

type Gate = {
  saveEverything(): Promise<{ saved: true; revisions: Record<string, number> } | { saved: false; message: string; unsaved: string[] }>;
  holdEdits(): Promise<(() => void) | null>;
  editsHeld(): boolean;
};
type Hooked = Window & { __SAVE_GATE_TEST__?: boolean; __saveGate: Gate; __refuse: string[]; __release: (() => void) | null };
const win = (page: Page) => page.evaluateHandle(() => window as unknown as Hooked);

const PROJECT = "folio.preview.project.";
const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor" });

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await editorOf(page).click();
}
/** Refuses every write of a key that starts with one of these. */
const refuse = async (page: Page, ...prefixes: string[]) => (await win(page)).evaluate((w, p) => void (w.__refuse = p), prefixes);
const saveEverything = async (page: Page) => (await win(page)).evaluate((w) => w.__saveGate.saveEverything());
/** Takes a hold the page keeps; answers whether it got one, and after how long. */
const hold = async (page: Page) =>
  (await win(page)).evaluate(async (w) => {
    const from = performance.now();
    w.__release = await w.__saveGate.holdEdits();
    return { held: !!w.__release, ms: performance.now() - from };
  });
const release = async (page: Page) => (await win(page)).evaluate((w) => w.__release?.());
/** The editor reads a caret that was moved a moment later (up to 20 ms); keys at machine speed overtake it, hold or no hold. */
const caretSettles = (page: Page) => page.waitForTimeout(150);
const inert = (page: Page) => page.locator("#root").evaluate((el) => el.hasAttribute("inert"));
const stored = (page: Page, title: string) =>
  page.evaluate(
    ({ prefix, title }) => {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(prefix)) continue;
        const p = JSON.parse(localStorage.getItem(key)!);
        if (p.title === title) return p.entries.map((e: { text: string }) => e.text).join("|") as string;
      }
      return null;
    },
    { prefix: PROJECT, title },
  );
const journalKeys = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("folio.recovery")));

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as Hooked;
    w.__SAVE_GATE_TEST__ = true;
    w.__refuse = [];
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (w.__refuse.some((p) => key.startsWith(p))) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      return setItem.call(this, key, value);
    };
  });
  await page.goto("/");
  await create(page, "Gate");
});

test("saved at once after typing: the words are stored and no journal is left", async ({ page }) => {
  await page.keyboard.type("Lighthouse");
  expect(await saveEverything(page)).toMatchObject({ saved: true });
  expect(await stored(page, "Gate")).toContain("Lighthouse");
  expect(await journalKeys(page)).toEqual([]);
});

test("a store that refuses: not saved, with a sentence, the words stay, and the same call works afterwards", async ({ page }) => {
  await refuse(page, PROJECT);
  await page.keyboard.type("Refused words");
  const answer = await saveEverything(page);
  expect(answer).toMatchObject({ saved: false, message: expect.stringMatching(/^Your writing in “Gate” could not be saved: .*quota.*\.$/) });
  await expect(editorOf(page)).toContainText("Refused words");
  expect((await journalKeys(page)).length).toBeGreaterThan(0);
  await refuse(page);
  expect(await saveEverything(page)).toMatchObject({ saved: true });
  expect(await stored(page, "Gate")).toContain("Refused words");
  expect(await journalKeys(page)).toEqual([]);
});

test("a full storage, journal and store together: not saved, although no journal key exists", async ({ page }) => {
  await refuse(page, PROJECT, "folio.recovery");
  await page.keyboard.type("Nowhere yet");
  expect(await saveEverything(page)).toMatchObject({ saved: false });
  expect(await journalKeys(page)).toEqual([]);
  await refuse(page);
  expect(await saveEverything(page)).toMatchObject({ saved: true });
  expect(await stored(page, "Gate")).toContain("Nowhere yet");
});

test("a crash with the words in the journal alone: the next opening has them", async ({ page }) => {
  await page.keyboard.type("Before. ");
  await saveEverything(page);
  await refuse(page, PROJECT);
  await page.keyboard.type("Only in the journal.");
  await expect(editorOf(page)).toContainText("Only in the journal.");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.reload();
  const row = page.locator(".project-row").filter({ hasText: "Gate" });
  await expect(editorOf(page).or(row).first()).toBeVisible();
  if (!(await editorOf(page).isVisible())) await row.getByRole("button").first().click();
  await expect(editorOf(page)).toContainText("Before. Only in the journal.");
  expect(await saveEverything(page)).toMatchObject({ saved: true });
  expect(await stored(page, "Gate")).toContain("Before. Only in the journal.");
});

test("two projects open: both are saved, and one that is refused is named after its tab is left", async ({ page }) => {
  await page.keyboard.type("In the first");
  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await create(page, "Second");
  await page.keyboard.type("In the second");
  const answer = await saveEverything(page);
  expect(answer).toMatchObject({ saved: true });
  expect(await stored(page, "Gate")).toContain("In the first");
  expect(await stored(page, "Second")).toContain("In the second");
  await refuse(page, PROJECT);
  await page.keyboard.type(" again");
  // Closing a tab whose writing cannot be saved keeps it, and the answer names it.
  await page.getByRole("button", { name: "Close Second" }).click();
  const refused = await saveEverything(page);
  expect(refused).toMatchObject({ saved: false, message: expect.stringContaining("“Second”") });
  expect((refused as { message: string }).message).not.toContain("“Gate”");
  await refuse(page);
  expect(await saveEverything(page)).toMatchObject({ saved: true });
  expect(await stored(page, "Second")).toContain("In the second again");
});

test("a hold: nothing typed gets in, that is said once, and after the release the caret is where it was", async ({ page }) => {
  await page.keyboard.type("one two");
  await caretSettles(page);
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");
  await caretSettles(page);
  expect((await hold(page)).held).toBe(true);
  expect(await inert(page)).toBe(true);
  await page.keyboard.type("XX");
  await expect(editorOf(page)).toHaveText(/^one two$/);
  expect(await saveEverything(page)).toMatchObject({ saved: true });
  await expect(page.getByText("was not applied")).toHaveCount(0);
  await release(page);
  expect(await inert(page)).toBe(false);
  await expect(page.getByText("A change made while your writing was being saved was not applied.")).toHaveCount(1);
  await expect(editorOf(page)).toBeFocused();
  await page.keyboard.type("Z");
  await expect(editorOf(page)).toHaveText(/^one Ztwo$/);
  expect(await saveEverything(page)).toMatchObject({ saved: true });
  expect(await stored(page, "Gate")).toContain("one Ztwo");
});

test("a hold in which nothing would have been typed: the release says nothing", async ({ page }) => {
  await page.keyboard.type("Kept");
  await caretSettles(page);
  await hold(page);
  for (const key of ["ArrowLeft", "Shift", "Escape", "Meta+b", "Control+b"]) await page.keyboard.press(key);
  // A caller's own dialog stands outside the page that is held.
  await page.evaluate(() => document.body.append(Object.assign(document.createElement("input"), { id: "own-dialog" })));
  await page.locator("#own-dialog").click();
  await page.keyboard.type("mine");
  await expect(page.locator("#own-dialog")).toHaveValue("mine");
  await release(page);
  await expect(editorOf(page)).toBeFocused();
  await page.keyboard.type("!");
  await expect(editorOf(page)).toHaveText(/^Kept!$/);
  await expect(page.getByText("was not applied")).toHaveCount(0);
});

for (const damaged of [false, true])
  test(`its own tab clicked while the store gives an older copy, over ${damaged ? "a damaged" : "a newer"} recovery copy: nothing is written over it, and closing and opening the project reads it`, async ({ page }) => {
    const raw = () => page.evaluate((prefix) => localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith(prefix))!)!, PROJECT);
    const older = await raw();
    await page.keyboard.type("second");
    expect(await saveEverything(page)).toMatchObject({ saved: true });
    const project = JSON.parse(await raw());
    const key = "folio.recovery." + project.id;
    const [first, ...others] = project.entries;
    const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "NEWEST" }] }] };
    const journal = damaged ? "{broken" : JSON.stringify({ ...project, revision: project.revision + 1, entries: [{ ...first, text: "NEWEST", content }, ...others] });
    await page.evaluate(
      ({ prefix, older, key, journal }) => {
        localStorage.setItem(key, journal);
        const getItem = Storage.prototype.getItem;
        Storage.prototype.getItem = function (k) {
          if (!k.startsWith(prefix)) return getItem.call(this, k);
          Storage.prototype.getItem = getItem;
          return older;
        };
      },
      { prefix: PROJECT, older, key, journal },
    );
    const there = () => page.evaluate((k) => localStorage.getItem(k), key);
    await page.locator(".project-tab.active button").first().click();
    await expect(page.getByText("Close the project and open it again.")).toBeVisible();
    await expect(editorOf(page)).toHaveText("second");
    expect(await there()).toBe(journal);
    expect(await saveEverything(page)).toMatchObject({ saved: false });
    await page.getByRole("button", { name: "Close Gate" }).click();
    expect(await there()).toBe(journal);
    await page.locator(".project-row").filter({ hasText: "Gate" }).getByRole("button").first().click();
    if (damaged) await page.getByRole("button", { name: "Set aside and open" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const words = damaged ? "second" : "NEWEST";
    await expect(editorOf(page)).toHaveText(words);
    await editorOf(page).click();
    await page.keyboard.press("Meta+ArrowRight");
    await caretSettles(page);
    await page.keyboard.type("!");
    await expect(page.getByText("Close the project and open it again.")).toHaveCount(0);
    expect(await saveEverything(page)).toMatchObject({ saved: true });
    expect(await stored(page, "Gate")).toBe(words + "!");
    expect(await journalKeys(page)).toEqual([]);
  });

for (const scroll of [false, true])
  test(`the tab on screen clicked over a newer recovery copy${scroll ? ", with Scroll through sections on" : ""}: its words are on screen, and the next letter goes into them`, async ({ page }) => {
    if (scroll) await seedSections(page, { count: 3, scroll: true });
    const editor = scroll ? page.getByRole("textbox", { name: "Writing editor, Section 1", exact: true }) : editorOf(page);
    await editor.click();
    await page.keyboard.type("second");
    expect(await saveEverything(page)).toMatchObject({ saved: true });
    const title = await page.evaluate((prefix) => {
      const project = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith(prefix))!)!);
      const [first, ...others] = project.entries;
      const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "NEWEST" }] }] };
      localStorage.setItem("folio.recovery." + project.id, JSON.stringify({
        ...project, revision: project.revision + 1, entries: [{ ...first, text: "NEWEST", content }, ...others],
      }));
      return project.title as string;
    }, PROJECT);
    await page.locator(".project-tab.active button").first().click();
    await expect(editor).toHaveText("NEWEST");
    await editor.click();
    await page.keyboard.press("Meta+ArrowRight");
    await caretSettles(page);
    await page.keyboard.type("!");
    await expect(editor).toHaveText("NEWEST!");
    expect(await saveEverything(page)).toMatchObject({ saved: true });
    expect((await stored(page, title))!.split("|")[0]).toBe("NEWEST!");
  });

test("the tab on screen clicked with nothing newer: the caret, the scroll place and Undo stay", async ({ page }) => {
  await editorOf(page).evaluate((el) => {
    const { editor } = el as unknown as { editor: { commands: { setContent(html: string, o: object): void } } };
    editor.commands.setContent("<p>one two</p>" + "<p>more</p>".repeat(150), { emitUpdate: true });
  });
  // Typing within half a second of that would be one Undo step with it.
  await page.waitForTimeout(700);
  await editorOf(page).locator("p").first().click();
  await page.keyboard.press("Meta+ArrowRight");
  await caretSettles(page);
  await page.keyboard.type(" three");
  await caretSettles(page);
  expect(await saveEverything(page)).toMatchObject({ saved: true });
  const place = (to?: number) =>
    editorOf(page).evaluate((el, to) => {
      let box: Element | null = el;
      while (box && !(box.scrollHeight > box.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
      if (to !== undefined) box!.scrollTop = to;
      const { selection } = (el as unknown as { editor: { state: { selection: { anchor: number; head: number } } } }).editor.state;
      return { at: box!.scrollTop, anchor: selection.anchor, head: selection.head };
    }, to);
  await place(900);
  await caretSettles(page);
  const before = await place();
  expect(before).toEqual({ at: 900, anchor: 14, head: 14 });
  await editorOf(page).evaluate((el) => void ((el as unknown as { __same: boolean }).__same = true));
  await page.locator(".project-tab.active button").first().click();
  await page.waitForTimeout(600);
  expect(await place()).toEqual(before);
  expect(await editorOf(page).evaluate((el) => (el as unknown as { __same?: boolean }).__same), "the same editor").toBe(true);
  await editorOf(page).focus();
  await page.keyboard.press("Meta+z");
  await expect(editorOf(page).locator("p").first()).toHaveText("one two");
});

/** A caller's own dialog with a text field, outside the page that is held, used and gone before the release. */
async function ownDialog(page: Page) {
  await page.evaluate(() => document.body.append(Object.assign(document.createElement("input"), { id: "own-dialog" })));
  await page.locator("#own-dialog").click();
  await page.keyboard.type("mine");
  await page.locator("#own-dialog").evaluate((el) => el.remove());
}
/** What is selected in the page; with `released`, in the same moment as the release. */
const selected = async (page: Page, released = false) =>
  (await win(page)).evaluate((w, released) => {
    if (released) w.__release?.();
    const s = w.getSelection()!;
    return [s.anchorNode?.nodeValue, s.anchorOffset, s.focusNode?.nodeValue, s.focusOffset];
  }, released);
const meanwhile: [string, (page: Page) => Promise<void>][] = [
  ["Tab", (page) => page.keyboard.press("Tab")],
  ["Shift+Tab", (page) => page.keyboard.press("Shift+Tab")],
  ["a dialog with a text field", ownDialog],
];
for (const [what, act] of meanwhile)
  for (const range of [false, true]) {
    test(`${what} during a hold: ${range ? "what was selected in the text still is" : "the caret in the text is where it was"}`, async ({ page }) => {
      await page.keyboard.type("one two");
      await caretSettles(page);
      for (let i = 0; i < 3; i++) await page.keyboard.press(range ? "Shift+ArrowLeft" : "ArrowLeft");
      await caretSettles(page);
      const before = await saveEverything(page);
      await editorOf(page).evaluate((el) => {
        const w = window as unknown as { __edits: number };
        w.__edits = 0;
        (el as unknown as { editor: { on(n: string, f: (e: { transaction: { docChanged: boolean } }) => void): void } }).editor.on(
          "transaction", ({ transaction }) => void (transaction.docChanged && w.__edits++),
        );
      });
      await hold(page);
      await act(page);
      await release(page);
      await caretSettles(page);
      await expect(editorOf(page)).toBeFocused();
      // Neither an edit, so no undo step, nor a new revision.
      expect(await page.evaluate(() => (window as unknown as { __edits: number }).__edits)).toBe(0);
      expect(await saveEverything(page)).toEqual(before);
      // Again, and now at the very moment of the release: the editor mends a caret at the start by itself, but later,
      // and not soon after a click.
      const was = await selected(page);
      await hold(page);
      await act(page);
      expect(await selected(page, true)).toEqual(was);
      await page.keyboard.type("Z");
      await expect(editorOf(page)).toHaveText(range ? /^one Z$/ : /^one Ztwo$/);
    });

    test(`${what} during a hold: ${range ? "what was selected in a field still is" : "the caret in a field is where it was"}`, async ({ page }) => {
      const field = page.getByRole("textbox", { name: "Search project" });
      await field.fill("abcd");
      await field.evaluate((el, end) => (el as HTMLInputElement).setSelectionRange(2, end), range ? 3 : 2);
      await hold(page);
      await act(page);
      await release(page);
      await expect(field).toBeFocused();
      await page.keyboard.type("Z");
      await expect(field).toHaveValue(range ? "abZd" : "abZcd");
    });
  }

test("a letter typed at once after the release lands where the caret was, and the page does not scroll", async ({ page }) => {
  await editorOf(page).evaluate((el) => {
    const { editor } = el as unknown as { editor: { commands: { setContent(html: string, o: object): void; setTextSelection(at: number): void } } };
    editor.commands.setContent("<p>one two</p>" + "<p>more</p>".repeat(150), { emitUpdate: true });
    editor.commands.setTextSelection(5);
  });
  await caretSettles(page);
  const scrolled = (to?: number) =>
    page.evaluate((to) => {
      let el = document.querySelector('[aria-label="Writing editor"]') as HTMLElement | null;
      while (el && !(el.scrollHeight > el.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
      const box = el ?? document.scrollingElement!;
      if (to !== undefined) box.scrollTop = to;
      return box.scrollTop;
    }, to);
  expect(await scrolled(900)).toBe(900);
  await caretSettles(page);
  await hold(page);
  await page.keyboard.press("Tab");
  await release(page);
  await caretSettles(page);
  expect(await scrolled()).toBe(900);
  await hold(page);
  await page.keyboard.press("Tab");
  await release(page);
  await page.keyboard.type("Z");
  await expect(editorOf(page).locator("p").first()).toHaveText("one Ztwo");
});

test("a change that gets past the page is refused by the app, and that is said once at the release", async ({ page }) => {
  await page.keyboard.type("Kept");
  await hold(page);
  await page.locator("#root").evaluate((el) => el.removeAttribute("inert"));
  await editorOf(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type("Q");
  expect(await saveEverything(page)).toMatchObject({ saved: true });
  expect(await stored(page, "Gate")).toBe("Kept");
  await expect(page.getByText("was not applied")).toHaveCount(0);
  await release(page);
  await expect(page.getByText("A change made while your writing was being saved was not applied.")).toBeVisible();
  // The letter is still on the page, so the next one brings it along.
  await page.keyboard.type("!");
  await expect(editorOf(page)).toContainText("KeptQ!");
  expect(await saveEverything(page)).toMatchObject({ saved: true });
  expect(await stored(page, "Gate")).toBe("KeptQ!");
});

test("a letter typed while a hold rests before it is taken is saved", async ({ page }) => {
  await page.keyboard.type("one");
  await caretSettles(page);
  const answer = await (await win(page)).evaluate(async (w) => {
    const asked = w.__saveGate.holdEdits();
    setTimeout(() => document.execCommand("insertText", false, "Z"), 20);
    w.__release = await asked;
    return w.__saveGate.saveEverything();
  });
  expect(answer).toMatchObject({ saved: true });
  expect(await stored(page, "Gate")).toBe("oneZ");
  await release(page);
  await expect(page.getByText("was not applied")).toHaveCount(0);
});

test("a new name still being typed when the hold comes is kept and saved", async ({ page }) => {
  await page.locator("button.project-switch").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Renamed");
  expect((await hold(page)).held).toBe(true);
  expect(await saveEverything(page)).toMatchObject({ saved: true });
  expect(await stored(page, "Renamed")).not.toBeNull();
  await release(page);
  await expect(page.getByText("was not applied")).toHaveCount(0);
});

test("a letter being composed: no hold after a second and a half, and typing goes on", async ({ page }) => {
  await page.keyboard.type("a");
  await editorOf(page).dispatchEvent("compositionstart");
  const asked = await hold(page);
  expect(asked.held).toBe(false);
  expect(asked.ms).toBeGreaterThanOrEqual(1_490);
  expect(asked.ms).toBeLessThan(3_000);
  expect(await inert(page)).toBe(false);
  await page.keyboard.type("b");
  await expect(editorOf(page)).toContainText("ab");
  await editorOf(page).dispatchEvent("compositionend");
  await page.keyboard.type("c");
  expect((await hold(page)).held).toBe(true);
  expect(await saveEverything(page)).toMatchObject({ saved: true });
  expect(await stored(page, "Gate")).toContain("abc");
  await release(page);
});

for (const [what, key, before] of [
  ["Cmd+Enter", "Meta+Enter", "amber"], ["Cmd+Backspace", "Meta+Backspace", "amber"], ["Tab", "Tab", "amber"],
  ["Shift+Tab", "Shift+Tab", "\tamber"],
] as const)
  test(`${what} changes the text, so in a hold it is said`, async ({ page }) => {
    for (const part of before) await (part === "\t" ? page.keyboard.press("Tab") : page.keyboard.type(part));
    await caretSettles(page);
    // The indent of a first line is taken back only from the start of that line.
    if (key === "Shift+Tab") await page.keyboard.press("Meta+ArrowLeft");
    await caretSettles(page);
    const revision = async () => {
      const answer = await saveEverything(page);
      return answer.saved ? Object.values(answer.revisions)[0] : answer.message;
    };
    const from = await revision();
    await hold(page);
    await page.keyboard.press(key);
    await release(page);
    await expect(page.getByText("was not applied")).toHaveCount(1);
    expect(await revision()).toBe(from);
    await caretSettles(page);
    await page.keyboard.press(key);
    await expect.poll(revision).not.toBe(from);
  });

test("keys on the Projects page, where nothing takes writing, are not said; in its search they are", async ({ page }) => {
  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await expect(page.locator(".project-row").first()).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await hold(page);
  for (const key of ["a", "Enter", "Tab", "Meta+v"]) await page.keyboard.press(key);
  await release(page);
  await caretSettles(page);
  await expect(page.getByText("was not applied")).toHaveCount(0);
  await page.getByRole("button", { name: "Search projects" }).click();
  await expect(page.getByRole("searchbox", { name: "Filter projects by title" })).toBeFocused();
  await hold(page);
  await page.keyboard.press("a");
  await release(page);
  await expect(page.getByText("was not applied")).toHaveCount(1);
});

for (const refused of [false, true])
  test(`its own tab clicked, and words added while the store is read${refused ? ", which the journal refuses" : ""}: nothing is lost`, async ({ page }) => {
    await page.keyboard.type("first PASSAGE");
    await page.getByRole("button", { name: "New section", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill("Beside");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await editorOf(page).fill("second");
    expect(await saveEverything(page)).toMatchObject({ saved: true });
    await page.locator(".sidebar .entry-main").filter({ hasText: /Opening/ }).click();
    await expect(editorOf(page)).toHaveText("first PASSAGE");
    await caretSettles(page);
    // The words arrive just after the store gave its copy.
    await page.evaluate(
      ({ prefix, refused }) => {
        const w = window as unknown as Hooked;
        const project = Object.keys(localStorage).find((k) => k.startsWith(prefix))!;
        const { editor } = document.querySelector('[aria-label="Writing editor"]') as unknown as {
          editor: { state: { doc: { content: { size: number } } }; commands: { insertContentAt(at: number, text: string): void } };
        };
        const getItem = Storage.prototype.getItem;
        Storage.prototype.getItem = function (key) {
          const read = getItem.call(this, key);
          if (key !== project) return read;
          Storage.prototype.getItem = getItem;
          if (refused) w.__refuse = ["folio.recovery"];
          editor.commands.insertContentAt(editor.state.doc.content.size - 1, " NEW WORDS");
          w.__refuse = [];
          return read;
        };
      },
      { prefix: PROJECT, refused },
    );
    await page.locator(".project-tab.active button").first().click();
    await expect(editorOf(page)).toHaveText("first PASSAGE NEW WORDS");
    await page.locator(".sidebar .entry-main").filter({ hasText: /Beside/ }).click();
    await expect(editorOf(page)).toHaveText("second");
    await editorOf(page).click();
    await page.keyboard.press("End");
    await caretSettles(page);
    await page.keyboard.type("XY");
    expect(await saveEverything(page)).toMatchObject({ saved: true });
    expect(await stored(page, "Gate")).toBe("first PASSAGE NEW WORDS|secondXY");
  });

test("a project with a field of its own named as the journal's: words in the journal alone come back, the field stays", async ({ page }) => {
  await page.keyboard.type("OLD");
  await saveEverything(page);
  await page.evaluate((prefix) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith(prefix))!;
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), journaled: [], bodies: { description: "mine" } }));
  }, PROJECT);
  page.on("dialog", (dialog) => void dialog.accept());
  const reopen = async () => {
    await page.reload();
    const row = page.locator(".project-row").filter({ hasText: "Gate" });
    await expect(editorOf(page).or(row).first()).toBeVisible();
    if (!(await editorOf(page).isVisible())) await row.getByRole("button").first().click();
    await expect(editorOf(page)).toBeVisible();
  };
  await reopen();
  await refuse(page, PROJECT);
  await editorOf(page).fill("NEW");
  await expect.poll(() => journalKeys(page)).toHaveLength(1);
  await reopen();
  await expect(editorOf(page)).toHaveText("NEW");
  expect(await saveEverything(page)).toMatchObject({ saved: true });
  expect(await stored(page, "Gate")).toBe("NEW");
  expect(await page.evaluate((prefix) => {
    const { journaled, bodies } = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith(prefix))!)!);
    return { journaled, bodies };
  }, PROJECT)).toEqual({ journaled: [], bodies: { description: "mine" } });
});

test("an open tab whose recovery header is empty text: not everything is saved", async ({ page }) => {
  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await create(page, "Other");
  await page.evaluate(() => {
    const { id } = JSON.parse(localStorage.getItem("personal-word.tabs")!).find((t: { title: string }) => t.title === "Gate");
    localStorage.setItem("folio.recovery." + id, "");
  });
  expect(await saveEverything(page)).toEqual({ saved: false, message: "“Gate” has changes that are not saved yet.", unsaved: [expect.any(String)] });
});
