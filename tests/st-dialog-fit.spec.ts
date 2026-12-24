import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { openSettings } from "./helpers/settings";
import { create } from "./pages-helpers";

// J3: the Settings window is the app's `grand` dialog: as tall as its contents, from --dialog-least up to
// --dialog-cap, held by its top edge, with the title, the search box and the X in one header row.

const BIG = { width: 2560, height: 1440 };
const LAPTOP = { width: 1440, height: 900 };
const SMALL = { width: 850, height: 600 };

const dialogOf = (page: Page) => page.getByRole("dialog", { name: "Settings" });
const searchOf = (dialog: Locator) => dialog.getByRole("searchbox", { name: "Search settings" });
const closeOf = (dialog: Locator) => dialog.getByRole("button", { name: "Close", exact: true });
const box = async (locator: Locator) => (await locator.boundingBox())!;

/** From the Projects page: no project, so five tabs. */
async function openFromProjects(page: Page) {
  await page.goto("/");
  await page.locator(".library-display > .library-settings").click();
  await expect(dialogOf(page).getByRole("tablist", { name: "Settings tabs" })).toBeVisible();
  return dialogOf(page);
}

/** Over a project, opened from the Projects page's size up: all six tabs. */
async function openOverProject(page: Page, title: string, size: { width: number; height: number }) {
  await page.setViewportSize(LAPTOP);
  await create(page, title);
  const dialog = await openSettings(page);
  await page.setViewportSize(size);
  return dialog;
}

const tabNames = (dialog: Locator) => dialog.getByRole("tab").allTextContents();

async function chooseTab(dialog: Locator, name: string) {
  await dialog.getByRole("tab", { name, exact: true }).click();
  await expect(dialog.getByRole("tab", { name, exact: true })).toHaveAttribute("aria-selected", "true");
}

async function cap(page: Page) {
  return page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.blockSize = "var(--dialog-cap)";
    const height = probe.getBoundingClientRect().height;
    probe.remove();
    return height;
  });
}

/** The header row's three things, and that none overlaps another or leaves the dialog. */
async function headerRow(dialog: Locator) {
  await expect(dialog.locator(".dialog-head")).toHaveCount(1);
  const parts = {
    title: await box(dialog.locator(".dialog-head > h2")),
    search: await box(searchOf(dialog)),
    close: await box(dialog.locator(".dialog-head > .dialog-close")),
    strip: await box(dialog.getByRole("tablist", { name: "Settings tabs" })),
  };
  const frame = await box(dialog);
  const problems: string[] = [];
  const entries = Object.entries(parts);
  entries.forEach(([name, a], i) => {
    if (a.x < frame.x || a.x + a.width > frame.x + frame.width || a.y < frame.y || a.y + a.height > frame.y + frame.height) problems.push(`${name} leaves the dialog`);
    for (const [other, b] of entries.slice(i + 1)) {
      const wide = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const high = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      if (wide > 0.5 && high > 0.5) problems.push(`${name} overlaps ${other}`);
    }
  });
  const centre = (b: { y: number; height: number }) => b.y + b.height / 2;
  const centres = [centre(parts.title), centre(parts.search), centre(parts.close)];
  return { problems, spread: Math.max(...centres) - Math.min(...centres), parts };
}

test("it is the grand, pinned frame and the search box sits in its header", async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  const dialog = await openFromProjects(page);
  await expect(dialog).toHaveClass(/\bdialog-grand\b/);
  await expect(page.locator(".modal-backdrop").filter({ has: dialog })).toHaveClass(/\bis-pinned\b/);
  await expect(dialog.locator(".dialog-head input[type='search']")).toHaveCount(1);
  await expect(dialog.getByRole("searchbox")).toHaveCount(1);
  await expect(searchOf(dialog)).toHaveCSS("position", "static");
  await expect(dialog).toHaveCSS("transform", "none");
});

test("the window is as tall as its contents and no taller than the cap", async ({ page }) => {
  await page.setViewportSize(BIG);
  const dialog = await openFromProjects(page);
  const most = await cap(page);
  const heights: Record<string, number> = {};
  for (const name of await tabNames(dialog)) {
    await chooseTab(dialog, name);
    const height = (await box(dialog)).height;
    heights[name] = height;
    // A tab that scrolls fills the cap; one that does not stands at its own height, inside it.
    const scrolls = await dialog.getByRole("tabpanel").evaluate((el) => el.scrollHeight > el.clientHeight);
    if (scrolls) expect(Math.abs(height - most), `${name} ${height}`).toBeLessThanOrEqual(0.5);
    else expect(height, name).toBeLessThanOrEqual(most + 0.5);
  }
  console.log("DIALOG-HEIGHTS", JSON.stringify(heights));
  expect(new Set(Object.values(heights).map(Math.round)).size, JSON.stringify(heights)).toBeGreaterThan(1);
});

