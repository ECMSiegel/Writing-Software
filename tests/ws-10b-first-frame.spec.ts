import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// WS-10b (T1043): the floating sidebar is placed under the formatting bar from the first frame a
// project opens. The bar mounts after the page sheet (it waits for the editor); the first fit
// measure used to take the sheet's top and wait a frame to correct it, so the sidebar was drawn
// 20 px too high, over the bar's first groups at 1600 x 900. WS-10 (c) samples once and could only
// catch that by chance: here every requestAnimationFrame callback is held back 1.5 s, so a
// correction that waits for a frame is still off when the test looks.

function seedSlowFrames(page: Page) {
  return page.addInitScript(() => {
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true }));
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => window.setTimeout(() => raf(cb), 1500) as unknown as number;
  });
}

for (const size of [
  { width: 2560, height: 1415 },
  { width: 1600, height: 900 },
] as const) {
  test(`WS-10b: the floating sidebar starts under the format bar from the first frame at ${size.width} x ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await seedSlowFrames(page);
    await create(page, `WS10b ${size.width}`);
    await expect(page.locator(".sidebar-shell")).toHaveClass(/is-floating/);
    const m = await page.evaluate(() => {
      const box = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      };
      const bar = document.querySelector(".writer > .format-bar")!;
      return {
        sidebar: box(document.querySelector(".sidebar-shell.is-floating .sidebar")!),
        bar: box(bar),
        groups: [...bar.querySelectorAll(":scope > .toolbar-group")].map(box),
      };
    });
    const s = m.sidebar;
    const overlapping = m.groups.filter((g) => s.left < g.right && g.left < s.right && s.top < g.bottom && g.top < s.bottom);
    expect(overlapping, "sidebar does not overlap format bar controls").toEqual([]);
    expect(Math.abs(s.top - m.bar.bottom), `sidebar top (${s.top}) vs bar bottom (${m.bar.bottom})`).toBeLessThanOrEqual(0.5);
  });
}
