import { test, expect, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";
import { create } from "./pages-helpers";

// CB-13: the four action links of the Research panel (Capture quote, Enter manually, Upload PDF, Import file)
// sit two and two in two rows, never three and one or four in a row with one alone.

async function openResearch(page: Page) {
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
}

const ACTIONS = ["Capture quote", "Enter manually", "Upload PDF", "Import file"];

for (const width of [900, 1280, 1600]) {
  const scheme = "light";
  test(`the four research action links sit two and two at ${width}, ${scheme}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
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
