import { test, expect, type Page } from "@playwright/test";
import { create, settle } from "./pages-helpers";

// WS-27 (0.7.0, from WS-19 #5447): showing the tucked or unpinned sidebar by keyboard ("Show sidebar", Enter)
// moves focus into it (its pin button), so Escape can dismiss it. A spy records every focus() call on the pin
// with what the browser saw at that moment (visibility, inert), for the notes.

type Call = { visibility: string; inert: boolean; landed: boolean };

async function spyFocus(page: Page) {
  await page.addInitScript(() => {
    const calls: { visibility: string; inert: boolean; landed: boolean }[] = [];
    (window as any).__pinFocus = calls;
    const original = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
      const pin = this.classList.contains("sidebar-pin");
      const visibility = pin ? getComputedStyle(this).visibility : "";
      const inert = pin ? !!this.closest("[inert]") : false;
      original.call(this, options);
      if (pin) calls.push({ visibility, inert, landed: document.activeElement === this });
    };
  });
}

const focusInSidebar = (page: Page) => page.evaluate(() => !!document.activeElement?.closest(".sidebar"));
const pinCalls = (page: Page) => page.evaluate(() => (window as any).__pinFocus as Call[]);

for (const motion of ["no-preference", "reduce"] as const)
  for (const how of ["tucked at 850 x 600", "unpinned at 1600 x 900"] as const)
    test(`Show sidebar by keyboard moves focus into the sidebar (${how}, motion ${motion})`, async ({ page }) => {
      const narrow = how.startsWith("tucked");
      await page.setViewportSize(narrow ? { width: 850, height: 600 } : { width: 1600, height: 900 });
      await page.emulateMedia({ reducedMotion: motion });
      await spyFocus(page);
      await create(page, "WS-27 reveal");
      await settle(page);
      // The pointer rests over the page, never over the sidebar's strip (a hover would reveal it).
      await page.mouse.move(narrow ? 500 : 1000, 400);
      if (!narrow) {
        await page.getByRole("button", { name: "Toggle sidebar" }).focus();
        await page.keyboard.press("Enter");
        await settle(page);
      }
      await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
      await expect(page.locator(".sidebar-shell")).not.toHaveClass(/is-revealed/);
      await page.getByRole("button", { name: "Show sidebar" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.locator(".sidebar")).toBeVisible();
      let landed = false;
      try {
        await expect.poll(() => focusInSidebar(page), { timeout: 2000 }).toBe(true);
        landed = true;
      } finally {
        console.log(`WS-27 ${how}, motion ${motion}: focus in sidebar ${landed}; pin focus() calls ${JSON.stringify(await pinCalls(page))}; active ${await page.evaluate(() => { const a = document.activeElement as HTMLElement | null; return a ? `${a.tagName}.${a.className} "${a.getAttribute("aria-label") ?? ""}"` : "none"; })}`);
      }
      await page.keyboard.press("Escape");
      await expect(page.locator(".sidebar")).toBeHidden();
    });
