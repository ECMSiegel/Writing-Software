import { test, expect, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";

// WS-21: the one shared tip (OverflowTip, WS-4) is painted over Settings, whole, inside the window and the dialog, never
// behind its opaque body and never cut by its overflow: hidden. Proves WS-4's dialog placement, aria-describedby on the
// focused control, and W23 (Escape hides only the tip), on the rows ST-2 and RD-10 gave explanations.

const tip = (page: Page) => page.getByRole("tooltip");
const dialogOf = (page: Page) => page.getByRole("dialog", { name: "Settings" });
const panelOf = (page: Page) => dialogOf(page).getByRole("tabpanel");
const row = (page: Page, id: string) => page.locator(`[data-setting="${id}"]`);
const nameOf = (page: Page, id: string) => row(page, id).locator(":scope > .settings-label, :scope > .settings-check").last();
const controlOf = (page: Page, id: string) => row(page, id).locator("input:not([disabled]), button:not([disabled])").first();

// The two "Section headings" settings (RD-10) and one field row drawn with rowFocus (Keep bright, ST-2).
const ROWS = [
  { id: "read.sectionHeadings", words: /Turning it off changes Read only/ },
  { id: "export.sectionHeadings", words: /one continuous piece/ },
  { id: "focus.unit", words: /stays at full strength/ },
] as const;

type Box = { x: number; y: number; width: number; height: number };
const meets = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function open(page: Page, width: number, height: number, title: string) {
  await page.setViewportSize({ width, height });
  await create(page, title);
  await openSettings(page, "Writing");
}

/**
 * Puts focus on the control as keyboard focus. WebKit counts a script focus() as keyboard focus only when the element
 * focused before it was (and its Tab skips buttons and checkboxes), so a Tab lands somewhere first, then focus().
 */
async function tabOnto(page: Page, control: Locator) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Tab");
  await control.focus();
  await expect(control).toBeFocused();
}

/** The tip is inside Settings, inside the window, painted on top at its centre and 2 px inside its four corners. */
async function expectPaintedWhole(page: Page, what: string) {
  const result = await tip(page).evaluate((el) => {
    const html = el as HTMLElement;
    const box = el.getBoundingClientRect();
    // The tip ignores the pointer (pointer-events: none): let it be hit for this one check.
    const before = html.style.pointerEvents;
    html.style.pointerEvents = "auto";
    const points: [number, number][] = [
      [box.left + box.width / 2, box.top + box.height / 2],
      [box.left + 2, box.top + 2],
      [box.right - 2, box.top + 2],
      [box.left + 2, box.bottom - 2],
      [box.right - 2, box.bottom - 2],
    ];
    const hits = points.map(([x, y]) => {
      const hit = document.elementFromPoint(x, y);
      return { painted: !!hit && (hit === el || el.contains(hit)), got: hit ? `${hit.tagName.toLowerCase()}.${(hit as HTMLElement).className}` : "nothing" };
    });
    html.style.pointerEvents = before;
    const dialog = el.closest("[role='dialog']")?.getBoundingClientRect() ?? null;
    return {
      inDialog: !!dialog,
      box: { x: box.x, y: box.y, width: box.width, height: box.height },
      dialog: dialog && { x: dialog.x, y: dialog.y, width: dialog.width, height: dialog.height },
      win: { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight },
      hits,
    };
  });
  expect(result.inDialog, `${what}: the tip is inside the Settings dialog`).toBe(true);
  const b = result.box;
  expect(b.x, `${what}: inside the window (left)`).toBeGreaterThanOrEqual(0);
  expect(b.y, `${what}: inside the window (top)`).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width, `${what}: inside the window (right)`).toBeLessThanOrEqual(result.win.width);
  expect(b.y + b.height, `${what}: inside the window (bottom)`).toBeLessThanOrEqual(result.win.height);
  const d = result.dialog!;
  expect(b.x, `${what}: inside the dialog (left)`).toBeGreaterThanOrEqual(d.x - 0.5);
  expect(b.y, `${what}: inside the dialog (top)`).toBeGreaterThanOrEqual(d.y - 0.5);
  expect(b.x + b.width, `${what}: inside the dialog (right)`).toBeLessThanOrEqual(d.x + d.width + 0.5);
  expect(b.y + b.height, `${what}: inside the dialog (bottom)`).toBeLessThanOrEqual(d.y + d.height + 0.5);
  result.hits.forEach((h, i) => expect(h.painted, `${what}: probe ${i === 0 ? "centre" : `corner ${i}`} returned ${h.got}, not the tip`).toBe(true));
}

