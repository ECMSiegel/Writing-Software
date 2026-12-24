import { test, expect, type Page } from "@playwright/test";
import { openSettings } from "./helpers/settings";
import { tabKey } from "./helpers/tab";

async function newProject(page: Page, text: string) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Find test");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill(text);
  return editor;
}

test("Cmd+F opens the bar, finds, steps, replaces, and Escape returns to the text", async ({ page }) => {
  const editor = await newProject(page, "The cat sat. The cat ran. A concatenation.");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+f");
  const find = page.getByRole("textbox", { name: "Find", exact: true });
  await expect(find).toBeFocused();
  await find.fill("cat");
  await expect(page.getByRole("status").filter({ hasText: "of 3" })).toHaveText("1 of 3");
  await expect(page.locator(".writing-surface .find-match")).toHaveCount(3);
  await expect(page.locator(".writing-surface .find-current")).toHaveCount(1);
  await find.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "of 3" })).toHaveText("2 of 3");
  await find.press("Shift+Enter");
  await expect(page.getByRole("status").filter({ hasText: "of 3" })).toHaveText("1 of 3");
  await page.getByRole("button", { name: "Whole word" }).click();
  await expect(page.locator(".writing-surface .find-match")).toHaveCount(2);

  const shots = process.env.MY_SHOTS;
  if (shots) {
    await page.screenshot({ path: `${shots}/find-light.png` });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.screenshot({ path: `${shots}/find-dark.png` });
    await page.emulateMedia({ colorScheme: "light" });
  }

  await page.getByRole("button", { name: "Replace", exact: true }).click();
  await page.getByRole("textbox", { name: "Replace with" }).fill("dog");
  await page.getByRole("button", { name: "Replace all" }).click();
  await expect(editor).toContainText("The dog sat. The dog ran. A concatenation.");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editor).toContainText("The cat sat. The cat ran. A concatenation.");

  await find.click();
  await find.press("Escape");
  await expect(page.getByRole("textbox", { name: "Find", exact: true })).toHaveCount(0);
  await expect(editor).toBeFocused();
});

test("a match out of view comes into view with the first letter typed, on every step and round to the first again", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const line = (n: number) => `Line ${n} ${n % 40 === 0 ? "needle" : "straw"} and some more words.`;
  const editor = await newProject(page, Array.from({ length: 120 }, (_, i) => line(i + 1)).join("\n"));
  await editor.press("ControlOrMeta+Home");
  await page.keyboard.press("ControlOrMeta+f");
  const find = page.getByRole("textbox", { name: "Find", exact: true });
  await find.fill("needle");
  for (const count of ["1 of 3", "2 of 3", "3 of 3", "1 of 3"]) {
    await expect(page.getByRole("status").filter({ hasText: "of 3" })).toHaveText(count);
    await expect(page.locator(".writing-surface .find-current"), count).toBeInViewport({ ratio: 1 });
    await expect(find).toBeFocused();
    await find.press("Enter");
  }
});

test("Option+Cmd+F opens the replace row and Cmd+G steps while the bar is closed", async ({ page }) => {
  const editor = await newProject(page, "one two one two one");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+Alt+f");
  await expect(page.getByRole("textbox", { name: "Replace with" })).toBeVisible();
  await page.getByRole("textbox", { name: "Find", exact: true }).fill("one");
  await page.getByRole("textbox", { name: "Replace with" }).fill("1");
  await page.getByRole("button", { name: "Replace one" }).click();
  await expect(editor).toContainText("1 two one two one");
  await page.getByRole("textbox", { name: "Replace with" }).press("Enter");
  await expect(editor).toContainText("1 two 1 two one");
});

