import { test, expect, type Page } from "@playwright/test";
import { seedSections, setLayout, storedProjects as stored, type Layout } from "./helpers/sectionScroll";
import { closeSettings, openAllGroups, openSettings } from "./helpers/settings";
import { editorCaughtUp } from "./editor-sync";
import { closeDocumentSetup, openDocumentSetup, setupRow } from "./helpers/documentSetup";
import type { Locator } from "@playwright/test";

// SC-18: the palette's "Scroll through sections" (the same action as the View menu item) turns the mode on and off in
// the open project only; it still runs while a second writing pane pauses the mode; Settings > Shortcuts lists it with
// no key and a key can be given. The Mac menu itself cannot be opened here (hand-test line 12).
const KEY = "writing.scrollThroughSections";
const withdrawn = process.env.VITE_SC_DISABLED === "1";
test.skip(withdrawn, "a build with VITE_SC_DISABLED=1 has no such action (tests/sc-disabled.spec.ts)");

const palette = (page: Page) => page.getByRole("dialog", { name: "Command palette" });
const options = (page: Page) => palette(page).getByRole("option");

/** Runs the palette row by its name. The palette opens from the page itself, so it works whichever pane has focus. */
async function runFromPalette(page: Page) {
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
  await page.getByRole("combobox", { name: "Search commands" }).fill("Scroll through");
  await expect(options(page)).toHaveCount(1);
  await expect(options(page).first()).toHaveText(/^\s*Scroll through sections\s*$/);
  await page.keyboard.press("Enter");
  await expect(palette(page)).toHaveCount(0);
}

/** The action's row in Settings > Shortcuts, scrolled into view. */
async function shortcutRow(page: Page) {
  const dialog = await openSettings(page, "Shortcuts");
  const section = dialog.getByRole("region", { name: "Shortcuts" });
  await openAllGroups(section);
  const row = section.locator('[data-shortcut="view.scrollThroughSections"]');
  await row.scrollIntoViewIfNeeded();
  return row;
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
});

test("the palette row shows no key, and running it turns the mode on in this project only", async ({ page }) => {
  await seedSections(page, { count: 3 });
  const [first] = await stored(page);
  // A second project that must stay untouched.
  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Second project");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect.poll(async () => (await stored(page)).length).toBe(2);

  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await runFromPalette(page);

  const second = (await stored(page)).find((p) => p.id !== first.id)!;
  await expect.poll(async () => (await stored(page)).find((p) => p.id === second.id)!.settings?.[KEY]).toBe(true);
  expect((await stored(page)).find((p) => p.id === first.id)!.settings?.[KEY]).not.toBe(true);
});

test("while a second writing pane pauses the mode the palette still changes the setting, and the scroll follows when the pane closes", async ({ page }) => {
  await seedSections(page, { count: 4, scroll: true });
  const editor2 = page.getByRole("textbox", { name: "Writing editor, Section 2", exact: true });
  await editor2.click();
  await editorCaughtUp(editor2);
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 4$/ }).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(page.locator(".section-scroll")).toHaveCount(0);

  await runFromPalette(page); // paused: the setting turns off even though nothing shows
  await expect.poll(async () => (await stored(page))[0].settings?.[KEY]).toBe(false);
  await expect(page.locator(".split-pane")).toHaveCount(2);

  await runFromPalette(page); // and on again
  await expect.poll(async () => (await stored(page))[0].settings?.[KEY]).toBe(true);
  await expect(page.locator(".section-scroll")).toHaveCount(0); // still paused: two ordinary panes
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(1);
  await expect(page.locator(".section-scroll")).toHaveCount(1);
});

test("Settings > Shortcuts lists the action with no key", async ({ page }) => {
  await seedSections(page, { count: 3 });
  const row = await shortcutRow(page);
  await expect(row).toContainText("Scroll through sections");
  await expect(row.locator(".shortcut-chord")).not.toContainText(/[⌘⌥⌃⇧]/); // no default key
});

// SHOTS (2): the palette with "Scroll through" typed. Question for the reviewer: "Is the row there, and does it show no key?"
test(`pictures: the palette with "Scroll through" typed at 2560 x 1415, light`, async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: "light" });
  await seedSections(page, { count: 3 });
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).click();
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
  await page.getByRole("combobox", { name: "Search commands" }).fill("Scroll through");
  await expect(options(page)).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath("palette-scroll-through-2560-light.png") });
});

// T1078: turning the mode on or off, from Document setup, the View menu, the palette
// or an assigned key, keeps the caret where it is: the same section, the same position or selection, in view. Where the
// editor had the focus before the menu or the palette, the next letter typed lands there; Document setup returns focus
// to the replacement editor on close. Both directions, in
// pages and continuous, each with typing just before the switch that has not been saved yet.
type Route = "Document setup" | "menu" | "palette" | "key";
const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const words = (n: number, tag: string) => Array.from({ length: n }, (_, i) => `${tag}w${i}`).join(" ");
// Section 25 runs to several sheets, so a caret near its end lies far below its top; the rest are one line.
const longBlocks = (i: number) => (i === 24 ? Array.from({ length: 8 }, (_, k) => para(words(120, `t${k}`))) : [para(`Section ${i + 1} body text.`)]);
const ordinary = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const body = (page: Page, n: number) => page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });
const rowOf = (page: Page, n: number) =>
  page.locator('.sidebar-group[data-group="manuscript"] .entry-row .entry-main').filter({ hasText: new RegExp(`^Section ${n}$`) });