for (const size of [BIG, LAPTOP]) {
  test(`at ${size.width} x ${size.height} the top edge and the tab strip never move, between tabs or in a search`, async ({ page }) => {
    const dialog = await openOverProject(page, "Fit stays", size);
    const seen: Record<string, [number, number]> = {};
    const note = async (where: string) => {
      seen[where] = [(await box(dialog)).y, (await box(dialog.getByRole("tablist"))).y];
    };
    for (const name of await tabNames(dialog)) {
      await chooseTab(dialog, name);
      await note(name);
    }
    for (const [where, words] of [["many results", "e"], ["one result", "reveal"], ["no result", "zzzz"], ["cleared", ""]] as const) {
      await searchOf(dialog).fill(words);
      await note(where);
    }
    console.log(`TOPS ${size.width}`, JSON.stringify(seen));
    const [tops, strips] = [Object.values(seen).map((v) => v[0]), Object.values(seen).map((v) => v[1])];
    expect(Math.max(...tops) - Math.min(...tops), JSON.stringify(seen)).toBeLessThanOrEqual(0.5);
    expect(Math.max(...strips) - Math.min(...strips), JSON.stringify(seen)).toBeLessThanOrEqual(0.5);
  });

  test(`at ${size.width} x ${size.height} title, search and X are on one line with one centre`, async ({ page }) => {
    await page.setViewportSize(size);
    const dialog = await openFromProjects(page);
    const row = await headerRow(dialog);
    expect(row.problems).toEqual([]);
    expect(row.spread, JSON.stringify(row.parts)).toBeLessThanOrEqual(2);
    expect(Math.round(row.parts.search.height)).toBe(32);
    expect(Math.round(row.parts.search.width)).toBe(260);
  });
}

test("at 850 x 600 the header row holds together inside the window", async ({ page }) => {
  await page.setViewportSize(SMALL);
  const dialog = await openFromProjects(page);
  const row = await headerRow(dialog);
  expect(row.problems).toEqual([]);
  expect(row.spread, JSON.stringify(row.parts)).toBeLessThanOrEqual(2);
  const frame = await box(dialog);
  expect(frame.y).toBeGreaterThanOrEqual(0);
  expect(frame.y + frame.height).toBeLessThanOrEqual(SMALL.height);
});

test("the window is wider on a big screen and the same on the two laptop sizes", async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  const dialog = await openFromProjects(page);
  const width = async (size: { width: number; height: number }) => {
    await page.setViewportSize(size);
    return (await box(dialog)).width;
  };
  const laptop = await width(LAPTOP);
  expect(await width({ width: 1512, height: 982 })).toBe(laptop);
  expect(await width(BIG)).toBeGreaterThan(laptop);
});

test("at 1440 x 700 the window keeps to the cap and Appearance scrolls to its last row", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 700 });
  const dialog = await openFromProjects(page);
  await chooseTab(dialog, "Appearance");
  expect((await box(dialog)).height).toBeLessThanOrEqual((await cap(page)) + 0.5);
  const panel = dialog.getByRole("tabpanel");
  const end = await panel.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
    const controls = [...el.querySelectorAll<HTMLElement>("button, input")].filter((c) => c.getClientRects().length);
    const last = controls.at(-1)!.getBoundingClientRect();
    const view = el.getBoundingClientRect();
    const frame = el.closest(".dialog")!.getBoundingClientRect();
    return { scrolls: el.scrollHeight > el.clientHeight, below: last.bottom - Math.min(view.bottom, frame.bottom) };
  });
  expect(end.scrolls).toBe(true);
  expect(end.below, JSON.stringify(end)).toBeLessThanOrEqual(0.5);
});

