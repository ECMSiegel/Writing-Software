import { test, expect, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";
import { tabKey } from "./helpers/tab";

// CB-13: the four action links of the Research panel (Capture quote, Enter manually, Upload PDF, Import file)
// sit two and two in two rows, never three and one or four in a row with one alone.

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
}

async function openResearch(page: Page) {
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
}

const ACTIONS = ["Capture quote", "Enter manually", "Upload PDF", "Import file"];

for (const width of [900, 1280, 1600]) {
  for (const scheme of ["light", "dark"] as const) {
    test(`the four research action links sit two and two at ${width}, ${scheme}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/");
      await create(page, "CB13 research actions");
      await openResearch(page);
      const boxes = [];
      for (const name of ACTIONS) {
        const box = (await page.locator(".research-panel").getByRole("button", { name, exact: true }).boundingBox())!;
        boxes.push(box);
      }
      const rows = new Map<number, number>();
      for (const box of boxes) {
        const key = Math.round(box.y);
        rows.set(key, (rows.get(key) ?? 0) + 1);
      }
      testInfo.annotations.push({ type: "rows", description: JSON.stringify([...rows.entries()]) });
      await page.locator(".research-panel").screenshot({ path: testInfo.outputPath(`research-actions-${scheme}-${width}.png`) });
      expect([...rows.values()].sort()).toEqual([2, 2]);
    });
  }
}

// SHOTS: the four links at rest, with the mouse over Import file, keyboard-focused, and with Reduce Motion on (mouse
// over Import file), light and dark, both palettes, at 1600, 1280 and 900 px.
for (const palette of ["Plain", "Color"] as const) {
  test(`SHOTS: the four research action links, ${palette} palette`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await create(page, `CB13 shots ${palette}`);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
    await page.getByRole("group", { name: "Palette" }).getByRole("button", { name: palette, exact: true }).click();
    await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
    await openResearch(page);
    const panel = page.locator(".research-panel");
    const importFile = panel.getByRole("button", { name: "Import file", exact: true });
    // Rest: nothing focused, the mouse off the panel.
    const toRest = async () => {
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.mouse.move(0, 0);
      await page.waitForTimeout(150);
    };
    for (const width of [1600, 1280, 900]) {
      await page.setViewportSize({ width, height: 900 });
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: "no-preference" });
        const name = (state: string) => testInfo.outputPath(`actions-${state}-${palette}-${scheme}-${width}.png`);
        await toRest();
        await panel.screenshot({ path: name("rest") });
        await importFile.hover();
        await page.waitForTimeout(150);
        await panel.screenshot({ path: name("hover") });
        await toRest();
        await panel.getByRole("button", { name: "Capture quote", exact: true }).focus();
        await page.keyboard.press(tabKey(page));
        await expect(panel.getByRole("button", { name: "Enter manually", exact: true })).toBeFocused();
        await panel.screenshot({ path: name("focus") });
        await toRest();
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
        await importFile.hover();
        await page.waitForTimeout(150);
        await panel.screenshot({ path: name("reduced-motion") });
        await toRest();
      }
    }
  });
}