/** Puts the editor's selection on `word` (selected) or just after it (a caret), with the editor's own focus. */
async function placeAt(editor: Locator, word: string, select: boolean) {
  await editorCaughtUp(editor);
  await editor.evaluate((el: any, [w, sel]) => {
    const e = el.editor;
    let at = -1;
    e.state.doc.descendants((n: any, pos: number) => {
      if (at < 0 && n.isText) {
        const i = (n.text as string).indexOf(`${w} `);
        if (i >= 0) at = pos + i;
      }
    });
    if (at < 0) throw new Error(`no ${w}`);
    e.commands.setTextSelection(sel ? { from: at, to: at + (w as string).length } : at + (w as string).length);
  }, [word, select] as const);
  await editorCaughtUp(editor);
}
/** The editor's selection: the text just before it and the text it covers. */
const selectionOf = (editor: Locator) =>
  editor.evaluate((el: any) => {
    const { state } = el.editor;
    const { from, to } = state.selection;
    return { before: state.doc.textBetween(Math.max(0, from - 10), from, " "), selected: state.doc.textBetween(from, to, " ") };
  });
/** Whether the selection's head is drawn inside the writer's visible scroll area. */
const headInView = (editor: Locator) =>
  editor.evaluate((el: any) => {
    const view = el.editor.view;
    const c = view.coordsAtPos(view.state.selection.head);
    const s = el.closest(".writer-scroll") as HTMLElement | null;
    const b = (s ?? document.documentElement).getBoundingClientRect();
    return c.top >= b.top - 1 && c.bottom <= b.bottom + 1 ? "in view" : `out of view: ${Math.round(c.top)}..${Math.round(c.bottom)} in ${Math.round(b.top)}..${Math.round(b.bottom)}`;
  });
const storedText = (page: Page, n: number) =>
  page.evaluate((id) => {
    const k = Object.keys(localStorage).find((key) => key.startsWith("folio.preview.project."))!;
    return (JSON.parse(localStorage.getItem(k)!).entries as { id: string; text: string }[]).find((e) => e.id === id)?.text ?? "";
  }, `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`);

async function assignKey(page: Page) {
  const row = await shortcutRow(page);
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Meta+Shift+j");
  await expect(row.locator(".shortcut-chord")).toHaveText("⇧⌘J");
  await closeSettings(page);
}

async function toggle(page: Page, route: Route) {
  if (route === "menu") await page.evaluate(() => window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail: "view.scrollThroughSections" })));
  else if (route === "palette") await runFromPalette(page);
  else if (route === "key") await page.keyboard.press("Meta+Shift+j");
  else {
    await openDocumentSetup(page, "writing-view");
    const box = setupRow(page, "scrollThroughSections").getByRole("checkbox");
    await box.scrollIntoViewIfNeeded();
    const shown = await page.locator(".section-scroll").count();
    await box.click();
    await expect(page.locator(".section-scroll")).toHaveCount(shown ? 0 : 1); // the mode switched behind the panel
    // The switch finishes over the next frames (the section's layout first): then no writing editor beside the panel has
    // taken the focus.
    await page.evaluate(() => new Promise<void>((done) => { let n = 0; const f = () => (++n >= 20 ? done() : requestAnimationFrame(f)); requestAnimationFrame(f); }));
    expect(await page.evaluate(() => !!document.activeElement?.closest(".ProseMirror")), "the switch does not take the focus out of the panel").toBe(false);
    await closeDocumentSetup(page);
  }
}

