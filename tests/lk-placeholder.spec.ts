import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

async function chooseLook(page: Page, id: string) {
  await page.addInitScript((value) => {
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "look.id": value }) }));
  }, id);
}

async function muted(page: Page) {
  return page.evaluate(() => {
    const probe = document.createElement("span");
    document.body.append(probe);
    probe.style.color = "var(--muted)";
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  });
}

async function checkFields(page: Page) {
  const expected = await muted(page);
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
    await chooseLook(page, look);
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

// Pictures: the "Find in project" field and the Research lookup field.
const looks: Array<[string, "light" | "dark", boolean]> = [
  ["default", "light", false], ["default", "dark", false], ["paper", "light", false], ["sepia", "light", false],
  ["night", "light", false], ["night", "dark", false], ["high-contrast", "light", false], ["high-contrast", "dark", false],
  ["default", "light", true],
];
for (const [look, scheme, color] of looks) {
  for (const [w, h] of [[2560, 1415], [1240, 840]]) {
    test(`pictures: prompts in ${look} ${scheme}${color ? " Color" : ""} at ${w}x${h}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: w, height: h });
      await page.emulateMedia({ colorScheme: scheme });
      await chooseLook(page, look);
      if (color) {
        await page.addInitScript(() => {
          localStorage.setItem("folio.workspace.appearance", JSON.stringify({
            theme: "system", palette: "color", sections: { manuscript: "blue", fragments: "green", research: "orange" },
          }));
        });
      }
      await page.goto("/");
      await create(page, "Prompt pictures");
      const name = `${look}-${scheme}${color ? "-color" : ""}-${w}x${h}`;
      // The Research panel tucks the sidebar away in a narrow window, so the sidebar field is taken first.
      const sidebar = page.getByRole("textbox", { name: "Search project" });
      await expect(sidebar).toBeVisible();
      await sidebar.screenshot({ path: testInfo.outputPath(`${name}-find.png`) });
      await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
      const lookup = page.getByRole("textbox", { name: "DOI, ISBN, or web address" });
      await expect(lookup).toBeVisible();
      await lookup.screenshot({ path: testInfo.outputPath(`${name}-lookup.png`) });
    });
  }
}
