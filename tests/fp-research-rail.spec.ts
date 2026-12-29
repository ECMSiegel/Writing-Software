import { test, expect, type Page } from "@playwright/test";
import { createUnpaged as create } from "./pages-helpers";
import { addSources, openResearch } from "./helpers/research";

test.use({ viewport: { width: 1280, height: 800 } });

const rail = (page: Page) => page.locator(".research-rail .spy-rail");

test("30 sources: a rail with 30 marks that follows the scroll and jumps on click", async ({ page }) => {
  await create(page, "Rail sources");
  await openResearch(page);
  await addSources(page, 30);
  await expect(rail(page).locator(".spy-line")).toHaveCount(30);
  const active = () => rail(page).locator('.spy-line[data-state="active"]');
  const firstId = await page.locator("[data-research-row]").first().getAttribute("data-research-row");
  await expect(active()).toHaveAttribute("data-row-id", firstId!);

  await page.locator(".research-body").evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
  await expect.poll(async () => (await active().getAttribute("data-row-id")) !== firstId).toBe(true);

  const last = rail(page).locator(".spy-line").last();
  const lastId = await last.getAttribute("data-row-id");
  await last.click();
  await expect.poll(() =>
    page.evaluate((id) => {
      const row = document.querySelector(`[data-research-row="${id}"]`)!.getBoundingClientRect();
      const view = document.querySelector(".research-body")!.getBoundingClientRect();
      return row.bottom > view.top && row.top < view.bottom;
    }, lastId),
  ).toBe(true);
});

test("3 sources that fit: no rail", async ({ page }) => {
  // L4: the Citations and notes block and the rules follow the list, so "fits" takes a taller window.
  await page.setViewportSize({ width: 1280, height: 1200 });
  await create(page, "Rail few");
  await openResearch(page);
  await addSources(page, 3);
  await expect(rail(page)).toHaveCount(0);
});

test("keyboard: the marks are reachable and Enter jumps", async ({ page }) => {
  await create(page, "Rail keys");
  await openResearch(page);
  await addSources(page, 30);
  const mark = rail(page).locator(".spy-line").nth(20);
  const id = await mark.getAttribute("data-row-id");
  await mark.focus();
  await expect(mark).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() =>
    page.evaluate((rowId) => {
      const row = document.querySelector(`[data-research-row="${rowId}"]`)!.getBoundingClientRect();
      const view = document.querySelector(".research-body")!.getBoundingClientRect();
      return row.top >= view.top - 1 && row.top < view.bottom;
    }, id),
  ).toBe(true);
});

test("the rail never covers a row's text at a 280 px wide panel", async ({ page }) => {
  await create(page, "Rail narrow");
  await openResearch(page);
  await addSources(page, 30);
  await page.locator(".research-aside").evaluate((el) => { (el as HTMLElement).style.width = "280px"; });
  await expect(rail(page).locator(".spy-line")).toHaveCount(30);
  const railLeft = await rail(page).evaluate((el) => el.getBoundingClientRect().left);
  const textRight = await page.locator(".source-item").first().evaluate((li) => {
    const range = document.createRange();
    range.selectNodeContents(li);
    return Math.max(...[...range.getClientRects()].map((r) => r.right));
  });
  expect(textRight).toBeLessThanOrEqual(railLeft + 0.5);
});

test("Notes: a rail with a wider mark for the headed Text-only notes group", async ({ page }) => {
  await create(page, "Rail notes");
  await openResearch(page);
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  for (let i = 0; i < 12; i++) await page.getByRole("button", { name: "Add note", exact: true }).click();
  await expect(rail(page).locator(".spy-line")).toHaveCount(13);
  // The marks take their width over a moment, so the comparison waits for it.
  await expect.poll(() => rail(page).locator(".spy-line").evaluateAll((els) => {
    const width = (group: boolean) => els.find((el) => el.getAttribute("data-row-id")!.startsWith("group:") === group)!.getBoundingClientRect().width;
    return width(true) - width(false);
  })).toBeGreaterThan(0);
});
