import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// ST-2: the explanations of Settings (SETTING-TIPS.md) show as a tip when the pointer rests on a row's name and when
// the row's control has keyboard focus; rows without one show nothing; Search settings reads the explanations too.

async function openSettings(page: Page, title: string, tab: string) {
  await page.setViewportSize({ width: 1240, height: 840 });
  await create(page, title);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("tablist", { name: "Settings tabs" })).toBeVisible();
  await page.getByRole("tab", { name: tab, exact: true }).click();
}
const tip = (page: Page) => page.getByRole("tooltip");

// Real keyboard focus: put focus (without scrolling) on the control just before `target` in Tab order, then press Tab,
// so the browser itself moves focus the way a writer's key does. A script's element.focus() is not keyboard focus in
// WebKit, so the tip never appears there. Fails if Tab does not land on the target.
async function tabTo(page: Page, target: ReturnType<Page["locator"]>) {
  const browserName = page.context().browser()?.browserType().name();
  await target.scrollIntoViewIfNeeded();
  const ok = await target.evaluate((el) => {
    const sel = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const all = [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.tabIndex >= 0 && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden");
    const i = all.indexOf(el as HTMLElement);
    if (i < 1) return false;
    all[i - 1].focus({ preventScroll: true });
    return true;
  });
  expect(ok, "the control has a tabbable neighbour before it").toBe(true);
  // WebKit on a Mac passes over buttons and checkboxes with a plain Tab (Safari's own setting); Option+Tab visits them.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  await expect(target).toBeFocused();
}
const FOCUS_UNIT = /Keep bright|full strength/;

test("resting the pointer on a field row's name shows its explanation", async ({ page }) => {
  await openSettings(page, "Tip field", "Writing");
  const row = page.locator('[data-setting="focus.unit"]');
  await row.locator(".settings-label").hover();
  await expect(tip(page)).toHaveText(/stays at full strength/);
});

test("resting the pointer on a toggle row's name shows its explanation", async ({ page }) => {
  await openSettings(page, "Tip toggle", "Appearance");
  await page.locator('[data-setting="page.whiteInDark"] label').hover();
  await expect(tip(page)).toHaveText(/stay white with dark text/);
});

test("resting the pointer on Palette shows its explanation", async ({ page }) => {
  await openSettings(page, "Tip palette", "Appearance");
  await page.locator(".settings-label", { hasText: "Palette" }).hover();
  await expect(tip(page)).toHaveText(/Plain keeps one accent colour throughout/);
});

test("keyboard focus on a field row's control, a toggle's checkbox and Palette's control shows the tip", async ({ page }) => {
  await openSettings(page, "Tip keys", "Writing");
  const unit = page.locator('[data-setting="focus.unit"]').getByRole("button").first();
  await tabTo(page, unit);
  await expect(tip(page)).toHaveText(FOCUS_UNIT);
  await expect(unit).toHaveAttribute("aria-describedby", /.+/);
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  const check = page.locator('[data-setting="page.whiteInDark"]').getByRole("checkbox");
  await tabTo(page, check);
  await expect(tip(page)).toHaveText(/stay white with dark text/);
  await expect(check).toHaveAttribute("aria-describedby", /.+/);
  await tabTo(page, page.locator(".settings-field", { hasText: "Palette" }).getByRole("button").first());
  await expect(tip(page)).toHaveText(/Plain keeps one accent colour/);
});

// RD-10: the two "Section headings" rows (Reading, and This document > Contents) carry their approved line.
for (const [id, words] of [
  ["read.sectionHeadings", /Turning it off changes Read only/],
  ["export.sectionHeadings", /one continuous piece/],
] as const) {
  test(`RD-10: ${id} shows its tip by pointer and by keyboard, inside Settings, and Escape hides it`, async ({ page }, testInfo) => {
    await openSettings(page, "Tip headings", "Writing");
    const row = page.locator(`[data-setting="${id}"]`);
    // (a) the pointer on the name: the tip is inside the dialog and painted over it.
    await row.locator("label").hover();
    await expect(tip(page)).toHaveText(words);
    const over = await tip(page).evaluate((el) => {
      const box = el.getBoundingClientRect();
      // The tip ignores the pointer (pointer-events: none), so let it be hit for this one check.
      (el as HTMLElement).style.pointerEvents = "auto";
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return {
        inDialog: !!el.closest("dialog, [role='dialog'], [aria-modal='true']"),
        painted: !!hit && (hit === el || el.contains(hit)),
      };
    });
    expect(over.inDialog).toBe(true);
    expect(over.painted).toBe(true);
    // (d) the pointer away: the tip goes.
    await page.mouse.move(0, 0);
    await expect(tip(page)).toHaveCount(0);
    // (b) keyboard focus on the checkbox: the same tip, described by the tip, focus stays.
    const check = row.getByRole("checkbox");
    const before = await check.getAttribute("aria-describedby");
    await tabTo(page, check);
    await expect(tip(page)).toHaveText(words);
    const tipId = await tip(page).getAttribute("id");
    expect(tipId).toBeTruthy();
    await expect(check).toHaveAttribute("aria-describedby", new RegExp(`(^|\\s)${tipId}(\\s|$)`));
    if (before) expect((await check.getAttribute("aria-describedby"))!.split(/\s+/)).toEqual(expect.arrayContaining(before.split(/\s+/)));
    await expect(check).toBeFocused();
    // Pictures: keyboard focus on the checkbox with its tip shown, at each size, light and dark.
    for (const [w, h] of [[2560, 1415], [1240, 840], [862, 682], [850, 600]]) {
      await page.setViewportSize({ width: w, height: h });
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await check.scrollIntoViewIfNeeded();
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await tabTo(page, check);
        await expect(tip(page)).toBeVisible();
        await page.screenshot({ path: testInfo.outputPath(`rd10-${id}-${w}x${h}-${scheme}.png`) });
      }
    }
    await page.setViewportSize({ width: 1240, height: 840 });
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await tabTo(page, check);
    await expect(tip(page)).toHaveText(words);
    // (c) Escape: the tip goes, the attribute is back, focus and Settings stay.
    await page.keyboard.press("Escape");
    await expect(tip(page)).toHaveCount(0);
    expect(await check.getAttribute("aria-describedby")).toBe(before);
    await expect(check).toBeFocused();
    await expect(page.getByRole("tablist", { name: "Settings tabs" })).toBeVisible();
  });
}

