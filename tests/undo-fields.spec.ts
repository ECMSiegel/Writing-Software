import { test, expect, type Locator, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";

// Card B3: a text field over the writing keeps its own undo and redo. Neither the words on the page nor the saved
// project move, by the key and from the Edit menu, also when the field has nothing left to undo.

const PRE = "folio.preview.project.";
/** The Edit menu lets the browser undo in a field. Only WebKit, the Mac app's engine, can be asked for that here. */
const WAYS = process.env.PW_BROWSER === "webkit" ? (["key", "menu"] as const) : (["key"] as const);
type Way = (typeof WAYS)[number];

const surface = (page: Page) => page.locator(".writing-surface").first();
const onPage = (page: Page) => surface(page).evaluate((el) => JSON.stringify((el as unknown as { editor: { getJSON(): unknown } }).editor.getJSON()));
/** The saved project without its dates and counts. A page header or a new source typed in and emptied again leaves an empty one: that is left out. */
const saved = (page: Page) => page.evaluate((pre) => {
  const { order, entries, annotations, research, documentSettings } = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith(pre))!)!);
  const sources = research?.sources.filter((s: { title: string }) => s.title);
  return JSON.stringify({ order, entries: entries.map((e: { title: string; content: unknown }) => [e.title, e.content]), annotations, research: { ...research, sources }, documentSettings },
    (key, value) => (/^page(Header|Footer)Text$/.test(key) && value === "" ? undefined : value));
}, PRE);
const menuClick = (page: Page, id: string) =>
  page.evaluate((detail) => void window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail })), id);
const press = (page: Page, way: Way | "menu", redo = false) => way === "key"
  ? page.keyboard.press(redo ? "ControlOrMeta+Shift+z" : "ControlOrMeta+z")
  : menuClick(page, redo ? "redo" : "edit.undo");

/** Typing, a deleted section and typing again: three things an undo that leaks out of a field would take. */
async function start(page: Page) {
  await page.setViewportSize({ width: 1700, height: 1000 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Field undo");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await surface(page).click();
  await page.keyboard.type("First words.");
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Extra");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Delete section", exact: true }).click();
  await expect(page.locator(".sidebar .entry-row").filter({ hasText: "Extra" })).toHaveCount(0);
  await expect(surface(page)).toHaveText("First words.");
  await surface(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" Second words.");
  await expect(surface(page)).toHaveText("First words. Second words.");
}
const research = async (page: Page, tab: string) => {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: tab, exact: true }).click();
};
const pageSetup = async (page: Page) => {
  const more = page.getByRole("button", { name: "More formatting", exact: true });
  if (await more.isVisible()) await more.click();
  await page.getByRole("button", { name: "Page setup", exact: true }).click();
};
const insertNote = async (page: Page) => {
  await research(page, "Notes");
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
};
const FIELDS: Record<string, (page: Page) => Promise<Locator>> = {
  "Page header": async (page) => {
    await pageSetup(page);
    return page.getByLabel("Page header text");
  },
  "Page footer": async (page) => {
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Writing", exact: true }).click();
    return page.locator('[data-setting="page.footerText"]').getByRole("textbox", { name: "Page footer text" });
  },
  Find: async (page) => {
    await page.keyboard.press("ControlOrMeta+f");
    return page.getByRole("textbox", { name: "Find", exact: true });
  },
  "Replace with": async (page) => {
    await page.keyboard.press("ControlOrMeta+f");
    await page.getByRole("search").getByRole("button", { name: /replace/i }).first().click();
    return page.getByRole("textbox", { name: "Replace with" });
  },
  "sidebar search": async (page) => page.getByRole("textbox", { name: "Search project" }),
  "note in Research": async (page) => {
    await insertNote(page);
    return page.getByLabel("Footnote text", { exact: true });
  },
  "note on the page": async (page) => {
    await insertNote(page);
    const note = page.getByLabel("Footnote 1 text").first();
    await note.click();
    return note;
  },
  "source title": async (page) => {
    await research(page, "Sources");
    const manual = page.getByRole("button", { name: "Enter manually", exact: true });
    if (!(await manual.isVisible())) await page.getByRole("button", { name: "Add sources" }).click();
    await manual.click();
    return page.getByLabel("Title", { exact: true });
  },
  "name dialog": async (page) => {
    await page.getByRole("button", { name: "New section", exact: true }).click();
    return page.getByLabel("Title", { exact: true });
  },
};