for (const width of [1440, 760]) {
  test(`the find bar fits inside a ${width} px window with every control apart`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    const editor = await newProject(page, "one two one two one");
    await editor.click();
    await page.keyboard.press("ControlOrMeta+Alt+f");
    await page.getByRole("textbox", { name: "Find", exact: true }).fill("one");
    await expect(page.getByRole("textbox", { name: "Replace with" })).toBeVisible();
    const boxes = await page.locator(".find-bar").locator("input, button").evaluateAll((els) =>
      els.map((el) => { const r = el.getBoundingClientRect(); return { name: el.getAttribute("aria-label") ?? "", x: r.x, y: r.y, w: r.width, h: r.height }; }));
    expect(boxes.length).toBeGreaterThanOrEqual(9);
    for (const b of boxes) {
      expect(b.w, b.name).toBeGreaterThan(20);
      expect(b.x, b.name).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w, b.name).toBeLessThanOrEqual(width);
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], c = boxes[j];
      const apart = a.x + a.w <= c.x + 0.5 || c.x + c.w <= a.x + 0.5 || a.y + a.h <= c.y + 0.5 || c.y + c.h <= a.y + 0.5;
      expect(apart, `${a.name} / ${c.name}`).toBe(true);
    }
    const shots = process.env.MY_SHOTS;
    if (shots) {
      await page.screenshot({ path: `${shots}/find-${width}-light.png` });
      await page.emulateMedia({ colorScheme: "dark" });
      await page.screenshot({ path: `${shots}/find-${width}-dark.png` });
    }
  });
}

test("the bar's icons grow on hover and on keyboard focus", async ({ page }) => {
  const editor = await newProject(page, "one two one");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+f");
  await page.getByRole("textbox", { name: "Find", exact: true }).fill("one");
  const scale = (name: string) => page.getByRole("button", { name, exact: true }).locator("svg")
    .evaluate((el) => { const t = getComputedStyle(el).transform; return t === "none" ? 1 : new DOMMatrix(t).a; });
  expect(await scale("Whole word")).toBe(1);
  await page.getByRole("button", { name: "Whole word", exact: true }).hover();
  await expect.poll(() => scale("Whole word")).toBeCloseTo(1.25, 2);
  const shots = process.env.MY_SHOTS;
  if (shots) {
    await page.screenshot({ path: `${shots}/find-hover-light.png` });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.screenshot({ path: `${shots}/find-hover-dark.png` });
    await page.emulateMedia({ colorScheme: "light" });
  }
  await page.mouse.move(0, 0);
  await page.getByRole("button", { name: "Match case", exact: true }).focus();
  await page.keyboard.press(tabKey(page));
  await expect(page.getByRole("button", { name: "Whole word", exact: true })).toBeFocused();
  await expect.poll(() => scale("Whole word")).toBeCloseTo(1.25, 2);
});

test("FP13a: Cmd+Z after Replace all puts every word back, with focus left on the page", async ({ page }) => {
  const editor = await newProject(page, "The cat sat. The cat ran.");
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Kept");
  await expect(editor).toContainText("The cat sat. The cat ran. Kept");
  await page.keyboard.press("ControlOrMeta+Alt+f");
  await page.getByRole("textbox", { name: "Find", exact: true }).fill("cat");
  await page.getByRole("textbox", { name: "Replace with" }).fill("dog");
  await page.getByRole("button", { name: "Replace all" }).click();
  await expect(editor).toContainText("The dog sat. The dog ran. Kept");
  // macOS WebKit does not focus a clicked button, so focus is left on the page.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editor).toContainText("The cat sat. The cat ran. Kept");
});

test("FP13b: a letter typed in the Replace box after Replace all is undone alone", async ({ page }) => {
  const editor = await newProject(page, "The cat sat. The cat ran.");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+Alt+f");
  await page.getByRole("textbox", { name: "Find", exact: true }).fill("cat");
  const replace = page.getByRole("textbox", { name: "Replace with" });
  await replace.fill("dog");
  await page.getByRole("button", { name: "Replace all" }).click();
  await replace.focus();
  await page.keyboard.type("s");
  await expect(replace).toHaveValue("dogs");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(replace).toHaveValue("dog");
  await expect(editor).toContainText("The dog sat. The dog ran.");
});

