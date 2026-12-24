import { test, expect, type Page } from "@playwright/test";
import { closeSettings } from "./helpers/settings";
import { editorCaughtUp } from "./editor-sync";

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText(
    title,
  );
}

const palette = (page: Page) =>
  page.getByRole("dialog", { name: "Command palette" });
const options = (page: Page) => palette(page).getByRole("option");
const editor = (page: Page) =>
  page.getByRole("textbox", { name: "Writing editor" });

async function openPalette(page: Page) {
  await editor(page).click();
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Search commands" }),
  ).toBeFocused();
}

test("Cmd+Shift+P opens, typing filters, Escape returns focus to the editor", async ({
  page,
}) => {
  await createProject(page, "Palette open");
  await openPalette(page);
  // Opened by keyboard: no animation attribute.
  expect(await palette(page).getAttribute("data-animate")).toBeNull();
  await expect(options(page).filter({ hasText: "Take snapshot" })).toHaveCount(
    1,
  );
  await expect(
    options(page).filter({ hasText: "Command palette" }),
  ).toHaveCount(0);
  const all = await options(page).count();
  await page.keyboard.type("snap");
  expect(await options(page).count()).toBeLessThan(all);
  await expect(options(page).first()).toContainText(/snapshot/i);
  await page.keyboard.press("Escape");
  await expect(palette(page)).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
  // Cmd+Shift+P again toggles it shut.
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toHaveCount(0);
});

test("Enter on Take snapshot opens the snapshot prompt", async ({ page }) => {
  await createProject(page, "Palette snapshot");
  await openPalette(page);
  await page.keyboard.type("take snapshot");
  await expect(options(page)).toHaveCount(1);
  // Take snapshot is Option+Command+S; Strikethrough keeps Shift+Command+S.
  await expect(
    options(page).first().locator(".command-palette-hint"),
  ).toHaveText("⌥⌘S");
  await page.keyboard.press("Enter");
  await expect(palette(page)).toHaveCount(0);
  await expect(
    page.getByRole("dialog", { name: "Take snapshot" }),
  ).toBeVisible();
  await expect(page.getByLabel("Snapshot name")).toBeFocused();
});

test("Go to opens the entry; New fragment is listed and works", async ({
  page,
}) => {
  await createProject(page, "Palette goto");
  await addSection(page, "Alpha");
  await addSection(page, "Beta");
  await openPalette(page);
  await page.keyboard.type("go to alpha");
  await expect(options(page)).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText(
    "Alpha",
  );
  // Destinations.
  await openPalette(page);
  for (const name of [
    "Go to Research",
    "Go to Snapshots & history",
    "Go to Settings",
  ])
    await expect(options(page).filter({ hasText: name })).toHaveCount(1);
  await expect(options(page).filter({ hasText: "Go to Read" })).toHaveCount(0);
  await page.keyboard.type("go to settings");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("dialog", { name: "Settings" }),
  ).toBeVisible();
  await closeSettings(page);
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
  await page.keyboard.type("new fragment");
  await page.keyboard.press("Enter");
  await page.getByLabel("Title", { exact: true }).fill("Loose idea");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Rename fragment" }),
  ).toHaveText("Loose idea");
  await openPalette(page);
  await page.keyboard.type("go to loose");
  await expect(options(page)).toHaveCount(1);
});

test("rebinding in Settings > Shortcuts changes the chord the palette shows", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await createProject(page, "Palette rebind");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  const section = page.getByRole("region", { name: "Shortcuts" });
  await section.getByRole("button", { name: "File", exact: true }).click();
  const row = section.locator('[data-shortcut="snapshot"]');
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Meta+Shift+j");
  await expect(row.locator(".shortcut-chord")).toHaveText("⇧⌘J");
  await page.keyboard.press("Escape"); // Settings is a dialog now: close it before using the page
  await page
    .getByRole("button", { name: "Manuscript", exact: true })
    .first()
    .click();
  await openPalette(page);
  await page.keyboard.type("take snapshot");
  await expect(
    options(page).first().locator(".command-palette-hint"),
  ).toHaveText("⇧⌘J");
});