for (const way of WAYS)
  for (const [name, open] of Object.entries(FIELDS))
    test(`${name}, by ${way}`, async ({ page }) => {
      test.setTimeout(60_000);
      await start(page);
      const field = await open(page);
      await field.click();
      await page.waitForTimeout(1500);
      const [words, store, empty] = [await onPage(page), await saved(page), await field.inputValue()];
      const same = async (when: string) => {
        await page.waitForTimeout(150);
        expect.soft(await onPage(page), `${when}: the words on the page`).toBe(words);
        await expect.soft(field, `${when}: the keyboard`).toBeFocused();
      };
      for (const redo of [false, false, true, true]) {
        await press(page, way, redo);
        await same(`nothing typed, ${redo ? "redo" : "undo"}`);
      }
      await page.keyboard.type("abc");
      const typed = empty + "abc";
      await expect(field).toHaveValue(typed);
      await press(page, way);
      await same("typed, first undo");
      expect.soft(await field.inputValue(), "its own undo").not.toBe(typed);
      for (let i = 2; i <= 5; i++) {
        await press(page, way);
        await same(`typed, undo ${i}`);
      }
      expect.soft(await field.inputValue(), "all taken back").toBe(empty);
      await page.waitForTimeout(1500);
      expect.soft(await saved(page), "the saved project, with nothing left to undo").toBe(store);
      for (let i = 1; i <= 5; i++) {
        await press(page, way, true);
        await same(`redo ${i}`);
      }
      expect.soft(await field.inputValue(), "its own redo").toBe(typed);
      // The writing's own undo is still whole. An open dialog keeps the keys.
      if (name === "name dialog") return;
      await surface(page).focus();
      await expect(async () => {
        await press(page, way);
        await expect(surface(page)).not.toContainText("Second words", { timeout: 100 });
      }).toPass({ timeout: 6000 });
      await expect(surface(page)).toContainText("First words.");
    });

test("another field's typing: Cmd+Z in the search box leaves the page header", async ({ page }) => {
  await start(page);
  await pageSetup(page);
  await page.getByLabel("Page header text").click();
  await page.keyboard.type("Siegel");
  await page.getByRole("textbox", { name: "Search project" }).evaluate((el: HTMLElement) => el.focus());
  for (let i = 0; i < 3; i++) {
    await press(page, "key");
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(1500);
  expect(JSON.parse(await saved(page)).documentSettings?.pageHeaderText).toBe("Siegel");
});

for (const way of WAYS) {
  test(`picture caption, by ${way}`, async ({ page }) => {
    await start(page);
    await surface(page).evaluate((el) => (el as unknown as { editor: { commands: { insertContent(node: object): void } } }).editor.commands.insertContent({ type: "image", attrs: { assetId: "a".repeat(64), alt: "" } }));
    const caption = page.locator(".writing-surface textarea, .writing-surface input[type=text]").first();
    await caption.click({ force: true });
    await page.keyboard.type("abc");
    for (let i = 0; i < 4; i++) {
      await press(page, way);
      await page.waitForTimeout(200);
    }
    await expect(caption).toHaveValue("");
    await expect(surface(page)).toContainText("First words. Second words.");
  });

  test(`a field typed in before the last writing: the page stays, by ${way}`, async ({ page }) => {
    await start(page);
    await pageSetup(page);
    const field = page.getByLabel("Page header text");
    await field.click();
    await page.keyboard.type("abc");
    await page.waitForTimeout(700);
    await surface(page).locator("p").first().click();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type(" Third words.");
    await page.waitForTimeout(700);
    if (!(await field.isVisible())) await pageSetup(page);
    await field.click();
    const words = await onPage(page);
    for (const redo of [false, false, false, false, true, true, true, true]) {
      await press(page, way, redo);
      await page.waitForTimeout(200);
      expect.soft(await onPage(page), redo ? "redo" : "undo").toBe(words);
    }
  });
}

for (const scroll of [false, true])
  test(`writing in a section that is no longer on screen stays, Scroll through sections ${scroll ? "on" : "off"}`, async ({ page }) => {
    await page.setViewportSize({ width: 1700, height: 1000 });
    const lines = (i: number) => Array.from({ length: 30 }, (_, n) => ({ type: "paragraph", content: [{ type: "text", text: `Section ${i + 1} line ${n} with some words in it.` }] }));
    await seedSections(page, { count: 12, scroll, blocks: lines });
    await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 1$/ }).click();
    await surface(page).locator("p").first().click();
    await page.keyboard.type("TYPED ");
    await page.waitForTimeout(700);
    await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 11/ }).click();
    await page.waitForTimeout(2000);
    await page.getByRole("textbox", { name: "Search project" }).click();
    const before = await saved(page);
    expect(before).toContain("TYPED ");
    for (let i = 0; i < 3; i++) {
      await press(page, "key");
      await page.waitForTimeout(150);
    }
    await page.waitForTimeout(1500);
    expect(await saved(page)).toBe(before);
  });

test("Edit > Undo with the keyboard on a checkbox of Page setup, which is no text field, takes the last change back", async ({ page }) => {
  await start(page);
  await pageSetup(page);
  const box = page.getByRole("checkbox", { name: "Page numbers" });
  await box.uncheck();
  await box.focus();
  const words = await onPage(page);
  await press(page, "menu");
  await expect(box).toBeChecked();
  expect(await onPage(page)).toBe(words);
});
