import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { activeTarget, clearFocusCalls, focusCalls, recordFocusCalls } from "./helpers/focusCalls";
import { showTuckedSidebar, openList } from "./helpers/settings";

// KB-1 (ledger KB-d): focus the app moves in answer to a key shows the keyboard ring. Two places: Show formatting
// bar (Cmd+Alt+T) puts focus on the bar's first button; Option+Down in Customise toolbar moves a row and focuses it
// again. Chromium draws a ring after any key, so (a) and (b) may pass there; (c) records the focus calls themselves and
// checks that each asks for the ring (`focusVisible: true`), which is what the Mac's web view needs.

const ring = (el: Locator) =>
  el.evaluate((node) => ({ focusVisible: node.matches(":focus-visible"), outline: getComputedStyle(node).outlineStyle }));

async function chordShowsBar(page: Page) {
  await create(page, "Focus ring");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await editor.pressSequentially("Some words.");
  await page.keyboard.press("Meta+Alt+t");
  const focused = page.locator(".format-bar :focus");
  await expect(focused).toHaveCount(1);
  return focused;
}

const customise = (page: Page) => page.getByRole("region", { name: "Customise toolbar" });

async function openCustomise(page: Page) {
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await openList(page, "toolbar.order");
  return customise(page);
}

/** Clicks a row's handle and moves the row down one with Option+Down; returns the moved row (found by its group id). */
async function moveRowDown(page: Page, row: Locator) {
  const id = (await row.getAttribute("data-toolbar-setting-group"))!;
  await row.locator("svg").first().click();
  await expect(row).toBeFocused();
  const before = await customise(page).locator("[data-toolbar-setting-group]").evaluateAll((els) => els.map((e) => e.getAttribute("data-toolbar-setting-group")));
  await page.keyboard.press("Alt+ArrowDown");
  const moved = customise(page).locator(`[data-toolbar-setting-group="${id}"]`);
  await expect
    .poll(() => customise(page).locator("[data-toolbar-setting-group]").evaluateAll((els) => els.map((e) => e.getAttribute("data-toolbar-setting-group"))))
    .toEqual((() => { const n = [...before]; const i = n.indexOf(id); n.splice(i, 1); n.splice(i + 1, 0, id); return n; })());
  await expect(moved).toBeFocused();
  return moved;
}

test("(a) Show formatting bar: the focused button has the keyboard ring", async ({ page }) => {
  const focused = await chordShowsBar(page);
  await expect.poll(() => ring(focused)).toEqual({ focusVisible: true, outline: "solid" });
});

test("(b) Customise toolbar: after Option+Down the moved row is focused with the keyboard ring", async ({ page }) => {
  await create(page, "Focus ring");
  const list = await openCustomise(page);
  const moved = await moveRowDown(page, list.locator("[data-toolbar-setting-group]").nth(1));
  await expect.poll(() => moved.evaluate((node) => node.matches(":focus-visible"))).toBe(true);
});

test("(c) the focus calls after the chord and after Option+Down ask for the ring", async ({ page }) => {
  await recordFocusCalls(page);
  await create(page, "Focus ring");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await editor.pressSequentially("Some words.");
  await clearFocusCalls(page);
  await page.keyboard.press("Meta+Alt+t");
  await expect(page.locator(".format-bar :focus")).toHaveCount(1);
  const bar = await activeTarget(page);
  expect(await focusCalls(page), "the chord's focus call on the bar's button").toContainEqual({ target: bar, focusVisible: true });

  const list = await openCustomise(page);
  const row = list.locator("[data-toolbar-setting-group]").nth(1);
  await row.locator("svg").first().click();
  await expect(row).toBeFocused();
  await clearFocusCalls(page);
  const id = (await row.getAttribute("data-toolbar-setting-group"))!;
  await page.keyboard.press("Alt+ArrowDown");
  const moved = list.locator(`[data-toolbar-setting-group="${id}"]`);
  await expect(moved).toBeFocused();
  const rowTarget = await activeTarget(page);
  await expect.poll(() => focusCalls(page), { message: "the refocus of the moved row" }).toContainEqual({ target: rowTarget, focusVisible: true });
});

test("(d) Customise toolbar: a row moved down from near the bottom of the visible list stays wholly in view with its ring", async ({ page }) => {
  await create(page, "Focus ring");
  const list = await openCustomise(page);
  const rows = list.locator("[data-toolbar-setting-group]");
  // The last row wholly inside the scrolling box, with a row below it to move past.
  const index = await rows.evaluateAll((els) => {
    const scroller = (el: Element): Element => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const o = getComputedStyle(p).overflowY;
        if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
      }
      return document.documentElement;
    };
    const box = scroller(els[0]).getBoundingClientRect();
    const bottom = Math.min(box.bottom, window.innerHeight);
    let last = 0;
    els.forEach((e, i) => {
      const r = e.getBoundingClientRect();
      if (r.top >= box.top && r.bottom <= bottom && i < els.length - 1) last = i;
    });
    return last;
  });
  const moved = await moveRowDown(page, rows.nth(index));
  // The refocus runs on the next animation frame, after the reorder is on screen: poll, as (b) does.
  await expect.poll(() => moved.evaluate((el) => {
    let scroller: Element = document.documentElement;
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) { scroller = p; break; }
    }
    const box = scroller.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const top = Math.max(box.top, 0);
    const bottom = Math.min(box.bottom, window.innerHeight);
    const name = el.querySelector("label") ?? el;
    const n = name.getBoundingClientRect();
    return {
      wholeRowInView: r.top >= top - 0.5 && r.bottom <= bottom + 0.5,
      nameOnScreen: n.top >= top - 0.5 && n.bottom <= bottom + 0.5,
      ring: el.matches(":focus-visible") && getComputedStyle(el).outlineStyle !== "none",
    };
  })).toEqual({ wholeRowInView: true, nameOnScreen: true, ring: true });
});

// SHOTS: the formatting bar right after the chord, and the Customise toolbar list right after Option+Down, at the
// sizes of master Decision 8 (2560 x 1415 first), light and dark. Question: which control has the ring right after the
// chord, and is the moved row's ring whole?
for (const palette of ["Plain", "Color"] as const) {
  test(`SHOTS: the ring after the chord and after Option+Down, ${palette} palette`, async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    await create(page, `Focus ring ${palette}`);
    await showTuckedSidebar(page);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
    await page.getByRole("group", { name: "Palette" }).getByRole("button", { name: palette, exact: true }).click();
    await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
    const editor = page.getByRole("textbox", { name: "Writing editor" });
    for (const [width, height] of [[2560, 1415], [1240, 840], [862, 682], [850, 600]] as const) {
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width, height });
        await editor.click();
        await page.keyboard.press("ControlOrMeta+End");
        await page.keyboard.press("Meta+Alt+t");
        await expect(page.locator(".format-bar :focus")).toHaveCount(1);
        await page.waitForTimeout(150);
        await page.screenshot({ path: testInfo.outputPath(`chord-${palette}-${scheme}-${width}x${height}.png`) });
        const list = await openCustomise(page);
        await moveRowDown(page, list.locator("[data-toolbar-setting-group]").nth(1));
        await page.waitForTimeout(150);
        await page.screenshot({ path: testInfo.outputPath(`option-down-${palette}-${scheme}-${width}x${height}.png`) });
        // Put the order back and close Settings for the next size.
        await page.keyboard.press("Alt+ArrowUp");
        await page.keyboard.press("Escape");
        await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
      }
    }
  });
}