test("an outside click closes the palette", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await createProject(page, "Palette outside");
  await openPalette(page);
  await page.mouse.click(30, 780);
  await expect(palette(page)).toHaveCount(0);
});

test("a modal closes the palette, and the palette will not open over a modal", async ({
  page,
}) => {
  await createProject(page, "Palette modal");
  await openPalette(page);
  // Take snapshot is Option+Command+S; Strikethrough keeps Shift+Command+S.
  await page.keyboard.press("Alt+Meta+s");
  const dialog = page.getByRole("dialog", { name: "Take snapshot" });
  await expect(dialog).toBeVisible();
  await expect(palette(page)).toHaveCount(0);
  await expect(page.getByLabel("Snapshot name")).toBeFocused();
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toHaveCount(0);
  await expect(dialog).toBeVisible();
});

async function caretMidText(page: Page) {
  // Focus first, and open the palette only once the editor has read the arrows' caret (CI-3s1): the palette takes
  // focus, and the editor no longer reads the page's selection.
  await editor(page).focus();
  await editorCaughtUp(editor(page));
  await editor(page).click();
  await page.keyboard.type("hello world");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await editorCaughtUp(editor(page));
  expect(await editor(page).evaluate((el: any) => el.editor.state.selection.head)).toBe(9); // "hello wo|rld"
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
}

test("Escape puts the caret back where it was", async ({ page }) => {
  await createProject(page, "Palette caret esc");
  await caretMidText(page);
  await page.keyboard.press("Escape");
  await expect(palette(page)).toHaveCount(0);
  await page.keyboard.type("X");
  await expect(editor(page)).toContainText("hello woXrld");
});

test("Enter on a command that does not move focus keeps the caret", async ({
  page,
}) => {
  await createProject(page, "Palette caret enter");
  await caretMidText(page);
  await page.keyboard.type("switch light");
  await page.keyboard.press("Enter");
  await expect(palette(page)).toHaveCount(0);
  await page.keyboard.type("X");
  await expect(editor(page)).toContainText("hello woXrld");
});

test("the highlighted row's hint does not move and its padding is equal", async ({
  page,
}) => {
  await createProject(page, "Palette spacing");
  await openPalette(page);
  const option = page.getByRole("option").filter({ hasText: "Take snapshot" });
  await expect(option).not.toContainText("//");
  const hint = option.locator(".command-palette-hint");
  const right = async () => {
    const box = (await hint.boundingBox())!;
    return box.x + box.width;
  };
  const before = await right();
  await option.hover();
  const after = await right();
  expect(Math.abs(before - after)).toBeLessThanOrEqual(0.5);
  // Left and right padding are equal on every option.
  const pad = await option.evaluate((el) => {
    const s = getComputedStyle(el);
    return {
      left: parseFloat(s.paddingLeft),
      right: parseFloat(s.paddingRight),
    };
  });
  expect(pad.left).toBe(pad.right);
});

const SHOTS = process.env.PALETTE_SHOTS;
for (const scheme of ["light", "dark"] as const)
  for (const palettePick of ["Plain", "Color"] as const)
    test(`screenshot ${scheme} ${palettePick}`, async ({ page }) => {
      test.skip(!SHOTS, "set PALETTE_SHOTS to a folder to capture");
      await page.setViewportSize({ width: 1100, height: 800 });
      await page.emulateMedia({ colorScheme: scheme });
      await createProject(page, "Palette shot");
      await addSection(page, "Alpha");
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await page
        .getByRole("group", { name: "Palette" })
        .getByRole("button", { name: palettePick, exact: true })
        .click();
      await page
        .getByRole("button", { name: "Manuscript", exact: true })
        .first()
        .click();
      await openPalette(page);
      await page.keyboard.type("s");
      await page.keyboard.press("ArrowDown");
      await page.waitForTimeout(300);
      await page.screenshot({
        path: `${SHOTS}/palette-${scheme}-${palettePick.toLowerCase()}.png`,
      });
    });

