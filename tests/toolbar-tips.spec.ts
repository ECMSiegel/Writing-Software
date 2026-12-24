import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";

// K2: every control on the formatting bar says its name (and its key) in the shared tip, and none has a `title`.

const bar = (page: Page) => page.locator(".format-bar");
const control = (page: Page, name: string) => bar(page).getByRole("button", { name, exact: true });
const tip = (page: Page) => page.getByRole("tooltip");
const writing = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();
const titled = (page: Page) =>
  page.locator(".format-bar button[title]").evaluateAll((all) => all.map((el) => el.getAttribute("title")));

/** The bar's names whose action may carry a key; the key itself is read from Settings. */
const ACTIONS: Record<string, string> = {
  Undo: "edit.undo",
  Redo: "redo",
  Bold: "bold",
  Italic: "italic",
  Underline: "underline",
  Strikethrough: "strikethrough",
  "Focus mode": "focusMode",
  "Page view": "view.pageView",
  "Comment on selection": "commentOnSelection",
  "Move to Fragments": "keepAsFragment",
};
const plainName = (label: string) => label.replace(/\s*\([^()]*\)$/, "");

/** What Settings > Shortcuts shows for each of those actions ("" for none). */
async function shownKeys(page: Page) {
  const dialog = await openSettings(page, "Shortcuts");
  const closed = dialog.locator('button[aria-expanded="false"]');
  while ((await closed.count()) > 0) await closed.first().click();
  const keys: Record<string, string> = {};
  for (const [name, id] of Object.entries(ACTIONS)) {
    const chord = dialog.locator(`[data-shortcut="${id}"] .shortcut-chord`);
    keys[name] = (await chord.count()) ? ((await chord.first().textContent()) ?? "").trim() : "";
    if (!/^[⌃⌥⇧⌘]/.test(keys[name])) keys[name] = "";
  }
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  return keys;
}

const words = (name: string, keys: Record<string, string>) => (keys[name] ? `${name} (${keys[name]})` : name);

/** Focus by key: the bar is one Tab stop, so the chord goes there and the arrows move along it. */
async function keyTo(page: Page, target: Locator) {
  await page.mouse.move(2, 400);
  // focus(), not a click: the caret stays where it is (in a link, for "Remove link").
  await writing(page).focus();
  await page.keyboard.press("Meta+Alt+t");
  await page.keyboard.press("Home");
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("ArrowRight");
  }
  throw new Error("the arrows never reached the control");
}

async function selectWord(page: Page) {
  await writing(page).click();
  await page.keyboard.press("Meta+ArrowUp");
  await page.keyboard.press("Alt+Shift+ArrowRight");
}

async function start(page: Page, width = 2560, height = 1440) {
  await page.setViewportSize({ width, height });
  await create(page, "Tips");
  await writing(page).click();
  await page.keyboard.type("Some words to work with");
}

test("each button on the bar shows its name and key on keyboard focus, and Escape hides only the tip", async ({ page }) => {
  test.setTimeout(180_000);
  await start(page);
  const keys = await shownKeys(page);
  expect(keys.Undo).toBe("⌘Z");
  expect(keys.Bold).toBe("⌘B");
  expect(keys["Comment on selection"]).toBe("⌥⌘M");
  // Undo, Redo and the two end buttons need something to act on: two steps, the pause keeps them apart, one undone.
  await page.waitForTimeout(700);
  await selectWord(page);
  await page.keyboard.press("Meta+b");
  await page.waitForTimeout(700);
  await page.keyboard.press("Meta+i");
  await page.keyboard.press("Meta+z");
  await expect(control(page, "Undo")).toBeEnabled();
  await expect(control(page, "Redo")).toBeEnabled();
  await selectWord(page);
  await page.keyboard.press("Meta+Alt+t");
  await page.keyboard.press("Home");
  const seen: string[] = [];
  const wrong: string[] = [];
  for (let i = 0; i < 60; i++) {
    const here = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      return { tag: el.tagName, label: el.getAttribute("aria-label") ?? "", dropdown: el.classList.contains("dropdown-button") };
    });
    if (seen.includes(here.label)) break;
    seen.push(here.label);
    if (here.tag === "BUTTON" && !here.dropdown) {
      const name = plainName(here.label);
      const want = words(name, keys);
      const got = await tip(page).allTextContents();
      if (got.join() !== want) wrong.push(`${name}: tip ${JSON.stringify(got)}, wanted "${want}"`);
      else {
        const id = await tip(page).getAttribute("id");
        await expect(page.locator(":focus")).toHaveAttribute("aria-describedby", new RegExp(id!));
        await page.keyboard.press("Escape");
        await expect(tip(page)).toHaveCount(0);
        await expect(control(page, here.label)).toBeFocused();
      }
    }
    await page.keyboard.press("ArrowRight");
  }
  expect(wrong).toEqual([]);
  for (const name of ["Undo", "Decrease indent", "Increase font size", "Focus mode", "Align", "Insert", "Lists", "Page view",
    "Text colour and highlight", "Line and paragraph spacing", "Prose check", "Page setup", "Move to Fragments"])
    expect(seen.map(plainName), name).toContain(name);
});

