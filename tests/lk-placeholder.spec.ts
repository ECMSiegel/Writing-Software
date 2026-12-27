import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { seedSettings } from "./helpers/settings";
import { cssColour } from "./helpers/colour";

async function checkFields(page: Page) {
  const expected = await cssColour(page, "var(--muted)");
  const sidebar = page.getByRole("textbox", { name: "Search project" });
  const lookup = page.getByRole("textbox", { name: "DOI, ISBN, or web address" });
  await expect(sidebar).toBeVisible();
  await expect(lookup).toBeVisible();
  expect(await sidebar.evaluate((el) => getComputedStyle(el, "::placeholder").color)).toBe(expected);
  expect(await lookup.evaluate((el) => getComputedStyle(el, "::placeholder").color)).toBe(expected);
}

for (const look of ["paper", "sepia", "high-contrast"] as const) {
  test(`text prompts use --muted in ${look}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await seedSettings(page, { "look.id": look });
    await page.goto("/");
    await create(page, `Prompt ${look}`);
    await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
    await checkFields(page);
  });
}

test("text prompts use --muted in Default dark", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await create(page, "Prompt Default dark");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await checkFields(page);
});