// FP44 FAIL 4 (macOS WebKit): focusing the editor again scrolled it to the top. The palette must hand focus
// back with preventScroll, so the scroll stays put (Chromium does not scroll here, so the option is checked).
test("closing the palette gives focus back to the editor without scrolling", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLElement.prototype.focus;
    (window as unknown as { editorFocus: unknown[] }).editorFocus = [];
    HTMLElement.prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
      if (this.classList.contains("ProseMirror")) (window as unknown as { editorFocus: unknown[] }).editorFocus.push(options ?? null);
      return original.call(this, options);
    };
  });
  await createProject(page, "Palette scroll");
  await openPalette(page);
  await page.evaluate(() => { (window as unknown as { editorFocus: unknown[] }).editorFocus = []; });
  await page.keyboard.press("Escape");
  await expect(editor(page)).toBeFocused();
  const calls = await page.evaluate(() => (window as unknown as { editorFocus: unknown[] }).editorFocus);
  expect(calls.length).toBeGreaterThan(0);
  expect(calls.every((c) => (c as FocusOptions | null)?.preventScroll === true)).toBe(true);
});

// MN-20: where the palette sits and what moves inside it, at 1440 x 900 and 1240 x 840.
type Box = { top: number; bottom: number; height: number };
const boxOf = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el): Box => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, height: r.height };
  });
const highlighted = (page: Page) => options(page).and(page.locator('[aria-selected="true"]'));

/** The highlighted option's whole box, and its shortcut if it has one, inside the list's visible box. */
async function expectWholeInList(page: Page, where: string) {
  const list = await boxOf(page, ".command-palette-list");
  const option = highlighted(page);
  await expect(option).toHaveCount(1);
  const row = await option.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hint = el.querySelector(".command-palette-hint")?.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, hintTop: hint?.top ?? null, hintBottom: hint?.bottom ?? null, text: el.textContent };
  });
  expect.soft(row.top, `${where}: "${row.text}" top against the list's top ${list.top}`).toBeGreaterThanOrEqual(list.top - 0.5);
  expect.soft(row.bottom, `${where}: "${row.text}" bottom against the list's bottom ${list.bottom}`).toBeLessThanOrEqual(list.bottom + 0.5);
  if (row.hintTop !== null && row.hintBottom !== null) {
    expect.soft(row.hintTop, `${where}: shortcut top`).toBeGreaterThanOrEqual(list.top - 0.5);
    expect.soft(row.hintBottom, `${where}: shortcut bottom`).toBeLessThanOrEqual(list.bottom + 0.5);
  }
  return row;
}