test("a row with no explanation shows no tip", async ({ page }) => {
  await openSettings(page, "Tip none", "Appearance");
  await page.locator('[data-setting="caret.blink"] label').hover();
  await page.waitForTimeout(900);
  await expect(tip(page)).toHaveCount(0);
});

test("Search settings finds a setting by a word of its explanation, and Theme by a Palette word", async ({ page }) => {
  await openSettings(page, "Tip search", "Writing");
  const search = page.getByRole("searchbox", { name: "Search settings" });
  await search.fill("full strength");
  await expect(page.getByRole("region", { name: "Search results" }).locator('[data-setting="focus.unit"]')).toHaveCount(1);
  await search.fill("throughout");
  await expect(page.getByRole("region", { name: "Search results" }).getByRole("button", { name: "Theme" })).toBeVisible();
  // Found by an explanation alone, it stands under the heading that says so.
  await expect(page.getByRole("region", { name: "Search results" }).getByRole("heading", { name: "Mentioned in a description" })).toBeVisible();
});

type Box = { x: number; y: number; width: number; height: number };
const meets = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

// The boxes of a row's control: everything in the row [data-setting] but its name. A toggle is a tick row: its box
// and what stands at the row's far end.
async function controlParts(page: Page, id: string): Promise<Box[]> {
  return page.locator(`[data-setting="${id}"]`).evaluate((row) => {
    const check = row.querySelector(':scope > [role="listitem"] input');
    const parts = check ? [check, ...row.querySelectorAll(':scope > [role="listitem"] > .row-trail')]
      : [...row.children].filter((el) => !el.matches(".settings-label"));
    return parts.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
  });
}