test("focus starts in the search box, Tab goes title row, tabs, contents, and closing gives focus back", async ({ page, browserName }) => {
  // WebKit's plain Tab passes buttons by (a Mac habit); Option+Tab visits them.
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  await page.setViewportSize(LAPTOP);
  await page.goto("/");
  // Opened by keyboard, so there is a focused button to come back to (a WebKit click focuses no button).
  const opener = page.locator(".library-display > .library-settings");
  await opener.focus();
  await page.keyboard.press("Enter");
  const dialog = dialogOf(page);
  await expect(searchOf(dialog)).toBeFocused();
  await page.keyboard.press(tab);
  await expect(closeOf(dialog)).toBeFocused();
  await page.keyboard.press(tab);
  await expect(dialog.getByRole("tab", { name: "General", exact: true })).toBeFocused();
  await page.keyboard.press(tab);
  expect(await dialog.getByRole("tabpanel").evaluate((el) => el.contains(document.activeElement))).toBe(true);
  // Backwards from the first control the focus stays inside the window.
  await searchOf(dialog).focus();
  await page.keyboard.press(`Shift+${tab}`);
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await searchOf(dialog).focus();
  await page.keyboard.type("reveal");
  await expect(dialog.getByRole("region", { name: "Search results" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(searchOf(dialog)).toHaveValue("");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("the app redrawing behind the window leaves the cursor in the search box", async ({ page }) => {
  const dialog = await openOverProject(page, "Fit redraw", LAPTOP);
  await searchOf(dialog).focus();
  await page.keyboard.type("re");
  // A narrower, then a wider window: the workspace behind re-fits, which redraws the app.
  for (const size of [SMALL, BIG, LAPTOP]) {
    await page.setViewportSize(size);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await expect(searchOf(dialog)).toBeFocused();
  }
  await page.keyboard.type("veal");
  await expect(searchOf(dialog)).toHaveValue("reveal");
});

test("closed over the writing, focus goes back to the button and the caret is where it was", async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await create(page, "Fit caret");
  const editor = page.locator(".ProseMirror").first();
  await editor.click();
  await page.keyboard.type("one two");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");
  // The editor learns of a native caret move a tick later (selectionchange); leaving before that would test the
  // race, not the window.
  await page.waitForTimeout(250);
  const caret = () => page.evaluate(() => [window.getSelection()!.anchorNode?.textContent, window.getSelection()!.anchorOffset]);
  const before = await caret();
  expect(before).toEqual(["one two", 4]);
  const opener = page.getByRole("button", { name: "Settings", exact: true }).first();
  const dialog = await openSettings(page);
  await expect(searchOf(dialog)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect(await caret()).toEqual(before);
});

test("asking to reset everything does not move the Settings window", async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  const dialog = await openFromProjects(page);
  const before = await box(dialog);
  await dialog.getByRole("button", { name: /^Reset everything/ }).click();
  const confirm = page.getByRole("dialog", { name: /^Reset everything.*\?$/ });
  await expect(confirm).toBeVisible();
  expect(await box(dialog)).toEqual(before);
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toHaveCount(0);
  expect(await box(dialog)).toEqual(before);
});

/** An open menu's rows: how many are whole, and how many show at least their middle, inside everything that
 * clips the menu. */
async function choicesSeen(menu: Locator) {
  return menu.evaluate((el) => {
    let top = el.getBoundingClientRect().top + el.clientTop;
    let bottom = top + el.clientHeight;
    for (let node = el.parentElement; node; node = node.parentElement) {
      if (getComputedStyle(node).overflowY === "visible") continue;
      const clip = node.getBoundingClientRect();
      top = Math.max(top, clip.top);
      bottom = Math.min(bottom, clip.bottom);
    }
    [top, bottom] = [Math.max(0, top) - 0.5, Math.min(innerHeight, bottom) + 0.5];
    const rows = [...el.querySelectorAll('[role="option"]')].map((row) => row.getBoundingClientRect());
    return {
      whole: rows.filter((r) => r.top >= top && r.bottom <= bottom).length,
      shown: rows.filter((r) => r.top + r.height / 2 >= top && r.top + r.height / 2 <= bottom).length,
      all: rows.length,
    };
  });
}

// A search with one result is short; the dropdown in it opens inside the scrolling panel, so the window keeps a
// least height (--dialog-least). A short list shows every choice whole; the last of the three is long, and six of
// its rows show (the sixth may be cut at the bottom edge).
for (const size of [LAPTOP, SMALL]) {
  for (const name of ["When Writing Software opens", "Accent colour", "Line length"]) {
    test(`at ${size.width} x ${size.height} a search for "${name}" leaves room for its choices`, async ({ page }) => {
      const dialog = await openOverProject(page, "Fit choices", size);
      await searchOf(dialog).fill(name);
      await dialog.getByRole("region", { name: "Search results" }).getByRole("button", { name, exact: true }).click();
      const menu = dialog.getByRole("listbox", { name });
      await expect(menu).toBeVisible();
      const { all } = await choicesSeen(menu);
      expect(all).toBeGreaterThan(1);
      const seen = async () => {
        const rows = await choicesSeen(menu);
        return all > 6 ? rows.shown : rows.whole;
      };
      await expect.poll(seen, { timeout: 3000 }).toBeGreaterThanOrEqual(Math.min(all, 6));
    });
  }
}

// Pictures to look at. Run with J3_SHOTS=1.
for (const size of [BIG, LAPTOP, SMALL]) {
  for (const scheme of ["light", "dark"] as const) {
    test(`J3 shots at ${size.width} x ${size.height}, ${scheme}`, async ({ page }, testInfo: TestInfo) => {
      test.skip(!process.env.J3_SHOTS, "pictures on request");
      await page.emulateMedia({ colorScheme: scheme });
      const dialog = await openOverProject(page, "Fit pictures", size);
      const shot = async (name: string) => {
        await page.mouse.move(0, 0);
        await page.screenshot({ path: testInfo.outputPath(`j3-${size.width}-${scheme}-${name}.png`) });
      };
      for (const name of ["General", "Appearance", "Writing", "Shortcuts", "Goals"]) {
        await chooseTab(dialog, name);
        await shot(name.toLowerCase());
      }
      await searchOf(dialog).fill("reveal");
      await shot("search");
    });
  }
}
