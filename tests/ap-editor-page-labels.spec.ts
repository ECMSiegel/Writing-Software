import { expect, test, type Page } from "@playwright/test";

// AP-13b: in page view the editor's own page numbers follow the project's layout: an APA paper numbers its title
// page 1, a Chicago project leaves the first sheet bare (as before).

async function create(page: Page, title: string, template: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: template, exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.locator(".page-sheet").first()).toBeAttached();
}

const first = (page: Page) => page.locator('.page-label[data-page="0"]:not([data-footer])');

async function setStyle(page: Page, style: "APA 7" | "Chicago") {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const row = page.locator('[data-setting="research.citationStyle"]');
  await row.scrollIntoViewIfNeeded();
  await row.getByRole("button", { name: "Citation style" }).click();
  await page.getByRole("option", { name: style, exact: true }).click();
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
}

test("APA paper: the first sheet's page label reads 1 in page view", async ({ page }) => {
  await create(page, "APA labels", "APA 7 student paper");
  await expect(first(page)).toHaveText("1");
});

test("Chicago project: the first sheet has no label, and switching to APA numbers it 1", async ({ page }) => {
  await create(page, "Chicago labels", "Chicago");
  await expect(first(page)).toHaveCount(0);
  await expect(page.locator('.page-label[data-page="1"]:not([data-footer])')).toHaveCount(0);
  await setStyle(page, "APA 7");
  await expect(first(page)).toHaveText("1");
  await setStyle(page, "Chicago");
  await expect(first(page)).toHaveCount(0);
});

// SHOTS: the first sheet's page label, APA and Chicago, light and dark, three widths.
test("SHOTS: first sheet page label", async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  for (const [template, tag] of [["APA 7 student paper", "apa"], ["Chicago", "chicago"]] as const) {
    await create(page, `Labels ${tag}`, template);
    for (const width of [1600, 1280, 900]) {
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width, height: 1000 });
        await page.waitForTimeout(200);
        await page.screenshot({ path: testInfo.outputPath(`${tag}-${scheme}-${width}.png`) });
      }
    }
  }
});
