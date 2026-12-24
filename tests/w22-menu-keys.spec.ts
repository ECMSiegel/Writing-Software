import { expect, test, type Locator, type Page } from "@playwright/test";
import { insertAction } from "./helpers/toolbarMenus";
import { create } from "./pages-helpers";

// W22: with a toolbar menu (Align), a toolbar panel, a right-click menu or the table menu open over selected words, a
// letter, Backspace or Delete (on a Mac also Ctrl+H, Ctrl+D and Ctrl+O) must not reach the text: see
// components/keepKeyFromText.ts. In WebKit (the Mac app) the selected words stay the place where typing goes even while
// the menu has the focus, so a key it does not stop replaces or removes them. Chromium never sends it there: so the
// test also asks whether the menu stopped the key, which fails in both engines when it does not.
test.use({ viewport: { width: 1600, height: 900 } });

const WORDS = "one two three four";
const KEYS = ["q", "Shift+Q", "Backspace", "Delete", "Alt+Backspace", "Meta+Backspace", "Control+h", "Control+d", "Control+o"];
const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const selected = (page: Page) => page.evaluate(() => getSelection()?.toString());

/** WORDS in the open section (`inTable`: in the first cell of a table), the last word selected with the keys. The
 *  editor takes a selection over a moment after the browser makes it, so each step waits as long as a person would. */
async function selectFour(page: Page, inTable = false, words = WORDS) {
  await expect(async () => {
    if (inTable) {
      const cell = editorOf(page).locator("th, td").first();
      if (!(await cell.count())) await insertAction(page, "Insert table");
      await cell.click({ clickCount: 3 });
      await page.keyboard.type(WORDS);
    } else await editorOf(page).fill(words); // leaves the caret at the end
    await page.waitForTimeout(150);
    for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+ArrowLeft");
    await page.waitForTimeout(150);
    expect(await selected(page)).toBe("four");
  }).toPass({ timeout: 10_000 });
}

/** Opens the menu afresh for each key, so a key that gets through cannot hide the next one. */
async function keysStayInMenu(page: Page, menu: Locator, open: () => Promise<void>, keys = KEYS, inTable = false, still = "four") {
  for (const key of keys) {
    await selectFour(page, inTable);
    await open();
    expect(await selected(page), "the words are still selected under the menu").toBe(still);
    await page.evaluate(() => {
      const w = window as unknown as { keyStopped?: boolean };
      const last = (event: KeyboardEvent) => {
        if (["Alt", "Meta", "Shift", "Control"].includes(event.key)) return;
        w.keyStopped = event.defaultPrevented;
        window.removeEventListener("keydown", last);
      };
      window.addEventListener("keydown", last);
    });
    await page.keyboard.press(key);
    expect.soft(await page.evaluate(() => (window as unknown as { keyStopped?: boolean }).keyStopped), `the menu stops ${key}`).toBe(true);
    await expect.soft(editorOf(page), `the words after ${key}`).toHaveText(WORDS, { timeout: 1000 });
    await expect.soft(menu, `the menu after ${key}`).toBeVisible();
    // A press on the page closes the menu whatever the key did.
    await page.mouse.click(800, 700);
    await expect(menu).toHaveCount(0);
  }
}

test("Align: letters, Backspace and Delete leave the selected words alone", async ({ page }) => {
  await create(page, "Menu keys");
  const align = page.locator(".format-bar").getByRole("button", { name: "Align", exact: true });
  const menu = page.getByRole("menu", { name: "Align", exact: true });
  const open = async () => {
    await align.click();
    await expect(menu.getByRole("menuitemradio", { checked: true })).toBeFocused();
  };
  await keysStayInMenu(page, menu, open);

  // Escape gives the focus back with the words still selected.
  await selectFour(page);
  await open();
  await page.keyboard.press("q");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(align).toBeFocused();
  expect(await selected(page)).toBe("four");

  // The arrows and Enter still pick, and typing straight after goes over the selected word.
  await open();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.keyboard.type("five");
  await expect(editorOf(page)).toHaveText("one two three five");
  await expect(editorOf(page).locator("p").first()).toHaveCSS("text-align", "center");
});