test("FP13c: a Replace all in one section never makes Cmd+Z in another section's find bar undo its typing", async ({ page }) => {
  const editor = await newProject(page, "The cat sat. The cat ran.");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+Alt+f");
  await page.getByRole("textbox", { name: "Find", exact: true }).fill("cat");
  await page.getByRole("textbox", { name: "Replace with" }).fill("dog");
  await page.getByRole("button", { name: "Replace all" }).click();
  await expect(editor).toContainText("The dog sat. The dog ran.");
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Second");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator('[data-group="manuscript"] .entry-row').filter({ hasText: "Second" })).toBeVisible();
  await editor.click();
  // The text goes in through the editor's own command, not typed keys: Chromium's native undo is
  // shared by the whole page, so Cmd+Z in any box would take typed keys back whatever the app does.
  await page.locator(".writing-surface").evaluate((el) => (el as unknown as { editor: { commands: { insertContent: (t: string) => void } } }).editor.commands.insertContent("Bird words"));
  await expect(editor).toContainText("Bird words");
  await page.keyboard.press("ControlOrMeta+f");
  await expect(page.getByRole("textbox", { name: "Find", exact: true })).toBeFocused();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editor).toContainText("Bird words");
});

test("FP13d: a sidebar delete after Replace all is undone first, then the replacement", async ({ page }) => {
  const editor = await newProject(page, "The cat sat. The cat ran.");
  const rows = page.locator('[data-group="manuscript"] .entry-row');
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Other");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await editor.fill("Other words.");
  await expect(rows).toHaveCount(2);
  await rows.first().click();
  await expect(editor).toContainText("The cat sat. The cat ran.");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+Alt+f");
  await page.getByRole("textbox", { name: "Find", exact: true }).fill("cat");
  await page.getByRole("textbox", { name: "Replace with" }).fill("dog");
  await page.getByRole("button", { name: "Replace all" }).click();
  await expect(editor).toContainText("The dog sat. The dog ran.");
  await rows.filter({ hasText: "Other" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  const confirm = page.getByRole("dialog").getByRole("button", { name: /^Delete/ });
  if (await confirm.count()) await confirm.first().click();
  await expect(rows).toHaveCount(1);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("ControlOrMeta+z");
  await expect(rows.filter({ hasText: "Other" })).toHaveCount(1);
  await expect(editor).toContainText("The dog sat. The dog ran.");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editor).toContainText("The cat sat. The cat ran.");
  await expect(rows.filter({ hasText: "Other" })).toHaveCount(1);
});

// ED-3: a click on a bar button must not strand Escape, and Replace puts the cursor in "Replace with".
const findBox = (page: Page) => page.getByRole("textbox", { name: "Find", exact: true });
const blurPage = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

test("Escape closes the bar after clicking the Replace toggle with focus lost", async ({ page }) => {
  const editor = await newProject(page, "one two one");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+f");
  await page.getByRole("button", { name: "Replace", exact: true }).click();
  await blurPage(page);
  await page.keyboard.press("Escape");
  await expect(findBox(page)).toHaveCount(0);
  await expect(editor).toBeFocused();
});

test("Escape closes the bar after clicking Match case with focus lost", async ({ page }) => {
  const editor = await newProject(page, "one two one");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+f");
  await page.getByRole("button", { name: /match case/i }).click();
  await blurPage(page);
  await page.keyboard.press("Escape");
  await expect(findBox(page)).toHaveCount(0);
});

test("Escape closes the bar after clicking the text and then Whole word", async ({ page }) => {
  const editor = await newProject(page, "one two one");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+f");
  await editor.click();
  await page.getByRole("button", { name: "Whole word", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(findBox(page)).toHaveCount(0);
});

test("opening Replace with the mouse puts the cursor in Replace with", async ({ page }) => {
  const editor = await newProject(page, "one two one");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+f");
  await page.getByRole("button", { name: "Replace", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Replace with" })).toBeFocused();
});

test("Escape with Settings open closes Settings and leaves the bar", async ({ page }) => {
  const editor = await newProject(page, "one two one");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+f");
  await openSettings(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
  await expect(findBox(page)).toHaveCount(1);
});

// ED-3 repair: Escape from anywhere else is left to that place's own handler first.
async function addSection(page: Page, title: string, text: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("textbox", { name: "Writing editor" }).fill(text);
}

test("Escape in an open toolbar dropdown closes the dropdown and leaves the bar", async ({ page }) => {
  const editor = await newProject(page, "one two one");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+f");
  await expect(findBox(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Font family", exact: true }).click();
  await expect(page.getByRole("listbox", { name: "Font family" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox", { name: "Font family" })).toHaveCount(0);
  await expect(findBox(page)).toHaveCount(1);
});

test("split view: Escape typed in the other pane leaves this pane's bar open and focus where it was", async ({ page }) => {
  await newProject(page, "Left words.");
  await addSection(page, "Right", "Right evidence.");
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Opening/ }).click();
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Right/ }).click({ modifiers: ["ControlOrMeta"] });
  const left = page.locator('.split-pane[data-side="left"]');
  const rightEd = page.locator('.split-pane[data-side="right"]').getByRole("textbox", { name: "Writing editor" });
  await left.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("ControlOrMeta+f");
  await expect(left.getByRole("textbox", { name: "Find", exact: true })).toHaveCount(1);
  await rightEd.click();
  await page.keyboard.press("Escape");
  await expect(left.getByRole("textbox", { name: "Find", exact: true })).toHaveCount(1);
  await expect(rightEd).toBeFocused();
});

test("Escape in the sidebar with two rows picked clears the picks and leaves the bar", async ({ page }) => {
  const editor = await newProject(page, "one two one");
  await addSection(page, "Second", "Second words.");
  const opening = page.locator('[data-group="manuscript"] .entry-row').filter({ hasText: "Opening" }).locator(".entry-main");
  const second = page.locator('[data-group="manuscript"] .entry-row').filter({ hasText: "Second" }).locator(".entry-main");
  await opening.click();
  await editor.click();
  await page.keyboard.press("ControlOrMeta+f");
  await expect(findBox(page)).toHaveCount(1);
  await opening.click();
  await second.click({ modifiers: ["Shift"] });
  await expect(opening).toHaveAttribute("aria-selected", "true");
  await expect(second).toHaveAttribute("aria-selected", "true");
  await expect(findBox(page)).toHaveCount(1);
  await second.focus(); // the click on Opening put the keyboard in its text, and a pick leaves it there
  await page.keyboard.press("Escape");
  await expect(opening).toHaveAttribute("aria-selected", "false");
  await expect(second).toHaveAttribute("aria-selected", "false");
  await expect(findBox(page)).toHaveCount(1);
});

// ED-3b: with a dialog open and focus fallen to the page, Escape is the dialog's, not the bar's.
test("Escape with a dialog open and focus on the page closes the dialog and leaves the bar", async ({ page }) => {
  const editor = await newProject(page, "one two one");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+f");
  await expect(findBox(page)).toHaveCount(1);
  await page.getByRole("button", { name: "New section", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New section" });
  await expect(dialog).toBeVisible();
  await page.locator(".modal-backdrop").click({ position: { x: 4, y: 4 } });
  await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(findBox(page)).toHaveCount(1);
});

// ED-3c ("One press, one thing"): with the sidebar unpinned and nothing picked, Escape hides the
// sidebar only; the next Escape closes the bar.
test("Escape with the sidebar unpinned hides the sidebar only and a second Escape closes the bar", async ({ page }) => {
  const editor = await newProject(page, "one two one");
  await page.getByRole("button", { name: "Unpin sidebar" }).click();
  await page.mouse.move(700, 400);
  const shell = page.locator(".sidebar-shell");
  await expect(shell).not.toHaveClass(/is-revealed/);
  await editor.click();
  await page.keyboard.press("ControlOrMeta+f");
  await expect(findBox(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Show sidebar" }).click();
  await expect(shell).toHaveClass(/is-revealed/);
  // Focus after a click is not keyboard focus (:focus-visible); move focus with a key first so leaving keeps the sidebar open.
  await page.keyboard.press(process.env.PW_BROWSER === "webkit" ? "Alt+Tab" : "Tab");
  const opening = page.locator('[data-group="manuscript"] .entry-row').filter({ hasText: "Opening" }).locator(".entry-main");
  await expect(async () => {
    await opening.focus({ timeout: 1000 });
    await expect(opening).toBeFocused({ timeout: 1000 });
  }).toPass();
  await expect(opening).toHaveAttribute("aria-selected", "false");
  await page.mouse.move(700, 400);
  await page.waitForTimeout(400);
  await expect(shell).toHaveClass(/is-revealed/);
  await page.keyboard.press("Escape");
  await expect(shell).not.toHaveClass(/is-revealed/);
  await expect(findBox(page)).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(findBox(page)).toHaveCount(0);
});
