import { test, expect, type Page } from "@playwright/test";
import { setPageView } from "./pages-helpers";
import { showTuckedSidebar } from "./helpers/settings";

// WS-12: the Research panel's resizer, when reached by key, draws its focus ring inside its own 6 px strip,
// and the format bar does not paint over it. The check: the element at the resizer's left edge, at the
// format bar's middle, is the resizer itself. The resizer is reached by key (Tab into the panel, then
// Shift+Tab back), never by a scripted focus after pointer clicks: that focus does not match
// :focus-visible, so the ring and its rule would not apply at all.

async function openResearchPanel(page: Page) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Resizer ring");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await setPageView(page, false);
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
}

const resizerOf = (page: Page) => page.getByRole("separator", { name: "Resize side panel", exact: true });

/** Puts keyboard focus on the resizer by key: into the panel with Tab, back with Shift+Tab. */
async function focusResizerByKey(page: Page) {
  const resizer = resizerOf(page);
  await resizer.focus();
  await page.keyboard.press("Tab");
  await expect(resizer).not.toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(resizer).toBeFocused();
  expect(await resizer.evaluate((el) => el.matches(":focus-visible")), "the resizer shows keyboard focus").toBe(true);
}

/** The point 1 px inside the resizer's left edge, at the format bar's vertical middle, and what is drawn there. */
async function topAtResizerEdge(page: Page) {
  return page.evaluate(() => {
    const resizer = document.querySelector(".aside-resizer") as HTMLElement;
    const bar = document.querySelector(".format-bar") as HTMLElement;
    const panel = document.querySelector(".research-panel") as HTMLElement | null;
    const r = resizer.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    const x = r.left + 1;
    const y = b.top + b.height / 2;
    const top = document.elementFromPoint(x, y) as HTMLElement | null;
    return {
      isResizer: top === resizer || (top !== null && resizer.contains(top)),
      topClass: top?.className?.toString() ?? "",
      resizerWidth: Math.round(r.right - r.left),
      panelWidth: panel ? Math.round(panel.getBoundingClientRect().width) : null,
    };
  });
}

test("(a) at 1600 x 900 the resizer reached by key is on top of the format bar at its edge", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto("/");
  await openResearchPanel(page);
  await focusResizerByKey(page);
  const result = await topAtResizerEdge(page);
  expect(result.isResizer, `drawn on top: ${result.topClass}`).toBe(true);
  // The whole left edge, top to bottom every 20 px: nothing is drawn over the ring.
  const covered = await page.evaluate(() => {
    const resizer = document.querySelector(".aside-resizer") as HTMLElement;
    const r = resizer.getBoundingClientRect();
    const out: string[] = [];
    for (let y = Math.ceil(r.top) + 1; y < r.bottom; y += 20) {
      const top = document.elementFromPoint(r.left + 1, y) as HTMLElement | null;
      if (top !== resizer) out.push(`${y}: ${top?.className?.toString() ?? "none"}`);
    }
    return out;
  });
  expect(covered, "points on the resizer's left edge with something drawn over it").toEqual([]);
});

test("(b) at 900 x 700 the same check holds with the panel narrowed", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto("/");
  await openResearchPanel(page);
  await focusResizerByKey(page);
  const result = await topAtResizerEdge(page);
  testInfo.annotations.push({ type: "panel width", description: String(result.panelWidth) });
  expect(result.isResizer, `drawn on top: ${result.topClass}, panel ${result.panelWidth}px`).toBe(true);
});

// SHOTS (Decision 8): 2560 x 1415 first, then 1240 x 840, 862 x 682 and 850 x 600; Plain and Color; light and dark.
// Question: "Is the focus ring a whole line down both sides of the resizer, across the format bar too?"
const SHOT_SIZES = [
  { width: 2560, height: 1415 },
  { width: 1240, height: 840 },
  { width: 862, height: 682 },
  { width: 850, height: 600 },
];

test("(c) pictures: the resizer reached by key, Plain and Color, light and dark, at four sizes", async ({ page }, testInfo) => {
  await page.setViewportSize(SHOT_SIZES[0]);
  await page.goto("/");
  await openResearchPanel(page);
  for (const palette of ["Plain", "Color"] as const) {
    await showTuckedSidebar(page);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
    await page.getByRole("group", { name: "Palette" }).getByRole("button", { name: palette, exact: true }).click();
    await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
    await expect(page.locator(".research-panel")).toBeVisible();
    for (const size of SHOT_SIZES) {
      await page.setViewportSize(size);
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await focusResizerByKey(page);
        await page.screenshot({
          path: testInfo.outputPath(`ws12-${palette}-${size.width}x${size.height}-${scheme}-resizer-focus.png`),
        });
      }
    }
  }
});