test("a pointer at rest shows the tip, on a button that can do nothing too; a button that opens has none while open", async ({ page }) => {
  await start(page);
  const rest = async (target: Locator) => {
    await page.mouse.move(2, 400);
    await expect(tip(page)).toHaveCount(0);
    const at = (await target.boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  };
  await expect(control(page, "Redo")).toBeDisabled();
  await rest(control(page, "Redo"));
  await expect(tip(page)).toHaveText("Redo (⇧⌘Z)");
  for (const name of ["Align", "Line and paragraph spacing"]) {
    await rest(control(page, name));
    await expect(tip(page)).toHaveText(name);
    await control(page, name).click();
    await expect(tip(page)).toHaveCount(0);
    await page.waitForTimeout(700);
    await expect(tip(page)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(control(page, name)).toHaveAttribute("aria-expanded", "false");
  }
});

test("by key, a menu and a panel open without a tip and close back to their button without one", async ({ page }) => {
  await start(page);
  for (const [name, role] of [["Align", "menu"], ["Insert", "menu"], ["Page setup", "dialog"]] as const) {
    await keyTo(page, control(page, name));
    await expect(tip(page)).toHaveText(name);
    await page.keyboard.press("Enter");
    await expect(page.getByRole(role, { name, exact: true })).toBeVisible();
    await expect(tip(page)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole(role, { name, exact: true })).toHaveCount(0);
    await expect(control(page, name)).toBeFocused();
    await expect(tip(page)).toHaveCount(0);
  }
});

async function dropdownByKey(page: Page, name: string, words_: string) {
  const trigger = control(page, name);
  await expect(trigger).not.toHaveAttribute("title", /.*/);
  await keyTo(page, trigger);
  await expect(tip(page)).toHaveText(words_);
  await page.keyboard.press("Escape");
  await expect(tip(page)).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox", { name, exact: true })).toBeVisible();
  await expect(tip(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox", { name, exact: true })).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(tip(page)).toHaveCount(0);
}

test("the zoom, paragraph and font dropdowns show the same tip", async ({ page }) => {
  await start(page);
  await dropdownByKey(page, "Editor zoom", "Editor zoom");
  await dropdownByKey(page, "Paragraph style", "Paragraph style");
  await dropdownByKey(page, "Font family", "Font family");
});

test("no button on the bar has a title: plain words, a link, a table; Remove link says its name", async ({ page }) => {
  await start(page);
  expect(await titled(page)).toEqual([]);
  await selectWord(page);
  await control(page, "Insert").click();
  await page.getByRole("menu", { name: "Insert", exact: true }).getByRole("menuitem", { name: "Add link" }).click();
  const dialog = page.getByRole("dialog", { name: "Add link" });
  await dialog.getByLabel("Link address").fill("https://example.com");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(writing(page).locator("a")).toHaveCount(1);
  await writing(page).locator("a").click();
  await expect(control(page, "Remove link")).toBeVisible();
  expect(await titled(page)).toEqual([]);
  await keyTo(page, control(page, "Remove link"));
  await expect(tip(page)).toHaveText("Remove link");
  await page.keyboard.press("Escape");
  await expect(tip(page)).toHaveCount(0);
  await expect(control(page, "Remove link")).toBeFocused();
  await writing(page).click();
  await page.keyboard.press("Meta+ArrowDown");
  await page.keyboard.press("Enter");
  await control(page, "Insert").click();
  await page.getByRole("menu", { name: "Insert", exact: true }).getByRole("menuitem", { name: /table/i }).click();
  await expect(writing(page).locator("table")).toHaveCount(1);
  await expect(control(page, "Table controls")).toBeVisible();
  expect(await titled(page)).toEqual([]);
});

test("a screenplay: no title, and the style box says how Tab works", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Screenplay", exact: true }).click();
  await page.getByLabel("Project title").fill("Tips screenplay");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await writing(page).click();
  const style = control(page, "Screenplay paragraph style");
  await expect(style).toBeVisible();
  expect(await titled(page)).toEqual([]);
  await dropdownByKey(page, "Screenplay paragraph style", "Tab advances paragraph style; Shift Tab reverses");
});

test("inside More: rows have no tip and no title", async ({ page }) => {
  await start(page, 862, 700);
  const more = control(page, "More formatting");
  await keyTo(page, more);
  await expect(tip(page)).toHaveText("More formatting");
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog", { name: "More formatting", exact: true });
  await expect(panel).toBeVisible();
  await expect(tip(page)).toHaveCount(0);
  await expect(panel.locator("button[title]")).toHaveCount(0);
  const rows = panel.locator("[data-popover-item]");
  expect(await rows.count()).toBeGreaterThan(5);
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("ArrowDown");
    await expect(tip(page)).toHaveCount(0);
  }
  await rows.first().hover();
  await page.waitForTimeout(700);
  await expect(tip(page)).toHaveCount(0);
});

test("Undo and Redo still enable and run, and Undo's tip goes when it turns off", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await create(page, "Tips");
  await expect(control(page, "Undo")).toBeDisabled();
  await expect(control(page, "Redo")).toBeDisabled();
  await writing(page).click();
  await page.keyboard.type("Hello");
  await expect(control(page, "Undo")).toBeEnabled();
  await keyTo(page, control(page, "Undo"));
  await expect(tip(page)).toHaveText("Undo (⌘Z)");
  await page.keyboard.press("Enter");
  await expect(writing(page)).toHaveText("");
  await expect(control(page, "Undo")).toBeDisabled();
  await expect(tip(page)).toHaveCount(0);
  await expect(control(page, "Redo")).toBeEnabled();
  await control(page, "Redo").click();
  await expect(writing(page)).toHaveText("Hello");
});

test("a dropdown in Settings keeps its title", async ({ page }) => {
  await page.goto("/");
  const dialog = await openSettings(page, "Appearance");
  await expect(dialog.locator(".dropdown-button[title]").first()).toBeVisible();
});

// The two older faults of cards/W22.md, Known limits.
test("Line spacing: Enter in the number field keeps the focus in the panel, so Backspace stays on the page", async ({ page }) => {
  await start(page);
  await control(page, "Line and paragraph spacing").click();
  const panel = page.getByRole("dialog", { name: "Line and paragraph spacing", exact: true });
  const field = panel.getByLabel("Custom line spacing");
  await field.click();
  await field.fill("1.5");
  await page.keyboard.press("Enter");
  await expect(panel).toBeFocused();
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(500);
  await expect(panel).toBeVisible();
  await expect(writing(page)).toHaveText("Some words to work with");
});

test("the table menu, a letter, Escape and Shift+F10 at once: the menu opens with the focus", async ({ page }) => {
  await start(page);
  await page.keyboard.press("Meta+ArrowDown");
  await page.keyboard.press("Enter");
  await control(page, "Insert").click();
  await page.getByRole("menu", { name: "Insert", exact: true }).getByRole("menuitem", { name: /table/i }).click();
  await writing(page).locator("th, td").first().click();
  await page.keyboard.type("one two three four");
  await page.waitForTimeout(150); // the editor takes a selection over a moment after the browser makes it
  for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+ArrowLeft");
  await page.waitForTimeout(150);
  const menu = page.getByRole("menu", { name: "Table actions", exact: true });
  const first = menu.getByRole("menuitem", { name: "Add row below" });
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("Shift+F10");
    await expect(first, `opened, turn ${i}`).toBeFocused();
    await page.keyboard.press("q");
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await page.keyboard.press("Shift+F10");
    await expect(first, `opened again at once, turn ${i}`).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await page.waitForTimeout(300);
  }
});
