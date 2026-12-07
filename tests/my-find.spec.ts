import { test, expect, type Page } from "@playwright/test";

async function newProject(page: Page, text: string) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Find test");
  await page.getByRole("button", { name: "Save", exact: true }).click();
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
  await page.keyboard.press("Tab");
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