test("a right-click menu: letters, Backspace and Delete leave the selected words alone", async ({ page }) => {
  test.setTimeout(150_000);
  // The Color palette gives a header's menu its row of colour swatches, which are buttons of their own.
  await page.addInitScript(() =>
    localStorage.setItem(
      "folio.workspace.appearance",
      JSON.stringify({ theme: "system", palette: "color", sections: { manuscript: "blue", fragments: "green", research: "orange" } }),
    ),
  );
  await create(page, "Menu keys");
  const title = page.locator('.sidebar-groups [data-group="manuscript"] .group-title');
  const menu = page.getByRole("menu");
  const swatch = menu.getByRole("menuitemradio", { name: "Blue", exact: true });
  const open = async () => {
    await title.click({ button: "right" });
    await expect(menu).toBeFocused();
  };
  await keysStayInMenu(page, menu, open);
  await keysStayInMenu(page, menu, async () => {
    await open();
    await page.keyboard.press("End");
    await expect(swatch).toBeFocused();
  });

  // Escape gives the focus back to the header with the words still selected.
  await selectFour(page);
  await open();
  await page.keyboard.press("q");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(title).toBeFocused();
  expect(await selected(page)).toBe("four");

  // The arrows and Enter still pick, and back in the text typing goes over the selected word.
  await open();
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(menu).toHaveCount(0);
  await editorOf(page).focus();
  await page.keyboard.type("five");
  await expect(editorOf(page)).toHaveText("one two three five");
});