// The review's scene "Settings frame": a row scrolled to the top of the panel, its control focused: the tip clears
// the fixed controls, lies inside the Settings popover and covers no part of its own row's control (a choice row,
// a toggle row and the Footer items row).
const FRAME_ROWS: [string, string, (row: ReturnType<Page["locator"]>) => ReturnType<Page["locator"]>][] = [
  ["choice", "focus.unit", (row) => row.getByRole("button").first()],
  ["toggle", "focus.hideFooter", (row) => row.getByRole("checkbox")],
  ["custom", "footer.items", (row) => row.getByRole("button", { name: /^Choose/ })],
];
for (const [width, height] of [[1240, 700], [862, 682], [850, 600]] as const) for (const [kind, id, focusable] of FRAME_ROWS) {
  test(`the tip of the first row in view (${kind}) stays under the fixed controls and clear of its row's control at ${width} x ${height}`, async ({ page }) => {
    await openSettings(page, "Tip frame", "Writing");
    await page.setViewportSize({ width, height });
    const panel = page.getByRole("tabpanel");
    const row = page.locator(`[data-setting="${id}"]`);
    await row.scrollIntoViewIfNeeded();
    await panel.evaluate((el, sel) => {
      const r = el.querySelector(sel)!.getBoundingClientRect();
      el.scrollTop += r.top - el.getBoundingClientRect().top;
    }, `[data-setting="${id}"]`);
    const control = focusable(row);
    await tabTo(page, control);
    await expect(tip(page)).toBeVisible();
    const t = (await tip(page).boundingBox())!;
    const c = (await control.boundingBox())!;
    const dialog = (await page.getByRole("dialog", { name: "Settings" }).boundingBox())!;
    const fixed = await Promise.all([
      page.getByRole("searchbox", { name: "Search settings" }).boundingBox(),
      page.getByRole("tablist", { name: "Settings tabs" }).boundingBox(),
    ]);
    const lowest = Math.max(...fixed.map((b) => b!.y + b!.height));
    expect(t.y, "tip starts at or below the lowest fixed control").toBeGreaterThanOrEqual(lowest - 0.5);
    expect(t.x).toBeGreaterThanOrEqual(dialog.x);
    expect(t.y + t.height).toBeLessThanOrEqual(dialog.y + dialog.height);
    expect(t.x + t.width).toBeLessThanOrEqual(dialog.x + dialog.width);
    expect(meets(t, c), "the tip does not cover the focused control").toBe(false);
    const parts = await controlParts(page, id);
    console.log(`ST-2 frame ${kind} ${width}x${height}: tip ${JSON.stringify(t)} parts ${JSON.stringify(parts)}`);
    expect(parts.length).toBeGreaterThan(0);
    for (const part of parts) expect(meets(t, part), `the tip covers no part of its row's control: ${JSON.stringify(part)}`).toBe(false);
  });
}

// ST-2 pictures. Question: "Is the explanation whole, and does it cover the control it describes?" A tip open on a
// toggle row, a choice row, a custom row and Palette, by keyboard at every size and by pointer (resting on the name)
// at 2560 and 850, Plain and Color, light and dark.
for (const [width, height] of [[2560, 1415], [1240, 840], [862, 682], [850, 600]] as const) {
  test(`ST-2 shots: tips on a toggle, a choice, a custom row and Palette at ${width} x ${height}`, async ({ page }, testInfo) => {
    await openSettings(page, "Tip shots", "Appearance");
    await page.setViewportSize({ width, height });
    const pointer = width === 2560 || width === 850;
    for (const palette of ["Plain", "Color"]) {
      await page.getByRole("tab", { name: "Appearance", exact: true }).click();
      await page.locator(".settings-field", { hasText: "Palette" }).getByRole("button", { name: palette, exact: true }).click();
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        const palRow = () => page.locator(".settings-field", { hasText: "Palette" });
        const shots: [string, string, string | null, () => ReturnType<Page["locator"]>, () => ReturnType<Page["locator"]>][] = [
          ["Appearance", "toggle", "page.whiteInDark", () => page.locator('[data-setting="page.whiteInDark"]').getByRole("checkbox"), () => page.locator('[data-setting="page.whiteInDark"] label')],
          ["Appearance", "palette", null, () => palRow().locator('button[tabindex="0"]'), () => palRow().locator(".settings-label")],
          ["Writing", "choice", "focus.unit", () => page.locator('[data-setting="focus.unit"]').getByRole("button").first(), () => page.locator('[data-setting="focus.unit"] .settings-label')],
          ["Writing", "custom", "footer.items", () => page.locator('[data-setting="footer.items"]').getByRole("button", { name: /^Choose/ }), () => page.locator('[data-setting="footer.items"] .settings-label')],
        ];
        for (const [tab, kind, id, control, name] of shots) {
          await page.getByRole("tab", { name: tab, exact: true }).click();
          await page.mouse.move(0, 0);
          await control().scrollIntoViewIfNeeded();
          await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
          await tabTo(page, control());
          await expect(tip(page)).toBeVisible();
          if (id) {
            const t = (await tip(page).boundingBox())!;
            for (const part of await controlParts(page, id)) expect(meets(t, part), `${kind} tip clear of its control`).toBe(false);
          }
          await page.screenshot({ path: testInfo.outputPath(`st2-${kind}-${width}-${palette}-${scheme}.png`) });
          if (!pointer) continue;
          await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
          await expect(tip(page)).toHaveCount(0);
          await name().hover();
          await expect(tip(page)).toBeVisible();
          if (id) {
            const t = (await tip(page).boundingBox())!;
            for (const part of await controlParts(page, id)) expect(meets(t, part), `${kind} pointer tip clear of its control`).toBe(false);
          }
          await page.screenshot({ path: testInfo.outputPath(`st2-${kind}-${width}-${palette}-${scheme}-pointer.png`) });
          await page.mouse.move(0, 0);
          await expect(tip(page)).toHaveCount(0);
        }
      }
    }
  });
}
