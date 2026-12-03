import { test, expect, type Page } from "@playwright/test";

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

test("a long menu stays open when scrolled inside, and a scroll behind it still closes it", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 420 });
  await createProject(page, "Menu scroll");
  await addSection(page, "Second section");
  const row = page.locator('[data-group="manuscript"] .entry-main').first();
  const box = (await row.boundingBox())!;
  await page.mouse.click(box.x + 30, box.y + box.height / 2, { button: "right" });
  await expect(menu(page)).toBeVisible();

  // The menu must be taller than its visible space so that it scrolls.
  const scrollable = await menu(page).evaluate((el) => el.scrollHeight > el.clientHeight);
  expect(scrollable).toBe(true);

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
  await page.mouse.click(box.x + 30, box.y + box.height / 2, { button: "right" });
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
  const again = (await row.boundingBox())!;
  await page.mouse.click(again.x + 30, again.y + again.height / 2, { button: "right" });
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