test("a long right-click menu still scrolls with Page Down", async ({ page }) => {
  await create(page, "Menu keys");
  await page.setViewportSize({ width: 1240, height: 340 });
  await page.locator('[data-group="manuscript"] .entry-main').first().click({ button: "right", position: { x: 30, y: 12 } });
  const menu = page.getByRole("menu");
  await expect(menu).toBeFocused();
  await page.keyboard.press("PageDown");
  await expect.poll(() => menu.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
});

// Words selected in a cell have their own menu (K6, selection-context-menu.spec.ts), so this one is opened with the caret
// after them.
test("the table menu: letters, Backspace and Delete leave the words of its cell alone", async ({ page }) => {
  await create(page, "Menu keys");
  const menu = page.getByRole("menu", { name: "Table actions", exact: true });
  const open = async () => {
    if (await selected(page)) await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(150);
    await page.keyboard.press("Shift+F10");
    await expect(menu.getByRole("menuitem", { name: "Add row below" })).toBeFocused();
  };
  await keysStayInMenu(page, menu, open, KEYS, true, "");

  // Escape gives the focus back to the text; the arrows and Enter still pick.
  await selectFour(page, true);
  const rows = editorOf(page).locator("tr");
  const before = await rows.count();
  await open();
  await page.keyboard.press("q");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(editorOf(page)).toBeFocused();
  expect(await selected(page)).toBe("");
  await page.waitForTimeout(150); // opened again at once after a letter and Escape, the menu does not get the focus in WebKit (an old fault)
  await open();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(rows).toHaveCount(before + 1);
  await expect(editorOf(page)).toHaveText(WORDS);
});

/** A toolbar panel by its name: its button on the bar, the panel, and how to open it (it takes the focus itself). */
function panelOf(page: Page, name: string) {
  const button = page.locator(".format-bar").getByRole("button", { name, exact: true });
  const panel = page.getByRole("dialog", { name, exact: true });
  const open = async () => {
    await button.click();
    await expect(panel).toBeFocused();
  };
  return { button, panel, open };
}

for (const { name, control } of [
  { name: "Page setup", control: "Ruler" },
  { name: "Text colour and highlight", control: "Text colour red" },
  { name: "Line and paragraph spacing", control: "Double" },
])
  test(`${name}: keys on the panel or on a button in it leave the selected words alone`, async ({ page }) => {
    test.setTimeout(150_000);
    await create(page, "Menu keys");
    const { button, panel, open } = panelOf(page, name);
    // The panel itself has the focus when it opens, where Enter and Space press nothing.
    await keysStayInMenu(page, panel, open, [...KEYS, "Enter", "Space"]);
    await keysStayInMenu(page, panel, async () => {
      await open();
      await panel.getByRole("button", { name: control, exact: true }).focus();
    });

    await selectFour(page);
    await open();
    await page.keyboard.press("q");
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(button).toBeFocused();
    expect(await selected(page)).toBe("four");
  });

test("a panel's boxes, lists and number fields still take their keys", async ({ page }) => {
  await create(page, "Menu keys");
  await selectFour(page);
  const setup = panelOf(page, "Page setup");
  await setup.open();
  // Space ticks a box; a letter on it does nothing.
  const box = setup.panel.getByRole("checkbox", { name: "Link margins" });
  await box.focus();
  const ticked = await box.isChecked();
  await page.keyboard.press("q");
  await page.keyboard.press("Space");
  await expect(box).toBeChecked({ checked: !ticked });
  await expect(editorOf(page)).toHaveText(WORDS);
  // A list opens with Enter, goes to a row by its letter and takes it with Enter.
  const paper = setup.panel.getByRole("button", { name: "Paper size" });
  await paper.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option", { name: "Letter", exact: true })).toBeVisible();
  await page.keyboard.press("e");
  await page.keyboard.press("Enter");
  await expect(paper).toHaveText("Executive");
  await expect(editorOf(page)).toHaveText(WORDS);
  await page.keyboard.press("Escape");
  await expect(setup.panel).toHaveCount(0);

  await selectFour(page);
  const spacing = panelOf(page, "Line and paragraph spacing");
  await spacing.open();
  const field = spacing.panel.getByRole("spinbutton", { name: "Space after, points" });
  await field.focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("127");
  await expect(field).toHaveValue("127");
  await page.keyboard.press("Backspace");
  await expect(field).toHaveValue("12");
  await page.keyboard.press("Enter"); // takes the number and leaves the field
  await expect(field).not.toBeFocused();
  await expect(field).toHaveValue("12");
  await expect(editorOf(page)).toHaveText(WORDS);
  await expect(editorOf(page).locator("p").first()).toHaveCSS("margin-bottom", "16px");
});

// Gate 0: a key that scrolls still scrolls the list or panel that has the focus, and never reaches the text behind.
const LONG = "The the cat sat. ".repeat(40) + "four";
const topOf = (box: Locator) => box.evaluate((el) => Math.round(el.scrollTop));
const endOf = (box: Locator) => box.evaluate((el) => el.scrollHeight - el.clientHeight);
/** One page of keys: the browsers' own step on a Mac, or what is left to scroll. */
const pageOf = (box: Locator) =>
  box.evaluate((el) => Math.min(el.scrollHeight - el.clientHeight, Math.round(Math.max(el.clientHeight * 0.875, el.clientHeight - 40))));
const focusOn = (box: Locator) => box.evaluate((el) => { el.tabIndex = -1; el.focus({ preventScroll: true }); });

/** Presses `key` on what has the focus: `box` is then scrolled to `to`, the words and the focus are as they were. */
async function scrolls(page: Page, box: Locator, key: string, to: number) {
  const before = await page.evaluateHandle(() => document.activeElement);
  const words = await editorOf(page).textContent();
  await page.keyboard.press(key);
  await expect.poll(async () => Math.abs((await topOf(box)) - to), `${key} scrolls to ${to}`).toBeLessThanOrEqual(1);
  await page.waitForTimeout(100); // the editor takes a changed selection over a moment later
  expect(Math.abs((await topOf(box)) - to), `${key} leaves it at ${to}`).toBeLessThanOrEqual(1);
  expect(await selected(page), `the selected words after ${key}`).toBe("four");
  expect(await editorOf(page).textContent(), `the text after ${key}`).toBe(words);
  expect(await before.evaluate((el) => el === document.activeElement), `the focus after ${key}`).toBe(true);
}

/** Prose check open over LONG with "four" selected: its list of issues, longer than its box. */
async function proseList(page: Page) {
  const button = page.getByRole("button", { name: "Prose check", exact: true });
  const open = async () => {
    if (!(await button.isVisible())) await page.getByRole("button", { name: "More formatting", exact: true }).click();
    await button.click();
  };
  // Turned on first: a press on the box takes the selection out of the text.
  await selectFour(page, false, LONG);
  await open();
  await page.getByRole("checkbox", { name: "On", exact: true }).check();
  await page.mouse.click(20, 690);
  const list = page.locator(".prose-issues");
  await expect(list).toHaveCount(0);
  await selectFour(page, false, LONG);
  await open();
  await expect(list.locator(".prose-issue-row").nth(20)).toBeAttached();
  expect(await selected(page), "the words are still selected under the panel").toBe("four");
  return list;
}

test("a list in a panel scrolls by keys, from the list or a button in it, and stops at its ends", async ({ page }) => {
  await create(page, "Menu keys");
  const list = await proseList(page);
  const end = await endOf(list);
  const most = await pageOf(list);
  expect(end).toBeGreaterThan(most + 40);
  await focusOn(list);
  for (const [key, to] of [
    ["ArrowDown", 40], ["ArrowDown", 80], ["ArrowUp", 40], ["Home", 0], ["ArrowUp", 0], ["PageDown", most], ["PageUp", 0],
    ["Space", most], ["Shift+Space", 0], ["Enter", 0], ["ArrowRight", 0], ["ArrowLeft", 0],
    // With another key held WebKit moves the caret or takes in more words: stopped, and nothing to scroll.
    ["Shift+ArrowDown", 0], ["Alt+ArrowDown", 0], ["Meta+ArrowDown", 0], ["Meta+ArrowLeft", 0], ["Shift+PageDown", 0],
    ["Control+ArrowLeft", 0], ["End", end], ["ArrowDown", end], ["PageDown", end], ["Space", end], ["ArrowUp", end - 40],
  ] as const) await scrolls(page, list, key, to);

  await list.evaluate((el) => { el.scrollTop = 0; });
  await focusOn(list.locator(".prose-issue-dismiss").first());
  for (const [key, to] of [["ArrowDown", 40], ["PageDown", 40 + most], ["Home", 0], ["End", end], ["ArrowDown", end]] as const)
    await scrolls(page, list, key, to);
});

test("a panel unfolded inside More scrolls once for one key", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 700 });
  await create(page, "Menu keys");
  const list = await proseList(page);
  await expect(page.locator(".toolbar-popover.is-more .prose-issues")).toBeVisible();
  await focusOn(list);
  await scrolls(page, list, "ArrowDown", 40);
  await scrolls(page, list, "ArrowDown", 80);
});

