import { test, expect, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";

// FP25c: a right-click menu pinned to the top of a short window is not covered by the tab strip.

async function createProject(page: Page, title: string) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

for (const scheme of ["light", "dark"] as const) {
  test(`FP25c: in a 600 px window the first menu row is the topmost thing at its point (${scheme})`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 900, height: 600 });
    await createProject(page, "Top menu");
    await showTuckedSidebar(page);
    const row = page.locator('[data-group="manuscript"] .entry-main').first();
    // Pointer at y=300: the menu fits neither below nor above it, so it is pinned to the top.
    await row.evaluate((el) =>
      el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 20, clientY: 300 })),
    );
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await expect(menu).toHaveAttribute("data-shown", "");
    const hit = await menu.evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((a) => a.finished));
      const first = el.querySelector('[role="menuitem"]')!;
      const r = first.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { menuTop: el.getBoundingClientRect().top, covered: !top || !first.contains(top) };
    });
    expect(hit.menuTop, "the menu is pinned near the top").toBeLessThan(60);
    expect(hit.covered, `the first row is hidden (clipped or covered)`).toBe(false);
    await page.screenshot({ path: testInfo.outputPath(`menu-600-${scheme}.png`) });
  });
}

// Repair 1: on the Projects page the menu sits inside the outline, which starts well down the page
// (or above the window when the list is scrolled). The menu must stay inside the window and must not
// be squeezed into a scroller while the window has room for it.
test("FP25c: a Projects-page row menu in a 420 px window stays inside the window and is not squeezed", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 420 });
  await page.goto("/");
  for (const title of ["One", "Two", "Three", "Four", "Five", "Six"]) {
    await page.getByRole("button", { name: "Start new project" }).click();
    await page.getByRole("button", { name: "Blank", exact: true }).click();
    await page.getByLabel("Project title").fill(title);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await expect(page.locator(".library")).toBeVisible();
  }
  await expect(page.locator(".project-row")).toHaveCount(6);
  const lib = page.locator("main.library");
  for (const scrolled of [false, true]) {
    // Let a frame pass after the scroll: the browser fires the "scroll" event on the next frame, and a
    // right-click inside that same frame opens the menu just before the event arrives, which closes it
    // (ContextMenu closes on any scroll of its list). A person's scroll always lands before their click.
    await lib.evaluate((el, s) => new Promise<void>((done) => {
      el.scrollTop = s ? el.scrollHeight : 0;
      requestAnimationFrame(() => requestAnimationFrame(() => done()));
    }), scrolled);
    if (scrolled) expect(await lib.evaluate((el) => el.scrollTop), "the list scrolls").toBeGreaterThan(0);
    // The row whose middle is nearest the middle of the window.
    const at = await page.locator(".project-row .row-label").evaluateAll((els) => {
      const mid = window.innerHeight / 2;
      const rs = els.map((e) => e.getBoundingClientRect()).filter((r) => r.top >= 0 && r.bottom <= window.innerHeight);
      rs.sort((a, b) => Math.abs(a.top + a.height / 2 - mid) - Math.abs(b.top + b.height / 2 - mid));
      return { x: rs[0].left + 10, y: rs[0].top + rs[0].height / 2 };
    });
    await page.mouse.click(at.x, at.y, { button: "right" });
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    const m = await menu.evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((a) => a.finished));
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, vh: window.innerHeight, natural: el.scrollHeight, shown: el.clientHeight };
    });
    const where = `${scrolled ? "scrolled" : "unscrolled"} list: ${JSON.stringify(m)}`;
    expect(m.top, `menu top inside the window (${where})`).toBeGreaterThanOrEqual(0);
    expect(m.bottom, `menu bottom inside the window (${where})`).toBeLessThanOrEqual(m.vh);
    expect(m.natural, `the window has room for the whole menu (${where})`).toBeLessThanOrEqual(m.vh - 16);
    expect(m.shown, `the menu is not squeezed into a scroller (${where})`).toBe(m.natural);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  }
});