/** Every row of the open tab with an explanation (the tip shows when its control has keyboard focus), in page order. */
async function tipRows(page: Page): Promise<string[]> {
  const ids = await page.locator("[data-setting]").evaluateAll((els) => els.map((el) => el.getAttribute("data-setting")!));
  const found: string[] = [];
  for (const id of ids) {
    const control = controlOf(page, id);
    if ((await control.count()) === 0) continue;
    await control.scrollIntoViewIfNeeded();
    await tabOnto(page, control);
    await page.waitForTimeout(120);
    if ((await tip(page).count()) > 0) found.push(id);
  }
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.mouse.move(0, 0);
  return found;
}

for (const [width, height] of [[1240, 840], [850, 600]] as const) {
  test.describe(`WS-21 tip over Settings at ${width} x ${height}`, () => {
    test("(a, b, d, e) pointer rest and Tab on each row: painted over the dialog, described, clear of its control", async ({ page }) => {
      await open(page, width, height, "Tip dialog rows");
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        for (const { id, words } of ROWS) {
          const what = `${id} ${scheme}`;
          const control = controlOf(page, id);
          await control.scrollIntoViewIfNeeded();
          // (a) the pointer rests on the name.
          await nameOf(page, id).hover();
          await expect(tip(page), `${what} pointer`).toHaveText(words);
          await expectPaintedWhole(page, `${what} pointer`);
          await page.mouse.move(0, 0);
          await expect(tip(page)).toHaveCount(0);
          // (b) Tab (key focus) on the control: at once, and the control carries the tip's id beside its own.
          const before = await control.getAttribute("aria-describedby");
          await tabOnto(page, control);
          await expect(tip(page), `${what} focus`).toHaveText(words);
          const tipId = await tip(page).getAttribute("id");
          expect(tipId).toBeTruthy();
          const during = ((await control.getAttribute("aria-describedby")) ?? "").split(/\s+/).filter(Boolean);
          expect(during, `${what}: aria-describedby holds the tip's id`).toContain(tipId!);
          for (const old of (before ?? "").split(/\s+/).filter(Boolean)) expect(during, `${what}: keeps its earlier id`).toContain(old);
          await expectPaintedWhole(page, `${what} focus`);
          // (e) the tip does not cover the focused control.
          const t = (await tip(page).boundingBox())!;
          const c = (await control.boundingBox())!;
          expect(meets(t, c), `${what}: the tip does not cover the focused control`).toBe(false);
          // (d) focus moves on: only the tip's id leaves.
          await page.keyboard.press("Tab");
          await expect(control).not.toBeFocused();
          expect(await control.getAttribute("aria-describedby"), `${what}: back to its own ids`).toBe(before);
          await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        }
      }
    });

    test("(c) Escape hides the tip only: focus stays, Settings stays; a second Escape closes Settings", async ({ page }) => {
      await open(page, width, height, "Tip dialog escape");
      for (const { id, words } of ROWS.slice(0, 2)) {
        const control = controlOf(page, id);
        await control.scrollIntoViewIfNeeded();
        await tabOnto(page, control);
        await expect(tip(page)).toHaveText(words);
        await page.keyboard.press("Escape");
        await expect(tip(page)).toHaveCount(0);
        await expect(control).toBeFocused();
        await expect(dialogOf(page)).toBeVisible();
      }
      await page.keyboard.press("Escape");
      await expect(dialogOf(page)).toHaveCount(0);
    });

    test("(a) the rows nearest the dialog's bottom and right edges: the tip flips or clamps and stays whole", async ({ page }) => {
      await open(page, width, height, "Tip dialog edges");
      const ids = await tipRows(page);
      expect(ids.length, "the Writing tab has rows with explanations").toBeGreaterThan(2);
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        // Bottom: scroll the tab to its end; the tip row lowest in the dialog.
        await panelOf(page).evaluate((el) => { el.scrollTop = el.scrollHeight; });
        const bottoms = await Promise.all(ids.map(async (id) => ({ id, box: await nameOf(page, id).boundingBox() })));
        const visible = bottoms.filter((b) => b.box && b.box.y > 0);
        const lowest = visible.reduce((a, b) => (b.box!.y > a.box!.y ? b : a));
        // Right: the tip row whose name reaches furthest right.
        const rightmost = bottoms.reduce((a, b) => (b.box && (!a.box || b.box.x + b.box.width > a.box.x + a.box.width) ? b : a));
        for (const [kind, { id }] of [["bottom", lowest], ["right", rightmost]] as const) {
          const what = `${kind} row ${id} ${scheme}`;
          await nameOf(page, id).scrollIntoViewIfNeeded();
          await nameOf(page, id).hover();
          await expect(tip(page), what).toBeVisible();
          await expectPaintedWhole(page, `${what} pointer`);
          await page.mouse.move(0, 0);
          await expect(tip(page)).toHaveCount(0);
          await tabOnto(page, controlOf(page, id));
          await expect(tip(page), what).toBeVisible();
          await expectPaintedWhole(page, `${what} focus`);
        }
      }
    });

    test("(f) Tab to a row below the fold: it scrolls in with its tip showing; scrolled under the fixed controls the tip hides", async ({ page }) => {
      await open(page, width, height, "Tip dialog fold");
      const ids = await tipRows(page);
      const panel = panelOf(page);
      await panel.evaluate((el) => { el.scrollTop = 0; });
      // The tip rows that start below the fold with the tab scrolled to its top.
      const below = await panel.evaluate((el, list) => {
        const bottom = el.getBoundingClientRect().bottom;
        return list.filter((id) => el.querySelector(`[data-setting="${id}"]`)!.getBoundingClientRect().top >= bottom);
      }, ids);
      expect(below.length, "some explained row lies below the fold").toBeGreaterThan(0);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.getByRole("tab", { name: "Writing", exact: true }).focus();
      await page.keyboard.press("Shift");
      let reached: string | null = null;
      for (let i = 0; i < 120 && !reached; i++) {
        await page.keyboard.press("Tab");
        const current = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.closest("[data-setting]")?.getAttribute("data-setting") ?? null);
        if (current && below.includes(current)) reached = current;
      }
      expect(reached, "Tab reached an explained row below the fold").not.toBeNull();
      await expect(tip(page)).toBeVisible();
      await page.waitForTimeout(300);
      await expect(tip(page), "the tip stays after the panel scrolled the row in").toBeVisible();
      expect(await panel.evaluate((el) => el.scrollTop), "the panel scrolled").toBeGreaterThan(0);
      const rowBox = (await row(page, reached!).boundingBox())!;
      const pBox = (await panel.boundingBox())!;
      expect(rowBox.y + rowBox.height, "the row is in view").toBeGreaterThan(pBox.y);
      expect(rowBox.y, "the row is in view").toBeLessThan(pBox.y + pBox.height);
      await expectPaintedWhole(page, `row ${reached} below the fold`);
      // Scrolled until the row is under the fixed controls (above the panel's visible top): the tip hides.
      await panel.evaluate((el, id) => {
        const r = el.querySelector(`[data-setting="${id}"]`)!.getBoundingClientRect();
        el.scrollTop += r.bottom - el.getBoundingClientRect().top + 8;
      }, reached!);
      await expect(tip(page), "the tip hides once its row is under the fixed controls").toHaveCount(0);
    });
  });
}

// SHOTS. Question: "Can you read the whole explanation, over the Settings window?" Settings > Writing, the Read
// "Section headings" checkbox reached by Tab, and with the pointer resting on its name; Plain, light and dark.
test("WS-21 shots at 1240 x 840: the Read Section headings tip by Tab and by pointer, light and dark", async ({ page }, testInfo) => {
  await open(page, 1240, 840, "Tip dialog shots");
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await page.locator(".settings-field", { hasText: "Palette" }).getByRole("button", { name: "Plain", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const control = controlOf(page, "read.sectionHeadings");
    await control.scrollIntoViewIfNeeded();
    await tabOnto(page, control);
    await expect(tip(page)).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`ws21-tab-1240x840-${scheme}.png`) });
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.mouse.move(0, 0);
    await expect(tip(page)).toHaveCount(0);
    await nameOf(page, "read.sectionHeadings").hover();
    await expect(tip(page)).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`ws21-pointer-1240x840-${scheme}.png`) });
    await page.mouse.move(0, 0);
    await expect(tip(page)).toHaveCount(0);
  }
});