for (const layout of ["pages", "continuous"] as Layout[]) {
  for (const route of ["Document setup", "menu", "palette", "key"] as Route[]) {
    test(`T1078 ${layout}, ${route}: turning the mode on and off keeps the caret, its selection and unsaved typing, in view, and the next letters land there`, async ({ page }) => {
      test.setTimeout(120_000);
      await seedSections(page, { count: 30, blocks: longBlocks });
      await setLayout(page, layout);
      if (route === "key") await assignKey(page);
      await rowOf(page, 25).click();
      await expect(ordinary(page)).toContainText("t0w0");
      await ordinary(page).click();
      await placeAt(ordinary(page), "t5w80", false);
      await page.keyboard.type("a1"); // not saved yet

      // Except after Document setup, the next letters are typed at once, with nothing awaited after the switch.
      await toggle(page, route); // on
      if (route === "Document setup") {
        await expect(page.locator(".section-scroll")).toHaveCount(1);
        await expect.poll(() => selectionOf(body(page, 25)), { message: "the caret is where the ordinary writer had it" })
          .toEqual({ before: expect.stringMatching(/ t5w80a1$/), selected: "" });
        await expect(body(page, 25), "the writing editor has the focus").toBeFocused();
      }
      await page.keyboard.type("b2");
      await expect(page.locator(".section-scroll")).toHaveCount(1);
      await expect(body(page, 25), "the letters typed after the switch land at the caret").toContainText("t5w80a1b2 t5w81");
      await expect(body(page, 25), "the writing editor has the focus").toBeFocused();
      await expect.poll(() => selectionOf(body(page, 25))).toEqual({ before: expect.stringMatching(/ t5w80a1b2$/), selected: "" });
      await expect.poll(() => headInView(body(page, 25))).toBe("in view");

      await page.keyboard.type("c3"); // not saved yet
      await placeAt(body(page, 25), "t6w30", true);
      await toggle(page, route); // off
      if (route === "Document setup") {
        await expect(page.locator(".section-scroll")).toHaveCount(0);
        await expect.poll(() => selectionOf(ordinary(page)), { message: "the ordinary writer has the same selection" })
          .toEqual({ before: expect.stringMatching(/ t6w29 $/), selected: "t6w30" });
        await expect(ordinary(page), "the writing editor has the focus").toBeFocused();
      }
      await page.keyboard.type("d4");
      await expect(page.locator(".section-scroll")).toHaveCount(0);
      await expect(ordinary(page), "the letters replace the selection the scroll had").toContainText("t6w29 d4 t6w31");
      await expect(ordinary(page), "the writing editor has the focus").toBeFocused();
      await expect.poll(() => headInView(ordinary(page))).toBe("in view");
      await expect(ordinary(page)).toContainText("t5w80a1b2c3 t5w81"); // nothing typed was lost
      await expect.poll(() => storedText(page, 25), { timeout: 15_000 }).toContain("t6w29 d4 t6w31");
      const text = await storedText(page, 25);
      expect(text).toContain("t5w80a1b2c3 t5w81");
      expect(text.split("a1b2c3").length, "the typing is stored once").toBe(2);
    });
  }
}

test("Cmd+Z after turning scrolling off undoes the typing before it; after turning it on that typing stays, and no surrounding text is lost", async ({ page }) => {
  test.setTimeout(120_000);
  await seedSections(page, { count: 30, blocks: longBlocks });
  await rowOf(page, 25).click();
  await ordinary(page).click();
  await placeAt(ordinary(page), "t5w80", false);
  await page.keyboard.type("k9"); // no "x9": after a digit the editor makes that a multiplication sign
  await toggle(page, "menu");
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await expect(body(page, 25)).toBeFocused();
  await page.keyboard.press("Meta+z");
  await expect(page.locator('button[aria-label="Undo"]:visible').first()).toBeDisabled();
  await expect(body(page, 25)).toContainText("k9");
  await page.keyboard.type("y8");
  await expect(body(page, 25)).toContainText("y8");
  await toggle(page, "menu");
  await expect(page.locator(".section-scroll")).toHaveCount(0);
  await expect(ordinary(page)).toBeFocused();
  await page.keyboard.press("Meta+z");
  await expect(ordinary(page)).not.toContainText("y8");
  const offText = await ordinary(page).innerText();
  await page.keyboard.press("Shift+Meta+z");
  await expect(ordinary(page)).toContainText("y8");
  for (let k = 0; k < 8; k++) for (const w of [0, 60, 119]) expect(offText, "every word of the section is still there").toContain(`t${k}w${w}`);
});

test("paused scroll keeps left typing history when the right pane closes", async ({ page }) => {
  await seedSections(page, { count: 4, scroll: true });
  const section = page.getByRole("textbox", { name: "Writing editor, Section 2", exact: true });
  await section.click();
  await editorCaughtUp(section);
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 4$/ }).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  const left = page.locator(".split-pane .writing-surface").first();
  const before = await left.innerText();
  await left.click();
  await page.keyboard.type("typed");
  const undo = page.locator('button[aria-label="Undo"]:visible').first();
  await expect(undo).toBeEnabled();
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(section).toContainText("typed");
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(section).toHaveText(before);
});

// K6.3 (B3): Undo goes back in one order over the whole project, whichever section has the keyboard.
test("Edit menu undo and redo go back in one order over the sections, whichever has the keyboard", async ({ page }) => {
  await seedSections(page, { count: 4, scroll: true });
  const first = body(page, 1);
  const second = body(page, 2);
  const before = await first.innerText();
  const otherBefore = await second.innerText();
  await first.click();
  await page.keyboard.type("alpha");
  const edited = await first.innerText();
  await second.click();
  await page.keyboard.type("beta");
  const other = await second.innerText();
  await first.click();
  const menu = (id: string) => page.evaluate(detail =>
    window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail })), id);
  await menu("edit.undo");
  await expect(second).toHaveText(otherBefore);
  await expect(first).toHaveText(edited);
  await menu("edit.undo");
  await expect(first).toHaveText(before);
  await expect(second).toHaveText(otherBefore);
  await menu("redo");
  await expect(first).toHaveText(edited);
  await expect(second).toHaveText(otherBefore);
  await menu("redo");
  await expect(first).toHaveText(edited);
  await expect(second).toHaveText(other);
});
