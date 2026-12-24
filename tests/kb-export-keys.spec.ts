import { test, expect, type Page } from "@playwright/test";
import { recordFocusCalls, focusCalls, clearFocusCalls } from "./helpers/focusCalls";
import { openExportBox, seedHeadingAndSource } from "./look-surfaces/I1";

// KB-16: focus the Export popover moves by a key asks for the keyboard ring (focusVisible) and the row
// carries MN-1's keyboard-row mark: no outline, the shared bold (a text-shadow copy). Chromium draws
// a ring after any key, so the recorder case is the one that can fail for the Mac's web view.

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}
const WORDS = "one two three four";
const popover = (page: Page) => page.getByRole("menu", { name: "Export" });
const rows = (page: Page) => popover(page).getByRole("menuitem");
const focusedName = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return el?.getAttribute("aria-label") || el?.textContent?.trim() || el?.closest("label")?.textContent?.trim() || "";
  });
const mark = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const cs = getComputedStyle(el);
    return { focusVisible: el.matches(":focus-visible"), outlineStyle: cs.outlineStyle, textShadow: cs.textShadow };
  });

async function open(page: Page) {
  await recordFocusCalls(page);
  await createProject(page, "Export keys");
  await page.keyboard.press("Meta+Shift+e");
  await expect(popover(page)).toBeVisible();
  await expect.poll(() => focusedName(page)).toBe("Preview PDF");
}

test("opening focuses the first export row, and Down twice marks the third", async ({ page }) => {
  await open(page);
  const names = await rows(page).evaluateAll((els) => els.map((e) => e.textContent!.trim()));
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  expect(await focusedName(page)).toBe(names[2]);
  const m = await mark(page);
  expect(m.focusVisible).toBe(true);
  expect(m.outlineStyle).toBe("none");
  expect(m.textShadow).not.toBe("none");
});

test("the opening focus and every arrow and Tab focus ask for the keyboard ring", async ({ page }) => {
  await open(page);
  const opening = (await focusCalls(page)).filter((c) => /Preview PDF/.test(c.target));
  expect(opening.length).toBeGreaterThan(0);
  expect(opening.every((c) => c.focusVisible), JSON.stringify(opening)).toBe(true);

  await clearFocusCalls(page);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("End");
  await page.keyboard.press("Home");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  const calls = await focusCalls(page);
  expect(calls.length).toBeGreaterThanOrEqual(6);
  expect(calls.filter((c) => !c.focusVisible), JSON.stringify(calls)).toEqual([]);
});

test("Tab and Shift+Tab still walk the controls and rows as one ring", async ({ page }) => {
  await open(page);
  await page.keyboard.press("Tab");
  const second = await focusedName(page);
  await page.keyboard.press("Shift+Tab");
  expect(await focusedName(page)).toBe("Preview PDF");
  await page.keyboard.press("Shift+Tab");
  expect(await focusedName(page)).toBe("Bibliography");
  expect(second).not.toBe("");
});

test("pictures: the popover after two Downs", async ({ page }, testInfo) => {
  await open(page);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const [width, height] of [[2560, 1415], [1240, 840], [862, 682], [850, 600]] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      await page.screenshot({ path: testInfo.outputPath(`${width}x${height}-${scheme}.png`) });
    }
  }
});

// I1 (0.8.0): the Mac's engine sends a key nobody stops on to the text behind, where it would change the selected words
// (components/keepKeyFromText.ts). Chromium never sends it there, so the test also asks whether the box stopped the key,
// which fails in both engines. Run it with PW_BROWSER=webkit to see the words themselves.
test("with the box open over selected words, a letter, Backspace and Delete leave them alone", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1600, height: 900 });
  await createProject(page, "Export keys");
  // A source and no heading: Contents is a greyed row, Bibliography a box in use.
  await seedHeadingAndSource(page, { heading: false });
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const selected = () => page.evaluate(() => getSelection()?.toString());
  const refillAndSelect = async () => {
    await expect(async () => {
      await editor.fill(WORDS); // leaves the caret at the end
      await expect(editor).toHaveText(WORDS, { timeout: 500 });
      await page.waitForTimeout(150);
      for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+ArrowLeft");
      await page.waitForTimeout(150);
      expect(await selected()).toBe("four");
    }).toPass({ timeout: 10_000 });
  };
  const contents = popover(page).getByRole("group", { name: "Contents", exact: true });
  const bibliography = popover(page).getByRole("checkbox", { name: "Bibliography", exact: true });
  const KEYS = ["q", "Shift+Q", "Backspace", "Delete", "Alt+Backspace", "Meta+Backspace", "Control+h", "Control+d", "Control+o"];
  const stops = [
    // On a row Enter and Space choose it, so only the other keys are asked there.
    { name: "the first row", back: 0, focused: popover(page).getByRole("menuitem").first(), keys: KEYS, stopped: KEYS },
    // Space ticks the box; Enter does nothing to it, and neither may reach the words.
    { name: "a tick's box", back: 1, focused: bibliography, keys: [...KEYS, "Enter", "Space"], stopped: KEYS },
    // A greyed tick's row is no control: Enter and Space are stopped like the rest.
    { name: "a greyed tick's row", back: 2, focused: contents, keys: [...KEYS, "Enter", "Space"], stopped: [...KEYS, "Enter", "Space"] },
  ];
  for (const stop of stops) {
    for (const key of stop.keys) {
      await refillAndSelect();
      // By the button: it takes no focus from a click in the Mac's engine, so the words stay selected.
      await page.locator(".export-menu-button").click();
      await expect(popover(page).getByRole("menuitem").first()).toBeFocused();
      for (let i = 0; i < stop.back; i++) await page.keyboard.press("Shift+Tab");
      await expect(stop.focused).toBeFocused();
      expect(await selected(), "the words are still selected under the box").toBe("four");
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
      if (stop.stopped.includes(key))
        expect.soft(await page.evaluate(() => (window as unknown as { keyStopped?: boolean }).keyStopped), `${stop.name}: ${key} is stopped`).toBe(true);
      await expect.soft(editor, `${stop.name}: the words after ${key}`).toHaveText(WORDS, { timeout: 1000 });
      await expect.soft(popover(page), `${stop.name}: the box after ${key}`).toBeVisible();
      // A press on the page closes the box whatever the key did.
      await page.mouse.click(500, 700);
      await expect(popover(page)).toHaveCount(0);
    }
  }
});

