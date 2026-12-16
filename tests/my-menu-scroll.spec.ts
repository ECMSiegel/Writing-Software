import { test, expect, type Locator, type Page } from "@playwright/test";

// MY58c (T491): a long context menu must stay open while the user scrolls inside
// it, but a scroll of the page or sidebar behind it still closes it.

async function createProject(page: Page, title: string) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator('[data-group="manuscript"] .entry-main').filter({ hasText: title }).first()).toBeVisible();
}

const menu = (page: Page) => page.getByRole("menu");

/** Right-clicks the row 30 px in from its left edge, after checking that nothing covers that point
 *  (T567: in a 300 px window the bottom feature rows covered it, and the click opened the two-row
 *  "Read manuscript actions" menu instead of the section's). */
async function rightClickRow(page: Page, row: Locator) {
  const box = (await row.boundingBox())!;
  const at = { x: box.x + 30, y: box.y + box.height / 2 };
  const onRow = await row.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), at);
  expect(onRow, `nothing covers the row at ${at.x}, ${at.y}`).toBe(true);
  await page.mouse.click(at.x, at.y, { button: "right" });
}

test("a long menu stays open when scrolled inside, and a scroll behind it still closes it", async ({ page }) => {
  // FP25: a right-click menu may use the whole window height, so it only scrolls in a short window.
  // T567: 340 px, not 300: the section menu (about 339 px) still has to scroll, and the bottom
  // feature rows (130 px) leave the first section row uncovered.
  // WS-17: 1240 wide, not 900, so the sidebar stays docked (a single writer under about 1000 px tucks it); the short height is the case.
  await page.setViewportSize({ width: 1240, height: 340 });
  await createProject(page, "Menu scroll");
  await addSection(page, "Second section");
  const row = page.locator('[data-group="manuscript"] .entry-main').first();
  await rightClickRow(page, row);
  await expect(menu(page)).toBeVisible();

  // The menu must be taller than its visible space so that it scrolls, and still end inside the window.
  const sizes = await menu(page).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { label: el.getAttribute("aria-label"), items: el.querySelectorAll('[role^="menuitem"]').length, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, top: Math.round(r.top), bottom: Math.round(r.bottom), window: window.innerHeight };
  });
  expect(sizes.scrollHeight > sizes.clientHeight, `menu: ${JSON.stringify(sizes)}`).toBe(true);
  expect(sizes.bottom, `menu: ${JSON.stringify(sizes)}`).toBeLessThanOrEqual(sizes.window);

  // Scroll inside the menu: it stays open and its last item can be clicked.
  const m = (await menu(page).boundingBox())!;
  await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => menu(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect(menu(page)).toBeVisible();
  const last = menu(page).getByRole("menuitem").last();
  await expect(last).toBeInViewport();
  await last.click();
  await expect(menu(page)).toHaveCount(0);

  // Reopen, then scroll the sidebar behind it: the menu closes.
  await rightClickRow(page, row);
  await expect(menu(page)).toBeVisible();
  // Scroll the sidebar's own scroll container, and check that it really moved.
  const moved = await page.evaluate(() => {
    const el = [...document.querySelectorAll<HTMLElement>(".sidebar *")].find(
      (e) =>
        !e.closest('[role="menu"]') &&
        e.scrollHeight > e.clientHeight + 20 &&
        getComputedStyle(e).overflowY !== "visible",
    );
    if (!el) return false;
    const before = el.scrollTop;
    el.scrollTop += 120;
    return el.scrollTop !== before;
  });
  expect(moved).toBe(true);
  await expect(menu(page)).toHaveCount(0);

  // Keyboard: End, Home and ArrowDown keep the highlighted row fully inside the menu's own
  // box (the menu scrolls itself, nothing behind it), and the menu stays open.
  const highlightedInside = () =>
    menu(page).evaluate((el) => {
      const row = el.querySelector<HTMLElement>("[data-highlighted]");
      if (!row) return "no highlighted row";
      const m = el.getBoundingClientRect();
      const r = row.getBoundingClientRect();
      const top = m.top + el.clientTop;
      const bottom = top + el.clientHeight;
      return r.top >= top - 0.5 && r.bottom <= bottom + 0.5 ? "inside" : `row ${r.top}-${r.bottom}, menu ${top}-${bottom}`;
    });
  const enabledRows = menu(page).locator('[role^="menuitem"]:not([aria-disabled])');
  await row.scrollIntoViewIfNeeded();
  // The scroll event arrives a frame later and would close a menu opened before it (gate T414 race).
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await rightClickRow(page, row);
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press("End");
  await expect(menu(page).locator("[data-highlighted]")).toHaveText(await enabledRows.last().innerText());
  await expect(menu(page)).toBeVisible();
  expect(await highlightedInside()).toBe("inside");
  await page.keyboard.press("Home");
  expect(await highlightedInside()).toBe("inside");
  const count = await enabledRows.count();
  for (let i = 1; i < count; i++) {
    await page.keyboard.press("ArrowDown");
    expect(await highlightedInside()).toBe("inside");
  }
  await expect(menu(page).locator("[data-highlighted]")).toHaveText(await enabledRows.last().innerText());
  await expect(menu(page)).toBeVisible();
});