for (const size of [
  { width: 1440, height: 900 },
  { width: 1240, height: 840 },
]) {
  const at = `${size.width} x ${size.height}`;

  test(`MN-20 at ${at}: the palette opens below the formatting bar, and its field stays still when nothing matches`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    await createProject(page, "Palette place");
    await openPalette(page);
    const measure = async () => ({
      dialog: await boxOf(page, ".command-palette"),
      input: await boxOf(page, ".command-palette-input"),
      list: await boxOf(page, ".command-palette-list"),
      bar: await boxOf(page, ".format-bar"),
    });
    const empty = await measure();
    await page.keyboard.type("zzzz");
    await expect(palette(page).getByText("No matching commands")).toBeVisible();
    const none = await measure();
    testInfo.annotations.push({ type: `boxes at ${at}, empty query`, description: JSON.stringify(empty) });
    testInfo.annotations.push({ type: `boxes at ${at}, "zzzz"`, description: JSON.stringify(none) });
    // (a) the palette's top edge is at least the formatting bar's bottom.
    expect.soft(empty.dialog.top, `(a) palette top against the formatting bar's bottom ${empty.bar.bottom}`).toBeGreaterThanOrEqual(empty.bar.bottom);
    // (b) the field is the same height, in the same place, with an empty query and with one that matches nothing.
    expect.soft(none.input.height, `(b) field height, "zzzz" against empty`).toBe(empty.input.height);
    expect.soft(none.input.top, `(b) field top, "zzzz" against empty`).toBe(empty.input.top);
  });

  test(`MN-20 at ${at}: at both ends of the list the highlighted command and its shortcut are whole, and wrapping back leaves the scroll where it began`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    await createProject(page, "Palette ends");
    await openPalette(page);
    const list = page.locator(".command-palette-list");
    const scrollTop = () => list.evaluate((el) => el.scrollTop);
    const began = await scrollTop();
    await expect(highlighted(page)).toHaveText(await options(page).first().textContent() ?? "");
    // (c) Up from the first row wraps to the last.
    await page.keyboard.press("ArrowUp");
    await expect(highlighted(page)).toHaveText(await options(page).last().textContent() ?? "");
    const last = await expectWholeInList(page, "(c) last row");
    const atEnd = await scrollTop();
    // Down from the last row wraps back to the first.
    await page.keyboard.press("ArrowDown");
    await expect(highlighted(page)).toHaveText(await options(page).first().textContent() ?? "");
    const first = await expectWholeInList(page, "(c) first row");
    const after = await scrollTop();
    testInfo.annotations.push({ type: `ends at ${at}`, description: JSON.stringify({ began, atEnd, after, last: last.text, first: first.text }) });
    expect.soft(after, "(c) scrollTop after wrapping to the end and back").toBe(began);
  });

  test(`MN-20 at ${at}: Return on the last row runs its command`, async ({ page }) => {
    await page.setViewportSize(size);
    await createProject(page, "Palette last row");
    const zoom = page.getByRole("button", { name: "Editor zoom", exact: true });
    await expect(zoom).toHaveText(/100\s*%/);
    await openPalette(page);
    await page.keyboard.type("zoom");
    await expect(options(page).last()).toContainText("Zoom out");
    // (d) Up wraps to the last row, Zoom out; Return runs it.
    await page.keyboard.press("ArrowUp");
    await expect(highlighted(page)).toContainText("Zoom out");
    await page.keyboard.press("Enter");
    await expect(palette(page)).toHaveCount(0);
    await expect(zoom).not.toHaveText(/100\s*%/);
    expect(Number.parseInt((await zoom.textContent()) ?? "", 10)).toBeLessThan(100);
  });
}

// MN-20 SHOTS: 2560 x 1415, then 1440 x 900 and 1240 x 840, light and dark. Start: the palette empty, then filtered to
// "zoom" (a shortcut row last), then "zzzz". Action: open with the palette's chord (Shift+Cmd+P), press Up once so the
// last row is highlighted. Questions: is the highlighted command and its shortcut whole at both ends, and does the field
// stay still when nothing matches?
for (const size of [
  { width: 2560, height: 1415 },
  { width: 1440, height: 900 },
  { width: 1240, height: 840 },
]) {
  test(`MN-20 pictures at ${size.width} x ${size.height}, light and dark`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    await createProject(page, "Palette pictures");
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      const shot = (state: string) =>
        page.screenshot({ path: testInfo.outputPath(`mn20-${state}-${scheme}-${size.width}x${size.height}.png`) });
      await openPalette(page);
      await page.keyboard.press("ArrowUp");
      await expectWholeInList(page, `${scheme} empty, last row`);
      await shot("empty-last-row");
      await page.keyboard.press("ArrowDown");
      await expectWholeInList(page, `${scheme} empty, first row again`);
      await shot("empty-first-row-again");
      await page.keyboard.type("zoom");
      await page.keyboard.press("ArrowUp");
      await expect(highlighted(page)).toContainText("Zoom out");
      await shot("zoom-last-row");
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("zzzz");
      await expect(palette(page).getByText("No matching commands")).toBeVisible();
      await shot("zzzz");
      await page.keyboard.press("Escape");
      await expect(palette(page)).toHaveCount(0);
    }
  });
}