// I1 review 1: a tick that greys or wakes is drawn anew, so the focus on it used to fall to the page, where the box hears
// no key and the Mac's engine sends it to the words behind. Each tick is changed both ways by the app's own Undo and Redo
// (sent to the page, as the menu bar reaches it): Contents by the section that has the only heading, Bibliography by the
// only source.
const pageKey = (page: Page, redo: boolean) =>
  page.evaluate((redo) => {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "z", code: "KeyZ", metaKey: true, shiftKey: redo, bubbles: true, cancelable: true }));
  }, redo);
const focusIsInBox = (page: Page) => page.evaluate(() => !!document.activeElement?.closest(".export-menu"));

/** A project with WORDS in its first section; `tick` is the one that has what it needs, until that is deleted. */
async function openWithDeleted(page: Page, tick: "Contents" | "Bibliography") {
  await page.setViewportSize({ width: 1600, height: 900 });
  await createProject(page, "Export keys");
  await seedHeadingAndSource(page);
  await page.evaluate(({ words, tick }) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const first = project.entries[0];
    const second = { ...structuredClone(first), id: crypto.randomUUID(), title: "Second" };
    first.content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] };
    first.text = words;
    if (tick === "Contents") {
      project.entries.push(second);
      project.order.push(second.id);
    }
    localStorage.setItem(key, JSON.stringify(project));
  }, { words: WORDS, tick });
  await page.reload();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await expect(editor).toHaveText(WORDS);
  const row = tick === "Contents"
    ? page.locator('.sidebar-groups [data-group="manuscript"] .entry-row').filter({ hasText: "Second" })
    : page.locator('.sidebar [data-group="research"] .entry-main').filter({ hasText: "Crossings" });
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: tick === "Contents" ? /Delete/ : "Delete source" }).first().click();
  await expect(row).toHaveCount(0);
  return { editor, row };
}

async function selectFour(page: Page) {
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("Meta+ArrowDown");
  await page.waitForTimeout(150);
  for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+ArrowLeft");
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => getSelection()?.toString())).toBe("four");
}

/** Opens the box by its button (the words stay selected) and puts the focus on the tick by Shift+Tab. */
async function focusTick(page: Page, tick: "Contents" | "Bibliography", greyed: boolean) {
  await page.locator(".export-menu-button").click();
  await expect(popover(page).getByRole("menuitem").first()).toBeFocused();
  for (let i = 0; i < (tick === "Contents" ? 2 : 1); i++) await page.keyboard.press("Shift+Tab");
  await expect(popover(page).getByRole(greyed ? "group" : "checkbox", { name: tick, exact: true })).toBeFocused();
}

for (const tick of ["Contents", "Bibliography"] as const) {
  for (const change of ["wakes", "greys"] as const) {
    test(`a focused ${tick} tick that ${change} keeps the focus in the box and the words whole`, async ({ page }) => {
      const { editor, row } = await openWithDeleted(page, tick);
      if (change === "greys") {
        await pageKey(page, false);
        await expect(row).toHaveCount(1);
      }
      await selectFour(page);
      await focusTick(page, tick, change === "wakes");
      await pageKey(page, change === "greys");
      await expect(popover(page).getByRole("checkbox", { name: tick, exact: true })).toBeEnabled({ enabled: change === "wakes" });
      expect.soft(await focusIsInBox(page), "the focus is still in the box").toBe(true);
      for (const key of ["q", "Backspace"]) {
        await page.keyboard.press(key);
        await page.waitForTimeout(150);
        await expect.soft(editor, `the words after ${key}`).toHaveText(WORDS, { timeout: 1000 });
      }
      await page.keyboard.press("Escape");
      await expect(popover(page)).toHaveCount(0);
    });
  }
}

test("a tick that wakes leaves the focus alone when it was not in the box", async ({ page }) => {
  await openWithDeleted(page, "Contents");
  await openExportBox(page);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await pageKey(page, false);
  await expect(popover(page).getByRole("checkbox", { name: "Contents", exact: true })).toBeEnabled();
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
});
