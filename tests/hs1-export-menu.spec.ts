import { test, expect } from "@playwright/test";
import { create } from "./pages-helpers";

test.use({ viewport: { width: 1280, height: 800 } });

test("Export menu rows paint above the format bar", async ({ page }) => {
  await create(page, "Export menu stack");
  await page.locator(".export-menu-button").click();
  const menu = page.getByRole("menu", { name: "Export" });
  await expect(menu).toBeVisible();
  // The menu opens with a clip-path reveal and its rows drop in; until that settles, lower rows are
  // still clipped and hit-test to whatever is underneath. Check the settled menu.
  await menu.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  const rows = menu.getByRole("menuitem");
  const count = await rows.count();
  expect(count).toBeGreaterThanOrEqual(5);
  for (let i = 0; i < count; i++) {
    const row = rows.nth(i);
    const label = (await row.textContent()) ?? `row ${i}`;
    const top = await row.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !!hit && (hit === el || el.contains(hit));
    });
    expect(top, `"${label}" is the topmost element at its centre`).toBe(true);
  }
});