test("a panel that fits stays still", async ({ page }) => {
  await create(page, "Menu keys");
  const { panel, open } = panelOf(page, "Page setup");
  await selectFour(page);
  await open();
  for (const key of ["ArrowDown", "ArrowUp", "Home", "End", "PageDown", "PageUp", "Space", "Meta+ArrowUp"]) await scrolls(page, panel, key, 0);
});

test("More, itself the box that scrolls, scrolls from its frame and from a panel unfolded in it", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 420 });
  await create(page, "Menu keys");
  await selectFour(page);
  await page.getByRole("button", { name: "More formatting", exact: true }).click();
  const more = page.locator(".toolbar-popover.is-more");
  await expect(more).toBeFocused();
  expect(await selected(page)).toBe("four");
  const most = await pageOf(more);
  expect(most).toBeGreaterThan(0);
  for (const [key, to] of [["PageDown", most], ["PageUp", 0], ["Space", most], ["Shift+Space", 0]] as const) await scrolls(page, more, key, to);

  await more.getByRole("button", { name: "Page setup", exact: true }).click();
  const panel = more.getByRole("dialog", { name: "Page setup", exact: true });
  await expect(panel).toBeFocused();
  await more.evaluate((el) => { el.scrollTop = 0; });
  const end = await endOf(more);
  expect(end).toBeGreaterThan(80);
  for (const [key, to] of [["ArrowDown", 40], ["ArrowDown", 80], ["Home", 0], ["End", end], ["ArrowDown", end], ["ArrowUp", end - 40]] as const)
    await scrolls(page, more, key, to);
});

test("a menu's own arrows go from row to row", async ({ page }) => {
  await create(page, "Menu keys");
  await selectFour(page);
  await page.locator(".format-bar").getByRole("button", { name: "Align", exact: true }).click();
  const rows = page.getByRole("menu", { name: "Align", exact: true }).getByRole("menuitemradio");
  await expect(rows.first()).toBeFocused();
  for (const [key, at] of [["ArrowDown", 1], ["ArrowDown", 2], ["ArrowUp", 1], ["End", 3], ["ArrowDown", 3], ["Home", 0]] as const) {
    await page.keyboard.press(key);
    await expect(rows.nth(at), key).toBeFocused();
    expect(await selected(page), key).toBe("four");
  }
});
